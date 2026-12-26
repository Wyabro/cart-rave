// node scripts/cine/early-foley.mjs <local Sound master directory>
// market.wav is the 52 s prop reel. manifest.wav supplies the can
// roll and pencil tick. The other five WAVs are the opening's
// cart, doors, paper, rolling and room masters. Only the Opus cuts ship.
import {execFileSync} from "node:child_process";
import {join} from "node:path";

const root=process.argv[2]||".diag-captures/foley-early";
const rate=48000;
const frame=seconds=>Math.round(rate*seconds);
const sources={};
for(const name of ["market","manifest","cart","doors","paper","rolling","room"]){
  const raw=execFileSync("ffmpeg",["-v","error","-i",join(root,name+".wav"),
    "-ar",String(rate),"-ac","1","-f","f32le","pipe:1"],{maxBuffer:12000000});
  sources[name]=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
}

function scene(name,seconds,boost){
  const mix=new Float32Array(frame(seconds));
  // Cue in picture seconds, then source in-point, duration, peak dB and speed.
  function cue(id,at,from,duration,db,speed=1,attack=.008,release=.029){
    const raw=sources[id],part=new Float32Array(frame(duration));
    let pos=frame(from),peak=0;
    for(let i=0;i<part.length;i++){
      const t=i/rate,j=Math.floor(pos),u=pos-j;
      const edge=Math.min(1,t/attack,(duration-t)/release);
      part[i]=(raw[j]*(1-u)+raw[j+1]*u)*edge;
      peak=Math.max(peak,Math.abs(part[i]));
      pos+=typeof speed==="function"?speed(t):speed;
    }
    if(!peak||frame(at)+part.length>mix.length)throw Error("Invalid "+name+" cue at "+at);
    const gain=10**(db/20)/peak;
    for(let i=0,j=frame(at);i<part.length;i++)mix[j+i]+=gain*part[i];
  }
  function save(){
    execFileSync("ffmpeg",["-v","error","-y","-f","f32le","-ar",String(rate),"-ac","1","-i","pipe:0",
      "-af","highpass=f=46,lowpass=f=14500,volume="+boost+"dB,alimiter=limit=.36:attack=2:release=60:level=0:latency=1","-c:a","libopus","-b:a","96k",
      join("public/sounds/cup",name+"-effects.opus")],{input:Buffer.from(mix.buffer)});
  }
  return {cue,prop:(...args)=>cue("market",...args),save};
}

