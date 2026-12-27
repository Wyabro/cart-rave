// Local, disposable Solo profiles. Run the real host loop without drawing during
// regulation. Each pilot drives the same nearest-rival policy as replay --fast.
import { createServer } from "vite";
import { chromium } from "playwright";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

function prepareCup(cup, { chapter, match }) {
  if (!chapter) return;
  cup.getCupScreenModel();
  cup.finishCupOpening();
  cup.changeCupDifficulty("easy");
  function fill(n, rival) {
    const slots = ["Pilot", "Karen", "Kevin", rival].map((name, i) => ({ name, kind: i ? "npc" : "human" }));
    for (let i = 0; i < n; i++) {
      const live = cup.launchCupMatch(i);
      cup.recordCupPodium({ attemptId: live.id, levelId: live.levelId, mode: "solo", slots,
        playerSlot: 0, winner: 0, scores: [5, 3, 2, 1] });
      cup.leaveCupMatch();
    }
  }
  if (chapter === 2) {
    fill(5, "Wayne");
    const { id: attemptId } = cup.launchBoss();
    for (const phase of [2, 3]) cup.recordBossCheckpoint({ attemptId, phase });
    cup.recordBossResult({ attemptId, phase: 3, won: true });
    cup.leaveCupMatch();
    cup.finishCupLate();
    cup.openNextChapter();
  }
  fill(match - 1, chapter === 2 ? "Greg" : "Wayne");
  const live = cup.launchCupMatch(match - 1);
  if (live?.rules !== "classic" || live.chapter !== chapter || live.difficulty !== "easy") throw Error("Cup setup failed");
}

