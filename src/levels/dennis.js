import {dennisProps} from "./dennisProps.js";
import {createBayScene} from "./principle.js";
import {directDennis,dennisBeats} from "../ui/dennisShots.js";

export function createDennis(canvas,context={},pass=8){
  return createBayScene(canvas,context,pass,{name:"dennis",beats:dennisBeats(context.rank),direct:directDennis,build});
}

function build(kit){
  const {cast,world,group,box,pass}=kit;
  box(world,0,2.7,9.96,21,5.4,.15,0x234557);
  for(let j=-6;j<=6;j++)box(world,j,2.7,9.86,.046,5.4,.12,0x446573);
  const ceiling=box(world,0,5.46,0,21,.12,20,0x2a4157);
  const holder=group(cast.gary.base,0,.68,-1.53);
  holder.rotation.y=Math.PI;
  const peel=group(world),halves=[-1,1].map(side=>group(holder,side*.57,.18,0));
  const mic=group(world,-1.25,0,.95);
  const act=pass===1?null:dennisProps(kit,holder,halves,peel,mic);
  if(pass===1){
    box(mic,0,.59,0,.06,1.18,.06,0x313144);
    box(mic,-.07,1.22,0,.2,.27,.2,0x818899);
    for(const [i,part] of halves.entries())box(part,i?-.285:.285,-.25,0,.57,.54,.05,0xaa7755);
    box(peel,0,0,0,.21,.45,.15,0xffc622);
  }
  return {
    poses(s){
      return {gary:[-2,s.z,Math.PI,s.pride+s.shock],
        kevin:[-1.23+.19*s.nudge,3.88-.26*s.nudge+s.escape,-.16-.22*s.nudge,s.chew*.048],
        player:[1.1,3.75,0,s.down],wayne:[-4,2.95,-.32,0],karen:[4.04,3.75,.19,0]};
    },
    acting(id,s){
      if(id==="gary")return {travel:s.roll,adjust:-.097*s.glasses,toe:s.toe*.54};
      if(id==="kevin")return {travel:.32*s.nudge-s.escape,glance:s.check+s.side,chew:s.chew};
      return {travel:0,glance:id==="player"?s.look:0};
    },
    pose(s,rim){
      ceiling.castShadow=false;
      peel.position.set(-.47+.24*s.drop+.44*s.push,.92*(1-s.drop),2.61+.383*s.drop+.1*s.push);
      peel.rotation.x=-.28*(1-s.drop);
      peel.rotation.y=.54*s.push;
      peel.scale.set(1,1-.23*s.push,1);
      if(act)act(s);
      else halves.forEach((part,i)=>part.rotation.z=(i?1:-1)*s.break);
      cast.gary.body.scale.x=1-s.bend*.038;
      rim.position.set(s.t<5.48||s.t>=9&&s.t<13||s.t>=18?-2.54:.31,2.8,1.47);
      rim.intensity=pass>=3?6:0;
    }
  };
}
