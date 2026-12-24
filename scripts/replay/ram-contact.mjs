import { CONFIG } from "../../src/config.js";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { decode } from "./tape.mjs";
import { initRapier, RAPIER } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import { setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { runFixedPhysicsStep, setLevelHazards, clearActiveCartContactsForCart } from "../../src/simulation.js";
await initRapier();
setRoundPhase("running");
setActiveAiDifficulty("hard");
const zero = { x: 0, y: 0, z: 0 };
// Restore the same live Solo world for each pair. Controls change only in this process.
const results = [];
const levels = ["classicRecord", "backrooms"];
if (process.argv.includes("--preview")) levels.push("fixed");
for (const level of levels) {
  const t = JSON.parse(gunzipSync(fs.readFileSync(".diag-captures/pt02-" + level + ".ccr")), decode);
  if (t.rules !== "classic" || t.level !== (level === "fixed" ? "classicRecord" : level)) throw Error("Wrong recording");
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
  } : null, level === "fixed" ? "classicRecord" : level);
  const snapshot = Uint8Array.from(t.snapshot);
  // Sweep initial separation over one step of relative travel.
  for (const setup of level === "fixed" ? ["stock"] : ["stock", "body", "friction", "flat", "common", "settled"])
    for (const lane of [7, -7])
      for (const swap of [false, true])
        for (let phase = 0; phase < 12; phase++) run(setup, lane, swap, phase);

  function run(setup, lane, swap, phase) {
    const world = RAPIER.World.restoreSnapshot(snapshot);
    const eventQueue = new RAPIER.EventQueue(true);
    const floor = world.castRay(new RAPIER.Ray({ x: 13, y: 2, z: lane }, { x: 0, y: -1, z: 0 }), 3, true).collider;
    const body = floor.parent();
    if (body.isFixed() !== (store || level === "fixed")) throw Error("Unexpected floor type " + level);
    if (Object.values(body.angvel()).some(Boolean) || Object.values(body.linvel()).some(Boolean))
      throw Error("Floor is moving");
    const rb = RAPIER.RigidBodyType;
    if (setup === "body") body.setBodyType(store ? rb.KinematicVelocityBased : rb.Fixed, true);
    if (setup === "friction") floor.setFriction(store ? .8 : .55);
    if (setup === "flat") {
      floor.setShape(new RAPIER.Cuboid(50, .3, 50));
      floor.setTranslation({ x: 0, y: -.3, z: 0 });
    }
    const carts = t.roster.map(([slot, b, c]) => ({
      ...structuredClone(t.frames[0].delta[slot]),
      body: world.getRigidBody(b), collider: world.getCollider(c)
    }));
    for (const c of carts.splice(2)) c.body.setEnabled(false);
    const [a, d] = swap ? [carts[1], carts[0]] : carts;
    const x = store && setup !== "common" ? 26 : Math.sqrt(26.4 ** 2 - lane ** 2) - 12;
    function place(c, px, sign) {
      c.body.setTranslation({ x: px, y: .375, z: lane }, true);
      c.body.setRotation({ x: 0, y: sign * Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }, true);
      c.body.setLinvel(zero, true);
      c.body.setAngvel(zero, true);
    }
    place(a, x - 2.55 - phase / 15, -1);
    place(d, x, 1);
    if (setup === "settled") for (let i = 0; i < 30; i++) world.step(eventQueue);
    a.body.setLinvel({ ...zero, x: 16 }, true);
    d.body.setLinvel({ ...zero, x: -16 }, true);
    Object.assign(a, { isChargingBoost: true, boostChargeStartedAtMs: 500 });
    const r = { level, setup, lane, swap, phase, lift: 0 };
    // Trace only one representative per arm. before is after controls and queued impulses.
    const trace = phase === 0 && !swap && lane === 7;
    const axis = c => ({ forward: 0, turn: 0, boostHeld: c === a });
    const step = world.step.bind(world);
    let before;
    world.step = queue => {
      before = d.body.linvel();
      step(queue);
    };
    for (let i = 1; i <= 30; i++) {
      runFixedPhysicsStep({
        world, eventQueue, allCarts: carts, localCart: carts[0], npcs: [carts[1]], isHost: true,
        now: 2000 + (i - 1) * t.dt * 1000, dt: t.dt,
        callbacks: { getAxis: () => axis(carts[0]), getAiAxis: () => axis(carts[1]) }
      });
      const p = d.body.translation(), v = d.body.linvel(), w = d.body.angvel();
      if (!r.hit && d.pendingRam) {
        r.hit = i;
        r.vy = v.y;
        r.spin = w.z;
        r.yaw = w.y;
      }
      if (trace) {
        const contacts = [];
        for (const other of [floor, a.collider]) world.contactPair(d.collider, other, m => {
          for (let j = 0; j < m.numContacts(); j++) {
            const impulse = m.contactImpulse(j);
            if (impulse) contacts.push({ floor: other === floor, normal: m.normal(), impulse });
          }
        });
        (r.trace ??= []).push({ before, v, w, q: d.body.rotation(), p, contacts });
      }
      r.lift = Math.max(r.lift, p.y - .375);
      r.dx = p.x - x;
      r.dz = p.z - lane;
    }
    if (!r.hit || a.boostChargeMultiplier !== 1 || a.body.mass() !== d.body.mass())
      throw Error(JSON.stringify(r));
    results.push(r);
    carts.forEach(clearActiveCartContactsForCart);
    eventQueue.free();
    world.free();
  }
}
console.log(JSON.stringify(results));
