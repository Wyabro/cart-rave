// node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs tests/rapier-live/ramCoasting.mjs
import assert from "node:assert/strict";
import { CONFIG } from "../../src/config.js";
import { initRapier, RAPIER } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import {
  applyCartMassPropertiesOverride, clearActiveCartContactsForCart,
  runFixedPhysicsStep, setLevelHazards,
} from "../../src/simulation.js";

await initRapier();
setRoundPhase("running");
setLevelHazards(null, "classicRecord");

// BOT-03. Coast with a 4 cm gap, no AI and no throttle. Include the next
// second so a rejected first touch cannot turn into a delayed launch.
function coast(frontSpeed, boosted, gap = 0.04, rearSpeed = 22.6) {
  const world = new RAPIER.World({ x: 0, y: CONFIG.gravity, z: 0 });
  const eventQueue = new RAPIER.EventQueue(true);
  const c = CONFIG.cart;
  const hx = c.size.x / 2, hy = c.size.y / 2 - c.collider.hyReduction, hz = c.size.z / 2;
  const colliderLocalY = c.collider.localYOffset;
  const carts = [];
  function addCart(slotIndex, z, speed) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(10, hy + 0.08 - colliderLocalY, z).setCcdEnabled(true)
      .setAdditionalSolverIterations(c.rigidBody.additionalSolverIterations)
      .setLinearDamping(c.linearDamping).setAngularDamping(c.angularDamping));
    const collider = world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx, hy, hz, 0.08)
      .setTranslation(0, colliderLocalY, 0).setFriction(c.friction).setRestitution(c.restitution)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min).setCollisionGroups(0x1fffd)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    applyCartMassPropertiesOverride(body, collider, { hx, hy, hz, colliderLocalY });
    body.setLinvel({ x: 0, y: 0, z: -speed }, true);
    const cart = { slotIndex, body, collider, cargoFullness01: CONFIG.cargo.baselinePoints / CONFIG.cargo.fullScore };
    carts.push(cart);
    return cart;
  }
  try {
    const dt = world.timestep = CONFIG.fixedTimeStep;
    world.createCollider(RAPIER.ColliderDesc.cuboid(50, 1, 50).setTranslation(0, -1, 0));
    const rear = addCart(0, 2 * (hz + 0.08) + gap, rearSpeed);
    const front = addCart(1, 0, frontSpeed);
    rear.ramBoostActiveUntilMs = boosted ? 3000 : 0;
    rear.boostChargeMultiplier = boosted ? 0.3 : 0;
    let closest = Infinity, peak = 0, taps = 0, hits = 0, speedAtTick10;
    const callbacks = {
      getAxis: () => ({ forward: 0, turn: 0 }), resolveCartForConn: () => front,
      onSoftContact: () => taps++, onCreditedRam: () => hits++, onSpill() {},
    };
    const remoteInputs = new Map([["front", {}]]);
    for (let i = 1; i <= 60; i++) {
      runFixedPhysicsStep({ world, eventQueue, allCarts: carts, localCart: rear, remoteInputs,
        dt, now: 2000 + i * dt * 1000, isHost: true, callbacks });
      const p = rear.body.translation(), q = front.body.translation();
      closest = Math.min(closest, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
      const v = front.body.linvel();
      const speed = Math.hypot(v.x, v.z);
      peak = Math.max(peak, speed);
      if (i === 10) speedAtTick10 = speed;
    }
    return { closest, prediction: rear.body.softCcdPrediction(), peak, taps, hits, speedAtTick10 };
  } finally {
    for (const cart of carts) clearActiveCartContactsForCart(cart);
    eventQueue.free();
    world.free();
  }
}

for (const boosted of [false, true]) {
  const tap = coast(22.4, boosted);
  const hit = coast(15, boosted);
  console.log({ boosted, tap, hit });
  assert.ok(tap.taps > 0 && tap.hits === 0 && tap.peak < 23);
  // The audit measured 17.25 m/s with the tick 10 shove omitted.
  assert.ok(Math.abs(tap.speedAtTick10 - 17.25) < 0.1);
  assert.ok(hit.hits > 0 && Math.abs(hit.peak - (boosted ? 93.05 : 67.88)) < 0.1);
}

// A 1.2 cm gap puts contact on tick 1 so the pre-step speed difference
// matches the stated value. Compare the approved ramp and its boundaries.
for (const [delta, normal, nitro] of [
  [2, 27.08, 36.75], [2.5, 39.49, 51.45], [3, 64.39, 70.28],
  [3.5, 76.63, 84.93], [4, 75.93, 95.80],
]) {
  for (const boosted of [false, true]) {
    const hit = coast(22.6 - delta, boosted, 0.012);
    const expected = boosted ? nitro : normal;
    assert.equal(hit.hits, 1);
    assert.ok(Math.abs(hit.peak - expected) < 0.1,
      `delta=${delta}, boosted=${boosted}: expected ${expected} m/s, got ${hit.peak}`);
  }
}

// A second collision after a fast launch used to put both centres in
// the same place. Vary the starting gap to cover different impact steps.
for (const speed of [75, 85, 89, 95, 100]) {
  for (let i = 0; i < 40; i++) {
    const gap = 5 + i * 0.05;
    const result = coast(0, false, gap, speed);
    assert.ok(result.closest > 1.5, `overlap at ${speed} m/s from ${gap} m`);
    assert.equal(result.hits, 1, "one credited hit per direct collision");
    assert.equal(result.prediction, 0, "clear predictive contacts after impact");
  }
}
