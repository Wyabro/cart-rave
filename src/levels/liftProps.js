import {loadPreviewCartGltf,preparePreviewCartGltf,disposePreviewCartGltf} from "../ui/cartPreviewGltf.js";
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {lettering} from "./produceProps.js";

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
  function print(p,x,y,z,w,h,text,bg,fg){
    const c=document.createElement("canvas");c.width=1024;c.height=Math.round(1024*h/w);
    const g=c.getContext("2d");g.fillStyle=bg;g.fillRect(0,0,c.width,c.height);
    g.fillStyle=fg;g.textAlign="center";g.textBaseline="middle";g.font="900 "+c.height*.73+"px Arial";
    g.fillText(text,512,c.height*.54,940);
    const plane=box(p,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    plane.material.map=lettering(c,own);
    plane.material.emissiveMap=plane.material.map;
    plane.material.emissive.setHex(0xffffff);
    plane.material.emissiveIntensity=.58;
    return plane;
  }
  // Bumper-height assistance station. The original lift switch sits in a sprung bezel.
  button.rotation.y=Math.PI;
  pad(button,0,.105,0,.68,.21,.53,iron,.06);
  pad(button,0,.67,0,.25,1.21,.22,dark);
  pad(button,0,1,0,.58,.92,.26,orange,.036);
  pad(button,0,1,.115,.506,.83,.053,dark);
  const legend=group(button,-.292,1.26,0);
  legend.rotation.y=-Math.PI/2;
  const help=print(legend,0,0,.002,.198,.103,"HELP","#ac1521","#ffffff");
  for(const x of [-.21,.21])for(const y of [.64,1.106])tube(button,[x,y,.14],[x,y,.158],.022,iron);
  tube(button,[0,.866,.14],[0,.866,.183],.212,iron);
  tube(button,[0,.866,.181],[0,.866,.195],.18,0xffd642);
  const call=set.panel.emergencyButton;
  button.add(call);call.scale.set(1.74,1.46,1.74);
  const status=pad(button,0,1.475,0,.27,.076,.119,0xee3311);
  const shut=print(legend,0,0,.002,.21,.105,"CLOSE","#054448","#ffffff");
  for(const y of [.637,1.395]){
    for(const x of [-.109,.109])tube(button,[-.291,y,x],[-.305,y,x],.015,iron);
  }
  for(let j=0;j<5;j++)pad(button,-.293,.769+j*.047,0,.014,.021,.143,dark,.006);
  for(const z of [.148,.184])tube(button,[0,.866,z],[0,.866,z+.008],.201,dark);
  pad(button,-.294,1.26,0,.008,.15,.247,dark);
  legend.position.x=-.301;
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
  opposite.position.x=.301;
  opposite.rotation.y=Math.PI/2;
  button.add(opposite);
  for(const child of [...button.children]){
    if(child===legend||child.position.x>-.29)continue;
    const twin=child.clone();
    twin.position.x*=-1;
    button.add(twin);
  }
  const press=group(hall,.29,0,-1.81);
  pad(press,0,1.42,-1.4,3.21,2.87,.22,0x182638);
  for(const side of [-1,1]){
    pad(press,side*1.49,1.31,0,.309,2.62,1.97,orange);
    tube(press,[side*.99,1.98,.72],[side*.99,2.56,.72],.105,iron);
  }
  pad(press,0,2.585,.14,3.36,.65,1.89,0xb31e2b);
  pad(press,0,1.91,0,2.643,.216,1.94,dark);
  pad(press,0,.14,0,2.72,.28,2.22,iron);
  print(press,0,2.585,1.093,3.13,.54,"CART RECYCLING","#991423","#fff7e0");
  const glow=new T.PointLight(0xffcf92,3.7,3);
  glow.position.set(0,1.68,1.28);
  press.add(glow);
  for(const side of [-1,1]){
    const x=side*1.486;
    pad(press,x,1.29,1,.184,1.88,.04,dark);
    for(const y of [.21,2.15,2.82])tube(press,[x,y,.982],[x,y,1.123],.049,iron);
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
  let cart;
  const ready=loadPreviewCartGltf("rave","silverMirror").then(model=>{
    if(signal.aborted)return disposePreviewCartGltf(model);
    cart=model;
    preparePreviewCartGltf(model,"rave",0xf7c344,"classic");
    model.scale.setScalar(.546);
    model.position.set(0,.28+1.26*.546,0);
    model.rotation.y=2.14;
    press.add(model);
  });
  const bucket=group(hall,-1.14,0,.083);
  const drum=box(bucket,0,.363,0,1,1,1,0xffb619,own(new T.CylinderGeometry(.35,.269,.606,40,1,true)));
  drum.material.side=T.DoubleSide;
  tube(bucket,[0,.026,0],[0,.089,0],.272,dark);
  const water=tube(bucket,[0,.485,0],[0,.5,0],.322,0x225071);
  water.material.roughness=.09;
  drum.material.roughness=.34;
  ring(bucket,.501,.247,.004,0x639cb6);
  function ring(p,y,r,width,col){
    const m=box(p,0,y,0,1,1,1,col,own(new T.TorusGeometry(r,width,10,48)));
    m.rotation.x=Math.PI/2;
  }
  ring(bucket,.663,.35,.028,orange);
  ring(bucket,.113,.28,.019,orange);
  function cord(parent,points,r,col){
    const path=new T.CatmullRomCurve3(points.map(point=>new T.Vector3(...point)));
    return box(parent,0,0,0,1,1,1,col,own(new T.TubeGeometry(path,16,r,7,false)));
  }
  ring(bucket,.608,.345,.012,orange);
  for(const side of [-1,1])tube(bucket,[side*.31,.571,0],[side*.368,.571,0],.049,dark);
  cord(bucket,[[-.362,.57,0],[-.317,.371,.176],[0,.269,.286],[.317,.371,.176],[.362,.57,0]],.015,iron);
  tube(bucket,[-.119,.271,.289],[.119,.271,.289],.029,dark);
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
    call.material.color.setHex(closing?0x17b799:0xd62828);
    call.material.emissive.setHex(closing?0x13ffc1:0xff2218);
    status.material.emissive.setHex(closing?(s.close>.8?0x49ff8d:0x082726):s.elevator.emergencyLit?0xff3912:0x300000);
  }};
}
