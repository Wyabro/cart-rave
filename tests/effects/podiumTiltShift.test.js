// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  beginCinematicPodium,
  CameraMode,
  endCinematicCountdown,
  initCameraFollow,
  PODIUM_WINNER_CAM_MS,
} from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";
import { createPodiumLightingKit } from "../../src/effects/podiumLighting.js";
import { getPodiumOptions, parsePodiumOptions, setPodiumOptionsOverride } from "../../src/effects/podiumOptions.js";
import {
  clearPodiumTiltShift,
  computePodiumFocusBand,
  getPodiumTiltShiftState,
  PodiumTiltShiftPass,
  syncPodiumTiltShift,
  updatePodiumTiltShift,
} from "../../src/effects/podiumTiltShift.js";
import { createVictoryPodium } from "../../src/effects/victoryPodium.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";
import { createComposer } from "../../src/scene.js";

vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn(() => 1), stopSfx: vi.fn() }));
vi.mock("../../src/sfxSynth.js", () => ({ playPodiumCannon: vi.fn(), playPodiumNote: vi.fn() }));
vi.mock("../../src/orchestration/cartIdentity.js", () => ({ displayCssColorForSlot: () => "#22e6ff" }));
vi.mock("three/examples/jsm/tsl/display/BloomNode.js", { spy: true });

const initialSettings = settingsStore.getState();

function mockCanvasContext() {
  const gradient = { addColorStop() {} };
  let lastImageData = null;
  const ctx = new Proxy({
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData: (w, h) => {
      lastImageData = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
      return lastImageData;
    },
    putImageData: (img) => { lastImageData = img; },
    measureText: (value) => ({ width: value.length * 40 }),
    fillText: () => {},
  }, { get: (obj, prop) => obj[prop] ?? (() => {}) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  return () => lastImageData;
}

describe("podiumOptions", () => {
  afterEach(() => setPodiumOptionsOverride(null));

  it("defaults to broad upward wash and optical tilt-shift, with independent query toggles", () => {
    expect(parsePodiumOptions("")).toEqual({ lighting: "wash", tiltShift: true });
    expect(parsePodiumOptions("?podiumLighting=legacy&podiumTiltShift=0")).toEqual({
      lighting: "legacy",
      tiltShift: false,
    });
    expect(parsePodiumOptions("?podiumLighting=wash&podiumTiltShift=0")).toEqual({
      lighting: "wash",
      tiltShift: false,
    });
    expect(parsePodiumOptions("?podiumLighting=legacy&podiumTiltShift=1")).toEqual({
      lighting: "legacy",
      tiltShift: true,
    });
    setPodiumOptionsOverride({ lighting: "legacy" });
    expect(getPodiumOptions()).toEqual({ lighting: "legacy", tiltShift: true });
  });
});

describe("podiumLighting broad upward wash", () => {
  afterEach(() => vi.restoreAllMocks());

  it("feathers wash alpha to zero at all four texture edges and keeps beams parallel", () => {
    const images = [];
    const gradient = { addColorStop() {} };
    const ctx = new Proxy({
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img) => images.push(img),
    }, { get: (obj, prop) => obj[prop] ?? (() => {}) });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);

    const owned = new Set();
    const surface = (color, opts = {}) => {
      const m = new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });
      owned.add(m);
      return m;
    };
    const kit = createPodiumLightingKit("wash", owned, surface);
    // First image is primary broad wash (128x192).
    const wash = images[0];
    expect(wash.width).toBe(128);
    expect(wash.height).toBe(192);
    const alphaAt = (x, y) => wash.data[(y * wash.width + x) * 4 + 3];
    // Edges (left, right, top, bottom) feather smoothly to near-zero — no hard polygon border.
    expect(alphaAt(0, 96)).toBe(0);
    expect(alphaAt(127, 96)).toBe(0);
    expect(alphaAt(64, 0)).toBe(0);
    expect(alphaAt(64, 191)).toBeLessThanOrEqual(2);
    // Mid-height center behind the cart has clear luminous wash fading upward.
    const lowMid = alphaAt(64, 140);
    const highMid = alphaAt(64, 60);
    expect(lowMid).toBeGreaterThan(60);
    expect(lowMid).toBeGreaterThan(highMid);
    expect(highMid).toBeGreaterThan(0);

    const columns = [0, 1, 2, 3].map(() => new THREE.Group());
    const rigs = columns.map((col, i) => kit.attach(col, "#ff2bd6", i === 0, i));
    rigs.forEach(r => r.update(2.4, false, 1));
    // All four platforms lean identically (strictly parallel common upward direction).
    const angles = rigs.map(r => r.pivot.rotation.z);
    for (const a of angles) expect(a).toBeCloseTo(angles[0], 6);
    expect(Math.abs(angles[0])).toBeGreaterThan(0.005);
    expect(Math.abs(angles[0])).toBeLessThanOrEqual(0.05);

    // Reduced motion resets lean and holds constant across timestamps.
    rigs.forEach(r => r.update(2.4, true, 1));
    const snap = rigs.map(r => [r.pivot.rotation.z, r.primary.material.opacity, r.veil.position.x, r.veil.position.y]);
    rigs.forEach(r => r.update(5.8, true, 1));
    expect(rigs.map(r => [r.pivot.rotation.z, r.primary.material.opacity, r.veil.position.x, r.veil.position.y]))
      .toEqual(snap);
    for (const r of rigs) expect(r.pivot.rotation.z).toBe(0);

    for (const res of owned) res.dispose();
  });
});

