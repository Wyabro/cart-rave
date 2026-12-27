// @vitest-environment happy-dom
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

const {
  createRendererAsync,
  createComposer,
  setBloomPipeline,
  applySceneTextureAnisotropy,
  getActiveRendererBackend,
  getWebGpuFallbackReason,
  getWebGpuTsl,
} = await import("../../src/scene.js");

describe("M4 GFX-02 WebGPU boot shell & automatic WebGL fallback", () => {
  it.each([false, true])("keeps the Ultra probe alive across warm draws and releases it on exit (preview %s)", async preview => {
    vi.resetModules();
    const env = await import("../../src/scene.js");
    const arena = await import("../../src/graphics/arenaEnvironment.js");
    const { setSessionQualityTier } = await import("../../src/utils/qualityMode.js");
    setSessionQualityTier("ultra");
    const gpu = { _isCartClashWebGpu: true, getRenderTarget: () => null, setRenderTarget: vi.fn() };
    const targets = [];
    const fromScene = vi.fn((_scene, _sigma, _near, _far, opts) => {
      if (opts?.renderTarget) return opts.renderTarget;
      const target = { texture: new THREE.Texture(), dispose: vi.fn() };
      targets.push(target);
      return target;
    });
    await env.createRendererAsync(document.createElement("canvas"), {
      requestedBackend: "webgpu",
      loadWebGpuBackend: async () => ({
        createWebGpuRenderer: async () => gpu,
        createPmremGenerator: () => ({ fromScene, dispose: vi.fn() }),
        setArenaEnvironment: vi.fn(),
      }),
    });
    const world = new THREE.Scene();
    const room = env.setupSceneEnvironment(gpu, world);
    try {
      if (preview) env.setupSceneEnvironment(gpu, new THREE.Scene(), { preview: true }).dispose();
      expect(arena.captureArenaEnvironment(gpu, world, "classicRecord")).toBe(true);
      const capture = targets.at(-1);
      expect(arena.captureArenaEnvironment(gpu, world, "classicRecord")).toBe(true);
      expect(capture.dispose).not.toHaveBeenCalled();
      expect(world.environment).toBe(capture.texture);
      arena.releaseArenaEnvironment(world);
      expect(world.environment).toBe(room.envTexture);
      expect(capture.dispose).toHaveBeenCalledTimes(1);
    } finally {
      arena.releaseArenaEnvironment(world);
      room.dispose();
      setSessionQualityTier(null);
    }
  });

  it("parses ?renderer=webgpu and defaults to webgl in debugParams", async () => {
    vi.resetModules();
    window.history.replaceState({}, "", "/?renderer=webgpu");
    const modGpu = await import("../../src/utils/debugParams.js");
    expect(modGpu.getDebugParams().renderer).toBe("webgpu");

    vi.resetModules();
    window.history.replaceState({}, "", "/?renderer=unknown");
    const modDef = await import("../../src/utils/debugParams.js");
    expect(modDef.getDebugParams().renderer).toBe("webgl");

    window.history.replaceState({}, "", "/");
  });

  it("stays on WebGL without loading the WebGPU chunk when webgl is requested", async () => {
    const loadWebGpuBackend = vi.fn();
    const fakeWebGl = { isWebGLRenderer: true };
    const createWebGlFallback = vi.fn(() => fakeWebGl);
    const canvas = document.createElement("canvas");

    const renderer = await createRendererAsync(canvas, {
      requestedBackend: "webgl",
      loadWebGpuBackend,
      createWebGlFallback,
    });

    expect(renderer).toBe(fakeWebGl);
    expect(loadWebGpuBackend).not.toHaveBeenCalled();
    expect(createWebGlFallback).toHaveBeenCalledTimes(1);
    expect(getActiveRendererBackend()).toBe("webgl");
    expect(getWebGpuFallbackReason()).toBeNull();
  });

  it("falls back automatically to WebGL when WebGPU init fails or navigator.gpu is absent", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fakeWebGl = { isWebGLRenderer: true };
    const createWebGlFallback = vi.fn(() => fakeWebGl);
    const loadWebGpuBackend = vi.fn(async () => ({
      createWebGpuRenderer: async () => {
        throw new Error("WebGPU unavailable: navigator.gpu is not supported");
      },
      createWebGpuPipeline: vi.fn(),
    }));
    const canvas = document.createElement("canvas");

    try {
      const renderer = await createRendererAsync(canvas, {
        requestedBackend: "webgpu",
        loadWebGpuBackend,
        createWebGlFallback,
      });

      expect(renderer).toBe(fakeWebGl);
      expect(loadWebGpuBackend).toHaveBeenCalledTimes(1);
      expect(createWebGlFallback).toHaveBeenCalledTimes(1);
      expect(getActiveRendererBackend()).toBe("webgl");
      expect(getWebGpuFallbackReason()).toContain("navigator.gpu");
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("boots the real Three.js WebGPU renderer without overwriting its compile getter", async () => {
    const { WebGPURenderer } = await import("three/webgpu");
    const { createWebGpuRenderer } = await import("../../src/webgpu/webgpuBackend.js");
    // Only skip hardware initialization. Keep Three's renderer and property descriptors.
    const init = vi.spyOn(WebGPURenderer.prototype, "init").mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { gpu: {} });
    try {
      const renderer = await createWebGpuRenderer(document.createElement("canvas"), {
        pixelRatio: 1, width: 320, height: 180, clearColor: 0,
        toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1,
      });
      expect(renderer.backend.isWebGPUBackend).toBe(true);
      expect(renderer.compile).toBe(renderer.compileAsync);
      await expect(renderer.compileAsync(new THREE.Scene(), new THREE.Camera())).resolves.toBeUndefined();
    } finally {
      init.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("shades the moving Checkout jets and droplets with a transparent Ultra material", async () => {
    const { tsl } = await import("../../src/webgpu/webgpuBackend.js");
    const { checkoutJetMaterial } = await import("../../src/levels/checkoutWater.js");
    const { material } = checkoutJetMaterial(tsl);
    expect(material.positionNode).toBeTruthy();
    expect(material.opacityNode).toBeTruthy();
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    material.dispose();
  });

  it.each([false, true])("builds native animated Checkout water (basin %s)", async basin => {
    const { tsl } = await import("../../src/webgpu/webgpuBackend.js");
    const { checkoutWaterMaterial } = await import("../../src/levels/checkoutWater.js");
    const { material, time } = checkoutWaterMaterial(tsl, basin);
    expect(material.isMeshBasicNodeMaterial).toBe(true);
    expect(material.positionNode).toBeTruthy();
    expect(material.colorNode).toBeTruthy();
    expect(time.value).toBe(0);
    material.dispose();
  });

  it("uses a native node material for the Last Checkout sky on Ultra", async () => {
    const { tsl } = await import("../../src/webgpu/webgpuBackend.js");
    const sky = tsl.createCheckoutSkyTsl(new THREE.Color(0xc7e5d7), new THREE.Color(0x68bacd));
    expect(sky.isMeshBasicNodeMaterial).toBe(true);
    expect(sky.colorNode).toBeTruthy();
    expect(sky.side).toBe(THREE.BackSide);
    expect(sky.depthWrite).toBe(false);
    sky.dispose();
  });

  it("routes createComposer and setBloomPipeline through the TSL pipeline when WebGPU succeeds", async () => {
    const fakeGpuRenderer = {
      _isCartClashWebGpu: true,
      getPixelRatio: () => 1,
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      getMaxAnisotropy: () => 8,
      info: { autoReset: true },
    };
    const fakePipelineParts = {
      composer: { isWebGpuPipeline: true, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(), dispose: vi.fn(), passes: [] },
      bloomPass: { selectMode: vi.fn(), enabled: true, strength: 0.25, radius: 0.67, threshold: 0.5, userData: { bloomScale: 0.5, isWebGpu: true } },
      arcadePass: { enabled: true, uniforms: { uResolution: { value: new THREE.Vector2(1280, 720) } } },
      fxaaPass: { enabled: false, material: { uniforms: { resolution: { value: new THREE.Vector2() } } } },
      outputPass: { enabled: true, isWebGpu: true },
    };
    const createWebGpuPipeline = vi.fn(() => fakePipelineParts);
    const loadWebGpuBackend = vi.fn(async () => ({
      createWebGpuRenderer: async () => fakeGpuRenderer,
      createWebGpuPipeline,
    }));
    const createWebGlFallback = vi.fn();
    const canvas = document.createElement("canvas");

    const renderer = await createRendererAsync(canvas, {
      requestedBackend: "webgpu",
      loadWebGpuBackend,
      createWebGlFallback,
    });

    expect(renderer).toBe(fakeGpuRenderer);
    expect(createWebGlFallback).not.toHaveBeenCalled();
    expect(getActiveRendererBackend()).toBe("webgpu");
    expect(getWebGpuFallbackReason()).toBeNull();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const parts = createComposer(renderer, scene, camera);
    expect(createWebGpuPipeline).toHaveBeenCalledTimes(1);
    expect(parts.composer).toBe(fakePipelineParts.composer);

    // * Per-level bloom re-tune on WebGPU pipeline updates strength/radius/threshold without WebGL mip rebuild.
    setBloomPipeline(parts, "display", { levelId: "backrooms" });
    expect(parts.bloomPass.threshold).toBeCloseTo(0.62, 5);
    expect(parts.bloomPass.radius).toBeCloseTo(0.4, 5);

    // * applySceneTextureAnisotropy supports WebGPURenderer's top-level getMaxAnisotropy().
    const tex = new THREE.Texture();
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 1;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: tex }));
    scene.add(mesh);
    applySceneTextureAnisotropy(renderer, scene, { anisotropy: 8 });
    expect(tex.anisotropy).toBe(8);
  });

  it("exposes Cart Rave TSL builders & ReflectorNode mirror parity cleanly (M4 GFX-03)", async () => {
    const tsl = await import("../../src/webgpu/cartRaveTsl.js");

    // * Verify WebGL mode never exposes getWebGpuTsl()
    await createRendererAsync(document.createElement("canvas"), {
      requestedBackend: "webgl",
      createWebGlFallback: () => ({ isWebGLRenderer: true }),
    });
    expect(getWebGpuTsl()).toBeNull();

    // * Verify all Cart Rave & shared FX TSL material factories build NodeMaterials with uniform proxies
    const laser = tsl.createLaserBeamTsl(0xff2bd6, 0.45, 1.2);
    expect(laser.uniforms.uOpacity.value).toBeCloseTo(0.45, 5);
    laser.uniforms.uTime.value = 3.5;
    expect(laser.uniforms.uTime.value).toBeCloseTo(3.5, 5);

    const streak = tsl.createRamBoostStreakTsl(true);
    expect(streak.uniforms.uIsCore.value).toBe(1);

    const ring = tsl.createKoRingTsl(new THREE.Color(0x22e6ff));
    const core = tsl.createKoCoreFlashTsl(new THREE.Color(0xff2bd6));
    expect(ring.uniforms.uIntensity.value).toBe(1);
    expect(core.uniforms.uIntensity.value).toBe(1);

    const plasma = tsl.createPlasmaFireballTsl(new THREE.Color(0xffffff), new THREE.Color(0xff2bd6), new THREE.Color(0xff6600), 1, 0);
    const shock = tsl.createShockwaveTsl(new THREE.Color(0xffffff), new THREE.Color(0x22e6ff), 2, 1.1);
    const flare = tsl.createShaftFlareTsl(new THREE.Color(0xffffff), new THREE.Color(0xff2bd6), new THREE.Vector2(1, 0), 0.8);
    expect(plasma.positionNode?.isNode).toBe(true);
    expect(plasma.uniforms.uSeed.value).toBe(1);
    expect(shock.uniforms.uIntensity.value).toBeCloseTo(1.1, 5);
    expect(flare.uniforms.uBlastBias.value).toBeCloseTo(0.8, 5);

    const sky = tsl.createNeonVoidSkyTsl({ pink: 0xff2bd6, cyan: 0x22e6ff, violet: 0x7a2bff, yellow: 0xffe53d, voidHex: 0x0a0520 }, false);
    const beam = tsl.createVolumetricBeamTsl(new THREE.Color(0xff2bd6), 0.3);
    const haze = tsl.createMoatClubHazeTsl({ pink: 0xff2bd6, cyan: 0x22e6ff, violet: 0x6b22d6 });
    expect(sky.uniforms.uQuality.value).toBe(1);
    expect(beam.uniforms.uOpacity.value).toBeCloseTo(0.3, 5);
    expect(haze.uniforms.uTime.value).toBe(0);
    for (const mat of [laser, beam, haze]) {
      expect(mat.side).toBe(THREE.DoubleSide);
      expect(mat.blending).toBe(THREE.AdditiveBlending);
      expect(mat.depthWrite).toBe(false);
      expect(mat.forceSinglePass).toBe(true);
    }

    // * ReflectorNode vinyl floor preserves cheapMirror metadata
    const refl = tsl.createRecordReflectorTsl(new THREE.RingGeometry(4, 24, 16, 1), {
      textureSize: 512,
      colorHex: 0x111111,
      yOffset: 0.251,
      getExcludeRoots: () => [],
    });
    expect(refl.userData.cheapMirror).toBe(true);
    expect(refl.userData.isWebGpuReflector).toBe(true);
    expect(refl.position.y).toBeCloseTo(0.251, 5);

    // * Cart pattern/wear TSL adapter upgrades MeshPhysicalMaterial without touching cartRaveGltf.js
    const cartMesh = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshPhysicalMaterial({ color: 0xff2bd6, roughness: 0.35 }),
    );
    const { applyCartPattern } = await import("../../src/carts/cartPatterns.js");
    cartMesh.name = "CartFrame";
    applyCartPattern(cartMesh, "diamond", 0xff2bd6, { allowFoil: true });
    const patternUniforms = cartMesh.material.userData.cartPatternUniforms;
    expect(patternUniforms.uFoilStrength.value).toBe(1);
    const upgraded = tsl.upgradeCartMaterialToTsl(cartMesh, patternUniforms, false);
    expect(/** @type {any} */ (upgraded)._isCartTslUpgraded).toBe(true);
    expect(cartMesh.material).toBe(upgraded);
    const key = (color, mask = patternUniforms.uPatternMask.value) => {
      const mesh = new THREE.Mesh(cartMesh.geometry, new THREE.MeshPhysicalMaterial({ color, roughness: 0.35 }));
      const uniforms = { ...patternUniforms, uPatternMask: { value: mask } };
      const material = tsl.upgradeCartMaterialToTsl(mesh, uniforms, false);
      return /** @type {any} */ (material)._cartGraphKey;
    };
    const original = /** @type {any} */ (upgraded)._cartGraphKey;
    expect(key(0xff2bd6)).toBe(original);
    expect(key(0x22e6ff)).not.toBe(original);
    expect(key(0xff2bd6, new THREE.Texture())).not.toBe(original);

    // A retained frame can receive a replacement uniform bag after a KO.
    // Verify the live nodes see the new mask and accent colors with no rebuild.
    const nodes = [];
    upgraded.colorNode.traverse((node) => { if (node.isUniformNode) nodes.push(node); });
    const mask = nodes.find((node) => node.value === patternUniforms.uPatternMask.value);
    const accent = nodes.find((node) => node.value === patternUniforms.uPatternAccentB.value);
    const fresh = new THREE.Mesh(cartMesh.geometry, new THREE.MeshPhysicalMaterial());
    fresh.name = "CartFrame";
    applyCartPattern(fresh, "cubes", 0x22e6ff, { allowFoil: true });
    const replacement = fresh.material.userData.cartPatternUniforms;
    upgraded.userData.cartPatternUniforms = replacement;
    cartMesh.onBeforeRender();
    expect(mask.value).toBe(replacement.uPatternMask.value);
    expect(accent.value).toBe(replacement.uPatternAccentB.value);
  });
});

