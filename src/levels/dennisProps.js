import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";

export function dennisProps({box,group,own,cast,world},holder,halves,peel,mic){
  const brass=0xe8ac41,steel=0x8798a2,ink=0x142636,red=0xac2534,cream=0xffedbd;
  function part(p,x,y,z,geo,color){
    const m=box(p,x,y,z,1,1,1,color,own(geo));
    if(color===steel||color===brass){
      m.material.metalness=.65;m.material.roughness=.3;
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

  // Table microphone on a weighted stand, with a braided flexible neck.
  disc(mic,.026,.22,.052,ink);
  disc(mic,.061,.19,.022,steel);
  disc(mic,.118,.071,.11,ink);
  disc(mic,.516,.028,.89,steel);
  for(const y of [.15,.86,.927])disc(mic,y,.042,.031,brass);
  pipe(mic,[[0,.93,0],[-.012,1.02,.005],[-.117,1.075,-.035],[-.146,1.167,-.084]],.025,ink);
  const head=group(mic,-.145,1.207,-.103);
  head.rotation.x=-.54;
  pad(head,0,0,0,.164,.224,.135,.054,ink);
  for(const side of [-1,1]){
    for(let i=-3;i<=3;i++)pad(head,0,i*.024,side*.064,.144,.011,.017,.005,steel);
    pad(head,0,0,side*.071,.023,.194,.016,.006,brass);
  }
  disc(head,-.114,.045,.031,brass);
  // The clips stay on the rails as each half pivots about its outside corner.
  const sheet=group(holder,0,.224,.054);
  pad(sheet,0,-.267,0,1.054,.528,.006,.003,cream);
  pad(sheet,0,-.072,.006,.83,.027,.003,.001,red);
  for(let i=0;i<6;i++)pad(sheet,0,-.145-i*.061,.006,.87,.009,.002,.001,steel);
  const rails=[];
  const split=[[0,.228],[-.039,.128],[.031,.052],[-.023,-.012],[.052,-.118],[-.01,-.196],[0,-.334]];
  for(const [i,half] of halves.entries()){
    const side=i?1:-1;
    const rail=group(holder,side*.57,.18,0);
    rails.push(rail);
    pipe(rail,[[0,0,-.062],[0,-.18,-.25],[0,-.21,-.56]],.034,steel);
    pipe(rail,[[0,0,-.062],[0,.043,-.31],[0,.117,-.54]],.025,brass);
    for(const z of [-.07,-.46])pad(rail,0,-.024,z,.119,.194,.079,.019,ink);
    const outline=new T.Shape();
    outline.moveTo(side*.035,.051);
    for(const [x,y] of split)outline.lineTo(x-side*.57,y-.18);
    outline.lineTo(side*.035,-.514);
    outline.closePath();
    part(half,0,0,-.036,new T.ExtrudeGeometry(outline,{depth:.052,bevelSize:.003,bevelThickness:.003,bevelSegments:2}),0x845131);
    pad(half,-side*.306,-.23,.023,.424,.493,.012,.005,cream);
    pad(half,-side*.306,-.058,.032,.376,.028,.006,.002,0x215445);
    for(let row=0;row<5;row++){
      const y=-.141-row*.066;
      pad(half,-side*.452,y,.032,.024,.024,.005,.002,0xac7840);
      pad(half,-side*.286,y,.032,.258,.009,.005,.002,steel);
    }
    pad(rail,0,0,.034,.132,.117,.051,.013,brass);
    pad(rail,0,0,.064,.09,.074,.017,.008,ink);
    const rivet=disc(rail,0,.023,.029,steel);
    rivet.rotation.x=Math.PI/2;rivet.position.z=.082;
  }
  const brow=group(cast.gary.body,.34,.56,-1.131);
  pipe(brow,[[-.195,-.018,0],[-.068,.022,0],[.128,.026,.006],[.185,.001,.01]],.024,ink);
  // Four tapered, curling strips around the same stem in the bite and floor shots.
  const skin=0xffbf17,tip=0x653923;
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
    g.setIndex(indices);g.computeVertexNormals();
    const strip=part(flap,0,0,0,g,skin);
    strip.material.side=T.DoubleSide;
    const liner=box(flap,0,.006,0,1,1,.76,cream,g);
    liner.material.side=T.DoubleSide;
  }
  pipe(peel,[[0,.087,0],[0,.18,0],[-.031,.274,0]],.047,skin);
  pipe(peel,[[-.03,.268,0],[-.041,.298,0]],.043,tip);
  const morsel=group(world,-1.065,1.015,2.59);
  for(const [x,y,z] of [[.025,0,.12],[.535,.066,.005]]){
    part(morsel,x,y,z,new T.SphereGeometry(.064,14,10),cream);
  }
  pipe(morsel,[[.025,0,.135],[.18,-.04,-.012],[.357,-.014,-.01],[.53,.066,0]],.067,cream);

  return s=>{
    flaps.forEach((flap,i)=>{
      flap.rotation.z=-(1-s.drop)*[.52,1.02,.76,.92][i];
      flap.scale.x=1+(1-s.drop)*(i===1?.48:.15);
    });
    brow.rotation.z=-.08+s.brow*.48;
    brow.position.y=.555+.04*s.brow;
    sheet.rotation.x=-Math.PI*s.page;
    sheet.visible=s.page<.98;
    for(const [i,half] of halves.entries()){
      const side=i?1:-1;
      const x=side*.57*Math.cos(s.bend*.38);
      half.position.x=rails[i].position.x=x;
      half.rotation.y=side*s.bend*.38;
      half.rotation.z=side*s.break*.98;
    }
    morsel.visible=s.t>=5.48&&s.bite<.99;
    morsel.scale.set(1-s.bite,1-s.bite*.49,1-s.bite*.6);
    morsel.position.z=2.59+s.bite*.115;

  };
}
