import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {getSharedDracoLoader} from "../loaders/sharedDracoLoader.js";
import {publicUrl} from "../utils/publicUrl.js";

export function lettering(canvas,own){
  const map=own(new T.CanvasTexture(canvas));
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return map;
}

// Each fruit nest sits on the plank with the peel tip in the shallow cup.
// Leave the empty one in place when Dennis disappears.
export function fruitNest(own){
  const nest=new T.Group();
  function turn(profile,color,metalness,roughness){
    const section=profile.map(([r,y])=>new T.Vector2(r,y));
    const material=own(new T.MeshStandardMaterial({color,metalness,roughness}));
    nest.add(new T.Mesh(own(new T.LatheGeometry(section,48)),material));
  }
  turn([[.144,0],[.155,.002],[.158,.006],[.158,.013],[.151,.016],[.139,.016]],
    0x372725,.08,.75);
  turn([[.147,.01],[.153,.015],[.152,.023],[.148,.027],[.135,.03],[.132,.025],[.119,.023]],
    0xe7b355,.5,.27);
  turn([[.133,.019],[.132,.028],[.126,.036],[.115,.039],[.104,.038],[.095,.033],[.071,.01],[.05,.004],[0,.001]],
    0x176049,.01,.86);
  return nest;
}

export function supervisorBadge({cast,group,box,own}){
  const badge=group(cast.gary.body,.46,-.30,-1.012);
  badge.rotation.y=Math.PI;
  const brass=0xffc456,ink=0x102539;
  function trim(parent,x,y,z,w,h,d,r,color){
    const mesh=box(parent,x,y,z,1,1,1,color,own(new RoundedBoxGeometry(w,h,d,3,r)));
    mesh.material.metalness=.55;
    mesh.material.roughness=.28;
    return mesh;
  }
  const base=cast.gary.base;
  trim(base,0,.52,-.946,1.52,.13,.077,.03,brass);
  trim(base,0,.51,-.984,1.46,.052,.023,.011,ink);
  for(const side of [-1,1]){
    trim(base,side*.52,.61,-.89,.074,.21,.15,.014,ink);
    trim(base,side*.706,.52,-.946,.126,.146,.095,.02,0x382d28);
    trim(badge,side*.17,0,-.068,.048,.235,.145,.012,ink);
  }
  trim(badge,0,0,0,.51,.202,.058,.028,0x845026);
  trim(badge,0,0,.014,.504,.195,.048,.023,brass);
  trim(badge,0,0,.027,.478,.17,.028,.014,ink);

  const c=document.createElement("canvas");
  c.width=1392;c.height=480;
  const g=c.getContext("2d");
  g.beginPath();g.roundRect(0,0,c.width,c.height,27);g.clip();
  const gold=g.createLinearGradient(40,0,150,480);
  gold.addColorStop(0,"#ce872d");
  gold.addColorStop(.28,"#fff2ba");
  gold.addColorStop(.68,"#eab34f");
  gold.addColorStop(1,"#fff2b0");
  g.fillStyle=gold;g.fillRect(0,0,1392,480);
  g.fillStyle="#102539";g.fillRect(0,336,1392,144);
  g.textAlign="center";
  g.font="900 345px Arial";
  g.fillStyle="#fff3be";g.fillText("GARY",696,301,1010);
  g.fillStyle="#301e13";g.fillText("GARY",696,293,1010);
  g.font="bold 105px Arial";g.fillStyle="#ffe5a2";
  g.fillText("S U P E R V I S O R",696,445,1040);
  const face=box(badge,0,0,.0415,.454,.156,1,0xffffff,own(new T.PlaneGeometry()));
  face.material.map=lettering(c,own);
  face.material.alphaTest=.5;
  for(const side of [-1,1]){
    const x=side*.203;
    const pin=box(badge,x,.023,.042,1,1,1,brass,own(new T.CylinderGeometry(.012,.015,.007,24)));
    pin.rotation.x=Math.PI/2;
    pin.material.metalness=.65;
    trim(badge,x,.023,.046,.017,.003,.001,.0004,ink).rotation.z=side*.6;
  }
}

// The cinematic owns one GLB. All shelf copies share its geometry and finish.
export async function loadSoup(own,signal){
  if(signal?.aborted)return null;
  const assets=new Set();
  const images=new Set();
  function dispose(){
    for(const resource of assets)resource.dispose();
    for(const image of images)image.close?.();
    assets.clear();
    images.clear();
  }
  try{
    const loader=new GLTFLoader().setDRACOLoader(getSharedDracoLoader());
    const {scene}=await loader.loadAsync(publicUrl("models/groceries/soup.glb"));
    scene.traverse(o=>{
      if(!o.isMesh)return;
      if(o.geometry)assets.add(o.geometry);
      for(const mat of [].concat(o.material)){
        if(!mat)continue;
        assets.add(mat);
        for(const value of Object.values(mat)){
          if(!value?.isTexture)continue;
          assets.add(value);
          if(value.image)images.add(value.image);
        }
      }
    });
    if(signal?.aborted){
      dispose();
      return null;
    }
    const bounds=new T.Box3().setFromObject(scene,true);
    const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
    const scale=Math.min(.34/size.y,.265/Math.max(size.x,size.z));
    if(!Number.isFinite(scale)||scale<=0)throw new Error("Invalid soup model dimensions");
    scene.scale.setScalar(scale);
    scene.position.set(-center.x,-bounds.min.y,-center.z).multiplyScalar(scale);
    const can=new T.Group();
    can.add(scene);
    own({dispose});
    return can;
  }catch(error){
    dispose();
    if(!signal?.aborted)console.warn("Using fallback for soup",error);
    return null;
  }
}

export async function stockSoup(shelf,own,signal){
  const can=await loadSoup(own,signal);
  if(!can||signal?.aborted)return;
  for(let i=0;i<5;i++){
    const copy=can.clone();
    copy.position.set(0,.92,.29*i-.58);
    copy.rotation.y=-1.25+.13*Math.sin(i*4);
    shelf.add(copy);
  }
}
