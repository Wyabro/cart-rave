import {liftRoof} from "./liftRoof.js";
import {liftProps} from "./liftProps.js";
import {createBayScene} from "./principle.js";
import {buildCupFreightElevator} from "./cupFreightElevator.js";
import {buildElevatorTimeline} from "../ui/cupElevatorShots.js";
import {directLift} from "../ui/liftDirection.js";

export function createLift(canvas,context={},pass=8){
  const sequence=buildElevatorTimeline({replay:context.retry,reducedMotion:context.steady||context.reducedMotion,
    impactFlashesEnabled:context.flashes,imitationStep:context.imitation});
  return createBayScene(canvas,context,pass,{name:"lift",beats:sequence.beats,direct:()=>directLift(sequence),build});
}

function build(kit){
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
  const act=pass>1?liftProps(kit,hall,button,set):null;
  if(pass===1){
    box(button,0,.81,0,.5,1.62,.24,0x314251);
    box(button,0,.84,-.154,.37,.37,.16,0xff2200);
    box(hall,0,.48,-.27,1.55,.83,.82,0xd92e31);
    box(hall,-.96,.38,.17,.68,.71,.62,0xffb200);
    box(hall,1.21,.76,.19,.43,1.52,.21,0x334351);
    box(hall,-.68,1,0,.041,2,.041,0xffbf15);
    box(hall,-.68,.09,0,.41,.18,.39,0xf8f4cc);
  }
  const storm=liftRoof(kit,roof);
  const fog=world.fog;
  const loading=group(cabin,0,0,-9);
  box(loading,0,2,0,14,4,.19,0x223447);
  for(let i=-7;i<=7;i++)box(loading,i*.83,2,.112,.12,4,.15,0x465869);
  for(const y of [.6,2.61])box(loading,0,y,.251,14,.12,.14,0xf49631);
  return {
    dispose:()=>set.dispose(),
    poses(s){
      if(s.roof){
        const z=s.elapsed*1.71;
        return {player:[-1.33,z-1,Math.PI,0],kevin:[1.33,z-1.8,Math.PI,0],
          wayne:[-1.47,z-4,Math.PI,0],karen:[1.47,z-5,Math.PI,0]};
      }
      const z=s.board-6.28;
      return {player:[-1.33,z+2.57,Math.PI+s.look,s.brake-s.player*.39],
        kevin:[1.07+s.slide*.388,z+1.9+s.slide,Math.PI,s.brake-s.copy*.39],
        wayne:[-1.57,z-2.16,Math.PI,s.brake],karen:[2.02,z-2.08+s.press,Math.PI,s.brake-s.press*.13]};
    },
    acting(id,s){
      return {travel:s.roof?s.elapsed*1.71:s.board+(id==="kevin"?s.slide:id==="karen"?s.press:0),
        adjust:id==="player"?s.player:id==="kevin"?s.copy:0,
        glance:id==="wayne"?s.glance:id==="player"?-s.look:id==="kevin"?s.look*.6:0};
    },
    pose(s,rim){
      roof.visible=s.roof;cabin.visible=!s.roof;
      hall.visible=s.t>=18&&s.t<22.6;
      loading.visible=s.t<2.8;
      world.fog=s.roof?null:fog;
      storm(s.elevator.lightning);
      act?.(s);
      set.update({...s.elevator,doorOpen:s.t<2.8?Math.min(1,s.elevator.doorOpen*3.2):s.elevator.doorOpen,cabShakeY:0});
      rim.position.set(.26,3.42,s.roof?2:hall.visible?-5.14:1.82);
      rim.intensity=pass<3?0:s.roof?s.elevator.lightning*76:hall.visible?6:7;
    }
  };
}
