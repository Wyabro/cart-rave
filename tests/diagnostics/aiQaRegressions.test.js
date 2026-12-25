// @vitest-environment happy-dom
// aiQaRegressions.test.js — regression coverage for AI-QA-1 findings.

import { afterEach, describe, expect, it, vi } from "vitest";
import { setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { setNewDriverEnabled } from "../../src/bots/driver.js";
import { resetCartTransientState } from "../../src/entities.js";
import {
  boostSegmentExitsClassicDisc,
  getAiAxis,
  routeAroundBlockingBox,
  runFixedPhysicsStep,
  setAiDeliveryTarget,
  setLevelHazards,
  setAiZoneObjective,
} from "../../src/simulation.js";
import * as GameState from "../../src/stores/gameStore.js";

function makeFakeNpc({ x = 14, y = 0.6, z = 0, vx = 0, vz = 0 } = {}) {
  const cart = {
    slotIndex: 1,
    label: "WheelSnipe",
    pos: { x, y, z },
    vel: { x: vx, y: 0, z: vz },
    quat: { x: 0, y: 0, z: 0, w: 1 },
    spawn: { x: 20, y: 6, z: 0 },
    respawnAtMs: null,
    isSuddenDeathSpectator: false,
    aiTarget: { x: 14, z: -4 },
    aiNextDecisionMs: 999999,
    aiLastProgressMs: 0,
    aiLastDistToTarget: 1,
    aiReverseUntilMs: 0,
    aiAvoidanceCommitUntilMs: 0,
    aiContestPodiumUntilMs: 0,
    aiPauseUntilMs: 0,
    collider: { handle: 55, setFriction: vi.fn(), setFrictionCombineRule: vi.fn() },
    body: {
      translation: () => ({ ...cart.pos }),
      linvel: () => ({ ...cart.vel }),
      rotation: () => ({ ...cart.quat }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
      setLinvel: vi.fn(),
      setAngvel: vi.fn(),
      applyImpulse: vi.fn(),
      applyTorqueImpulse: vi.fn(),
      wakeUp: vi.fn(),
    },
  };
  return cart;
}

afterEach(() => {
  vi.restoreAllMocks();
  setNewDriverEnabled(true);
  setLevelHazards(null);
  setAiDeliveryTarget(null);
  setAiZoneObjective(null);
  setActiveAiDifficulty("medium");
  GameState.resetRoundToLobby();
});

function sampleAxis(npc) {
  GameState.setRoundPhase("running");
  let axis;
  runFixedPhysicsStep({
    world: { step: vi.fn() }, eventQueue: { drainCollisionEvents: vi.fn() },
    allCarts: [npc], npcs: [npc], localCart: null, remoteInputs: null,
    dt: 1 / 60, now: 1000, isHost: true,
    callbacks: { getAiAxis: (t, cart) => {
      axis = getAiAxis(t, cart, [npc], [{ kind: "npc" }]);
      return axis;
    } },
  });
  return axis;
}

describe("Checkout Rush pursuit", () => {
  it("brakes for a tight return on Hard only when moving forward at speed", () => {
    const npc = makeFakeNpc({ vz: -20 });
    npc.aiDriveIntent = "chase";
    npc.aiTarget = { x: 14, z: 7 };
    setActiveAiDifficulty("hard");
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
    setAiDeliveryTarget(() => npc.aiTarget);
    expect(sampleAxis(npc).forward).toBeLessThan(0);
    npc.vel.z = 20;
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
    npc.vel.z = -8;
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
  });

  it("refreshes a moving interception quickly and keeps the chaser on the throttle", () => {
    setAiDeliveryTarget(() => ({ x: 14, z: -10, intercept: true }));
    for (const [difficulty, interval] of [["medium", 230], ["hard", 130]]) {
      const npc = makeFakeNpc({ vz: -19 });
      npc.aiNextDecisionMs = 0;
      npc.lifeCargoPoints = 3;
      setActiveAiDifficulty(difficulty);
      expect(sampleAxis(npc).forward).toBeGreaterThan(0);
      expect(npc.aiNextDecisionMs).toBeLessThanOrEqual(1000 + interval);
      expect(npc.aiTarget.intercept).toBe(true);
    }
  });

  it("lets loaded bots coast on Easy and Medium without changing Hard or Classic", () => {
    const npc = makeFakeNpc({ vz: -19 });
    npc.aiDriveIntent = "chase";
    npc.lifeCargoPoints = 3;
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
    setAiDeliveryTarget(() => ({ x: 11, z: -11 }));
    expect(sampleAxis(npc).forward).toBe(0);
    setActiveAiDifficulty("hard");
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
    npc.vel.z = -13;
    setActiveAiDifficulty("medium");
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
    setActiveAiDifficulty("easy");
    expect(sampleAxis(npc).forward).toBe(0);
    npc.lifeCargoPoints = 0;
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
  });
});

describe("Classic NPC rim recovery", () => {
  it("steers around all four Storerooms holes instead of aiming at its current position", () => {
    setActiveAiDifficulty("hard"); // Reacts to a new ring at once.
    vi.spyOn(Math, "random").mockReturnValue(0.25);
    const squareHoles = [20, -20].flatMap(x => [20, -20].map(z => ({ x, z })));
    setLevelHazards({ squareHoles, arenaHalf: 38, half: 4.25, avoidMargin: 3, influenceBand: 2 });
    for (const { x, z } of squareHoles) {
      const npc = makeFakeNpc({ x: Math.sign(x) * 32, z });
      npc.aiNextDecisionMs = 0;
      setAiZoneObjective(() => ({ count: 3, zoneX: Math.sign(x) * 8, zoneZ: z }));
      sampleAxis(npc);
      expect(Math.abs(npc._aiWorkingTarget.z - z)).toBeGreaterThan(7.25);
      expect(Math.abs(npc._aiWorkingTarget.x)).toBeGreaterThan(27.25);
    }
  });

  it("steers Classic Storerooms bots around a blocking pit instead of stalling straight across it", () => {
    setNewDriverEnabled(false); // The old rules. tests/bots/driver.test.js covers the new driver.
    setActiveAiDifficulty("hard");
    const squareHoles = [20, -20].flatMap(x => [20, -20].map(z => ({ x, z })));
    setLevelHazards({ squareHoles, arenaHalf: 38, half: 4.25, avoidMargin: 3, influenceBand: 2 }, "backrooms");
    for (const { x, z } of squareHoles) {
      const npc = makeFakeNpc({ x: Math.sign(x) * 32, z });
      npc.aiTarget = { x: Math.sign(x) * 8, z, aiDriveIntent: "chase" };
      npc.aiNextDecisionMs = 999999;
      sampleAxis(npc);
      expect(npc._aiWorkingTarget).toBeTruthy();
      expect(Math.abs(npc._aiWorkingTarget.z - z)).toBeGreaterThan(7.25);
      expect(npc.aiMotionAnchorMs).not.toBeNull();
    }
  });

  it("brakes on Cart Rave before the lip only while facing out", () => {
    const npc = makeFakeNpc({ x: 0, z: -23, vz: -8 });
    npc.aiTarget = { x: 0, z: -12 };
    expect(sampleAxis(npc).forward).toBeLessThan(0);
    npc.quat = { x: 0, y: 1, z: 0, w: 0 };
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
  });

  it("does not apply Classic rim braking outside the Blue Light approach", () => {
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -8 }));
    const npc = makeFakeNpc({ x: 0, z: -23, vz: -8 });
    npc.aiTarget = { x: 0, z: -8 };
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
  });

  it("brakes when moving away from a nearby Blue Light circle at speed", () => {
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -12 }));
    const npc = makeFakeNpc({ x: 0, z: -23, vz: -8 });
    npc.aiTarget = { x: 0, z: -12 };
    expect(sampleAxis(npc).forward).toBeLessThan(0);
  });

  it("holds a quiet scoring position past the stuck timeout", () => {
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -12 }));
    const npc = makeFakeNpc({ x: 0, z: -10 });
    npc.aiTarget = { x: 0, z: -12, aiDriveIntent: "patrol" };
    npc.aiLastProgressMs = -10000;
    expect(sampleAxis(npc).forward).toBe(0);
  });

  it("ends a defensive run before momentum carries the cart past the rim", () => {
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -12 }));
    const npc = makeFakeNpc({ x: 0, z: -16.3, vz: -8.5 });
    npc.aiTarget = { x: 0, z: -19, defending: true, zoneIndex: 0 };
    expect(sampleAxis(npc).forward).toBeLessThan(0);
  });

  it("reconsiders a defensive chase on the next tick after a knockback", () => {
    setAiZoneObjective(() => ({ count: 3, index: 0, zoneX: 0, zoneZ: -12 }));
    const npc = makeFakeNpc({ x: 0, z: -21 });
    npc.aiTarget = { x: 1, z: -18, defending: true, zoneIndex: 0 };
    sampleAxis(npc);
    expect(npc.aiNextDecisionMs).toBe(1000);
    sampleAxis(npc);
    expect(npc.aiTarget.defending).toBeFalsy();
    expect(npc.aiTarget.z).toBeCloseTo(-12);
  });

  it("drops the previous zone target as soon as the announced circle opens", () => {
    setActiveAiDifficulty("hard"); // Lower tiers notice the new ring a little later.
    setAiZoneObjective(() => ({ count: 3, index: 1, zoneX: 12, zoneZ: 0 }));
    const npc = makeFakeNpc({ x: 0, z: -12 });
    npc.aiTarget = { x: 11, z: 0, preview: true, zoneIndex: 0, zoneHold: true };
    sampleAxis(npc);
    expect(npc.aiNextDecisionMs).toBe(1000);
    sampleAxis(npc);
    expect(npc.aiTarget.zoneIndex).toBe(1);
    expect(npc.aiTarget.preview).toBeFalsy();
  });

  it("brakes before reaching the Sundial posts only in Classic", () => {
    setLevelHazards({ isOctagon: true, arenaHalf: 31.7, podiumFloorY: () => 0 });
    const npc = makeFakeNpc({ x: 9, z: -25, vz: -10 });
    npc.aiTarget = { x: 0, z: -15 };
    expect(sampleAxis(npc).forward).toBeLessThan(0);
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -15 }));
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
  });

  it("stops backing off a Sundial post when the nose turns inward", () => {
    setLevelHazards({ isOctagon: true, arenaHalf: 31.7, podiumFloorY: () => 0 });
    const npc = makeFakeNpc({ x: 11, z: -30 });
    expect(sampleAxis(npc).forward).toBeLessThan(0);
    npc.quat = { x: 0, y: 1, z: 0, w: 0 };
    expect(sampleAxis(npc).forward).toBeGreaterThan(0);
  });
});

