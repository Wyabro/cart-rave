// @vitest-environment happy-dom
// aiQaRegressions.test.js — regression coverage for AI-QA-1 findings.

import { afterEach, describe, expect, it, vi } from "vitest";
import { setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { markCupRivals } from "../../src/progression/cupRivals.js";
import { resetCartTransientState } from "../../src/entities.js";
import {
  getAiAxis,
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
    aiReverseUntilMs: 0,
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
  setLevelHazards(null);
  setAiDeliveryTarget(null);
  setAiZoneObjective(null);
  setActiveAiDifficulty("medium");
  GameState.resetRoundToLobby();
});

/** The controls once the bot has had time to make a plan. */
function plannedAxis(npc) {
  sampleAxis(npc, 1000);
  return sampleAxis(npc, 1100);
}

function sampleAxis(npc, now = 1000, carts = [npc], slots = [{ kind: "npc" }]) {
  GameState.setRoundPhase("running");
  let axis;
  runFixedPhysicsStep({
    world: { step: vi.fn() }, eventQueue: { drainCollisionEvents: vi.fn() },
    allCarts: [npc], npcs: [npc], localCart: null, remoteInputs: null,
    dt: 1 / 60, now, isHost: true,
    callbacks: { getAiAxis: (t, cart) => {
      axis = getAiAxis(t, cart, carts, slots);
      return axis;
    } },
  });
  return axis;
}

describe("Campaign decision tempo", () => {
  it.each(["easy", "medium", "hard"])("eases into %s in five matches without changing the underlying tier", difficulty => {
    setActiveAiDifficulty(difficulty);
    vi.spyOn(Math, "random").mockReturnValue(.8);
    const slots = [{ kind: "human" }, { kind: "npc", name: "Karen" }];
    const npc = makeFakeNpc();
    npc.label = "Karen";
    function interval() {
      npc.aiNextDecisionMs = 0;
      sampleAxis(npc, 1000, [null, npc], slots);
      return npc.aiNextDecisionMs - 1000;
    }
    const base = interval();
    expect(base).toBeGreaterThan(0);
    expect(npc.cupDecisionScale).toBeUndefined();
    for (const [index, scale] of [1.08, 1.06, 1.04, 1.02, 1].entries()) {
      markCupRivals([npc], slots, false, { matchIndex: index });
      expect(interval()).toBeCloseTo(base * scale);
    }
    // Replaying a match replaces its setting. Boss encounters have no index.
    markCupRivals([npc], slots, false, { matchIndex: 0 });
    expect(interval()).toBeCloseTo(base * 1.08);
    markCupRivals([npc], slots);
    expect(interval()).toBeCloseTo(base);
  });
});

