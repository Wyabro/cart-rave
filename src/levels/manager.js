import {managerProps} from "./managerProps.js";
import {createBayScene} from "./principle.js";
import {managerBeats,directManager} from "../ui/managerShots.js";

export function createManager(canvas,context={},pass=8){
  return createBayScene(canvas,context,pass,{name:"manager",beats:managerBeats(),direct:directManager,
    build:kit=>build(kit,context)});
}

function build(kit,context){
  const {cast,pass,world,box,group}=kit;
  const stage=group(world,-2);
  const cold=group(stage),door=group(stage,0,0,1.64),clock=group(stage,2.41,2.5,-2.3);
  const board=group(stage,-1.29,.98,1.2),printer=group(stage,1.28,.73,1.21);
  const receipt=group(printer,0,.14,0),badge=group(cast.gary.body,.46,-.30,-1.08);
  badge.rotation.y=Math.PI;
  const tug=group(stage,0,0,-2.58),tray=group(stage,1.26,.53,1.91);
  const file=group(tray),fruit=group(stage);
  const objects={cold,door,clock,board,printer,receipt,badge,tug,tray,file,fruit};
  const props=pass>1?managerProps(kit,objects,context):null;
  if(pass===1){
    box(cold,0,.31,0,2.35,.61,2.78,0x19344b);
    box(door,0,2,0,5,4,.12,0x567385);
    box(clock,0,0,0,1,1,.06,0xeeeeee);
    box(board,0,0,0,.61,.55,.06,0xa96b46);
    box(printer,0,0,0,.98,.28,.41,0x3c4858);
    box(receipt,0,.29,0,.79,.58,.012,0xffefcc);
    box(badge,0,0,0,.34,.14,.027,0xccaa66);
    box(tug,0,.44,0,1.35,.85,.72,0xb21d27);
    box(tray,0,0,0,1.17,.1,.76,0x334455);
    box(file,0,.095,0,.93,.06,.62,0xf2c078);
    box(fruit,0,0,0,.83,.2,.2,0xffdd11);
  }
  return {
    ready:props?.ready,
    portrait:props?.portrait,
    lighting(lights){
      // The warm lectern lamp cuts out when the blue freezer comes on.
      // Leave intensity and timing to the compressor and shutter cues.
      lights.key.color.setHex(0xffd59f);
      lights.lamp.color.setHex(0xffbd76);
      props?.lighting(lights);
    },
    poses(s){
      // Lift the cart before placing its floor shadow, including phase retries.
      const rise=s.id==="refrigeration"?s.rise:s.id==="manager"&&context.phase===3?1:0;
      return {gary:[-2,s.z,Math.PI+s.yaw,s.pitch,.18*rise]};
    },
    acting(id,s){
      // The Phase 3 transport locks the casters behind its front tires.
      return {travel:s.z,glance:s.glance,adjust:s.adjust,toe:context.phase===3?0:s.toe};
    },
    pose(s,rim){
      const {id,t}=s;
      const chill=id==="refrigeration",retry=id==="manager",win=t>=22.35;
      cold.visible=chill||retry&&context.phase===3;
      cold.scale.y=chill?.2+.8*s.lift:1;
      door.visible=id==="shutter";door.position.y=3.64-2.33*s.door;
      clock.visible=id==="closing";
      board.visible=id==="checklist"||win&&t>=33.49;
      printer.visible=win&&t>=27.35&&t<32.35;
      receipt.scale.y=Math.max(.001,s.print);
      badge.visible=win&&s.badge>0;
      badge.position.y=-.30+.23*(1-s.badge);
      tray.visible=t>=34.92;
      tug.visible=t>=34.92;tug.position.x=-2.27+s.tug*7.7;
      file.position.set(0,.372*(1-s.file),-.98*(1-s.file));
      fruit.visible=id==="inspection"||win;
      if(id==="inspection")fruit.position.set(-.79,.87,1.17);
      else fruit.position.set(-.733,.135,2.81-1.86*s.roll);
      rim.position.set(-3.74,2.7,1.65);
      rim.intensity=pass>=3?6:0;
      props?.pose(s,rim);
    }
  };
}
