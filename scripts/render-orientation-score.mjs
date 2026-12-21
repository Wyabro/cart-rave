// Original orientation jingle. Render dry mono at 48 kHz, then limit the
// bandwidth to a supermarket TV speaker. No samples or external instruments.
import { spawnSync } from "node:child_process";
const rate=48000;
const track=new Float32Array(27*rate);
const {sin,exp,PI}=Math;
let seed=1997;
function noise(){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  return seed/2147483648-1;
}
function event(start,length,gain,sample){
  const first=Math.round(start*rate);
  for(let i=0;i<length*rate&&i+first<track.length;i++){
    const t=i/rate;
    track[first+i]+=gain*Math.min(1,t*650,(length-t)*85)*sample(t);
  }
}
function voice(start,key,length,gain,kind){
  const w=2*PI*440*2**((key-69)/12);
  event(start,length,gain,t=>{
    const a=t*w+.25*sin(t*29);
    if(kind==="bass")return exp(-7*t)*(sin(a+2.3*exp(-44*t)*sin(4*a))+.44*sin(2*a));
    if(kind==="horn")return Math.min(1,t*20)*(.6*sin(a)+.3*sin(a*2)+.2*sin(a*3)+.12*sin(4*a));
    return exp(-3.6*t)*sin(a+(.42+1.2*exp(-12*t))*sin(a*3));
  });
}
// Two bars per phrase. The second verse answers the first an octave higher.
const chords=[[38,54,57,61,64],[35,54,57,62,66],[31,55,59,62,66],[33,55,59,61,64]];
for(let bar=0;bar<13;bar++){
  const start=bar*2;
  const [root,...keys]=chords[bar%4];
  for(const beat of [0,.75,1.5]){
    for(const k of keys)voice(start+beat,k,.52,.075,"keys");
    voice(start+beat,root+(beat===.75?12:0),.38,.26,"bass");
  }
  for(let i=0;i<8;i++){
    const t=start+i*.25;
    if(i%4===0)event(t,.24,.28,x=>sin(2*PI*(58*x+2.2*(1-exp(-60*x))))*exp(-18*x));
    if(i%4===2)event(t,.17,.2,x=>(noise()+.63*sin(1200*x))*exp(-21*x));
    event(t,.09,.066,x=>noise()*exp(-55*x));
  }
  if(bar%4===0||bar===10){
    [69,73,76,78,76].forEach((k,i)=>voice(start+[0,.25,.5,1,1.5][i],k,.23,.125,"horn"));
  }else{
    keys.forEach((k,i)=>voice(start+1.13+i*.125,k+12,.45,.07,"keys"));
  }
}
for(const k of [38,57,62,66,69,76])voice(26,k,.97,.105,"keys");
for(let i=0;i<track.length;i++){
  const t=i/rate;
  const duck=(t>=3&&t<16)||t>=20;
  track[i]=Math.tanh(track[i])*(duck ? .34 : .62)+noise()*.002;
}
const result=spawnSync("ffmpeg",["-y","-loglevel","error","-f","f32le","-ar","48000","-ac","1","-i","-",
  "-af","highpass=f=80,lowpass=f=8500","-c:a","libopus","-b:a","80k","public/sounds/cup/orientation-score.opus"],
  {input:Buffer.from(track.buffer)});
if(result.status!==0)throw Error(result.stderr.toString());
