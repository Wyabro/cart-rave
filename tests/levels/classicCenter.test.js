// classicCenter.test.js — RAVE-GFX-CENTER-1 unit checks for Cart Rave center-hung
// jumbotron (sculpted belly, rigging, blooming frames) and dressed main stage
// (blooming LED wall, matte scuffed deck, raised subs + line arrays, DJ booth & live spots).

import { readFileSync } from "node:fs";
import * as THREE from "three";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  announceBillboardKo,
  updateBillboardMatch,
  initBillboard,
  updateBillboard,
  billboardGroup,
  billboardLightEntries,
} from "../../src/effects/billboard.js";
import {
  initStage,
  updateStageLights,
  updateStageLed,
  stageGroup,
  stageLightEntries,
} from "../../src/effects/stage.js";
import { clearMirrorExcludes, getMirrorExcludeCount } from "../../src/utils/cheapMirror.js";
import { CART_COLORS } from "../../src/config.js";

const billboardSrc = readFileSync(new URL("../../src/effects/billboard.js", import.meta.url), "utf8");
const stageSrc = readFileSync(new URL("../../src/effects/stage.js", import.meta.url), "utf8");

/** Minimal 2D canvas stub for Node Vitest. */
const drawText = vi.fn();
function installCanvasStub() {
  const prevDoc = globalThis.document;
  const noopGrad = { addColorStop() {} };
  const makeCtx = () => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "",
    textBaseline: "",
    shadowColor: "",
    shadowBlur: 0,
    imageSmoothingEnabled: true,
    createRadialGradient: () => noopGrad,
    createLinearGradient: () => noopGrad,
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
    measureText: (s) => ({ width: String(s).length * 16 }),
    fillText: drawText,
  });
  // @ts-expect-error minimal test DOM stub
  globalThis.document = {
    createElement: (tag) => (tag === "canvas" ? { width: 0, height: 0, getContext: () => makeCtx() } : {}),
  };
  return () => {
    globalThis.document = prevDoc;
  };
}

function expectFiniteGeometry(geo, label) {
  const pos = geo.getAttribute("position");
  expect(pos, `${label} missing position`).toBeDefined();
  expect(pos.count, `${label} empty`).toBeGreaterThan(0);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i)), `${label} pos.x`).toBe(true);
    expect(Number.isFinite(pos.getY(i)), `${label} pos.y`).toBe(true);
    expect(Number.isFinite(pos.getZ(i)), `${label} pos.z`).toBe(true);
  }
  const norm = geo.getAttribute("normal");
  if (norm) {
    expect(norm.count).toBe(pos.count);
    for (let i = 0; i < norm.count; i += 1) {
      expect(Number.isFinite(norm.getX(i)), `${label} norm.x`).toBe(true);
      expect(Number.isFinite(norm.getY(i)), `${label} norm.y`).toBe(true);
      expect(Number.isFinite(norm.getZ(i)), `${label} norm.z`).toBe(true);
    }
  }
}

