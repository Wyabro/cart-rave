// Expressions and body weight for Scenes 2 to 9. Everything here is a function
// of scene time, so forward, reverse and direct seeks give the same frame.

// Mixes of the five mouth shapes in the cart model. An empty mix is the smile.
export const FACES={
  smile:{},smug:{charge:.7},teeth:{charge:1},grin:{boost:.6},shock:{hop:1},worry:{hit:.9},
  frown:{fall:1},flat:{fall:.5},sulk:{fall:.76,hit:.08},glare:{charge:.3,fall:.7},
};
// The open mouth each attitude speaks with.
const TALK={
  smile:{boost:.95},smug:{boost:.85,charge:.1},teeth:{charge:.45,boost:.55},grin:{boost:1},shock:{hop:1},
  worry:{hop:.85},frown:{hop:.8,fall:.1},flat:{hop:.72},sulk:{hop:.7,fall:.1},glare:{hop:.78,charge:.2},
};
const SHAPES=["charge","boost","hop","hit","fall"];

// [scene second, face, blend seconds]. Reactions land just after their cause.
/** @type {Record<string,Record<string,Array<[number,string,number?]>>>} */
export const moods={
  expression:{
    karen:[[0,"glare"],[3.7,"flat",.4],[8,"glare",.25],[9.7,"flat",.3],[12,"glare",.2],[13.3,"flat",.4]],
    kevin:[[0,"smug"],[1.1,"flat",.25],[2.35,"smug",.3],[4.5,"shock",.12],[5.1,"grin",.35],[8.3,"smile",.3],
      [12.98,"flat",.3],[14.2,"smile",.3],[16.9,"grin",.35],[18.2,"smug",.3]],
    player:[[0,"smile"],[5.12,"flat",.35],[10.4,"smile",.3],[11.9,"flat",.25],[12.5,"worry",.3],[13.85,"flat",.3],[14.3,"sulk",.35]],
    wayne:[[0,"flat"],[4.85,"worry",.3],[6.3,"flat",.4],[18.45,"smile",.3],[19.3,"sulk",.25]],
  },
  principle:{
    gary:[[0,"smug"],[9,"smile",.3],[13,"grin",.35],[14.46,"shock",.12],[15.6,"worry",.4],[18.2,"flat",.35],[18.95,"smile",.45]],
    kevin:[[0,"smile"],[4.7,"grin",.3],[5.55,"shock",.16],[7.3,"worry",.35]],
    wayne:[[0,"flat"],[4.55,"smile",.25],[5.9,"flat",.3],[7,"sulk",.35],[8.75,"flat",.3]],
    player:[[0,"smile"],[14,"worry",.3],[17,"flat",.4]],
    karen:[[0,"glare"]],
  },
  award:{
    gary:[[0,"smile"],[3.9,"smug",.3],[5.05,"smile",.3],[7.9,"grin",.35]],
    player:[[0,"smile"],[2.3,"grin",.3],[4.1,"smile",.35],[5.3,"flat",.4],[6.45,"worry",.35],[8.4,"sulk",.35]],
    wayne:[[0,"flat"],[7.62,"shock",.13],[8.35,"frown",.4]],
  },
  road:{
    wayne:[[0,"flat"],[1.1,"worry",.35],[3,"sulk",.35],[7.72,"shock",.14],[8.6,"flat",.3],[9.3,"smile",.35]],
    kevin:[[0,"smile"],[1.35,"smug",.3],[2.52,"shock",.12],[2.95,"grin",.3],[4.4,"smile",.3],[7.6,"shock",.16],[9.2,"worry",.3],
      [10.02,"grin",.3],[10.62,"worry",.22],[10.98,"smile",.2]],
    player:[[0,"flat"]],karen:[[0,"glare"]],
  },
  lift:{
    wayne:[[0,"flat"],[2.75,"glare",.2],[5.05,"shock",.14],[5.8,"sulk",.35],[16.24,"shock",.12],[17.2,"worry",.35],[22.6,"flat",.2],[24.1,"glare",.3]],
    karen:[[0,"flat"],[4.9,"smug",.25],[5.6,"glare",.25],[8.3,"smug",.35],[16.24,"shock",.12],[17.2,"worry",.35],[20.3,"shock",.14],[21.25,"flat",.4]],
    kevin:[[0,"smile"],[8.6,"smug",.35],[12.25,"flat",.25],[12.95,"smug",.3],[14.12,"glare",.22],[16.24,"shock",.12],[17.2,"worry",.35],[24.95,"grin",.25]],
    player:[[0,"smile"],[8.85,"flat",.3],[11.66,"smug",.25],[12.55,"flat",.3],[13.1,"sulk",.4],[16.24,"shock",.12],[17.2,"worry",.35],[24.95,"glare",.25]],
  },
  refreshments:{
    gary:[[0,"smug"],[3.6,"teeth",.3]],
    kevin:[[0,"smile"],[4.1,"grin",.25],[5.35,"worry",.4],[6.95,"sulk",.3],[8,"flat",.25],[8.42,"smug",.32],[10.95,"shock",.16],[11.5,"smile",.3]],
    wayne:[[0,"flat"]],karen:[[0,"glare"]],player:[[0,"flat"]],
  },
  dennis:{
    gary:[[0,"smug"],[4.45,"smile",.3],[10.42,"shock",.14],[12.45,"glare",.35],[18,"smile"],[19.51,"glare"],[20.42,"teeth",.12],[22.5,"glare",.35]],
    kevin:[[0,"smile"],[7.3,"worry",.25],[8.2,"flat",.2],[8.55,"smile",.2],[12.9,"smug",.3],[14.4,"flat",.3],[15,"sulk",.3],[17.5,"flat",.3],[20.5,"shock",.14],[21.7,"worry",.25]],
    player:[[0,"smile"],[13.4,"flat",.3],[14.24,"shock",.18],[15,"worry",.3],[16.1,"sulk",.4],[20.5,"shock",.14]],
    wayne:[[0,"flat"],[20.5,"shock",.14]],karen:[[0,"flat"],[20.5,"shock",.14]],
  },
  late:{kevin:[[0,"smile"],[6.31,"worry",.27],[7.24,"smug",.38],[8.88,"flat",.12]]},
  zeroTolerance:{
    greg:[[0,"smug"],[3.2,"smug"],[6.55,"flat",.25],[9.42,"shock",.12],[10.9,"worry",.3],[22.65,"smug",.25]],
    earl:[[0,"glare"],[13.4,"glare"],[16.8,"teeth",.25],[18.5,"glare",.3],[20.8,"glare"]],
    karen:[[0,"glare"],[5.4,"flat",.3],[6.4,"glare",.25],[13.2,"worry",.3],[20.8,"glare",.3]],
    kevin:[[0,"smile"],[5.4,"grin",.3],[8.0,"worry",.3],[13.1,"shock",.14],[16.8,"worry",.35],[20.8,"sulk",.3]],
    player:[[0,"flat"],[6.6,"flat"],[9.5,"smug",.3],[13.1,"worry",.3],[20.9,"flat",.3],[22.25,"flat"]],
  },
  enhance:{
    earl:[[0,"glare"],[9.1,"teeth",.25],[11.4,"glare",.3]],
    kevin:[[0,"smile"],[3.9,"flat",.3],[6.5,"smug",.25],[9.4,"worry",.3]],
    karen:[[0,"glare"]],player:[[0,"flat"],[12.2,"worry",.3]],
  },
  binder:{
    gary:[[0,"sulk"],[3.7,"smug",.3],[9.1,"glare",.4]],
    earl:[[0,"flat"],[5.4,"glare",.3]],
    kevin:[[0,"smile"],[5.8,"flat",.3],[11.8,"worry",.15],[13.7,"smile",.3]],
    player:[[0,"flat"],[11.9,"smug",.4]],
  },
  motionSensor:{
    kevin:[[0,"flat"],[3.4,"worry",.4],[5.85,"shock",.08],[9.1,"worry",.3]],
    earl:[[0,"glare"],[6.7,"shock",.1],[7.1,"teeth",.2]],
    karen:[[0,"glare"],[9.2,"smug",.3]],
    player:[[0,"flat"],[6.6,"shock",.12],[11.6,"smug",.35]],
  },
  stakeout:{
    greg:[[0,"smug"],[2.9,"shock",.15],[6.9,"flat",.3],[8.8,"worry",.12],[9.5,"smug",.3]],
    player:[[0,"smile"],[6.9,"flat",.01]],kevin:[[0,"smile"]],karen:[[0,"glare"]],
  },
  lockdown:{
    earl:[[0,"smug"],[7.3,"glare",.3],[10.1,"teeth",.2]],
    gary:[[0,"flat"],[2.6,"worry",.4],[4.6,"flat",.01],[5.4,"glare",.4]],
    kevin:[[0,"flat"],[2.7,"worry",.3]],greg:[[0,"flat"],[13,"worry",.3]],
  },
  arrest:{
    earl:[[0,"glare"],[5.6,"teeth",.2],[8.3,"glare",.3]],
    player:[[0,"flat"],[10.2,"glare",.3]],kevin:[[0,"smile"],[3.2,"worry",.3]],
    karen:[[0,"glare"]],greg:[[0,"smug"],[8.5,"worry",.2]],
  },
  arrestAgain:{earl:[[0,"glare"],[2.5,"teeth",.25]],player:[[0,"glare"]]},
  codeBrown:{
    earl:[[0,"glare"],[.9,"teeth",.2],[7.2,"glare",.01]],
    greg:[[0,"worry"],[6.6,"flat",.3]],
  },
  earlLoss:{earl:[[0,"glare"],[4,"smug",.3]],player:[[0,"sulk"]]},
  earlVictory:{
    earl:[[0,"shock"],[1.2,"worry",.4],[2.5,"sulk",.3],[7.6,"flat",.3]],
    kevin:[[0,"smile"],[5.7,"smug",.3]],player:[[0,"grin"]],greg:[[0,"shock"],[2,"worry",.3]],
  },
  paperTrail:{
    karen:[[0,"glare"],[3.4,"flat",.3],[6.4,"worry",.4],[8.1,"glare",.01]],
    gary:[[0,"flat"],[10.9,"sulk",.01],[13.2,"worry",.4]],
    kevin:[[0,"smile"]],
  },
  nightTravel:{karen:[[0,"glare"]],kevin:[[0,"smile"]],player:[[0,"smug"]],greg:[[0,"smug"]]},
  manager:{
    gary:[[0,"glare"],[5.5,"smile"],[7.6,"smug",.4],[8.7,"flat",.4],[10.4,"glare"],[11.25,"smug",.25],[13.4,"glare"],[16.4,"sulk"],
      [19.4,"sulk"],[20.45,"glare",.35],[22.35,"glare"],[23.95,"shock",.18],[24.7,"worry",.4],[25.4,"sulk",.4],[27.5,"flat",.4],[29.2,"worry",.35],
      [31.05,"shock",.12],[31.6,"frown",.4]],
  },
};