describe("Cart Rave WebGPU mirror", () => {
  it("keeps a separate lights node and restores the main one even on failure", async () => {
    const { ReflectorNode, Lighting } = await import("three/webgpu");
    const { createRecordReflectorTsl } = await import("../../src/webgpu/cartRaveTsl.js");
    const scene = new THREE.Scene();
    const main = new Lighting();
    const renderer = { lighting: main };
    const node = new ReflectorNode({}).reflector;
    const lights = [];
    const update = vi.spyOn(node, "updateBefore").mockImplementation(() => {
      lights.push(renderer.lighting);
      if (lights.length === 2) throw new Error("mirror failure");
    });
    const getter = vi.spyOn(ReflectorNode.prototype, "reflector", "get").mockReturnValue(node);
    try {
      const mirror = createRecordReflectorTsl(new THREE.RingGeometry(), {
        textureSize: 512, colorHex: 0x111111, yOffset: 0, getExcludeRoots: () => [],
      });
      node.updateBefore({ scene, renderer });
      expect(renderer.lighting).toBe(main);
      expect(lights[0].getNode(scene)).not.toBe(main.getNode(scene));
      const dispose = vi.spyOn(lights[0], "dispose");
      main.enabled = false;
      expect(() => node.updateBefore({ scene, renderer })).toThrow("mirror failure");
      expect(renderer.lighting).toBe(main);
      expect(lights[1]).toBe(lights[0]);
      expect(lights[1].enabled).toBe(false);
      expect(scene.matrixWorldAutoUpdate).toBe(true);
      mirror.dispose();
      expect(dispose).toHaveBeenCalledOnce();
      mirror.geometry.dispose();
      mirror.material.dispose();
    } finally {
      getter.mockRestore();
      update.mockRestore();
      main.dispose();
    }
  });
});

