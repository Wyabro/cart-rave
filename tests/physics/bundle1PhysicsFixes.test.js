// @vitest-environment happy-dom
// bundle1PhysicsFixes.test.js — regression tests for charge boost launchAccelMul
// duration, unstickStillSinceMs -Infinity guard, and runFixedPhysicsStep null cart.body guards.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { CONFIG } from "../../src/config.js";
import { runFixedPhysicsStep } from "../../src/simulation.js";
import { resetCartIdleWatch, resetCartTransientState } from "../../src/entities.js";
import * as GameState from "../../src/stores/gameStore.js";

function makePhysicsCart({
  slotIndex = 0,
  pos = { x: 0, y: 0, z: 0 },
  linvel = { x: 0, y: 0, z: 0 },
  mass = 20,
} = {}) {
  const impulses = [];
  const frictionCalls = [];
  let _pos = { ...pos };
  let _lv = { ...linvel };
  const cart = {
    slotIndex,
    body: {
      translation: () => ({ ..._pos }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      linvel: () => ({ ..._lv }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
      mass: () => mass,
      applyImpulse: (imp) => {
        impulses.push({ x: imp.x, y: imp.y, z: imp.z });
        _lv.x += imp.x / mass;
        _lv.y += imp.y / mass;
        _lv.z += imp.z / mass;
      },
      applyTorqueImpulse: () => {},
      wakeUp: () => {},
      setLinvel: (v) => { _lv = { ...v }; },
      setAngvel: () => {},
    },
    collider: {
      handle: 100 + slotIndex,
      setFriction: (mu) => frictionCalls.push(mu),
    },
    respawnAtMs: null,
    isSuddenDeathSpectator: false,
    ramBoostActiveUntilMs: 0,
    ramBoostDurationMs: 0,
    lastRamBoostTimeMs: Number.NEGATIVE_INFINITY,
    isChargingBoost: false,
    boostChargeStartedAtMs: 0,
    boostCooldownUntilMs: 0,
    boostChargeMultiplier: 1,
    nitroStreakCharged: false,
    chargeUpSfxId: null,
    hopAwaitingLand: false,
    hopAirborne: false,
    comboTier: 0,
    comboExpiryMs: 0,
    hasSpilled: false,
    pendingRam: null,
    unstickStillSinceMs: 0,
    idleStillSinceMs: 0,
    idleAnchorX: pos.x,
    idleAnchorZ: pos.z,
    impulses,
    frictionCalls,
    setLinvelForTest: (v) => { _lv = { ...v }; },
  };
  return cart;
}

describe("Charge boost launchAccelMul elapsed time", () => {
  beforeEach(() => {
    GameState.syncRoundPhase("running");
  });

  it("limits launchAccelMul to the configured 0.20s launchWindowSec after a 1.5x charge boost", () => {
    const rb = CONFIG.cart.ramBoost;
    const chargeCfg = rb.boostCharge;
    const cart = makePhysicsCart({ pos: { x: 0, y: CONFIG.booth.platformY, z: 0 } });
    // Arm full charge ready to auto-release at now = 1500.
    cart.isChargingBoost = true;
    cart.boostChargeStartedAtMs = 0;

    const dt = 1 / 60;
    const stepForward = (now) => {
      cart.impulses.length = 0;
      cart.setLinvelForTest({ x: 0, y: 0, z: -5 }); // 5 m/s forward (yaw=0 -> forward = -Z)
      runFixedPhysicsStep({
        world: null,
        eventQueue: null,
        allCarts: [cart],
        localCart: cart,
        remoteInputs: null,
        npcs: [],
        dt,
        now,
        isHost: true,
        callbacks: {
          getAxis: () => ({ forward: 1, turn: 0, boostHeld: true }),
        },
      });
      // Drive impulse is the last Z impulse (after burst/grip).
      const zImpulses = cart.impulses.filter((imp) => Math.abs(imp.z) > 1e-4);
      return zImpulses[zImpulses.length - 1];
    };

    // Release at now=1500 (sets 1.5 * durationSec * 1000 = 2550ms window).
    const atRelease = stepForward(1500);
    expect(cart.isChargingBoost).toBe(false);
    expect(cart.ramBoostDurationMs).toBeCloseTo(rb.durationSec * 1.5 * 1000, 3);
    expect(cart.ramBoostActiveUntilMs).toBeCloseTo(1500 + rb.durationSec * 1.5 * 1000, 3);
    // Inside launch window (elapsed = 0s < 0.20s): accelRate = boostedAccel * launchAccelMul.
    const expectedLaunchDriveZ = -20 * rb.boostedAccel * rb.launchAccelMul * dt;
    // 5 + 28 m/s already exceeds cruise. Do not add a second drive impulse.
    expect(atRelease.z).toBeCloseTo(-20 * chargeCfg.burstImpulse, 3);

    // At +0.10s (still inside 0.20s window): launchAccelMul still active.
    const insideWindow = stepForward(1600);
    expect(insideWindow.z).toBeCloseTo(expectedLaunchDriveZ, 3);

    // At +0.25s (past 0.20s window): launchAccelMul must have ended (previously lasted 1.05s).
    const pastWindow = stepForward(1750);
    const expectedBaseDriveZ = -20 * rb.boostedAccel * dt;
    expect(pastWindow.z).toBeCloseTo(expectedBaseDriveZ, 3);

    // Check charge boost release duration > normal duration, and reset clears it.
    expect(chargeCfg.enabled).toBe(true);
    resetCartTransientState(cart);
    expect(cart.ramBoostDurationMs).toBe(0);
  });
});

describe("unstickStillSinceMs -Infinity truthiness fix", () => {
  beforeEach(() => {
    GameState.syncRoundPhase("running");
  });

  it("resetCartIdleWatch resets timers to 0 instead of -Infinity", () => {
    const cart = makePhysicsCart({ pos: { x: 1, y: 0, z: 2 } });
    cart.idleStillSinceMs = 1234;
    cart.unstickStillSinceMs = 5678;

    resetCartIdleWatch(cart);

    expect(cart.idleStillSinceMs).toBe(0);
    expect(cart.unstickStillSinceMs).toBe(0);
  });

  it("does not trigger immediate unstick jitter or friction cut when unstickStillSinceMs is -Infinity", () => {
    const cart = makePhysicsCart({ pos: { x: 10, y: 0, z: 0 } }); // on deck, below booth.platformY - 1
    cart.unstickStillSinceMs = Number.NEGATIVE_INFINITY;

    runFixedPhysicsStep({
      world: null,
      eventQueue: null,
      allCarts: [cart],
      localCart: cart,
      remoteInputs: null,
      npcs: [],
      dt: 1 / 60,
      now: 1000,
      isHost: true,
      callbacks: { getAxis: () => ({ forward: 0, turn: 0, boostHeld: false }) },
    });

    // Must stamp unstickStillSinceMs = 1000 without applying unstick upward impulse or 0.35x friction.
    expect(cart.unstickStillSinceMs).toBe(1000);
    expect(cart.impulses.some((imp) => imp.y > 0)).toBe(false);
    expect(cart.frictionCalls).not.toContain((CONFIG.cart.friction ?? 1.1) * 0.35);

    // Once unstickAfterMs (2000ms) has genuinely elapsed while still, unstick engages.
    runFixedPhysicsStep({
      world: null,
      eventQueue: null,
      allCarts: [cart],
      localCart: cart,
      remoteInputs: null,
      npcs: [],
      dt: 1 / 60,
      now: 3000,
      isHost: true,
      callbacks: { getAxis: () => ({ forward: 0, turn: 0, boostHeld: false }) },
    });
    expect(cart.impulses.some((imp) => imp.y > 0)).toBe(true);
    expect(cart.frictionCalls).toContain((CONFIG.cart.friction ?? 1.1) * 0.35);
  });
});

describe("runFixedPhysicsStep null cart.body guards", () => {
  beforeEach(() => {
    GameState.syncRoundPhase("running");
  });

  it("skips localCart, remoteCart, npc, and pendingRam entries when body is null", () => {
    const localCart = { slotIndex: 0, body: null, isSuddenDeathSpectator: false };
    const remoteCart = { slotIndex: 1, body: null, isSuddenDeathSpectator: false };
    const npcCart = { slotIndex: 2, body: null, isSuddenDeathSpectator: false };
    const pendingRamCart = {
      slotIndex: 3,
      body: null,
      isSuddenDeathSpectator: false,
      pendingRam: {
        impulse: { x: 80, y: 0, z: 0 },
        totalSteps: 1,
        remainingSteps: 1,
      },
    };
    const onSpill = vi.fn();

    expect(() =>
      runFixedPhysicsStep({
        world: null,
        eventQueue: null,
        allCarts: [localCart, remoteCart, npcCart, pendingRamCart],
        localCart,
        remoteInputs: new Map([["remote-1", { throttle: 1, steer: 0.5, nitro: true }]]),
        npcs: [null, npcCart],
        dt: 1 / 60,
        now: 1000,
        isHost: true,
        callbacks: {
          getAxis: () => ({ forward: 1, turn: 0, boostHeld: true }),
          getAiAxis: () => ({ forward: 1, turn: 0, boostHeld: false }),
          resolveCartForConn: () => remoteCart,
          onSpill,
        },
      }),
    ).not.toThrow();

    expect(onSpill).not.toHaveBeenCalled();
  });
});
