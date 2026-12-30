/**
 * Subtle optical depth-based tilt-shift for the live victory podium shot.
 *
 * Computes the exact camera-space depth band enclosing all four podium stands,
 * carts, place labels, and nameplates on every frame (moving pullback, skipped
 * shot, wide and narrow/stacked receipt layouts, all six arenas). Keeps every
 * podium subject and all DOM/canvas UI razor sharp while gradually feathering
 * foreground floor and distant arena scenery into optical bokeh.
 *
 * WebGL2 pass runs pre-bloom/pre-OutputPass using the composer's retained scene
 * depth texture, early-outs with zero GPU work outside the podium shot, avoids
 * non-MSAA framebuffer feedback loops, and pre-compiles via warmComposer() so
 * entering the podium causes no first-use shader stall.
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { settingsStore } from "../stores/settingsStore.js";
import { getDebugParams } from "../utils/debugParams.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";

/** Default optical tuning (fractions of viewport height & stage-scaled metres). */
export const PODIUM_TILT_SHIFT_CONFIG = Object.freeze({
  maxBlurNorm: 0.0092,
  nearStrength: 0.88,
  farStrength: 1.0,
  tiltBias: 0.12,
  nearMargin: 0.55,
  farMargin: 1.15,
  nearFeather: 4.8,
  farFeather: 18.0,
});

// Scratch vectors/matrices to avoid per-frame allocations.
const _corner = new THREE.Vector3();
const _worldToView = new THREE.Matrix4();

/** Shared optical state read by WebGL PodiumTiltShiftPass and WebGPU TSL sync. */
const _state = {
  active: false,
  /** @type {THREE.PerspectiveCamera | null} */
  camera: null,
  focusNear: 12,
  focusFar: 22,
  nearFeather: 6.2,
  farFeather: 18.0,
  strength: 0,
  maxBlurNorm: PODIUM_TILT_SHIFT_CONFIG.maxBlurNorm,
  nearStrength: PODIUM_TILT_SHIFT_CONFIG.nearStrength,
  farStrength: PODIUM_TILT_SHIFT_CONFIG.farStrength,
  tiltBias: PODIUM_TILT_SHIFT_CONFIG.tiltBias,
};

/**
 * Pure solver computing the view-space sharp depth band around all four podium
 * columns (decks, front placards, and mounted carts).
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {THREE.Object3D} stage
 * @param {Array<{ column: THREE.Object3D, height: number }>} columns
 * @returns {{ focusNear: number, focusFar: number, nearFeather: number, farFeather: number } | null}
 */
export function computePodiumFocusBand(camera, stage, columns) {
  if (!camera || !stage || !Array.isArray(columns) || columns.length === 0) return null;
  camera.updateMatrixWorld();
  stage.updateMatrixWorld(true);
  const scale = Math.max(0.25, Math.abs(stage.scale?.x || 1));
  const nearClip = Math.max(0.05, camera.near || 0.1);
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const entry of columns) {
    const col = entry?.column;
    if (!col) continue;
    const h = Number.isFinite(entry.height) ? entry.height : 2.64;
    _worldToView.multiplyMatrices(camera.matrixWorldInverse, col.matrixWorld);
    // Cover full deck width, full vertical extent (skirt bottom to cart top + crown),
    // and full depth (back edge through front placard + cart nose).
    for (const lx of [-1.85, 1.85]) {
      for (const ly of [-h, 2.65]) {
        for (const lz of [-1.65, 1.65]) {
          _corner.set(lx, ly, lz).applyMatrix4(_worldToView);
          const vz = -_corner.z;
          if (vz > nearClip) {
            if (vz < minZ) minZ = vz;
            if (vz > maxZ) maxZ = vz;
          }
        }
      }
    }
  }

  if (!Number.isFinite(minZ) || !Number.isFinite(maxZ) || maxZ <= minZ) return null;
  const cfg = PODIUM_TILT_SHIFT_CONFIG;
  const focusNear = Math.max(nearClip + 0.1, minZ - cfg.nearMargin * scale);
  const focusFar = Math.max(focusNear + 0.5, maxZ + cfg.farMargin * scale);
  return {
    focusNear,
    focusFar,
    nearFeather: cfg.nearFeather * scale,
    farFeather: cfg.farFeather * scale,
  };
}

