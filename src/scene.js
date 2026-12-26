// scene.js — Three.js scene, camera, renderer, post-processing, environment

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { syncHighAO } from "./highAmbientOcclusion.js";
import { aimReflections, reflectionCapture } from "./graphics/arenaLighting.js";
import "./graphics/fillLights.js";
import { installLightingShaders } from "./graphics/lightingShaders.js";
import { syncArenaLighting } from "./graphics/lightingPass.js";
import { syncMotionBlur, wantsMotionBlur } from "./graphics/motionBlur.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { CONFIG } from "./config.js";
import { settingsStore } from "./stores/settingsStore.js";
import { QUALITY_KNOBS, getQualityKnobs, effectivePixelRatio } from "./utils/qualityTiers.js";
import { setSessionQualityTier, getQualityTier } from "./utils/qualityMode.js";
import { setAutoQualitySoftwareFloor } from "./utils/autoQuality.js";
import { classifyGpuRendererString, probeGpu, readRendererString } from "./utils/gpuCaps.js";
import { recordDiagEvent } from "./utils/diagnostics.js";
import { mark } from "./utils/perfSpans.js";
import { getDebugParams } from "./utils/debugParams.js";
import { setRendererRef } from "./utils/rendererInfo.js";

/**
 * Rebuilds UnrealBloomPass mip render targets to a given texture type and
 * re-points the composite material's blurTexture uniforms (bound once in the
 * pass constructor). Used by setBloomPipeline to swap HalfFloat↔UnsignedByte mips.
 * @param {UnrealBloomPass} bloomPass
 * @param {import("three").TextureDataType} type THREE texture type
 */
function rebuildBloomMipType(bloomPass, type) {
  const bp = /** @type {any} */ (bloomPass);
  /** @param {any} rt @param {string} name */
  const remake = (rt, name) => {
    const next = new THREE.WebGLRenderTarget(rt.width, rt.height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type,
    });
    next.texture.name = name;
    next.texture.generateMipmaps = false;
    rt.dispose();
    return next;
  };
  bp.renderTargetBright = remake(bp.renderTargetBright, "UnrealBloomPass.bright");
  bp.renderTargetsHorizontal = bp.renderTargetsHorizontal.map(
    (/** @type {any} */ rt, /** @type {number} */ i) => remake(rt, `UnrealBloomPass.h${i}`),
  );
  bp.renderTargetsVertical = bp.renderTargetsVertical.map(
    (/** @type {any} */ rt, /** @type {number} */ i) => remake(rt, `UnrealBloomPass.v${i}`),
  );
  // * blurTexture1..N are bound once in the constructor — re-point after replacing RTs.
  for (let i = 0; i < bp.renderTargetsVertical.length; i += 1) {
    const u = bp.compositeMaterial.uniforms[`blurTexture${i + 1}`];
    if (u) u.value = bp.renderTargetsVertical[i].texture;
  }
}

// Night Shift has small neon fixtures against a dark skyline. Keep the
// sunlit stone and pale sky on Red Rock below the stronger highlights.
const HDR_BLOOM_PROFILES = {
  classicRecord: { strength: 0.3914, radius: 0.52, threshold: 1.05, smoothWidth: 0.18 },
  zanzibar: { strength: 0.24, radius: 0.4, threshold: 1.2, smoothWidth: 0.25 },
  backrooms: { strength: 0.42, radius: 0.38, threshold: 1.12, smoothWidth: 0.32 },
  rooftop: { strength: 0.32, radius: 0.48, threshold: 1.05, smoothWidth: 0.16 },
  slickrockDivide: { strength: 0.117, radius: 0.32, threshold: 1.2, smoothWidth: 0.3 },
};

/**
 * Active HDR bloom settings by arena.
 * Keep legacy mid and og profiles for comparisons.
 * @returns {{ strength: number, radius: number, threshold: number, smoothWidth: number }}
 */
function resolveBloomConfig(levelId = null) {
  const profile = getDebugParams().bloom;
  if (profile === "og" && CONFIG.postFx.bloomOg) return CONFIG.postFx.bloomOg;
  if (profile === "mid" && CONFIG.postFx.bloomMid) return CONFIG.postFx.bloomMid;
  return HDR_BLOOM_PROFILES[levelId] ?? CONFIG.postFx.bloom;
}

function useHdrBloom(mode, levelId) {
  if (mode === "display") return false;
  if (!Object.hasOwn(HDR_BLOOM_PROFILES, levelId)) return false;
  if (mode === "hdr") return true;
  const tier = getQualityTier();
  return tier === "high" || tier === "ultra";
}

/**
 * Display-referred bloom (after OutputPass, UnsignedByte mips) — VFX-1 stable path.
 * Used on Medium and High Lite, and for all levels when
 * ?bloompipe=display is set.
 * Dial live with ?bloomthr/?bloomstr/?bloomrad/?bloomsmooth.
 */
const BLOOM_DISPLAY_STOREROOMS = {
  strength: 0.62,
  radius: 0.4,
  threshold: 0.62,
  smoothWidth: 0.1,
};

/**
 * Display-referred knobs for neon arenas when using ?bloompipe=display.
 * Wyatt-approved live tune 2026-07-13. Classic falls here; Sundial split off 08-02 once its
 * sky stopped being dark (see BLOOM_DISPLAY_SUNDIAL), and Test Drive has never fallen here —
 * it has had BLOOM_DISPLAY_TESTDRIVE since the display pipeline became the default.
 */
const BLOOM_DISPLAY_NEON = {
  strength: 0.25,
  radius: 0.67,
  threshold: 0.5,
  smoothWidth: 0.025,
};

/**
 * Sundial only (OQ5, decided 08-02 after Waves 1-3 of ART-PASS-SUNDIAL-1).
 *
 * This arena shared BLOOM_DISPLAY_NEON with Classic, a profile tuned on 2026-07-13 against
 * a near-black Sundial sky. Wave 1 (`2c5b3fc`) put ember above the waterline, and at
 * threshold 0.5 that ember cleared the cutoff as a FIELD: measured bloom contribution
 * (bloom-on minus bloom-off) on the horizon camera was mean +11.10 luminance over 55.6% of
 * frame, against Classic's +3.01 over 18.2% and Storerooms' +0.05 over 0.2%. More than half
 * the frame was blooming, and almost none of it was an emitter.
 *
 * Threshold laddered at 0.50 / 0.60 / 0.68 / 0.76 / 0.84. 0.68 puts the whole-frame load at
 * +3.84 over 18.4% — parity with Classic — while the sun band still carries +28.44 at peak
 * 192, so the sun keeps its glow and only the sky stops blooming. 0.76 drops the sun band to
 * +11.16, which loses the hero. Keep that cutoff. A tighter radius and lower strength preserve
 * the dial lines against the brighter steel and water.
 */
const BLOOM_DISPLAY_SUNDIAL = {
  strength: 0.215,
  radius: 0.54,
  threshold: 0.68,
  smoothWidth: 0.025,
};

/**
 * Display-referred knobs for Test Drive — restrained on the flat grey arena
 * (the old HDR-space override {0.28, thr 0.94} read as no bloom at all once
 * the display pipeline became the default; this is its post-tonemap analog).
 */
const BLOOM_DISPLAY_TESTDRIVE = {
  strength: 0.2,
  radius: 0.5,
  threshold: 0.7,
  smoothWidth: 0.05,
};

const BLOOM_DISPLAY_CLASSIC = { ...BLOOM_DISPLAY_NEON, strength: 0.2575 };
const BLOOM_DISPLAY_SLICKROCK = { ...BLOOM_DISPLAY_TESTDRIVE, strength: 0.108, radius: 0.35, threshold: 0.89 };
const BLOOM_DISPLAY_CHECKOUT = { ...BLOOM_DISPLAY_TESTDRIVE, strength: 0.096, threshold: 0.93 };

/**
 * @param {string | null | undefined} levelId
 * @returns {{ strength: number, radius: number, threshold: number, smoothWidth: number }}
 */
function resolveDisplayBloomConfig(levelId) {
  if (levelId === "classicRecord") return BLOOM_DISPLAY_CLASSIC;
  if (levelId === "lastCheckout") return BLOOM_DISPLAY_CHECKOUT;
  if (levelId === "slickrock" || levelId === "slickrockDivide") return BLOOM_DISPLAY_SLICKROCK;
  if (levelId === "backrooms") return BLOOM_DISPLAY_STOREROOMS;
  if (levelId === "testArena") return BLOOM_DISPLAY_TESTDRIVE;
  if (levelId === "zanzibar") return BLOOM_DISPLAY_SUNDIAL;
  return BLOOM_DISPLAY_NEON;
}

/**
 * Applies bloom pass settings from CONFIG.postFx.bloom (or an override object).
 *
 * @param {UnrealBloomPass} bloomPass
 * @param {{ strength: number, radius: number, threshold: number, smoothWidth?: number }} [bloomCfg]
 */
export function applyBloomSettings(bloomPass, bloomCfg = resolveBloomConfig()) {
  if (!bloomPass || !bloomCfg) return;
  bloomPass.strength = bloomCfg.strength;
  bloomPass.radius = bloomCfg.radius;
  bloomPass.threshold = bloomCfg.threshold;
  const bp = /** @type {any} */ (bloomPass);
  if (bp.highPassUniforms?.luminosityThreshold) {
    bp.highPassUniforms.luminosityThreshold.value = bloomCfg.threshold;
  }
  if (bp.highPassUniforms?.smoothWidth && bloomCfg.smoothWidth !== undefined) {
    bp.highPassUniforms.smoothWidth.value = bloomCfg.smoothWidth;
  }
}

// === IMAGE-BASED LIGHTING (IBL) ===
// RoomEnvironment is baked once via PMREMGenerator and assigned to scene.environment.
// Both levels share the same map — level swaps do not rebuild IBL.
// Adjust CONFIG.postFx.environment.intensity (default 0.6) or use the Post FX debug GUI.

/** @type {number} Live IBL multiplier — synced from CONFIG on setup, tweakable via GUI. */
let environmentIntensity = CONFIG.postFx.environment.intensity;

/** @type {number} Per-material IBL base scale — tweakable via graphics debug GUI. */
let materialEnvMapIntensityLive = CONFIG.postFx.environment.materialEnvMapIntensity;

/**
 * Per-material envMapIntensity = materialEnvMapIntensity × environmentIntensity.
 * Used by cart frame glow and scene-wide material refresh.
 *
 * NOTE (three r152+): this value is only LIVE for materials with an owned envMap
 * reference (arena floor clampFloorEnv, sunglasses lens). Materials inheriting
 * scene.environment ignore their envMapIntensity — scene.environmentIntensity is
 * the knob that scales them (see setEnvironmentIntensity / STATUS gotcha). Call
 * sites keep the per-surface scales as design intent, but they render inert.
 *
 * @returns {number}
 */