describe("Chase targets crossing the rim", () => {
  const slots = [{ kind: "human", connId: "first" }, { kind: "npc" }, { kind: "human", connId: "second" }];

  function chase() {
    vi.spyOn(Math, "random").mockReturnValue(0.2);
    const npc = makeFakeNpc();
    const first = Object.assign(makeFakeNpc({ z: -4 }), { slotIndex: 0 });
    const second = Object.assign(makeFakeNpc({ z: 7 }), { slotIndex: 2 });
    npc.aiNextDecisionMs = 0;
    const step = now => sampleAxis(npc, now, [first, npc, second], slots);
    return { first, npc, second, step };
  }

  it("keeps a recoverable player, then changes target and steering on the first tick below the rim", () => {
    const { first, npc, step } = chase();
    first.vel.y = -9;
    step(1000);
    step(1100);
    const old = npc.aiTarget;
    expect(old.aiDriveIntent).toBe("chase");
    expect(old.z).toBeLessThan(0);
    expect(npc.aiNextDecisionMs).toBeGreaterThan(1132);
    first.pos.y = -2;
    step(1116);
    expect(npc.aiTarget).toBe(old);
    first.pos.y = -2.01;
    step(1132);
    expect(npc.aiTarget.z).toBeGreaterThan(0);
    expect(npc.aiTarget.aiDriveIntent).toBe("chase");
    expect(npc.aiPlanMadeAtMs).toBe(1132);
  });

  it("patrols when the only opponent falls and can hunt them again after recovery", () => {
    const { first, npc, second, step } = chase();
    second.respawnAtMs = 5000;
    step(1000);
    first.pos.y = -3;
    step(1016);
    expect(npc.aiTarget.aiDriveIntent).toBe("patrol");
    first.pos.y = 0.6;
    step(npc.aiNextDecisionMs + 1);
    expect(npc.aiTarget.aiDriveIntent).toBe("chase");
  });

  it("forgets a fallen target during a pause and picks a new one on the first tick back", () => {
    const { first, npc, step } = chase();
    step(1000);
    step(1100);
    expect(npc.aiTarget.targetSlot).toBe(0);
    npc.aiPauseUntilMs = 1132;
    first.pos.y = -2.1;
    expect(step(1116).forward).toBe(0);
    expect(npc.aiTarget?.targetSlot).toBeUndefined();
    step(1132);
    expect(npc.aiTarget.targetSlot).toBe(2);
    expect(npc.aiPlanMadeAtMs).toBe(1132);
  });

  it("returns to holding Blue Light when its intruder falls", () => {
    const { first, npc, second, step } = chase();
    npc.aiTarget.zoneIndex = 0;
    first.pos.z = -1;
    second.respawnAtMs = 5000;
    setAiZoneObjective(() => ({ count: 3, index: 0, zoneX: 14, zoneZ: 0 }));
    step(1000);
    expect(npc.aiTarget.defending).toBe(true);
    first.pos.y = -2.1;
    step(1016);
    expect(npc.aiTarget).toMatchObject({ zoneHold: true, aiDriveIntent: "patrol" });
  });

  it("rejects a Checkout cutoff while the mode still reports a fallen carrier", () => {
    const { first, npc, second, step } = chase();
    second.respawnAtMs = 5000;
    setAiDeliveryTarget(() => ({ x: 14, z: -6, intercept: true, targetSlot: 0 }));
    step(1000);
    step(1100);
    expect(npc.aiTarget.intercept).toBe(true);
    first.pos.y = -2.1;
    step(1116);
    expect(npc.aiTarget.aiDriveIntent).toBe("patrol");
    expect(npc.aiTarget.intercept).toBeUndefined();
    expect(npc.aiPlanMadeAtMs).toBe(1116);
  });

  it("drops a Cup grudge only when the actual rival falls", () => {
    const { first, npc, second, step } = chase();
    Object.assign(npc, { cupRival: "Karen", grudgeSlot: 2, grudgeUntilMs: 4000 });
    second.pos.y = 0;
    npc.pos.y = 0;
    step(1000);
    const grudge = npc.aiTarget;
    expect(grudge.tactic).toBe("grudge");
    first.pos.y = -3;
    step(1016);
    expect(npc.aiTarget).toBe(grudge);
    second.pos.y = -2.1;
    step(1032);
    expect(npc.aiTarget.aiDriveIntent).toBe("patrol");
  });
});

describe("Checkout Rush pursuit", () => {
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
    const npc = makeFakeNpc({ vz: -21 });
    npc.lifeCargoPoints = 3;
    const forwardOn = (difficulty) => {
      setActiveAiDifficulty(difficulty);
      return sampleAxis(npc).forward;
    };
    expect(forwardOn("easy")).toBeGreaterThan(0);
    setAiDeliveryTarget(() => ({ x: 11, z: -11 }));
    expect(forwardOn("medium")).toBe(0);
    expect(forwardOn("hard")).toBeGreaterThan(0);
    npc.vel.z = -16;
    expect(forwardOn("medium")).toBeGreaterThan(0);
    expect(forwardOn("easy")).toBe(0);
    npc.lifeCargoPoints = 0;
    expect(forwardOn("easy")).toBeGreaterThan(0);
  });
});

