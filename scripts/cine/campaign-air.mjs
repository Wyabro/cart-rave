// node scripts/cine/campaign-air.mjs
// Render the room resonances offline. Keep the effects and dialogue as separate
// production tracks so a hold or replay seeks to the correct picture mark.
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const dir = fileURLToPath(new URL("../../public/sounds/",import.meta.url));
const rate=48000, tau=2*Math.PI;
const samples=execFileSync("ffmpeg",["-v","error","-i",dir+"ambience/rooftop_bed.opus",
  "-af","highpass=f=70,lowpass=f=3800","-ac","2","-ar",String(rate),"-f","f32le","-"],
  {maxBuffer:128*1024*1024});
const wind=new Float32Array(samples.buffer,samples.byteOffset,samples.length/4);
const rms=Math.sqrt(wind.reduce((sum,x)=>sum+x*x,0)/wind.length);
function smooth(x){
  const v=Math.min(1,Math.max(0,x));
  return v*v*(3-2*v);
}

function render(name,seconds,space){
  if(process.argv[2] && process.argv[2]!==name)return;
  const pcm=new Float32Array(Math.round(seconds*rate)*2);
  // Three broad bands of motor noise. The upper bands drift independently
  // between the walls while the compressor stays anchored in the middle.
  const sides=[0,1].map(()=>({lo:0,mid:0,hi:0}));
  let seed=77883;
  const tail=space.endsWith("release");
  for(let i=0;i<pcm.length/2;i++){
    const t=i/rate;
    const cold=space==="lift"?smooth((t-19)/6):Number(space==="roof"||space==="alarm"||space==="roof-release");
    const swell=.77+.16*Math.sin(t*.83)+.07*Math.sin(t*2.16);
    const motor=tau*59.94*t+.42*Math.sin(t*.97);
    const fan=tau*47.82*t+.89*Math.sin(.6*t);
    const shaft=space==="lift"?smooth(t/4)*smooth((24.9-t)/1.9):0;
    const load=space==="alarm" ? 1 : space==="freezer" ? .68 : shaft;
    const pressure=(.014+.014*cold+.028*load)*Math.sin(tau*43.65*t+.36*Math.sin(t));
    const env=smooth(t/.095)*smooth((seconds-t)/(tail?4.2:.24));
    for(const c of [0,1]){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const noise=seed/2147483648-1;
      const s=sides[c];
      s.lo+=.009*(noise-s.lo);
      s.mid+=.041*(noise-s.mid);
      s.hi+=.124*(noise-s.hi);
      const warm=.019*Math.sin(motor)+.01*Math.sin(2*motor+.23*c)
        +.008*Math.sin(3*motor+.66*c)+.007*Math.sin(motor*1.51+.46*c)
        +.078*(s.mid-s.lo)+.029*(s.hi-s.mid);
      const roof=.016*Math.sin(fan)+.012*Math.sin(motor+.33*c)
        +.026*wind[(2*i+c+rate*4)%wind.length]/rms;
      pcm[i*2+c]=env*(pressure+swell*(warm*(1-cold)+roof*cold)
        +load*(.009*Math.sin(fan*2.03+c*.35)+.104*s.lo));
    }
  }
  execFileSync("ffmpeg",["-v","error","-y","-f","f32le","-ar",String(rate),"-ac","2",
    "-i","-","-c:a","libopus","-b:a","112k",dir+"cup/"+name+".opus"],{input:Buffer.from(pcm.buffer)});
}
render("PP-room",38,"room");
render("PP-cooling",38,"freezer");
render("PP-lift",27.6,"lift");
render("UB02-roof",34,"roof");
render("UB02-pressure",24,"alarm");
render("PP-release",5,"release");
render("UB-release",6,"roof-release");
