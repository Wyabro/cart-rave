// classicBowl.test.js — RAVE-GFX-BOWL-1 unit checks for Cart Rave coliseum bowl,
// 4-leg lattice truss masts, hoisted/instanced parapet beacons & moat spokes,
// unburied festoon bulbs, spectator silhouettes, paired blooming glowsticks, and determinism.

import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  initCrowd,
  updateCrowd,
  crowdLayers,
  crowdCarts,
  stadiumGroup,
  crowdPointLightEntries,
  crowdBulbInstancedMesh,
  applyCrowdBudget,
} from "../../src/effects/crowd.js";
import { CART_COLORS } from "../../shared/palette.js";
import { clearMirrorExcludes, getMirrorExcludeCount } from "../../src/utils/cheapMirror.js";
import { disposeObject3D } from "../../src/effects/meshHelpers.js";

const crowdSrc = readFileSync(new URL("../../src/effects/crowd.js", import.meta.url), "utf8");

/** Minimal 2D canvas stub so procedural CanvasTexture builders run in Node Vitest. */
function installCanvasStub() {
  const prevDoc = globalThis.document;
  const noop = () => {};
  const makeCtx = () => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "",
    textBaseline: "",
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    stroke: noop,
    fill: noop,
    fillText: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
  });
  // @ts-ignore — minimal DOM shim for Three CanvasTexture in Node unit tests
  globalThis.document = {
    createElement: (tag) => {
      if (tag === "canvas") {
        return { width: 256, height: 256, getContext: () => makeCtx() };
      }
      return {};
    },
  };
  return () => {
    globalThis.document = prevDoc;
  };
}

/** Verify every BufferGeometry under root has finite positions and finite unit-ish normals. */
function assertFiniteGeometry(root) {
  let geoCount = 0;
  root.traverse((obj) => {
    if (!("isMesh" in obj) || !obj.isMesh) return;
    const geo = obj.geometry;
    if (!geo) return;
    geoCount += 1;
    const pos = geo.getAttribute("position");
    expect(pos && pos.count > 0).toBe(true);
    for (let i = 0; i < Math.min(pos.count, 128); i += 1) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
    }
    const norm = geo.getAttribute("normal");
    if (norm) {
      for (let i = 0; i < Math.min(norm.count, 128); i += 1) {
        expect(Number.isFinite(norm.getX(i))).toBe(true);
        expect(Number.isFinite(norm.getY(i))).toBe(true);
        expect(Number.isFinite(norm.getZ(i))).toBe(true);
      }
    }
  });
  expect(geoCount).toBeGreaterThan(0);
}

