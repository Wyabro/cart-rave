// zanzibarShadow.test.js — SUNDIAL-SHADOW-1: the gnomon's cast shadow is derived from the
// blade and the key light, not authored as a fixed rectangle (audit item 8).

import { describe, it, expect } from "vitest";
import {
  computeSundialShadowExtent,
  buildSundialShadowGeometry,
} from "../../src/levels/zanzibarPlatform.js";

const APOTHEM = 31.7; // deck apothem: circumR 34.3 × cos(22.5°)
const PODIUM_BASE_R = 9.5;

/** Blade tip reach along the deck: GNOMON_TIP_Y / tan(key elevation). */
function tipReach() {
  const keyElevRad = Math.atan2(14 /* SUN_HEIGHT */, 80 /* SUN_KEY_DISTANCE */);
  return 6.75 /* GNOMON_TIP_Y */ / Math.tan(keyElevRad);
}

/** Centerline radius of each station — corners sit outboard of it by half the width. */
function centerlineRadii(geo) {
  const pos = geo.getAttribute("position");
  const out = [];
  for (let i = 0; i + 1 < pos.count; i += 2) {
    const x = (pos.getX(i) + pos.getX(i + 1)) * 0.5;
    const z = (pos.getZ(i) + pos.getZ(i + 1)) * 0.5;
    out.push(Math.hypot(x, z));
  }
  return out;
}

describe("Sundial gnomon shadow extent (SUNDIAL-SHADOW-1)", () => {
  it("runs from the podium base to the deck edge, clipped by the rim rather than a number", () => {
    const extent = computeSundialShadowExtent(APOTHEM);
    // The blade's shadow is longer than the deck side it falls on, so the deck clips it.
    expect(tipReach()).toBeGreaterThan(APOTHEM);
    expect(extent.farR).toBeGreaterThan(APOTHEM - 0.5);
    expect(extent.farR).toBeLessThan(APOTHEM / Math.cos(Math.PI / 8));
    // Flush with the podium instead of the old 1.2 m gap of lit deck.
    expect(extent.nearR - PODIUM_BASE_R).toBeGreaterThan(0.2);
    expect(extent.nearR - PODIUM_BASE_R).toBeLessThan(0.5);
    // The replaced decal was PODIUM_BASE_R + 1.2 + (APOTHEM - PODIUM_BASE_R - 2.5) = 30.4 m.
    expect(extent.farR).toBeGreaterThan(PODIUM_BASE_R + 1.2 + (APOTHEM - PODIUM_BASE_R - 2.5));
  });

  it("widens with distance so the strip has a penumbra instead of parallel sides", () => {
    const extent = computeSundialShadowExtent(APOTHEM);
    expect(extent.widthNear).toBeCloseTo(0.85, 1); // the blade's own section
    expect(extent.widthFar / extent.widthNear).toBeGreaterThan(3);
    expect(extent.lengthM).toBeCloseTo(extent.farR - extent.nearR, 6);
  });

  it("is pure — same apothem gives the same extent", () => {
    expect(computeSundialShadowExtent(APOTHEM)).toEqual(computeSundialShadowExtent(APOTHEM));
  });
});

describe("Sundial gnomon shadow geometry (SUNDIAL-SHADOW-1)", () => {
  it("spans nearR to farR along the anti-sun azimuth, flat on the deck", () => {
    const extent = computeSundialShadowExtent(APOTHEM);
    const geo = buildSundialShadowGeometry(extent);
    const pos = geo.getAttribute("position");
    const axis = centerlineRadii(geo);

    expect(pos.count).toBe(18); // 8 segments → 2 vertices each, ends included
    expect(axis[0]).toBeCloseTo(extent.nearR, 5);
    expect(axis[axis.length - 1]).toBeCloseTo(extent.farR, 5);
    for (let i = 0; i < pos.count; i += 1) {
      expect(pos.getY(i)).toBe(0);
    }
    // Width ramp: the far station is measurably wider than the near one.
    const widthAt = (station) => {
      const i = station * 2;
      return Math.hypot(pos.getX(i) - pos.getX(i + 1), pos.getZ(i) - pos.getZ(i + 1));
    };
    expect(widthAt(0)).toBeCloseTo(extent.widthNear, 4);
    expect(widthAt(8)).toBeCloseTo(extent.widthFar, 4);
    geo.dispose();
  });

  it("carries u across / v along UVs for the alpha envelope", () => {
    const extent = computeSundialShadowExtent(APOTHEM);
    const geo = buildSundialShadowGeometry(extent);
    const uv = geo.getAttribute("uv");
    expect(uv.count).toBe(geo.getAttribute("position").count);

    // Near end at v 0 (solid), far end at v 1 (faded) — the texture's own gradient direction.
    expect(uv.getY(0)).toBeCloseTo(0, 5);
    expect(uv.getY(uv.count - 1)).toBeCloseTo(1, 5);
    expect(uv.getX(0)).toBeCloseTo(0, 5);
    expect(uv.getX(1)).toBeCloseTo(1, 5);
    geo.dispose();
  });
});
