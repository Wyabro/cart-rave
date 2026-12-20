// Disposable local Solo. Capture each HUD against the same frozen game render.
import { chromium } from "playwright";
import { copyFile,mkdir,writeFile } from "node:fs/promises";
import { createServer } from "vite";
import assert from "node:assert/strict";
const [mode="classic",width="1600",height="900",movie]=process.argv.slice(2);
assert.ok(["classic","blueLight","checkoutRush","gary"].includes(mode));
assert.ok(!movie||mode==="classic");
const out=".diag-captures/hud";
await mkdir(out,{recursive:true});
await copyFile(new URL("./hud-review.html",import.meta.url),out+"/review.html");
const server=await createServer({server:{host:"127.0.0.1",port:0,open:false,hmr:false,watch:null}});
await server.listen();
const browser=await chromium.launch({channel:"chrome",args:["--mute-audio","--enable-gpu","--ignore-gpu-blocklist"]});
const touch=+width<960;
const page=await browser.newPage({viewport:{width:+width,height:+height},hasTouch:touch,reducedMotion:touch?"reduce":"no-preference"});
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
page.on("response",r=>{if(r.status()>=400&&r.url().startsWith(server.resolvedUrls.local[0]))errors.push(r.url())});
await page.addInitScript(()=>{
  Object.assign(localStorage,{cartRaveUsername:"Cart #128",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"true"});
  const frame=requestAnimationFrame.bind(window);
  window.requestAnimationFrame=fn=>frame(function next(t){ if(window.holdHUD)frame(next);else fn(t) });
});
const wait=ms=>page.waitForTimeout(ms);
const toggle=style=>page.evaluate(s=>{document.documentElement.dataset.hudStudy=s},style);
const shot=async name=>{
  await page.evaluate(()=>{
    window.holdHUD=true;
    window.runningHUD=document.getAnimations().filter(a=>a.playState==="running");
    window.runningHUD.forEach(a=>a.pause());
  });
  try{
    for (const style of ["trackside","versus"]) {
      await toggle(style);
      const check=await page.evaluate(()=>{
        const rect=s=>[...document.querySelectorAll(s)].filter(e=>e.offsetWidth).map(e=>{
          const {left,top,bottom,right}=e.getBoundingClientRect();
          return [e.className,...[left,top,right,bottom].map(Math.round)];
        });
        const zones=rect(".hud-scoreBox,.hud-zone,.hud-timer,.hud-boost,.hud-directive,.gary-hud,.hud-feed,.gtc-btn,.hud-menu-btn,.hud-mute-btn,.hud-combo-badge,.hud-zone-meter");
        const issues=[];
        for(const [i,[a,x,y,r,b]] of zones.entries()){
          if(x < -1||y < -1||r>innerWidth+1||b>innerHeight+1)issues.push("outside "+a);
          if(a.match(/gtc-btn|hud-mute-btn|hud-menu-btn/)&&(r-x<44||b-y<44))issues.push("small "+a);
          for(const [c,l,t,u,v] of zones.slice(i+1))if(Math.min(r,u)-Math.max(x,l)>2&&Math.min(b,v)-Math.max(y,t)>2)issues.push(a+" overlaps "+c);
        }
        return {issues,zones,labels:rect(".hud-scoreLabel"),clock:document.querySelector(".hud-timer-num").textContent};
      });
      const file=out+"/"+width+"-"+name+"-"+style;
      await page.screenshot({path:file+".png"});
      await writeFile(file+".json",JSON.stringify(check));
      console.log(width,name,style,check.clock,check.issues);
      assert.deepEqual(check.issues,[],file);
    }
  }finally{
    await page.evaluate(()=>{window.holdHUD=false;for(const a of window.runningHUD)if(a.playState==="paused")a.play()});
  }
};
const diagnostic=async(method,...args)=>{
  const result=await page.evaluate(([m,a])=>window.__ccDiag.control[m](...a),[method,args]);
  assert.equal(result.ok,true,result.message);
};
try{
  const level=mode==="checkoutRush"?"classicRecord":"zanzibar";
  await page.goto(server.resolvedUrls.local[0]+"?diag=1&analytics=off&renderer=webgl&hudStudy=trackside"+
    (mode==="gary"?"":"&room=solo&level="+level+"&rules="+mode),{waitUntil:"domcontentloaded"});
  if(mode==="gary"){
    await page.waitForFunction(()=>window.__cartRaveBootstrapped&&!document.querySelector("#cr-boot-splash"));
    await page.evaluate(async()=>{
      const cup=await import("/src/progression/shiftCups.js");
      cup.getCupScreenModel();cup.finishCupOpening();
      const slots=[{kind:"human"},...["Karen","Kevin","Wayne"].map(name=>({kind:"npc",name}))];
      for(let i=0;i<5;i++){
        const m=cup.launchCupMatch(i);
        cup.recordCupPodium({attemptId:m.id,mode:"solo",levelId:m.levelId,slots,playerSlot:0,winner:0,scores:[20,8,6,2]});
        cup.leaveCupMatch();
      }
    });
    await page.focus("#cr-solo");await page.click("#cr-cup-open");
    await page.click('#cr-break-room [data-station="clock"]');
  }
  if(mode==="classic"&&!movie&&!touch){
    await page.waitForSelector(".hud-status-num",{timeout:55000});
    await wait(290);await shot("start");
  }
  await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running",null,{timeout:75000});
  if(await page.isVisible("#rotate-prompt-dismiss"))await page.click("#rotate-prompt-dismiss");
  await page.mouse.move(2,2);
  await wait(1400);
  if(mode!=="gary")await diagnostic("setScores",{0:12,1:14,2:9,3:6});
  await wait(mode==="classic"?2100:550);
  if(movie){
    const {record}=await import("./hud-film.mjs");
    await record({page,movie,width,height,out,diagnostic,wait,toggle});
  }else if(mode==="classic"){
    if(!touch)await page.keyboard.down("Shift");
    await wait(760);
    await shot("classic");
    if(!touch)await page.keyboard.up("Shift");
    await wait(550);
    await diagnostic("forceKillFeed",{verb:"SPILLED",victimSlotIndex:2,attackerSlotIndex:1});
    await diagnostic("forceKillFeed",{verb:"RAMMED",victimSlotIndex:1,comboTier:2,comboMultiplier:2});
    await page.evaluate(async()=>{
      const {gameStore}=await import("/src/stores/gameStore.js");
      gameStore.getState().setLocalCombo(2,performance.now()+5000);
    });
    await diagnostic("setScores",{0:16,1:14,2:9,3:6});
    await wait(370);
    await shot("combo");
    if(!touch){
      await diagnostic("setScores",{0:16,1:16,2:9,3:6});
      await diagnostic("rewindRoundClock",4200);await wait(570);await shot("final");
      await diagnostic("setScores",{0:85,1:85,2:9,3:6});
      await diagnostic("rewindRoundClock",600);
      await page.waitForSelector("#hud.hud-sudden-death",{timeout:7000});
      await wait(275);await shot("sudden");
      await wait(1260);await shot("overtime");
    }
  }else{
    if(mode==="gary")await page.waitForSelector(".gary-hud");
    if(mode==="checkoutRush"){await page.keyboard.down("w");await wait(1340);await page.keyboard.up("w")}
    await shot(mode);
  }
  assert.deepEqual(errors,[]);
}catch(e){
  await page.screenshot({path:out+"/error-"+mode+"-"+width+".png"});
  console.log(errors);throw e;
}finally{await browser.close();await server.close()}
