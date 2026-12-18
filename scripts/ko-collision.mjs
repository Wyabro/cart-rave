import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
// --drive --capture compares the same chase view with and without the additional sparks.
// Start Vite on port 4000. Run with --capture to save JPEGs. Add --impact for a separate early preview.
// The default uses only scored KOs. Impact mode previews the effect on the first real ram.
// The clock advances at 60 Hz. Pass zero captures images. The next three passes time rendering only.
const drive=process.argv.includes("--drive");
const impact=process.argv.includes("--impact");
const recovery=process.argv.includes("--recovery");
const out = drive ? ".diag-captures/ko11"+(recovery?"-recovery":"-chain") : ".diag-captures/ko10"+(impact?"-impact":"-scored");
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 page.on("pageerror",console.error);
 page.on("console",m=>{if(m.type()==="error" || m.text().startsWith("KO:")) console.log(m.text().slice(0,450))});
 await page.addInitScript(()=>{
   Object.assign(localStorage,{cartRaveUsername:"KOtest",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveLevel:"classicRecord",cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"true"});
   window.sparkUpdates=[]; window.contacts=[]; window.kos=[];
   const raf=window.requestAnimationFrame.bind(window);
   window.queueFrames=[];
   window.requestAnimationFrame=cb=>raf(t=>window.manual?queueFrames.push(cb):cb(t));
 });
 await page.route("https://cloudflareinsights.com/**",r=>r.fulfill({status:204}));
 // Observe live Rapier contact starts and the actual KO reactor in this page only.
 for(const [file,anchor,add] of [
   ["main","const gameRefs = {","window.refs = "],
   ["simulation","const rec = { a: c1, b: c2, lastRamAtMs: 0 };","window.contacts.push([window.frameNo,c1.slotIndex,c2.slotIndex]);"],
   ["effects/koHitmarkerFx","if (experiment) {","window.recordKO?.(scene,x,y,z,contact);"],
 ]){
   await page.route("**/src/"+file+".js*",async route=>{
     const response=await route.fetch();
     const body=await response.text();
     if(!body.includes(anchor)) throw Error("Missing hook "+file);
     const hooked=body.replace(anchor,file==="main"?"const gameRefs = "+add+"{":add+anchor);
     await route.fulfill({response,body:hooked.replace("experiment.updateImpacts(scene, carts, now);","{const t=window.realNow?.();experiment.updateImpacts(scene,carts,now);if(t)window.sparkUpdates.push([window.frameNo,window.realNow()-t]);}").replace("experiment?.step(dt);","window.stepFirst?.(dt);experiment?.step(dt);")+(file==="effects/koHitmarkerFx"?"\nwindow.spawnFx=spawnKoWorldHitmarker;":"")});
   });
 }
 await page.goto("http://127.0.0.1:4000/?room=solo&level=classicRecord&preset=high&diag=1&quarksKo="+(drive?3:2));
 await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running",null,{timeout:60000});
 await page.evaluate(async()=>{
   const first=await import("/src/effects/quarksKo.js?first");
   await import("/src/effects/quarksKo.js");
   window.manual=true;
   window.first=first;
   window.realNow=performance.now.bind(performance);
   window.simTime=realNow();
   performance.now=()=>window.simTime;
 });
 await page.waitForTimeout(150);
 const data=await page.evaluate(async ({capture,impact,drive,recovery})=>{
   const {scene,camera,composer,renderer}=window.__cartRavePerf;
   const carts=refs.allCartsRef;

   const gl=renderer.getContext(), pixel=new Uint8Array(4);
   const gpu=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
   const shots=[], timings=[];
   const driveStart=recovery ? [[14,17,0,0],[6,20,0,0],[-13,5,3,0],[6,12,0,32]]
     : [[14,17,0,0],[6,19,0,0],[7,23,0,-12],[6,13,0,32]];
   const init=drive ? driveStart : [[11,19,-24,0],[6,19,0,0],[6,23,0,-12],[6,15,0,22]];
   console.log("KO: "+JSON.stringify(carts.map(c=>[c.slotIndex,c.cartColor,c.body.translation()])));
   carts.forEach((c,i)=>{
     const [x,z,vx,vz]=init[i];
     c.body.setTranslation({x,y:.75,z},true);
     c.body.setLinvel({x:vx,y:0,z:vz},true);
     c.body.setAngvel({x:0,y:0,z:0},true);
   });
   window.stepFirst=dt=>first.step(dt);
   const rawRender=composer.render.bind(composer);
   let firstBatch;
   window.recordKO=(s,x,y,z,contact)=>{
     kos.push({frame:frameNo,x,y,z,contact});
     if(drive) return;
     const existing=s.getObjectByName("quarksKo");
     first.burst(s,x,y,z);
     firstBatch??=s.children.find(o=>o.name==="quarksKo" && o!==existing);
     firstBatch.name="firstBatch";
     console.log("KO: "+JSON.stringify(kos.at(-1)));
   };
   window.requestAnimationFrame=cb=>queueFrames.push(cb);
   window.frameNo=0;
   contacts.length=0;
   const pose=[];
   composer.render=()=>{
     if(drive){
       if(frameNo%2) return rawRender();
       const sparks=scene.getObjectByName("heavyRamSparks");
       const active=sparks?.visible;
       const count=active ? sparks.count : 0;
       renderer.info.autoReset=false;
       for(let pass=0;pass<(active?7:1);pass++){
         const row={frame:frameNo,pass,count,ms:[],calls:[],pulse:scene.children.some(o=>o.name==="koPulse" && o.visible)};
         for(const m of (pass+frameNo/2)%2?[1,0]:[0,1]){
           if(sparks) sparks.visible=active && m===1;
           renderer.info.reset();
           const t=realNow();
           rawRender();
           gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
           row.ms[m]=realNow()-t;
           row.calls[m]=renderer.info.render.calls;
           if(capture && !pass) shots.push([m,frameNo/2,renderer.domElement.toDataURL("image/jpeg",.95).split(",")[1]]);
         }
         timings.push(row);
       }
       if(sparks) sparks.visible=active;
       return;
     }
     if(impact && !kos.length){
       const victim=carts.find(c=>c?.koContact);
       if(victim){
         const h=victim.koContact;
         window.spawnFx(scene,h.x,.85,h.z,carts[h.attackerSlotIndex].cartColor,1,{...h,color:victim.cartColor});
       }
     }
     if(frameNo%2) return rawRender();
     const pos=camera.position.clone(), rot=camera.quaternion.clone();
     if(capture){
       if(firstBatch) firstBatch.visible=false;
       rawRender();
       if(firstBatch) firstBatch.visible=true;
       shots.push([3,frameNo/2,renderer.domElement.toDataURL("image/jpeg",.92).split(",")[1]]);
     }
     camera.position.set(18,6.7,19);
     camera.lookAt(6,0.85,19);
     camera.updateMatrixWorld();
     const enhanced=scene.children.filter(o=>o.name==="koPulse" || o.name==="quarksKo");
     if(kos.some(k=>k.contact) && enhanced.length<2) throw Error("Missing enhanced KO");
     const state=enhanced.map(o=>o.visible);
     const firstVisible=firstBatch?.visible;
     // Rotate render order to distribute cache and clock effects.
     for(let pass=0;pass<(kos.length?4:1);pass++){
       const order=[[0,1,2],[1,2,0],[2,0,1],[2,1,0],[1,0,2],[0,2,1]][(frameNo/2+pass)%6];
       const row={frame:frameNo,pass,ms:[],calls:[]};
       renderer.info.autoReset=false;
       for(const m of order){
         enhanced.forEach((o,i)=>o.visible=m===2 && state[i]);
         if(firstBatch) firstBatch.visible=m===1 && firstVisible;
         renderer.info.reset();
         const t=realNow();
         rawRender();
         gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
         row.ms[m]=realNow()-t;
         row.calls[m]=renderer.info.render.calls;
         if(capture && pass===0) shots.push([m,frameNo/2,renderer.domElement.toDataURL("image/jpeg",.94).split(",")[1]]);
       }
       if(firstBatch) firstBatch.visible=firstVisible;
       enhanced.forEach((o,i)=>o.visible=state[i]);
       timings.push(row);
     }
     camera.position.copy(pos);
     camera.quaternion.copy(rot);
     camera.updateMatrixWorld();
   };
   for(;frameNo<265;frameNo++){
     window.simTime+=1000/60;

     const frames=queueFrames.splice(0);
     for(const cb of frames) cb(simTime);
     if(frameNo%12===0) pose.push([frameNo,...carts.map(c=>Object.values(c.body.translation()).map(Math.round))]);
     if(kos.some(k=>k.contact) && frameNo>kos.find(k=>k.contact).frame+72) break;
   }
   if(!drive && !kos.some(k=>k.contact)) shots.length=0;
   window.shots=shots;
   return {gpu,impact,sparkUpdates,contacts,kos,pose,timings,shots:shots.length};
 },{capture:process.argv.includes("--capture"),impact,drive,recovery});
 console.log(JSON.stringify({contacts:data.contacts,kos:data.kos,pose:data.pose.slice(0,7),shots:data.shots}));
 const active=data.timings.filter(t=>t.pass>0);
 if(!drive && !active.some(t=>t.calls[2]>t.calls[1] && t.calls[1]>t.calls[0])) throw Error("Missing particle draws");
 if(!drive && (new Set(data.contacts.flatMap(c=>c.slice(1))).size!==4 || !data.kos.some(k=>k.contact))) throw Error("Missing four-cart contact or credited KO");
 if(drive){
   if(!active.some(t=>t.calls[1]>t.calls[0])) throw Error("Missing spark draw");
   const ko=data.kos.find(k=>k.contact);
   if(recovery && ko) throw Error("Expected a recovery");
   if(!recovery && (!ko || !data.timings.some(t=>t.pulse))) throw Error("Missing KO or pulse");
   if(data.timings.some(t=>t.pulse && (!ko || t.frame<ko.frame))) throw Error("Premature KO pulse");
 }
 await writeFile(out+(data.shots?"/capture.json":"/run.json"),JSON.stringify(data));
 for(let i=0;i<data.shots;i+=9){
   for(const [m,f,img] of await page.evaluate(i=>shots.slice(i,i+9),i)) await writeFile(out+"/"+m+"-"+f+".jpg",Buffer.from(img,"base64"));
 }

}finally{await browser.close()}
