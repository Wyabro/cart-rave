// @vitest-environment happy-dom
// levelWarmupSafety.test.js — Regression guards for GFX-LOAD warm-up safety in levelOrchestration.js:
// 1. Parallel probe compile rejection still recaptures the PMREM environment when current.
// 2. Stale warm-ups (returnToMenu / level swap mid-await) abort before rendering over the live menu.
// 3. Setup errors inside prepare* still run finally cleanup on previously prepared props.
// 4. WebGPU parallel warm-up skips redundant flyover WebGLRenderTarget churn.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as THREE from "three";

const mockCaptureArenaEnvironment = vi.fn();
const mockPrepareKoExperiment = vi.fn(async () => null);
const mockPrepareArenaPulse = vi.fn(async () => null);
const mockPrepareContactFx = vi.fn(async () => null);
const mockPrepareSparks = vi.fn(() => null);
const mockPrepareSurfaceFx = vi.fn(() => null);
const mockPrepareCinematicImpacts = vi.fn(() => null);
const mockSetPoolMeshesVisible = vi.fn();

let mockCurrentLevelId = "classicRecord";
let bypass = false;

vi.mock("../../src/graphics/arenaEnvironment.js", () => ({
  captureArenaEnvironment: (...args) => mockCaptureArenaEnvironment(...args),
  syncArenaCapture: vi.fn(),
  releaseArenaEnvironment: vi.fn(),
}));
vi.mock("../../src/scene.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    applyComposerQualityTier: vi.fn(),
    applySceneTextureAnisotropy: vi.fn(),
    setupSceneEnvironment: vi.fn(),
    refreshSceneEnvironmentMaterials: vi.fn(),
    setSceneFog: vi.fn(),
    setBloomPipeline: vi.fn(),
    isComposerBypassActive: () => bypass,
    setComposerBypassActive: vi.fn(),
    applyRendererColorGrading: vi.fn(),
    applyArcadeColorGrade: vi.fn(),
  };
});
vi.mock("../../src/levels/levelManager.js", () => ({
  getCurrentLevelId: () => mockCurrentLevelId,
  setLevelSwapping: vi.fn(),
  swapLoadedLevel: vi.fn(),
}));
vi.mock("../../src/effects/koHitmarkerFx.js", () => ({
  installKoHitmarkerProgramWarmup: vi.fn(),
  prepareKoExperiment: (...args) => mockPrepareKoExperiment(...args),
}));
vi.mock("../../src/effects/koPulse.js", () => ({
  prepareArenaPulse: (...args) => mockPrepareArenaPulse(...args),
}));
vi.mock("../../src/effects/contactFx.js", () => ({
  prepareContactFx: (...args) => mockPrepareContactFx(...args),
}));
vi.mock("../../src/effects/heavyRamSparks.js", () => ({
  prepareSparks: (...args) => mockPrepareSparks(...args),
}));
vi.mock("../../src/effects/surfaceFx.js", () => ({
  prepareSurfaceFx: (...args) => mockPrepareSurfaceFx(...args),
}));
vi.mock("../../src/effects/cinematicImpacts.js", () => ({
  prepareCinematicImpacts: (...args) => mockPrepareCinematicImpacts(...args),
}));
vi.mock("../../src/effects/groceryPool.js", () => ({
  setPoolMeshesVisibleForWarmup: (...args) => mockSetPoolMeshesVisible(...args),
  prepareSpareBay: vi.fn(() => null),
}));
vi.mock("../../src/effects/cameraView.js", () => ({
  prepareCartSilhouettes: vi.fn(() => null),
}));
vi.mock("../../src/effects/ramBoostStreaks.js", () => ({
  prepareReflectedStreaks: vi.fn(() => null),
}));
vi.mock("../../src/cartShatter.js", () => ({
  installShatterProgramWarmup: vi.fn(),
}));
vi.mock("../../src/carts/cartRaveGltf.js", () => ({
  installCartProgramWarmup: vi.fn(),
}));
vi.mock("../../src/effects/waterDeathFx.js", () => ({
  installWaterFxProgramWarmup: vi.fn(),
}));
vi.mock("../../src/effects/replayStage.js", () => ({
  installReplayProgramWarmup: vi.fn(),
}));
vi.mock("../../src/effects.js", () => ({
  installRamStreakProgramWarmup: vi.fn(),
  setRaveExtrasVisible: vi.fn(),
  applyRaveExtrasQuality: vi.fn(),
}));
vi.mock("../../src/effects/ambientParticles.js", () => ({
  withDebrisWarmup: (_s, _c, render) => render(),
  setDebrisArena: vi.fn(),
}));
vi.mock("../../src/audioManager.js", () => ({
  prefetchSfxByPrefixAsync: vi.fn(async () => {}),
  prefetchGameMusicAsync: vi.fn(async () => {}),
  prefetchAmbienceAsync: vi.fn(async () => {}),
  prefetchSfxKeysAsync: vi.fn(async () => {}),
}));
vi.mock("../../src/ambience/arenaAmbience.js", () => ({
  ambienceKeysForArena: () => [],
}));
vi.mock("../../src/camera.js", () => ({
  getCinematicCountdownWarmupPose: () => ({
    position: new THREE.Vector3(0, 20, 20),
    lookAt: new THREE.Vector3(0, 0, 0),
  }),
}));