/** @returns {Record<string,number>} */
function mix(name,talk){
  const rest=FACES[name],open=TALK[name],out={};
  const k=Math.min(1,talk*1.2);
  for(const key of SHAPES)out[key]=(rest[key]??0)*(1-k)+(open[key]??0)*k;
  return out;
}
const smooth=x=>x*x*(3-2*x);

/** Mouth weights at a scene time. The sum never exceeds one. */
export function faceAt(scene,id,t,talk=0){
  const track=moods[scene]?.[id]??[[0,"smile"]];
  let i=track.findLastIndex(([at])=>at<=t);
  if(i<0)i=0;
  const [at,name,blend=0]=track[i];
  const face=mix(name,talk);
  const k=blend&&i?smooth(Math.min(1,(t-at)/blend)):1;
  if(k<1){
    const before=mix(track[i-1][1],talk);
    for(const key of SHAPES)face[key]=before[key]+(face[key]-before[key])*k;
  }
  return face;
}

/** Loudness around a moment in a take. Pass a wide window for the body and a narrow one for the mouth. */
export function loudness(samples,center,radius,step){
  let sum=0,total=0;
  for(let i=-radius;i<radius;i+=step){
    const w=1-Math.abs(i)/radius;
    sum+=(samples[center+i]??0)**2*w;
    total+=w;
  }
  return Math.sqrt(sum/total);
}

