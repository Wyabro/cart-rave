import {build,preview} from "vite";
import {chromium} from "playwright";
import {mkdir,writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
const dir=".diag-captures/cine-ch1-s1-another-day-at-work/pass-07/";
await mkdir(dir,{recursive:true});
const config={outDir:".diag-captures/opening-gate-preview"};
await build({build:config,logLevel:"error",plugins:[{name:"review",enforce:"pre",transform(_,id){
  if(id.endsWith("/src/ui/cupSceneView.js"))return 'export { createCupSceneView } from "../../scripts/cine/opening-review-view.js";';
}}]});
const server=await preview({build:config,preview:{host:"127.0.0.1",port:5489}});
const browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});
const url=server.resolvedUrls.local[0]+"?analytics=off&renderer=webgl";
const results=[];
async function run(mode){
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  try{
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("console",m=>{if(m.text().includes("Scene unavailable"))errors.push(m.text())});
    await p.addInitScript(()=>{
      Object.assign(localStorage,{cartRaveUsername:"Wyatt",cartRaveBootSeen:"1",cartRaveHowToSeen:"1",cartRaveMuted:"true",cartRaveQualityTier:"high",cartRaveTierMigration:"2"});
      window.rooms=window.opens=0;
      const show=HTMLDialogElement.prototype.showModal;
      HTMLDialogElement.prototype.showModal=function(){
        if(this.id==="cr-break-room")window.rooms++;
        if(this.id==="cr-cup-scene")window.opens++;
        return show.call(this);
      };
    });
    await p.goto(url,{waitUntil:"domcontentloaded"});
    await p.waitForFunction(()=>window.__cartRaveBootstrapped&&!document.querySelector("#cr-boot-splash"));
    const enter=async()=>{await p.hover("#cr-solo");await p.focus("#cr-solo");await p.click("#cr-cup-open")};
    if(mode.startsWith("saved")){
      const imitation=Number(mode.slice(5));
      const order=imitation===5?["player","kevin","karen","wayne"]:["kevin","player","wayne","karen"];
      const profile={
        openingSeen:true,
        run:{runId:"profile-"+imitation,difficulty:"medium",active:null,attempt:5,
          results:Array.from({length:5},(_,i)=>({order:i<imitation?["player","kevin","karen","wayne"]:order,scores:[4,3,2,1]}))},
        memories:{attempts:5,retries:0,complaints:imitation,aheadOf:{kevin:imitation,karen:5,wayne:5},reactionId:"kevin"},
        gary:{starts:imitation+1,phase:1+imitation%3,losses:imitation,wins:0,active:false,cleanWin:false,bananaKO:false}
      };
      const raw=JSON.stringify({version:2,revision:3,data:profile});
      await p.evaluate(raw=>localStorage.cartRaveCupSaveA=raw,raw);
      await enter();
      await p.waitForSelector("#cr-break-room[open]",{timeout:11000});
      await p.waitForSelector("#cr-break-room button[data-drive]:enabled",{timeout:15000});
      await p.waitForTimeout(650);
      assert.deepEqual(await p.evaluate(()=>[window.opens,window.rooms,document.activeElement.dataset.station,localStorage.cartRaveCupSaveA,localStorage.cartRaveCupSaveB]),[0,1,"clock",raw,undefined]);
      assert.deepEqual(errors,[]);
      await p.screenshot({path:dir+mode+".png"});
      console.log(mode,"preserved");
      return {imitation,phase:profile.gary.phase,losses:profile.gary.losses,focus:"clock"};
    }
    await enter();
    const scene=p.locator("#cr-cup-scene");
    await scene.waitFor();
    const wait=t=>p.waitForFunction(t=>Number(document.querySelector("#cr-cup-scene canvas")?.dataset.time)>=t,t,{timeout:115000});
    if(mode==="early")await p.keyboard.press("Escape");
    if(mode==="loss"){
      await wait(3);
      await scene.locator("canvas").dispatchEvent("review-loss");
      await scene.waitFor({state:"detached",timeout:3000});
    }
    if(mode==="mid"){
      await wait(20);
      await p.screenshot({path:dir+"first.png"});
      await scene.locator("button").click();
    }
    if(mode==="resume"){
      await wait(26);
      const hide=value=>p.evaluate(value=>{
        Object.defineProperty(document,"hidden",{configurable:true,value});
        document.dispatchEvent(new Event("visibilitychange"));
        return document.querySelector("#cr-cup-scene canvas").dataset.time;
      },value);
      const t=await hide(true);
      await p.waitForTimeout(900);
      assert.equal(await hide(false),t);
      await wait(Number(t)+.1);
    }
    if(mode==="last"){
      await wait(74.75);
      await scene.locator("button").evaluate(button=>button.click(),undefined,{timeout:1000});
    }
    const room=p.locator("#cr-break-room[open]");
    await room.waitFor({timeout:115000});
    const snapshot=()=>p.evaluate(()=>({
      rooms:window.rooms,opens:window.opens,focus:document.activeElement.dataset.station,
      saves:[localStorage.cartRaveCupSaveA,localStorage.cartRaveCupSaveB].filter(Boolean).map(s=>JSON.parse(s)),
      scene:!!document.querySelector("#cr-cup-scene")
    }));
    const state=await snapshot();
    console.log(mode,JSON.stringify(state));
    assert.equal(state.rooms,1);assert.equal(state.opens,1);assert.equal(state.focus,"clock");
    assert.equal(state.scene,false);assert.equal(state.saves.length,1);
    const data=state.saves[0].data;
    assert.equal(data.openingSeen,true);assert.equal(data.run.active,null);assert.equal(data.run.attempt,0);
    if(mode==="full"){await p.waitForTimeout(2200);await p.screenshot({path:dir+"completed.png"})}
    await room.locator('[data-action="back"]').click();
    await enter();await room.waitFor();
    assert.deepEqual(await snapshot(),{...state,rooms:2});
    if(mode==="early"){await p.waitForTimeout(2200);await p.screenshot({path:dir+"return.png"})}
    assert.deepEqual(errors,[]);
    data.run.runId="<fresh profile>";
    return state;
  }finally{await p.close()}
}
try{
  const modes=process.argv.slice(2);
  const list=modes.length?modes:["full","resume","last","mid","loss","early"];
  const out=await Promise.allSettled(list.map(run));
  for(const [i,r] of out.entries()){
    if(r.status==="rejected"){console.error(list[i],r.reason);process.exitCode=1;continue}
    const prior=results.find(r=>r.state.saves);
    if(r.value.saves&&prior)assert.deepEqual(r.value,prior.state);
    results.push({mode:list[i],state:r.value});
  }
  if(!modes.length){
    for(let i=0;i<=5;i++)results.push({mode:"saved"+i,state:await run("saved"+i)});
  }
  await writeFile(dir+(modes.length?"partial":"outcomes")+".json",JSON.stringify(results,null,2));
}finally{await browser.close();await server.close()}
