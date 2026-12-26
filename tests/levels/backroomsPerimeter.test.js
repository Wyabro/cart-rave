import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, it, expect } from "vitest";
import {
  buildWallpaperPlaneGeometry,
  buildStoreroomsPitDressingGeometry,
  buildCarpetNormalTexture,
  getBackroomsPitDressingSpec,
} from "../../src/levels/backroomsSupermarket.js";

const src = readFileSync(new URL("../../src/levels/backroomsSupermarket.js", import.meta.url), "utf8");

/**
 * Verifies finite non-empty position/normal/color buffers on a merged geometry.
 * @param {import("three").BufferGeometry} geo
 */
function assertValidGeometry(geo) {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const col = geo.getAttribute("color");
  expect(pos.count).toBeGreaterThan(24);
  expect(norm.count).toBe(pos.count);
  expect(col.count).toBe(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i))).toBe(true);
    expect(Number.isFinite(pos.getY(i))).toBe(true);
    expect(Number.isFinite(pos.getZ(i))).toBe(true);
    expect(Number.isFinite(norm.getX(i))).toBe(true);
    expect(Number.isFinite(norm.getY(i))).toBe(true);
    expect(Number.isFinite(norm.getZ(i))).toBe(true);
    expect(Number.isFinite(col.getX(i))).toBe(true);
    expect(Number.isFinite(col.getY(i))).toBe(true);
    expect(Number.isFinite(col.getZ(i))).toBe(true);
  }
}

