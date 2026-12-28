// deckSide.test.js — DECK-SIDE-1: carts must not cling to the side of a deck.
import { describe, expect, it, vi } from "vitest";
import { shedFromDeckSide } from "../../src/physics/deckSide.js";
import { CONFIG } from "../../src/config.js";

const DT = 1 / 60;
function push(position, velocity, deckTopY) {
  const applyImpulse = vi.fn();
  shedFromDeckSide({ mass: () => 2, linvel: () => ({ x: 0, y: 0, z: 0, ...velocity }), applyImpulse }, position, 36, DT, deckTopY);
  return applyImpulse.mock.calls[0]?.[0] ?? null;
}

describe("shedFromDeckSide", () => {
  it("pushes a hanging cart outward on every side, harder than full throttle", () => {
    const throttle = CONFIG.driving.accel * DT * 2;
    for (const sign of [-1, 1]) {
      expect(push({ x: sign * 36.7, y: -1.7, z: 9 }, {}).x * sign).toBeGreaterThan(throttle);
      expect(push({ x: -9, y: -1.7, z: sign * 36.7 }, {}).z * sign).toBeGreaterThan(throttle);
    }
  });

  it("sheds carts against a raised lip only after they clear the riding surface", () => {
    for (const sign of [-1, 1]) {
      expect(push({ x: sign * 36.7, y: 2, z: 4 }, {}, 3.35).x * sign).toBeGreaterThan(0);
      expect(push({ x: sign * 36.7, y: 3.35, z: 4 }, {}, 3.35)).toBeNull();
      expect(push({ x: sign * 35.1, y: 3.25, z: 4 }, {}, 3.35)).toBeNull();
    }
  });

  it("leaves carts on the deck, in open air or already clear alone", () => {
    expect(push({ x: 36.7, y: 0.6, z: 0 }, {})).toBeNull();
    expect(push({ x: 40, y: -1.7, z: 0 }, {})).toBeNull();
    expect(push({ x: 10, y: -1.7, z: 0 }, {})).toBeNull();
    expect(push({ x: 36.7, y: -1.7, z: 0 }, { x: 5 })).toBeNull();
    expect(push({ x: 36.7, y: -1.7, z: 0 }, { x: -12 })).toBeNull();
  });
});
