// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { runFixedPhysicsStep } from "../../src/simulation.js";
import * as GameState from "../../src/stores/gameStore.js";

function driver(humanDriver = true) {
  const impulses = [];
  const release = vi.fn();
  const cart = {
    slotIndex: 0, humanDriver, lastHopAtMs: 2000, hopAwaitingLand: true,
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
  function tick(frame, turn, boostHeld = true, replay = false, input = null) {
    impulses.length = 0;
    runFixedPhysicsStep({
      world: { step: vi.fn() }, eventQueue: { drainCollisionEvents: vi.fn() },
      allCarts: [cart], localCart: cart, remoteInputs: null, npcs: [],
      dt: 1 / 60, now: 2000 + frame * 1000 / 60, isHost: !replay && !input,
      localInputOverride: input ?? (replay ? { throttle: 1, steer: turn, nitro: boostHeld } : null),
      callbacks: { getAxis: () => ({ forward: 1, turn, boostHeld }), onBoostRelease: release, isReconcileReplay: replay },
    });
    return impulses.slice();
  }
  return { cart, tick, release };
}

afterEach(() => GameState.resetRoundToLobby());

it.each([-1, 0.4, 1])("charges at the straight-line rate throughout a turning hop (%s)", turn => {
  const straight = driver(), turning = driver();
  for (let frame = 0; frame < 70; frame++) {
    straight.tick(frame, 0);
    turning.tick(frame, turn);
    expect(turning.cart.boostChargeStartedAtMs).toBe(2000);
  }
  expect(turning.release).not.toHaveBeenCalled();
  expect(turning.tick(70, 0, false)).toEqual(straight.tick(70, 0, false));
  expect(turning.cart.boostChargeMultiplier).toBeCloseTo(70 / 90);
  expect(turning.cart.ramBoostDurationMs).toBe(straight.cart.ramBoostDurationMs);
  expect(turning.cart.boostLaunchSpeed).toBe(straight.cart.boostLaunchSpeed);
});

it("replays a held guest charge once with the live launch and cooldown", () => {
  const guest = driver(), live = driver();
  guest.tick(89, 0, false, true);
  expect(guest.cart.isChargingBoost).toBe(true);
  expect(guest.tick(90, 0, true, true)).toEqual(live.tick(90, 0));
  expect(guest.cart.boostCooldownUntilMs).toBe(live.cart.boostCooldownUntilMs);
  guest.tick(91, 0, true, true);
  expect(guest.release).toHaveBeenCalledTimes(1);
});

it("uses the tuned full-charge multiplier for both live and replayed player windows", () => {
  const { boostCharge, durationSec } = CONFIG.cart.ramBoost;
  const previous = boostCharge.boostMaxMultiplier;
  try {
    boostCharge.boostMaxMultiplier = .8;
    const guest = driver(), live = driver();
    guest.tick(90, 0, true, true);
    live.tick(90, 0);
    expect(live.cart.ramBoostDurationMs).toBeCloseTo(durationSec * 1500 * .8);
    expect(guest.cart.ramBoostDurationMs).toBe(live.cart.ramBoostDurationMs);
    expect(guest.cart.boostCooldownUntilMs).toBe(live.cart.boostCooldownUntilMs);
  } finally {
    boostCharge.boostMaxMultiplier = previous;
  }
});

it.each([false, true])("replays a guest launch once per rewind without moving its timer (full %s)", full => {
  const { cart, tick, release } = driver();
  const frame = full ? 90 : 18;
  const inputs = [true, full, full].map(nitro => ({ throttle: 1, steer: 0, nitro }));
  let speed;
  cart.body.linvel = () => ({ x: 0, y: 0, z: -speed });
  function rewind(replay) {
    speed = 16;
    return inputs.map((input, i) => {
      for (const impulse of tick(frame - 1 + i, 0, input.nitro, replay, input)) speed -= impulse.z;
      return speed;
    });
  }
  const predicted = rewind(false);
  const end = cart.ramBoostActiveUntilMs;
  expect(predicted[1] - predicted[0]).toBeGreaterThan(1);
  for (let pass = 0; pass < 3; pass++) expect(rewind(true)).toEqual(predicted);
  // A corrected host speed above the launch cap must not get a second kick.
  speed = 40;
  expect(tick(frame, 0, full, true, inputs[1]).every(v => v.z >= 0)).toBe(true);
  expect(cart.ramBoostActiveUntilMs).toBe(end);
  expect(release).toHaveBeenCalledTimes(1);
  cart._localHostBoostLatched = true;
  expect(rewind(true)[1]).toBeLessThan(predicted[1]);
});

it("does not regain lost launch speed after a hit above nitro cruise", () => {
  const { cart, tick } = driver();
  cart.cargoFullness01 = 3 / 8;
  cart.body.linvel = () => ({ x: 0, y: 0, z: -23 });
  tick(90, 0);
  expect(cart.boostLaunchSpeed).toBeGreaterThan(28);
  cart.body.linvel = () => ({ x: 0, y: 0, z: -28 });
  expect(tick(91, 0).some(v => v.z < 0)).toBe(false);
});

it("does not keep launchAccelMul active past launchWindowSec when host snapshot latches a tap boost", () => {
  const { cart, tick } = driver();
  cart.cargoFullness01 = 3 / 8;
  // Tap release at frame 30 (500 ms hold -> 850 ms duration), starting slow so accelRate is visible.
  let speed = 5;
  cart.body.linvel = () => ({ x: 0, y: 0, z: -speed });
  tick(30, 0, false);
  expect(cart.ramBoostDurationMs).toBeCloseTo(850);
  // Host snapshot latches ramBoostActiveUntilMs out to the full 2550 ms window.
  cart._localHostBoostLatched = true;
  cart.ramBoostActiveUntilMs = cart.lastRamBoostTimeMs + 2550;
  // 300 ms later (past 200 ms launchWindowSec), forward accel must use boostedAccel (205), not 1.38x (282.9).
  speed = 5;
  const impulses = tick(48, 0, false, false, { throttle: 1, steer: 0, nitro: false });
  const forwardDv = -impulses.reduce((sum, v) => sum + v.z, 0);
  expect(forwardDv).toBeCloseTo(CONFIG.cart.ramBoost.boostedAccel / 60, 2);
});

it("auto-fires at full charge on a straight hop", () => {
  const { cart, tick, release } = driver();
  for (let i = 0; i < 90; i++) tick(i, 0);
  expect(release).not.toHaveBeenCalled();
  tick(90, 0);
  expect(release).toHaveBeenCalledTimes(1);
  expect(cart.boostChargeMultiplier).toBe(1);
});

it.each([[0.3, 2], [1, 6]])("caps the combined launch and drive at charge %s", (charge, bonus) => {
  const { cart, tick } = driver();
  cart.cargoFullness01 = 3 / 8;
  let speed = 23.5;
  cart.body.linvel = () => ({ x: 0, y: 0, z: -speed });
  const start = charge * 90;
  const target = Math.max(27, 23.5 * 1.15);
  for (let i = 0; i < 20; i++) {
    const before = speed;
    for (const v of tick(start + i, 0, false)) speed -= v.z;
    if (!i) expect(speed).toBeCloseTo(target + bonus);
    else {
      expect(speed).toBeCloseTo(Math.max(target, before - 28 / 60));
      if (charge === 1 && i < 12) expect(speed).toBeGreaterThan(target);
    }
  }
  expect(speed).toBeCloseTo(target);
});

it("gives stripped carts 15 percent more cruise speed and preserves external speed", () => {
  const { cart, tick } = driver();
  cart.cargoFullness01 = 0;
  let speed = 45;
  cart.body.linvel = () => ({ x: 0, y: 0, z: -speed });
  for (let i = 90; i < 150; i++) {
    for (const v of tick(i, 0, false)) speed -= v.z;
    if (i === 90) expect(speed).toBeGreaterThan(44);
  }
  expect(speed).toBeCloseTo(CONFIG.driving.maxSpeed * CONFIG.cargo.driveSpeedAtStripped * 1.15);
});

it("uses the same launch cap after a hop as on the ground", () => {
  const { cart, tick } = driver();
  cart.cargoFullness01 = 3 / 8;
  cart.body.linvel = () => ({ x: 0, y: 6, z: -23.5 });
  for (let i = 0; i <= 90; i++) tick(i, 1);
  expect(cart.boostLaunchSpeed).toBeCloseTo(23.5 * 1.15 + 6);
});

it("allows floor losses faster than the coast curve and clears the surge below cruise", () => {
  const { cart, tick } = driver();
  cart.cargoFullness01 = 3 / 8;
  let speed = 23.5;
  cart.body.linvel = () => ({ x: 0, y: 0, z: -speed });
  for (let i = 0; i <= 10; i++) {
    for (const v of tick(90 + i, 0, false)) speed -= v.z;
    expect(speed).toBeCloseTo(23.5 * 1.15 + Math.max(0, 6 - i * 0.68));
    speed -= 0.68;
  }
  speed = 14;
  tick(101, 0, false);
  expect(cart.boostLaunchSpeed).toBe(0);
});

it("keeps instant bot boosts at their planned runway speed", () => {
  const { cart, tick } = driver(false);
  Object.assign(cart, { isChargingBoost: false, boostChargeMultiplier: 0,
    ramBoostActiveUntilMs: 4000, cargoFullness01: 0 });
  cart.body.linvel = () => ({ x: 0, y: 0, z: -27 });
  expect(tick(1, 0, false).every(v => v.z === 0)).toBe(true);
});

it("keeps the charge start time when replaying pending inputs", () => {
  const { cart, tick } = driver();
  tick(0, 1);
  const start = cart.boostChargeStartedAtMs;
  for (let i = 0; i < 10; i++) tick(0, 1, true, true);
  expect(cart.boostChargeStartedAtMs).toBe(start);
});

it("keeps a 100 ms tap below the release gate even during a turning hop", () => {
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
  for (let frame = 0; frame <= 90; frame++) tick(frame, 0);
  expect(release).toHaveBeenCalledTimes(1);
  expect(cart.ramBoostDurationMs).toBeCloseTo(2550);
  expect(cart.boostCooldownUntilMs - cart.ramBoostActiveUntilMs).toBe(200);
  for (let frame = 91; frame < 255; frame++) {
    tick(frame, 1);
    expect(cart.isChargingBoost).toBe(false);
  }
  tick(256, 1);
  expect(cart.isChargingBoost).toBe(true);
  expect(release).toHaveBeenCalledTimes(1);
});

it.each([-1, 1])("adds airborne yaw after a straight hop without a late dodge (%s)", sign => {
  const normal = driver(false), study = driver();
  expect(study.tick(0, 0)).toEqual(normal.tick(0, 0));
  const torque = [];
  study.cart.body.applyTorqueImpulse = v => torque.push(v.y);
  expect(study.tick(1, sign)).toEqual(normal.tick(1, sign));
  const ground = CONFIG.driving.tankYawRate * CONFIG.driving.yawResponsiveness / 60;
  expect(torque[0] * sign).toBeCloseTo(ground * 1.75 * 0.74);
  torque.length = 0;
  study.cart.body.angvel = () => ({ x: 0, y: 2 * sign, z: 0 });
  study.tick(2, 0);
  expect(torque[0] * sign).toBeLessThan(0);
  torque.length = 0;
  study.cart.hopAwaitingLand = study.cart.hopAirborne = false;
  study.cart.body.angvel = () => ({ x: 0, y: 0, z: 0 });
  study.cart.body.linvel = () => ({ x: 0, y: 0, z: -16 });
  study.tick(3, sign);
  expect(torque[0] * sign).toBeCloseTo(ground);
  expect(study.cart.boostChargeStartedAtMs).toBe(2000);
});

it.each([-1, 0.4, 1])("steers in the air without a separate grip or speed mode (%s)", turn => {
  const normal = driver(false), player = driver();
  for (let i = 0; i < 48; i++) {
    const axis = i < 15 ? turn : 0;
    expect(player.tick(i, axis)).toEqual(normal.tick(i, axis));
  }
});

it("keeps the normal full-charge time even when turning from takeoff", () => {
  const { cart, tick, release } = driver();
  for (let frame = 0; frame < 90; frame++) tick(frame, 1);
  expect(release).not.toHaveBeenCalled();
  for (let frame = 90; frame <= 96; frame++) tick(frame, 1);
  expect(cart.lastRamBoostTimeMs).toBe(3500);
  expect(cart.boostChargeMultiplier).toBe(1);
  expect(release).toHaveBeenCalledTimes(1);
});

it("limits fast sideways braking without changing forward turns, hops or nitro", () => {
  function braking(side, forward, overrides = {}) {
    const { cart, tick } = driver();
    Object.assign(cart, { lastHopAtMs: 0, hopAwaitingLand: false, isChargingBoost: false }, overrides);
    cart.body.linvel = () => ({ x: side, y: 0, z: -forward });
    return tick(0, 0, false).map(v => v.x);
  }
  const cap = CONFIG.driving.maxLateralDecel;
  const checks = () => [
    braking(2, 0), braking(12, 18), braking(16, 8, { hopAwaitingLand: true, lastHopAtMs: 2000 }),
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

it.each(["floor", "stop", "wall", "cart", "ramp", "reverse", "faster", "npc"])(
  "preserves incoming planar speed only on a clean player landing (%s)", kind => {
    const { cart } = driver(kind !== "npc");
    const floor = { handle: 200, parent: () => null };
    const peer = { collider: { handle: 201 } };
    const incoming = { x: 0, y: -8, z: kind === "stop" ? -5 : -21 };
    const contact = { x: 0, y: 1.4, z: kind === "reverse" ? 6 : kind === "faster" ? -24 : -11 };
    if (kind === "stop") contact.z = 0;
    let velocity = incoming;
    cart.body.linvel = () => velocity;
    cart.body.setLinvel = v => { velocity = v; };
    cart.hopAirborne = true;
    const world = {
      step: () => { velocity = contact; },
      contactPairsWith: (_, visit) => {
        visit(floor);
        if (kind === "cart") visit(peer.collider);
        if (kind === "wall") visit({handle:202});
      },
      contactPair: (_, other, visit) => visit({
        numSolverContacts: () => 1,
        normal: () => ({ y: kind === "ramp" ? 0.9 : 1 }),
      }),
    };
    runFixedPhysicsStep({
      world, eventQueue: { drainCollisionEvents: visit => visit(100, 200, true) },
      allCarts: [cart, peer], localCart: cart, remoteInputs: null, npcs: [],
      dt: 1/60, now: 2700, isHost: true,
      callbacks: { pitWallColliderHandle: 202, recordColliderHandles: [200] },
    });
    expect(cart.hopAirborne).toBe(false);
    expect(velocity).toEqual(["floor", "stop"].includes(kind) ? { ...contact, z: incoming.z } : contact);
  },
);
