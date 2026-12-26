// classicAtmo.test.js — RAVE-GFX-ATMO-1 unit checks for Cart Rave sky, Fresnel
// volumetric spotlights, overhead fixtures, moat haze, sculpted UFOs/planet,
// and tapered mast-aligned laser beams.

import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { initSceneExtras, disposeSceneExtras } from "../../src/sceneExtras.js";
import { initStage } from "../../src/effects/stage.js";
import { initLasers, updateLasers, laserEntries } from "../../src/effects/lasers.js";
import { clearMirrorExcludes, getMirrorExcludeCount } from "../../src/utils/cheapMirror.js";
import { CART_COLORS } from "../../src/config.js";

const extrasSrc = readFileSync(new URL("../../src/sceneExtras.js", import.meta.url), "utf8");
const lasersSrc = readFileSync(new URL("../../src/effects/lasers.js", import.meta.url), "utf8");

/** Minimal 2D canvas stub so procedural texture builders execute in Node Vitest. */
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
    globalCompositeOperation: "source-over",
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
    save() {},
    restore() {},
    translate() {},
    scale() {},
    fillText() {},
  });
  // @ts-expect-error minimal test DOM stub
  globalThis.document = {
    createElement: (tag) => {
      if (tag === "canvas") {
        return { width: 0, height: 0, getContext: () => makeCtx() };
      }
      return {};
    },
  };
  return () => {
    globalThis.document = prevDoc;
  };
}

/** Assert every vertex position & normal in a geometry is finite (no NaN / Infinity). */
function expectFiniteGeometry(geo, label) {
  const pos = geo.getAttribute("position");
  expect(pos, `${label} missing position`).toBeDefined();
  expect(pos.count, `${label} empty position`).toBeGreaterThan(0);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i)), `${label} pos.x[${i}]`).toBe(true);
    expect(Number.isFinite(pos.getY(i)), `${label} pos.y[${i}]`).toBe(true);
    expect(Number.isFinite(pos.getZ(i)), `${label} pos.z[${i}]`).toBe(true);
  }
  const norm = geo.getAttribute("normal");
  if (norm) {
    expect(norm.count, `${label} normal count mismatch`).toBe(pos.count);
    for (let i = 0; i < norm.count; i += 1) {
      expect(Number.isFinite(norm.getX(i)), `${label} norm.x[${i}]`).toBe(true);
      expect(Number.isFinite(norm.getY(i)), `${label} norm.y[${i}]`).toBe(true);
      expect(Number.isFinite(norm.getZ(i)), `${label} norm.z[${i}]`).toBe(true);
    }
  }
}

