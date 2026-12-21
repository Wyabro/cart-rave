import * as T from "three";

// Absolute cut times, including the reaction inserts. Coordinates are in
// the local set. Static cuts keep the Pass 05 marks from sampleMotion.
/** @type {Array<[number,number,number,number[],number[],number]>} */
const moves=[
  // start, end of move, cut, final eye, final target, final vertical field of view
  [0,4.5,5,[2.06,1.48,6.16],[-.61,1.36,-2],36],
  [5,7.8,8.5,[.37,2.08,1.58],[-.22,.02,.54],36],
  [8.5,10.75,11,[-.14,1.52,.47],[0,1.85,-10],35],
  [35,40.9,41.38,[-1.5,1.1,-.36],[-1.5,1.1,-2.48],37],
  [42.18,43.3,44.65,[-.46,1.71,.46],[-1.5,1.13,-2.48],35],
  [45.9,48.6,50.67,[-1.32,1.32,-1.94],[1.55,1.03,1],36],
  [53.6,54.72,55,[-1.36,1.33,-2],[1.55,1.06,1],36],
  [62,64.25,64.36,[5.32,2.65,4.45],[-.73,1.7,.34],38],
  [68.92,70.75,72,[-2.32,1.15,5.17],[-.41,.73,1.02],38],
  [72,74.2,75.01,[-1.5,3.02,2.71],[-1.5,3.21,-2.55],38],
];

export function frameOpening(s,locked){
  // Continue holding the end mark until the next editorial cut.
  const i=moves.findIndex(([start,,cut])=>s.t>=start&&s.t<cut);
  if(i<0||locked)return;
  const [start,end,,eye,target,fov]=moves[i];
  const u=T.MathUtils.smoothstep(s.t,start,end);
  const mix=(from,to)=>from.map((n,j)=>T.MathUtils.lerp(n,to[j],u));
  s.eye=mix(s.eye,eye);
  s.target=mix(s.target,target);
  s.fov=T.MathUtils.lerp(s.fov,fov,u);
}