describe("Cart Rave center-hung jumbotron & main stage (RAVE-GFX-CENTER-1)", () => {
  /** @type {THREE.Scene} */
  let scene;
  /** @type {(() => void) | null} */
  let restoreDoc = null;

  beforeEach(() => {
    restoreDoc = installCanvasStub();
    scene = new THREE.Scene();
    clearMirrorExcludes();
  });

  afterEach(() => {
    clearMirrorExcludes();
    if (restoreDoc) {
      restoreDoc();
      restoreDoc = null;
    }
  });

  it("updates frozen screens once per headline and clears announcements on round exit", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(100);
    try {
      initBillboard(scene);
      drawText.mockClear();
      announceBillboardKo(true, true);
      updateBillboardMatch(true, false);
      updateBillboardMatch(true, false);
      clock.mockReturnValue(2000);
      updateBillboardMatch(true, true);
      announceBillboardKo(false, true);
      updateBillboardMatch(true, true);
      updateBillboardMatch(false, false);
      updateBillboardMatch(true, false);
      expect(drawText.mock.calls.map(([text]) => text)).toEqual([
        "FIRST BLOOD", "SUDDEN DEATH", "CRITICAL HIT", "CART CLASH",
      ]);
    } finally {
      clock.mockRestore();
    }
  });

  it("uses deterministic seeded PRNG (zero Math.random) in billboard.js and stage.js", () => {
    expect(billboardSrc).not.toContain("Math.random()");
    expect(stageSrc).not.toContain("Math.random()");
    expect(billboardSrc).toContain("function makeBillboardRng(");
    expect(stageSrc).toContain("function makeStageRng(");
  });

  it("builds sculpted jumbotron underside, overhead rigging, and blooming LED frames cleanly", () => {
    initBillboard(scene);
    expect(billboardGroup).toBeDefined();
    expect(billboardGroup.position.y).toBe(15);
    expect(billboardLightEntries.length).toBe(2);
    expect(getMirrorExcludeCount()).toBe(1); // * billboardGroup excluded from vinyl Reflector

    const box = new THREE.Box3();
    let meshCount = 0;
    let unmergedScreens = 0;
    let hasToneMappedFalseFrame = false;

    billboardGroup.updateMatrixWorld(true);
    billboardGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        expectFiniteGeometry(obj.geometry, obj.name || "bbMesh");
        obj.geometry.computeBoundingBox();
        if (obj.geometry.boundingBox) {
          const b = obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld);
          box.union(b);
        }
        if (obj.userData.noMerge) unmergedScreens += 1;
        const mat = /** @type {THREE.Material} */ (obj.material);
        if (mat && mat.toneMapped === false) hasToneMappedFalseFrame = true;
      }
    });

    // * Merged static meshes + 8 live screen/scanline planes keep total draws lean.
    expect(meshCount).toBeLessThanOrEqual(16);
    expect(unmergedScreens).toBe(8);
    expect(hasToneMappedFalseFrame).toBe(true);
    // * Sculpted belly hangs below core bottom (15 - 1.8 = 13.2); overhead hoist chains rise above y=28.
    expect(box.min.y).toBeLessThan(12.8);
    expect(box.max.y).toBeGreaterThan(28);

    expect(() => updateBillboard(2000)).not.toThrow();
  });

  it("builds blooming stage LED wall, matte scuffed deck, raised speakers, dressed DJ booth, and live spots", () => {
    const pitInnerRadius = 44.3;
    initStage(scene, pitInnerRadius, CART_COLORS);
    expect(stageGroup).toBeDefined();
    expect(stageLightEntries.length).toBe(6);
    // * Stage stays IN the vinyl mirror (zero mirror excludes added by initStage).
    expect(getMirrorExcludeCount()).toBe(0);

    // * Stage spotlights are awake (intensity >= 12, decay 1.5).
    for (const entry of stageLightEntries) {
      expect(entry.light.intensity).toBeGreaterThanOrEqual(12);
      expect(entry.light.decay).toBeCloseTo(1.5, 4);
    }

    // * LED screen must be toneMapped:false and kept unmerged for live canvas redraws.
    const led = stageGroup.getObjectByName("classicStageLedScreen");
    expect(led).toBeInstanceOf(THREE.Mesh);
    const ledMat = /** @type {THREE.Material} */ (/** @type {THREE.Mesh} */ (led).material);
    expect(ledMat.toneMapped).toBe(false);

    // * Merged static stage meshes keep draws lean & geometry valid.
    let meshCount = 0;
    stageGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        expectFiniteGeometry(obj.geometry, obj.name || "stageMesh");
      }
    });
    expect(meshCount).toBeLessThanOrEqual(14);

    // * Deck material must be matte touring ply, never mirror chrome; bottom subs sit >= DECK_TOP_Y (1.55).
    expect(stageSrc).toContain("const DECK_TOP_Y = 1.55;");
    expect(stageSrc).toContain("const sy = DECK_TOP_Y + subH * 0.5 + row * (subH + 0.04);");
    expect(stageSrc).toContain("metalness: 0.16");
    expect(stageSrc).toContain("roughness: 0.84");

    // Each box has twelve top vertices. Music must move all nine boxes and
    // leave the other merged geometry intact, including on return to idle.
    const before = [];
    stageGroup.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        const attr = obj.geometry.attributes.position;
        before.push([attr, attr.array.slice()]);
      }
    });
    const changed = () => before.reduce((sum, [attr, values]) =>
      sum + values.reduce((n, v, i) => n + Number(v !== attr.array[i]), 0), 0);
    updateStageLights(1900, { mid: 0.4, trail: new Float32Array(5), bands: new Float32Array(16) });
    expect(changed()).toBe(9 * 12);
    updateStageLights(2000);
    expect(changed()).toBe(0);
    expect(() => updateStageLed(2000)).not.toThrow();
  });
});
