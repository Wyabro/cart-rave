import { createStoreCasters } from "./storeCasters.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";
import { limitMirrorRows } from "./mirrorRows.js";
// GFX-16. Visuals only. Use the original cut floor for both spill and reflection.
import { createPaperBursts } from "../effects/paperBursts.js";
import { sampleArenaReactive } from "./arenaReactiveLights.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { settingsStore } from "../stores/settingsStore.js";
import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { BatchedRenderer, ConstantValue, ParticleSystem, PointEmitter } from "three.quarks";

function seeded(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function texture(w,h,paint){
  const canvas=document.createElement("canvas");
  canvas.width=w;
  canvas.height=h;
  paint(canvas.getContext("2d"),w,h);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}
function fixtures(grid){
  const list=[];
  for(let i=0;i<grid.size;i++) for(let j=0;j<grid.size;j++){
    const kind=grid.getCeilingPanelKind(i,j);
    if(kind==="dead") continue;
    const cool=kind==="sick" || (i+j)%3===0;
    const base=kind==="lit" || kind==="center" ? 1 : kind==="sick" ? .8 : .47;
    list.push({...grid.fixtureWorldXZ(i,j),kind,cool,power:base,id:i*grid.size+j,y:grid.CEILING_FIXTURE_Y-.12});
  }
  return list;
}

function lighting(floor,lights){
  const group=new T.Group();
  const random=seeded(99);
  const dim=[];
  for(const light of lights){
    const {id,cool,x,z,y,power,kind}=light;
    if(kind==="center")continue;
    const map=texture(512,192,(c,w,h)=>{
      c.fillStyle=cool?"#777e68":"#877352";
      c.fillRect(0,0,w,h);
      for(let i=0;i<3;i++){
        const cy=32+i*64;
        const fade=c.createLinearGradient(0,cy-31,0,cy+31);
        fade.addColorStop(0,"#403f33");
        fade.addColorStop(.5,cool?"#f0ffed":"#fff5cb");
        fade.addColorStop(1,"#484537");
        c.globalAlpha=(id+i*3)%7===0 ? .19 : 1;
        c.fillStyle=fade;
        c.fillRect(0,cy-31,w,62);
      }
      c.globalAlpha=1;
      for(let k=0;k<900;k++){
        c.fillStyle="rgba(54,34,14,.2)";
        c.fillRect(random()*w,random()*h,random()*4,random()*3);
      }
      for(let i=0;i<w;i+=8){
        c.fillStyle=i%128===0?"#28281e":"rgba(40,40,30,.22)";
        c.fillRect(i,0,i%128===0?4:1,h);
      }
      const ends=c.createLinearGradient(0,0,w,0);
      ends.addColorStop(0,"#473928");
      ends.addColorStop(.14,"transparent");
      ends.addColorStop(.89,"transparent");
      ends.addColorStop(1,"#372c21");
      c.fillStyle=ends;c.fillRect(0,0,w,h);
    });
    const panel=new T.Mesh(new T.PlaneGeometry(4.47,1.83),new T.MeshBasicMaterial({map,toneMapped:false}));
    panel.material.color.multiplyScalar(power*(2.65+.45*Math.sin(id+1.5)));
    if(power<1) dim.push({panel,gain:panel.material.color.r,id});
    panel.rotation.x=Math.PI/2;
    panel.position.set(x,y,z);
    group.add(panel);
  }
  // Bake the broad, static part of the fluorescent wash into the floor vertices.
  // The moving diffuser image comes from the planar reflection.
  const geo=floor.geometry.clone();
  const pos=geo.getAttribute("position");
  const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  for(let i=0;i<pos.count;i++){
    let r=.048,g=.046,b=.027;
    for(const light of lights){
      const dx=(pos.getX(i)-light.x)/6.9, dz=(pos.getZ(i)-light.z)/5.4;
      const gain=.62*light.power*Math.exp(-dx*dx-dz*dz);
      r+=gain*(light.cool ? .55:1);
      g+=gain*(light.cool ? .94:.76);
      b+=gain*(light.cool ? .8:.35);
    }
    colors.setXYZ(i,r,g,b);
  }
  geo.setAttribute("color",colors);
  const pools=new T.Mesh(geo,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,opacity:.41,fog:false,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }));
  pools.renderOrder=2;
  group.add(pools);
  group.name="store-lighting";
  return {group,update(t,steady){
    const {koT,accentColor,suddenDeath}=sampleArenaReactive(t*1000);
    const flash=steady ? 0 : koT;
    // The ceiling can be above the chase view. Reuse the baked light pools.
    const wash=pools.material.color;
    wash.setRGB(1,suddenDeath ? .68 : 1,suddenDeath ? .74 : 1);
    if(flash>0) wash.lerp(accentColor,.48*flash).multiplyScalar(1+.22*flash);
    for(const {panel,gain,id} of dim){
      const color=panel.material.color.setScalar(steady ? 1 : .94+.06*Math.sin(t*.55+id));
      if(suddenDeath) color.setRGB(1,.66,.71);
      if(flash>0) color.lerp(accentColor,.55*flash);
      color.multiplyScalar(gain*(1+.35*flash));
    }
  }};
}

