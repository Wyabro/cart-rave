import { readFileSync } from "node:fs";
import * as THREE from "three";
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { describe, it, expect } from "vitest";
import { buildStoreRoughness } from "../../src/levels/storeStaging.js";
import { CONFIG } from "../../src/config.js";
import {
  getBackroomsPitDressingSpec,
  buildStoreroomsBoothStructureGeometry,
  buildStoreroomsBoothRailingGeometry,
  buildStoreroomsBoothPalletGeometry,
} from "../../src/levels/backroomsSupermarket.js";

const src = readFileSync(new URL("../../src/levels/backroomsSupermarket.js", import.meta.url), "utf8");

/**
 * Verifies finite non-empty position/normal/uv buffers and returns the bounding box.
 * @param {THREE.BufferGeometry} geo
 */
function assertValidBoothGeo(geo) {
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

describe("Storerooms spawn booth mezzanine upgrades (STORE-GFX-BOOTH-1)", () => {
  const B = CONFIG.booth;
  const boothCenterDist = CONFIG.cart.spawnRingRadiusByLevel.backrooms; // 38.15 m

  it("grounds booths with pit H-columns strictly outside the arena cliff and clear of pit gondolas", () => {
    const struct = buildStoreroomsBoothStructureGeometry(B);
    const box = assertValidBoothGeo(struct);
    const pos = struct.getAttribute("position");
    const color = struct.getAttribute("color");
    expect(color.count).toBe(pos.count);

    // Drops deep into the pit and hugs the deck fascia at platformY.
    expect(box.min.y).toBeLessThanOrEqual(-17.5);
    expect(box.max.y).toBeGreaterThan(B.platformY + B.platformThickness * 0.5);

    const pitSpec = getBackroomsPitDressingSpec();
    // Every vertex below y = 2.0 (piers, X-bracing, lower knee-brace joint) must sit strictly
    // outboard of the 39.0 m arena cliff and inboard of the 43.2 m pit-ring gondola face!
    let belowTwoCount = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const worldRadial = boothCenterDist + z;
      if (y < 2.0) {
        belowTwoCount += 1;
        expect(worldRadial).toBeGreaterThan(pitSpec.cliffOuterFace + 0.4);
        expect(worldRadial).toBeLessThan(pitSpec.innerFace - 1.5);
      }
      // Anything overhanging the drivable carpet (worldRadial <= 38.0) must clear carts (>= 2.15 m).
      if (worldRadial <= 38.0) {
        expect(y).toBeGreaterThanOrEqual(2.15);
      }
    }
    expect(belowTwoCount).toBeGreaterThan(40);
    struct.dispose();
  });

  it("builds multi-rail safety guardrails that merge cleanly with the structural piers into 1 draw call", () => {
    const struct = buildStoreroomsBoothStructureGeometry(B);
    const railFull = buildStoreroomsBoothRailingGeometry(B, { skipRail: false, dividerH: 1.3 });
    const railSkip = buildStoreroomsBoothRailingGeometry(B, { skipRail: true, dividerH: 0.95 });

    const fullBox = assertValidBoothGeo(railFull);
    assertValidBoothGeo(railSkip);

    // Full booth has one more post + flange than booth 2 (skipRail anomaly preserved).
    expect(railFull.getAttribute("position").count).toBeGreaterThan(
      railSkip.getAttribute("position").count,
    );
    const deckTopY = B.platformY + B.platformThickness * 0.5;
    expect(fullBox.min.y).toBeGreaterThanOrEqual(deckTopY - 0.02);
    expect(fullBox.max.y).toBeGreaterThan(deckTopY + B.railHeight);

    // Structure + railing merge cleanly into a single draw call (matching attributes).
    const merged = BufferGeometryUtils.mergeGeometries([struct, railFull], false);
    expect(merged).not.toBeNull();
    assertValidBoothGeo(/** @type {THREE.BufferGeometry} */ (merged));

    merged?.dispose();
    struct.dispose();
    railFull.dispose();
    railSkip.dispose();
  });

  it("builds a slatted wooden pallet mapped strictly into the pine-wood lower atlas band", () => {
    const pallet = buildStoreroomsBoothPalletGeometry();
    const box = assertValidBoothGeo(pallet);
    expect(box.min.y).toBeCloseTo(0, 4);
    expect(box.max.y).toBeCloseTo(0.14, 3);
    expect(box.max.x - box.min.x).toBeCloseTo(1.28, 3);
    expect(box.max.z - box.min.z).toBeCloseTo(1.28, 3);

    const uv = pallet.getAttribute("uv");
    for (let i = 0; i < uv.count; i += 1) {
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0.02);
      expect(uv.getY(i)).toBeLessThanOrEqual(0.48);
    }
    pallet.dispose();
  });

  it("keeps tape glossier than labels and cardboard in both atlas layouts", () => {
    for (const booth of [true, false]) {
      const map = buildStoreRoughness(booth);
      const { width, data } = map.image;
      const sample = (x, y) => data[((width - 1 - y) * width + x) * 2 + 1];
      const tape = booth ? sample(63, 10) : sample(41, 10);
      const label = booth ? sample(16, 12) : sample(10, 30);
      expect(map.format).toBe(THREE.RGFormat);
      expect(data.byteLength).toBe(width * width * 2);
      expect(map.colorSpace).toBe(THREE.NoColorSpace);
      expect(tape).toBeLessThan(label);
      expect(label).toBeLessThan(sample(4, 4));
      if (booth) expect(sample(63, 94)).toBeGreaterThan(tape);
      map.dispose();
    }
  });

  it("seeds booth stripe, deck, divider, and staging atlas textures deterministically with SRGBColorSpace", () => {
    const staging = readFileSync(new URL("../../src/levels/storeStaging.js", import.meta.url), "utf8");
    const boothTexSlice = staging + src.slice(
      src.indexOf("function buildBoothDeckTexture()"),
      src.indexOf("function paintBoothVertexColors("),
    );
    expect(boothTexSlice).not.toContain("Math.random()");
    expect(boothTexSlice).toContain("makeRng(0xdec7b007)");
    expect(boothTexSlice).toContain("makeRng(0x57219e01)");
    expect(boothTexSlice).toContain("makeRng(0xc0b1c1e1)");
    expect(boothTexSlice).toContain("makeRng(0xca27a71a)");
    expect((boothTexSlice.match(/SRGBColorSpace/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect((boothTexSlice.match(/anisotropy = 4/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
});
