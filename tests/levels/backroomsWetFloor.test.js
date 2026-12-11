// backroomsWetFloor.test.js — STORE-WETFLOOR-1: the wet stains sit on the floor they are painted
// on, and the fallen A-frame sign rests on it.

import { describe, it, expect } from "vitest";
import {
  getWetStainPlacements,
  getFloorSurfaceY,
  buildWetFloorSignGeometry,
} from "../../src/levels/backroomsSupermarket.js";

const STAIN_CLEARANCE = 0.012; // the decal's own offset above the sampled surface
const QUAD_HALF_M = 1.6; // half of the 3.2 m decal plane the placement is scaled onto

/**
 * The four world XZ corners of one stain's quad.
 * @param {{ x: number, z: number, sx: number, sz: number }} s
 * @returns {Array<[number, number]>}
 */
function footprintCorners(s) {
  const hx = QUAD_HALF_M * s.sx;
  const hz = QUAD_HALF_M * s.sz;
  return [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]].map(([ox, oz]) => [s.x + ox, s.z + oz]);
}

describe("Storerooms wet stains (STORE-WETFLOOR-1)", () => {
  it("puts every stain on the surface it is painted on", () => {
    const stains = getWetStainPlacements();
    expect(stains.length).toBeGreaterThan(0);
    for (const s of stains) {
      const surfaceY = getFloorSurfaceY(s.x, s.z);
      expect(surfaceY).not.toBeNull();
      expect(s.y).toBeCloseTo(/** @type {number} */ (surfaceY) + STAIN_CLEARANCE, 6);
    }
  });

  it("keeps each stain's whole footprint on one planar patch of floor", () => {
    // A stain is a flat quad: if any corner resolves to a different height than the centre,
    // part of it bridges a chamfer lip, so part of it floats over a void or clips into carpet.
    const stains = getWetStainPlacements();
    expect(stains.length).toBeGreaterThan(0);
    for (const s of stains) {
      const centreY = s.y - STAIN_CLEARANCE;
      for (const [cx, cz] of footprintCorners(s)) {
        const cornerY = getFloorSurfaceY(cx, cz);
        expect(cornerY).not.toBeNull();
        const delta = Math.abs(/** @type {number} */ (cornerY) - centreY);
        expect(delta).toBeLessThanOrEqual(1e-3);
      }
    }
  });

  it("drops the spots whose quad spanned a void chamfer ramp", () => {
    // (-15, 24) is Chebyshev 5.00 m from the (-20, 20) void: inside the 4.25-5.30 m chamfer,
    // where the carpet ramps from -0.55 at the lip up to 0. A 3.2 m quad centred there spans
    // the ramp and the hole mouth, so it is no longer placed at all. (-24, 17) is Chebyshev
    // 4.00 m from the same void — inside the chamfer itself.
    const stains = getWetStainPlacements();
    expect(stains.some((s) => s.x === -15 && s.z === 24)).toBe(false);
    expect(stains.some((s) => s.x === -24 && s.z === 17)).toBe(false);
    // The flat-deck spots under the other ceiling gaps survive, so the decal still exists.
    expect(stains.map((s) => `${s.x},${s.z}`)).toContain("26,-6");
  });

  it("keeps every stain on the play floor, never over a void", () => {
    for (const s of getWetStainPlacements()) {
      expect(Math.abs(s.x)).toBeLessThan(38);
      expect(Math.abs(s.z)).toBeLessThan(38);
      expect(getFloorSurfaceY(s.x, s.z)).not.toBeNull();
    }
  });
});

describe("Fallen wet-floor sign (STORE-WETFLOOR-1)", () => {
  it("rests on the floor instead of sinking into it or hovering over it", () => {
    const geo = buildWetFloorSignGeometry();
    geo.computeBoundingBox();
    const box = /** @type {import("three").Box3} */ (geo.boundingBox);
    expect(box.min.y).toBeGreaterThanOrEqual(0);
    expect(box.min.y).toBeLessThan(0.01);
    geo.dispose();
  });

  it("is human-scaled and lying over, not standing", () => {
    const geo = buildWetFloorSignGeometry();
    geo.computeBoundingBox();
    const box = /** @type {import("three").Box3} */ (geo.boundingBox);
    const height = box.max.y - box.min.y;
    const footprintX = box.max.x - box.min.x;
    const footprintZ = box.max.z - box.min.z;
    // A standing 0.9 m A-frame is ~0.9 tall on a ~0.25 m footprint; laid over, the height is
    // the splay plus the lean, and the 0.9 m panel dimension lies along the floor.
    expect(height).toBeLessThan(0.4);
    expect(Math.max(footprintX, footprintZ)).toBeGreaterThan(0.85);
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
    }
    expect(geo.getAttribute("uv").count).toBe(pos.count);
    geo.dispose();
  });
});
