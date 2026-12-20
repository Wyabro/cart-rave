import { createPaperBursts } from "../effects/paperBursts.js";
import { market, foldedBag } from "./checkoutMarket.js";
import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

import { getQualityTier } from "../utils/qualityMode.js";

// The outer render has already updated object transforms. Skip solid meshes
// entirely below the horizontal glass before Three submits the mirror draws.
function counterPass(root) {
  const hidden = [];

  function visit(object) {
    if (!object.isMesh || object.children.length || object.isInstancedMesh ||
        object.isSkinnedMesh || object.morphTargetInfluences || !object.frustumCulled) return;
    const material = object.material;
    if (Array.isArray(material) || material.isShaderMaterial || material.isNodeMaterial ||
        material.displacementMap || material.onBeforeCompile !== T.Material.prototype.onBeforeCompile) return;
    const geo = object.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    // The Y row gives the highest corner in world space, even on a rotated train.
    const {min,max} = geo.boundingBox;
    const m = object.matrixWorld.elements;
    const top = m[13] + m[1]*(m[1] > 0 ? max.x : min.x)
      + m[5]*(m[5] > 0 ? max.y : min.y) + m[9]*(m[9] > 0 ? max.z : min.z);
    if (!(top < 0)) return;
    hidden.push(object);
    object.visible = false;
  }
  return (scene, render) => {
    const auto = scene.matrixWorldAutoUpdate;
    try {
      scene.matrixWorldAutoUpdate = false;
      root.traverseVisible(visit);
      return render();
    } finally {
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
      scene.matrixWorldAutoUpdate = auto;
    }
  };
}

// The mirror is horizontal. Rows above its highest projected corner cannot
// contribute to the glass. Keep the original viewport, texel spacing and blur.
function limitMirrorRows(mirror, targetFor, topDown) {
  const before = mirror.onBeforeRender;
  const clip = new T.Matrix4();
  const corner = new T.Vector4();
  mirror.geometry.computeBoundingBox();
  const {min,max} = mirror.geometry.boundingBox;
  const corners = [[min.x,min.y],[min.x,max.y],[max.x,min.y],[max.x,max.y]];
  mirror.onBeforeRender = function(renderer, scene, camera, ...args) {
    const target = targetFor(camera);
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(this.matrixWorld);
    let upper = -1;
    for (const [x,y] of corners) {
      corner.set(x,y,0,1).applyMatrix4(clip);
      if (corner.w > 0) upper = Math.max(upper,corner.y/corner.w);
      // Behind the eye, y <= -abs(w) guarantees y <= upper*w for any visible upper.
      else if (corner.y > corner.w) upper = 1;
    }
    const height = Math.min(target.height, Math.ceil((upper*.5+.505)*target.height)+2);
    target.scissor.set(0,topDown ? target.height-height : 0,target.width,height);
    target.scissorTest = height < target.height;
    before.call(this,renderer,scene,camera,...args);
  };
  return mirror;
}

