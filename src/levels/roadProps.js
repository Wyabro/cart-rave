import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {canRadius} from "../ui/roadShots.js";
import {lettering} from "./produceProps.js";
import {cupPlayerName} from "../progression/cupPlayerName.js";
import {checkoutSign,scannerMap} from "../modes/checkoutArt.js";

export function roadProps({world,truck,scanner,lanes,own,group,box,cast,pass}){
  const ink=0x101d2d,metal=0x879baa,orange=0xf58528,white=0xffedc7;
  function trim(parent,x,y,z,w,h,d,color,r=.018){
    const m=box(parent,x,y,z,1,1,1,color,own(new RoundedBoxGeometry(w,h,d,2,r)));
    if(color===metal||color===orange){m.material.metalness=.38;m.material.roughness=.34;}
    return m;
  }
  function page(parent,x,y,z,w,h,map){
    const plane=box(parent,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    plane.material.map=map;plane.material.alphaTest=.35;
    return plane;
  }
  function print(w,h,draw){
    const c=document.createElement("canvas");
    c.width=w;c.height=h;draw(c.getContext("2d"),w,h);
    return lettering(c,own);
  }
  function label(parent,x,y,z,w,h,str,bg="#102233",fg="#fff1bf"){
    const map=print(1280,Math.round(1280*h/w),(g,a,b)=>{
      g.fillStyle=bg;g.fillRect(0,0,a,b);g.fillStyle=fg;
      g.font="900 "+b*.77+"px Arial";g.textAlign="center";g.fillText(str,a/2,b*.78,a*.93);
    });
    return page(parent,x,y,z,w,h,map);
  }
  const slats=[];
  for(let i=0;i<16;i++){
    const slat=group(truck);
    trim(slat,0,0,0,5.84,.209,.059,i%2?0x96aabc:0x91a4b6,.009);
    box(slat,0,-.09,.031,5.8,.015,.007,ink);
    for(const side of [-1,1])box(slat,side*2.46,0,.033,.44,.062,.009,i%2?white:orange);
    if(i===0){
      trim(slat,0,-.061,.039,5.85,.09,.08,ink);
      trim(slat,0,.027,.076,.51,.071,.11,orange);
    }
    slats.push(slat);
  }
  for(const side of [-1,1]){
    const x=side*2.98;
    trim(truck,x,1.73,1.64,.23,3.53,.23,metal);
    trim(truck,x,1.63,1.76,.115,3.23,.048,ink);
    for(const y of [.25,.43,2.88,3.06]){
      const lamp=trim(truck,x,y,1.79,.09,.136,.06,0xff4430);
      lamp.material.emissive.setHex(0xff2418);
    }
    for(let j=0;j<9;j++)box(truck,side*2.857,1.63,1.33-j*.61,.047,3.26,.064,metal);
    for(const y of [.34,1.31,2.71])trim(truck,side*2.79,y,-1.22,.094,.113,5.51,y<1?orange:ink);
    for(let i=0;i<13;i++)box(truck,side*2.56,.004,1.49-i*.44,.087,.007,.32,orange);
  }
  trim(truck,0,3.45,1.63,6.17,.39,.29,ink);
  label(truck,0,3.45,1.783,3.88,.32,"03   /   CART RAVE   •   EXPRESS");
  for(let i=-5;i<=5;i++)box(truck,i*.49,.001,-1.18,.012,.002,5.72,ink);
  for(let i=-4;i<=4;i++)box(truck,i*.63,1.61,-3.975,.052,3.2,.076,metal);
  for(const y of [1.1,2.56])trim(truck,0,y,-3.93,5.72,.086,.077,orange);
  for(const z of [-3.5,-1.66,1.24]){
    trim(truck,0,3.25,z,5.79,.093,.187,ink);
    const tube=trim(truck,0,3.19,z,4.84,.04,.13,white);
    tube.material.emissive.setHex(0xffe6b5);
  }
  // A cantilever holds the scanner above the route between the axles.
  trim(scanner,0,.036,-.44,.54,.072,.39,ink);
  trim(scanner,0,.89,-.47,.113,1.74,.122,metal);
  trim(scanner,0,.77,-.24,.16,.19,.48,ink);
  trim(scanner,0,.825,0,.906,.609,.269,orange,.061);
  trim(scanner,0,.83,.126,.847,.54,.074,ink,.036);
  trim(scanner,0,.493,0,.61,.09,.27,ink);
  const emitter=trim(scanner,0,.461,.039,.354,.053,.204,0xff3123);
  trim(scanner,.487,.064,0,.1,.128,.582,orange);
  const list=group(scanner,0,1.608,-.22);
  trim(list,0,0,0,.959,.926,.093,ink,.048);
  trim(list,0,0,.048,.902,.86,.028,metal);
  trim(list,0,.429,.09,.27,.093,.075,orange);
  const flip=group(scanner,0,.789,.17);
  trim(flip,0,0,0,.709,.33,.022,ink);
  const face=print(1024,420,(g,w,h)=>{
    g.fillStyle="#102536";g.fillRect(0,0,w,h);
    g.font="900 258px Arial";g.textAlign="center";g.fillStyle="#ffeeac";
    g.fillText("SOUP",512,313);
  });
  page(scanner,0,1.062,.165,.541,.098,face);
  const digits=(n,color)=>print(960,440,(g,w,h)=>{
    g.fillStyle="#0b1721";g.fillRect(0,0,w,h);
    g.fillStyle=color;g.textAlign="center";g.font="900 517px Arial";
    g.fillText(n,480,406,763);
    g.fillStyle="#0c1421";g.fillRect(0,216,w,8);
  });
  page(flip,0,0,.012,.703,.324,digits("46","#ffce63"));
  page(flip,0,0,-.012,.703,.324,digits("47","#8bffab")).rotation.x=Math.PI;
  for(const side of [-1,1])trim(scanner,side*.382,.79,.178,.041,.062,.051,metal);
  const roster=print(1200,1120,(g,w,h)=>{
    g.fillStyle="#fff5da";g.fillRect(0,0,w,h);g.fillStyle="#17334d";g.fillRect(0,0,w,245);
    g.font="900 148px Arial";g.textAlign="center";g.fillStyle="#fff7d2";g.fillText("MANIFEST",600,187,1090);
    const names=[cupPlayerName(), "KAREN","WAYNE","KEVIN"];
    names.forEach((name,i)=>{
      const y=280+i*203;
      g.fillStyle=i===3?"#ffdb80":"#eae3ce";g.fillRect(24,y,1152,184);
      g.fillStyle="#142d45";g.textAlign="left";g.font="900 135px Arial";g.fillText(name,68,y+141,795);
      g.strokeStyle="#234255";g.lineWidth=10;g.strokeRect(987,y+32,118,118);
      if(i<3){g.fillStyle="#0b7049";g.font="bold 170px Arial";g.fillText("✓",970,y+155);}
    });
  });
  page(list,0,0,.064,.864,.808,roster);
  const beam=box(scanner,0,.219,0,.017,.43,.37,0x46ffbe);
  beam.material.transparent=true;beam.material.depthWrite=false;
  beam.material.emissive.setHex(0x31ff8d);
  const glow=new T.PointLight(0x5eff95,0,1.1);
  glow.position.set(0,.357,.223);scanner.add(glow);
  // A short splash guard masks the loose can until it clears the side of the cart.
  trim(cast.kevin.base,0,.204,-.225,.91,.274,.036,ink);
  trim(cast.kevin.base,0,.316,-.246,.938,.055,.048,metal);
  for(const x of [-.38,.38])trim(cast.kevin.base,x,.379,-.225,.052,.167,.045,metal);
  const loose=group(cast.kevin.body,-.49,.8,-.47);
  const check=group(list,.327,-.291,.07);
  for(const [x,y,w,r] of [[-.025,0,.062,-.81],[.016,.017,.117,.93]]){
    trim(check,x,y,0,w,.025,.013,0x13734a,.005).rotation.z=r;
  }
  for(const side of [-1,1]){
    const edge=side*4.17;
    box(world,edge,2.5,1.24,2.11,5,.31,0x254965);
    for(let j=0;j<15;j++)box(world,edge,.29*j,1.407,2.11,.023,.03,ink);
    trim(world,side*3.24,.62,2.04,.18,1.24,.19,orange);
    for(const y of [.37,.81])trim(world,side*3.24,y,2.04,.19,.181,.201,ink);
    for(let i=0;i<6;i++)box(world,side*2.75,.001,2.24+i*.95,.084,.007,.64,0xffcf58);
  }
  box(lanes,0,-.1,0,18,.2,14,0x171431).receiveShadow=true;
  box(lanes,0,2.34,-4.56,17,5,.18,ink);
  for(let i=-6;i<=6;i++){
    box(lanes,i*1.21,.003,0,.013,.005,13,0x8575ab);
    box(lanes,0,.003,i*1.21,17,.005,.013,0x8575ab);
  }
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      const edge=box(lanes,side*(1.19+i*2.36),.013,0,.066,.017,10,ink);
      edge.material.emissive.setHex(0xb42293);
    }
    const rail=box(lanes,0,3.62+side*.514,-4.4,16,.047,.06,ink);
    rail.material.emissive.setHex(0x62fff5);
  }
  const stock=[];
  label(lanes,0,3.61,-4.456,8.6,.94,"CART RAVE   /   CHECKOUT RUSH","#141529","#bcff71");
  for(let i=0;i<9;i++)for(const side of [-1,1]){
    const stripe=box(lanes,side*(.35+i*.47),1.48,-4.45,.14,1+.68*Math.cos(i*4),.031,ink);
    stripe.material.emissive.setHex(i%2?0x6c38ff:0xff2587);
  }
  for(let j=-2;j<=2;j++){
    const lane=group(lanes,2.36*j,0,0);
    trim(lane,0,.54,0,1.12,1.08,3.06,0x173549,.12);
    trim(lane,0,1.085,0,1.22,.13,3.23,metal);
    trim(lane,0,1.16,0,1.04,.044,3.13,ink);
    trim(lane,0,1.64,-.71,.094,1.34,.097,metal);
    for(const side of [-1,1]){
      const neon=box(lane,side*.53,.61,1.52,.027,.77,.03,ink);
      neon.material.emissive.setHex(0x31f5da);
    }
    for(let i=0;i<7;i++){
      box(lane,0,1.186,i*.33-.94,1.03,.008,.017,0x365060);
    }
    trim(lane,0,.54,1.535,1,.77,.028,ink);
    label(lane,0,.54,1.554,.77,.46,"0"+(j+3),"#102432","#5ef1df");
    trim(lane,.414,1.41,-.28,.17,.47,.18,ink);
    trim(lane,.414,1.67,-.28,.343,.262,.16,orange);
    label(lane,.414,1.67,-.192,.292,.17,"OPEN","#122438","#aeff5c");
    stock.push(lane);
    page(lane,0,2.3,-.64,1.89,.68,own(checkoutSign("LANE 0"+(j+3))));
    page(lane,0,1.189,.82,1.05,1.05,own(scannerMap())).rotation.x=-Math.PI/2;
  }
  const wash=new T.PointLight(0xff4a91,0,8);
  wash.position.set(1,3,21.58);
  const bayLight=new T.PointLight(0xffc888,0,6);
  bayLight.position.set(-1.39,2.84,.85);
  world.add(wash,bayLight);
  return {
    lid(parent,half){
      const sticker=print(512,512,(g,w,h)=>{
        g.fillStyle="#a21c22";g.fillRect(0,0,w,h);
        g.strokeStyle="#ffdf85";g.lineWidth=18;g.beginPath();g.arc(256,256,240,0,2*Math.PI);g.stroke();
        g.fillStyle="#fff4ce";g.fillRect(0,142,w,220);
        g.textAlign="center";g.font="900 158px Arial";g.fillStyle="#941721";g.fillText("SOUP",256,312,433);
        g.fillStyle="#ffdf85";g.font="bold 51px Arial";g.fillText("★  ★  ★",256,115);
        g.font="900 49px Arial";g.fillText("TOMATO",256,425);
      });
      const label=box(parent,0,0,half+.001,1,1,1,0xffffff,own(new T.CircleGeometry(.104,64)));
      label.material.map=sticker;
      label.rotation.z=1.785/canRadius;
    },
    rattle(can){
      for(const [i,lane] of stock.entries()){
        for(let k=0;k<=i%3;k++){
          const tin=can.clone();tin.position.set(-.285+k*.283,1.19,-.4+i*.11);
          tin.rotation.y=-1.4+.3*k;lane.add(tin);
        }
      }
      can.scale.setScalar(.81);loose.add(can);
    },
    pose(s,rim){
      for(const [i,slat] of slats.entries()){
        const y=s.door+(i+.5)*.21;
        slat.position.set(0,y,1.668);
        slat.visible=y<3.38;
      }
      const crossing=Math.max(0,1-Math.abs(s.canX)/.245);
      beam.visible=crossing>0;
      beam.castShadow=false;
      beam.material.opacity=.42*crossing;
      glow.intensity=pass>=3?.195*crossing:0;
      emitter.material.emissive.setHex(s.t<7.5?0xde2032:0x37ff75);
      flip.rotation.x=-Math.PI*s.flip;
      check.scale.setScalar(s.tick);
      loose.rotation.z=.33*s.rattle;
      if(pass>=3){
        bayLight.intensity=9+1.24*s.door;
        rim.position.set(-1.18,2.38,2.79);
        rim.intensity=3.23*s.door;
        wash.intensity=s.t>=12.25?22-13*(s.t-12.25):0;
      }
    }
  };
}
