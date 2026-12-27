import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {canRadius,restX} from "../ui/roadShots.js";
import {lettering} from "./produceProps.js";
import {cupPlayerName} from "../progression/cupPlayerName.js";

export function roadProps({world,truck,scanner,own,group,box,cast,pass}){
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
  // One painted panel across all slats. Keep the same texel density at each seam.
  const livery=pass>=4?print(3072,1792,(g,w,h)=>{
    g.fillStyle="#f5dfae";g.fillRect(0,0,w,h);
    g.fillStyle="#175562";g.fillRect(0,1290,w,502);g.fillRect(0,0,w,104);
    for(const [y,height,color] of [[1200,60,"#d83e29"],[1140,36,"#ff972b"],[1350,26,"#75b5aa"]]){
      g.fillStyle=color;g.fillRect(0,y,w,height);
    }
    g.translate(w/2,798);
    function disc(x,y,r,color){
      g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
    }
    for(const side of [-1,1]){
      g.save();g.scale(side,1);
      for(let j=0;j<3;j++){
        const y=-204+156*j,end=1160-j*152;
        g.fillStyle=["#ca3828","#f06a23","#ffa42d"][j];
        g.beginPath();g.moveTo(225,y);g.lineTo(end,y);g.lineTo(end-130,y+118);g.lineTo(220,y+118);g.fill();
      }
      g.restore();
    }
    disc(0,0,562,"#113846");disc(0,0,530,"#ffd47a");disc(0,0,501,"#1a6970");
    disc(0,0,462,"#103947");
    g.save();g.rotate(-.21);
    for(const side of [-1,1]){
      disc(side*98,57,251,"#aa291d");disc(side*97,28,241,"#ee4222");
    }
    disc(0,137,171,"#ee4222");
    g.lineCap="round";g.strokeStyle="#ffab61";g.lineWidth=37;
    g.beginPath();g.arc(-105,36,173,3.31,4.08);g.stroke();
    g.strokeStyle="#bce476";g.lineWidth=53;g.beginPath();g.moveTo(0,-166);g.quadraticCurveTo(-7,-260,89,-317);g.stroke();
    for(const a of [-1.32,-.56,.27,1.16,2.2]){
      g.save();g.translate(0,-171);g.rotate(a);g.fillStyle="#92c943";g.beginPath();
      g.moveTo(0,0);g.quadraticCurveTo(84,-87,222,0);g.quadraticCurveTo(80,71,0,0);g.fill();g.restore();
    }
    g.restore();
  }):null;
  // The roller shutter rides inside a pair of cast channels.
  const bolt=own(new T.CylinderGeometry(.034,.034,.022,6));
  function stud(parent,x,y,z){
    const head=box(parent,x,y,z,1,1,1,0x495561,bolt);
    head.rotation.x=Math.PI/2;
  }
  const slats=[];
  for(let i=0;i<16;i++){
    const slat=group(truck);
    trim(slat,0,0,0,5.84,.209,.059,i%2?0x96aabc:0x91a4b6,.009);
    if(livery){
      const paint=page(slat,0,0,.031,5.78,.199,livery);
      const uv=paint.geometry.attributes.uv;
      for(let k=0;k<uv.count;k++)uv.setY(k,(i+uv.getY(k))/16);
    }
    box(slat,0,-.099,.032,5.8,.009,.007,0x334856);
    for(const side of [-1,1]){
      trim(slat,side*2.69,0,.042,.17,.18,.032,metal,.008);
      stud(slat,side*2.69,0,.065);
      if(i%3===0)trim(slat,side*2.39,0,.041,.28,.07,.012,i%2?white:orange,.005);
    }
    if(i===0){
      trim(slat,0,-.061,.039,5.85,.09,.08,ink);
      trim(slat,0,.107,.065,1.08,.245,.056,metal,.032);
      trim(slat,0,.107,.098,.78,.174,.062,ink,.038);
      for(const side of [-1,1])trim(slat,side*.29,.1,.16,.064,.087,.16,metal);
      trim(slat,0,.1,.244,.67,.078,.079,orange,.033);
      for(const side of [-1,1]){
        stud(slat,side*.468,.108,.104);
        trim(slat,side*1.63,.019,.07,1.55,.124,.067,ink);
        for(let j=0;j<8;j++)box(slat,side*(1.01+.178*j),.019,.108,.11,.101,.01,0xffb91b).rotation.z=side*.48;
      }
    }
    slats.push(slat);
  }
  for(const side of [-1,1]){
    const x=side*3.02;
    trim(truck,x,1.78,1.64,.39,3.62,.38,metal,.054);
    trim(truck,x,1.75,1.824,.302,3.48,.067,ink,.031);
    trim(truck,x-side*.171,1.73,1.839,.037,3.45,.057,white);
    trim(truck,x,1.77,1.877,.245,1.67,.064,0x324759);
    for(const y of [.48,3.03]){
      trim(truck,x,y,1.86,.324,.88,.142,0x16202c,.06);
      for(const k of [-1,0,1]){
        const socket=trim(truck,x,y+k*.251,1.942,.255,.222,.054,metal,.026);
        const lamp=trim(truck,x,socket.position.y,1.976,.206,.17,.055,k===1?orange:0xaf1528,.027);
        lamp.material.emissive.setHex(k===1?0xfb7d14:0xe3151e);
        for(const offset of [-.046,0,.046])box(truck,x,socket.position.y+offset,2.005,.159,.012,.005,k===1?white:0xff9477);
      }
    }
    for(const y of [1.25,2.29])trim(truck,x,y,1.986,.094,.096,.227,metal);
    trim(truck,x,1.77,2.09,.092,1.125,.102,metal,.042);
    trim(truck,x,1.77,2.09,.1,.68,.11,orange,.044);
    for(const y of [1.04,2.51])stud(truck,x,y,1.918);
    for(let j=0;j<9;j++)box(truck,side*2.857,1.63,1.33-j*.61,.047,3.26,.064,metal);
    for(const y of [.34,1.31,2.71])trim(truck,side*2.79,y,-1.22,.094,.113,5.51,y<1?orange:ink);
    for(let i=0;i<13;i++)box(truck,side*2.56,.004,1.49-i*.44,.087,.007,.32,orange);
  }
  trim(world,0,4.44,1.28,10.48,1.27,.32,0x254965);
  trim(world,0,3.91,1.63,10.48,.13,.72,ink);
  for(const side of [-1,1]){
    trim(world,side*3.54,1.95,1.47,.56,3.89,.32,ink);
    trim(world,side*3.55,1.91,1.66,.32,3.82,.15,0x384551);
    trim(world,side*3.56,.091,2.04,.44,.18,.44,metal);
  }
  trim(truck,0,3.56,1.68,6.47,.47,.526,metal,.064);
  trim(truck,0,3.55,1.938,6.28,.343,.088,ink,.042);
  label(truck,0,3.55,1.986,3.92,.3,"03   /   CART RAVE   •   EXPRESS");
  for(const side of [-1,1])for(const x of [2.2,2.55,2.9]){
    trim(truck,x*side,3.55,1.993,.28,.172,.078,metal,.035);
    trim(truck,x*side,3.55,2.03,.209,.103,.059,orange,.027).material.emissive.setHex(0xff8118);
  }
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
  trim(scanner,0,.076,-.44,.46,.022,.32,metal,.009);
  trim(scanner,0,.103,-.47,.17,.056,.19,ink);
  for(const x of [-.174,.174])for(const z of [-.54,-.34])
    box(scanner,x,.094,z,.63,.72,.63,ink,bolt);
  trim(scanner,0,.89,-.47,.113,1.74,.122,metal);
  trim(scanner,0,.77,-.24,.16,.19,.48,ink);
  trim(scanner,0,.825,0,.906,.609,.269,orange,.061);
  trim(scanner,0,.83,.126,.847,.54,.074,ink,.036);
  trim(scanner,0,.493,0,.61,.09,.27,ink);
  const emitter=trim(scanner,0,.461,.039,.354,.053,.204,0xff3123);
  const list=group(scanner,0,1.608,-.22);
  trim(list,0,0,0,.959,.926,.093,ink,.048);
  trim(list,0,0,.048,.902,.86,.028,metal);
  trim(list,0,.429,.09,.285,.093,.075,metal);
  trim(list,0,.415,.128,.221,.044,.015,orange,.006);
  for(const x of [-.084,.084])box(list,x,.417,.14,.34,.34,.34,ink,bolt).rotation.x=Math.PI/2;
  const flip=group(scanner,0,.789,.194);
  const face=print(1024,268,(g,w,h)=>{
    g.fillStyle="#fea637";g.fillRect(0,0,w,h);
    g.strokeStyle="#351f22";g.lineWidth=12;g.strokeRect(12,12,w-24,h-24);
    g.font="900 222px Arial Black, Arial";g.textAlign="center";g.fillStyle="#182938";
    g.fillText("SOUP",512,210,866);
  });
  page(scanner,0,1.037,.166,.411,.103,face);
  // A recessed split-flap counter with a brushed lip, hinge pins and a
  // separate telltale. The casing stays still while the card flips.
  trim(scanner,0,.789,.154,.756,.367,.039,metal,.017);
  trim(scanner,0,.789,.169,.731,.346,.018,ink,.008);
  const pilot=trim(scanner,.292,1.034,.168,.082,.037,.021,orange,.009);
  for(let i=0;i<4;i++)trim(scanner,-.344+i*.03,1.034,.168,.012,.067,.016,metal,.005);
  for(const x of [-.385,.385])for(const y of [.61,1.045]){
    box(scanner,x,y,.168,.47,.58,.47,metal,bolt).rotation.x=Math.PI/2;
    box(scanner,x,y,.176,.023,.004,.004,ink).rotation.z=6*x+y;
  }
  const digits=(n,color)=>print(960,440,(g,w,h)=>{
    const plate=g.createLinearGradient(0,0,0,h);
    for(const [v,col] of [[0,"#0c1620"],[.09,"#374759"],[.49,"#202e3c"],[.51,"#101b28"],[.9,"#23323d"],[1,"#08121b"]])
      plate.addColorStop(v,col);
    g.fillStyle=plate;g.fillRect(0,0,w,h);
    g.fillStyle=color;g.textAlign="center";g.font="900 468px Arial Black, Arial";
    for(let i=0;i<2;i++)g.fillText(n[i],240+480*i,390,357);
    g.fillStyle="#070f19";g.fillRect(0,214,w,12);g.fillRect(474,0,12,h);
    g.fillStyle="#8296ac";g.fillRect(0,226,w,3);
    for(const x of [0,446,926])g.fillRect(x,196,34,48);
  });
  // The top of 46 swings down to uncover 47. Its reverse carries the
  // bottom of 47, so the moving leaf never cuts through the housing.
  function half(p,y,z,map,top){
    const leaf=page(p,0,y,z,.703,.162,map);
    const uv=leaf.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setY(i,(uv.getY(i)+(top?1:0))/2);
    return leaf;
  }
  const before=digits("46","#ffce63"),after=digits("47","#8bffab");
  half(scanner,.87,.181,after,true);
  half(scanner,.708,.181,before,false);
  half(flip,.081,.001,before,true);
  half(flip,.081,-.001,after,false).rotation.x=Math.PI;
  for(const side of [-1,1]){
    trim(scanner,side*.382,.79,.178,.041,.083,.051,metal);
    trim(scanner,side*.381,.79,.204,.024,.039,.008,ink,.004);
  }
  const roster=print(1200,1120,(g,w,h)=>{
    g.fillStyle="#fff5da";g.fillRect(0,0,w,h);g.fillStyle="#17334d";g.fillRect(0,0,w,245);
    g.font="900 141px Arial Black, Arial";g.textAlign="center";g.fillStyle="#fff7d2";g.fillText("MANIFEST",600,188,982);
    g.fillStyle="#ef8022";g.fillRect(0,243,w,19);
    g.strokeStyle="#936539";g.lineWidth=3;g.beginPath();g.moveTo(88,266);g.lineTo(88,h);g.stroke();
    const names=[cupPlayerName(), "KAREN","WAYNE","KEVIN"];
    names.forEach((name,i)=>{
      const y=280+i*203;
      g.fillStyle=i===3?"#ffdb80":"#eae3ce";g.fillRect(24,y,1152,184);
      g.fillStyle="#384555";g.beginPath();g.arc(52,y+94,17,0,Math.PI*2);g.fill();
      g.fillStyle="#142d45";g.textAlign="left";g.font="900 135px Arial";g.fillText(name,124,y+141,790);
      g.strokeStyle="#234255";g.lineWidth=10;g.strokeRect(987,y+32,118,118);
      if(i<3){
        g.strokeStyle="#0b7049";g.lineWidth=23;g.lineCap=g.lineJoin="round";
        g.beginPath();g.moveTo(990,y+79+i*8);g.lineTo(1037,y+129);g.lineTo(1116-i*7,y+17);g.stroke();
      }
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
  // Draw Kevin's tick from the left edge of the box in two pen strokes.
  const tickStart=group(list,.278,-.286,.07),tickEnd=group(list,.312,-.32,.07);
  tickStart.rotation.z=-Math.PI/4;tickEnd.rotation.z=.955;
  trim(tickStart,.024,0,0,.049,.019,.006,0x0b7049,.003);
  trim(tickEnd,.052,0,0,.105,.019,.006,0x0b7049,.003);
  for(const side of [-1,1]){
    const edge=side*4.17;
    box(world,edge,2.5,1.24,2.11,5,.31,0x254965);
    for(let j=0;j<15;j++)box(world,edge,.29*j,1.407,2.11,.023,.03,ink);
    trim(world,side*3.56,.62,2.04,.18,1.24,.19,orange);
    trim(world,side*3.56,1.239,2.04,.19,.087,.201,white,.037);
    for(const y of [.37,.81])trim(world,side*3.56,y,2.04,.19,.181,.201,ink);
    for(let i=0;i<6;i++)box(world,side*2.75,.001,2.24+i*.95,.084,.007,.64,0xffcf58);
  }
  const bayLight=new T.PointLight(0xffc888,0,6);
  bayLight.position.set(-1.39,2.84,.85);
  world.add(bayLight);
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
      label.rotation.z=(restX+1.48)/canRadius;
    },
    rattle(can){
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
      glow.intensity=pass>=3?.31*crossing:0;
      emitter.material.emissive.setHex(s.t<7.5?0xde2032:0x37ff75);
      flip.rotation.x=Math.PI*s.flip;
      pilot.material.emissive.setHex(s.tally===47?0x37ff75:0xf16c13);
      pilot.material.color.copy(pilot.material.emissive);
      tickStart.scale.x=Math.min(1,3*s.tick);
      tickEnd.scale.x=Math.max(0,(3*s.tick-1)/2);
      tickStart.visible=tickStart.scale.x>0;
      tickEnd.visible=tickEnd.scale.x>0;
      loose.rotation.z=.33*s.rattle;
      if(pass>=3){
        bayLight.intensity=7.5+1.24*s.door;
        rim.position.set(-1.18,2.38,2.79);
        rim.intensity=4.36*s.door;
      }
    }
  };
}
