import {buildCupFreightElevator} from "./cupFreightElevator.js";
import {counterSign,policySign,sleevePrint,laminate} from "./refreshmentPrint.js";
import {lettering} from "./produceProps.js";
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {createBayScene} from "./principle.js";
import {loadStockProp} from "./stockProps.js";
import {directRefreshments,refreshmentBeats} from "../ui/refreshmentShots.js";
import {surface} from "./opening-prints.js";

export function createRefreshments(canvas,context={},pass=8){
  return createBayScene(canvas,context,pass,{name:"refreshments",beats:refreshmentBeats,
    direct:steady=>directRefreshments(steady,!steady&&context.flashes!==false),build});
}

function build({world,box,group,cast,pass,own,signal}){
  let ready;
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
  const steam=[];
  const stand=group(world,.52,0,-1.07);
  const policy=group(world,.33,0,3.39);
  policy.scale.setScalar(.78);
  if(pass===1){
    box(stand,0,.45,0,.66,.9,.82,0x295265);
    box(stand,0,.96,0,.8,.12,1,0xebc796);
    box(stand,0,1.18,0,.22,.36,.22,0xeb6046);
    box(stand,.41,2.19,0,.09,.4,2.5,0x216351);
    box(cart,0,0,0,1.54,.1,.85,0xefb54d);
    for(const x of [-.54,-.18,.18,.54])for(const z of [-.18,.18])box(cart,x,.2,z,.27,.34,.27,0xef5676);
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
    function plaque(parent,x,y,z,w,h,print){
      const face=box(parent,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
      face.rotation.y=-Math.PI/2;
      face.material.map=artwork(w/h,print);
      face.material.emissiveMap=face.material.map;
      face.material.emissive.setHex(0x999999);
      const head=own(new T.CylinderGeometry(.021,.025,.012,16));
      for(const side of [-1,1])for(const end of [-1,1]){
        const a=y+side*(h/2-.055),b=z+end*(w/2-.062);
        const stud=box(parent,x-.006,a,b,1,1,1,steel,head);
        stud.rotation.z=Math.PI/2;stud.material.metalness=.64;
        box(parent,x-.013,a,b,.003,.006,.03,ink).rotation.x=.42*side*end;
      }
    }
    // Give the produce display a tiled splashback and a strip light.
    // Leave the cups, signs and sticker as the bright parts of the frame.
    if(pass>=4){
      const enamel=document.createElement("canvas");
      enamel.width=enamel.height=768;
      surface(enamel.getContext("2d"),"tile");
      const tiles=lettering(enamel,own);
      tiles.wrapS=tiles.wrapT=T.RepeatWrapping;
      tiles.repeat.set(4.5,2);
      const wall=box(world,5.49,2.45,.47,.044,4.9,11,0x34646b);
      Object.assign(wall.material,{map:tiles,roughness:.65,bumpMap:tiles,bumpScale:.009});
      for(const y of [.16,3.02])pad(world,5.4,y,.47,.15,.154,10.98,ink);
      pad(world,5.34,2.97,0,.23,.16,3.87,steel);
      const strip=pad(world,5.21,2.94,0,.052,.063,3.61,cream);
      strip.material.emissive.setHex(0xffe8ac);
    }
    const brand=artwork(5.5,sleevePrint);
    const sleeve=own(new T.CylinderGeometry(.138,.116,.164,64,1,true));
    const seam=own(new T.TorusGeometry(.146,.009,8,48));
    const base=own(new T.TorusGeometry(.099,.005,8,48));
    const vessels=[];
    ready=loadStockProp("cup",own,signal).then(model=>{
      if(signal.aborted)return;
      if(model){
        // One shared paper shell. The hand-lettered sleeves stay right-side up
        // on Wayne's tray and upside down on the last cup.
        model.scale.set(.31,.346,.31);
        for(const vessel of vessels)vessel.add(model.clone());
        return;
      }
      const shell=own(new T.CylinderGeometry(.147,.103,.326,48));
      for(const vessel of vessels){
        box(vessel,0,0,0,1,1,1,cream,shell);
      }
    });
    function cup(parent,x,y,z,inverted=false){
      const vessel=group(parent,x,y+.17,z);
      if(inverted)vessel.rotation.x=Math.PI;
      vessels.push(vessel);
      // Rolled paper lip and recessed foot survive the close-up in either orientation.
      box(vessel,0,.164,0,1,1,1,cream,seam).rotation.x=Math.PI/2;
      box(vessel,0,-.162,0,1,1,1,0xe3c79b,base).rotation.x=Math.PI/2;
      if(inverted){
        box(vessel,0,-.157,0,1,1,1,cream,own(new T.CylinderGeometry(.098,.098,.003,48)));
        const overlap=group(vessel,0,0,0);
        overlap.rotation.y=1.04;
        pad(overlap,-.127,0,0,.004,.158,.009,0x93212a,.002).rotation.z=.13;
      }
      box(vessel,0,0,0,1,1,1,0xffffff,sleeve).material.map=brand;
      if(!inverted){
        const drink=box(vessel,0,.164,0,1,1,1,0x421901,own(new T.CylinderGeometry(.14,.14,.006,48)));
        drink.material.roughness=.12;
        box(vessel,0,.168,0,1,1,1,0xbe7a39,own(new T.TorusGeometry(.134,.004,6,48))).rotation.x=Math.PI/2;
      }
    }
    pad(stand,0,.91,0,.78,.12,.97,ink);
    const top=pad(stand,0,.99,0,.8,.06,1,0xffffff);
    const {position,uv}=top.geometry.attributes;
    for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getZ(i),.5+position.getX(i)/.8);
    top.material.map=artwork(1.25,laminate);
    top.receiveShadow=true;
    for(const z of [-.44,.44])pad(stand,-.39,.91,z,.037,.083,.08,steel,.008);
    for(const x of [-.28,.28])for(const z of [-.38,.38]){
      pad(stand,x,.44,z,.074,.88,.074,steel);
      pad(stand,x,.037,z,.085,.074,.085,ink);
    }
    pad(stand,0,.25,0,.71,.072,.91,steel);
    // A stainless return ledge, with a rubber spill mat and two raised guards.
    pad(stand,0,1.023,0,.57,.012,.69,ink,.005);
    for(const side of [-1,1]){
      pad(stand,0,1.047,side*.468,.77,.06,.049,steel,.016);
      for(let i=-2;i<=2;i++)pad(stand,i*.097,1.03,side*.251,.023,.009,.122,steel,.004);
      pad(stand,-.403,.912,side*.31,.016,.046,.102,0xe6aa43,.007);
    }
    cup(stand,0,1.031,0,true);
    pad(stand,.43,1.21,-.31,.085,2.42,.077,steel);
    for(const y of [.25,.91,2.1])pad(stand,.431,y,-.31,.137,.074,.127,ink,.014);
    pad(stand,.43,.049,-.31,.125,.098,.119,ink);
    pad(stand,.437,2.032,.4,.095,.062,2.33,steel);
    pad(stand,.41,2.29,.4,.112,.474,2.53,ink,.047);
    pad(cart,0,0,0,1.55,.065,.843,steel);
    plaque(stand,.348,2.29,.4,2.475,.433,counterSign);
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
    const holder=own(new T.TorusGeometry(.121,.016,8,32));
    for(const x of [-.54,-.18,.18,.54])for(const z of [-.18,.18]){
      box(cart,x,.046,z,1,1,1,ink,holder).rotation.x=Math.PI/2;
      cup(cart,x,.033,z);
    }
    // The hot drinks go with Wayne. The abandoned cup stays cold.
    if(pass>=5){
      const mist=document.createElement("canvas");
      mist.width=96;mist.height=160;
      const pen=mist.getContext("2d");
      for(let y=0;y<160;y++){
        const t=1-y/160,x=48+Math.sin(8*t)*14,r=8+24*t;
        const shade=pen.createLinearGradient(x-r,0,x+r,0);
        shade.addColorStop(0,"#fff0");shade.addColorStop(.5,"#fff");shade.addColorStop(1,"#fff0");
        pen.fillStyle=shade;pen.globalAlpha=.4*Math.sin(Math.PI*t);
        pen.fillRect(0,y,96,1);
      }
      const material=own(new T.SpriteMaterial({map:lettering(mist,own),transparent:true,depthWrite:false}));
      for(const z of [-.18,.18])for(const x of [-.54,-.18,.18,.54]){
        const wisp=new T.Sprite(material);
        wisp.position.set(x,.565,z);
        cart.add(wisp);steam.push(wisp);
      }
    }
    const board=group(policy,0,1.37,0);
    pad(board,0,0,0,.11,1.49,2.02,red,.052);
    plaque(board,-.059,0,0,1.985,1.445,policySign);
    for(const z of [-.72,.72]){
      pad(board,.024,-.94,z,.086,.86,.085,steel);
      pad(board,0,-1.326,z,.75,.088,.136,ink);
      for(const y of [-1.249,-.78])pad(board,.024,y,z,.145,.071,.151,red,.012);
    }
  }
  const wash=new T.PointLight(0xffcd8c,pass>=3?7:0,5);
  wash.position.set(-.11,2.61,-1.84);world.add(wash);
  const aisle=new T.PointLight(0x70d4ff,pass>=3?6:0,4);
  aisle.position.set(1.48,2.84,1.08);world.add(aisle);
  return {
    ready,
    lighting({fill,key,lamp}){
      fill.intensity=.89;
      key.color.setHex(0xfff1df);
      key.intensity=2.32;
      lamp.position.set(4.75,2.72,0);
      lamp.color.setHex(0xafecff);
      lamp.intensity=9;
    },
    dispose(){
      if(lift)lift.doors.group.add(lift.doors.left,lift.doors.right);
      lift?.dispose();
    },
    poses(s){
      return {gary:[-.35-s.leave,1.38,Math.PI/2,s.pride],
        wayne:[-.82,-2.96+s.serve,Math.PI,0],kevin:[-3.48+s.drift,-.67+s.drift*.26,-1.42-s.turn*.44,-s.doubleTake],
        karen:[-7.68,1.55,-Math.PI/2,0],player:[-7.68,-.83,-Math.PI/2,0]};
    },
    acting(id,s){
      if(id==="kevin")return {travel:s.drift*1.033,glance:s.check+s.look,steer:-.39*s.turn,adjust:s.doubleTake*.39};
      if(id==="wayne")return {travel:s.serve,glance:-.28};
      return {travel:id==="gary"?s.leave:0};
    },
    pose(s,rim){
      ceiling.castShadow=false;
      // Follow Kevin's gaze from the coffee to the name sticker.
      if(pass>=3){
        // Let the machine light die away as the sticker comes into focus.
        wash.intensity=9-5.5*s.focus;
        aisle.intensity=5+5.5*s.focus;
      }
      for(const [i,wisp] of steam.entries()){
        const phase=i*2.4+(s.steady?0:s.t*4);
        const h=.43+.09*Math.sin(phase);
        wisp.position.y=.366+h/2;
        wisp.scale.set(i%2?.21:-.21,h,1);
      }
      // The front edge of the loaded tray dips as Wayne starts to roll.
      cart.rotation.x=s.tray;
      doors.forEach((door,i)=>door.position.z=1.83+(2*i-1)*(1.3+s.door*2.57));
      rim.color.setHex(0x006aff);
      rim.position.set(-1,2.2,-2+4*s.sweep);
      rim.intensity=pass>=3?54*s.blue:0;
    }
  };
}
