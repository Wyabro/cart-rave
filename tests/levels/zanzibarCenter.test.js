import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  buildSundialGnomonSteelGeometry,
  buildSundialGnomonGlowGeometry,
  buildSundialEmitterGeometry,
  buildSundialEmitterGlowGeometry,
  buildSundialHoloSpokesGeometry,
  buildSundialHoloTicksGeometry,
} from "../../src/levels/zanzibarPlatform.js";

const src = readFileSync(new URL("../../src/levels/zanzibarPlatform.js", import.meta.url), "utf8");

/**
 * Verifies finite non-empty position/normal/uv buffers and returns the bounding box.
 * @param {import("three").BufferGeometry} geo
 */
function assertCenterGeometry(geo) {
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

describe("Sundial Station centerpiece builders (SUNDIAL-GFX-CENTER-1)", () => {
  it("builds a machined steel gnomon + glowing amber bevel frame reaching GNOMON_TIP_Y (~6.24 m local)", () => {
    const steel = buildSundialGnomonSteelGeometry();
    const steelBox = assertCenterGeometry(steel);
    expect(steelBox.min.y).toBeCloseTo(0, 3);
    expect(steelBox.max.y).toBeGreaterThan(5.6);
    expect(steelBox.max.z - steelBox.min.z).toBeGreaterThan(0.9); // bolted base clamp along sun line
    steel.dispose();

    const glow = buildSundialGnomonGlowGeometry();
    const glowBox = assertCenterGeometry(glow);
    expect(glowBox.max.y).toBeCloseTo(6.75 - 0.512, 2); // GNOMON_TIP_Y - GNOMON_BASE_Y
    glow.dispose();
  });

  it("builds low-profile octagonal crown emitter hardware around BEAM_BASE_R (0.75 m)", () => {
    const emitter = buildSundialEmitterGeometry();
    const box = assertCenterGeometry(emitter);
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.y).toBeLessThan(0.28); // low-profile around gnomon base
    expect(box.max.x).toBeGreaterThan(1.0);
    emitter.dispose();

    const glow = buildSundialEmitterGlowGeometry();
    const glowBox = assertCenterGeometry(glow);
    expect(glowBox.max.x).toBeGreaterThan(0.7);
    expect(glowBox.max.y).toBeLessThan(0.24);
    glow.dispose();
  });

  it("merges hologram spokes and slender vertical degree ticks into single draw calls", () => {
    const spokes = buildSundialHoloSpokesGeometry();
    const spokeBox = assertCenterGeometry(spokes);
    expect(spokeBox.max.x).toBeGreaterThan(2.3);
    spokes.dispose();

    const ticks = buildSundialHoloTicksGeometry();
    const tickBox = assertCenterGeometry(ticks);
    expect(tickBox.max.x).toBeGreaterThan(3.2);
    ticks.dispose();
  });

  it("seeds buildHologlyphTexture deterministically without Math.random()", () => {
    const fn = src.slice(
      src.indexOf("function buildHologlyphTexture()"),
      src.indexOf("function buildHoloDialTexture()"),
    );
    expect(fn).toContain("makeCityRng(");
    expect(fn).not.toContain("Math.random()");
  });
});
