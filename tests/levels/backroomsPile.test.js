import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { buildStoreroomsFurniturePileGeometries } from "../../src/levels/backroomsSupermarket.js";

const src = readFileSync(new URL("../../src/levels/backroomsSupermarket.js", import.meta.url), "utf8");

/**
 * Verifies finite non-empty position/normal/uv/color buffers and returns the bounding box.
 * @param {import("three").BufferGeometry} geo
 */
function assertValidPileGeo(geo) {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  const col = geo.getAttribute("color");
  expect(pos.count).toBeGreaterThan(24);
  expect(norm.count).toBe(pos.count);
  expect(uv.count).toBe(pos.count);
  expect(col.count).toBe(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i))).toBe(true);
    expect(Number.isFinite(pos.getY(i))).toBe(true);
    expect(Number.isFinite(pos.getZ(i))).toBe(true);
    expect(Number.isFinite(norm.getX(i))).toBe(true);
    expect(Number.isFinite(norm.getY(i))).toBe(true);
    expect(Number.isFinite(norm.getZ(i))).toBe(true);
    expect(Number.isFinite(col.getX(i))).toBe(true);
  }
  geo.computeBoundingBox();
  return /** @type {import("three").Box3} */ (geo.boundingBox);
}

describe("Storerooms centerpiece furniture pile upgrades (STORE-GFX-PILE-1)", () => {
  it("builds all 5 merged material buckets (wood, fabric, metal, dark, screen) deterministically", () => {
    const a = buildStoreroomsFurniturePileGeometries();
    const b = buildStoreroomsFurniturePileGeometries();

    for (const key of /** @type {const} */ (["wood", "fabric", "metal", "dark", "screen"])) {
      const box = assertValidPileGeo(a[key]);
      // Deterministic geometry + vertex colors across calls.
      expect(a[key].getAttribute("position").array).toEqual(b[key].getAttribute("position").array);
      expect(a[key].getAttribute("color").array).toEqual(b[key].getAttribute("color").array);
      // Stays cleanly aligned to the existing pile obstacle silhouette.
      expect(box.max.y).toBeLessThan(6.3);
      expect(box.min.y).toBeGreaterThan(-0.6);
      expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThan(4.4);
      expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z))).toBeLessThan(4.4);
      a[key].dispose();
      b[key].dispose();
    }
  });

  it("world-scales furniture UVs while preserving 0..1 UVs on the two peak CRT screens", () => {
    const geos = buildStoreroomsFurniturePileGeometries();

    // Desk/wood UVs scale past 1.0 on wide tops instead of stretching a 0..1 unit box.
    const woodUv = geos.wood.getAttribute("uv");
    let maxWoodU = 0;
    for (let i = 0; i < woodUv.count; i += 1) {
      maxWoodU = Math.max(maxWoodU, woodUv.getX(i), woodUv.getY(i));
    }
    expect(maxWoodU).toBeGreaterThan(2.0);

    // CRT screens keep exact [0, 1] UVs so the phosphor dome vignette frames each glass face.
    const scrUv = geos.screen.getAttribute("uv");
    for (let i = 0; i < scrUv.count; i += 1) {
      expect(scrUv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(scrUv.getX(i)).toBeLessThanOrEqual(1);
      expect(scrUv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(scrUv.getY(i)).toBeLessThanOrEqual(1);
    }
    expect(geos.screen.getAttribute("position").count).toBe(48); // 2 CRT screen boxes × 24 verts

    for (const g of Object.values(geos)) g.dispose();
  });

  it("bakes multi-field crevice AO + height wear so interior faces darken relative to exposed outer faces", () => {
    const geos = buildStoreroomsFurniturePileGeometries();
    const pos = geos.fabric.getAttribute("position");
    const col = geos.fabric.getAttribute("color");

    let innerSum = 0;
    let innerN = 0;
    let outerSum = 0;
    let outerN = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      if (y < 0.8 || y > 2.2) continue; // compare at the same mid-band height
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      const luma = (col.getX(i) + col.getY(i) + col.getZ(i)) / 3;
      if (r < 1.1) {
        innerSum += luma;
        innerN += 1;
      } else if (r > 2.1) {
        outerSum += luma;
        outerN += 1;
      }
    }
    expect(innerN).toBeGreaterThan(20);
    expect(outerN).toBeGreaterThan(20);
    expect(outerSum / outerN).toBeGreaterThan(innerSum / innerN + 0.06);

    for (const g of Object.values(geos)) g.dispose();
  });

  it("keeps pile textures seeded with SRGBColorSpace and leaves convex-hull + ball-cap colliders untouched", () => {
    const texSlice = src.slice(
      src.indexOf("function buildFurnitureTexture("),
      src.indexOf("function buildShelfPaintedWoodTexture()"),
    );
    expect(texSlice).not.toContain("Math.random()");
    expect((texSlice.match(/tex\.colorSpace = THREE\.SRGBColorSpace/g) ?? []).length).toBe(2);
    expect((texSlice.match(/tex\.anisotropy = 4/g) ?? []).length).toBe(2);

    const colliderSlice = src.slice(
      src.indexOf("const hullRings = ["),
      src.indexOf("bodies.push(body);"),
    );
    expect(colliderSlice).toContain("{ y: 0.05, r: 3.315, n: 10 }");
    expect(colliderSlice).toContain("{ y: 5.27, r: 0.595, n: 6 }");
    expect(colliderSlice).toContain("ColliderDesc.ball(0.51)");
    expect(colliderSlice).toContain(".setTranslation(0, 5.695, 0)");
  });
});
