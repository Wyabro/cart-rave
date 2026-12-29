// Isolated Chrome Solo. Inject staging into a private Vite server only.
// node scripts/night-shift-contacts.mjs <new folder> [current] [video]
import { createServer } from "vite";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const [dir, variant = "current", mode] = process.argv.slice(2);
if (!dir || !["current"].includes(variant)) throw Error("Specify output folder and layout");
mkdirSync(dir);
const video = mode === "video";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const scenarios = [];
for (const speed of [16, 23, 27]) {
  for (const s of [-1, 1]) {
    scenarios.push({ id: "side" + s + "-" + speed, x: 0, z: 29*s, dx: 0, dz: s, speed });
    for (const t of [-1, 1]) scenarios.push({ id: "corner" + s + "," + t + "-" + speed,
      x: 24*s, z: 24*t, dx: s*Math.SQRT1_2, dz: t*Math.SQRT1_2, speed });
    scenarios.push({ id: "open" + s + "-" + speed, x: 29*s, z: 23, dx: s, dz: 0, speed });
  }
}
for (const s of [-1, 1]) {
  for (const [route,x,z,dx,dz] of [["side",30,24,0,-1], ["face",10,0,1,0], ["corner",14,22,1,-1]]) {
    for (const pace of ["slow","drive","boost"]) scenarios.push({
      id: route + "-" + pace + s, x:x*s, z, dx:dx*s, dz, drive:true, pace,
    });
  }
  scenarios.push({ id:"fan-ram"+s, x:0, z:-3*s, dx:0, dz:s, speed:27, elapsed:13350 });
}
for (const [id,x,elapsed] of [["idle",0,500],["pull",8,10000],["launch",0,13500],["outside",6,13500]])
  scenarios.push({ id, x, z:0, dx:0, dz:-1, elapsed });
for (const s of [-1, 1]) {
  for (const pace of ["slow","drive","boost"]) scenarios.push({
    id: "mirror-" + pace + s, x:30*s, z:-24, dx:0, dz:1, drive:true, pace,
  });
}
// Start from rest. Charge outside the intake and drive into a bot on the grille.
scenarios.push({ id:"player-ram", x:0, z:-11.6, dx:0, dz:1, elapsed:12139 });
scenarios.push({ id:"escape", x:0, z:8, dx:0, dz:1, elapsed:10000 });
const clips = ["side-1-23", "fan-ram1", "side-drive1", "corner-boost1", "pull",
  "mirror-boost-1", "player-ram", "escape"];

