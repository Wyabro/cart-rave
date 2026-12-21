import {createRedPusher} from "./cupDock.js";
import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {lettering} from "./produceProps.js";

export function liftProps({own,box,group},hall,button,set){
  const dark=0x152235,iron=0x65788a,orange=0xff7327,cream=0xffefbf;
  function pad(p,x,y,z,w,h,d,col,r=.025){
    return box(p,x,y,z,1,1,1,col,own(new RoundedBoxGeometry(w,h,d,3,r)));
  }
  const rod=own(new T.CylinderGeometry(1,1,1,24));
  function tube(p,a,b,r,col){
    const v=new T.Vector3(...a),end=new T.Vector3(...b),mid=v.clone().lerp(end,.5);
    const mesh=box(p,mid.x,mid.y,mid.z,r,v.distanceTo(end),r,col,rod);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(v).normalize());
    return mesh;
  }
  function print(p,x,y,z,w,h,text,bg,fg){
    const c=document.createElement("canvas");c.width=1024;c.height=Math.round(1024*h/w);
    const g=c.getContext("2d");g.fillStyle=bg;g.fillRect(0,0,c.width,c.height);
    g.fillStyle=fg;g.textAlign="center";g.textBaseline="middle";g.font="900 "+c.height*.73+"px Arial";
    g.fillText(text,512,c.height*.54,940);
    const plane=box(p,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    plane.material.map=lettering(c,own);
  }
  // Bumper-height assistance station. The original lift switch sits in a sprung bezel.
  button.rotation.y=Math.PI;
  pad(button,0,.105,0,.68,.21,.53,iron,.06);
  pad(button,0,.67,0,.25,1.21,.22,dark);
  pad(button,0,1,0,.58,.92,.26,orange,.036);
  pad(button,0,1,.115,.506,.83,.053,dark);
  const legend=group(button,-.292,1.26,0);
  legend.rotation.y=-Math.PI/2;
  print(legend,0,0,.002,.198,.103,"HELP","#ac1521","#ffffff");
  for(const x of [-.21,.21])for(const y of [.64,1.106])tube(button,[x,y,.14],[x,y,.158],.022,iron);
  tube(button,[0,.866,.14],[0,.866,.183],.212,iron);
  tube(button,[0,.866,.181],[0,.866,.195],.18,0xffd642);
  const call=set.panel.emergencyButton;
  button.add(call);call.scale.set(1.74,1.46,1.74);
  const status=pad(button,0,1.475,0,.27,.076,.119,0xee3311);
  // Restricted corridor. The close control lights without a visible operator.
  for(const side of [-1,1]){
    pad(hall,side*2.95,1.95,-3.6,.147,4.08,9,0x568081);
    for(let j=0;j<5;j++){
      pad(hall,side*2.83,1.54,.24-j*1.82,.18,3,.995,dark);
      pad(hall,side*2.725,1.5,.24-j*1.82,.057,2.89,.903,0x91a6a8);
    }
    pad(hall,side*2.63,.81,-3.66,.098,.081,9,cream);
  }
  const station=group(hall,1.214,0,.19);
  pad(station,0,.604,0,.121,1.208,.116,iron);
  pad(station,0,.058,0,.386,.116,.325,dark);
  pad(station,0,1.356,0,.453,.635,.212,dark,.046);
  pad(station,0,1.355,.103,.397,.583,.045,iron);
  print(station,0,1.536,.129,.347,.137,"CLOSE","#192233","#ffeab4");
  const key=pad(station,0,1.29,.146,.295,.241,.07,0xeda732);
  for(const side of [-1,1]){
    for(const dy of [-1,1])pad(key,side*.07,dy*.034,.039,.089,.023,.014,dark).rotation.z=side*dy*.8;
  }
  const shadow=own(new T.CircleGeometry(1,48));
  for(const [x,z,w,d] of [[0,-.22,.849,.44],[-.96,.17,.468,.45],[-.548,.61,.39,.242],[1.214,.184,.311,.293]]){
    const pool=box(hall,x,.009,z,w,d,1,0x1b172d,shadow);
    pool.material.transparent=true;pool.material.opacity=.46;pool.material.depthWrite=false;
    pool.rotation.x=-Math.PI/2;
  }
  // No operator on screen. Leave the equipment exactly where the shift stopped.
  const {p}=createRedPusher(hall);
  p.position.set(.033,0,-.27);
  p.rotation.y=-.28;
  p.scale.setScalar(.84);
  p.traverse(o=>{if(o.isMesh){own(o.geometry);own(o.material);}});
  for(const x of [-.74,.74]){
    pad(p,x,.476,.468,.094,.121,.036,cream);
    tube(p,[x,.351,.481],[x,.351,.521],.036,iron);
  }
  for(const y of [.46,.54,.62])pad(p,.518,y,.479,.256,.029,.022,dark);
  const bucket=group(hall,-.962,0,.173);
  const yellow=0xfac31d;
  pad(bucket,0,.172,0,.698,.12,.623,dark,.044);
  pad(bucket,0,.427,0,.639,.461,.571,yellow,.067);
  pad(bucket,0,.647,0,.698,.095,.61,orange,.046);
  pad(bucket,0,.69,0,.593,.046,.491,0x34505a);
  print(bucket,0,.421,.292,.499,.178,"CAUTION","#ffcd27","#271d25");
  for(const side of [-1,1]){
    for(const z of [-.188,.188]){
      const x=side*.218;
      tube(bucket,[x,.091,z-.067],[x,.091,z+.067],.092,dark);
      tube(bucket,[x,.091,z-.074],[x,.091,z+.074],.049,iron);
    }
    tube(bucket,[side*.305,.536,0],[side*.28,.829,-.179],.02,iron);
  }
  tube(bucket,[-.28,.829,-.179],[.28,.829,-.179],.039,dark);
  const mop=group(hall,-.551,0,.61);

  tube(mop,[0,.19,0],[-.49,2.31,-.443],.034,0xffc95b);
  tube(mop,[-.425,2.03,-.384],[-.504,2.37,-.456],.047,dark);
  tube(mop,[0,.156,0],[0,.385,0],.078,iron);
  pad(mop,0,.178,0,.39,.102,.18,0x147479);
  for(let j=0;j<19;j++){
    const x=(j-9)*.018;
    const bend=[x*1.52,.038,.124*Math.sin(j*4)];
    tube(mop,[x,.153,0],bend,.032,j%3?cream:0xcab989);
    tube(mop,bend,[x*1.91,.031,bend[2]*1.72],.029,cream);
  }
  return s=>{
    call.position.set(0,.866,.279-Math.max(0,s.press-.31));
    status.material.emissive.setHex(s.elevator.emergencyLit?0xff3912:0x300000);
    key.material.emissive.setHex(s.close>.92?0xffc62c:0x412500);
    key.position.z=.146-.027*s.close;
  };
}
