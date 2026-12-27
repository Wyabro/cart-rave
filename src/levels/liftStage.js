import {liftRoof} from "./liftRoof.js";
import {liftProps} from "./liftProps.js";
import {createBayScene} from "./principle.js";
import {buildCupFreightElevator} from "./cupFreightElevator.js";
import {buildElevatorTimeline} from "../ui/cupElevatorShots.js";
import {directLift} from "../ui/liftDirection.js";

export function createLift(canvas,context={},pass=8){
  const sequence=buildElevatorTimeline({replay:context.retry,reducedMotion:context.steady||context.reducedMotion,
    impactFlashesEnabled:context.flashes,imitationStep:context.imitation});
  return createBayScene(canvas,context,pass,{name:"lift",beats:sequence.beats,direct:()=>directLift(sequence),build:kit=>build(kit,sequence)});
}

function build(kit,{replay,reducedMotion}){
  const {world,group,box,pass}=kit;
  const cabin=group(world),roof=group(world),hall=group(cabin,0,0,-5.88);
  const set=buildCupFreightElevator();
  cabin.add(set.root);
  set.root.scale.set(1.91,1,1.75);
  set.backWall.visible=false;
  set.panel.group.visible=false;
  set.lights.emergency.position.set(1.41,1.89,-.23);
  for(const side of [-1,1]){
    const leaf=side<0?set.doors.left:set.doors.right;
    box(leaf,0,2.23,-.056,1.59,1.77,.044,0x1a3144);
  }
  set.root.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
  set.corridor.dergSpot.visible=false;
  const button=group(cabin,2.48,0,-.566);
  // A retry cuts straight to the roof, so no hall props need to load.
  const act=pass>1&&!replay?liftProps(kit,hall,button,set):null;
  if(pass===1){
    box(button,0,.81,0,.5,1.62,.24,0x314251);
    box(button,0,.84,-.154,.37,.37,.16,0xff2200);
    box(hall,.29,.96,-1.77,1.59,1.16,1.3,0xebb317);
    for(const x of [-.31,.89])box(hall,x,.305,-1.26,.202,.427,.41,0x141322);
    for(const x of [-1.2,1.79])box(hall,x,1.41,-1.95,.31,2.82,2,0xff6a18);
    box(hall,.29,2.58,-1.62,3.35,.65,1.7,0xe12011);
    box(hall,-1.13,.352,.02,.63,.704,.62,0xffb200);
    box(hall,-.71,1,.34,.05,2,.05,0xffbf15).rotation.z=.27;
    box(hall,-.5,.09,.34,.56,.18,.39,0xf8f4cc);
  }
  const storm=liftRoof(kit,roof,reducedMotion);
  const loading=group(cabin,0,0,-9);
  box(loading,0,2,0,14,4,.19,0x223447);
  for(let i=-7;i<=7;i++)box(loading,i*.83,2,.112,.12,4,.15,0x465869);
  for(const y of [.6,2.61])box(loading,0,y,.251,14,.12,.14,0xf49631);
  return {
    ready:Promise.all([act?.ready,storm.ready]),
    dispose(){storm.dispose();act?.dispose();set.dispose();},
    lighting({key,lamp,fill}){
      // Cool cab light keeps the red/green call switch legible against Karen.
      key.color.setHex(0xffead5);
      lamp.color.setHex(0xc0deff);
      lamp.position.set(-.52,3.52,-1.12);
      fill.intensity=1.04;
    },
    poses(s){
      if(s.roof){
        const z=s.elapsed*1.71;
        return {player:[-8.33,z-1,Math.PI,0],kevin:[-5.67,z-1.8,Math.PI,0],
          wayne:[-8.47,z-4,Math.PI,0],karen:[-5.53,z-5,Math.PI,0]};
      }
      const z=s.board-6.28;
      return {player:[-1.33,z+2.57,Math.PI+s.look,s.brake-s.player*.39],
        kevin:[1.07+s.slide*.388,z+1.9+s.slide,Math.PI,s.brake-s.copy*.39],
        wayne:[-1.57,z-2.16,Math.PI,s.brake],karen:[2.02,z-2.08+s.press+s.shut,Math.PI,s.brake-(s.press+s.shut)*.13]};
    },
    acting(id,s){
      return {travel:s.roof?s.elapsed*1.71:s.board+(id==="kevin"?s.slide:id==="karen"?s.press+s.shut:0),
        adjust:id==="player"?s.player:id==="kevin"?s.copy:0,
        glance:id==="wayne"?s.glance:id==="player"?-s.look:id==="kevin"?s.look*.6:0};
    },
    pose(s,rim){
      roof.visible=s.roof;cabin.visible=!s.roof;
      hall.visible=s.t>=18&&s.t<22.6;
      loading.visible=s.t<2.8;
      storm.pose(s);
      act?.pose(s);
      set.update({...s.elevator,emergencyLit:s.t>=18?s.close>.8:s.elevator.emergencyLit,doorOpen:s.t<2.8?Math.min(1,s.elevator.doorOpen*3.2):s.elevator.doorOpen,cabShakeY:0});
      // Warm spill from the restricted floor follows the opening, then dies
      // away as the lift shuts. The press holds still throughout.
      rim.color.setHex(hall.visible?0xffb35e:0x95eeff);
      rim.position.set(.26,3.42,s.roof?2:hall.visible?-5.14:1.82);
      rim.intensity=pass<3?0:s.roof?s.elevator.lightning*76:hall.visible?10*s.elevator.doorOpen:9;
    }
  };
}
