import {gsap} from "gsap";

// Each campaign entry plays only its own part of this review timeline.
export function managerBeats(phase=1){
  let start=0;
  function beat(id,duration,line="",at=0,title=""){
    const b={id,duration,line,at,title,startSec:start,pictureDuration:duration,manager:true};
    start=Number((start+duration).toFixed(2));
    return b;
  }
  return [
    beat("refrigeration",5.5,"GARY_005",.65),
    beat("inspection",4.9,"GARY_002",.18),
    beat("checklist",3,"GARY_008",.18),
    beat("shutter",3,"GARY_003",1.29),
    beat("closing",3,"GARY_004",.33),
    beat("manager",2.95,"GARY_009",.16,"GARY   /   PHASE "+phase),
    beat("banana",2.55),beat("organic",2.45,"GARY_001",.51),beat("classified",10),
  ];
}
export function managerCut(scene,{phase,losses=1}){
  const beats=managerBeats(phase);
  if(scene==="victory")return beats.slice(6);
  if(scene==="loss")return [beats[losses>=10?4:losses>=5?3:losses>=2?2:1]];
  return [beats[scene==="gary"?5:0]];
}

export function directManager(steady=false){
  const beats=managerBeats(),timeline=gsap.timeline({paused:true});
  for(const b of beats)timeline.addLabel(b.id,b.startSec);
  const c={};
  function track(key,id,...keys){
    c[key]=0;
    let value=0;
    for(const [at,duration,next,ease="sine.inOut"] of keys){
      timeline.fromTo(c,{[key]:value},{[key]:next,duration,ease,immediateRender:false},timeline.labels[id]+at);
      value=next;
    }
  }
  track("chill","refrigeration",[.19,.47,1]);
  track("lift","refrigeration",[.88,1.96,1,"power2.inOut"]);
  track("rise","refrigeration",[1.23,1.76,1],[3,.32,.93]);
  // Reach the low angle before cutting to the mechanism. Returning
  // to a parked camera makes the last suspension movement readable.
  track("dolly","refrigeration",[.38,2.31,1]);
  // Each close-up resolves before the line ends. Leave room for the silent hold.
  track("inspectPush","inspection",[.77,1.95,1]);
  track("verdict","inspection",[2.83,.24,1],[3.07,.45,0]);
  track("under","shutter",[.96,.96,1]);
  track("rematch","manager",[.56,1.28,1]);
  track("follow","banana",[0,1.43,1,"power1.out"]);
  // Gary looks up from the sticker before admitting what it was.
  track("confess","organic",[.18,1.21,1]);
  track("fileDown","classified",[8.49,.64,1]);
  track("examine","inspection",[.1,.59,1],[1.21,.43,.55],[2.14,.84,0]);
  track("mark","checklist",[.42,.38,.4],[.8,.29,1]);
  track("give","checklist",[.42,.35,-.022],[.8,.31,.038],[1.11,.26,0]);
  track("door","shutter",[0,.81,1,"power2.in"],[.81,.14,.94],[.95,.18,1]);
  track("peek","shutter",[1.06,.48,1]);
  track("dark","closing",[.12,.42,1]);
  track("clock","closing",[.57,.62,1]);
  track("tick","closing",[.48,.09,1],[1.48,.09,2],[2.48,.09,3]);
  track("advance","manager",[.06,.72,1,"power2.out"]);
  // Gary appraises the returning player before he squares his wheels.
  track("appraise","manager",[.35,.36,1],[1.08,.32,0]);
  track("nod","manager",[1.46,.24,1],[1.7,.46,0]);
  track("brace","manager",[.18,.38,1],[1.32,.5,0]);
  track("roll","banana",[0,1.45,1,"power1.out"],[1.45,.14,.989],[1.59,.2,1]);
  track("dismay","banana",[1.67,.63,.74],[2.62,.38,1]);
  track("read","banana",[1.47,.34,1],[2.31,.24,.14],[2.56,.31,1],[3.28,.55,0]);
  track("print","classified",[.14,1.47,1,"power1.inOut"]);
  track("lean","classified",[.32,1.41,1],[3.2,.38,0]);
  track("badge","classified",[3.76,.31,1,"power3.in"],[4.07,.13,.91],[4.2,.16,1]);
  track("swing","classified",[3.77,.25,-.075],[4.02,.1,.031],[4.12,.14,-.014],[4.26,.16,0]);
  track("turn","classified",[4.59,.62,1]);
  track("photo","classified",[6.31,.95,1]);
  track("tug","classified",[6.6,3.32,1,"none"]);
  track("file","classified",[8.38,.61,1,"power2.in"],[8.99,.14,.984],[9.13,.1,1]);
  function renderAt(time){
    const t=Math.max(0,Math.min(37.35,time)),b=beats.findLast(b=>t>=b.startSec);
    timeline.totalTime(t,true);
    const {_gsap,...state}=/** @type {Record<string,number>} */(c);
    const id=b.id,e=t-b.startSec,v=t-22.35;
    let camera=[0,.85,5.3,0,1.26,0,37],focus=null;
    let pitch=0,yaw=0,z=0,glance=0,adjust=0,toe=0;
    if(id==="refrigeration"){
      const d=steady?0:c.dolly;
      camera=[-1.72+1.16*d,.61+.21*d,4.77-.97*d,0,steady?1.36:1.16+.34*c.rise,0,40-2*d];
      pitch=.055*c.rise;focus=[3.9-.96*d,.88,5];
      adjust=.044*(c.rise-c.lift);
      if(e>2.76&&e<3.52){camera=[-1.66,2.83,.17,-.77,2.42,-.81,27];focus=[1.38,.29,5];}
    }else if(id==="inspection"){
      const d=steady?0:c.inspectPush;
      camera=[-.79+.49*d,.68+.31*d,3.56-.47*d,-.28+.16*d,1.17+.08*d,.8,39];
      pitch=-.11*c.examine-.031*c.verdict;glance=.37*c.examine;adjust=-.048*c.examine-.014*c.verdict;focus=[2.3-.44*d,.66,5];
    }else if(id==="checklist"){
      camera=e<1.36?[-1.55,1.45,2.38,-1.24,.97,1.17,34]:[-1.5,1.42,3.51,-.42,1.17,.85,36];
      glance=.58*(1-c.mark);pitch=-.055*(1-c.mark);adjust=-.04*(1-c.mark);
      focus=e<1.36?[1.34,.35,5]:[2.72,.76,5];
    }else if(id==="shutter"){
      const d=steady?0:c.under;
      camera=[0,.28-.15*d,4.51-.55*d,0,1.41-.14*d,1,39];z=-.81+.68*c.peek;
      focus=[3.4-.71*d,.95,4];
      adjust=-.058*c.door+.062*c.peek;pitch=-.064*(c.door-c.peek);
    }else if(id==="closing"){
      camera=[.63,1.42,4.75,.76,1.52,-.69,39];yaw=.71*c.clock;pitch=.13*c.clock;glance=-.56*c.clock;
      adjust=.048*c.clock;
      // Match Gary's eyeline. Let the last two ticks land on the dial.
      if(e>=1.28){camera=[1.93,2.31,.31,2.41,2.37,-2.3,35];focus=[2.56,.4,5];}
    }else if(id==="manager"){
      const d=steady?0:c.rematch;
      z=-.73+.73*c.advance;camera=[1.15-.58*d,.96-.23*d,4.46-.28*d,0,1.23,0,39];focus=[3.86-.52*d,1.29,5];
      glance=-.43*c.appraise;adjust=-.044*c.appraise+.029*c.nod;
      pitch=-.046*c.nod;toe=steady?0:.31*c.brace;
    }else{
      pitch=-.086*c.read-.051*c.lean;glance=.44*c.read-.55*c.lean-.54*c.turn;
      adjust=-.038*c.read-.022*c.dismay+.022*c.turn;
      if(v<1.43){
        // Track the loose fruit to the wheel. Stop at the sticker insert.
        const d=steady?1:c.follow;
        camera=[-2.28+.29*d,.29+.05*d,3.89-.26*d,-.73,.26+.06*d,2.32-.89*d,31];
        focus=[2.1+.58*d,.74,5];
      }
      else if(v<2.23){camera=[-.87,.54,1.97,-.735,.156,.968,36];focus=[.82,.24,4];}
      else if(v<5){
        const d=steady?0:c.confess;
        camera=[-.5+.29*d,1.44-.08*d,2.91-.24*d,0,1.25,.84,37];focus=[1.81-.24*d,.42,5];
      }
      else if(v<5.82)camera=[1.98,1.41,3.38,.58,1.09,.75,38];
      else if(v<8.49){camera=[1.31,1.31,2.61,1.28,1.148,1.24,38];focus=[1.37,.31,5];}
      else if(v<10){camera=[-.74,.79,1.94,-.46,.735,1.02,29];focus=[.95,.23,5];}
      else if(v<11.14){camera=[.43,1.58,.34,2.1,1.41,.41,36];focus=[1.76,.24,5];}
      else if(v<12.57){camera=[-1.61,1.32,2.46,-1.31,1.07,1.22,36];focus=[1.28,.35,4];}
      else if(v<13.49)camera=[1.36,1.61,1.67,2.17,.97,-2.6,33];
      else{
        const d=steady?1:c.fileDown;
        camera=[1.26,1.85,3.07,1.26,.9-.31*d,1.62+.29*d,38];focus=[1.65,.48,4];
      }
    }
    // Gary occupies the left bay. The display insert uses Scene 3's world mark.
    if(v<10||v>=11.14){camera[0]-=2;camera[3]-=2;}
    return {...state,t,id,elapsed:e,camera,focus,pitch,yaw,z,glance,adjust,toe,light:0,sip:0};
  }
  return {renderAt,dispose:()=>timeline.kill()};
}