/**
 * Ease a camera toward its target on a reaction. Never pair it with another move.
 * @param {number[]} camera x, y, z, target x, y, z and field of view
 * @param {number} progress
 */
export function creep(camera,progress,amount=.09){
  const [x,y,z,a,b,c,fov]=camera;
  const k=amount*smooth(Math.max(0,Math.min(1,progress)));
  return [x+(a-x)*k,y+(b-y)*k,z+(c-z)*k,a,b,c,fov];
}

const RATE=60,H=1/RATE;
/**
 * Solve the suspension once, before the first frame. Braking tips the basket
 * forward and a turn leans it outward, then both settle. A jump in blocking
 * between inserts starts from rest.
 * @param {(t:number)=>Record<string,number[]>} poses id to x, z, yaw, pitch
 * @param {number} duration
 */
export function bakeWeight(poses,duration){
  const count=Math.ceil(duration*RATE)+1;
  /** @type {Record<string,{data:Float32Array,last:number[]|null,speed:number,slide:number,spin:number,state:number[]}>} */
  const tracks={};
  for(let i=0;i<count;i++){
    for(const [id,[x,z,yaw,pitch]] of Object.entries(poses(i*H))){
      const track=tracks[id]??={data:new Float32Array(count*2),last:null,speed:0,slide:0,spin:0,state:[0,0,0,0]};
      const {state,last}=track;
      const dx=last?x-last[0]:0,dz=last?z-last[1]:0,dyaw=last?yaw-last[2]:0,dpitch=last?pitch-last[3]:0;
      if(!last||Math.hypot(dx,dz)>.25||Math.abs(dyaw)>.3||Math.abs(dpitch)>.06){
        // First sample or a cut. The next step measures a clean velocity.
        state.fill(0);
        track.speed=track.slide=track.spin=NaN;
      }else{
        // The cart faces local -Z.
        const speed=(-dx*Math.sin(yaw)-dz*Math.cos(yaw))/H,slide=(dx*Math.cos(yaw)-dz*Math.sin(yaw))/H,spin=dpitch/H;
        const clamp=v=>Number.isFinite(v)?Math.max(-9,Math.min(9,v)):0;
        const surge=clamp((speed-track.speed)/H),sway=clamp((slide-track.slide)/H-speed*dyaw/H),tip=clamp((spin-track.spin)/H);
        track.speed=speed;track.slide=slide;track.spin=spin;
        state[1]+=(-surge*2.6-tip*.42-state[0]*118-state[1]*8.4)*H;
        state[0]+=state[1]*H;
        state[3]+=(sway*2.4-state[2]*104-state[3]*7.6)*H;
        state[2]+=state[3]*H;
      }
      track.last=[x,z,yaw,pitch];
      track.data[2*i]=state[0];
      track.data[2*i+1]=state[2];
    }
  }
  /** Extra pitch and roll in radians. Positive pitch tips the nose down. */
  return (id,t)=>{
    const data=tracks[id]?.data;
    if(!data)return [0,0];
    const at=Math.max(0,Math.min(count-1.001,t*RATE)),i=Math.floor(at),k=at-i;
    const read=n=>Math.max(-.09,Math.min(.09,data[2*i+n]*(1-k)+data[2*i+2+n]*k));
    return [read(0),read(1)];
  };
}
