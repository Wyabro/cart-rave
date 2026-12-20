import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export function market({shops,part,batch,canvas,paint,shade,economy}){
  const cream=0xffedbd,teal=0x145455,red=0xc93243,gold=0xf8af32;
  const walls=[],goods=[],glass=[],lights=[],props=[],roofs=[],domes=[],blades=[],shadows=[],eaves=[];
  const names=["BAKERY","FRESH FRUIT","DAIRY","CORNER MARKET","PANTRY"];
  const colors=[red,cream,teal,gold,0xef8452];
  const identity=new T.Object3D();
  const tanks=[],caps=[],trees=[],skyline=[];
  for(const [i,shop] of shops.entries()){
    const h=shop.userData.shopHeight,y=h*.49,type=Math.floor(i/2)%5;
    part(eaves,shop,.22,h*.66-1.18,4.79,12.5,2.25,1,0xffffff);
    // Oversized shop emblems read across the deck even when text is too small.
    if(i===0){
      part(blades,shop,0,h+3,0,5.9,2.15,2.4,0xcc6620,.17);
      part(blades,shop,0,h+3.48,.3,5.6,1.95,2.4,0xffba43,.17);
      for(let j=-2;j<=2;j++)part(blades,shop,j*1.58,h+4+j*.25,2.32,.28,1.06,.23,cream,-.52);
    }else if(i===3){
      for(const s of [-1,1]){
        part(blades,shop,s*2.16,h+3,0,2.6,2.55,2.6,s<0?red:0xf04237);
        part(blades,shop,s*2.16-.8,h+4,2.18,.42,.64,.22,0xffce99,-.5);
        part(walls,shop,s*1.1,h+7,0,.33,5.1,.35,teal,s*.46);
      }
      part(blades,shop,1.86,h+9.2,0,2.65,.87,1.1,0x61ab55,-.32);
    }else if(i===5){
      part(tanks,shop,0,h+4,0,2.47,6.8,2.47,cream);
      part(blades,shop,0,h+7.2,0,2.47,1.55,2.47,cream);
      part(tanks,shop,0,h+8.6,0,1.25,1.7,1.25,cream);
      part(tanks,shop,0,h+9.63,0,1.51,.59,1.51,red);
      part(tanks,shop,0,h+4,0,2.5,2.9,2.5,0x277594);
      part(blades,shop,0,h+4,2.49,1,1.12,.11,cream);
    }else if(i===9||i===13){
      for(const x of [-2,2])for(const z of [-1.6,1.6])part(walls,shop,x,h+3,z,.35,5,.35,teal);
      part(tanks,shop,0,h+6.6,0,3,4.9,3,0xd87745);
      for(const y of [4.5,6,8.6])part(tanks,shop,0,h+y,0,3.1,.22,3.1,cream);
      part(caps,shop,0,h+10.35,0,3.6,2.8,3.6,teal);
    }
    if(i%2===1||i===0){
      part(walls,shop,-4.8,h+2.36,-1,1.6,4.3,1.6,0x9a5240);
      part(walls,shop,-4.8,h+4.5,-1,2,.5,2,cream);
      if(!economy)for(let j=0;j<4;j++)part(walls,shop,-4.8,h+1+j*.62,-.16,1.18,.22,.1,teal);
    }
    // Tall clipped topiary breaks up the repeating strip of roofs.
    const height=10+4*Math.sin(i*2.1);
    part(walls,shop,9.5,height*.42-.1,2,.76,height*.84+.2,.8,0x935539);
    part(walls,shop,5,2.4,7.6,.22,5.2,.22,teal);
    part(walls,shop,5,.32,7.6,.68,1,.68,teal);
    part(lights,shop,5,5.32,7.6,.86,1.05,.86,0xffdf89);
    part(caps,shop,5,6.14,7.6,.84,.68,.84,teal);
    part(trees,shop,9.5,height,2,2.72,5.1,2.72,i%2?0x458959:0x217366);
    // One framed fascia carries both the name and the smaller service line.
    if(i%2===0){
      part(walls,shop,0,h-1.07,3.86,11.72,3.15,.44,gold);
      const taglines=["BAKED AT SIX","FRESH DAILY","COLD MILK","OPEN DAILY","LAST CALL"];
      const ink=canvas(640,160,(c,w,h)=>{
        c.fillStyle="#134e51";c.fillRect(0,0,w,h);
        c.strokeStyle="#ffcf78";c.lineWidth=3;c.strokeRect(8,8,w-16,h-16);
        c.textAlign="center";c.fillStyle="#fff2cb";c.font="bold 81px Georgia";
        c.fillText(names[type],320,91,584);
        c.font="bold 30px sans-serif";c.fillStyle="#ffce77";
        c.fillText(taglines[type],320,133);
        for(const x of [62,462])c.fillRect(x,121,116,3);
      });
      const panel=[];
      part(panel,shop,0,h-1.07,4.1,11.45,2.94,1,0xffffff);
      batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:ink}),panel).name="checkout-fascia";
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
  batch(new T.CylinderGeometry(1,1,1,18),satin(),tanks);
  batch(new T.ConeGeometry(1,1,16),satin(),caps);
  batch(new T.IcosahedronGeometry(1,2),satin(),trees).name="checkout-topiary";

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
    if(i%7===2){
      const altitude=37+7*Math.sin(i);
      for(const x of [-11,0,10])part(domes,pivot,x,altitude+(x?0:3),-156,10,x?3:6,6,0xffedcf);
    }
    const top=5+12*Math.sin(i*2.13)**2+3*Math.cos(i*.7);
    const tint=[0x57859c,0x8c7790,0x698591,0xb58578][i%4];
    part(skyline,pivot,0,top/2-6,-161,19,top+12,14,tint);
    if(i%3===0){
      for(let j=0;j<3;j++)part(skyline,pivot,0,top+1.4+2.8*j,-161,14-4*j,2.85,11-3*j,tint);
      part(skyline,pivot,0,top+10,-161,.7,4,.7,tint);
    }else if(i%3===1){
      part(skyline,pivot,4,top+1.6,-161,8,3.2,11,tint);
    }
    if(!economy){
      for(let j=0;j<3;j++)part(skyline,pivot,(i%3-1)*4,top-2-j*3,-153.9,i%3===1?15:6,.8,.2,0xffdda4);
      part(skyline,pivot,4,top+1.3,-161,1.1,2.7,1.1,tint);
    }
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
  batch(cube(),new T.MeshBasicMaterial({map:paint}),skyline);
  batch(sphere(),satin(),domes);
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
