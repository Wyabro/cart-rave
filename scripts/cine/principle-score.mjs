// Original mock-ceremonial fanfare. Render dry sections into a single mono cue.
import {execFileSync} from "node:child_process";
const rate=48000;
const mix=new Float32Array(rate*15);
let seed=403;
function part(start,len,midi,gain,kind){
  const hz=440*2**((midi-69)/12);
  let phase=0;
  for(let i=0;i<rate*len;i++){
    const t=i/rate,index=Math.round(start*rate)+i;
    if(index>=mix.length)break;
    const attack=kind===2?.006:kind===1?.12:.039;
    phase+=Math.PI*2*hz/rate*(1+.003*Math.sin(31*t+midi)+(kind===2?.65*Math.exp(-24*t):0));
    const env=Math.min(1,t/attack,(len-t)/.06);
    let v=Math.sin(phase);
    if(kind===2){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      v=(v+(seed/2147483648-1)*.43)*Math.exp(-5*t);
    }else for(let k=2;k<=9;k++)v+=Math.sin(phase*k+kind*.25*k)/(kind?k:k**.78);
    mix[index]+=v*env*gain;
  }
}
for(const [t,d,n] of [[0,.54,48],[.54,.22,55],[.76,.25,60],[1.01,.84,64],[1.85,.32,62],[2.17,.83,67],
  [3,1.5,60],[4.5,1.5,55],[6,1,57],[7,2,53],[9,1.5,55],[10.5,1.5,60],[12,1,62],[13,1,64],[14,1.3,67]]){
  const gain=t<3?.07:t>=14?.034:.012;
  for(const [i,note] of [n,n-5,n-12,n-24].entries())part(t,d,note,gain*(i===0?1:.55),0);
  for(const pitch of [n+12,n+12.06,n-12.04])part(t,d,pitch,gain*.42,1);
  part(t,.65,n-24,gain*1.6,2);
}
for(let i=0;i<mix.length;i++){
  if(i>3300)mix[i]+=mix[i-3300]*.24;
  if(i>6110)mix[i]+=mix[i-6110]*.16;
  mix[i]*=Math.min(1,Math.max(0,(14.65-i/rate)*180));
}
execFileSync("ffmpeg",["-loglevel","error","-y","-f","f32le","-ar","48000","-ac","1","-i","-","-c:a","libopus","-b:a","112k","public/sounds/cup/PP03-fanfare.opus"],{input:Buffer.from(mix.buffer)});