import { setComposerBypassActive } from "../../src/scene.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";
import { createLevelOrchestration } from "../../src/orchestration/levelOrchestration.js";
import { prepareCartSilhouettes } from "../../src/effects/cameraView.js";
import { setContactShadowHazards, wheelSurfaceY } from "../../src/contactShadows.js";
import * as levels from "../../src/levels/index.js";
import * as loading from "../../src/ui/loadingScreen.js";
import { initMenuAttract, setMenuAttractCovered, startMenuAttract, stopMenuAttract } from "../../src/ui/menuAttract.js";

function makeOrchestration({ menuVisible = false, compilePipelines } = {}) {
  let isMenuVisible = menuVisible;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 200);
  const compileAsync = vi.fn(async () => scene);
  const renderer = {
    getRenderTarget: vi.fn(() => null),
    setRenderTarget: vi.fn(),
    compileAsync,
    render: vi.fn(),
  };
  const composerRender = vi.fn();
  const composer = {
    isWebGpuPipeline: true,
    render: composerRender,
    compilePipelines: compilePipelines ?? vi.fn(async (draws) => {
      for (const draw of draws) draw();
    }),
  };
  const api = createLevelOrchestration(/** @type {any} */ ({
    scene,
    camera,
    renderer,
    composer,
    bloomPass: null,
    arcadePass: null,
    fxaaPass: null,
    outputPass: null,
    canvas: {},
    getBloomEnabled: () => true,
    getFxPassEnabled: () => true,
    getMenuVisible: () => isMenuVisible,
    getAllCartsRef: () => [],
    prepareLevelMusic: vi.fn(),
    resolveCinematicCountdownOverrides: () => ({}),
  }));
  return {
    api,
    scene,
    renderer,
    composer,
    compileAsync,
    composerRender,
    setMenuVisible: (v) => { isMenuVisible = v; },
  };
}

