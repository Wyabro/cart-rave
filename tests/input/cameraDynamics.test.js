import { afterEach, expect, it, vi } from "vitest";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { CONFIG } from "../../src/config.js";
import {
  beginCinematicCountdown, beginCinematicPodium, beginDeathCamera, endCinematicCountdown,
  endDeathCamera, initCameraFollow, kickCamera, setCinematicPodiumTarget, updateCamera,
  updateCinematicCountdown, updateCinematicPodium, updateDeathCamera,
} from "../../src/camera.js";

const motion = vi.hoisted(() => {
  const query = { matches: false };
  vi.stubGlobal("matchMedia", () => query);
  return query;
});
afterEach(() => { motion.matches = false; });

vi.mock("../../src/physics/rapierInstance.js", () => ({
  RAPIER: {
    Ray: class { constructor(origin, dir) { Object.assign(this, { origin, dir }); } },
    Ball: class { constructor(radius) { this.radius = radius; } },
    QueryFilterFlags: { ONLY_FIXED: 6, EXCLUDE_DYNAMIC: 4, EXCLUDE_SENSORS: 8 },
  },
}));

function rig(hz = 60, base = 55) {
  const cam = new PerspectiveCamera(base, 16 / 9);
  cam.position.set(0, 6, 10);
  cam.lookAt(0, 0, 0);
  initCameraFollow(cam, CONFIG.camera);
  const pos = new Vector3(), rot = new Quaternion(), velocity = new Vector3();
  const cart = { collider: { handle: 4 }, body: { handle: 3, linvel: () => velocity } };
  const ctx = { now: 100, groundReach: 1, floorY: 0 };
  function tick(n = 1, world = null, steady = false) {
    for (let i = 0; i < n; i++) {
      updateCamera(cam, cart, 1 / hz, pos, rot, world, steady, false, ctx);
      cam.updateMatrixWorld();
    }
  }
  return { cam, pos, rot, cart, velocity, ctx, tick, state: cam.userData.followState };
}

it("composes speed and boost with the viewport lens and settles after braking", () => {
  const { cam, pos, tick, cart, velocity } = rig();
  tick();
  const screen = new Vector3(0, 0.6, 0).project(cam);
  expect((1 - screen.y) / 2).toBeCloseTo(2 / 3, 1);
  velocity.z = -23.5;
  tick(60);
  expect(cam.fov - 55).toBeGreaterThan(4);
  const atSpeed = cam.position.z - pos.z;
  velocity.z = -27;
  cart.ramBoostActiveUntilMs = 500;
  tick(60);
  expect(cam.fov - 55).toBeCloseTo(CONFIG.camera.speedFovMax, 1);
  expect(cam.position.z - atSpeed).toBeGreaterThan(0.8);
  cam.userData.baseFov = 73;
  tick();
  expect(cam.fov).toBe(CONFIG.camera.maxFov);
  cart.ramBoostActiveUntilMs = 0;
  velocity.z = 0;
  tick(120);
  expect(cam.fov).toBeCloseTo(73, 2);
  expect(cam.position.z).toBeCloseTo(CONFIG.camera.baseDistance, 2);
});

it.each([30, 60, 120])("responds to acceleration and braking without zooming a pinned cart at %s Hz", hz => {
  const { cam, tick, cart, velocity } = rig(hz);
  cart.ramBoostActiveUntilMs = 500;
  tick(hz);
  expect(cam.fov).toBe(55);
  expect(cam.position.z).toBe(CONFIG.camera.baseDistance);
  cart.ramBoostActiveUntilMs = 0;
  tick(hz * 2);
  velocity.z = -CONFIG.cart.ramBoost.boostedMaxSpeed;
  tick(hz / 5);
  const surge = cam.position.z;
  expect(cam.fov - 55).toBeGreaterThan(4);
  tick(hz * 2);
  expect(surge).toBeGreaterThan(cam.position.z);
  velocity.z = 0;
  tick(hz / 5);
  expect(cam.position.z).toBeLessThan(CONFIG.camera.baseDistance);
  tick(hz * 2);
  expect(cam.position.z).toBeCloseTo(CONFIG.camera.baseDistance, 3);
});

it.each([17, 23.5, 28])("keeps a steady screen position at %s m/s across uneven render times", speed => {
  const { cam, cart, pos, rot, velocity } = rig();
  velocity.z = -speed;
  const rates = [144, 100, 240, 144, 60, 144, 120, 80];
  const ys = [];
  let time = 0;
  for (let i = 0; time < 4; i++) {
    const dt = 1 / rates[i % rates.length];
    time += dt;
    // The cart root moves between the last two 60 Hz physics samples.
    const step = CONFIG.fixedTimeStep;
    const tick = Math.floor(time / step);
    const alpha = time / step - tick;
    pos.z = -(tick - 1 + alpha) * step * speed;
    updateCamera(cam, cart, dt, pos, rot);
    if (time < 2) continue;
    cam.updateMatrixWorld();
    const center = pos.clone();
    center.y += CONFIG.cart.visualOffset;
    ys.push(360 * (1 - center.project(cam).y));
  }
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.01);
});

