// Export the live stage one frame at a time. Only the 4:3 inserts are video.
import {spawn,execFileSync} from "node:child_process";
import {once} from "node:events";
import {mkdir,writeFile} from "node:fs/promises";
import {build,preview} from "vite";
import {chromium} from "playwright";
import assert from "node:assert/strict";
const dir=".diag-captures/cine-ch1-s1-another-day-at-work/revision-4/pass-08/";
await mkdir(dir,{recursive:true});
const config={outDir:".diag-captures/opening-export"};
if(!process.argv.includes("--encode-only")){
await build({build:config,logLevel:"error",plugins:[{name:"offline-opening",enforce:"pre",transform(code,id){
  if(id.endsWith("/src/ui/cupSceneSound.js"))return code.replaceAll("ctx.currentTime","window.clock").replaceAll('ctx.state !== "running"','false');
  if(id.endsWith("/src/main.js"))return `
    import "./ui/styles/tokens.css";
    import "./ui/styles/cupScene.css";
    import {Howler} from "howler";
    import {createOpeningStage} from "./levels/cupOpening.js";
    import {cupShots,cupLines} from "./ui/cupShots.js";
    import {prepareCupVoices,createCupSceneSound} from "./ui/cupSceneSound.js";
    Object.assign(window,{Howler,createOpeningStage,cupShots,cupLines,prepareCupVoices,createCupSceneSound});
    document.body.innerHTML='<div id="cr-cup-scene" data-scene="opening" style="position:fixed;inset:0"><canvas></canvas><p class="cs-words"><b>NARRATOR</b><span></span></p><button>Skip <small>Esc / A</small> ▶▶</button></div>';`;
}}]});
const server=await preview({build:config,preview:{host:"127.0.0.1",port:5490}});
const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});
try{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  p.on("pageerror",e=>console.error(e));
  await p.goto(server.resolvedUrls.local[0],{waitUntil:"load"});
  const audio=await p.evaluate(async()=>{
    localStorage.cartRaveUsername="Wyatt";
    window.shots=cupShots("opening",{});
    const ctx=Howler.ctx=new OfflineAudioContext(1,48000*75,48000);
    Howler.masterGain=ctx.createGain();Howler.masterGain.connect(ctx.destination);
    window.clock=0;
    await prepareCupVoices(shots,new AbortController().signal);
    const mix=createCupSceneSound();
    for(const shot of shots){
      mix.cue(shot.id,0,shot);
      if(!shot.foley || (shot.id==="confirmed" && (!shot.hall || !shot.score))) throw Error("Missing audio for "+shot.id);
      if(shot.line){
        if(!shot.voice||!shot.score)throw Error("Missing "+shot.line);
        mix.voice(shot.voice);
      }
      window.clock+=shot.duration;
    }
    if(Math.abs(window.clock-75)>.001)throw Error("Review the longer voice holds before exporting");
    const samples=new Uint8Array((await ctx.startRendering()).getChannelData(0).buffer);
    let s="";
    for(let i=0;i<samples.length;i+=8192)s+=String.fromCharCode(...samples.subarray(i,i+8192));
    return btoa(s);
  });
  await writeFile(dir+"mix.f32",Buffer.from(audio,"base64"));
  for(const reduced of [false,true]){
    const label=reduced?"reduced":"standard";
    await p.evaluate(async reduced=>{
      const canvas=document.querySelector("canvas");
      window.view=createOpeningStage(canvas,{steady:reduced,reducedMotion:reduced,flashes:!reduced,
        lines:shots.filter(s=>s.line).map(s=>cupLines[s.line])});
      await view.ready;
    },reduced);
    if(!reduced){
      for(const id of ["family","transfer","offer"]){
        await p.evaluate(id=>{
          const shot=shots.find(s=>s.id===id);
          document.querySelector(".cs-words span").textContent=cupLines[shot.line];
          view.render(shot,0);
        },id);
        await p.evaluate(()=>document.querySelector("canvas").style.visibility="hidden");
        await p.screenshot({path:dir+id+".png",omitBackground:true,clip:{x:0,y:626,width:1280,height:94}});
        await p.evaluate(()=>document.querySelector("canvas").style.visibility="");
      }
    }
    await p.evaluate(()=>view.render(shots[0],0));
    const proc=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","24","-i","-","-an","-c:v","libx264","-crf","13","-preset","veryfast","-pix_fmt","yuv420p",dir+label+"-room.mp4"],{stdio:["pipe","inherit","inherit"]});
    const done=once(proc,"close");
    try{
      for(let i=0;i<1800;i++){
        const t=i/24;

        if(i%120===0)console.log(label,t);
        const data=await p.evaluate(async t=>{
          const shot=shots.findLast(s=>s.startSec<=t);
          const video=document.querySelector("video");
          if(shot.tape!=null&&video.hasAttribute("src")){
            await new Promise((resolve,reject)=>{
              video.onseeked=resolve;video.onerror=reject;
              video.currentTime=shot.tape+t-shot.startSec+.001;
            });
          }
          view.render(shot,t-shot.startSec,0,true);
          return document.querySelector("canvas").toDataURL("image/jpeg",.98);
        },t);
        if(!proc.stdin.write(Buffer.from(data.split(",")[1],"base64")))await once(proc.stdin,"drain");
      }
    }finally{proc.stdin.end();}
    assert.equal((await done)[0],0);
    await p.evaluate(()=>{
      view.dispose();
      document.querySelector("canvas").replaceWith(document.createElement("canvas"));
    });
  }
}finally{await browser.close();await server.close()}

}

function encode(args){
  execFileSync("ffmpeg",["-y","-v","error",...args],{stdio:"inherit"});
}
for(const name of ["full-mix","muted-gag","reduced-motion"]){
  const reduced=name==="reduced-motion",mute=name==="muted-gag";
  const filter=["[0:v]setsar=1[cut]"];
  if(!mute){
    filter.push("[cut][1:v]overlay=0:626:enable='gte(t,18)*lt(t,25)'[l1]",
      "[l1][2:v]overlay=0:626:enable='gte(t,25)*lt(t,31)'[l2]",
      "[l2][3:v]overlay=0:626:enable='gte(t,55)*lt(t,62)'[sub]");
  }
  encode(["-i",dir+(reduced?"reduced":"standard")+"-room.mp4",
    ...(mute?[]:[...["family","transfer","offer"].flatMap(n=>["-i",dir+n+".png"]),
      "-f","f32le","-ar","48000","-ac","1","-i",dir+"mix.f32"]),
    "-filter_complex",filter.join(";"),"-map",mute?"[cut]":"[sub]",
    ...(mute?["-an"]:["-map","4:a","-af","volume=4dB,alimiter=limit=0.90:level=disabled:latency=1","-c:a","aac","-b:a","160k"]),
    "-r","24","-c:v","libx264","-preset","veryfast","-crf","16","-pix_fmt","yuv420p","-movflags","+faststart",dir+name+".mp4"]);
  console.log(name);
}
