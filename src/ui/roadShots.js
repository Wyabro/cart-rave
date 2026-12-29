import {gsap} from "gsap";
import {creep} from "./cupActing.js";

export const roadLines={PP05_WAYNE_01:"I had forty-seven cans of soup when I started this shift."};
function beat(id,startSec,duration,line=""){
  return {id,startSec,duration,line,at:0,title:"",road:true};
}
export const roadBeats=[
  beat("manifest",0,4,"PP05_WAYNE_01"),beat("boarding",4,3.5),
  beat("scan",7.5,1.5),beat("signed",9,2.5),beat("dispatch",11.5,1.5),
];

export const canRadius=.1325;
// Wayne’s inner front tire starts at x=.711 in truck space.
const impactX=.711-canRadius;
export const restX=impactX-.094;
export function directRoad(steady=false){
  const timeline=gsap.timeline({paused:true});
  const c={door:0,enter:0,tip:0,roll:0,flip:0,tick:0,eyes:0,duck:0,check:0,rattle:0,sway:0,tap:0};
  for(const b of roadBeats)timeline.addLabel(b.id,b.startSec);
  function track(key,steps,ease="sine.inOut"){
    let value=c[key];
    for(const [at,duration,next] of steps){
      timeline.fromTo(c,{[key]:value},{[key]:next,ease,duration,immediateRender:false},at);
      value=next;
    }
  }
  track("door",[[.04,1.02,3.27],[11.29,.89,0]]);
  track("enter",[[1.31,3.15,3.7]]);
  track("tip",[[4.23,.53,-.074],[4.76,.29,-.053],[5.05,.33,-.066],[7.71,.86,0]]);
  track("roll",[[4.63,2.87,1.48]],"power1.in");
  // A little flex at the stop, then the flap seats in its frame.
  track("flip",[[7.51,.3,1],[7.81,.055,.973],[7.865,.115,1]]);
  track("tap",[[8.04,.096,1],[8.136,.131,-.34],[8.267,.205,0]]);
  track("tick",[[9.08,.32,1]]);
  // Wayne follows the can to his tire, then checks the counter before signing.
  track("eyes",[[.94,.36,.31],[1.43,.49,-.45],[3.04,.39,.21],[6,.6,-.42],[8.16,.38,.12],[9.1,.31,.35]]);
  track("check",[[.78,.48,.085],[1.65,.35,-.038],[3.11,.48,.09],[8.55,.43,.15],[9.17,.28,-.04],[9.5,.24,0]]);
  track("duck",[[1.82,.43,.124],[3.07,.41,.02],[4.23,.22,.09],[4.45,.36,0],[7.68,.23,.124],[9.8,.52,-.098],[10.32,.28,.037],[10.6,.36,0]]);
  track("rattle",[[2.51,.09,1],[2.6,.16,-.7],[2.76,.11,.36],[2.87,.12,0]]);
  track("sway",[[9.86,.32,-.11],[10.18,.41,.084],[10.59,.49,0]]);
  function renderAt(time){
    const t=Math.max(0,Math.min(13,time));
    timeline.totalTime(t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const b=roadBeats.findLast(b=>b.startSec<=t);
    const tail=Math.max(0,Math.min(1,(t-7.5)/.54));
    const recoil=Math.max(0,Math.min(1,(t-8.04)/.49));
    const canX=-1.48+c.roll+impactX*tail-(impactX-restX)*(1-(1-recoil)**2);
    const z=3.7-c.enter;
    let camera=[2.23,2.2,9.43,0,1.68,1.34,34];
    if(t>=1.32)camera=[.23,1.6,3.11,1.06,1.22,.26,42];
    // Start high on the rattling can and travel with Kevin as he backs up.
    // A fixed camera needs headroom for both ends of the move.
    if(t>=2.54)camera=steady?[-.62,1.86,5.96,-1.45,1.27,1.14,39]
      :[-.62,1.94,6.52-.71*c.enter,-1.45,1.23,z,38];
    if(t>=4)camera=[.45,3.61,6.5,0,1.61,-.85,38];
    if(t>=5)camera=[-.405,.327,.069,-1.35,.224,0,34];
    if(t>=5.87)camera=[.03,.274,steady?.72:.34+.59*c.roll,steady?-.79:canX+.1,.172,0,37];
    if(t>=7.01)camera=[.04,.55,1.92,.234,.563,0,42];
    if(t>=8.8)camera=[.26,1.55,3.15,.72,1.43,.12,37];
    if(t>=9.87)camera=[-1.07,1.4,3.04,-1.48,1.16,0,33];
    if(!steady&&t>=9.87&&t<11.23)camera=creep(camera,(t-9.93)/.8,.057);
    if(t>=11.23)camera=[1.04,1.69,9.77,0,1.7,1.52,32];
    return {...pose,t,id:b.id,elapsed:t-b.startSec,z,canX,spin:-(canX+1.48)/canRadius,
      tally:t<7.66?46:47,camera,light:0,sip:steady?0:pose.tap};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