/**
 * Updates the active podium tilt-shift state for the current podium frame.
 *
 * @param {THREE.PerspectiveCamera | null} camera
 * @param {THREE.Object3D | null} stage
 * @param {Array<{ column: THREE.Object3D, height: number }> | null} columns
 * @param {{ enabled?: boolean, strength?: number }} [options]
 */
export function updatePodiumTiltShift(camera, stage, columns, options = {}) {
  const enabled = options.enabled !== false;
  const strength = THREE.MathUtils.clamp(options.strength ?? 1, 0, 1);
  if (!enabled || strength <= 0.001 || !camera || !stage || !columns?.length) {
    clearPodiumTiltShift();
    return;
  }
  const band = computePodiumFocusBand(camera, stage, columns);
  if (!band) {
    clearPodiumTiltShift();
    return;
  }
  _state.active = true;
  _state.camera = camera;
  _state.focusNear = band.focusNear;
  _state.focusFar = band.focusFar;
  _state.nearFeather = band.nearFeather;
  _state.farFeather = band.farFeather;
  _state.strength = strength;
}

/** Clears podium tilt-shift immediately so normal rendering is restored. */
export function clearPodiumTiltShift() {
  _state.active = false;
  _state.camera = null;
  _state.strength = 0;
}

/**
 * Returns the active podium tilt-shift state if and only if the supplied camera
 * is actively rendering the live podium stage and Post-FX is enabled.
 *
 * @param {THREE.PerspectiveCamera | null | undefined} camera
 */
export function getPodiumTiltShiftState(camera) {
  if (!_state.active || _state.strength <= 0.001) return null;
  if (camera && _state.camera && _state.camera !== camera) return null;
  if (camera?.userData) {
    if (camera.userData.cameraMode !== "cinematic_podium") return null;
    if (!camera.userData.cinematicState?.onStage) return null;
  }
  if (settingsStore.getState().fxPassEnabled === false) return null;
  return _state;
}

const vertexShader = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// 16-tap Vogel spiral bokeh disc with foreground-aware bilateral edge protection.
// Keeps every pixel inside [focusNear, focusFar] untouched and prevents sharp
// foreground carts or stands from haloing into blurred background scenery.
const fragmentShader = /* glsl */ `
  precision highp float;
  layout(location = 0) out vec4 outColor;

  uniform sampler2D tDiffuse;
  uniform highp sampler2D tDepth;
  uniform vec4 uFocus;       // focusNear, focusFar, nearFeather, farFeather
  uniform vec4 uParams;      // maxBlurNorm, nearStrength, farStrength, tiltBias
  uniform vec2 uClip;        // cameraNear, cameraFar
  uniform vec2 uResolution;  // width, height
  uniform float uStrength;

  in vec2 vUv;

  float viewDistance(float depth) {
    return (uClip.x * uClip.y) / mix(uClip.y, uClip.x, depth);
  }

  float signedCoc(float viewZ) {
    float nearRaw = 1.0 - smoothstep(uFocus.x - uFocus.z, uFocus.x, viewZ);
    float farRaw = smoothstep(uFocus.y, uFocus.y + uFocus.w, viewZ);
    float nearC = nearRaw * nearRaw * (1.5 - 0.5 * nearRaw) * uParams.y;
    float farC = farRaw * (0.65 + 0.35 * farRaw) * uParams.z;
    return farC - nearC;
  }

  void main() {
    vec4 center = texture(tDiffuse, vUv);
    float centerDepth = texture(tDepth, vUv).r;
    float centerViewZ = viewDistance(centerDepth);
    float coc = signedCoc(centerViewZ);
    float absCoc = abs(coc);

    // Every podium stand, cart, place label, and nameplate sits inside
    // [focusNear, focusFar] where absCoc == 0: leave those pixels untouched.
    if (absCoc < 0.015 || uStrength < 0.001) {
      outColor = center;
      return;
    }

    // Subtle Scheimpflug vertical feather bias applied strictly outside the sharp band.
    float vertFactor = clamp(1.0 + uParams.w * (abs(vUv.y - 0.5) * 2.0 - 0.35), 0.85, 1.18);
    float radius = absCoc * vertFactor * uParams.x * uStrength;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 radiusUv = vec2(radius / aspect, radius);

    bool isFar = coc > 0.0;
    vec3 sum = center.rgb;
    float totalW = 1.0;

    // 16-tap Vogel spiral (golden angle = 2.39996323 rad) for circular bokeh.
    const float GA = 2.39996323;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 16.0);
      float theta = fi * GA;
      vec2 offset = vec2(cos(theta), sin(theta)) * (r * radiusUv);
      vec2 tapUv = clamp(vUv + offset, vec2(0.001), vec2(0.999));
      float tapViewZ = viewDistance(texture(tDepth, tapUv).r);
      float tapCoc = signedCoc(tapViewZ);

      float w = isFar
        ? smoothstep(0.02, 0.25, tapCoc)
        : smoothstep(0.02, 0.22, -tapCoc);

      if (w > 0.001) {
        sum += texture(tDiffuse, tapUv).rgb * w;
        totalW += w;
      }
    }

    outColor = vec4(sum / totalW, center.a);
  }
`;

