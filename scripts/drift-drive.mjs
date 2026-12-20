// Staged Solo check. Use real keyboard events and the browser gamepad polling path.
import { createServer } from "vite";
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const dir = process.argv[2];
const level = process.argv[3] ?? "rooftop";
mkdirSync(dir, { recursive: true });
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
      const p = [{x:turn<0?-12:12,y:0.39,z:19},{x:-18,y:0.4,z:4},{x:18,y:0.4,z:4},{x:-18,y:0.4,z:-12}][i];
      const q = {x:0,y:0,z:0,w:1};
      cart.body.setTranslation(p,true);
      cart.body.setRotation(q,true);
      cart.prevPosition = p;
      cart.prevRotation = q;
    }
    trace.length = 0;
    window.driveChimes = 0;
    window.driveSpark = null;
  }
  function sample() {
    const v = c.body.linvel();
    trace.push({ t:Date.now(), mix:c.driftMix, side:c.driftSide, speed:Math.hypot(v.x,v.z),
      spark:window.driveSpark, chimes:window.driveChimes, lean:window.driveLean,
      powered:c.boostPoweredExit, scale:c.mesh.scale.y, y:c.body.translation().y,
      hop:c.lastHopAtMs, active:c.ramBoostActiveUntilMs > performance.now(), charge:c.isChargingBoost,
      label:document.querySelector(".hud-boost-label")?.textContent });
  }
  async function record() {
    const sink = howler.ctx.createMediaStreamDestination();
    howler.masterGain.connect(sink);
    const rec = new MediaRecorder(sink.stream);
    const chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    rec.start();
    window.stopDriveAudio = () => new Promise(resolve => {
      rec.onstop = async () => {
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
  plugins:[{ name:"drift-drive", enforce:"pre", config(config) { config.server.watch = null; }, transform(code,id) {
    if (id.endsWith("/src/effects/driftFeedback.js")) {
      code = code.replace("const charging = !!cart", "window.driveSpark = null; const charging = !!cart");
      return code.replace('playSfx("driftReady");', '$& window.driveChimes = (window.driveChimes ?? 0) + 1;')
        .replace("mesh.parent?.add(sparks);", "$& window.driveSpark = { gold, flash, trail, at: performance.now() };")
        .replace("const bodyPose =", "window.driveLean = !!body; const bodyPose =");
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
    const page = await browser.newPage({viewport:size,recordVideo:{dir,size}});
    const result = {level,rows:[],errors:[]};
    page.on("pageerror", e => result.errors.push(e.message));
    page.on("console", m => { if(m.type()==="error") console.error(m.text().slice(0,180)); });
    await page.addInitScript(level => {
      Object.assign(localStorage,{cartRaveUsername:"DriveTest",cartRaveBootSeen:"1",cartRaveHowToSeen:"1",
        cartRaveLevel:level,cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"false"});
      window.pad = {id:"Standard gamepad", mapping:"standard",index:0,connected:true,axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({value:0,pressed:false,touched:false}))};
      navigator.getGamepads = () => window.padOn ? [window.pad] : [];
    }, level);
    await page.goto(server.resolvedUrls.local[0]+"?room=solo&level="+level+"&preset=high&diag=1&analytics=off");
    await page.waitForFunction(()=>window.drive,null,{timeout:85000});
    await page.keyboard.press("ArrowUp");
    result.audioStart = await page.evaluate(()=>window.drive.record());
    for (const [name,turn] of [["keyboard",1],["straight",0],["stick",-0.54],["pad",1]]) {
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
        // Deliver both keys in one browser task, with no easing frame between.
        await page.evaluate(() => {
          for (const code of ["KeyA", "ShiftLeft", "Space"]) {
            document.body.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true }));
          }
          document.body.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", bubbles: true }));
        });
      }
      await page.waitForTimeout(340);
      if (pad) await page.evaluate(()=>{window.pad.axes.fill(0);window.pad.buttons[0].pressed=false;});
      else { await page.keyboard.up("a"); await page.keyboard.up("w"); }
      if (pad) await page.waitForTimeout(1440);
      else await page.waitForFunction(() => window.driveSpark?.gold || window.drive.trace.at(-1)?.active);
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
      if (name !== "keyboard") assert.ok(first.t < up, name+" should fire before button release");
      else assert.ok(first.t >= up && first.powered, "keyboard release on gold");
      assert.equal(trace.at(-1).chimes, 1, name+" one cue");
      if (name !== "straight") {
        assert.ok(trace.some(f => f.lean), name+" chassis");
        assert.ok(trace.some(f => f.spark?.gold && !f.active && f.label === "POWER"), name+" ready");
        assert.ok(trace.some(f => f.spark?.trail > 0 && f.powered), name+" exit");
      }
      assert.equal(trace.filter((f,i)=>f.active && !trace[i-1]?.active && f.t>=stamp).length,1,name+" single burst");
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
