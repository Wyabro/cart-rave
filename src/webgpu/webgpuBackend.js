/**
 * webgpuBackend.js — Optional Three.js 0.188 WebGPU renderer & TSL RenderPipeline (M4 GFX-02).
 *
 * Loaded strictly via dynamic `import()` when `?renderer=webgpu` is requested so
 * WebGL players pay 0 KB of WebGPU/TSL bundle cost (isolated in Vite's `three-webgpu` chunk).
 *
 * Contract:
 *   - `createWebGpuRenderer()` verifies a genuine WebGPU backend (not Three's internal
 *     WebGL fallback) so any unavailable/failed init falls back cleanly to Cart Clash's
 *     shipping `THREE.WebGLRenderer` path.
 *   - `createWebGpuPipeline()` builds `pass -> renderOutput -> BloomNode -> optional FXAANode -> arcadeFxNode`
 *     and returns a composer-compatible adapter matching `createComposer()`'s return shape.
 */

import * as THREE from "three";
import "./threeCompat.js";
import { WebGPURenderer, RenderPipeline, PMREMGenerator, BlendMode, MeshBasicNodeMaterial } from "three/webgpu";
import {
  pass,
  mrt,
  output,
  normalView,
  normalLocal,
  normalWorld,
  positionGeometry,
  positionLocal,
  cameraPosition,
  positionWorld,
  wgslFn,
  reflector,
  screenUV,
  renderOutput,
  uniform,
  Fn,
  If,
  vec2,
  vec3,
  vec4,
  float,
  uv,
  screenCoordinate,
  convertToTexture,
  length,
  abs,
  exp,
  floor,
  fract,
  sin,
  cos,
  mod,
  smoothstep,
  step,
  dot,
  mix,
  clamp,
  max,
  min,
  pow,
  atan,
  normalize,
  select,
} from "three/tsl";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import { velocity } from "three/tsl";
import { traa } from "three/examples/jsm/tsl/display/TRAANode.js";
import { fxaa } from "three/examples/jsm/tsl/display/FXAANode.js";
import { ao } from "three/examples/jsm/tsl/display/GTAONode.js";
import { getDebugParams } from "../utils/debugParams.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";
import { arenaLighting } from "./lightingTsl.js";
import { motionBlur, texel } from "./motionBlurTsl.js";
import {
  applyPodiumTiltShiftTsl,
  createPodiumTiltShiftUniforms,
  syncPodiumTiltShiftUniforms,
} from "../effects/podiumTiltShiftTsl.js";
import { upscale } from "./upscalerTsl.js";
import { sceneScale, scaleMirror } from "./sceneScale.js";
import { supportsArenaLighting } from "../graphics/arenaLighting.js";
import * as cartRaveTsl from "./cartRaveTsl.js";
import * as cartRaveUltraFx from "./cartRaveUltraFx.js";
import * as storeroomsNightShiftTsl from "./storeroomsNightShiftTsl.js";
import * as redRockSundialTsl from "./redRockSundialTsl.js";

/** Lazy TSL material & ReflectorNode factories for all 5 WebGPU Ultra arenas (M4 GFX-03 / GFX-07). */
export const tsl = {
  ...cartRaveTsl,
  ...storeroomsNightShiftTsl,
  ...redRockSundialTsl,
  createCheckoutJetTsl(vertex, fragment) {
    const time = uniform(0);
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const offset = wgslFn(`fn jetOffset(coord: vec2f, t: f32) -> f32 { ${vertex} }`);
    const shade = wgslFn(`fn jetColor(coord: vec2f, outward: vec3f, toEye: vec3f, t: f32) -> vec4f { ${fragment} }`);
    const width = /** @type {import("three/webgpu").Node<"float">} */ (offset(uv(), time));
    material.positionNode = positionLocal.add(normalLocal.mul(width));
    const rgba = /** @type {import("three/webgpu").Node<"vec4">} */ (
      shade(uv(), normalWorld, cameraPosition.sub(positionWorld), time)
    );
    material.colorNode = rgba.rgb;
    material.opacityNode = rgba.a;
    return { material, time };
  },
  createCheckoutWaterTsl(vertex, fragment, basin) {
    const time = uniform(0);
    const material = new MeshBasicNodeMaterial();
    const displace = wgslFn(`fn checkoutHeight(pos: vec3f, t: f32) -> vec3f { ${vertex} }`);
    const shade = wgslFn(`fn checkoutSurface(wp: vec3f, cam: vec3f, t: f32) -> vec3f { ${fragment} }`);
    // TSL applies the instance matrix before positionNode. Bowl vertices
    // are already in the horizontal plane here. Retain each bowl's centre.
    const displaced = /** @type {import("three/webgpu").Node<"vec3">} */ (displace(positionGeometry, time));
    material.positionNode = basin ? positionLocal.add(vec3(0, displaced.z, 0)) : displaced;
    material.colorNode = /** @type {import("three/webgpu").Node<"vec3">} */ (shade(positionWorld, cameraPosition, time));
    return { material, time };
  },
  createCheckoutReflection(geometry, pass) {
    const reflection = reflector({ resolutionScale: .5, bounces: false, samples: 0 });
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const coord = screenUV.flipX();
    const offset = vec2(.001, .005);
    const sample = p => reflection.sample(p).rgb;
    const light = sample(coord).mul(.5).add(sample(coord.add(offset)).add(sample(coord.sub(offset))).mul(.25));
    material.colorNode = min(light, vec3(1.6));
    material.opacityNode = mix(.35, .155, step(6, abs(positionGeometry.x)));
    const mesh = new THREE.Mesh(geometry, material);
    const node = reflection.reflector;
    scaleMirror(node);
    const update = node.updateBefore.bind(node);
    node.updateBefore = frame => pass(frame.scene, () => update(frame));
    mesh.add(reflection.target);
    return Object.assign(mesh, {
      getRenderTarget(camera) {
        const base = reflection.reflector;
        return base.getRenderTarget(base.getVirtualCamera(camera));
      },
      dispose() { reflection.dispose(); material.dispose(); }
    });
  },
  /** @param {THREE.Color} horizon @param {THREE.Color} zenith */
  createCheckoutSkyTsl(horizon, zenith) {
    const sky = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const ray = normalize(positionGeometry);
    const air = mix(uniform(horizon), uniform(zenith), smoothstep(-0.09, 0.43, ray.y));
    const color = mix(air, vec3(0.06, 0.24, 0.57), smoothstep(0.31, 0.94, ray.y));
    const d = float(1).sub(dot(ray, normalize(vec3(-0.88, 0.39, -0.41))));
    const glow = exp(d.mul(-21)).mul(0.31).add(exp(d.mul(-190)).mul(0.23));
    const disc = float(1).sub(smoothstep(0.0015, 0.0017, d));
    sky.colorNode = color.mul(0.7).add(vec3(1, 0.73, 0.34).mul(glow.add(disc)));
    return sky;
  },
};