it("leans into a lateral impulse, trails its velocity, and settles level", () => {
  const { cam, tick, velocity } = rig();
  velocity.set(18, 0, -8);
  tick(30);
  const right = new Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
  expect(right.y).toBeLessThan(-0.01);
  expect(Math.abs(right.y)).toBeLessThanOrEqual(Math.sin(CONFIG.camera.maxRollDeg * Math.PI / 180));
  expect(cam.position.x).toBeLessThan(-0.5);
  velocity.set(0, 0, -8);
  tick(90);
  expect(cam.position.x).toBeCloseTo(0, 4);
  expect(new Vector3(1, 0, 0).applyQuaternion(cam.quaternion).y).toBeCloseTo(0, 4);
});

it("prioritizes nearby visible opponents, then a forward zone, and caps the offset", () => {
  const { tick, ctx, state, cart } = rig();
  ctx.zone = { zoneX: 60, zoneZ: -20 };
  ctx.carts = [null, cart, { mesh: { position: new Vector3(-3, 0, -1) } },
    { mesh: { position: new Vector3(2, 0, 0) }, isShattering: true }];
  tick(120);
  expect(state.bias.x).toBeCloseTo(-0.3);
  ctx.carts = [];
  tick(120);
  expect(state.bias.x).toBeGreaterThan(0.45);
  expect(state.bias.length()).toBeLessThanOrEqual(0.55);
  ctx.zone.zoneZ = 1;
  tick(120);
  expect(state.bias.length()).toBeCloseTo(0);
});

it("keeps the fan landing and the cart in view at the apex without changing bank jumps", () => {
  const { cam, ctx, tick, pos } = rig();
  const world = { castRay: () => null, castShape: () => null };
  ctx.arena = "rooftop";
  pos.y = 6;
  tick(90, world);
  const ordinary = cam.getWorldDirection(new Vector3()).y;
  pos.y = 37;
  tick(90, world);
  expect(cam.getWorldDirection(new Vector3()).y).toBeLessThan(-.85);
  for (const point of [pos.clone(), new Vector3()]) {
    expect(Math.abs(point.project(cam).y)).toBeLessThan(.9);
  }
  pos.y = 6;
  tick(90, world);
  expect(cam.getWorldDirection(new Vector3()).y).toBeCloseTo(ordinary, 2);
});

it.each([30, 60, 120])("keeps the roof and driver visible through the fan arc at %i Hz", hz => {
  const { cam, ctx, tick, pos, velocity } = rig(hz);
  ctx.arena = "rooftop";
  pos.y = .4;
  tick(hz);
  const before = cam.getWorldDirection(new Vector3());
  // Approximate the grille impulse with gravity and linear drag. Include
  // sideways carry so the ground reference moves with the cart.
  velocity.set(6, 57, 0);
  const world = { castRay: () => null, castShape: () => null };
  let peak = 0;
  for (let i = 0; i < 4 * hz; i++) {
    pos.addScaledVector(velocity, 1 / hz);
    if (pos.y <= .4) break;
    peak = Math.max(peak, pos.y);
    velocity.y += CONFIG.gravity / hz;
    velocity.multiplyScalar(1 / (1 + CONFIG.cart.linearDamping / hz));
    const last = cam.quaternion.clone();
    tick(1, world);
    expect(last.angleTo(cam.quaternion)).toBeLessThan(6 / hz);
    for (const point of [pos.clone(), new Vector3(pos.x, 0, pos.z)]) {
      const screen = point.project(cam);
      expect(Math.abs(screen.y)).toBeLessThan(.9);
      expect(Math.abs(screen.x)).toBeLessThan(.5);
    }
  }
  expect(peak).toBeGreaterThan(35);
  expect(pos.y).toBeLessThanOrEqual(.4);
  velocity.setScalar(0);
  pos.y = .4;
  tick(hz);
  expect(cam.getWorldDirection(new Vector3()).y).toBeCloseTo(before.y, 2);
});

