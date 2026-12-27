import {roadProps} from "./roadProps.js";
import * as T from "three";
import {createBayScene} from "./principle.js";
import {directRoad,roadBeats,canRadius} from "../ui/roadShots.js";
import {loadSoup} from "./produceProps.js";
import {surface} from "./opening-prints.js";

export function createRoad(canvas,context={},pass=8){
  return createBayScene(canvas,context,pass,{name:"road",direct:directRoad,beats:roadBeats,build});
}

function build({world,own,group,box,cast,pass,signal}){
  const truck=group(world),door=group(truck,0,0,1.66);
  for(const actor of Object.values(cast))truck.add(actor.base);
  const steel=0x334458,amber=0xffac25;
  // Keep the opener's brushed steel grain right down at the can's eye level.
  const panels=[
    box(truck,0,-.1,-1.18,5.91,.2,5.78,steel),
    box(world,0,-.105,5.48,18,.2,7.55,0x535462),
    box(truck,0,1.68,-4.08,5.93,3.36,.12,steel),
  ];
  for(const side of [-1,1])panels.push(box(truck,side*2.94,1.68,-1.18,.12,3.36,5.8,steel));
  for(const panel of panels)panel.receiveShadow=true;
  if(pass>=4){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=768;
    surface(canvas.getContext("2d"),"steel");
    const map=own(new T.CanvasTexture(canvas));
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=8;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.set(2,2);
    for(const {material} of panels)Object.assign(material,{
      map,roughnessMap:map,roughness:.64,metalness:.32,bumpMap:map,bumpScale:.002,
    });
  }
  if(pass===1)box(door,0,1.68,0,5.8,3.36,.078,steel);
  const scanner=group(truck);
  if(pass===1)box(scanner,0,.72,-.42,.115,1.44,.11,steel);
  if(pass===1)box(scanner,0,.87,0,.88,.64,.22,amber);
  if(pass===1)box(scanner,0,1.54,-.18,.83,.65,.08,steel);
  const roll=group(truck);
  const props=pass>1?roadProps({world,truck,scanner,own,group,box,cast,pass}):null;
  if(pass>1){
    const c=document.createElement("canvas");c.width=c.height=128;
    const g=c.getContext("2d"),shade=g.createRadialGradient(64,64,3,64,64,64);
    shade.addColorStop(0,"#000c");shade.addColorStop(1,"#0000");g.fillStyle=shade;g.fillRect(0,0,128,128);
    const contact=box(roll,0,0,0,.28,.39,1,0x080c13,own(new T.PlaneGeometry()));
    contact.material.transparent=true;contact.material.depthWrite=false;
    contact.material.map=own(new T.CanvasTexture(c));
    contact.rotation.x=-Math.PI/2;
    truck.add(contact);
    roll.userData.contact=contact;
  }
  const ready=pass===1?null:loadSoup(own,signal).then(can=>{
    if(!can||signal?.aborted)return;
    props.rattle(can.clone());
    const half=new T.Box3().setFromObject(can,true).getSize(new T.Vector3()).y/2;
    can.rotation.x=Math.PI/2;can.position.z=-half;
    can.children[0].rotation.y=-1.35;
    props.lid(roll,half);
    roll.add(can);
  });
  if(pass===1)box(roll,0,0,0,1,1,1,0xe52218,own(new T.CylinderGeometry(canRadius,canRadius,.34,24))).rotation.x=Math.PI/2;
  if(pass===1){
    for(const side of [-1,1])box(truck,side*3.01,1.76,1.62,.33,3.54,.32,steel);
    box(truck,0,3.51,1.63,6.32,.45,.31,steel);
  }
  return {ready,
    lighting({fill,lamp,key,back}){
      fill.intensity=.87;
      key.intensity=2.24;
      lamp.position.set(.55,3,-.24);
      lamp.color.setHex(0xffdfa4);
      back.color.setHex(0x9ecaff);
    },
    poses:s=>({
      player:[-1.31,-2.57,Math.PI,0],karen:[1.34,-2.89,Math.PI,0],
      wayne:[1.57,-.47,Math.PI,s.check-.049*s.tap],kevin:[-1.48,s.z,Math.PI,s.duck+.028*s.rattle],
    }),
    acting:(id,s)=>({travel:id==="kevin"?-s.enter:0,glance:id==="wayne"?s.eyes:id==="kevin"?s.sway*3:0,
      adjust:id==="wayne"?.045*s.tap:0}),
    pose(s,rim){
      props?.pose(s,rim);
      door.position.y=s.door;truck.rotation.z=s.tip;
      roll.position.set(s.canX,canRadius,s.z);
      roll.rotation.z=s.spin;
      roll.userData.contact?.position.set(s.canX,.007,s.z);
    }
  };
}
