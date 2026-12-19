import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// The lettering uses a small original single-line alphabet. Each stroke
// becomes one raised enamel bar. A single batch serves the whole street.
const strokes = {
  A:"0069C0 3393", B:"0009A9C7C6A505 95C3C2A000",
  C:"C7A929070220A0C2", D:"000989C7C28000", E:"C9090000C0 0595",
  F:"0009C9 0595", H:"0009 C0C9 05C5", I:"0909C9 6960 00C0",
  K:"0009 C905C0", M:"000965C9C0", N:"0009C0C9", O:"20020729A9C7C2A020",
  P:"0009A9C7C6A505", R:"0009A9C7C6A505 65C0",
  S:"C929070625A5C3C2A000", T:"09C9 6960", U:"090220A0C2C9",
  Y:"0965C9 6560"
};
function lettering(parts,part,shop,name,y,ink){
  const pitch=Math.min(1.19,8.9/name.length);
  for(let i=0;i<name.length;i++){
    const x=(i-(name.length-1)/2)*pitch;
    if(name[i]===" ")continue;
    for(const line of strokes[name[i]].split(" ")){
      const n=Array.from(line,c=>parseInt(c,16));
      for(let j=2;j<n.length;j+=2){
        const dx=(n[j]-n[j-2])*pitch*.057, dy=(n[j+1]-n[j-1])*.132;
        if(!dx&&!dy)continue;
        part(parts,shop,x+(n[j-2]-6)*pitch*.057+dx/2,y+(n[j-1]-4.5)*.132+dy/2,
          3.81,Math.hypot(dx,dy)+.075,.145,.21,ink,Math.atan2(dy,dx));
      }
    }
  }
}

