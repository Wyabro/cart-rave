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

it.each([1, -1])("turns without a sideways kick at steer %s and retains the powered exit", turn => {
  const { cart, tick } = driver();
  cart.body.linvel = () => ({ x: 0, y: 6, z: -20 });
  expect(tick(0, turn).every(v => Math.abs(v.x) < 1)).toBe(true);
  for (let i = 1; i < 40; i++) {
    expect(tick(i, turn).some(v => Math.abs(v.x) > 1)).toBe(false);
  }
  tick(40, turn, false);
  expect(cart.boostPoweredExit).toBe(true);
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

it("auto-fires at full charge and rejects expired drift power", () => {
  const { cart, tick, release } = driver();
  for (let i = 0; i < 90; i++) tick(i, 0);
  expect(release).not.toHaveBeenCalled();
  cart.driftChargeSec = 0.25;
  tick(90, 0);
  expect(release).toHaveBeenCalledTimes(1);
  expect(cart.boostPoweredExit).toBe(false);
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

it("holds the powered cap for the launch step and coasts back in 0.25 seconds", () => {
  const { cart, tick } = driver();
  cart.cargoFullness01 = 3 / 8;
  cart.driftChargeSec = 0.25;
  cart.driftHopSeen = 2000;
  let speed = 23.5;
  cart.body.linvel = () => ({ x: 0, y: 0, z: -speed });
  for (let i = 0; i <= 15; i++) {
    for (const v of tick(70 + i, 0, false)) speed -= v.z;
    expect(speed).toBeCloseTo(23.5 * 1.15 + 7 - i * 28 / 60);
  }
  expect(cart.boostPoweredExit).toBe(true);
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

it("auto-fires a powered slide once even if the driver keeps holding", () => {
  const normal = driver(false), study = driver();
  for (let i = 0; i <= 95; i++) {
    study.tick(i, 1);
    if (i <= 90) normal.tick(i, 1);
  }
  expect(normal.release).toHaveBeenCalledTimes(1);
  expect(study.cart.driftMix).toBe(0);
  expect(study.release).toHaveBeenCalledTimes(1);
  expect(study.cart.isChargingBoost).toBe(false);
  expect(study.cart.boostPoweredExit).toBe(true);
  expect(study.cart.lastRamBoostTimeMs).toBeLessThan(3500);
  study.tick(96, 1, false);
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
