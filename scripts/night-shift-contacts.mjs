// Isolated Chrome Solo. Inject staging into a private Vite server only.
// node scripts/night-shift-contacts.mjs <new folder> [before|current|strong|moderate] [video]
import { createServer } from "vite";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const [dir, variant = "current", mode] = process.argv.slice(2);
if (!dir || !["before", "current", "strong", "moderate"].includes(variant)) throw Error("Specify output folder and layout");
mkdirSync(dir);
const video = mode === "video";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const scenarios = [];
for (const speed of [16, 23, 27]) {
  for (const s of [-1, 1]) {
    scenarios.push({ id: "side" + s + "-" + speed, x: 0, z: 29*s, dx: 0, dz: s, speed });
    for (const t of [-1, 1]) scenarios.push({ id: "corner" + s + "," + t + "-" + speed,
      x: 24*s, z: 24*t, dx: s*Math.SQRT1_2, dz: t*Math.SQRT1_2, speed });
    scenarios.push({ id: "open" + s + "-" + speed, x: 29*s, z: 12, dx: s, dz: 0, speed });
  }
}
for (const s of [-1, 1]) {
  for (const offset of [-2.3, 0, 2.3, 2.7]) {
    scenarios.push({ id: "route" + s + "/" + offset, x: 13*s + offset, z: 23*s, dx: 10*s-offset, dz: -22*s, vent: true });
  }
  for (const [name, dx, dz] of [["straight", 0, -1], ["angled", 1, -1]]) {
    scenarios.push({ id: name + s, x: 13*s, z: 23*s, dx: dx*s, dz: dz*s, vent: true });
  }
  scenarios.push({ id: "ramp" + s, x: 23*s, z: -30*s, dx: 0, dz: s, drive: true });
}
for (const offset of [0, 2.3, 2.7]) scenarios.push({ id: "center/" + offset, x: offset, z: 0, dx: 0, dz: -1, vent: true });
const clips = ["side-1-23", "corner1,-1-27", "route1/2.3", "ramp1", "open1-23"];

// Preserve the host collision, award, fall and respawn paths. Disable random NPC actions.
function install(ctx, game, flow, physics, entities) {
  const { physics: deps, gameFlow } = ctx.deps;
  const carts = deps.getAllCartsRef();
  if (carts.length !== 4 || deps.getLocalCart() !== carts[0] || !deps.isHost()) throw Error("Expected Solo host");
  const dt = deps.CONFIG.fixedTimeStep;
  const cb = deps.getSimulationCallbacks(true);
  const fire = cb.onAcLauncherFired;
  const zero = { x: 0, y: 0, z: 0 };
  let test, row, start, active = false;
  const idle = () => ({ forward: 0, turn: 0, boostHeld: false });
  cb.getAiAxis = idle;
  cb.getAxis = () => active && test.drive && performance.now() - start < 1500 ? { ...idle(), forward: 1 } : idle();
  gameFlow.maybeTriggerNpcOpportunisticRamBoost = () => {};
  gameFlow.maybeTriggerNpcOpportunisticHop = () => {};
  cb.onAcLauncherFired = (id, cart) => {
    if (active && cart === carts[0]) row.fires.push(id);
    fire?.(id, cart);
  };
  function place(cart, x, z, yaw, y = 0.39) {
    if (cart.isShattering || cart._shatterState) entities.doRespawn(cart);
    entities.resetCartTransientState(cart);
    cart._acLauncherState = null;
    const p = { x, y, z }, q = { x: 0, y: Math.sin(yaw/2), z: 0, w: Math.cos(yaw/2) };
    cart.body.setTranslation(p, true);
    cart.body.setRotation(q, true);
    cart.prevPosition = p;
    cart.prevRotation = q;
  }
  function setup(s, warmup = true) {
    active = false;
    test = s;
    row = { id: s.id, fires: [], peak: 0, threshold: deps.CONFIG.fall.yThreshold };
    const yaw = Math.atan2(-s.dx, -s.dz);
    game.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
    place(carts[0], s.x, warmup && s.vent ? s.z + Math.sign(s.z)*3 : s.z, yaw);
    place(carts[1], s.speed ? s.x - s.dx*4 : 9, s.speed ? s.z - s.dz*4 : 12, yaw);
    place(carts[2], 8, -12, 0);
    place(carts[3], -8, -12, 0);
  }
  function go(s) {
    setup(s, false);
    start = performance.now();
    active = true;
    if (s.speed === 27) {
      cb.triggerRamBoost(carts[1], start, { instant: true });
      if (!(carts[1].ramBoostActiveUntilMs > start)) throw Error("Missing boost");
    }
    if (s.speed) carts[1].body.setLinvel({ x: s.dx*s.speed, y: 0, z: s.dz*s.speed }, true);
  }
  function observe() {
    if (!active) return;
    const t = Math.round(performance.now() - start);
    const c = carts[0], p = c.body.translation(), v = c.body.linvel();
    if (c.lastRammedAtMs != null && c.lastRammedAtMs >= start) row.hit ??= t;
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 36) row.edge ??= t;
    if (p.y < -2) row.entry ??= t;
    if (c.respawnAtMs != null) row.ko ??= t;
    else if (row.ko != null) row.back ??= t;
    if (row.ko == null) {
      row.peak = Math.max(row.peak, +p.y.toFixed(2));
      if (test.vent && row.peak > 4 && Math.abs(v.y) < 1 && p.y < 3.9 && !row.land)
        row.land = [p.x, p.y, p.z].map(n => +n.toFixed(2));
      row.end = [p.x, p.y, p.z].map(n => +n.toFixed(2));
    }
    row.score = game.getRoundState().scores[1];
  }
  function batch(list) {
    let now = performance.now();
    performance.now = () => now;
    const out = [];
    try {
      for (const s of list) {
        go(s);
        for (let i = 0; i < (s.speed ? 270 : 210); i++) {
          now += dt * 1000;
          ctx.loopState.accumulator = dt;
          physics(ctx.loopState, deps, { now, dt });
          flow(gameFlow, { ...ctx.makePhaseContext(dt), now, dt, roundNowMs: performance.timeOrigin + now });
          observe();
          if (row.back != null) break;
          if (s.speed && i >= 150 && row.edge == null && row.entry == null) break;
        }
        out.push(row);
        if (game.getRoundState().phase !== "running") throw Error("Round ended during batch");
      }
      return out;
    } finally { active = false; delete performance.now; }
  }
  return { setup, go, observe, batch, result: () => row };
}