export function getMaterialEnvMapIntensity() {
  return materialEnvMapIntensityLive * environmentIntensity;
}

/**
 * @returns {number}
 */
export function getMaterialEnvMapIntensityBase() {
  return materialEnvMapIntensityLive;
}

/**
 * Sets per-material IBL base scale and reapplies to existing scene materials.
 *
 * @param {THREE.Scene} scene
 * @param {number} value
 */
export function setMaterialEnvMapIntensity(scene, value) {
  materialEnvMapIntensityLive = value;
  refreshSceneEnvironmentMaterials(scene);
}

/**
 * MeshPhysicalMaterial with scene IBL envMapIntensity pre-applied.
 * Override envMapIntensity in params when a surface needs a custom scale.
 *
 * Drops keys whose value is `undefined` — Three warns
 * (`parameter 'roughnessMap' has value of undefined`) when callers pass
 * ternary map slots like `roughnessMap: low ? tex : undefined`.
 *
 * @param {THREE.MeshPhysicalMaterialParameters} [params]
 * @returns {THREE.MeshPhysicalMaterial}
 */
export function createPhysicalMaterial(params = {}) {
  /** @type {Record<string, unknown>} */
  const cleaned = { envMapIntensity: getMaterialEnvMapIntensity() };
  for (const key of Object.keys(params)) {
    const v = /** @type {Record<string, unknown>} */ (params)[key];
    if (v !== undefined) cleaned[key] = v;
  }
  return new THREE.MeshPhysicalMaterial(/** @type {THREE.MeshPhysicalMaterialParameters} */ (cleaned));
}

/**
 * @returns {number}
 */
export function getEnvironmentIntensity() {
  return environmentIntensity;
}

/**
 * Updates envMapIntensity on all scene materials that support it.
 * Only materials with an owned envMap actually respond (see getMaterialEnvMapIntensity
 * note); the rest take the write but three ignores it against scene.environment.
 *
 * @param {THREE.Scene} scene
 */
export function refreshSceneEnvironmentMaterials(scene) {
  if (!scene) return;
  const envMapIntensity = getMaterialEnvMapIntensity();
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (mat && typeof mat.envMapIntensity === "number") {
        const scale = mat.userData?.envMapIntensityScale ?? 1;
        mat.envMapIntensity = envMapIntensity * scale;
      }
    }
  });
}

/**
 * Sets the global IBL intensity and reapplies it to existing scene materials.
 *
 * @param {THREE.Scene} scene
 * @param {number} intensity
 */
export function setEnvironmentIntensity(scene, intensity) {
  environmentIntensity = intensity;
  // * three r152+: scene.environment is sampled via scene.environmentIntensity.
  // * Writing only mat.envMapIntensity is a no-op for materials that inherit
  // * scene.environment without an owned envMap (STATUS gotcha / green-booth floor).
  if (scene && typeof intensity === "number" && Number.isFinite(intensity)) {
    scene.environmentIntensity = intensity;
  }
  refreshSceneEnvironmentMaterials(scene);
}

/**
 * Bakes a RoomEnvironment PMREM and assigns it to scene.environment.
 * Call once at startup — before or after level load (level-agnostic).
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {{ preview?: boolean, warmCart?: boolean }} [options] A menu preview owns a separate renderer and probe.
 */
export function setupSceneEnvironment(renderer, scene, { preview = false, warmCart = false } = {}) {
  const isWebGpu = isWebGpuRenderer(renderer);
  if (!isWebGpu) {
    // * Suppress ANGLE/HLSL X4122 precision warnings from the PMREM convolution shader.
    // * These are harmless float-to-double warnings on Windows/DirectX (Three.js issue #32692).
    // * The patch filters only X4122; real shader compile/link errors are still logged.
    const gl = /** @type {(WebGLRenderingContext | WebGL2RenderingContext) & { _x4122Suppressed?: boolean }} */ (renderer.getContext());
    if (gl && typeof gl.getProgramInfoLog === "function" && !gl._x4122Suppressed) {
      const origGetProgramInfoLog = gl.getProgramInfoLog.bind(gl);
      gl.getProgramInfoLog = function (program) {
        const log = origGetProgramInfoLog(program);
        if (!log || !log.includes('warning X4122')) return log;
        return log
          .split('\n')
          .filter((l) => !l.includes('warning X4122'))
          .join('\n')
          .trim();
      };
      gl._x4122Suppressed = true;
    }
  }

  let pmremGenerator = isWebGpu && webgpuBackendModule
    ? webgpuBackendModule.createPmremGenerator(renderer)
    : new THREE.PMREMGenerator(renderer);
  const reuse = warmCart && !isWebGpu && !preview;
  if (!reuse) pmremGenerator.compileEquirectangularShader?.();

  const roomEnvironment = new RoomEnvironment();
  const roomTarget = pmremGenerator.fromScene(roomEnvironment);
  const envTexture = roomTarget.texture;
  roomEnvironment.dispose();
  const releaseWarmup = () => {
    pmremGenerator?.dispose();
    pmremGenerator = null;
  };
  if (reuse) {
    // The visor's first envMap lookup runs an offscreen conversion during
    // compile(). Keep the room's convolution programs alive for that lookup.
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(/** @type {THREE.WebGLCubeRenderTarget} */ (roomTarget));
      pmremGenerator.compileEquirectangularShader();
    } finally {
      renderer.setRenderTarget(previous);
    }
  } else releaseWarmup();

  // Opening or disposing a cart preview must not replace the gameplay probe.
  if (!preview) {
    roomEnvTexture = envTexture;
    environmentIntensity = CONFIG.postFx.environment.intensity;
  }
  scene.environment = envTexture;
  // * Drive the scene-level IBL multiplier (see setEnvironmentIntensity). Without this,
  // * CONFIG.postFx.environment.intensity only mutated a module var that never reached GL.
  scene.environmentIntensity = environmentIntensity;
  refreshSceneEnvironmentMaterials(scene);

  return {
    envTexture,
    releaseWarmup,
    dispose() {
      releaseWarmup();
      if (roomEnvTexture === envTexture) roomEnvTexture = null;
      envTexture?.dispose?.();
    },
  };
}

// === ARENA-CAPTURED IBL ===
// RoomEnvironment is a neutral grey studio. In a neon arena that makes every glossy
// surface (carts, booths, props) reflect a room that is not there. Arenas listed in
// CONFIG.postFx.arenaEnvironment instead get a PMREM rendered from inside the arena
// itself after its shaders compile, so reflections carry the arena's own neon, haze and
// silhouettes. Arenas that author their own environment (Sundial) are left alone.

/** @type {THREE.Texture | null} Startup RoomEnvironment PMREM (the fallback probe). */
let roomEnvTexture = null;
/** @type {THREE.RenderTarget | null} Current arena capture, owned by this module. */
let arenaEnvTarget = null;
const _arenaProbePosition = new THREE.Vector3();

/**
 * @param {THREE.Scene} scene
 * @returns {boolean} whether scene.environment is the room probe or our capture
 */
function sceneUsesModuleEnvironment(scene) {
  const env = scene.environment;
  return env === roomEnvTexture || (arenaEnvTarget !== null && env === arenaEnvTarget.texture);
}

/** The arena last offered a capture, and the settings used if it got one. @type {{ level: string | null, cfg: any }} */
const arenaCapture = { level: null, cfg: null };

/**
 * Restores the RoomEnvironment probe and frees the arena capture. Call right after a
 * level is disposed, before the next level saves `scene.environment` for its own restore.
 *
 * @param {THREE.Scene} scene
 */
export function releaseArenaEnvironment(scene) {
  if (!scene || !roomEnvTexture) return;
  webgpuBackendModule?.setArenaEnvironment(scene, null);
  arenaCapture.level = arenaCapture.cfg = null;
  if (sceneUsesModuleEnvironment(scene)) {
    scene.environment = roomEnvTexture;
    scene.environmentIntensity = environmentIntensity;
  }
  // * A level that swapped in its own environment has already saved ours for its restore;
  // * only free the capture once nothing can point back at it.
  if (arenaEnvTarget && scene.environment !== arenaEnvTarget.texture) {
    arenaEnvTarget.dispose();
    arenaEnvTarget = null;
  }
}

/**
 * Renders the loaded arena into a PMREM from a probe above its centre and makes it the
 * scene environment. Run after the arena's programs have compiled: the capture renders
 * into a render target, so it shares the composer's program cache keys and links nothing.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {string | null | undefined} levelId
 * @returns {boolean} true when a capture was applied
 */
export function captureArenaEnvironment(renderer, scene, levelId) {
  if (!renderer || !scene || !roomEnvTexture) return false;
  if (!sceneUsesModuleEnvironment(scene)) return false;
  const cfg = levelId ? CONFIG.postFx.arenaEnvironment?.[levelId] ?? reflectionCapture(levelId) : undefined;
  const { ablate } = getDebugParams();
  const wanted = Boolean(cfg)
    && getQualityKnobs().arenaEnvironment
    && !ablate.has("arenaenv")
    && !ablate.has("all");

  // * The capture itself is lit by the neutral probe, so repeat captures are identical.
  scene.environment = roomEnvTexture;
  scene.environmentIntensity = environmentIntensity;
  aimReflections(null);
  const reflects = cfg && reflectionCapture(levelId) === cfg;
  webgpuBackendModule?.setArenaEnvironment(scene, reflects ? roomEnvTexture : null);
  // The cart pass follows the arena pass with the same PMREM dimensions.
  // WebGPU bind groups from the first pass can still hold that texture.
  // Refill it in place. A different arena or a disabled probe releases it.
  const reuse = wanted && isWebGpuRenderer(renderer) && arenaCapture.level === levelId
    ? arenaEnvTarget : null;
  if (arenaEnvTarget && !reuse) {
    arenaEnvTarget.dispose();
    arenaEnvTarget = null;
  }
  arenaCapture.level = levelId ?? null;
  arenaCapture.cfg = null;
  if (!wanted || !cfg) return false;

  const generator = isWebGpuRenderer(renderer) && webgpuBackendModule
    ? webgpuBackendModule.createPmremGenerator(renderer)
    : new THREE.PMREMGenerator(renderer);
  const prevTarget = renderer.getRenderTarget();
  try {
    _arenaProbePosition.set(0, cfg.probeHeight, 0);
    arenaEnvTarget = mark("warm.arenaEnv", () =>
      generator.fromScene(scene, 0, 0.1, cfg.far, {
        position: _arenaProbePosition,
        ...(reuse && { renderTarget: /** @type {import("three/webgpu").CubeRenderTarget} */ (reuse) }),
      }),
    );
  } catch (err) {
    console.warn("[CartRave] arena environment capture failed:", err);
    reuse?.dispose();
    arenaEnvTarget = null;
  } finally {
    generator.dispose();
    renderer.setRenderTarget(prevTarget);
  }
  if (!arenaEnvTarget) return false;
  scene.environment = arenaEnvTarget.texture;
  scene.environmentIntensity = cfg.intensity;
  arenaCapture.cfg = cfg;
  if (reflects) {
    aimReflections(levelId, cfg.probeHeight);
    webgpuBackendModule?.setArenaEnvironment(scene, arenaEnvTarget.texture, cfg.intensity);
  }
  return true;
}