export function market({shops,part,batch,canvas,paint,shade,ads,economy}){
  const cream=0xffedbd,teal=0x145455,red=0xc93243,gold=0xf8af32;
  const walls=[],goods=[],letters=[],glass=[],lights=[],props=[],roofs=[],domes=[],blades=[],shadows=[],eaves=[];
  const names=["BAKERY","FRESH FRUIT","DAIRY","CORNER MARKET","PANTRY"];
  const colors=[red,cream,teal,gold,0xef8452];
  const identity=new T.Object3D();
  for(const [i,shop] of shops.entries()){
    const h=shop.userData.shopHeight,y=h*.49,type=Math.floor(i/2)%5;
    part(eaves,shop,.22,h*.66-1.18,4.79,12.5,2.25,1,0xffffff);
    if(i%2===0){
      part(walls,shop,0,h-1.15,3.59,9.62,2.28,.18,cream);
      lettering(letters,part,shop,names[type],h-1.14,teal);
    }
    for(const side of [-1,1]){
      const x=side*2.86;
      // A projecting display case with a dark recess and two lit shelves.
      part(walls,shop,x,y,3.73,3.98,3.22,.12,0x372f36);
      for(const s of [-1,1]){
        part(walls,shop,x+s*1.94,y,4.17,.135,3.29,.93,teal);
        part(walls,shop,x,y+s*1.61,4.17,4.04,.16,1.03,cream);
      }
      for(let row=0;row<2;row++){
        const base=y-1.45+row*1.38;
        part(walls,shop,x,base,4.19,3.84,.11,.74,gold);
        for(let j=0;j<5;j++){
          const u=x+(j-2)*.705,k=(i+row+j)%5,t=.55+.14*(k%3);
          if(type<2){
            part(goods,shop,u,base+.37,4.12,.34,type ? .32 : .265,.31,type?red:0xde8937);
            if(type&&!economy)part(walls,shop,u+.065,base+.72,4.12,.25,.085,.1,teal,.48);
          }else{
            part(walls,shop,u,base+.06+t/2,4.12,.52,t,.42,colors[k]);
            if(!economy)part(walls,shop,u,base+.06+t/2,4.341,.39,.21,.025,cream);
          }
        }
      }
      part(walls,shop,x,y,4.65,.095,3.1,.09,teal);
      part(glass,shop,x,y,4.59,3.76,3.03,1,0xffffff);
      part(lights,shop,x,y+1.4,4.52,3.52,.069,.07,0xffdf89);
      part(shadows,shop,x,y+.78,4.71,4,1.76,1,0xffffff);
    }
    // Branded produce crates on the pavement, well outside the deck.
    if(!economy||i%2===0){
      const x=i%2?-3.1:3.1;
      for(let row=0;row<2;row++){
        const z=5.73,base=.68+row*1.02;
        part(props,shop,x,base+.42,z,2.8,.81,1.47,0xb36937);
        for(let j=0;j<3;j++)part(props,shop,x,base+.16+j*.34,z+.76,2.85,.22,.07,0xf9bb65);
        for(const s of [-1,1])part(props,shop,x+s*1.32,base+.51,z+.8,.17,1.02,.1,cream);
      }
      for(let j=-2;j<=2;j++)part(blades,shop,x+j*.51,2.64,5.76,.285,.3,.3,j%2?red:gold);
    }
  }
  const satin=()=>new T.MeshStandardMaterial({map:paint,roughness:.42});
  const cube=()=>new T.BoxGeometry();
  const sphere=()=>new T.SphereGeometry(1,10,7);
  batch(cube(),satin(),walls);
  batch(sphere(),satin(),goods);
  batch(cube(),new T.MeshStandardMaterial({roughness:.26,metalness:.17}),letters);
  const pane=canvas(256,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,"#ffda8bad");g.addColorStop(.35,"#9ee7ff45");g.addColorStop(1,"#113c4430");
    c.fillStyle=g;c.fillRect(0,0,w,h);
    c.transform(1,0,-.6,1,0,0);c.fillStyle="#fff7df49";
    for(const x of [64,182,203])c.fillRect(x,0,x===182?16:5,h);
  });
  const overhang=canvas(16,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,"#311625ac");g.addColorStop(.58,"#31162556");g.addColorStop(1,"#33234200");
    c.fillStyle=g;c.fillRect(0,0,w,h);
  });
  batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:overhang,transparent:true,depthWrite:false}),eaves);
  batch(new T.PlaneGeometry(),new T.MeshStandardMaterial({map:pane,emissive:0xffac4f,emissiveIntensity:.42,
    transparent:true,depthWrite:false,roughness:.18}),glass);
  batch(cube(),new T.MeshBasicMaterial({toneMapped:false}),lights);
  batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,opacity:.55}),shadows);
  // The sunward side of the roofline alternates cupolas, chimneys and steps.
  const pivot=new T.Object3D();
  for(let i=0;i<48;i++){
    pivot.rotation.y=i*Math.PI/24;pivot.updateMatrix();
    const roof=4*Math.sin(i*1.73)+2*Math.cos(i*.85);
    if(i%4===0){
      part(roofs,pivot,0,roof+2,-119,6.8,3.7,5.7,teal);
      part(roofs,pivot,0,roof+3.9,-119,7.2,.42,6,cream);
      part(domes,pivot,0,roof+4,-119,3.24,3.45,2.73,i%8?gold:red);
      part(roofs,pivot,0,roof+7.64,-119,.19,1.9,.19,gold);
    }else if(i%3===0){
      for(let j=0;j<3;j++)part(roofs,pivot,0,roof+1+j*1.51,-119,12-j*3,1.59,5.54,j===1?cream:0xcd7760);
    }else if(i%2){
      for(const x of [3,5])part(roofs,pivot,x,roof+1.54,-119,.98,3.3,1.3,0xa2604b);
    }
  }
  batch(cube(),new T.MeshBasicMaterial({map:paint}),roofs);
  batch(sphere(),satin(),domes);
  // Different offers use the same sign mounts and one draw per offer.
  const offers=[["Orchard","FRESH DAILY"],["Cold Milk","FARM DAIRY"],["Last Call!","TWO FOR ONE"],["Hot Loaf","BAKED AT SIX"]];

  for(let i=0;i<ads.length;i++){
    const [matrix]=ads[i];
    const [title,sub]=offers[i];
    const ink=canvas(512,200,(c,w,h)=>{
      c.fillStyle=["#1c6660","#275270","#ae2038","#963b25"][i];c.fillRect(0,0,w,h);
      c.strokeStyle="#ffcf78";c.lineWidth=5;c.strokeRect(10,10,492,180);
      c.textAlign="center";c.fillStyle="#fff1c2";c.font="italic bold 84px Georgia";c.fillText(title,256,103);
      c.font="bold 32px Georgia";c.fillText("★  "+sub+"  ★",256,158);
    });
    batch(new T.PlaneGeometry(),new T.MeshStandardMaterial({map:ink,roughness:.34}),[[matrix,0xffffff]]);
  }

  // Register wings sit outside the chute and carry stacked tins and cartons.
  for(const side of [-1,1]){
    const x=side*12.87;
    part(props,identity,x,-5.05,-40,3.68,13.8,6.8,teal);
    part(props,identity,x,1.98,-40,3.79,.31,7,cream);
    part(props,identity,x,1.55,-36.57,3.66,.21,.13,gold);
    for(let j=0;j<3;j++){
      const u=x+(j-1)*1.03,t=1.4+((j+side+2)%3)*.53;
      part(props,identity,u,2.14+t/2,-38.14,.96,t,1.16,colors[(j+3+side)%5]);
      part(props,identity,u,2.14+t/2,-37.54,.72,.65,.055,cream);
      part(props,identity,u,2.14+t/2,-37.49,.46,.13,.06,red);
      part(props,identity,u,2.2+t,-38.14,.91,.14,1.09,gold);
    }
    part(props,identity,x,5.04,-40,.21,6,.2,gold);
    part(props,identity,x,7.03,-40,3.37,3.04,.38,red);
    part(props,identity,x,7.03,-39.79,3.14,2.81,.09,cream);
  }
  const laneSign=canvas(256,224,(c,w,h)=>{
    c.fillStyle="#1b5959";c.fillRect(0,0,w,h);
    c.fillStyle="#ffde94";c.font="bold 34px Georgia";c.textAlign="center";c.fillText("LANE",128,47);
    c.font="bold 168px Georgia";c.fillText("06",128,191);
  });
  const signs=[];
  for(const x of [-12.87,12.87])part(signs,identity,x,7.03,-39.72,2.94,2.62,1,0xffffff);
  batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:laneSign}),signs);
  batch(new RoundedBoxGeometry(1,1,1,1,.05),satin(),props);
  batch(sphere(),satin(),blades);
}

// Open bag with inset gussets, reinforced rim and two paper handles.
export function foldedBag(){
  const positions=[],uv=[];
  function panel(a,b,c,d){
    positions.push(...a,...b,...c,...a,...c,...d);
    uv.push(0,0,1,0,1,1,0,0,1,1,0,1);
  }
  for(const side of [-1,1]){
    const z=side*.29;
    panel([-.46,-.5,z],[.46,-.5,z],[.5,.5,z],[-.5,.5,z]);
    panel([-.5,.5,z],[.5,.5,z],[.5,.44,z*1.06],[-.5,.44,z*1.06]);
    for(const x of [-1,1]){
      panel([x*.46,-.5,z],[x*.34,-.5,0],[x*.4,.5,0],[x*.5,.5,z]);
    }
    for(let j=0;j<10;j++){
      const a=j*Math.PI/10,b=a+Math.PI/10;
      const at=(angle,r)=>[r*Math.cos(angle),.48+r*Math.sin(angle),z*1.02];
      panel(at(a,.23),at(b,.23),at(b,.29),at(a,.29));
    }
  }
  panel([-.46,-.5,-.29],[.46,-.5,-.29],[.46,-.5,.29],[-.46,-.5,.29]);
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();
  return geo;
}
