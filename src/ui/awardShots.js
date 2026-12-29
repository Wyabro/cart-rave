import {gsap} from "gsap";

export const awardLines={
  PP04_GARY_01:"Perfect attendance. Excellent presentation.",
  PP04_GARY_02:"And you stayed late on Thursday.",
};
function beat(id,startSec,duration,line=""){
  return {id,startSec,duration,line,at:0,title:"",award:true};
}
export const awardBeats=[
  beat("attendance",0,4,"PP04_GARY_01"),beat("polish",4,1),
  beat("overtime",5,3,"PP04_GARY_02"),beat("recognition",8,1.55),beat("portrait",9.55,2.45),
];

export function directAward(steady=false){
  const timeline=gsap.timeline({paused:true});
  for(const b of awardBeats)timeline.addLabel(b.id,b.startSec);
  const c={sweep:0,push:0,raise:0,read:0,follow:0,focus:0,stroke:0,turn:0,react:0,back:0,shine:0,finish:0,
    buff:0,falter:0,startle:0,reveal:0,pride:0};
  function track(key,...steps){
    let value=c[key];
    for(const [at,duration,next] of steps){
      timeline.fromTo(c,{[key]:value},{[key]:next,duration,ease:"sine.inOut",immediateRender:false},at);
      value=next;
    }
  }
  track("sweep",[0,1.76,1]);
  track("push",[0,3.98,1]);
  track("raise",[2.21,.55,1.1],[2.76,.22,1]);
  track("read",[.36,.54,1],[1.38,.56,0],[2.27,.61,1],[3.41,.55,0],[5.42,.5,.8],[6.08,.72,0]);
  track("focus",[4.1,.93,1]);
  track("follow",[4.42,.56,1],[5.49,.64,.3],[6.41,.6,1],[7.12,.62,.1]);
  track("stroke",[4,.92,1],[4.92,.92,0],[5.84,.92,1],[6.76,.92,0]);
  track("turn",[3.84,3.98,Math.PI*6]);
  if(!steady){
    // Dennis yields to the pad, settling back a beat after each downstroke.
    track("buff",[4.12,.86,.032],[4.98,.9,0],[5.96,.86,.032],[6.82,.9,0]);
    track("falter",[5.29,.41,1],[5.7,.27,.68],[6.1,.31,0]);
    track("startle",[7.72,.19,1],[7.91,.4,0]);
    track("pride",[2.12,1.48,1]);
    track("reveal",[8.56,.94,1]);
  }
  track("react",[7.75,.25,1.13],[8.16,.18,1]);
  track("back",[8.44,1.09,1.93]);
  // The glass clears before the audience reads Dennis’s portrait.
  track("shine",[9.91,1.14,1]);
  track("finish",[9.55,1.63,1]);
  function renderAt(time){
    const t=Math.max(0,Math.min(12,time)),beat=awardBeats.findLast(b=>t>=b.startSec);
    timeline.totalTime(t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const p=steady?0:c.push,f=steady?1:c.focus;
    let camera=[-.35+p*1.36,1.71+p*.24,5.19-p*.45,-.35,1.26,.91,22];
    // Lower the camera into a hero angle as the player takes credit.
    if(t>=2.12)camera=[.04+c.pride*.19,1.59-c.pride*.37,2.65-c.pride*.22,2.95,1.18+c.pride*.07,1.73,29];
    if(t>=4)camera=[2.28-f*.28,1.66,4.02-f*.88,2.31-f*.96,1.3,1.1,34-f*7];
    if(t>=5.19)camera=[.98,1.45,1.92,3.24,1.12,1.76,44];
    if(t>=6.04)camera=[1.76,1.62,2.51,1.28,1.28+(steady?0:.09*c.stroke),1.18,39];
    if(t>=7.57)camera=[-2.65,1.37,2.59,-2.53,1.17,0,38];
    if(t>=8.56)camera=[-2.24+c.reveal*.46,2.52,5.88+c.reveal*.34,.06,1.11,.72,43];
    // Break the flat-on reverse with the same sideways motion as the glass.
    if(t>=9.55)camera=[-1.22+(steady?0:.19*(1-c.finish)),1.09,.01+(steady?0:c.finish*.14),-1.22,1.07,2.05,32];
    return {t,id:beat.id,elapsed:t-beat.startSec,...pose,camera,light:0,sip:0};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
