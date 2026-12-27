import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";

import {lettering} from "./produceProps.js";
import {createCartContactShadow} from "../contactShadows.js";

// Reuse the cart's soft contact texture for the two low fruit inserts.
// Only the quad and material belong to the shot.
export function fruitContact({own,pass},fruit,width,depth){
  const shade=pass>=4&&createCartContactShadow();
  if(!shade)return null;
  own(shade.geometry);
  const material=own(shade.material);
  shade.scale.set(width,depth,1);
  shade.userData.noShadow=true;
  fruit.parent.add(shade);
  return (height,opacity)=>{
    shade.castShadow=false;
    shade.visible=fruit.visible&&opacity>0;
    shade.position.set(fruit.position.x,height,fruit.position.z);
    material.opacity=opacity;
  };
}

function printForm(own,side=0){
  const c=document.createElement("canvas"),w=side?768:1728;
  c.width=w;c.height=768;
  const g=c.getContext("2d");
  const ink="#183344",green="#155446",red="#b12b26";
  function rect(x,y,width,height,color){
    g.fillStyle=color;g.fillRect(x,y,width,height);
  }
  function text(label,x,y,size,color){
    g.font="900 "+size+"px Arial, sans-serif";
    g.fillStyle=color;g.fillText(label,x,y);
  }
  const paper="#f8edc9",gold="#dca434";
  rect(0,0,w,768,paper);
  const header=side>0?ink:green;
  rect(36,36,w-72,143,header);
  rect(36,175,w-72,8,gold);
  rect(36,714,w-72,6,header);
  g.textAlign="center";
  if(!side){
    text("PRODUCE DEPT.",864,142,95,paper);
    // Hand-painted leaf emblems on either side of the department name.
    for(const x of [367,1361])for(const d of [-1,1]){
      g.fillStyle=d<0?gold:paper;
      g.beginPath();g.ellipse(x+d*14,108,26,13,d*1.05,0,Math.PI*2);g.fill();
    }
    text("SHIFT REPORT",864,254,64,ink);
    for(const x of [142,1162])rect(x,225,424,5,green);
  }else{
    // Allow for the outside clamp over the paper.
    text(side<0?"STOCK":"DUTY",w/2-side*26,145,87,paper);
  }
  g.textAlign="left";
  const labels=side<0?["APPLES","CITRUS","BANANAS","PEARS"]:side?["OPEN","SORT","COUNT","CLOSE"]:["DELIVERIES","DISPLAY","ROLL CALL"];
  const x=side?70:135,top=side?205:279,step=side?121:132;
  for(const [i,label] of labels.entries()){
    const y=top+i*step;
    if(label==="BANANAS")rect(x,y,w-2*x,step,"#f2cb6d");
    else if(i%2===0)rect(x,y,w-2*x,step,"#dfe4c8");
    rect(x,y,w-2*x,4,"#818875");
    rect(x+17,y+31,60,60,ink);
    rect(x+23,y+37,48,48,paper);
    text(label,x+110,y+83,side?53:64,ink);
    if(i<2){
      g.strokeStyle="#214d93";g.lineWidth=13;g.lineCap="round";
      g.beginPath();g.moveTo(x+26,y+50);g.lineTo(x+46,y+79);
      g.quadraticCurveTo(x+68,y+41+i*11,x+94,y+10+i*7);g.stroke();
    }
  }
  if(!side){
    // A crooked rubber stamp across the ledger. Keep its ink weathering
    // tied to the page rather than animating the noise on each render.
    for(const x of [66,w-66])for(let y=281;y<687;y+=59){
      g.fillStyle="#b4a782";g.beginPath();g.arc(x,y,12,0,Math.PI*2);g.fill();
    }
    g.translate(1090,508);g.rotate(-.156);
    g.strokeStyle=red;
    for(const [inset,width] of [[0,14],[16,4]]){
      g.lineWidth=width;g.beginPath();
      g.roundRect(inset,inset-107,431-inset*2,173-inset*2,12);g.stroke();
    }
    text("GARY",52,18,111,red);
    g.fillStyle="#fff4cf99";
    for(let i=0;i<900;i++)g.fillRect((i*73)%448-9,(i*103)%190-116,2+i%5,2);
  }
  return lettering(c,own);
}

