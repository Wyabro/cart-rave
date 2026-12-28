import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
const server=await createServer({configFile:false,cacheDir:".diag-captures/equipment/cache",server:{host:"127.0.0.1",watch:null,hmr:false}});
await server.listen();
const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--use-angle=d3d11"]});
const dir=".diag-captures/equipment/";
await mkdir(dir,{recursive:true});
try{
  const page=await browser.newPage();
  page.on("pageerror",e=>console.error(e));
  await page.route("**/view.html",r=>r.fulfill({contentType:"text/html",body:"<!doctype html><body></body>"}));
  await page.goto(server.resolvedUrls.local[0]+"view.html");
  for(const pass of [4,1,2,3]){
    const frames=await page.evaluate(async pass=>{
      const {createOpeningStage}=await import("/src/levels/cupOpening.js");
      const {cupShots}=await import("/src/ui/cupShots.js");
      const shots=cupShots("opening",{});
      const canvas=document.createElement("canvas");
      canvas.style="width:1280px;height:720px";document.body.append(canvas);
      const stage=createOpeningStage(canvas,{equipmentPass:pass,flashes:true});
      try{
        await stage.ready;
        const v=document.querySelector("video");
        const out=[];
        for(const t of (pass===4?[20,40,43.6,53,14.2,15.2,31.7,35.3,51.9,58.9,72.4,47,53]:[20,40,43.6,53])){
          const shot=shots.findLast(s=>s.startSec<=t),dt=t-shot.startSec;
          if(shot.tape!=null)await new Promise((resolve,reject)=>{
            v.onseeked=resolve;v.onerror=reject;v.currentTime=shot.tape+dt;
          });
          stage.render(shot,dt,0,true);
          out.push([t,canvas.toDataURL("image/jpeg",.96).split(",")[1]]);
        }
        if(pass===4){
          const at=(id,dt)=>stage.render(shots.find(s=>s.id===id),dt);
          const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
          const moving=async id=>{
            const start=performance.now();
            for(let i=0;i<120;i++){
              const elapsed=(performance.now()-start)/1000;
              at(id,elapsed);
              if(elapsed>.45&&!v.paused&&!v.seeking&&v.readyState>=2){
                if(!v.hidden||Math.abs(v.currentTime-shots.find(s=>s.id===id).tape-elapsed)>.25)
                  throw Error("Decoder not synchronized in "+id);
                return;
              }
              await wait(20);
            }
            throw Error("No playback in "+id);
          };
          await moving("family");
          at("review",.2);
          if(!v.paused)throw Error("Tape ran during printing");
          await moving("offer");
          stage.pause(true);
          if(!v.paused)throw Error("Hidden tape ran");
        }
        return out;
      }finally{stage.dispose();canvas.remove()}
    },pass);
    if(await page.locator("video").count())throw Error("Decoder leak");
    const tiles=[];
    for(const [i,[t,buf]] of frames.entries()){
      const data=Buffer.from(buf,"base64");
      await writeFile(dir+pass+"-"+t+".jpg",data);
      tiles.push({input:await sharp(data).resize(480,270).toBuffer(),left:480*(i%2),top:270*Math.floor(i/2)});
    }
    await sharp({create:{width:960,height:270*Math.ceil(frames.length/2),channels:3,background:"black"}}).composite(tiles).jpeg().toFile(dir+"pass-"+pass+".jpg");
    console.log(pass,frames.length,pass===4?frames[3][1]===frames.at(-1)[1]:"");
  }
}finally{await browser.close();await server.close()}
