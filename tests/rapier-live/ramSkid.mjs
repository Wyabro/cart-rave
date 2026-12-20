// node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs tests/rapier-live/ramSkid.mjs
import assert from "node:assert/strict";
import { initRapier, RAPIER } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import { CONFIG } from "../../src/config.js";
import { applyCartMassPropertiesOverride, runFixedPhysicsStep } from "../../src/simulation.js";

await initRapier();
setRoundPhase("running");
function launch(speed, offset = 0, contact = false) {
  const world = new RAPIER.World({ x: 0, y: CONFIG.gravity, z: 0 });
  const eventQueue = new RAPIER.EventQueue(true);
  try {
    const dt = world.timestep = CONFIG.fixedTimeStep;
    world.createCollider(RAPIER.ColliderDesc.cuboid(50, 1, 50).setTranslation(0, -1, 0));
    const c = CONFIG.cart;
    const hx = c.size.x / 2, hy = c.size.y / 2 - c.collider.hyReduction, hz = c.size.z / 2;
    const colliderLocalY = c.collider.localYOffset;
    function makeCart(slotIndex, x, z) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, hy + .08 - colliderLocalY, z)
        .setLinearDamping(c.linearDamping).setAngularDamping(c.angularDamping));
      const collider = world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx, hy, hz, .08)
        .setTranslation(0, colliderLocalY, 0).setFriction(c.friction).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)
        .setRestitution(c.restitution).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min), body);
      applyCartMassPropertiesOverride(body, collider, { hx, hy, hz, colliderLocalY });
      return { body, collider, slotIndex, ramBoostActiveUntilMs: 0 };
    }
    const cart = makeCart(0, 0, 0);
    const { body } = cart;
    const allCarts = [cart];
    if (contact) {
      const other = makeCart(1, -2.1, offset);
      other.body.setRotation({ x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }, true);
      other.body.setLinvel({ x: speed, y: 0, z: 0 }, true);
      allCarts.push(other);
    } else {
      const impulse = { x: speed * body.mass(), y: 0, z: 0 };
      cart.pendingRam = { impulse, moment: offset * impulse.x, remainingSteps: 1, totalSteps: 1 };
    }
    let peakY = 0, roll = 0, spin = 0, early, late;
    for (let i = 1; i <= 60; i++) {
      runFixedPhysicsStep({ world, eventQueue, allCarts, localCart: cart,
        dt, now: 2000 + i * dt * 1000, isHost: true,
        callbacks: { getAxis: () => ({ forward: 0, turn: 0 }) } });
      peakY = Math.max(peakY, Math.abs(body.linvel().y));
      roll = Math.max(roll, Math.abs(body.angvel().z));
      spin = Math.max(spin, Math.abs(body.angvel().y));
      if (i === 9) early = body.translation().x;
      if (i === 18) late = body.translation().x;
    }
    return { early, late, peakY, roll, spin, hit: cart.lastRamTimeMs };
  } finally {
    eventQueue.free();
    world.free();
  }
}
// Isolate the launch from collision detection. Use the same body and floor
// for the original grip, capped grip and final tilt response.
const { maxLateralDecel } = CONFIG.driving;
const { tipTorqueScale } = CONFIG.ramming;
CONFIG.ramming.tipTorqueScale = 0;
CONFIG.driving.maxLateralDecel = Infinity;
const slow = launch(2);
const baseline = launch(20);
CONFIG.driving.maxLateralDecel = maxLateralDecel;
const skid = launch(20);
CONFIG.ramming.tipTorqueScale = tipTorqueScale;
assert.deepEqual(launch(2), slow);
assert.ok(skid.early > baseline.early + .75 && skid.late > baseline.late + 1);
for (const sign of [-1, 1]) {
  const center = launch(sign * 20);
  const corner = launch(sign * 20, .9);
  const extreme = launch(sign * 40);
  console.log({ sign, baseline, skid, center, corner, extreme });
  assert.ok(Math.abs(sign * center.late - skid.late) < .05);
  assert.ok(center.roll > .5 && center.spin < .01);
  assert.ok(corner.spin > .1);
  assert.ok(sign * extreme.late < 4);
  for (const hit of [center, corner, extreme]) {
    assert.ok(hit.peakY < 1.5 && hit.roll < 2 && hit.spin < 2);
  }
}
for (const speed of [10, 15, 20, 25]) {
  CONFIG.ramming.tipTorqueScale = 0;
  CONFIG.driving.maxLateralDecel = Infinity;
  const original = launch(speed, 0, true);
  CONFIG.driving.maxLateralDecel = maxLateralDecel;
  CONFIG.ramming.tipTorqueScale = tipTorqueScale;
  const contact = launch(speed, 0, true);
  assert.ok(contact.hit > 0 && contact.late > original.late);
  assert.ok(contact.peakY <= original.peakY + .05);
  console.log(speed, original.late, contact.late, original.peakY, contact.peakY, contact.hit);
}
