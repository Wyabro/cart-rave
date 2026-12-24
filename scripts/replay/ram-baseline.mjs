import { CONFIG } from "../../src/config.js";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { decode } from "./tape.mjs";
import { initRapier, RAPIER } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import { setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { runFixedPhysicsStep, getAiAxis, setLevelHazards, clearActiveCartContactsForCart } from "../../src/simulation.js";
await initRapier();
setRoundPhase("running");
setActiveAiDifficulty("hard");
const zero = { x: 0, y: 0, z: 0 };
// Restore the same live Solo world for each pair. Controls change only in this process.
const results = [];
const baseGrip = CONFIG.driving.lateralGrip;
for (const level of ["classicRecord", "backrooms"]) {
  const t = JSON.parse(gunzipSync(fs.readFileSync(".diag-captures/pt02-" + level + ".ccr")), decode);
  if (t.rules !== "classic" || t.level !== level) throw Error("Wrong recording");
  const store = level === "backrooms";
  CONFIG.fall.yThreshold = store ? -18 : -10;
  setLevelHazards(store ? {
    squareHoles: [-20, 20].flatMap((x) => [-20, 20].map((z) => ({ x, z }))),
    half: 4.25,
    holeCenter: 20,
    arenaHalf: 38,
    avoidMargin: 3,
    influenceBand: 2,
    suctionBand: 2.6,
    circularKeepOuts: [{ x: 0, z: 0, radius: 3.4, margin: 1.7, solid: true, wall: true }]
  } : null, level);
  const snapshot = Uint8Array.from(t.snapshot);
  // Distance is measured along +X to the outer lip, clear of spawn decks.
  for (const lane of [7, -7])
    for (const gap of [12, 4])
      for (const type of ["equal", "charged", "slow", "side"])
        for (const swap of [false, true])
          for (const recovery of ["coast", "bot", "forward"]) {
            runPair(lane, gap, type, swap, recovery);
          }

  function runPair(lane, gap, type, swap, recovery) {
    const place = function(c, px, sign, v) {
      c.body.setTranslation({ x: px, y: 0.375, z: lane }, true);
      c.body.setRotation({ x: 0, y: sign * Math.SQRT1_2, z: 0, w: sign ? Math.SQRT1_2 : 1 }, true);
      c.body.setLinvel({ ...zero, x: v }, true);
      c.body.setAngvel(zero, true);
    };
    let seed = 42;
    Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32;
    const world = RAPIER.World.restoreSnapshot(snapshot);
    const floor = world.castRay(new RAPIER.Ray({ x: 13, y: 2, z: lane }, { x: 0, y: -1, z: 0 }), 3, true).collider;
    const friction = floor.friction();
    if (process.argv.includes("--swap-floor")) floor.setFriction(store ? 0.8 : 0.55);
    if (process.argv.includes("--flat")) {
      floor.setShape(new RAPIER.Cuboid(50, 0.3, 50));
      floor.setTranslation({ x: 0, y: -0.3, z: 0 });
    }
    const eventQueue = new RAPIER.EventQueue(true);
    const carts = t.roster.map(([slot, b, c]) => ({
      ...structuredClone(t.frames[0].delta[slot]),
      body: world.getRigidBody(b),
      collider: world.getCollider(c)
    }));
    for (const c of carts.splice(2)) c.body.setEnabled(false);
    const [human, npc] = carts;
    const [a, d] = swap ? [npc, human] : carts;
    const side = type === "side";
    const x = (store ? 38 : Math.sqrt(26.4 ** 2 - 7 ** 2)) - gap;
    place(a, x - (side ? 2.05 : 2.55), -1, 16);
    place(d, x, side ? 0 : 1, side ? 0 : type === "slow" ? -2 : -16);
    if (type === "charged") Object.assign(a, { isChargingBoost: true, boostChargeStartedAtMs: 500 });
    const pair = [a, d];
    const pos = () => pair.map((c) => c.body.translation().x);
    const vel = () => pair.map((c) => c.body.linvel().x);
    const start = pos();
    const r = {
      friction,
      actual: floor.friction(),
      lane,
      cargo: pair.map((c) => c.cargoFullness01),
      level,
      gap,
      type,
      swap,
      recovery,
      mass: pair.map((c) => c.body.mass()),
      pre: vel(),
      lift: [0, 0],
      out: [false, false],
      inputs: []
    };
    const slots = [{ kind: "human", connId: "0" }, { kind: "npc", connId: "1" }];
    for (let i = 0; i < 150; i++) {
      CONFIG.driving.lateralGrip = i >= 5 && process.argv.includes("--no-grip") ? 0 : baseGrip;
      // Both drivers coast through launch. Only the bot steers in the bot recovery arm.
      const axis = (c) => ({ forward: i >= 5 && recovery === "forward" ? 1 : 0, turn: 0, boostHeld: c === a && type === "charged" && i === 0 });
      if (!r.hit) r.incoming = vel();
      runFixedPhysicsStep({
        world,
        eventQueue,
        allCarts: carts,
        localCart: human,
        npcs: [npc],
        isHost: true,
        now: 2e3 + i * t.dt * 1e3,
        dt: t.dt,
        callbacks: { getAxis: () => axis(human), getAiAxis(now, c) {
          if (i < 5 || recovery !== "bot") return axis(c);
          const input = getAiAxis(now, c, carts, slots);
          r.inputs.push(input);
          return input;
        } }
      });
      if (pair.some((c) => c.pendingRam) && !r.hit) r.hit = i + 1;
      if (i < 30 && type === "charged") {
        r.trace ??= [];
        const contacts = [];
        world.contactPairsWith(d.collider, (c) => contacts.push(c === floor ? "floor" : c === a.collider ? "cart" : c.translation()));
        r.trace.push([d.body.translation().y, d.body.linvel().x, d.body.linvel().y, contacts]);
      }
      if (i === 2) r.launch = vel();
      if (i === 4) {
        r.post = vel();
        r.boost = a.ramBoostActiveUntilMs > 2e3;
      }
      if (i === 29) {
        r.dx = pos().map((p, j) => p - start[j]);
        r.dz = pair.map((c) => c.body.translation().z - lane);
        r.distance = r.dx.map((v, j) => Math.hypot(v, r.dz[j]));
      }
      pair.forEach((c, j) => {
        const y = c.body.translation().y;
        if (i < 30) r.lift[j] = Math.max(r.lift[j], y - 0.375);
        if (y < (store ? -18 : -10)) r.out[j] = true;
      });
    }
    if (r.hit !== 2 || r.boost !== (type === "charged") || r.mass[0] !== r.mass[1] || r.cargo.some((v) => v !== 0.375)) throw Error(JSON.stringify(r));
    results.push(r);
    carts.forEach(clearActiveCartContactsForCart);
    eventQueue.free();
    world.free();
  }
}
console.log(JSON.stringify(results));