{
  const {cue,prop,save}=scene("expression",20,8.5);
  // Crossfade the compressor underneath a continuous break room bed.
  for(const at of [0,4,8,12,16])prop(at,1.55,at===16?4:4.5,-40,1,at===0 ? .04 : .5,at===16 ? .08 : .5);
  cue("room",0,.2,11,-41,1,.12,1);
  cue("room",10,.6,10,-41,1,1,.05);
  cue("doors",4.19,.765,.89,-17,1.56);
  cue("rolling",4.72,1.31,.82,-18,1.31,.08,.16);
  // A single sip breaks the stare. Wayne tries again in the closing shot.
  prop(6.54,6.55,.53,-12,.91);
  prop(7.5,13.8,.34,-23,.82);
  cue("paper",8.15,.99,.57,-16,1.13);
  prop(8.17,17.7,1.38,-26,1.15,.17,.22);
  prop(8.64,36.75,.157,-19,.95);
  cue("rolling",9.03,1.18,.56,-26,.87,.16,.19);
  prop(10.84,17.71,1.15,-21,1.29,.12,.25);
  // The suspension copies the tilt 430 ms later, down to its pitch.
  for(const t of [12.6,13.03,13.76,14.19])prop(t,48.74,.44,t<13.7?-22:-30,t<13.7?1.1:1.2);
  prop(17.972,6.55,.53,-13,.91);
  cue("paper",18.03,2.16,.59,-17,1.18);
  prop(18.42,50.064,.24,-21,1.23);
  prop(19.42,8.432,.58,-12,.91);
  save();
}
{
  const {cue,prop,save}=scene("principle",20,5);
  prop(0,21.83,.61,-14,1.18);
  prop(.6,23.58,.87,-16,1.37);
  prop(1.2,17.69,2.38,-22,.9,.25,.26);
  prop(1.469,24.96,.34,-15,1.17);
  prop(3.26,10.4,.78,-18,1.37,.04,.08);
  cue("paper",3.72,1.33,.34,-19,1.14);
  cue("rolling",5.88,1.37,1.81,-21,1.33,.36,.46);
  prop(8.22,8.432,.52,-13,1.12);
  // Silence for Gary's unfinished list and the cut to Dennis.
  cue("rolling",17.03,1.43,.44,-23,1.21,.06,.1);
  prop(17.39,35.99,.37,-19,1.08);
  prop(17.526,15.1,.38,-19,1.22);
  save();
}
{
  const {cue,prop,save}=scene("award",12,4.5);
  cue("room",0,.24,12,-37,1,.04,.1);
  // Pitch the motor down on both passes of the blue beacon.
  prop(.06,43.3,1.71,-20,t=>1.84-.58*t,.61,.68);
  prop(2.2,48.73,.58,-19,1);
  // Four alternating strokes of the roller. The last wipe squeaks on Thursday.
  for(const [i,speed] of [1,.87,1.14,.94].entries()){
    const t=4+i*.92;
    // Ease the brush back while Gary singles out Thursday.
    const duck=i===0?2:6;
    prop(t,30.46+i*.69,.92,(i===1?-22:-19)-duck,speed,.16,.23);
    prop(t,17.81+i*.54,.9,-26-duck,speed*.8,.18,.16);
  }
  prop(7.615,33.967,.331,-14,1.09);
  prop(7.94,50.07,.26,-17,.95);
  cue("rolling",8.43,1.86,1.12,-15,1.37,.12,.19);
  prop(10.16,43.3,1.38,-20,t=>1.84-.68*t,.51,.68);
  save();
}
{
  const {cue,prop,save}=scene("road",13,1.5);
  prop(.015,22.67,1.018,-16,2.2,.07,.054);
  prop(1.013,24.89,.33,-15,1.4);
  cue("rolling",1.39,1.29,3.08,-22,1.05,.31,.2);
  cue("cart",2.53,6.086,.57,-16,1.38);
  prop(4.23,38.722,.57,-11,.82);
  prop(4.46,48.72,.67,-15,.8);
  // The can accelerates beneath the game’s scanner chirp. The count
  // flap lands at 7.81 and the can hits the tire at 8.04.
  cue("manifest",4.61,.225,3.434,-12,t=>.63+.51*t,.135,.05);
  prop(4.595,17.72,3.442,-25,t=>.29+.349*t,.4,.035);
  for(const t of [5.04,5.95,6.6,7.12,7.46])prop(t,37.013,.17,-24,.8+(t-5)*.13);
  prop(7.735,50.071,.29,-14,1.04);
  cue("cart",7.947,5.51,.58,-11,.96);
  prop(8,36.72,.47,-16,.84);
  cue("manifest",8.09,5.46,.391,-22,t=>1.33-2.42*t,.02,.15);
  cue("manifest",9.045,9.193,.171,-20,1.6);
  cue("manifest",9.158,9.17,.34,-14,1.06);
  prop(9.352,37.597,.21,-20,.96);
  prop(9.905,48.71,.55,-23,.94);
  // Shutter, catch, starter and diesel ignition.
  prop(11.28,23.01,.9,-13,2.09,.05,.03);
  prop(12.099,38.723,.477,-10,1.07);
  prop(12.237,24.938,.32,-13,1.34);
  prop(12.385,23.93,.265,-16,1.96,.025,.06);
  prop(12.405,41.19,.595,-9,t=>1.08+1.44*t,.07,.039);
  save();
}