describe("AI-QA-1 regressions", () => {
  it.each(["easy", "medium", "hard"])("recovers on Night Shift across repeated %s target changes", tier => {
    setLevelHazards({ isSquareArena: true, arenaHalf: 38 });
    setActiveAiDifficulty(tier);
    GameState.setRoundPhase("running");
    const npc = makeFakeNpc({ x: -25, z: 16 });
    const random = vi.spyOn(Math, "random").mockReturnValue(0.4);
    try {
      for (let now = 1000; now <= 3000 && !npc.aiReverseUntilMs; now += 250) {
        npc.aiNextDecisionMs = now;
        runFixedPhysicsStep({
          world: { step: vi.fn() }, eventQueue: { drainCollisionEvents: vi.fn() },
          allCarts: [npc], npcs: [npc], localCart: null, remoteInputs: null,
          dt: 1 / 60, now, isHost: true,
          callbacks: { getAiAxis: (t, cart) => getAiAxis(t, cart, [npc], [{ kind: "npc" }]) },
        });
      }
      expect(npc.aiReverseUntilMs).toBeGreaterThan(0);
      resetCartTransientState(npc);
      expect(npc.aiMotionAnchorMs).toBeNull();
    } finally {
      random.mockRestore();
    }
  });

  it("resetCartTransientState clears AI commitments, ring plans, chance rolls and working targets", () => {
    const cart = makeFakeNpc();
    cart.aiAvoidanceCommitUntilMs = 5000;
    cart.aiContestPodiumUntilMs = 6000;
    cart.aiZonePlan = { index: 0, madeAtMs: 100, awayUntilMs: 6000, breakAtMs: null };
    cart.aiChanceRolls = { chase: { atMs: 100, value: .2 } };
    cart._aiWorkingTarget = { x: 1, z: 2 };

    resetCartTransientState(cart);

    expect(cart.aiAvoidanceCommitUntilMs).toBe(0);
    expect(cart.aiContestPodiumUntilMs).toBe(0);
    expect(cart.aiZonePlan).toBeNull();
    expect(cart.aiChanceRolls).toBeNull();
    expect(cart._aiWorkingTarget).toBeNull();
  });

  it("boostSegmentExitsClassicDisc returns false when a square arena is active", () => {
    setLevelHazards({
      isSquareArena: true,
      arenaHalf: 34,
      squareHoles: [],
      boxKeepOuts: [],
    });
    // * Outside Classic radius (26.4m) but safely inside square arena (34m).
    expect(boostSegmentExitsClassicDisc(28, 0, 30, 0)).toBe(false);
  });

  it("routeAroundBlockingBox skips corners blocked by another box keep-out", () => {
    setLevelHazards({
      isSquareArena: true,
      arenaHalf: 34,
      squareHoles: [],
      boxKeepOuts: [
        // * Main blocker between (-10, 0) and (10, 0)
        { x: 0, z: 0, hx: 3, hz: 3, margin: 1.0, wall: true },
        // * Second box sitting right on the +Z corners of the main blocker
        { x: 0, z: 6, hx: 7, hz: 2.5, margin: 1.0, wall: true },
      ],
    });
    const wp = routeAroundBlockingBox(-10, 0.5, 10, 0.5, 0.5);
    expect(wp).not.toBeNull();
    // * Even though start/target are slightly +Z, +Z corners fall inside the second box,
    // * so routing must pick a clear -Z corner instead.
    expect(wp.z).toBeLessThan(0);
  });

  it("Hard close-range tangent disengage is not clobbered by stuck-reverse on the same tick", () => {
    setActiveAiDifficulty("hard");
    GameState.setRoundPhase("running");
    const human = makeFakeNpc({ x: 14, y: 0.6, z: -3 });
    human.slotIndex = 0;
    const npc = makeFakeNpc({ x: 14, y: 0.6, z: 0, vx: 0, vz: 0 });
    npc.aiLastProgressMs = 0;

    const allCarts = [human, npc];
    const netSlots = [
      { kind: "human", connId: "h1" },
      { kind: "npc", connId: null },
    ];

    // * Populate scratch via runFixedPhysicsStep so getAiAxis sees npc's pose/vel.
    let axisOut = null;
    runFixedPhysicsStep({
      world: { step: vi.fn() },
      eventQueue: { drainCollisionEvents: vi.fn() },
      allCarts,
      localCart: null,
      remoteInputs: null,
      npcs: [npc],
      dt: 1 / 60,
      now: 3000,
      isHost: true,
      callbacks: {
        getAiAxis: (now, cart) => {
          axisOut = getAiAxis(now, cart, allCarts, netSlots);
          return axisOut;
        },
      },
    });

    expect(npc.aiAvoidanceCommitUntilMs).toBe(3700);
    expect(npc.aiReverseUntilMs).toBe(0);
    expect(axisOut.forward).toBeGreaterThan(0);
  });

  it("Backrooms panic-reverse clamps escape target inside the arena floor", () => {
    setLevelHazards({
      arenaHalf: 38,
      holeCenter: 20,
      half: 4.25,
      avoidMargin: 3.1,
      influenceBand: 2.0,
      squareHoles: [{ x: 20, z: 20 }],
    });
    GameState.setRoundPhase("running");
    // * Cart diving toward hole (20, 20) from (26, 26) with target further out
    const npc = makeFakeNpc({ x: 26, y: 0.6, z: 26, vx: -8, vz: -8 });
    npc.aiTarget = { x: 24, z: 24 };
    npc.aiNextDecisionMs = 999999;

    runFixedPhysicsStep({
      world: { step: vi.fn() },
      eventQueue: { drainCollisionEvents: vi.fn() },
      allCarts: [npc],
      localCart: null,
      remoteInputs: null,
      npcs: [npc],
      dt: 1 / 60,
      now: 1000,
      isHost: true,
      callbacks: {
        getAiAxis: (now, cart) => getAiAxis(now, cart, [npc], [{ kind: "npc", connId: null }]),
      },
    });

    expect(npc.aiReverseUntilMs).toBeGreaterThan(1000);
    // * Must be clamped inside arenaHalf - 2.8 = 35.2 (not 47.5 off the floor!)
    expect(Math.abs(npc.aiTarget.x)).toBeLessThanOrEqual(35.2);
    expect(Math.abs(npc.aiTarget.z)).toBeLessThanOrEqual(35.2);
  });
});