it("looks down over ledges and airborne landings, including the rotating record", () => {
  const { cam, ctx, tick, pos, state } = rig();
  const ground = vi.fn(() => ({}));
  const world = { castRay: ground, castShape: () => null };
  const direction = () => cam.getWorldDirection(new Vector3()).y;
  tick(60, world);
  const flat = direction();
  const distance = cam.position.z;
  ctx.nearEdge = true;
  tick(60, world);
  expect(direction()).toBeLessThan(flat - 0.04);
  expect(cam.position.z - distance).toBeGreaterThan(0.6);
  ctx.nearEdge = false;
  ground.mockReturnValue(null);
  tick(60, world);
  expect(cam.position.z - distance).toBeCloseTo(CONFIG.camera.airbornePullback, 1);
  expect(ground.mock.lastCall[3]).toBe(12);
  for (let i = 0; i < 90; i++) {
    pos.set(i / 3, -i * 0.5, 0);
    tick(1, world);
    expect(cam.position.y).toBeGreaterThan(2.5);
    expect(state.origin.y).toBeGreaterThan(0);
  }
  expect(cam.position.x).toBeLessThan(5);
});

it.each([30, 60, 120])("rejects wall chatter and recovers monotonically at %i Hz", hz => {
  motion.matches = true;
  const { tick, cam, cart, state } = rig(hz);
  let hit = null;
  const world = { castRay: () => ({}), castShape: vi.fn(() => hit) };
  tick(1, world);
  const free = cam.position.z;
  hit = { time_of_impact: 2.8 };
  tick(1, world);
  const blocked = cam.position.z;
  expect(blocked).toBeLessThan(2.8);
  const args = world.castShape.mock.lastCall;
  expect(args[3].radius).toBeGreaterThan(0.25);
  expect(args[9]).toBe(cart.collider);
  expect(args[10]).toBe(cart.body);
  for (let i = 0; i < hz; i++) {
    hit = i % 2 ? { time_of_impact: 2.8 } : null;
    tick(1, world);
    expect(cam.position.z).toBeCloseTo(blocked, 6);
    expect(cam.quaternion.length()).toBeCloseTo(1);
  }
  hit = null;
  for (let i = 0; i < hz * 3; i++) {
    const before = cam.position.z;
    tick(1, world);
    expect(cam.position.z).toBeGreaterThanOrEqual(before);
    if (i === hz / 2 - 1) {
      expect((free - cam.position.z) / (free - blocked))
        .toBeCloseTo(Math.exp(-CONFIG.camera.occlusionRecoverSpeed * 0.41), 6);
    }
  }
  expect(cam.position.z).toBeCloseTo(free, 5);
  expect(state.clearance).toBe(Infinity);
});

it("renews the hold when a pillar grazes slightly farther from the cart", () => {
  motion.matches = true;
  const { tick, cam } = rig(30);
  let hit = { time_of_impact: 3 };
  const world = { castRay: () => ({}), castShape: () => hit };
  tick(1, world);
  hit = { time_of_impact: 3.05 };
  tick(30, world);
  const blocked = cam.position.z;
  hit = null;
  tick(2, world);
  expect(cam.position.z).toBeCloseTo(blocked, 6);
  tick(1, world);
  expect(cam.position.z).toBeGreaterThan(blocked);
});

it("keeps the chase distance when only the lower probe touches a ramp", () => {
  const { tick, cam } = rig();
  const world = {
    castRay: () => ({}),
    castShape: (origin) => origin.y < 3 ? { time_of_impact: 0.9, normal1: { y: -0.95 } } : null,
  };
  tick(30, world);
  expect(cam.position.z).toBeCloseTo(CONFIG.camera.baseDistance);
  world.castShape = origin => origin.y < 3 ? { time_of_impact: 1.7, normal1: { y: 0 } } : null;
  tick(3, world);
  expect(cam.position.z).toBeCloseTo(CONFIG.camera.baseDistance);
  world.castShape = () => ({ time_of_impact: 0.8, normal1: { y: 0 } });
  tick(1, world);
  expect(cam.position.z).toBeLessThan(0.8);
});

it.each(["sudden death", "spectator", "teleport"])("blends a %s relocation during follow", reason => {
  const { tick, cam, ctx, cart, pos, state } = rig();
  tick(60);
  const before = cam.position.clone();
  if (reason === "sudden death") ctx.suddenDeath = true;
  if (reason === "spectator") cart.slotIndex = 2;
  pos.x = reason === "teleport" ? 49 : 10;
  tick();
  expect(cam.position.distanceTo(before)).toBeLessThan(0.2);
  tick(50);
  expect(state.transition).toBeNull();
  expect(cam.position.x).toBeCloseTo(pos.x, 1);
});

it("scales recoil opposite the contact, without frame-rate drift or permanent zoom", () => {
  const run = (hz, strength) => {
    const { cam, tick, velocity } = rig(hz);
    velocity.z = -5;
    tick();
    kickCamera(cam, 1, 0, 0, strength);
    tick(hz / 15);
    const peak = cam.position.x;
    expect(cam.fov).toBeLessThan(55);
    tick(hz);
    expect(cam.position.x).toBeCloseTo(0, 5);
    expect(cam.fov).toBeCloseTo(55, 5);
    return peak;
  };
  const heavy = run(60, 1);
  expect(heavy).toBeLessThan(-0.25);
  expect(run(30, 1)).toBeCloseTo(heavy, 8);
  expect(run(120, 1)).toBeCloseTo(heavy, 8);
  expect(run(60, 0.2)).toBeCloseTo(heavy * 0.2);
  expect(run(60, 1.4)).toBeLessThan(heavy);
});

