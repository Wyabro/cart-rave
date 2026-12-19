import * as T from "three";
import { getQualityTier } from "../utils/qualityMode.js";

// Two recyclable bursts. Checkout supplies its own bag geometry and kraft map.
// The arena owns textures it creates through canvas().
export function createPaperBursts(root, canvas, kraft = null, bagGeometry = null) {
  const dummy = new T.Object3D();
  let seed = 19;
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  function pool(geo,mat,n) {
    const mesh = new T.InstancedMesh(geo,mat,n);
    mesh.userData.warmupInstance = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  }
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
  const slips=pool(curl,new T.MeshStandardMaterial({map:ticket,side:T.DoubleSide}),16);
  const scraps=pool(new T.BoxGeometry(),new T.MeshStandardMaterial({map:kraft}),16);
  const bags=bagGeometry && pool(bagGeometry,new T.MeshStandardMaterial({map:kraft,color:0xeab36b,side:T.DoubleSide,roughness:.85}),2);
  slips.name="sale-receipts";
  scraps.name="carton-scraps";
  const colors=[0xffe4af,0xb7293c,0x206062,0xf6b448].map(hex=>new T.Color(hex));
  // Seed instance colors before the first draw, including the loading pass.
  scraps.setColorAt(0,colors[0]);
  const meshes=bags?[slips,scraps,bags]:[slips,scraps];
  const bursts=[{time:-Infinity,x:0,y:0,z:0},{time:-Infinity,x:0,y:0,z:0}];
  let cursor=0;
  function burst(x,z,time,y=0){
    const b=bursts[cursor++%2];
    b.time=time;b.x=x;b.y=y;b.z=z;
  }
  function frame(now,animate){
    if(!animate)for(const b of bursts)b.time=-Infinity;
    for(const mesh of meshes)mesh.count=0;
    const tier=getQualityTier();
    const capacity=tier==="low"?4:tier==="medium"?8:16;
    if(animate)for(const b of bursts){
      const t=(now-b.time)/1450;
      if(t<0||t>=1)continue;
      for(let i=0;i<capacity;i++){
        const a=i*2.4,r=(2+i%5)*Math.sqrt(t),s=Math.min(1,(1-t)*5);
        dummy.position.set(b.x+r*Math.cos(a),b.y+.42+(8+i%6)*t*(1-t),b.z+r*Math.sin(a));
        dummy.rotation.set(t*5+a,a+t*4,Math.sin(a+t*6));
        {
          // Lighter coupons drift farther and rotate slowly after the apex.
          dummy.position.x+=t*Math.sin(a+t*7)*1.18;
          dummy.position.z+=t*Math.cos(a+t*5)*.82;
          if(bags && i===0){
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
    for(const mesh of meshes){
      mesh.visible=mesh.count>0;
      if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
    }
    if(scraps.visible)scraps.instanceColor.needsUpdate=true;
  }
  function dispose(){
    for(const mesh of meshes){
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }
  return {burst,frame,dispose};
}
