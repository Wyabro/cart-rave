import {build,preview} from "vite";
import {chromium} from "playwright";
import {mkdir,writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {createCupRun} from "../src/progression/cupRun.js";
import {createCupMemories} from "../src/progression/cupMemories.js";
const expression=process.argv.includes("--expression");
const principle=process.argv.includes("--principle");
const award=process.argv.includes("--award");
const zeroTolerance=process.argv.includes("--zero-tolerance");
const late=process.argv.includes("--late");
const manager=zeroTolerance||late||process.argv.includes("--manager");
const dennis=process.argv.includes("--dennis");
const snacks=process.argv.includes("--refreshments");
const lift=process.argv.includes("--lift");
const road=process.argv.includes("--road");
const dir=zeroTolerance?".diag-captures/cine-ch2-s1-zero-tolerance/pass-07/":late?".diag-captures/cine-ch1-s10-one-minute-late/pass-07/":manager?".diag-captures/cine-ch1-s9-acting-manager/pass-07/":dennis?".diag-captures/cine-ch1-s8-wheres-dennis/revision-2/pass-07/":snacks?".diag-captures/cine-ch1-s7-staff-refreshments/revision-2/pass-07/":lift?".diag-captures/cine-ch1-s6-freight-elevator/revision-2/pass-07/":road?".diag-captures/cine-ch1-s5-on-the-road/revision-2/pass-07/":award?".diag-captures/cine-ch1-s4-employee-of-the-month/revision-2/pass-07/":principle?".diag-captures/cine-ch1-s3-the-third-principle/revision-4/pass-07/":expression?".diag-captures/cine-ch1-s2-personal-expression/revision-4/pass-07/":".diag-captures/cine-ch1-s1-another-day-at-work/focus/pass-08/";
await mkdir(dir,{recursive:true});
const config={outDir:".diag-captures/opening-gate-preview"};
await build({build:config,logLevel:"error"});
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
    const enter=async()=>{await p.click("#cr-cup-open")};
    if(manager||principle||award||road||lift||snacks||dennis){
      const first=manager?mode.startsWith("phase"):mode==="match"||mode==="second"||mode==="retry";
      const wins=manager||dennis?5:(first?0:1)+(snacks?4:lift?3:road?2:award?1:0);
      const defeat=manager&&mode.startsWith("defeat")?Number(mode.slice(6)):0;
      const cue=zeroTolerance?"zeroTolerance":late?"late":first?"gary":defeat?"loss":mode==="cold"?"refrigeration":"victory";
      const replay=manager?cue:dennis?"gary":snacks?"travel-4":lift?"travel-3":road?"travel-2":award?"travel-1":"travel-0";
      const profile={openingSeen:true,memories:{attempts:wins,retries:0,complaints:0,
        aheadOf:{kevin:wins,karen:wins,wayne:wins},reactionId:!wins?null:"kevin"},run:{runId:"third",difficulty:"medium",active:null,attempt:wins,
        results:Array.from({length:5},(_,i)=>i<wins?{order:["player","wayne","karen","kevin"],scores:[4,3,2,1]}:null)}};
      if(manager){
        const phase=first?Number(mode.slice(5)):mode==="cold"?3:1;
        const losses=defeat||1;
        profile.gary={starts:losses+1,phase,losses,wins:zeroTolerance||late||cue==="victory"?1:0,active:false,cleanWin:false,bananaKO:false};
      }
      if(dennis){
        if(mode==="second")for(const result of profile.run.results)result.order=["wayne","player","karen","kevin"];
        if(!first||mode==="retry")profile.gary={starts:1,phase:1,losses:1,wins:0,active:false,cleanWin:false,bananaKO:false};
      }
      if(zeroTolerance&&mode!=="return")profile.lateSeen=true;
      // A Gary win now starts two consecutive scenes. For a shelf replay
      // use a returning employee who has already seen both, still on Ch. 1.
      if(manager&&(cue==="victory"||late&&mode!=="return")){
        profile.lateSeen=true;
        profile.chapter=1;
        profile.second={openingSeen:true,run:createCupRun("roof","medium","greg"),memories:createCupMemories("greg")};
      }
      const raw=JSON.stringify({version:2,revision:3,data:profile});
      await p.evaluate(raw=>localStorage.cartRaveCupSaveA=raw,raw);
      await enter();
      if(late&&mode==="return"){
        await p.waitForSelector('#cr-cup-scene[data-shot="trophy"]');
        await p.keyboard.press("Escape");
        await p.waitForSelector('#cr-cup-scene[data-scene="zeroTolerance"]');
        await p.keyboard.press("Escape");
        await p.waitForSelector("#cr-break-room[open]");
        await p.click('[data-chapter="1"]');
        await p.waitForSelector('[data-chapter="2"]');
        await p.click("[data-cinematics]");
        await p.waitForSelector('[data-replay="late"]');
        assert.equal(await p.evaluate(()=>window.opens),2);
        assert.deepEqual(errors,[]);
        console.log("return passed");return {first:true};
      }
      await p.waitForSelector("#cr-break-room[open]");
      if(first)await p.click('[data-station="clock"]');
      else{
        await p.click("[data-cinematics]");
        await p.click('[data-replay="' + replay + '"]');
      }
      const cut=p.locator(manager?'#cr-cup-scene[data-scene="'+cue+'"]':dennis?'#cr-cup-scene[data-scene="gary"]':snacks?'#cr-cup-scene[data-scene="refreshments"]':lift?'#cr-cup-scene[data-scene="travel"]':road?'#cr-cup-scene[data-scene="road"]':award?'#cr-cup-scene[data-scene="award"]':'#cr-cup-scene[data-scene="principle"]');
      await cut.waitFor();
      const at=async id=>p.waitForSelector('#cr-cup-scene[data-shot="'+id+'"]',{timeout:38000});
      if(mode==="early")await p.keyboard.press("Escape");
      if(mode==="mid"){if(zeroTolerance)await at("blocked");else if(late)await at("assignment");else if(manager)await cut.locator(".cs-words span").filter({hasText:"That was organic."}).waitFor();else await at(dennis?"bite":snacks?"service":lift?"glasses_sync":road?"boarding":award?"overtime":"principles");await cut.locator("button").click();}
      if(mode==="last"){
        const skipped=await cut.evaluate((dialog,[award,road,lift,snacks,dennis,manager,late,zeroTolerance])=>new Promise(resolve=>{
          const watcher=new MutationObserver(()=>{
            if(dialog.dataset.shot!== (zeroTolerance?"lockdown":late?"caught":manager?"classified":dennis?"tuesday":snacks?"blue":lift?"rooftop_title":road?"dispatch":award?"portrait":"apology"))return;
            watcher.disconnect();
            setTimeout(()=>{
              const active=dialog.open;
              dialog.querySelector("button").click();
              resolve(active&&!dialog.isConnected);
            },zeroTolerance?2100:late?640:manager?9790:dennis?1280:snacks?1210:lift?2490:road?1350:award?2300:2900);
          });
          watcher.observe(dialog,{attributes:true,attributeFilter:["data-shot"]});
          dialog.addEventListener("close",()=>resolve(false),{once:true});
        }),[award,road,lift,snacks,dennis,manager,late,zeroTolerance]);
        assert.equal(skipped,true);
      }
      if(mode==="loss"){
        await at(zeroTolerance?"checkpoint":late?"trophy":manager?"banana":dennis?"manager":snacks?"policy":lift?"enter":road?"manifest":award?"attendance":"whitewalls");
        await cut.locator("canvas").evaluate(c=>c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
      }
      if(mode==="resume"){
        await at(zeroTolerance?"compromised":late?"assignment":manager?"organic":dennis?"bite":snacks?"service":lift?"glasses_sync":road?"boarding":award?"overtime":"thisWeek");
        const hide=hidden=>p.evaluate(hidden=>{
          Object.defineProperty(document,"hidden",{configurable:true,value:hidden});
          document.dispatchEvent(new Event("visibilitychange"));
          return document.querySelector("#cr-cup-scene").dataset.shot;
        },hidden);
        const before=await hide(true);
        await p.waitForTimeout(1250);assert.equal(await hide(false),before);
      }
      if(manager&&(first||defeat||mode==="cold"||mode==="full")){
        const id=zeroTolerance?"sixteen":late?"overtimeClock":first?"manager":defeat?({1:"inspection",2:"checklist",5:"shutter",10:"closing"})[defeat]:mode==="cold"?"refrigeration":"classified";
        await at(id);
        if(first)await cut.locator(".cs-title").filter({hasText:"PHASE "+mode.slice(5)}).waitFor({timeout:2500});
        await p.waitForTimeout(first?1030:1520);
        await p.screenshot({path:dir+mode+".png"});
      }else if(first||mode==="full"){
        if(dennis&&first){
          await at("manager");
          const line=mode==="retry"?"Again?":mode==="second"?"Second place":"You may address";
          await cut.locator(".cs-words span").filter({hasText:line}).waitFor({timeout:5000});
        }
        await at(dennis?(mode==="retry"?"manager":"vacancy"):snacks?"temptation":lift?"derg_reveal":road?"scan":award?"portrait":"dennis");await p.screenshot({path:dir+mode+".png"});
      }
      await cut.waitFor({state:"detached",timeout:40000});
      if(first){
        await p.waitForFunction(()=>location.search.includes("room=solo"));
        await p.waitForTimeout(3700);
        await p.screenshot({path:dir+(manager?mode+"-":"")+"arena.png"});
      }else{
        await p.waitForSelector('[data-replay="' + replay + '"]:focus');
        assert.deepEqual(await p.evaluate(()=>[window.rooms,localStorage.cartRaveCupSaveA,localStorage.cartRaveCupSaveB]),[2,raw,undefined]);
      }
      assert.equal(await p.evaluate(()=>window.opens),1);
      assert.deepEqual(errors,[]);
      console.log(mode,"passed");
      return {first};
    }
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
      if(expression && (imitation===0 || imitation===5)){
        await p.click("[data-cinematics]");
        await p.click('[data-replay="expression"]');
        await p.waitForSelector('#cr-cup-scene[data-shot="argument"]');
        if(imitation===5)await p.keyboard.press("Escape");
        await p.waitForSelector('[data-replay="expression"]:focus',{timeout:40000});
        assert.deepEqual(await p.evaluate(()=>[window.opens,window.rooms,localStorage.cartRaveCupSaveA,localStorage.cartRaveCupSaveB]),[1,2,raw,undefined]);
        assert.deepEqual(errors,[]);
        console.log(mode,imitation===5?"replay skip":"replay full");
      }
      console.log(mode,"preserved");
      return {imitation,phase:profile.gary.phase,losses:profile.gary.losses,focus:"clock"};
    }
    await enter();
    const scene=p.locator("#cr-cup-scene");
    await scene.waitFor();
    const wait=async (id,ms)=>{
      await p.waitForSelector('#cr-cup-scene[data-shot="'+id+'"]',{timeout:115000});
      await p.waitForTimeout(ms);
    };
    if(expression){
      await scene.locator("button").click();
      await p.waitForSelector('#cr-cup-scene[data-scene="expression"]');
    }
    if(mode==="early")await p.keyboard.press("Escape");
    if(mode==="loss"){
      await wait(expression?"argument":"sunset",1000);
      await scene.locator("canvas").evaluate(c=>c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
      await p.locator(expression?'[data-scene="expression"]':'[data-scene="opening"]').waitFor({state:"detached",timeout:3000});
    }
    if(mode==="mid"){
      await wait(expression?"inspection":"family",expression?750:2000);
      await p.screenshot({path:dir+"first.png"});
      await scene.locator("button").click();
    }
    if(mode==="resume"){
      await wait(expression?"defense":"transfer",1100);
      const hide=value=>p.evaluate(value=>{
        Object.defineProperty(document,"hidden",{configurable:true,value});
        document.dispatchEvent(new Event("visibilitychange"));
        return document.querySelector("#cr-cup-scene video")?.currentTime??document.querySelector("#cr-cup-scene").dataset.shot;
      },value);
      const t=await hide(true);
      await p.waitForTimeout(900);
      if(expression){
        assert.equal(await hide(false),t);
        await wait("welcome",50);
      }else{
      assert.ok(Math.abs(await hide(false)-t)<.05);
      await p.waitForFunction(t=>document.querySelector("#cr-cup-scene video").currentTime>t+.1,t,{timeout:4000});
      }
    }
    if(mode==="last"){
      // Schedule from the cut itself. Playwright round trips may take
      // longer than the remaining frames on a busy GPU.
      const didSkip=await p.evaluate(()=>new Promise(resolve=>{
        const dialog=document.querySelector("#cr-cup-scene");
        const observer=new MutationObserver(()=>{
          if(!["confirmed","coffee"].includes(dialog.dataset.shot))return;
          observer.disconnect();
          setTimeout(()=>{
            const open=dialog.open;
            dialog.querySelector("button").click();
            resolve(open && !dialog.isConnected);
          },dialog.dataset.shot==="coffee"?1950:2700);
        });
        observer.observe(dialog,{attributes:true,attributeFilter:["data-shot"]});
        dialog.addEventListener("close",()=>resolve(false),{once:true});
      }));
      assert.equal(didSkip,true);
    }
    if(!expression){
      await p.locator('#cr-cup-scene[data-scene="expression"] button').click({timeout:115000});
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
    assert.equal(state.rooms,1);assert.equal(state.opens,2);assert.equal(state.focus,"clock");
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
  const modes=process.argv.slice(2).filter(a=>a!=="--zero-tolerance"&&a!=="--late"&&a!=="--manager"&&a!=="--expression"&&a!=="--principle"&&a!=="--award"&&a!=="--road"&&a!=="--lift"&&a!=="--refreshments"&&a!=="--dennis");
  const list=modes.length?modes:zeroTolerance?["early","mid","last","loss","resume","full"]:late?["return","early","mid","last","loss","resume","full"]:manager?["phase1","phase2","phase3","cold","defeat1","defeat2","defeat5","defeat10","early","mid","loss","last","resume","full"]:dennis?["match","second","retry","early","mid","loss","last","resume","full"]:principle||award||road||lift||snacks||dennis?["match","early","mid","last","loss","resume","full"]:["full","resume","last","mid","loss","early"];
  const out=[];
  // The opening may own both WebGL stages for the door cut. Keep the
  // six fresh profiles from compiling up to twelve scenes simultaneously.
  const batch=expression||late||zeroTolerance?list.length:3;
  for(let i=0;i<list.length;i+=batch)out.push(...await Promise.allSettled(list.slice(i,i+batch).map(run)));
  for(const [i,r] of out.entries()){
    if(r.status==="rejected"){console.error(list[i],r.reason);process.exitCode=1;continue}
    const prior=results.find(r=>r.state.saves);
    if(r.value.saves&&prior)assert.deepEqual(r.value,prior.state);
    results.push({mode:list[i],state:r.value});
  }
  if(!modes.length&&!principle&&!award&&!road&&!lift&&!snacks&&!dennis&&!manager){
    for(let i=0;i<=5;i++)results.push({mode:"saved"+i,state:await run("saved"+i)});
  }
  await writeFile(dir+(modes.length?"partial":"outcomes")+".json",JSON.stringify(results,null,2));
}finally{await browser.close();await server.close()}