export { setArenaEnvironment } from "./lightingTsl.js";

/** Lazy Cart Rave WebGPU Ultra FX (GI bounce, neon underglow, GPU motes & sparks — M4 GFX-06). */
export const ultraFx = cartRaveUltraFx;

/**
 * Deterministic 1D hash matching `ArcadeFxShader` (`fract(sin(n) * 43758.5453)`).
 * @param {any} n
 */
function tslHash(n) {
  return fract(sin(n).mul(43758.5453));
}

/**
 * Builds the TSL port of `ArcadeFxShader` (src/scene.js) operating on a display-referred
 * texture node. Preserves every uniform name and visual rule (KO/hit shockwaves, chromatic
 * aberration, scanlines, Storerooms VHS, ART-FILTER-1 smooth vignette, kill flash, Sudden
 * Death edge heat, and ±1 LSB triangular-PDF dither).
 *
 * @param {any} inputTexNode TextureNode (from `convertToTexture(bloomed)`).
 * @param {Record<string, any>} u Uniform nodes map.
 * @param {any} uEnabled Uniform float (0 or 1) gating the arcade pass live.
 */
function buildArcadeFxNode(inputTexNode, u, uEnabled, depthTexNode = null, uTilt = null) {
  return Fn(() => {
    const baseUv = uv();
    const baseColor = inputTexNode.sample(baseUv);

    const sampleUv = baseUv.toVar();
    const center = vec2(0.5, 0.5);
    const aspect = vec2(u.uResolution.x.div(max(u.uResolution.y, float(1.0))), float(1.0));
    const dirA = baseUv.sub(center).mul(aspect);
    const distA = length(dirA);
    const dir = baseUv.sub(center);
    const dist = length(dir);
    const dirN = select(distA.greaterThan(1e-4), dirA.div(max(distA, float(1e-4))), vec2(0.0, 1.0));

    // * KO shockwave ring UV warp
    const shockRing = float(0.0).toVar();
    If(u.uFlash.greaterThan(0.001).and(u.uShock.lessThan(0.999)), () => {
      const radius = u.uShock.mul(u.uShock).mul(0.92);
      const band = abs(distA.sub(radius));
      const width = float(0.028).add(u.uShock.mul(0.04));
      shockRing.assign(exp(band.mul(band).negate().div(width.mul(width))));
      const shockWarp = shockRing.mul(u.uFlash).mul(float(0.012).mul(float(1.0).sub(u.uShock.mul(0.55))));
      sampleUv.addAssign(dirN.mul(shockWarp).div(aspect));
    });

    // * Hard-hit mini-shock UV warp
    const hitRing = float(0.0).toVar();
    If(u.uHitStrength.greaterThan(0.001).and(u.uHitShock.lessThan(0.999)), () => {
      const radius = u.uHitShock.mul(u.uHitShock).mul(0.58);
      const band = abs(distA.sub(radius));
      const width = float(0.022).add(u.uHitShock.mul(0.03));
      hitRing.assign(exp(band.mul(band).negate().div(width.mul(width))));
      const hitWarp = hitRing.mul(u.uHitStrength).mul(float(0.006).mul(float(1.0).sub(u.uHitShock.mul(0.5))));
      sampleUv.addAssign(dirN.mul(hitWarp).div(aspect));
    });

    // * VHS jitter, tracking band, and rare tear (Storerooms)
    const trackBand = float(0.0).toVar();
    const tear = float(0.0).toVar();
    If(u.uVhsAmount.greaterThan(0.001), () => {
      const line = floor(baseUv.y.mul(u.uResolution.y));
      const lineNoise = tslHash(line.mul(0.137).add(floor(u.uTime.mul(47.0)).mul(3.117)));
      sampleUv.x.addAssign(lineNoise.sub(0.5).mul(float(1.4).div(max(u.uResolution.x, float(1.0)))).mul(u.uVhsAmount));

      const phase = mod(u.uTime, max(u.uVhsTrackPeriod, float(0.001)));
      If(phase.lessThan(1.1), () => {
        const bandY = float(1.0).sub(phase.div(1.1));
        trackBand.assign(float(1.0).sub(smoothstep(0.0, 0.035, abs(baseUv.y.sub(bandY)))).mul(u.uVhsAmount));
        sampleUv.x.addAssign(trackBand.mul(float(7.0).div(max(u.uResolution.x, float(1.0)))));
      });

      const tearClock = mod(u.uTime.mul(0.31).add(7.3), max(u.uVhsTrackPeriod.mul(1.65), float(0.001)));
      If(tearClock.lessThan(0.28), () => {
        const tearY = fract(sin(floor(u.uTime.mul(0.31).add(7.3)).mul(12.9898)).mul(43758.5453));
        const tearW = float(0.045).add(float(0.03).mul(tslHash(floor(u.uTime.mul(2.0)))));
        tear.assign(float(1.0).sub(smoothstep(0.0, tearW, abs(baseUv.y.sub(tearY)))).mul(u.uVhsAmount));
        const tearAge = tearClock.div(0.28);
        sampleUv.x.addAssign(
          tear.mul(float(22.0).div(max(u.uResolution.x, float(1.0)))).mul(float(1.0).sub(tearAge.mul(0.7))),
        );
        sampleUv.y.addAssign(
          tear.mul(float(3.0).div(max(u.uResolution.y, float(1.0)))).mul(sin(u.uTime.mul(40.0))),
        );
      });
    });

    // * Chromatic aberration
    const aberration = u.uAberration
      .mul(float(1.0).add(u.uVhsAmount.mul(0.35).mul(sin(u.uTime.mul(1.05)))))
      .add(shockRing.mul(u.uFlash).mul(0.018))
      .add(hitRing.mul(u.uHitStrength).mul(0.01))
      .add(tear.mul(0.012));

    const offset = /** @type {any} */ (
      select(dist.greaterThan(1e-4), normalize(dir).mul(dist).mul(aberration), vec2(0.0, 0.0))
    );
    const r = inputTexNode.sample(sampleUv.add(offset)).r;
    const g = inputTexNode.sample(sampleUv).g;
    const b = inputTexNode.sample(sampleUv.sub(offset)).b;
    const rgb = vec3(r, g, b).toVar();

    // * PT3-PODIUM: subtle optical depth-based tilt-shift (podium shot only; early-outs in play).
    if (depthTexNode && uTilt) {
      If(uTilt.active.greaterThan(0.5), () => {
        rgb.assign(applyPodiumTiltShiftTsl(inputTexNode, depthTexNode, uTilt, sampleUv, rgb));
      });
    }

    // * Scanlines
    const scanline = sin(screenCoordinate.y.mul(u.uScanlineDensity)).mul(0.018);
    rgb.subAssign(scanline);

    // * VHS tape noise, green-tinted monochrome mix, security-cam bracket & REC dot
    If(u.uVhsAmount.greaterThan(0.001), () => {
      const n = tslHash(dot(baseUv.mul(u.uResolution), vec2(0.129898, 0.78233)).add(u.uTime.mul(60.0)));
      rgb.addAssign(n.sub(0.5).mul(u.uVhsNoise).mul(u.uVhsAmount));
      rgb.addAssign(trackBand.mul(0.06));
      rgb.addAssign(tear.mul(0.08));
      const mono = dot(rgb, vec3(0.299, 0.587, 0.114));
      rgb.assign(mix(rgb, vec3(0.86, 1.07, 0.98).mul(mono), u.uVhsAmount.mul(0.24)));

      const frame = min(baseUv, vec2(1.0, 1.0).sub(baseUv)).sub(0.054).mul(u.uResolution);
      const minFrame = min(frame.x, frame.y);
      const maxFrame = max(frame.x, frame.y);
      const bracket = step(0.0, minFrame)
        .mul(float(1.0).sub(smoothstep(1.0, 2.0, minFrame)))
        .mul(step(maxFrame, 24.0));
      rgb.assign(mix(rgb, vec3(0.87, 0.98, 0.91), bracket.mul(0.6).mul(u.uVhsAmount)));

      const rec = float(1.0).sub(smoothstep(3.0, 4.0, length(baseUv.sub(vec2(0.073, 0.923)).mul(u.uResolution))));
      rgb.assign(
        mix(rgb, vec3(0.98, 0.12, 0.06), rec.mul(u.uVhsAmount).mul(float(0.75).add(float(0.25).mul(sin(u.uTime.mul(4.0)))))),
      );
    });

    // * KO static burst on Storerooms
    If(u.uVhsAmount.greaterThan(0.001).and(u.uFlash.greaterThan(0.001)), () => {
      const sn = tslHash(dot(baseUv.mul(u.uResolution), vec2(0.271, 0.593)).add(floor(u.uTime.mul(90.0))));
      const lineSn = tslHash(floor(baseUv.y.mul(u.uResolution.y).mul(0.5)).add(floor(u.uTime.mul(30.0)).mul(1.7)));
      const staticMix = u.uFlash.mul(u.uVhsAmount).mul(0.72);
      rgb.assign(mix(rgb, vec3(sn, sn, sn), staticMix.mul(0.55)));
      rgb.addAssign(lineSn.sub(0.5).mul(staticMix).mul(0.12));
      const luma = dot(rgb, vec3(0.299, 0.587, 0.114));
      rgb.assign(mix(rgb, vec3(luma, luma, luma), staticMix.mul(0.35)));
    });

    // * ART-FILTER-1 smooth vignette ramp
    const vigOn = clamp(u.uVignette.mul(2.0), 0.0, 1.0);
    const vigRaw = smoothstep(float(0.8), u.uVignette.mul(0.5), dist.mul(u.uVignette.mul(0.5).add(0.5)));
    const vig = /** @type {any} */ (
      select(vigOn.greaterThan(0.001), mix(float(1.0), vigRaw, vigOn), float(1.0))
    );
    // CINE-01. Match ArcadeFxShader before the vignette and impact flashes.
    If(u.uGradeCurve.x.greaterThan(0.0), () => {
      const s = clamp(rgb, 0.0, 1.0);
      const y = dot(s, vec3(0.2126, 0.7152, 0.0722));
      const chroma = max(max(s.r, s.g), s.b).sub(min(min(s.r, s.g), s.b));
      const weight = float(1).sub(smoothstep(0.34, 0.72, chroma).mul(0.86));
      // Match ArcadeFxShader. The rise and fade ranges must stay disjoint.
      const toe = smoothstep(0.006, 0.092, y).sub(smoothstep(0.11, 0.44, y));
      const curve = y.mul(float(1).sub(y))
        .mul(y.mul(u.uGradeCurve.x).add(u.uGradeCurve.z))
        .add(toe.mul(u.uGradeCurve.y));
      const correction = curve.add(y.mul(float(1).sub(u.uGradeCurve.w)));
      const rolled = s.mul(u.uGradeCurve.w).add(correction).toVar();
      If(u.uGradeTintEnabled.greaterThan(0), () => {
        const tint = u.uGradeShadows.add(u.uGradeTintDelta.mul(smoothstep(0.27, 0.62, y)));
        rolled.addAssign(tint.mul(smoothstep(0.005, 0.18, y).sub(smoothstep(0.66, 0.985, y))));
      });
      If(max(max(rolled.r, rolled.g), rolled.b).greaterThan(0.86), () => {
        const tip = max(rolled.sub(0.86), vec3(0));
        rolled.assign(min(rolled, vec3(0.86)).add(vec3(1).sub(exp(tip.negate().div(0.14))).mul(0.14)));
      });
      rgb.assign(mix(s, max(rolled, vec3(0)), weight));
    });
    rgb.mulAssign(vig);

    // * Kill-confirm flash
    const flashFalloff = float(1.0).sub(smoothstep(0.15, 0.75, dist));
    rgb.assign(mix(rgb, vec3(1.0, 1.0, 1.0), u.uFlash.mul(0.2).mul(flashFalloff)));

    // * Expanding KO prism edge
    If(shockRing.greaterThan(0.01), () => {
      const prism = mix(vec3(1.0, 0.25, 0.85), vec3(0.25, 0.9, 1.0), fract(distA.mul(3.0).add(u.uShock)));
      rgb.addAssign(prism.mul(shockRing).mul(u.uFlash).mul(0.55).mul(float(1.0).sub(u.uShock.mul(0.35))));
    });

    // * Hard-hit prism edge
    If(hitRing.greaterThan(0.01), () => {
      const hitPrism = mix(vec3(0.85, 0.95, 1.0), vec3(0.35, 0.85, 1.0), fract(distA.mul(4.0).add(u.uHitShock)));
      rgb.addAssign(hitPrism.mul(hitRing).mul(u.uHitStrength).mul(0.42).mul(float(1.0).sub(u.uHitShock.mul(0.4))));
    });

    // * Sudden Death edge heat
    If(u.uSuddenDeath.greaterThan(0.001), () => {
      const edgeDist = min(min(baseUv.x, float(1.0).sub(baseUv.x)), min(baseUv.y, float(1.0).sub(baseUv.y)));
      const edgeGlow = float(1.0).sub(smoothstep(0.0, 0.16, edgeDist));
      const pulse = float(0.55).add(float(0.45).mul(sin(u.uTime.mul(3.4))));
      const ang = atan(dirA.y, dirA.x);
      const raysRaw = float(0.5).add(float(0.5).mul(sin(ang.mul(10.0).add(u.uTime.mul(2.2)))));
      const rays = pow(clamp(raysRaw, 0.0, 1.0), float(3.0));
      const heat = edgeGlow.mul(float(0.55).add(float(0.45).mul(rays))).mul(pulse).mul(u.uSuddenDeath);
      rgb.addAssign(vec3(1.0, 0.1, 0.32).mul(heat).mul(0.28));
      rgb.assign(mix(rgb, rgb.mul(vec3(1.05, 0.92, 0.95)), u.uSuddenDeath.mul(0.08).mul(float(1.0).sub(edgeGlow))));
    });

    // * Deterministic ±1 LSB triangular-PDF dither (gated off on true black)
    const d0 = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
    const d1 = fract(sin(dot(screenCoordinate.xy, vec2(39.3468, 11.1353))).mul(24634.6345));
    const maxCh = /** @type {any} */ (max(rgb.r, max(rgb.g, rgb.b)));
    const ditherGate = step(float(1.0 / 255.0), maxCh);
    rgb.addAssign(d0.sub(d1).div(255.0).mul(ditherGate));

    const fxOut = vec4(rgb, float(1.0));
    return mix(baseColor, fxOut, uEnabled);
  })();
}