describe("Classic NPC rim recovery", () => {
  it("brakes on Cart Rave before the lip only while facing out", () => {
    const forward = (quat) => {
      const npc = makeFakeNpc({ x: 0, z: -23, vz: -8 });
      npc.aiTarget = { x: 0, z: -12 };
      return plannedAxis(Object.assign(npc, { quat })).forward;
    };
    expect(forward({ x: 0, y: 0, z: 0, w: 1 })).toBeLessThan(0);
    expect(forward({ x: 0, y: 1, z: 0, w: 0 })).toBeGreaterThan(0);
  });

  it("brakes when moving away from a nearby Blue Light circle at speed", () => {
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -12 }));
    const npc = makeFakeNpc({ x: 0, z: -23, vz: -8 });
    npc.aiTarget = { x: 0, z: -12 };
    expect(plannedAxis(npc).forward).toBeLessThan(0);
  });

  it("holds a quiet scoring position past the stuck timeout", () => {
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -12 }));
    const npc = makeFakeNpc({ x: 0, z: -10 });
    npc.aiTarget = { x: 0, z: -12, aiDriveIntent: "patrol" };
    expect(plannedAxis(npc).forward).toBe(0);
  });

  it("ends a defensive run before momentum carries the cart past the rim", () => {
    setAiZoneObjective(() => ({ count: 3, zoneX: 0, zoneZ: -12 }));
    const npc = makeFakeNpc({ x: 0, z: -16.3, vz: -8.5 });
    npc.aiTarget = { x: 0, z: -19, defending: true, zoneIndex: 0 };
    expect(plannedAxis(npc).forward).toBeLessThan(0);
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

  it("resetCartTransientState clears ring plans, chance rolls, and bot plan/run-up fields", () => {
    const cart = makeFakeNpc();
    cart.spawnYaw = 1.25;
    cart.aiZonePlan = { index: 0, madeAtMs: 100, awayUntilMs: 6000, breakAtMs: null };
    cart.aiChanceRolls = { chase: { atMs: 100, value: .2 } };
    cart.aiPlanMadeAtMs = 4500;
    cart.aiPlanYaw = -2.1;
    cart.aiPlanPedal = 3;
    cart.aiPlanEscaping = true;
    cart.aiRunUpUntilMs = 9200;
    cart.lastRamTimeMs = 5400;
    cart._shoveSmokeUntilMs = 6000;
    cart._boostFxUntil = 6100;
    cart._bleedUntil = 6200;
    cart._boostHitLanded = true;
    cart._boostContactUntil = 6300;
    cart._hostBoostEnded = true;

    resetCartTransientState(cart);

    expect(cart.aiZonePlan).toBeNull();
    expect(cart.aiChanceRolls).toBeNull();
    expect(cart.aiPlanMadeAtMs).toBeNull();
    expect(cart.aiPlanYaw).toBe(1.25);
    expect(cart.aiPlanPedal).toBe(0);
    expect(cart.aiPlanEscaping).toBe(false);
    expect(cart.aiRunUpUntilMs).toBe(0);
    expect(cart.lastRamTimeMs).toBe(0);
    expect(cart._shoveSmokeUntilMs).toBe(0);
    expect(cart._boostFxUntil).toBe(0);
    expect(cart._bleedUntil).toBe(0);
    expect(cart._boostHitLanded).toBe(false);
    expect(cart._boostContactUntil).toBe(0);
    expect(cart._hostBoostEnded).toBe(false);
  });

  it("skips post-ram takeRunUp in Checkout Rush and during Karen's grudge, while keeping it in Classic", () => {
    const goal = { x: 12, z: -12, aiDriveIntent: "chase" };

    // Checkout Rush: post-ram must not overwrite delivery target or lock decisions for 2.6–4.0 s.
    setAiDeliveryTarget(() => ({ x: 12, z: -12 }));
    const rushNpc = makeFakeNpc({ x: 14, z: 0, vz: -10 });
    rushNpc.aiTarget = { ...goal };
    rushNpc.lastRamTimeMs = 1000;
    sampleAxis(rushNpc, 1000);
    expect(rushNpc.aiTarget).toEqual(goal);
    expect(rushNpc.aiRunUpUntilMs ?? 0).toBe(0);

    // Karen's active grudge in Classic: must stay locked on grudge target after a ram.
    setAiDeliveryTarget(null);
    const grudgeNpc = makeFakeNpc({ x: 14, z: 0, vz: -10 });
    grudgeNpc.aiTarget = { ...goal, tactic: "grudge" };
    grudgeNpc.lastRamTimeMs = 1000;
    sampleAxis(grudgeNpc, 1000);
    expect(grudgeNpc.aiTarget.tactic).toBe("grudge");
    expect(grudgeNpc.aiRunUpUntilMs ?? 0).toBe(0);

    // Standard Classic: post-ram still triggers takeRunUp.
    const classicNpc = makeFakeNpc({ x: 14, z: 0, vz: -10 });
    classicNpc.aiTarget = { ...goal };
    classicNpc.lastRamTimeMs = 1000;
    sampleAxis(classicNpc, 1000);
    expect(classicNpc.aiRunUpUntilMs).toBeGreaterThan(1000);
    expect(classicNpc.aiTarget.aiDriveIntent).toBe("patrol");
  });
});
