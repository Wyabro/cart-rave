// node scripts/cine/finish-export.mjs all  (or list individual cue IDs)
// Render only inside a disposable Chrome profile. A local Vite transform gives
// the live mix a seekable clock without touching the production scheduler.
import {createServer} from "vite";
import {chromium} from "playwright";
import {mkdir,writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";

const cues="opening expression principle award road travel refreshments gary refrigeration loss victory late zeroTolerance enhance binder motionSensor stakeout lockdown arrest codeBrown earlLoss earlVictory paperTrail".split(" ");
const variants={
  garyAgain:{cue:"gary",retry:true},arrestAgain:{cue:"arrest",retry:true},
  dock:{cue:"travel",levelId:"classicRecord"},nightTravel:{cue:"travel",chapter:2},
};
const args=process.argv.slice(2);
const scenes=args[0]==="all"?cues:args;
assert(scenes.length&&scenes.every(s=>cues.includes(s)||Object.hasOwn(variants,s)),"Expected all or scene IDs: "+cues.join(" "));
const fps=24;
const server=await createServer({configFile:false,logLevel:"error",server:{host:"127.0.0.1",watch:null,hmr:false},
  cacheDir:".diag-captures/finish-vite-"+scenes[0],plugins:[{name:"finish-clock",enforce:"pre",transform(code,id){
    if(id.endsWith("/src/ui/cupSceneSound.js")||id.endsWith("/src/ui/cupFoley.js")){
      return code.replaceAll("ctx.currentTime","window.clock").replaceAll('ctx.state !== "running"','false')
        +(id.endsWith("cupSceneSound.js")?"\nexport { Howler };":"");
    }
  }}]});
await server.listen();
const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist","--use-angle=d3d11"]});
try{
  for(const label of scenes){
    const {cue:scene=label,...variant}=variants[label]??{};
    const dir=".diag-captures/cine-"+label+(process.env.THREAT_REVIEW==="10"?"/pass-10/":process.env.THREAT_REVIEW?"/pass-09/":"/pass-11/");
    await mkdir(dir,{recursive:true});
    const p=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("console",m=>{if(m.text().startsWith("[Shift Cups]"))errors.push(m.text())});
    await p.route("**/finish.html",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><link rel="stylesheet" href="/fonts/fonts.css"><body></body>'}));
    await p.goto(server.resolvedUrls.local[0]+"finish.html");
    console.time(scene);
    try{
      const info=await p.evaluate(async({scene,fps,variant})=>{
        localStorage.cartRaveUsername="Wyatt";
        await import("/src/ui/styles/tokens.css");
        await import("/src/ui/styles/cupScene.css");
        const {Howler,prepareCupVoices,createCupSceneSound}=await import("/src/ui/cupSceneSound.js");
        const {cupShots,cupLines}=await import("/src/ui/cupShots.js");
        const {createCupSceneView}=await import("/src/ui/cupSceneView.js");
        const options={levelId:"rooftop",imitation:({road:1,travel:3,refreshments:4}[scene]??5),losses:1,rank:1,phase:["refrigeration","codeBrown"].includes(scene)?3:1,flashes:true,...variant};
        const shots=cupShots(scene,options);
        Howler.ctx=new OfflineAudioContext(2,48000,48000);
        await prepareCupVoices(shots,new AbortController().signal);
        let seconds=0;
        const starts=shots.map(s=>{
          if(s.line&&(!s.voice||!cupLines[s.line]))throw Error("Missing line "+s.line);
          const start=seconds;seconds+=s.duration;return start;
        });
        const frames=Math.ceil(seconds*fps-1e-6);
        const ctx=Howler.ctx=new OfflineAudioContext(2,frames*48000/fps,48000);
        Howler.masterGain=ctx.createGain();Howler.masterGain.connect(ctx.destination);
        window.clock=0;
        const sound=createCupSceneSound();
        shots.forEach((s,i)=>{
          window.clock=starts[i];sound.cue(s.id,0,s);
          if(s.voice){window.clock+=s.at;sound.voice(s.voice)}
        });
        const buffer=await ctx.startRendering();
        const pcm=new Float32Array(buffer.length*2);
        let peak=0;
        for(let c=0;c<2;c++){
          const samples=buffer.getChannelData(c);
          for(let i=0;i<samples.length;i++){
            const value=samples[i];pcm[i*2+c]=value;peak=Math.max(peak,Math.abs(value));
          }
        }
        if(!Number.isFinite(peak)||!peak)throw Error("Invalid audio");
        const root=document.createElement("div");
        root.id="cr-cup-scene";root.dataset.scene=scene;
        root.style.cssText="position:fixed;inset:0;background:transparent";
        root.innerHTML='<canvas></canvas><div class="cs-title"></div><p class="cs-words"><b></b><span></span></p><button>Skip <small>Esc / A</small> ▶▶</button>';
        document.body.append(root);
        const q=s=>root.querySelector(s);
        const canvas=q("canvas");
        canvas.style.visibility="hidden";
        q("button").style.visibility="hidden";
        const lines=shots.filter(s=>s.tape!=null&&s.line).map(s=>cupLines[s.line]);
        const make=(canvas,reduced)=>createCupSceneView(canvas,scene,{...options,lines,reducedMotion:reduced,steady:reduced,flashes:!reduced});
        const view=make(canvas,false);
        const overlays={};
        const output={audio:new Uint8Array(pcm.buffer)};
        Object.assign(window,{root,q,canvas,view,make,shots,starts,frames,fps,overlays,output,lines:cupLines,
          read:(name,start)=>btoa(Array.from({length:Math.ceil(Math.min(524288,output[name].length-start)/8192)},(_,i)=>{
            const k=start+i*8192;return String.fromCharCode(...output[name].subarray(k,k+8192))
          }).join(""))});
        await view.ready;
        return {scene,seconds,frames,fps,peak,bytes:pcm.byteLength,shots:shots.map((s,i)=>({id:s.id,start:starts[i],line:s.line,title:s.title}))};
      },{scene,fps,variant});
      const save=async(key,file,size)=>{
        const chunks=[];
        for(let i=0;i<size;i+=524288)chunks.push(Buffer.from(await p.evaluate(([k,start])=>window.read(k,start),[key,i]),"base64"));
        await writeFile(dir+file,Buffer.concat(chunks));
      };
      await save("audio","mix.f32",info.bytes);
      for(const [index,s] of info.shots.entries()){
        for(const field of ["line","title"]){
          if(!s[field])continue;
          const {clip,key}=await p.evaluate(async([index,field])=>{
            const {shots,root,q,lines}=window;
            const s=shots[index];
            root.dataset.shot=s.id;
            q(".cs-title").textContent=field==="title"?s.title:"";
            q("span").textContent=field==="line"?lines[s.line]:"";
            const name=s.line?.split("_")[/^(PP|UB|BR_)/.test(s.line)?1:0];
            q("b").textContent=name==="VHS"?"NARRATOR":name||"";
            const target=q(field==="title"?".cs-title":"p");
            target.getBoundingClientRect();await document.fonts.ready;
            const r=target.getBoundingClientRect();
            const x=Math.floor(r.left),y=Math.floor(r.top);
            if(x<0||y<0||r.right>1280||r.bottom>720||r.width===0)throw Error("Caption out of bounds "+s.id);
            return {clip:{x,y,width:Math.ceil(r.right)-x,height:Math.ceil(r.bottom)-y},key:index+field};
          },[index,field]);
          const image=await p.screenshot({clip,omitBackground:true});
          await p.evaluate(async({key,clip,data})=>{
            const img=new Image();img.src="data:image/png;base64,"+data;await img.decode();
            window.overlays[key]={img,...clip};
          },{key,clip,data:image.toString("base64")});
        }
      }
      for(const reduced of [false,true]){
        const sizes=await p.evaluate(async reduced=>{
          const {q,shots,starts,frames,fps,overlays,output}=window;
          if(reduced){
            window.view.dispose();
            const next=document.createElement("canvas");
            window.canvas.replaceWith(next);window.canvas=next;
            window.view=window.make(next,true);await window.view.ready;
          }
          const {view,canvas}=window;
          const dest=Object.assign(document.createElement("canvas"),{width:1280,height:720});
          const g=dest.getContext("2d",{alpha:false});
          const rect=canvas.getBoundingClientRect();
          const encoders={},sizes={};
          let error;
          for(const name of reduced?["reduced-motion"]:["muted-gag","full-mix"]){
            const chunks=[];
            const encoder=new VideoEncoder({error:e=>{error=e},output:chunk=>{
              const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);chunks.push(data);
            }});
            encoder.configure({codec:"avc1.42001f",width:1280,height:720,framerate:fps,bitrate:10000000,avc:{format:"annexb"},latencyMode:"quality"});
            encoders[name]={encoder,chunks};
          }
          const overlay=key=>{
            const o=overlays[key];if(o)g.drawImage(o.img,o.x,o.y);
          };
          const tape=q("video");
          if(tape&&!reduced){
            if(!tape.readyState)await new Promise((resolve,reject)=>{tape.onloadeddata=resolve;tape.onerror=reject});
            tape.play=async()=>{};
          }
          for(let i=0;i<frames;i++){
            const t=i/fps,index=starts.findLastIndex(start=>start<=t+1e-7),shot=shots[index],elapsed=Math.max(0,t-starts[index]);
            if(shot.tape!=null&&!reduced){
              await new Promise((resolve,reject)=>{
                tape.onseeked=resolve;tape.onerror=reject;
                tape.currentTime=shot.tape+Math.min(elapsed+.001,shot.pictureDuration-1/fps);
              });
            }
            view.render(shot,elapsed,1/fps,true);
            g.fillStyle="#08090c";g.fillRect(0,0,1280,720);
            g.drawImage(canvas,rect.x,rect.y,rect.width,rect.height);
            overlay(index+"title");
            for(const [name,{encoder}] of Object.entries(encoders)){
              if(name!=="muted-gag"&&elapsed>=shot.at)overlay(index+"line");
              if(error)throw error;
              if(encoder.encodeQueueSize>=8)await new Promise(resolve=>encoder.ondequeue=resolve);
              const frame=new VideoFrame(dest,{timestamp:Math.round(i*1e6/fps)});
              encoder.encode(frame,{keyFrame:i%48===0});frame.close();
            }
          }
          for(const [name,{encoder,chunks}] of Object.entries(encoders)){
            await encoder.flush();encoder.close();
            if(chunks.length!==frames)throw Error("Missing frames");
            output[name]=new Uint8Array(await new Blob(chunks).arrayBuffer());
            sizes[name]=output[name].length;
          }
          if(reduced)view.dispose();
          return sizes;
        },reduced);
        for(const [name,size] of Object.entries(sizes)){
          await save(name,name+".h264",size);
          const audio=name!=="muted-gag";
          const path=dir+name+".mp4";
          execFileSync("ffmpeg",["-y","-v","error","-r",String(fps),"-i",dir+name+".h264",
            ...(audio?["-f","f32le","-ar","48000","-ac","2","-i",dir+"mix.f32","-af","volume="+Math.min(1,.87/info.peak),"-c:a","aac","-b:a","192k"]:["-an"]),
            "-c:v","copy","-movflags","+faststart",path]);
          const {streams}=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",path]));
          assert.equal(Number(streams[0].nb_frames),info.frames);
          assert.equal(streams.length,audio?2:1);
          assert(Math.abs(Number(streams[0].duration)-info.frames/fps)<.05);
        }
      }
      assert.deepEqual(errors,[]);
      await writeFile(dir+"export.json",JSON.stringify(info,null,2));
      console.timeEnd(scene);
    }finally{await p.close()}
  }
}finally{await browser.close();await server.close()}
