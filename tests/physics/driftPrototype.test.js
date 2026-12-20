// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { runFixedPhysicsStep } from "../../src/simulation.js";
import * as GameState from "../../src/stores/gameStore.js";

function driver(driftEnabled = true) {
  const impulses = [];
  const release = vi.fn();
  const cart = {
    slotIndex: 0, driftEnabled, lastHopAtMs: 2000, hopAwaitingLand: true,
    respawnAtMs: null, collider: { handle: 100 },
    isChargingBoost: true, boostChargeStartedAtMs: 2000, ramBoostActiveUntilMs: 0,
    boostCooldownUntilMs: 0, lastRamBoostTimeMs: 0,
    body: {
      translation: () => ({ x: 10, y: 1, z: 10 }),
      linvel: () => ({ x: 4, y: 6, z: -16 }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
      mass: () => 1,
      applyImpulse: v => impulses.push({ ...v }),
      applyTorqueImpulse: vi.fn(), wakeUp: vi.fn(),
    },
  };
  GameState.setRoundPhase("running");
  function tick(frame, turn, boostHeld = true, replay = false) {
    impulses.length = 0;
    runFixedPhysicsStep({
      world: { step: vi.fn() }, eventQueue: { drainCollisionEvents: vi.fn() },
      allCarts: [cart], localCart: cart, remoteInputs: null, npcs: [],
      dt: 1 / 60, now: 2000 + frame * 1000 / 60, isHost: true,
      callbacks: { getAxis: () => ({ forward: 1, turn, boostHeld }), onBoostRelease: release, isReconcileReplay: replay },
    });
    return impulses.slice();
  }
  return { cart, tick, release };
}

afterEach(() => GameState.resetRoundToLobby());

it.each([1, -1])("redirects speed once toward steer %s and earns a stronger exit", turn => {
  const { cart, tick } = driver();
  cart.body.linvel = () => ({ x: 0, y: 6, z: -20 });
  const kick = tick(0, turn)[0];
  expect(kick.x * turn).toBeCloseTo(-9.25);
  expect(kick.y).toBe(0);
  expect(Math.hypot(kick.x, kick.z - 20)).toBeCloseTo(20);
  for (let i = 1; i < 40; i++) {
    expect(tick(i, turn).some(v => Math.abs(v.x) > 1)).toBe(false);
  }
  expect(tick(40, turn, false).some(v => v.z < -28)).toBe(true);
});

it("does not increase a straight boost or save the exit bonus indefinitely", () => {
  for (const turn of [0, 1]) {
    const { tick } = driver();
    for (let i = 0; i < 95; i++) tick(i, turn);
    expect(Math.min(...tick(95, turn, false).map(v => v.z))).toBe(-28);
  }
});

it("cannot earn extra slide charge by replaying pending inputs", () => {
  const { cart, tick } = driver();
  tick(0, 1);
  const start = cart.boostChargeStartedAtMs, mix = cart.driftMix;
  for (let i = 0; i < 10; i++) tick(0, 1, true, true);
  expect(cart.boostChargeStartedAtMs).toBe(start);
  expect(cart.driftMix).toBe(mix);
});

it("keeps a 100 ms tap below the release gate even during a drift", () => {
  const { tick, release } = driver();
  for (let i = 0; i < 600; i++) tick(i, 1, i % 7 < 6);
  expect(release).not.toHaveBeenCalled();
});

it("limits active time under a minute of repeated short presses and hops", () => {
  const { tick, release, cart } = driver();
  let active = 0;
  for (let i = 0; i < 3600; i++) {
    if (i % 45 === 0) cart.lastHopAtMs = 2000 + i * 1000 / 60;
    tick(i, 1, i % 9 < 8);
    if (cart.ramBoostActiveUntilMs > 2000 + i * 1000 / 60) active++;
  }
  expect(release.mock.calls.length).toBeGreaterThan(1);
  expect(cart.ramBoostDurationMs || 0).toBeLessThanOrEqual(765);
  expect(active / 3600).toBeLessThan(0.75);
});

it("cannot restart a charge until the entire boost and cooldown have elapsed", () => {
  const { tick, cart, release } = driver();
  for (let frame = 0; frame < 600; frame++) tick(frame, 1);
  expect(release).not.toHaveBeenCalled();
  tick(600, 1, false);
  expect(cart.ramBoostDurationMs).toBeCloseTo(2550);
  expect(cart.boostCooldownUntilMs - cart.ramBoostActiveUntilMs).toBe(200);
  for (let frame = 601; frame < 765; frame++) {
    tick(frame, 1);
    expect(cart.isChargingBoost).toBe(false);
  }
  tick(766, 1);
  expect(cart.isChargingBoost).toBe(true);
  expect(release).toHaveBeenCalledTimes(1);
});

it("preserves straight hops and consumes the hop before later steering", () => {
  const normal = driver(false), study = driver();
  expect(study.tick(0, 0)).toEqual(normal.tick(0, 0));
  expect(study.tick(1, 1)).toEqual(normal.tick(1, 1));
  expect(study.cart.driftMix).toBe(0);
  expect(study.cart.boostChargeStartedAtMs).toBe(2000);
});

it.each([-1, 0.4, 1])("resists whole-cart slip at steer %s and restores normal grip gradually", turn => {
  const normal = driver(false), study = driver();
  const grip = impulses => Math.abs(impulses.find(v => v.x !== 0).x);
  study.tick(0, turn);
  for (let i = 10; i < 16; i++) {
    expect(grip(study.tick(i, turn))).toBeGreaterThan(grip(normal.tick(i, turn)));
  }
  expect(study.cart.driftMix).toBe(1);
  expect(study.cart.boostChargeStartedAtMs).toBeLessThan(2000);
  study.tick(16, 0);
  expect(study.cart.driftMix).toBeCloseTo(1 - 5 / 60);
  for (let i = 17; i < 32; i++) study.tick(i, turn);
  expect(study.cart.driftMix).toBe(0);
});

it("limits one slide, holds full charge and fires once along the nose", () => {
  const normal = driver(false), study = driver();
  for (let i = 0; i <= 95; i++) {
    study.tick(i, 1);
    if (i <= 90) normal.tick(i, 1);
  }
  expect(normal.release).toHaveBeenCalledTimes(1);
  expect(study.cart.driftMix).toBe(0);
  expect(study.release).not.toHaveBeenCalled();
  expect(study.cart.isChargingBoost).toBe(true);
  expect(study.tick(96, 1, false).some(v => v.x === 0 && v.z < -1)).toBe(true);
  expect(study.cart.boostChargeMultiplier).toBe(1);
  study.tick(97, 1, false);
  expect(study.release).toHaveBeenCalledTimes(1);
});

it.each([-1, 1])("keeps the front tracking and swings the rear at steering %s", sign => {
  const { cart, tick } = driver();
  let vx = 0;
  let yaw = sign * 3;
  cart.body.angvel = () => ({ x: 0, y: yaw, z: 0 });
  cart.body.linvel = () => ({ x: vx, y: 6, z: -20 });
  function advance(i) {
    const sideways = tick(i, Math.sign(yaw)).reduce((sum, impulse) => sum + impulse.x, 0);
    // Rotate velocity into the new cart heading after a fixed step at 20 m/s.
    vx = (vx + sideways) * Math.cos(yaw / 60) + 20 * Math.sin(yaw / 60);
  }
  for (let i = 0; i < 12; i++) advance(i);
  expect(Math.abs(vx - yaw * 0.88)).toBeLessThan(1);
  expect(sign * (vx + yaw * 0.88)).toBeGreaterThan(5);
  yaw *= -1;
  for (let i = 12; i < 20; i++) advance(i);
  expect(Math.abs(vx - yaw * 0.88)).toBeLessThan(1);
  expect(sign * cart.driftSide).toBeLessThan(-5);
});

it("limits fast sideways braking without changing forward turns, drift or nitro", () => {
  function braking(side, forward, overrides = {}) {
    const { cart, tick } = driver();
    Object.assign(cart, { lastHopAtMs: 0, hopAwaitingLand: false, isChargingBoost: false }, overrides);
    cart.body.linvel = () => ({ x: side, y: 0, z: -forward });
    return tick(0, 0, false).map(v => v.x);
  }
  const cap = CONFIG.driving.maxLateralDecel;
  const checks = () => [
    braking(2, 0), braking(12, 18), braking(16, 8, { driftMix: 1 }),
    braking(16, 0, { ramBoostActiveUntilMs: 3000 }), braking(35, 0),
  ];
  const current = checks();
  expect(braking(20, 0)).toContainEqual(expect.closeTo(-cap / 60));
  expect(braking(-20, 0)).toContainEqual(expect.closeTo(cap / 60));
  try {
    CONFIG.driving.maxLateralDecel = Infinity;
    expect(checks()).toEqual(current);
  } finally {
    CONFIG.driving.maxLateralDecel = cap;
  }
});
