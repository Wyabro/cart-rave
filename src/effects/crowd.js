/**
 * crowd.js — Classic-Record rave dressing: venue-lit 3D shopping-cart audience
 * with Light-Ocean choreographed 3D glowsticks, pit-rim barricade, glow ring,
 * searchlights, stadium bowl, and GPU-driven crowd animation (PT3-CROWD).
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). Cross-cutting visibility / quality
 * (setRaveExtrasVisible, applyRaveExtrasQuality) stay in effects.js and read this
 * module's state through the exported live bindings below.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { publicUrl } from "../utils/publicUrl.js";
import { buildAisles, inAisle } from "./raveAisles.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { sampleArenaReactive } from "../levels/arenaReactiveLights.js";
import { mergeStaticMeshesByMaterial } from "../utils/mergeStaticMeshes.js";
import { registerMirrorExclude } from "../utils/cheapMirror.js";
import { beatPhase } from "./beatClock.js";
import { getWebGpuTsl } from "../scene.js";

/** @typedef {import("../effects/ambientParticles.js").CartColorMap} CartColorMap */

let crowdInstanceCount = 3000;
const CROWD_SEARCHLIGHT_SPEEDS = [0.2, 0.35, 0.5, 0.25];
const CROWD_SEARCHLIGHT_COLORS = [0xff2bd6, 0x22e6ff, 0xffe53d, 0x2bff7a];

const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
let crowdStill = false;
const crowdUniforms = {
  uTime: { value: 0 },
  uBeatPhase: { value: 0 },
  uBeatAmp: { value: 0 },
  uKoPulse: { value: 0 },
  uKoWave: { value: -0.5 },
  uKoColor: { value: new THREE.Color(0xff2bd6) },
  uAccentColor: { value: new THREE.Color(0xff2bd6) },
  uReducedMotion: { value: 0 },
};
let manualKoUntil = 0;
const manualKoDurationMs = 950;
const manualKoColor = new THREE.Color(0xff2bd6);
let lastKoStartMs = -10000;
let prevKoT = 0;

/** @type {THREE.InstancedMesh | null} */
let crowdCarts = null;

/**
 * Multi-mesh GPU-animated crowd layers:
 *   [0] Venue-lit 3D shopping carts (`classicCrowdVipCarts`)
 *   [1] Single slender concert glowsticks (`classicCrowdGlowsticksSingle`)
 *   [2] Staggered twin concert glowsticks (`classicCrowdGlowsticksTwin`)
 *   [3] Subtle front-bumper neon visor accents (`classicCrowdVisorAccents`)
 * `crowdCarts` aliases layer[0] for any legacy single-mesh callers.
 * @type {{
 *   mesh: THREE.InstancedMesh,
 *   baseY: Float32Array,
 *   baseQuat: Float32Array,
 *   capacity: number,
 *   fullCount: number,
 *   batchCursor: number,
 *   lastBatchStart: number,
 *   lastBatchEnd: number,
 * }[]}
 */
let crowdLayers = [];

/** @type {THREE.MeshBasicMaterial | null} */
let crowdGlowMat = null;

/** @type {THREE.Mesh | null} */
let crowdGlow = null;

/** @type {Float32Array | null} */
let crowdBaseY = null;

// * Coliseum bowl architecture (seating shell + fascia neon + pit barricade) built with the crowd.
/** @type {THREE.Group | null} */
let stadiumGroup = null;

// * Additive stadium bands (fascia/parapet) whose opacity pulses with the music vibe.
/** @type {THREE.MeshBasicMaterial[]} */
let stadiumPulseMats = [];

/** @type {{
 *   target: THREE.Object3D,
 *   cone: THREE.Mesh | null,
 *   coneMat?: THREE.MeshBasicMaterial | null,
 *   light: THREE.SpotLight,
 *   index: number,
 *   baseColor?: THREE.Color,
 *   baseIntensity?: number,
 *   forceOff?: boolean,
 * }[]} */
let crowdSearchlightEntries = [];

/** @type {number} */
let crowdSearchlightTargetRadius = 0;
/** Source mast radius (crowd ring) — set in initCrowd. */
let crowdSearchlightSourceRadius = 0;

/** @type {{ light: THREE.PointLight | null, bulb: THREE.Mesh | null, index: number, baseOpacity: number, baseColor: THREE.Color }[]} */
let crowdPointLightEntries = [];

/** @type {THREE.InstancedMesh | null} */
let crowdBulbInstancedMesh = null;

const _crowdColorScratch = new THREE.Color();

/**
 * Deterministic PRNG (mulberry32) so crowd placement, bowl wear, and festoon
 * layout are 100% reproducible across sessions and screenshots.
 * @param {number} seed
 * @returns {() => number}
 */
function makeCrowdRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Architectural precast concrete & dark painted steel PBR textures for the
 * coliseum shell, moat apron, and stage bay (keeps exact Rule 3 dark palette).
 * @returns {{ map: THREE.CanvasTexture, roughnessMap: THREE.CanvasTexture }}
 */
function buildBowlSurfaceTextures() {
  const rng = makeCrowdRng(0xc0115e01);
  const w = 256;
  const h = 256;
  const mapCanvas = document.createElement("canvas");
  mapCanvas.width = w;
  mapCanvas.height = h;
  const mctx = mapCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext("2d");

  if (mctx && rctx) {
    // * Neutral light-gray base multiplied by material color so shellMat / moatMat /
    // * bayMat preserve their exact authored neutral black-charcoal values (zero purple cast).
    mctx.fillStyle = "#d6d6d8";
    mctx.fillRect(0, 0, w, h);
    rctx.fillStyle = "#bcbcbc";
    rctx.fillRect(0, 0, w, h);

    // * Subtle formwork slab panels + expansion seams.
    const cols = 4;
    const rows = 4;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const shade = Math.round(202 + (rng() - 0.5) * 24);
        mctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        mctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

        const rVal = Math.round(168 + (rng() - 0.5) * 42);
        rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      }
    }

    // * Recessed mortar / expansion joints.
    mctx.strokeStyle = "rgba(46, 46, 48, 0.65)";
    mctx.lineWidth = 2;
    rctx.strokeStyle = "#e8e8e8";
    rctx.lineWidth = 2;
    for (let i = 0; i <= cols; i += 1) {
      const x = i * cw;
      mctx.beginPath();
      mctx.moveTo(x, 0);
      mctx.lineTo(x, h);
      mctx.stroke();
      rctx.beginPath();
      rctx.moveTo(x, 0);
      rctx.lineTo(x, h);
      rctx.stroke();
    }
    for (let j = 0; j <= rows; j += 1) {
      const y = j * ch;
      mctx.beginPath();
      mctx.moveTo(0, y);
      mctx.lineTo(w, y);
      mctx.stroke();
      rctx.beginPath();
      rctx.moveTo(0, y);
      rctx.lineTo(w, y);
      rctx.stroke();
    }

    // * Fine aggregate grain & subtle tie-rod dimples.
    for (let i = 0; i < 420; i += 1) {
      const gx = Math.floor(rng() * w);
      const gy = Math.floor(rng() * h);
      const v = rng() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(24,24,26,0.12)";
      mctx.fillStyle = v;
      mctx.fillRect(gx, gy, 2, 2);
      const rv = Math.round(145 + rng() * 75);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(gx, gy, 2, 2);
    }
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        mctx.fillStyle = "rgba(34, 34, 36, 0.45)";
        mctx.fillRect(c * cw + 10, r * ch + 10, 3, 3);
        mctx.fillRect((c + 1) * cw - 13, r * ch + 10, 3, 3);
        mctx.fillRect(c * cw + 10, (r + 1) * ch - 13, 3, 3);
        mctx.fillRect((c + 1) * cw - 13, (r + 1) * ch - 13, 3, 3);
      }
    }
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(28, 6);
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(28, 6);
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

// * Lattice mast cross-section: four corner chord legs of `MAST_LEG_SIZE` inset
// * `MAST_SPREAD` from each axis, so the tower's face is 2·0.28 + 0.085 = 0.645 wide.
// * Module scope because the mast material derives its plate repeat from these numbers.
const MAST_SPREAD = 0.28;
const MAST_LEG_SIZE = 0.085;

/**
 * Sculpted 4-leg lattice truss tower with base collar and inward-facing
 * searchlight yoke head — replaces the bare BoxGeometry(0.5, 17, 0.5) mast.
 * Centered at y=0 (spans [-height/2, +height/2]) so top sits cleanly at def.topY.
 * @param {number} height
 * @returns {THREE.BufferGeometry}
 */
function buildLatticeMastGeometry(height) {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const halfH = height * 0.5;

  const addBox = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx || ry || rz) {
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
      g.applyMatrix4(m);
    }
    g.translate(x, y, z);
    parts.push(g);
  };

  // * 4 vertical corner chord legs.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(MAST_LEG_SIZE, height, MAST_LEG_SIZE, sx * MAST_SPREAD, 0, sz * MAST_SPREAD);
    }
  }

  // * Base mounting flange plinth.
  addBox(MAST_SPREAD * 2.9, 0.42, MAST_SPREAD * 2.9, 0, -halfH + 0.21, 0);

  // * Horizontal batten frames + alternating diagonal lattice X-bracing along bays.
  const bays = 8;
  const bayH = (height - 0.8) / bays;
  const spanW = MAST_SPREAD * 2;
  const diagLen = Math.hypot(spanW, bayH);
  const diagAngle = Math.atan2(spanW, bayH);
  for (let b = 0; b <= bays; b += 1) {
    const y = -halfH + 0.4 + b * bayH;
    addBox(spanW + MAST_LEG_SIZE, 0.07, 0.07, 0, y, -MAST_SPREAD);
    addBox(spanW + MAST_LEG_SIZE, 0.07, 0.07, 0, y, MAST_SPREAD);
    addBox(0.07, 0.07, spanW + MAST_LEG_SIZE, -MAST_SPREAD, y, 0);
    addBox(0.07, 0.07, spanW + MAST_LEG_SIZE, MAST_SPREAD, y, 0);
    if (b < bays) {
      const midY = y + bayH * 0.5;
      const sign = b % 2 === 0 ? 1 : -1;
      // * Front/back faces (Z = ±MAST_SPREAD), tilted in XY.
      addBox(0.055, diagLen, 0.055, 0, midY, MAST_SPREAD, 0, 0, sign * diagAngle);
      addBox(0.055, diagLen, 0.055, 0, midY, -MAST_SPREAD, 0, 0, -sign * diagAngle);
      // * Side faces (X = ±MAST_SPREAD), tilted in YZ.
      addBox(0.055, diagLen, 0.055, MAST_SPREAD, midY, 0, sign * diagAngle, 0, 0);
      addBox(0.055, diagLen, 0.055, -MAST_SPREAD, midY, 0, -sign * diagAngle, 0, 0);
    }
  }

  // * Top service head platform + twin searchlight yoke brackets facing -X (inward).
  addBox(MAST_SPREAD * 3.1, 0.2, MAST_SPREAD * 3.1, 0, halfH - 0.1, 0);
  addBox(0.14, 0.72, 0.14, -MAST_SPREAD * 0.6, halfH - 0.52, -MAST_SPREAD * 1.15);
  addBox(0.14, 0.72, 0.14, -MAST_SPREAD * 0.6, halfH - 0.52, MAST_SPREAD * 1.15);
  addBox(0.55, 0.42, 0.9, -MAST_SPREAD * 1.15, halfH - 0.58, 0, 0, 0, 0.28);

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged ?? new THREE.BoxGeometry(0.5, height, 0.5);
}

/**
 * Sleek, tapered concert glowstick baton geometry tucked cleanly into the
 * cart basket rim (two variants: single baton & staggered asymmetric twin pair)
 * so the crowd never reads as cloned symmetric rabbit ears.
 * @param {boolean} twin
 * @returns {THREE.BufferGeometry}
 */
