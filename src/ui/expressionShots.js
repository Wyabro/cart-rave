import {gsap} from "gsap";
import {creep} from "./cupActing.js";

export const lines = {
  BR_KAREN_01: "Kevin, that’s your third paint job this week.",
  BR_KEVIN_01: "It’s called personal expression.",
  BR_KAREN_02: "You’re parked in a doorway.",
  BR_KAREN_03: "Kevin?",
  BR_KEVIN_02: "I’ve had this color since I saw you with it.",
};
/** @type {Array<[string,number,number,string?]>} */
const cues = [
  ["argument",0,3,"BR_KAREN_01"], ["defense",3,2,"BR_KEVIN_01"],
  ["welcome",5,3], ["inspection",8,2,"BR_KAREN_02"], ["blocked",10,1],
  ["parallel",11,1], ["compare",12,2,"BR_KAREN_03"],
  ["double",14,1], ["expression",15,3,"BR_KEVIN_02"], ["coffee",18,2],
];
export const beats=cues.map(([id,startSec,duration,lineId=""])=>({id,startSec,duration,lineId,lineAt:0}));

export function sampleState(table,t) {
  t=Math.min(20,Math.max(0,t));
  const beat=table.findLast(b=>b.startSec<=t);
  return {...beat,t,elapsed:t-beat.startSec};
}

// All positions are absolute. The door is on the negative Z wall.
export function choreography({steady=false,reducedMotion=false}) {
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
  const calm=steady||reducedMotion;
  track("door",0,[4.21,.83,2.94]);
  // The door has to crack before the aisle lights the floor.
  track("spill",0,[4.29,.67,1]);
  track("entry",-6.1,[4.49,1.01,-4.55],[7.53,.45,-4.71],[9,.65,-4.32],[10.79,1.21,-2.85]);
  track("lean",0,[1.4,.66,-.067],[2.06,.75,0],[3,.62,-.12],[4.49,.63,0],[9.38,.45,.055],[9.83,.38,0],[15,.65,-.065],[16.81,.86,0]);
  track("eyes",0,[4.54,.22,.27],[4.93,.55,0],[9.48,.48,-.13],[10.34,.54,0],[12,.48,-.21],[13.05,.55,0],[14.62,.48,-.21]);
  track("wayne",0,[4.63,.66,-.16],[18.42,.5,0]);
  track("steer",0,[4.66,.42,-.92],[5.09,.43,0],[8.3,.56,.65],[9.31,.56,0],[9.91,.56,1.12],[11.01,.69,0]);
  track("yaw",1.57,[4.77,.75,.32],[8.25,1.42,.88],[9.94,1.75,Math.PI],[14.68,.76,2.86]);
  track("run",0,[4.89,.63,.58],[8.12,1.56,2.46],[10,.68,2.59],[11.13,.87,2.85]);
  track("side",1.8,[8.16,1.47,1.68],[10.15,1.13,2.18]);
  track("page",0,[8.2,.59,1],[18.03,.62,2]);
  track("inspect",0,[.21,.52,.047],[.73,.45,0],[1.21,.39,.11],[1.6,.77,.016],[2.37,.51,0],[8,.51,.14],[9.6,.58,0]);
  track("look",0,[9.38,.42,.18],[9.86,.44,-.16],[10.32,.56,0],[14.1,.66,.26]);
  track("down",0,[5.1,.22,.047],[5.32,.2,0],[11.78,.45,.13],[12.36,.54,0]);
  track("tilt",0,[12.59,.52,.125],[13.76,.43,0]);
  track("copy",0,[13.02,.52,.125],[14.19,.43,0]);
  // Kevin copies the player after the camera reaches the pair.
  track("dolly",0,[10,2.89,calm?0:1]);
  track("form",0,[1.06,1.45,calm?0:1]);
  track("line",0,[8.15,1.39,calm?0:1]);
  track("mug",0,[18.79,.66,calm?0:1]);
  track("sip",0,[6.6,.21,1],[7,.22,0],[18,.26,1],[18.38,.26,0],[19.45,.27,1]);
  track("check",0,[18.45,.43,1],[19.33,.3,0]);
  // Wayne lets the empty straw spring back, then tries one harder pull.
  track("tug",0,[18.18,.11,1],[18.37,.18,-.46],[18.55,.16,.18],[18.71,.12,0],
    [19.45,.23,1.25],[19.68,.15,.72],[19.83,.14,1]);
  track("drain",1,[6.6,.52,0]);
  track("push",0,[3,1.68,calm?0:1],[18,2,0]);
  const wide=[-.55,2.22,7.67,-.91,1.29,-.42,36];
  /** @type {Array<[number,number[]]>} */
  const cameras=[
    [0,wide],[1.06,[-.52,2.62,1.82,-2.07,2.24,-.53,28]],
    [3,[-.47,2.52,4.18,.73,1.32,-1,35]],
    [5.52,[.75,3.82,-10.2,-.65,1,-.45,36]],
    [8,[5.38,3.41,-5.28,-.66,1.27,-2.36,39]],
    [10,[1.08,2.24,3.2,1.08,1.13,-2.96,35]],
    [14,[1.06,1.59,1.87,1.06,1.14,-2.9,32]],
    [18,wide],
    [18.78,[-1.72,2.41,-1.36,-3.62,1.02,-1.45,37]],
  ];
  function renderAt(time){
    const s=sampleState(beats,time);
    timeline.totalTime(s.t,true);
    const {_gsap,...c}=controls;
    let camera=[...cameras.findLast(([at])=>at<=s.t)[1]];
    // Find the third paint job on Karen's form, then cut to Kevin's defense.
    if(s.t>=1.06&&s.t<3){
      camera[0]-=.41*c.form;camera[2]-=.26*c.form;
      camera[3]-=.15*c.form;camera[4]+=.09*c.form;
    }
    if(s.id==="defense"||s.id==="welcome"&&s.t<5.52){
      camera[2]-=.39*c.push; camera[3]+=.1*c.push; camera[6]-=2*c.push;
    }
    if(s.t>=8&&s.t<10){
      camera[0]+=.45*c.line;camera[3]+=.68*c.line;camera[4]-=.54*c.line;
    }
    if(s.t>=10&&s.t<14){
      camera[2]-=.83*c.dolly;
      camera[1]-=.31*c.dolly;
      camera[4]+=.06*c.dolly;
      camera[6]-=1.4*c.dolly;
    }
    if(!calm&&s.t>=15&&s.t<18)camera=creep(camera,(s.t-15.2)/1.94,.065);
    // Let Wayne's look move the audience down into the empty cup.
    if(s.t>=18.78){
      camera[1]+=.36*c.mug;camera[2]+=.21*c.mug;
      camera[4]-=.12*c.mug;camera[5]+=.24*c.mug;
    }
    return {...s,...c,camera};
  }
  return {timeline,renderAt,dispose:()=>timeline.kill()};
}
