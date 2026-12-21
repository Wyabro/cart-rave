import {createServer} from "vite";
import {chromium} from "playwright";
import {mkdir,writeFile} from "node:fs/promises";
import {execFileSync,spawn} from "node:child_process";
import {once} from "node:events";
import assert from "node:assert/strict";
const pass=Number(process.argv[2]||1);
const dir=".diag-captures/cine-ch1-s2-personal-expression/revision-3/pass-0"+pass+"/";
await mkdir(dir,{recursive:true});
const server=await createServer({configFile:false,plugins:[{name:"offline-audio",enforce:"pre",transform(code,id){if(pass===8&&id.endsWith("/src/ui/cupSceneSound.js"))return code.replaceAll("ctx.currentTime","window.clock").replaceAll('ctx.state !== "running"',"false")+"\nexport {Howler};";}}],cacheDir:".diag-captures/expression-cache",optimizeDeps:{noDiscovery:true,include:["three","gsap","howler","zustand/vanilla"]},appType:"custom",server:{watch:null,host:"127.0.0.1",port:15461,strictPort:false},logLevel:"error"});
server.middlewares.use("/expression-check",(_,res)=>{res.setHeader("Content-Type","text/html");res.end('<style>body{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas>')});
await server.listen();console.log(server.resolvedUrls.local);
let browser;try{browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});

 const p=await browser.newPage({viewport:{width:1280,height:720}});
 p.on("console",msg=>{if(msg.type()==="error")console.log(msg.text())});
 p.on("pageerror",e=>console.error(e));
 await p.goto(server.resolvedUrls.local[0]+"expression-check");
 await p.evaluate(async pass=>{
   const {createExpression}=await import("/src/levels/expression.js");
   localStorage.cartRaveUsername="Wyatt";window.canvas=document.querySelector("canvas");
   window.stage=createExpression(canvas,{},pass);
   await stage.ready;
 },pass);
 const frame=t=>p.evaluate(t=>{const s=stage.renderAt(t);return [s,canvas.toDataURL().split(",")[1]]},t);
 const times=process.argv[3]?[Number(process.argv[3])]:[2.5,4.9,6.5,9.75,13.5,19.75];
 const frames=[];
 for(const t of times){
   const [s,png]=await frame(t);
   frames.push([s,png]);
   await writeFile(dir+t+".png",Buffer.from(png,"base64"));
 }
 for(let i=times.length-1;i>=0;i--){
   const [s,png]=await frame(times[i]);
   assert.deepEqual(s,frames[i][0]);assert.ok(png===frames[i][1],"reverse "+times[i]);
 }
 await writeFile(dir+"settings.json",JSON.stringify(frames.map(f=>f[0]),null,2));
 if(times.length===6)execFileSync("ffmpeg",["-loglevel","error","-y",...times.flatMap(t=>["-i",dir+t+".png"]),"-filter_complex",times.map((_,i)=>"["+i+":v]scale=400:225[v"+i+"]").join(";")+";[v0][v1][v2][v3][v4][v5]xstack=inputs=6:layout=0_0|400_0|0_225|400_225|0_450|400_450",dir+"sheet.png"]);
 if(pass===6&&!process.argv[3]){
   const check=async()=>p.evaluate(()=>{
     const data=[];
     for(let i=0;i<=600;i++){
       const {t,camera,clearance}=stage.renderAt(i/30);
       data.push({t,camera,clearance});
     }
     return data;
   });
   const normal=await check();
   await writeFile(dir+"camera.json",JSON.stringify(normal));
   assert.ok(normal.every(s=>s.clearance>.05));
   const rects=[];
   for(const [width,height] of [[1280,720],[1024,768],[390,844]]){
     await p.setViewportSize({width,height});
     rects.push(...await p.evaluate(async()=>{
       await import("/src/ui/styles/tokens.css");
       await import("/src/ui/styles/cupScene.css");
       const {lines}=await import("/src/ui/expressionShots.js");
       const root=document.createElement("div");
       root.id="cr-cup-scene";root.dataset.scene="expression";
       root.style.position="fixed";root.style.inset=0;
       root.innerHTML='<p class="cs-words"><b></b><span></span></p>';
       document.body.append(root);
       await document.fonts.ready;
       const rows=Object.entries(lines).map(([id,text])=>{
         root.querySelector("b").textContent=id.split("_")[1];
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
 if(pass>=5&&pass<8&&!process.argv[3]){
   await p.evaluate(async pass=>{
     stage.dispose();
     const {createExpression}=await import("/src/levels/expression.js");
     window.stage=createExpression(canvas,{reducedMotion:true,steady:true,flashes:false},pass);
     await stage.ready;
   },pass);
   for(const t of [...times,11.6])await writeFile(dir+"steady-"+t+".png",Buffer.from((await frame(t))[1],"base64"));
 }
 if(pass===4&&!process.argv[3]){
   for(let i=0;i<=4;i++){
     await p.setViewportSize({width:1920,height:1080});
     await p.evaluate(async i=>{
       stage.dispose();
       localStorage.cartRaveUsername=i?"Alexandra Longname":"W";
       const {savePlayerCustomization}=await import("/src/carts/customization.js");
       savePlayerCustomization({colorMode:"custom",customHue:i*71,pattern:i%2?"checker":"classic"});
       const {createExpression}=await import("/src/levels/expression.js");
       window.stage=createExpression(canvas,{imitation:i},4);await stage.ready;
     },i);
     for(const t of [0,4.9,6.5,13.5,15.8,19.75]){
       const [s,png]=await frame(t);
       assert.equal(s.paint,s.kevinPaint);
       console.log(i,s.paint);
       await writeFile(dir+i+"-"+t+".png",Buffer.from(png,"base64"));
     }
   }
 }
 if(pass===2&&!process.argv[3]){
   const enc=spawn("ffmpeg",["-loglevel","error","-y","-f","image2pipe","-framerate","8","-i","-","-pix_fmt","yuv420p",dir+"clay.mp4"],{stdio:["pipe","inherit","inherit"]});
   for(let i=0;i<160;i++){
     const jpg=await p.evaluate(t=>{stage.renderAt(t);return canvas.toDataURL("image/jpeg",.92).split(",")[1]},i/8);
     if(!enc.stdin.write(Buffer.from(jpg,"base64")))await once(enc.stdin,"drain");
   }
   enc.stdin.end();assert.equal((await once(enc,"exit"))[0],0);
 }
 if(pass===8&&!process.argv[3])await (await import("./cine/export-expression.mjs")).exportCut(p,dir);
 await p.evaluate(()=>stage.dispose());
}catch(e){console.error(e);process.exitCode=1}finally{await browser?.close();await server.close()}
