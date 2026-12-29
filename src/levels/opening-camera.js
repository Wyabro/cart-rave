import * as T from "three";

// Absolute cut times, including the reaction inserts. Coordinates are in
// the local set. Static cuts keep the Pass 05 marks from sampleMotion.
/** @type {Array<[number,number,number,number[],number[],number]>} */
const moves=[
  // start, end of move, cut, final eye, final target, final vertical field of view
  // Let the brochure finish drifting after the camera comes to rest.
  [0,3.74,5,[2.06,1.4,6.16],[-.61,1.36,-2],36],
  [5,7.8,8.5,[.37,2.08,1.58],[-.22,.02,.54],36],
  [8.5,10.75,11,[-.14,1.52,.47],[0,1.85,-10],35],
  [45.9,48.6,50.67,[-1.32,1.32,-1.94],[1.55,1.03,1],36],
  [53.6,54.72,55,[-1.36,1.33,-2],[1.55,1.06,1],36],
  [62,63.65,64.36,[-.26,1.88,-.93],[1.04,1.34,.42],34],
  [65.54,66.91,68,[-1.38,1.29,.53],[1.06,1.22,.87],36],
  [70.54,71.45,72,[-2.32,1.15,5.17],[-.41,.73,1.02],38],
  [72,73.62,73.86,[-1.5,3.04,2.51],[-1.5,3.22,-2.55],38],
];

export function frameOpening(s,locked){
  // Leave the platen, stock and feed key in frame, even at full travel.
  if(!s.reaction && ((s.t>=35&&s.t<44.65)||(s.t>=50.67&&s.t<53.6))){
    const side=s.t>=42&&s.t<44.65;
    const push=locked?0:T.MathUtils.smoothstep(s.t,35,40.9);
    s.eye=side?[-.29,1.93,.55]:[-1.61+.11*push,1.34,.52-.26*push];
    s.target=[-1.5,1.014,-2.24];
    s.fov=side?38:39.5;
    return;
  }
  // Follow the voices through the door. Steady camera cuts directly to the sign.
  if(s.t>=73.86){
    const turn=locked?1:T.MathUtils.smoothstep(s.t,73.86,74.52);
    const pan=(a,b)=>a.map((v,i)=>T.MathUtils.lerp(v,b[i],turn));
    s.eye=pan([-1.5,3.04,2.51],[-1.15,2.37,2]);
    s.target=pan([-1.5,3.22,-2.55],[-5.96,2.92,.86]);
    return;
  }
  // Continue holding the end mark until the next editorial cut.
  const i=moves.findIndex(([start,,cut])=>s.t>=start&&s.t<cut);
  if(i<0||locked)return;
  const [start,end,,eye,target,fov]=moves[i];
  const u=T.MathUtils.smoothstep(s.t,start,end);
  const mix=(from,to)=>from.map((n,j)=>T.MathUtils.lerp(n,to[j],u));
  s.eye=mix(s.eye,eye);
  s.target=mix(s.target,target);
  s.fov=T.MathUtils.lerp(s.fov,fov,u);
  if(start===62)s.target[1]-=.19*T.MathUtils.smoothstep(s.t,63.85,64.4);
}
