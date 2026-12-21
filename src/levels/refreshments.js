import {buildCupFreightElevator} from "./cupFreightElevator.js";
import {lettering} from "./produceProps.js";
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {createBayScene} from "./principle.js";
import {directRefreshments,refreshmentBeats} from "../ui/refreshmentShots.js";

export function createRefreshments(canvas,context={},pass=8){
  return createBayScene(canvas,context,pass,{name:"refreshments",beats:refreshmentBeats,
    direct:steady=>directRefreshments(steady,!steady&&context.flashes!==false),build});
}

function build({world,box,group,cast,pass,own}){
  const ceiling=box(world,0,5.17,0,23,.14,18,0x384359);
  for(const x of [-3,0,3])for(const z of [-2,2]){
    box(world,x,4.94,z,.72,.13,2.18,0x1d3343);
    for(const side of [-1,1])box(world,x+.181*side,4.85,z,.105,.068,2,0xffffdd).material.emissive.setHex(0xffe6c3);
  }
  for(const side of [-1,1]){
    box(world,-5.24,2.3,1.83+side*5.17,.22,4.6,5,0x284658);
    box(world,-5.12,1.8,1.83+side*2.68,.18,3.6,.116,0xeab445);
  }
  box(world,-10.65,2.5,0,.14,5,18,0x1a3445);
  for(let i=-6;i<=6;i++)box(world,-10.53,2.51,i,.13,5,.04,0x3b5466);
  box(world,0,2.48,7.31,23,5.18,.14,0x224b52);
  const doors=[-1,1].map(()=>group(world,-5.47,0,1.83));
  for(const door of doors)box(door,0,1.8,0,.11,3.6,2.6,0x566477);
  const lift=pass===1?null:buildCupFreightElevator();
  if(lift){
    for(const [i,leaf] of [lift.doors.left,lift.doors.right].entries()){
      leaf.position.set(.07,0,0);leaf.rotation.y=-Math.PI/2;
      leaf.scale.set(1.625,1.14,1);
      doors[i].add(leaf);
    }
  }
  const cart=group(cast.wayne.body,0,-.075,-1.49);
  const stand=group(world,.52,0,-1.07);
  const policy=group(world,.33,0,3.39);
  policy.scale.setScalar(.78);
  if(pass===1){
    box(stand,0,.5,0,.69,1,.85,0x295265);
    box(stand,0,1.18,0,.22,.36,.22,0xeb6046);
    box(stand,.41,2.19,0,.09,.4,2.5,0x216351);
    box(cart,0,0,0,1.54,.1,.85,0xefb54d);
    for(const x of [-.55,-.18,.18,.55])box(cart,x,.22,0,.27,.36,.27,0xef5676);
    box(policy,0,1.37,0,.1,1.46,1.96,0xc73224);
  }else{
    const ink=0x122943,cream=0xfff3d8,steel=0x839cac,red=0xcc3235;
    function pad(parent,x,y,z,w,h,d,color,r=.022){
      const block=box(parent,x,y,z,1,1,1,color,own(new RoundedBoxGeometry(w,h,d,2,r)));
      if(color===steel){block.material.metalness=.55;block.material.roughness=.29;}
      return block;
    }
    function artwork(aspect,draw){
      const canvas=document.createElement("canvas");
      canvas.width=1536;canvas.height=Math.round(1536/aspect);
      draw(canvas.getContext("2d"),canvas.width,canvas.height);
      return lettering(canvas,own);
    }
    function plaque(parent,x,y,z,w,h,lines,background){
      const face=box(parent,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
      face.rotation.y=-Math.PI/2;
      face.material.map=artwork(w/h,(g,W,H)=>{
        g.fillStyle=background;g.fillRect(0,0,W,H);
        g.strokeStyle=g.fillStyle="#fff1cb";g.lineWidth=9;
        g.strokeRect(22,22,W-44,H-44);
        g.textAlign="center";g.textBaseline="middle";
        const step=(H-84)/lines.length;
        lines.forEach((line,i)=>{
          if(i===0&&lines.length>1){
            g.fillRect(41,40,W-82,step);
            g.fillStyle=background;
          }else g.fillStyle="#fff1cb";
          g.font="900 "+step*.88+"px Arial";
          g.fillText(line,W/2,42+(i+.55)*step,W-139);
        });
      });
      face.material.emissiveMap=face.material.map;
      face.material.emissive.setHex(0x999999);
    }
    const brand=artwork(5.5,(g,W,H)=>{
      g.fillStyle="#b01d35";g.fillRect(0,0,W,H);
      g.fillStyle="#ffcf60";
      for(const y of [8,H-18])g.fillRect(0,y,W,10);
      for(const x of [W/4,3*W/4]){
        g.fillStyle="#fff2ce";g.textAlign="center";g.font="900 78px Arial";
        g.fillText("CART",x,125);g.fillText("CAFÉ",x,209);
        for(const side of [-1,1]){
          g.fillStyle="#ffca52";
          for(let i=-1;i<=1;i++)g.fillRect(x+side*140,131+i*25,side*(112-i*17),12);
        }
      }
    });
    const sleeve=own(new T.CylinderGeometry(.138,.116,.164,64,1,true));
    const shell=own(new T.CylinderGeometry(.147,.103,.326,48));
    const lip=own(new T.TorusGeometry(.147,.011,10,48));
    function cup(parent,x,y,z,inverted=false){
      const vessel=group(parent,x,y+.17,z);
      if(inverted)vessel.rotation.x=Math.PI;
      box(vessel,0,0,0,1,1,1,cream,shell);
      box(vessel,0,.163,0,1,1,1,cream,lip).rotation.x=Math.PI/2;
      box(vessel,0,-.16,0,1,1,1,cream,own(new T.TorusGeometry(.099,.006,8,44))).rotation.x=Math.PI/2;
      box(vessel,0,0,0,1,1,1,0xffffff,sleeve).material.map=brand;
      if(!inverted){
        const drink=box(vessel,0,.164,0,1,1,1,0x421901,own(new T.CylinderGeometry(.14,.14,.006,48)));
        drink.material.roughness=.12;
        box(vessel,0,.168,0,1,1,1,0xbe7a39,own(new T.TorusGeometry(.134,.004,6,48))).rotation.x=Math.PI/2;
      }
    }
    pad(stand,0,.91,0,.78,.12,.97,ink);
    pad(stand,0,.99,0,.8,.06,1,0xa1967f);
    for(const x of [-.28,.28])for(const z of [-.38,.38]){
      pad(stand,x,.44,z,.074,.88,.074,steel);
      pad(stand,x,.037,z,.085,.074,.085,ink);
    }
    pad(stand,0,.25,0,.71,.072,.91,steel);
    cup(stand,0,1.02,0,true);
    pad(stand,.43,1.21,-.31,.085,2.42,.077,steel);
    pad(stand,.41,2.29,.4,.112,.474,2.53,ink,.047);
    pad(cart,0,0,0,1.55,.065,.843,steel);
    plaque(stand,.348,2.29,.4,2.475,.433,["STAFF REFRESHMENTS"],"#104839");
    pad(stand,0,.874,0,.736,.046,.951,0xe3a547);
    for(const side of [-1,1]){
      pad(cart,side*.763,.122,0,.039,.026,.87,0xeaad44);
      pad(cart,0,.13,side*.428,1.54,.018,.036,0xeaad44);
      pad(cart,side*.763,.052,0,.041,.116,.89,ink);
      pad(cart,0,.054,side*.428,1.55,.12,.039,ink);
      pad(cart,side*.56,-.071,.37,.078,.091,.97,steel);
      pad(cart,side*.56,.215,.54,.076,.623,.083,steel);
      pad(cart,side*.56,.52,.64,.09,.08,.26,ink);
    }
    for(const x of [-.54,-.18,.18,.54])for(const z of [-.18,.18])cup(cart,x,.033,z);
    const board=group(policy,0,1.37,0);
    pad(board,0,0,0,.11,1.49,2.02,red,.052);
    plaque(board,-.059,0,0,1.985,1.445,["UNAUTHORIZED","PRODUCE","CONSUMPTION IS A","DISCIPLINARY","OFFENSE"],"#9e1827");
    for(const z of [-.72,.72]){
      pad(board,.024,-.94,z,.086,.86,.085,steel);
      pad(board,0,-1.326,z,.75,.088,.136,ink);
    }
  }
  const wash=new T.PointLight(0xffcd8c,pass>=3?7:0,5);
  wash.position.set(-.11,2.61,-1.84);world.add(wash);
  const aisle=new T.PointLight(0x70d4ff,pass>=3?6:0,4);
  aisle.position.set(1.48,2.84,1.08);world.add(aisle);
  return {
    dispose(){
      if(lift)lift.doors.group.add(lift.doors.left,lift.doors.right);
      lift?.dispose();
    },
    poses(s){
      return {gary:[-.35-s.leave,1.38,Math.PI/2,s.pride],
        wayne:[-.82,-2.96+s.serve,Math.PI,0],kevin:[-3.48+s.drift,-.67+s.drift*.26,-1.42-s.turn*.44,0],
        karen:[-7.68,1.55,-Math.PI/2,0],player:[-7.68,-.83,-Math.PI/2,0]};
    },
    acting(id,s){
      if(id==="kevin")return {travel:s.drift*1.033,glance:s.check+s.look,steer:-.39*s.turn};
      if(id==="wayne")return {travel:s.serve,glance:-.28};
      return {travel:id==="gary"?s.leave:0};
    },
    pose(s,rim){
      ceiling.castShadow=false;
      doors.forEach((door,i)=>door.position.z=1.83+(2*i-1)*(1.3+s.door*2.57));
      rim.color.setHex(0x006aff);
      rim.position.set(-1,2.2,-2+4*s.sweep);
      rim.intensity=pass>=3?54*s.blue:0;
    }
  };
}
