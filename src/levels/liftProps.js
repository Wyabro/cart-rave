import {loadPreviewCartGltf,preparePreviewCartGltf,disposePreviewCartGltf} from "../ui/cartPreviewGltf.js";
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {lettering} from "./produceProps.js";
import {bindStageFace} from "../carts/cartFace.js";
import {loadStockProp} from "./stockProps.js";

export function liftProps({own,box,group,signal},hall,button,set){
  const dark=0x152235,iron=0x65788a,orange=0xff7327,cream=0xffefbf;
  function pad(p,x,y,z,w,h,d,col,r=.025){
    return box(p,x,y,z,1,1,1,col,own(new RoundedBoxGeometry(w,h,d,3,r)));
  }
  const rod=own(new T.CylinderGeometry(1,1,1,24));
  function tube(p,a,b,r,col){
    const v=new T.Vector3(...a),end=new T.Vector3(...b),mid=v.clone().lerp(end,.5);
    const mesh=box(p,mid.x,mid.y,mid.z,r,v.distanceTo(end),r,col,rod);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(v).normalize());
    if(col===iron){mesh.material.metalness=.63;mesh.material.roughness=.28;}
    return mesh;
  }
  function print(p,x,y,z,w,h,text,bg,fg,caution=false){
    const c=document.createElement("canvas");c.width=1024;c.height=Math.round(1024*h/w);
    const g=c.getContext("2d");g.fillStyle=bg;g.fillRect(0,0,c.width,c.height);
    const enamel=g.createLinearGradient(0,0,0,c.height);
    enamel.addColorStop(0,"#ffffff52");enamel.addColorStop(.48,"#fff0");enamel.addColorStop(.5,"#12093124");enamel.addColorStop(1,"#18081158");
    g.fillStyle=enamel;g.fillRect(0,0,1024,c.height);
    if(caution){
      g.fillStyle="#ffcb42";
      for(const x of [0,938]){
        g.fillRect(x,0,86,c.height);
        g.fillStyle="#151824";
        for(let i=-1;i<4;i++){
          const y=i*78;
          g.beginPath();g.moveTo(x,y);g.lineTo(x+86,y-44);g.lineTo(x+86,y-5);g.lineTo(x,y+39);g.fill();
        }
        g.fillStyle="#ffcb42";
      }
      g.strokeStyle="#fff1c8";g.lineWidth=4;g.strokeRect(97,10,830,c.height-20);
    }else{
      g.strokeStyle="#fffbdf99";g.lineWidth=9;g.strokeRect(15,15,994,c.height-30);
    }
    g.fillStyle=fg;g.textAlign="center";g.textBaseline="middle";g.font="900 "+c.height*(caution?.59:.66)+"px Arial Black, Arial";
    g.fillText(text,512,c.height*.54,caution?785:906);
    const plane=box(p,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    plane.material.map=lettering(c,own);
    plane.material.emissiveMap=plane.material.map;
    plane.material.emissive.setHex(0xffffff);
    plane.material.emissiveIntensity=caution?.24:.48;
    return plane;
  }
  // Bumper-height assistance station. The original lift switch sits in a sprung bezel.
  button.rotation.y=Math.PI;
  pad(button,0,.105,0,.68,.21,.53,iron,.06);
  pad(button,0,.67,0,.25,1.21,.22,dark);
  const shell=pad(button,0,1,0,.58,.92,.26,orange,.036);
  shell.material.roughness=.36;shell.material.metalness=.22;
  pad(button,0,1,.115,.506,.83,.053,dark);
  // The reverse angle sees the service hatch and its stamped vents.
  pad(button,0,1,-.131,.474,.782,.018,dark,.009);
  const hatch=pad(button,0,1,-.143,.436,.74,.014,iron,.007);
  hatch.material.metalness=.57;hatch.material.roughness=.38;
  for(const x of [-.18,.18])for(const y of [.672,1.328])tube(button,[x,y,-.15],[x,y,-.162],.018,dark);
  for(let i=0;i<4;i++){
    pad(button,0,.777+i*.091,-.152,.316,.053,.009,dark,.004);
    pad(button,0,.791+i*.091,-.161,.314,.029,.028,iron,.008).rotation.x=.37;
  }
  const service=group(button,0,1.23,-.151);
  service.rotation.y=Math.PI;
  print(service,0,0,.002,.35,.117,"SERVICE","#162235","#ffdf83");
  // A stamped service panel with a rubber gasket and raised louvers.
  // Both sides of the upright are visible across the two close-ups.
  pad(button,-.29,1,0,.015,.835,.218,dark,.007);
  pad(button,-.298,1,0,.011,.814,.198,iron,.005);
  pad(button,-.306,.859,0,.011,.29,.164,dark,.005);
  for(let j=0;j<5;j++){
    const fin=pad(button,-.312,.752+j*.052,0,.019,.028,.146,iron,.007);
    fin.rotation.z=-.29;fin.material.metalness=.55;
  }
  const legend=group(button,-.32,1.26,0);
  legend.rotation.y=-Math.PI/2;
  const help=print(legend,0,0,.002,.21,.099,"HELP","#ae1021","#ffffff");
  for(const x of [-.21,.21])for(const y of [.64,1.106])tube(button,[x,y,.14],[x,y,.158],.022,iron);
  tube(button,[0,.866,.14],[0,.866,.186],.212,iron);
  tube(button,[0,.866,.182],[0,.866,.201],.181,0xffd642);
  const call=set.panel.emergencyButton;
  own(call.geometry);own(call.material);
  button.add(call);call.scale.set(1.74,1.46,1.74);
  const grip=group(button,0,.866,0);
  for(const z of [-.027,-.012,.003,.018]){
    tube(grip,[0,0,z],[0,0,z+.006],.169,dark);
  }
  pad(button,0,1.461,0,.336,.039,.16,dark);
  const status=pad(button,0,1.494,0,.27,.062,.119,0xee3311);
  const shut=print(legend,0,0,.002,.21,.099,"CLOSE","#006255","#ffffff");
  for(const y of [.637,1.382])for(const z of [-.065,.065]){
    tube(button,[-.302,y,z],[-.311,y,z],.019,dark);
    tube(button,[-.311,y,z],[-.315,y,z],.014,iron);
    box(button,-.316,y,z,.003,.004,.022,dark).rotation.x=.54+y+z;
  }
  for(const z of [.148,.184])tube(button,[0,.866,z],[0,.866,z+.008],.201,dark);
  pad(button,-.308,1.26,0,.025,.144,.243,dark,.012);
  pad(button,-.309,1.098,0,.019,.062,.166,dark,.009);
  const indicator=pad(button,-.321,1.098,0,.007,.027,.125,0x181c2e,.003);
  // Recessed service bay behind the press. Keep the floor clear of extra controls.
  pad(hall,0,1.8,-3.44,13,3.6,.16,0x243348);
  for(let j=-6;j<=6;j++){
    pad(hall,j,.81,-3.29,.97,1.61,.064,0x35475c);
    pad(hall,j,2.6,-3.29,.97,1.92,.064,0x2b3d52);
  }
  for(const y of [.22,1.61])pad(hall,0,y,-3.206,13,.116,.133,dark);
  for(const x of [-2.39,2.39]){
    tube(hall,[x,0,-3.07],[x,3.65,-3.07],.092,iron);
    for(const y of [.46,2.58])tube(hall,[x,y,-3.07],[x,y+.114,-3.07],.124,dark);
    box(hall,x,.009,-1.54,.077,.016,3.09,0xe9ae42);
  }
  const opposite=legend.clone();
  opposite.position.x=-legend.position.x;
  opposite.rotation.y=Math.PI/2;
  button.add(opposite);
  for(const child of [...button.children]){
    if(child===legend||child.position.x>-.29)continue;
    const twin=child.clone();
    twin.position.x*=-1;
    button.add(twin);
  }
  const press=group(hall,.29,0,-1.81);
  const {map,roughnessMap}=set.backWall.material;
  pad(press,0,1.42,-1.4,3.21,2.87,.22,0x182638);
  const rear=pad(press,0,1.05,-1.262,2.58,1.56,.046,0x6989ac,.012);
  Object.assign(rear.material,{map,roughnessMap,roughness:.69,metalness:.28});
  for(const side of [-1,1]){
    const column=pad(press,side*1.49,1.31,0,.309,2.62,1.97,orange);
    // Use the cab's scuffed wall plate, tinted back to industrial orange.
    Object.assign(column.material,{map,roughnessMap,roughness:.76,metalness:.25});
    column.material.color.multiplyScalar(10);
    tube(press,[side*.99,1.98,.72],[side*.99,2.56,.72],.105,iron);
    // Recessed steel guides frame the reaction inside the idle press.
    pad(press,side*1.323,1.027,.48,.036,1.51,.41,dark,.012);
    pad(press,side*1.3,1.027,.48,.023,1.51,.23,iron,.009);
    for(const y of [.43,1.58])tube(press,[side*1.28,y,.48],[side*1.3,y,.48],.04,dark);
  }
  pad(press,0,2.585,.14,3.36,.65,1.89,0xb31e2b);
  pad(press,0,1.91,0,2.643,.216,1.94,dark);
  pad(press,0,.14,0,2.72,.28,2.22,iron);
  pad(press,0,2.585,1.094,3.19,.584,.059,dark,.026);
  print(press,0,2.585,1.126,3.077,.477,"CART RECYCLING","#92121d","#fff7e0",true);
  const glow=new T.PointLight(0xffcf92,3.7,3);
  glow.position.set(0,1.68,1.28);
  press.add(glow);
  for(const side of [-1,1]){
    const x=side*1.486;
    pad(press,x,1.29,1,.184,1.88,.04,dark);
    for(const y of [.21,2.15])tube(press,[x,y,.982],[x,y,1.123],.049,iron);
    for(let j=0;j<5;j++)pad(press,x,1.26+j*.142,1.03,.11,.069,.032,iron,.011);
    pad(press,x,.774,1.033,.088,.593,.042,0xff3817).material.emissive.setHex(0xff2112);
    tube(press,[side*.99,2.09,.72],[side*.99,2.39,.72],.162,dark);
    tube(press,[side*.99,2.016,.72],[side*.99,2.087,.72],.143,orange);
  }
  for(const y of [.152,1.919]){
    const z=y>1?.977:1.118;
    pad(press,0,y,z,2.608,.174,.024,0xffb31b,.008);
    for(let j=-5;j<=5;j++)box(press,j*.228,y,z+.017,.121,.186,.015,dark).rotation.z=-.49;
  }
  for(let j=-4;j<=4;j++)tube(press,[-1.3,.243,j*.21],[1.3,.243,j*.21],.066,iron);
  // The captive cart stays on its rollers. Paint all four contact points
  // and the basket shadow onto one surface aligned with its wheelbase.
  const yaw=2.61,falloff=document.createElement("canvas");
  falloff.width=512;falloff.height=384;
  const paint=falloff.getContext("2d"),shadow=paint.createRadialGradient(0,0,.14,0,0,1);
  shadow.addColorStop(0,"#070916ee");shadow.addColorStop(1,"#07091600");
  function ground(x,z,w,d){
    paint.save();paint.translate(256+200*x,192+200*z);paint.scale(w*100,d*100);
    paint.fillStyle=shadow;paint.fillRect(-1,-1,2,2);paint.restore();
  }
  ground(0,0,2.42,1.84);
  for(const x of [-.509,.509])for(const z of [-.393,.366])
    ground(x*Math.cos(yaw)+z*Math.sin(yaw),z*Math.cos(yaw)-x*Math.sin(yaw),.42,.42);
  const contact=box(press,0,.313,0,2.56,1.92,1,0xffffff,own(new T.PlaneGeometry()));
  contact.rotation.x=-Math.PI/2;
  Object.assign(contact.material,{transparent:true,depthWrite:false,map:lettering(falloff,own)});
  let cart,react;
  const cartReady=loadPreviewCartGltf("rave","silverMirror").then(model=>{
    if(signal.aborted)return disposePreviewCartGltf(model);
    cart=model;
    preparePreviewCartGltf(model,"rave",0xf7c344,"classic");
    model.scale.setScalar(.546);
    model.position.set(0,.309+1.26*.546,0);
    model.rotation.y=yaw;
    press.add(model);
    model.updateMatrixWorld(true);
    react=bindStageFace(model);
  });
  const bucket=group(hall,-1.14,0,.083);
  const bucketReady=loadStockProp("bucket",own,signal).then(model=>{
    if(signal.aborted)return;
    if(model){
      // Keep the hall mark and floor shadow. Turn the warning label to camera.
      model.name="StockBucket";
      model.position.y=.336;
      model.scale.set(.518,.672,.75);
      model.rotation.y=Math.PI/2;
      bucket.add(model);
      return;
    }
    const drum=box(bucket,0,.363,0,1,1,1,0xffb619,own(new T.CylinderGeometry(.35,.269,.606,40,1,true)));
    drum.material.side=T.DoubleSide;
    tube(bucket,[0,.026,0],[0,.089,0],.272,dark);
    const water=tube(bucket,[0,.485,0],[0,.5,0],.322,0x225071);
    water.material.roughness=.09;
    drum.material.roughness=.34;
    function ring(y,r,width,col){
      const m=box(bucket,0,y,0,1,1,1,col,own(new T.TorusGeometry(r,width,10,48)));
      m.rotation.x=Math.PI/2;
    }
    ring(.501,.247,.004,0x639cb6);
    ring(.663,.35,.028,orange);
    ring(.113,.28,.019,orange);
    ring(.608,.345,.012,orange);
    for(const side of [-1,1])tube(bucket,[side*.31,.571,0],[side*.368,.571,0],.049,dark);
    cord(bucket,[[-.362,.57,0],[-.317,.371,.176],[0,.269,.286],[.317,.371,.176],[.362,.57,0]],.015,iron);
    tube(bucket,[-.119,.271,.289],[.119,.271,.289],.029,dark);
  });
  // Dress only the recycling bay, keeping the press and its moving face clear.
  // Cabinet feet sit against the trim at z = -3.14, proud of the wall panels.
  async function fixture(kind,x,y,z,w,h,d,yaw){
    const model=await loadStockProp(kind,own,signal);
    if(!model||signal.aborted)return;
    model.position.set(x,y+h/2,z);
    model.rotation.y=yaw;
    model.scale.set(w,h,d);
    // Preserve the hose decal on dark glass. The beacon stays lit without
    // a transmission pass or a flashing light during the cart's reaction.
    for(const part of model.children){
      const m=part.material;
      if(m.name.startsWith("trans__glass__firebox"))m.color.setHex(0x253547);
      if(m.name.startsWith("opaque__metal__painted_red"))m.color.setHex(0xb4131c);
      if(m.name.startsWith("trans__glass__red_firelamp")){
        m.transmission=0;
        m.emissive.setHex(0xff3114);
      }
      if(kind==="trolley"&&m.name.includes("__plastic__")){
        m.metalness=0;
        m.color.multiplyScalar(1.45);
      }
    }
    hall.add(model);
    if(kind==="alarm")tube(hall,[x,2.73,-3.21],[x,3.6,-3.21],.028,iron);
    if(kind==="hose")pad(hall,x,y+h/2,-3.2,.72,1.42,.12,dark);
    if(y===0){
      const shade=box(hall,x,.018,z,w*.65,d*.65,1,dark,own(new T.CircleGeometry(1,48)));
      shade.rotation.set(-Math.PI/2,yaw,0,"YXZ");
      Object.assign(shade.material,{transparent:true,opacity:.39,depthWrite:false});
    }
  }
  const ready=Promise.all([cartReady,bucketReady,
    fixture("trolley",3.62,0,-2.27,.8,1.42,1.27,.48),
    fixture("wetfloor",1.87,0,.09,.35,.92,.405,-Math.PI/2-.16),
    fixture("hose",-3.96,.72,-2.88,.53,1.53,.8,-Math.PI/2),
    fixture("alarm",-3.96,2.53,-3.075,.36,.29,.29,-Math.PI/2),
  ]);
  function cord(parent,points,r,col){
    const path=new T.CatmullRomCurve3(points.map(point=>new T.Vector3(...point)));
    return box(parent,0,0,0,1,1,1,col,own(new T.TubeGeometry(path,16,r,7,false)));
  }
  const mop=group(hall,-.589,0,.476);
  tube(mop,[0,.139,0],[-.7,2.31,-.282],.036,0xffc95b);
  pad(mop,0,.186,0,.375,.119,.159,0x147479);
  const shaft=group(mop,0,.139,0);
  shaft.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(-.7,2.171,-.282).normalize());
  for(const [a,b,r,col] of [[.07,.248,.068,iron],[.219,.266,.077,dark],[1.88,2.32,.054,0x167575],[1.88,1.928,.061,dark],[2.292,2.35,.059,dark]])
    tube(shaft,[0,a,0],[0,b,0],r,col);
  pad(mop,0,.148,0,.397,.051,.174,iron,.016);
  for(const x of [-.13,.13])tube(mop,[x,.195,.071],[x,.195,.092],.023,iron);
  for(let j=0;j<31;j++){
    const a=j*2.4,x=Math.cos(a),z=Math.sin(a),length=.29+.09*Math.sin(j*7);
    cord(mop,[[x*.137,.157,z*.046],[x*.181,.102,z*.112],[x*.216,.044,z*.158],
      [x*length,.033,z*.219],[x*(length+.062)-z*.046,.035,z*.237+x*.04]],.024,j%3?cream:0xcabd9c);
  }
  for(const [parent,x,z,w,d] of [[mop,0,0,.42,.264],[bucket,0,0,.376,.35],[press,0,0,1.65,1.2]]){
    const shade=box(parent,x,.018,z,w,d,1,dark,own(new T.CircleGeometry(1,48)));
    shade.rotation.x=-Math.PI/2;
    shade.material.transparent=true;shade.material.opacity=.39;shade.material.depthWrite=false;
  }
  return {ready,dispose(){if(cart)disposePreviewCartGltf(cart);},pose(s){
    const closing=s.t>=18;
    set.lights.emergency.color.setHex(closing?0x45ffad:0xff3126);
    status.material.color.setHex(closing?0x1b9b71:0xee3311);
    help.visible=opposite.children[0].visible=!closing;
    shut.visible=opposite.children[1].visible=closing;
    call.position.set(0,.866,.279-Math.max(0,s.press+s.shut-.31));
    grip.position.z=call.position.z;
    call.material.color.setHex(closing?0x17b799:0xd62828);
    call.material.emissive.setHex(closing?0x13ffc1:0xff2218);
    status.material.emissive.setHex(closing?(s.close>.8?0x49ff8d:0x082726):s.elevator.emergencyLit?0xff3912:0x300000);
    indicator.material.emissive.copy(status.material.emissive);
    // The trapped employee notices the open doors. The press never moves.
    if(hall.visible)react?.({fall:s.realization},.44-s.realization*.76);
  }};
}
