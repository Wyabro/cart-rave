// backroomsEdge.test.js — STORE-EDGE-1: the play floor gets an edge condition (slab band at the
// perimeter and at all four void mouths) and the void-approach scuff ring goes square.

import { describe, it, expect } from "vitest";
import {
  buildFloorSlabEdgeGeometry,
  getHoleApproachScuff,
} from "../../src/levels/backroomsSupermarket.js";

const ARENA_HALF = 38; // meters — floor half-extent (76 x 76 play floor)
const FLOOR_BOTTOM_Y = -0.55; // chamfer lip: the bottom of the drop before the pit cliff
const INSET = 0.02; // the band sits this far into the void, off the pit-cliff plane
const BAND_H = 0.12;

describe("Storerooms slab edge band (STORE-EDGE-1)", () => {
  it("wraps the whole perimeter and all four void mouths at the chamfer lip", () => {
    const { band } = buildFloorSlabEdgeGeometry();
    band.computeBoundingBox();
    const box = band.boundingBox;

    // 4 perimeter faces + 4 holes × 4 inner faces, one quad each.
    const quads = 4 * (1 + 4);
    expect(band.getAttribute("position").count).toBe(quads * 4);
    expect(band.index.count).toBe(quads * 6);

    // Vertical span is exactly one slab section, hung off the lip — not off the carpet top.
    expect(box.max.y).toBeCloseTo(FLOOR_BOTTOM_Y, 5);
    expect(box.min.y).toBeCloseTo(FLOOR_BOTTOM_Y - BAND_H, 5);
    // Perimeter ring reaches the arena edge, inset by the void offset.
    expect(box.max.x).toBeCloseTo(ARENA_HALF - INSET, 5);
    expect(box.min.x).toBeCloseTo(-(ARENA_HALF - INSET), 5);
    expect(box.max.z).toBeCloseTo(ARENA_HALF - INSET, 5);
    band.dispose();
  });

  it("caps the band with a dark backing line that sits above it, never inside it", () => {
    const { band, backing } = buildFloorSlabEdgeGeometry();
    band.computeBoundingBox();
    backing.computeBoundingBox();
    expect(backing.boundingBox.max.y).toBeGreaterThan(band.boundingBox.max.y);
    expect(backing.boundingBox.min.y).toBeGreaterThan(band.boundingBox.min.y);
    // Same footprint: a backing line narrower than the band would leave a bright lip.
    expect(backing.boundingBox.max.x).toBeCloseTo(band.boundingBox.max.x, 3);
    band.dispose();
    backing.dispose();
  });
});

describe("Void approach scuff reads as a square ring (STORE-EDGE-1)", () => {
  const HOLE_HALF = 4.25;
  const RING_OFFSET = HOLE_HALF + 2.2; // annulus centre line, as `getHoleApproachScuff` builds it

  it("peaks on a void face midpoint", () => {
    // 6.45 m off the (20, 20) void's −Z face: dead on the ring.
    expect(getHoleApproachScuff(20, 20 - RING_OFFSET)).toBeGreaterThan(0.8);
  });

  it("does not follow the diagonal — the ring is square, not circular", () => {
    // Same Euclidean distance from the void centre as the point above, but on the diagonal,
    // where Chebyshev distance is only 4.56 m (the chamfer, not the ring). The old hypot ring
    // peaked here, which is how it bowed ~2.2 m off every face midpoint.
    const k = RING_OFFSET / Math.SQRT2;
    const diagonal = getHoleApproachScuff(20 + k, 20 - k);
    expect(diagonal).toBeLessThan(0.45);
    expect(diagonal).toBeLessThan(getHoleApproachScuff(20, 20 - RING_OFFSET));
  });

  it("is symmetric across both face axes and stays readable at the lip", () => {
    const peak = getHoleApproachScuff(20, 20 - RING_OFFSET);
    expect(getHoleApproachScuff(20 + RING_OFFSET, 20)).toBeCloseTo(peak, 10);
    // The authored profile is a ring, not a monotone ramp: right at the lip the annulus has
    // fallen off and only the near-falloff term is left, which still has to be visible.
    const atLip = getHoleApproachScuff(20, 20 - HOLE_HALF - 0.3);
    expect(atLip).toBeGreaterThan(0.25);
    expect(atLip).toBeLessThan(peak);
    // Far from every void there is no scuff at all.
    expect(getHoleApproachScuff(0, 0)).toBe(0);
  });
});
