// Expressions and body weight for campaign scenes. Everything here is a function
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
import {cineFaceAt} from "./threatFace.js";
const SHAPES=["charge","boost","hop","hit","fall"];

// [scene second, face, blend seconds, optional glasses angle in degrees]. Reactions land just after their cause.
/** @type {Record<string,Record<string,Array<[number,string,number?,number?]>>>} */
export const moods={
  expression:{
    karen:[[0,"glare"],[3.55,"flat",.42,-3],[4.5,"glare",.28],[8,"glare",.25,2],[9.7,"flat",.3],[12,"glare",.2,-3],[13.3,"flat",.4]],
    kevin:[[0,"smug"],[1.1,"flat",.25],[2.35,"smug",.3,-2],[4.5,"shock",.12,3],[5.1,"grin",.35],[8.3,"smile",.3],
      [12.98,"flat",.3],[13.48,"worry",.23,-3],[14.05,"smile",.4],[16.9,"grin",.35,2],[18.2,"smug",.3]],
    player:[[0,"smile"],[5.12,"flat",.35],[10.4,"smile",.3],[11.9,"flat",.25],[12.5,"worry",.3,3],
      [13.39,"flat",.24],[13.73,"worry",.18,-2],[14.1,"flat",.23],[14.4,"sulk",.42]],
    wayne:[[0,"flat"],[4.85,"worry",.3],[6.3,"flat",.4],[18.36,"smile",.28],[18.93,"flat",.2,3],[19.25,"sulk",.42,-1]],
  },
  principle:{
    gary:[[0,"smug"],[9,"smile",.3],[13,"grin",.35],[14.22,"flat",.17],[14.46,"shock",.12,-4],
      [15.6,"worry",.4],[18.2,"flat",.35,2],[18.79,"sulk",.25,-2],[19.13,"smile",.54]],
    kevin:[[0,"smile"],[4.7,"grin",.3],[5.28,"flat",.21,3],[5.55,"shock",.16,-2],[6.41,"flat",.27],[7.3,"worry",.35]],
    wayne:[[0,"flat"],[4.55,"smile",.25],[5.9,"flat",.3],[6.9,"sulk",.39,-3],[7.55,"flat",.22],[8.27,"sulk",.36,2],[8.75,"flat",.24]],
    player:[[0,"smile"],[14.33,"flat",.22],[14.61,"worry",.29,3],[17,"flat",.4]],
    karen:[[0,"glare"]],
  },
  award:{
    gary:[[0,"smile"],[3.9,"smug",.3],[5.05,"smile",.3],[7.9,"grin",.35]],
    player:[[0,"smile"],[2.27,"grin",.32,2],[2.87,"smile",.27],[3.34,"grin",.39],[4.8,"smile",.35],
      [5.26,"flat",.32,3],[5.63,"worry",.31,-2],[6.45,"flat",.35],[8.4,"sulk",.35]],
    wayne:[[0,"flat"],[7.67,"shock",.13,4],[7.96,"flat",.21,-1],[8.19,"frown",.34]],
  },
  road:{
    wayne:[[0,"flat"],[1.1,"worry",.35,3],[2.2,"flat",.28],[3,"sulk",.35],[7.72,"shock",.14],
      [8.6,"flat",.3,-3],[8.99,"worry",.19,2],[9.24,"smile",.42]],
    kevin:[[0,"smile"],[1.35,"smug",.3],[2.52,"shock",.15],[2.95,"grin",.3,-2],[4.4,"smile",.3],[7.6,"shock",.16],[9.2,"worry",.3],
      [10.02,"grin",.3,3],[10.53,"flat",.17],[10.73,"worry",.2,-3],[10.98,"smile",.22]],
    player:[[0,"flat"]],karen:[[0,"glare"]],
  },
  lift:{
    wayne:[[0,"flat"],[2.75,"glare",.26,2],[3.95,"flat",.37],[5.05,"shock",.14],[5.8,"sulk",.35],
      [16.24,"shock",.12,-3],[17.2,"worry",.35],[22.71,"flat",.32,-3],[23.59,"sulk",.21],[24.1,"glare",.3]],
    karen:[[0,"flat"],[4.9,"smug",.25],[5.6,"glare",.25,-3],[7.24,"flat",.36],[8.3,"smug",.35],[16.3,"shock",.14,3],
      [17.2,"worry",.35],[20.3,"shock",.14,-4],[20.58,"glare",.22],[21.25,"flat",.4]],
    kevin:[[0,"smile"],[8.6,"smug",.35],[12.23,"flat",.15,3],[12.44,"smug",.22,-1],[12.95,"smile",.25],
      [13.68,"flat",.32,3],[14.12,"glare",.27],[16.29,"shock",.12,-3],[17.28,"worry",.35],[24.95,"grin",.25]],
    player:[[0,"smile"],[8.85,"flat",.3],[11.67,"flat",.15,3],[11.88,"smug",.22,-1],[12.55,"flat",.3],
      [13.1,"sulk",.4,-3],[16.24,"shock",.12,2],[17.2,"worry",.35],[24.95,"glare",.25]],
  },
  refreshments:{
    gary:[[0,"smug"],[1.37,"grin",.34,-2],[2.55,"smile",.29],[3.14,"flat",.18,3],[3.52,"teeth",.28]],
    kevin:[[0,"smile"],[4.05,"grin",.25,2],[5.35,"worry",.4],[6.68,"flat",.25],[6.95,"sulk",.3],
      [7.94,"flat",.21,-3],[8.18,"smile",.17],[8.39,"smug",.32,3],[10.68,"flat",.19],[10.95,"shock",.16,-4],[11.5,"smile",.3]],
    wayne:[[0,"flat"]],karen:[[0,"glare"]],player:[[0,"flat"]],
  },
  dennis:{
    gary:[[0,"smug"],[1.78,"smile",.31,-2],[2.74,"smug",.29],[4.45,"smile",.3],[10.42,"shock",.14,4],
      [11.47,"worry",.32,-2],[12.07,"flat",.27],[12.45,"glare",.35],[18,"smile",.45],[18.93,"flat",.27,3],
      [19.29,"glare",.22],[20.31,"frown",.18,-3],[22.5,"glare",.35]],
    kevin:[[0,"smile"],[7.3,"worry",.25,3],[8.2,"flat",.2],[8.55,"smile",.2],[12.9,"smug",.3],[14.31,"flat",.23],
      [14.61,"worry",.25,-3],[15,"sulk",.3],[16.4,"glare",.33,2],[17.14,"flat",.21],[17.47,"smile",.26,-2],
      [20.5,"shock",.14],[21.52,"worry",.36,3],[22.08,"flat",.25]],
    player:[[0,"smile"],[13.4,"flat",.3],[14.24,"shock",.18,3],[15,"worry",.3],[16.1,"sulk",.4],[20.5,"shock",.14],[21.68,"sulk",.33,-3]],
    wayne:[[0,"flat"],[20.5,"shock",.14]],karen:[[0,"flat"],[20.5,"shock",.14]],
  },
  late:{kevin:[[0,"smile"],[6.14,"flat",.22],[6.42,"worry",.25,3],[6.85,"flat",.22,-1],
    [7.18,"smug",.34,-3],[7.57,"smile",.34],[8.88,"flat",.12]]},
  zeroTolerance:{
    greg:[[0,"smug"],[5.15,"flat",.25],[7.73,"shock",.12],[8.92,"worry",.3],[21.1,"smug",.25]],
    earl:[[0,"glare"],[14.5,"teeth",.25],[16.2,"glare",.3]],
    karen:[[0,"glare"],[3.95,"flat",.3],[5,"glare",.25],[11.4,"worry",.3],[19.5,"glare",.3]],
    kevin:[[0,"smile"],[4.1,"grin",.3],[6.6,"worry",.3],[15.93,"shock",.14],[16.66,"worry",.28],[20.7,"sulk",.3]],
    player:[[0,"flat"],[7.8,"smug",.3],[11.4,"worry",.3],[21.24,"flat",.26]],
  },
  enhance:{
    earl:[[0,"glare"],[2.82,"smug",.2],[3.74,"glare",.2],[4.98,"smug",.2],[5.6,"glare",.15],[6.16,"smug",.3],[9.51,"teeth",.25],[11.53,"smug",.3],[13.98,"shock",.1],[14.85,"flat",.31]],
    kevin:[[0,"smile"],[2.83,"shock",.08],[3.2,"flat",.3],[4.98,"shock",.08],[5.52,"worry",.3],[7.1,"flat",.18],[7.47,"smug",.22],[8.73,"grin",.17],[9.32,"smile",.26],[13.98,"shock",.08],[14.73,"worry",.21]],
    karen:[[0,"glare"],[14,"shock",.08],[14.83,"glare",.26]],
    player:[[0,"flat"],[2.84,"worry",.1],[3.46,"flat",.3],[12.35,"worry",.21],[14,"shock",.08],[14.86,"flat",.3]],
  },
  motionSensor:{
    kevin:[[0,"flat"],[2.53,"worry",.34],[3.93,"sulk",.3],[6.98,"shock",.06],[8.68,"worry",.3],[13.81,"smile",.4],[14.74,"grin",.2]],
    earl:[[0,"glare"],[7,"shock",.1],[7.24,"teeth",.2],[8.63,"shock",.08],[9.61,"flat",.3],[10.14,"worry",.28],[11.17,"shock",.08]],
    karen:[[0,"glare"],[12.94,"smug",.3]],
    player:[[0,"flat"],[7.04,"shock",.08],[8.76,"smug",.32],[13.86,"grin",.23]],
  },
  stakeout:{
    greg:[[0,"flat"],[2.7,"smug",.15],[6.45,"shock",.15],[7.32,"flat",.3],[8.54,"shock",.08],[9.02,"worry",.22],[10.61,"smug",.25],[11.71,"flat",.2]],
    player:[[0,"smile"],[1.7,"flat",.3]],kevin:[[0,"smile"],[2.11,"flat",.3],[7.43,"worry",.3]],karen:[[0,"glare"]],
  },
  lockdown:{
    earl:[[0,"smug"],[6.23,"glare",.3],[10.37,"teeth",.15],[11.7,"smug",.4]],
    gary:[[0,"flat"],[1.86,"worry",.28],[3.24,"flat",.22],[4,"glare",.23],[4.48,"frown",.23],[5.86,"sulk",.35],[11.68,"shock",.08]],
    kevin:[[0,"flat"],[2.04,"worry",.3],[7.11,"shock",.14],[7.71,"worry",.27],[11.71,"shock",.08]],
    greg:[[0,"flat"],[12.86,"shock",.08],[13.12,"glare",.16],[13.78,"shock",.08],[14.03,"flat",.2],[15.5,"sulk",.37]],
  },
  arrest:{
    earl:[[0,"glare"],[2.12,"teeth",.12],[3.17,"glare",.3],[5.76,"teeth",.2],[8.27,"smug",.3],[11.61,"flat",.27],[12.11,"glare",.17]],
    player:[[0,"flat"],[3.5,"shock",.08],[4.32,"flat",.26],[12.81,"glare",.26]],kevin:[[0,"smile"],[2.77,"worry",.3],[3.81,"shock",.08],[4.68,"worry",.3]],
    karen:[[0,"glare"]],greg:[[0,"smug"],[9.33,"flat",.25],[10.19,"worry",.18],[11.25,"sulk",.31]],
  },
  arrestAgain:{earl:[[0,"glare"],[2.6,"teeth",.25]],player:[[0,"flat"],[3.6,"glare",.2]]},
  codeBrown:{
    earl:[[0,"flat"],[.38,"glare",.2],[1.42,"teeth",.3],[3.7,"flat",.2],[4.21,"worry",.17],[4.94,"teeth",.15],[5.52,"smug",.3],[8.37,"glare",.2]],
    greg:[[0,"worry"],[7.54,"flat",.3]],
  },
  earlLoss:{earl:[[0,"glare"],[4.59,"smug",.3]],player:[[0,"worry"],[1.4,"shock",.08],[1.92,"sulk",.27]]},
  earlVictory:{
    earl:[[0,"shock"],[1.57,"worry",.26],[2.09,"teeth",.2],[2.96,"shock",.1],[3.36,"sulk",.34],[6.57,"worry",.3],[9.8,"flat",.3],[14.04,"smile",.42]],
    kevin:[[0,"smile"],[7.66,"flat",.22],[8.84,"smug",.23],[10.15,"grin",.2]],player:[[0,"grin"],[7.94,"smug",.23]],
    greg:[[0,"shock"],[1.53,"worry",.3],[14.27,"smile",.41]],
  },
  paperTrail:{
    karen:[[0,"glare"],[2.69,"flat",.25],[3.67,"worry",.27],[4.9,"glare",.34]],
    gary:[[0,"flat"],[8.07,"worry",.3],[8.82,"flat",.26],[10.67,"sulk",.4]],
    kevin:[[0,"smile"],[1.52,"worry",.3]],
  },
  nightTravel:{karen:[[0,"glare"]],kevin:[[0,"smile"]],player:[[0,"smug"]],greg:[[0,"shock"],[1.1,"smug",.3]]},
  manager:{
    gary:[[0,"glare"],[1.18,"flat",.28,2],[1.87,"teeth",.38],[3.54,"glare",.31,-2],[4.68,"flat",.42],
      [5.5,"smile"],[6.15,"flat",.32,3],[7.6,"smug",.4],[8.7,"flat",.4,-2],[9.36,"glare",.33],
      [10.4,"glare"],[11.25,"smug",.25,3],[12.18,"smile",.34],[12.83,"flat",.3],
      [13.4,"glare"],[14.14,"shock",.16,-3],[14.48,"flat",.26],[15.38,"smug",.36,2],
      [16.4,"sulk"],[16.89,"flat",.3,-3],[17.74,"worry",.27],[18.51,"sulk",.43],
      [19.4,"sulk"],[19.85,"flat",.32,3],[20.45,"glare",.35],[21.79,"teeth",.28],
      [22.35,"glare"],[23.95,"shock",.18],[24.7,"worry",.4,-3],[25.4,"sulk",.4],[26.38,"flat",.32],
      [26.79,"worry",.37,2],[27.5,"flat",.4],[29.2,"worry",.35],[31.05,"shock",.12,4],[31.37,"flat",.2],[31.63,"frown",.47,-2]],
  },
};