export function produceHardware({box,own}){
  const brass=0xffba49,steel=0xb4c8cd,ink=0x10253a,red=0xac2534,cream=0xffedbd;
  function part(p,x,y,z,geo,color){
    const m=box(p,x,y,z,1,1,1,color,own(geo));
    if(color===steel||color===brass){
      m.material.metalness=.49;m.material.roughness=.28;
    }
    return m;
  }
  function pad(p,x,y,z,w,h,d,r,color){
    return part(p,x,y,z,new RoundedBoxGeometry(w,h,d,2,r),color);
  }
  function disc(p,y,r,h,color){
    return part(p,0,y,0,new T.CylinderGeometry(r,r,h,36),color);
  }
  function pipe(p,points,r,color){
    const line=new T.CatmullRomCurve3(points.map(a=>new T.Vector3(...a)));
    return part(p,0,0,0,new T.TubeGeometry(line,24,r,10),color);
  }

  function pin(p,x,y,z,r,depth,color,axis="z"){
    const m=disc(p,y,r,depth,color);
    m.position.set(x,y,z);
    if(axis==="z")m.rotation.x=Math.PI/2;
    else m.rotation.z=Math.PI/2;
    return m;
  }
  function screw(p,x,y,z,r){
    pin(p,x,y,z,r,.009,brass);
    pad(p,x,y,z+.005,1.33*r,.004,.002,.001,ink).rotation.z=.41;
  }
  return {brass,steel,ink,red,cream,part,pad,disc,pipe,pin,screw};
}

// Use the same grain direction on both sides of the split.
function boardGrain(own){
  const c=Object.assign(document.createElement("canvas"),{width:512,height:512});
  const g=c.getContext("2d");
  g.fillStyle="#8a462c";g.fillRect(0,0,512,512);
  for(let y=0;y<512;y++){
    const light=Math.sin(y*37)*.05+.07*Math.sin(y*.14)+.037*Math.sin(y*.54);
    g.fillStyle=light>0?"#ffbf77":"#2c160a";g.globalAlpha=Math.abs(light);
    g.fillRect(0,y,512,1);
  }
  const map=lettering(c,own);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  return map;
}