describe("Cart Rave shaft lights", () => {
  it("only omits fixed lights beyond the structure and their full cutoff", async () => {
    const { createPitMaterialTsl } = await import("../../src/webgpu/cartRaveTsl.js");
    const { MeshPhysicalNodeMaterial } = await import("three/webgpu");
    const mat = createPitMaterialTsl({}, 44);
    const base = new MeshPhysicalNodeMaterial();
    expect(mat.customProgramCacheKey()).not.toBe(base.customProgramCacheKey());
    const proto = Object.getPrototypeOf(base.setupLightingModel());
    const direct = vi.spyOn(proto, "direct").mockImplementation(() => {});
    try {
      const model = mat.setupLightingModel();
      function draw(radius, distance) {
        const light = new THREE.PointLight(0xffffff, 1, distance);
        light.userData.fixedRaveRadius = radius;
        model.direct({ lightNode: { light } }, {});
      }
      draw(0, 30);
      draw(112, 55);
      expect(direct).not.toHaveBeenCalled();
      draw(0, 41);
      draw(102, 55);
      draw(0, 0);
      draw(undefined, 8);
      draw(44, 2);
      expect(direct).toHaveBeenCalledTimes(5);
    } finally {
      direct.mockRestore();
      base.dispose();
      mat.dispose();
    }
  });
});