/**
 * Adds or drops the High and Ultra reflection capture after a live tier change.
 * Before the arena's own warm-up makes the first capture, this only lets
 * WebGPU materials compile with the capture's shader.
 * @param {THREE.WebGLRenderer} renderer @param {THREE.Scene} scene @param {string | null} levelId
 */
export function syncArenaCapture(renderer, scene, levelId) {
  const { level, cfg } = arenaCapture;
  if (!level) {
    if (reflectionCapture(levelId) && !CONFIG.postFx.arenaEnvironment?.[levelId ?? ""] && sceneUsesModuleEnvironment(scene)) {
      webgpuBackendModule?.setArenaEnvironment(scene, roomEnvTexture);
    }
    return;
  }
  if (CONFIG.postFx.arenaEnvironment?.[level] || reflectionCapture(level) === cfg) return;
  captureArenaEnvironment(renderer, scene, level);
}

// === SCENE FOG (FogExp2) ===
// Applied on the root scene — Classic uses CONFIG.postFx.fog; Backrooms overrides on level load.
// Adjust CONFIG.postFx.fog or use the Post FX debug GUI.

/** @type {typeof CONFIG.postFx.fog} */
const FOG_CONFIG = CONFIG.postFx.fog;

/** @type {number} */
let fogColorLive = FOG_CONFIG.color;
let clearColorLive = FOG_CONFIG.color;
/** @type {number} */
let fogDensityLive = FOG_CONFIG.density;
/** @type {boolean} */
let fogEnabledLive = true;

/**
 * @returns {number}
 */
export function getFogColor() {
  return fogColorLive;
}

/**
 * @returns {number}
 */
export function getFogDensity() {
  return fogDensityLive;
}

/**
 * @returns {boolean}
 */
export function getFogEnabled() {
  return fogEnabledLive;
}

/**
 * Toggles FogExp2 on the root scene without losing stored color/density.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer | null | undefined} renderer
 * @param {boolean} enabled
 */
export function setFogEnabled(scene, renderer, enabled) {
  fogEnabledLive = enabled;
  if (!scene) return;
  if (!enabled) {
    scene.fog = null;
    return;
  }
  setupSceneFog(scene, fogColorLive, fogDensityLive);
  if (renderer) renderer.setClearColor(clearColorLive, 1);
}

/**
 * Assigns or updates FogExp2 on the root scene.
 *
 * @param {THREE.Scene} scene
 * @param {number} [color]
 * @param {number} [density]
 * @returns {THREE.FogExp2 | null}
 */
function setupSceneFog(scene, color = FOG_CONFIG.color, density = FOG_CONFIG.density) {
  if (!scene) return null;
  fogColorLive = color;
  fogDensityLive = density;
  if (!(scene.fog instanceof THREE.FogExp2)) {
    scene.fog = new THREE.FogExp2(color, density);
  } else {
    scene.fog.color.setHex(color);
    scene.fog.density = density;
  }
  return scene.fog;
}

/**
 * Live-tweaks fog and optionally syncs the renderer clear color.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer | null | undefined} renderer
 * @param {{ color?: number, density?: number, clearColor?: number }} [options]
 */
export function setSceneFog(scene, renderer, options = {}) {
  const color = options.color ?? fogColorLive;
  const density = options.density ?? fogDensityLive;
  fogColorLive = color;
  fogDensityLive = density;
  if (fogEnabledLive) setupSceneFog(scene, color, density);
  // The driving views use tinted fog over the original sky background.
  clearColorLive = options.clearColor ?? (options.color != null ? color : clearColorLive);
  if (renderer) renderer.setClearColor(clearColorLive, 1);
}

/**
 * Custom Arcade FX Shader: Combines Chromatic Aberration, Scanlines, and Vignette,
 * plus an optional VHS/security-camera layer (uVhsAmount, level-gated — currently only
 * The Storerooms enables it via applyLoadedLevelSideEffects in main.js). The VHS feel is
 * "cheap always-on CCTV feed", not glitch-horror: per-line micro-jitter, a faint
 * luminance-only tape-noise floor, a slow chroma-aberration wobble, and a soft tracking
 * band that sweeps the frame once every uVhsTrackPeriod seconds. Amplitudes are kept
 * small so competitive readability is untouched.
 *
 * Event juice (all early-out when idle):
 * - KO: uFlash + uShock radial prism shockwave
 * - Hard ram: uHitStrength + uHitShock (smaller/weaker ring)
 * - Sudden Death: uSuddenDeath edge heat / danger rays
 * Nitro trail juice lives on world-space streak shaders in effects.js (not here).
 */
const ArcadeFxShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uAberration: { value: 0.0045 },
    uScanlineDensity: { value: 1.5 },
    uVignette: { value: 1.2 },
    uGradeCurve: { value: new THREE.Vector4(0, 0, 0, 1) },
    uGradeShadows: { value: new THREE.Vector3() },
    uGradeTintEnabled: { value: 0 },
    uGradeTintDelta: { value: new THREE.Vector3() },
    uFlash: { value: 0.0 },
    // * 0 at KO start → 1 at end of kill-flash window (expanding shock ring).
    uShock: { value: 0.0 },
    // * Local hard-hit mini-shock (impact pulse) — weaker than KO.
    uHitStrength: { value: 0.0 },
    uHitShock: { value: 0.0 },
    // * 0..1 while Sudden Death is live (edge danger heat).
    uSuddenDeath: { value: 0.0 },
    uVhsAmount: { value: 0.0 },
    uVhsNoise: { value: 0.028 },
    uVhsTrackPeriod: { value: 26.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uAberration;
    uniform float uScanlineDensity;
    uniform float uVignette;
    uniform vec4 uGradeCurve;
    uniform vec3 uGradeShadows;
    uniform float uGradeTintEnabled;
    uniform vec3 uGradeTintDelta;
    uniform float uFlash;
    uniform float uShock;
    uniform float uHitStrength;
    uniform float uHitShock;
    uniform float uSuddenDeath;
    uniform float uVhsAmount;
    uniform float uVhsNoise;
    uniform float uVhsTrackPeriod;
    varying vec2 vUv;

    float hash(float n) {
      return fract(sin(n) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec2 center = vec2(0.5, 0.5);
      // * Aspect-correct radial distance so shock rings stay circular on widescreen.
      vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
      vec2 dirA = (uv - center) * aspect;
      float distA = length(dirA);
      vec2 dir = uv - center;
      float dist = length(dir);
      vec2 dirN = distA > 1e-4 ? dirA / distA : vec2(0.0, 1.0);

      // * KO shockwave (Shadertoy-style): expanding ring warps sample UVs + later prism edge.
      float shockRing = 0.0;
      if (uFlash > 0.001 && uShock < 0.999) {
        float radius = uShock * uShock * 0.92;
        float band = abs(distA - radius);
        float width = 0.028 + uShock * 0.04;
        shockRing = exp(-band * band / (width * width));
        float shockWarp = shockRing * uFlash * (0.012 * (1.0 - uShock * 0.55));
        uv += dirN * shockWarp / aspect;
      }

      // * Hard-hit mini-shock — smaller radius, cyan-white, no heavy warp.
      float hitRing = 0.0;
      if (uHitStrength > 0.001 && uHitShock < 0.999) {
        float radius = uHitShock * uHitShock * 0.58;
        float band = abs(distA - radius);
        float width = 0.022 + uHitShock * 0.03;
        hitRing = exp(-band * band / (width * width));
        float hitWarp = hitRing * uHitStrength * (0.006 * (1.0 - uHitShock * 0.5));
        uv += dirN * hitWarp / aspect;
      }

      // VHS: per-scanline micro-jitter + tracking band + rare hard "tear" (Storerooms).
      float trackBand = 0.0;
      float tear = 0.0;
      if (uVhsAmount > 0.001) {
        float line = floor(vUv.y * uResolution.y);
        float lineNoise = hash(line * 0.137 + floor(uTime * 47.0) * 3.117);
        uv.x += (lineNoise - 0.5) * (1.4 / uResolution.x) * uVhsAmount;

        float phase = mod(uTime, uVhsTrackPeriod);
        if (phase < 1.1) {
          float bandY = 1.0 - phase / 1.1;
          trackBand = (1.0 - smoothstep(0.0, 0.035, abs(vUv.y - bandY))) * uVhsAmount;
          uv.x += trackBand * (7.0 / uResolution.x);
        }

        // * Rare tracking tear: wider slice, bigger hold-frame displace (not always-on).
        // * Fires briefly ~3× less often than the soft tracking band.
        float tearClock = mod(uTime * 0.31 + 7.3, uVhsTrackPeriod * 1.65);
        if (tearClock < 0.28) {
          float tearY = fract(sin(floor(uTime * 0.31 + 7.3) * 12.9898) * 43758.5453);
          float tearW = 0.045 + 0.03 * hash(floor(uTime * 2.0));
          tear = (1.0 - smoothstep(0.0, tearW, abs(vUv.y - tearY))) * uVhsAmount;
          float tearAge = tearClock / 0.28;
          uv.x += tear * (22.0 / uResolution.x) * (1.0 - tearAge * 0.7);
          // * Mild vertical roll inside the tear.
          uv.y += tear * (3.0 / uResolution.y) * sin(uTime * 40.0);
        }
      }

      // VHS: slow chroma wobble rides the aberration strength (~±35% on a ~6s cycle).
      float aberration = uAberration * (1.0 + uVhsAmount * 0.35 * sin(uTime * 1.05));
      aberration += shockRing * uFlash * 0.018;
      aberration += hitRing * uHitStrength * 0.01;
      // * Tear gets a touch more prism (security cam glitch).
      aberration += tear * 0.012;
      vec2 offset = dist > 1e-4 ? normalize(dir) * dist * aberration : vec2(0.0);
      float r = texture2D(tDiffuse, uv + offset).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - offset).b;
      vec4 color = vec4(r, g, b, 1.0);

      float scanline = sin(gl_FragCoord.y * uScanlineDensity) * 0.018;
      color.rgb -= scanline;

      // VHS: faint luminance-only tape-noise floor + a soft lift inside the tracking band.
      if (uVhsAmount > 0.001) {
        float n = hash(dot(vUv * uResolution, vec2(0.129898, 0.78233)) + uTime * 60.0);
        color.rgb += (n - 0.5) * uVhsNoise * uVhsAmount;
        color.rgb += trackBand * 0.06;
        color.rgb += tear * 0.08;
        float mono = dot(color.rgb, vec3(0.299,0.587,0.114));
        color.rgb = mix(color.rgb, mono * vec3(0.86,1.07,0.98), 0.24 * uVhsAmount);
        vec2 frame = (min(vUv, 1.0-vUv) - 0.054) * uResolution;
        float bracket = step(0.0,min(frame.x,frame.y)) *
          (1.0-smoothstep(1.0,2.0,min(frame.x,frame.y))) * step(max(frame.x,frame.y),24.0);
        color.rgb = mix(color.rgb,vec3(0.87,0.98,0.91),bracket*0.6*uVhsAmount);
        float rec = 1.0-smoothstep(3.0,4.0,length((vUv-vec2(0.073,0.923))*uResolution));
        color.rgb = mix(color.rgb,vec3(0.98,0.12,0.06),rec*uVhsAmount*(0.75+0.25*sin(uTime*4.0)));
      }

      // * KO static burst on Storerooms — only while kill-flash is live (not always-on noise).
      if (uVhsAmount > 0.001 && uFlash > 0.001) {
        float sn = hash(dot(vUv * uResolution, vec2(0.271, 0.593)) + floor(uTime * 90.0));
        float lineSn = hash(floor(vUv.y * uResolution.y * 0.5) + floor(uTime * 30.0) * 1.7);
        float staticMix = uFlash * uVhsAmount * 0.72;
        color.rgb = mix(color.rgb, vec3(sn), staticMix * 0.55);
        // * Horizontal hold-lines during the KO static.
        color.rgb += (lineSn - 0.5) * staticMix * 0.12;
        // * Brief desat so it reads as tape, not rainbow noise.
        float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
        color.rgb = mix(color.rgb, vec3(luma), staticMix * 0.35);
      }

      // * ART-FILTER-1: uVignette == 0 does NOT mean "off" in the raw smoothstep — edge0
      // * (0.8) is above edge1 (0.5 * uVignette) at every shipping value, so the reversed
      // * interpolation keeps ~42% corner darkening even at 0. Fade the whole effect out
      // * below 0.5 instead. vigOn saturates at uVignette >= 0.5, so the Storerooms config
      // * (0.5), the shader default (1.2) and impact-pulse peaks are bit-identical to before;
      // * only the gated-off arenas and a decaying pulse on a 0 base ride the ramp, which is
      // * what keeps that decay from popping in its final frame.
      float vigOn = clamp(uVignette * 2.0, 0.0, 1.0);
      float vig = vigOn > 0.001
        ? mix(1.0, smoothstep(0.8, 0.5 * uVignette, dist * (uVignette * 0.5 + 0.5)), vigOn)
        : 1.0;
      // CINE-01. Match buildArcadeFxNode. Protect saturated team and warning
      // colors, leave black at zero and roll highlights gently into white.
      if (uGradeCurve.x > 0.0) {
        vec3 s = clamp(color.rgb, 0.0, 1.0);
        float y = dot(s, vec3(0.2126, 0.7152, 0.0722));
        float chroma = max(max(s.r, s.g), s.b) - min(min(s.r, s.g), s.b);
        float weight = 1.0 - 0.86 * smoothstep(0.34, 0.72, chroma);
        // Each rise ends before its fade starts, so rise * (1 - fade)
        // equals rise - fade for both the shadow and tint masks.
        float toe = smoothstep(0.006, 0.092, y) - smoothstep(0.11, 0.44, y);
        float curve = y * (1.0 - y) * (y * uGradeCurve.x + uGradeCurve.z)
                    + toe * uGradeCurve.y;
        // Compute the shared luminance correction once for all three channels.
        float correction = curve + y * (1.0 - uGradeCurve.w);
        vec3 graded = s * uGradeCurve.w + correction;
        if (uGradeTintEnabled > 0.0) {
          vec3 tint = uGradeShadows + uGradeTintDelta * smoothstep(0.27, 0.62, y);
          graded += tint * (smoothstep(0.005, 0.18, y) - smoothstep(0.66, 0.985, y));
        }
        // Below the highlight knee the roll-off is exactly the identity.
        if (max(max(graded.r, graded.g), graded.b) > 0.86) {
          vec3 tip = max(graded - 0.86, vec3(0.0));
          graded = min(graded, vec3(0.86)) + 0.14 * (1.0 - exp(-tip / 0.14));
        }
        color.rgb = mix(s, max(graded, vec3(0.0)), weight);
      }
      color.rgb *= vig;

      // Kill-confirm flash — brief lift toward white, strongest at screen center.
      float flashFalloff = 1.0 - smoothstep(0.15, 0.75, dist);
      color.rgb = mix(color.rgb, vec3(1.0), uFlash * 0.2 * flashFalloff);

      // * Thin magenta/cyan prism edge on the expanding KO shock.
      if (shockRing > 0.01) {
        vec3 prism = mix(vec3(1.0, 0.25, 0.85), vec3(0.25, 0.9, 1.0), fract(distA * 3.0 + uShock));
        color.rgb += prism * shockRing * uFlash * 0.55 * (1.0 - uShock * 0.35);
      }

      // * Hit ring — cooler cyan-white (reads as impact, not KO score).
      if (hitRing > 0.01) {
        vec3 hitPrism = mix(vec3(0.85, 0.95, 1.0), vec3(0.35, 0.85, 1.0), fract(distA * 4.0 + uHitShock));
        color.rgb += hitPrism * hitRing * uHitStrength * 0.42 * (1.0 - uHitShock * 0.4);
      }

      // * Sudden Death — edge-only red/magenta heat + slow danger rays (center stays clean).
      if (uSuddenDeath > 0.001) {
        float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float edgeGlow = 1.0 - smoothstep(0.0, 0.16, edgeDist);
        float pulse = 0.55 + 0.45 * sin(uTime * 3.4);
        float ang = atan(dirA.y, dirA.x);
        float rays = 0.5 + 0.5 * sin(ang * 10.0 + uTime * 2.2);
        rays = pow(clamp(rays, 0.0, 1.0), 3.0);
        float heat = edgeGlow * (0.55 + 0.45 * rays) * pulse * uSuddenDeath;
        color.rgb += vec3(1.0, 0.1, 0.32) * heat * 0.28;
        // * Very soft center desat lift so the frame holds its breath without hiding carts.
        color.rgb = mix(color.rgb, color.rgb * vec3(1.05, 0.92, 0.95), uSuddenDeath * 0.08 * (1.0 - edgeGlow));
      }

      // * Triangular-PDF dither at ±1 LSB of an 8-bit canvas. The dark arenas are mostly
      // * slow gradients (fog, bloom halos, sunset sky) that band into visible steps at
      // * 8 bits; noise at this amplitude breaks the steps without reading as grain.
      // * Static per pixel so a frozen harness frame stays deterministic. Gated off below
      // * one LSB so true black stays true black (art-direction Rule 3).
      float d0 = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      float d1 = fract(sin(dot(gl_FragCoord.xy, vec2(39.3468, 11.1353))) * 24634.6345);
      float ditherGate = step(1.0 / 255.0, max(color.r, max(color.g, color.b)));
      color.rgb += (d0 - d1) / 255.0 * ditherGate;

      gl_FragColor = color;
    }
  `,
};

/**
 * Applies the game's tone mapping + exposure to a renderer. Single source of truth so
 * the in-game composer (via OutputPass, which reads renderer.toneMapping) and the
 * customization cart preview (direct render) grade colors identically.
 *
 * The cart preview has no arena and keeps the default exposure.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {string} [levelId] Arena whose exposure budget to apply; omit for no-arena renderers.
 * @param {number} [baseExposure] Preview override before tone mapping.
 */
export function applyRendererColorGrading(renderer, levelId, baseExposure = resolveArenaExposure(levelId)) {
  const grade = resolveColorGrade(getDebugParams().tonemap, baseExposure);
  renderer.toneMapping = grade.toneMapping;
  baseExposures.set(renderer, grade.toneMappingExposure);
  applyBrightness(renderer);
}

/** Exposure of each renderer before the player's brightness. */
const baseExposures = new WeakMap();

/**
 * Scales the arena's exposure by the Brightness setting. Both renderers read it every frame.
 * @param {{ toneMappingExposure: number }} renderer
 */
export function applyBrightness(renderer) {
  const base = baseExposures.get(renderer);
  if (base === undefined) return;
  renderer.toneMappingExposure = base * settingsStore.getState().brightness / 100;
}

/**
 * Both renderers retain these vectors across arena and quality changes.
 * A zero contrast value bypasses the entire curve on ungraded arenas.
 * @param {{uniforms?: Record<string, {value: any}>} | null} arcadePass
 * @param {string} levelId
 */
export function applyArcadeColorGrade(arcadePass, levelId, tier = getQualityTier()) {
  const u = arcadePass?.uniforms;
  if (!u?.uGradeCurve) return;
  const approved = tier === "high" || tier === "ultra";
  const { nightGrade, sundialGrade, redRockGrade, checkoutGrade, storeroomsGrade, raveGrade } = getDebugParams();
  const skip = (levelId === "rooftop" && !(nightGrade ?? approved))
    || (levelId === "zanzibar" && !(sundialGrade ?? approved))
    || (levelId === "backrooms" && !(storeroomsGrade ?? approved));
  let grade = skip ? null : CONFIG.postFx.arenaGrade[levelId];
  if (levelId === "slickrockDivide" && (redRockGrade ?? approved)) grade = CONFIG.postFx.redRockGradePreview;
  if (levelId === "classicRecord" && (raveGrade ?? approved)) grade = CONFIG.postFx.raveGradePreview;
  if (levelId === "lastCheckout" && (checkoutGrade ?? approved)) grade = CONFIG.postFx.checkoutGradePreview;
  if (!grade) {
    u.uGradeCurve.value.set(0, 0, 0, 1);
    u.uGradeShadows.value.set(0, 0, 0);
    u.uGradeTintEnabled.value = 0;
    u.uGradeTintDelta.value.set(0, 0, 0);
    return;
  }
  // Fold 4 * ((y - 0.36) * contrast + midtones) into slope and offset
  // once per arena change. Both shaders evaluate y * slope + offset.
  const slope = 4 * grade.contrast;
  const offset = 4 * grade.midtones - 0.36 * slope;
  u.uGradeCurve.value.set(slope, grade.shadowLift, offset, grade.saturation);
  u.uGradeTintEnabled.value = grade.shadows.some(Boolean) || grade.highlights.some(Boolean) ? 1 : 0;
  u.uGradeShadows.value.fromArray(grade.shadows);
  // Both renderers interpolate from the shadow tint using this fixed difference.
  u.uGradeTintDelta.value.fromArray(grade.highlights).sub(u.uGradeShadows.value);
}

/**
 * Always start from an unadjusted exposure, including preview overrides.
 * @param {string} selection
 * @param {number} baseExposure
 */
export function resolveColorGrade(selection, baseExposure) {
  const agx = selection !== "aces";
  return {
    toneMapping: agx ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping,
    toneMappingExposure: agx ? Number((baseExposure * 1.06).toFixed(3)) : baseExposure,
  };
}

/**
 * Exposure budget for an arena, falling back to the no-arena default.
 * Single source of truth for both the boot grade and the per-level reapply.
 *
 * @param {string} [levelId]
 * @returns {number}
 */
export function resolveArenaExposure(levelId) {
  const fallback = CONFIG.postFx.arenaExposureDefault ?? 1.0;
  if (!levelId) return fallback;
  return CONFIG.postFx.arenaExposure?.[levelId] ?? fallback;
}

/**
 * Latched composer-bypass state for the frame loop's render path.
 *
 * Deliberately NOT read live from the quality knobs: flipping the render path
 * (composer RT vs direct-to-canvas) changes three.js's program cache key (tone
 * mapping moves in/out of the shaders), so the first frame on the new path
 * recompiles every scene program — a multi-second main-thread stall if it
 * happens on the game loop's next tick, before the quality-apply overlay has
 * painted. main.js flips this inside rebuildForQualityChange() after warming
 * the target path behind the overlay.
 */
let composerBypassActive = getQualityKnobs().composerBypass;

/** @returns {boolean} Whether the frame loop should skip the composer and render direct. */
export function isComposerBypassActive() {
  return composerBypassActive;
}

/** @param {boolean} active */
export function setComposerBypassActive(active) {
  composerBypassActive = active === true;
}

/**
 * True when the live game context is a software rasterizer (SwiftShader/WARP/
 * llvmpipe) — set during createRenderer. main.js surfaces a player-facing notice.
 */
let softwareRendererActive = false;
/** Unmasked renderer string that tripped the software classification (for the player notice). */
let softwareRendererName = "";

/** @returns {boolean} */
export function isSoftwareRendererActive() {
  return softwareRendererActive;
}

/**
 * The renderer string behind {@link isSoftwareRendererActive} — e.g. "Microsoft
 * Basic Render Driver" (no GPU driver / VM) vs "SwiftShader" (accel toggled off).
 * Lets the player notice name the adapter and point at the right fix. "" when
 * hardware-accelerated.
 * @returns {string}
 */
export function getSoftwareRendererName() {
  return softwareRendererName;
}

/**
 * Default compileAsync readiness poll budget. Callers may pass a shorter
 * `{ maxWaitMs }` (4th arg) — warm play-entry uses ~1.5s so the mode-entry
 * overlay cannot sit on a full multi-second poll when the arena was already
 * compiled during idle warm / menu attract (measured ~9.8s Solo hang).
 */
const COMPILE_ASYNC_DEFAULT_MAX_WAIT_MS = 4000;
/** Warm play-entry budget: arena programs already live; only carts + VFX anchors are new. */
export const COMPILE_ASYNC_WARM_PLAY_MAX_WAIT_MS = 1500;

/**
 * Three r185 `WebGLRenderer.compileAsync` polls `materialProperties.currentProgram.isReady()`.
 * When `currentProgram` is undefined (material never acquired a program, multi-pass
 * DoubleSide path edge cases, disposed mats still in the compile Set), that call throws
 * **Uncaught** inside `setTimeout` — so `await try/catch` around compileAsync never fires
 * and play/menu load hangs on a black screen ("Cannot read properties of undefined
 * (reading 'isReady')").
 *
 * Replace with a null-safe poll that drops materials without a program and always
 * resolves (deadline) so shader warm-up cannot block boot.
 *
 * Signature: `compileAsync(scene, camera, targetScene?, opts?: { maxWaitMs?: number })`.
 *
 * @param {THREE.WebGLRenderer} renderer
 */
export function patchSafeCompileAsync(renderer) {
  const compile = renderer.compile.bind(renderer);
  const properties = renderer.properties;
  const extensions = renderer.extensions;

  renderer.compileAsync = function safeCompileAsync(scene, camera, targetScene = null, opts = null) {
    /** @type {Set<THREE.Material>} */
    let materials;
    // * 3rd arg may be opts when callers skip targetScene: compileAsync(scene, camera, { maxWaitMs }).
    let target = targetScene;
    /** @type {{ maxWaitMs?: number } | null} */
    let options = opts && typeof opts === "object" ? opts : null;
    if (
      target
      && typeof target === "object"
      && !/** @type {{ isObject3D?: boolean }} */ (target).isObject3D
      && ("maxWaitMs" in /** @type {object} */ (target))
    ) {
      options = /** @type {{ maxWaitMs?: number }} */ (target);
      target = null;
    }
    const maxWaitMs =
      options && typeof options.maxWaitMs === "number" && Number.isFinite(options.maxWaitMs)
        ? Math.max(0, options.maxWaitMs)
        : COMPILE_ASYNC_DEFAULT_MAX_WAIT_MS;

    let compileMs = 0;
    const settleT0 = performance.now();
    try {
      // * PERF-WARM-1: this synchronous compile() is the whole cost of compileAsync — the
      // * poll below never blocks. On the Intel iGPU it's a ~3.3s single-frame freeze that
      // * overlaps the host-driven countdown. `mark` names it in longframe.spans; the event
      // * exposes whether KHR_parallel_shader_compile is present (if true + slow, the cost is
      // * ANGLE's CPU-bound GLSL→HLSL translation per program, not GPU link) and how many
      // * programs are being built in one frame.
      const t0 = performance.now();
      materials = mark("warm.compile", () => compile(scene, camera, target));
      compileMs = performance.now() - t0;
    } catch (err) {
      console.warn("[CartRave] renderer.compile failed during warm-up:", err);
      return Promise.resolve(scene);
    }
    let parallelCompileProbe = false;
    try {
      parallelCompileProbe = extensions.get("KHR_parallel_shader_compile") !== null;
    } catch {
      /* probe failed — leave false */
    }
    const materialsAtCompile = materials?.size ?? 0;
    if (compileMs >= 50) {
      recordDiagEvent("perf", "warmupCompile", {
        compileMs: Math.round(compileMs),
        materials: materialsAtCompile,
        parallelCompile: parallelCompileProbe,
      });
    }

    return new Promise((resolve) => {
      const deadline = performance.now() + maxWaitMs;
      // * WARM-IGPU-1 Phase 0 (H1 test): this promise resolving does NOT mean the programs
      // * are linked — it means "ready OR the budget expired". `play-shader-end` fires off
      // * this resolve, so a budget-expired settle is exactly the case where the remaining
      // * link cost gets deferred into the countdown (cap-206: 6.4s longtask after
      // * carts-ready). Reporting outcome + how many programs were still unready turns that
      // * inference into evidence.
      const settle = (outcome) => {
        const totalMs = performance.now() - settleT0;
        const remaining = materials?.size ?? 0;
        // * Report anything slow enough to matter, and ALWAYS report a budget-expired
        // * settle regardless of duration — that's the diagnostic signal for this card.
        if (totalMs >= 50 || outcome === "budget-expired") {
          recordDiagEvent("perf", "warmupSettle", {
            outcome,
            remaining,
            materials: materialsAtCompile,
            compileMs: Math.round(compileMs),
            pollMs: Math.round(totalMs - compileMs),
            totalMs: Math.round(totalMs),
            budgetMs: Math.round(maxWaitMs),
            parallelCompile: parallelCompileProbe,
            // * PROBE-WARM-RT-1: baseline program count after warmup settle.
            // * A climb after first KO (F8 mid-round) confirms RT-variant cache miss.
            programs: renderer.info.programs?.length ?? 0,
          });
        }
        resolve(scene);
      };

      function checkMaterialsReady() {
        try {
          // * Named span: `program.isReady()` is a GL call into ANGLE. If a driver links
          // * synchronously there instead of reporting completion, the poll tick IS the
          // * freeze — and today it lands in longframe.spans as unattributed
          // * "unknown|window" (cap-206's 6.4s stall carried only warm.compile:96).
          mark("warm.compilePoll", () => {
            // Many arena and cart materials share a program. Query the driver
            // once per program per tick. Re-read bindings on the next poll so
            // a swap or disposal between ticks is still respected.
            const ready = new Map();
            materials.forEach((material) => {
              const materialProperties = /** @type {{ currentProgram?: { isReady?: () => boolean } | null } | undefined} */ (
                properties.get(material)
              );
              const program = materialProperties?.currentProgram;
              // * Drop materials with no program — stock three would throw on program.isReady().
              if (!program || typeof program.isReady !== "function") {
                materials.delete(material);
                return;
              }
              if (ready.has(program)) {
                if (ready.get(program)) materials.delete(material);
                return;
              }
              // Three's WebGLProgram.destroy() clears the handle synchronously.
              // gl.isProgram() can flush hundreds of ms of queued shader work.
              const rawProgram = /** @type {{ program?: WebGLProgram } } */ (program).program;
              const done = !rawProgram || program.isReady();
              ready.set(program, done);
              if (done) materials.delete(material);
            });
          });
        } catch (err) {
          // * Never leave boot blocked on a poll-frame exception.
          console.warn("[CartRave] compileAsync readiness poll failed:", err);
          materials.clear();
        }

        if (materials.size === 0) {
          settle("ready");
          return;
        }
        if (performance.now() >= deadline) {
          settle("budget-expired");
          return;
        }
        setTimeout(checkMaterialsReady, 10);
      }

      try {
        if (extensions.get("KHR_parallel_shader_compile") !== null) {
          checkMaterialsReady();
        } else {
          setTimeout(checkMaterialsReady, 10);
        }
      } catch {
        // * Extension probe failed — still resolve after one tick.
        setTimeout(checkMaterialsReady, 10);
      }
    });
  };
}

/** @type {"webgl" | "webgpu"} Active renderer backend for diagnostics and tests (M4 GFX-02). */
let activeRendererBackend = "webgl";
/** @type {string | null} Reason WebGPU fell back to WebGL, or null when WebGL was requested / WebGPU succeeded. */
let webgpuFallbackReason = null;
/** @type {typeof import("./webgpu/webgpuBackend.js") | null} Cached dynamic WebGPU module once loaded. */
let webgpuBackendModule = null;

/**
 * @param {any} renderer
 * @returns {boolean}
 */
function isWebGpuRenderer(renderer) {
  return Boolean(renderer && renderer._isCartClashWebGpu === true);
}

/** @returns {"webgl" | "webgpu"} */
export function getActiveRendererBackend() {
  return activeRendererBackend;
}

/** @returns {string | null} */
export function getWebGpuFallbackReason() {
  return webgpuFallbackReason;
}

/**
 * Returns the TSL material/mirror factory table when WebGPU is active,
 * or `null` on the default WebGL path (0 KB WebGPU bundle overhead for WebGL).
 * @returns {typeof import("./webgpu/webgpuBackend.js").tsl | null}
 */
export function getWebGpuTsl() {
  return activeRendererBackend === "webgpu" ? (webgpuBackendModule?.tsl ?? null) : null;
}

/**
 * Returns the Cart Rave WebGPU Ultra FX module when WebGPU is active, or `null` on WebGL.
 * @returns {typeof import("./webgpu/cartRaveUltraFx.js") | null}
 */
export function getWebGpuUltraFx() {
  return activeRendererBackend === "webgpu" ? (webgpuBackendModule?.ultraFx ?? null) : null;
}

/**
 * Creates the WebGL renderer bound to the game canvas.
 *
 * Hard floor: when the context comes back as a software rasterizer (Chrome
 * blocklists weak/old GPUs and silently falls back to SwiftShader), force the
 * LOW session tier BEFORE the pixel-ratio/knob reads below — a persisted "high"
 * pref must never allocate DPR×2 HalfFloat render targets into system RAM
 * (that's the "the game crashed my friend's browser" failure).
 *
 * @param {HTMLCanvasElement} canvas Target canvas element.
 * @returns {THREE.WebGLRenderer}
 */
function createRenderer(canvas) {
  /** @type {THREE.WebGLRenderer} */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
  } catch (err) {
    // * Feeds the boot-error overlay (index.html) with something actionable
    // * instead of three's terse context failure.
    throw new Error(
      "WebGL couldn't start. Enable hardware acceleration in your browser settings "
        + "(Chrome/Edge: Settings → System → \"Use graphics acceleration\"), then reload.",
      { cause: err },
    );
  }

  // * Must run before any compileAsync (menu attract finalize / quality warm / play entry).
  patchSafeCompileAsync(renderer);
  // * Always start with shader error checking enabled (dev + initial warm-up).
  // * Production disables it only after play-entry warm-up settles (PORT-02B-SHADER).
  renderer.debug.checkShaderErrors = true;

  const gl = renderer.getContext();
  const rendererString = readRendererString(gl);

  // * GPU context-loss reporter. A mid-session context loss (driver TDR/reset, or the WARP
  // * software fallback caught 07-21) otherwise leaves NO timestamped trace — the renderer
  // * string silently changes and the tab just gets slow. Emit diag events so an F8 can pin
  // * a multi-second freeze to a GPU drop instead of guessing. recordDiagEvent is inert
  // * until ?diag installs the hub; the listeners are cheap to always attach. We do NOT
  // * preventDefault — three's own WebGLRenderer handler owns restore.
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      recordDiagEvent("perf", "gpucontextlost", { renderer: rendererString });
      // eslint-disable-next-line no-console
      console.warn("[CartRave] WebGL context LOST — the GPU dropped the rendering context.");
    },
    false,
  );
  canvas.addEventListener(
    "webglcontextrestored",
    () => {
      let restored = rendererString;
      try {
        restored = readRendererString(renderer.getContext());
      } catch {
        /* context may still be settling */
      }
      recordDiagEvent("perf", "gpucontextrestored", { renderer: restored });
      // eslint-disable-next-line no-console
      console.info("[CartRave] WebGL context restored →", restored);
    },
    false,
  );
  // * The live context's renderer string is the authoritative software signal; the
  // * probe arm exists only so DEV ?forcegpu=sw can exercise this path (devForcedProbe
  // * never creates a context). DEV-gated: in prod it would spin up a throwaway WebGL
  // * context at boot for zero extra signal on machines with a stored quality pref.
  const isSoftware =
    classifyGpuRendererString(rendererString) === "software"
    || (import.meta.env.DEV && probeGpu().gpuClass === "software");
  if (isSoftware) {
    softwareRendererActive = true;
    softwareRendererName = rendererString;
    setSessionQualityTier("low");
    setAutoQualitySoftwareFloor(true);
    console.warn(
      `[CartRave] Software WebGL detected ("${rendererString}") — forcing LOW quality for this session. `
        + "Enable hardware acceleration for the full experience.",
    );
  }

  {
    // * renderScale < 1 renders the drawing buffer sub-native and lets the browser upscale
    // * (CSS size unchanged) — LOW's last GPU lever after DPR 1 (run-5 Intel UHD host).
    // * effectivePixelRatio also applies the software-rasterizer absolute long-edge cap.
    renderer.setPixelRatio(
      effectivePixelRatio(window.innerWidth, window.innerHeight, softwareRendererActive),
    );
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(FOG_CONFIG.color, 1);
  applyRendererColorGrading(renderer);
  // * Contact grounding uses blob quads (contactShadows.js), not shadowMap — keeps GPU cost flat.
  // * PERF-RENDERINFO-1: register the renderer ref unconditionally (prod + dev) so the F8
  // * diagnostics overlay reads renderer.info in production too — it used to be DEV-only via
  // * __cartRavePerf. autoReset=false + the frameVisuals seam reset make info.render.*
  // * accumulate a full frame across all passes.
  setRendererRef(renderer);
  if (import.meta.env.DEV) {
    // * Dev-only perf probe: lets console tooling read renderer.info (draw calls, textures, programs).
    /** @type {any} */ (window).__cartRavePerf = { renderer };
  }
  activeRendererBackend = "webgl";
  return renderer;
}

/**
 * Creates the active game renderer: WebGL by default, or opt-in WebGPU (`?renderer=webgpu`,
 * M4 GFX-02) with automatic fallback to the shipping WebGLRenderer if `navigator.gpu` is
 * unavailable or WebGPU initialization fails.
 *
 * @param {HTMLCanvasElement} canvas Target canvas element.
 * @param {{
 *   requestedBackend?: "webgl" | "webgpu",
 *   loadWebGpuBackend?: () => Promise<typeof import("./webgpu/webgpuBackend.js")>,
 *   createWebGlFallback?: (canvas: HTMLCanvasElement) => any,
 * }} [opts]
 * @returns {Promise<any>}
 */
export async function createRendererAsync(canvas, opts = {}) {
  const dbg = getDebugParams();
  const explicitWebGl = typeof window !== "undefined"
    && new URLSearchParams(window.location.search || "").get("renderer")?.trim().toLowerCase() === "webgl";
  const wantWebGpuByTier = !explicitWebGl && getQualityTier() === "ultra";
  const requested = opts.requestedBackend ?? (dbg.renderer === "webgpu" || wantWebGpuByTier ? "webgpu" : "webgl");
  const fallbackFactory = opts.createWebGlFallback ?? createRenderer;
  webgpuFallbackReason = null;

  if (requested !== "webgpu") {
    activeRendererBackend = "webgl";
    return fallbackFactory(canvas);
  }

  try {
    const loader = opts.loadWebGpuBackend ?? (() => import("./webgpu/webgpuBackend.js"));
    const mod = await loader();
    const width = typeof window !== "undefined" ? window.innerWidth : 1280;
    const height = typeof window !== "undefined" ? window.innerHeight : 720;
    const pixelRatio = effectivePixelRatio(width, height, false);
    const renderer = await mod.createWebGpuRenderer(canvas, {
      pixelRatio,
      width,
      height,
      clearColor: FOG_CONFIG.color,
      ...resolveColorGrade(dbg.tonemap, resolveArenaExposure()),
      onDeviceLost: (info) => {
        const msg = info?.message || info?.reason || "unknown";
        recordDiagEvent("perf", "webgpudevicelost", { reason: msg });
        // eslint-disable-next-line no-console
        console.warn("[CartRave] WebGPU device LOST —", msg);
      },
    });
    webgpuBackendModule = mod;
    activeRendererBackend = "webgpu";
    setRendererRef(renderer);
    if (import.meta.env.DEV && typeof window !== "undefined") {
      /** @type {any} */ (window).__cartRavePerf = { renderer };
    }
    return renderer;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    webgpuFallbackReason = reason;
    webgpuBackendModule = null;
    activeRendererBackend = "webgl";
    // * Automatic recovery: if saved tier was "ultra", step session tier to "high" on WebGL.
    if (getQualityTier() === "ultra") {
      setSessionQualityTier("high");
    }
    recordDiagEvent("perf", "webgpu_fallback", { reason });
    // eslint-disable-next-line no-console
    console.warn(`[CartRave] WebGPU unavailable (${reason}) — falling back to WebGLRenderer.`);
    return fallbackFactory(canvas);
  }
}

/**
 * Creates the root Three.js scene with exponential fog.
 *
 * @returns {THREE.Scene}
 */
export function createScene() {
  const scene = new THREE.Scene();
  setupSceneFog(scene);
  return scene;
}

/**
 * Creates the perspective chase camera at the current window aspect ratio.
 *
 * @returns {THREE.PerspectiveCamera}
 */
function createCamera() {
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);
  return camera;
}

/** DPR at which the drawing buffer is dense enough that screen-space AA stops paying. */
const AA_DENSE_PIXEL_RATIO = 1.75;

/**
 * Picks the composer antialiasing path for a tier at a given drawing-buffer ratio.
 * MSAA wins over FXAA when the tier allows it; both switch off once pixels are dense.
 *
 * @param {import("./utils/qualityTiers.js").QualityKnobs} knobs
 * @param {number} pixelRatio Effective renderer pixel ratio.
 * @returns {{ msaaSamples: number, fxaa: boolean }}
 */
export function resolveComposerAntialias(knobs, pixelRatio) {
  if (!(pixelRatio < AA_DENSE_PIXEL_RATIO)) return { msaaSamples: 0, fxaa: false };
  const { ablate } = getDebugParams();
  const msaaAblated = ablate.has("msaa") || ablate.has("aa") || ablate.has("all");
  const msaaSamples = msaaAblated ? 0 : Math.max(0, Math.floor(knobs.msaaSamples ?? 0));
  return { msaaSamples, fxaa: msaaSamples === 0 && knobs.fxaa };
}

/**
 * Sets hardware multisampling on both composer ping-pong targets. Disposing a target
 * frees its GL storage; three re-allocates it at the new sample count on next bind.
 *
 * @param {EffectComposer | null | undefined} composer
 * @param {number} samples
 */
function applyComposerMsaa(composer, samples) {
  if (!composer || /** @type {any} */ (composer).isWebGpuPipeline) return;
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    if (!rt || rt.samples === samples) continue;
    rt.samples = samples;
    rt.dispose();
  }
}

/**
 * Raises every scene texture to at least the tier's anisotropy floor. Builders keep
 * their own higher values. Run at level load, before the warm-up render uploads maps.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {import("./utils/qualityTiers.js").QualityKnobs} [knobs]
 */
export function applySceneTextureAnisotropy(renderer, scene, knobs = getQualityKnobs()) {
  if (!renderer || !scene || !(knobs.anisotropy > 0)) return;
  const maxAniso = typeof renderer.capabilities?.getMaxAnisotropy === "function"
    ? renderer.capabilities.getMaxAnisotropy()
    : typeof /** @type {any} */ (renderer).getMaxAnisotropy === "function"
      ? /** @type {any} */ (renderer).getMaxAnisotropy()
      : 1;
  const target = Math.min(knobs.anisotropy, maxAniso);
  if (!(target > 1)) return;
  /** @type {Set<THREE.Texture>} */
  const seen = new Set();
  scene.traverse((obj) => {
    const mesh = /** @type {THREE.Mesh} */ (obj);
    if (!mesh.isMesh || !mesh.material) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) {
      for (const value of Object.values(mat)) {
        const tex = /** @type {THREE.Texture | null} */ (value);
        if (!tex || !tex.isTexture || seen.has(tex)) continue;
        seen.add(tex);
        // * Only mipmapped 2D maps benefit; render-target and cube textures are skipped.
        if (/** @type {any} */ (tex).isRenderTargetTexture || /** @type {any} */ (tex).isCubeTexture) continue;
        if (tex.minFilter !== THREE.LinearMipmapLinearFilter) continue;
        if (tex.anisotropy >= target) continue;
        tex.anisotropy = target;
        tex.needsUpdate = true;
      }
    }
  });
}

/**
 * Applies a quality tier's composer/renderer knobs for runtime quality changes
 * without rebuilding the physics world. The user's Post-FX toggle still gates
 * bloom/arcade on tiers that allow them.
 *
 * @param {import("three/examples/jsm/postprocessing/UnrealBloomPass.js").UnrealBloomPass | null} bloomPass
 * @param {import("three/examples/jsm/postprocessing/ShaderPass.js").ShaderPass | null} arcadePass
 * @param {import("three/examples/jsm/postprocessing/ShaderPass.js").ShaderPass | null} fxaaPass
 * @param {THREE.WebGLRenderer | null} renderer
 * @param {import("./utils/qualityMode.js").QualityTier} tier
 * @param {EffectComposer | null} [composer]
 * @param {{ bloomEnabled?: boolean, fxPassEnabled?: boolean }} [userFx] User Post-FX toggle state.
 */
export function applyComposerQualityTier(bloomPass, arcadePass, fxaaPass, renderer, tier, composer = null, userFx = {}) {
  const knobs = QUALITY_KNOBS[tier] ?? QUALITY_KNOBS.high;
  if (bloomPass) bloomPass.enabled = knobs.postFx && (userFx.bloomEnabled ?? true);
  if (arcadePass) arcadePass.enabled = knobs.postFx && (userFx.fxPassEnabled ?? true);
  syncHighAO(composer, tier, userFx.fxPassEnabled ?? true);
  syncArenaLighting(composer, tier, userFx.fxPassEnabled ?? true);
  syncMotionBlur(composer, tier);
  if (renderer) {
    // * knobs.renderScale (LOW 0.75) folds into the effective ratio so tier steps shrink
    // * the drawing buffer below native too — see qualityTiers.js. The session mul is
    // * the watchdog's below-LOW relief valve (run-6); the software long-edge cap folds
    // * in here too so a tier re-apply can't undo the potato floor.
    const pixelRatio = effectivePixelRatio(
      window.innerWidth, window.innerHeight, softwareRendererActive, knobs,
    );
    renderer.setPixelRatio(pixelRatio);
    if (composer) {
      // * EffectComposer caches its own _pixelRatio (from construction / the resize
      // * path's composer.setPixelRatio) — a bare setSize here kept every composer RT
      // * at the OLD DPR until the next window resize, so tier steps (user change,
      // * auto-quality watchdog) never actually shrank the bloom/scene buffers.
      // * setPixelRatio() re-runs setSize internally with the new ratio.
      composer.setPixelRatio(pixelRatio);
      composer.setSize(window.innerWidth, window.innerHeight);
    }
    // * Screen-space AA at high DPR is a full-screen cost for almost no gain (pixels already
    // * dense). High tiers use MSAA below that density; Medium keeps FXAA.
    const aa = resolveComposerAntialias(knobs, pixelRatio);
    applyComposerMsaa(composer, aa.msaaSamples);
    if (fxaaPass) {
      fxaaPass.enabled = aa.fxaa;
      const w = window.innerWidth;
      const h = window.innerHeight;
      fxaaPass.material.uniforms.resolution.value.set(
        1 / (w * pixelRatio),
        1 / (h * pixelRatio),
      );
    }
  } else if (fxaaPass) {
    fxaaPass.enabled = knobs.fxaa;
  }
}

/**
 * Reorders bloom relative to OutputPass in an existing composer's pass list.
 * @param {EffectComposer} composer
 * @param {import("three/examples/jsm/postprocessing/Pass.js").Pass} bloomPass
 * @param {import("three/examples/jsm/postprocessing/Pass.js").Pass} outputPass
 * @param {boolean} bloomAfter true = bloom runs AFTER tone-map (display-referred)
 */
function reorderBloomVsOutput(composer, bloomPass, outputPass, bloomAfter) {
  const bi = composer.passes.indexOf(bloomPass);
  const oi = composer.passes.indexOf(outputPass);
  if (bi < 0 || oi < 0) return;
  if (bi > oi === bloomAfter) return; // already in the requested order
  composer.removePass(bloomPass);
  const oiNow = composer.passes.indexOf(outputPass);
  composer.insertPass(bloomPass, bloomAfter ? oiNow + 1 : oiNow);
}

/**
 * Reconfigures an existing composer's bloom between the HDR pipeline (HalfFloat
 * mips, pre-tone-map, `resolveBloomConfig()`) and the display-referred pipeline
 * (UnsignedByte mips, post-tone-map, per-level display knobs).
 *
 * VFX-1: retain the byte fallback for the historical Storerooms flicker.
 * Auto selects HDR on approved High and Ultra arenas. Display forces the fallback.
 * Cheap no-op when already in the requested mode.
 *
 * @param {{ composer: EffectComposer, bloomPass: UnrealBloomPass, outputPass: import("three/examples/jsm/postprocessing/Pass.js").Pass }} parts
 * @param {"auto" | "hdr" | "display"} mode
 * @param {{ levelId?: string | null }} [opts] levelId picks neon vs Storerooms display knobs
 */
export function setBloomPipeline(parts, mode, opts = {}) {
  const { composer, bloomPass, outputPass } = parts;
  if (!composer || !bloomPass || !outputPass) return;
  const bp = /** @type {any} */ (bloomPass);
  const levelId = opts.levelId ?? null;
  const display = !useHdrBloom(mode, levelId);
  mode = display ? "display" : "hdr";
  const gpu = /** @type {any} */ (composer).isWebGpuPipeline;
  const targetType = display ? THREE.UnsignedByteType : THREE.HalfFloatType;

  if (gpu) {
    bp.selectMode(mode);
  } else if (bp.userData?.bloomMipType !== targetType) {
    rebuildBloomMipType(bloomPass, targetType);
    bp.userData = { ...(bp.userData || {}), bloomMipType: targetType };
  }

  const tune = getDebugParams().bloomTune;
  const base = display ? resolveDisplayBloomConfig(levelId) : resolveBloomConfig(levelId);
  const cfg = tune
    ? { ...base, ...Object.fromEntries(Object.entries(tune).filter(([, v]) => v !== undefined)) }
    : base;
  applyBloomSettings(bloomPass, cfg);
  const bloomScale = bp.userData?.bloomScale ?? 1;
  if (bloomScale < 1) {
    bloomPass.strength = cfg.strength * (CONFIG.postFx?.bloomHalfResStrengthMul ?? 1.2);
  }

  if (!gpu) reorderBloomVsOutput(composer, bloomPass, outputPass, display);
  bp.userData = { ...(bp.userData || {}), bloomPipelineMode: mode, bloomLevelId: levelId };

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log(
      `[bloomPipeline] ${mode} level=${levelId ?? "?"} — mips=${display && !gpu ? "UnsignedByte" : "HalfFloat"}, bloom ${display ? "after" : "before"} tone-map`,
      display
        ? { ...cfg, set: levelId === "backrooms" ? "storerooms" : "neon" }
        : { ...cfg, profile: getDebugParams().bloom },
    );
  }
}

/**
 * Builds the post-processing pipeline (render -> output/bloom -> fxaa -> arcade fx).
 *
 * POST-PROCESSING — recommended starting values (lock in CONFIG.postFx after tuning):
 * Pipeline order: RenderPass → output/bloom → FXAA → Arcade FX
 * toneMappingExposure: 0.88
 * bloom.strength: 0.67 | bloom.radius: 0.34 | bloom.threshold: 0.86 | bloom.smoothWidth: 0.055
 * arcade.aberration: 0.003 | arcade.scanlineDensity: 1.8 | arcade.vignette: 0.5
 * environment.intensity: 0.6 | environment.materialEnvMapIntensity: 0.4
 * fog.color: 0x0a0520 | fog.density: 0.0065
 * Dev live-tweak: npm run dev → add ?debug to URL or press H (see postFxDebug.js)
 *
 * @param {THREE.WebGLRenderer} renderer Active WebGL renderer.
 * @param {THREE.Scene} scene Root scene to render.
 * @param {THREE.PerspectiveCamera} camera Active camera.
 * @returns {{ composer: EffectComposer, bloomPass: UnrealBloomPass, arcadePass: ShaderPass, fxaaPass: ShaderPass, outputPass: OutputPass }}
 */
export function createComposer(renderer, scene, camera) {
  // Use the same arena rules at boot and on swaps.
  const dbg = getDebugParams();
  installLightingShaders();
  const bloomAfterOutput = !useHdrBloom(dbg.bloomPipe, dbg.level);
  const bloomType = bloomAfterOutput ? THREE.UnsignedByteType : null;
  // * Boot level from URL/bookmark if present so neon vs Storerooms knobs start right.
  const bootLevel = dbg.level;
  const baseBloom = bloomAfterOutput
    ? resolveDisplayBloomConfig(bootLevel)
    : resolveBloomConfig(bootLevel);
  const bloomTune = dbg.bloomTune;
  const bloomCfg = bloomTune
    ? {
        ...baseBloom,
        ...Object.fromEntries(Object.entries(bloomTune).filter(([, v]) => v !== undefined)),
      }
    : baseBloom;
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log(
      `[bloom] pipe=${bloomAfterOutput ? "display" : "hdr"} ${bloomAfterOutput ? "display-referred" : `HDR profile=${dbg.bloom}`}`,
      {
        threshold: bloomCfg.threshold,
        strength: bloomCfg.strength,
        radius: bloomCfg.radius,
        smoothWidth: bloomCfg.smoothWidth,
      },
    );
  }
  const bloomScale = CONFIG.postFx?.bloomHalfRes === false ? 1 : 0.5;
  const bloomStrengthMul = bloomScale < 1 ? (CONFIG.postFx?.bloomHalfResStrengthMul ?? 1.2) : 1;

  if (isWebGpuRenderer(renderer) && webgpuBackendModule) {
    const pixelRatio = renderer.getPixelRatio();
    const aa = resolveComposerAntialias(getQualityKnobs(), pixelRatio);
    const knobs = getQualityKnobs();
    const gtaoEnabled = knobs.postFx && !dbg.postmin && !dbg.ablate.has("gtao") && !dbg.ablate.has("all");
    return /** @type {any} */ (webgpuBackendModule.createWebGpuPipeline(renderer, scene, camera, {
      hdrBloom: !bloomAfterOutput,
      bloomCfg,
      bloomScale,
      bloomStrengthMul,
      arcadeCfg: CONFIG.postFx.arcade,
      bloomEnabled: knobs.postFx,
      arcadeEnabled: knobs.postFx,
      temporalAA: dbg.temporalAA && knobs === QUALITY_KNOBS.ultra,
      motionBlur: wantsMotionBlur(),
      fxaaEnabled: aa.fxaa,
      gtaoEnabled,
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio,
    }));
  }

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  renderPass.clearColor = new THREE.Color(getFogColor());
  composer.addPass(renderPass);
  syncHighAO(composer, getQualityTier());
  syncArenaLighting(composer, getQualityTier());

  // * Half-res bloom RTs (major bandwidth win). Strength compensated so the composite
  // * still reads like full-res neon. Arcade/VHS/flash already share one ShaderPass.
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(
      Math.max(1, Math.floor(window.innerWidth * bloomScale)),
      Math.max(1, Math.floor(window.innerHeight * bloomScale)),
    ),
    bloomCfg.strength * bloomStrengthMul,
    bloomCfg.radius,
    bloomCfg.threshold,
  );
  // A single non-finite RGB sample on Night Shift spread across five blur
  // levels. ANGLE still passed NaNs with isnan(), so test the exponent bits
  // before the luminance calculation. Finite highlights retain their full range.
  const highPass = bloomPass.materialHighPassFilter;
  highPass.fragmentShader = highPass.fragmentShader.replace(
    "float v = luminance",
    `if ( any( greaterThanEqual( floatBitsToUint( abs( texel.rgb ) ), uvec3( 0x7f800000u ) ) ) ) {
      gl_FragColor = vec4( 0.0 );
      return;
    }
    float v = luminance`,
  );
  applyBloomSettings(bloomPass, bloomCfg);
  // * Re-apply strength with half-res compensation (applyBloomSettings overwrites strength).
  if (bloomScale < 1) {
    bloomPass.strength = bloomCfg.strength * bloomStrengthMul;
  }
  bloomPass.enabled = getQualityKnobs().postFx;
  // * Stash scale so updateViewport can resize internal RTs.
  const initialMipType = bloomType != null ? bloomType : THREE.HalfFloatType;
  /** @type {any} */ (bloomPass).userData = {
    ...(/** @type {any} */ (bloomPass).userData || {}),
    bloomScale,
    // * Track mip type so setBloomPipeline() can skip a rebuild when already correct.
    bloomPipelineMode: bloomAfterOutput ? "display" : "hdr",
    bloomLevelId: bootLevel,
    bloomMipType: initialMipType,
  };
  // * UnrealBloomPass constructs HalfFloat mips by default — rebuild when we need bytes.
  if (initialMipType !== THREE.HalfFloatType) {
    rebuildBloomMipType(bloomPass, initialMipType);
  }

  // * OutputPass performs tone mapping + sRGB encoding. Without it the composer wrote
  // * linear working-space values straight to the canvas: renderer.toneMapping and
  // * toneMappingExposure were silent no-ops (three skips both when rendering into a
  // * render target), and mid-tones displayed darker/more saturated than authored.
  const outputPass = new OutputPass();

  // * Pass order. HDR split (?bloompipe=hdr): bloom thresholds linear HDR, then
  // * tone-map+encode, then FXAA + arcade FX on the display-referred LDR image.
  // * Display pipe (the VFX-1 fix): tone-map FIRST, then bloom on the
  // * already-0..1 image — so the UnsignedByte bloom mips (which fix the flicker)
  // * receive clamped values and don't blow HDR highlights into plastic halos the
  // * way pre-tonemap byte bloom does.
  if (bloomAfterOutput) {
    composer.addPass(outputPass);
    composer.addPass(bloomPass);
  } else {
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
  }

  const arcadeCfg = CONFIG.postFx.arcade;
  const arcadePass = new ShaderPass(ArcadeFxShader);
  arcadePass.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
  arcadePass.uniforms.uAberration.value = arcadeCfg.aberration;
  arcadePass.uniforms.uScanlineDensity.value = arcadeCfg.scanlineDensity;
  arcadePass.uniforms.uVignette.value = arcadeCfg.vignette;
  arcadePass.enabled = getQualityKnobs().postFx;

  const fxaaPass = new ShaderPass(FXAAShader);
  const pixelRatio = renderer.getPixelRatio();
  fxaaPass.material.uniforms.resolution.value.set(
    1 / (window.innerWidth * pixelRatio),
    1 / (window.innerHeight * pixelRatio),
  );
  // * Same rule as applyComposerQualityTier: MSAA on High tiers, FXAA otherwise, neither when dense.
  const aa = resolveComposerAntialias(getQualityKnobs(), pixelRatio);
  applyComposerMsaa(composer, aa.msaaSamples);
  fxaaPass.enabled = aa.fxaa;
  composer.addPass(fxaaPass);
  composer.addPass(arcadePass);

  return { composer, bloomPass, arcadePass, fxaaPass, outputPass };
}

/**
 * Resizes renderer, camera projection, and composer to the current window dimensions.
 *
 * @param {THREE.WebGLRenderer|null|undefined} renderer WebGL renderer.
 * @param {THREE.PerspectiveCamera|null|undefined} camera Perspective camera.
 * @param {EffectComposer|null|undefined} composer Post-processing composer.
 * @param {ShaderPass|null|undefined} arcadePass Arcade FX shader pass.
 * @param {ShaderPass|null|undefined} fxaaPass FXAA shader pass.
 */
export function updateViewport(renderer, camera, composer, arcadePass, fxaaPass, bloomPass = null) {
  // * Layout viewport (window.inner*) — not visualViewport. Using the visual
  // * size would desync a position:fixed full-bleed canvas when iOS offsets
  // * the visual viewport under the URL bar; HUD density uses dvh instead.
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w < 1 || h < 1) return;

  // * Skip no-op resizes (same CSS pixel box + pixel ratio). Repeated setSize
  // * rebuilds composer RTs and can hitch hard when visualViewport spam reaches here.
  const pr = renderer && typeof renderer.getPixelRatio === "function" ? renderer.getPixelRatio() : 1;
  const prev = /** @type {{ _crW?: number, _crH?: number, _crPr?: number } | null} */ (renderer);
  if (prev && prev._crW === w && prev._crH === h && prev._crPr === pr) {
    if (camera) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    return;
  }
  if (prev) {
    prev._crW = w;
    prev._crH = h;
    prev._crPr = pr;
  }

  if (renderer) renderer.setSize(w, h);
  if (camera) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  if (composer) composer.setSize(w, h);

  if (arcadePass) arcadePass.uniforms.uResolution.value.set(w, h);

  // * Keep half-res bloom RTs in sync with the window (UnrealBloomPass.resolution).
  if (bloomPass) {
    const scale = /** @type {any} */ (bloomPass).userData?.bloomScale ?? 0.5;
    if (bloomPass.resolution) {
      bloomPass.resolution.set(
        Math.max(1, Math.floor(w * scale)),
        Math.max(1, Math.floor(h * scale)),
      );
    }
  }

  if (fxaaPass && renderer) {
    const pixelRatio = renderer.getPixelRatio();
    // * Re-evaluate the DPR gate on resize too: dragging the window between a
    // * DPR-1 and DPR-2 monitor changes the effective ratio without a tier change,
    // * and FXAA at high DPR is a full-screen pass for almost no AA gain. Mirrors
    // * applyComposerQualityTier; the user Post-FX toggle doesn't gate FXAA.
    // * Visual-QA ablation must keep winning (resize used to leave `enabled` alone).
    const dbg = getDebugParams();
    const fxaaAblated =
      dbg.postmin || dbg.ablate.has("fxaa") || dbg.ablate.has("aa") || dbg.ablate.has("all");
    const aa = resolveComposerAntialias(getQualityKnobs(), pixelRatio);
    applyComposerMsaa(composer, aa.msaaSamples);
    if (!fxaaAblated) fxaaPass.enabled = aa.fxaa;
    fxaaPass.material.uniforms.resolution.value.set(
      1 / (w * pixelRatio),
      1 / (h * pixelRatio),
    );
  }
}

/**
 * Disposes WebGL resources held by the renderer.
 *
 * @param {THREE.WebGLRenderer|null|undefined} renderer WebGL renderer to dispose.
 */
function disposeRenderer(renderer) {
  if (!renderer) return;
  renderer.dispose();
}

/**
 * ! REQUIRED VRAM cleanup utility — intentionally retained for future use.
 *   Not currently called in any codepath, but must be available when
 *   post-processing teardown (quality toggles, scene disposal) is wired up.
 *
 * Disposes render targets and passes owned by the effect composer.
 *
 * @public Excluded from knip's unused-export report (see comment above).
 * @param {EffectComposer|null|undefined} composer Post-processing composer to dispose.
 */
export function disposeComposer(composer) {
  if (!composer) return;
  if (Array.isArray(composer.passes)) {
    for (const pass of composer.passes) {
      const p = /** @type {any} */ (pass);
      if (p.material) p.material.dispose?.();
      if (p.dispose) p.dispose();
    }
  }
  composer.renderTarget1?.dispose();
  composer.renderTarget2?.dispose();
  composer.dispose();
}
