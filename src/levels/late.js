import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import * as T from "three";
import {buildBreakRoom} from "./breakRoom.js";
import {createBreakRoomDrive} from "../progression/breakRoomDrive.js";
import {shotAspect} from "./shotTiming.js";
import {directLate} from "../ui/lateShots.js";
import {bakeWeight,faceAt} from "../ui/cupActing.js";
import {dress} from "./expressionCast.js";
import {looks} from "../ui/cupLooks.js";
import {createLens} from "./cinematicLens.js";
import {produceHardware} from "./dennisProps.js";

export function createLate(canvas,context={},pass=8){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const camera=new T.PerspectiveCamera(40,1,.04,50);
  const progress={completed:5,wins:5,champion:true,reducedMotion:true,dennisMissing:true,garyDefeated:true};
  const room=buildBreakRoom(progress),world=room.scene,drive=createBreakRoomDrive(world,progress);
  const trophy=world.getObjectByName("GaryTrophy"),poster=world.getObjectByName("Fridge door");
  poster.scale.multiplyScalar(.48);poster.position.y=2.37;
  // Here the shrunk door is a pinned poster, so its handle and frame come off.
  world.getObjectByName("Fridge hardware").visible=false;
  const resources=new Set(),abort=new AbortController();
  function own(a){resources.add(a);return a;}
  function group(p,x=0,y=0,z=0){const g=new T.Group();p.add(g);g.position.set(x,y,z);return g;}
  function box(p,x,y,z,w,h,d,color,geo=own(new T.BoxGeometry(w,h,d))){
    const m=new T.Mesh(geo,own(new T.MeshStandardMaterial({color})));
    p.add(m);m.position.set(x,y,z);return m;
  }
  const steady=context.steady||context.reducedMotion;
  const motion=directLate(steady),lens=pass>=5?own(createLens(renderer,"late")):null;
  const base=group(world),body=group(base,0,1),actor={base,body};
  const dial=group(world,-3.51,2.62,-.93),head=group(world,-3.54,3.55,-1.04);
  const printer=group(world,-2.21,.9,-.08),paper=group(printer,0,.14,0);
  const {pad,pin,ink,cream,steel}=produceHardware({box,own});
  const ready=pass===1?Promise.resolve():dress("kevin",actor,looks(context.imitation??5).kevin,context,abort.signal);
  if(pass===1){
    box(body,0,.24,0,1.72,1.43,2.07,0x268abc);
    base.add(own(new T.ArrowHelper(new T.Vector3(0,0,-1),new T.Vector3(0,1,0),2)));
  }
  if(pass===2||pass===3)world.overrideMaterial=own(new T.MeshStandardMaterial({color:0x8a8a8a}));
  pad(dial,0,0,0,1.88,.85,.16,.073,ink);
  pad(head,0,0,0,.52,.34,.64,.045,cream);
  pin(head,0,0,.34,.115,.14,ink);
  pad(printer,0,0,0,1.1,.29,.47,.056,steel);
  pad(paper,0,.334,0,.91,.668,.008,.003,cream);
  const {disc,pipe,brass,red,screw}=produceHardware({box,own});
  for(const side of [-1,1]){
    pad(dial,side*.78,.98,0,.047,1.25,.048,.015,steel);
    screw(dial,side*.88,.37,.085,.021);
    screw(dial,side*.88,-.37,.085,.021);
    pad(printer,side*.49,.438,-.017,.055,.84,.071,.013,ink);
  }
  pad(dial,0,0,.079,1.704,.739,.027,.012,steel);
  pad(dial,0,0,.097,1.663,.697,.021,.009,ink);
  pin(dial,-.513,0,.121,.301,.039,brass);
  pin(dial,-.513,0,.144,.274,.014,cream);
  const hand=group(dial,-.513,0,.159);
  pad(hand,0,.095,0,.013,.277,.006,.003,red);
  pin(hand,0,0,.009,.023,.013,ink);
  disc(head,.418,.048,.51,steel);disc(head,.23,.115,.081,ink);
  pad(head,0,.153,.071,.566,.084,.733,.029,steel);
  pin(head,0,0,.414,.109,.054,steel);
  pin(head,0,0,.442,.089,.023,ink);
  pin(head,0,0,.456,.069,.009,0x215481);
  pin(head,-.026,.024,.463,.014,.003,cream);
  pin(head,.182,.061,.327,.019,.012,red).material.emissive.setHex(0xff0a04);
  pipe(head,[[0,.31,0],[.19,.33,-.13],[.21,.18,-.36],[0,0,-.32]],.014,ink);
  for(let i=0;i<6;i++)pad(head,.259,0,-.21+i*.059,.008,.132,.024,.004,ink);
  disc(printer,-.484,.068,.823,steel);disc(printer,-.857,.35,.086,ink);
  pad(printer,0,.442,-.048,.985,.768,.052,.021,ink);
  const roller=pin(printer,0,.148,.056,.056,.981,ink,"x");
  for(let i=0;i<7;i++)pad(printer,-.414+i*.049,0,.238,.021,.081,.011,.005,ink);
  pin(printer,.408,.014,.24,.035,.018,brass);
  function print(p,x,y,z,w,h,lines){
    const c=document.createElement("canvas");c.width=1280;c.height=Math.round(1280*h/w);
    const g=c.getContext("2d");
    for(const [str,v,size,color] of lines){
      g.font="900 "+size+"px Arial";g.textAlign="center";g.textBaseline="middle";
      g.fillStyle=color;g.fillText(str,640,c.height*v,1240);
    }
    const map=own(new T.CanvasTexture(c));map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
    const mesh=new T.Mesh(own(new T.PlaneGeometry(w,h)),own(new T.MeshBasicMaterial({map,transparent:true})));
    p.add(mesh);mesh.position.set(x,y,z);return mesh;
  }
  const slip=print(paper,0,.334,.006,.886,.662,[
    ["REPORT TO",.16,132,"#b12233"],["NIGHT SHIFT",.375,181,"#172e41"],
    ["AUTHORIZED BREAK",.61,103,"#172e41"],["15 MINUTES",.815,161,"#b12233"]]);
  const displays=["8:15","8:16"].map(time=>print(dial,.302,0,.114,.98,.594,[
    ["BREAK START  8:00",.192,129,"#ffce68"],[time,.655,481,"#70fdf9"]]));
  for(let i=0;i<60;i++){
    const mark=group(dial,-.513,0,.154);mark.rotation.z=i*Math.PI/30;
    pad(mark,0,.244,0,i%5?.004:.013,i%5?.021:.045,.005,.002,ink);
  }
  for(const [a,l] of [[8.25,.139],[3,.19]]){
    const arm=group(dial,-.513,0,.155);arm.rotation.z=-a*Math.PI/6;
    pad(arm,0,l/2,0,.017,l,.004,.002,ink);
  }
  const glass=new T.Mesh(own(new T.PlaneGeometry(1.68,2.67)),own(new T.MeshStandardMaterial({
    color:0x75dfff,roughness:.12,metalness:.37,transparent:true,opacity:.16,depthWrite:false
  })));
  poster.parent.add(glass);glass.position.set(0,1.53,.627);
  let env;
  if(pass>=5){
    const studio=new RoomEnvironment(),generator=new T.PMREMGenerator(renderer);
    env=own(generator.fromScene(studio,.05)).texture;studio.dispose();generator.dispose();
    world.environmentIntensity=.19;
  }
  const key=new T.PointLight(0xffdea1,0,5);
  key.position.set(-2.1,2.66,1.52);world.add(key);
  const light=new T.PointLight(0xffd486,0,4);world.add(light);
  const path=s=>({kevin:[-3.54,-.94-.31*s.sink,Math.PI,0]});
  const weight=steady?null:bakeWeight(t=>path(motion.renderAt(t)),10);
  function renderAt(t){
    const s=motion.renderAt(t);
    glass.visible=pass>=5;
    world.environment=env??null;
    const [x,z,yaw]=path(s).kevin;
    base.position.set(x,0,z);base.rotation.y=yaw;
    body.rotation.x=-(weight?.("kevin",s.t)[0]??0);
    actor.apply?.({travel:-.31*s.sink,glance:-.32*s.look,adjust:.042*s.look},faceAt("late","kevin",s.t));
    trophy.position.y=1.48+.39*(1-s.drop);
    trophy.rotation.z=steady?0:.085*Math.sin(4*Math.PI*s.rock)*(1-s.rock);
    head.rotation.y=.91-1.11*s.turn;
    roller.rotation.x=-s.feed*11.93;
    hand.rotation.z=(Math.max(0,8-Math.floor(t+.18))+1-s.tick)*Math.PI/30;
    displays[0].visible=s.tick<.5;displays[1].visible=!displays[0].visible;
    slip.material.map.repeat.y=s.feed;slip.material.map.offset.y=1-s.feed;
    paper.scale.y=Math.max(.001,s.feed);
    key.intensity=pass>=3?4.3-1.4*s.sink:0;
    light.position.set(6.1,2.69,1.7+s.shine);light.intensity=pass>=3?3:0;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    const [a,b,c,d,e,f,fov]=s.camera;
    camera.aspect=shotAspect(w,h,camera.aspect);camera.fov=2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,1.47/camera.aspect))*180/Math.PI;
    camera.position.set(a,b,c);camera.lookAt(d,e,f);camera.updateProjectionMatrix();
    if(lens)lens.draw(world,camera,s);else renderer.render(world,camera);
    let clearance=Infinity;
    if(pass===6){
      const point=new T.Vector3(),tri=new T.Triangle();
      world.traverseVisible(m=>{
        if(!m.isMesh)return;
        const g=m.geometry;
        if(!g.boundingBox)g.computeBoundingBox();
        const gap=g.boundingBox.clone().applyMatrix4(m.matrixWorld).distanceToPoint(camera.position);
        if(gap>.055){clearance=Math.min(clearance,gap);return;}
        const v=g.attributes.position,index=g.index;
        const vertex=(out,i)=>out.fromBufferAttribute(v,index?index.getX(i):i).applyMatrix4(m.matrixWorld);
        for(let i=0;i<(index?.count??v.count);i+=3){
          vertex(tri.a,i);vertex(tri.b,i+1);vertex(tri.c,i+2);
          tri.closestPointToPoint(camera.position,point);
          clearance=Math.min(clearance,point.distanceTo(camera.position));
        }
      });
    }
    return {...s,clearance};
  }
  return {ready,renderAt,gl:renderer.getContext(),render(shot,t){renderAt(shot.startSec+t);},dispose(){
    abort.abort();actor.dispose?.();motion.dispose();drive.dispose();room.dispose();
    for(const a of resources)a.dispose();renderer.dispose();
  }};
}