/**
 * Creates a WebGPU-compatible PMREMGenerator for RoomEnvironment and arena IBL captures.
 * @param {any} renderer
 */
export function createPmremGenerator(renderer) {
  return new PMREMGenerator(renderer);
}

/**
 * Initializes a genuine Three.js `WebGPURenderer` on `canvas`.
 * Throws if `navigator.gpu` is unavailable, `init()` rejects, or Three.js fell back
 * internally to WebGL2 — so the caller can fall back cleanly to our shipping WebGLRenderer.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   pixelRatio: number,
 *   width: number,
 *   height: number,
 *   clearColor: number,
 *   toneMapping: THREE.ToneMapping,
 *   toneMappingExposure: number,
 *   onDeviceLost?: (info: any) => void,
 * }} opts
 * @returns {Promise<any>}
 */
export async function createWebGpuRenderer(canvas, opts) {
  if (typeof navigator === "undefined" || !("gpu" in navigator) || !navigator.gpu) {
    throw new Error("WebGPU unavailable: navigator.gpu is not supported in this environment.");
  }

  const renderer = new WebGPURenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    forceWebGL: false,
  });

  try {
    await renderer.init();
  } catch (err) {
    try {
      renderer.dispose();
    } catch {
      /* best-effort cleanup */
    }
    throw err;
  }

  const backend = /** @type {any} */ (renderer.backend);
  if (!backend?.isWebGPUBackend) {
    try {
      renderer.dispose();
    } catch {
      /* best-effort cleanup */
    }
    throw new Error("WebGPURenderer did not acquire a native WebGPU backend.");
  }

  if (backend.device?.lost && typeof opts.onDeviceLost === "function") {
    backend.device.lost.then((info) => {
      opts.onDeviceLost?.(info);
    }).catch(() => {
      /* ignore */
    });
  }

  renderer.setPixelRatio(opts.pixelRatio);
  renderer.setSize(opts.width, opts.height);
  renderer.setClearColor(opts.clearColor, 1);
  renderer.toneMapping = opts.toneMapping;
  renderer.toneMappingExposure = opts.toneMappingExposure;
  /** @type {any} */ (renderer)._isCartClashWebGpu = true;
  // * GFX-07-QA (CR-02 / ST-03): RenderPipeline owns a 2-target MRT + depth pass and
  // * ReflectorNode sub-pass. Direct `renderer.compileAsync(scene, camera)` builds non-MRT
  // * descriptors against uninitialized sub-targets (undefined depthStencil.format / mismatched
  // * bind-group layout). Let RenderPipeline compile exact MRT pipelines on first render.
  // Three.js exposes compile as a read-only alias of compileAsync.
  /** @type {any} */ (renderer).compileAsync = async () => {};
  return renderer;
}

