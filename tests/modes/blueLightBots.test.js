import { setStepRoundNowMs } from "../../src/physics/stepState.js";
import { setRoundStartedAtMs } from "../../src/stores/gameStore.js";
// @vitest-environment happy-dom
// blueLightBots.test.js — MODE-01: NPCs must be motivated to hold the zone.
//
// Check the regular goals and the inputs that break up a settled crowd.

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { getAiAxis, pickAiZoneTarget, aiZoneCommitted, setAiZoneObjective, setLevelHazards } from "../../src/simulation.js";
import { setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { createMotion, advanceMotion } from "../../src/bots/cartPrediction.js";
import { _scratchAngvel, _scratchLinvel, _scratchPos, _scratchRot } from "../../src/physics/stepState.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import { markCupRivals } from "../../src/progression/cupRivals.js";

const RADIUS = CONFIG.modes.blueLightSpecial.radiusM;
const ZONE = { count: 3, zoneX: 10, zoneZ: 10 };

function cartAt(x, z, extra = {}) {
  return {
    body: { translation: () => ({ x, y: 0, z }) },
    respawnAtMs: null,
    isSuddenDeathSpectator: false,
    ...extra,
  };
}

const npc = cartAt(0, 0);

beforeEach(() => {
  setAiZoneObjective(null);
});

describe("pickAiZoneTarget — approach", () => {
  it("faces the announced zone while holding, and routes late arrivals to it", () => {
    const warning = { ...ZONE, warnRemainingMs: 800, nextX: -10, nextZ: 10 };
    expect(pickAiZoneTarget(npc, { x: 10, z: 10 }, [npc], warning, false))
      .toMatchObject({ x: expect.closeTo(-10), z: expect.closeTo(10), aiDriveIntent: "patrol" });
    expect(pickAiZoneTarget(npc, { x: -3, z: 10 }, [npc], warning, false))
      .toMatchObject({ x: expect.closeTo(-10), z: expect.closeTo(10), aiDriveIntent: "chase" });
    expect(pickAiZoneTarget(npc, { x: 10, z: 10 }, [npc], { ...warning, warnRemainingMs: null }, false))
      .toMatchObject({ x: 10, z: 10 });
  });

  it("targets the announced Sundial podium", () => {
    setLevelHazards({ isOctagon: true, arenaHalf: 26.4, podiumFloorY: () => 0.5,
      circularKeepOuts: [{ x: 0, z: 0, radius: 9.5, solid: true }] });
    try {
      const warning = { ...ZONE, warnRemainingMs: 600, nextX: 0, nextZ: 0 };
      expect(pickAiZoneTarget(npc, { x: 10, z: 10 }, [npc], warning, false))
        .toMatchObject({ x: 0, z: 0 });
    } finally { setLevelHazards(null); }
  });
  it("keeps Red Rock chase targets inside the round rim", () => {
    setLevelHazards({ isRoundArena: true, arenaHalf: 27 });
    try {
      const target = pickAiZoneTarget(npc, { x: 0, z: 0 }, [npc], { count: 3, zoneX: 24, zoneZ: -24 }, false);
      expect(Math.hypot(target.x, target.z)).toBeCloseTo(23);
    } finally {
      setLevelHazards(null);
    }
  });

  it("drives onto the Sundial podium and contests opponents on it", () => {
    setLevelHazards({
      isOctagon: true, arenaHalf: 26.4, podiumFloorY: () => 0.5,
      circularKeepOuts: [{ x: 0, z: 0, radius: 9.5, solid: true }],
    });
    try {
      const zone = { count: 3, zoneX: 0, zoneZ: 0 };
      const carts = [npc, cartAt(2, 1)];
      expect(pickAiZoneTarget(npc, { x: 20, z: 0 }, carts, zone, false)).toMatchObject({ x: 0, z: 0 });
      expect(pickAiZoneTarget(npc, { x: 0, z: 0 }, carts, zone, false)).toMatchObject({ x: 2, z: 1 });
    } finally {
      setLevelHazards(null);
    }
  });

  it("drives for the zone centre when outside it", () => {
    const from = { x: 0, y: 0, z: 0 };
    const target = pickAiZoneTarget(npc, from, [npc], ZONE, false);
    expect(target.aiDriveIntent).toBe("chase");
    expect(Math.hypot(target.x - ZONE.zoneX, target.z - ZONE.zoneZ)).toBeLessThan(0.5);
  });

  it("treats the rim band as still-outside so a bot on the edge commits inward", () => {
    const from = { x: ZONE.zoneX + RADIUS * 0.8, y: 0, z: ZONE.zoneZ };
    const target = pickAiZoneTarget(npc, from, [npc], ZONE, false);
    expect(target.aiDriveIntent).toBe("chase");
    expect(Math.hypot(target.x - ZONE.zoneX, target.z - ZONE.zoneZ)).toBeLessThan(0.5);
  });
});

describe("pickAiZoneTarget — hold and contest", () => {
  it("holds the centre when nothing else is in the zone", () => {
    const from = { x: ZONE.zoneX + 1, y: 0, z: ZONE.zoneZ };
    const target = pickAiZoneTarget(npc, from, [npc], ZONE, false);
    expect(target.aiDriveIntent).toBe("patrol");
    expect(target.x).toBeCloseTo(ZONE.zoneX, 5);
    expect(target.z).toBeCloseTo(ZONE.zoneZ, 5);
  });

  it("rams the nearest rival that is contesting the zone", () => {
    const from = { x: ZONE.zoneX + 1, y: 0, z: ZONE.zoneZ };
    const nearRival = cartAt(ZONE.zoneX - 3, ZONE.zoneZ + 1);
    const farRival = cartAt(ZONE.zoneX + 2, ZONE.zoneZ);
    const target = pickAiZoneTarget(npc, from, [npc, farRival, nearRival], ZONE, false);
    expect(target.aiDriveIntent).toBe("chase");
    expect(Math.hypot(target.x - ZONE.zoneX, target.z - ZONE.zoneZ)).toBeLessThan(
      Math.hypot(nearRival.body.translation().x - ZONE.zoneX, nearRival.body.translation().z - ZONE.zoneZ),
    );
  });

  it("declines targets beyond the scoring rim, even for an aggressor", () => {
    const guard = cartAt(10, 10, { aiPersonality: { name: "aggressor" } });
    const outside = cartAt(10 + RADIUS + 0.1, 10);
    expect(pickAiZoneTarget(guard, guard.body.translation(), [guard, outside], ZONE, false).aiDriveIntent)
      .toBe("patrol");
  });

  it("lets an aggressor defend the perimeter while a lurker holds the centre", () => {
    const intruder = cartAt(10 + RADIUS * 0.85, 10);
    for (const [name, intent] of [["aggressor", "chase"], ["lurker", "patrol"]]) {
      const guard = cartAt(10, 10, { aiPersonality: { name } });
      expect(pickAiZoneTarget(guard, guard.body.translation(), [guard, intruder], ZONE, false).aiDriveIntent)
        .toBe(intent);
    }
  });

  it("ignores a rival parked well outside the zone", () => {
    const from = { x: ZONE.zoneX + 1, y: 0, z: ZONE.zoneZ };
    const outsider = cartAt(ZONE.zoneX + RADIUS * 2.5, ZONE.zoneZ);
    const target = pickAiZoneTarget(npc, from, [npc, outsider], ZONE, false);
    expect(target.aiDriveIntent).toBe("patrol");
    expect(target.x).toBeCloseTo(ZONE.zoneX, 5);
  });

  it("ignores a fallen or spectating rival", () => {
    const from = { x: ZONE.zoneX + 1, y: 0, z: ZONE.zoneZ };
    const fallen = cartAt(ZONE.zoneX - 2, ZONE.zoneZ, {
      body: { translation: () => ({ x: ZONE.zoneX - 2, y: -50, z: ZONE.zoneZ }) },
    });
    const spectator = cartAt(ZONE.zoneX - 2, ZONE.zoneZ, { isSuddenDeathSpectator: true });
    const target = pickAiZoneTarget(npc, from, [npc, fallen, spectator], ZONE, false);
    expect(target.aiDriveIntent).toBe("patrol");
  });
});

describe("aiZoneCommitted", () => {
  afterEach(() => {
    setActiveAiDifficulty("medium");
    vi.restoreAllMocks();
  });
  const zone = { index: 1, count: 3, zoneX: 0, zoneZ: 0 };
  it("shortens reaction and breaks only for Part-Time Lockdown, including retries", () => {
    setActiveAiDifficulty("easy");
    vi.spyOn(Math, "random").mockReturnValue(.5);
    const cart = { slotIndex: 0 };
    const slots = [{ kind: "npc", name: "Greg" }];
    for (const [chapter, matchIndex, react, rest] of [[2, 4, 2100, 7125], [2, 1, 2800, 9500], [1, 4, 2800, 9500]]) {
      markCupRivals([cart], slots, false, { chapter, matchIndex, difficulty: "easy", retry: true });
      const ring = { ...zone, index: matchIndex };
      expect(aiZoneCommitted(cart, ring, false, 0)).toBe(false);
      expect(aiZoneCommitted(cart, ring, true, react - 1)).toBe(false);
      expect(aiZoneCommitted(cart, ring, true, react)).toBe(true);
      expect(aiZoneCommitted(cart, ring, true, react + 8000)).toBe(false);
      expect(aiZoneCommitted(cart, ring, false, react + 8000 + rest - 1)).toBe(false);
      expect(aiZoneCommitted(cart, ring, false, react + 8000 + rest)).toBe(true);
    }
  });
  /** Share of a 50 s ring that a bot already standing in it plays. */
  function played(difficulty) {
    setActiveAiDifficulty(difficulty);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const cart = {};
    let on = 0;
    for (let ms = 0; ms < 50_000; ms += 100) if (aiZoneCommitted(cart, zone, true, ms)) on += 1;
    return on / 500;
  }

  it("leaves long gaps on Easy, shorter ones on Medium and none on Hard", () => {
    const easy = played("easy"), medium = played("medium"), hard = played("hard");
    expect(easy).toBeGreaterThan(0.4);
    expect(easy).toBeLessThan(0.7);
    expect(medium).toBeGreaterThan(0.7);
    expect(medium).toBeLessThan(1);
    expect(hard).toBe(1);
  });

  it("reacts late to each new ring on Easy", () => {
    setActiveAiDifficulty("easy");
    const cart = {};
    expect(aiZoneCommitted(cart, zone, false, 1000)).toBe(false);
    expect(aiZoneCommitted(cart, zone, false, 5000)).toBe(true);
    expect(aiZoneCommitted(cart, { ...zone, index: 2 }, false, 5100)).toBe(false);
  });

  it("does not start a break before the bot has reached the ring", () => {
    setActiveAiDifficulty("easy");
    const cart = {};
    aiZoneCommitted(cart, zone, false, 0);
    for (let ms = 5000; ms < 40_000; ms += 500) expect(aiZoneCommitted(cart, zone, false, ms)).toBe(true);
  });

  it("only previews the next ring above Easy", () => {
    const warning = { ...ZONE, warnRemainingMs: 800, nextX: -10, nextZ: 10 };
    setActiveAiDifficulty("easy");
    expect(pickAiZoneTarget(npc, { x: 10, z: 10 }, [npc], warning, false).preview).toBeUndefined();
    setActiveAiDifficulty("hard");
    expect(pickAiZoneTarget(npc, { x: 10, z: 10 }, [npc], warning, false).preview).toBe(true);
  });
});

describe("Blue Light crowded ring", () => {
  const roof = getNightShiftBlockoutHazards();
  const store = { squareHoles: [{ x: 20, z: 20 }], half: 4.25, arenaHalf: 38, avoidMargin: 3, suctionBand: 2.6 };
  afterEach(() => {
    setLevelHazards(null);
    setAiZoneObjective(null);
    setActiveAiDifficulty("medium");
    vi.restoreAllMocks();
  });

  function group(hazards = roof, zoneZ = 0, zoneX = 13) {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    setLevelHazards(hazards);
    const zone = { index: 0, count: 3, zoneX, zoneZ, remainingMs: 30000, warnRemainingMs: null };
    setAiZoneObjective(() => zone);
    const slots = [{ kind: "human", connId: "local" }, { kind: "npc" }, { kind: "npc" }];
    const carts = [[-1.25, -1], [0, 3], [1.25, -1]].map(([dx, dz], slotIndex) => {
      const m = { ...createMotion(), x: zone.zoneX + dx, z: zoneZ + dz, yaw: slotIndex === 2 ? Math.PI : 0 };
      return { slotIndex, m, aiTarget: { zoneIndex: 0 }, aiNextDecisionMs: 0, body: {
        translation: () => ({ x: m.x, y: 0.375 + m.y, z: m.z }),
        linvel: () => ({ x: m.vx, y: m.vy, z: m.vz }),
      } };
    });
    const [human, runner, guard] = carts;
    function axis(now, cart = runner) {
      Object.assign(_scratchPos, cart.body.translation());
      Object.assign(_scratchLinvel, cart.body.linvel());
      Object.assign(_scratchRot, { x: 0, y: Math.sin(cart.m.yaw / 2), z: 0, w: Math.cos(cart.m.yaw / 2) });
      Object.assign(_scratchAngvel, { x: 0, y: cart.m.spin, z: 0 });
      return getAiAxis(now, cart, carts, slots);
    }
    return { axis, zone, human, runner, guard };
  }

  it.each([["Storerooms", store], ["Night Shift", roof]])(
    "drives at a lone rival sharing the inner ring on Easy in %s", (_, hazards) => {
      setActiveAiDifficulty("easy");
      const { axis, human, runner, guard } = group(hazards);
      guard.m.z = 15;
      runner.m.z = 0;
      human.m.x = runner.m.x;
      human.m.z = -RADIUS / 2;
      for (let now = 1000; now < 2000; now += 50) {
        const move = axis(now);
        advanceMotion(runner.m, move.forward, move.turn, false);
        // Stop at bumper contact. The prediction model omits collisions.
        if (runner.m.z - human.m.z <= CONFIG.cart.size.z) break;
      }
      expect(runner.m.z - human.m.z).toBeLessThanOrEqual(CONFIG.cart.size.z);
      expect(Math.abs(runner.m.x - human.m.x)).toBeLessThan(CONFIG.cart.size.x / 2);
      expect(-runner.m.vz).toBeGreaterThan(CONFIG.ramming.minSpeed);
      expect(runner.aiTarget).toMatchObject({ defending: true, targetSlot: 0 });
      expect(runner.aiRunUpUntilMs).toBeUndefined();
    },
  );

  it.each([
    ["a fast arrival", -4, 9, 0],
    ["a cart near the rim", -7, 0, 0],
    ["a cart across the ring", -4, 0, 3],
  ])("keeps the Easy hold against %s", (_, z, speed, startZ) => {
    setActiveAiDifficulty("easy");
    const { axis, human, runner, guard } = group(store);
    guard.m.z = 15;
    runner.m.z = startZ;
    human.m.x = runner.m.x;
    human.m.z = z;
    human.m.vz = speed;
    axis(1000);
    expect(runner.aiTarget.zoneHold).toBe(true);
  });

  it.each([["easy", store], ["medium", roof], ["hard", null]])(
    "backs well outside and returns through the group on %s", (difficulty, hazards) => {
      setActiveAiDifficulty(difficulty);
      const { axis, runner, guard } = group(hazards);
      for (let now = 1000; now < 1700; now += 100) {
        axis(now);
        axis(now, guard);
        expect(runner.aiTarget.tactic).toBeUndefined();
      }
      const m = runner.m;
      let farthest = m.z, entrySpeed = 0;
      for (let now = 1700; now <= 4000; now += 50) {
        const move = axis(now);
        axis(now, guard);
        expect(guard.aiTarget.tactic).toBeUndefined();
        expect(guard.aiTarget.zoneIndex).toBe(0);
        if (now === 1700) expect(move).toEqual({ forward: -1, turn: 0 });
        const before = m.z;
        advanceMotion(m, move.forward, move.turn, false);
        farthest = Math.max(farthest, m.z);
        if (before > RADIUS && m.z <= RADIUS) entrySpeed = -m.vz;
        if (m.z < -1) break;
      }
      expect(farthest).toBeGreaterThanOrEqual(RADIUS + 3);
      expect(entrySpeed).toBeGreaterThan(15);
      expect(m.z).toBeLessThan(-1);
      expect(runner.aiRunUpUntilMs).toBeGreaterThan(10000);
    },
  );

  it("rejects a reverse lane across the active center fan", () => {
    setRoundStartedAtMs(1000);
    setStepRoundNowMs(12000);
    try {
      const { axis, runner } = group(roof, -12, 0);
      axis(1000);
      axis(1800);
      expect(runner.aiTarget.tactic).toBeUndefined();
      expect(runner.aiRunUpUntilMs).toBeUndefined();
    } finally {
      setStepRoundNowMs(undefined);
      setRoundStartedAtMs(0);
    }
  });

  it.each([
    ["roof edge", roof, 24],
    ["pit suction", store, 3],
    ["wall", { isSquareArena: true, arenaHalf: 36, boxKeepOuts: [{ x: 13, z: 7, hx: 1, hz: 1 }] }, 0],
    ["belt", { isSquareArena: true, arenaHalf: 36, floorVelocity: (_, z) => z > 6 ? { x: 8, z: 0 } : null }, 0],
  ])("rejects a reverse lane through a %s", (_, hazards, z) => {
    const { axis, runner } = group(hazards, z);
    axis(1000);
    axis(1800);
    expect(runner.aiTarget.tactic).toBeUndefined();
    expect(runner.aiRunUpUntilMs).toBeUndefined();
  });

  it.each([
    ["a passerby", ({ human }) => { human.m.vx = 10; }],
    ["a respawning cart", ({ human }) => { human.respawnAtMs = 3000; }],
    ["a spectator", ({ human }) => { human.isSuddenDeathSpectator = true; }],
    ["a falling cart", ({ human }) => { human.m.y = -4; }],
    ["a blocked exit", ({ guard }) => { guard.m.z = 5; }],
    ["an imminent move", ({ zone }) => { zone.remainingMs = 6000; }],
    ["a scheduled break", ({ runner }) => { runner.aiZonePlan.breakAtMs = 2500; }],
  ])("keeps the usual goal with %s", (_, change) => {
    const scene = group();
    scene.axis(1000);
    change(scene);
    scene.axis(1800);
    expect(scene.runner.aiTarget.tactic).toBeUndefined();
  });

  it.each([
    ["the warning starts", ({ zone }) => { zone.warnRemainingMs = 4000; }],
    ["the ring moves", ({ zone }) => { zone.index++; zone.zoneX = -13; }],
    ["the crowd scatters", ({ human }) => { human.m.x += 12; }],
    ["a cart pulls in behind", ({ human }) => { human.m.z = 6; }],
  ])("abandons reverse immediately when %s", (_, interrupt) => {
    const scene = group();
    scene.axis(1000);
    expect(scene.axis(1800).forward).toBe(-1);
    interrupt(scene);
    scene.axis(1816);
    expect(scene.runner.aiTarget.tactic).toBeUndefined();
    expect(scene.runner.aiNextDecisionMs).toBe(1816);
  });

  it("bounds a blocked retreat and keeps the other bot on defense during cooldown", () => {
    const { runner, guard, axis } = group();
    axis(1000);
    axis(1800);
    expect(runner.aiTarget.tactic).toBe("zoneBack");
    // Keep the pose fixed, as if the cart were wedged against another cart.
    for (let now = 1900; now <= 6000; now += 100) {
      axis(now);
      axis(now, guard);
      expect(guard.aiTarget.tactic).toBeUndefined();
    }
    expect(runner.aiTarget.tactic).toBeUndefined();
    expect(runner.aiTarget.zoneIndex).toBe(0);
  });

  it("drops a charge on the tick the ring moves", () => {
    const { runner, zone, axis } = group();
    axis(1000);
    axis(1800);
    runner.m.z = RADIUS + 3;
    axis(2850);
    expect(runner.aiTarget.tactic).toBe("zoneCharge");
    zone.index++;
    zone.zoneX = -13;
    axis(2866);
    expect(runner.aiTarget).toMatchObject({ x: -13, z: 0 });
    expect(runner.aiTarget.tactic).toBeUndefined();
  });
});
