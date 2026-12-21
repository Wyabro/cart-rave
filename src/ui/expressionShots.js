import {gsap} from "gsap";

export const lines = {
  BR_KAREN_01: "You cannot just keep changing your registered appearance.",
  BR_KEVIN_01: "It’s called personal expression.",
  BR_KAREN_02: "You’re parked in a doorway.",
  BR_KAREN_03: "Kevin?",
  BR_KEVIN_02: "I’ve had this color since I saw you with it.",
};
/** @type {Array<[string,number,number,string?]>} */
const cues = [
  ["argument",0,3,"BR_KAREN_01"], ["defense",3,2,"BR_KEVIN_01"],
  ["welcome",5,3], ["inspection",8,2,"BR_KAREN_02"], ["blocked",10,1],
  ["samples",11,1], ["compare",12,2,"BR_KAREN_03"],
  ["double",14,1], ["expression",15,3,"BR_KEVIN_02"], ["coffee",18,2],
];
export const beats=cues.map(([id,startSec,duration,lineId=""])=>({id,startSec,duration,lineId,lineAt:0}));

export function sampleState(table,t) {
  t=Math.min(20,Math.max(0,t));
  const beat=table.findLast(b=>b.startSec<=t);
  return {...beat,t,elapsed:t-beat.startSec};
}

// All positions are absolute. The door is on the negative Z wall.
export function choreography({steady=false,reducedMotion=false,samePaint=false}) {
  const timeline=gsap.timeline({paused:true});
  for(const b of beats) timeline.addLabel(b.id,b.startSec);
  /** @type {Record<string,number>} */
  const controls={};
  function track(key,value,...keys){
    controls[key]=value;
    for(const [at,duration,next,ease="sine.inOut"] of keys){
      timeline.fromTo(controls,{[key]:value},{[key]:next,duration,ease,immediateRender:false},at);
      value=next;
    }
  }
  track("door",0,["defense+=1.55",.55,2.8]);
  track("spill",0,["defense+=1.55",.55,1]);
  track("entry",-6.1,[4.77,.73,-4.55],[7.53,.37,-4.71],[9,.46,-4.32]);
  track("lean",0,[3,.45,-.12],[4.75,.3,0],[11,.2,-.06],[11.2,.24,0],[13,.22,-.02],[13.3,.3,0]);
  track("eyes",0,[4.84,.06,.28],[5.1,.34,0],[10.6,.4,.18],[13.8,.3,-.15]);
  track("steer",0,[4.84,.14,-1.15],[5.28,.25,0],[9.92,.25,1.08],[10.7,.3,0]);
  track("yaw",1.57,[4.91,.57,.32],[10,.84,1.57]);
  track("run",0,[4.98,.53,.68],[8.38,1.55,2.25]);
  track("nudge",0,[10.83,.27,.28],[13,.18,.281],[17.67,.33,0]);
  track("page",0,[8.2,.35,1],[18.08,.37,2]);
  track("inspect",0,[8,.28,.14],[9.6,.42,0]);
  track("look",0,[9.38,.27,.18],[9.9,.26,-.16],[10.7,.23,0],[14.51,.36,.23]);
  track("down",0,[14,.3,.13],[14.5,.36,0]);
  track("sip",0,[6.6,.21,1],[7,.22,0],[18,.26,1],[18.38,.26,0],[19.45,.27,1]);
  track("check",0,[18.45,.43,1],[19.33,.3,0]);
  track("drain",1,[6.6,.52,0]);
  track("rack",0,[11.1,.85,1],[17.66,.34,0]);
  track("click",0,[11.1,.74,samePaint?5:4,"none"],[11.85,.14,4]);
  track("push",0,[3,1.68,steady?0:1],[18,2,0]);
  const wide=[-1,2.35,7.7,-.88,1.08,-.42,35];
  /** @type {Array<[number,number[]]>} */
  const cameras=[
    [0,wide],[3,[-.47,2.52,4.18,.73,1.32,-1,35]],
    [5.52,[.75,3.82,-10.2,-.65,1,-.45,36]],
    [8,[5.85,3.45,-5.42,-.28,.97,-2.38,38]],
    [10,[-3.45,2.48,-.84,.63,1.13,-3.12,36]],
    [11,[-2.42,3.18,-1.65,.5,.91,-2.37,33]],
    [12,[-2.46,1.57,-2.91,.46,1,-3.14,26]],
    [14,[-3.45,2.48,-.84,.63,1.13,-3.12,36]],
    [18,wide],
    [18.78,[-1.86,2.69,-1.58,-3.78,1.14,-1.56,36]],
  ];
  function renderAt(time){
    const s=sampleState(beats,time);
    timeline.totalTime(s.t,true);
    const {_gsap,...c}=controls;
    const camera=[...cameras.findLast(([at])=>at<=s.t)[1]];
    if(s.id==="defense"||s.id==="welcome"&&s.t<5.52){
      camera[2]-=.39*c.push; camera[3]+=.1*c.push; camera[6]-=2*c.push;
    }
    if(reducedMotion)c.click=s.t<12?0:4;
    return {...s,...c,camera};
  }
  return {timeline,renderAt,dispose:()=>timeline.kill()};
}