it("keeps one shader when the arena capture replaces the neutral light", async () => {
  const { setArenaEnvironment } = await import("../../src/webgpu/webgpuBackend.js");
  const scene = /** @type {any} */ (new THREE.Scene());
  setArenaEnvironment(scene, new THREE.Texture());
  const warm = scene.environmentNode, key = warm.getCacheKey();
  setArenaEnvironment(scene, new THREE.Texture(), 1);
  expect(scene.environmentNode).toBe(warm);
  expect(warm.getCacheKey()).toBe(key);
  setArenaEnvironment(scene, null);
  expect(scene.environmentNode).toBeNull();
});

it.each([false, true])("rebuilds the cached WebGPU HDR output graph when renderer.toneMapping changes, motion blur %s", async (motionBlur) => {
  const { createWebGpuPipeline } = await import("../../src/webgpu/webgpuBackend.js");
  const renderer = {
    toneMapping: THREE.AgXToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getDrawingBufferSize: size => size.set(1280, 720),
    dispose: vi.fn(),
  };
  const parts = createWebGpuPipeline(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), {
    width: 1280,
    height: 720,
    pixelRatio: 1,
    fxaaEnabled: false,
    hdrBloom: true,
    motionBlur,
    bloomCfg: { strength: 0.25, radius: 0.5, threshold: 1.05, smoothWidth: 0.18 },
    bloomScale: 0.5,
    bloomStrengthMul: 1.2,
    bloomEnabled: true,
    arcadeCfg: { aberration: 0, scanlineDensity: 1, vignette: 0 },
    arcadeEnabled: true,
  });
  const renderSpy = vi.spyOn(parts.composer.pipeline, "render").mockImplementation(() => {});
  try {
    const firstOutput = parts.composer.pipeline.outputNode;
    parts.composer.pipeline.needsUpdate = false;
    parts.composer.render();
    expect(parts.composer.pipeline.outputNode).toBe(firstOutput);
    expect(parts.composer.pipeline.needsUpdate).toBe(false);

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    parts.composer.render();
    expect(parts.composer.pipeline.outputNode).not.toBe(firstOutput);
    expect(parts.composer.pipeline.needsUpdate).toBe(true);
  } finally {
    renderSpy.mockRestore();
    parts.composer.dispose();
  }
});