describe("GFX-LOAD levelOrchestration warm-up safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentLevelId = "classicRecord";
    bypass = false;
    mockPrepareKoExperiment.mockResolvedValue(null);
    mockPrepareArenaPulse.mockResolvedValue(null);
    mockPrepareContactFx.mockResolvedValue(null);
    mockPrepareSparks.mockReturnValue(null);
    mockPrepareSurfaceFx.mockReturnValue(null);
    mockPrepareCinematicImpacts.mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("forgets the disposed shadow surface before yielding even if the next build fails", async () => {
    const { api } = makeOrchestration();
    const floors = [];
    vi.spyOn(loading, "yieldForPaint").mockImplementationOnce(async () => {
      floors.push(wheelSurfaceY(12, 0));
    });
    vi.spyOn(levels, "loadLevel").mockImplementationOnce(async () => {
      floors.push(wheelSurfaceY(12, 0));
      throw new Error("arena build failed");
    });
    const ringFloor = wheelSurfaceY(12, 0);
    setContactShadowHazards({ isOnSurface: () => true, sampleFloorY: () => 33 });
    try {
      expect(wheelSurfaceY(12, 0)).toBe(33);
      await expect(api.commitLevelLoad("classicRecord", {})).rejects.toThrow("arena build failed");
      expect(floors).toEqual([ringFloor, ringFloor]);
      expect(wheelSurfaceY(12, 0)).toBe(ringFloor);
    } finally {
      setContactShadowHazards(null);
    }
  });

  it.each(["classicStageGear", "classicStageGearFallback"])("warms off-camera %s only during the hidden Ultra draws", async name => {
    const { api, scene, composerRender } = makeOrchestration();
    const stage = new THREE.Group();
    stage.name = "classicMainStageGroup";
    const gear = new THREE.Group();
    gear.name = name;
    const speaker = new THREE.Mesh();
    const other = new THREE.Mesh();
    scene.add(stage, other);
    stage.add(gear);
    gear.add(speaker);
    const draws = [];
    composerRender.mockImplementation(() => draws.push([speaker.frustumCulled, other.frustumCulled]));

    await api.warmupActiveSceneShaders({ forPlay: true });

    expect(draws).toContainEqual([false, true]);
    expect(speaker.frustumCulled).toBe(true);
  });

  it("keeps the render path on a live drop to Low and switches it at the next covered warm-up", async () => {
    const { api, compileAsync } = makeOrchestration();
    setSessionQualityTier("low");
    try {
      await api.rebuildForQualityChange({ live: true });
      expect(setComposerBypassActive).not.toHaveBeenCalled();
      expect(compileAsync).not.toHaveBeenCalled();
      await api.warmupActiveSceneShaders({ forPlay: true });
      expect(setComposerBypassActive).toHaveBeenCalledExactlyOnceWith(true);
      await api.warmupActiveSceneShaders({ forPlay: true });
      expect(setComposerBypassActive).toHaveBeenCalledTimes(1);
    } finally {
      setSessionQualityTier(null);
    }
  });

  it("warms the WebGL cart silhouettes only during play entry and removes them after the hidden draw", async () => {
    const { api, scene, composer } = makeOrchestration();
    composer.compilePipelines = undefined;
    composer.isWebGpuPipeline = false;
    const finish = vi.fn();
    vi.mocked(prepareCartSilhouettes).mockReturnValueOnce(finish);
    await api.warmupActiveSceneShaders({ forPlay: false });
    expect(prepareCartSilhouettes).not.toHaveBeenCalled();
    await api.warmupActiveSceneShaders({ forPlay: true });
    expect(prepareCartSilhouettes).toHaveBeenCalledWith(scene);
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it("warms Low directly on the canvas for the first view and the flyover", async () => {
    bypass = true;
    const { api, renderer, composer, compileAsync, composerRender } = makeOrchestration();
    composer.compilePipelines = undefined;
    composer.isWebGpuPipeline = false;
    await api.warmupActiveSceneShaders({ forPlay: true });
    expect(compileAsync).toHaveBeenCalledTimes(2);
    expect(renderer.setRenderTarget.mock.calls).toEqual([[null], [null]]);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(composerRender).not.toHaveBeenCalled();
  });

  it("finishes an in-flight world warm under Customize before the menu can draw a cold arena", async () => {
    const { api, compileAsync, composerRender } = makeOrchestration({ menuVisible: true });
    initMenuAttract({});
    startMenuAttract();
    setMenuAttractCovered(true);
    try {
      await api.warmupActiveSceneShaders({ forPlay: false });
      expect(compileAsync).toHaveBeenCalled();
      expect(mockCaptureArenaEnvironment).toHaveBeenCalled();
      expect(composerRender).toHaveBeenCalled();
    } finally {
      setMenuAttractCovered(false);
      stopMenuAttract();
    }
  });

  it("lets a Cup click cancel the first menu draw after capturing WebGL reflections", async () => {
    const { api, renderer, composer, composerRender } = makeOrchestration({ menuVisible: true });
    composer.compilePipelines = undefined;
    composer.isWebGpuPipeline = false;
    initMenuAttract({ getMenuVisible: () => false });
    startMenuAttract();
    mockCaptureArenaEnvironment.mockImplementationOnce(() => {
      requestAnimationFrame(() => stopMenuAttract());
      return true;
    });
    await api.warmupActiveSceneShaders({ forPlay: false });
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
    expect(mockCaptureArenaEnvironment).toHaveBeenCalledOnce();
    expect(composerRender).not.toHaveBeenCalled();
  });

  it("drops menu work when a cut covers the arena before or during compile", async () => {
    const { api, compileAsync, composerRender } = makeOrchestration({ menuVisible: true });
    initMenuAttract({});
    stopMenuAttract();
    await api.warmupActiveSceneShaders({ forPlay: false });
    expect(compileAsync).not.toHaveBeenCalled();
    startMenuAttract();
    compileAsync.mockImplementationOnce(async () => stopMenuAttract());
    await api.warmupActiveSceneShaders({ forPlay: false });
    expect(compileAsync).toHaveBeenCalledOnce();
    expect(mockCaptureArenaEnvironment).not.toHaveBeenCalled();
    expect(composerRender).not.toHaveBeenCalled();
  });

  it("warms offscreen and hidden opening effects, then restores their exact states", async () => {
    const { api, scene, composerRender } = makeOrchestration();
    const glow = new THREE.Mesh();
    glow.name = "cartRaveUnderglow";
    glow.visible = false;
    const sky = new THREE.Group();
    sky.name = "classicSkyStation";
    const hull = new THREE.Mesh();
    sky.add(hull);
    const steam = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
    steam.userData.warmupInstance = true;
    steam.count = 0;
    scene.add(glow, sky, steam);
    const draws = [];
    composerRender.mockImplementation(() => {
      draws.push([glow.visible, hull.frustumCulled, steam.count, steam.scale.x]);
    });
    await api.warmupActiveSceneShaders({ forPlay: true });
    expect(draws).toContainEqual([true, false, 1, 0]);
    expect(draws.at(-1)).toEqual([false, true, 0, 1]);
  });

  it("recaptures the PMREM probe if parallel probe pipeline compilation rejects", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    let call = 0;
    const compilePipelines = vi.fn(async (draws) => {
      for (const draw of draws) draw();
      if (++call === 1) throw new Error("probe pipeline rejected");
    });
    const { api, compileAsync } = makeOrchestration({ compilePipelines });

    await api.warmupActiveSceneShaders({ forPlay: true });

    // First call ran inside compilePipelines([captureProbe]); second ran after catch to replace blank probe.
    expect(mockCaptureArenaEnvironment).toHaveBeenCalledTimes(2);
    // WebGPU parallel path skips redundant flyover compileSceneAsync.
    expect(compileAsync).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalled();
  });

  it("aborts a stale play warm-up cleanly if returnToMenu happens mid-compile", async () => {
    let releaseProbe;
    const compilePipelines = vi.fn((draws) => {
      for (const draw of draws) draw();
      return new Promise((resolve) => { releaseProbe = resolve; });
    });
    const { api, composerRender, setMenuVisible } = makeOrchestration({
      menuVisible: false,
      compilePipelines,
    });

    const pending = api.warmupActiveSceneShaders({ forPlay: true });
    await vi.waitFor(() => expect(releaseProbe).toBeTypeOf("function"));

    // Player returns to menu while probe compile is still in flight.
    setMenuVisible(true);
    releaseProbe();
    await pending;

    // Must not recapture probe or render flyover/default poses over the live menu.
    expect(mockCaptureArenaEnvironment).toHaveBeenCalledTimes(1);
    expect(composerRender).not.toHaveBeenCalled();
  });

  it("runs finally cleanup on previously prepared warm-up props if a later prepare* rejects", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const finishPulse = vi.fn();
    const finishSparks = vi.fn();
    mockPrepareArenaPulse.mockResolvedValue(finishPulse);
    mockPrepareSparks.mockReturnValue(finishSparks);
    mockPrepareContactFx.mockRejectedValue(new Error("contact fx setup failed"));

    const { api } = makeOrchestration();
    await api.warmupActiveSceneShaders({ forPlay: true });

    expect(finishPulse).toHaveBeenCalledTimes(1);
    expect(finishSparks).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalled();
  });
});
