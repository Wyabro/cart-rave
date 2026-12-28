// @vitest-environment happy-dom
// INPUT-LOCK-1 lever A — apply gate: no local boost / remote drive outside running.

import { afterEach, describe, expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { setupInput, getAxis, __resetInputAxisEaseForTest } from "../../src/input.js";
import { sampleSlickrockCapSurface } from "../../src/levels/slickrockDivide.js";
import { getRampTravelVelocityY, runFixedPhysicsStep, setLevelHazards } from "../../src/simulation.js";
import * as GameState from "../../src/stores/gameStore.js";

function makeCart(slotIndex = 0) {
  const cart = {
    slotIndex,
    pos: { x: 0, y: 1, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    quat: { x: 0, y: 0, z: 0, w: 1 },
    body: {
      translation: () => ({ ...cart.pos }),
      linvel: () => ({ ...cart.vel }),
      rotation: () => ({ ...cart.quat }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
      mass: () => 1,
      applyImpulse: vi.fn(),
      applyTorqueImpulse: vi.fn(),
      wakeUp: vi.fn(),
    },
    collider: { handle: 100 + slotIndex },
    pendingRam: null,
    respawnAtMs: null,
    isSuddenDeathSpectator: false,
    isChargingBoost: false,
    boostChargeStartedAtMs: 0,
    boostChargeMultiplier: 1,
    boostCooldownUntilMs: 0,
    ramBoostActiveUntilMs: 0,
    ramBoostStreakCarry: 0,
    lastRamBoostTimeMs: 0,
    nitroStreakCharged: false,
  };
  return cart;
}

function step({ localCart = null, remoteCart = null, phase, getAxis, triggerRamBoost, onBoostCancel }) {
  GameState.setRoundPhase(phase);
  const remotes = remoteCart
    ? new Map([["peer", { throttle: 1, steer: 1, nitro: true }]])
    : null;
  runFixedPhysicsStep({
    world: { step: vi.fn() },
    eventQueue: { drainCollisionEvents: vi.fn() },
    allCarts: [localCart, remoteCart].filter(Boolean),
    localCart,
    remoteInputs: remotes,
    npcs: [],
    dt: 1 / 60,
    now: 1000,
    isHost: true,
    callbacks: {
      getAxis: getAxis || (() => ({ forward: 0, turn: 0, boostHeld: false })),
      triggerRamBoost,
      onBoostCancel,
      resolveCartForConn: remoteCart ? () => remoteCart : undefined,
    },
  });
}

afterEach(() => {
  setLevelHazards(null);
  GameState.resetRoundToLobby();
});

describe("INPUT-LOCK-1 apply gate", () => {
  it("does not start a local charge from boostHeld during countdown", () => {
    const cart = makeCart(0);
    const triggerRamBoost = vi.fn();
    step({
      localCart: cart,
      phase: "countdown",
      getAxis: () => ({ forward: 1, turn: 1, boostHeld: true }),
      triggerRamBoost,
    });
    expect(triggerRamBoost).not.toHaveBeenCalled();
    expect(cart.isChargingBoost).toBe(false);
    expect(cart.ramBoostActiveUntilMs).toBe(0);
  });

  it("silent-cancels a leaked local charge during countdown (no burst)", () => {
    const cart = makeCart(0);
    cart.isChargingBoost = true;
    cart.boostChargeStartedAtMs = 200;
    const onBoostCancel = vi.fn();
    const triggerRamBoost = vi.fn();
    step({
      localCart: cart,
      phase: "countdown",
      getAxis: () => ({ forward: 0, turn: 0, boostHeld: false }),
      triggerRamBoost,
      onBoostCancel,
    });
    expect(cart.isChargingBoost).toBe(false);
    expect(cart.boostChargeStartedAtMs).toBe(0);
    expect(cart.ramBoostActiveUntilMs).toBe(0);
    expect(triggerRamBoost).not.toHaveBeenCalled();
    expect(onBoostCancel).toHaveBeenCalledWith(cart);
    const burst = cart.body.applyImpulse.mock.calls.some(([imp]) => (
      imp && Math.hypot(imp.x || 0, imp.y || 0, imp.z || 0) > 5
    ));
    expect(burst).toBe(false);
  });

  it("does not apply stale remote throttle during countdown", () => {
    const remote = makeCart(1);
    step({
      remoteCart: remote,
      phase: "countdown",
    });
    expect(remote.body.wakeUp).not.toHaveBeenCalled();
    expect(remote.body.applyImpulse).not.toHaveBeenCalled();
    expect(remote.isChargingBoost).toBe(false);
  });

  it("still re-arms local charge while running", () => {
    const cart = makeCart(0);
    const triggerRamBoost = vi.fn();
    step({
      localCart: cart,
      phase: "running",
      getAxis: () => ({ forward: 0, turn: 0, boostHeld: true }),
      triggerRamBoost,
    });
    expect(triggerRamBoost).toHaveBeenCalledWith(cart, 1000, expect.any(Object));
  });
});

it("coasts on release and brakes against forward momentum on the first reverse tick", () => {
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  const cart = makeCart();
  cart.vel.z = -16;
  cart.body.applyImpulse.mockImplementation(v => { cart.vel.z += v.z; });
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }));
  __resetInputAxisEaseForTest();
  setupInput(null);
  try {
    getAxis();
    key("keydown", "KeyW");
    for (let i = 0; i < 8; i++) {
      now += 10;
      getAxis();
    }
    key("keyup", "KeyW");
    now += 1000 / 60;
    step({ localCart: cart, phase: "running", getAxis });
    expect(cart.vel.z).toBe(-16);
    key("keydown", "KeyS");
    now += 1000 / 60;
    step({ localCart: cart, phase: "running", getAxis });
    expect(cart.vel.z).toBeCloseTo(-16 + CONFIG.driving.accel / 60);
  } finally {
    key("keyup", "KeyW");
    key("keyup", "KeyS");
    __resetInputAxisEaseForTest();
    clock.mockRestore();
  }
});