it("warms the upscaler once at a small size and restores native output even on a failed draw", async () => {
  const { createWebGpuPipeline } = await import("../../src/webgpu/webgpuBackend.js");
  const renderer = {
    toneMapping: THREE.AgXToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getSize: size => size.set(1920, 1080),
    getDrawingBufferSize: size => size.set(1920, 1080),
    setSize: vi.fn(),
  };
  const { composer } = createWebGpuPipeline(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), {
    width: 1920, height: 1080, pixelRatio: 1, temporalAA: true,
    bloomCfg: { strength: 0.25, radius: 0.5, threshold: 1.05 },
    bloomScale: 0.5, bloomStrengthMul: 1,
    arcadeCfg: { aberration: 0, scanlineDensity: 0, vignette: 0 },
  });
  try {
    const output = composer.pipeline.outputNode;
    const render = vi.spyOn(composer, "render").mockImplementation(() => { throw Error("draw failed"); });
    composer.upscales = false;
    composer.warmUpscaler();
    expect(renderer.setSize).not.toHaveBeenCalled();
    composer.upscales = true;
    expect(composer.warmUpscaler).toThrow("draw failed");
    expect(renderer.setSize.mock.calls).toEqual([[128, 72, false], [1920, 1080, false]]);
    expect(composer.pipeline.outputNode).toBe(output);
    composer.warmUpscaler();
    expect(render).toHaveBeenCalledOnce();
  } finally {
    composer.dispose();
  }
});