/**
 * Builds the TSL `RenderPipeline` post-processing stack matching `createComposer()`'s
 * display order (HDR moves bloom before renderOutput). Temporal AA, or the upscaler below
 * full render scale, comes straight after the pass: `pass -> renderOutput -> BloomNode -> optional FXAANode -> arcadeFxNode`.
 * Returns a composer-compatible adapter so `main.js` and `scene.js` drive WebGL and WebGPU
 * through the same interface.
 *
 * @param {any} renderer Initialized `WebGPURenderer`.
 * @param {THREE.Scene} scene
 * @param {THREE.PerspectiveCamera} camera
 * @param {{
 *   hdrBloom?: boolean,
 *   bloomCfg: { strength: number, radius: number, threshold: number, smoothWidth?: number },
 *   bloomScale: number,
 *   bloomStrengthMul: number,
 *   arcadeCfg: { aberration: number, scanlineDensity: number, vignette: number },
 *   bloomEnabled: boolean,
 *   arcadeEnabled: boolean,
 *   temporalAA?: boolean,
 *   upscaler?: boolean,
 *   motionBlur?: boolean,
 *   fxaaEnabled: boolean,
 *   gtaoEnabled?: boolean,
 *   width: number,
 *   height: number,
 *   pixelRatio: number,
 * }} opts
 */
