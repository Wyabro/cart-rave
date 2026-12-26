// waterDeathFx.test.js — DEATH-ARENA-GFX-1 unit checks for Sundial's upgraded
// flared 3D splash crown, Fresnel aerated geyser column, velocity-aligned
// instanced spray arcs, program warmup parity, GLSL safety, and clean teardown.

import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  setWaterDeathEnvironment,
  getWaterDeathSurfaceY,
  spawnWaterDeathBurst,
  spawnSecondarySplash,
  updateWaterDeathFx,
  installWaterFxProgramWarmup,
} from "../../src/effects/waterDeathFx.js";
import { setQualityTier, getQualityTier } from "../../src/utils/qualityMode.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { CONFIG } from "../../src/config.js";

const waterSrc = readFileSync(new URL("../../src/effects/waterDeathFx.js", import.meta.url), "utf8");

/** Minimal 2D canvas stub so procedural foam and spray texture builders run in Node Vitest. */
function installCanvasStub() {
  const prevDoc = globalThis.document;
  const noopGrad = { addColorStop() {} };
  const makeCtx = () => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    createRadialGradient: () => noopGrad,
    createLinearGradient: () => noopGrad,
    clearRect() {},
    fillRect() {},
    beginPath() {},
    closePath() {},
    arc() {},
    fill() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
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

/** Assert every vertex position & normal in a geometry is finite. */
function expectFiniteGeometry(geo, label) {
  const pos = geo.getAttribute("position");
  expect(pos, `${label} missing position`).toBeDefined();
  expect(pos.count, `${label} empty position`).toBeGreaterThan(0);
  for (let i = 0; i < pos.count; i += 1) {
    expect(Number.isFinite(pos.getX(i)), `${label} pos.x[${i}]`).toBe(true);
    expect(Number.isFinite(pos.getY(i)), `${label} pos.y[${i}]`).toBe(true);
    expect(Number.isFinite(pos.getZ(i)), `${label} pos.z[${i}]`).toBe(true);
  }
}

describe("Sundial water death VFX overhaul (DEATH-ARENA-GFX-1)", () => {
  /** @type {THREE.Scene} */
  let scene;
  /** @type {(() => void) | null} */
  let restoreDoc = null;
  /** @type {"high" | "medium" | "low"} */
  let prevTier = "high";

  beforeEach(() => {
    restoreDoc = installCanvasStub();
    prevTier = getQualityTier();
    setQualityTier("high");
    scene = new THREE.Scene();
    setWaterDeathEnvironment({ scene, waterY: -2.0 });
  });

  afterEach(() => {
    setWaterDeathEnvironment(null);
    setQualityTier(prevTier);
    if (restoreDoc) {
      restoreDoc();
      restoreDoc = null;
    }
  });

  it("spawns sculpted flared 3D splash crown and velocity-aligned instanced spray arcs on waterline entry", () => {
    expect(getWaterDeathSurfaceY()).toBe(-2.0);
    const visualOffset = CONFIG.cart.visualOffset;
    const cartMesh = new THREE.Group();
    cartMesh.position.set(4, -1.5 + visualOffset, -3);
    const cart = { mesh: cartMesh };

    const now0 = performance.now();
    // * Frame 1 records above-water height.
    updateWaterDeathFx([cart], now0, 0.016);
    // * Frame 2 drops cleanly across waterY = -2.0 at falling speed (~12 m/s).
    cartMesh.position.y = -2.2 + visualOffset;
    updateWaterDeathFx([cart], now0 + 16, 0.016);

    const crown = scene.getObjectByName("waterSplashCrown");
    expect(crown).toBeInstanceOf(THREE.Mesh);
    const crownMesh = /** @type {THREE.Mesh} */ (crown);
    expect(crownMesh.material).toBeInstanceOf(THREE.ShaderMaterial);
    const crownMat = /** @type {THREE.ShaderMaterial} */ (crownMesh.material);
    expect(crownMat.uniforms.uMode.value).toBe(0);
    expect(crownMat.toneMapped).toBe(false);
    expectFiniteGeometry(crownMesh.geometry, "waterSplashCrown");

    /** @type {THREE.InstancedMesh | null} */
    let instArcs = null;
    scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) instArcs = obj;
    });
    expect(instArcs).toBeInstanceOf(THREE.InstancedMesh);
    expect(instArcs.count).toBeGreaterThanOrEqual(26);
    expect(instArcs.instanceColor).toBeTruthy();
    expectFiniteGeometry(instArcs.geometry, "waterStreakGeo");
    expect(instArcs.material.blending).toBe(THREE.NormalBlending);
    expect(instArcs.material.vertexColors).toBe(true);
    const tint = instArcs.geometry.attributes.color;
    expect(tint.itemSize).toBe(4);
    expect(tint.getW(0)).toBeLessThan(tint.getW(3)); // tapered tail, opaque head
    const entry = crownMesh.parent;
    expect(entry.children.filter(o => o.isSprite)).toHaveLength(5); // spray fans only
    expect(entry.children.some(o => o.isPoints)).toBe(false);

    // * Step through splash lifecycle and verify finite matrices & clean teardown.
    for (let ms = 32; ms <= 1700; ms += 64) {
      updateWaterDeathFx([cart], now0 + ms, 0.032);
    }
    expect(scene.getObjectByName("waterSplashCrown")).toBeUndefined();
  });

  it("drapes foam over moving swells without changing the trigger plane, then releases the grids", () => {
    let level = 0.55;
    const surfaceLift = (x, z) => level + 0.09 * x - 0.04 * z;
    setWaterDeathEnvironment({ scene, waterY: -6, surfaceLift });
    spawnWaterDeathBurst(1, 1, 0xffcc66);
    spawnSecondarySplash({ x: 2, z: -1 });
    const now = performance.now();
    const grids = new Set();
    const released = new Set();
    for (const ms of [200, 340]) {
      updateWaterDeathFx([], now + ms, 0.016);
      expect(getWaterDeathSurfaceY()).toBe(-6);
      scene.updateMatrixWorld(true);
      let sheets = 0;
      scene.traverseVisible(obj => {
        if (!(obj instanceof THREE.Mesh && obj.geometry instanceof THREE.PlaneGeometry)) return;
        sheets++;
        expect(obj.material.side).toBe(THREE.FrontSide);
        const geo = obj.geometry;
        if (!grids.has(geo)) geo.addEventListener("dispose", () => released.add(geo));
        grids.add(geo);
        const pos = geo.attributes.position;
        for (const i of [0, Math.floor(pos.count / 2), pos.count - 1]) {
          const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
          const clearance = p.y - (-6 + surfaceLift(p.x, p.z));
          expect(clearance).toBeGreaterThan(0);
          expect(clearance).toBeLessThan(0.15);
        }
      });
      expect(sheets).toBeGreaterThan(3);
      level = -0.43;
    }
    setWaterDeathEnvironment(null);
    expect(released.size).toBe(grids.size);
  });

  it("follows the same gravity arc through skipped frames and fades on re-entry", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      spawnWaterDeathBurst(0, 0, 0x00e5ff);
      const mesh = scene.getObjectByName("waterDeathSprayArcs");
      function sample(ms, dt) {
        updateWaterDeathFx([], 1000 + ms, dt);
        const m = new THREE.Matrix4();
        mesh.getMatrixAt(0, m);
        return m;
      }
      const a = sample(100, 0.1);
      const peakOpacity = mesh.material.opacity;
      const b = sample(220, 0.016);
      const c = sample(340, 0.04);
      expect(sample(340, 0.1).elements).toEqual(c.elements);
      // Equal intervals cover equal horizontal distances but lose vertical speed.
      expect(c.elements[12] - b.elements[12]).toBeCloseTo(b.elements[12] - a.elements[12], 5);
      expect(c.elements[13] - b.elements[13]).toBeLessThan(b.elements[13] - a.elements[13]);
      sample(500, 0.08);
      expect(mesh.material.opacity).toBeLessThan(peakOpacity);
      sample(1100, 0.1);
      expect(mesh.visible).toBe(false);
    } finally {
      clock.mockRestore();
      random.mockRestore();
    }
  });

  it("throws high jets over a broad death crown while keeping reduced-motion bursts compact", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    const previous = settingsStore.getState().steadyCamera;
    try {
      for (const steadyCamera of [false, true]) {
        settingsStore.setState({ steadyCamera });
        spawnWaterDeathBurst(0, 0, 0x00e5ff);
        updateWaterDeathFx([], 1460, 0.016);
        const crown = scene.getObjectByName("waterDeathGeyser");
        const arcs = scene.getObjectByName("waterDeathSprayArcs");
        const fans = crown.parent.children.filter(child => child.isSprite);
        const tall = fans.filter(fan => fan.visible && fan.scale.y > 2.5);
        const m = new THREE.Matrix4();
        const heights = [];
        for (let i = 0; i < arcs.count; i++) {
          arcs.getMatrixAt(i, m);
          heights.push(m.elements[13]);
        }
        if (steadyCamera) {
          expect(crown.scale.x).toBeLessThan(1.8);
          expect(tall).toHaveLength(0);
          expect(Math.max(...heights)).toBeLessThan(1.5);
        } else {
          expect(crown.scale.x).toBeGreaterThan(2.6);
          expect(tall).toHaveLength(3);
          expect(Math.max(...heights)).toBeGreaterThan(2.2);
          expect(Math.min(...heights)).toBeLessThan(1.6);
        }
        updateWaterDeathFx([], 2500, 0.016);
        expect(scene.getObjectByName("waterDeathSprayArcs")).toBeUndefined();
      }
    } finally {
      settingsStore.setState({ steadyCamera: previous });
      random.mockRestore();
      clock.mockRestore();
    }
  });

  it("spawns Fresnel aerated geyser column and velocity-aligned neon spray arcs on depth burst", () => {
    const now0 = performance.now();
    spawnWaterDeathBurst(5, -6, 0xff2bd6);

    const geyser = scene.getObjectByName("waterDeathGeyser");
    const sprayArcs = scene.getObjectByName("waterDeathSprayArcs");
    expect(geyser).toBeInstanceOf(THREE.Mesh);
    expect(sprayArcs).toBeInstanceOf(THREE.InstancedMesh);

    const geyserMesh = /** @type {THREE.Mesh} */ (geyser);
    expect(geyserMesh.material).toBeInstanceOf(THREE.ShaderMaterial);
    const geyserMat = /** @type {THREE.ShaderMaterial} */ (geyserMesh.material);
    expect(geyserMat.uniforms.uMode.value).toBe(1);
    expect(geyserMat.toneMapped).toBe(false);
    expectFiniteGeometry(geyserMesh.geometry, "waterDeathGeyser");

    const arcMesh = /** @type {THREE.InstancedMesh} */ (sprayArcs);
    expect(arcMesh.count).toBe(28);
    expect(arcMesh.instanceColor).toBeTruthy();

    // Rising bubble Points cloud mutates positions dynamically and must disable frustum culling (N9).
    /** @type {THREE.Points | null} */
    let bubblePoints = null;
    geyserMesh.parent?.traverse((obj) => {
      if (obj instanceof THREE.Points) bubblePoints = obj;
    });
    expect(bubblePoints).toBeInstanceOf(THREE.Points);
    expect(bubblePoints?.frustumCulled).toBe(false);

    // * Advance mid-burst & assert live uniforms and finite instance matrices.
    updateWaterDeathFx([], now0 + 180, 0.016);
    expect(geyserMat.uniforms.uProgress.value).toBeGreaterThan(0);
    expect(geyserMat.uniforms.uOpacity.value).toBeGreaterThan(0);

    const m = new THREE.Matrix4();
    for (let i = 0; i < arcMesh.count; i += 1) {
      arcMesh.getMatrixAt(i, m);
      for (const el of m.elements) expect(Number.isFinite(el)).toBe(true);
    }

    // * Clearing environment tears down active effects immediately.
    setWaterDeathEnvironment(null);
    expect(scene.getObjectByName("waterDeathGeyser")).toBeUndefined();
    expect(scene.getObjectByName("waterDeathSprayArcs")).toBeUndefined();
  });

  it("scales instanced water spray arc count down cleanly on Low quality tier", () => {
    setQualityTier("low");
    spawnWaterDeathBurst(0, 0, 0x00e5ff);
    const sprayArcs = /** @type {THREE.InstancedMesh} */ (scene.getObjectByName("waterDeathSprayArcs"));
    expect(sprayArcs).toBeInstanceOf(THREE.InstancedMesh);
    expect(sprayArcs.count).toBe(12);
    setWaterDeathEnvironment(null);
  });

  it("installWaterFxProgramWarmup anchors ripple shader, water-plume shader, and instanced arcs idempotently", () => {
    installWaterFxProgramWarmup(scene);
    const warmup = scene.getObjectByName("waterFxProgramWarmup");
    expect(warmup).toBeTruthy();
    expect(warmup?.visible).toBe(false);

    let shaderCount = 0;
    let instancedCount = 0;
    warmup?.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        instancedCount += 1;
        expect(obj.instanceColor).toBeTruthy();
        expect(obj.material.vertexColors).toBe(true);
        expect(obj.material.blending).toBe(THREE.NormalBlending);
      } else if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        shaderCount += 1;
      }
    });
    expect(shaderCount).toBe(2); // caustic ripple overlay + aerated water plume/crown
    expect(instancedCount).toBe(1); // velocity-aligned spray arcs
    expect(warmup.children.filter(obj => obj.isSprite)).toHaveLength(1);

    const childCountBefore = scene.children.length;
    installWaterFxProgramWarmup(scene);
    expect(scene.children.length).toBe(childCountBefore);
    expect(warmup.children.filter(obj => obj.isPoints)).toHaveLength(1);
    setWaterDeathEnvironment(null);
    expect(warmup.children.some(obj => obj.isPoints)).toBe(false);
  });

  it("guards every GLSL pow() across waterDeathFx.js against negative/zero bases and guards atan(0,0)", () => {
    const codeOnly = waterSrc.replace(/\/\/[^\n]*/g, "");
    const powCalls = codeOnly.match(/pow\s*\([^)]+\)/g) || [];
    expect(powCalls.length).toBeGreaterThan(0);
    for (const call of powCalls) {
      expect(call).toMatch(/pow\s*\(\s*max\s*\(/);
    }
    expect(waterSrc).toMatch(/length\(p\)\s*>\s*1e-5\s*\?\s*atan\(p\.y,\s*p\.x\)\s*:\s*0\.0/);
  });

  it("clamps negative frame-0 elapsed and large dt spikes without NaN or inverted scales", () => {
    const now0 = performance.now();
    spawnWaterDeathBurst(2, -4, 0x22e6ff);
    // * Frame 0 with now < startMs and a huge tab-switch dt spike.
    updateWaterDeathFx([], now0 - 50, 1.5);
    const geyser = /** @type {THREE.Mesh} */ (scene.getObjectByName("waterDeathGeyser"));
    const sprayArcs = /** @type {THREE.InstancedMesh} */ (scene.getObjectByName("waterDeathSprayArcs"));
    expect(geyser).toBeInstanceOf(THREE.Mesh);
    expect(geyser.scale.x).toBeGreaterThan(0);
    expect(geyser.scale.y).toBeGreaterThan(0);
    const geyserMat = /** @type {THREE.ShaderMaterial} */ (geyser.material);
    expect(geyserMat.uniforms.uProgress.value).toBeGreaterThanOrEqual(0);
    expect(geyserMat.uniforms.uOpacity.value).toBeGreaterThanOrEqual(0);

    const m = new THREE.Matrix4();
    for (let i = 0; i < sprayArcs.count; i += 1) {
      sprayArcs.getMatrixAt(i, m);
      for (const el of m.elements) expect(Number.isFinite(el)).toBe(true);
    }
  });

  it("restores waterRippleUniforms when re-registering an already-patched water material", () => {
    const waterMat = new THREE.MeshStandardMaterial();
    setWaterDeathEnvironment({ scene, waterY: -2.0, waterMat });
    expect(waterMat.userData.waterRipplePatched).toBe(true);
    expect(waterMat.userData.waterRippleUniforms).toBeTruthy();

    // * Clear and re-register the same material: uRippleTime must keep advancing.
    setWaterDeathEnvironment(null);
    setWaterDeathEnvironment({ scene, waterY: -2.0, waterMat });
    const now = performance.now() + 5000;
    updateWaterDeathFx([], now, 0.016);
    expect(waterMat.userData.waterRippleUniforms.uRippleTime.value).toBeCloseTo(now * 0.001, 2);
  });

  it("ignores non-finite coordinates in spawnWaterDeathBurst", () => {
    spawnWaterDeathBurst(Number.NaN, 0, 0xff2bd6);
    expect(scene.getObjectByName("waterDeathGeyser")).toBeUndefined();
  });

  it("caps hollow flared water crown height <= 1.9 m with open center void and NormalBlending spray fans", () => {
    const now0 = performance.now();
    spawnWaterDeathBurst(3, -5, 0x00e5ff);
    // Advance to peak crown rise (~220 ms).
    updateWaterDeathFx([], now0 + 220, 0.016);

    const crown = /** @type {THREE.Mesh} */ (scene.getObjectByName("waterDeathGeyser"));
    expect(crown).toBeInstanceOf(THREE.Mesh);
    // Hollow crown height stays <= 1.9 m so falling camera sees cart breakup above splash.
    crown.geometry.computeBoundingBox();
    expect((crown.geometry.boundingBox.max.y + .10) * crown.scale.y).toBeLessThanOrEqual(1.9);
    // Open center void: inner base vertex radius >= 0.8 m.
    const pos = crown.geometry.getAttribute("position");
    let minR = Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (r < minR) minR = r;
    }
    expect(minR * crown.scale.x).toBeGreaterThanOrEqual(0.8);

    // Only the six directional fans face the camera. Foam lies flat on the water.
    let spriteCount = 0;
    scene.traverse((obj) => {
      if (obj instanceof THREE.Sprite) {
        spriteCount += 1;
        expect(obj.material.blending).toBe(THREE.NormalBlending);
      }
    });
    expect(spriteCount).toBe(6);
  });

  it("pools up to 6 reusable secondary re-entry splashes and disposes cleanly", () => {
    const now0 = performance.now();
    for (let i = 0; i < 8; i += 1) {
      expect(spawnSecondarySplash({ x: i * 1.5, z: -2 }, 0.9, 0xff2bd6)).toBe(true);
    }
    const poolGroup = scene.getObjectByName("waterSecondarySplashPool");
    const poolDrops = /** @type {THREE.InstancedMesh} */ (scene.getObjectByName("waterSecondarySplashDrops"));
    expect(poolGroup).toBeInstanceOf(THREE.Group);
    expect(poolDrops).toBeInstanceOf(THREE.InstancedMesh);
    expect(poolDrops.count).toBe(36); // 6 pooled slots * 6 droplets

    // Step through secondary splash lifecycle and verify finite matrices.
    updateWaterDeathFx([], now0 + 180, 0.016);
    expect(poolDrops.visible).toBe(true);
    const m = new THREE.Matrix4();
    for (let i = 0; i < poolDrops.count; i += 1) {
      poolDrops.getMatrixAt(i, m);
      for (const el of m.elements) expect(Number.isFinite(el)).toBe(true);
    }

    // Low quality disables secondary splashes cleanly.
    setQualityTier("low");
    expect(spawnSecondarySplash({ x: 0, z: 0 }, 1)).toBe(false);

    // Teardown disposes pool cleanly.
    setWaterDeathEnvironment(null);
    expect(scene.getObjectByName("waterSecondarySplashPool")).toBeUndefined();
  });

  it("suppresses additive flash/bloom discs when impactFlashesEnabled is false", () => {
    const prevFlashes = settingsStore.getState().impactFlashesEnabled;
    settingsStore.setState({ impactFlashesEnabled: false });
    try {
      const now0 = performance.now();
      spawnWaterDeathBurst(1, 2, 0xff2bd6);
      updateWaterDeathFx([], now0 + 60, 0.016);
      // Crown & spray arcs still render, but bloom/residual additive plane discs stay hidden.
      expect(scene.getObjectByName("waterDeathGeyser")).toBeInstanceOf(THREE.Mesh);
      let visibleAdditiveDiscs = 0;
      scene.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh
          && obj.visible
          && obj.material instanceof THREE.MeshBasicMaterial
          && obj.material.blending === THREE.AdditiveBlending
          && obj.material.map !== null
        ) {
          // Shock rings are softened (opacity <= 0.25), bloom/residual are hidden (opacity === 0).
          if (obj.material.opacity > 0.3) visibleAdditiveDiscs += 1;
        }
      });
      expect(visibleAdditiveDiscs).toBe(0);
    } finally {
      settingsStore.setState({ impactFlashesEnabled: prevFlashes });
    }
  });

  it("never starves primary depth burst or entry splash at active slot MAX_ACTIVE_EFFECTS - 1", () => {
    let now = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    const countGeysers = () => {
      let n = 0;
      scene.traverse((obj) => {
        if (obj.name === "waterDeathGeyser") n += 1;
      });
      return n;
    };
    const fillToFifteen = () => {
      // One burst (1400 ms) + its ripple overlay (2000 ms); expire the burst at +1500 ms leaving 1 active slot.
      spawnWaterDeathBurst(0, 0, 0xff2bd6);
      now += 1500;
      updateWaterDeathFx([], now, 0.016);
      expect(countGeysers()).toBe(0);
      // 7 bursts × 2 effects (primary + ripple) = 14 more -> 15 active effects total (MAX_ACTIVE_EFFECTS - 1).
      for (let i = 0; i < 7; i += 1) {
        spawnWaterDeathBurst(i + 1, 0, 0x00e5ff);
      }
      expect(countGeysers()).toBe(7);
    };
    try {
      fillToFifteen();
      // Slot 15 must go to the primary depth burst, not the ripple overlay.
      spawnWaterDeathBurst(20, 0, 0xffe600);
      expect(countGeysers()).toBe(8);
      // Slot 16 is capped.
      spawnWaterDeathBurst(25, 0, 0xffe600);
      expect(countGeysers()).toBe(8);

      // Repeat for an entry splash crossing waterY at slot 15.
      setWaterDeathEnvironment(null);
      setWaterDeathEnvironment({ scene, waterY: -2.0 });
      fillToFifteen();
      const visualOffset = CONFIG.cart.visualOffset;
      const cartMesh = new THREE.Group();
      cartMesh.position.set(6, -1.5 + visualOffset, -4);
      const cart = { mesh: cartMesh };
      updateWaterDeathFx([cart], now, 0.016);
      cartMesh.position.y = -2.2 + visualOffset;
      now += 16;
      updateWaterDeathFx([cart], now, 0.016);
      expect(scene.getObjectByName("waterSplashCrown")).toBeInstanceOf(THREE.Mesh);
    } finally {
      clock.mockRestore();
    }
  });

  it("resets recycled secondary splash opacities and places ring at waterY + 0.065", () => {
    let now = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      for (let i = 0; i < 6; i += 1) {
        expect(spawnSecondarySplash({ x: i * 2, z: 0 }, 1.0, 0x00e5ff)).toBe(true);
      }
      now += 150;
      updateWaterDeathFx([], now, 0.016);

      const poolGroup = scene.getObjectByName("waterSecondarySplashPool");
      expect(poolGroup).toBeInstanceOf(THREE.Group);
      // Verify all 6 slots became visibly opaque before recycling.
      const opaqueRings = poolGroup.children.filter(
        (obj) => obj instanceof THREE.Mesh && !(obj instanceof THREE.InstancedMesh) && obj.material.opacity > 0,
      );
      const opaquePlumes = poolGroup.children.filter(
        (obj) => obj instanceof THREE.Sprite && obj.material.opacity > 0,
      );
      expect(opaqueRings).toHaveLength(6);
      expect(opaquePlumes).toHaveLength(6);

      // Recycle the oldest slot without stepping yet; opacity must start cleanly at 0 and ring y at waterY + 0.065.
      now += 10;
      expect(spawnSecondarySplash({ x: 42, z: -13 }, 1.0, 0xff2bd6)).toBe(true);
      const recycledRing = poolGroup.children.find(
        (obj) => obj instanceof THREE.Mesh && !(obj instanceof THREE.InstancedMesh)
          && obj.position.x === 42 && obj.position.z === -13,
      );
      const recycledPlume = poolGroup.children.find(
        (obj) => obj instanceof THREE.Sprite && obj.position.x === 42 && obj.position.z === -13,
      );
      expect(recycledRing).toBeInstanceOf(THREE.Mesh);
      expect(recycledPlume).toBeInstanceOf(THREE.Sprite);
      expect(recycledRing.position.y).toBeCloseTo(-2.0 + 0.065, 5);
      expect(recycledRing.material.opacity).toBe(0);
      expect(recycledPlume.material.opacity).toBe(0);
    } finally {
      clock.mockRestore();
    }
  });

  it("guards followSurface m[9], zero-speed droplets, and non-finite neon residual tint", () => {
    setWaterDeathEnvironment({
      scene,
      waterY: -6.0,
      surfaceLift: (x, z) => 0.45 + 0.05 * x - 0.03 * z,
    });
    const now0 = performance.now();
    spawnWaterDeathBurst(1, 2, Number.NaN);

    const geyser = scene.getObjectByName("waterDeathGeyser");
    expect(geyser).toBeInstanceOf(THREE.Mesh);
    const burstGroup = geyser.parent;

    // Force m[9] === 0 across every draped PlaneGeometry sheet in the burst group.
    burstGroup.scale.y = 0;
    updateWaterDeathFx([], now0 + 120, 0.016);
    burstGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.PlaneGeometry) {
        expectFiniteGeometry(obj.geometry, "followSurfaceZeroScale");
      }
    });

    // Residual heat disc must use the sanitized fallback color (0xff9040) when neonHex is non-finite.
    const residualMesh = burstGroup.children.find(
      (obj) => obj instanceof THREE.Mesh
        && obj.geometry instanceof THREE.PlaneGeometry
        && obj.position.y === 0.01
        && obj.material instanceof THREE.MeshBasicMaterial
        && obj.material.blending === THREE.AdditiveBlending,
    );
    expect(residualMesh).toBeInstanceOf(THREE.Mesh);
    const expectedFallback = new THREE.Color(0xff9040);
    expect(residualMesh.material.color.r).toBeCloseTo(expectedFallback.r, 5);
    expect(residualMesh.material.color.g).toBeCloseTo(expectedFallback.g, 5);
    expect(residualMesh.material.color.b).toBeCloseTo(expectedFallback.b, 5);

    // Zero-speed droplet and near-zero m[9] guards stay present in source.
    expect(waterSrc).toContain("if (Math.abs(m[9]) < 1e-6) return;");
    expect(waterSrc).toContain("if (speed > 1e-5) _arcQuat.setFromUnitVectors(_upAxis, _arcDir.divideScalar(speed));");
    expect(waterSrc).toContain("else _arcQuat.identity();");
  });
});
