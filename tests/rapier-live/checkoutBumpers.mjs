// Run with node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs tests/rapier-live/checkoutBumpers.mjs
import assert from "node:assert/strict";
import { Scene } from "three";
import { CONFIG } from "../../src/config.js";
import { initLastCheckout } from "../../src/levels/lastCheckout.js";
import { initRapier } from "../../src/physics/rapierInstance.js";

const R = await initRapier();
const noop = () => {};
const gradient = () => ({ addColorStop: noop });
const context = new Proxy({
  createLinearGradient: gradient, createRadialGradient: gradient,
  measureText: () => ({ width: 20 }),
}, { get: (obj, key) => obj[key] ?? noop });
globalThis.document = { createElement: () => ({ getContext: () => context }) };
globalThis.window = { performance, matchMedia: () => ({ matches: false }) };

const world = new R.World({ x: 0, y: CONFIG.gravity, z: 0 });
world.timestep = CONFIG.fixedTimeStep;
const c = CONFIG.cart;
const level = initLastCheckout(new Scene(), world, { cart: { ...c }, record: { ...CONFIG.record } });

// Isolate the collision response from steering and the belt motors.
function launch(x, y, z, vx, vy, vz, hangSide = 0) {
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true)
    .setAdditionalSolverIterations(c.rigidBody.additionalSolverIterations)
    .setTranslation(x, y, z).setLinearDamping(c.linearDamping).setAngularDamping(c.angularDamping));
  world.createCollider(R.ColliderDesc.roundCuboid(c.size.x / 2, c.size.y / 2 - c.collider.hyReduction,
    c.size.z / 2, c.collider.roundRadius).setTranslation(0, c.collider.localYOffset, 0)
    .setFriction(c.friction).setRestitution(c.restitution)
    .setRestitutionCombineRule(R.CoefficientCombineRule.Min), body);
  body.setLinvel({ x: vx, y: vy, z: vz }, true);
  if (hangSide) body.setRotation({ x: hangSide * Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }, true);
  const cart = { body, collider: world.getCollider(body.collider(0).handle), respawnAtMs: null };
  let mouth, minZ = z, maxVz = vz, minVx = vx;
  for (let i = 0; i < 360; i++) {
    if (hangSide) {
      level.aiHazards.applySurfaceMotion(cart, world.timestep, 0);
      const dv = Math.min(CONFIG.driving.maxSpeed, CONFIG.driving.accel * world.timestep);
      body.applyImpulse({ x: 0, y: 0, z: -hangSide * dv * body.mass() }, true);
    }
    world.step();
    const p = body.translation(), v = body.linvel();
    minZ = Math.min(minZ, p.z);
    maxVz = Math.max(maxVz, v.z);
    minVx = Math.min(minVx, v.x);
    if (!mouth && p.y < -2.65) mouth = p;
    if (p.y < CONFIG.fall.yThreshold) break;
  }
  const end = body.translation();
  world.removeRigidBody(body);
  return { end, mouth, minZ, maxVz, minVx };
}

try {
  const low = launch(0, 1.2, -26, 0, 0, -18);
  assert.ok(low.maxVz > 0 && low.minZ > -34);
  assert.ok(low.mouth.z < -27 && low.mouth.z > -34.5 && low.end.y < CONFIG.fall.yThreshold);
  const high = launch(0, 1.2, -26, 0, 4, -30);
  assert.ok(high.maxVz > 0 && high.end.z > -27 && high.end.y > 0 && !high.mouth);
  assert.ok(launch(12, 1.2, -26, 0, 4, -24).maxVz > 0);
  assert.ok(launch(4, -3.5, 30.8, 9, 0, 0).minVx < 0);
  for (const sign of [-1, 1]) {
    for (const [x, z] of [[0, sign * 30.8], [sign * 30.8, 0]]) {
      const { end } = launch(x, 1, z, 0, 0, 0);
      assert.ok(end.y < CONFIG.fall.yThreshold && Math.hypot(end.x - x, end.z - z) < .01);
    }
  }
  // CHECKOUT-LIP-1: a cart hanging nose-down on the bag's lip, with its driver holding
  // full throttle back toward the deck, must drop instead of staying pinned.
  for (const side of [-1, 1]) {
    for (const x of [0, 2.9, 4.2, 11]) {
      const { end } = launch(x, -.8, side * 27.38, 0, 0, 0, side);
      assert.ok(end.y < CONFIG.fall.yThreshold, JSON.stringify({ side, x, end }));
    }
  }
  for (const speed of [6, 9, 12, 16, 20, 24, 28, 32, 40]) {
    for (const lift of [0, 4, 8]) {
      for (const x of [0, 3, 5, 5.8, 6.3, 6.6, 7, 9, 10, 12]) {
        const { end } = launch(x, 1.2, -26, 0, lift, -speed);
        assert.ok(end.y < CONFIG.fall.yThreshold || (end.z >= -27 && end.y > 0),
          JSON.stringify({ speed, lift, x, end }));
      }
    }
  }
} finally {
  level.dispose();
  assert.equal(world.colliders.len(), 0);
  world.free();
}