describe("Cart Rave coliseum bowl, masts & reactive crowd (RAVE-GFX-BOWL-1)", () => {
  /** @type {() => void} */
  let restoreCanvas = () => {};

  beforeEach(() => {
    restoreCanvas = installCanvasStub();
  });

  afterEach(() => {
    restoreCanvas();
  });

  it("uses deterministic seeded PRNG with zero Math.random() and deterministic placements", () => {
    expect(crowdSrc).toContain("function makeCrowdRng(");
    expect(crowdSrc).not.toContain("Math.random()");

    const pitR = 44.3;
    const sceneA = new THREE.Scene();
    initCrowd(sceneA, CART_COLORS, pitR);
    const matA = new THREE.Matrix4();
    crowdLayers[0].mesh.getMatrixAt(0, matA);
    const bulbMat = new THREE.Matrix4();
    const bulbPos = new THREE.Vector3();
    const bulbPosA = crowdPointLightEntries.map((e) => {
      crowdBulbInstancedMesh.getMatrixAt(e.index, bulbMat);
      return bulbPos.setFromMatrixPosition(bulbMat).toArray();
    });
    disposeObject3D(sceneA);

    const sceneB = new THREE.Scene();
    initCrowd(sceneB, CART_COLORS, pitR);
    const matB = new THREE.Matrix4();
    crowdLayers[0].mesh.getMatrixAt(0, matB);
    const bulbPosB = crowdPointLightEntries.map((e) => {
      crowdBulbInstancedMesh.getMatrixAt(e.index, bulbMat);
      return bulbPos.setFromMatrixPosition(bulbMat).toArray();
    });
    disposeObject3D(sceneB);

    expect(Array.from(matA.elements)).toEqual(Array.from(matB.elements));
    expect(bulbPosA).toEqual(bulbPosB);
  });

  it("builds 4 mirror-excluded crowd layers (carts, compact carts, neon carts, blooming glowsticks) with valid bounds & sync", () => {
    const pitR = 44.3;
    const scene = new THREE.Scene();
    clearMirrorExcludes();
    initCrowd(scene, CART_COLORS, pitR);

    expect(crowdLayers.length).toBe(4);
    expect(crowdCarts).toBe(crowdLayers[0].mesh);
    // * Layer 2 (neon carts) and layer 3 (blooming twin glowsticks) are paired 1:1.
    expect(crowdLayers[3].mesh.name).toBe("classicCrowdGlowsticks");
    expect(crowdLayers[3].fullCount).toBe(crowdLayers[2].fullCount);
    expect(crowdLayers[3].syncLayer).toBe(2);
    const glowMat = /** @type {THREE.MeshBasicMaterial} */ (crowdLayers[3].mesh.material);
    expect(glowMat.toneMapped).toBe(false);
    expect(glowMat.blending).toBe(THREE.AdditiveBlending);

    // * 4 crowd layers + stadiumGroup + 1 instanced festoon bulbs mesh = 6 mirror exclusions.
    expect(getMirrorExcludeCount()).toBe(6);
    for (const layer of crowdLayers) {
      assertFiniteGeometry(layer.mesh);
    }

    // Folded panels need both sides. Keep the full cart layer under 250k triangles.
    const carts = crowdLayers[0];
    const cartGeo = carts.mesh.geometry;
    expect(carts.mesh.material.side).toBe(THREE.DoubleSide);
    expect(carts.fullCount).toBe(2600);
    expect(cartGeo.index.count / 3 * carts.fullCount).toBeLessThan(250000);
    const point = (i) => new THREE.Vector3().fromBufferAttribute(
      cartGeo.attributes.position, cartGeo.index.getX(i),
    );
    for (let i = 0; i < cartGeo.index.count; i += 3) {
      const face = new THREE.Triangle(point(i), point(i + 1), point(i + 2));
      expect(face.getArea()).toBeGreaterThan(0);
    }

    // Compact fans keep the old 12-triangle cost and vertical seat bounds.
    expect(crowdLayers.map(({mesh})=>mesh.geometry.attributes.position.count))
      .toEqual([122,16,16,16]);
    for (const [index, width, height] of [[1,.98,1.35],[2,.88,1.3]]) {
      const {geometry,material} = crowdLayers[index].mesh;
      expect(material.side).toBe(THREE.DoubleSide);
      expect(geometry.index.count).toBe(36);
      const size = geometry.boundingBox.getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(width);
      expect(size.y).toBeCloseTo(height);
      expect(size.z).toBeCloseTo(1.24);
      const pts = Array.from(geometry.index.array, i =>
        new THREE.Vector3().fromBufferAttribute(geometry.attributes.position,i));
      for(let i=0;i<pts.length;i+=3){
        expect(new THREE.Triangle(pts[i],pts[i+1],pts[i+2]).getArea()).toBeGreaterThan(0);
      }
      expect(pts.filter(p=>p.y<-.5)).toHaveLength(4);
    }

    // * Budget scaling keeps paired layers locked in count.
    applyCrowdBudget(1000);
    expect(crowdLayers[3].mesh.count).toBe(crowdLayers[2].mesh.count);
    expect(crowdLayers[0].mesh.count).toBeLessThan(crowdLayers[0].fullCount);

    // * updateCrowd steps paired glowsticks cleanly without NaN.
    expect(() => updateCrowd(2500)).not.toThrow();
    const mBody = new THREE.Matrix4();
    const mStick = new THREE.Matrix4();
    crowdLayers[2].mesh.getMatrixAt(0, mBody);
    crowdLayers[3].mesh.getMatrixAt(0, mStick);
    expect(mStick.elements[13]).toBeCloseTo(mBody.elements[13], 5);

    disposeObject3D(scene);
  });

  it("builds textured bowl, 4-leg lattice truss masts aligned to sky lasers, hoisted beacons/spokes, and zero buried festoon bulbs", () => {
    const pitR = 44.3;
    const scene = new THREE.Scene();
    initCrowd(scene, CART_COLORS, pitR);

    expect(stadiumGroup).toBeTruthy();
    assertFiniteGeometry(stadiumGroup);

    // * Verify lattice masts, instanced tips, instanced moat spokes, instanced parapet beacon tips, and bulb caps exist.
    const masts = /** @type {THREE.InstancedMesh | undefined} */ (
      stadiumGroup.getObjectByName("classicBowlLatticeMasts")
    );
    const tips = /** @type {THREE.InstancedMesh | undefined} */ (
      stadiumGroup.getObjectByName("classicBowlMastTips")
    );
    const spokes = /** @type {THREE.InstancedMesh | undefined} */ (
      stadiumGroup.getObjectByName("classicMoatSpokes")
    );
    const beaconTips = /** @type {THREE.InstancedMesh | undefined} */ (
      stadiumGroup.getObjectByName("classicParapetBeaconTips")
    );
    const bulbCaps = /** @type {THREE.InstancedMesh | undefined} */ (
      stadiumGroup.getObjectByName("classicCrowdBulbCaps")
    );

    expect(masts && masts.count === 12).toBe(true);
    expect(tips && tips.count === 12).toBe(true);
    expect(spokes && spokes.count > 0).toBe(true);
    expect(beaconTips && beaconTips.count === 20).toBe(true);
    expect(bulbCaps && bulbCaps.count === 24).toBe(true);

    // * Verify outer 8 mast tips stay dead-center on Card 1 sky-laser anchors (r = pitR + 79.7, y = 50.35).
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 4; i < 12; i += 1) {
      tips.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.hypot(p.x, p.z)).toBeCloseTo(pitR + 79.7, 2);
      expect(p.y).toBeCloseTo(50.35, 2);
    }

    // * Verify merged stadium draw count stays tight (hoisted parapet beacons + moat spokes cut ~50 draws).
    let meshCount = 0;
    stadiumGroup.traverse((o) => {
      if ("isMesh" in o && o.isMesh) meshCount += 1;
    });
    expect(meshCount).toBeLessThan(32);

    // * Verify all 24 festoon bulbs float cleanly above their seating deck (zero buried bulbs) & are mirror-excluded.
    const decks = [
      { r0: pitR + 2.7, r1: pitR + 28.7, y0: -2.9 },
      { r0: pitR + 33.7, r1: pitR + 55.7, y0: 12 },
      { r0: pitR + 59.7, r1: pitR + 79.7, y0: 25 },
    ];
    const litDecks = new Set();
    expect(crowdPointLightEntries.length).toBe(24);
    expect(crowdBulbInstancedMesh && crowdBulbInstancedMesh.count === 24).toBe(true);
    let realLights = 0;
    for (let i = 0; i < crowdPointLightEntries.length; i += 1) {
      const entry = crowdPointLightEntries[i];
      if (entry.light) realLights += 1;
      crowdBulbInstancedMesh.getMatrixAt(entry.index, m);
      p.setFromMatrixPosition(m);
      const r = Math.hypot(p.x, p.z);
      // Infer the supporting deck from geometry, independently of placement order.
      const deck = decks.find(({ r0, r1 }) => r >= r0 && r <= r1);
      expect(deck, `bulb ${i} at radius ${r} must sit over a deck`).toBeDefined();
      if (entry.light) litDecks.add(deck);
      const deckSurfaceY = deck.y0 + (r - deck.r0) * 0.4;
      expect(p.y).toBeGreaterThan(deckSurfaceY + 2.0);
    }
    expect(realLights).toBe(4);
    expect(litDecks.size).toBe(decks.length);

    disposeObject3D(scene);
  });
});
