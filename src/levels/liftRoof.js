import * as T from "three";
import {createNightShiftCityPlan,makeRng} from "./nightShiftCityPlan.js";
import {lettering} from "./produceProps.js";

// The short arrival looks across a scaled section of the arena's south skyline.
export function liftRoof({own,box,pass},roof){
  const random=makeRng(601);
  const ink=0x111333,orange=0xff4714;
  function art(w,h,draw){
    const canvas=document.createElement("canvas");
    canvas.width=w;canvas.height=h;draw(canvas.getContext("2d"),w,h);
    return lettering(canvas,own);
  }
  const sky=art(2048,1024,(g,w,h)=>{
    const gradient=g.createLinearGradient(0,0,0,h);
    for(const [y,col] of [[0,"#080527"],[.43,"#24205e"],[.62,"#a53985"],[.84,"#382979"],[1,"#080f29"]])gradient.addColorStop(y,col);
    g.fillStyle=gradient;g.fillRect(0,0,w,h);
    for(let i=0;i<1100;i++){
      g.fillStyle=i%4?"#b4eaffaa":"#fff";g.fillRect(random()*w,random()*600,2,2);
    }
    const halo=g.createRadialGradient(1490,391,49,1490,391,216);
    halo.addColorStop(0,"#b7faff99");halo.addColorStop(1,"#507bff00");
    g.fillStyle=halo;g.fillRect(0,0,w,h);
    g.fillStyle="#d0faff";g.beginPath();g.arc(1490,391,77,0,Math.PI*2);g.fill();
    for(let i=0;i<210;i++){
      g.fillStyle=i%3?"#1811532a":"#6f68b52b";g.beginPath();
      g.ellipse(random()*w,235+random()*355,28+random()*239,3+random()*23,-.042,0,Math.PI*2);g.fill();
    }
  });
  function image(x,y,z,w,h,map){
    const pane=box(roof,x,y,z,w,h,1,ink,own(new T.PlaneGeometry()));
    pane.material=own(new T.MeshBasicMaterial({map,fog:false}));
    return pane;
  }
  image(-5,5,-32,83,41.5,sky);
  const windows=[0,1,2].map(i=>art(256,512,(g,w,h)=>{
    g.fillStyle=["#121232","#0d1930","#231837"][i];g.fillRect(0,0,w,h);
    for(let y=6;y<h;y+=19)for(let x=6;x<w;x+=21){
      g.fillStyle=random()<.57?"#282344":["#ffe7a3","#78cef7","#ec90de"][i];
      g.fillRect(x,y,14,8);
    }
  }));
  for(const b of createNightShiftCityPlan().buildings){
    if(b.z>=-55||Math.abs(b.x)>-b.z*1.55)continue;
    const x=b.x*.074,z=b.z*.068-5.8,w=b.width*.07,h=4.6+b.roofY*.066;
    if(z< -30||h<=0)continue;
    const color=random()<.6?0x33d8ff:0xff4194;
    const tower=box(roof,x,h-4,z,w,8,w*.77,ink);
    tower.material.emissiveMap=tower.material.map=windows[Math.floor(random()*3)];
    tower.material.emissive.setHex(0xb1a9e6);
    box(roof,x,h,z,w+.064,.071,w*.77+.06,color).material.emissive.setHex(color);
    if(random()<.51){
      box(roof,x,h+.37,z,w*.61,.72,w*.55,ink);
      box(roof,x,h+.91,z,.051,1.35,.051,ink);
      box(roof,x,h+1.59,z,.09,.09,.09,orange).material.emissive.setHex(orange);
    }
  }
  const strike=art(512,1024,(g,w,h)=>{
    g.strokeStyle="#f0ffff";g.shadowColor="#4beeff";g.shadowBlur=20;
    /** @type {[number,number[][]][]} */
    const branches=[[6,[[89,0],[213,225],[174,245],[299,468],[212,431],[355,732],[300,715],[462,1024]]],
      [2,[[211,438],[85,606],[108,611],[1,823]]],[2,[[274,404],[356,452],[366,502],[499,624]]]];
    for(const [n,points] of branches){
      g.lineWidth=n;g.beginPath();for(const [x,y] of points)g.lineTo(x,y);g.stroke();
    }
  });
  const bolt=image(-9,8,-23,7,14,strike);
  bolt.material.transparent=true;bolt.material.depthWrite=false;
  const slab=box(roof,0,-.13,0,23,.26,17,ink);
  slab.receiveShadow=true;slab.material.roughness=.32;
  for(let i=-5;i<=5;i++){
    box(roof,i*1.85,.002,0,.018,.004,16,0x495178);
    box(roof,0,.002,i*1.54,20,.004,.019,0x495178);
  }
  for(const side of [-1,1]){
    const neon=side<0?0x33f7ff:0xff278b;
    for(const x of [3.3,3.51])box(roof,x*side,.011,0,.081,.018,16,ink).material.emissive.setHex(neon);
    for(let j=0;j<6;j++){
      const x=side*(3.6+1.22*j);
      box(roof,x,.64,-7.82,.127,1.28,.127,ink);
      box(roof,x,1.26,-7.82,.143,.13,.147,ink).material.emissive.setHex(neon);
    }
    for(const y of [.44,1.12])box(roof,side*6.65,y,-7.82,6.24,.052,.063,ink).material.emissive.setHex(neon);
    const glow=new T.PointLight(neon,pass>=3?32:0,9);
    glow.position.set(side*3.9,1.46,2);roof.add(glow);
  }
  return strength=>{
    bolt.visible=strength>.01;
    bolt.material.opacity=strength;
  };
}