function buildRaveGlowstickGeometry(twin) {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const makeBaton = (x, y, z, rz, height) => {
    const g = new THREE.CylinderGeometry(0.054, 0.068, height, 6);
    g.rotateZ(rz);
    g.translate(x, y, z);
    parts.push(g);
  };
  if (twin) {
    makeBaton(-0.62, 1.18, 0.06, 0.28, 0.96);
    makeBaton(0.64, 1.10, 0.14, -0.34, 0.86);
  } else {
    makeBaton(0.60, 1.18, 0.08, -0.28, 0.98);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new THREE.BoxGeometry(0.06, 0.6, 0.06);
}

/**
 * Modular industrial steel crowd barricade section (2.8m wide x 1.15m tall)
 * with angled front kick-plate, twin stanchions, and top handrail.
 * @returns {THREE.BufferGeometry}
 */
function buildBarricadeSegmentGeometry() {
  const parts = [
    new THREE.BoxGeometry(2.8, 0.09, 0.11).translate(0, 1.08, 0),
    new THREE.BoxGeometry(2.8, 0.06, 0.07).translate(0, 0.62, 0.04),
    new THREE.BoxGeometry(2.8, 0.34, 0.06).translate(0, 0.2, 0.08),
  ];
  for (const sx of [-1.1, 1.1]) {
    parts.push(new THREE.BoxGeometry(0.09, 1.08, 0.14).translate(sx, 0.54, 0.04));
    parts.push(new THREE.BoxGeometry(0.24, 0.08, 0.42).translate(sx, 0.04, 0.14));
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new THREE.BoxGeometry(2.8, 1.1, 0.15);
}

/**
 * Brushed dark steel + acoustic speaker grille textures for the pit barricade
 * and front-rim subwoofer boxes (Rule 1: textured wear & roughness).
 * @param {() => number} rng
 */
function buildCrowdHardwareTextures(rng) {
  const size = 256;
  const steelCanvas = document.createElement("canvas");
  steelCanvas.width = steelCanvas.height = size;
  const sctx = steelCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = roughCanvas.height = size;
  const rctx = roughCanvas.getContext("2d");

  const grilleCanvas = document.createElement("canvas");
  grilleCanvas.width = grilleCanvas.height = size;
  const gctx = grilleCanvas.getContext("2d");

  if (sctx && rctx) {
    sctx.fillStyle = "#1a1b22";
    sctx.fillRect(0, 0, size, size);
    rctx.fillStyle = "#8a8a8a";
    rctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const v = Math.round(24 + (rng() - 0.5) * 8);
      sctx.fillStyle = `rgb(${v},${v + 1},${v + 5})`;
      sctx.fillRect(0, y, size, 1);
    }
    for (let i = 0; i < 200; i += 1) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      sctx.fillStyle = rng() > 0.55 ? "rgba(185,195,215,0.08)" : "rgba(6,6,10,0.22)";
      sctx.fillRect(x, y, 2 + Math.floor(rng() * 5), 2);
      const rv = Math.round(105 + rng() * 95);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, 3, 3);
    }
  }
  if (gctx) {
    gctx.fillStyle = "#101118";
    gctx.fillRect(0, 0, size, size);
    for (const cy of [70, 186]) {
      const grad = gctx.createRadialGradient(128, cy, 8, 128, cy, 52);
      grad.addColorStop(0, "#232533");
      grad.addColorStop(0.65, "#151621");
      grad.addColorStop(1, "#090a10");
      gctx.fillStyle = grad;
      gctx.beginPath();
      gctx.arc(128, cy, 52, 0, Math.PI * 2);
      gctx.fill();
    }
    gctx.fillStyle = "rgba(5,5,9,0.78)";
    for (let y = 4; y < size; y += 8) {
      const off = y % 16 === 0 ? 0 : 4;
      for (let x = off; x < size; x += 8) gctx.fillRect(x, y, 4, 4);
    }
    gctx.strokeStyle = "#2c2e3c";
    gctx.lineWidth = 8;
    gctx.strokeRect(4, 4, size - 8, size - 8);
  }

  const steelMap = new THREE.CanvasTexture(steelCanvas);
  steelMap.colorSpace = THREE.SRGBColorSpace;
  steelMap.wrapS = steelMap.wrapT = THREE.RepeatWrapping;
  steelMap.anisotropy = 4;

  const steelRough = new THREE.CanvasTexture(roughCanvas);
  steelRough.wrapS = steelRough.wrapT = THREE.RepeatWrapping;
  steelRough.anisotropy = 4;

  const grilleMap = new THREE.CanvasTexture(grilleCanvas);
  grilleMap.colorSpace = THREE.SRGBColorSpace;
  grilleMap.wrapS = grilleMap.wrapT = THREE.RepeatWrapping;
  grilleMap.anisotropy = 4;

  return { steelMap, steelRough, grilleMap };
}

/**
 * Venue-lit UV-neon 3D spectator cart material (WebGL2 ShaderMaterial or WebGPU TSL).
 * @param {THREE.Texture} map
 * @param {{ ambientShadow?: number, neonGlow?: number, spotGain?: number, rimGain?: number, bounceScale?: number }} [opts]
 */
