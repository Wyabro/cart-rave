import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";

const scenes=process.argv.length>2 ? process.argv.slice(2) : "opening expression principle award road travel refreshments gary refrigeration loss victory late zeroTolerance enhance binder motionSensor stakeout lockdown arrest codeBrown earlLoss earlVictory paperTrail".split(" ");
const results=[];
for(const cue of scenes){
  const dir=".diag-captures/cine-"+cue+"/pass-11/";
  const {frames,seconds}=JSON.parse(readFileSync(dir+"export.json"));
  for(const cut of ["full-mix","muted-gag","reduced-motion"]){
    const file=dir+cut+".mp4";
    const {streams:[v,a]}=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",file]));
    assert.equal(v.width,1280);assert.equal(v.height,720);
    assert.equal(v.avg_frame_rate,"24/1");assert.equal(+v.nb_frames,frames);
    assert(Math.abs(+v.duration-seconds)<.05);
    if(cut==="muted-gag")assert(!a);
    else { assert.equal(+a.sample_rate,48000);assert.equal(a.channels,2);assert(Math.abs(+v.duration-Number(a.duration))<.05); }
    const raw=execFileSync("ffmpeg",["-v","error","-xerror","-threads","3","-i",file,"-vf","scale=32:18:flags=area,format=gray","-f","rawvideo","pipe:1"],{maxBuffer:4000000});
    assert.equal(raw.length,frames*576);
    let dark=0,minimum=255;
    for(let i=0;i<raw.length;i+=576){
      const max=Math.max(...raw.subarray(i,i+576));minimum=Math.min(minimum,max);
      if(max<20)dark++;
    }
    let rms=null,peak=null;
    if(a){
      const pcm=execFileSync("ffmpeg",["-v","error","-xerror","-i",file,"-vn","-f","f32le","pipe:1"],{maxBuffer:40000000});
      const samples=new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4);
      let power=0;peak=0;
      for(const v of samples){power+=v*v;peak=Math.max(peak,Math.abs(v))}
      rms=10*Math.log10(power/samples.length);
      assert(Number.isFinite(rms)&&peak>0);
    }
    results.push({cue,cut,frames,seconds,dark,minimum,rms,peak});
    if(cut==="full-mix"){
      execFileSync("ffmpeg",["-v","error","-y","-threads","3","-i",file,"-vf","fps="+(6/seconds)+",scale=256:144,tile=3x2","-frames:v","1",dir+"review.jpg"]);
      console.log(cue,frames,minimum,dark,rms.toFixed(1),peak.toFixed(2));
    }
  }
  writeFileSync(".diag-captures/verified-cuts-11.json",JSON.stringify(results,null,2));
}
