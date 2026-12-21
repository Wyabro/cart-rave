// Staged Solo check. Use real keyboard events and the browser gamepad polling path.
import { createServer } from "vite";
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const dir = process.argv[2];
const trial = process.argv[3] === "--hop-trial";
const airTurn = trial || process.argv[3] === "--air-turn" ? await import("./air-turn.mjs") : null;
const study = process.argv[3] === "--study";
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
    trace.push({ t:Date.now(), mix:c.driftMix, side:c.driftSide, speed:Math.hypot(v.x,v.z),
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
  return { reset, trace, sample, record, diagnostics: () => audio.getSfxPlayDiagnostics("driftCaster") };
}
const server = await createServer({server:{host:"127.0.0.1",hmr:false,open:false},logLevel:"error",
  plugins:[trial && (await import("./hop-trial.mjs")).hopTrial(),{ name:"drift-drive", enforce:"pre", config(config) { config.server.watch = null; }, transform(code,id) {
    if (airTurn && id.endsWith("/src/simulation.js")) return airTurn.instrument(code);
    if (study && id.endsWith("/src/effects/driftFeedback.js")) {
      return 'export { beginDriftFeedback } from "/scripts/drift-study.js";';
    }
    if (study && id.endsWith("/src/frameVisuals.js")) {
      return code.replace("Effects.tickRamBoostStreakSpawners(allCarts, now, dt);", "")
        .replace("poseHop(driftDriver, now,", "poseHop(null, now,");
    }
    if (study && id.endsWith("/src/orchestration/cartOrchestration.js")) {
      return code.replace(/    animateCartBoostPulse\(cart.mesh, .*|    spawnRamBoostIgnitionBurst\(cart, .*|    punchBoostCamera\(camera, .*|    if \(powered\) AudioManager.playSfx.*/g, "");
    }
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
  browser = await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"]});
  {
    const size = {width:1280,height:720};
    const page = await browser.newPage({viewport:size,recordVideo:study || airTurn ? undefined : {dir,size}});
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
    } else if (study) {
      for (const mode of ["hop","drift","sparks","charge","release"]) {
        await page.evaluate(mode => {
          window.padOn = true;
          window.drive.reset(1);
          window.study = {mode,peak:0};
        },mode);
        await page.waitForTimeout(1050);
        await page.evaluate(()=>window.drive.record(true));
        await page.waitForTimeout(200);
        await page.evaluate(()=>window.pad.axes[1]=-1);
        await page.waitForTimeout(510);
        await page.evaluate(mode=>{
          window.pad.axes=mode==="hop" ? [0,-1,0,0] : [-0.78,-0.62,0,0];
          window.pad.buttons[7].value=Number(mode==="charge" || mode==="release");
          window.pad.buttons[0].pressed=true;
        },mode);
        await page.waitForTimeout(380);
        await page.evaluate(()=>{window.pad.axes.fill(0);window.pad.buttons[0].pressed=false;});
        await page.waitForTimeout(1140);
        await page.evaluate(()=>window.pad.buttons[7].value=0);
        const data = await page.evaluate(()=>window.stopDriveAudio());
        writeFileSync(dir+"/"+mode+".webm",Buffer.from(data,"base64"));
        const row = await page.evaluate(()=>({...window.study,trace:window.drive.trace}));
        result.rows.push(row);
        console.log(mode, JSON.stringify({...row,trace:row.trace.length}));
        writeFileSync(dir+"/study.json",JSON.stringify(result));
      }
      assert.deepEqual(result.errors,[]);
      for (const row of result.rows) {
        assert.ok(row.motion && row.landed,row.mode);
        if (row.mode==="sparks") assert.ok(row.peak>0);
        if (row.mode==="charge") assert.ok(row.ready);
        if (row.mode==="release") assert.ok(row.fired);
      }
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
        console.log(name,Math.max(...trace.map(f=>f.mix||0)),[...new Set(trace.map(f=>f.label))],trace.find(f=>f.active && f.t>=stamp)?.t-up);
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
        assert.equal(trace.some(f=>f.mix>0),name!=="straight",name);
        assert.ok(trace.some(f=>f.active),name+" release");
        const first = trace.find(f=>f.active && f.t>=stamp);
        assert.ok(first.t < up, name+" should fire before button release");
        assert.equal(trace.filter((f,i)=>f.active && !trace[i-1]?.active && f.t>=stamp).length,1,name+" single burst");
      }
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
