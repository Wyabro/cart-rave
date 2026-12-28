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
  const mic=group(world,-1.19,0,.91);
  const act=pass===1?null:dennisProps(kit,holder,halves,peel,mic);
  const fruit=group(peel,0,.18,0);
  if(pass===1){
    box(mic,0,.59,0,.06,1.18,.06,0x313144);
    box(mic,-.09,1.22,0,.254,.364,.196,0x818899);
    for(const [i,part] of halves.entries())box(part,i?-.285:.285,-.25,0,.57,.54,.05,0xaa7755);
    for(const x of [-1,1]){
      box(peel,x*.124,0,0,.096,.39,.1,0xffc622).rotation.z=x*.61;
      box(holder,x*.47,.197,.043,.184,.112,.071,0xa5acba);
    }
    box(fruit,-.31,.11,0,.65,.156,.16,0xffefbc).rotation.z=-.35;
  }
  return {
    lighting({key,fill,lamp,back}){
      // Keep the shelves in cool half-light. The pool at the lectern
      // stays warm enough to separate Gary's brass frames from the rails.
      key.intensity=1.78;
      fill.color.setHex(0xc9dfff);fill.intensity=.87;
      back.intensity=1.18;
      lamp.position.set(-.65,3.54,1.7);lamp.intensity=13;
    },
    poses(s){
      return {gary:[-2,s.z,Math.PI,s.pride+s.shock+s.recoil-.032*s.bend],
        kevin:[-1.23+.19*s.nudge,3.88-.26*s.nudge+s.escape,-.16-.22*s.nudge-s.accuse,s.chew*.034-s.gulp*.093-s.flinch],
        player:[1.1,3.75,0,s.down-.62*s.flinch],wayne:[-4,2.95,-.32,0],karen:[4.04,3.75,.19,0]};
    },
    acting(id,s){
      // The brow insert sees only the top of the face. Pulse Gary's own
      // facial morph on each twitch instead of laying a third brow over it.
      if(id==="gary")return {travel:s.roll,adjust:-.097*s.glasses-.035*s.brow,toe:s.toe*.54,glance:s.scan,chew:s.brow};
      if(id==="kevin")return {travel:.32*s.nudge-s.escape,glance:s.check+s.side,chew:s.chew};
      return {travel:0,glance:id==="player"?s.look:0};
    },
    pose(s,rim){
      ceiling.castShadow=false;
      if(world.fog){
        world.fog.color.setHex(0x132343);
        world.fog.near=3;world.fog.far=12.5;
      }
      // Advance the peel during each jaw closure so the bite stays in the mouth.
      const first=s.t<6.4;
      const reach=s.lift*((first?.105:.42)+.42*(s.bite-(first?0:.5)));
      peel.position.set(-.056-.154*s.lift-reach-.174*s.drop+.44*s.push,
        (.632+.083*s.lift+.06*s.lift*s.bite-.073*s.gulp)*(1-s.drop),2.48+.17*s.lift+.513*s.drop+.1*s.push);
      peel.rotation.z=(first?.195-.028*s.lift:.195*(1-s.lift))*(1-s.drop);
      peel.rotation.x=-.15*(1-s.drop);
      fruit.scale.x=1-s.bite;
      fruit.visible=s.bite<1;
      peel.rotation.y=.54*s.push;
      peel.scale.set(1,1-.23*s.push,1);
      if(act)act(s);
      else halves.forEach((part,i)=>part.rotation.z=(i?1:-1)*s.break);
      // The basket tips against the bending prop. Its steel frame stays rigid.
      const gary=s.t<5.48||s.t>=9&&s.t<13||s.t>=18;
      rim.position.set(gary?-2.54:.31,2.8,1.47);
      const snack=s.t>=5.48&&s.t<9;
      rim.color.setHex(snack?0xffebc3:0x95eeff);
      rim.intensity=pass>=3?(snack?7.4:gary?6.8:6):0;
    }
  };
}