const copyFragmentShader = /* glsl */ `
  precision highp float;
  layout(location = 0) out vec4 outColor;
  uniform sampler2D tDiffuse;
  in vec2 vUv;
  void main() {
    outColor = texture(tDiffuse, vUv);
  }
`;

/**
 * WebGL2 EffectComposer pass for optical podium tilt-shift.
 */
export class PodiumTiltShiftPass extends Pass {
  /**
   * @param {any} composer
   * @param {THREE.PerspectiveCamera} camera
   */
  constructor(composer, camera) {
    super();
    this.composer = composer;
    this.camera = camera;
    this.isPodiumTiltShiftPass = true;
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uFocus: { value: new THREE.Vector4(12, 22, 6.2, 18) },
      uParams: { value: new THREE.Vector4(
        PODIUM_TILT_SHIFT_CONFIG.maxBlurNorm,
        PODIUM_TILT_SHIFT_CONFIG.nearStrength,
        PODIUM_TILT_SHIFT_CONFIG.farStrength,
        PODIUM_TILT_SHIFT_CONFIG.tiltBias,
      ) },
      uClip: { value: new THREE.Vector2(0.1, 1000) },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uStrength: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.copyMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader: copyFragmentShader,
      uniforms: { tDiffuse: { value: null } },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.material);
    /** @type {THREE.WebGLRenderTarget | null} Allocated lazily only on non-MSAA odd-swap frames. */
    this.fallbackTarget = null;
    this.needsSwap = false;
  }

  /**
   * Exposes both materials to warmComposer() so neither can stall on first use.
   * @returns {THREE.ShaderMaterial[]}
   */
  warmupMaterials() {
    return [this.material, this.copyMaterial];
  }

  /** @param {number} width @param {number} height */
  setSize(width, height) {
    this.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
    if (this.fallbackTarget) {
      this.fallbackTarget.setSize(Math.max(1, width), Math.max(1, height));
    }
  }

  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.WebGLRenderTarget} writeBuffer
   * @param {THREE.WebGLRenderTarget} readBuffer
   */
  render(renderer, writeBuffer, readBuffer) {
    this.needsSwap = false;
    const state = getPodiumTiltShiftState(this.camera);
    if (!state) return;

    // Locate the buffer that holds the untouched scene depth attachment.
    let swaps = 0;
    for (const pass of this.composer.passes) {
      if (pass === this) break;
      if (pass.enabled && pass.needsSwap) swaps += 1;
    }
    const drawn = swaps % 2 ? writeBuffer : readBuffer;
    if (!drawn?.depthTexture) return;

    const u = this.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = drawn.depthTexture;
    u.uFocus.value.set(state.focusNear, state.focusFar, state.nearFeather, state.farFeather);
    u.uParams.value.set(state.maxBlurNorm, state.nearStrength, state.farStrength, state.tiltBias);
    u.uClip.value.set(this.camera.near || 0.1, this.camera.far || 1000);
    u.uResolution.value.set(Math.max(1, readBuffer.width), Math.max(1, readBuffer.height));
    u.uStrength.value = state.strength;

    const autoClear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      // Avoid a WebGL2 framebuffer feedback loop when depth lives on non-MSAA writeBuffer.
      const feedbackRisk = drawn === writeBuffer && !writeBuffer.samples;
      if (!feedbackRisk) {
        this.needsSwap = true;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this.quad.material = this.material;
        this.quad.render(renderer);
      } else {
        if (!this.fallbackTarget) {
          this.fallbackTarget = new THREE.WebGLRenderTarget(readBuffer.width, readBuffer.height, {
            type: THREE.HalfFloatType,
            depthBuffer: false,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
          });
        } else if (this.fallbackTarget.width !== readBuffer.width || this.fallbackTarget.height !== readBuffer.height) {
          this.fallbackTarget.setSize(readBuffer.width, readBuffer.height);
        }
        renderer.setRenderTarget(this.fallbackTarget);
        this.quad.material = this.material;
        this.quad.render(renderer);
        // Copy result back onto readBuffer (depth stays untouched on writeBuffer).
        this.copyMaterial.uniforms.tDiffuse.value = this.fallbackTarget.texture;
        renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
        this.quad.material = this.copyMaterial;
        this.quad.render(renderer);
        this.needsSwap = false;
      }
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  dispose() {
    this.fallbackTarget?.dispose();
    this.fallbackTarget = null;
    this.material.dispose();
    this.copyMaterial.dispose();
    this.quad.dispose();
  }
}