it("rings in the direction of the hit, varies repeated hits and decays in seconds", () => {
  const hit = (hz, side, strength) => {
    const { cam, tick, velocity, state } = rig(hz);
    velocity.z = -5;
    tick();
    kickCamera(cam, side, 0, 0, strength);
    tick(hz / 30);
    const peak = state.roll;
    tick(hz / 15);
    expect(state.roll * peak).toBeLessThan(0);
    tick(hz);
    expect(state.roll).toBe(0);
    kickCamera(cam, side, 0, 0, strength);
    tick(hz / 30);
    expect(Math.abs(state.roll / peak - 1)).toBeGreaterThan(0.001);
    return peak;
  };
  const roll = hit(60, 1, 1);
  expect(Math.abs(roll)).toBeGreaterThan(0.004);
  expect(Math.abs(roll)).toBeLessThan(0.012);
  expect(hit(30, -1, 1)).toBeCloseTo(-roll, 8);
  expect(hit(120, 1, 0.5)).toBeCloseTo(roll * 0.5, 8);
});

it("pitches on landing, bounds repeated hits and clears motion as soon as reduced motion switches on", () => {
  const { cam, tick, velocity, state } = rig();
  velocity.z = -5;
  tick();
  kickCamera(cam, 0, -1, 0, 0.5);
  tick(2);
  expect(state.shake.y).toBeLessThan(0);
  expect(state.roll).toBe(0);
  for (let i = 0; i < 90; i++) {
    kickCamera(cam, 1, 0, 0, 1.4);
    tick();
    expect(Math.abs(state.roll)).toBeLessThanOrEqual(CONFIG.camera.maxRollDeg * Math.PI / 180);
  }
  velocity.z = -27;
  motion.matches = true;
  tick(60);
  expect(cam.fov).toBe(55);
  expect(state.roll).toBe(0);
  expect(state.shake.length()).toBe(0);
  motion.matches = false;
  tick();
  expect(state.roll).toBe(0);
});

it.each(["steady", "reduced"])("disables sway, bank and recoil with %s motion", mode => {
  const { cam, tick, velocity, cart, state } = rig();
  const steady = mode === "steady";
  motion.matches = !steady;
  cart.isChargingBoost = true;
  tick(1, null, steady);
  const before = cam.position.clone();
  kickCamera(cam, -1, 0, 0, 1.4);
  tick(4, null, steady);
  expect(cam.position.equals(before)).toBe(true);
  expect(cam.fov).toBe(steady ? 64 : 55);
  velocity.set(20, 0, -12);
  tick(60, null, steady);
  expect(state.roll).toBe(0);
  expect(state.punch).toBe(0);
  expect(state.slip).toBeGreaterThan(0);
});

it.each([30, 60, 120])("blends every mode without cuts or flips at %i Hz", hz => {
  const { cam, tick, velocity, pos, rot, state } = rig(hz);
  function sample(update, n = hz) {
    for (let i = 0; i < n; i++) {
      const prev = cam.position.clone(), q = cam.quaternion.clone(), fov = cam.fov;
      update(cam, 1 / hz);
      expect([...cam.position.toArray(), ...cam.quaternion.toArray(), cam.fov].every(Number.isFinite)).toBe(true);
      expect(cam.quaternion.length()).toBeCloseTo(1);
      expect(q.angleTo(cam.quaternion)).toBeLessThan(12 / hz);
      expect(cam.position.distanceTo(prev)).toBeLessThan((i === 0 ? 20 : 220) / hz);
      expect(Math.abs(cam.fov - fov)).toBeLessThan(32 / hz);
    }
  }
  beginCinematicCountdown(cam);
  sample(updateCinematicCountdown);
  endCinematicCountdown(cam);
  pos.set(30, 4, 0);
  velocity.z = -25;
  sample(() => tick());
  beginDeathCamera(cam, new Vector3(30, -35, 0));
  sample(updateDeathCamera);
  velocity.z = 0;
  pos.set(-30, 4, 0);
  rot.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  endDeathCamera(cam);
  sample(() => tick());
  expect(state.transition).toBeNull();
  expect(cam.position.z).toBeCloseTo(-CONFIG.camera.baseDistance);
  beginCinematicPodium(cam, new Vector3());
  sample(updateCinematicPodium);
  setCinematicPodiumTarget(cam, new Vector3(8, 1, 4));
  sample(updateCinematicPodium, 1);
  expect(state.aim.x).toBeLessThan(3);
});
