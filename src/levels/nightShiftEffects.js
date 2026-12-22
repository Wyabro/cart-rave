// Local scenery only. The arena owns all meshes, particle systems and render targets.
import { getWebGpuTsl } from "../scene.js";
import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { BatchedRenderer, ParticleSystem, PointEmitter, ConstantValue } from "three.quarks";

function windows(scene, time, tsl) {
  const group = new T.Group();
  const mat = tsl ? tsl.createNightRooms(time) : new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    uniforms:{time},
    vertexShader:`
      varying vec3 world, face;
      varying vec2 metres;
      void main(){
        vec4 p=instanceMatrix*vec4(position,1.);
        world=p.xyz;
        face=normalize(mat3(instanceMatrix)*normal);
        metres=vec2(dot(world,vec3(face.z,0.,-face.x)),world.y);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 world,face;
      varying vec2 metres;
      uniform float time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(73.7,137.3)))*4318.19);}
      void main(){
        if(abs(face.y)>.5 || world.y < -6.) discard;
        float dist=length(world.xz);
        vec2 st=metres/vec2(2.45,3.15);
        vec2 id=floor(st);
        vec2 uv=fract(st);
        float room=hash(id);
        float suite=hash(floor(id/vec2(4.,1.)));
        float on=smoothstep(.43,.53,suite+.09*sin(time*.35+suite*46.))*step(.23,room);
        vec2 frame=smoothstep(vec2(.07,.21),vec2(.10,.25),min(uv,1.-uv));
        vec3 view=normalize(cameraPosition-world);
        vec2 rear=uv+vec2(dot(view,vec3(face.z,0.,-face.x)),view.y)*.35;
        float wall=smoothstep(.07,.13,min(rear.x,1.-rear.x));
        float panes=1.-.7*(1.-smoothstep(.01,.034,abs(uv.x-.5)));
        float sill=step(.32+room*.10,uv.y);
        float blindDrop=step(.66,hash(id+19.))*(.22+.30*hash(id+23.));
        float blindShade=1.-blindDrop*smoothstep(.38,.44,uv.y);
        float blindHem=blindDrop*(1.-smoothstep(.012,.028,abs(uv.y-.44)));
        float lum=frame.x*frame.y*panes*(.18+.82*wall)*(.18+.82*sill);
        lum=lum*blindShade+blindHem*.08;
        vec3 lamp=mix(vec3(.15,.61,1.),vec3(1.,.54,.19),step(.57,hash(id+8.)));
        vec3 mist=vec3(.014,.023,.05)*smoothstep(100.,310.,dist);
        gl_FragColor=vec4(mist+lamp*lum*on*(.23+.72*room)*exp(-dist*.009),1.);
      }`
  });
  for(const band of ["core","extended"]){
    const blocks=scene.getObjectByName("night-shift-skyline-"+band);
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,blocks.count);
    const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),size=new T.Vector3();
    let n=0;
    for(let i=0;i<blocks.count;i++){
      blocks.getMatrixAt(i,m);
      m.decompose(p,q,size);
      if(Math.min(size.x,size.z)<5||size.y<3) continue;
      size.x+=.14;
      size.z+=.14;
      mesh.setMatrixAt(n++,m.compose(p,q,size));
    }
    mesh.count=n;
    group.add(mesh);
  }
  return group;
}

// Only the main view sees the underside of the roof and the city below it.
// Keep the skyline, lights and moving carts in both views.
function nightMirrorPass(root) {
  const below = [];
  root.traverse(object => {
    if (object.userData.belowNightDeck ||
        object.name === "night-shift-street-grid" ||
        object.name === "night-shift-street-traffic" ||
        object.name === "night-shift-tower-shell" ||
        object.name === "night-shift-tower-structure") below.push(object);
  });
  const hidden = [];
  return (scene, render) => {
    const autoUpdate = scene.matrixWorldAutoUpdate;
    try {
      // The outer render already updated the world. The reflection camera
      // still updates its own matrices.
      scene.matrixWorldAutoUpdate = false;
      for (const object of below) {
        if (!object.visible) continue;
        hidden.push(object);
        object.visible = false;
      }
      return render();
    } finally {
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
      scene.matrixWorldAutoUpdate = autoUpdate;
    }
  };
}

