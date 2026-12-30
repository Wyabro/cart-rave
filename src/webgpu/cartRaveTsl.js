/**
 * cartRaveTsl.js — Lazy TSL material & ReflectorNode builders for Cart Rave WebGPU parity (M4 GFX-03).
 *
 * Imported ONLY by `src/webgpu/webgpuBackend.js` so it lives inside the lazy WebGPU chunk graph
 * and adds 0 KB to the default WebGL build. Every builder returns a Three.js NodeMaterial with a
 * WebGL-compatible `.uniforms` proxy so existing per-frame update loops remain unchanged.
 */

import * as THREE from "three";
import {
  Lighting,
  MeshBasicNodeMaterial,
  SpriteNodeMaterial,
  MeshStandardNodeMaterial,
  MeshPhysicalNodeMaterial,
} from "three/webgpu";
import {
  Fn,
  If,
  uniform,
  uv,
  attribute,
  texture,
  reflector,
  color as tslColor,
  float,
  vec2,
  vec3,
  vec4,
  normalView,
  normalLocal,
  faceDirection,
  modelWorldMatrix,
  varying,
  cross,
  materialEmissive,
  positionViewDirection,
  positionLocal,
  positionGeometry,
  normalGeometry,
  positionWorld,
  cameraPosition,
  fwidth,
  normalWorld,
  vertexIndex,
  abs,
  atan,
  clamp,
  cos,
  dot,
  exp,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  pow,
  select,
  sin,
  smoothstep,
  step,
} from "three/tsl";
import { scaleMirror } from "./sceneScale.js";
import { FOIL_LAMBDA_MIN_NM, FOIL_LAMBDA_SPAN_NM, FOIL_SIGMA } from "../carts/cartPatternConfig.js";

/**
 * Wraps a dictionary of TSL `uniform()` nodes in a WebGL-ShaderMaterial-compatible
 * `{ key: { get value(), set value() } }` proxy.
 * @param {Record<string, any>} nodes
 * @returns {Record<string, { value: any }>}
 */
function makeUniformProxy(nodes) {
  /** @type {Record<string, { value: any }>} */
  const proxy = {};
  for (const [k, node] of Object.entries(nodes)) {
    proxy[k] = {
      get value() {
        return node.value;
      },
      set value(v) {
        node.value = v;
      },
    };
  }
  return proxy;
}

/**
 * Copies standard PBR properties from a Three.js `MeshStandardMaterial` / `MeshPhysicalMaterial`
 * onto a `NodeMaterial` without mutating the source's traverse or palette invariants.
 * @param {any} dst
 * @param {any} src
 */
function copyPbrProps(dst, src) {
  const keys = [
    "name", "color", "emissive", "emissiveIntensity", "roughness", "metalness",
    "map", "normalMap", "normalScale", "roughnessMap", "metalnessMap", "emissiveMap",
    "aoMap", "aoMapIntensity", "alphaMap", "envMap", "envMapIntensity",
    "clearcoat", "clearcoatRoughness", "clearcoatMap", "clearcoatRoughnessMap", "clearcoatNormalMap",
    "ior", "reflectivity", "sheen", "sheenRoughness", "sheenColor", "specularIntensity", "specularColor",
    "transparent", "opacity", "alphaTest", "side", "depthWrite", "depthTest",
    "blending", "fog", "toneMapped", "vertexColors", "wireframe", "flatShading",
  ];
  for (const k of keys) {
    if (src[k] === undefined) continue;
    if (src[k] && typeof src[k].clone === "function" && (src[k].isColor || src[k].isVector2)) {
      dst[k] = src[k].clone();
    } else {
      dst[k] = src[k];
    }
  }
  dst.userData = { ...(src.userData || {}) };
}

// ---------------------------------------------------------------------------
// 1. Lasers (src/effects/lasers.js)
// ---------------------------------------------------------------------------

/**
 * @param {number | THREE.Color} colorHex
 * @param {number} opacity
 * @param {number} phase
 */
