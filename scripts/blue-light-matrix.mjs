// Loopback only. Use the normal Solo boot, host game flow, physics and scoring.
// Skip drawing during regulation. Each scenario has a private browser context.
import { createServer } from "vite";
import { chromium } from "playwright";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

function prepareCup(cup, request) {
  if (!request.match) return;
  cup.getCupScreenModel();
  cup.finishCupOpening();
  cup.changeCupDifficulty(request.difficulty);
  const slots = ["Player", "Karen", "Kevin", "Wayne"].map((name, i) => ({ name, kind: i ? "npc" : "human" }));
  for (let i = 0; i < request.match - 1; i++) {
    const live = cup.launchCupMatch(i);
    cup.recordCupPodium({ attemptId: live.id, levelId: live.levelId, mode: "solo", slots,
      playerSlot: 0, winner: 1, scores: [3, 5, 2, 1] });
    cup.leaveCupMatch();
  }
  const live = cup.launchCupMatch(request.match - 1);
  if (live?.rules !== "blueLightSpecial" || live.difficulty !== request.difficulty) throw Error("Cup setup failed");
}

function simulate(ctx, game, flow, physics, update, view, difficulty, level, duration) {
  const req = window.matrixRequest;
  const deps = ctx.deps.physics;
  const carts = deps.getAllCartsRef();
  const slots = deps.getNetSlots();
  const names = slots.slice(1).map(s => s.name);
  if (!deps.isHost() || difficulty !== req.difficulty || level !== req.level ||
      carts.length !== 4 || slots.slice(1).some(s => s.kind !== "npc") ||
      (req.match && names.join() !== "Karen,Kevin,Wayne")) throw Error(JSON.stringify({ req, level, difficulty, names }));
  const dt = deps.CONFIG.fixedTimeStep;
  const count = Math.round(duration / (1000 * dt));
  const start = game.getRoundState().startedAtMs;
  let now = start - performance.timeOrigin;
  const wall = performance.now.bind(performance);
  const originalRandom = Math.random;
  let seed = req.seed;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  performance.now = () => now;
  const bots = names.map((name, i) => ({ name, slot: i + 1, inside: 0, exits: 0, unforced: 0,
    stalls: 0, slow: 0, longest: 0, falls: 0, zones: [0, 0, 0], arrival: [], stuckAt: [] }));
  const schedule = [];
  let previous = -1, mask = 0, steps = 0;
  const began = wall();
  try {
    update(now, 0);
    for (let i = 1; i <= count; i++) {
      now = start - performance.timeOrigin + i * dt * 1000;
      ctx.loopState.accumulator = dt;
      const tick = physics(ctx.loopState, deps, { now, dt });
      steps += tick.substeps;
      update(now, 0);
      const zone = view();
      if (!zone?.count) throw Error("No active zone");
      schedule[zone.index] = zone.zoneLabel;
      for (const b of bots) {
        const c = carts.find(cart => cart.slotIndex === b.slot);
        const bit = 1 << b.slot;
        const inside = zone.occupantsMask & bit;
        const v = c.body.linvel();
        if (inside) {
          b.arrival[zone.index] ??= +(i * dt - zone.index * duration / 3000).toFixed(2);
          b.inside++;
          b.zones[zone.index]++;
        } else if (previous === zone.index && (mask & bit)) {
          b.exits++;
          if (now - (c.lastRamTimeMs ?? -Infinity) > 1500 && now - (c.lastRammedAtMs ?? -Infinity) > 1500) b.unforced++;
        }
        const dead = c.respawnAtMs != null;
        if (dead && !b.dead) b.falls++;
        b.dead = dead;
        b.slow = !inside && !dead && Math.hypot(v.x, v.z) < 1.4 ? b.slow + 1 : 0;
        b.longest = Math.max(b.longest, b.slow);
        if (b.slow === Math.round(2 / dt)) {
          b.stalls++;
          const { x, z } = c.body.translation();
          b.stuckAt.push([Math.round(x), Math.round(z), zone.zoneLabel, Math.round(c.body.translation().y)]);
        }
      }
      mask = zone.occupantsMask;
      previous = zone.index;
      flow(ctx.deps.gameFlow, { ...ctx.makePhaseContext(dt), now, dt, roundNowMs: start + i * dt * 1000 });
    }
    const round = game.getRoundState();
    if (steps !== count || schedule.filter(Boolean).length !== 3) throw Error(JSON.stringify({ steps, count, schedule }));
    for (const b of bots) {
      b.inside = +(b.inside * dt).toFixed(2);
      b.longest = +(b.longest * dt).toFixed(2);
      b.zones = b.zones.map(n => +(n * dt).toFixed(2));
      b.score = round.scores[b.slot];
      delete b.dead;
      delete b.slow;
    }
    return { ...req, steps, schedule, bots, player: round.scores[0], phase: round.phase,
      winner: round.winnerSlotIndex, elapsed: Math.round(wall() - began) };
  } finally {
    Math.random = originalRandom;
    delete performance.now;
  }
}