describe("Cart Rave atmosphere, overhead spotlights, sky, and lasers (RAVE-GFX-ATMO-1)", () => {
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

  it("is strictly deterministic in sceneExtras (zero Math.random, bit-identical star shells)", () => {
    expect(extrasSrc).not.toContain("Math.random()");
    expect(extrasSrc).toContain("function makeRng(");

    const s1 = new THREE.Scene();
    const s2 = new THREE.Scene();
    const e1 = initSceneExtras(s1, 44.3, { enabled: true });
    const e2 = initSceneExtras(s2, 44.3, { enabled: true });

    /** @type {THREE.Points[]} */
    const pts1 = [];
    /** @type {THREE.Points[]} */
    const pts2 = [];
    s1.traverse((o) => { if (o instanceof THREE.Points) pts1.push(o); });
    s2.traverse((o) => { if (o instanceof THREE.Points) pts2.push(o); });

    expect(pts1.length).toBe(3);
    expect(pts2.length).toBe(3);
    for (let i = 0; i < pts1.length; i += 1) {
      const a = pts1[i].geometry.getAttribute("position").array;
      const b = pts2[i].geometry.getAttribute("position").array;
      expect(Array.from(a)).toEqual(Array.from(b));
    }

    disposeSceneExtras(e1);
    disposeSceneExtras(e2);
  });

  it("keeps Low tier zero-allocation when enabled:false", () => {
    const extras = initSceneExtras(scene, 44.3, { enabled: false });
    expect(extras.sceneRoots.length).toBe(0);
    expect(extras.disposables.length).toBe(0);
    expect(scene.children.length).toBe(0);
    expect(() => extras.update(1000)).not.toThrow();
    disposeSceneExtras(extras);
  });

  it("keeps the moving heads on the rail and both saucers clear through a full sky orbit", () => {
    const extras = initSceneExtras(scene, 44.3, { enabled: true });
    const camera = new THREE.PerspectiveCamera();
    const rail = scene.getObjectByName("classicLampRail");
    const cars = scene.getObjectByName("classicLampCarriages");
    const cans = scene.getObjectByName("classicOverheadSpotFixtures");
    const ships = [0, 1].map(i => scene.getObjectByName(`classicSkyUfo_${i}`));
    const rings = scene.getObjectByName("classicSkyPlanetRing");
    const m = new THREE.Matrix4();
    const eye = new THREE.Vector3(), axle = new THREE.Vector3(), planet = new THREE.Vector3();
    const previous = [null, null], arc = [0, 0];
    let gap = 0, clearance = Infinity;
    cars.geometry.computeBoundingBox();
    const shoeY = cars.geometry.boundingBox.max.y;
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    // Slowest orbit in world space: 2π / (0.03 − 0.015 × 1.35) = 644.43 s.
    // Sweep the camera at pit radius so the actual near/mid parallax participates.
    for (let t = 0; t <= 645; t += 0.25) {
      const pan = t * Math.PI * 2 / 645;
      camera.position.set(Math.cos(pan) * 44, 4, Math.sin(pan) * 44);
      extras.update(t * 1000, camera);
      rings.getWorldPosition(planet);
      for (const [i, ship] of ships.entries()) {
        ship.getWorldPosition(eye);
        const angle = Math.atan2(eye.z, eye.x);
        const delta = angle - (previous[i] ?? angle);
        arc[i] += Math.atan2(Math.sin(delta), Math.cos(delta));
        previous[i] = angle;
        // Bound the banked hull with a 3.6 m sphere. The stays rise from
        // the top rail to y=48.8 at r=124. Planet rings extend 25 m.
        const r = Math.hypot(eye.x, eye.z);
        const stay = 29.3 + (r + 3.6 - 19.536) * (48.8 - 29.3) / (124 - 19.536);
        clearance = Math.min(clearance, eye.y - 3.6 - stay, eye.distanceTo(planet) - 28.6, 124 - r - 4);
      }
      for (let i = 0; i < cars.count; i++) {
        cans.getMatrixAt(i, m);
        axle.setFromMatrixPosition(m);
        cars.getMatrixAt(i, m);
        eye.setFromMatrixPosition(m);
        gap = Math.max(gap, eye.distanceTo(axle));
        if (t % 15 === 0) {
          ray.ray.origin.copy(eye);
          const contact = ray.intersectObject(rail)[0];
          gap = Math.max(gap, (contact?.distance ?? Infinity) - shoeY);
        }
      }
    }
    expect(Math.min(...arc)).toBeGreaterThan(2 * Math.PI);
    expect(clearance).toBeGreaterThan(0.5);
    expect(gap).toBeLessThan(0.001);

    const released = [];
    for (const item of [rail.geometry, rail.material, cars, cars.geometry]) {
      item.addEventListener("dispose", () => released.push(item));
    }
    disposeSceneExtras(extras);
    disposeSceneExtras(extras);
    expect(released).toHaveLength(4);
    expect(getMirrorExcludeCount()).toBe(0);
  });

  it("builds valid Fresnel spotlight beams, instanced fixtures, sculpted UFOs, planet, and moat haze", () => {
    const extras = initSceneExtras(scene, 44.3, { enabled: true });

    // * Every mesh/points geometry must have finite vertices and normals.
    let meshCount = 0;
    let beamCount = 0;
    let hasFixtures = false;
    let hasLenses = false;
    let hasMoatHaze = false;
    let hasPlanetAtmo = false;
    let ufoCount = 0;

    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        expectFiniteGeometry(obj.geometry, obj.name || "mesh");
      }
      if (obj.name.startsWith("classicSpotBeam_")) {
        beamCount += 1;
        const mat = /** @type {THREE.ShaderMaterial} */ (/** @type {THREE.Mesh} */ (obj).material);
        expect(mat.isShaderMaterial).toBe(true);
        expect(mat.blending).toBe(THREE.AdditiveBlending);
        expect(mat.depthWrite).toBe(false);
        expect(mat.toneMapped).toBe(false);
        expect(mat.fragmentShader).toContain("pow(ndv, 1.85)");
      }
      if (obj.name === "classicOverheadSpotFixtures" && obj instanceof THREE.InstancedMesh) {
        hasFixtures = true;
        expect(obj.count).toBe(5);
      }
      if (obj.name === "classicOverheadSpotLenses" && obj instanceof THREE.InstancedMesh) {
        hasLenses = true;
        expect(obj.count).toBe(5);
      }
      if (obj.name === "classicMoatClubHaze") {
        hasMoatHaze = true;
      }
      if (obj.name === "classicSkyPlanetAtmo") {
        hasPlanetAtmo = true;
        const mat = /** @type {THREE.ShaderMaterial} */ (/** @type {THREE.Mesh} */ (obj).material);
        expect(mat.isShaderMaterial).toBe(true);
        expect(mat.fragmentShader).toContain("pow(facing, 3.2)");
      }
      if (obj.name.startsWith("classicSkyUfo_")) {
        ufoCount += 1;
      }
    });

    expect(meshCount).toBeGreaterThan(10);
    expect(beamCount).toBe(5); // * 1 Fresnel cone per lamp (down from 15 nested cylinders)
    expect(hasFixtures).toBe(true);
    expect(hasLenses).toBe(true);
    expect(hasMoatHaze).toBe(true);
    expect(hasPlanetAtmo).toBe(true);
    expect(ufoCount).toBe(2);

    // * Occluded outer ground disc/grid must be gone.
    expect(extrasSrc).not.toContain("function createGround(");
    expect(extrasSrc).not.toContain("function createHorizonFog(");

    // * Additive beams, sky root, fixtures, and haze are registered for mirror exclusion.
    expect(getMirrorExcludeCount()).toBeGreaterThanOrEqual(10);

    // * Updating over time tilts beams away from strict vertical (real angled sweep).
    extras.update(2000, new THREE.PerspectiveCamera());
    const beam0 = scene.getObjectByName("classicSpotBeam_0");
    expect(beam0).toBeDefined();
    const beamAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(beam0.quaternion);
    expect(Math.hypot(beamAxis.x, beamAxis.z)).toBeGreaterThan(0.08);

    const released = [];
    for (const name of ["classicOverheadSpotFixtures", "classicOverheadSpotLenses"]) {
      scene.getObjectByName(name).addEventListener("dispose", () => released.push(name));
    }
    // * Clean idempotent disposal removes every scene root.
    disposeSceneExtras(extras);
    expect(extras.disposed).toBe(true);
    expect(scene.children.length).toBe(0);
    expect(() => disposeSceneExtras(extras)).not.toThrow();
    expect(released).toEqual(["classicOverheadSpotFixtures", "classicOverheadSpotLenses"]);
  });

  it("builds 46 single-pass tapered open-ended lasers aligned with the 8 upper-rim masts", () => {
    const pitInnerRadius = 44.3;
    initStage(scene, pitInnerRadius, CART_COLORS);
    initLasers(scene, pitInnerRadius, CART_COLORS);

    expect(laserEntries.length).toBe(46);

    // * All 46 beams share 1 open-ended tapered cone geometry and 0 extra child core meshes.
    const sharedGeo = laserEntries[0].mesh.geometry;
    expectFiniteGeometry(sharedGeo, "sharedLaserGeo");
    const pos = sharedGeo.getAttribute("position");
    let minY = Infinity;
    let maxY = -Infinity;
    let rBottom = 0;
    let rTop = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (y < 0.1) rBottom = Math.max(rBottom, r);
      if (y > 0.9) rTop = Math.max(rTop, r);
    }
    expect(minY).toBeCloseTo(0, 4);
    expect(maxY).toBeCloseTo(1, 4);
    expect(rTop).toBeGreaterThan(rBottom * 2.5); // * flared cone, narrower at emitter

    const bandCounts = { stage: 0, arena: 0, sky: 0, deck: 0 };
    const skyBeams = [];
    for (const entry of laserEntries) {
      expect(entry.mesh.geometry).toBe(sharedGeo);
      expect(entry.mesh.children.length).toBe(0); // * single-pass shader: 46 draws vs old 92
      expect(entry.beamMat.isShaderMaterial).toBe(true);
      expect(entry.beamMat.toneMapped).toBe(false);
      expect(entry.beamMat.blending).toBe(THREE.AdditiveBlending);
      bandCounts[entry.band] += 1;
      if (entry.band === "sky") skyBeams.push(entry);
    }

    expect(bandCounts).toEqual({ stage: 6, arena: 12, sky: 8, deck: 20 });

    // * Sky beams must match the 8 upper-rim masts at (i + 0.5) * pi/4, r = pitInnerRadius + 79.7, y = 50.35.
    const expectedR = pitInnerRadius + 79.7;
    for (let i = 0; i < 8; i += 1) {
      const angle = (i + 0.5) * Math.PI * 0.25;
      const mx = Math.cos(angle) * expectedR;
      const mz = Math.sin(angle) * expectedR;
      const beam = skyBeams[i].mesh;
      expect(Math.hypot(beam.position.x - mx, beam.position.z - mz)).toBeLessThan(0.05);
      expect(beam.position.y).toBeCloseTo(50.35, 2);

      // * Beam tip must arc inward toward the arena canopy (radius strictly smaller than mast radius).
      const tip = new THREE.Vector3(0, beam.scale.y, 0)
        .applyQuaternion(beam.quaternion)
        .add(beam.position);
      expect(Math.hypot(tip.x, tip.z)).toBeLessThan(expectedR - 40);
    }

    // * Shimmer & rotation tick cleanly without NaN.
    updateLasers(2000);
    expect(laserEntries[0].beamMat.uniforms.uTime.value).toBeCloseTo(2, 5);
    expect(lasersSrc).toContain("exp(-vUv.y * 58.0)");
  });
});
