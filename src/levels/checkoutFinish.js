import { market, foldedBag } from "./checkoutMarket.js";
import * as T from "three";

import { getQualityTier } from "../utils/qualityMode.js";
export function finishCheckout(root, lanes) {
  const tier = getQualityTier();
  const low = tier === "low", economy = low || tier === "medium";
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const resources = new Set(), treads = [];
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
      const lit=next;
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
        fade.addColorStop(0,"#fff1bf05");fade.addColorStop(.36,"#ffefc15a");fade.addColorStop(.82,"#fffbd600");
        c.fillStyle=fade;c.filter="blur("+Math.round(w*.012)+"px)";
        for(let j=0;j<4;j++)c.fillRect(w*(.43+.115*j),.06*h,.096*w,.78*h);
      c.restore();
      lit.roughness=.23;
    }
  }
  const rubber=canvas(512,256,(c,w,h)=>{
    c.fillStyle="#303d46"; c.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=4){
      c.fillStyle=x%16?"#172433":"#101c26"; c.fillRect(x,0,1,h);
      c.fillStyle="#81929b55"; c.fillRect(x+1,0,1,h);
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
      for(const x of [14,480]){
        c.fillStyle="#e3ae57"; c.fillRect(x,y+6,18,5);
      }
    }
  });
  lanes.forEach((lane)=>{
    const belt=lane.belt;
    const map=own(rubber.clone());
    map.wrapT=T.RepeatWrapping;map.repeat.y=3.5;
    treads.push(map);
    finish(belt,{map,color:new T.Color(0xffffff),roughness:.46});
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
  const shops=[];
  const paint=canvas(256,256,(c,w,h)=>{
    c.fillStyle="#fff8ec";c.fillRect(0,0,w,h);grain(c,w,h,6000,3);
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,"#521b3544");g.addColorStop(.2,"#fff9bd22");g.addColorStop(1,"#42172355");
    c.fillStyle=g;c.fillRect(0,0,w,h);
  });
  root.traverse(obj=>{
    if(obj.userData.shopHeight)shops.push(obj);
    if(!obj.isMesh)return;
    const m=obj.material;
    if(obj.userData.wrapper)finish(obj,{map:kraft});
    if(obj.userData.facade)finish(obj,{map:paint,roughness:.49});
    if(obj.userData.tile){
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
      finish(obj,{map,roughness:.31,color:new T.Color(0xbebdb8)});
    }
  });
  // Paint, enamel and the arcade use instanced geometry in arena coordinates.
  function batch(geo,mat,items){
    const mesh=own(new T.InstancedMesh(geo,mat,items.length));
    items.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
    root.add(mesh);
    return mesh;
  }
  const dummy=new T.Object3D(), fronts=[],arcade=[],posts=[],ads=[];
  function part(list,parent,x,y,z,w,h,d,color,tilt=0){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(0,0,tilt);dummy.updateMatrix();
    list.push([new T.Matrix4().multiplyMatrices(parent.matrix,dummy.matrix),color]);
  }
  const cream=0xffe4af,red=0xb7293c,gold=0xf6b448,teal=0x206062;
  for(const [i,shop] of shops.entries()){
    shop.updateMatrix();
    const h=shop.userData.shopHeight;
    part(fronts,shop,0,h+.45,.2,14.4,.22,7.3,teal);
    if(i%2){
      for(let j=-2;j<=2;j++){
        part(fronts,shop,j*1.8,h-1.16,3.42,1.51,1.65,.2,teal);
        part(fronts,shop,j*1.8,h-1.15,3.55,1.26,1.42,.1,gold);
        part(fronts,shop,j*1.8,h-1.15,3.62,.085,1.42,.06,cream);
      }
    }
    part(fronts,shop,0,h-2.43,3.61,10,.17,.38,gold);
    for(const side of [-1,1]){
      part(fronts,shop,side*5,h-1.13,3.61,.32,2.75,.38,teal);
      part(fronts,shop,side*5,h-1.13,3.82,.14,2.21,.06,cream);
    }
    // A deep illuminated rooftop blade rises above the play surface.
    if(i%2===0 && i%3!==0){
      for(const x of [-3,3])part(posts,shop,x,h+2,3.12,.28,4,.32,teal);
      part(posts,shop,0,h+4,3.12,9.4,3.8,.42,gold);
      part(ads,shop,0,h+4,3.35,9.13,3.54,1,0xffffff);
    }
  }
  const solid=()=>new T.MeshStandardMaterial({map:paint,roughness:.5});
  batch(new T.BoxGeometry(),solid(),fronts);
  batch(new T.BoxGeometry(),solid(),posts);
  const pivot=new T.Object3D();
  for(let i=0;i<48;i++){
    pivot.rotation.y=i*Math.PI/24;pivot.updateMatrix();
    const y=2+4*Math.sin(i*1.73)+2*Math.cos(i*.85);
    const roof=y-2;
    const tint=[0x8fb8ac,0xe3b28b,0xc58671,0x7fa19c][i%4];
    part(arcade,pivot,0,roof/2-7,-119,15.62,14+roof,6,tint);
    part(arcade,pivot,0,roof+.18,-119,15.7,.42,6.6,cream);
    if(i%3)part(arcade,pivot,-2,roof+1,-119,6,1.8,4,tint);
    for(let j=-2;j<=2;j++)part(arcade,pivot,j*2.8,roof-1.9,-115.92,1.52,2.1,.2,j%2?gold:cream);
  }
  batch(new T.BoxGeometry(),new T.MeshBasicMaterial({map:paint}),arcade);

  // Static bounce along the cream track casing, without a scene light.
  const rails=[];
  for(let i=0;i<4;i++){
    pivot.rotation.y=i*Math.PI/2;pivot.updateMatrix();
    for(const side of [-1,1]){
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
  market({shops,part,batch,canvas,paint,shade,ads,economy});
  function pool(geo,mat,n) {
    const mesh=own(new T.InstancedMesh(geo,mat,n));
    mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);return mesh;
  }
  const shadows=pool(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}),8);
  shadows.renderOrder=2;
  const ticket=canvas(128,256,(c,w,h)=>{
    c.fillStyle="#fff6d8";c.fillRect(0,0,w,h);c.fillStyle="#b71f39";c.font="bold 30px Georgia";c.fillText("SALE",19,38);
    c.fillStyle="#352932";for(let y=52;y<190;y+=13){c.fillRect(10,y,30+rand()*43,4);c.fillRect(95,y,22,4);}
    for(let x=14;x<112;x+=4)c.fillRect(x,205,rand()*3,33);
  });
  const curl=new T.PlaneGeometry(1,1,1,10);
  const p=curl.attributes.position;
  for(let i=0;i<p.count;i++){
    const a=p.getY(i)*3.6;
    p.setY(i,Math.sin(a)/3.6);p.setZ(i,Math.cos(a)/3.6);
  }
  curl.computeVertexNormals();
  const capacity=low?4:economy?8:16;
  const slips=pool(curl,new T.MeshStandardMaterial({map:ticket,side:T.DoubleSide}),capacity);
  const scraps=pool(new T.BoxGeometry(),new T.MeshStandardMaterial({map:kraft}),capacity);
  const bags=pool(foldedBag(),new T.MeshStandardMaterial({map:kraft,color:0xeab36b,side:T.DoubleSide,roughness:.85}),2);
  const colors=[new T.Color(cream),new T.Color(red),new T.Color(teal),new T.Color(gold)];
  const bursts=[{time:-Infinity,x:0,z:0},{time:-Infinity,x:0,z:0}];
  let cursor=0,prevHits;
  function burst(x,z,time){
    const b=bursts[cursor++%2];b.time=time;b.x=x;b.z=z;
  }
  function frame(offset,now,carts,hits,running){
    const animate=running&&!motion.matches;
    if(!animate)for(const b of bursts)b.time=-Infinity;
    for(let i=0;i<4;i++)treads[i].offset.y=offset*lanes[i].outward/6;
    shadows.count=slips.count=scraps.count=bags.count=0;
    for(const cart of carts){
      if(!cart?.body||cart.respawnAtMs!=null)continue;
      const pos=cart.mesh?.position;
      if(!pos)continue;
      const hit=hits?.get(cart.slotIndex);
      if(hit&&hit!==prevHits?.get(cart.slotIndex)&&(hit.wasCritical||hit.impactSpeed>=12)&&animate)burst(pos.x,pos.z,now);
      if(pos.y<2&&pos.y>-.2&&Math.max(Math.abs(pos.x),Math.abs(pos.z))<25.3&&shadows.count<8){
        dummy.position.set(pos.x+.16,.053,pos.z+.16);dummy.rotation.set(-Math.PI/2,0,0);
        dummy.scale.set(4.8,4.8,1);dummy.updateMatrix();shadows.setMatrixAt(shadows.count++,dummy.matrix);
      }
    }
    prevHits=hits;
    if(animate)for(const b of bursts){
      const t=(now-b.time)/1450;
      if(t<0||t>=1)continue;
      for(let i=0;i<capacity;i++){
        const a=i*2.4,r=(2+i%5)*Math.sqrt(t),s=Math.min(1,(1-t)*5);
        dummy.position.set(b.x+r*Math.cos(a),.42+(8+i%6)*t*(1-t),b.z+r*Math.sin(a));
        dummy.rotation.set(t*5+a,a+t*4,Math.sin(a+t*6));
        {
          // Lighter coupons drift farther and rotate slowly after the apex.
          dummy.position.x+=t*Math.sin(a+t*7)*1.18;
          dummy.position.z+=t*Math.cos(a+t*5)*.82;
          if(i===0){
            dummy.position.y+=.43*Math.sin(Math.PI*t);
            dummy.rotation.set(.3*Math.sin(t*6),t*3,.5*Math.sin(t*4));
            dummy.scale.set(.72*s,.84*s,.72*s);
            dummy.updateMatrix();bags.setMatrixAt(bags.count++,dummy.matrix);
            continue;
          }
          if(i%2){
            dummy.rotation.set(.75*Math.sin(t*8+a),a+t*2,.65*Math.sin(t*10+a));
            dummy.position.y+=.3*Math.sin(t*11+a)*Math.sin(Math.PI*t);
          }
        }
        const mesh=i%2?slips:scraps;
        if(i%2)dummy.scale.set(.38*s,(i%4===1?1.25:.55)*s,s);
        else {
          dummy.scale.set(.24*s,.17*s,.04*s);
          mesh.setColorAt(mesh.count,colors[(i/2)%4]);
        }
        dummy.updateMatrix();mesh.setMatrixAt(mesh.count++,dummy.matrix);
      }
    }
    bags.visible=bags.count>0;
    if(bags.visible)bags.instanceMatrix.needsUpdate=true;
    shadows.visible=shadows.count>0;slips.visible=slips.count>0;scraps.visible=scraps.count>0;
    if(shadows.visible)shadows.instanceMatrix.needsUpdate=true;
    if(slips.visible){slips.instanceMatrix.needsUpdate=true;scraps.instanceMatrix.needsUpdate=true;if(scraps.instanceColor)scraps.instanceColor.needsUpdate=true;}
  }
  return {frame,dispose(){for(const r of resources)r.dispose();}};
}
