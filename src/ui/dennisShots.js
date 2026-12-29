import {gsap} from "gsap";
import {creep} from "./cupActing.js";

export const dennisLines={
  GARY_006:"You may address me as Acting Regional Produce Manager.",
  GARY_007:"Second place. How very nearly impressive.",
  PP08_GARY_01:"Where's Dennis?",
  PP08_KEVIN_01:"I'm just as disgusted as you are.",
};

export function dennisBeats(rank=1){
  function beat(id,startSec,duration,line="",title=""){
    return {id,startSec,duration,pictureDuration:duration,line,title,at:0,dennis:true};
  }
  return [
    beat("approach",0,.72),beat("manager",.72,4.28,rank===2?"GARY_007":"GARY_006"),
    beat("bite",5,4),beat("vacancy",9,2),beat("missing",11,2,"PP08_GARY_01"),
    beat("frame",13,2),beat("denial",15,3,"PP08_KEVIN_01"),
    beat("snap",18,4.45),beat("tuesday",22.45,1.55,"","GARY · UNDEFEATED SINCE TUESDAY"),
  ];
}

export function directDennis(steady=false){
  const beats=dennisBeats(),timeline=gsap.timeline({paused:true});
  for(const beat of beats)timeline.addLabel(beat.id,beat.startSec);
  const c={roll:0,pride:0,page:0,chew:0,lift:0,bite:0,gulp:0,drop:0,shock:0,glasses:0,check:0,
    nudge:0,push:0,down:0,look:0,side:0,toe:0,brow:0,bend:0,break:0,twist:0,recoil:0,escape:0,hero:0,
    podium:0,scan:0,accuse:0,flinch:0,windup:0};
  function track(key,...steps){
    let value=0;
    for(const [at,duration,next,ease="sine.inOut"] of steps){
      timeline.fromTo(c,{[key]:value},{[key]:next,duration,ease,immediateRender:false},at);
      value=next;
    }
  }
  track("roll",[0,1.06,1.83]);
  // Start beside the microphone and finish square to Gary's practiced smile.
  if(!steady)track("podium",[1.3,3.23,1]);
  track("pride",[.76,.38,.095],[1.53,.37,0],[2.8,.58,.08],[4.39,.49,-.036],[5.24,.31,0]);
  track("page",[4.82,.62,1]);
  // Hold a bitten end in view between two distinct jaw closures.
  track("lift",[5.72,.35,1],[6.11,.29,0],[6.54,.35,1],[6.99,.33,0]);
  track("bite",[6.036,.085,.5],[6.87,.092,1]);
  track("chew",[5.71,.22,1],[6.025,.13,0],[6.23,.09,.55],[6.32,.13,0],
    [6.54,.2,1],[6.87,.13,0],[7.1,.1,.68],[7.21,.13,0],[7.39,.08,.39],[7.47,.12,0]);
  track("gulp",[7.56,.15,1],[7.71,.18,0]);
  track("check",[7.32,.36,-.58],[8.18,.28,.51],[8.56,.29,0]);
  track("drop",[8.34,.47,1,"power2.in"]);
  track("shock",[10.37,.36,.085],[10.77,.28,.02],[12.42,.32,0]);
  track("glasses",[10.49,.44,1.09],[10.93,.14,1]);
  // He looks back along the row of fruit before singling somebody out.
  track("scan",[9.08,.31,-.53],[10.85,.28,-.29],[11.5,.48,.23],[12.16,.22,0]);
  track("nudge",[13.12,.59,1],[13.89,.56,0]);
  track("push",[13.21,.57,1,"power1.out"]);
  track("down",[14.13,.42,.147],[14.66,.31,0]);
  track("look",[14.64,.32,-.68],[15.09,.34,.47],[15.75,.36,0]);
  track("side",[14.43,.51,.62],[17.35,.44,0]);
  track("accuse",[14.53,.59,.14],[17.35,.44,0]);
  track("toe",[18.12,.54,1]);
  track("brow",[18.91,.08,1],[18.99,.11,0],[19.24,.09,.79],[19.33,.12,0]);
  track("bend",[19.42,1.03,1],[20.46,.19,0]);
  track("break",[20.45,.25,1.14,"power2.out"],[20.7,.21,.93],[20.91,.22,1]);
  // One clip catches briefly while the other swings free. The basket
  // unloads on the crack, rocks forward and returns to rest.
  if(!steady){
    track("windup",[19.51,.93,1],[20.45,.21,0,"power2.out"]);
    // Freeze on the crack. Keep the guilty recoil in the reverse angle
    // until Kevin starts backing out of the room.
    track("flinch",[20.49,.14,.118],[21.39,.2,-.034],[21.59,.29,0]);
    track("twist",[20.45,.15,.185],[20.6,.23,-.08],[20.83,.24,.052],[21.07,.24,.027]);
    track("recoil",[20.45,.12,.091],[20.57,.23,-.036],[20.8,.32,0]);
  }
  track("escape",[21.5,.94,4.9,"power1.in"]);
  track("hero",[22.45,1.55,1]);
  function renderAt(time){
    const t=Math.min(24,Math.max(0,time)),beat=beats.findLast(b=>t>=b.startSec);
    timeline.totalTime(t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const z=c.roll-2.4;
    let camera=[-2.62,1.36,2.5,-1.92,.98,-.42,41];
    if(t>=1.3)camera=[-2.37+.36*c.podium,1.35+.11*c.podium,2.66-.12*c.podium,-1.91,1.14,.24,37];
    if(t>=4.82)camera=[-2.26,1.19,2.35,-2,.67,.94,35];
    if(t>=5.48)camera=[-.39,1.21,.74,-.91,1,3.1,41];
    if(t>=8.31)camera=[-.1,.54,1.72,-.3,steady?.49:.63-.4*c.drop,2.93,55];
    if(t>=9)camera=[.43,1.58,.34,2.1,1.41,.41,36];
    if(t>=10.35)camera=[-2.28,1.52,2.13,-2,1.17,.34,34];
    if(t>=13)camera=[-.04,.58,1.63,-.04,.215,3.13,35];
    if(t>=14.12)camera=[.17,1.5,1.28,.17,1.22,3.51,51];
    if(t>=15.62)camera=[-.31,1.45,1.24,-1.25,1.16,3.16,37];
    if(t>=18)camera=[-2,.153,2.26,-2,.214,0,32];
    if(t>=18.78)camera=[-2.13,1.63,1.89,-2,1.49,.37,27];
    if(t>=19.51)camera=[-2,1.08,2.48-.15*c.windup,-2,.657,.93,39];
    if(t>=21.36)camera=[-2.72,1.61,2.18,-1.24,1.18,3.63,41];
    if(!steady&&t>=10.35&&t<13)camera=creep(camera,(t-10.35)/1.62,.087);
    if(!steady&&t>=15.62&&t<18)camera=creep(camera,(t-15.62)/1.57);
    if(t>=22.45)camera=[-2.15,1.22,2.53-(steady?0:c.hero*.24),-2,1.16,.1,43];
    return {...pose,t,id:beat.id,elapsed:t-beat.startSec,camera,z,light:0,sip:0};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
