import {gsap} from "gsap";
import {creep} from "./cupActing.js";

export const principleLines={
  PP03_KEVIN_01:"When do you retire?",
  PP03_WAYNE_01:"Thursday.",
  PP03_KEVIN_02:"This Thursday?",
  PP03_WAYNE_02:"They haven't specified.",
  PP03_GARY_01:"Every great organization is built upon three fundamental principles. Integrity. Discipline. And—",
  PP03_GARY_02:"Oh, goodness. I'm terribly sorry, Dennis.",
};
function beat(id,startSec,duration,line=""){
  return {id,startSec,duration,line,at:0,title:"",principle:true};
}
export const principleBeats=[
  beat("whitewalls",0,3),beat("retirement",3,1.5,"PP03_KEVIN_01"),
  beat("thursday",4.5,1.5,"PP03_WAYNE_01"),beat("thisWeek",6,1,"PP03_KEVIN_02"),
  beat("unspecified",7,2,"PP03_WAYNE_02"),beat("principles",9,6,"PP03_GARY_01"),
  beat("dennis",15,2),beat("apology",17,3,"PP03_GARY_02"),
];
export function samplePrinciple(t){
  t=Math.max(0,Math.min(20,t));
  const beat=principleBeats.findLast(b=>b.startSec<=t);
  return {t,id:beat.id,elapsed:t-beat.startSec};
}

export function directPrinciple(steady=false){
  const timeline=gsap.timeline({paused:true});
  for(const b of principleBeats)timeline.addLabel(b.id,b.startSec);
  const c={door:0,light:0,x:-6.55,follow:0,pull:0,tilt:0,look:0,sip:0,
    nod:0,ask:0,page:0,down:0,pride:0,eyes:0,player:0,settle:0,rock:0,
    retire:0,address:0,find:0};
  function track(key,...keys){
    let value=c[key];
    for(const [at,duration,next] of keys){
      timeline.fromTo(c,{[key]:value},{[key]:next,duration,ease:"sine.inOut",immediateRender:false},at);
      value=next;
    }
  }
  track("door",[0,.58,.56],[.64,.91,3.56]);
  track("light",[0,1.22,1]);
  track("x",[.96,2.65,-3.67],[5.72,3.13,0],[17,.59,.31]);
  track("follow",[.96,2.04,1]);
  track("pull",[2.12,1.69,1]);
  track("ask",[2.58,.61,.11],[4.18,.54,0],[5.71,.39,-.11],[6.22,.65,0]);
  track("look",[2.32,.63,.22],[6.57,.61,0]);
  track("nod",[4.45,.26,.075],[4.72,.35,0],[8.06,.44,.11],[8.53,.45,0]);
  track("sip",[8.13,.41,1],[8.54,.44,0]);
  track("page",[3.24,.83,1]);
  track("tilt",[9.42,2.18,1]);
  if(!steady){
    track("retire",[4.55,1.53,1]);
    // Stop on the boast. Only Gary’s eyes break the hold.
    track("address",[11.6,1.92,1]);
    track("find",[15.24,1.36,1]);
  }
  track("pride",[9,.86,-.068],[12.36,.58,0],[13,.38,-.044],[13.41,.56,0]);
  track("eyes",[14.33,.16,.32],[14.49,.17,.23],[17.3,.48,0]);
  track("player",[13.94,.84,.45]);
  track("settle",[17.45,.42,steady?1:1.18],[17.87,.28,1]);
  if(!steady)track("rock",[17.45,.14,.057],[17.59,.22,-.03],[17.81,.19,.013],[18,.18,0]);
  track("down",[17,.75,.1],[18.33,.55,.05],[19,.7,.126]);
  function renderAt(time){
    const s=samplePrinciple(time);
    timeline.totalTime(s.t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
    const f=steady?0:c.follow;
    let camera=mix([-4.18+f*1.4,.31,1.56,-5.46+f*1.96,.32,0,24],
      [-1.8,5.24,8.22,-1.96,.78,-.33,42],steady?Number(s.t>=3):c.pull);
    // Rise off the wheels before retreating over the player's basket.
    // Start the crane at rest and settle at the back of the bay.
    if(!steady){
      camera[1]=.31+4.93*Math.sin(Math.PI*.5*c.pull);
      camera[2]=1.56+6.66*c.pull*c.pull;
    }
    if(s.t>=4.5)camera=[-.93+.55*c.retire,1.57,1.68,-.65,1.19,-3.22,35];
    if(s.t>=7.38)camera=[-.12,1.59,-1.01,.58,1.14,-3.22,55];
    // Open the badge shot into a portrait. Keep the lens longer than the
    // old wide-angle tilt so Gary's face holds its proportions.
    if(s.t>=9)camera=mix([1.55,.83,.4,1.02,.7,.42,46],[1.92,1.34,.4,.93,1.24,0,67],steady?1:c.tilt);
    if(s.t>=11.6&&s.t<14.52){
      camera[2]-=.41*c.address;camera[4]+=.04*c.address;
      camera[6]-=5*c.address;
    }
    if(s.t>=14.52)camera=[-.66,1.51,1.01,-2.23,1.24,3.2,41];
    // Scan the row in Gary's eyeline and settle on the one crooked sticker.
    if(s.t>=15)camera=[.29+.17*c.find,1.54,-.18+.52*c.find,2.11,1.46,.09+.31*c.find,32];
    if(s.t>=17)camera=[3.87,2.96,4.98,1.16,1.16,0,30];
    if(s.t>=17.55)camera=[.43,1.58,.34,2.1,1.41,.41,36];
    if(s.t>=18.32)camera=[2.56,1.47,.42,1.06,1.1,0,54];
    if(!steady&&s.t>=18.32)camera=creep(camera,(s.t-18.42)/1.01);
    return {...s,...pose,compression:Math.max(0,c.x-.27),camera};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