it("keeps normal throttle on a Night Shift ramp while a hop over it uses air control", () => {
  // Two perpendicular approaches to the same deck.
  setLevelHazards({
    isSquareArena: true, arenaHalf: 36,
    sampleDriveSurface: (x, z) => ({ onCap: true, y: Math.max(0, x - 4, -z - 4) / 4 }),
  });
  const driveImpulse = (z, clearance, verticalVelocity) => {
    const cart = makeCart();
    cart.pos = { x: 0, y: Math.max(0, -z - 4) / 4 + clearance, z };
    cart.vel = { x: 0, y: verticalVelocity, z: -16 };
    const forwardImpulses = [];
    cart.body.applyImpulse.mockImplementation(({ z }) => forwardImpulses.push(-z));
    step({ localCart: cart, phase: "running", getAxis: () => ({ forward: 1, turn: 0 }) });
    return Math.max(...forwardImpulses);
  };

  const flatThrottle = driveImpulse(0, 0.4, 0);
  expect(driveImpulse(-8, 0.4, 4)).toBeCloseTo(flatThrottle);
  expect(driveImpulse(-8, 2, 4)).toBeLessThan(flatThrottle / 2);

  const wallCart = makeCart();
  wallCart.pos = { x: 8, y: 1.4, z: 0 };
  wallCart.quat = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
  wallCart.vel = { x: 20, y: 5, z: 0 };
  const wallImpulses = [];
  wallCart.body.applyImpulse.mockImplementation(({ x }) => wallImpulses.push(x));
  step({ localCart: wallCart, phase: "running", getAxis: () => ({ forward: 1, turn: 0 }) });
  expect(Math.max(...wallImpulses)).toBeCloseTo(flatThrottle);
});

it("keeps tire grip on Night Shift booths and releases it on a jump at the same radius", () => {
  setLevelHazards({
    isSquareArena: true, arenaHalf: 36, hasSpawnBooths: true, acLaunchers: [{ kind: "fan" }],
    sampleDriveSurface: () => ({ onCap: true, y: 0 }),
  });
  const throttle = (x, y, z) => {
    const cart = makeCart();
    cart.pos = { x, y, z };
    const forward = [];
    cart.body.applyImpulse.mockImplementation(({ z }) => forward.push(-z));
    step({ localCart: cart, phase: "running", getAxis: () => ({ forward: 1, turn: 0 }) });
    return Math.max(...forward);
  };
  const radius = CONFIG.cart.spawnRingRadius;
  const corner = radius * Math.SQRT1_2;
  const flat = throttle(0, 0.4, 0);
  expect(throttle(corner, CONFIG.cart.spawnHeight, corner)).toBeCloseTo(flat);
  expect(throttle(corner, CONFIG.cart.spawnHeight + 2, corner)).toBeLessThan(flat / 2);
  expect(throttle(radius, CONFIG.cart.spawnHeight, 0)).toBeLessThan(flat / 2);
});

it("samples only the bank when a slope probe crosses the outer lip", () => {
  setLevelHazards({
    isSquareArena: true, arenaHalf: 36,
    sampleDriveSurface: x => ({ onCap: x <= 36, y: x <= 36 ? (x - 24) / 4 : 0 }),
  });
  const pos = { x: 35.9, y: 3.4, z: 0 };
  for (const x of [-16, 16]) expect(getRampTravelVelocityY(pos, { x, z: 0 })).toBeCloseTo(x / 4);
});

it("keeps full throttle on Slickrock's shoulder without extending ground grip to an airborne cart", () => {
  const x = 22;
  const speed = 18;
  const floor = sampleSlickrockCapSurface(x, 0).y;
  const riseSpeed = speed * (sampleSlickrockCapSurface(x + 0.5, 0).y
    - sampleSlickrockCapSurface(x - 0.5, 0).y);
  expect(riseSpeed).toBeGreaterThan(2.5);
  setLevelHazards({ sampleDriveSurface: sampleSlickrockCapSurface });
  const throttle = (positionX, y, vy) => {
    const cart = makeCart();
    cart.pos = { x: positionX, y, z: 0 };
    cart.quat = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
    cart.vel = { x: speed, y: vy, z: 0 };
    const impulses = [];
    cart.body.applyImpulse.mockImplementation(({ x: impulseX }) => impulses.push(impulseX));
    step({ localCart: cart, phase: "running", getAxis: () => ({ forward: 1, turn: 0 }) });
    return Math.max(...impulses);
  };
  const flatThrottle = throttle(0, 0.45, 0);
  expect(flatThrottle).toBeGreaterThan(0);
  expect(throttle(x, floor + 0.45, riseSpeed)).toBeCloseTo(flatThrottle);
  expect(throttle(x, floor + 2, riseSpeed)).toBeLessThan(flatThrottle / 2);
});