// A slightly rippled, broken reflection in damp patches on the flat roof only.
function wetDeck(tsl, root, ramps) {
  const pass = nightMirrorPass(root);
  // The mirror sits above the flat membrane. Cut out each shallow bank
  // so the mirror cannot cross its rim or draw over the toe plate.
  const edge = 35.9;
  const roof = new T.Shape();
  roof.moveTo(-edge, -edge).lineTo(-edge, edge).lineTo(edge, edge).lineTo(edge, -edge).closePath();
  const banks = [];
  for (const ramp of ramps) {
    const z = ramp.toeZ + (ramp.crestZ - ramp.toeZ) * ramp.sideEntry.endSegment / (ramp.heights.length - 1);
    const hole = new T.Path();
    // Local Y maps to world -Z after the horizontal rotation.
    const radius = ramp.halfWidth + ramp.sideEntry.width;
    banks.push(new T.Vector3(ramp.x, -z, radius));
    hole.absarc(ramp.x, -z, radius + 0.02, 0, Math.PI * 2, false);
    roof.holes.push(hole);
  }
  const geometry = new T.ShapeGeometry(roof, 32);
  if (tsl) return tsl.createNightDeck(geometry, pass, banks);
  const base=/** @type {any} */ (Reflector).ReflectorShader;
  const shader={...base,
    uniforms: { ...base.uniforms, banks: { value: banks } },
    vertexShader:base.vertexShader.replace("void main()", "varying vec2 deck; void main()")
      .replace("vUv = textureMatrix", "deck = position.xy; vUv = textureMatrix"),
    fragmentShader:base.fragmentShader.replace("void main()",`
      varying vec2 deck;
      uniform vec3 banks[2];
      float rand(vec2 p){return fract(sin(dot(p,vec2(15.13,74.61)))*4198.3);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(rand(i),rand(i+vec2(1,0)),f.x),mix(rand(i+vec2(0,1)),rand(i+1.),f.x),f.y);
      }
      void main()`).replace("vec4 base = texture2DProj( tDiffuse, vUv );",`
        vec2 uv=vUv.xy/vUv.w;
        float dampness=noise(deck*.27)*.56+noise(deck*vec2(1.,2.3))*.29+noise(deck*5.)*.15;
        float grain=noise(deck*vec2(3.,29.));
        uv.y+=(grain-.5)*.009;
        vec3 reflected=texture2D(tDiffuse,uv).rgb*.5;
        reflected+=texture2D(tDiffuse,uv+vec2(.0007,.003)).rgb*.25;
        reflected+=texture2D(tDiffuse,uv-vec2(.0007,.003)).rgb*.25;
        float mask=smoothstep(.34,.69,dampness)*(.55+.45*grain);
        for (int i=0;i<2;i++) {
          float rim=distance(deck,banks[i].xy)-banks[i].z;
          mask*=smoothstep(.03,1.8,rim);
        }
      `).replace("vec4( blendOverlay( base.rgb, color ), 1.0 )","vec4(min(reflected,vec3(1.6)) * vec3(.36,.43,.54) * mask, 1.)")
  };
  const mirror=new Reflector(geometry,{shader,textureWidth:800,textureHeight:450,multisample:0});
  mirror.rotation.x=-Math.PI/2;
  mirror.position.y=.014;
  Object.assign(mirror.material,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  mirror.renderOrder=2;
  const render = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, camera, geo, material, group) =>
    pass(scene, () => render(renderer, scene, camera, geo, material, group));
  return mirror;
}

