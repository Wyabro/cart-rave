import {spawn} from "node:child_process";
import {once} from "node:events";
import {writeFile} from "node:fs/promises";
import assert from "node:assert/strict";

export async function exportCut(p,dir,seconds=20,rank=1){
  const audio=await p.evaluate(async ([seconds,rank])=>{
    const {Howler}=await import("/src/ui/cupSceneSound.js");
    const sound=await import("/src/ui/cupSceneSound.js");
    const {cupShots,cupLines}=await import("/src/ui/cupShots.js");
    await import("/src/ui/styles/tokens.css");
    await import("/src/ui/styles/cupScene.css");
    window.shots=scene==="manager"?(await import("/src/ui/managerShots.js")).managerBeats():scene==="lift"?cupShots("travel",{levelId:"rooftop",imitation:3}):cupShots(scene,{rank});
    window.lines=cupLines;
    const ctx=Howler.ctx=new OfflineAudioContext(1,48000*seconds,48000);
    Howler.masterGain=ctx.createGain();Howler.masterGain.connect(ctx.destination);
    window.clock=0;
    await sound.prepareCupVoices(shots,new AbortController().signal);
    const mix=sound.createCupSceneSound();
    for(const shot of shots){
      mix.cue(shot.id,0,shot);
      if(shot.line){
        if(!shot.voice)throw Error("Missing "+shot.line);
        window.clock+=shot.at;mix.voice(shot.voice);window.clock-=shot.at;
      }
      window.clock+=shot.duration;
    }
    if(Math.abs(window.clock-seconds)>.00001)throw Error("Review longer takes");
    const samples=new Uint8Array((await ctx.startRendering()).getChannelData(0).buffer);
    let s="";
    for(let i=0;i<samples.length;i+=8192)s+=String.fromCharCode(...samples.subarray(i,i+8192));
    const root=document.createElement("div");
    root.id="cr-cup-scene";root.dataset.scene=scene;
    root.style.cssText="position:fixed;inset:0;background:transparent";
    root.innerHTML='<p class="cs-words"><b></b><span></span></p>';
    document.body.append(root);
    canvas.style.visibility="hidden";
    window.captions={};
    return btoa(s);
  },[seconds,rank]);
  await writeFile(dir+(rank===2?"second.f32":"mix.f32"),Buffer.from(audio,"base64"));
  for(const id of await p.evaluate(()=>shots.filter(s=>s.line).map(s=>s.line))){
    await p.evaluate(async id=>{
      document.querySelector("b").textContent=id.split("_")[scene==="lift"||id.startsWith("GARY_")?0:1];
      document.querySelector("span").textContent=lines[id];
      await document.fonts.ready;
    },id);
    const png=await p.locator(".cs-words").screenshot({omitBackground:true});
    await p.evaluate(async ([id,url])=>{
      const img=new Image();img.src=url;await img.decode();captions[id]=img;
    },[id,"data:image/png;base64,"+png.toString("base64")]);
  }
  if(await p.evaluate(()=>scene==="lift"||scene==="gary")){
    await p.evaluate(async()=>{
      const title=document.createElement("div");
      document.querySelector(".cs-words").replaceWith(title);
      title.className="cs-title";title.textContent=scene==="gary"?shots.at(-1).title:"NIGHT SHIFT";title.style.color="white";
      await document.fonts.ready;
    });
    const png=await p.locator(".cs-title").screenshot({omitBackground:true});
    await p.evaluate(async url=>{
      const img=new Image();img.src=url;await img.decode();captions.roof=img;
    },"data:image/png;base64,"+png.toString("base64"));
  }
  if(await p.evaluate(()=>scene==="manager")){
    await p.evaluate(async()=>{
      const root=document.querySelector("#cr-cup-scene");
      root.dataset.shot="manager";
      const title=document.createElement("div");
      root.replaceChildren(title);title.className="cs-title";
      title.textContent=shots.find(s=>s.id==="manager").title;
      title.style.color="white";await document.fonts.ready;
    });
    const png=await p.locator(".cs-title").screenshot({omitBackground:true});
    await p.evaluate(async url=>{
      const img=new Image();img.src=url;await img.decode();captions.retry=img;
    },"data:image/png;base64,"+png.toString("base64"));
  }
  await p.evaluate(()=>{
    document.querySelector("#cr-cup-scene").remove();
    canvas.style.visibility="visible";
    const out=document.createElement("canvas");out.width=1280;out.height=720;
    const ctx=out.getContext("2d");
    window.capture=(t,muted,standard)=>{
      const shot=shots.findLast(b=>b.startSec<=t);
      if(standard)stage.renderAt(t,false);else stage.render(shot,t-shot.startSec);
      ctx.drawImage(canvas,0,0);
      if(shot.id==="rooftop_title"||shot.id==="tuesday")ctx.drawImage(captions.roof,64,641-captions.roof.height);
      if(shot.id==="manager"&&captions.retry&&!muted)ctx.drawImage(captions.retry,64,22);
      const img=captions[shot.line];
      if(img&&!muted&&t>=shot.startSec+shot.at)ctx.drawImage(img,(1280-img.width)/2,697-img.height);
      return out.toDataURL("image/jpeg",.97).split(",")[1];
    };
  });
  const late=await p.evaluate(()=>scene==="late");
  for(const name of late?["full-mix","standard","muted-gag","reduced-motion"]:rank===2?["second-place"]:["full-mix","muted-gag","reduced-motion"]){
    const muted=name==="muted-gag";
    if(name==="reduced-motion")await p.evaluate(async()=>{
      stage.dispose();
      window.stage=makeStage(canvas,{reducedMotion:true,steady:true,flashes:false,...(scene==="gary"?{imitation:5}:scene==="refreshments"?{imitation:4}:scene==="lift"?{imitation:3}:scene==="road"?{imitation:1}:{})});
      await stage.ready;
    });
    const enc=spawn("ffmpeg",["-loglevel","error","-y","-f","image2pipe","-framerate","30","-i","-",
      ...muted?["-an"]:["-f","f32le","-ar","48000","-ac","1","-i",dir+(rank===2?"second.f32":"mix.f32"),"-c:a","aac","-b:a","160k","-af","volume=4dB"],
      "-c:v","libx264","-crf","15","-preset","veryfast","-pix_fmt","yuv420p","-movflags","+faststart",dir+name+".mp4"],{stdio:["pipe","inherit","inherit"]});
    const done=once(enc,"close");
    for(let i=0;i<seconds*30;i++){
      const data=await p.evaluate(([t,m,b])=>capture(t,m,b),[i/30,muted,name==="standard"]);
      if(!enc.stdin.write(Buffer.from(data,"base64")))await once(enc.stdin,"drain");
    }
    enc.stdin.end();assert.equal((await done)[0],0);console.log(name);
  }
}