export function createLaserBeamTsl(colorHex, opacity, phase) {
  const u = {
    uColor: uniform(new THREE.Color(colorHex)),
    uOpacity: uniform(opacity),
    uCoreBoost: uniform(1.0),
    uTime: uniform(0.0),
    uPhase: uniform(phase),
  };

  // Both sides add light without writing depth. Draw them together.
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    forceSinglePass: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });

  const outNode = Fn(() => {
    const vUv = uv();
    const nLen = length(normalView);
    const vLen = length(positionViewDirection);
    const safeN = select(nLen.greaterThan(1e-5), normalView.div(max(nLen, float(1e-5))), vec3(0.0, 0.0, 1.0));
    const safeV = select(vLen.greaterThan(1e-5), positionViewDirection.div(max(vLen, float(1e-5))), vec3(0.0, 0.0, 1.0));
    const ndv = clamp(abs(dot(safeN, safeV)), 0.0, 1.0);
    const sheath = pow(max(ndv, float(1e-5)), float(1.65));
    const core = pow(max(ndv, float(1e-5)), float(6.0));
    const lenFade = pow(max(float(1.0).sub(smoothstep(0.04, 1.0, vUv.y)), float(1e-5)), float(0.95));
    const shimmer = float(0.9).add(float(0.1).mul(sin(vUv.y.mul(18.0).sub(u.uTime.mul(4.5)).add(u.uPhase))));
    const aperture = exp(vUv.y.mul(-58.0)).mul(pow(max(ndv, float(1e-5)), float(1.35))).mul(1.25);

    const sheathAlpha = sheath.mul(lenFade).mul(shimmer).mul(u.uOpacity);
    const coreAlpha = core.mul(lenFade).mul(u.uOpacity).mul(0.95).mul(u.uCoreBoost);
    const flareAlpha = aperture.mul(u.uOpacity);

    const alpha = clamp(sheathAlpha.mul(0.92).add(coreAlpha.mul(0.62)).add(flareAlpha.mul(0.6)), 0.0, 1.0);
    const coreMix = clamp(core.mul(0.75).add(aperture.mul(0.5)), 0.0, 1.0);
    const col = mix(u.uColor, vec3(1.0, 1.0, 1.0), coreMix);
    return vec4(col, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// ---------------------------------------------------------------------------
// 2. Ram Boost Streaks (src/effects/ramBoostStreaks.js)
// ---------------------------------------------------------------------------

/** @param {boolean} isCore */
export function createRamBoostStreakTsl(isCore) {
  const u = {
    uColor: uniform(new THREE.Color(1, 1, 1)),
    uOpacity: uniform(1.0),
    uLife: uniform(0.0),
    uTime: uniform(0.0),
    uSeed: uniform(0.0),
    uIsCore: uniform(isCore ? 1.0 : 0.0),
    uCharged: uniform(0.0),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    // Additive streaks keep both faces without a separate back-face draw.
    forceSinglePass: true,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const vUv = uv();
    const along = vUv.y;
    const around = vUv.x;
    const coreFlag = step(0.5, u.uIsCore);
    const lifeFade = float(1.0).sub(u.uLife.mul(u.uLife));

    const tFast = u.uTime.mul(14.0).add(u.uSeed);
    const slip = float(0.68).add(float(0.32).mul(sin(along.mul(10.0).sub(tFast).add(around.mul(6.28318)))));
    const tailFade = smoothstep(0.0, 0.22, along).mul(float(1.0).sub(smoothstep(0.72, 1.0, along)));
    const body = tailFade.mul(lifeFade);

    const chargedFlag = step(0.5, u.uCharged);
    // The emitter selects either cart neon or pure gold per filament.
    const baseCol = u.uColor.mul(float(1).add(chargedFlag.mul(0.2)));
    const gain = mix(float(0.88), float(1.15), coreFlag).mul(float(0.82).add(float(0.28).mul(slip)));
    const col = baseCol.mul(gain);
    const alpha = clamp(u.uOpacity.mul(body).mul(mix(float(0.95), float(1.18), coreFlag)).mul(float(0.78).add(float(0.22).mul(slip))), 0.0, 1.0);
    return vec4(col, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// ---------------------------------------------------------------------------
// 3. KO Hitmarker FX (src/effects/koHitmarkerFx.js)
// ---------------------------------------------------------------------------

/** @param {THREE.Color} color */
export function createKoRingTsl(color) {
  const u = {
    uProgress: uniform(0.0),
    uColor: uniform(color.clone()),
    uIntensity: uniform(1.0),
    uSeed: uniform(0.0),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const p = uv().sub(0.5);
    const pLen = length(p);
    const d = pLen.mul(2.0);
    const angle = select(pLen.greaterThan(1e-5), atan(p.y, p.x), float(0.0));
    const disc = float(1.0).sub(smoothstep(0.9, 1.0, d));

    const rays = float(0.72).add(float(0.28).mul(sin(angle.mul(12.0).add(u.uSeed.mul(6.28318)))));
    const fineRays = float(0.82).add(float(0.18).mul(sin(angle.mul(28.0).sub(u.uProgress.mul(6.0)).add(u.uSeed.mul(13.0)))));
    const striation = rays.mul(fineRays);

    const r = clamp(u.uProgress.mul(1.04), 0.0, 1.0);
    const band = abs(d.sub(r));
    const width = float(0.036).add(u.uProgress.mul(0.032));
    const crest = exp(band.mul(band).negate().div(max(float(0.0001), width.mul(width))));
    const trailDist = max(float(0.0), r.sub(d));
    const trail = exp(trailDist.mul(trailDist).negate().div(max(float(0.0001), width.mul(width).mul(4.5)))).mul(0.42).mul(step(d, r));
    const core = exp(d.mul(d).mul(-20.0)).mul(float(1.0).sub(u.uProgress)).mul(0.75);

    const fadeOut = float(1.0).sub(u.uProgress.mul(0.55)).mul(float(1.0).sub(smoothstep(0.76, 1.0, u.uProgress)));
    const a = crest.mul(striation).add(trail.mul(rays)).add(core).mul(disc).mul(u.uIntensity).mul(fadeOut);
    const col = mix(u.uColor, vec3(1.0, 1.0, 1.0), clamp(crest.mul(0.55).add(core.mul(0.5)), 0.0, 1.0));
    return vec4(col.mul(float(0.78).add(crest.mul(0.75))), clamp(a, 0.0, 1.0));
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/** @param {THREE.Color} color */
export function createKoCoreFlashTsl(color) {
  const u = {
    uProgress: uniform(0.0),
    uColor: uniform(color.clone()),
    uIntensity: uniform(1.0),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0);
    const d = length(p);
    const edge = float(1.0).sub(smoothstep(0.85, 1.0, d));

    const core = exp(d.mul(d).mul(-14.0));
    const hBar = exp(abs(p.y).mul(-14.0)).mul(exp(abs(p.x).mul(-2.4))).mul(0.92);
    const vBar = exp(abs(p.x).mul(-16.0)).mul(exp(abs(p.y).mul(-4.2))).mul(0.55);
    const diagX = p.x.add(p.y).mul(0.7071);
    const diagY = p.x.sub(p.y).mul(0.7071);
    const diagStar = exp(abs(diagX).mul(-18.0)).add(exp(abs(diagY).mul(-18.0))).mul(exp(d.mul(-3.8))).mul(0.35);

    const life = float(1.0).sub(smoothstep(0.0, 1.0, u.uProgress));
    const punch = life.mul(life);
    const shape = core.add(hBar).add(vBar).add(diagStar).mul(edge);
    const alpha = clamp(shape.mul(punch).mul(u.uIntensity), 0.0, 1.0);
    const col = mix(u.uColor, vec3(1.0, 1.0, 1.0), clamp(core.mul(0.85).add(hBar.mul(0.4)), 0.0, 1.0));
    return vec4(col.mul(float(0.9).add(core.mul(0.8))), alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// ---------------------------------------------------------------------------
// 4. Cart Shatter FX (src/cartShatter.js)
// ---------------------------------------------------------------------------

/**
 * @param {THREE.Color} hotColor
 * @param {THREE.Color} neonColor
 * @param {THREE.Color} emberColor
 * @param {number} seed
 * @param {number} shellMode
 */
export function createPlasmaFireballTsl(hotColor, neonColor, emberColor, seed, shellMode) {
  const u = {
    uProgress: uniform(0.0),
    uSeed: uniform(seed),
    uShellMode: uniform(shellMode),
    uOpacity: uniform(1.0),
    uHotColor: uniform(hotColor.clone()),
    uNeonColor: uniform(neonColor.clone()),
    uEmberColor: uniform(emberColor.clone()),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  // Match the WebGL silhouette. Sample the original sphere so the texture
  // stays attached to the moving surface instead of swimming across it.
  const turbulence = Fn(() => {
    const p = positionGeometry.mul(1.9).add(vec3(0, u.uProgress.mul(-1.2), 0));
    const base = sin(p.x.mul(4.3).add(u.uSeed))
      .mul(cos(p.y.mul(4.1).sub(u.uSeed.mul(0.7))))
      .mul(sin(p.z.mul(4.7).add(u.uSeed.mul(1.3))));
    const q = vec3(p.x.mul(0.8).sub(p.z.mul(0.6)),
      p.y.mul(0.9).add(p.x.mul(0.4)), p.z.mul(0.8).add(p.y.mul(0.5)));
    return base.add(sin(q.x.mul(8.1).sub(u.uProgress.mul(5.2)).add(u.uSeed))
      .mul(cos(q.y.mul(7.6).add(q.z.mul(7.9)))).mul(0.55));
  })();
  const amplitude = mix(float(0.065), float(0.115), u.uShellMode).mul(u.uProgress.mul(0.85).add(0.3));
  mat.positionNode = positionGeometry.add(normalGeometry.mul(turbulence.mul(amplitude)));
  const displacement = varying(turbulence);

  const outNode = Fn(() => {
    const ndotv = abs(dot(normalize(normalView), normalize(positionViewDirection)));
    const fresnel = pow(max(float(1.0).sub(ndotv), float(1e-5)), mix(float(1.6), float(2.2), u.uShellMode));
    const softEdge = smoothstep(float(0.0), mix(float(0.28), float(0.42), u.uShellMode), ndotv);

    let q = normalize(positionGeometry.add(vec3(1e-4, 1e-4, 1e-4)))
      .mul(mix(float(4.2), float(5.4), u.uShellMode))
      .add(vec3(u.uSeed.mul(0.37), u.uProgress.mul(-3.4), u.uSeed.mul(0.61)));
    // Unroll the same three noise octaves as plasmaFbm in cartShatter.js.
    const field = float(0).toVar();
    for (let i = 0; i < 3; i += 1) {
      const wave = sin(q.x.add(cos(q.y.mul(1.17).add(q.z.mul(0.83)))))
        .mul(cos(q.z.sub(sin(q.x.mul(0.91).add(q.y.mul(1.13))))));
      field.addAssign(wave.mul(0.5).add(0.5).mul(0.55 * 0.5 ** i));
      q = vec3(q.x.mul(1.65).sub(q.z.mul(1.15)).add(1.3),
        q.y.mul(1.75).add(q.x.mul(0.95)).sub(0.7),
        q.z.mul(1.60).add(q.y.mul(1.10)).add(0.9));
    }
    const energy = smoothstep(0.18, 0.88, clamp(field, 0, 1).mul(0.84)
      .add(displacement.mul(0.5).add(0.5).mul(0.24)));

    const erodeStart = mix(float(0.08), float(0.02), u.uShellMode);
    const threshold = smoothstep(erodeStart, float(0.92), u.uProgress).mul(0.94);
    const mask = smoothstep(threshold.sub(0.12), threshold.add(0.16), energy);
    const crackEdge = smoothstep(threshold.sub(0.05), threshold.add(0.06), energy)
      .mul(float(1.0).sub(smoothstep(threshold.add(0.06), threshold.add(0.22), energy)));

    const heat = clamp(float(1.0).sub(u.uProgress.mul(2.6)).mul(float(0.4).add(energy.mul(0.7))), 0.0, 1.0);
    const body1 = mix(u.uNeonColor.mul(1.25), u.uHotColor.mul(1.45), heat.mul(mix(float(0.88), float(0.42), u.uShellMode)));
    const bodyCol = mix(body1, u.uEmberColor.mul(1.35), clamp(u.uProgress.mul(0.6).add(crackEdge.mul(0.72)), 0.0, 0.85));

    const rimBoost = mix(float(0.55).add(fresnel.mul(1.15)), float(0.35).add(fresnel.mul(1.55)), u.uShellMode);
    const hotBoost = mix(float(1.35), float(1.05), u.uShellMode).mul(float(1.0).sub(u.uProgress.mul(0.48)));
    const col = min(bodyCol.mul(rimBoost.mul(hotBoost).add(crackEdge.mul(1.25))), vec3(2.4, 2.4, 2.4));
    const alpha = clamp(mask.mul(softEdge).mul(u.uOpacity).mul(mix(float(0.85), float(0.68), u.uShellMode)), 0.0, 1.0);
    return vec4(col, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * @param {THREE.Color} hotColor
 * @param {THREE.Color} neonColor
 * @param {number} seed
 * @param {number} intensity
 */
export function createShockwaveTsl(hotColor, neonColor, seed, intensity) {
  const u = {
    uProgress: uniform(0.0),
    uSeed: uniform(seed),
    uIntensity: uniform(intensity),
    uHotColor: uniform(hotColor.clone()),
    uNeonColor: uniform(neonColor.clone()),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const p = uv().sub(0.5);
    const d = length(p).mul(2.0);
    const disc = float(1.0).sub(smoothstep(0.88, 1.0, d));
    const ang = /** @type {any} */ (select(d.greaterThan(1e-4), atan(p.y, p.x), float(0.0)));
    const rays = float(0.68)
      .add(float(0.2).mul(sin(ang.mul(13.0).add(u.uSeed.mul(3.1)).sub(u.uProgress.mul(6.0)))))
      .add(float(0.12).mul(cos(ang.mul(23.0).sub(u.uSeed.mul(2.3)).add(d.mul(8.0)))));

    const ringR = mix(float(0.14), float(0.92), u.uProgress);
    const band = d.sub(ringR);
    const width = float(0.045).add(u.uProgress.mul(0.055));
    const crest = exp(band.mul(band).negate().div(max(width.mul(width), float(1e-4))));
    const wakeDist = max(band.negate(), float(0.0));
    const wake = exp(wakeDist.mul(wakeDist).negate().div(max(width.mul(width).mul(7.5), float(1e-4)))).mul(step(band, 0.02)).mul(0.42);

    const wave = crest.mul(float(0.85).add(rays.mul(0.3))).add(wake.mul(rays)).mul(disc).mul(smoothstep(0.0, 0.14, d));
    const fade = float(1.0).sub(u.uProgress).mul(float(1.0).sub(u.uProgress.mul(0.3)));
    const alpha = clamp(wave.mul(fade).mul(u.uIntensity), 0.0, 1.0);
    const col = min(
      mix(u.uNeonColor.mul(1.15), u.uHotColor.mul(1.55), clamp(crest.mul(float(1.0).sub(u.uProgress.mul(0.45))), 0.0, 1.0)),
      vec3(2.4, 2.4, 2.4),
    );
    return vec4(col, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/**
 * @param {THREE.Color} hotColor
 * @param {THREE.Color} neonColor
 * @param {THREE.Vector2} blastDir
 * @param {number} blastBias
 */
export function createShaftFlareTsl(hotColor, neonColor, blastDir, blastBias) {
  const u = {
    uIntensity: uniform(0.0),
    uBlastDir: uniform(blastDir.clone()),
    uBlastBias: uniform(blastBias),
    uHotColor: uniform(hotColor.clone()),
    uNeonColor: uniform(neonColor.clone()),
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const vUv = uv();
    const vy = vUv.y.mul(2.0).sub(1.0);
    const vert = exp(vy.mul(vy).mul(-3.8)).mul(float(1.0).sub(smoothstep(0.75, 1.0, abs(vy))));
    const xz = vec2(positionLocal.x, positionLocal.z);
    const xzLen = length(xz);
    const wallDir = /** @type {any} */ (select(xzLen.greaterThan(1e-4), xz.div(max(xzLen, float(1e-4))), vec2(1.0, 0.0)));
    const facing = dot(wallDir, u.uBlastDir).mul(0.5).add(0.5);
    const angular = mix(float(1.0), float(0.08).add(float(1.05).mul(pow(max(facing, float(1e-5)), float(8.0)))), u.uBlastBias);
    const ribs = float(0.86).add(float(0.14).mul(sin(vUv.x.mul(6.2831853 * 16.0))));
    const energy = vert.mul(angular).mul(ribs).mul(u.uIntensity);
    const col = min(mix(u.uNeonColor, u.uHotColor, clamp(energy.mul(0.55), 0.0, 0.65)).mul(1.25), vec3(2.0, 2.0, 2.0));
    return vec4(col, clamp(energy, 0.0, 0.95));
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// ---------------------------------------------------------------------------
// 5. Cart Rave Sky & Club Atmosphere (src/sceneExtras.js)
// ---------------------------------------------------------------------------

/**
 * @param {{ pink: number, cyan: number, violet: number, yellow: number, voidHex: number }} colors
 * @param {boolean} lowQ
 */
export function createNeonVoidSkyTsl(colors, lowQ) {
  const u = {
    uTime: uniform(0.0),
    uPink: uniform(new THREE.Color(colors.pink)),
    uCyan: uniform(new THREE.Color(colors.cyan)),
    uViolet: uniform(new THREE.Color(colors.violet)),
    uYellow: uniform(new THREE.Color(colors.yellow)),
    uVoid: uniform(new THREE.Color(colors.voidHex)),
    uQuality: uniform(lowQ ? 0.0 : 1.0),
  };

  const mat = new MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const smoke = (/** @type {any} */ p) => {
    const a = sin(p.x.mul(1.31).add(p.y.mul(0.77)).add(cos(p.z.mul(1.09))));
    const b = sin(p.y.mul(1.67).sub(p.z.mul(0.91)).add(cos(p.x.mul(1.23).add(1.7))));
    const c = sin(p.z.mul(1.41).add(p.x.mul(0.83)).add(cos(p.y.mul(1.17).sub(0.9))));
    return a.mul(b).add(c.mul(0.65)).mul(0.35).add(0.5);
  };

  const outNode = Fn(() => {
    const rd = normalize(positionLocal);
    const t = u.uTime.mul(0.07);
    const cs = cos(t.mul(0.35));
    const sn = sin(t.mul(0.35));
    const rx = rd.x.mul(cs).sub(rd.z.mul(sn));
    const rz = rd.x.mul(sn).add(rd.z.mul(cs));
    const d = vec3(rx, rd.y, rz);

    const elev = smoothstep(-0.18, 0.55, d.y);
    const p1 = d.mul(2.4).add(vec3(t.mul(0.6), t.mul(-0.3), t.mul(0.4)));
    const p2 = d.mul(4.9).add(vec3(t.mul(-0.4), t.mul(0.5), t.mul(-0.3)));
    const n1 = smoke(p1);
    const n2 = smoke(p2);
    const neb = clamp(n1.mul(0.62).add(n2.mul(0.38)), 0.0, 1.0);

    const bandA = /** @type {any} */ (smoothstep(0.35, 0.9, neb).mul(elev));
    const bandB = /** @type {any} */ (smoothstep(0.45, 0.95, n2).mul(elev));
    const bandC = /** @type {any} */ (smoothstep(0.55, 0.98, n1).mul(elev));
    const col = /** @type {any} */ (u.uVoid)
      .add(/** @type {any} */ (u.uViolet).mul(bandA).mul(0.34))
      .add(/** @type {any} */ (u.uPink).mul(bandB).mul(0.18))
      .add(/** @type {any} */ (u.uCyan).mul(bandC).mul(0.14));
    return vec4(col, float(1.0));
  })();

  mat.colorNode = outNode.rgb;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/** @param {THREE.Texture} map @param {THREE.Vector3} lightDir */
export function createMoonTsl(map, lightDir) {
  const u = { uLightDir: uniform(lightDir.clone()) };
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const outNode = Fn(() => {
    const ndl = smoothstep(-0.25, 0.75, dot(normalize(normalWorld), u.uLightDir));
    const base = texture(map, uv()).rgb;
    return vec4(base.mul(float(0.14).add(ndl.mul(0.86))), float(0.72));
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/** @param {THREE.Texture} map @param {THREE.Vector3} lightDir @param {THREE.Color} rimColor */
export function createPlanetTsl(map, lightDir, rimColor) {
  const u = { uLightDir: uniform(lightDir.clone()), uRimColor: uniform(rimColor.clone()) };
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true, fog: false });
  const outNode = Fn(() => {
    const ndl = smoothstep(-0.22, 0.78, dot(normalize(normalWorld), u.uLightDir));
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0);
    const fres = pow(max(float(1.0).sub(ndv), float(1e-5)), float(2.8));
    const base = texture(map, uv()).rgb;
    const col = base.mul(float(0.12).add(ndl.mul(0.88))).add(u.uRimColor.mul(fres).mul(0.38).mul(float(0.25).add(ndl.mul(0.75))));
    return vec4(col, float(0.95));
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/** @param {THREE.Color} rimColor */
export function createAtmoTsl(rimColor) {
  const u = { uColor: uniform(rimColor.clone()) };
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
  });
  const outNode = Fn(() => {
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0);
    const halo = pow(max(ndv, float(1e-5)), float(2.6)).mul(0.42);
    return vec4(u.uColor, halo);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/** @param {THREE.Texture} map @param {THREE.Vector3} lightDir @param {THREE.Color} rimTint */
export function createUfoHullTsl(map, lightDir, rimTint) {
  const u = { uLightDir: uniform(lightDir.clone()), uRimTint: uniform(rimTint.clone()) };
  const mat = new MeshBasicNodeMaterial({ fog: false });
  const outNode = Fn(() => {
    const ndl = float(0.25).add(float(0.75).mul(max(float(0.0), dot(normalize(normalWorld), u.uLightDir))));
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0);
    const fres = pow(max(float(1.0).sub(ndv), float(1e-5)), float(2.4));
    const base = texture(map, uv()).rgb;
    return vec4(base.mul(ndl).add(u.uRimTint.mul(fres).mul(0.45)), float(1.0));
  })();
  mat.colorNode = outNode.rgb;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/** @param {THREE.Color} baseColor @param {number} baseOpacity */
export function createVolumetricBeamTsl(baseColor, baseOpacity) {
  const u = {
    uColor: uniform(baseColor.clone()),
    uOpacity: uniform(baseOpacity),
    uTime: uniform(0.0),
    uPhase: uniform(0.0),
  };
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    forceSinglePass: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const outNode = Fn(() => {
    const vUv = uv();
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0);
    const edge = pow(max(ndv, float(1e-5)), float(1.85));
    const footFade = smoothstep(0.0, 0.15, vUv.y);
    const topFade = float(1.0).sub(smoothstep(0.9, 1.0, vUv.y));
    const distFalloff = float(0.56).add(vUv.y.mul(0.44));
    const wisp = float(0.84).add(float(0.16).mul(sin(vUv.y.mul(12.0).sub(u.uTime.mul(1.8)).add(u.uPhase))));
    const alpha = clamp(edge.mul(footFade).mul(topFade).mul(distFalloff).mul(wisp).mul(u.uOpacity), 0.0, 1.0);
    return vec4(u.uColor, alpha);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

/** @param {{ pink: number, cyan: number, violet: number }} colors */
export function createMoatClubHazeTsl(colors) {
  const u = {
    uTime: uniform(0.0),
    uPink: uniform(new THREE.Color(colors.pink)),
    uCyan: uniform(new THREE.Color(colors.cyan)),
    uViolet: uniform(new THREE.Color(colors.violet)),
  };
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    forceSinglePass: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const outNode = Fn(() => {
    const vUv = uv();
    const ang = atan(positionWorld.z, positionWorld.x);
    const vEnv = smoothstep(0.0, 0.34, vUv.y).mul(float(1.0).sub(smoothstep(0.38, 1.0, vUv.y)));
    const w1 = float(0.5).add(float(0.5).mul(sin(ang.mul(5.0).add(u.uTime.mul(0.18)).add(sin(ang.mul(3.0).sub(u.uTime.mul(0.11)))))));
    const w2 = float(0.5).add(float(0.5).mul(cos(ang.mul(9.0).sub(u.uTime.mul(0.24)).add(vUv.y.mul(4.5)))));
    const puff = smoothstep(0.22, 0.92, w1.mul(0.6).add(w2.mul(0.4)));
    const tint = mix(u.uViolet, mix(u.uPink, u.uCyan, float(0.5).add(float(0.5).mul(sin(ang.mul(2.0).add(u.uTime.mul(0.14)))))), float(0.45));
    // * M4 GFX-05: slightly richer illuminated club rim haze on WebGPU Ultra.
    return vec4(tint, vEnv.mul(puff).mul(0.105));
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  /** @type {any} */ (mat).uniforms = makeUniformProxy(u);
  return mat;
}

// ---------------------------------------------------------------------------
// 6. Crowd Venue-Lit Carts & Kinetic Glowstick Waves (src/effects/crowd.js)
// ---------------------------------------------------------------------------

/**
 * Venue-lit 3D spectator cart TSL material (WebGPU parity for Cart Rave crowd).
 * Shades the playable 3D cart atlas with UV-neon blacklight vibrancy, dark
 * top-cavity shading (using raw geometry coords so every deck tier matches),
 * 4 sweeping colored arena spotlight pools, front-to-back depth falloff,
 * GPU beat bounce/sway, and radial KO stadium waves.
 *
 * @param {THREE.Texture} map
 * @param {{
 *   uTime: { value: number },
 *   uBeatPhase: { value: number },
 *   uBeatAmp: { value: number },
 *   uKoPulse: { value: number },
 *   uKoWave: { value: number },
 *   uKoColor: { value: THREE.Color },
 *   uAccentColor: { value: THREE.Color },
 *   uReducedMotion: { value: number },
 * }} shared
 * @param {{
 *   ambientShadow?: number,
 *   neonGlow?: number,
 *   spotGain?: number,
 *   rimGain?: number,
 *   bounceScale?: number,
 * }} [opts]
 */
export function createLitCrowdCartTsl(map, shared, opts = {}) {
  const mat = new MeshBasicNodeMaterial({
    map,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });

  const uTime = uniform(shared.uTime.value);
  const uBeatPhase = uniform(shared.uBeatPhase.value);
  const uBeatAmp = uniform(shared.uBeatAmp.value);
  const uKoPulse = uniform(shared.uKoPulse.value);
  const uKoWave = uniform(shared.uKoWave.value);
  const uKoColor = uniform(shared.uKoColor.value.clone());
  const uAccentColor = uniform(shared.uAccentColor.value.clone());
  const uReducedMotion = uniform(shared.uReducedMotion.value);

  const uAmbientShadow = uniform(opts.ambientShadow ?? 0.68);
  const uNeonGlow = uniform(opts.neonGlow ?? 0.34);
  const uSpotGain = uniform(opts.spotGain ?? 1.55);
  const uRimGain = uniform(opts.rimGain ?? 0.56);
  const uBounceScale = uniform(opts.bounceScale ?? 1.0);

  // Per-instance attributes:
  // aCrowdMeta = vec4(azimuthRad, tierNorm 0..1, energy 0..1, phaseLag 0..1)
  // aCrowdTint = vec3(r, g, b)
  const aMeta = attribute("aCrowdMeta", "vec4");
  const aTint = attribute("aCrowdTint", "vec3");

  mat.positionNode = Fn(() => {
    const motionOn = float(1.0).sub(uReducedMotion);
    const tier = aMeta.y;
    const energy = aMeta.z;
    const lag = aMeta.w;

    const p = fract(uBeatPhase.sub(lag));
    const oneMinusP = float(1.0).sub(p);
    const beatHop = energy.mul(uBeatAmp).mul(oneMinusP).mul(oneMinusP).mul(0.24).mul(uBounceScale);

    // Radial KO stadium wave rolling from lower deck (0) -> upper deck (1)
    const waveDist = abs(tier.sub(uKoWave));
    const waveBump = exp(waveDist.mul(waveDist).mul(-14.0)).mul(uKoPulse).mul(0.42).mul(uBounceScale);

    const lift = beatHop.add(waveBump).mul(motionOn);
    const sway = sin(uBeatPhase.mul(6.283185).add(aMeta.x.mul(5.0)).add(lag.mul(6.283185)))
      .mul(0.055)
      .mul(energy)
      .mul(motionOn)
      .mul(clamp(positionLocal.y.add(1.0).mul(0.5), 0.0, 1.0));

    return positionLocal.add(vec3(sway, lift, 0.0));
  })();

  const outNode = Fn(() => {
    const tex = texture(map, uv());
    const az = aMeta.x;
    const tier = aMeta.y;
    const energy = aMeta.z;
    const t = uTime.mul(float(1.0).sub(uReducedMotion));

    // Front-to-back depth falloff: vivid neon pop down front/mid, moody atmospheric depth aloft
    const tierFalloff = mix(float(1.0), float(0.36), tier);

    // 4 sweeping arena spotlights carving colored pools across the stands
    const s0 = pow(max(float(1e-5), cos(az.sub(t.mul(0.26)))), float(8.5));
    const s1 = pow(max(float(1e-5), cos(az.sub(t.mul(-0.34).add(1.57)))), float(9.5));
    const s2 = pow(max(float(1e-5), cos(az.sub(t.mul(0.42).add(3.14)))), float(10.5));
    const s3 = pow(max(float(1e-5), cos(az.sub(t.mul(-0.22).add(4.71)))), float(8.5));

    const spotCol = vec3(1.0, 0.17, 0.84).mul(s0)
      .add(vec3(0.13, 0.90, 1.0).mul(s1))
      .add(vec3(1.0, 0.86, 0.28).mul(s2).mul(0.75))
      .add(vec3(0.17, 1.0, 0.50).mul(s3).mul(0.68));

    const waveDist = abs(tier.sub(uKoWave));
    const koGlow = exp(waveDist.mul(waveDist).mul(-12.0)).mul(uKoPulse);

    // Raw local geometry coords (pre-instanceMatrix) so every tier gets identical
    // cavity darkening on the open basket top & crisp neon rim along vertical edges.
    const isTopFace = smoothstep(0.55, 0.85, abs(normalGeometry.y));
    const cavityMul = mix(float(1.0), float(0.18), isTopFace);
    const verticalMask = float(1.0).sub(isTopFace);
    const edgeRim = smoothstep(0.52, 1.02, positionGeometry.y).mul(verticalMask);

    const cartAlbedo = tex.rgb.mul(aTint).mul(cavityMul);

    // Blacklight / UV-reactive neon self-pop on vertical faces (keeps sunglasses & dark wheels crisp!)
    const uvPop = cartAlbedo.mul(uNeonGlow).mul(verticalMask).mul(tierFalloff.mul(0.82).add(0.18));

    const ambient = vec3(0.14, 0.13, 0.22).add(uAccentColor.mul(0.08)).mul(uAmbientShadow).mul(tierFalloff.mul(0.75).add(0.25));
    const keyLight = spotCol.mul(uSpotGain).mul(tierFalloff.mul(0.75).add(0.25)).mul(float(0.76).add(energy.mul(0.34)));
    const rimHue = mix(uAccentColor, aTint, float(0.45));
    const rimLight = rimHue.mul(uRimGain).mul(edgeRim).mul(tierFalloff)
      .add(spotCol.mul(0.52).mul(edgeRim).mul(tierFalloff))
      .add(uKoColor.mul(koGlow).mul(0.95).mul(float(0.35).add(edgeRim.mul(0.65))));

    const rgb = cartAlbedo.mul(ambient.add(keyLight)).add(uvPop).add(rimLight.mul(tex.a));
    return vec4(rgb, tex.a);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  /** @type {any} */ (mat)._syncCrowd = () => {
    uTime.value = shared.uTime.value;
    uBeatPhase.value = shared.uBeatPhase.value;
    uBeatAmp.value = shared.uBeatAmp.value;
    uKoPulse.value = shared.uKoPulse.value;
    uKoWave.value = shared.uKoWave.value;
    uKoColor.value.copy(shared.uKoColor.value);
    uAccentColor.value.copy(shared.uAccentColor.value);
    uReducedMotion.value = shared.uReducedMotion.value;
  };
  return mat;
}

/**
 * Light-Ocean choreographed 3D glowsticks & front-bumper visor neon accents
 * (WebGPU TSL parity for Cart Rave crowd). Glowsticks stay locked 1:1 to their
 * host cart's GPU bounce/KO lift, sway smoothly on the beat, and flow in
 * sweeping 120° arena-wide concert aurora waves + radial KO shockwaves.
 *
 * @param {{
 *   uTime: { value: number },
 *   uBeatPhase: { value: number },
 *   uBeatAmp: { value: number },
 *   uKoPulse: { value: number },
 *   uKoWave: { value: number },
 *   uKoColor: { value: THREE.Color },
 *   uAccentColor: { value: THREE.Color },
 *   uReducedMotion: { value: number },
 * }} shared
 * @param {{ mode: "glowstick" | "visor", intensity?: number }} opts
 */
export function createCrowdGlowstickTsl(shared, opts) {
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });

  const uTime = uniform(shared.uTime.value);
  const uBeatPhase = uniform(shared.uBeatPhase.value);
  const uBeatAmp = uniform(shared.uBeatAmp.value);
  const uKoPulse = uniform(shared.uKoPulse.value);
  const uKoWave = uniform(shared.uKoWave.value);
  const uKoColor = uniform(shared.uKoColor.value.clone());
  const uReducedMotion = uniform(shared.uReducedMotion.value);
  const uGain = uniform(opts.intensity ?? 1.0);

  // aCrowdMeta  = vec4(azimuthRad, tierNorm 0..1, energy 0..1, phaseLag 0..1)
  // aBeaconColor = vec3(r, g, b)
  const aMeta = attribute("aCrowdMeta", "vec4");
  const aColor = attribute("aBeaconColor", "vec3");

  mat.positionNode = Fn(() => {
    const motionOn = float(1.0).sub(uReducedMotion);
    const tier = aMeta.y;
    const energy = aMeta.z;
    const lag = aMeta.w;

    // Exact 1:1 bounce & KO stadium wave matching host cart
    const p = fract(uBeatPhase.sub(lag));
    const oneMinusP = float(1.0).sub(p);
    const beatHop = energy.mul(uBeatAmp).mul(oneMinusP).mul(oneMinusP).mul(0.24);
    const waveDist = abs(tier.sub(uKoWave));
    const waveBump = exp(waveDist.mul(waveDist).mul(-14.0)).mul(uKoPulse).mul(0.42);
    const lift = beatHop.add(waveBump).mul(motionOn);

    if (opts.mode === "glowstick") {
      // Gentle concert baton wave pivoting above the cart basket rim (y ~ 0.65)
      const tipFactor = clamp(positionLocal.y.sub(0.55).mul(1.4), 0.0, 1.0);
      const stickWave = sin(uBeatPhase.mul(6.283185).add(aMeta.x.mul(5.0)).add(lag.mul(6.283185)))
        .mul(0.14)
        .mul(float(0.5).add(energy.mul(0.5)))
        .mul(motionOn)
        .mul(tipFactor);
      return positionLocal.add(vec3(stickWave, lift, 0.0));
    }
    const sway = sin(uBeatPhase.mul(6.283185).add(aMeta.x.mul(5.0)).add(lag.mul(6.283185)))
      .mul(0.055)
      .mul(energy)
      .mul(motionOn)
      .mul(clamp(positionLocal.y.add(1.0).mul(0.5), 0.0, 1.0));
    return positionLocal.add(vec3(sway, lift, 0.0));
  })();

  mat.colorNode = Fn(() => {
    const az = aMeta.x;
    const tier = aMeta.y;
    const lag = aMeta.w;
    const t = uTime.mul(float(1.0).sub(uReducedMotion));
    const bp = float(1.0).sub(fract(uBeatPhase));
    const kick = bp.mul(bp).mul(uBeatAmp);
    const wd = abs(tier.sub(uKoWave));
    const koRing = exp(wd.mul(wd).mul(-14.0)).mul(uKoPulse);

    if (opts.mode === "visor") {
      const spotSweep = pow(max(float(1e-5), cos(az.sub(t.mul(0.26)))), float(6.0))
        .add(pow(max(float(1e-5), cos(az.sub(t.mul(-0.34).add(1.57)))), float(6.0)));
      const tierFade = mix(float(1.0), float(0.36), tier);
      const pulse = float(0.32).add(spotSweep.mul(0.68)).add(kick.mul(0.26)).add(koRing.mul(1.05));
      return mix(aColor, uKoColor, koRing.mul(0.65)).mul(pulse).mul(tierFade).mul(uGain);
    }

    // Kinetic Light-Ocean glowstick choreography:
    // Smooth 120° arena-wide aurora waves + radial beat equalizer ripple + subtle organic shimmer
    const arc1 = pow(max(float(1e-5), sin(az.mul(2.0).sub(t.mul(0.55)).add(tier.mul(2.0))).mul(0.5).add(0.5)), float(2.8));
    const arc2 = pow(max(float(1e-5), cos(az.mul(3.0).add(t.mul(0.38)).sub(tier.mul(2.5))).mul(0.5).add(0.5)), float(3.4));
    const beatWave = exp(abs(tier.sub(fract(uBeatPhase))).mul(-6.5)).mul(uBeatAmp).mul(0.62);
    const sparkle = pow(max(float(1e-5), sin(t.mul(2.0).add(lag.mul(62.8318))).mul(0.5).add(0.5)), float(6.0)).mul(0.35);

    // Harmonious sweeping concert colors blended with each cart's neon stick hue
    const colA = vec3(1.0, 0.17, 0.84);
    const colB = vec3(0.13, 0.90, 1.0);
    const colC = vec3(1.0, 0.86, 0.28);
    const wm = sin(az.mul(1.5).sub(t.mul(0.32)).add(tier.mul(1.5))).mul(0.5).add(0.5);
    let waveCol = mix(colA, colB, wm);
    waveCol = mix(waveCol, colC, arc2.mul(0.45));

    // In shadow between waves, keep rich cart-matched neon hue; inside the wave, blend into arena aurora
    const waveStrength = clamp(arc1.mul(0.85).add(arc2.mul(0.45)).add(beatWave.mul(0.5)), 0.0, 1.0);
    let col = mix(aColor, waveCol, waveStrength.mul(0.72));
    col = mix(col, uKoColor, koRing.mul(0.88));

    // Tip-to-base stick brightness gradient so glowsticks feel like real glowing batons, not solid bars
    const stickGrad = smoothstep(0.65, 1.55, positionGeometry.y).mul(0.55).add(0.45);
    const tierScale = mix(float(1.0), float(0.85), tier);
    const brightness = float(0.24).add(arc1.mul(1.25)).add(arc2.mul(0.58)).add(beatWave.mul(0.95)).add(sparkle.mul(0.65)).add(koRing.mul(1.55));
    return col.mul(brightness).mul(stickGrad).mul(tierScale).mul(uGain);
  })();

  /** @type {any} */ (mat)._syncCrowd = () => {
    uTime.value = shared.uTime.value;
    uBeatPhase.value = shared.uBeatPhase.value;
    uBeatAmp.value = shared.uBeatAmp.value;
    uKoPulse.value = shared.uKoPulse.value;
    uKoWave.value = shared.uKoWave.value;
    uKoColor.value.copy(shared.uKoColor.value);
    uReducedMotion.value = shared.uReducedMotion.value;
  };
  return mat;
}

// ---------------------------------------------------------------------------
// 7. Cart Rave Vinyl Floor Mirror (ReflectorNode — src/levels/arena.js)
// ---------------------------------------------------------------------------

/**
 * Builds a WebGPU `ReflectorNode`-backed vinyl floor reflector matching `createRecordReflector()`
 * (RingGeometry, dark tint, cart-first décor exclusion via `cheapMirror.js`).
 *
 * @param {THREE.BufferGeometry} geo
 * @param {{
 *   textureSize: number,
 *   colorHex: number,
 *   yOffset: number,
 *   vinylGain?: number,
 *   getExcludeRoots: () => THREE.Object3D[],
 *   cartReflections?: {begin: () => void, end: () => void},
 * }} opts
 */
export function createRecordReflectorTsl(geo, opts) {
  // * M4 GFX-05: sharper 0.75× reflection buffer + Fresnel grazing boost + concentric
  // * vinyl groove specular shimmer on the outer vinyl deck (r > 7.2 m). Keep the inner
  // * label zone (r <= 7.2 m) at the dark 0x111111 tint so spindle glare never washes out
  // * the semi-transparent CART RAVE center label.
  const resolutionScale = Math.max(0.5, Math.min(0.85, (opts.textureSize / 1024) * 1.5));
  const reflection = reflector({ resolutionScale, bounces: false });
  const mat = new MeshBasicNodeMaterial();
  const darkTint = new THREE.Color(opts.colorHex);
  const outerTint = darkTint.clone().lerp(new THREE.Color(0x3a2a54), 0.68);
  const vinylGain = uniform(opts.vinylGain ?? 1);
  const waveRadius = uniform(-1);
  Object.assign(mat, { uniforms: { vinylGain, waveRadius } });
  mat.colorNode = Fn(() => {
    const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0);
    const fresnel = pow(max(float(1.0).sub(ndv), float(1e-5)), float(2.2));
    const r = length(vec2(positionLocal.x, positionLocal.y));
    const outerMask = smoothstep(7.2, 10.2, r);
    const groove = float(0.88).add(float(0.12).mul(sin(r.mul(16.0))));
    const tint = mix(tslColor(darkTint), tslColor(outerTint), outerMask);
    const gain = mix(float(1.0), mix(float(0.62), float(1.35), fresnel).mul(groove), outerMask);
    // Same view-dependent groove response as the WebGL record mirror.
    const radial = positionWorld.xz.div(max(r, 0.001));
    const eye = cameraPosition.xz.sub(positionWorld.xz);
    const alignment = abs(dot(radial, eye.div(max(length(eye), 0.001))));
    const phase = r.mul(40);
    const ridge = cos(phase).mul(smoothstep(0.5, 3, fwidth(phase)).oneMinus()).mul(0.5).add(0.5);
    const gloss = pow(max(alignment, float(1e-5)), 12).mul(0.17).add(0.015).mul(ridge.mul(0.8).add(0.2));
    const hue = mix(vec3(0.08, 0.6, 1), vec3(0.94, 0.08, 0.6), radial.x.mul(0.5).add(0.5));
    const distanceToWave = r.sub(waveRadius);
    const wave = exp(distanceToWave.mul(distanceToWave).mul(-.68)).mul(smoothstep(22.5, 25.8, r).oneMinus());
    return /** @type {any} */ (reflection).rgb.mul(tint).mul(gain)
      .add(hue.mul(gloss.mul(vinylGain).add(wave.mul(.16))).mul(outerMask));
  })();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = opts.yOffset;
  mesh.renderOrder = 0;
  mesh.add(reflection.target);
  mesh.userData._cartRaveTextureSize = opts.textureSize;
  // The base node owns the render target. Keep circular references out of userData.
  mesh.userData.resizeReflection = (/** @type {number} */ scale) => {
    reflection.reflector.resolutionScale = scale;
  };
  mesh.userData.cheapMirror = true;
  mesh.userData.isWebGpuReflector = true;

  // * Preserve cheapMirror.js cart-first culling around ReflectorNode's internal render.
  // The nested render advances renderer.info.calls. Three.js caches the scene
  // shader key by call and lights node. Without a separate node, the main pass
  // can reuse the mirror's reduced light key after the full lights are restored.
  const mirrorLighting = new Lighting();
  const reflectorBase = reflection.reflector;
  scaleMirror(reflectorBase);
  if (typeof reflectorBase?.updateBefore === "function") {
    const baseUpdateBefore = reflectorBase.updateBefore.bind(reflectorBase);
    reflectorBase.updateBefore = function cartFirstReflectorUpdate(frame) {
      const roots = opts.getExcludeRoots();
      /** @type {THREE.Object3D[]} */
      const hidden = [];
      for (let i = 0; i < roots.length; i += 1) {
        const root = roots[i];
        if (!root || !root.visible) continue;
        root.visible = false;
        hidden.push(root);
      }
      // The outer renderer has updated the scene. ReflectorNode still updates
      // its virtual camera, just as in the WebGL mirror pass.
      const { scene, renderer } = frame;
      const mainLighting = renderer.lighting;
      const autoUpdate = scene?.matrixWorldAutoUpdate;
      try {
        if (autoUpdate) scene.matrixWorldAutoUpdate = false;
        opts.cartReflections?.begin();
        mirrorLighting.enabled = mainLighting.enabled;
        renderer.lighting = mirrorLighting;
        return baseUpdateBefore(frame);
      } finally {
        renderer.lighting = mainLighting;
        if (autoUpdate) scene.matrixWorldAutoUpdate = true;
        opts.cartReflections?.end();
        for (let i = 0; i < hidden.length; i += 1) {
          hidden[i].visible = true;
        }
      }
    };
  }
  /** @type {any} */ (mesh).dispose = () => {
    mirrorLighting.dispose();
    reflection.dispose();
  };

  return mesh;
}

// ---------------------------------------------------------------------------
// 8. Cart Pattern & Wear TSL Adapter (preserves frozen cartRaveGltf.js traverse)
// ---------------------------------------------------------------------------

// Match FOIL_VERTEX_GLSL and FOIL_EMISSIVE_GLSL. Compute the three groove
// tangents per vertex, then select the direction using the printed mask.
function cartFoil(sample, u, tile) {
  const world = (v) => normalize(modelWorldMatrix.mul(vec4(v, 0)).xyz);
  /** @param {import("three/webgpu").Node<"vec3">} v @param {import("three/webgpu").Node<"vec3">} fallback */
  const unitOr = (v, fallback) => {
    const len = length(v);
    return select(len.greaterThan(1e-4), v.div(max(len, 1e-4)), fallback);
  };
  const n = world(normalLocal);
  const axis = select(abs(normalLocal.z).lessThan(0.9), vec3(0, 0, 1), vec3(1, 0, 0));
  const fallback = normalize(cross(n, world(axis)));
  const tangent = (g) => varying(unitOr(cross(n, world(vec3(g.x, 0, g.y))), fallback));
  const t0 = tangent(u.uFoilGroove0);
  const t1 = tangent(u.uFoilGroove1);
  const t2 = tangent(u.uFoilGroove2);
  const normal = normalize(varying(n)).mul(faceDirection);

  // Skip the spectral work for dry finishes and NPCs. Share the result
  // between diffuse and emissive without adding light to the cart.
  return Fn(() => {
    const result = vec4(0).toVar();
    If(u.uFoilStrength.greaterThan(0), () => {
      const mono = vec3(float(1).sub(sample.r), sample.r, 0);
      const weights = select(u.uPatternMulticolor.greaterThan(0.5), sample, mono);
      const sum = weights.r.add(weights.g).add(weights.b);
      const raw = t0.mul(weights.r).add(t1.mul(weights.g)).add(t2.mul(weights.b));
      const t = select(sum.lessThan(1e-4), normalize(t0), unitOr(raw.div(max(sum, 1e-4)), normalize(t0)));
      const light = normalize(vec3(u.uFoilLightDir));
      const view = normalize(cameraPosition.sub(positionWorld));
      const q = light.add(view);
      const phase = fract(abs(dot(q, t)).mul(float(u.uFoilPitch).div(1000)));
      const wavelength = phase.mul(FOIL_LAMBDA_SPAN_NM).add(FOIL_LAMBDA_MIN_NM).toVar();
      const groove = unitOr(cross(normal, t), vec3(0));
      const along = dot(q, groove).div(FOIL_SIGMA);
      const front = step(0, dot(normal, light)).mul(step(0, dot(normal, view)));
      const coverage = exp(along.mul(along).mul(-0.5)).mul(front).toVar();
      const glint = float(0).toVar();
      // Same three finishes as FOIL_EMISSIVE_GLSL.
      If(u.uFoilPrism.greaterThan(1.5).and(u.uFoilPrism.lessThan(2.5)), () => {
        const sweep = fract(tile.x.add(tile.y.mul(0.5)).sub(u.uFoilPhase));
        const band = smoothstep(0.73, 1, abs(sweep.mul(2).sub(1)));
        glint.assign(smoothstep(0.18, 0.82, sample.b).mul(band));
        coverage.assign(max(coverage, glint));
      }).ElseIf(u.uFoilPrism.greaterThan(0.5), () => {
        const sweep = fract(tile.x.add(tile.y).add(dot(normal, vec3(0.29, 0, 0.37))).add(abs(dot(q, t)).mul(0.25)).sub(u.uFoilPhase));
        const edge = smoothstep(0.22, 0.85, sample.g);
        const fold = abs(sweep.mul(2).sub(1));
        wavelength.assign(mix(wavelength, fold.mul(240).add(420), edge));
        glint.assign(edge.mul(step(u.uFoilPrism, 2.5)).mul(smoothstep(0.86, 1, fold)));
        coverage.assign(max(coverage, edge));
      });
      const weight = coverage.mul(float(u.uFoilMask)).mul(float(u.uFoilStrength)).mul(float(u.uFoilGain));
      /** @param {number} a @param {number} b @param {number} c @param {number} d */
      const band = (a, b, c, d) => smoothstep(a, b, wavelength)
        .mul(float(1).sub(smoothstep(c, d, wavelength)));
      const rgb = vec3(band(500, 600, 650, 720), band(450, 530, 580, 650), band(380, 440, 490, 560))
        .mul(vec3(u.uFoilNeon).mul(0.65).add(0.35));
      const hue = rgb.div(max(max(rgb.r, rgb.g), max(rgb.b, 0.0001)));
      result.assign(vec4(mix(hue, vec3(1), glint.mul(0.92)), weight));
    });
    return result;
  })().toVar();
}

/**
 * Upgrades a cart `MeshPhysicalMaterial` to `MeshPhysicalNodeMaterial` on WebGPU,
 * preserving PBR props, `CART_COLORS`, `cartWearUniforms`, and `cartPatternUniforms`
 * (UV/UV1 pattern mask, multi-accent tint/emissive, and view-dependent spectral foil)
 * without touching `src/carts/cartRaveGltf.js`.
 *
 * @param {THREE.Mesh} mesh
 * @param {Record<string, { value: any }>} patternUniforms
 * @param {boolean} useUv1
 * @returns {THREE.Material}
 */
export function upgradeCartMaterialToTsl(mesh, patternUniforms, useUv1) {
  const srcMat = /** @type {any} */ (mesh.material);
  if (!srcMat || srcMat._isCartTslUpgraded) return srcMat;

  const dstMat = new MeshPhysicalNodeMaterial();
  copyPbrProps(dstMat, srcMat);
  /** @type {any} */ (dstMat)._isCartTslUpgraded = true;

  const maskTex = patternUniforms.uPatternMask.value;
  const hasUv0 = Boolean(mesh.geometry?.hasAttribute?.("uv"));
  const hasPatUv = Boolean(maskTex && mesh.geometry?.hasAttribute?.(useUv1 ? "uv1" : "uv"));
  const baseColor = srcMat.map && hasUv0
    ? texture(srcMat.map, uv()).rgb.mul(tslColor(srcMat.color))
    : tslColor(srcMat.color);

  // A respawn can replace the entire uniform bag on a retained material.
  const u = {};
  const keys = Object.keys(patternUniforms).filter((key) => key !== "uPatternMask");
  for (const key of keys) u[key] = uniform(patternUniforms[key].value);
  const tile = hasPatUv ? uv(useUv1 ? 1 : 0).mul(u.uPatternRepeat) : vec2(0);
  const mask = hasPatUv ? texture(maskTex, tile) : null;
  const sample = mask ? mask.rgb : vec3(1);
  const foil = cartFoil(sample, u, tile);
  const weights = sample.mul(u.uPatternStrength);
  const coverage = min(weights.r.add(weights.g).add(weights.b), 1);
  const valley = float(1).sub(sample.r).mul(u.uPatternStrength);
  const paint = (base, tint, a, b, c, minimum) => {
    const mono = mix(base, tint, valley);
    const multi = base.mul(float(1).sub(coverage))
      .add(a.mul(weights.r)).add(b.mul(weights.g)).add(c.mul(weights.b));
    const printed = select(u.uPatternMulticolor.greaterThan(0.5), multi, mono);
    const peak = max(max(printed.r, printed.g), max(printed.b, minimum));
    return mix(printed, foil.rgb.mul(peak), foil.a);
  };
  dstMat.colorNode = paint(baseColor, u.uPatternTint,
    u.uPatternAccentA, u.uPatternAccentB, u.uPatternAccentC, 0.08);
  dstMat.emissiveNode = paint(materialEmissive, u.uPatternEmissive,
    u.uPatternAccentEmissiveA, u.uPatternAccentEmissiveB, u.uPatternAccentEmissiveC, 0);

  // * Subtle wear roughness lift if cartWearUniforms exist on the material
  const wearU = srcMat.userData?.cartWearUniforms;
  if (wearU) {
    const baseRough = float(srcMat.roughness ?? 0.5);
    const scuffAmt = float((wearU.uWearScuff?.value ?? 0) * 0.18 + (wearU.uWearGrime?.value ?? 0) * 0.12);
    dstMat.roughnessNode = clamp(baseRough.add(scuffAmt), 0.04, 1.0);
  }

  // Match CART_ENAMEL in cartWear.js. Keep all lighting on the physical
  // material so moving scene lights and the arena environment drive the glint.
  const enamelScale = srcMat.defines?.CART_ENAMEL && wearU?.uWearScale?.value;
  if (enamelScale) {
    const p = positionLocal.mul(enamelScale);
    const stroke = dot(p, vec3(5, 94, -7));
    const grain = cos(stroke.add(sin(stroke.mul(.41).add(p.x.mul(16)))));
    const satin = grain.mul(.5).mul(smoothstep(.65, 2.5, fwidth(stroke)).oneMinus()).add(.5);
    const facing = smoothstep(.12, .88, abs(dot(normalView, positionViewDirection)));
    dstMat.clearcoatRoughnessNode = facing.mul(satin.mul(.12).add(.07)).add(srcMat.clearcoatRoughness);
    dstMat.clearcoatNode = facing.mul(satin.mul(.22).add(.18)).oneMinus().mul(srcMat.clearcoat);
  }

  // A respawn can reuse this graph only when its baked inputs still match.
  // Dynamic pattern values come from the new cart's material cache.
  /** @type {any} */ (dstMat)._cartGraphKey = JSON.stringify([
    useUv1, hasUv0, hasPatUv, maskTex?.uuid, srcMat.map?.uuid,
    srcMat.color?.toArray(), srcMat.emissive?.toArray(), srcMat.emissiveIntensity,
    srcMat.roughness, wearU?.uWearScuff?.value, wearU?.uWearGrime?.value,
    enamelScale, srcMat.clearcoat, srcMat.clearcoatRoughness,
  ]);
  dstMat.userData.cartPatternUniforms = patternUniforms;
  const prevBeforeRender = mesh.onBeforeRender;
  mesh.onBeforeRender = function syncCartPatternTsl(renderer, scene, camera, geometry, material, group) {
    const patternUniforms = dstMat.userData.cartPatternUniforms;
    for (const key of keys) u[key].value = patternUniforms[key].value;
    if (mask) mask.value = patternUniforms.uPatternMask.value;
    if (typeof prevBeforeRender === "function") {
      prevBeforeRender.call(this, renderer, scene, camera, geometry, material, group);
    }
  };

  mesh.material = dstMat;
  return dstMat;
}

/** One camera-facing quad per booth fog instance, including the mirrored view. */
export function createBoothFogTsl(params) {
  const mat = new SpriteNodeMaterial(params);
  const puff = attribute("puff", "vec4");
  mat.positionNode = puff.xyz;
  mat.scaleNode = vec2(1, 0.3).mul(puff.w);
  return mat;
}

/** Camera-facing smoke and embers with per-instance RGBA vertex colors. */
export function createBlastBillboardTsl(params) {
  const mat = new SpriteNodeMaterial(params);
  const puff = attribute("puff", "vec4");
  mat.positionNode = puff.xyz;
  mat.scaleNode = vec2(puff.w);
  mat.rotationNode = attribute("spin", "float");
  return mat;
}

/**
 * Skip a light at shader build time only if its entire range misses the shaft.
 * The 3 m margin covers the pipe elbows, flanges and chords between vertices.
 * Moving lights (impacts, cart bounce) always use the regular lighting model.
 * @param {THREE.MeshPhysicalMaterialParameters} params
 * @param {number} radius
 */
export function createPitMaterialTsl(params, radius) {
  const mat = new MeshPhysicalNodeMaterial(params);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + "/pit/" + radius;
  const setup = mat.setupLightingModel.bind(mat);
  mat.setupLightingModel = () => {
    const model = setup();
    const direct = model.direct.bind(model);
    model.direct = (data, builder) => {
      const light = data.lightNode.light;
      const r = light?.userData.fixedRaveRadius;
      if (Number.isFinite(r) && light.distance > 0 && Math.abs(r - radius) > light.distance + 3) return;
      direct(data, builder);
    };
    return model;
  };
  return mat;
}