export function clipboardHalf(kit,half,rail,side,wood=boardGrain(kit.own)){
  const {group,own}=kit;
  const {brass,steel,ink,red,cream,part,pad,pipe,pin,screw}=produceHardware(kit);
  const split=[[0,.228],[-.039,.128],[.031,.052],[-.023,-.012],[.052,-.118],[-.01,-.196],[0,-.334]];
  pipe(rail,[[0,0,-.062],[0,-.18,-.25],[0,-.21,-.56]],.034,steel);
  pipe(rail,[[0,0,-.062],[0,.043,-.31],[0,.117,-.54]],.025,brass);
  for(const z of [-.07,-.46])pad(rail,0,-.024,z,.119,.194,.079,.019,ink);
  const outline=new T.Shape();
  outline.moveTo(side*.045,.014);
  outline.quadraticCurveTo(side*.045,.064,0,.064);
  for(const [x,y] of split)outline.lineTo(x-side*.57,y-.18);
  outline.lineTo(0,-.514);
  outline.quadraticCurveTo(side*.045,-.514,side*.045,-.47);
  outline.closePath();
  const board=part(half,0,0,-.036,new T.ExtrudeGeometry(outline,{depth:.052,bevelSize:.003,bevelThickness:.003,bevelSegments:2}),0xffffff);
  board.material.map=wood;
  // Small brass corner guard with a recessed screw on each outside edge.
  const foot=group(half,-side*.044,-.457,.023);
  pad(foot,0,-.026,0,.138,.026,.022,.006,brass);
  pad(foot,side*.056,.01,0,.026,.09,.022,.006,brass);
  screw(foot,side*.055,-.014,.013,.013);
  for(let n=0;n<3;n++)pad(half,-side*.303,-.229+n*.004,.022+n*.004,.466,.503,.004,.002,cream);
  const card=part(half,-side*.303,-.221,.034,new T.PlaneGeometry(.46,.49),0xffffff);
  card.material.map=printForm(own,side);
  const clamp=group(half,-side*.102,0,.069);
  pad(clamp,0,0,0,.221,.106,.024,.012,steel);
  pin(clamp,0,.012,.022,.023,.202,brass,"x");
  pad(clamp,0,-.061,.018,.204,.036,.025,.009,ink);
  pipe(clamp,[[-.072,-.054,.02],[-.081,.059,.042],[-.057,.095,.044],
    [.057,.095,.044],[.081,.059,.042],[.072,-.054,.02]],.009,steel);
  for(const sign of [-1,1]){
    const spring=part(clamp,sign*.045,.012,.022,new T.TorusGeometry(.024,.003,6,20),ink);
    spring.rotation.y=Math.PI/2;
    for(let j=1;j<=3;j++){
      const ring=spring.clone();ring.position.x+=sign*j*.007;clamp.add(ring);
    }
    screw(clamp,sign*.084,-.021,.015,.009);
  }
  pad(clamp,0,-.072,-.001,.196,.018,.047,.006,ink);
  pin(rail,0,0,.015,.036,.079,ink);
  screw(rail,0,0,.058,.022);
  pad(half,-side*.051,-.267,.022,.081,.091,.006,.007,side<0?red:brass);
}

