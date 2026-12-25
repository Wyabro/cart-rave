// @vitest-environment happy-dom
// squareHoleNpcSafety.test.js — STOREROOMS-NPC-SELFKO-2: goals stay out of the vortex and off
// the outer pit. tests/bots/driver.test.js covers driving there.

import { describe, it, expect, afterEach } from "vitest";
import { clampBackroomsAiTarget } from "../../src/bots/avoidance.js";
import { isNpcNearHazardEdge, setLevelHazards } from "../../src/simulation.js";
import { STOREROOMS_NPC_AVOID_MARGIN } from "../../src/levels/backroomsSupermarket.js";

/** Keep in sync with backroomsSupermarket.js HOLE_HALF / HOLE_SUCTION_BAND. */
const HALF = 4.25;
const SUCTION = 2.6;

describe("Storerooms NPC vortex keep-out (STOREROOMS-NPC-SELFKO-2 L1)", () => {
  it("live keep-out sits past the suction band", () => {
    expect(HALF + STOREROOMS_NPC_AVOID_MARGIN).toBeGreaterThan(HALF + SUCTION);
  });
});

const ARENA_HALF = 38;

function registerStorerooms() {
  setLevelHazards({
    arenaHalf: ARENA_HALF,
    half: HALF,
    avoidMargin: STOREROOMS_NPC_AVOID_MARGIN,
    squareHoles: [{ x: 20, z: 20 }],
  });
}

describe("Storerooms NPC outer rim (STOREROOMS-NPC-SELFKO-2 L2)", () => {
  afterEach(() => setLevelHazards(null));

  it("clamps chase targets off the outward chamfer (|x|,|z| ≤ 35.2)", () => {
    registerStorerooms();
    const c = clampBackroomsAiTarget(40, 0, false);
    expect(Math.abs(c.x)).toBeLessThanOrEqual(35.2);
    expect(Math.abs(c.z)).toBeLessThanOrEqual(35.2);
    const corner = clampBackroomsAiTarget(40, 40, false);
    expect(Math.abs(corner.x)).toBeLessThanOrEqual(35.2);
    expect(Math.abs(corner.z)).toBeLessThanOrEqual(35.2);
  });

  it("isNpcNearHazardEdge detects the Storerooms outer pit", () => {
    registerStorerooms();
    expect(isNpcNearHazardEdge(36, 0, 3.2)).toBe(true);
    expect(isNpcNearHazardEdge(0, 0, 3.2)).toBe(false);
  });
});
