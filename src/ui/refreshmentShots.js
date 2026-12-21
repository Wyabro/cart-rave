import {gsap} from "gsap";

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
  const c={door:0,push:0,pride:0,leave:0,look:0,serve:0,check:0,focus:0,turn:0,drift:0,sweep:0};
  function track(key,...steps){
    let value=0;
    for(const [at,duration,next] of steps){
      timeline.fromTo(c,{[key]:value},{[key]:next,duration,ease:"sine.inOut",immediateRender:false},at);
      value=next;
    }
  }
  track("door",[0,.86,1]);
  track("push",[.48,3.52,1]);
  track("pride",[.76,.48,.085],[1.48,.34,0],[2.52,.42,.095],[3.4,.52,0]);
  track("leave",[4,2.31,5.08]);
  track("serve",[4.75,3.22,8.15]);
  track("check",[4.09,.36,-.47],[5.19,1.51,.58],[6.97,.27,0]);
  track("look",[7.95,.3,-.55],[8.36,.34,.57]);
  track("focus",[8.99,.78,1]);
  track("turn",[10.12,.74,1]);
  track("drift",[10.64,1.36,1.37]);
  track("sweep",[11.04,.96,1]);
  function renderAt(time){
    const t=Math.max(0,Math.min(12,time)),beat=refreshmentBeats.findLast(b=>t>=b.startSec);
    timeline.totalTime(t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const p=steady?0:c.push;
    let camera=[-6.32,1.64,1.83,-.17,1.32,1.96,31];
    if(t>=1.05)camera=[-4.48+p*.29,1.61,2.11,-.21,1.31,2.05,39];
    if(t>=4)camera=[-.55,1.51,-.59,-3.48,1.21,-.65,32];
    if(t>=4.43)camera=[-2.04,1.66,-.92,.01,1.55,-1.24,53];
    if(t>=5.24)camera=[-2.26,1.41,2.32,-.32,1.12,-.62,51];
    if(t>=6.23)camera=[-.82,1.34,-1.04,.48,1.19,-1.06,27];
    if(t>=8)camera=[-.45,1.52,-.24,-3.38,1.25,-.65,29];
    if(t>=8.78)camera=[-.68,1.43,-.97,2.17,1.32,-.34,31];
    if(t>=9.69)camera=[.43,1.58,.34,2.1,1.41,.41,36];
    if(t>=10.55)camera=[1.02,1.15,.84,-2.97+(steady?0:c.drift*.88),1.03,-.47,37];
    return {...pose,t,id:beat.id,elapsed:t-beat.startSec,camera,light:0,sip:0,
      blue:flashes?Math.sin(c.sweep*Math.PI):0};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
