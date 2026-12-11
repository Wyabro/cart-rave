import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  buildSundialMastGeometry,
  buildSundialBollardHardwareGeometry,
  buildSundialBollardLedGeometry,
  buildSundialBoothBayLightGeometry,
  buildSundialBoothCanopyGeometry,
  buildSundialBoothFrameGeometry,
  buildSundialBoothCommsGeometry,
} from "../../src/levels/zanzibarPlatform.js";

const src = readFileSync(new URL("../../src/levels/zanzibarPlatform.js", import.meta.url), "utf8");

/**
 * Verifies non-empty finite position/normal/uv buffers and returns the bounding box.
 * @param {import("three").BufferGeometry} geo
 */
function assertValidMergedGeometry(geo) {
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

describe("Sundial Station foreground architecture builders (SUNDIAL-GFX-ARCH-1)", () => {
  it("builds a tapered lattice beacon mast reaching lantern height (~5.2 m)", () => {
    const geo = buildSundialMastGeometry();
    const box = assertValidMergedGeometry(geo);
    expect(box.min.y).toBeLessThan(-0.3);
    expect(box.max.y).toBeGreaterThan(5.1);
    expect(box.max.x - box.min.x).toBeGreaterThan(1.2); // tangential cross-arms
    geo.dispose();
  });

  it("builds machined bollard hardware matching the 0.55 m / 1.6 m collider envelope", () => {
    const geo = buildSundialBollardHardwareGeometry();
    const box = assertValidMergedGeometry(geo);
    expect(box.min.y).toBeCloseTo(0, 3);
    expect(box.max.y).toBeGreaterThan(1.6);
    expect(box.max.y).toBeLessThan(1.75);
    expect(box.max.x).toBeLessThan(0.85);
    geo.dispose();
  });

  it("builds sculpted spawn booth canopy, structural frame, and comms array", () => {
    const B = { platformWidth: 7.0, platformDepth: 5.0, platformY: 4.0, platformThickness: 0.6 };
    const canopyGeo = buildSundialBoothCanopyGeometry(B);
    const canopyBox = assertValidMergedGeometry(canopyGeo);
    expect(canopyBox.max.x - canopyBox.min.x).toBeGreaterThan(6.5);
    expect(canopyBox.max.y).toBeGreaterThan(0.5); // rooftop HVAC module
    canopyGeo.dispose();

    const frameGeo = buildSundialBoothFrameGeometry(B);
    const frameBox = assertValidMergedGeometry(frameGeo);
    expect(frameBox.min.y).toBeLessThan(0.0); // under-deck X-bracing
    expect(frameBox.max.y).toBeGreaterThan(7.0); // reaches canopyY (7.3 m)
    frameGeo.dispose();

    const commsGeo = buildSundialBoothCommsGeometry();
    const commsBox = assertValidMergedGeometry(commsGeo);
    expect(commsBox.max.y).toBeGreaterThan(2.4);
    expect(commsBox.min.z).toBeLessThan(-0.3); // dish aims inward (-Z)
    commsGeo.dispose();
  });

  it("adds base and launch-bay practicals inside existing instanced meshes (SUNDIAL-GFX-READABILITY-1)", () => {
    const led = buildSundialBollardLedGeometry();
    const ledBox = assertValidMergedGeometry(led);
    expect(ledBox.min.y).toBeLessThan(0.14); // flange-level foot ring
    expect(ledBox.min.y).toBeGreaterThan(0.09);
    expect(ledBox.max.y).toBeGreaterThan(1.6);
    expect(ledBox.max.x).toBeLessThan(0.8); // no wider than the authored base flange
    led.dispose();

    const bay = buildSundialBoothBayLightGeometry({ platformWidth: 7.0 });
    const bayBox = assertValidMergedGeometry(bay);
    expect(bayBox.max.x - bayBox.min.x).toBeGreaterThan(5.0);
    expect(bayBox.max.z - bayBox.min.z).toBeGreaterThan(1.0); // two side returns
    expect(bayBox.max.y - bayBox.min.y).toBeCloseTo(0.08, 3);
    bay.dispose();
  });

  it("seeds buildHazardStripeTexture deterministically without Math.random()", () => {
    const fn = src.slice(
      src.indexOf("function buildHazardStripeTexture()"),
      src.indexOf("function buildHologlyphTexture()"),
    );
    expect(fn).toContain("makeCityRng(");
    expect(fn).not.toContain("Math.random()");
  });
});