export function createWebGpuPipeline(renderer, scene, camera, opts) {
  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // * M4 GFX-05 + GFX-07-QA (ST-01 / ST-02 / NS-01 / SZ-02): Supply real view-space normals
  // * via MRT for opaque surfaces while preventing transparent / non-depth-writing meshes
  // * (air haze, suction vortex, AC updrafts, sundial hologram, sky domes) from overwriting
  // * the normal attachment (`MRTNode` defaults non-output targets to `NoBlending`!).
  const normalMrtNode = Fn((/** @type {any} */ builder) => {
    const mat = builder?.material;
    if (mat && (mat.transparent === true || mat.depthWrite === false)) {
      return vec4(0.0, 0.0, 0.0, 0.0);
    }
    return vec4(normalView, 1.0);
  })();
  // Motion blur without temporal AA needs the same buffer. Switched on later, it follows the camera only.
  const hasVelocity = Boolean(opts.temporalAA || opts.motionBlur);
  const sceneMrt = mrt(hasVelocity ? { output, normal: normalMrtNode, velocity } : { output, normal: normalMrtNode });
  sceneMrt.setBlendMode("normal", new BlendMode(THREE.NormalBlending));
  scenePass.setMRT(sceneMrt);
  sceneScale.value = 1;
  const beauty = scenePass.getTextureNode("output");
  // Resolve scene motion before bloom, grading, screen effects and HUD.
  // TRAA reads only XY. Keep signed half-float precision without storing unused ZW.
  if (hasVelocity) scenePass.getTexture("velocity").format = THREE.RGFormat;
  // Haze and floor reflections go in before the temporal resolve, so it settles their edges too.
  const lightingFlags = getDebugParams();
  const lightingNode = supportsArenaLighting() && (lightingFlags.volumetrics || lightingFlags.reflections)
    ? arenaLighting(scenePass.getTextureNode("depth"), beauty, camera) : null;
  const temporalInput = lightingNode && opts.temporalAA ? convertToTexture(lightingNode.over(beauty)) : beauty;
  const temporal = opts.temporalAA
    ? traa(temporalInput, scenePass.getTextureNode("depth"), scenePass.getTextureNode("velocity"), camera)
    : null;
  // Trust the current frame sooner on fast turns and respawns. Keep the
  // original subpixel correction for slow pans across rails and fine edges.
  if (temporal) temporal.maxVelocityLength = 96;
  const sceneColor = temporal ?? beauty;

  // * M4 GFX-05: Ground-Truth Ambient Occlusion (GTAO) from scene depth + MRT view normals.
  // * Grounds carts, wheels, booths, and arena seams before tone mapping; toggleable live.
  const uGtaoEnabled = uniform(opts.gtaoEnabled !== false ? 1.0 : 0.0);
  let litSceneColor = /** @type {any} */ (sceneColor);
  let aoPass = null;
  /** @type {(color: any, occlusion?: any) => any} */
  let shade = color => color;
  try {
    const sceneDepth = scenePass.getTextureNode("depth");
    const sceneNormal = scenePass.getTextureNode("normal");
    if (sceneDepth && sceneNormal) {
      aoPass = ao(sceneDepth, sceneNormal, camera);
      aoPass.resolutionScale = 0.5;
      aoPass.radius.value = 0.48;
      aoPass.thickness.value = 0.9;
      aoPass.scale.value = 0.85;
      // * GFX-07-QA (SZ-02): never let AO dim hot emissives / additive hologram cores / lamps.
      shade = (color, occlusion = /** @type {any} */ (aoPass)) => {
        const maxCh = /** @type {any} */ (max(color.r, max(color.g, color.b)));
        const emissiveKeep = smoothstep(0.75, 1.6, maxCh);
        const aoFactor = mix(float(1.0), mix(occlusion.r, float(1.0), emissiveKeep), uGtaoEnabled);
        return vec4(color.rgb.mul(aoFactor), color.a);
      };
      litSceneColor = shade(sceneColor);
    }
  } catch {
    // * Safe degradation if depth/normal MRT is unavailable in a test stub.
    litSceneColor = sceneColor;
  }

  // Without temporal AA they sit over the shaded arena, before bloom.
  if (lightingNode && !temporal) litSceneColor = lightingNode.over(litSceneColor);

  // Below full render scale, one pass both smooths and enlarges the scene. Shading and
  // haze go in first, at the drawn size, so edges they touch are rebuilt with the rest.
  // Built on first use.
  // `upscaling` follows the render scale setting.
  let upscaling = false, upscaler = null, upscalerInput = null;
  const upscalerReach = uniform(96);
  function upscaledScene() {
    if (upscaler) return upscaler;
    const shaded = shade(beauty);
    upscalerInput = convertToTexture(lightingNode ? lightingNode.over(shaded) : shaded);
    upscaler = upscale(upscalerInput, scenePass.getTextureNode("depth"), scenePass.getTextureNode("velocity"), camera);
    upscaler.maxVelocityLength = upscalerReach;
    return upscaler;
  }

  // Built on first use. Off adds no pass, texture or shader.
  let blurEnabled = false, blur = null, blurInput = null;
  const blurs = { full: null, upscaled: null };
  function sceneBlur() {
    const kind = upscaling ? "upscaled" : "full";
    blur = blurs[kind];
    if (blur) return blur;
    let sample;
    if (upscaling) {
      const shown = upscaledScene().getTextureNode();
      sample = at => texel(shown, at);
    } else if (lightingNode && !temporal) {
      blurInput = convertToTexture(litSceneColor);
      sample = at => texel(blurInput, at);
    } else {
      const shown = temporal ? /** @type {any} */ (temporal).getTextureNode() : beauty;
      const occlusion = aoPass?.getTextureNode();
      sample = at => shade(texel(shown, at), occlusion && texel(occlusion, at));
    }
    blur = motionBlur({ camera, sample, depth: scenePass.getTextureNode("depth"),
      velocity: hasVelocity ? scenePass.getTextureNode("velocity") : null });
    blurs[kind] = blur;
    return blur;
  }

  const uBloomEnabled = uniform(opts.bloomEnabled ? 1.0 : 0.0);
  let bloomNode;

  // * Arcade FX uniforms (identical names & defaults to WebGL ArcadeFxShader).
  const resVec = new THREE.Vector2(opts.width, opts.height);
  const arcadeUniformNodes = {
    uTime: uniform(0.0),
    uResolution: uniform(resVec),
    uAberration: uniform(opts.arcadeCfg.aberration),
    uScanlineDensity: uniform(opts.arcadeCfg.scanlineDensity),
    uVignette: uniform(opts.arcadeCfg.vignette),
    uGradeCurve: uniform(new THREE.Vector4(0, 0, 0, 1)),
    uGradeShadows: uniform(new THREE.Vector3()),
    uGradeTintEnabled: uniform(0.0),
    uGradeTintDelta: uniform(new THREE.Vector3()),
    uFlash: uniform(0.0),
    uShock: uniform(1.0),
    uHitStrength: uniform(0.0),
    uHitShock: uniform(1.0),
    uSuddenDeath: uniform(0.0),
    uVhsAmount: uniform(0.0),
    uVhsNoise: uniform(0.035),
    uVhsTrackPeriod: uniform(9.5),
  };
  const uArcadeEnabled = uniform(opts.arcadeEnabled ? 1.0 : 0.0);
  const podiumTiltUniforms = createPodiumTiltShiftUniforms();
  const podiumDepthNode = scenePass.getTextureNode("depth");
  // Smooth scene edges before drawing scanlines and VHS. Keep FXAA out of
  // the active graph entirely on MSAA and dense displays.
  const graphs = new Map();
  let hdr = !!opts.hdrBloom;
  let fxaaEnabled = false;
  let blurInGraph = false;
  let lastToneMapping = renderer.toneMapping;
  function disposeGraph(graph) {
    graph.edges?.dispose();
    graph.display.dispose();
    graph.glow.dispose();
  }
  function syncToneMapping() {
    if (renderer.toneMapping === lastToneMapping) return;
    lastToneMapping = renderer.toneMapping;
    for (const [key, graph] of graphs) {
      disposeGraph(graph);
      graphs.delete(key);
    }
    selectOutput(fxaaEnabled);
  }
  function selectOutput(enabled) {
    if (temporal) enabled = false;
    lastToneMapping = renderer.toneMapping;
    const key = (hdr ? "hdr" : "display") + (upscaling ? "+upscaled" : "") + (blurEnabled ? "+blur" : "");
    let graph = graphs.get(key);
    if (blurEnabled) sceneBlur();
    if (!graph) {
      const finished = blurEnabled ? sceneBlur().output : upscaling ? upscaledScene() : litSceneColor;
      const input = hdr
        ? finished
        : renderOutput(finished, renderer.toneMapping, renderer.outputColorSpace);
      const glow = bloom(input, opts.bloomCfg.strength * opts.bloomStrengthMul, opts.bloomCfg.radius, opts.bloomCfg.threshold);
      if (hdr) glow.smoothWidth.value = opts.bloomCfg.smoothWidth ?? 0.01;
      const composite = input.add(glow.mul(uBloomEnabled));
      // The intermediate texture needs an explicit grade before FXAA.
      const display = convertToTexture(hdr
        ? renderOutput(composite, renderer.toneMapping, renderer.outputColorSpace)
        : composite);
      graph = { glow, display };
      graphs.set(key, graph);
    }
    const prevBloom = bloomNode;
    bloomNode = graph.glow;
    if (prevBloom && prevBloom !== bloomNode) {
      bloomNode.strength.value = prevBloom.strength.value;
      bloomNode.radius.value = prevBloom.radius.value;
      bloomNode.threshold.value = prevBloom.threshold.value;
      if (hdr && prevBloom.smoothWidth && bloomNode.smoothWidth) {
        bloomNode.smoothWidth.value = prevBloom.smoothWidth.value;
      }
    }
    if (enabled) {
      graph.edges ??= convertToTexture(fxaa(graph.display));
      graph.smooth ??= buildArcadeFxNode(graph.edges, arcadeUniformNodes, uArcadeEnabled, podiumDepthNode, podiumTiltUniforms);
    } else {
      graph.plain ??= buildArcadeFxNode(graph.display, arcadeUniformNodes, uArcadeEnabled, podiumDepthNode, podiumTiltUniforms);
    }
    fxaaEnabled = enabled;
    blurInGraph = Boolean(blurEnabled);
    pipeline.outputColorTransform = false;
    pipeline.outputNode = enabled ? graph.smooth : graph.plain;
    pipeline.needsUpdate = true;
  }
  blurEnabled = Boolean(opts.motionBlur);
  selectOutput(opts.fxaaEnabled);

  // * GFX-07-QA: ensure custom procedural BufferGeometries (e.g. Points, lattice masts,
  // * structural braces) carry a fallback 2D `uv` attribute before NodeBuilder compiles
  // * textured or Points materials against them (eliminates AttributeNode uv warnings).
  const checkedGeos = new WeakSet();
  function ensureSceneUvs() {
    scene.traverse((obj) => {
      const geo = /** @type {any} */ (obj).geometry;
      if (!geo || checkedGeos.has(geo)) return;
      checkedGeos.add(geo);
      if (!geo.hasAttribute?.("uv") && geo.attributes?.position) {
        const count = geo.attributes.position.count;
        geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
    });
  }

  // * Composer-compatible adapter returned to scene.js / main.js.
  const bloomResolution = new THREE.Vector2(
    Math.max(1, Math.floor(opts.width * opts.bloomScale)),
    Math.max(1, Math.floor(opts.height * opts.bloomScale)),
  );
  const bloomPass = {
    isWebGpu: true,
    resolution: bloomResolution,
    userData: {
      bloomScale: opts.bloomScale,
      bloomPipelineMode: hdr ? "hdr" : "display",
      bloomMipType: THREE.HalfFloatType,
      isWebGpu: true,
    },
    get enabled() {
      return uBloomEnabled.value > 0.5;
    },
    set enabled(v) {
      uBloomEnabled.value = v ? 1.0 : 0.0;
    },
    selectMode(mode) {
      if (hdr === (mode === "hdr")) return;
      hdr = mode === "hdr";
      selectOutput(fxaaEnabled);
    },
    get highPassUniforms() {
      return hdr ? { smoothWidth: bloomNode.smoothWidth } : undefined;
    },
    get strength() {
      return bloomNode.strength.value;
    },
    set strength(v) {
      bloomNode.strength.value = v;
    },
    get radius() {
      return bloomNode.radius.value;
    },
    set radius(v) {
      bloomNode.radius.value = v;
    },
    get threshold() {
      return bloomNode.threshold.value;
    },
    set threshold(v) {
      bloomNode.threshold.value = v;
    },
  };

  /** @type {Record<string, { value: any }>} */
  const arcadeUniformsProxy = {};
  for (const [key, node] of Object.entries(arcadeUniformNodes)) {
    arcadeUniformsProxy[key] = {
      get value() {
        return node.value;
      },
      set value(v) {
        node.value = v;
      },
    };
  }
  const arcadePass = {
    isWebGpu: true,
    uniforms: arcadeUniformsProxy,
    get enabled() {
      return uArcadeEnabled.value > 0.5;
    },
    set enabled(v) {
      uArcadeEnabled.value = v ? 1.0 : 0.0;
    },
  };

  const fxaaResVec = new THREE.Vector2(
    1 / Math.max(1, opts.width * opts.pixelRatio),
    1 / Math.max(1, opts.height * opts.pixelRatio),
  );
  const fxaaPass = {
    isWebGpu: true,
    material: {
      uniforms: {
        resolution: { value: fxaaResVec },
      },
    },
    get enabled() {
      return fxaaEnabled;
    },
    set enabled(v) {
      if (!temporal && Boolean(v) !== fxaaEnabled) selectOutput(Boolean(v));
    },
  };

  const outputPass = {
    isWebGpu: true,
    enabled: true,
  };

  const composer = {
    // Low renders directly through composer.renderer on both backends.
    renderer,
    isWebGpuPipeline: true,
    pipeline,
    passes: [],
    renderTarget1: null,
    renderTarget2: null,
    motionBlur: {
      get enabled() {
        return blurEnabled;
      },
      set enabled(v) {
        const next = Boolean(v);
        if (next === blurEnabled) {
          // An automatic step can leave the +blur graph alive at zero exposure.
          // Detach it at the next covered load or when the user changes a setting.
          if (!next && blurInGraph && !isLiveQualityStep()) {
            selectOutput(fxaaEnabled);
          }
          return;
        }
        blurEnabled = next;
        blur?.state.reset();
        // The shader already bypasses every blur tap at zero exposure.
        // Keep the current output graph through automatic steps.
        if (!blurEnabled && blur && isLiveQualityStep()) {
          blur.uniforms.scale.value = 0;
          return;
        }
        selectOutput(fxaaEnabled);
      },
      get state() {
        return blur?.state ?? null;
      },
      /** The driving frame to draw next. Left empty, the frame stays sharp. */
      set next(frame) {
        if (blur) blur.next = frame;
      },
    },
    render() {
      syncToneMapping();
      ensureSceneUvs();
      if (blurEnabled) blur.beforeRender(renderer);
      syncPodiumTiltShiftUniforms(podiumTiltUniforms, camera, renderer);
      pipeline.render();
    },
    /**
     * Chrome compiles createRenderPipeline calls one at a time. Run each draw once
     * with its new pipelines requested through createRenderPipelineAsync, which
     * compiles them on parallel threads. Three skips a draw until its pipeline is
     * ready, so anything that must keep its pixels has to be drawn again.
     * Every draw runs before this first returns. The promise is the compile.
     * @param {Array<() => void>} draws
     */
    async compilePipelines(draws) {
      const backend = /** @type {any} */ (renderer?.backend);
      const nodeFrame = /** @type {any} */ (renderer)?._nodes?.nodeFrame;
      const create = backend?.createRenderPipeline;
      if (typeof create !== "function" || !nodeFrame) {
        for (const draw of draws) draw();
        return;
      }
      /** @type {Promise<unknown>[]} */
      const pending = [];
      backend.createRenderPipeline = function (renderObject, promises) {
        return create.call(this, renderObject, promises ?? pending);
      };
      try {
        for (const draw of draws) {
          // Scene, mirror and shadow passes draw only once per frame id.
          nodeFrame.update();
          draw();
        }
      } finally {
        backend.createRenderPipeline = create;
        // A skipped draw still clears a shadow map's redraw request.
        scene.traverse((object) => {
          const light = /** @type {any} */ (object);
          if (light.castShadow && light.shadow) light.shadow.needsUpdate = true;
        });
      }
      if (pending.length === 0) {
        nodeFrame.update();
        return;
      }
      // A stalled device must not hold the loading screen indefinitely.
      // allSettled keeps one rejected pipeline from aborting the rest or leaking an unhandled rejection.
      let timer;
      try {
        await Promise.race([
          Promise.allSettled(pending),
          new Promise((resolve) => { timer = setTimeout(resolve, 60000); }),
        ]);
      } finally {
        clearTimeout(timer);
        nodeFrame.update();
      }
    },
    async waitForGpuIdle() {
      try {
        const queue = renderer?.backend?.device?.queue;
        if (queue && typeof queue.onSubmittedWorkDone === "function") {
          // A stalled device must not hold the loading screen indefinitely.
          let timer;
          try {
            await Promise.race([
              queue.onSubmittedWorkDone(),
              new Promise((resolve) => { timer = setTimeout(resolve, 25000); }),
            ]);
          } finally {
            clearTimeout(timer);
          }
        }
      } catch {
        /* ignore device-lost / test stubs */
      }
    },
    setPixelRatio(pr) {
      renderer.setPixelRatio(pr);
      blur?.state.reset();
    },
    /** Whether `setSceneScale` can draw the scene smaller than the output. */
    upscales: Boolean(temporal) && opts.upscaler !== false,
    // Include TAAU's seed and resolve shaders in the parallel play warm-up.
    // Keep the unused history tiny until the player lowers Render Scale.
    warmUpscaler() {
      if (!composer.upscales || upscaler) return;
      const size = renderer.getSize(new THREE.Vector2());
      if (size.x < 1 || size.y < 1) return;
      const prevScale = sceneScale.value;
      try {
        renderer.setSize(128, 72, false);
        composer.setSceneScale(0.6);
        composer.render();
      } finally {
        composer.setSceneScale(prevScale);
        renderer.setSize(size.x, size.y, false);
      }
    },
    /** @param {number} scale Share of the output's width and height, up to 1. */
    setSceneScale(scale) {
      if (!composer.upscales || !Number.isFinite(scale)) return;
      const clamped = Math.min(1, Math.max(0.25, scale));
      if (clamped === sceneScale.value) return;
      sceneScale.value = clamped;
      scenePass.setResolutionScale(clamped);
      if (lightingNode) lightingNode.resolutionScale = clamped;
      if (aoPass) aoPass.resolutionScale = 0.5 * clamped;
      upscalerReach.value = 96 * clamped;
      if (clamped < 1) {
        upscaledScene();
        upscalerInput.setResolutionScale(clamped);
      }
      if (upscaling === clamped < 1) return;
      upscaling = clamped < 1;
      // A size change makes the next draw start from a fresh picture.
      (upscaling ? upscaler : temporal).setSize(1, 1);
      blur?.state.reset();
      selectOutput(fxaaEnabled);
    },
    setSize(w, h) {
      if (w < 1 || h < 1) return;
      renderer.setSize(w, h);
      blur?.state.reset();
    },
    dispose() {
      sceneScale.value = 1;
      pipeline.dispose();
      for (const graph of graphs.values()) {
        disposeGraph(graph);
      }
      graphs.clear();
      blurs.full?.dispose();
      blurs.upscaled?.dispose();
      blurInput?.dispose();
      upscaler?.dispose();
      if (upscalerInput !== beauty) upscalerInput?.dispose();
      temporal?.dispose();
      lightingNode?.dispose();
      if (temporalInput !== beauty) temporalInput.dispose();
      aoPass?.dispose?.();
      scenePass?.dispose?.();
    },
  };

  return { composer, bloomPass, arcadePass, fxaaPass, outputPass };
}