// One planar capture for all five glossy inserts. The belts remain matte.
function counterReflection(tsl, root) {
  const pass = counterPass(root);
  const inserts = [];
  function inset(x, y, half, radius) {
    const shape = new T.Shape();
    for (let i=0;i<4;i++) {
      const a=i*Math.PI/2;
      const dx=i===0||i===3?1:-1, dy=i<2?1:-1;
      shape.absarc(x+dx*(half-radius),y+dy*(half-radius),radius,a,a+Math.PI/2,false);
    }
    shape.closePath();
    inserts.push(shape);
  }
  inset(0,0,4.93,.08);
  for(const x of [-16.5,16.5])for(const y of [-16.5,16.5])inset(x,y,9.02,.65);
  const geometry = new T.ShapeGeometry(inserts, 5);
  if (tsl) {
    const mirror = tsl.createCheckoutReflection(geometry, pass);
    return limitMirrorRows(mirror, camera => mirror.getRenderTarget(camera), true);
  }
  const base = /** @type {any} */ (Reflector).ReflectorShader;
  const shader = {...base,
    vertexShader: base.vertexShader.replace("void main()", "varying float strength; void main()")
      .replace("vUv = textureMatrix", "strength = abs(position.x)<6. ? .35 : .155; vUv = textureMatrix"),
    fragmentShader: base.fragmentShader.replace("void main()", "varying float strength; void main()")
      .replace("vec4 base = texture2DProj( tDiffuse, vUv );", `
        vec2 coord = vUv.xy / vUv.w;
        vec2 d = vec2(.001,.005);
        vec3 light = texture2D(tDiffuse, coord).rgb * .5 +
          (texture2D(tDiffuse,coord+d).rgb + texture2D(tDiffuse,coord-d).rgb) * .25;`)
      .replace("vec4( blendOverlay( base.rgb, color ), 1.0 )", "vec4(min(light,vec3(1.6)),strength)")
  };
  const mirror = new Reflector(geometry,{shader,textureWidth:800,textureHeight:450,multisample:0});
  const render = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, camera, geo, material, group) =>
    pass(scene, () => render(renderer, scene, camera, geo, material, group));
  Object.assign(mirror.material,{transparent:true,depthWrite:false});
  return limitMirrorRows(mirror, () => mirror.getRenderTarget(), false);
}