/** @returns {Record<string,number>} */
function mix(name,talk){
  const rest=FACES[name],open=TALK[name],out={};
  const k=Math.min(.72,talk*.87);
  for(const key of SHAPES)out[key]=(rest[key]??0)*(1-k)+(open[key]??0)*k;
  return out;
}
const smooth=x=>x*x*(3-2*x);

// Frames catch up just after the mouth changes. Use the story clock even on
// retries so the glasses keep their angle through shot cuts and direct seeks.
export function visorAt(scene,id,t){
  const track=moods[scene]?.[id];
  const i=track?.findLastIndex(([at])=>at<=t)??-1;
  if(i<0)return 0;
  const [at,,duration,angle=0]=track[i];
  const previous=i?track[i-1][3]??0:angle;
  const progress=duration?Math.max(0,Math.min(1,((t-at)/duration-.16)/.84)):1;
  return (previous+(angle-previous)*smooth(progress))*Math.PI/180;
}

/** Mouth weights at a scene time. The sum never exceeds one. A scene written in beats passes its own rows. */
export function faceAt(scene,id,t,talk=0){
  const track=(typeof scene==="string"?moods[scene]:scene)?.[id]??[[0,"smile"]];
  if(scene==="lockdown"||scene==="codeBrown")return cineFaceAt(track,t,talk,id==="kevin"?"nervous":id==="gary"?"deadpan":"stoic");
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
        state[1]+=(-surge*2.6-tip*.42-state[0]*118-state[1]*14)*H;
        state[0]+=state[1]*H;
        state[3]+=(sway*2.4-state[2]*104-state[3]*13)*H;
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
    const read=n=>Math.max(-.064,Math.min(.064,data[2*i+n]*(1-k)+data[2*i+2+n]*k));
    return [read(0),read(1)];
  };
}