export function buildStoreTileTexture(detailed = false){
  const rand=seeded(344);
  const map=texture(1024,1024,(c,w,h)=>{
    c.fillStyle="#585342";c.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=256)for(let y=0;y<h;y+=256){
      c.fillStyle=["#b6af94","#aba98d","#a9a48a","#b3ad96"][Math.floor(rand()*4)];
      c.fillRect(x+2,y+2,252,252);
      c.fillStyle="rgba(255,251,220,.44)";
      c.fillRect(x+3,y+3,250,2);c.fillRect(x+3,y+3,2,250);
      for(let k=0;k<650;k++){
        c.fillStyle=rand()<.6?"rgba(60,50,31,.18)":"rgba(238,231,199,.24)";
        c.fillRect(x+rand()*256,y+rand()*256,1+rand()*6,1+rand()*3);
      }
      for(let k=0;k<9;k++){
        c.fillStyle="rgba(63,45,20,.29)";
        c.fillRect(x+rand()*250,y+252,4+rand()*5,1+rand()*4);
      }
    }
    if (detailed) {
      // Wax wears away at tile edges. Keep the wear seed independent of the speckle.
      const wear = seeded(751);
      const wax = c.createRadialGradient(128,128,36,128,128,165);
      wax.addColorStop(0,"rgba(255,245,204,.08)");
      wax.addColorStop(0.74,"rgba(95,77,42,.04)");
      wax.addColorStop(1,"rgba(58,46,23,.28)");
      c.fillStyle = wax;
      c.strokeStyle = "rgba(48,39,28,.24)";
      c.lineWidth = 2.5;
      for (let x = 0; x < w; x += 256) for (let y = 0; y < h; y += 256) {
        c.translate(x,y);
        c.fillRect(2,2,252,252);
        const angle = wear() * Math.PI * 2;
        for (let radius = 82; radius <= 91; radius += 9) {
          c.beginPath();
          c.arc(128,128,radius,angle,angle + 0.32 + wear()*0.55);
          c.stroke();
        }
        c.translate(-x,-y);
      }
      c.lineWidth = 1;
    }
    c.strokeStyle="rgba(39,36,21,.16)";
    for(let k=0;k<22;k++){
      c.beginPath();c.arc(rand()*w,rand()*h,rand()*240+25,1,1+rand());c.stroke();
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(.75,.75);
  return map;
}

// The mirror clips everything below the tile plane. Avoid submitting the
// shafts and pit, and stop drawing fallen carts only after the last part clears.
function storeMirrorPass(belowFloor, casters) {
  const hidden = [];
  const bounds = new T.Box3();
  function hide(object) {
    if (!object.visible) return;
    hidden.push(object);
    object.visible = false;
  }
  return (scene, camera, render) => {
    const auto = scene.matrixWorldAutoUpdate;
    try {
      // The main view has already updated the transforms, including wheel roll.
      scene.matrixWorldAutoUpdate = false;
      for (const object of belowFloor) hide(object);
      for (const cart of scene.children) {
        if (!cart.visible || !cart.userData.isRaveGltf || cart.matrixWorld.elements[13] >= 0) continue;
        if (bounds.setFromObject(cart).max.y < 0) hide(cart);
      }
      casters.begin(camera);
      return render();
    } finally {
      casters.end();
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
      scene.matrixWorldAutoUpdate = auto;
    }
  };
}

function reflection(floor,tsl,belowFloor,casters){
  const pass = storeMirrorPass(belowFloor, casters);
  const geo=floor.geometry.clone().rotateX(Math.PI/2);
  if(tsl) {
    const mirror = tsl.createStoreReflection(geo,pass);
    return limitMirrorRows(mirror,camera => mirror.getRenderTarget(camera),true,.009);
  }
  const base=/** @type {any} */ (Reflector).ReflectorShader;
  const shader={...base,fragmentShader:base.fragmentShader.replace(
    "vec4 base = texture2DProj( tDiffuse, vUv );",
    `vec2 coord=vUv.xy/vUv.w;
    vec3 sum=vec3(0.);
    for(int j=-3;j<=3;j++) for(int k=-1;k<=1;k++){
      sum+=texture2D(tDiffuse,coord+vec2(float(k)*.0025,float(j)*.003)).rgb/21.;
    }`).replace("vec4( blendOverlay( base.rgb, color ), 1.0 )","vec4(min(sum,vec3(1.8))*.38,1.)")};
  const mirror=new Reflector(geo,{shader,textureWidth:800,textureHeight:450,multisample:0});
  mirror.rotation.x=-Math.PI/2;
  mirror.position.y=.002;
  mirror.renderOrder=3;
  Object.assign(mirror.material,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const render = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, camera, geometry, material, group) =>
    pass(scene, camera, () => render(renderer, scene, camera, geometry, material, group));
  return limitMirrorRows(mirror,() => mirror.getRenderTarget(),false,.009);
}

function air(scene,lights,tsl){
  const group=new T.Group();
  scene.add(group);
  const random=seeded(641);
  const batch=tsl ? tsl.createArenaParticleBatch() : new BatchedRenderer();
  batch.name="store-dust";
  const systems=[];
  const sparks=new T.Group();
  sparks.name="store-sparks";
  sparks.visible=false;
  group.add(sparks);
  group.add(batch);
  const map=texture(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,"white");g.addColorStop(.32,"#fff8da");g.addColorStop(1,"transparent");
    c.fillStyle=g;c.fillRect(0,0,64,64);
  });
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  for(const {x,z,y,id,cool,power,kind} of lights){
    if(power<.7 && kind!=="buzz") continue;
    const tint=new T.Color(cool?0xc2e6cb:0xffe6ac).multiplyScalar(power);
    const volume=new T.Mesh(new T.CylinderGeometry(1.7,4.6,y-.3,36,1,true),tsl ? tsl.createStoreShaft(tint) : new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      uniforms:{tint:{value:tint}},
      vertexShader:`varying vec3 p,n; varying float h;
        void main(){h=uv.y;p=(modelMatrix*vec4(position,1.)).xyz;n=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader:`uniform vec3 tint;varying vec3 p,n;varying float h;
        void main(){
          vec3 view=normalize(cameraPosition-p);
          float d=max(dot(n,view),0.);
          float a=d*d*smoothstep(.02,.65,h)*(.039+.125*h);
          gl_FragColor=vec4(tint,a);
        }`
    }));
    volume.position.set(x,y/2,z);
    group.add(volume);
    const rate=new ConstantValue(38);
    const system=new ParticleSystem({
      looping:true,duration:8,worldSpace:true,shape:new PointEmitter(),material:mat,
      emissionOverTime:rate,startLife:new ConstantValue(4),
      startSpeed:new ConstantValue(0),startSize:new ConstantValue(.05),
      behaviors:[{
        type:"Dust",reset(){},frameUpdate(){},clone(){return {...this};},toJSON(){return {type:this.type};},
        initialize(p){
          const a=random()*6.283, height=random()*12+1, r=Math.sqrt(random())*(4.5-height*.18);
          p.position.x+=r*Math.cos(a);p.position.z+=r*Math.sin(a);p.position.y+=height;
          p.velocity.set(.1,-.09,.06);
          p.size.setScalar(.018+random()*.061);
          p.color.set(1.5,1.36,1,.74);
        },update(p){p.color.w=Math.sin(Math.PI*p.age/p.life)*.72;}
      }]
    });
    system.emitter.position.set(x,0,z);
    group.add(system.emitter);
    batch.addSystem(system);
    systems.push({system,rate});
    if(kind==="buzz"){
      for(let i=0;i<12;i++){
        const ember=new T.Mesh(new T.BoxGeometry(.017,.06+random()*.17,.017),
          new T.MeshBasicMaterial({color:new T.Color(3.5,1.35,.3)}));
        ember.position.set(x+1+random()*.8,y-random()*1.6,z+random()*.4);
        ember.rotation.z=(random()-.5)*.75;
        sparks.add(ember);
      }
    }
  }
  group.updateMatrixWorld(true);
  group.name="store-air";
  return {group,quality(knobs){
    for(const {rate} of systems) rate.value=38*knobs.dustMul;
  },update(t,dt,steady){
    batch.update(dt);
    // A small fall of sparks every 19 seconds. No change to scene lighting.
    const elapsed=t%19;
    sparks.visible=!steady && elapsed<.48;
    if(sparks.visible) {
      sparks.position.y=-4.9*elapsed*elapsed;
    }
  },dispose(){
    for(const {system} of systems)system.dispose();
    batch.dispose?.();
    mat.dispose();
    map.dispose();
  }};
}

function paperTrail(){
  const group=new T.Group(),rand=seeded(33);
  const paper=texture(256,416,(c,w,h)=>{
    c.fillStyle="#e8dfbc";c.fillRect(0,0,w,h);
    c.fillStyle="#615849";c.font="bold 31px monospace";c.fillText("STOCK  04",18,48);
    for(let i=0;i<11;i++){
      c.fillRect(17,75+i*21,45+rand()*94,6);
      c.fillRect(190,75+i*21,40,6);
    }
    for(let x=20;x<232;x+=6)c.fillRect(x,335,rand()*4+1,54);
  });
  const shadeMaterial=new T.MeshBasicMaterial({color:0x1f1b10,transparent:true,opacity:.22,depthWrite:false});
  const moving=[];
  const scraps=new T.MeshStandardMaterial({map:paper,side:T.DoubleSide,roughness:.86});
  const kraft=new T.MeshStandardMaterial({color:0x947456,side:T.DoubleSide});
  for(const [x,z] of [[4,15],[9,19],[11,23],[-12,-9],[-9,-12],[6,-33],[11,-31],[-10,9],[12,14]]){
    for(let j=0;j<5;j++){
      const w=j===0 ? .37 : .11+rand()*.21;
      const geo=new T.PlaneGeometry(w,w*1.62,4,8);
      const p=geo.attributes.position;
      const height=j===0 ? .018 : .014+rand()**3*.68;
      for(let i=0;i<p.count;i++)p.setZ(i,.14*w*(1+Math.sin(p.getY(i)*4/w)));
      geo.computeVertexNormals();
      const scrap=new T.Mesh(geo,j%3===1?kraft:scraps);
      scrap.rotation.order="YXZ";
      scrap.rotation.set(-Math.PI/2+Math.min(.8,height*2),rand()*6.28,height*.5);
      scrap.position.set(x+(rand()-.5)*3.5,height,z+(rand()-.5)*3);
      group.add(scrap);
      if(height>.15) moving.push({scrap,height,x:scrap.position.x});
      if(height<.07){
        const shade=new T.Mesh(new T.PlaneGeometry(w*1.1,w*1.65),
          shadeMaterial);
        shade.rotation.order="YXZ";shade.rotation.set(-Math.PI/2,scrap.rotation.y,0);
        shade.position.set(scrap.position.x+.035,.005,scrap.position.z+.02);
        group.add(shade);
      }
    }
  }
  // Batch the pieces at rest. Keep only the airborne paper separate.
  const buckets=new Map();
  for(const mesh of [...group.children]){
    if(moving.some(item=>item.scrap===mesh))continue;
    const material=mesh.material;
    if(!buckets.has(material))buckets.set(material,[]);
    mesh.updateMatrix();
    buckets.get(material).push(mesh.geometry.applyMatrix4(mesh.matrix));
    group.remove(mesh);
  }
  for(const [material,parts] of buckets){
    group.add(new T.Mesh(mergeGeometries(parts),material));
    parts.forEach(part=>part.dispose());
  }
  group.name="store-paper";
  return {group,update(t){
    for(const {scrap,height,x} of moving){
      scrap.position.x=x+.4*Math.sin(t*.8+x);
      scrap.position.y=height+.055*Math.sin(t*2+x);
      scrap.rotation.z=.24*Math.sin(t*2.5+x);
    }
  }};
}

export function buildStoreCartonMap(source,i){
  const rand=seeded(330+i);
  return texture(512,512,(c,w,h)=>{
    c.drawImage(source.image,0,0,w,h);
    c.fillStyle=["#631d12","#142949","#3d3820"][i];
    c.fillRect(0,56,512,98);
    c.fillStyle="#fff6dc"; c.font="bold 56px Arial";
    c.fillText(["RETURNS","SUPPLIES","OVERSTOCK"][i],28,127);
    c.fillRect(38,212,260,204);
    c.fillStyle="#29291e";c.font="bold 58px monospace";c.fillText("BAY 0"+(i+1),55,290);
    for(let x=60;x<271;x+=7)c.fillRect(x,322,1+rand()*5,63);
    c.font="bold 106px Arial";c.fillText("↑↑",329,396);
    c.fillStyle="rgba(216,184,120,.42)";c.fillRect(305,0,50,512);
  });
}

export function createStoreEffects(scene,floor,grid,tsl){
  const lamps=fixtures(grid);
  const lights=lighting(floor,lamps);
  const paper=paperTrail();
  const ticketMaps=[];
  const packaging=createPaperBursts(scene,(w,h,paint)=>{
    const map=texture(w,h,paint);
    ticketMaps.push(map);
    return map;
  });
  function onImpact({position}){
    if(!motion?.matches && position) packaging.burst(position.x,position.z,performance.now(),Math.max(0,(position.y ?? 0)-.45));
  }
  scene.addEventListener("store-impact",onImpact);
  const motion=window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let airFx,mirror,previous,casters;
  let extras=false;
  scene.add(lights.group,paper.group);
  function releaseMirror(){
    if(!mirror)return;
    mirror.removeFromParent();
    mirror.geometry.dispose();
    mirror.dispose();
    casters.dispose();
    mirror=null;
  }
  return {
    applyQualityTier(knobs){
      extras=knobs.skyExtras;
      if(knobs.reflector && !mirror && !isLiveQualityStep()){
        casters=createStoreCasters(scene);
        mirror=reflection(floor,tsl,grid.belowFloor ?? [],casters);
        mirror.name="store-reflection";
        scene.add(mirror);
      }else if(!knobs.reflector) releaseMirror();
      if(knobs.skyExtras && !airFx && !isLiveQualityStep())airFx=air(scene,lamps,tsl);
      if(airFx){
        airFx.group.visible=knobs.skyExtras;
        airFx.quality(knobs);
      }
    },
    get reducedMotion(){return !!motion?.matches;},
    get steady(){return this.reducedMotion || settingsStore.getState().impactFlashesEnabled===false;},
    update(ms){
      const t=ms*.001;
      const dt=Math.min(.05,Math.max(0,t-(previous??t)));
      previous=t;
      const steady=this.steady;
      packaging.frame(performance.now(),!motion?.matches);
      lights.update(t,steady);
      paper.update(!extras || motion?.matches ? 0 : t);
      if(airFx?.group.visible){
        airFx.update(t,motion?.matches ? 0 : dt,steady);
      }
    },
    dispose(){
      scene.removeEventListener("store-impact",onImpact);
      packaging.dispose();
      for(const map of ticketMaps)map.dispose();
      releaseMirror();
      airFx?.dispose();
      const resources=new Set();
      for(const group of [lights.group,paper.group,airFx?.group]){
        if(!group)continue;
        group.removeFromParent();
        group.traverse(obj=>{
          if(obj instanceof T.Mesh){
            resources.add(obj.geometry);
            resources.add(obj.material);
            if(obj.material.map)resources.add(obj.material.map);
          }
        });
      }
      for(const resource of resources)resource.dispose();
    }
  };
}
