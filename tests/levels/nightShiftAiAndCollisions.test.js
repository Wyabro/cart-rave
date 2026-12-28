import { afterEach, describe, expect, it } from "vitest";
import { clampSquareArenaAiTarget } from "../../src/bots/avoidance.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import {
  computeWallKeepOutBounce,
  getEdgeVictimBias,
  isNpcNearHazardEdge,
  isOnPodiumHighGround,
  isSquareArenaActive,
  setLevelHazards,
} from "../../src/simulation.js";

afterEach(() => {
  setLevelHazards(null);
});

describe("Night Shift square-arena AI & obstacle physics", () => {
  it("activates square-arena mode without interior walls", () => {
    const hazards = getNightShiftBlockoutHazards();
    setLevelHazards(hazards);

    expect(isSquareArenaActive()).toBe(true);
    expect(hazards.arenaHalf).toBe(36);
    expect(hazards.boxKeepOuts).toHaveLength(0);
    for (const x of [-29.7, 29.7]) {
      for (const z of [-29.7, 29.7]) {
        expect(computeWallKeepOutBounce(x, z, 5, 5, 0.8)).toBeNull();
      }
    }
  });

  it("clamps targets inside the safe square roof and leaves bank approaches open", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    // Outer edge clamp
    const rim = clampSquareArenaAiTarget(40, -40, false);
    expect(Math.abs(rim.x)).toBeLessThanOrEqual(31);
    expect(Math.abs(rim.z)).toBeLessThanOrEqual(31);

    expect(clampSquareArenaAiTarget(-23, 0, false)).toMatchObject({x: -23, z: 0});
    for (const x of [14, 18.9, 23, 30]) {
      expect(computeWallKeepOutBounce(x, 0, -5, 0, 0.8)).toBeNull();
    }
  });

  it("reports edge victim bias and near-hazard edge on the roof sides", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    expect(getEdgeVictimBias(0, 0)).toBe(0);
    expect(getEdgeVictimBias(34.5, 0)).toBeGreaterThan(0.5);
    expect(getEdgeVictimBias(0, -35)).toBeGreaterThan(0.7);

    expect(isNpcNearHazardEdge(0, 0, 3.2)).toBe(false);
    expect(isNpcNearHazardEdge(34, 0, 3.2)).toBe(true);
    expect(isNpcNearHazardEdge(0, -34, 3.2)).toBe(true);
  });

  it("credits HIGH GROUND on Night Shift banks only when elevated (y >= 2.8)", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    expect(isOnPodiumHighGround(-30, 0, 3.4)).toBe(true);
    expect(isOnPodiumHighGround(30, 2, 3.4)).toBe(true);
    expect(isOnPodiumHighGround(-30, 0, 0.7)).toBe(false);
    expect(isOnPodiumHighGround(0, 0, 3.4)).toBe(false);
  });
});