export function finishCheckout(root, lanes, tsl = null) {
  const tier = getQualityTier();
  const low = tier === "low", economy = low || tier === "medium";
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const resources = new Set(), treads = [];
  let mirror;
  function applyQualityTier(knobs) {
    if (knobs.reflector && !mirror) {
      mirror = counterReflection(tsl, root);
      mirror.name = "checkout-reflection";
      mirror.rotation.x = -Math.PI/2;
      mirror.position.y = .036;
      mirror.renderOrder = 1;
      root.add(mirror);
    } else if (!knobs.reflector && mirror) {
      mirror.removeFromParent();
      mirror.geometry.dispose();
      mirror.dispose();
      mirror = null;
    }
  }
  function own(obj) { resources.add(obj); return obj; }
  function canvas(w,h,paint) {
    const c = document.createElement("canvas");
    c.width=w; c.height=h;
    const ctx=c.getContext("2d");
    paint(ctx,w,h);
    const map=own(new T.CanvasTexture(c));
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=economy?2:8;
    return map;
  }
  let seed=19;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function grain(ctx,w,h,n,length) {
    for(let i=0;i<n;i++){
      ctx.fillStyle=i%2?"#fffad02b":"#29161926";
      ctx.fillRect(rand()*w,rand()*h,1+rand()*length,1);
    }
  }
  function finish(obj, props) {
    // Several identical meshes share the original material. Keep the unmodified ones intact.
    const old=own(obj.material);
    const next=obj.material=Object.assign(old.clone(),props);
    if(obj.userData.tile){
      // Bake the shop-window reflection into the glaze, below the cart shadows.
      const {width:w,height:h}=next.map.image;
      const c=next.map.image.getContext("2d");
      c.save();
      c.resetTransform();
        c.globalCompositeOperation="source-atop";
        const sky=c.createLinearGradient(0,0,w,h);
        sky.addColorStop(0,"#00344059");sky.addColorStop(.38,"#6edaff0d");
        sky.addColorStop(.7,"#ffdf8d3d");sky.addColorStop(1,"#50262050");
        c.fillStyle=sky;c.fillRect(0,0,w,h);
        c.transform(1,0,-.43,1,0,0);
        const fade=c.createLinearGradient(0,0,0,h);
        fade.addColorStop(0,"#fff1bf15");fade.addColorStop(.36,"#fff3c394");fade.addColorStop(.82,"#fffbd600");
        c.fillStyle=fade;c.filter="blur("+Math.round(w*.006)+"px)";
        for(let j=0;j<4;j++)c.fillRect(w*(.43+.115*j),.06*h,.096*w,.78*h);
      c.restore();
      // The casing shades the tile edges. Leave the printed corners transparent.
      c.save();
      c.resetTransform();
      c.globalCompositeOperation="source-atop";
      for(let side=0;side<4;side++){
        const rim=c.createLinearGradient(0,0,0,h*.09);
        rim.addColorStop(0,"#142942b0");rim.addColorStop(.26,"#18294945");rim.addColorStop(1,"#13213b00");
        c.fillStyle=rim;c.fillRect(0,0,w,h*.09);
        c.translate(w,0);c.rotate(Math.PI/2);
      }
      c.restore();
    }
  }
  // Linear data: red encodes height, green controls the width of the highlight.
  function surface(size,paint) {
    const map=canvas(size,size,paint);
    map.colorSpace=T.NoColorSpace;
    return map;
  }
  const glaze=surface(economy?256:1024,(c,w)=>{
    c.scale(w/1024,w/1024);
    c.fillStyle="#cb7700";c.fillRect(0,0,1024,1024);
    for(let i=0;i<25;i++){
      c.fillStyle="rgb(203,"+(96+(i*37)%56)+",0)";
      c.fillRect(i%5*204.8,Math.floor(i/5)*204.8,205,205);
    }
    for(let i=0;i<170;i++){
      c.strokeStyle="rgba(188,233,0,.42)";
      c.beginPath();c.arc(rand()*1024,rand()*1024,24+rand()*130,0,rand()*1.8);c.stroke();
    }
    for(let i=1;i<5;i++){
      const d=i*204.8;
      for(const [width,color] of /** @type {const} */ ([[10,"#ac9900"],[6,"#76b800"],[3,"#26fa00"]])){
        c.fillStyle=color;
        c.fillRect(d-width/2,0,width,1024);c.fillRect(0,d-width/2,1024,width);
      }
    }
  });
  const steel=canvas(128,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,0);
    for(const [x,color] of [[0,"#475159"],[.06,"#ffefcb"],[.15,"#738791"],[.42,"#ffebbf"],
      [.68,"#cfae77"],[.87,"#fff6db"],[1,"#4d555b"]])g.addColorStop(x,color);
    c.fillStyle=g;c.fillRect(0,0,w,h);
    grain(c,w,h,2600,1);
    for(let i=0;i<120;i++){
      c.fillStyle=i%2?"#33425126":"#ffffff30";c.fillRect(rand()*w,rand()*h,1,90);
    }
  });
  const tread=surface(512,(c,w,h)=>{
    c.fillStyle="#a4d700";c.fillRect(0,0,w,h);
    c.fillStyle="#73a700";
    for(let i=0;i<w;i+=4)c.fillRect(i,0,1,h);
    c.fillStyle="#31f400";
    for(let i=0;i<6;i++)c.fillRect(0,i*h/6,w,4);
  });
  const rubber=canvas(512,256,(c,w,h)=>{
    c.fillStyle="#303d46"; c.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=4){
      c.fillStyle=x%16?"#172433":"#101c26"; c.fillRect(x,0,1,h);
      c.fillStyle="#81929b55"; c.fillRect(x+1,0,1,h);
    }
    // Dark recessed edges and alternating rubber pads along each rail.
    for(const x of [0,w-34]){
      c.fillStyle="#152835";c.fillRect(x,0,34,h);
      for(let j=0;j<24;j++){
        c.fillStyle="#415259";c.fillRect(x+4,j*h/24,26,7);
        c.fillStyle="#89928f";c.fillRect(x+4,j*h/24,26,1);
      }
    }
    for(const x of [105,390]){
      const fade=c.createLinearGradient(x-65,0,x+65,0);
      fade.addColorStop(0,"#b1bab900");fade.addColorStop(.5,"#b1bab944");fade.addColorStop(1,"#b1bab900");
      c.fillStyle=fade;c.fillRect(x-65,0,130,h);
    }
    grain(c,w,h,15500,2);
    for(let j=0;j<6;j++){
      const y=j*h/6;
      c.fillStyle="#111922";c.fillRect(0,y,w,2);
      c.fillStyle="#829694";c.fillRect(0,y+2,w,1);
      // Six joints per six metres. Mipmaps soften the bars in the far lanes.
      c.fillStyle="#e2d9bf";c.fillRect(w*.065,y+3,w*.87,h*.075/6);
      for(const x of [14,480]){
        c.fillStyle="#e3ae57"; c.fillRect(x,y+6,18,5);
      }
    }
  });
  lanes.forEach((lane)=>{
    const belt=lane.belt;
    const map=own(rubber.clone());
    map.wrapT=T.RepeatWrapping;map.repeat.y=3.5;
    const relief=own(tread.clone());
    relief.wrapT=T.RepeatWrapping;relief.repeat.copy(map.repeat);
    treads.push({map,relief});
    finish(belt,{map,color:new T.Color(0xffffff),roughness:.76,
      roughnessMap:relief,bumpMap:economy?null:relief,bumpScale:.055});
  });
  const kraft=canvas(512,256,(c,w,h)=>{
    c.fillStyle="#fff3df";c.fillRect(0,0,w,h);grain(c,w,h,11500,4);
    for(let y=5;y<h;y+=6)for(let x=0;x<w;x+=6){
      c.fillStyle="#683a2033";c.fillRect(x+(y%12)/2,y,2,2);
    }
    c.fillStyle="#255852";c.fillRect(24,24,180,67);
    c.fillStyle="#fff0c6";c.font="bold 28px Georgia";c.fillText("LOT  06",41,67);
    c.fillStyle="#542e20";for(let x=335;x<487;x+=5)c.fillRect(x,187,1+rand()*3,45);
  });
  const repeats=new Map();
  const paint=canvas(256,256,(c,w,h)=>{
    c.fillStyle="#fff8ec";c.fillRect(0,0,w,h);grain(c,w,h,6000,3);
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,"#521b3544");g.addColorStop(.2,"#fff9bd22");g.addColorStop(1,"#42172355");
    c.fillStyle=g;c.fillRect(0,0,w,h);
  });
  let porcelain;
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    // Keep the register keys and roller ribs in their own parent space.
    const local = obj.parent?.userData.batchChildren;
    if(local || obj.parent?.userData.townDetail){
      const key=(local ? obj.parent.id : root.id)+":"+obj.geometry.id+":"+obj.material.id;
      if(!repeats.has(key))repeats.set(key,[]);
      repeats.get(key).push(obj);
    }
    const m=obj.material;
    if(obj.userData.rail)finish(obj,{map:steel,color:new T.Color(0xffffff),roughness:.29,metalness:.42});
    if(obj.userData.enamel)finish(obj,{roughness:.19,metalness:.17,envMapIntensity:1.35});
    if(obj.userData.tile){
      if(porcelain){
        own(m);
        obj.material=porcelain;
        return;
      }
      const map=canvas(low?512:1024,low?512:1024,(c,w,h)=>{
        c.scale(w/1024,h/1024);c.drawImage(m.map.image,0,0,1024,1024);
        c.globalCompositeOperation="source-atop";
        const g=c.createLinearGradient(0,0,1024,920);
        ["#17282a50","#fffaca12","#fffcea48","#ffffff00","#231c353b"].forEach((v,i)=>g.addColorStop(i/4,v));
        c.fillStyle=g;c.fillRect(0,0,1024,1024);
        grain(c,1024,1024,12500,4);
        for(let i=0;i<75;i++){
          c.beginPath();c.strokeStyle=i%2?"#fffde964":"#44112436";
          c.arc(rand()*1024,rand()*1024,22+rand()*84,0,.15+rand());c.stroke();
        }
        for(let i=1;i<5;i++){
          const d=i*204.8;
          for(const [off,color,size] of [[-3,"#39292455",6],[0,"#354647",2],[2,"#fff8d7",2]]){
            c.fillStyle=color;c.fillRect(d+Number(off),0,size,1024);c.fillRect(0,d+Number(off),1024,size);
          }
        }
      });
      finish(obj,{map,roughness:.52,roughnessMap:glaze,bumpMap:economy?null:glaze,
        bumpScale:.095,color:new T.Color(0xbebdb8)});
      porcelain=obj.material;
    }
  });
  // Only static pieces share transforms. Leave animated and unique parts alone.
  for(const parts of repeats.values()){
    if(parts.length<3)continue;
    const first=parts[0];
    const group=own(new T.InstancedMesh(first.geometry,first.material,parts.length));
    const parent = first.parent.userData.batchChildren ? first.parent : root;
    group.name="checkout-detail";
    parts.forEach((part,i)=>{
      part.updateMatrix();
      if(parent === root) part.parent.updateMatrix();
      group.setMatrixAt(i,parent === root ? new T.Matrix4().multiplyMatrices(part.parent.matrix,part.matrix) : part.matrix);
      part.removeFromParent();
    });
    parent.add(group);
  }
  // Paint, enamel and the town use instanced geometry in arena coordinates.
  function batch(geo,mat,items){
    const mesh=own(new T.InstancedMesh(geo,mat,items.length));
    items.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
    root.add(mesh);
    return mesh;
  }
  const dummy=new T.Object3D();
  function part(list,parent,x,y,z,w,h,d,color,tilt=0,pitch=0){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(pitch,0,tilt);dummy.updateMatrix();
    list.push([new T.Matrix4().multiplyMatrices(parent.matrix,dummy.matrix),color]);
  }
  const pivot=new T.Object3D();
  // Static bounce along the cream track casing, without a scene light.
  const rails=[];
  for(let i=0;i<4;i++){
    pivot.rotation.y=i*Math.PI/2;pivot.updateMatrix();
    // Inlaid trim and countersunk fasteners. Keep the moving warning
    // plates and the scanner beam clear, and reuse the static rail batch.
    part(rails,pivot,0,.063,5.16,10.34,.004,.104,0x245653);
    part(rails,pivot,0,.064,5.29,10.32,.004,.062,0xcc8b36);
    part(rails,pivot,0,.063,5.91,11.85,.004,.085,0x86613c);
    for(const side of [-1,1]){
      part(rails,pivot,side*5.54,.066,5.55,.51,.005,.51,0x30716c);
      part(rails,pivot,side*5.54,.071,5.55,.26,.005,.26,0xe3ad52);
      for(const x of [1.73,4.71]){
        part(rails,pivot,side*x,.065,5.59,.16,.005,.16,0x935f36);
        part(rails,pivot,side*x,.069,5.59,.116,.004,.075,0xf4d699);
      }
      for(const z of [7,14.9,18.1,26]){
        part(rails,pivot,side*5.71,.044,z,.52,.004,.095,0x594f3a);
        part(rails,pivot,side*5.71,.044,z+.085,.52,.004,.059,0xffeabe);
      }
      part(rails,pivot,side*5.32,.019,16.5,.155,.002,20.98,0x1b2027);
      part(rails,pivot,side*6.04,.016,16.5,.08,.002,20.98,0xffcd78);
    }
  }
  batch(new T.BoxGeometry(),new T.MeshBasicMaterial(),rails);
  const shade=canvas(128,128,c=>{
    const g=c.createRadialGradient(64,64,6,64,64,64);
    g.addColorStop(0,"#1c1024de");g.addColorStop(.5,"#1c10247a");g.addColorStop(1,"#1c102400");
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  const town=market({part,batch,canvas,paint,shade,economy});
  function pool(geo,mat,n) {
    const mesh=own(new T.InstancedMesh(geo,mat,n));
    mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);return mesh;
  }
  const engine=root.getObjectByName("checkout-engine");
  const steam=pool(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({
    color:0xfff1d3,transparent:true,opacity:.42,depthWrite:false
  }),12);
  steam.name="checkout-steam";
  const scraps=pool(new T.PlaneGeometry(),new T.MeshStandardMaterial({map:kraft,side:T.DoubleSide}),10);
  scraps.name="checkout-drift";
  const motes=pool(new T.IcosahedronGeometry(.026),new T.MeshBasicMaterial({
    color:0xffe9ac,transparent:true,opacity:.55,depthWrite:false
  }),64);
  motes.name="checkout-dust";
  function place(mesh){
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++,dummy.matrix);
  }
  function air(time,animate){
    steam.count=scraps.count=motes.count=0;
    if(animate){
      const n=economy?3:6;
      dummy.rotation.set(0,0,0);
      for(let i=0;i<n;i++){
        const age=(time*.29+i/n)%1;
        const size=Math.sin(age*Math.PI)*(.58+age);
        if(engine){
          const angle=engine.rotation.y+age*.58;
          dummy.position.set(48*Math.cos(angle)+1.68*Math.sin(angle),
            engine.position.y+4.25+age*5,-48*Math.sin(angle)+1.68*Math.cos(angle));
          dummy.scale.setScalar(size);
          place(steam);
        }
        dummy.position.copy(town.chimney);
        dummy.position.y+=age*7;
        dummy.position.x+=age*4;
        dummy.scale.setScalar(size*1.4);
        place(steam);
      }
      // Keep drifting receipts outside the square, clear of arrows and carts.
      for(let i=0;i<(economy?4:10);i++){
        const a=i*2.4+time*.058;
        dummy.position.set(40*Math.cos(a),1+Math.sin(2*a+time)*1.8,40*Math.sin(a));
        dummy.rotation.set(time+i,a,time*.7+i);
        dummy.scale.set(.46,1.02,1);
        place(scraps);
      }
      if(!economy){
        dummy.scale.setScalar(1);
        for(let i=0;i<64;i++){
          const a=i*2.4+time*.032,r=7+i%21;
          dummy.position.set(r*Math.sin(a),2.7+2*Math.cos(time*.44+i),r*Math.cos(a));
          place(motes);
        }
      }
    }
    for(const mesh of airPools){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
    }
  }
  const airPools=[steam,scraps,motes];
  const shadows=pool(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}),8);
  shadows.renderOrder=2;
  const paper=createPaperBursts(root,canvas,kraft,foldedBag());
  let prevHits;
  function frame(offset,now,carts,hits,running){
    const animate=running&&!motion.matches;
    air(now*.001,animate);
    town.update(now,animate);
    for(let i=0;i<4;i++){
      const {map,relief}=treads[i];
      relief.offset.y=map.offset.y=offset*lanes[i].outward/6;
    }
    shadows.count=0;
    for(const cart of carts){
      if(!cart?.body||cart.respawnAtMs!=null)continue;
      const pos=cart.mesh?.position;
      if(!pos)continue;
      const hit=hits?.get(cart.slotIndex);
      if(hit&&hit!==prevHits?.get(cart.slotIndex)&&(hit.wasCritical||hit.impactSpeed>=12)&&animate)paper.burst(pos.x,pos.z,now);
      if(pos.y<2&&pos.y>-.2&&Math.max(Math.abs(pos.x),Math.abs(pos.z))<25.3&&shadows.count<8){
        dummy.position.set(pos.x+.16,.053,pos.z+.16);dummy.rotation.set(-Math.PI/2,0,0);
        dummy.scale.set(4.8,4.8,1);dummy.updateMatrix();shadows.setMatrixAt(shadows.count++,dummy.matrix);
      }
    }
    prevHits=hits;
    paper.frame(now,animate);
    shadows.visible=shadows.count>0;
    if(shadows.visible)shadows.instanceMatrix.needsUpdate=true;
  }
  return {frame,economy,applyQualityTier,dispose(){
    applyQualityTier({reflector:false});
    paper.dispose();
    for(const r of resources)r.dispose();
  }};
}
