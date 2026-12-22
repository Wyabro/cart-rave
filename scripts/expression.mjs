import {createServer} from "vite";
import {chromium} from "playwright";
import {mkdir,writeFile} from "node:fs/promises";
import {execFileSync,spawn} from "node:child_process";
import {once} from "node:events";
import assert from "node:assert/strict";
const pass=Number(process.argv[2]||1);
const principle=process.argv.includes("--principle");
const award=process.argv.includes("--award");
const late=process.argv.includes("--late");
const manager=process.argv.includes("--manager");
const dennis=process.argv.includes("--dennis");
const snacks=process.argv.includes("--refreshments");
const lift=process.argv.includes("--lift");
const road=process.argv.includes("--road");
const seconds=late?10:manager?37.35:dennis?24:snacks?12:lift?27.6:road?13:award?12:20;
const scene=late?"late":manager?"manager":dennis?"gary":snacks?"refreshments":lift?"lift":road?"road":award?"award":principle?"principle":"expression";
const dir=".diag-captures/cine-"+(late?"ch1-s10-one-minute-late":manager?"ch1-s9-acting-manager":dennis?"ch1-s8-wheres-dennis/revision-2":snacks?"ch1-s7-staff-refreshments/revision-2":lift?"ch1-s6-freight-elevator/revision-2":road?"ch1-s5-on-the-road/revision-2":award?"ch1-s4-employee-of-the-month/revision-2":principle?"ch1-s3-the-third-principle/revision-4":"ch1-s2-personal-expression/revision-4")+"/pass-0"+pass+"/";
const time=process.argv.slice(3).find(a=>a!=="--bench"&&a!=="--late"&&a!=="--manager"&&a!=="--principle"&&a!=="--award"&&a!=="--road"&&a!=="--lift"&&a!=="--refreshments"&&a!=="--dennis");
await mkdir(dir,{recursive:true});
const server=await createServer({configFile:false,plugins:[{name:"offline-audio",enforce:"pre",transform(code,id){if(pass===8&&id.endsWith("/src/ui/cupSceneSound.js"))return code.replaceAll("ctx.currentTime","window.clock").replaceAll('ctx.state !== "running"',"false")+"\nexport {Howler};";}}],cacheDir:".diag-captures/expression-cache",optimizeDeps:{noDiscovery:true,include:["three","gsap","howler","zustand/vanilla"]},appType:"custom",server:{watch:null,host:"127.0.0.1",port:15461,strictPort:false},logLevel:"error"});
server.middlewares.use("/expression-check",(_,res)=>{res.setHeader("Content-Type","text/html");res.end('<style>body{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas>')});
await server.listen();
let browser;try{browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});

 const p=await browser.newPage({viewport:{width:1280,height:720}});
 p.on("console",msg=>{if(msg.type()==="error")console.log(msg.text())});
 p.on("pageerror",e=>console.error(e));
 await p.goto(server.resolvedUrls.local[0]+"expression-check");
 await p.evaluate(async ([pass,scene])=>{
   window.scene=scene;
   window.makeStage=scene==="late"?(await import("/src/levels/late.js")).createLate:scene==="manager"?(await import("/src/levels/manager.js")).createManager:scene==="gary"?(await import("/src/levels/dennis.js")).createDennis:scene==="refreshments"?(await import("/src/levels/refreshments.js")).createRefreshments:scene==="lift"?(await import("/src/levels/liftStage.js")).createLift:scene==="road"?(await import("/src/levels/roadBay.js")).createRoad:scene==="award"?(await import("/src/levels/awardBay.js")).createAward:scene==="principle"?(await import("/src/levels/principle.js")).createPrinciple:(await import("/src/levels/expression.js")).createExpression;
   localStorage.cartRaveUsername="Wyatt";window.canvas=document.querySelector("canvas");
   window.stage=makeStage(canvas,scene==="gary"?{imitation:5}:scene==="refreshments"?{imitation:4}:scene==="lift"?{imitation:3}:scene==="road"?{imitation:1}:{},pass);
   await stage.ready;
 },[pass,scene]);
 const frame=t=>p.evaluate(t=>{const s=stage.renderAt(t);return [s,canvas.toDataURL().split(",")[1]]},t);
 const times=time?[Number(time)]:late?[.88,2.97,5.53,7.34,8.86,9.87]:manager?[1.2,11.55,24.37,29.86,34.71,36.97]:dennis?[2.1,4.92,5.63,6.42,7.54,20.18]:snacks?[2.2,4.51,5.54,6.05,6.72,7.23]:lift?[19.64,20.66,21.08,21.79,25.2,26.8]:road?[1.12,2.35,6.65,8.04,8.43,12.72]:award?[.6,2.8,4.42,6.4,7.22,11.96]:principle?[1.7,12,16,17.3,18.15,19.4]:[2.5,4.9,6.5,9.75,13.5,19.75];
 const frames=[];
 for(const t of times){
   const [s,png]=await frame(t);
   frames.push([s,png]);
   await writeFile(dir+t+".png",Buffer.from(png,"base64"));
 }
 for(let i=times.length-1;i>=0;i--){
   const [s,png]=await frame(times[i]);
   assert.deepEqual(s,frames[i][0]);
   if(png!==frames[i][1])await writeFile(dir+times[i]+"-reverse.png",Buffer.from(png,"base64"));
   assert.ok(png===frames[i][1],"reverse "+times[i]);
 }
 await writeFile(dir+"settings.json",JSON.stringify(frames.map(f=>f[0]),null,2));
 if(times.length===6)execFileSync("ffmpeg",["-loglevel","error","-y",...times.flatMap(t=>["-i",dir+t+".png"]),"-filter_complex",times.map((_,i)=>"["+i+":v]scale=400:225[v"+i+"]").join(";")+";[v0][v1][v2][v3][v4][v5]xstack=inputs=6:layout=0_0|400_0|0_225|400_225|0_450|400_450",dir+"sheet.png"]);
 if(pass===6&&!time){
   const check=async()=>p.evaluate(()=>{
     const data=[];
     for(let i=0;i<=(scene==="late"?300:scene==="manager"?1121:scene==="gary"?720:scene==="lift"?828:scene==="road"?390:scene==="award"||scene==="refreshments"?360:600);i++){
       const {t,camera,clearance}=stage.renderAt(i/30);
       data.push({t,camera,clearance});
     }
     return data;
   });
   const normal=await check();
   await writeFile(dir+"camera.json",JSON.stringify(normal));
   assert.ok(normal.every(s=>s.clearance>.05));
   if(manager||principle||award||snacks||dennis){
     const gaps=await p.evaluate(()=>{
       const samples=new Float32Array(48000);
       return [0,.25,.5,.75,1].map(level=>{
         samples.fill(level/9);
         stage.renderAt(scene==="principle"?12:scene==="manager"?25.91:2,{line:scene==="manager"?"GARY_005":scene==="gary"?"GARY_006":scene==="refreshments"?"PP07_GARY_01":scene==="award"?"PP04_GARY_01":"PP03_GARY_01",voice:{getChannelData:()=>samples,sampleRate:48000}},.5);
         return {level,gap:stage.checkTie()};
       });
     });
     await writeFile(dir+"tie.json",JSON.stringify(gaps));
     assert.ok(gaps.every(row=>row.gap>0));
   }
   const rects=[];
   for(const [width,height] of [[1280,720],[1024,768],[390,844]]){
     await p.setViewportSize({width,height});
     rects.push(...await p.evaluate(async()=>{
       await import("/src/ui/styles/tokens.css");
       await import("/src/ui/styles/cupScene.css");
       const lines=scene==="late"?{}:scene==="manager"?Object.fromEntries(Object.entries((await import("/src/ui/cupShots.js")).cupLines).filter(([id])=>id.startsWith("GARY_"))):scene==="gary"?(await import("/src/ui/dennisShots.js")).dennisLines:scene==="refreshments"?(await import("/src/ui/refreshmentShots.js")).refreshmentLines:scene==="lift"?Object.fromEntries(Object.entries((await import("/src/ui/cupElevatorShots.js")).ELEVATOR_DIALOGUE).map(([id,d])=>[id,d.text])):scene==="road"?(await import("/src/ui/roadShots.js")).roadLines:scene==="award"?(await import("/src/ui/awardShots.js")).awardLines:scene==="principle"?(await import("/src/ui/principleShots.js")).principleLines:(await import("/src/ui/expressionShots.js")).lines;
       const root=document.createElement("div");
       root.id="cr-cup-scene";root.dataset.scene=scene;
       root.style.position="fixed";root.style.inset=0;
       root.innerHTML='<p class="cs-words"><b></b><span></span></p>';
       document.body.append(root);
       await document.fonts.ready;
       const rows=Object.entries(lines).map(([id,text])=>{
         root.querySelector("b").textContent=id.split("_")[scene==="lift"||id.startsWith("GARY_")?0:1];
         root.querySelector("span").textContent=text;
         const r=root.querySelector("p").getBoundingClientRect();
         return {width:innerWidth,height:innerHeight,id,rect:r.toJSON()};
       });
       root.remove();return rows;
     }));
   }
   await writeFile(dir+"subtitles.json",JSON.stringify(rects,null,2));
   assert.ok(rects.every(({width,height,rect:r})=>r.left>=0&&r.right<=width&&r.top>=0&&r.bottom<=height));
   await p.setViewportSize({width:1280,height:720});
 }
 if(pass>=5&&pass<8&&!time){
   await p.evaluate(async pass=>{
     stage.dispose();

     window.stage=makeStage(canvas,{reducedMotion:true,steady:true,flashes:false,...(scene==="gary"?{imitation:5}:scene==="refreshments"?{imitation:4}:scene==="lift"?{imitation:3}:scene==="road"?{imitation:1}:{})},pass);
     await stage.ready;
   },pass);
   for(const t of [...times,11.6])await writeFile(dir+"steady-"+t+".png",Buffer.from((await frame(t))[1],"base64"));
 }
 if(manager&&!time){
   if(pass===4)await p.setViewportSize({width:1920,height:1080});
   for(const t of [3.7,3.14,6.65,12.92,15.19,18.55,20.72,23.75,25.91,28.01,31.92,32.84,35.6]){
     await writeFile(dir+t+".png",Buffer.from((await frame(t))[1],"base64"));
   }
 }
 if(pass===4&&!time&&late){await p.setViewportSize({width:1920,height:1080});for(const t of times)await writeFile(dir+"hd-"+t+".png",Buffer.from((await frame(t))[1],"base64"));}
 if(pass===4&&!time&&!late&&!manager){
   for(let i=0;i<=(dennis?5:4);i++){
     await p.setViewportSize({width:1920,height:1080});
     await p.evaluate(async i=>{
       stage.dispose();
       localStorage.cartRaveUsername=i?"Alexandra Longname":"W";
       const {savePlayerCustomization}=await import("/src/carts/customization.js");
       savePlayerCustomization({colorMode:"custom",customHue:i*71,pattern:i%2?"checker":"classic",...(scene==="gary"||scene==="refreshments"||scene==="lift"||scene==="award"||scene==="road"?{sunglassesStyle:["silverMirror","goldMirror","blueMirror","silverMirror","goldMirror","blueMirror"][i]}:{})});

       window.stage=makeStage(canvas,{imitation:i},4);await stage.ready;
     },i);
     for(const t of dennis?[6.2,13.8,15.2,16.6,22]:snacks?[1.3,4.3,8.2,11.85]:lift?[4,10,12.36,15.2]:road?[2.42,4.46,10.32]:award?[2.8,4.3,5.6]:principle?[3.95,5.4,14.8]:[0,4.9,6.5,13.5,15.8,19.75]){
       const [s,png]=await frame(t);
       if(!principle&&!award&&!road&&!lift&&!snacks&&!dennis)assert.equal(s.paint,s.kevinPaint);

       await writeFile(dir+i+"-"+t+".png",Buffer.from(png,"base64"));
     }
   }
 }
 if(pass===2&&!time){
   const enc=spawn("ffmpeg",["-loglevel","error","-y","-f","image2pipe","-framerate","8","-i","-","-pix_fmt","yuv420p",dir+"clay.mp4"],{stdio:["pipe","inherit","inherit"]});
   for(let i=0;i<seconds*8;i++){
     const jpg=await p.evaluate(t=>{stage.renderAt(t);return canvas.toDataURL("image/jpeg",.92).split(",")[1]},i/8);
     if(!enc.stdin.write(Buffer.from(jpg,"base64")))await once(enc.stdin,"drain");
   }
   enc.stdin.end();assert.equal((await once(enc,"exit"))[0],0);
 }
 if(late&&pass===8&&!time&&process.argv.includes("--bench")){
   const report=await p.evaluate(async()=>{
     const gl=stage.gl,ext=gl.getExtension("WEBGL_debug_renderer_info"),pixel=new Uint8Array(4),runs=[];
     function draw(t,enhanced){
       stage.renderAt(t,enhanced);
       gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
     }
     for(const enhanced of [false,true])for(let j=0;j<60;j++)draw(j/6,enhanced);
     for(const enhanced of [false,true,true,false,false,true]){
       const ms=[];
       for(let j=0;j<300;j++){
         const start=performance.now();draw(j/30,enhanced);ms.push(performance.now()-start);
         if(j%30===29)await new Promise(resolve=>setTimeout(resolve,0));
       }
       runs.push({enhanced,ms});
     }
     return {gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),runs};
   });
   await writeFile(dir+"performance.json",JSON.stringify(report));
 }else if(pass===8&&!time){
   const {exportCut}=await import("./cine/export-expression.mjs");
   if(dennis)await exportCut(p,dir,seconds,2);
   await exportCut(p,dir,seconds);
 }
 await p.evaluate(()=>stage.dispose());
}catch(e){console.error(e);process.exitCode=1}finally{await browser?.close();await server.close()}
