import { afterEach, describe, expect, it } from "vitest";
import { clampSquareArenaAiTarget } from "../../src/bots/avoidance.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import {
  computeWallKeepOutBounce,
  getEdgeVictimBias,
  isNpcNearHazardEdge,
  isOnPodiumHighGround,
  isSquareArenaActive,
  resolveWallKeepOutDeltaV,
  setLevelHazards,
} from "../../src/simulation.js";

afterEach(() => {
  setLevelHazards(null);
});

describe("Night Shift square-arena AI & obstacle physics", () => {
  it("activates square-arena mode with box keep-outs for plinths only", () => {
    const hazards = getNightShiftBlockoutHazards();
    setLevelHazards(hazards);

    expect(isSquareArenaActive()).toBe(true);
    expect(hazards.arenaHalf).toBe(36);
    expect(hazards.boxKeepOuts).toHaveLength(2);
    for (const x of [-29.7, 29.7]) {
      for (const z of [-29.7, 29.7]) {
        expect(computeWallKeepOutBounce(x, z, 5, 5, 0.8)).toBeNull();
      }
    }
  });

  it("clamps targets inside the safe square roof and pushes them out of solid plinths", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    // Outer edge clamp
    const rim = clampSquareArenaAiTarget(40, -40, false);
    expect(Math.abs(rim.x)).toBeLessThanOrEqual(31);
    expect(Math.abs(rim.z)).toBeLessThanOrEqual(31);

    // Inside west plinth (x=-23, z=0, hx=5, hz=5) → pushed outside
    const pushed = clampSquareArenaAiTarget(-23, 0, false);
    const insidePlinth = Math.abs(pushed.x - -23) < 5 && Math.abs(pushed.z) < 5;
    expect(insidePlinth).toBe(false);
  });

  it("applies wall keep-out bounce against plinths on the ground, never on top of the high roof", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    expect(computeWallKeepOutBounce(-17.4, 0, -5, 0, 0.8)).toBeNull();
    const groundBounce = computeWallKeepOutBounce(-18.9, 0, -5, 0, 0.8);
    expect(groundBounce).not.toBeNull();
    expect(groundBounce.outX).toBeGreaterThan(0.9);
    expect(groundBounce.isBox).toBe(true);
    const dv = resolveWallKeepOutDeltaV(-6, 0, groundBounce, 1 / 60);
    expect(dv.dvx).toBeGreaterThan(2.5);

    const roofBounce = computeWallKeepOutBounce(-23, 0, 0, 0, 4.1);
    expect(roofBounce).toBeNull();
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

  it("credits HIGH GROUND on raised Night Shift stages only when elevated (y >= 2.8)", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    expect(isOnPodiumHighGround(-23, 0, 3.4)).toBe(true);
    expect(isOnPodiumHighGround(23, 2, 3.4)).toBe(true);
    expect(isOnPodiumHighGround(-23, 0, 0.7)).toBe(false);
    expect(isOnPodiumHighGround(0, 0, 3.4)).toBe(false);
  });
});