/**
 * Installs or removes the WebGL2 PodiumTiltShiftPass cleanly after HighAO and
 * ArenaLightingPass (before BloomPass and OutputPass) on High when scene depth
 * is active. Borrows the composer's depth texture without retaining it past AO
 * or arena lighting teardown. No-op on WebGPU pipelines (which use
 * `podiumTiltShiftTsl.js`).
 *
 * @param {any} composer
 * @param {import("../utils/qualityMode.js").QualityTier} tier
 * @param {boolean} [postFx]
 */
export function syncPodiumTiltShift(composer, tier, postFx = true) {
  if (!composer?.passes || composer.isWebGpuPipeline) return;
  const dbg = getDebugParams();
  const hasDepthPath = dbg.ao || dbg.volumetrics || dbg.reflections;
  const active = tier === "high" && postFx && hasDepthPath && !dbg.postmin && !dbg.ablate.has("all");
  const current = composer.passes.find(pass => pass instanceof PodiumTiltShiftPass);
  if (current) current.enabled = active;
  if (isLiveQualityStep()) return;
  if (!active) {
    if (!current) return;
    composer.removePass(current);
    current.dispose();
    return;
  }
  // Place right after RenderPass, HighAO, and ArenaLightingPass (before Bloom/Output).
  let insertAt = 1;
  while (insertAt < composer.passes.length) {
    const p = composer.passes[insertAt];
    if (p?.ao || p?.march) insertAt += 1;
    else break;
  }
  if (current && composer.passes[insertAt] === current) return;
  if (current) composer.removePass(current);
  const camera = composer.passes[0]?.camera;
  if (!camera) return;
  composer.insertPass(current ?? new PodiumTiltShiftPass(composer, camera), insertAt);
}