it("requests warm-up pipelines together and waits for all of them", async () => {
  const { createWebGpuPipeline } = await import("../../src/webgpu/webgpuBackend.js");
  const releases = [];
  const create = vi.fn((_renderObject, promises) => {
    promises?.push(new Promise((resolve) => releases.push(resolve)));
  });
  const renderer = {
    toneMapping: THREE.AgXToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getDrawingBufferSize: size => size.set(1280, 720),
    dispose: vi.fn(),
    backend: { createRenderPipeline: create },
    _nodes: { nodeFrame: { update: vi.fn() } },
  };
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight();
  light.castShadow = true;
  scene.add(light);
  const { composer } = createWebGpuPipeline(renderer, scene, new THREE.PerspectiveCamera(), {
    width: 1280, height: 720, pixelRatio: 1, fxaaEnabled: false,
    bloomCfg: { strength: 0.25, radius: 0.5, threshold: 1.05 },
    bloomScale: 0.5, bloomStrengthMul: 1,
    arcadeCfg: { aberration: 0, scanlineDensity: 0, vignette: 0 },
    bloomEnabled: true, arcadeEnabled: true,
  });
  const draw = () => renderer.backend.createRenderPipeline({}, null);

  let done = false;
  const compiling = composer.compilePipelines([draw, draw]).then(() => { done = true; });

  // Both draws have run and the backend is restored before anything is awaited.
  expect(releases).toHaveLength(2);
  expect(renderer.backend.createRenderPipeline).toBe(create);
  expect(light.shadow.needsUpdate).toBe(true);
  releases[0]();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(done).toBe(false);
  releases[1]();
  await compiling;
  expect(done).toBe(true);
  composer.dispose();
});

