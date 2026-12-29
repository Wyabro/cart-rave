import {gsap} from "gsap";
import {creep} from "./cupActing.js";
import {sampleElevatorState} from "./cupElevatorShots.js";

// Sample the approved beats and the physical blocking from the same clock.
export function directLift(sequence){
  const timeline=gsap.timeline({paused:true});
  const c={board:0,press:0,slide:0,look:0,player:0,copy:0,shut:0,close:0,brake:0,glance:0,realization:0};
  for(const beat of sequence.beats)timeline.addLabel(beat.id,beat.startSec);
  function track(key,steps){
    let v=0;
    for(const [start,duration,end] of steps){
      timeline.fromTo(c,{[key]:v},{[key]:end,duration,immediateRender:false,ease:"sine.inOut"},start);
      v=end;
    }
  }
  track("board",[[0,2.29,6.28]]);
  track("press",[[5,.4,.38],[5.66,.54,0]]);
  track("slide",[[8.4,.82,.67]]);
  // The adjustment settles back onto the bridge, and Kevin copies even
  // the little bounce a beat later.
  const adjust=start=>[[start,.13,.149],[start+.13,.18,.011],[start+.31,.11,.05],[start+.42,.12,.036]];
  track("player",adjust(11.67));
  track("copy",adjust(12.23));
  track("look",[[12.7,1.28,.48],[16.21,.52,0]]);
  track("brake",[[16.2,.16,.13],[16.36,.23,-.064],[16.59,.36,0]]);
  track("shut",[[20.63,.42,.38],[21.23,.53,0]]);
  track("close",[[20.95,.07,1],[21.37,.09,0]]);
  track("glance",[[3,.53,.43],[4.13,.39,0],[22.69,.52,-.38],[24.27,.44,0]]);
  track("realization",[[19.08,.39,.48],[19.62,.49,1]]);
  function renderAt(time){
    const t=Math.min(sequence.duration,Math.max(0,time));
    const state=sampleElevatorState(sequence,t);
    const roof=state.beatId==="rooftop_title";
    timeline.totalTime(sequence.replay?24.9+t:t,true);
    const {_gsap,...pose}=/** @type {typeof c & {_gsap?:unknown}} */(c);
    const {elevator}=state;
    const steady=sequence.reducedMotion;
    const local=t-sequence.beats[state.beatIndex].startSec;
    const drift=steady?0:state.beatProgress;
    let camera=[0,2.74,7.3-.74*drift,0,1.12,-1.61,37];
    if(t>=1.26)camera=[0,3.89,3.91,0,1.17,-2.58,60];
    if(t>=2.8)camera=[-1.03,1.48,1.03,-1.68,1.27,-1.14,42];
    if(!steady&&t>=2.8&&t<5)camera=creep(camera,local/1.6,.083);
    if(t>=5)camera=[3.92,1.24,-1.23,2.43,1.027,-.77,42];
    if(t>=5.68)camera=[.6,1.49,.73,1.89,1.25,-1.1,41];
    if(!steady&&t>=5.68&&t<8.4)camera=creep(camera,(t-5.88)/1.45,.06);
    if(t>=8.4)camera=[.19,1.72,7.77-.28*drift,0,1.28,2.82,38];
    // Cut from the wide two-shot to matching eyelines for the imitation.
    if(t>=11.5)camera=[0,1.35,7.86,0,1.26,3.26,32];
    if(t>=14.1)camera=[.86,1.37,5.44-.09*drift,1.31,1.25,3.33,39];
    if(t>=16.2)camera=[0,2.96+elevator.cabShakeY,7.41,0,1,-.19,44];
    if(t>=18)camera=[0,1.36,-2.26-.19*drift,0,1.29,-6.53,51];
    // Let the doors clear the sign, then hold for the second look.
    if(t>=19.25)camera=[-.22,1.17,-4.97,.15,.96,-7.48,36];
    if(t>=20.29)camera=[.29,1.58,.62,2.21,1.15,-1.48,43];
    if(t>=20.82)camera=[.84,1.24,-.35,2.36,1.027,-.81,42];
    if(t>=21.55)camera=[0,1.36,-2.45,0,1.29,-6.53,51];
    if(t>=22.6)camera=[-1.46,1.42,.68,-1.54,1.29,-1.2,38];
    if(!steady&&t>=14.1&&t<16.2)camera=creep(camera,(t-14.1)/2.1,.07);
    // The lift has closed. Hold Wayne’s glance before the roof reveal.
    if(!steady&&t>=22.6)camera=creep(camera,(t-22.6)/1.44,.073);
    if(roof)camera=[-8.35+drift*1.35,2.57,11.7,-7,2.7,0,44];
    return {...pose,t,storyTime:sequence.replay?24.9+t:t,id:state.beatId,elapsed:local,roof,camera,elevator,light:0,sip:0};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
