import {gsap} from "gsap";
import {creep} from "./cupActing.js";

export function lateShots(){
  /** @type {[string,number,number][]} */
  const rows=[["trophy",0,1.85],["missingPoster",1.85,2.15],["assignment",4,1.84],
    ["overtimeClock",5.84,2.16],["minute",8,1.22],["caught",9.22,.78]]
  return rows.map(([id,startSec,duration])=>({id,startSec,duration,pictureDuration:duration,late:true,title:"",line:"",at:0}));
}

export function directLate(steady=false){
  const tl=gsap.timeline({paused:true}),beats=lateShots(),c={drop:0,rock:0,pan:0,feed:0,look:0,sink:0,tick:0,turn:0,shine:0,settle:0};
  for(const b of beats)tl.addLabel(b.id,b.startSec);
  function track(k,start,duration,ease="sine.inOut"){
    c[k]=0;
    tl.fromTo(c,{[k]:0},{[k]:1,duration,ease,immediateRender:false},start);
  }
  track("drop",0,.51,"power2.in");track("rock",.51,.72);
  track("pan",1.85,1.54);track("feed",4.04,.87);
  track("look",6.21,.41);track("sink",7.11,.71);track("tick",8.82,.078);
  track("turn",9.37,.53,"power2.inOut");track("shine",0,1.79);
  // Kevin rolls back first. Only the basket takes a second to catch up.
  if(!steady)track("settle",7.42,.56,"back.out(2.2)");
  function renderAt(time){
    const t=Math.max(0,Math.min(10,time));tl.totalTime(t,true);
    const {_gsap,...state}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const b=beats.findLast(q=>q.startSec<=t);
    let camera=[5.52,1.77,2.74,7.02,1.54,2.225,39],focus=[1.59,.32,4];
    if(t>=1.85){
      const u=steady?.5:c.pan;
      camera=[-4.71-.15*u,2.4-.64*u,-.85+.29*u,-6.62,2.22-.18*u,-2.02,53];
      focus=[2.44,.38,5];
    }
    if(t>=4){camera=[-2.31,1.52,1.56,-2.21,1.316,-.08,37];focus=[1.44,.28,5];}
    if(t>=5.84){camera=creep([-3.25,1.82,3.84,-3.52,1.68,-.47,42],steady?0:(t-5.84)/.77,.045);focus=[3.15,.81,5];}
    // Cut in on the last second he thinks he's safe. He drifts away
    // from us and smiles just before the minute flips.
    if(t>=6.79){camera=[-3.91,1.49,1.92,-3.57,1.23,-.16,33];focus=[1.98,.46,5];}
    if(t>=8){camera=[-3.49,2.57,1.19,-3.51,2.57,-.93,36];focus=[2.12,.39,5];}
    if(t>=9.22){camera=[-2.81,3.28,.52,-3.54,3.55,-1.04,28];focus=[1.48,.36,5];}
    if(!steady&&t<1.85){
      camera[0]+=.14*c.shine;camera[2]-=.28*c.shine;camera[1]+=.062*Math.sin(c.shine*Math.PI);
    }
    return {...state,camera,focus,t,id:b.id};
  }
  return {renderAt,dispose:()=>tl.kill()};
}