function air(scene, tsl) {
  const group=new T.Group();
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d");
  const gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,"white");
  gradient.addColorStop(.48,"rgba(255,255,255,.45)");
  gradient.addColorStop(1,"rgba(255,255,255,0)");
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(canvas);
  const batch=tsl ? tsl.createVentBatch() : new BatchedRenderer();
  batch.name="night-shift-steam";
  const systems=[];
  group.add(batch);
  const vents=scene.getObjectByName("night-shift-ac-bases");
  const m=new T.Matrix4();
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  for(let i=0;i<vents.count;i++){
    vents.getMatrixAt(i,m);
    let serial=0;
    const wind = {
        type:"Wind", reset(){}, frameUpdate(){},
        clone(){ return {...this}; }, toJSON(){ return {type:this.type}; },
        initialize(p){
          const a=serial++*2.4;
          p.position.x+=Math.cos(a)*.65;
          p.position.z+=Math.sin(a)*.65;
          p.velocity.set(.36+.24*Math.sin(a),1.25+.34*Math.cos(a*4),.08);
        },
        update(p){
          const t=p.age/p.life;
          p.size.setScalar(.65+t*2.25);
          p.color.set(.37,.74,1.,.043*Math.sin(Math.PI*t));
          p.velocity.x=.4+.65*t;
        }
    };
    const system=new ParticleSystem({
      duration:5,looping:true,worldSpace:true,shape:new PointEmitter(),material:mat,
      emissionOverTime:new ConstantValue(26),startLife:new ConstantValue(2.4),
      startSpeed:new ConstantValue(0),startSize:new ConstantValue(1),behaviors:[wind]
    });
    systems.push(system);
    system.emitter.position.setFromMatrixPosition(m);
    system.emitter.position.y=.25;
    group.add(system.emitter);
    batch.addSystem(system);
  }
  scene.add(group);
  group.updateMatrixWorld(true);
  // Let the plumes build naturally instead of simulating 90 frames at load.
  const lights=[];
  for(const [x,y,z] of [[-32,22,-132],[48,19,121]]){
    const craft=new T.Group();
    craft.position.set(x,y,z);
    craft.userData.baseY=y;
    for(const [offset,color] of [[-1.7,0xff3530],[0,0xffead1],[1.7,0x61ffee]]){
      const lamp=new T.Sprite(new T.SpriteMaterial({map,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
      lamp.position.x=offset;
      lamp.scale.setScalar(offset?1:1.6);
      lamp.material.color.multiplyScalar(3);
      craft.add(lamp);
    }
    lights.push(craft);
    group.add(craft);
  }
  const dust=new T.BufferGeometry(),positions=[];
  for(let i=1;i<850;i++)positions.push(34*Math.sin(123*i),.3+3.7*(i*.618%1),34*Math.cos(73*i));
  dust.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  const flecks=new T.Points(dust,new T.PointsMaterial({map,size:.069,color:0x9eeaff,transparent:true,opacity:.56,depthWrite:false,blending:T.AdditiveBlending}));
  group.add(flecks);
  return {group,dispose(){
    for(const system of systems) system.dispose();
    batch.dispose?.();
    mat.dispose();
    map.dispose();
  },update(t,dt){
    batch.update(dt);
    for(let i=0;i<lights.length;i++){
      const craft=lights[i];
      craft.position.x=(i?48:-32)+Math.sin(t*.1)*38;
      craft.position.y=craft.userData.baseY+Math.sin(t*.37+i*1.9)*.55;
      for(let j=0;j<craft.children.length;j++){
        const lamp=/** @type {T.Sprite} */ (craft.children[j]);
        const pulse=.5+.5*Math.sin(t*1.8+i*2.3+j*2.1);
        lamp.material.opacity=j===1?.92:.28+.72*pulse*pulse;
      }
    }
    flecks.position.x=Math.sin(t*.3)*4;
  }};
}

// Fit a marquee to the wide midrise facing the east approach.
function marquee(building){
  const group=new T.Group();
  group.position.set(building.x,building.roofY,building.z-building.depth/2+1);
  group.scale.setScalar(.8);
  group.rotation.y=Math.PI;
  const canvas=document.createElement("canvas");
  canvas.width=1024;
  canvas.height=256;
  const ctx=canvas.getContext("2d");
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const panel=new T.Mesh(new T.PlaneGeometry(30,7.5),new T.MeshBasicMaterial({map,color:new T.Color(1.8,1.8,1.8),fog:false}));
  panel.position.y=5.2;
  group.add(panel);
  for(const x of [-13,-5,5,13]){
    const post=new T.Mesh(new T.BoxGeometry(.32,2,.4),new T.MeshBasicMaterial({color:0x132038}));
    post.position.set(x,1,0);
    group.add(post);
  }
  // Include the italic overhang in each word's width. Leave a gap even after bloom.
  ctx.font = "italic 900 143px Arial";
  ctx.textAlign = "left";
  const words = ["NIGHT", "SHIFT"].map(text => {
    const metrics = ctx.measureText(text);
    const left = metrics.actualBoundingBoxLeft ?? 0;
    const width = left + (metrics.actualBoundingBoxRight ?? metrics.width);
    return {text, left, width};
  });
  const gap = 68;
  const scale = (canvas.width - 80 - gap) / (words[0].width + words[1].width);
  ctx.fillStyle="#090b21";
  ctx.fillRect(0,0,1024,256);
  ctx.save();
  ctx.scale(scale, 1);
  ctx.shadowBlur = 15;
  let x = 40 / scale;
  for (const word of words) {
    ctx.fillStyle = ctx.shadowColor = word.text === "NIGHT" ? "#62f6ff" : "#ff68be";
    ctx.fillText(word.text, x + word.left, 179);
    x += word.width + gap / scale;
  }
  ctx.restore();
  let lastFrame=-1;
  return {group,dispose(){map.dispose();},update(t){
    const frame=Math.floor(t*4);
    if(frame===lastFrame) return;
    lastFrame=frame;
    for(let i=0;i<40;i++){
      ctx.fillStyle=(i+frame)%10<3?"#e9ffff":i<20?"#208da3":"#ab276c";
      for(const y of [12,228])ctx.fillRect(13+i*25,y,19,13);
    }
    map.needsUpdate=true;
  }};
}

export function createNightShiftEffects(root, plan, ramps) {
  const tsl = getWebGpuTsl();
  const time = {value:0};
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const rooms = windows(root, time, tsl);
  const sign = marquee(plan.buildings.find(b=>b.landmark==="wide-midrise"));
  const atmosphere = air(root, tsl);
  rooms.name = "night-shift-rooms";
  sign.group.name = "night-shift-marquee";
  atmosphere.group.name = "night-shift-air";
  root.add(rooms, sign.group);
  sign.update(0);
  let deck;
  let previous;
  function releaseDeck() {
    if (!deck) return;
    deck.removeFromParent();
    deck.geometry.dispose();
    deck.dispose();
    deck = null;
  }
  return {
    applyQualityTier(knobs) {
      rooms.visible = sign.group.visible = knobs.skyExtras !== false;
      atmosphere.group.visible = rooms.visible && !reduced;
      if (!knobs.reflector) releaseDeck();
      else if (!deck) {
        deck = wetDeck(tsl, root, ramps);
        deck.name = "night-shift-reflection";
        root.add(deck);
      }
    },
    update(ms) {
      if (reduced || !rooms.visible) return;
      const t = ms * .001;
      const dt = Math.min(.05,Math.max(0,t-(previous ?? t)));
      previous = t;
      time.value = t;
      sign.update(t);
      atmosphere.update(t,dt);
    },
    dispose() {
      releaseDeck();
      sign.dispose();
      atmosphere.dispose();
      const resources = new Set();
      for (const group of [rooms, sign.group, atmosphere.group]) {
        group.removeFromParent();
        group.traverse(obj=>{
          if (obj instanceof T.InstancedMesh) obj.dispose();
          if (obj instanceof T.Mesh || obj instanceof T.Points) resources.add(obj.geometry);
          if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Sprite) resources.add(obj.material);
        });
      }
      for (const resource of resources) resource.dispose();
    },
  };
}
