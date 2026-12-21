import * as T from "three";
import {cupPlayerName} from "../progression/cupPlayerName.js";

export function buildProduceBay({world,own,group,box,cast,pass}){
  const navy=0x18334a,cream=0xffedb7,gold=0xeaa938,wood=0x986035;
  const floor=box(world,0,-.09,0,22,.18,20,0x59606e);
  floor.receiveShadow=true;
  const shutter=group(world,-5.4);
  box(shutter,0,1.9,0,.12,3.8,4,0x526578);
  box(world,-3.94,.015,0,2.88,.03,2.13,0xb22c38).receiveShadow=true;
  const tray=group(world,2.24,0,0);
  box(tray,.11,.48,0,1.05,.96,3.5,wood);
  const spring=group(tray);
  box(spring,-.99,.52,0,.1,.23,1.63,gold);
  box(spring,0,.97,0,.89,.11,3.5,0x316047);
  const fruit=[];
  for(let i=-3;i<=3;i++){
    const banana=group(spring,0,1.04,i*.47);
    fruit.push(banana);
    const curve=new T.CatmullRomCurve3([[0,0,0],[-.087,.13,-.06],[-.11,.38,-.075],[-.05,.62,-.02],[.034,.72,.043]].map(v=>new T.Vector3(...v)));
    const peel=own(new T.TubeGeometry(curve,24,.119,9,false));
    const pos=peel.attributes.position;
    const vertex=new T.Vector3();
    for(let j=0;j<=24;j++){
      const center=curve.getPointAt(j/24);
      const radius=.46+.54*Math.pow(Math.sin(j*Math.PI/24),.55);
      for(let k=0;k<=9;k++){
        const index=j*10+k;
        vertex.fromBufferAttribute(pos,index).sub(center).multiplyScalar(radius).add(center);
        pos.setXYZ(index,vertex.x,vertex.y,vertex.z);
      }
    }
    peel.computeVertexNormals();
    box(banana,0,0,0,1,1,1,0xffcd24,peel);
    box(banana,.062,.762,.043,.108,.156,.102,0x7d9126).rotation.z=-.59;
    box(banana,.108,.824,.043,.113,.046,.105,0x563727).rotation.z=-.59;
  }
  const binder=group(cast.karen.body,0,.77,.59);
  box(binder,0,0,0,1,.56,.16,0x9c2334);
  const form=box(binder,0,.41,0,.69,.54,.02,cream);
  for(const side of [-1,1]){
    box(world,-5.4,2.5,side*4.55,.24,5,5.1,navy);
    box(world,-5.35,1.92,side*2.07,.34,3.84,.19,gold);
  }
  box(world,0,2.8,-5.3,20,5.6,.16,navy);
  box(world,5.6,2.8,0,.16,5.6,12,0x224b52);
  function sign(parent,x,y,z,w,h,text,bg,fg,angle=0){
    const c=document.createElement("canvas");
    c.width=768;c.height=Math.round(768*h/w);
    const g=c.getContext("2d");
    const css=n=>"#"+n.toString(16).padStart(6,"0");
    g.fillStyle=css(bg);g.fillRect(0,0,c.width,c.height);
    g.strokeStyle=g.fillStyle=css(fg);g.lineWidth=8;
    g.strokeRect(11,11,746,c.height-22);
    g.font="900 "+c.height*.76+"px Arial";g.textAlign="center";g.textBaseline="middle";
    g.fillText(text,384,c.height*.55,694);
    const label=box(parent,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    label.material.map=own(new T.CanvasTexture(c));
    label.material.map.colorSpace=T.SRGBColorSpace;
    label.rotation.y=angle;return label;
  }
  if(pass>1){
    for(let i=0;i<22;i++)box(shutter,.067,.09+i*.17,0,.022,.025,4,navy);
    box(shutter,0,.05,0,.18,.1,4,0x121a21);
    const gary=cast.gary.body;
    // Brackets join the engraved plate and bumper to the basket.
    for(const x of [-.52,.52])box(cast.gary.base,x,.61,-.89,.074,.21,.15,navy);
    for(const x of [.3,.62]){
      box(gary,x,-.31,-.94,.05,.24,.14,navy);
      box(gary,x,-.3,-1.046,1,1,1,0xffde84,own(new T.SphereGeometry(.009,10,8)));
    }
    box(gary,.46,-.30,-1.012,.5,.186,.053,0x6c4417);
    sign(gary,.46,-.30,-1.042,.48,.17,"GARY",gold,0x351c16,Math.PI);
    sign(cast.player.body,0,.23,.99,1.18,.24,cupPlayerName(),navy,cream);
    for(let i=-3;i<=3;i++){
      const dennis=i===1;
      sign(fruit[i+3],-.232,.412,-.069,.254,.115,dennis?"DENNIS":"4011",dennis?navy:0x407546,cream,-Math.PI/2);
      box(spring,0,.997,i*.47,.54,.076,.43,0x754b24);
    }
    for(const z of [-.59,.59]){
      box(spring,-.63,.52,z,.73,.07,.07,navy);
      for(let j=0;j<7;j++)box(spring,-.91+j*.075,.52,z,1,1,1,0xb6bcd1,own(new T.TorusGeometry(.078,.015,6,16))).rotation.y=Math.PI/2;
    }
    for(let i=-3;i<=3;i++)box(tray,-.425,.52,i*.5,.04,.87,.465,wood);
    for(const y of [.13,.87])box(tray,-.47,y,0,.09,.11,3.56,0x643d27);
    for(const z of [-1.7,1.7])box(tray,.04,1.033,z,1.12,.13,.094,wood);
    sign(tray,-.525,.57,1.15,.82,.29,"FRESH",0x184738,cream,-Math.PI/2);
    for(const z of [-.986,.986])box(world,-3.94,.034,z,2.84,.009,.037,gold);
    sign(world,-2.78,.038,0,1.61,.33,"PRODUCE",0x9e2127,cream).rotation.set(-Math.PI/2,0,Math.PI/2);
    const shelf=group(world,1.99,0,-3.31);
    box(shelf,0,.46,0,.61,.92,1.51,wood);
    const can=own(new T.CylinderGeometry(.125,.125,.32,24));
    for(let i=0;i<5;i++){
      const z=.29*i-.58;
      box(shelf,0,1.08,z,1,1,1,0xcd3033,can);
      box(shelf,0,1.23,z,1.04,.08,1.04,0xc4c6cd,can);
      sign(shelf,0,1.08,z+.13,.224,.107,"SOUP",cream,navy);
    }
    for(let i=-2;i<3;i++){
      const rack=group(world,i*2.17,0,-4.88);
      box(rack,-1.06,2,0,.087,4,.63,0x477593);
      for(let j=0;j<4;j++){
        box(rack,0,.14+j,0,2.11,.095,.7,0xe07836);
        for(let k=0;k<3;k++){
          const x=(k-1)*.66,h=.47+.13*((i+j+k+3)%3);
          box(rack,x,.19+j+h/2,0,.615,h,.57,0xa7784a);
          box(rack,x,.19+j+h/2,.29,.083,h,.01,0xc89e6a);
          box(rack,x-.14,.35+j,.3,.16,.09,.012,cream);
        }
      }
    }
    sign(world,-.49,3.14,-4.44,3.92,.64,"RECEIVING   /   03",navy,cream);
    sign(world,-5.12,3.9,0,3.7,.5,"PRODUCE  DEPT.",navy,cream,Math.PI/2);
    for(let i=-5;i<=5;i++){
      box(world,2*i,.001,0,.015,.002,17,0x333d47);
      box(world,0,.001,2*i,18,.002,.015,0x333d47);
    }
  }
  return {pose(s){
    // Reverse angle from Dennis’s position. Keep the fruit behind the lens.
    tray.visible=s.t<18.32;
    shutter.position.y=s.door;
    spring.position.x=s.compression;
    fruit[4].rotation.x=-.16*(1-s.settle);
    form.position.y=.51-.51*s.page;
  }};
}