export function dennisProps(kit,holder,halves,peel,mic){
  const {box,group,own}=kit;
  const {brass,steel,ink,red,cream,part,pad,disc,pipe,pin}=produceHardware(kit);
  // Ribbon microphone and the U-shaped yoke around its trunnions.
  disc(mic,.026,.22,.052,ink);
  disc(mic,.061,.19,.022,steel);
  disc(mic,.118,.071,.11,ink);
  disc(mic,.466,.028,.71,steel);
  for(const y of [.15,.76,.818])disc(mic,y,.043,.03,brass);
  pipe(mic,[[0,.81,0],[-.005,.87,0],[-.083,.925,-.028],[-.084,.98,-.042]],.026,ink);
  disc(mic,.074,.158,.012,ink);
  disc(mic,.083,.094,.01,brass);
  for(let i=0;i<4;i++)disc(mic,.704+.012*i,.036,.006,ink);
  const yoke=group(mic,-.084,1.218,-.042);
  yoke.rotation.y=.23;
  const head=group(yoke);
  head.rotation.x=-.29;
  pipe(yoke,[[-.146,0,0],[-.146,-.156,0],[-.118,-.214,0],[0,-.222,0],
    [.118,-.214,0],[.146,-.156,0],[.146,0,0]],.018,steel);
  pipe(yoke,[[0,-.118,-.046],[.034,-.211,-.091],[.136,-.251,-.073],
    [.157,-.333,-.048],[.104,-.472,-.008]],.009,ink);
  const shell=pad(head,0,0,0,.216,.326,.176,.077,ink);
  // Perforated windscreen visible between the protective grille bars.
  const mesh=Object.assign(document.createElement("canvas"),{width:256,height:256});
  const c=mesh.getContext("2d");
  c.fillStyle="#426175";c.fillRect(0,0,256,256);
  c.fillStyle="#09182b";
  for(let j=0;j<32;j++)for(let i=0;i<24;i++){
    c.beginPath();c.arc((i+.35+.32*(j%2))*256/24,j*8+4,3.8,0,Math.PI*2);c.fill();
  }
  shell.material.color.setHex(0xffffff);
  shell.material.map=lettering(mesh,own);
  shell.material.bumpMap=shell.material.map;shell.material.bumpScale=.00036;
  shell.material.roughness=.36;
  shell.material.metalness=.36;
  for(const side of [-1,1]){
    pad(head,side*.108,0,0,.018,.212,.034,.009,brass);
    pin(yoke,side*.144,0,0,.037,.077,brass,"x");
    pin(yoke,side*.18,0,0,.029,.016,steel,"x");
    pin(yoke,side*.19,0,0,.019,.009,ink,"x");
    pad(yoke,side*.195,0,0,.003,.005,.025,.001,brass).rotation.x=.47;
    pad(head,0,0,side*.09,.022,.295,.018,.009,steel);
    pin(head,0,-.034,side*.102,.025,.009,brass);
    pin(head,0,-.034,side*.108,.016,.005,red).material.emissive.setHex(0xdb1905);
    for(let j=-5;j<=5;j++){
      const w=.108-.00053*j*j;
      const z=side*(.091-.000026*j**4),y=j*.026;
      pipe(head,[[-w,y,0],[-w*.93,y,.55*z],[-w*.63,y,.91*z],[0,y,z],
        [w*.63,y,.91*z],[w*.93,y,.55*z],[w,y,0]],.007,steel);
    }
  }

  // The clips stay on the rails as each half pivots about its outside corner.
  const sheet=group(holder,0,.198,.048);
  const leaf=part(sheet,0,0,0,new T.PlaneGeometry(1.116,.497,1,32),cream);
  // The loose sheet curls past the lens. Its reverse is unprinted stock.
  const verso=new T.Mesh(leaf.geometry,own(new T.MeshStandardMaterial({color:cream,side:T.BackSide})));
  leaf.add(verso);
  leaf.material.map=printForm(own);
  leaf.material.color.setHex(0xffffff);
  const vertices=leaf.geometry.attributes.position;
  let lastPage=-1;
  function turnPage(progress){
    if(progress===lastPage)return;
    lastPage=progress;
    // Curl the free edge first, keeping the binding fixed under the clips.
    let y=0,z=0;
    for(let i=0;i<=32;i++){
      if(i){
        const angle=progress*Math.PI+.97*Math.sin(progress*Math.PI)*(i/32-.31);
        y-=Math.cos(angle)*.497/32;
        z+=Math.sin(angle)*.497/32;
      }
      for(const k of [2*i,2*i+1]){
        vertices.setY(k,y);
        vertices.setZ(k,z);
      }
    }
    vertices.needsUpdate=true;
    leaf.geometry.computeVertexNormals();
    leaf.geometry.computeBoundingBox();
    leaf.geometry.computeBoundingSphere();
    sheet.visible=progress<.998;
  }
  const rails=[],wood=boardGrain(own);
  for(const [i,half] of halves.entries()){
    const side=i?1:-1;
    const rail=group(holder,side*.57,.18,0);
    rails.push(rail);
    clipboardHalf(kit,half,rail,side,wood);
  }
  // Four tapered, curling strips around the same stem in the bite and floor shots.
  const skin=0xffb600,tip=0x653923;
  const contact=fruitContact(kit,peel,.41,.35);
  const flaps=[];
  for(let j=0;j<4;j++){
    const hinge=group(peel,0,.18,0);
    hinge.rotation.y=j*Math.PI/2+.35;
    const flap=group(hinge);
    flaps.push(flap);
    const points=[],indices=[];
    for(let k=0;k<=18;k++){
      const u=k/18,w=.009+.065*Math.sin(u*Math.PI)**.46;
      for(let i=-2;i<=2;i++){
        points.push(u*(j%2?.327:.4),.159*(1-u)**3-.158+.069*u**8+.006*i*i,w*i/2);
        const a=k*5+i+2;
        if(k&&i>-2)indices.push(a-6,a,a-5,a-6,a-1,a);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(points,3));
    // Give each strip two skins and a rolled edge that reads in silhouette.
    const count=points.length/3;
    const outer=g.clone(),reverse=[];
    for(let k=0;k<indices.length;k+=3)reverse.push(indices[k],indices[k+2],indices[k+1]);
    outer.setIndex(reverse);outer.computeVertexNormals();
    g.setIndex(indices);g.computeVertexNormals();
    part(flap,0,0,0,g,skin);
    part(flap,0,.008,0,outer,0xffdf82);
    for(const edge of [0,4]){
      const rim=[];
      for(let i=edge;i<count;i+=5)rim.push(points.slice(i*3,i*3+3));
      pipe(flap,rim,.009,skin);
    }
  }
  // Close the stem where the peel meets the fruit.
  part(peel,0,.17,0,new T.SphereGeometry(.079,20,12),skin).scale.set(1,.76,1);
  const stalk=group(peel,0,.17,0);
  pipe(stalk,[[0,-.083,0],[0,.01,0],[-.031,.104,0]],.047,skin);
  pipe(stalk,[[-.03,.098,0],[-.041,.128,0]],.043,tip);
  // The fruit stays full width. Each bite shortens the exposed arc.
  const fruit=group(peel,0,.174,0);
  const pulp=new T.BufferGeometry();
  const rings=30,sides=24;
  const pos=new T.BufferAttribute(new Float32Array((rings+1)*sides*3),3),faces=[];
  for(let i=1;i<=rings;i++)for(let j=0;j<sides;j++){
    const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides;
    faces.push(a,a+sides,b,b,a+sides,b+sides);
  }
  pulp.setAttribute("position",pos);pulp.setIndex(faces);
  const flesh=part(fruit,0,0,0,pulp,0xffefb0);
  flesh.material.roughness=.58;
  flesh.material.side=T.DoubleSide;
  let lastBite=-1;
  function eat(s){
    if(s.bite===lastBite)return;
    lastBite=s.bite;
    fruit.visible=s.bite<1;
    if(!fruit.visible)return;
    for(let i=0;i<=rings;i++){
      const v=Math.min(i/(rings-3),1),u=v*(1-s.bite);
      const r=(.079+.021*Math.sin(u*Math.PI))*(i===rings?0:i===rings-1?.63:i===rings-2?.89:1);
      const angle=Math.atan((.036+.372*u)/.63);
      for(let j=0;j<sides;j++){
        const a=2*Math.PI*j/sides;
        const radius=r*(1+.028*Math.cos(5*a));
        const c=Math.cos(a)*radius;
        const tooth=Math.min(1,s.bite*2)*Math.max(0,i-rings+5)/5;
        const end=Math.max(0,i-rings+3)*(.021-.008*Math.min(1,s.bite*2))+
          tooth*(i===rings?-.049:.016*Math.cos(7*a)+.021*Math.sin(3*a));
        const x=-.63*u-end,y=.036*u+.186*u*u;
        pos.setXYZ(i*sides+j,x+c*Math.sin(angle),y+c*Math.cos(angle),radius*Math.sin(a)+.057*u);
      }
    }
    pos.needsUpdate=true;
    pulp.computeVertexNormals();pulp.computeBoundingBox();pulp.computeBoundingSphere();
  }
  return s=>{
    contact?.(.004,.57*s.drop);
    stalk.rotation.z=-1.24*(1-s.drop);
    flaps.forEach((flap,i)=>{
      flap.rotation.z=-(1-s.drop)*[.52,1.02,.76,.92][i];
      flap.scale.x=1+(1-s.drop)*(i===1?.48:.15);
    });
    turnPage(s.page);
    for(const [i,half] of halves.entries()){
      const side=i?1:-1;
      const x=side*.57*Math.cos(s.bend*.38);
      half.position.x=rails[i].position.x=x;
      half.rotation.y=side*s.bend*.38;
      half.rotation.z=side*s.break*.98+s.twist;
    }
    eat(s);
  };
}
