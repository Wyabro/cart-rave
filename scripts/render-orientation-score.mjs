// Recut the local Sound masters for Another Day at Work. The game only ships
// the Opus stems. Nothing here is necessary to play or export the cinematic.
import {execFileSync} from "node:child_process";
import {join} from "node:path";
import {readFileSync} from "node:fs";

const root=process.argv[2] || ".diag-captures/source";
const sounds="public/sounds/cup";
const rate=48000;
const frame=t=>Math.round(t*rate);
const track=t=>new Float32Array(frame(t));
const files={};
for(const id of ["music","room","surf","doors","cart","rolling","paper","vcr","printer","photo","lift","smash"]){
  // The unedited Sound masters are stereo PCM16 with a 44-byte header.
  const b=readFileSync(join(root,id+".wav"));
  if(b.readUInt32LE(24)!==rate || b.readUInt16LE(22)!==2 || b.readUInt16LE(34)!==16 || b.toString("ascii",36,40)!=="data")throw Error("Unexpected WAV format: "+id);
  const samples=new Float32Array((b.length-44)/4);
  for(let i=0;i<samples.length;i++)samples[i]=(b.readInt16LE(44+4*i)+b.readInt16LE(46+4*i))/65536;
  files[id]=samples;
}
// Play the adjacent scene's actors through the wall. Use fragments from
// later in the argument to keep the first line clear when the door opens.
for(const id of ["BR_KAREN_02","BR_KEVIN_01"]){
  const data=execFileSync("ffmpeg",["-loglevel","error","-i",join(sounds,id+".opus"),
    "-af","highpass=f=135,lowpass=f=530,lowpass=f=610,aecho=0.8:0.78:46|79:0.36|0.23",
    "-ac","1","-ar",String(rate),"-f","f32le","-"]);
  files[id]=new Float32Array(data.buffer,data.byteOffset,data.length/4);
}

// Peak-normalize each trim after varispeed and fades. All positions in seconds.
function place(dest,id,at,from,len,db,speed=1,fadeIn=.012,fadeOut=.035){
  const src=files[id],part=track(len);
  let pos=frame(from),peak=0;
  for(let i=0;i<part.length;i++){
    const j=Math.floor(pos),u=pos-j,t=i/rate;
    if(j+1>=src.length)break;
    const fade=Math.min(1,t/fadeIn,(len-t)/fadeOut);
    part[i]=(src[j]*(1-u)+src[j+1]*u)*fade;
    peak=Math.max(peak,Math.abs(part[i]));
    pos+=typeof speed==="function"?speed(t):speed;
  }
  if(!peak || frame(at)+part.length>dest.length)throw Error("Bad trim: "+id);
  const gain=10**(db/20)/peak;
  for(let i=0,j=frame(at);i<part.length;i++)dest[j+i]+=part[i]*gain;
}
function save(id,samples,filter){
  execFileSync("ffmpeg",["-y","-loglevel","error","-f","f32le","-ar",String(rate),"-ac","1","-i","-",
    "-af",filter,"-c:a","libopus","-b:a","96k",join(sounds,id+".opus")],{input:Buffer.from(samples.buffer)});
}

const music=track(30);
place(music,"music",0,0,20,-6.2,1,.01,.06);
place(music,"music",20,5,7,-9,1,.025,.13);
// Wind down the closing brass hit as the transport stops at 73.32.
place(music,"music",27,27.01,1.49,-6, t=>1.08-.97*Math.min(1,Math.max(0,(t-.84)/.54))**2,.015,.105);
for(let i=0;i<frame(20);i++){
  const t=i/rate;
  const voice=Math.min(1,Math.max(0,(t-2.76)/.22),Math.max(0,(16.35-t)/.45));
  music[i]*=1-.61*voice;
}
for(let i=frame(20);i<frame(27);i++)music[i]*=.59;

const fx=track(75);
const cue=(...args)=>place(fx,...args);
// Leave room tone under the physical props. Drop it for the recycling notice.
for (const [at, length, level] of [[0, 7, -31], [6.6, 8.4, -32], [35, 7.2, -35],
  [46, 9, -41], [62, 8, -34], [69.5, 5.5, -35]]) {
  cue("room",at,.2,length,level,1,.39,.4);
}
for (const at of [15,55]) cue("vcr",at,2,at===15?20:7,-41,.14,.06,.13);
// Entrance. The air conditioning takes on the sound of surf.
cue("doors",.05,.53,2.8,-11,1,.12,.35);
cue("rolling",1.32,2.27,1.29,-21,1.1,.23,.23);
cue("paper",2.22,.81,2.5,-13,.97,.2,.16);
cue("cart",4.48,5.49,.49,-16,1.28);
cue("surf",5.4,.1,5.59,-16,1.2,1.76,.28);
cue("paper",11,1.34,.52,-15);
cue("cart",11.28,2.07,.84,-12,1.2);
cue("rolling",11.45,2.13,1.25,-9,1.77,.07,.2);
cue("paper",11.59,2.33,.52,-14,1.5);
cue("doors",11.96,3.41,1.54,-9,1.5,.13,.1);
cue("vcr",13.83,.03,1.17,-8,1.66);
cue("vcr",14.98,1.57,.28,-16,1.15);
// The second photograph gets exactly the same mechanical shutter.
for(const t of [23.2,32.1])cue("photo",t-.08,.18,1,-12);
cue("lift",25.51,0,5.46,-18,1.05,.28,.35);
cue("cart",27.29,5.43,1.4,-16,.85);
cue("rolling",28.23,1.25,2.75,-18,1.3,.08,.44);
// A separate roller burst for each line. The last twitch brings the cart back.
for(const [i,t] of [35,36.45,37.9,39.35,40.8,42.18,51.78].entries()){
  cue("printer",t,[.93,1.79,2.63,3.52][i%4],.354,i===5?-9:-12,i===5?1.81:2.13);
}
cue("cart",45.33,6.47,.45,-24,.9);
cue("rolling",49.04,1.04,1.52,-16,1.13,.1,.28);
cue("printer",50.66,.45,.23,-12,.97);
cue("rolling",51.03,2.01,.54,-12,1.68);
cue("cart",51.38,6.47,.33,-16,1.12);
cue("vcr",52.04,5.08,.42,-10,1.4);
// Prize commercial and the choice. The same wave returns over the brochure.
cue("rolling",55,1,1.15,-20,2.05,.13,.05);
cue("smash",55.78,.53,1.95,-9,1.27,.03,.35);
cue("photo",56.62,.18,.59,-12,1.47);
cue("surf",63.79,3.26,2.88,-16,1.28,.57,.45);
cue("paper",64.25,2.15,1.15,-20);
cue("rolling",65.87,1.25,.8,-22,1,.13,.14);
cue("rolling",68.06,1.5,.95,-14,1.32,.08,.13);
cue("cart",68.81,6.08,.59,-18,1.12);
cue("rolling",69.97,1.21,.79,-13,1.75,.06,.19);
cue("doors",70.06,5.09,.57,-8,1.1);
cue("cart",70.19,5.47,.64,-14,.74);
cue("vcr",73.23,5.04,1.03,-8,1.81);
cue("paper",74.42,1.1,.48,-19,1.18);
const hall=track(1.35);
place(hall,"BR_KAREN_02",0,.1,1.09,-14,1.13,.105,.15);
place(hall,"BR_KEVIN_01",.46,.59,.89,-12,1.15,.055,.084);
save("orientation-score",music,"highpass=f=95,lowpass=f=9050");
save("orientation-effects",fx,"highpass=f=48");
save("orientation-hall",hall,"highpass=f=100");