// Preserve the host collision, award, fall and respawn paths. Disable random NPC actions.
function install(ctx, game, flow, physics, entities) {
  const { physics: deps, gameFlow } = ctx.deps;
  const carts = deps.getAllCartsRef();
  if (carts.length !== 4 || deps.getLocalCart() !== carts[0] || !deps.isHost()) throw Error("Expected Solo host");
  const dt = deps.CONFIG.fixedTimeStep;
  const cb = deps.getSimulationCallbacks(true);
  const fire = cb.onAcLauncherFired;
  let test, row, start, target, active = false;
  const idle = () => ({ forward: 0, turn: 0, boostHeld: false });
  cb.getAiAxis = idle;
  cb.getAxis = () => {
    if (!active) return idle();
    const t = performance.now() - start;
    if (test.id === "player-ram")
      return { forward: t >= 995 && t < 1400 ? 1 : 0, turn: 0, boostHeld: t < 995 };
    if (test.id === "escape")
      return { ...idle(), forward: t >= 200 && t < 1500 && target.body.translation().z < 12 ? 1 : 0 };
    if (!test.drive) return idle();
    const slow = test.pace === "slow";
    const v = carts[0].body.linvel();
    const drive = t < (slow ? 2420 : 1500)
      && (!slow || Math.hypot(v.x,v.z) < 7.5);
    return { ...idle(), forward: drive ? 1 : 0 };
  };
  gameFlow.maybeTriggerNpcOpportunisticRamBoost = () => {};
  gameFlow.maybeTriggerNpcOpportunisticHop = () => {};
  cb.onAcLauncherFired = (id, cart) => {
    if (active && cart === target) {
      row.fires.push(id);
      row.fireMs = Math.round(performance.now() - start);
    }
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
  function setup(s) {
    active = false;
    test = s;
    target = carts[s.id === "player-ram" ? 1 : 0];
    row = { id: s.id, fires: [], peak: 0, threshold: deps.CONFIG.fall.yThreshold };
    const yaw = Math.atan2(-s.dx, -s.dz);
    game.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
    game.clearAllHits();
    place(carts[0], s.x, s.z, yaw);
    if (s.id === "player-ram") place(carts[1], 0, 0, yaw);
    else place(carts[1], s.speed ? s.x - s.dx*4 : 9, s.speed ? s.z - s.dz*4 : 12, yaw);
    place(carts[2], 8, -12, 0);
    place(carts[3], -8, -12, 0);
  }
  function go(s) {
    setup(s);
    start = performance.now();
    game.setRoundStartedAtMs(performance.timeOrigin + start - (s.elapsed ?? 500));
    if (s.pace === "boost") cb.triggerRamBoost(carts[0], start, { instant: true });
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
    const c = target, p = c.body.translation(), v = c.body.linvel();
    if (test.id === "escape") {
      row.nearest = Math.min(row.nearest ?? Infinity, +p.z.toFixed(2));
      if (p.z > 10) row.escapeMs ??= t;
    }
    if (test.id === "player-ram") {
      if (carts[0].ramBoostActiveUntilMs > performance.now()) row.boostMs ??= t;
      row.attacker ??= game.getLastHitBy().get(c.slotIndex)?.attackerSlotIndex;
    }
    if (c.lastRammedAtMs != null && c.lastRammedAtMs >= start) row.hit ??= t;
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 36) row.edge ??= t;
    if (p.y < -2) row.entry ??= t;
    if (c.respawnAtMs != null) row.ko ??= t;
    else if (row.ko != null) row.back ??= t;
    if (row.peak > 9 && p.y < .5 && v.y < 1) row.returnMs ??= t;
    if (row.ko == null) {
      row.peak = Math.max(row.peak, +p.y.toFixed(2));
      if (test.drive && row.peak > 4 && Math.abs(v.y) < 1 && p.y < 3.9 && !row.land)
        row.land = [p.x, p.y, p.z].map(n => +n.toFixed(2));
      row.end = [p.x, p.y, p.z].map(n => +n.toFixed(2));
    }
    row.score = game.getRoundState().scores[test.id === "player-ram" ? 0 : 1];
  }
  function batch(list) {
    let now = performance.now();
    performance.now = () => now;
    const out = [];
    try {
      for (const s of list) {
        go(s);
        for (let i = 0; i < (s.speed ? 420 : 500); i++) {
          now += dt * 1000;
          ctx.loopState.accumulator = dt;
          physics(ctx.loopState, deps, { now, dt });
          flow(gameFlow, { ...ctx.makePhaseContext(dt), now, dt, roundNowMs: performance.timeOrigin + now });
          observe();
          if (row.back != null) break;
          if (s.speed && !s.elapsed && i >= 150 && row.edge == null && row.entry == null) break;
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
  // Keep the optional localhost-only mobile console off the network and out of the clip.
  await page.route("https://unpkg.com/eruda", r => r.fulfill({ contentType: "application/javascript", body: "" }));
  page.on("pageerror", e => result.errors.push(e.message));
  page.on("console", msg => { if (msg.type() === "error") result.errors.push(msg.text().slice(0, 250) + " " + msg.location().url); });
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
      await page.waitForTimeout(id === "player-ram" ? 6900 : id === "escape" ? 4200 : 3650);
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
      if (s.id === "player-ram") {
        assert.equal(row.attacker, 0, row.id);
        assert.deepEqual(row.fires, ["center-fan"]);
        assert.ok(row.boostMs < row.hit && row.hit < row.fireMs && row.fireMs < row.edge, row.id);
        assert.ok(row.peak > 30 && row.edge < row.entry && row.entry < row.ko, row.id);
        assert.ok(row.score > 0 && row.back > row.ko, row.id);
      } else if (s.speed) {
        assert.ok(row.hit != null, row.id);
        if (s.speed === 27 || (s.speed === 23 && !s.id.startsWith("corner")))
          assert.ok(row.ko != null, row.id);
        if (row.ko != null) {
          assert.equal(row.score, 2, row.id);
          if (s.elapsed) {
            assert.deepEqual(row.fires, ["center-fan"]);
            assert.ok(row.peak > 30 && row.hit < row.edge && row.edge < row.entry, row.id);
          } else assert.ok(row.ko - row.entry >= 650 && row.ko - row.entry <= 750, row.id);
          assert.ok(row.back - row.ko >= 999 && row.back - row.ko <= 1018, row.id);
        }
      } else if (s.drive) {
        if (s.pace === "slow") {
          assert.ok(row.ko == null && Math.abs(row.end[1] - 3.37) < 0.15, row.id);
        } else {
          assert.ok(row.peak > 4.5, row.id);
          if (s.dx === 0) assert.ok(row.ko == null && row.land && row.land[2] * s.dz > 0, row.id);
          if (s.pace === "boost") {
            const normal = result.rows.find(r => r.id === row.id.replace("boost", "drive"));
            assert.ok(row.peak > normal.peak + 0.25, row.id);
          }
        }
      } else {
        if (row.id === "escape") {
          assert.ok(row.nearest < s.z - 0.25 && row.escapeMs < 2500 && row.end[2] > 10, row.id);
        }
        if (row.id === "launch") assert.ok(Math.abs(row.returnMs - 3700) <= 100, row.id);
        assert.equal(row.fires.length, ["launch","pull"].includes(row.id) ? 1 : 0, row.id);
        assert.ok(row.ko == null, row.id);
      }
    }
  }
} finally {
  writeFileSync(resolve(dir, "report.json"), JSON.stringify(result, null, 2));
  await browser?.close();
  await server.close();
}