const server = await createServer({
  server: { host: "127.0.0.1", open: false, watch: null, hmr: false }, logLevel: "error",
  plugins: [{ name: "night-contacts", enforce: "pre", transform(code, id) {
    if (variant === "before" && /\/src\/levels\/(rooftop|nightShiftVisuals|nightShiftMaterials)\.js$/.test(id))
      return git("show", "266517fd:" + id.slice(id.lastIndexOf("/src/") + 1));
    if (variant === "strong" && id.endsWith("/src/levels/rooftop.js"))
      return code.replace("horizontalSpeed: 27,", "horizontalSpeed: 38,").replace("verticalSpeed: 20,", "verticalSpeed: 25,");
    if (variant === "moderate" && id.endsWith("/src/levels/rooftop.js"))
      return code.replace("horizontalSpeed: 27,", "horizontalSpeed: 31,");
    if (!id.endsWith("/src/orchestration/gameBoot.js")) return;
    const anchor = "const physicsStep = runPhysicsStep(";
    if (!code.includes(anchor)) throw Error("Review host hook");
    return 'import * as contactEntities from "../entities.js";\n' + code.replace(anchor, `
      if (GameState.getRoundState().phase === "running") {
        window.contactTest ??= (${install})(gameCtx, GameState, updateGameFlow, runPhysicsStep, contactEntities);
        window.contactTest.observe();
      }
    ` + anchor);
  } }],
});
let browser;
const result = { variant, head: git("rev-parse", "HEAD"), errors: [], rows: [] };
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  const viewport = { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport, ...(video ? { recordVideo: { dir, size: viewport } } : {}) });
  const recording = page.video();
  page.on("pageerror", e => result.errors.push(e.message));
  page.on("console", msg => { if (msg.type() === "error") result.errors.push(msg.text().slice(0, 250)); });
  const tier = video ? "high" : "low";
  await page.addInitScript(t => Object.assign(localStorage, {
    cartRaveUsername: "DriveTest", cartRaveBootSeen: "1", cartRaveHowToSeen: "1",
    cartRaveQualityTier: t, cartRaveTierMigration: "2", cartRaveMuted: "true", cartRaveLevel: "rooftop",
  }), tier);
  await page.goto(server.resolvedUrls.local[0] + "?room=solo&diag=1&analytics=off&level=rooftop&preset=" + tier);
  await page.waitForFunction(() => window.contactTest, null, { timeout: 75000 });
  result.runtime = await page.evaluate(() => ({ tier: window.__ccDiag.snapshot("runtime").qualityTier,
    round: window.__ccDiag.snapshot("round"), camera: window.__ccDiag.snapshot("camera").mode }));
  if (result.runtime.tier !== tier || result.runtime.round.levelId !== "rooftop") throw Error("Wrong setup");
  if (video) {
    for (const id of clips) {
      const s = scenarios.find(c => c.id === id);
      await page.evaluate(s => window.contactTest.setup(s), s);
      await page.waitForTimeout(1450);
      const stamp = await page.evaluate(s => { window.contactTest.go(s); return Date.now(); }, s);
      await page.waitForTimeout(3650);
      result.rows.push({ stamp, ...await page.evaluate(() => window.contactTest.result()) });
    }
    result.end = await page.evaluate(() => Date.now());
  } else result.rows = await page.evaluate(list => window.contactTest.batch(list), scenarios);
  await page.close();
  if (recording) await recording.saveAs(resolve(dir, "drive.webm"));
  console.table(result.rows);
  if (result.errors.length) throw Error(result.errors.join("\n"));
  if (!video && variant === "current") {
    for (const row of result.rows) {
      const s = scenarios.find(c => c.id === row.id);
      if (s.speed) {
        assert.ok(row.hit != null, row.id);
        if (s.speed === 27 || (s.speed === 23 && !s.id.startsWith("corner")))
          assert.ok(row.ko != null, row.id);
        if (row.ko != null) {
          assert.equal(row.score, 2, row.id);
          assert.ok(row.ko - row.entry >= 650 && row.ko - row.entry <= 750, row.id);
          assert.ok(row.back - row.ko >= 999 && row.back - row.ko <= 1018, row.id);
        }
      } else if (s.drive) {
        assert.ok(row.peak >= 3.7 && row.ko == null, row.id);
      } else {
        assert.equal(row.fires.length, s.id.endsWith("/2.7") ? 0 : 1, row.id);
        assert.ok(row.ko == null, row.id);
        if (row.fires.length && s.id.startsWith("route"))
          assert.ok(row.land?.[1] > 3.6 && Math.abs(row.land[0] - 23 * Math.sign(s.x)) < 5
            && Math.abs(row.land[2]) < 5, row.id);
      }
    }
  }
} finally {
  writeFileSync(resolve(dir, "report.json"), JSON.stringify(result, null, 2));
  await browser?.close();
  await server.close();
}