it("handles compilePipelines fallback, empty pending, and rejected pipelines safely", async () => {
  const { createWebGpuPipeline } = await import("../../src/webgpu/webgpuBackend.js");
  const baseOpts = {
    width: 1280, height: 720, pixelRatio: 1, fxaaEnabled: false,
    bloomCfg: { strength: 0.25, radius: 0.5, threshold: 1.05 },
    bloomScale: 0.5, bloomStrengthMul: 1,
    arcadeCfg: { aberration: 0, scanlineDensity: 0, vignette: 0 },
    bloomEnabled: true, arcadeEnabled: true,
  };

  // Fallback when private Three.js internals are missing.
  const minimalRenderer = {
    toneMapping: THREE.AgXToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getDrawingBufferSize: size => size.set(1280, 720),
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
    dispose: vi.fn(),
  };
  const fallbackPipe = createWebGpuPipeline(minimalRenderer, new THREE.Scene(), new THREE.PerspectiveCamera(), baseOpts);
  const ran = vi.fn();
  await expect(fallbackPipe.composer.compilePipelines([ran, ran])).resolves.toBeUndefined();
  expect(ran).toHaveBeenCalledTimes(2);
  fallbackPipe.composer.dispose();

  // Empty pending returns immediately without creating a 60s timeout.
  const emptyCreate = vi.fn();
  const emptyRenderer = {
    ...minimalRenderer,
    backend: { createRenderPipeline: emptyCreate },
    _nodes: { nodeFrame: { update: vi.fn() } },
  };
  const emptyPipe = createWebGpuPipeline(emptyRenderer, new THREE.Scene(), new THREE.PerspectiveCamera(), baseOpts);
  const timeoutSpy = vi.spyOn(globalThis, "setTimeout");
  try {
    await expect(emptyPipe.composer.compilePipelines([() => emptyRenderer.backend.createRenderPipeline({}, null)])).resolves.toBeUndefined();
    expect(timeoutSpy).not.toHaveBeenCalled();
  } finally {
    timeoutSpy.mockRestore();
    emptyPipe.composer.dispose();
  }

  // One rejected pipeline must not abort waiting for the rest or throw.
  let releaseSecond;
  let callIndex = 0;
  const partialRenderer = {
    ...minimalRenderer,
    backend: {
      createRenderPipeline: vi.fn((_obj, promises) => {
        callIndex += 1;
        promises?.push(callIndex === 1
          ? Promise.reject(new Error("shader failed"))
          : new Promise(resolve => { releaseSecond = resolve; }));
      }),
    },
    _nodes: { nodeFrame: { update: vi.fn() } },
  };
  const partialPipe = createWebGpuPipeline(partialRenderer, new THREE.Scene(), new THREE.PerspectiveCamera(), baseOpts);
  let settled = false;
  const draw = () => partialRenderer.backend.createRenderPipeline({}, null);
  const compiling = partialPipe.composer.compilePipelines([draw, draw]).then(() => { settled = true; });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(settled).toBe(false);
  releaseSecond();
  await expect(compiling).resolves.toBeUndefined();
  expect(settled).toBe(true);
  partialPipe.composer.dispose();
});