describe("podiumTiltShift optical focus band and pass lifecycle", () => {
  let scene, camera, carts, slots, scores;

  beforeEach(() => {
    settingsStore.setState({ steadyCamera: false, impactFlashesEnabled: true, fxPassEnabled: true });
    mockCanvasContext();
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 400);
    initCameraFollow(camera, CONFIG.camera);
    beginCinematicPodium(camera, new THREE.Vector3());
    slots = ["One", "Two", "Three", "Four"].map(name => ({ name }));
    scores = [4, 12, 9, 7];
    carts = slots.map(() => {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
      scene.add(mesh);
      return { mesh };
    });
  });

  afterEach(() => {
    clearPodiumTiltShift();
    setSessionQualityTier(null);
    setPodiumOptionsOverride(null);
    settingsStore.setState(initialSettings);
    vi.restoreAllMocks();
  });

  it.each(["rooftop", "backrooms", "classicRecord", "zanzibar", "slickrockDivide", "lastCheckout"])(
    "keeps every cart, stand, and front placard strictly inside the sharp focus band on %s",
    (arena) => {
      const podium = createVictoryPodium(scene, camera, arena, 1, 0);
      try {
        for (const [aspect, elapsed, skipped] of [
          [16 / 9, 1500, false],
          [16 / 9, PODIUM_WINNER_CAM_MS, false],
          [720 / 900, PODIUM_WINNER_CAM_MS, false],
          [9 / 16, 1200, true],
        ]) {
          camera.aspect = aspect;
          camera.updateProjectionMatrix();
          podium.update(elapsed, skipped, carts, slots, scores);
          const state = getPodiumTiltShiftState(camera);
          expect(state).not.toBeNull();
          expect(state.focusNear).toBeGreaterThan(camera.near);
          expect(state.focusFar).toBeGreaterThan(state.focusNear);
          expect(state.nearFeather).toBeGreaterThan(0);
          expect(state.farFeather).toBeGreaterThan(0);

          const stage = scene.getObjectByName("victoryPodium");
          camera.updateMatrixWorld();
          stage.updateMatrixWorld(true);
          const v = new THREE.Vector3();
          for (const column of stage.children) {
            // Check cart center, deck top, and front placard center.
            for (const localPt of [[0, 1.217, 0], [0, 0, 1.526], [-1.5, 0, -1.3], [1.5, 2.2, 1.3]]) {
              v.set(localPt[0], localPt[1], localPt[2]);
              column.localToWorld(v).applyMatrix4(camera.matrixWorldInverse);
              const viewZ = -v.z;
              expect(viewZ).toBeGreaterThanOrEqual(state.focusNear);
              expect(viewZ).toBeLessThanOrEqual(state.focusFar);
            }
          }
        }
      } finally {
        podium.dispose();
      }
      // Disposing podium restores sharp rendering immediately (skip/retry/menu/arena swap).
      expect(getPodiumTiltShiftState(camera)).toBeNull();
    },
  );

  it("refuses to apply tilt-shift outside live podium camera mode or when Post-FX is disabled", () => {
    const podium = createVictoryPodium(scene, camera, "rooftop", 1, 0);
    podium.update(2000, false, carts, slots, scores);
    expect(getPodiumTiltShiftState(camera)).not.toBeNull();

    // Switching camera out of podium (menu return / retry / arena swap) immediately disables tilt-shift.
    endCinematicCountdown(camera);
    expect(camera.userData.cameraMode).toBe(CameraMode.FOLLOW);
    expect(getPodiumTiltShiftState(camera)).toBeNull();

    // Restore podium mode, then toggle Post-FX off.
    beginCinematicPodium(camera, new THREE.Vector3());
    podium.update(2200, false, carts, slots, scores);
    expect(getPodiumTiltShiftState(camera)).not.toBeNull();
    settingsStore.setState({ fxPassEnabled: false });
    expect(getPodiumTiltShiftState(camera)).toBeNull();

    podium.dispose();
  });

  it("gates the live WebGPU podium uniforms on the effective quality tier", async () => {
    const { createPodiumTiltShiftUniforms, syncPodiumTiltShiftUniforms } = await import("../../src/effects/podiumTiltShiftTsl.js");
    const uniforms = createPodiumTiltShiftUniforms();
    const podium = createVictoryPodium(scene, camera, "rooftop", 1, 0);
    try {
      podium.update(2200, false, carts, slots, scores);
      for (const tier of ["ultra", "high", "high-lite", "medium", "low", "ultra"]) {
        setSessionQualityTier(tier, { automatic: true });
        syncPodiumTiltShiftUniforms(uniforms, camera, {});
        const active = tier === "high" || tier === "ultra";
        expect(uniforms.active.value, tier).toBe(Number(active));
        expect(uniforms.strength.value > 0, tier).toBe(active);
      }
    } finally {
      podium.dispose();
    }
  });

  it("feeds linear tilt-shift into both bloom modes before display effects", async () => {
    const tilt = await import("../../src/effects/podiumTiltShiftTsl.js");
    const focus = vi.spyOn(tilt, "applyPodiumTiltShiftTsl");
    const { bloom } = await import("three/examples/jsm/tsl/display/BloomNode.js");
    const { createWebGpuPipeline } = await import("../../src/webgpu/webgpuBackend.js");
    const renderer = { toneMapping: THREE.AgXToneMapping, outputColorSpace: THREE.SRGBColorSpace };
    const { composer, bloomPass } = createWebGpuPipeline(renderer, scene, camera, {
      width: 320, height: 180, pixelRatio: 1, hdrBloom: true, temporalAA: true,
      bloomCfg: { strength: .25, radius: .5, threshold: 1 }, bloomEnabled: true, bloomStrengthMul: 1,
      arcadeCfg: { aberration: .1, scanlineDensity: 1, vignette: 0 }, arcadeEnabled: true,
    });
    try {
      expect(focus).toHaveBeenCalledOnce();
      expect(bloom.mock.lastCall[0]).toBe(focus.mock.results[0].value);
      bloomPass.selectMode("display");
      expect(bloom.mock.lastCall[0].isRenderOutputNode).toBe(true);
      expect(bloom.mock.lastCall[0].colorNode).toBe(focus.mock.results[1].value);
    } finally {
      composer.dispose();
    }
  });

  it("uses the actual scene render target after a conditional swap, including MSAA", () => {
    setSessionQualityTier("high");
    const renderer = {
      getPixelRatio: () => 1, getSize: v => v.set(320, 180),
      setRenderTarget: vi.fn(), clear() {}, render() {}, getClearColor() {}, setClearColor() {}, getClearAlpha() { return 1; },
    };
    const { composer } = createComposer(renderer, scene, camera);
    const podium = createVictoryPodium(scene, camera, "rooftop", 1, 0);
    try {
      podium.update(2200, false, carts, slots, scores);
      const pass = composer.passes.find(p => p instanceof PodiumTiltShiftPass);
      const scenePass = composer.passes[0];
      const drawn = composer.readBuffer;
      const other = composer.writeBuffer;
      drawn.samples = 4;
      scenePass.render(renderer, other, drawn);
      composer.swapBuffers();
      // A pass swapped, then reset its flag. Its current state cannot identify scene depth.
      for (const p of composer.passes.slice(1, composer.passes.indexOf(pass))) p.needsSwap = false;
      pass.render(renderer, composer.writeBuffer, composer.readBuffer);
      expect(pass.uniforms.tDepth.value).toBe(drawn.depthTexture);
      expect(pass.needsSwap).toBe(true);
      expect(pass.fallbackTarget).toBeNull();
      scenePass.enabled = false;
      pass.render(renderer, other, drawn);
      expect(pass.needsSwap).toBe(false);
    } finally {
      podium.dispose();
      composer.passes.forEach(p => p.dispose());
      composer.dispose();
    }
  });

  it("runs as a zero-work no-op when inactive, avoids non-MSAA feedback loops, and disposes cleanly", () => {
    const rt1 = new THREE.WebGLRenderTarget(320, 180);
    const rt2 = new THREE.WebGLRenderTarget(320, 180);
    // Simulate scene depth retained by HighAO / ArenaLightingPass on High.
    rt1.depthTexture = new THREE.DepthTexture(320, 180);
    rt2.depthTexture = new THREE.DepthTexture(320, 180);
    const renderPass = { enabled: true, needsSwap: false, camera, sceneDepthTarget: rt2 };
    const aoPass = { enabled: true, needsSwap: true, ao: {} };
    const bloomPass = { enabled: true, needsSwap: false };
    const composer = {
      renderTarget1: rt1,
      renderTarget2: rt2,
      passes: [renderPass, aoPass, bloomPass],
      insertPass(p, idx) { this.passes.splice(idx, 0, p); },
      removePass(p) {
        const i = this.passes.indexOf(p);
        if (i >= 0) this.passes.splice(i, 1);
      },
    };

    syncPodiumTiltShift(composer, "high", true);
    const pass = composer.passes.find(p => p instanceof PodiumTiltShiftPass);
    expect(pass).toBeDefined();
    // Inserted after AO and before Bloom.
    expect(composer.passes.indexOf(pass)).toBe(2);
    expect(pass.warmupMaterials()).toHaveLength(2);

    const targetsBound = [];
    const renderer = {
      autoClear: true,
      setRenderTarget: vi.fn((t) => targetsBound.push(t)),
    };
    const quadRender = vi.spyOn(pass.quad, "render").mockImplementation(() => {});

    // 1. Idle (gameplay/menu): instant no-op, zero draw calls.
    pass.render(renderer, rt2, rt1);
    expect(pass.needsSwap).toBe(false);
    expect(quadRender).not.toHaveBeenCalled();

    // 2. Active with odd swaps (aoPass swapped -> depth is on writeBuffer) & non-MSAA:
    //    must route through fallbackTarget instead of writing to rt2 while sampling rt2.depthTexture.
    const podium = createVictoryPodium(scene, camera, "rooftop", 1, 0);
    podium.update(2200, false, carts, slots, scores);
    pass.render(renderer, rt2, rt1);
    expect(quadRender).toHaveBeenCalledTimes(2);
    expect(pass.fallbackTarget).not.toBeNull();
    expect(targetsBound).toEqual([pass.fallbackTarget, rt1]);
    expect(pass.needsSwap).toBe(false);

    // 3. Active with even swaps (depth on readBuffer): single direct pass to writeBuffer, needsSwap = true.
    quadRender.mockClear();
    targetsBound.length = 0;
    aoPass.enabled = false;
    renderPass.sceneDepthTarget = rt1;
    pass.render(renderer, rt2, rt1);
    expect(quadRender).toHaveBeenCalledTimes(1);
    expect(targetsBound).toEqual([rt2]);
    expect(pass.needsSwap).toBe(true);

    // 4. Disposal frees fallbackTarget and pass materials without taking ownership of shared depth textures.
    const fbDispose = vi.spyOn(pass.fallbackTarget, "dispose");
    syncPodiumTiltShift(composer, "low", false);
    expect(fbDispose).toHaveBeenCalledOnce();
    expect(composer.passes.includes(pass)).toBe(false);

    podium.dispose();
    rt1.depthTexture.dispose();
    rt2.depthTexture.dispose();
    rt1.dispose();
    rt2.dispose();
  });

  it("handles degenerate focus-band inputs safely", () => {
    expect(computePodiumFocusBand(null, null, null)).toBeNull();
    updatePodiumTiltShift(camera, null, [], { enabled: true });
    expect(getPodiumTiltShiftState(camera)).toBeNull();
  });

  it("never passes inverted edge0 > edge1 to smoothstep in GLSL or TSL tilt-shift shaders (R1)", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const glslPass = new PodiumTiltShiftPass({ passes: [] }, camera);
    try {
      const frag = glslPass.material.fragmentShader;
      expect(frag).not.toMatch(/smoothstep\(\s*uFocus\.x\s*,\s*uFocus\.x\s*-\s*uFocus\.z/);
      expect(frag).toMatch(/1\.0\s*-\s*smoothstep\(\s*uFocus\.x\s*-\s*uFocus\.z\s*,\s*uFocus\.x\s*,\s*viewZ\s*\)/);
    } finally {
      glslPass.dispose();
    }
    const tslSrc = readFileSync(resolve("src/effects/podiumTiltShiftTsl.js"), "utf8");
    expect(tslSrc).not.toMatch(/smoothstep\(\s*uTilt\.focus\.x\s*,\s*uTilt\.focus\.x\.sub\(/);
    expect(tslSrc).toMatch(/float\(1\.0\)\.sub\(\s*smoothstep\(\s*uTilt\.focus\.x\.sub\(\s*uTilt\.focus\.z\s*\)\s*,\s*uTilt\.focus\.x\s*,\s*viewZ\s*\)\s*\)/);
  });
});