const [output, filter = ".*", jobs = "2"] = process.argv.slice(2);
if (!output) throw Error("Supply a JSONL output path");
const done = new Set(existsSync(output) ? readFileSync(output, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line).id) : []);
const queue = [];
for (const [index, arena] of ["backrooms", "cup2", "cup5", "zanzibar", "classicRecord", "rooftop", "slickrockDivide"].entries()) {
  for (const difficulty of ["easy", "medium", "hard"]) {
    const id = arena + "-" + difficulty;
    if (done.has(id) || !new RegExp(filter).test(id)) continue;
    const match = arena.startsWith("cup") ? Number(arena.slice(3)) : 0;
    queue.push({ id, match, level: match ? "backrooms" : arena, difficulty, seed: 727 + index * 7291 });
  }
}
const simulation = readFileSync("src/simulation.js", "utf8");
const server = await createServer({
  server: { host: "127.0.0.1", open: false, hmr: false, watch: null }, logLevel: "error",
  plugins: [{ name: "blue-light-matrix", enforce: "pre", transform(code, id) {
    if (id.endsWith("/src/simulation.js")) return simulation;
    if (id.endsWith("/src/netcode.js")) return code.replace(" : callbacks.getInitialNpcNames();",
      ' : ["", "WheelSnipe", "AisleGoblin", "CouponCrusher"];');
    if (!id.endsWith("/src/orchestration/gameBoot.js")) return;
    const before = "const physicsStep = runPhysicsStep(";
    if (!code.includes(before)) throw Error("Review matrix hook");
    return `
      import * as matrixCup from "../progression/shiftCups.js";
      import { getActiveAiDifficulty as matrixDifficulty } from "../aiDifficulty.js";
      import { ROUND_DURATION_MS as matrixDuration } from "../../shared/roundConstants.js";
      import { updateBlueLight as matrixUpdate } from "../modes/blueLightSpecial.js";
      (${prepareCup})(matrixCup, window.matrixRequest);
    ` + code.replace("getZoneSeed: Netcode.getRoomZoneSeed", "getZoneSeed: () => window.matrixRequest.seed")
      .replace(before, `
        if (GameState.getRoundState().phase === "running" && !window.matrixResult) {
          try {
            window.matrixResult = (${simulate})(gameCtx, GameState, updateGameFlow, runPhysicsStep,
              matrixUpdate, getBlueLightView, matrixDifficulty(), getCurrentLevelId(), matrixDuration);
          } catch (e) { window.matrixResult = { error: e.stack }; }
          return;
        }
      ` + before);
  } }],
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
          Object.assign(localStorage, { cartRaveUsername: "Idle", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
            cartRaveLevel: r.level, cartRaveAiDifficulty: r.difficulty, cartRaveQualityTier: "low",
            cartRaveTierMigration: "2", cartRaveMuted: "true" });
        }, req);
        await page.goto(server.resolvedUrls.local[0] + "?room=solo&rules=blueLight&preset=low&renderer=webgl&analytics=off&level=" + req.level);
        const result = await (await page.waitForFunction(() => window.matrixResult, null, { timeout: 90000 })).jsonValue();
        if (result.error) throw Error(result.error);
        appendFileSync(output, JSON.stringify(result) + "\n");
        console.log(req.id, result.schedule, result.bots.map(b => [b.inside, b.score, b.stalls]), result.phase);
      } catch (error) {
        console.error(req.id, error.message);
        process.exitCode = 1;
      } finally { await page.close(); }
    }
  }
  await Promise.all(Array.from({ length: Number(jobs) }, run));
} finally { await browser?.close(); await server.close(); }