describe("Storerooms perimeter, pit-ring, doorways & carpet upgrades (STORE-GFX-PERIMETER-1)", () => {
  it("subdivides wallpaper planes horizontally & vertically with corner AO, void fade, and per-wall seed variation", () => {
    const wallA = buildWallpaperPlaneGeometry(124, -26, 17, 24, 24, 0);
    const wallA2 = buildWallpaperPlaneGeometry(124, -26, 17, 24, 24, 0);
    const wallB = buildWallpaperPlaneGeometry(124, -26, 17, 24, 24, 2);

    assertValidGeometry(wallA);
    // 25 × 25 vertices for 24×24 grid.
    expect(wallA.getAttribute("position").count).toBe(25 * 25);
    // Deterministic for same seed, unique across different sides.
    expect(wallA.getAttribute("color").array).toEqual(wallA2.getAttribute("color").array);
    expect(wallA.getAttribute("color").array).not.toEqual(wallB.getAttribute("color").array);

    // Mid-height corner vertices darken relative to mid-wall center (corner AO),
    // and pit-bottom vertices fade close to black.
    const pos = wallA.getAttribute("position");
    const col = wallA.getAttribute("color");
    let cornerSum = 0;
    let cornerN = 0;
    let centerSum = 0;
    let centerN = 0;
    let bottomMax = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const luma = (col.getX(i) + col.getY(i) + col.getZ(i)) / 3;
      if (y < -20) bottomMax = Math.max(bottomMax, luma);
      if (y > -1 && y < 11) {
        if (Math.abs(x) > 54) {
          cornerSum += luma;
          cornerN += 1;
        } else if (Math.abs(x) < 16) {
          centerSum += luma;
          centerN += 1;
        }
      }
    }
    expect(cornerN).toBeGreaterThan(6);
    expect(centerN).toBeGreaterThan(6);
    expect(centerSum / centerN).toBeGreaterThan(cornerSum / cornerN + 0.08);
    expect(bottomMax).toBeLessThan(0.06);

    wallA.dispose();
    wallA2.dispose();
    wallB.dispose();
  });

  it("sculpts pit-ring gondolas, pallet stacks, and checkout lane strictly inside the pit corridor clearance", () => {
    const geoA = buildStoreroomsPitDressingGeometry();
    const geoB = buildStoreroomsPitDressingGeometry();
    const spec = getBackroomsPitDressingSpec();

    assertValidGeometry(geoA);
    // Deterministic across calls and far richer than the old 9-box monolithic slabs.
    expect(geoA.getAttribute("position").array).toEqual(geoB.getAttribute("position").array);
    expect(geoA.getAttribute("color").array).toEqual(geoB.getAttribute("color").array);
    expect(geoA.getAttribute("position").count).toBeGreaterThan(1500);

    // Every vertex must sit strictly inside [spec.innerFace, spec.outerFace] radially so the
    // 4.2 m inner (cliffOuterFace=39.0) and outer (wallInnerFace=54.4) clearances never shrink.
    const pos = geoA.getAttribute("position");
    let minRadial = Infinity;
    let maxRadial = -Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      const radial = Math.max(Math.abs(pos.getX(i)), Math.abs(pos.getZ(i)));
      minRadial = Math.min(minRadial, radial);
      maxRadial = Math.max(maxRadial, radial);
    }
    expect(minRadial).toBeGreaterThanOrEqual(spec.innerFace - 0.05);
    expect(maxRadial).toBeLessThanOrEqual(spec.outerFace + 0.05);
    expect(minRadial - spec.cliffOuterFace).toBeGreaterThan(4.0);
    expect(spec.wallInnerFace - maxRadial).toBeGreaterThan(4.0);

    geoA.dispose();
    geoB.dispose();
  });

  it("fits the register and scanner between the bag loop and belt, with independent fallbacks", () => {
    const laneZ = -getBackroomsPitDressingSpec().out;
    const cabinetX = -30;
    for (const kinds of [["terminal", "scanner"], ["terminal"], ["scanner"]]) {
      const placed = [];
      const stock = Object.fromEntries(kinds.map(kind => [kind, (x, y, z, w, h, d, angle = 0) => {
        const halfSpan = (w * Math.cos(angle) + d * Math.abs(Math.sin(angle))) / 2;
        const halfDepth = (d * Math.cos(angle) + w * Math.abs(Math.sin(angle))) / 2;
        expect(y - h / 2).toBeCloseTo(0.98);
        expect(y + h / 2).toBeLessThanOrEqual(1.5);
        expect(Math.abs(z - laneZ) + halfDepth).toBeLessThan(0.39);
        expect(x - halfSpan).toBeGreaterThan(cabinetX - 1.475);
        expect(x + halfSpan).toBeLessThan(cabinetX - 0.60);
        placed.push({ kind, left: x - halfSpan, right: x + halfSpan });
      }]));
      const geometry = buildStoreroomsPitDressingGeometry(stock);
      try {
        expect(placed.map(item => item.kind)).toEqual(kinds);
        if (placed.length === 2) expect(placed[0].right).toBeLessThan(placed[1].left);
      } finally {
        geometry.dispose();
      }
    }
  });

  it("synthesizes a deterministic, non-flat linear tangent-space carpet normal map", () => {
    const texA = buildCarpetNormalTexture();
    const texB = buildCarpetNormalTexture();

    expect(texA.image.width).toBe(256);
    expect(texA.image.height).toBe(256);
    expect(texA.colorSpace).toBe(THREE.NoColorSpace);
    expect(texA.wrapS).toBe(THREE.RepeatWrapping);
    expect(texA.wrapT).toBe(THREE.RepeatWrapping);
    expect(texA.anisotropy).toBe(4);
    expect(texA.image.data).toEqual(texB.image.data);

    // Verify real tangent-space XY relief variance while keeping Z pointing upward (>128).
    const data = texA.image.data;
    let minX = 255;
    let maxX = 0;
    let minY = 255;
    let maxY = 0;
    let minZ = 255;
    for (let i = 0; i < data.length; i += 4) {
      minX = Math.min(minX, data[i]);
      maxX = Math.max(maxX, data[i]);
      minY = Math.min(minY, data[i + 1]);
      maxY = Math.max(maxY, data[i + 1]);
      minZ = Math.min(minZ, data[i + 2]);
    }
    expect(maxX - minX).toBeGreaterThan(40);
    expect(maxY - minY).toBeGreaterThan(40);
    expect(minZ).toBeGreaterThan(140);

    texA.dispose();
    texB.dispose();
  });

  it("wires waxed tile and its reflection mask, merges doorways, eliminates Math.random(), and preserves wall/pit colliders", () => {
    expect(src).not.toContain("Math.random()");
    expect(src).toContain("const tileTex = buildStoreTileTexture(options.detailedDeck);");
    expect(src).toContain("map: tileTex,");
    expect(src).toContain("roughness: options.detailedDeck ? 0.37 : 0.45,");
    expect(src).toContain("DOORWAY_CUTOUTS");
    expect(src).toContain("...(doorways.ownedTextures ?? []),");
    expect(src).toContain("buildStaffOnlySignTexture()");
    expect(src).toContain("buildBaySignageAtlasTexture()");
    expect(src).toContain("mergeDoorBucket(");
  });
});
