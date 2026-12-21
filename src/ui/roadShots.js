import {gsap} from "gsap";

export const roadLines={PP05_WAYNE_01:"I had forty-seven cans of soup when I started this shift."};
function beat(id,startSec,duration,line=""){
  return {id,startSec,duration,line,at:0,title:"",road:true};
}
export const roadBeats=[
  beat("manifest",0,4,"PP05_WAYNE_01"),beat("boarding",4,3.5),
  beat("scan",7.5,1.5),beat("signed",9,2.5),beat("dispatch",11.5,1.5),
];

export const canRadius=.1325;
export function directRoad(steady=false){
  const timeline=gsap.timeline({paused:true});
  const c={door:0,enter:0,tip:0,roll:0,flip:0,tick:0,eyes:0,duck:0,check:0,rattle:0,sway:0};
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
  track("flip",[[7.51,.3,1]]);
  track("tick",[[9.08,.32,1]]);
  track("eyes",[[.94,.36,.31],[1.43,.49,-.45],[3.04,.39,.21],[6,.6,-.42],[9.1,.31,.35]]);
  track("check",[[.78,.48,.085],[1.65,.35,-.038],[3.11,.48,.09],[8.55,.43,.15],[9.17,.28,-.04],[9.5,.24,0]]);
  track("duck",[[1.82,.43,.124],[3.07,.41,.02],[4.23,.22,.09],[4.45,.36,0],[7.68,.23,.124],[9.8,.52,-.098],[10.32,.28,.037],[10.6,.36,0]]);
  track("rattle",[[2.51,.09,1],[2.6,.16,-.7],[2.76,.11,.36],[2.87,.12,0]]);
  track("sway",[[9.86,.32,-.11],[10.18,.41,.084],[10.59,.49,0]]);
  function renderAt(time){
    const t=Math.max(0,Math.min(13,time));
    timeline.totalTime(t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const b=roadBeats.findLast(b=>b.startSec<=t);
    const tail=Math.max(0,Math.min(1,(t-7.5)/.57));
    const canX=-1.48+c.roll+.305*(1-(1-tail)**2);
    const z=3.7-c.enter,follow=steady?0:c.enter;
    let camera=[2.01,2.03,8.81,0,1.56,1.22,34];
    if(t>=1.32)camera=[.23,1.6,3.11,1.06,1.22,.26,42];
    if(t>=2.54)camera=[-.59,1.87,5.96-.56*follow,-1.46,1.36,z,36];
    if(t>=4)camera=[.45,3.95,6.19,0,.88,-.85,37];
    if(t>=5)camera=[-.405,.327,.069,-1.35,.224,0,34];
    if(t>=5.87)camera=[-.08+(steady?0:.33*c.roll),.25,1.23,-.93+(steady?.22:.46*c.roll),.23,0,33];
    if(t>=7.21)camera=[-.24,.67,1.87,.03,.582,0,43];
    if(t>=8.8)camera=[.26,1.55,3.15,.72,1.43,.12,37];
    if(t>=9.87)camera=[-1.07,1.46,2.82,-1.48,1.24,0,32];
    if(t>=11.23)camera=[0,1.62,7.79,0,1.43,1.52,32];
    if(t>=12.25)camera=[0,2.13,26-(steady?0:.78*(t-12.25)),0,1.46,20,39];
    return {...pose,t,id:b.id,elapsed:t-b.startSec,z,canX,spin:-(canX+1.48)/canRadius,
      tally:t<7.66?46:47,camera,light:0,sip:0};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
