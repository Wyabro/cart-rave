/**
 * WebGPU TSL optical podium tilt-shift.
 *
 * Matches the WebGL2 PodiumTiltShiftPass math (16-tap Vogel spiral bokeh disc,
 * exact podium depth band protection, foreground-aware bilateral weighting,
 * subtle Scheimpflug tilt feathering). Compiled once into the existing pipeline
 * with an `If (active > 0.5)` guard so gameplay pays zero extra render passes
 * and entering the podium incurs zero pipeline compilation stalls.
 */
import * as THREE from "three";
import {
  Fn,
  If,
  abs,
  clamp,
  float,
  getViewPosition,
  int,
  max,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { PODIUM_TILT_SHIFT_CONFIG, getPodiumTiltShiftState } from "./podiumTiltShift.js";
import { getQualityTier } from "../utils/qualityMode.js";

/** @param {any} v */
const node = v => v;

/** Precomputed 16-tap Vogel spiral offsets (unit disc, golden angle = 2.39996323 rad). */
const VOGEL_TAPS = Array.from({ length: 16 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 16);
  const theta = i * 2.39996323;
  return [Math.cos(theta) * r, Math.sin(theta) * r];
});

/**
 * Reads mip level 0 of a pass texture (required for WebGPU depth textures).
 * @param {any} texNode
 * @param {any} at
 */
function sampleLevel0(texNode, at) {
  const read = texNode.sample(at);
  read.levelNode = int(0);
  return node(read);
}

/**
 * Allocates the TSL uniform nodes shared across WebGPU output graphs.
 */
export function createPodiumTiltShiftUniforms() {
  return {
    active: uniform(0.0),
    strength: uniform(0.0),
    focus: uniform(new THREE.Vector4(12, 22, 6.2, 18)),
    params: uniform(new THREE.Vector4(
      PODIUM_TILT_SHIFT_CONFIG.maxBlurNorm,
      PODIUM_TILT_SHIFT_CONFIG.nearStrength,
      PODIUM_TILT_SHIFT_CONFIG.farStrength,
      PODIUM_TILT_SHIFT_CONFIG.tiltBias,
    )),
    unproject: uniform(new THREE.Matrix4()),
    resolution: uniform(new THREE.Vector2(1280, 720)),
  };
}

/**
 * Syncs WebGPU uniforms from the active podium tilt-shift state before each frame.
 *
 * @param {ReturnType<typeof createPodiumTiltShiftUniforms>} uTilt
 * @param {THREE.PerspectiveCamera} camera
 * @param {any} renderer
 */
export function syncPodiumTiltShiftUniforms(uTilt, camera, renderer) {
  const tier = getQualityTier();
  const state = (tier === "ultra" || tier === "high") && getPodiumTiltShiftState(camera);
  if (!state) {
    uTilt.active.value = 0.0;
    uTilt.strength.value = 0.0;
    return;
  }
  uTilt.active.value = 1.0;
  uTilt.strength.value = state.strength;
  uTilt.focus.value.set(state.focusNear, state.focusFar, state.nearFeather, state.farFeather);
  uTilt.params.value.set(state.maxBlurNorm, state.nearStrength, state.farStrength, state.tiltBias);
  uTilt.unproject.value.copy(camera.projectionMatrixInverse);
  if (renderer?.getDrawingBufferSize) {
    renderer.getDrawingBufferSize(uTilt.resolution.value);
  }
}

/**
 * Apply the focus band in linear light before grading and bloom.
 * @param {any} sceneColor
 * @param {(at: any) => any} sample
 * @param {any} depthTexNode
 * @param {ReturnType<typeof createPodiumTiltShiftUniforms>} uTilt
 */
export function applyPodiumTiltShiftTsl(sceneColor, sample, depthTexNode, uTilt) {
  return Fn(() => {
    const color = vec4(sceneColor).toVar();
    If(uTilt.active.greaterThan(0.5), () => {
      color.rgb.assign(focusRgb(sample, depthTexNode, uTilt, uv(), color.rgb));
    });
    return color;
  })();
}

/**
 * @param {(at: any) => any} sample
 * @param {any} depthTexNode
 * @param {ReturnType<typeof createPodiumTiltShiftUniforms>} uTilt
 * @param {any} sampleUv
 * @param {any} baseRgb
 */
function focusRgb(sample, depthTexNode, uTilt, sampleUv, baseRgb) {
  return Fn(() => {
    const out = vec3(baseRgb).toVar();

    const viewDist = (/** @type {any} */ at) => {
      const d = sampleLevel0(depthTexNode, at).r;
      return node(getViewPosition(at, d, uTilt.unproject)).z.negate();
    };

    const signedCoc = (/** @type {any} */ viewZ) => {
      const nearRaw = float(1.0).sub(smoothstep(uTilt.focus.x.sub(uTilt.focus.z), uTilt.focus.x, viewZ));
      const farRaw = smoothstep(uTilt.focus.y, uTilt.focus.y.add(uTilt.focus.w), viewZ);
      const nearC = nearRaw.mul(nearRaw).mul(float(1.5).sub(nearRaw.mul(0.5))).mul(uTilt.params.y);
      const farC = farRaw.mul(float(0.65).add(farRaw.mul(0.35))).mul(uTilt.params.z);
      return farC.sub(nearC);
    };

    const centerCoc = signedCoc(viewDist(sampleUv)).toVar();
    const absCoc = abs(centerCoc).toVar();

    If(absCoc.greaterThan(0.015).and(uTilt.strength.greaterThan(0.001)), () => {
      const vertFactor = clamp(
        float(1.0).add(uTilt.params.w.mul(abs(sampleUv.y.sub(0.5)).mul(2.0).sub(0.35))),
        0.85,
        1.18,
      );
      const radius = absCoc.mul(vertFactor).mul(uTilt.params.x).mul(uTilt.strength);
      const aspect = uTilt.resolution.x.div(max(uTilt.resolution.y, float(1.0)));
      const radiusUv = vec2(radius.div(aspect), radius).toVar();
      const isFar = centerCoc.greaterThan(0.0);

      const sum = vec3(out).toVar();
      const totalW = float(1.0).toVar();

      for (const [ox, oy] of VOGEL_TAPS) {
        const tapUv = clamp(sampleUv.add(vec2(ox, oy).mul(radiusUv)), vec2(0.001), vec2(0.999)).toVar();
        const tapCoc = signedCoc(viewDist(tapUv)).toVar();
        const farW = smoothstep(0.02, 0.25, tapCoc);
        const nearW = smoothstep(0.02, 0.22, tapCoc.negate());
        const w = isFar.select(farW, nearW).toVar();
        If(w.greaterThan(0.001), () => {
          sum.addAssign(sample(tapUv).rgb.mul(w));
          totalW.addAssign(w);
        });
      }

      out.assign(sum.div(totalW));
    });

    return out;
  })();
}
