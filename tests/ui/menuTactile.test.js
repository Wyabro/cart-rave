// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import {
  computeMagneticPull,
  computeCardTilt,
  classifySwipeDirection,
} from "../../src/animations.js";

describe("MENU-TACTILE-1: desktop magnetic pull, 3D tilt & mobile swipe", () => {
  const rect = { left: 100, top: 200, width: 200, height: 100 };

  it("computeMagneticPull centers at 0 and clamps cleanly to ±maxPx", () => {
    expect(computeMagneticPull(200, 250, rect, 3)).toEqual({ x: 0, y: 0 });
    expect(computeMagneticPull(300, 300, rect, 3)).toEqual({ x: 3, y: 3 });
    expect(computeMagneticPull(0, 0, rect, 3)).toEqual({ x: -3, y: -3 });
    expect(computeMagneticPull(200, 250, null, 3)).toEqual({ x: 0, y: 0 });
  });

  it("computeCardTilt pitches/rolls symmetrically and clamps to ±maxDeg", () => {
    expect(computeCardTilt(200, 250, rect, 4)).toEqual({ rx: -0, ry: 0 });
    // Top-right corner: ny=-1 => rx=+4, nx=+1 => ry=+4
    expect(computeCardTilt(300, 200, rect, 4)).toEqual({ rx: 4, ry: 4 });
    // Bottom-left corner: ny=+1 => rx=-4, nx=-1 => ry=-4
    expect(computeCardTilt(100, 300, rect, 4)).toEqual({ rx: -4, ry: -4 });
    expect(computeCardTilt(Number.NaN, 250, rect, 4)).toEqual({ rx: 0, ry: 0 });
  });

  it("classifySwipeDirection detects horizontal swipes and ignores jitter/vertical scrolls", () => {
    expect(classifySwipeDirection(200, 100, 140, 105)).toBe(1);  // swipe left -> next
    expect(classifySwipeDirection(100, 100, 165, 108)).toBe(-1); // swipe right -> prev
    expect(classifySwipeDirection(100, 100, 130, 100)).toBe(0);  // below 40px threshold
    expect(classifySwipeDirection(100, 100, 150, 180)).toBe(0);  // mostly vertical scroll
  });
});
