// Original lift underscore. Render dry sections into a single mono cue.
import {execFileSync} from "node:child_process";
const rate=48000;
const mix=new Float32Array(rate*27.6);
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
// Low strings and staggered brass. Cut at the brake and leave the hall silent.
for(const [i,n] of [38,38,34,36,38,41,36,33].entries()){
  const at=i*2,gain=i===0?.038:.017;
  for(const offset of [0,7,12,15.03,19.04])part(at,1.98,n+offset,gain*.64,1);
  for(let j=0;j<8;j++)part(at+.25*j,.197,n+[12,19,24,27][j%4],gain*.96,1);
  part(at,.66,n-12,gain*1.31,2);
}
for(const [i,n] of [50,53,57,62].entries()){
  const t=24.9+i*.38;
  for(const k of [-12,0,7,12,12.08])part(t,2.66-i*.38,n+k,.026,k===12?1:0);
  part(t,.77,35-i,.103,2);
}
for(let i=0;i<mix.length;i++){
  if(i>3300)mix[i]+=mix[i-3300]*.24;
  if(i>6110)mix[i]+=mix[i-6110]*.16;
  if(i/rate>16.2&&i/rate<24.9)mix[i]=0;
  mix[i]*=Math.min(1,(mix.length-i)/6120);
}
execFileSync("ffmpeg",["-loglevel","error","-y","-f","f32le","-ar","48000","-ac","1","-i","-","-c:a","libopus","-b:a","112k","public/sounds/cup/PP06-ascent.opus"],{input:Buffer.from(mix.buffer)});