function createLitCrowdCartMaterial(map, opts = {}) {
  const tsl = getWebGpuTsl();
  if (tsl?.createLitCrowdCartTsl) {
    return tsl.createLitCrowdCartTsl(map, crowdUniforms, opts);
  }
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uTime: crowdUniforms.uTime,
      uBeatPhase: crowdUniforms.uBeatPhase,
      uBeatAmp: crowdUniforms.uBeatAmp,
      uKoPulse: crowdUniforms.uKoPulse,
      uKoWave: crowdUniforms.uKoWave,
      uKoColor: crowdUniforms.uKoColor,
      uAccentColor: crowdUniforms.uAccentColor,
      uReducedMotion: crowdUniforms.uReducedMotion,
      uAmbientShadow: { value: opts.ambientShadow ?? 0.68 },
      uNeonGlow: { value: opts.neonGlow ?? 0.34 },
      uSpotGain: { value: opts.spotGain ?? 1.55 },
      uRimGain: { value: opts.rimGain ?? 0.56 },
      uBounceScale: { value: opts.bounceScale ?? 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aCrowdMeta;
      attribute vec3 aCrowdTint;
      uniform float uBeatPhase;
      uniform float uBeatAmp;
      uniform float uKoPulse;
      uniform float uKoWave;
      uniform float uReducedMotion;
      uniform float uBounceScale;
      varying vec2 vUv;
      varying vec4 vMeta;
      varying vec3 vTint;
      varying float vLocalY;
      varying float vNormalY;
      void main() {
        vUv = uv;
        vMeta = aCrowdMeta;
        vTint = aCrowdTint;
        vLocalY = position.y;
        vNormalY = normal.y;
        float motionOn = 1.0 - uReducedMotion;
        float tier = aCrowdMeta.y;
        float energy = aCrowdMeta.z;
        float lag = aCrowdMeta.w;
        float p = fract(uBeatPhase - lag);
        float oneMinusP = 1.0 - p;
        float beatHop = energy * uBeatAmp * oneMinusP * oneMinusP * 0.24 * uBounceScale;
        float waveDist = abs(tier - uKoWave);
        float waveBump = exp(-14.0 * waveDist * waveDist) * uKoPulse * 0.42 * uBounceScale;
        float lift = (beatHop + waveBump) * motionOn;
        float sway = sin(uBeatPhase * 6.283185 + aCrowdMeta.x * 5.0 + lag * 6.283185)
          * 0.055 * energy * motionOn * clamp((position.y + 1.0) * 0.5, 0.0, 1.0);
        vec3 pos = position + vec3(sway, lift, 0.0);
        vec4 worldPos = vec4(pos, 1.0);
        #ifdef USE_INSTANCING
          worldPos = instanceMatrix * worldPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uKoPulse;
      uniform float uKoWave;
      uniform vec3 uKoColor;
      uniform vec3 uAccentColor;
      uniform float uReducedMotion;
      uniform float uAmbientShadow;
      uniform float uNeonGlow;
      uniform float uSpotGain;
      uniform float uRimGain;
      varying vec2 vUv;
      varying vec4 vMeta;
      varying vec3 vTint;
      varying float vLocalY;
      varying float vNormalY;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.3) discard;
        float az = vMeta.x;
        float tier = vMeta.y;
        float energy = vMeta.z;
        float t = uTime * (1.0 - uReducedMotion);
        float tierFalloff = mix(1.0, 0.36, tier);

        float s0 = pow(max(1e-5, cos(az - t * 0.26)), 8.5);
        float s1 = pow(max(1e-5, cos(az - (-t * 0.34 + 1.57))), 9.5);
        float s2 = pow(max(1e-5, cos(az - (t * 0.42 + 3.14))), 10.5);
        float s3 = pow(max(1e-5, cos(az - (-t * 0.22 + 4.71))), 8.5);

        vec3 spotCol = vec3(1.0, 0.17, 0.84) * s0
          + vec3(0.13, 0.90, 1.0) * s1
          + vec3(1.0, 0.86, 0.28) * s2 * 0.75
          + vec3(0.17, 1.0, 0.50) * s3 * 0.68;

        float waveDist = abs(tier - uKoWave);
        float koGlow = exp(-12.0 * waveDist * waveDist) * uKoPulse;

        float isTopFace = smoothstep(0.55, 0.85, abs(vNormalY));
        float cavityMul = mix(1.0, 0.18, isTopFace);
        float verticalMask = 1.0 - isTopFace;
        float edgeRim = smoothstep(0.52, 1.02, vLocalY) * verticalMask;

        vec3 cartAlbedo = tex.rgb * vTint * cavityMul;
        vec3 uvPop = cartAlbedo * uNeonGlow * verticalMask * (tierFalloff * 0.82 + 0.18);

        vec3 ambient = (vec3(0.14, 0.13, 0.22) + uAccentColor * 0.08) * uAmbientShadow * (tierFalloff * 0.75 + 0.25);
        vec3 keyLight = spotCol * uSpotGain * (tierFalloff * 0.75 + 0.25) * (0.76 + energy * 0.34);
        vec3 rimHue = mix(uAccentColor, vTint, 0.45);
        vec3 rimLight = rimHue * uRimGain * edgeRim * tierFalloff
          + spotCol * 0.52 * edgeRim * tierFalloff
          + uKoColor * koGlow * 0.95 * (0.35 + edgeRim * 0.65);

        vec3 col = cartAlbedo * (ambient + keyLight) + uvPop + rimLight;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Light-Ocean choreographed 3D glowstick & front-bumper visor neon material
 * (WebGL2 ShaderMaterial or WebGPU TSL parity).
 * @param {{ mode: "glowstick" | "visor", intensity?: number }} opts
 */
function createCrowdGlowstickMaterial(opts) {
  const tsl = getWebGpuTsl();
  if (tsl?.createCrowdGlowstickTsl) {
    return tsl.createCrowdGlowstickTsl(crowdUniforms, opts);
  }
  const isStick = opts.mode === "glowstick" ? 1.0 : 0.0;
  return new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: crowdUniforms.uTime,
      uBeatPhase: crowdUniforms.uBeatPhase,
      uBeatAmp: crowdUniforms.uBeatAmp,
      uKoPulse: crowdUniforms.uKoPulse,
      uKoWave: crowdUniforms.uKoWave,
      uKoColor: crowdUniforms.uKoColor,
      uReducedMotion: crowdUniforms.uReducedMotion,
      uGain: { value: opts.intensity ?? 1.0 },
      uIsStick: { value: isStick },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aCrowdMeta;
      attribute vec3 aBeaconColor;
      uniform float uBeatPhase;
      uniform float uBeatAmp;
      uniform float uKoPulse;
      uniform float uKoWave;
      uniform float uReducedMotion;
      uniform float uIsStick;
      varying vec4 vMeta;
      varying vec3 vColor;
      varying float vLocalY;
      void main() {
        vMeta = aCrowdMeta;
        vColor = aBeaconColor;
        vLocalY = position.y;
        float motionOn = 1.0 - uReducedMotion;
        float tier = aCrowdMeta.y;
        float energy = aCrowdMeta.z;
        float lag = aCrowdMeta.w;
        float p = fract(uBeatPhase - lag);
        float oneMinusP = 1.0 - p;
        float beatHop = energy * uBeatAmp * oneMinusP * oneMinusP * 0.24;
        float wd = abs(tier - uKoWave);
        float waveBump = exp(-14.0 * wd * wd) * uKoPulse * 0.42;
        float lift = (beatHop + waveBump) * motionOn;

        float sway = 0.0;
        if (uIsStick > 0.5) {
          float tipFactor = clamp((position.y - 0.55) * 1.4, 0.0, 1.0);
          sway = sin(uBeatPhase * 6.283185 + aCrowdMeta.x * 5.0 + lag * 6.283185)
            * 0.14 * (0.5 + energy * 0.5) * motionOn * tipFactor;
        } else {
          sway = sin(uBeatPhase * 6.283185 + aCrowdMeta.x * 5.0 + lag * 6.283185)
            * 0.055 * energy * motionOn * clamp((position.y + 1.0) * 0.5, 0.0, 1.0);
        }
        vec3 pos = position + vec3(sway, lift, 0.0);
        vec4 worldPos = vec4(pos, 1.0);
        #ifdef USE_INSTANCING
          worldPos = instanceMatrix * worldPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBeatPhase;
      uniform float uBeatAmp;
      uniform float uKoPulse;
      uniform float uKoWave;
      uniform vec3 uKoColor;
      uniform float uReducedMotion;
      uniform float uGain;
      uniform float uIsStick;
      varying vec4 vMeta;
      varying vec3 vColor;
      varying float vLocalY;
      void main() {
        float az = vMeta.x;
        float tier = vMeta.y;
        float lag = vMeta.w;
        float t = uTime * (1.0 - uReducedMotion);
        float bp = 1.0 - fract(uBeatPhase);
        float kick = bp * bp * uBeatAmp;
        float wd = abs(tier - uKoWave);
        float koRing = exp(-14.0 * wd * wd) * uKoPulse;

        vec3 col;
        if (uIsStick < 0.5) {
          float spotSweep = pow(max(1e-5, cos(az - t * 0.26)), 6.0)
            + pow(max(1e-5, cos(az - (-t * 0.34 + 1.57))), 6.0);
          float tierFade = mix(1.0, 0.36, tier);
          float pulse = 0.32 + spotSweep * 0.68 + kick * 0.26 + koRing * 1.05;
          col = mix(vColor, uKoColor, koRing * 0.65) * pulse * tierFade * uGain;
        } else {
          float arc1 = pow(max(1e-5, sin(az * 2.0 - t * 0.55 + tier * 2.0) * 0.5 + 0.5), 2.8);
          float arc2 = pow(max(1e-5, cos(az * 3.0 + t * 0.38 - tier * 2.5) * 0.5 + 0.5), 3.4);
          float beatWave = exp(-6.5 * abs(tier - fract(uBeatPhase))) * uBeatAmp * 0.62;
          float sparkle = pow(max(1e-5, sin(t * 2.0 + lag * 62.8318) * 0.5 + 0.5), 6.0) * 0.35;

          vec3 colA = vec3(1.0, 0.17, 0.84);
          vec3 colB = vec3(0.13, 0.90, 1.0);
          vec3 colC = vec3(1.0, 0.86, 0.28);
          float wm = sin(az * 1.5 - t * 0.32 + tier * 1.5) * 0.5 + 0.5;
          vec3 waveCol = mix(colA, colB, wm);
          waveCol = mix(waveCol, colC, arc2 * 0.45);

          float waveStrength = clamp(arc1 * 0.85 + arc2 * 0.45 + beatWave * 0.5, 0.0, 1.0);
          col = mix(vColor, waveCol, waveStrength * 0.72);
          col = mix(col, uKoColor, koRing * 0.88);

          float stickGrad = smoothstep(0.65, 1.55, vLocalY) * 0.55 + 0.45;
          float tierScale = mix(1.0, 0.85, tier);
          float brightness = 0.24 + arc1 * 1.25 + arc2 * 0.58 + beatWave * 0.95 + sparkle * 0.65 + koRing * 1.55;
          col = col * brightness * stickGrad * tierScale * uGain;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function crowdTexture(name) {
  const map = typeof Image === "undefined" ? new THREE.Texture()
    : new THREE.TextureLoader().load(publicUrl("models/crowd-" + name + ".webp"));
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// Project the four views baked from the playable cart onto its basket,
// handle and individual wheel housings. Coordinates are measured in the
// prepared GLB's local frame (-Z forward, +Y up). See bake-crowd-cart.mjs.
// Faces stay three-dimensional through the turn, even at the side of the bowl.
function buildCrowdCartGeometry() {
  const positions = [], uv = [], indices = [];
  // Atlas quadrants: front, right, rear, top. Leave a four-pixel gutter.
  function panel(view, corners) {
    const i = positions.length / 3;
    for (const [x,y,z] of corners) {
      const u = view === 1 ? (-z - .019) / 2.598 : (view === 0 ? -x : x) / 2.18;
      const v = view === 3 ? (-z - .019) / 2.598 : y / 2.518;
      uv.push((view % 2) * .5 + .25 + u * 248/512,
        (view < 2 ? .75 : .25) + v * 248/512);
      positions.push(x * .83, y * .83, z * .83);
    }
    indices.push(i,i+1,i+2, i,i+2,i+3);
  }
  // Fit the tapered basket to CartFrame. Keep the visor and handle clear
  // of the sides so their silhouettes read when the fans turn to the beat.
  function across(view, width, bottom, top, z0, z1 = z0) {
    panel(view, [[-width,bottom,z0],[width,bottom,z0],[width,top,z1],[-width,top,z1]]);
  }
  across(0, .79, -.474, .741, -.954, -1.178);
  across(2, .817, -.474, .92, .809, .904);
  across(2, .9, .97, 1.258, 1.12);
  panel(3, [[-.82,.92,.904],[.82,.92,.904],[.79,.741,-1.178],[-.79,.741,-1.178]]);
  for (const side of [-1,1]) {
    const x = side * .82;
    panel(1, [[x,-.474,-.954],[x,-.474,.809],[x,.92,.904],[x,.741,-1.178]]);
    panel(1, [[x,.63,.64],[x,.63,.92],[x,1.22,1.26],[x,1.22,.97]]);
    for (const z of [-.715,.668]) {
      // Separate wheels preserve gaps under the basket. Project
      // tread from the front and sidewall from the right-hand view.
      const outer = side * 1.085, inner = side * .77;
      const a = z - .396, b = z + .396;
      panel(1, [[outer,-1.26,a],[outer,-1.26,b],[outer,-.46,b],[outer,-.46,a]]);
      panel(1, [[inner,-1.26,a],[inner,-1.26,b],[inner,-.46,b],[inner,-.46,a]]);
      for (const edge of [a,b]) {
        panel(0, [[inner,-1.26,edge],[outer,-1.26,edge],[outer,-.46,edge],[inner,-.46,edge]]);
      }
      panel(0, [[side*.38,-.46,z],[inner,-.46,z],[inner,-.9,z],[side*.38,-.9,z]]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
/**
 * Builds the venue-lit 3D shopping-cart crowd, Light-Ocean choreographed 3D
 * glowsticks, pit-rim barricade, glow ring, searchlights, and point lights.
 * @param {THREE.Scene} scene
 * @param {CartColorMap} cartColors Palette source for crowd tinting.
 * @param {number} pitInnerRadius Inner pit radius used for crowd placement rings.
 */
export function initCrowd(scene, cartColors, pitInnerRadius) {
  crowdStill = false;
  manualKoUntil = 0;
  lastKoStartMs = -10000;
  prevKoT = 0;
  crowdUniforms.uTime.value = 0;
  crowdUniforms.uBeatPhase.value = 0;
  crowdUniforms.uBeatAmp.value = 0;
  crowdUniforms.uKoPulse.value = 0;
  crowdUniforms.uKoWave.value = -0.5;
  crowdUniforms.uReducedMotion.value = reducedMotion?.matches ? 1 : 0;

  const rng = makeCrowdRng(0xca27b001);
  const rawPalette = Object.values(cartColors ?? {}).map((entry) => entry.hex);
  const crowdPalette = rawPalette.length > 0 ? rawPalette : CROWD_SEARCHLIGHT_COLORS;
  const dummy = new THREE.Object3D();

  // * Stadium bowl — three banked spectator decks (coliseum).
  const CROWD_RAKE = 0.4;
  const DECK_EDGE_INSET = 1.35;
  const SHELL_SURFACE_Y = -0.1;
  const SEAT_CUSHION_H = 0.1;
  const SEAT_SURFACE_PAD = 0.04;
  const decks = [
    { r0: pitInnerRadius + 2.7, r1: pitInnerRadius + 28.7, y0: -2.9 },
    { r0: pitInnerRadius + 33.7, r1: pitInnerRadius + 55.7, y0: 12 },
    { r0: pitInnerRadius + 59.7, r1: pitInnerRadius + 79.7, y0: 25 },
  ];
  const STAGE_CENTER_R = pitInnerRadius + 15;
  const STAGE_HALF_WIDTH = 12.0;
  const STAGE_HALF_DEPTH = 5.2;
  const stageWedgeHalf = Math.atan2(STAGE_HALF_WIDTH + 2.4, STAGE_CENTER_R);
  const crowdTilt = Math.atan(CROWD_RAKE);

  // * Hard keep-outs for stage, opposite billboard, and searchlight masts.
  const bbRadius = pitInnerRadius + 25;
  /** @type {{ x: number, z: number, radius: number }[]} */
  const crowdKeepOuts = [
    { x: STAGE_CENTER_R, z: 0, radius: 17 },
    { x: -bbRadius, z: 0, radius: 11 },
  ];
  for (let mi = 0; mi < 4; mi += 1) {
    const a = mi * Math.PI * 0.5;
    crowdKeepOuts.push({
      x: Math.cos(a) * (pitInnerRadius + 30),
      z: Math.sin(a) * (pitInnerRadius + 30),
      radius: 3.5,
    });
  }

  /**
   * @param {number} x
   * @param {number} z
   * @returns {boolean}
   */
  function isInCrowdKeepOut(x, z) {
    for (let k = 0; k < crowdKeepOuts.length; k += 1) {
      const ko = crowdKeepOuts[k];
      const dx = x - ko.x;
      const dz = z - ko.z;
      if (dx * dx + dz * dz < ko.radius * ko.radius) return true;
    }
    return false;
  }

  // * Curved-row audience placement across all three decks (upright carts facing the dance floor).
  const seatRng = makeCrowdRng(0xca27c0de);
  const deckRows = [8, 7, 6];
  const colSpacing = [2.02, 2.30, 2.62];
  const scaleRange = [[0.62, 0.80], [0.68, 0.86], [0.74, 0.92]];
  /** @type {{
   *   x: number, z: number, surfaceY: number, a: number, deckIndex: number,
   *   tierNorm: number, scale: number, yawJitter: number, energy: number,
   *   phaseLag: number, seed: number, colorHex: number, isDarkClub: boolean,
   * }[]} */
  const seats = [];
  const darkClubPalette = [0x3c3e56, 0x2f3248, 0x4b4462, 0x363d4f];
  for (let d = 0; d < decks.length; d += 1) {
    const rows = deckRows[d];
    const deck = decks[d];
    const rStart = deck.r0 + 2.2;
    const rEnd = deck.r1 - 1.9;
    const wedge = d === 0 ? stageWedgeHalf + 0.036 : d === 1 ? stageWedgeHalf * 0.48 : 0;
    const arcSpan = Math.PI * 2 - wedge * 2;
    for (let row = 0; row < rows; row += 1) {
      const rowT = rows === 1 ? 0.5 : row / (rows - 1);
      const rBase = rStart + rowT * (rEnd - rStart);
      const cols = Math.max(8, Math.floor((rBase * arcSpan) / colSpacing[d]));
      for (let col = 0; col < cols; col += 1) {
        if (seatRng() < 0.14) continue;
        const frac = (col + 0.35 + seatRng() * 0.3) / cols;
        const a = wedge + frac * arcSpan;
        const r = rBase + (seatRng() - 0.5) * 0.40;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (inAisle(d, a, r) || isInCrowdKeepOut(x, z)) continue;
        const surfaceY = deck.y0 + SHELL_SURFACE_Y + (r - deck.r0) * CROWD_RAKE + SEAT_CUSHION_H;
        const [sMin, sMax] = scaleRange[d];
        const scale = sMin + seatRng() * (sMax - sMin);
        const tierNorm = (d + rowT) / decks.length;
        const seed = seatRng();
        // 74% vivid brand-palette neon finishes + 26% dark club obsidian/slate for rhythm & contrast
        const isDarkClub = seed >= 0.74;
        const colorHex = isDarkClub
          ? darkClubPalette[Math.floor(seed * 571) % darkClubPalette.length]
          : crowdPalette[Math.floor(seed * 997) % crowdPalette.length];
        seats.push({
          x,
          z,
          surfaceY,
          a,
          deckIndex: d,
          tierNorm,
          scale,
          yawJitter: (seatRng() - 0.5) * 0.42,
          energy: 0.28 + seatRng() * 0.72,
          phaseLag: ((a / (Math.PI * 2)) * 2.0 + tierNorm * 0.65 + seatRng() * 0.14) % 1,
          seed,
          colorHex,
          isDarkClub,
        });
      }
    }
  }

  const cartGeo = buildCrowdCartGeometry();
  cartGeo.computeBoundingBox();
  const cartBox = cartGeo.boundingBox;
  const footLift = cartBox ? -cartBox.min.y : 0.9;
  const halfLen = cartBox ? 0.5 * Math.max(cartBox.max.x - cartBox.min.x, cartBox.max.z - cartBox.min.z, 0.5) : 0.8;
  // Keep carts upright on stepped treads so sunglasses & smiles face the arena cleanly.
  const appliedTilt = crowdTilt * 0.08;
  const bankPad = halfLen * Math.sin(appliedTilt) * 0.5;
  const tiltQuat = new THREE.Quaternion();
  const tiltAxis = new THREE.Vector3();

  const cartCount = seats.length;
  crowdInstanceCount = Math.max(1, cartCount);
  const cartMeta = new Float32Array(cartCount * 4);
  const cartTint = new Float32Array(cartCount * 3);
  const cartTex = crowdTexture("cart");
  const cartMat = createLitCrowdCartMaterial(cartTex, {
    ambientShadow: 0.68,
    neonGlow: 0.34,
    spotGain: 1.55,
    rimGain: 0.56,
    bounceScale: 1.0,
  });
  const cartMesh = new THREE.InstancedMesh(cartGeo, cartMat, Math.max(1, cartCount));
  cartMesh.name = "classicCrowdVipCarts";
  cartMesh.count = cartCount;
  cartMesh.frustumCulled = false;

  const cartBaseY = new Float32Array(cartCount);
  const cartBaseQuat = new Float32Array(cartCount * 4);
  const _darkMix = new THREE.Color(0x201d32);
  for (let i = 0; i < cartCount; i += 1) {
    const s = seats[i];
    const y = s.surfaceY + SEAT_SURFACE_PAD + (footLift + bankPad) * s.scale;
    dummy.position.set(s.x, y, s.z);
    dummy.scale.setScalar(s.scale);
    dummy.rotation.set(0, Math.PI / 2 - s.a + s.yawJitter, 0);
    tiltAxis.set(-Math.sin(s.a), 0, Math.cos(s.a));
    tiltQuat.setFromAxisAngle(tiltAxis, appliedTilt);
    dummy.quaternion.premultiply(tiltQuat);
    dummy.updateMatrix();
    cartMesh.setMatrixAt(i, dummy.matrix);
    cartBaseY[i] = y;
    dummy.quaternion.toArray(cartBaseQuat, i * 4);

    cartMeta[i * 4 + 0] = s.a;
    cartMeta[i * 4 + 1] = s.tierNorm;
    cartMeta[i * 4 + 2] = s.energy;
    cartMeta[i * 4 + 3] = s.phaseLag;

    _crowdColorScratch.setHex(s.colorHex);
    if (!s.isDarkClub) _crowdColorScratch.lerp(_darkMix, 0.08);
    cartTint[i * 3 + 0] = _crowdColorScratch.r;
    cartTint[i * 3 + 1] = _crowdColorScratch.g;
    cartTint[i * 3 + 2] = _crowdColorScratch.b;
  }
  cartGeo.setAttribute("aCrowdMeta", new THREE.InstancedBufferAttribute(cartMeta, 4));
  cartGeo.setAttribute("aCrowdTint", new THREE.InstancedBufferAttribute(cartTint, 3));
  cartMesh.instanceMatrix.needsUpdate = true;
  if (typeof /** @type {any} */ (cartMat)._syncCrowd === "function") {
    cartMesh.onBeforeRender = () => /** @type {any} */ (cartMat)._syncCrowd();
  }
  registerMirrorExclude(cartMesh);
  scene.add(cartMesh);

  // * Light-Ocean choreographed 3D glowstick subsets (~24% single baton, ~18% staggered twin batons)
  // * plus sleek front-bumper neon visor accents on ~26% of lower/mid carts.
  /** @param {typeof seats} subset @param {THREE.BufferGeometry} geo @param {"glowstick" | "visor"} mode @param {string} name @param {number} intensity @param {boolean} mirrorAlternating */
  function buildPropLayer(subset, geo, mode, name, intensity, mirrorAlternating) {
    const n = subset.length;
    const pMeta = new Float32Array(n * 4);
    const pCol = new Float32Array(n * 3);
    const mat = createCrowdGlowstickMaterial({ mode, intensity });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    mesh.name = name;
    mesh.count = n;
    mesh.frustumCulled = false;
    const pBaseY = new Float32Array(n);
    const pBaseQuat = new Float32Array(n * 4);
    for (let i = 0; i < n; i += 1) {
      const s = subset[i];
      const y = s.surfaceY + SEAT_SURFACE_PAD + (footLift + bankPad) * s.scale;
      dummy.position.set(s.x, y, s.z);
      const sx = mirrorAlternating && i % 2 === 1 ? -s.scale : s.scale;
      dummy.scale.set(sx, s.scale, s.scale);
      dummy.rotation.set(0, Math.PI / 2 - s.a + s.yawJitter, 0);
      tiltAxis.set(-Math.sin(s.a), 0, Math.cos(s.a));
      tiltQuat.setFromAxisAngle(tiltAxis, appliedTilt);
      dummy.quaternion.premultiply(tiltQuat);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      pBaseY[i] = y;
      dummy.quaternion.toArray(pBaseQuat, i * 4);

      pMeta[i * 4 + 0] = s.a;
      pMeta[i * 4 + 1] = s.tierNorm;
      pMeta[i * 4 + 2] = s.energy;
      pMeta[i * 4 + 3] = s.phaseLag;

      const stickHex = s.isDarkClub ? crowdPalette[i % crowdPalette.length] : s.colorHex;
      _crowdColorScratch.setHex(stickHex);
      pCol[i * 3 + 0] = _crowdColorScratch.r;
      pCol[i * 3 + 1] = _crowdColorScratch.g;
      pCol[i * 3 + 2] = _crowdColorScratch.b;
    }
    geo.setAttribute("aCrowdMeta", new THREE.InstancedBufferAttribute(pMeta, 4));
    geo.setAttribute("aBeaconColor", new THREE.InstancedBufferAttribute(pCol, 3));
    mesh.instanceMatrix.needsUpdate = true;
    if (typeof /** @type {any} */ (mat)._syncCrowd === "function") {
      mesh.onBeforeRender = () => /** @type {any} */ (mat)._syncCrowd();
    }
    registerMirrorExclude(mesh);
    scene.add(mesh);
    return {
      mesh,
      baseY: pBaseY,
      baseQuat: pBaseQuat,
      capacity: n,
      fullCount: n,
      batchCursor: 0,
      lastBatchStart: 0,
      lastBatchEnd: 0,
    };
  }

  const singleStickSeats = seats.filter((s) => {
    const h = (s.seed * 13.37) % 1;
    return h < (s.deckIndex === 0 ? 0.20 : 0.26);
  });
  const twinStickSeats = seats.filter((s) => {
    const h = (s.seed * 13.37) % 1;
    const lo = s.deckIndex === 0 ? 0.20 : 0.26;
    const hi = s.deckIndex === 0 ? 0.36 : 0.45;
    return h >= lo && h < hi;
  });
  const visorSeats = seats.filter((s) => s.deckIndex < 2 && ((s.seed * 29.7) % 1) < 0.28);

  const singleStickLayer = buildPropLayer(
    singleStickSeats,
    buildRaveGlowstickGeometry(false),
    "glowstick",
    "classicCrowdGlowsticksSingle",
    1.35,
    true,
  );
  const twinStickLayer = buildPropLayer(
    twinStickSeats,
    buildRaveGlowstickGeometry(true),
    "glowstick",
    "classicCrowdGlowsticks",
    1.28,
    false,
  );
  const visorLayer = buildPropLayer(
    visorSeats,
    new THREE.BoxGeometry(0.96, 0.09, 0.1).translate(0, 0.36, -0.84),
    "visor",
    "classicCrowdVisorAccents",
    0.92,
    false,
  );

  crowdLayers = [
    {
      mesh: cartMesh,
      baseY: cartBaseY,
      baseQuat: cartBaseQuat,
      capacity: cartCount,
      fullCount: cartCount,
      batchCursor: 0,
      lastBatchStart: 0,
      lastBatchEnd: 0,
    },
    singleStickLayer,
    twinStickLayer,
    visorLayer,
  ];
  crowdCarts = crowdLayers[0].mesh;
  crowdBaseY = crowdLayers[0].baseY;
  applyCrowdBudget(getQualityKnobs().crowdCount);

  if (typeof window !== "undefined") {
    /** @type {any} */ (window).__pt3Crowd = {
      mode: "vip-neon-glowsticks",
      triggerReaction(type, hex = 0xff2bd6) {
        if (type === "ko") {
          manualKoUntil = performance.now() + manualKoDurationMs;
          manualKoColor.setHex(hex);
        }
      },
      getStats() {
        return {
          mode: "vip-neon-glowsticks",
          layers: crowdLayers.map((l) => ({ name: l.mesh.name, count: l.mesh.count, capacity: l.capacity })),
        };
      },
    };
  }

  // * Seating shell — modest stepped rows + muted club-plastic seats + steel pit barricade.
  stadiumGroup = new THREE.Group();
  stadiumGroup.add(buildAisles(decks, CROWD_RAKE, stageWedgeHalf));
  {
    const hw = buildCrowdHardwareTextures(makeCrowdRng(0xba221ca0));
    const barricadeMat = new THREE.MeshStandardMaterial({
      color: 0x262833,
      map: hw.steelMap,
      roughnessMap: hw.steelRough,
      metalness: 0.72,
      roughness: 0.45,
    });
    const deck0 = decks[0];
    const barR = deck0.r0 + 0.55;
    const barY = deck0.y0 + SHELL_SURFACE_Y + (barR - deck0.r0) * CROWD_RAKE + 0.06;
    const barWedge = stageWedgeHalf + 0.03;
    const barSpan = Math.PI * 2 - barWedge * 2;
    const barSlots = Math.floor((barR * barSpan) / 2.95);
    const barPlacements = [];
    for (let i = 0; i < barSlots; i += 1) {
      const a = barWedge + ((i + 0.5) / barSlots) * barSpan;
      if (inAisle(0, a, barR)) continue;
      const x = Math.cos(a) * barR;
      const z = Math.sin(a) * barR;
      if (isInCrowdKeepOut(x, z)) continue;
      barPlacements.push({ x, y: barY, z, a });
    }
    const barMesh = new THREE.InstancedMesh(
      buildBarricadeSegmentGeometry(),
      barricadeMat,
      Math.max(1, barPlacements.length),
    );
    barMesh.name = "classicCrowdBarricade";
    barMesh.userData.noMerge = true;
    for (let i = 0; i < barPlacements.length; i += 1) {
      const p = barPlacements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, Math.PI / 2 - p.a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barMesh.setMatrixAt(i, dummy.matrix);
    }
    barMesh.instanceMatrix.needsUpdate = true;
    stadiumGroup.add(barMesh);

    const subMat = new THREE.MeshStandardMaterial({
      color: 0x353746,
      map: hw.grilleMap,
      roughnessMap: hw.steelRough,
      metalness: 0.42,
      roughness: 0.65,
    });
    const subPlacements = [];
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const norm = a > Math.PI ? a - Math.PI * 2 : a;
      if (Math.abs(norm) < stageWedgeHalf + 0.1) continue;
      const r = deck0.r0 + 1.15;
      if (inAisle(0, a, r)) continue;
      subPlacements.push({ a, r, y: deck0.y0 + SHELL_SURFACE_Y + (r - deck0.r0) * CROWD_RAKE + 0.68 });
    }
    const subMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.2, 1.35, 1.4),
      subMat,
      Math.max(1, subPlacements.length),
    );
    subMesh.name = "classicVipRimSubs";
    subMesh.userData.noMerge = true;
    for (let i = 0; i < subPlacements.length; i += 1) {
      const p = subPlacements[i];
      dummy.position.set(Math.cos(p.a) * p.r, p.y, Math.sin(p.a) * p.r);
      dummy.rotation.set(0, Math.PI / 2 - p.a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      subMesh.setMatrixAt(i, dummy.matrix);
    }
    subMesh.instanceMatrix.needsUpdate = true;
    stadiumGroup.add(subMesh);
  }
  {
    const shellSurfaceY = SHELL_SURFACE_Y;
    const topDeck = decks[decks.length - 1];
    const parapetY = topDeck.y0 + (topDeck.r1 - topDeck.r0) * CROWD_RAKE + 2.5;
    // * Moat floor height — dedicated band between pit rim and lower-deck front.
    // * Kept off y=-3 so it never coplanar-fights the outer void ground disc.
    const moatFloorY = -2.92;
    const bowlSurf = buildBowlSurfaceTextures();
    // A little reflected club light between fixtures keeps the panel seams readable.
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x101012,
      map: bowlSurf.map,
      roughnessMap: bowlSurf.roughnessMap,
      metalness: 0.3,
      roughness: 0.82,
      emissive: 0x161618,
      emissiveMap: bowlSurf.map,
      emissiveIntensity: 0.6,
      side: THREE.DoubleSide,
    });
    const moatMat = new THREE.MeshStandardMaterial({
      color: 0x101012,
      map: bowlSurf.map,
      roughnessMap: bowlSurf.roughnessMap,
      metalness: 0.45,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });

    // * Black stadium plastic — neutral charcoal seat blocks, dark matte aisles,
    // * neutral step-edge nosing, armrest dividers, and deterministic scuff wear.
    // * No purple tint in fills so stands stay black under club neon (Wyatt item 15).
    const seatRng = makeCrowdRng(0x5ea7b001);
    const seatCanvas = document.createElement("canvas");
    seatCanvas.width = 256;
    seatCanvas.height = 128;
    const sctx = seatCanvas.getContext("2d");
    const seatRoughCanvas = document.createElement("canvas");
    seatRoughCanvas.width = 256;
    seatRoughCanvas.height = 128;
    const srctx = seatRoughCanvas.getContext("2d");
    if (sctx && srctx) {
      const seatsAcross = 8;
      const seatW = 256 / seatsAcross;
      // * Base: neutral dark charcoal so seat texture detail reads without purple cast.
      sctx.fillStyle = "#232326";
      sctx.fillRect(0, 0, 256, 128);
      srctx.fillStyle = "#b8b8b8";
      srctx.fillRect(0, 0, 256, 128);
      for (let i = 0; i < seatsAcross; i += 1) {
        const x = i * seatW;
        if (i % 4 === 3) {
          // * Concrete aisle steps — darker matte tread with faint neutral safety nosing.
          sctx.fillStyle = "#18181b";
          sctx.fillRect(x, 0, seatW, 128);
          srctx.fillStyle = "#dadada";
          srctx.fillRect(x, 0, seatW, 128);
          for (let st = 16; st < 128; st += 32) {
            sctx.fillStyle = "rgba(210, 210, 215, 0.15)";
            sctx.fillRect(x + 3, st, seatW - 6, 3);
            sctx.fillStyle = "rgba(6, 6, 8, 0.5)";
            sctx.fillRect(x + 2, st + 3, seatW - 4, 2);
          }
          continue;
        }
        // * Alternate two close charcoal tones for seat blocks (cohesive, not rainbow).
        const warm = i % 2 === 0;
        sctx.fillStyle = warm ? "#2a2a2e" : "#252528";
        sctx.fillRect(x + 2, 44, seatW - 4, 78);
        // * Satin molded plastic seat pan (slightly smoother than concrete aisles).
        srctx.fillStyle = "#929292";
        srctx.fillRect(x + 3, 46, seatW - 6, 74);
        // * Soft backrest band in slightly lighter charcoal.
        sctx.fillStyle = warm ? "#323237" : "#2c2c31";
        sctx.fillRect(x + 3, 6, seatW - 6, 40);
        srctx.fillStyle = "#868686";
        srctx.fillRect(x + 4, 8, seatW - 8, 36);
        // * Center molded rib highlight + dark armrest edge.
        sctx.fillStyle = "rgba(235, 235, 240, 0.08)";
        sctx.fillRect(x + 6, 12, seatW - 12, 4);
        sctx.fillStyle = "rgba(8, 8, 10, 0.5)";
        sctx.fillRect(x + 1, 8, 3, 112);
        // * Thin frame.
        sctx.strokeStyle = "rgba(0,0,0,0.35)";
        sctx.lineWidth = 1.5;
        sctx.strokeRect(x + 2, 6, seatW - 4, 116);
      }
      // * Deterministic foot-traffic scuff wear across treads & backs.
      for (let k = 0; k < 180; k += 1) {
        const sx = Math.floor(seatRng() * 256);
        const sy = Math.floor(seatRng() * 128);
        sctx.fillStyle = seatRng() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(6,6,8,0.14)";
        sctx.fillRect(sx, sy, 2 + Math.floor(seatRng() * 3), 2);
        const rv = Math.round(125 + seatRng() * 90);
        srctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        srctx.fillRect(sx, sy, 3, 3);
      }
      // * Row divider — soft neutral highlight, not a glow stick.
      sctx.fillStyle = "rgba(200,200,205,0.12)";
      sctx.fillRect(0, 46, 256, 2);
    }
    const seatTex = new THREE.CanvasTexture(seatCanvas);
    seatTex.wrapS = seatTex.wrapT = THREE.RepeatWrapping;
    seatTex.colorSpace = THREE.SRGBColorSpace;
    seatTex.anisotropy = 4;
    seatTex.repeat.set(40, 5);
    const seatRoughTex = new THREE.CanvasTexture(seatRoughCanvas);
    seatRoughTex.wrapS = seatRoughTex.wrapT = THREE.RepeatWrapping;
    seatRoughTex.anisotropy = 4;
    seatRoughTex.repeat.set(40, 5);
    const seatMat = new THREE.MeshStandardMaterial({
      map: seatTex,
      roughnessMap: seatRoughTex,
      color: 0xf0f0f2,
      metalness: 0.12,
      roughness: 0.7,
      emissive: 0xffffff,
      emissiveMap: seatTex,
      emissiveIntensity: 0.85,
      side: THREE.DoubleSide,
    });

    /**
     * Low stepped seat profile — tread + shallow cushion + short back + riser.
     * Kept low so crowd instances (keyed to SEAT_CUSHION_H) don't clip backrests.
     * @param {{ r0: number, r1: number, y0: number }} deck
     * @param {number} rows
     * @returns {THREE.Vector2[]}
     */
    function buildSeatRowProfile(deck, rows) {
      const pts = [];
      const span = deck.r1 - deck.r0;
      for (let i = 0; i < rows; i += 1) {
        const t0 = i / rows;
        const t1 = (i + 1) / rows;
        const rA = deck.r0 + span * t0;
        const rB = deck.r0 + span * t1;
        const yA = deck.y0 + shellSurfaceY + (rA - deck.r0) * CROWD_RAKE;
        const yB = deck.y0 + shellSurfaceY + (rB - deck.r0) * CROWD_RAKE;
        const rowW = rB - rA;
        // * Floor tread.
        pts.push(new THREE.Vector2(rA, yA));
        // * Shallow cushion (matches SEAT_CUSHION_H).
        pts.push(new THREE.Vector2(rA + rowW * 0.15, yA + SEAT_CUSHION_H * 0.55));
        pts.push(new THREE.Vector2(rA + rowW * 0.58, yA + SEAT_CUSHION_H));
        // * Short backrest — readable seat shape without stabbing into the crowd.
        pts.push(new THREE.Vector2(rA + rowW * 0.68, yA + SEAT_CUSHION_H + 0.16));
        pts.push(new THREE.Vector2(rA + rowW * 0.78, yA + SEAT_CUSHION_H + 0.18));
        // * Riser to next row.
        pts.push(new THREE.Vector2(rB, yB));
      }
      return pts;
    }

    // * --- Moat apron (pit rim → lower deck front) ---
    {
      const moatInner = pitInnerRadius;
      const moatOuter = decks[0].r0;
      const moatProfile = [
        new THREE.Vector2(moatInner, -3.0),
        new THREE.Vector2(moatInner + 0.18, moatFloorY),
        new THREE.Vector2(moatOuter - 0.55, moatFloorY),
        new THREE.Vector2(moatOuter - 0.1, decks[0].y0 + shellSurfaceY),
        new THREE.Vector2(moatOuter, decks[0].y0 + shellSurfaceY),
      ];
      const moatGeo = new THREE.LatheGeometry(moatProfile, 128);
      stadiumGroup.add(new THREE.Mesh(moatGeo, moatMat));

      const glowInner = moatInner + 0.35;
      const glowOuter = moatOuter - 0.45;
      if (glowOuter > glowInner) {
        const crowdGlowGeo = new THREE.RingGeometry(glowInner, glowOuter, 96);
        crowdGlowMat = new THREE.MeshBasicMaterial({
          color: 0xff2bd6,
          transparent: true,
          opacity: 0.07,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          forceSinglePass: true,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        crowdGlow = new THREE.Mesh(crowdGlowGeo, crowdGlowMat);
        crowdGlow.rotation.x = -Math.PI / 2;
        crowdGlow.position.y = moatFloorY + 0.04;
        stadiumGroup.add(crowdGlow);
      }
    }

    // * All three decks share the same stepped seat profile (tread + cushion +
    // * short back + riser). Lower bowl carves the stage bay; mid/upper are full rings
    // * so they read as continuous grandstand bands matching the lower bowl.
    // * Row count scales with deck span so step size stays ~consistent (~2.6m/row).
    for (let d = 0; d < decks.length; d += 1) {
      const deck = decks[d];
      const span = deck.r1 - deck.r0;
      const rows = Math.max(7, Math.round(span / 2.6));
      const seatPts = buildSeatRowProfile(deck, rows);
      const seatGeo = d === 0
        ? new THREE.LatheGeometry(
          seatPts,
          96,
          Math.PI / 2 + stageWedgeHalf,
          Math.PI * 2 - stageWedgeHalf * 2,
        )
        : new THREE.LatheGeometry(seatPts, 96);
      // * Scale U in geometry space so all 3 decks share 1 seatMat + 2 GPU textures
      // * (matching the old repeat 40 + d * 8 without cloning materials/textures).
      if (d > 0) {
        const uv = seatGeo.getAttribute("uv");
        if (uv) {
          const uScale = (40 + d * 8) / 40;
          for (let k = 0; k < uv.count; k += 1) {
            uv.setX(k, uv.getX(k) * uScale);
          }
          uv.needsUpdate = true;
        }
      }
      stadiumGroup.add(new THREE.Mesh(seatGeo, seatMat));
    }

    // * Deck-break risers + thin under-seat backers — NOT a single diagonal spine.
    // * A spine from mid.r0 → top.r1 sat *inward* of the seat rake (slope ~0.51 vs
    // * 0.4) and fully occluded mid/upper seating from the field. Each break is a
    // * short fascia face; each deck gets a shell slightly *outside/below* seats.
    {
      // * Vertical face under mid-deck front (stage bay back wall + bowl continuity).
      const midFrontWall = [
        new THREE.Vector2(decks[1].r0, -3),
        new THREE.Vector2(decks[1].r0, decks[1].y0 + shellSurfaceY),
        new THREE.Vector2(decks[1].r0 + 0.2, decks[1].y0 + shellSurfaceY),
        new THREE.Vector2(decks[1].r0 + 0.2, -3),
      ];
      stadiumGroup.add(new THREE.Mesh(new THREE.LatheGeometry(midFrontWall, 64), shellMat));

      // * Riser faces in the 5m radial gaps between decks (lower→mid, mid→upper).
      for (let d = 0; d < decks.length - 1; d += 1) {
        const lower = decks[d];
        const upper = decks[d + 1];
        const lowerTopY =
          lower.y0 + shellSurfaceY + (lower.r1 - lower.r0) * CROWD_RAKE;
        const upperFrontY = upper.y0 + shellSurfaceY;
        const riserPts = [
          new THREE.Vector2(lower.r1, lowerTopY),
          new THREE.Vector2(lower.r1 + 0.35, lowerTopY + 0.15),
          new THREE.Vector2(upper.r0 - 0.35, upperFrontY - 0.1),
          new THREE.Vector2(upper.r0, upperFrontY),
        ];
        stadiumGroup.add(new THREE.Mesh(new THREE.LatheGeometry(riserPts, 64), shellMat));
      }

      // * Thin under-seat backer per mid/upper deck — same rake as seats, offset
      // * slightly *below* the tread so it never covers the seat mesh from the field.
      const underOffset = 0.55;
      for (let d = 1; d < decks.length; d += 1) {
        const deck = decks[d];
        const underPts = [
          new THREE.Vector2(deck.r0, deck.y0 + shellSurfaceY - underOffset),
          new THREE.Vector2(
            deck.r1,
            deck.y0 + shellSurfaceY + (deck.r1 - deck.r0) * CROWD_RAKE - underOffset,
          ),
        ];
        stadiumGroup.add(new THREE.Mesh(new THREE.LatheGeometry(underPts, 64), shellMat));
      }

      // * Outer parapet wall only at the top rim (skyline) — never cuts through seats.
      const topSeatY =
        topDeck.y0 + shellSurfaceY + (topDeck.r1 - topDeck.r0) * CROWD_RAKE;
      const parapetPts = [
        new THREE.Vector2(topDeck.r1, topSeatY),
        new THREE.Vector2(topDeck.r1, parapetY),
        new THREE.Vector2(topDeck.r1 + 0.9, parapetY + 0.5),
        new THREE.Vector2(topDeck.r1 + 0.9, topSeatY - 1.2),
      ];
      stadiumGroup.add(new THREE.Mesh(new THREE.LatheGeometry(parapetPts, 64), shellMat));
    }

    // * Deck-break floors — radial gaps between tiers used to be covered by the
    // * full-arena ground disc. Now that the disc starts outside the bowl, fill
    // * those annuli so you don't look into empty void between risers.
    {
      const voidFloorY = -3.02;
      const breakPairs = [
        [decks[0].r1 + 0.15, decks[1].r0 - 0.15],
        [decks[1].r1 + 0.15, decks[2].r0 - 0.15],
      ];
      for (const [r0, r1] of breakPairs) {
        if (r1 <= r0 + 0.2) continue;
        const breakGeo = new THREE.LatheGeometry(
          [new THREE.Vector2(r0, voidFloorY), new THREE.Vector2(r1, voidFloorY)],
          64,
        );
        stadiumGroup.add(new THREE.Mesh(breakGeo, shellMat));
      }
    }

    // * Fascia + bay neon pulse mats (reset once per stadium rebuild).
    stadiumPulseMats = [];

    // =====================================================================
    // * Stage bay filler — the lower shell is deliberately open in the stage
    // * wedge, but that left a void around the floating stage box. Fill floor,
    // * plinth, rear connector, and cheek walls so the stage reads as built into
    // * the bowl instead of hovering in a hole.
    // =====================================================================
    {
      const bayPhiStart = Math.PI / 2 - stageWedgeHalf;
      const bayPhiLength = stageWedgeHalf * 2;
      const bayFloorY = -2.92;
      const bayApronStartR = decks[0].r0;
      const lowerTopY = decks[0].y0 + shellSurfaceY + (decks[0].r1 - decks[0].r0) * CROWD_RAKE;
      const stageFrontR = STAGE_CENTER_R - STAGE_HALF_DEPTH;
      const stageBackR = STAGE_CENTER_R + STAGE_HALF_DEPTH;
      // * Radial distance to the rectangular stage's rear outer corners (plus side curbs)
      // * so the circular rear ramp never pokes up through the stage back corners.
      const stageBackCornerR = Math.hypot(stageBackR + 0.15, STAGE_HALF_WIDTH + 0.45);
      // * Matches initStage exactly: stageY(-3) + DECK_TOP_Y(1.55) = -1.45.
      const stageDeckTopY = -1.45;
      const stageUnderY = stageDeckTopY - 0.07; // Hidden inside the 0.4m stageBase slab, never coplanar.
      const midDeckR0 = decks[1].r0;
      const midDeckFrontY = decks[1].y0 + shellSurfaceY;

      // * Dark neutral apron with subtle precast slab read so the stage bay reads as
      // * intentional textured black architecture rather than flat void or squished stripes.
      const bayMat = new THREE.MeshStandardMaterial({
        color: 0x101012,
        map: bowlSurf.map,
        roughnessMap: bowlSurf.roughnessMap,
        metalness: 0.4,
        roughness: 0.78,
        emissive: 0x141416,
        emissiveMap: bowlSurf.map,
        emissiveIntensity: 0.45,
        side: THREE.DoubleSide,
      });
      const bayAccentMat = new THREE.MeshStandardMaterial({
        color: 0x161618,
        map: bowlSurf.map,
        roughnessMap: bowlSurf.roughnessMap,
        metalness: 0.5,
        roughness: 0.62,
        emissive: 0x161618,
        emissiveMap: bowlSurf.map,
        emissiveIntensity: 0.35,
        side: THREE.DoubleSide,
      });

      // * Continuous bay floor profile (radius, height): moat outer lip → front apron →
      // * under-stage bed (held flat past rear rectangular stage corners) → rear ramp
      // * segments staying strictly below the cheek top chord at every breakpoint.
      const bayProfile = [
        new THREE.Vector2(bayApronStartR, decks[0].y0 + shellSurfaceY),
        new THREE.Vector2(bayApronStartR + 0.6, bayFloorY),
        new THREE.Vector2(stageFrontR - 0.35, bayFloorY),
        new THREE.Vector2(stageFrontR, stageUnderY),
        new THREE.Vector2(stageBackCornerR, stageUnderY),
        new THREE.Vector2(decks[0].r1, lowerTopY - 0.06),
        new THREE.Vector2(midDeckR0, midDeckFrontY - 0.06),
        new THREE.Vector2(midDeckR0 + 0.08, midDeckFrontY - 0.06),
      ];
      const bayDeckGeo = new THREE.LatheGeometry(bayProfile, 48, bayPhiStart, bayPhiLength);
      // * Normalize U to world arc fraction so bowlSurf.map (repeat 28×6 for a full 2π bowl)
      // * tiles at true concrete slab scale instead of squeezing 28× into the 27° stage wedge.
      const bayUv = bayDeckGeo.getAttribute("uv");
      if (bayUv) {
        const arcFrac = bayPhiLength / (Math.PI * 2);
        for (let k = 0; k < bayUv.count; k += 1) {
          bayUv.setX(k, bayUv.getX(k) * arcFrac);
        }
        bayUv.needsUpdate = true;
      }
      stadiumGroup.add(new THREE.Mesh(bayDeckGeo, bayMat));

      // * Grounded front plinth step — axis-aligned to the rectangular stage front and
      // * seated all the way down to bayFloorY so no curved lip shelf hovers in mid-air
      // * past the stage corners; stops 1.5cm short of stageBase.
      const lipTopY = stageDeckTopY - 0.02;
      const lipHeight = lipTopY - bayFloorY;
      const lipMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, lipHeight, STAGE_HALF_WIDTH * 2 + 0.84),
        bayAccentMat,
      );
      lipMesh.position.set(stageFrontR - 0.29, bayFloorY + lipHeight * 0.5, 0);
      stadiumGroup.add(lipMesh);

      // * Cheek walls — one continuous solid section from the moat curb to the mid-deck
      // * fascia wall. Top follows the exact lower-bowl seat rake chord (+0.06m overlap,
      // * which lies at or below every seatPts cushion/backrest point) and stays strictly
      // * above the bay ramp at every breakpoint so bay floor never pokes through cheek.
      // * Bottom closes well below the moat/bay floors so no ray can pass into open void.
      const cheekBottomY = bayFloorY - 0.4;
      const cheekStartY = decks[0].y0 + shellSurfaceY + 0.04;
      /** @type {{ r: number, y: number }[]} */
      const cheekTopProfile = [
        { r: pitInnerRadius, y: bayFloorY + 0.04 },
        { r: bayApronStartR, y: cheekStartY },
        { r: decks[0].r1, y: lowerTopY + 0.06 },
        { r: midDeckR0, y: midDeckFrontY },
      ];
      const cheekThickness = 0.55;

      /**
       * Builds one cheek as an extruded (r, y) profile, then maps into the radial
       * cut plane at lathe angle `phi`.
       * @param {number} phi
       * @returns {THREE.BufferGeometry}
       */
      function buildAngledCheekGeometry(phi) {
        const shape = new THREE.Shape();
        const first = cheekTopProfile[0];
        shape.moveTo(first.r, cheekBottomY);
        for (let i = 0; i < cheekTopProfile.length; i += 1) {
          shape.lineTo(cheekTopProfile[i].r, cheekTopProfile[i].y);
        }
        const last = cheekTopProfile[cheekTopProfile.length - 1];
        shape.lineTo(last.r, cheekBottomY);
        shape.lineTo(first.r, cheekBottomY);

        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: cheekThickness,
          bevelEnabled: false,
          steps: 1,
        });
        // * Extrude: X=r, Y=height, Z=0..thickness. Map into world cut plane.
        const pos = geo.attributes.position;
        const sin = Math.sin(phi);
        const cos = Math.cos(phi);
        // * Thickness axis = angular tangent (cos φ, 0, -sin φ).
        const halfT = cheekThickness * 0.5;
        for (let i = 0; i < pos.count; i += 1) {
          const r = pos.getX(i);
          const y = pos.getY(i);
          const t = pos.getZ(i) - halfT;
          pos.setXYZ(
            i,
            r * sin + t * cos,
            y,
            r * cos - t * sin,
          );
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        return geo;
      }

      for (const sign of [-1, 1]) {
        const phi = Math.PI / 2 + sign * stageWedgeHalf;
        stadiumGroup.add(new THREE.Mesh(buildAngledCheekGeometry(phi), shellMat));
      }

      // * Stage side curbs — axis-aligned parallel to the rectangular stage sides so they
      // * cannot swing into the stage corners like radially rotated boxes used to. Top is
      // * flush with stage deck and inner face clears stageBase by 2cm on each side.
      const wingLength = stageBackR - stageFrontR;
      for (const sign of [-1, 1]) {
        const wing = new THREE.Mesh(
          new THREE.BoxGeometry(wingLength, 0.3, 0.4),
          bayAccentMat,
        );
        wing.position.set(
          STAGE_CENTER_R,
          stageDeckTopY - 0.15,
          sign * (STAGE_HALF_WIDTH + 0.22),
        );
        stadiumGroup.add(wing);
      }

      // * Continuous magenta edge neon along the cheek rake from the lower-bowl front curb
      // * up to the mid-deck fascia (no broken midpoint gaps and no stub crossing the moat).
      const bayNeonMat = new THREE.MeshBasicMaterial({
        color: 0xff2bd6,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      bayNeonMat.userData.baseOpacity = 0.55;
      stadiumPulseMats.push(bayNeonMat);
      for (const sign of [-1, 1]) {
        const phi = Math.PI / 2 + sign * stageWedgeHalf;
        const sin = Math.sin(phi);
        const cos = Math.cos(phi);
        for (let i = 1; i < cheekTopProfile.length - 1; i += 1) {
          const a = cheekTopProfile[i];
          const b = cheekTopProfile[i + 1];
          const midR = (a.r + b.r) * 0.5;
          const midY = (a.y + b.y) * 0.5 + 0.06;
          const segLen = Math.hypot(b.r - a.r, b.y - a.y);
          const neon = new THREE.Mesh(
            new THREE.BoxGeometry(0.1, 0.12, segLen * 1.005),
            bayNeonMat,
          );
          neon.position.set(midR * sin, midY, midR * cos);
          // * Aim segment along the profile chord in the radial-height plane.
          const radialPitch = Math.atan2(b.y - a.y, b.r - a.r);
          neon.rotation.order = "YXZ";
          neon.rotation.y = phi;
          neon.rotation.x = -radialPitch;
          stadiumGroup.add(neon);
        }
      }
    }

    // * Fascia neon — one additive band riding each deck-break riser (magenta then
    // * cyan), the "deck edge" read of a televised arena bowl. No lights, bloom does
    // * the lifting. The lower band carves the stage wedge like the shell (it would
    // * cut across the stage otherwise); the upper band passes above the truss and
    // * stays a full ring. All bands pulse via stadiumPulseMats in updateCrowd.
    const bandThetaStart = Math.PI / 2 + stageWedgeHalf;
    const bandThetaLength = Math.PI * 2 - stageWedgeHalf * 2;
    const fasciaDefs = [
      { deck: decks[0], color: 0xff2bd6, carve: true },
      { deck: decks[1], color: 0x2bd6ff, carve: false },
    ];
    for (const def of fasciaDefs) {
      const topY = def.deck.y0 + shellSurfaceY + (def.deck.r1 - def.deck.r0) * CROWD_RAKE;
      const bandGeo = def.carve
        ? new THREE.CylinderGeometry(def.deck.r1 + 0.3, def.deck.r1 + 0.3, 0.5, 96, 1, true, bandThetaStart, bandThetaLength)
        : new THREE.CylinderGeometry(def.deck.r1 + 0.3, def.deck.r1 + 0.3, 0.5, 96, 1, true);
      const bandMat = new THREE.MeshBasicMaterial({
        color: def.color,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        forceSinglePass: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      bandMat.userData.baseOpacity = 0.7;
      stadiumPulseMats.push(bandMat);
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.y = topY + 0.8;
      stadiumGroup.add(band);
    }

    // * Parapet skyline ring at the top rim + a light strip along each deck's front
    // * edge — cheap additive bands that blend the crowd bowl into the arena glow.
    const parapetMat = new THREE.MeshBasicMaterial({
      color: 0xff2bd6,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      forceSinglePass: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    parapetMat.userData.baseOpacity = 0.45;
    stadiumPulseMats.push(parapetMat);
    const parapetBand = new THREE.Mesh(
      new THREE.CylinderGeometry(topDeck.r1 + 0.4, topDeck.r1 + 0.4, 0.6, 96, 1, true),
      parapetMat,
    );
    parapetBand.position.y = parapetY - 0.3;
    stadiumGroup.add(parapetBand);

    const stripMat = new THREE.MeshBasicMaterial({
      color: 0xa229e6,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      forceSinglePass: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let d = 0; d < decks.length; d += 1) {
      const deck = decks[d];
      // * Only the lower strip carves the stage bay; mid/upper decks are full rings.
      const stripGeo = d === 0
        ? new THREE.CylinderGeometry(deck.r0 + 0.15, deck.r0 + 0.15, 0.35, 96, 1, true, bandThetaStart, bandThetaLength)
        : new THREE.CylinderGeometry(deck.r0 + 0.15, deck.r0 + 0.15, 0.35, 96, 1, true);
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.y = deck.y0 + 0.15;
      stadiumGroup.add(strip);
    }

    // * Light masts — one InstancedMesh of 4-leg lattice truss towers with inward-facing
    // * searchlight yoke heads (plus one of faceted octagonal lantern tips): 4 in the
    // * deck-break gap topping out exactly where the crowd searchlights sit (y=25),
    // * and 8 around the upper rim (topY + 0.45 = 50.35, matching the 8 sky lasers).
    const mastHeight = 17;
    const mastDefs = [];
    for (let i = 0; i < 4; i += 1) {
      // * Matches the searchlight ring: angle i·90°, r = pitInnerRadius + 30, y = 25.
      mastDefs.push({ angle: i * Math.PI * 0.5, r: pitInnerRadius + 30, topY: 25 });
    }
    const rimDeck = decks[decks.length - 1];
    const rimTopY = rimDeck.y0 + shellSurfaceY + (rimDeck.r1 - rimDeck.r0) * CROWD_RAKE;
    for (let i = 0; i < 8; i += 1) {
      mastDefs.push({
        angle: (i + 0.5) * Math.PI * 0.25,
        r: rimDeck.r1,
        topY: rimTopY + mastHeight,
      });
    }
    const mastGeo = buildLatticeMastGeometry(mastHeight);
    // * Bare mastMat read as flat dark bars at close range, so the towers borrow the
    // * bowl's precast plate set. One tile carries 4 plates per axis, so a tile must
    // * span equal world size in U and V for the plates to stay square. The lattice
    // * face is MAST_SPREAD*2 + MAST_LEG_SIZE = 0.645 wide against 17 tall, so one tile
    // * across the width takes mastHeight / mastWidth = 26.36 tiles up the height —
    // * 0.645 / 4 = 0.161 m plates. Clones keep the bowl's own 28x6 repeat untouched,
    // * and the set ships no normal map, so plates read from albedo + roughness alone.
    const mastPlateRepeat = mastHeight / (MAST_SPREAD * 2 + MAST_LEG_SIZE);
    const mastMap = bowlSurf.map.clone();
    mastMap.repeat.set(1, mastPlateRepeat);
    mastMap.needsUpdate = true;
    const mastRoughnessMap = bowlSurf.roughnessMap.clone();
    mastRoughnessMap.repeat.set(1, mastPlateRepeat);
    mastRoughnessMap.needsUpdate = true;
    const mastMat = new THREE.MeshStandardMaterial({
      color: 0x1e1e20,
      map: mastMap,
      roughnessMap: mastRoughnessMap,
      metalness: 0.78,
      roughness: 0.42,
    });
    const masts = new THREE.InstancedMesh(mastGeo, mastMat, mastDefs.length);
    masts.name = "classicBowlLatticeMasts";
    const tipGeo = new THREE.CylinderGeometry(0.4, 0.48, 0.86, 8);
    const tipMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mastTips = new THREE.InstancedMesh(tipGeo, tipMat, mastDefs.length);
    mastTips.name = "classicBowlMastTips";
    const tipColor = new THREE.Color();
    for (let i = 0; i < mastDefs.length; i += 1) {
      const def = mastDefs[i];
      const mx = Math.cos(def.angle) * def.r;
      const mz = Math.sin(def.angle) * def.r;
      dummy.position.set(mx, def.topY - mastHeight / 2, mz);
      dummy.scale.set(1, 1, 1);
      // * Local -X searchlight yoke aims radially inward toward the vinyl arena.
      dummy.rotation.set(0, -def.angle, 0);
      dummy.updateMatrix();
      masts.setMatrixAt(i, dummy.matrix);
      dummy.position.y = def.topY + 0.45;
      dummy.updateMatrix();
      mastTips.setMatrixAt(i, dummy.matrix);
      // * Index 1 = green-booth azimuth — keep tip dimmer so the stand lamp doesn't
      // * add another white flare on top of the SpotLight rake.
      const tipHex = i === 1
        ? 0x1a8a9a
        : (i % 2 === 0 ? 0xff2bd6 : 0x2bd6ff);
      mastTips.setColorAt(i, tipColor.setHex(tipHex));
    }
    masts.instanceMatrix.needsUpdate = true;
    mastTips.instanceMatrix.needsUpdate = true;
    if (mastTips.instanceColor) mastTips.instanceColor.needsUpdate = true;
    stadiumGroup.add(masts);
    stadiumGroup.add(mastTips);

    // =====================================================================
    // * Outer-bowl facelift (above the pit, outside the dancefloor) — rave
    // * coliseum cladding, moat party rings, vertical neon ribs, crown lights.
    // * This is what you see looking UP/OUT from the vinyl, not the pit shaft.
    // =====================================================================
    {
      const RAVE_NEON = [0xff2bd6, 0x22e6ff, 0xffe53d, 0x39ff14, 0xff7a1a];

      // * Procedural panel texture for exterior cladding (cheap canvas, tiled).
      const panelCanvas = document.createElement("canvas");
      panelCanvas.width = panelCanvas.height = 256;
      const pctx = panelCanvas.getContext("2d");
      if (pctx) {
        // * Neutral black fascia backing — neon grid/motif accents stay, purple base does not.
        pctx.fillStyle = "#141416";
        pctx.fillRect(0, 0, 256, 256);
        pctx.strokeStyle = "rgba(255,43,214,0.22)";
        pctx.lineWidth = 2;
        for (let i = 0; i <= 4; i += 1) {
          pctx.beginPath();
          pctx.moveTo((i / 4) * 256, 0);
          pctx.lineTo((i / 4) * 256, 256);
          pctx.stroke();
          pctx.beginPath();
          pctx.moveTo(0, (i / 4) * 256);
          pctx.lineTo(256, (i / 4) * 256);
          pctx.stroke();
        }
        pctx.fillStyle = "rgba(34,230,255,0.08)";
        for (let u = 0; u < 4; u += 1) {
          for (let v = 0; v < 4; v += 1) {
            if ((u + v) % 2 === 0) {
              pctx.fillRect(u * 64 + 6, v * 64 + 6, 52, 52);
            }
          }
        }
        // * Tiny cart silhouettes as a repeating motif.
        pctx.fillStyle = "rgba(255,229,61,0.12)";
        for (let i = 0; i < 8; i += 1) {
          const x = 20 + (i % 4) * 60;
          const y = 30 + Math.floor(i / 4) * 120;
          pctx.fillRect(x, y, 28, 14);
          pctx.fillRect(x + 4, y - 10, 20, 10);
        }
      }
      const panelTex = new THREE.CanvasTexture(panelCanvas);
      panelTex.wrapS = panelTex.wrapT = THREE.RepeatWrapping;
      panelTex.colorSpace = THREE.SRGBColorSpace;
      panelTex.repeat.set(24, 3);
      panelTex.anisotropy = 4;

      const cladMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: panelTex,
        metalness: 0.55,
        roughness: 0.45,
        emissive: 0xffffff,
        emissiveMap: panelTex,
        emissiveIntensity: 0.85,
        side: THREE.DoubleSide,
      });

      // * CLAD-REPEAT-1: the authored 2:1 cart motif sits in panelTex at repeat(24, 3),
      // * but the three decks differ in radius (73/100/124 m) and wall height
      // * (12.2/10.6/9.8 m), so the shared repeat stretched the motif between rings
      // * (~4.7× on deck 2 vs deck 0). Normalize per deck in UV space — deck 0 keeps
      // * its authored look (identity), decks 1–2 scale to the same world-space motif
      // * size — while ONE shared texture+material stays, so the stadium merge below
      // * still collapses the cladding to a single draw call.
      const refCladR = decks[0].r1 + 0.55;
      const refWallH = Math.max(2.5, (decks[0].r1 - decks[0].r0) * CROWD_RAKE + 1.8);

      // * Exterior cladding cylinders — slightly proud of each deck outer radius so
      // * the bowl reads as a built coliseum wall from the field, not a thin lathe.
      for (let d = 0; d < decks.length; d += 1) {
        const deck = decks[d];
        const deckTopY = deck.y0 + shellSurfaceY + (deck.r1 - deck.r0) * CROWD_RAKE;
        const deckBotY = deck.y0 + shellSurfaceY;
        const wallH = Math.max(2.5, deckTopY - deckBotY + 1.8);
        const wallY = (deckTopY + deckBotY) * 0.5 + 0.4;
        const cladR = deck.r1 + 0.55;
        const cladGeo = d === 0
          ? new THREE.CylinderGeometry(
            cladR, cladR, wallH, 96, 1, true,
            bandThetaStart, bandThetaLength,
          )
          : new THREE.CylinderGeometry(cladR, cladR, wallH, 96, 1, true);
        // * Scale UVs by (circumference, wall-height) ratio vs deck 0 so the shared
        // * repeat renders a constant world-space motif on every ring.
        const uvScaleX = cladR / refCladR;
        const uvScaleY = wallH / refWallH;
        if (d !== 0) {
          const uv = cladGeo.attributes.uv;
          for (let i = 0; i < uv.count; i += 1) {
            uv.setXY(i, uv.getX(i) * uvScaleX, uv.getY(i) * uvScaleY);
          }
          uv.needsUpdate = true;
        }
        const clad = new THREE.Mesh(cladGeo, cladMat);
        clad.position.y = wallY;
        stadiumGroup.add(clad);

        // * Outer glow seam under each clad band (club LED skirting).
        const seamMat = new THREE.MeshBasicMaterial({
          color: RAVE_NEON[d % RAVE_NEON.length],
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          forceSinglePass: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        seamMat.userData.baseOpacity = 0.55;
        stadiumPulseMats.push(seamMat);
        const seamGeo = d === 0
          ? new THREE.CylinderGeometry(
            cladR + 0.08, cladR + 0.08, 0.28, 96, 1, true,
            bandThetaStart, bandThetaLength,
          )
          : new THREE.CylinderGeometry(cladR + 0.08, cladR + 0.08, 0.28, 96, 1, true);
        const seam = new THREE.Mesh(seamGeo, seamMat);
        seam.position.y = deckBotY + 0.2;
        stadiumGroup.add(seam);
      }

      // * Vertical neon ribs around the mid + upper exterior (party columns).
      const RIB_COUNT = 24;
      const ribGeo = new THREE.BoxGeometry(0.35, 1, 0.22);
      const ribMatPink = new THREE.MeshBasicMaterial({
        color: 0xff2bd6,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const ribMatCyan = new THREE.MeshBasicMaterial({
        color: 0x22e6ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      ribMatPink.userData.baseOpacity = 0.65;
      ribMatCyan.userData.baseOpacity = 0.65;
      stadiumPulseMats.push(ribMatPink, ribMatCyan);
      for (let d = 1; d < decks.length; d += 1) {
        const deck = decks[d];
        const deckTopY = deck.y0 + shellSurfaceY + (deck.r1 - deck.r0) * CROWD_RAKE;
        const deckBotY = deck.y0 + shellSurfaceY;
        const ribH = Math.max(3, deckTopY - deckBotY + 1.2);
        const ribY = (deckTopY + deckBotY) * 0.5;
        const ribR = deck.r1 + 0.72;
        for (let i = 0; i < RIB_COUNT; i += 1) {
          // * Skip stage-facing wedge on mid deck only lightly; upper full ring.
          const a = (i / RIB_COUNT) * Math.PI * 2;
          if (d === 1) {
            // * Normalize angle near +X stage bay
            let ang = a;
            while (ang > Math.PI) ang -= Math.PI * 2;
            while (ang < -Math.PI) ang += Math.PI * 2;
            // * Stage is at world angle 0 (cos/sin); skip ±stageWedgeHalf.
            // * World angle θ: x=r cos θ, z=r sin θ. Our a is the same.
            if (Math.abs(ang) < stageWedgeHalf * 0.85) continue;
          }
          const mat = i % 2 === 0 ? ribMatPink : ribMatCyan;
          const rib = new THREE.Mesh(ribGeo, mat);
          rib.scale.y = ribH;
          rib.position.set(Math.cos(a) * ribR, ribY, Math.sin(a) * ribR);
          rib.rotation.y = -a;
          stadiumGroup.add(rib);
        }
      }

      // * Moat party detail — concentric dashed rings + radial spokes on the apron
      // * between pit lip and lower bowl (the "above the pit / outside play" band).
      {
        const moatInner = pitInnerRadius + 0.5;
        const moatOuter = decks[0].r0 - 0.4;
        const moatMid = (moatInner + moatOuter) * 0.5;
        const moatRingDefs = [
          { r: moatInner + 0.4, color: 0xff2bd6, tube: 0.05 },
          { r: moatMid, color: 0x22e6ff, tube: 0.04 },
          { r: moatOuter - 0.35, color: 0xffe53d, tube: 0.05 },
        ];
        for (let i = 0; i < moatRingDefs.length; i += 1) {
          const def = moatRingDefs[i];
          const mat = new THREE.MeshBasicMaterial({
            color: def.color,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          });
          mat.userData.baseOpacity = 0.5;
          stadiumPulseMats.push(mat);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(def.r, def.tube, 6, 96),
            mat,
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = moatFloorY + 0.06 + i * 0.01;
          stadiumGroup.add(ring);
        }

        // * Radial LED spokes across the moat (skip stage wedge) — single InstancedMesh
        // * replaces 14+ per-spoke materials for 1 draw call.
        const spokeCount = 32;
        const spokeLen = moatOuter - moatInner;
        const spokeGeo = new THREE.BoxGeometry(0.1, 0.05, spokeLen);
        /** @type {{ a: number, color: number }[]} */
        const spokePlacements = [];
        for (let i = 0; i < spokeCount; i += 1) {
          const a = (i / spokeCount) * Math.PI * 2;
          let ang = a;
          while (ang > Math.PI) ang -= Math.PI * 2;
          while (ang < -Math.PI) ang += Math.PI * 2;
          if (Math.abs(ang) < stageWedgeHalf * 1.05) continue;
          if (i % 2 === 0) continue; // dashed feel
          spokePlacements.push({ a, color: RAVE_NEON[i % RAVE_NEON.length] });
        }
        if (spokePlacements.length > 0) {
          const spokeMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.44,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          });
          spokeMat.userData.baseOpacity = 0.44;
          stadiumPulseMats.push(spokeMat);
          const spokeInst = new THREE.InstancedMesh(spokeGeo, spokeMat, spokePlacements.length);
          spokeInst.name = "classicMoatSpokes";
          const spokeCol = new THREE.Color();
          for (let si = 0; si < spokePlacements.length; si += 1) {
            const sp = spokePlacements[si];
            dummy.position.set(Math.cos(sp.a) * moatMid, moatFloorY + 0.07, Math.sin(sp.a) * moatMid);
            dummy.rotation.set(0, -sp.a, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            spokeInst.setMatrixAt(si, dummy.matrix);
            spokeInst.setColorAt(si, spokeCol.setHex(sp.color));
          }
          spokeInst.instanceMatrix.needsUpdate = true;
          if (spokeInst.instanceColor) spokeInst.instanceColor.needsUpdate = true;
          stadiumGroup.add(spokeInst);
        }
      }

      // * Dual-color parapet crown (magenta + cyan) so the skyline pops.
      {
        const crownOuter = new THREE.Mesh(
          new THREE.CylinderGeometry(topDeck.r1 + 0.85, topDeck.r1 + 0.85, 0.35, 96, 1, true),
          (() => {
            const m = new THREE.MeshBasicMaterial({
              color: 0x22e6ff,
              transparent: true,
              opacity: 0.5,
              blending: THREE.AdditiveBlending,
              forceSinglePass: true,
              side: THREE.DoubleSide,
              depthWrite: false,
              toneMapped: false,
            });
            m.userData.baseOpacity = 0.5;
            stadiumPulseMats.push(m);
            return m;
          })(),
        );
        crownOuter.position.y = parapetY + 0.35;
        stadiumGroup.add(crownOuter);

        // * Parapet beacon stanchions — hoisted shared postMat + single InstancedMesh
        // * for all 20 glowing lantern tips (cuts 40 unmerged draws down to 2).
        const BEACON_COUNT = 20;
        const beaconPostGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6);
        const beaconTipGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.58, 8);
        const beaconPostMat = new THREE.MeshStandardMaterial({
          color: 0x1c1c1e,
          metalness: 0.72,
          roughness: 0.42,
        });
        const beaconTipMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        beaconTipMat.userData.baseOpacity = 0.85;
        stadiumPulseMats.push(beaconTipMat);
        const beaconTips = new THREE.InstancedMesh(beaconTipGeo, beaconTipMat, BEACON_COUNT);
        beaconTips.name = "classicParapetBeaconTips";
        const beaconCol = new THREE.Color();
        for (let i = 0; i < BEACON_COUNT; i += 1) {
          const a = (i / BEACON_COUNT) * Math.PI * 2;
          const br = topDeck.r1 + 0.55;
          const col = RAVE_NEON[i % RAVE_NEON.length];
          const post = new THREE.Mesh(beaconPostGeo, beaconPostMat);
          post.position.set(Math.cos(a) * br, parapetY + 1.0, Math.sin(a) * br);
          stadiumGroup.add(post);

          dummy.position.set(Math.cos(a) * br, parapetY + 2.25, Math.sin(a) * br);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          beaconTips.setMatrixAt(i, dummy.matrix);
          beaconTips.setColorAt(i, beaconCol.setHex(col));
        }
        beaconTips.instanceMatrix.needsUpdate = true;
        if (beaconTips.instanceColor) beaconTips.instanceColor.needsUpdate = true;
        stadiumGroup.add(beaconTips);
      }

      // * Secondary fascia band in gold under the magenta lower fascia.
      {
        const lowerTopY = decks[0].y0 + shellSurfaceY + (decks[0].r1 - decks[0].r0) * CROWD_RAKE;
        const goldMat = new THREE.MeshBasicMaterial({
          color: 0xffe53d,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          forceSinglePass: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        goldMat.userData.baseOpacity = 0.45;
        stadiumPulseMats.push(goldMat);
        const goldBand = new THREE.Mesh(
          new THREE.CylinderGeometry(
            decks[0].r1 + 0.55, decks[0].r1 + 0.55, 0.28, 96, 1, true,
            bandThetaStart, bandThetaLength,
          ),
          goldMat,
        );
        goldBand.position.y = lowerTopY + 0.35;
        stadiumGroup.add(goldBand);
      }
    }

    // * Hundreds of shell/fascia/rib draws → a handful of merged material draws.
    mergeStaticMeshesByMaterial(stadiumGroup, { deep: true });
    scene.add(stadiumGroup);
    registerMirrorExclude(stadiumGroup);
  }

  crowdSearchlightEntries = [];
  // * Sources sit in the crowd ring BEYOND the spawn booths (pitInnerRadius+30).
  // * Green booth is world angle π/2 → searchlight index 1 is the lamp behind it.
  // * Its SpotLight raked the vinyl from that fixed heading; the additive cone mesh
  // * (toneMapped:false) also wrote HDR white into the Reflector.
  crowdSearchlightSourceRadius = pitInnerRadius + 30;
  crowdSearchlightTargetRadius = pitInnerRadius + 35;
  // * Run-6: the dancefloor sweep is BACK (Wyatt: "the moving colored spotlights over
  // * the arena have been missing"). 4b8d5d5 re-aimed these into the stands to kill the
  // * green-booth white sheet — but that sheet came from a FIXED lamp heading raking the
  // * Reflector plus the additive cone meshes. Both are gone: cones were deleted and the
  // * targets sweep now, so no standing hot spot can park on the mirror. Intensity sits
  // * below the old 28 as extra margin against Reflector blowout.
  for (let i = 0; i < 4; i += 1) {
    const angle = i * Math.PI * 0.5;
    const target = new THREE.Object3D();
    // * Initial aim on the vinyl — updateCrowd owns the sweep from frame one.
    target.position.set(
      Math.cos(angle) * (12 + i * 8),
      -3,
      Math.sin(angle) * (12 + i * 8),
    );
    scene.add(target);

    const baseColor = new THREE.Color(CROWD_SEARCHLIGHT_COLORS[i]);
    const searchlightBaseIntensity = 48.4;
    const searchlight = new THREE.SpotLight(
      CROWD_SEARCHLIGHT_COLORS[i],
      searchlightBaseIntensity,
      crowdSearchlightSourceRadius * 2,
      Math.PI * 0.28,
      0.85,
      1.5,
    );
    searchlight.position.set(
      Math.cos(angle) * crowdSearchlightSourceRadius,
      25,
      Math.sin(angle) * crowdSearchlightSourceRadius,
    );
    searchlight.target = target;
    scene.add(searchlight);

    // * Beam cone meshes deliberately omitted — they were built then force-hidden
    // * (toneMapped:false additive + Reflector white-sheet) and only burned draws/memory.
    crowdSearchlightEntries.push({
      target,
      cone: null,
      coneMat: null,
      light: searchlight,
      index: i,
      baseColor,
      baseIntensity: searchlightBaseIntensity,
      /** When true, updateCrowd must not re-enable this lamp. */
      forceOff: false,
    });
  }

  // * Crowd festoon party lights: mounted cleanly above the banked seating decks
  // * (surfaceY + 2.6..4.2 m, skipping the stage wedge) so zero bulbs bury inside
  // * the shell. Only 4 evenly spaced real PointLights remain for balanced bowl fill.
  crowdPointLightEntries = [];
  const CROWD_BULB_COUNT = 24;
  const POWERED_BULB_STRIDE = 6;
  const crowdBulbGeo = new THREE.SphereGeometry(0.32, 8, 8);
  const crowdBulbMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  crowdBulbInstancedMesh = new THREE.InstancedMesh(crowdBulbGeo, crowdBulbMat, CROWD_BULB_COUNT);
  crowdBulbInstancedMesh.name = "classicCrowdBulbs";
  registerMirrorExclude(crowdBulbInstancedMesh);

  const bulbCapGeo = new THREE.CylinderGeometry(0.18, 0.34, 0.28, 8);
  const bulbCapMat = new THREE.MeshStandardMaterial({
    color: 0x161618,
    metalness: 0.65,
    roughness: 0.48,
  });
  const bulbCaps = new THREE.InstancedMesh(bulbCapGeo, bulbCapMat, CROWD_BULB_COUNT);
  bulbCaps.name = "classicCrowdBulbCaps";
  const bulbSpanAngle = Math.PI * 2 - stageWedgeHalf * 2.3;
  for (let i = 0; i < CROWD_BULB_COUNT; i += 1) {
    // Advance the starting tier in each six-bulb section. The powered bulbs
    // sit at those section starts, so they cover the upper seats as well.
    const section = Math.floor(i / POWERED_BULB_STRIDE);
    const deck = decks[(i + section) % decks.length];
    const angle = stageWedgeHalf * 1.15 + ((i + 0.5) / CROWD_BULB_COUNT) * bulbSpanAngle;
    const innerR = deck.r0 + DECK_EDGE_INSET + 1.5;
    const outerR = deck.r1 - DECK_EDGE_INSET - 1.5;
    const radius = innerR + (0.18 + rng() * 0.66) * Math.max(1, outerR - innerR);
    const deckSurfaceY =
      deck.y0 + SHELL_SURFACE_Y + (radius - deck.r0) * CROWD_RAKE + SEAT_CUSHION_H;
    const y = deckSurfaceY + 2.6 + rng() * 1.6;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const color = crowdPalette[i % crowdPalette.length];
    const baseOpacity = 0.52 + rng() * 0.24;

    /** @type {THREE.PointLight | null} */
    let light = null;
    if (i % POWERED_BULB_STRIDE === 0) {
      // * 4 evenly spaced PointLights (90° apart) for balanced 360° club bowl fill.
      light = new THREE.PointLight(color, 12.6, 55, 2);
      light.userData.fixedRaveRadius = Math.hypot(x, z);
      light.position.set(x, y, z);
      scene.add(light);
    }

    // * Real-light bulbs slightly larger so the "powered" fixtures read.
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(light ? 1.35 : 1);
    dummy.updateMatrix();
    crowdBulbInstancedMesh.setMatrixAt(i, dummy.matrix);
    const baseColor = new THREE.Color(color);
    _crowdColorScratch.copy(baseColor).multiplyScalar(baseOpacity);
    crowdBulbInstancedMesh.setColorAt(i, _crowdColorScratch);
    crowdPointLightEntries.push({ light, bulb: null, index: i, baseOpacity, baseColor });

    dummy.position.set(x, y + (light ? 0.34 : 0.24), z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(light ? 1.25 : 1);
    dummy.updateMatrix();
    bulbCaps.setMatrixAt(i, dummy.matrix);
  }
  crowdBulbInstancedMesh.instanceMatrix.needsUpdate = true;
  if (crowdBulbInstancedMesh.instanceColor) {
    crowdBulbInstancedMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    crowdBulbInstancedMesh.instanceColor.needsUpdate = true;
  }
  scene.add(crowdBulbInstancedMesh);
  bulbCaps.instanceMatrix.needsUpdate = true;
  if (stadiumGroup) {
    stadiumGroup.add(bulbCaps);
  }
}

/**
 * Sets the crowd InstancedMesh draw-count for a tier budget without reallocating
 * GPU memory (full capacity is always allocated).
 *
 * @param {number} budget Total crowd instances to draw (Infinity = full capacity).
 */
function applyCrowdBudget(budget) {
  const safeBudget = Number.isNaN(budget) ? crowdInstanceCount : budget;
  if (safeBudget <= 0 || crowdInstanceCount <= 0) {
    for (const layer of crowdLayers) layer.mesh.count = 0;
    return;
  }
  const ratio = safeBudget >= crowdInstanceCount ? 1 : safeBudget / crowdInstanceCount;
  for (const layer of crowdLayers) {
    layer.mesh.count = ratio >= 1
      ? layer.fullCount
      : Math.max(layer.fullCount > 0 ? 1 : 0, Math.round(layer.fullCount * ratio));
  }
}
const _crowdReactiveColor = new THREE.Color();

/**
 * Animates crowd searchlights, point lights, glow ring, and GPU-driven crowd uniforms.
 * @param {number} nowMs Current time (ms).
 */
export function updateCrowd(nowMs, sync = null) {
  if (reducedMotion?.matches) {
    if (crowdStill) return;
    // Freeze seats, glowsticks, and spot aims in place. Clear bounce & any KO wave once.
    crowdStill = true;
    crowdUniforms.uReducedMotion.value = 1;
    crowdUniforms.uBeatAmp.value = 0;
    crowdUniforms.uKoPulse.value = 0;
    crowdUniforms.uKoWave.value = -0.5;
    for (const entry of crowdSearchlightEntries) {
      entry.light.intensity = entry.forceOff ? 0 : (entry.baseIntensity ?? 28) * .55;
      if (entry.baseColor) entry.light.color.copy(entry.baseColor);
    }
    if (crowdGlowMat) {
      crowdGlowMat.opacity = .13;
      crowdGlowMat.color.setHex(0xff2bd6);
    }
    for (const mat of stadiumPulseMats) mat.opacity = mat.userData.baseOpacity;
    return;
  }
  crowdStill = false;
  crowdUniforms.uReducedMotion.value = 0;
  const reactive = sampleArenaReactive(nowMs);
  const koT = reactive.koT;
  const perfNow = typeof performance !== "undefined" ? performance.now() : nowMs;
  if (koT > 0.2 && prevKoT <= 0.2) {
    lastKoStartMs = perfNow;
  }
  prevKoT = koT;
  let wavePulse = 0;
  let wavePos = -0.5;
  if (perfNow < manualKoUntil) {
    const frac = 1 - (manualKoUntil - perfNow) / manualKoDurationMs;
    wavePos = frac * 1.25;
    wavePulse = Math.sin(Math.min(1, frac) * Math.PI);
    crowdUniforms.uKoColor.value.copy(manualKoColor);
  } else if (perfNow - lastKoStartMs < 950) {
    const frac = Math.max(0, (perfNow - lastKoStartMs) / 950);
    wavePos = frac * 1.25;
    wavePulse = Math.max(koT, Math.sin(Math.min(1, frac) * Math.PI) * 0.9);
    crowdUniforms.uKoColor.value.copy(reactive.accentColor);
  }
  crowdUniforms.uTime.value = nowMs * 0.001;
  crowdUniforms.uBeatPhase.value = sync?.phase ?? beatPhase(nowMs);
  crowdUniforms.uBeatAmp.value = (1 + wavePulse * 0.55) * (sync ? 0.55 + 0.6 * sync.low : 1);
  crowdUniforms.uKoPulse.value = wavePulse;
  crowdUniforms.uKoWave.value = wavePos;
  crowdUniforms.uAccentColor.value.copy(reactive.accentColor);

  if (crowdSearchlightEntries.length > 0) {
    const nowSec = nowMs * 0.001;
    // * Soft leader lean only — hard 0.38 mix turned magenta/cyan/yellow/green into one wash.
    const searchLeaderMix = reactive.hasLeader ? 0.14 : 0;
    const wantsSearchTint = searchLeaderMix > 0 || koT > 0;
    for (const entry of crowdSearchlightEntries) {
      if (entry.forceOff) {
        entry.light.intensity = 0;
        entry.light.visible = false;
        if (entry.cone) entry.cone.visible = false;
        continue;
      }
      if (!entry.light.visible) continue;
      // * Run-6: sweep circles rake the vinyl at staggered radii (layered disco pass);
      // * slow radial breathe keeps the pattern from reading as a fixed carousel.
      const speed = CROWD_SEARCHLIGHT_SPEEDS[entry.index % CROWD_SEARCHLIGHT_SPEEDS.length] || 0.3;
      const angle = nowSec * speed + entry.index * Math.PI * 0.5;
      const aimR = (12 + entry.index * 8) * (0.85 + 0.15 * Math.sin(nowSec * 0.4 + entry.index * 2.1));
      entry.target.position.x = Math.cos(angle) * aimR;
      entry.target.position.y = -3;
      entry.target.position.z = Math.sin(angle) * aimR;
      entry.target.updateMatrix();
      if (entry.cone) {
        entry.cone.visible = false;
      }
      const baseI = entry.baseIntensity ?? 28;
      const wobble = 0.55 + 0.45 * Math.sin(nowSec * 1.1 + entry.index);
      entry.light.intensity = baseI * wobble * reactive.intensityMul;
      if (entry.baseColor) {
        if (wantsSearchTint) {
          _crowdReactiveColor
            .copy(entry.baseColor)
            .lerp(reactive.accentColor, searchLeaderMix + koT * 0.5);
          entry.light.color.copy(_crowdReactiveColor);
        } else {
          entry.light.color.copy(entry.baseColor);
        }
      }
    }
  }

  if (crowdPointLightEntries.length > 0) {
    const nowSec = nowMs * 0.001;
    const bulbsVisible = Boolean(crowdBulbInstancedMesh?.visible);
    for (const entry of crowdPointLightEntries) {
      const lightVisible = Boolean(entry.light?.visible);
      if (!lightVisible && !bulbsVisible) continue;
      const wave = Math.sin(nowSec * 1.5 + entry.index * 0.8);
      if (lightVisible && entry.light) {
        entry.light.intensity = 9 + wave * 6.3;
      }
      // * Additive bulbs pulse brightness via instanceColor so all 24 render in 1 draw call.
      if (bulbsVisible && crowdBulbInstancedMesh) {
        const base = entry.baseOpacity ?? 0.65;
        const pulse = base * (0.72 + 0.28 * (0.5 + 0.5 * wave));
        _crowdColorScratch.copy(entry.baseColor).multiplyScalar(pulse);
        crowdBulbInstancedMesh.setColorAt(entry.index, _crowdColorScratch);
      }
    }
    if (bulbsVisible && crowdBulbInstancedMesh?.instanceColor) {
      crowdBulbInstancedMesh.instanceColor.needsUpdate = true;
    }
  }

  if (crowdGlowMat && (!crowdGlow || crowdGlow.visible)) {
    const nowSec = nowMs * 0.001;
    crowdGlowMat.opacity = (0.13 + Math.sin(nowSec * 0.35) * 0.05) * (1 + koT * 0.9);
    if (reactive.hasLeader || koT > 0) {
      crowdGlowMat.color.copy(reactive.accentColor);
    } else {
      crowdGlowMat.color.setHex(0xff2bd6);
    }
  }

  if (stadiumPulseMats.length > 0 && (!stadiumGroup || stadiumGroup.visible)) {
    const nowSec = nowMs * 0.001;
    for (let i = 0; i < stadiumPulseMats.length; i += 1) {
      const mat = stadiumPulseMats[i];
      mat.opacity = mat.userData.baseOpacity * (0.8 + Math.sin(nowSec * 1.3 + i * 1.7) * 0.25) * (1 + koT * 0.5);
    }
  }
}
export { crowdLayers, crowdCarts, crowdGlow, stadiumGroup, crowdSearchlightEntries, crowdPointLightEntries, crowdBulbInstancedMesh, applyCrowdBudget };