function simulate(ctx, game, flow, physics, pilot, roof, difficulty, level, duration) {
  const req = window.matrixRequest;
  const deps = ctx.deps.physics;
  const carts = deps.getAllCartsRef();
  const local = deps.getLocalCart();
  const slots = deps.getNetSlots();
  const names = slots.map(s => s.name);
  if (!deps.isHost() || difficulty !== "easy" || level !== req.level || local?.slotIndex !== 0 ||
      carts.length !== 4 || slots.slice(1).some(s => s.kind !== "npc") ||
      (req.chapter && names.slice(1).join() !== "Karen,Kevin," + (req.chapter === 2 ? "Greg" : "Wayne"))) {
    throw Error(JSON.stringify({ req, level, difficulty, names }));
  }
  const dt = deps.CONFIG.fixedTimeStep;
  // A control uses the same cast, rules and loadout with the previous tempo.
  if (req.baseline) {
    for (const cart of carts) if (cart.cupRival) cart.cupDecisionScale = 1;
  }
  const tempo = carts[1].cupDecisionScale ?? 1;
  if (req.chapter && !req.baseline && tempo === 1) throw Error("Missing campaign tempo");
  const count = Math.round(duration / (1000 * dt));
  const stats = carts.map(c => ({ name: c.label, humanSteps: 0, rivalSteps: 0, activeSteps: 0,
    hits: 0, fallenSteps: 0, waitingSteps: 0, areas: {}, hitAreas: {} }));
  const falls = [];
  window.onFall = (e, p) => falls.push({ victim: e.victimSlotIndex, attacker: e.isKill ? e.attackerSlotIndex : null,
    x: Math.round(p.x), z: Math.round(p.z), points: e.reward.total });
  function area(p) {
    if (level !== "rooftop") return "station";
    if (roof.highRoofPlinths.some(d => Math.abs(d.x-p.x) <= d.width/2 && Math.abs(p.z) <= d.depth/2)) return "stage";
    if (roof.stageRamps.some(r => Math.abs(r.x-p.x) <= r.halfWidth && (p.z-r.toeZ)*(p.z-r.crestZ) <= 0)) return "ramp";
    return roof.acLaunchers.find(l => Math.abs(l.x-p.x) <= l.halfWidth && Math.abs(l.z-p.z) <= l.halfWidth)?.id ?? "deck";
  }
  const random = Math.random;
  let step = 0, seed = req.seed, botSeed = req.seed, steps = 0;
  // Separate AI decisions from the random draws made by effects and the HUD.
  window.botDraw = () => ((botSeed = (Math.imul(botSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const start = 60000;
  const clock = () => start + step * dt * 1000;
  const control = deps.getSimulationCallbacks(true);
  const axis = control.getAxis;
  control.getAxis = () => pilot(carts, local, step);
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  performance.now = clock;
  game.setRoundStartedAtMs(start + performance.timeOrigin);
  try {
    for (step = 1; step <= count; step++) {
      const now = clock();
      const before = game.getLastHitBy();
      ctx.loopState.accumulator = dt;
      steps += physics(ctx.loopState, deps, { now, dt }).substeps;
      for (const [slot, hit] of game.getLastHitBy()) {
        if (before.get(slot) === hit) continue;
        const s = stats[hit.attackerSlotIndex];
        const zone = area(carts[slot].body.translation());
        s.hits++;
        s.hitAreas[zone] = (s.hitAreas[zone] ?? 0) + 1;
      }
      for (const c of carts) {
        const s = stats[c.slotIndex];
        if (c.respawnAtMs != null) s.waitingSteps++;
        else if (c.fallEntryTimeMs != null) s.fallenSteps++;
        else {
          s.activeSteps++;
          const region = area(c.body.translation());
          s.areas[region] = (s.areas[region] ?? 0) + 1;
          if (c.aiTarget?.targetSlot === 0) s.humanSteps++;
          else if (c.aiTarget?.targetSlot != null) s.rivalSteps++;
        }
      }
      flow(ctx.deps.gameFlow, { ...ctx.makePhaseContext(dt), now, dt, roundNowMs: now + performance.timeOrigin });
    }
    const round = game.getRoundState();
    if (steps !== count || !stats[0].activeSteps) throw Error(JSON.stringify({ steps, count }));
    return { ...req, steps, dt, tempo, stats, falls, scores: round.scores };
  } finally {
    Math.random = random;
    control.getAxis = axis;
    delete performance.now;
    delete window.botDraw;
    delete window.onFall;
  }
}

function summarize(results) {
  const summary = [];
  for (const group of Object.values(Object.groupBy(results, row => row.id + row.tempo))) {
    const rows = group.toSorted((a, b) => a.seed - b.seed);
    const { id, tempo, dt } = rows[0];
    const bots = rows.flatMap(row => row.stats.slice(1));
    const falls = rows.flatMap(row => row.falls);
    const botSteps = key => bots.reduce((n, bot) => n + bot[key], 0);
    const pct = key => (100 * botSteps(key) / botSteps("activeSteps")).toFixed(1);
    const pilot = key => rows.reduce((n, row) => n + row.stats[0][key], 0);
    const pilotFalls = falls.filter(f => f.victim === 0);
    summary.push({ id, tempo, rounds: rows.length, playerPct: pct("humanSteps"), rivalPct: pct("rivalSteps"),
      hits: pilot("hits"), KOs: falls.filter(f => f.attacker === 0).length,
      allKOs: falls.filter(f => f.attacker != null).length, falls: pilotFalls.length,
      creditedAgainst: pilotFalls.filter(f => f.attacker != null).length,
      respawnSecPerRound: (pilot("waitingSteps") * dt / rows.length).toFixed(1),
      scores: rows.map(r => r.scores[0]).join("/") });
  }
  console.table(summary.toSorted((a, b) => a.id.localeCompare(b.id) || a.tempo - b.tempo));
}

const [output, trials = "4", jobs = "2", filter = ".*"] = process.argv.slice(2);
if (trials === "--report") {
  summarize(readFileSync(output, "utf8").trim().split("\n").map(line => JSON.parse(line)));
  process.exit(0);
}
if (!output || existsSync(output)) throw Error("Supply a new JSONL path");
const queue = [];
for (let n = 0; n < Number(trials); n++) {
  for (const [id, level, chapter, match] of [
    ["solo", "rooftop", 0, 0], ["wayne", "rooftop", 1, 4], ["greg", "rooftop", 2, 1], ["sundial", "zanzibar", 2, 3],
  ]) {
    if (!new RegExp(filter).test(id)) continue;
    for (const baseline of chapter ? [true, false] : [true]) {
      queue.push({ id, level, chapter, match, baseline, seed: 727 + n * 7291 });
    }
  }
}
if (!queue.length || !Number.isInteger(+jobs) || +jobs < 1) throw Error("No scenarios or invalid worker count");
function inject(code, hook, replacement) {
  if (code.split(hook).length !== 2) throw Error("Review Classic matrix hook " + hook);
  return code.replace(hook, replacement);
}
const server = await createServer({
  cacheDir: ".diag-captures/classic-cache",
  optimizeDeps: { entries: ["index.html"] },
  server: { host: "127.0.0.1", open: false, hmr: false, port: 5297 }, logLevel: "error",
  plugins: [{ name: "classic-matrix", enforce: "pre",
    config(config) { config.server.watch = null; },
    transform(code, id) {
      if (id.includes("/src/bots/") || id.endsWith("/src/aiDifficulty.js")) {
        return code.replaceAll("Math.random()", "(window.botDraw ?? Math.random)()");
      }
      if (id.endsWith("/src/gameFlow.js")) return inject(code, "dispatchKOEvent(koEvent, {",
        "window.onFall?.(koEvent, classifyPos); dispatchKOEvent(koEvent, {");
      if (id.endsWith("/src/netcode.js")) return inject(code, " : callbacks.getInitialNpcNames();",
        ' : ["", "Karen", "Kevin", "Wayne"];');
      if (!id.endsWith("/src/orchestration/gameBoot.js")) return;
      const step = "const physicsStep = runPhysicsStep(";
      return `
        import * as matrixCup from "../progression/shiftCups.js";
        import { getActiveAiDifficulty as matrixDifficulty } from "../aiDifficulty.js";
        import { chaseNearest } from "/scripts/replay/fast.mjs";
        import { NIGHT_SHIFT_BLOCKOUT_LAYOUT as roof } from "../levels/rooftop.js";
        (${prepareCup})(matrixCup, window.matrixRequest);
      ` + inject(code, step, `
        // Settle the spawn for exactly one countdown, independent of render speed.
        if (GameState.getRoundState().phase === "countdown" && !window.settled) {
          const fixed = gameCtx.deps.physics.CONFIG.fixedTimeStep;
          for (let i = 0; i < Math.round(CONFIG.round.countdownMs / (1000 * fixed)); i++) {
            gameCtx.loopState.accumulator = fixed;
            runPhysicsStep(gameCtx.loopState, gameCtx.deps.physics, { now, dt: fixed });
          }
          window.settled = true;
        }
        gameCtx.loopState.accumulator = 0;
        if (GameState.getRoundState().phase === "running" && !window.matrixResult) {
          try {
            if (!window.settled) throw Error("Countdown skipped");
            window.matrixResult = (${simulate})(gameCtx, GameState, updateGameFlow, runPhysicsStep,
              chaseNearest, roof, matrixDifficulty(), getCurrentLevelId(), ROUND_DURATION_MS);
          } catch (e) { window.matrixResult = { error: e.stack }; }
          return;
        }
        ${step}`);
    },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  async function run() {
    while (queue.length) {
      const req = queue.shift();
      const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
      try {
        page.on("pageerror", e => console.error(req.id, e.message.slice(0, 250)));
        await page.addInitScript(r => {
          window.matrixRequest = r;
          Object.defineProperty(performance, "timeOrigin", { value: 1800000000000 });
          Object.assign(localStorage, { cartRaveUsername: "Pilot", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
            cartRaveLevel: r.level, cartRaveAiDifficulty: "easy", cartRaveQualityTier: "low",
            cartRaveTierMigration: "2", cartRaveMuted: "true" });
        }, req);
        await page.goto(server.resolvedUrls.local[0] + "?room=solo&rules=classic&preset=low&renderer=webgl&analytics=off&level=" + req.level);
        const result = await (await page.waitForFunction(() => window.matrixResult, null, { timeout: 90000 })).jsonValue();
        if (result.error) throw Error(result.error);
        appendFileSync(output, JSON.stringify(result) + "\n");
        console.log(req.id, req.seed, result.tempo, result.scores, result.falls.length);
      } catch (error) {
        console.error(req.id, error.message);
        process.exitCode = 1;
      } finally { await page.close(); }
    }
  }
  await Promise.all(Array.from({ length: Number(jobs) }, run));
} finally { await browser?.close(); await server.close(); }
