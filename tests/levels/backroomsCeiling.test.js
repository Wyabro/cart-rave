import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, it, expect } from "vitest";
import {
  getStoreroomsCeilingHeroLayout,
  patchStoreroomsCeilingGapCutout,
  buildStoreroomsCeilingGeometry,
  buildStoreroomsTrofferFrameGeometry,
  buildStoreroomsFanImpellerGeometry,
  buildStoreroomsCeilingAirHazeGeometry,
} from "../../src/levels/backroomsSupermarket.js";

const src = readFileSync(new URL("../../src/levels/backroomsSupermarket.js", import.meta.url), "utf8");

/**
 * Verifies non-empty finite position/normal/uv buffers and returns the bounding box.
 * @param {THREE.BufferGeometry} geo
 */
function assertValidGeometry(geo) {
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
    expect(Number.isFinite(norm.getX(i))).toBe(true);
    expect(Number.isFinite(norm.getY(i))).toBe(true);
    expect(Number.isFinite(norm.getZ(i))).toBe(true);
  }
  geo.computeBoundingBox();
  return /** @type {THREE.Box3} */ (geo.boundingBox);
}

describe("Storerooms ceiling & troffer upgrades (STORE-GFX-CEILING-1)", () => {
  it("builds a tight commercial troffer frame with zero protruding 4.8 m end-rail ears", () => {
    const geo = buildStoreroomsTrofferFrameGeometry();
    const box = assertValidGeometry(geo);
    const widthX = box.max.x - box.min.x;
    const depthZ = box.max.z - box.min.z;
    // Wraps 4.5 m × 1.85 m panel tightly (old bug stretched depthZ to 4.8 m).
    expect(widthX).toBeGreaterThan(4.7);
    expect(widthX).toBeLessThan(5.1);
    expect(depthZ).toBeGreaterThan(2.0);
    expect(depthZ).toBeLessThan(2.4);
    // Seats flush to CEILING_Y (+0.22 local) and includes underside louver ribs.
    expect(box.max.y).toBeGreaterThanOrEqual(0.21);
    expect(box.min.y).toBeLessThan(-0.1);
    geo.dispose();
  });

  it("builds a subdivided downward-facing ceiling with vertex-baked light pools and leak darkening", () => {
    const geo = buildStoreroomsCeilingGeometry();
    const box = assertValidGeometry(geo);
    const pos = geo.getAttribute("position");
    const norm = geo.getAttribute("normal");
    const color = geo.getAttribute("color");
    expect(pos.count).toBeGreaterThan(2000);
    expect(color.count).toBe(pos.count);
    expect(box.max.x - box.min.x).toBeCloseTo(112, 3);
    expect(box.max.z - box.min.z).toBeCloseTo(112, 3);
    // All vertices face straight down (-Y).
    for (let i = 0; i < norm.count; i += 40) {
      expect(norm.getY(i)).toBeCloseTo(-1, 4);
    }

    // Compare baked luma near the lit center fixture (0, 0) vs dead-quadrant leak (-18, 13).
    const sampleNearestLuma = (tx, tz) => {
      let bestDist = Infinity;
      let bestLuma = 0;
      for (let i = 0; i < pos.count; i += 1) {
        const d = Math.hypot(pos.getX(i) - tx, pos.getZ(i) - tz);
        if (d < bestDist) {
          bestDist = d;
          bestLuma = (color.getX(i) + color.getY(i) + color.getZ(i)) / 3;
        }
      }
      return bestLuma;
    };
    const centerLuma = sampleNearestLuma(0, 0);
    const deadLeakLuma = sampleNearestLuma(-18, 13);
    expect(centerLuma).toBeGreaterThan(deadLeakLuma + 0.15);
    geo.dispose();
  });

  it("chains patchStoreroomsCeilingGapCutout cleanly onto prior onBeforeCompile hooks", () => {
    const mat = new THREE.MeshStandardMaterial({ color: 0xd8d2be });
    let priorCalled = false;
    mat.customProgramCacheKey = () => "priorKey";
    mat.onBeforeCompile = (shader) => {
      priorCalled = true;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        "#include <common>\n// prior-hook",
      );
    };

    patchStoreroomsCeilingGapCutout(mat);
    expect(mat.userData.storeroomsCeilingGapPatched).toBe(true);
    expect(mat.customProgramCacheKey()).toBe("priorKey|storeroomsCeilingGapCutoutV1");

    const fakeShader = {
      uniforms: {},
      vertexShader: "#include <common>\nvoid main() {\n#include <project_vertex>\n}",
      fragmentShader: "#include <common>\nvoid main() {\n#include <clipping_planes_fragment>\n}",
    };
    mat.onBeforeCompile(fakeShader, /** @type {any} */ ({}));

    expect(priorCalled).toBe(true);
    expect(fakeShader.vertexShader).toContain("varying vec2 vStoreroomsCeilXZ;");
    expect(fakeShader.fragmentShader).toContain("// prior-hook");
    expect(fakeShader.fragmentShader).toContain("discard;");
    expect(fakeShader.fragmentShader).toContain("-15.00");
    expect(fakeShader.fragmentShader).toContain("-20.00");
    mat.dispose();
  });

  it("builds a single merged 4-blade exhaust impeller fitting inside the 1.9 m ceiling gap", () => {
    const geo = buildStoreroomsFanImpellerGeometry();
    const box = assertValidGeometry(geo);
    expect(box.max.x).toBeCloseTo(-box.min.x, 4);
    expect(box.max.z).toBeCloseTo(-box.min.z, 4);
    expect(box.max.x - box.min.x).toBeGreaterThan(1.4);
    expect(box.max.x - box.min.x).toBeLessThan(1.85);
    geo.dispose();
  });

  it("builds merged air-haze frustums cleanly below the ceiling fixtures and well above carts", () => {
    const geo = buildStoreroomsCeilingAirHazeGeometry();
    const box = assertValidGeometry(geo);
    const layout = getStoreroomsCeilingHeroLayout();
    expect(box.max.y).toBeLessThan(layout.fixtureY);
    expect(box.min.y).toBeGreaterThan(8.5);
    geo.dispose();
  });

  it("anchors center (2,2) flush in its ceiling troffer and drops hero PointLights clear of ceiling tiles", () => {
    const layout = getStoreroomsCeilingHeroLayout();
    // Center fixture is the full-size ceiling panel at (0, 0), not a dropped mini work-light.
    expect(layout.center.x).toBeCloseTo(0, 5);
    expect(layout.center.z).toBeCloseTo(0, 5);
    expect(layout.center.y).toBeCloseTo(layout.fixtureY - 0.06, 5);
    // Hero lights anchored to cell (1,3), cell (3,1), and gapSpots[2] — well clear of CEILING_Y.
    expect(layout.heroBuzz.x).toBeCloseTo(-13.3, 4);
    expect(layout.heroBuzz.z).toBeCloseTo(13.3, 4);
    expect(layout.heroSick.x).toBeCloseTo(13.3, 4);
    expect(layout.heroSick.z).toBeCloseTo(-13.3, 4);
    expect(layout.heroCool.x).toBe(-20);
    expect(layout.heroCool.z).toBe(9);
    expect(layout.ceilingY - layout.heroBuzz.y).toBeGreaterThanOrEqual(1.6);
    expect(layout.ceilingY - layout.heroSick.y).toBeGreaterThanOrEqual(1.6);
    expect(layout.ceilingY - layout.heroCool.y).toBeGreaterThanOrEqual(1.6);
  });

  it("uses deterministic seeded RNG, SRGBColorSpace textures, and non-additive NormalBlending air haze", () => {
    const ceilTexFn = src.slice(
      src.indexOf("function buildCeilingTexture()"),
      src.indexOf("export function buildFluorescentDiffuserTexture()"),
    );
    const diffTexFn = src.slice(
      src.indexOf("export function buildFluorescentDiffuserTexture()"),
      src.indexOf("function buildPropSurfaceTexture("),
    );
    const spotFn = src.slice(
      src.indexOf("function buildFurniturePileSpotlight("),
      src.indexOf("function buildWalls("),
    );
    const hazeSlice = src.slice(
      src.indexOf("const airHazeGeo = buildStoreroomsCeilingAirHazeGeometry();"),
      src.indexOf("const heroLayout = getStoreroomsCeilingHeroLayout();"),
    );

    expect(ceilTexFn).toContain("SRGBColorSpace");
    expect(ceilTexFn).toContain("anisotropy = 4");
    expect(ceilTexFn).not.toContain("Math.random()");
    expect(diffTexFn).toContain("SRGBColorSpace");
    expect(diffTexFn).toContain("anisotropy = 4");
    expect(diffTexFn).not.toContain("Math.random()");
    expect(spotFn).toContain("makeRng(");
    expect(spotFn).not.toContain("Math.random()");
    expect(hazeSlice).toContain("THREE.NormalBlending");
    expect(hazeSlice).toContain("toneMapped: true");
    expect(hazeSlice).not.toContain("AdditiveBlending");
  });
});
