import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  buildSundialIslandGeometry,
  buildSundialCityGeometry,
  buildSundialOrbitalGateGeometry,
  buildSundialShipGeometry,
} from "../../src/levels/zanzibarPlatform.js";

const src = readFileSync(new URL("../../src/levels/zanzibarPlatform.js", import.meta.url), "utf8");

/**
 * Verifies finite non-empty position/normal/uv buffers and returns the bounding box.
 * @param {import("three").BufferGeometry} geo
 */
function assertHorizonGeo(geo) {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  expect(pos.count).toBeGreaterThan(24);
  expect(norm.count).toBe(pos.count);
  expect(uv.count).toBe(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i))).toBe(true);
    expect(Number.isFinite(pos.getY(i))).toBe(true);
    expect(Number.isFinite(pos.getZ(i))).toBe(true);
  }
  geo.computeBoundingBox();
  return /** @type {import("three").Box3} */ (geo.boundingBox);
}

describe("Sundial Station horizon landmark builders (SUNDIAL-GFX-HORIZON-1)", () => {
  it("sculpts deterministic volcanic islands with harbor lighthouse and jagged sea-stacks", () => {
    const islandA = buildSundialIslandGeometry("volcanic", [[74, 38], [52, 26]], 0x151a9d01, { harbor: true });
    const islandB = buildSundialIslandGeometry("volcanic", [[74, 38], [52, 26]], 0x151a9d01, { harbor: true });
    const boxA = assertHorizonGeo(islandA);
    expect(boxA.max.y).toBeGreaterThan(34);
    expect(islandA.getAttribute("position").array).toEqual(islandB.getAttribute("position").array);
    islandA.dispose();
    islandB.dispose();

    const stacks = buildSundialIslandGeometry("seastacks", [[14, 58], [13, 86]], 0x151a9d03);
    const stackBox = assertHorizonGeo(stacks);
    expect(stackBox.max.y).toBeGreaterThan(80);
    stacks.dispose();
  });

  it("builds a stepped arcology city skyline with matching arena-facing window bands and spire beacons", () => {
    const { silhouetteGeo, windowGeo, beaconPositions } = buildSundialCityGeometry();
    const cityBox = assertHorizonGeo(silhouetteGeo);
    const winBox = assertHorizonGeo(windowGeo);
    expect(cityBox.max.y).toBeGreaterThan(165); // flagship arcology + needle spire
    expect(winBox.min.z).toBeLessThan(0); // windows sit on arena-facing -Z facade
    expect(beaconPositions.length).toBeGreaterThanOrEqual(15); // at least 5 spire beacons (xyz)
    silhouetteGeo.dispose();
    windowGeo.dispose();
  });

  it("builds a framed 48 m orbital gate with anchor towers and ribs", () => {
    const gate = buildSundialOrbitalGateGeometry();
    const box = assertHorizonGeo(gate);
    expect(box.max.x - box.min.x).toBeGreaterThan(100);
    expect(box.max.y).toBeGreaterThan(50);
    expect(box.min.y).toBeLessThan(-25); // waterline anchor towers extend below ring
    gate.dispose();
  });

  it("builds a swept-wing offshore shuttle oriented nose-first along +X", () => {
    const ship = buildSundialShipGeometry();
    const box = assertHorizonGeo(ship);
    expect(box.max.x).toBeGreaterThan(4.5); // nose tip along +X
    expect(box.min.x).toBeLessThan(-3.5); // tail thrusters along -X
    expect(box.max.z - box.min.z).toBeGreaterThan(6.0); // delta wingspan along ±Z
    ship.dispose();
  });

  it("uses seeded harbor RNG instead of Math.random() for settlement lights", () => {
    const harborSlice = src.slice(
      src.indexOf("// Seeded coastal harbor lights"),
      src.indexOf("// Offshore wind farm"),
    );
    expect(harborSlice).toContain("makeCityRng(");
    expect(harborSlice).not.toContain("Math.random()");
  });
});