it("resets motion blur history on composer setSize and setPixelRatio", async () => {
  const { createWebGpuPipeline } = await import("../../src/webgpu/webgpuBackend.js");
  const renderer = {
    toneMapping: THREE.AgXToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getDrawingBufferSize: size => size.set(1280, 720),
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
    dispose: vi.fn(),
  };
  const { composer } = createWebGpuPipeline(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), {
    width: 1280, height: 720, pixelRatio: 1, fxaaEnabled: false, motionBlur: true,
    bloomCfg: { strength: 0.25, radius: 0.5, threshold: 1.05 },
    bloomScale: 0.5, bloomStrengthMul: 1,
    arcadeCfg: { aberration: 0, scanlineDensity: 0, vignette: 0 },
    bloomEnabled: true, arcadeEnabled: true,
  });
  try {
    composer.motionBlur.state.ready = true;
    composer.motionBlur.state.scale = 1.5;
    composer.setSize(1920, 1080);
    expect(composer.motionBlur.state.ready).toBe(false);
    expect(composer.motionBlur.state.scale).toBe(0);

    composer.motionBlur.state.ready = true;
    composer.motionBlur.state.scale = 1.5;
    composer.setPixelRatio(2);
    expect(composer.motionBlur.state.ready).toBe(false);
    expect(composer.motionBlur.state.scale).toBe(0);
    const { setSessionQualityTier } = await import("../../src/utils/qualityMode.js");
    const output = composer.pipeline.outputNode;
    try {
      setSessionQualityTier("high");
      composer.motionBlur.enabled = false;
      expect(composer.motionBlur.enabled).toBe(false);
      expect(composer.pipeline.outputNode).toBe(output);
      // Stepping past "high" or clearing the session override detaches the kept +blur graph.
      setSessionQualityTier("high-lite");
      composer.motionBlur.enabled = false;
      expect(composer.pipeline.outputNode).not.toBe(output);
    } finally {
      setSessionQualityTier(null);
    }
  } finally {
    composer.dispose();
  }
});

it("keeps outputColorTransform false in display bloom mode and validates setSceneScale / setSize", async () => {
  const { createWebGpuPipeline } = await import("../../src/webgpu/webgpuBackend.js");
  const renderer = {
    toneMapping: THREE.AgXToneMapping,
    outputColorSpace: THREE.SRGBColorSpace,
    getSize: size => size.set(1280, 720),
    getDrawingBufferSize: size => size.set(1280, 720),
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
  };
  const { composer } = createWebGpuPipeline(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), {
    width: 1280, height: 720, pixelRatio: 1, temporalAA: true, hdrBloom: false,
    bloomCfg: { strength: 0.25, radius: 0.5, threshold: 0.8 },
    bloomScale: 0.5, bloomStrengthMul: 1,
    arcadeCfg: { aberration: 0, scanlineDensity: 0, vignette: 0 },
  });
  try {
    expect(composer.pipeline.outputColorTransform).toBe(false);
    const initialOutput = composer.pipeline.outputNode;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    composer.pipeline.render = vi.fn();
    composer.render();
    expect(composer.pipeline.outputNode).not.toBe(initialOutput);
    expect(composer.pipeline.outputColorTransform).toBe(false);

    // 0-dimension setSize is ignored; NaN / disabled upscales are rejected.
    composer.setSize(0, 0);
    expect(renderer.setSize).not.toHaveBeenCalled();
    const beforeScale = composer.pipeline.outputNode;
    composer.upscales = false;
    composer.setSceneScale(0.6);
    expect(composer.pipeline.outputNode).toBe(beforeScale);
    composer.upscales = true;
    composer.setSceneScale(Number.NaN);
    expect(composer.pipeline.outputNode).toBe(beforeScale);
  } finally {
    composer.dispose();
  }
});
