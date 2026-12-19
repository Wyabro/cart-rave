// Start isolated Vite on port 5196. Arguments: high|ultra cold|after id [load]. WAVE selects the output cohort (default current).
// Observe the normal Solo loop. No clock scaling, forced GPU waits or pose edits.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { createLifeEventTracker } from "./lib/koMatchEvents.mjs";
const [tier,mode,id,scope="match"]=process.argv.slice(2);
if(!["match","load"].includes(scope)||!["high","ultra"].includes(tier)||!["cold","after"].includes(mode)||!/^\d+$/.test(id))throw Error("Expected high|ultra cold|after id [load]");
const out=".diag-captures/ko13/"+(process.env.WAVE||"current");
await mkdir(out,{recursive:true});
const name=[tier,mode,id,scope].join("-");
const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-gpu","--ignore-gpu-blocklist","--enable-unsafe-webgpu"]});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];
 page.on("response",r=>{if(r.status()>=400&&errors.length<10)console.log("HTTP",r.status(),r.url().slice(0,125));});

 page.on("console",m=>{if(m.type()==="error"&&errors.length<4)console.log(m.text().slice(0,200))});
 page.on("pageerror",e=>{console.log("page error",e.message.slice(0,200));errors.push(e.message);});
 page.on("console",m=>{if(m.type()==="error"||/validation error|invalid pipeline/i.test(m.text()))errors.push(m.text().slice(0,250));});
