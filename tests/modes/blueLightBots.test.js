// @vitest-environment happy-dom
// blueLightBots.test.js — MODE-01: NPCs must be motivated to hold the zone.
//
// pickAiZoneTarget is the whole objective: drive to the zone from outside, shove a rival out
// of it when one is near, otherwise hold the centre. Damage-free — only the returned target
// and intent are asserted, so the physics/boost paths stay out of the unit.

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { pickAiZoneTarget, aiZoneCommitted, setAiZoneObjective, setLevelHazards } from "../../src/simulation.js";
import { setActiveAiDifficulty } from "../../src/aiDifficulty.js";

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
