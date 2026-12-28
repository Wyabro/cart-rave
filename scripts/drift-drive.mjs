// Staged Solo check. Use real keyboard events and the browser gamepad polling path.
import { createServer } from "vite";
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const dir = process.argv[2];
const trial = process.argv[3] === "--hop-trial";
const airTurn = trial || process.argv[3] === "--air-turn" ? await import("./air-turn.mjs") : null;
if (process.argv[3] === "--study") throw Error("The slide study is archived at c946f892. Use --air-turn for current steering.");
const level = process.argv[4] ?? "rooftop";
mkdirSync(dir,{recursive:true});
function install(ctx, entities, audio, howler) {
  const deps = ctx.deps.physics, carts = deps.getAllCartsRef();
  const c = deps.getLocalCart();
  const cb = deps.getSimulationCallbacks(true);
  cb.getAiAxis = () => ({ forward: 0, turn: 0, boostHeld: false });
  ctx.deps.gameFlow.maybeTriggerNpcOpportunisticRamBoost = () => {};
  ctx.deps.gameFlow.maybeTriggerNpcOpportunisticHop = () => {};
  const trace = [];
  function reset(turn) {
    for (const [i, cart] of carts.entries()) {
      if (cart.isShattering || cart._shatterState) entities.doRespawn(cart);
      entities.resetCartTransientState(cart);
      const p = (location.search.includes("level=classicRecord")
        ? [{x:turn<0?-12:12,y:0.39,z:19},{x:-18,y:0.4,z:4},{x:18,y:0.4,z:4},{x:-18,y:0.4,z:-12}]
        : [{x:turn<0?-8:8,y:0.39,z:29},{x:-26,y:0.4,z:21},{x:26,y:0.4,z:21},{x:-29,y:0.4,z:-18}])[i];
      const q = {x:0,y:0,z:0,w:1};
      cart.body.setTranslation(p,true);
      cart.body.setRotation(q,true);
      cart.prevPosition = p;
      cart.prevRotation = q;
    }
    trace.length = 0;
  }
  function sample() {
    const v = c.body.linvel();
    trace.push({ t:Date.now(), air:!!c.hopAirborne, speed:Math.hypot(v.x,v.z),
      hop:c.lastHopAtMs, active:c.ramBoostActiveUntilMs > performance.now(), charge:c.isChargingBoost,
      label:document.querySelector(".hud-boost-label")?.textContent });
  }
  async function record(video = false) {
    const sink = howler.ctx.createMediaStreamDestination();
    howler.masterGain.connect(sink);
    const canvas = [...document.querySelectorAll("canvas")].sort((a,b)=>b.width*b.height-a.width*a.height)[0];
    if (video) sink.stream.addTrack(canvas.captureStream(60).getVideoTracks()[0]);
    const rec = new MediaRecorder(sink.stream,{videoBitsPerSecond:14000000});
    const chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    rec.start();
    window.stopDriveAudio = () => new Promise(resolve => {
      rec.onstop = async () => {
        howler.masterGain.disconnect(sink);
        sink.stream.getTracks().forEach(track => track.stop());
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.readAsDataURL(new Blob(chunks));
      };
      rec.stop();
    });
    return Date.now();
  }
  return { reset, trace, sample, record, diagnostics: () => audio.getSfxPlayDiagnostics("boostReady") };
}
const server = await createServer({cacheDir:".diag-captures/hop-vite",server:{host:"127.0.0.1",hmr:false,open:false,port:0,strictPort:false},logLevel:"error",
  plugins:[trial && (await import("./hop-trial.mjs")).hopTrial(),{ name:"drift-drive", enforce:"pre", config(config) { config.server.watch = null; }, transform(code,id) {
    if (airTurn && id.endsWith("/src/simulation.js")) return airTurn.instrument(code);
    if (!id.endsWith("/src/orchestration/gameBoot.js")) return;
    return 'import * as stage from "../entities.js"; import * as sound from "../audioManager.js"; import { Howler as bus } from "howler";\n' +
      code.replace("frameCtx.physicsAlpha = physicsStep.alpha;", `$&
      if(GameState.getRoundState().phase==="running"){
        window.drive ??= (${install})(gameCtx,stage,sound,bus);
        window.drive.sample();
      }`);
  }}] });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({channel:"chrome",args:["--mute-audio","--enable-gpu","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"]});
  {
    const size = {width:1280,height:720};
    const page = await browser.newPage({viewport:size,recordVideo:airTurn ? undefined : {dir,size}});
    const result = {rows:[],errors:[]};
    page.on("pageerror", e => { console.error(e.stack); result.errors.push(e.message); });
    page.on("console", m => { if(m.type()==="error") console.error(m.text().slice(0,180)); });
    await page.addInitScript(level => {
      Object.assign(localStorage,{cartRaveUsername:"DriveTest",cartRaveBootSeen:"1",cartRaveHowToSeen:"1",
        cartRaveLevel:level,cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"false"});
      window.pad = {id:"Standard gamepad", mapping:"standard",index:0,connected:true,axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({value:0,pressed:false,touched:false}))};
      navigator.getGamepads = () => window.padOn ? [window.pad] : [];
    },level);
    await page.goto(server.resolvedUrls.local[0]+"?room=solo&level="+level+"&preset=high&diag=1&analytics=off");
    await page.waitForFunction(()=>window.drive,null,{timeout:85000});
    await page.keyboard.press("ArrowUp");
    if (airTurn) {
      await airTurn.compare(page,dir,trial);
      assert.deepEqual(result.errors,[]);
    } else {
      result.audioStart = await page.evaluate(()=>window.drive.record());
      for (const [name,turn] of [["keyboard",1],["stick",-0.54],["straight",0],["pad",1]]) {
        const pad = name !== "keyboard";
        await page.evaluate(([on,t])=>{window.padOn=on;window.drive.reset(t);},[pad,turn]);
        await page.waitForTimeout(1050);
        // A corner mark identifies the input start in the encoded browser video.
        const stamp = await page.evaluate(()=>{
          const mark = document.createElement("div");
          mark.style.cssText="position:fixed;left:0;top:0;width:10px;height:10px;background:white;z-index:2147483647";
          document.body.append(mark);
          setTimeout(()=>mark.remove(),200);
          return Date.now();
        });
        if (pad) await page.evaluate(()=>window.pad.axes[1]=-1);
        else await page.keyboard.down("w");
        await page.waitForTimeout(540);
        if (pad) await page.evaluate(t=>{
          window.pad.axes=[-t,-Math.sqrt(1-t*t),0,0];
          window.pad.buttons[7].value=1;
          window.pad.buttons[0].pressed=true;
        },turn);
        else {
          await page.keyboard.down("a");
          await page.keyboard.down("ShiftLeft");
          await page.keyboard.press("Space");
        }
        await page.waitForTimeout(340);
        if (pad) await page.evaluate(()=>{window.pad.axes.fill(0);window.pad.buttons[0].pressed=false;});
        else { await page.keyboard.up("a"); await page.keyboard.up("w"); }
        await page.waitForTimeout(1440);
        const up = await page.evaluate(()=>Date.now());
        if(pad) await page.evaluate(()=>window.pad.buttons[7].value=0);
        else await page.keyboard.up("ShiftLeft");
        await page.waitForTimeout(600);
        const trace = await page.evaluate(()=>window.drive.trace);
        result.rows.push({name,stamp,up,trace});
        console.log(name,trace.filter(f=>f.air).length,[...new Set(trace.map(f=>f.label))],trace.find(f=>f.active && f.t>=stamp)?.t-up);
      }
      result.sound = await page.evaluate(()=>window.drive.diagnostics());
      const audio = await page.evaluate(()=>window.stopDriveAudio());
      result.end = await page.evaluate(()=>Date.now());
      writeFileSync(dir+"/drive.json",JSON.stringify(result));
      writeFileSync(dir+"/drive-sound.webm",Buffer.from(audio,"base64"));
      await page.close();
      await page.video().saveAs(dir+"/drive.webm");
      assert.deepEqual(result.errors,[]);
      for (const {name,trace,stamp,up} of result.rows) {
        assert.ok(trace.some(f=>f.t>stamp && f.hop>trace[0].hop),name+" hop");
        assert.ok(trace.some(f=>f.air), name+" airborne");
        assert.ok(!trace.some(f=>["POWER","DRIFT","RAM"].includes(f.label)), name+" plain boost meter");
        assert.ok(trace.some(f=>f.active),name+" release");
        const first = trace.find(f=>f.active && f.t>=stamp);
        const charging = trace.find(f=>f.charge && f.t>=stamp);
        assert.ok(charging && first.t - charging.t >= 1350, name+" must not charge faster while turning");
        assert.ok(first.t < up, name+" should fire before button release");
        assert.equal(trace.filter((f,i)=>f.active && !trace[i-1]?.active && f.t>=stamp).length,1,name+" single burst");
      }
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