const observe=t=>{
   Object.assign(localStorage,{cartRaveUsername:"MatchTest",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveLevel:"classicRecord",cartRaveAiDifficulty:"hard",cartRaveQualityTier:t,cartRaveTierMigration:"2",cartRaveMuted:"true"});
  const rec=window.matchStats={frames:[],contacts:[],kos:[],warm:[],sizes:[],counts:[],phase:"loading",pulses:[],sparks:[],falls:[],respawns:[]};
  const trackLifeEvents=window.createLifeEventTracker(rec);
   let prevPulse=false,prevSpark=false,lastKeys=[];
   const cycle=[["KeyW"],["KeyW","KeyD"],["KeyW","KeyD","Space"],["KeyW","KeyA"],["KeyW","KeyD"],["KeyW","KeyA","Space"],["KeyW","KeyA"],["KeyW","KeyD"]];
   window.matchTick=(phase,carts,scene,now)=>{
     rec.phase=phase;
     if(phase!=="running")return;
     const stamp=performance.now();
     if(!rec.start){
       rec.start=stamp;
       rec.timeline=window.__ccDiag.snapshot("boot")?.timeline;
       rec.level=window.__ccDiag.snapshot("round")?.levelId;
       const r=window.__cartRavePerf.renderer;
       rec.backend=r.backend?.device?"webgpu":"webgl";
       rec.gpu=r.backend?.device?.adapterInfo?.vendor||r.getContext().getParameter(r.getContext().getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
       rec.prepared=!!scene.getObjectByName("quarksKo");
     }
   trackLifeEvents(carts,stamp);
    rec.frames.push([stamp,now]);
     if(rec.frames.length%60===1){
       const canvas=window.__cartRavePerf.renderer.domElement;
       rec.sizes.push([canvas.width,canvas.height,localStorage.cartRaveQualityTier]);
       rec.counts.push(carts.filter(c=>c?.body).length);
     }
     const pulse=scene.children.some(o=>o.name==="koPulse"&&o.visible);
     const spark=scene.children.some(o=>o.name==="heavyRamSparks"&&o.visible);
     if(pulse&&!prevPulse)rec.pulses.push(stamp);
     if(spark&&!prevSpark)rec.sparks.push(stamp);
     prevPulse=pulse;prevSpark=spark;
     const keys=cycle[Math.floor((stamp-rec.start)/1300)%cycle.length];
     if(keys!==lastKeys){
       for(const code of lastKeys)if(!keys.includes(code))window.dispatchEvent(new KeyboardEvent("keyup",{code,bubbles:true}));
       for(const code of keys)if(!lastKeys.includes(code))window.dispatchEvent(new KeyboardEvent("keydown",{code,bubbles:true}));
       lastKeys=keys;
     }
   };
};
await page.addInitScript({content:`window.createLifeEventTracker=${createLifeEventTracker.toString()};(${observe.toString()})(${JSON.stringify(tier)});`});
 await page.route("https://cloudflareinsights.com/**",r=>r.fulfill({status:204}));
 const hooks={
  "frameVisuals":[["updateKoHitmarkers(now, dt, deps.scene, allCarts);","window.matchTick(roundState.phase,allCarts,deps.scene,now);",true]],
  "simulation":[["const rec = { a: c1, b: c2, lastRamAtMs: 0 };","window.matchStats.contacts.push([performance.now(),c1.slotIndex,c2.slotIndex]);"]],
  "effects/koHitmarkerFx":[["if (experiment) {","if(contact)window.matchStats.kos.push(performance.now());"]],
  "orchestration/levelOrchestration":[
   ["const finishKoWarmup =", "const koStart=performance.now();"],
   ["await prepareKoExperiment(scene) : null;","const koReady=performance.now();",true],
   ["finishKoWarmup?.();","if(forPlay)window.matchStats.warm.push([koStart,koReady,performance.now()]);",true],
  ],
 };
 for(const [file,list] of Object.entries(hooks)){
   await page.route("**/src/"+file+".js*",async route=>{
     const response=await route.fetch();
     let body=await response.text();
     for(const [anchor,code,after] of list){
       if(!body.includes(anchor))errors.push("Missing hook "+file+" "+anchor);
       body=body.replace(anchor,after?anchor+code:code+anchor);
     }
     await route.fulfill({response,body});
   });
 }
 const backend=tier==="ultra"?"webgpu":"webgl";
 await page.goto("http://127.0.0.1:5196/?room=solo&level=classicRecord&diag=1&quarksKo=3&preset="+tier+"&renderer="+backend+(mode==="cold"?"&koCold=1":""),{waitUntil:"domcontentloaded",timeout:90000});
 await page.waitForFunction(()=>window.matchStats.start,null,{timeout:120000}).catch(e=>{console.log(errors.slice(0,4));throw e});
 const status=()=>page.evaluate(()=>{
   const s=window.matchStats;
   return [s.phase,s.backend,s.prepared,s.counts.at(-1),Math.round((s.frames.at(-1)?.[0]??0)-s.start),s.frames.length,s.contacts.length,s.kos.length,s.pulses.length];
 });
 const initial=await status();
 console.log(name,initial,errors.slice(0,2));
if(initial[1]!==backend||initial[2]!== (mode==="after")||initial[3]!==4)throw Error("Bad configuration");
const build=await page.evaluate(()=>{const b=window.__ccBuild;return b?{sha:b.sha??null,bundle:b.bundle??null,builtAt:b.builtAt??null,runtime:b.runtime??null}:null});
if(!build)throw Error("Missing build identity");
 if(scope==="match"){
   for(let i=0;i<55;i++){
     await page.waitForTimeout(5000);
     const progress=await status();
     if(i%4===0||progress[0]!=="running")console.log(name,progress.join(" "));
     if(progress[0]==="podium")break;
     if(progress[0]==="loading")throw Error("Page reloaded");
   }
 }
const result=await page.evaluate(()=>window.matchStats);
await writeFile(out+"/"+name+".json",JSON.stringify({name,scope,wave:process.env.WAVE||"current",errors,chrome:browser.version(),build,...result}));
 console.log(name,result.warm,errors.slice(0,3));
 if(scope==="match"&&(result.phase!=="podium"||result.kos.length<2||result.contacts.length<2||!result.pulses.length)) throw Error("Incomplete match or insufficient events");
}finally{await browser.close()}
