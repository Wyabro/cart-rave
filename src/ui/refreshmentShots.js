import {gsap} from "gsap";
import {creep} from "./cupActing.js";

export const refreshmentLines={
  PP07_GARY_01:"Refreshments are provided for qualifying employees.",
};
function beat(id,startSec,duration,line=""){
  return {id,startSec,duration,line,at:line ? .66:0,title:"",refreshments:true};
}
export const refreshmentBeats=[
  beat("policy",0,4,"PP07_GARY_01"),beat("service",4,2.8),beat("empty",6.8,1.2),
  beat("temptation",8,2.55),beat("blue",10.55,1.45),
];

export function directRefreshments(steady=false,flashes=true){
  const timeline=gsap.timeline({paused:true});
  for(const b of refreshmentBeats)timeline.addLabel(b.id,b.startSec);
  const c={door:0,push:0,pride:0,leave:0,look:0,serve:0,check:0,focus:0,turn:0,drift:0,sweep:0,tray:0,doubleTake:0};
  function track(key,...steps){
    let value=0;
    for(const [at,duration,next] of steps){
      timeline.fromTo(c,{[key]:value},{[key]:next,duration,ease:"sine.inOut",immediateRender:false},at);
      value=next;
    }
  }
  track("door",[0,.86,1]);
  track("push",[1.05,2.32,1]);
  track("pride",[.76,.48,.085],[1.48,.34,0],[2.52,.42,.095],[3.4,.52,0]);
  track("leave",[4,2.31,5.08]);
  track("serve",[5,2.91,8.15]);
  if(!steady)track("tray",[5,.26,-.058],[5.26,.3,.024],[5.56,.37,0]);
  // Kevin perks up for the tray, then peers down at the upside-down cup.
  track("doubleTake",[4,.24,.07],[4.24,.34,0],[7.62,.38,-.093],[8,.21,.036],[8.21,.27,0]);
  track("check",[4.09,.36,-.47],[5.04,1.31,.58],[6.97,.27,0]);
  track("look",[7.95,.3,-.55],[8.36,.34,.57]);
  track("focus",[8.84,1.11,1]);
  track("turn",[10.12,.74,1]);
  track("drift",[10.64,1.36,1.37]);
  track("sweep",[11.04,.96,1]);
  function renderAt(time){
    const t=Math.max(0,Math.min(12,time)),beat=refreshmentBeats.findLast(b=>t>=b.startSec);
    timeline.totalTime(t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const p=steady?0:c.push;
    // Stay over Kevin's shoulder until Gary finishes. Let Wayne cross the frame.
    let camera=[-5.36+p*.73,1.7-.09*p,1.62+.1*p,-.21,1.38,1.28,41+2*p];
    if(t>=4)camera=[-3.97,2.13,-2.58,-.68,1.19,-1.3,43];
    if(t>=6.8)camera=[-.82,1.34,-1.04,.48,1.19,-1.06,27];
    if(!steady&&t>=6.8&&t<8)camera=creep(camera,(t-6.8)/.67,.072);
    if(t>=8)camera=[-.45,1.52,-.24,-3.38,1.25,-.65,29];
    // Rack past the inverted cup and land on the blue sticker in one move.
    if(t>=8.78){
      const f=steady ? 1 : c.focus;
      camera=[-.68+1.11*f,1.43+.15*f,-.97+1.31*f,2.17-.07*f,1.32+.09*f,-.34+.78*f,31+2*f];
    }
    if(t>=10.55)camera=[1.02,1.15,.84,-2.97+(steady?0:c.drift*.88),1.03,-.47,37];
    return {...pose,t,id:beat.id,elapsed:t-beat.startSec,camera,light:0,sip:0,steady,
      blue:flashes?Math.sin(c.sweep*Math.PI):0};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
