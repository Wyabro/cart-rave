/**
 * crowd.js — Classic-Record rave dressing: instanced crowd (cart / compact cart / glowstick
 * silhouettes), glow ring, searchlights, stadium bowl, and the crowd dance update.
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). Cross-cutting visibility / quality
 * (setRaveExtrasVisible, applyRaveExtrasQuality) stay in effects.js and read this
 * module's state through the exported live bindings below.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildCart } from "../carts/cart.js";
import { buildAisles, inAisle } from "./raveAisles.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { sampleArenaReactive } from "../levels/arenaReactiveLights.js";
import { mergeStaticMeshesByMaterial } from "../utils/mergeStaticMeshes.js";
import { registerMirrorExclude } from "../utils/cheapMirror.js";
import { disposeObject3D } from "./meshHelpers.js";
import { BEAT_MS, beatPhase } from "./beatClock.js";
import { getWebGpuTsl } from "../scene.js";

/** @typedef {import("../effects/ambientParticles.js").CartColorMap} CartColorMap */

let crowdInstanceCount = 5000;
const CROWD_SEARCHLIGHT_SPEEDS = [0.2, 0.35, 0.5, 0.25];
const CROWD_SEARCHLIGHT_COLORS = [0xff2bd6, 0x22e6ff, 0xffe53d, 0x2bff7a];
// * Per-spectator lag on the beat bounce. The dance used to offset each instance by 0.7
// * rad of a free-running sine; one beat is a full 2π turn of that wave at ARENA_BPM, so
// * the same 0.7 rad is 0.7 / 2π ≈ 0.111 beat ≈ 52.2 ms of lag — the stands ripple
// * across the bowl instead of heaving as one mass.
const CROWD_BOUNCE_LAG_MS = (0.7 / (Math.PI * 2)) * BEAT_MS;
const CROWD_BOUNCE_LAG_BEATS = CROWD_BOUNCE_LAG_MS / BEAT_MS;

// * CROWD-BEAT-1: the beat bounce runs on the GPU. It used to be folded into the instance
// * matrices inside the round-robin batcher — 50 instances per layer per frame, so with 2,600
// * carts in layer 0 each spectator was re-solved once every 52 frames (~1.15 Hz). Band-limiting
// * a 2.13 Hz envelope to 1.15 Hz froze every instance on a stale pulse and stepped it on the
// * next visit, which is why the stands twitched in clumps instead of landing on the kick. The
// * envelope is now evaluated per vertex from two instance attributes, so every spectator hits
// * every beat and the per-frame CPU cost is two uniform writes.
/** Beat phase 0 → 1 for the whole crowd, written once per frame by `updateCrowd`. */
const crowdBeatPhase = { value: 0 };
/** Host-scaled bounce multiplier (KO flare), written once per frame by `updateCrowd`. Starts at
 * 0 so a crowd whose animation is off (Low tier, `crowdAnimate: false`, or a paused round)
 * sits on the deck instead of holding the downbeat lift. */
const crowdBeatAmp = { value: 0 };

/**
 * Amplitude the dance gives one spectator, from the same deterministic energy hash the CPU
 * path used: 18% of the crowd drives hard, 30% barely moves, the rest bounces between.
 *
 * @param {number} index Instance index, stable across frames.
 * @param {number} layerIndex Energy-hash layer key.
 * @returns {number} Metres at full pulse.
 */
function crowdBeatAmplitude(index, layerIndex) {
  const energy = ((index * 7919 + layerIndex * 104729) % 100) / 100;
  if (energy > 0.7) return 0.3 * 1.8;
  if (energy < 0.3) return 0.3 * 0.12;
  return 0.3;
}

/**
 * Installs the shared beat-bounce vertex offset on one crowd layer.
 *
 * Carries the per-spectator amplitude and the per-spectator lag the old code spelled as
 * `beatPulse(nowMs - i * CROWD_BOUNCE_LAG_MS, 2)`, so the ripple across the bowl survives;
 * only the sampling rate changes. The offset is divided by the instance scale because
 * `transformed` is pre-instance-matrix, i.e. pre-`dummy.scale`.
 *
 * @param {THREE.InstancedMesh} mesh
 * @param {number} capacity Instance capacity of the layer.
 * @param {number} layerIndex Energy-hash layer key — the HOST layer for a synced glowstick
 *   layer, so the sticks keep bouncing with the hand that holds them.
 */
function attachCrowdBeatBounce(mesh, capacity, layerIndex) {
  const amp = new Float32Array(capacity);
  const lag = new Float32Array(capacity);
  for (let i = 0; i < capacity; i += 1) {
    amp[i] = crowdBeatAmplitude(i, layerIndex);
    // * Fractional beat only: `fract` in the shader drops whole turns, which carry no phase.
    lag[i] = (i * CROWD_BOUNCE_LAG_BEATS) % 1;
  }
  mesh.geometry.setAttribute("aCrowdBeatAmp", new THREE.InstancedBufferAttribute(amp, 1));
  mesh.geometry.setAttribute("aCrowdBeatLag", new THREE.InstancedBufferAttribute(lag, 1));
  const tsl = getWebGpuTsl();
  if (tsl) {
    tsl.applyCrowdBeatTsl(mesh, crowdBeatPhase, crowdBeatAmp);
    return;
  }
  const mat = /** @type {THREE.Material & { onBeforeCompile: Function }} */ (mesh.material);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCrowdBeatPhase = crowdBeatPhase;
    shader.uniforms.uCrowdBeatAmp = crowdBeatAmp;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aCrowdBeatAmp;
attribute float aCrowdBeatLag;
uniform float uCrowdBeatPhase;
uniform float uCrowdBeatAmp;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  // * Same curve as beatPulse(timeMs, 2): 1 on the downbeat, decaying to 0 at the next.
  float crowdPhase = fract(uCrowdBeatPhase - aCrowdBeatLag);
  float crowdBounce = aCrowdBeatAmp * uCrowdBeatAmp * (1.0 - crowdPhase) * (1.0 - crowdPhase);
  #ifdef USE_INSTANCING
  // * The CPU path wrote this in world metres; undo the per-spectator scale bias.
  crowdBounce /= max(length(vec3(instanceMatrix[1].xyz)), 0.001);
  #endif
  transformed.y += crowdBounce;
}`,
      );
  };
}

/** @type {THREE.InstancedMesh | null} */
let crowdCarts = null;

/**
 * Multi-mesh crowd layers (cart / compact cart / neon cart / paired blooming glowsticks).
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
 *   syncLayer?: number,
 * }[]}
 */
let crowdLayers = [];

/** @type {THREE.MeshBasicMaterial | null} */
let crowdGlowMat = null;

/** @type {THREE.Mesh | null} */
let crowdGlow = null;

// * Per-instance deck height for the stadium tiers — the dance animation rewrites
// * position.y each batch, so it must restore this instead of a flat baseline.
// * Kept as the first layer's baseY for any code that still reads the flat array.
/** @type {Float32Array | null} */
let crowdBaseY = null;

// * Coliseum bowl architecture (seating shell + fascia neon) built with the crowd.
/** @type {THREE.Group | null} */
let stadiumGroup = null;
/** @type {THREE.Mesh | null} */
let crowdExtras = null;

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

// Plain math objects avoid syncing unused Euler angles on every yaw update.
const crowdAnimDummy = {
  matrix: new THREE.Matrix4(),
  position: new THREE.Vector3(),
  scale: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
};
const crowdWiggleAxisY = new THREE.Vector3(0, 1, 0);
const crowdWiggleQuat = new THREE.Quaternion();
const _crowdColorScratch = new THREE.Color();
/** Cool near-black the crowd silhouettes are pulled toward, so the bowl reads as one mass. */
const _crowdMassTint = new THREE.Color(0x14121f);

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
    // * bayMat preserve their exact authored neutral black-charcoal values.
    mctx.fillStyle = "#d8d4e2";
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
        mctx.fillStyle = `rgb(${shade},${shade - 2},${shade + 6})`;
        mctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

        const rVal = Math.round(168 + (rng() - 0.5) * 42);
        rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      }
    }

    // * Recessed mortar / expansion joints.
    mctx.strokeStyle = "rgba(48, 42, 66, 0.65)";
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
      const v = rng() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(25,20,38,0.12)";
      mctx.fillStyle = v;
      mctx.fillRect(gx, gy, 2, 2);
      const rv = Math.round(145 + rng() * 75);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(gx, gy, 2, 2);
    }
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        mctx.fillStyle = "rgba(35, 30, 52, 0.45)";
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
 * The four unlit crowd layers use positions and per-instance attributes only.
 * Share each corner across three faces while keeping BoxGeometry triangle order.
 * @param {number} w
 * @param {number} h
 * @param {number} d
 */
function crowdBox(w, h, d) {
  const x = w / 2, y = h / 2, z = d / 2;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -x, -y, -z,  x, -y, -z,  -x, y, -z,  x, y, -z,
    -x, -y,  z,  x, -y,  z,  -x, y,  z,  x, y,  z,
  ], 3));
  geometry.setIndex([
    7, 5, 3, 5, 1, 3,  2, 0, 6, 0, 4, 6,
    2, 6, 3, 6, 7, 3,  4, 0, 5, 0, 1, 5,
    6, 4, 7, 4, 5, 7,  3, 1, 2, 1, 0, 2,
  ]);
  return geometry;
}

// Four tapered basket faces and four caster silhouettes. Retain the old
// 12-triangle budget per distant seat and the vertical bounds used by bankPad.
function buildCompactCrowdCart(w, h) {
  const geometry = new THREE.BufferGeometry();
  const positions = [], indices = [];
  for (const z of [-1, 1]) {
    for (const x of [-1, 1]) {
      const i = positions.length / 3;
      positions.push(x*w, h, z*.62, x*w*.78, -.19, z*.48,
        x*w*.78, -h, z*.48, x*w*.35, -.19, z*.48);
      indices.push(i+1, i+2, i+3);
    }
  }
  for (const [a,b] of [[0,4],[4,12],[12,8],[8,0]]) indices.push(a,b,a+1,b,b+1,a+1);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Twin blooming glowsticks positioned at the rim of
 * the compact cart so they sit on a dedicated toneMapped:false
 * additive InstancedMesh layer and genuinely bloom above the stands.
 * @returns {THREE.BufferGeometry}
 */
function buildCrowdGlowstickPropGeometry() {
  const leftStick = crowdBox(0.085, 0.62, 0.085);
  leftStick.rotateZ(0.45);
  leftStick.translate(-0.5, .92, 0.1);
  const rightStick = crowdBox(0.085, 0.62, 0.085);
  rightStick.rotateZ(-0.45);
  rightStick.translate(0.5, .92, 0.1);
  const merged = mergeGeometries([leftStick, rightStick], false);
  leftStick.dispose();
  rightStick.dispose();
  return merged ?? new THREE.BoxGeometry(0.1, 0.6, 0.1);
}

/**
 * Unlit spectator carts share the corners of folded, two-sided panels.
 * Each fold keeps the frame visible at grazing angles from the dance floor.
 * @param {THREE.Box3} refBox Full-detail cart bounds to match.
 * @returns {THREE.BufferGeometry}
 */
function buildCrowdCartSilhouetteGeometry(refBox) {
  /** @type {number[]} */
  const positions = [];
  /** @type {number[]} */
  const indices = [];

  // A point in the side profile creates matching left and right vertices.
  function pair(x, y, z) {
    const i = positions.length / 3;
    positions.push(-x, y, z, x, y, z);
    return i;
  }

  function quad(a, b, c, d) {
    indices.push(a, b, c, a, c, d);
  }

  function across(a, b) {
    quad(a, a + 1, b + 1, b);
  }

  function sides(a, b, c, d) {
    quad(a, b, c, d);
    quad(a + 1, b + 1, c + 1, d + 1);
  }

  // Raised handle, sloped stems and upper rim.
  const grip = pair(0.725, 0.875, -1.215);
  const gripLow = pair(0.725, 0.76, -1.215);
  const rear = pair(0.725, 0.705, -1.02);
  const rearLow = pair(0.725, 0.59, -1.02);
  // Keep the old tilted post extent so bank placement stays unchanged.
  const frontZ = 1.20691;
  const front = pair(0.725, 0.705, frontZ);
  const frontLow = pair(0.725, 0.59, frontZ);
  across(grip, gripLow);
  sides(grip, gripLow, rearLow, rear);
  sides(rear, rearLow, frontLow, front);
  across(rear, rearLow);
  across(front, frontLow);

  // Tapered basket. Fold the front posts so they read from both axes.
  const back = pair(0.61, -0.46, -0.9);
  const nose = pair(0.61, -0.46, 1.04);
  const gate = pair(0.71, 0.49, -0.99);
  across(back, gate);
  across(back, nose);
  sides(rear, back, pair(0.61, -0.46, -0.79), pair(0.725, 0.705, -0.91));
  sides(front, nose, pair(0.61, -0.46, 0.93), pair(0.725, 0.705, frontZ - 0.11));
  sides(front, nose, pair(0.5, -0.46, 1.04), pair(0.615, 0.705, frontZ));
  sides(back, nose, pair(0.61, -0.36, 1.04), pair(0.61, -0.36, -0.9));

  // A few wide openings stay legible at seating distance. Match the
  // taper of the posts instead of adding a full wire grid.
  for (const z of [-0.43, 0.05, 0.53]) {
    const headZ = z * 1.14;
    sides(pair(0.61, -0.39, z), pair(0.61, -0.39, z + 0.055),
      pair(0.72, 0.63, headZ + 0.055), pair(0.72, 0.63, headZ));
  }
  sides(pair(0.665, 0.07, -0.93), pair(0.665, 0.07, 1.09),
    pair(0.67, 0.13, 1.09), pair(0.67, 0.13, -0.93));
  across(pair(0.66, 0.07, 1.116), pair(0.67, 0.13, 1.125));
  sides(pair(0.17, -0.46, 1.04), pair(0.23, -0.46, 1.04),
    pair(0.26, 0.62, 1.195), pair(0.2, 0.62, 1.195));

  // Fold the casters around the tray corners to keep them visible end-on.
  const axleBack = pair(0.62, -0.77, -1.07);
  const axleFront = pair(0.62, -0.77, 1.07);
  across(axleBack, axleFront);
  sides(axleBack, axleFront, pair(0.62, -0.85, 1.07), pair(0.62, -0.85, -1.07));
  for (const [sign, axle, pan] of [[-1, axleBack, back], [1, axleFront, nose]]) {
    const hub = pair(0.53, -0.77, sign * 0.73);
    const outer = pair(0.62, -1.02, sign * 1.07);
    const heel = pair(0.61, -1.11, sign * 0.98);
    const toe = pair(0.54, -1.11, sign * 0.82);
    const inner = pair(0.53, -1.02, sign * 0.73);
    sides(axle, hub, inner, outer);
    sides(outer, inner, toe, heel);
    sides(axle, outer, pair(0.48, -1.02, sign * 1.07), pair(0.48, -0.77, sign * 1.07));
    sides(pan, pair(0.61, -0.46, sign * 0.78), pair(0.53, -0.77, sign * 0.61), hub);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  // * Fit-scale the authored silhouette onto the measured cart bounds so a future
  // * cart model swap keeps crowd proportions correct.
  geometry.computeBoundingBox();
  const authored = /** @type {THREE.Box3} */ (geometry.boundingBox);
  const sx = (refBox.max.x - refBox.min.x) / Math.max(0.01, authored.max.x - authored.min.x);
  const sy = (refBox.max.y - refBox.min.y) / Math.max(0.01, authored.max.y - authored.min.y);
  const sz = (refBox.max.z - refBox.min.z) / Math.max(0.01, authored.max.z - authored.min.z);
  geometry.scale(sx, sy, sz);
  geometry.translate(0, refBox.min.y - authored.min.y * sy, 0);
  geometry.computeBoundingBox();
  return geometry;
}
/**
 * Builds instanced crowd (cart / compact cart / glowstick variants), glow ring, searchlights,
 * and point lights around the pit.
 * @param {THREE.Scene} scene
 * @param {CartColorMap} cartColors Palette source for crowd tinting.
 * @param {number} pitInnerRadius Inner pit radius used for crowd placement rings.
 */
export function initCrowd(scene, cartColors, pitInnerRadius) {
  const rng = makeCrowdRng(0xca27b001);
  // * Build the real cart once only to measure its bounds, then instance a lightweight
  // * silhouette in its place (see buildCrowdCartSilhouetteGeometry for the why).
  const crowdSourceCart = buildCart(0xffffff);
  crowdSourceCart.updateMatrixWorld(true);
  const crowdCartBox = new THREE.Box3().setFromObject(crowdSourceCart);
  disposeObject3D(crowdSourceCart);
  const cartGeo = buildCrowdCartSilhouetteGeometry(crowdCartBox);
  const compactGeo = buildCompactCrowdCart(.49, .675);
  const neonGeo = buildCompactCrowdCart(.44, .65);
  const glowstickPropGeo = buildCrowdGlowstickPropGeometry();

  // * Always allocate full capacity (5000) so the quality toggle can draw all instances.
  // * Keep the original seat distribution and energy layers.
  // * Layer 3 holds paired blooming twin glowsticks locked 1:1 to layer 2 (neon carts).
  crowdInstanceCount = 5000;
  const VARIANT_WEIGHTS = [0.52, 0.33, 0.15]; // cart / compact cart / neon cart
  const capacities = VARIANT_WEIGHTS.map((w) => Math.max(1, Math.round(crowdInstanceCount * w)));
  // * Fix rounding so capacities sum exactly to crowdInstanceCount.
  capacities[0] += crowdInstanceCount - capacities.reduce((a, b) => a + b, 0);

  const variantGeos = [cartGeo, compactGeo, neonGeo];
  // * Needed for seat-lift math so cart wheels / feet rest on the deck, not through it.
  for (const geo of variantGeos) {
    if (geo && !geo.boundingBox) geo.computeBoundingBox();
  }
  if (!glowstickPropGeo.boundingBox) glowstickPropGeo.computeBoundingBox();
  // * Scale bias — spectators stand tall above carts so the stands read lively.
  const variantScaleMul = [1.0, 1.18, 1.24];
  const rawPalette = Object.values(cartColors ?? {}).map((entry) => entry.hex);
  const crowdPalette = rawPalette.length > 0 ? rawPalette : CROWD_SEARCHLIGHT_COLORS;
  const dummy = new THREE.Object3D();

  crowdLayers = [];
  for (let v = 0; v < variantGeos.length; v += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.InstancedMesh(variantGeos[v], mat, capacities[v]);
    mesh.count = 0;
    mesh.frustumCulled = true;
    // * Crowd matrices are rewritten every frame (updateCrowd), so the instance buffer
    // * needs dynamic usage — static usage makes every partial needsUpdate a full teardown.
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // * Out of the vinyl mirror so carts read cleanly (not drowned by 5k silhouettes).
    registerMirrorExclude(mesh);
    attachCrowdBeatBounce(mesh, capacities[v], v);
    crowdLayers.push({
      mesh,
      baseY: new Float32Array(capacities[v]),
      baseQuat: new Float32Array(capacities[v] * 4),
      capacity: capacities[v],
      fullCount: capacities[v],
      batchCursor: v,
      lastBatchStart: 0,
      lastBatchEnd: 0,
    });
  }
  // * Layer 3 — blooming twin glowsticks paired 1:1 with layer 2 (neon carts).
  const glowPropMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glowPropMesh = new THREE.InstancedMesh(glowstickPropGeo, glowPropMat, capacities[2]);
  glowPropMesh.name = "classicCrowdGlowsticks";
  glowPropMesh.count = 0;
  glowPropMesh.frustumCulled = true;
  glowPropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  registerMirrorExclude(glowPropMesh);
  // * Host layer 2's amplitudes and lags: the CPU path copied the host matrices, so the
  // * sticks have always shared the body's bounce.
  attachCrowdBeatBounce(glowPropMesh, capacities[2], 2);
  crowdLayers.push({
    mesh: glowPropMesh,
    baseY: new Float32Array(capacities[2]),
    baseQuat: new Float32Array(capacities[2] * 4),
    capacity: capacities[2],
    fullCount: capacities[2],
    batchCursor: 2,
    lastBatchStart: 0,
    lastBatchEnd: 0,
    syncLayer: 2,
  });

  // * Legacy alias — first layer is still the cart InstancedMesh.
  crowdCarts = crowdLayers[0]?.mesh ?? null;
  crowdBaseY = crowdLayers[0]?.baseY ?? null;

  // * Stadium bowl — three banked spectator decks (coliseum) instead of a flat
  // * annulus. Radii derive from pitInnerRadius (≈44.3): a 3m "moat" at the pit rim,
  // * then lower bowl / mid deck / upper deck at rake 0.4 with 5m fascia gaps.
  const CROWD_RAKE = 0.4;
  // * Keep instances off deck lips / fascia risers so wheels don't bury into shell edges.
  const DECK_EDGE_INSET = 1.35;
  // * Seat mesh sits shellSurfaceY under the nominal deck y0; cushion rises ~this much.
  const SHELL_SURFACE_Y = -0.1;
  const SEAT_CUSHION_H = 0.1;
  // * Hairline clearance above the cushion top so wheels/feet don't z-fight the seat mesh.
  // * (Was 0.28 — floated the whole crowd.) Foot lift uses full AABB min.y so origins
  // * that already sit above the mesh bottom (compact carts) sink correctly.
  const SEAT_SURFACE_PAD = 0.05;
  const decks = [
    { r0: pitInnerRadius + 2.7, r1: pitInnerRadius + 28.7, y0: -2.9 },
    { r0: pitInnerRadius + 33.7, r1: pitInnerRadius + 55.7, y0: 12 },
    { r0: pitInnerRadius + 59.7, r1: pitInnerRadius + 79.7, y0: 25 },
  ];
  const deckWeights = decks.map((d) => {
    const r0 = d.r0 + DECK_EDGE_INSET;
    const r1 = d.r1 - DECK_EDGE_INSET;
    return Math.max(0, r1 * r1 - r0 * r0);
  });
  const deckWeightSum = deckWeights.reduce((sum, w) => sum + w, 0);
  // * Stage footprint (must match initStage): 24m wide × 10.4m stageBase deep at pit+15.
  // * Wedge half-angle from half-width + 2.4m margin so the radial cheek wall and its
  // * thickness clear the rectangular stage corners at every radius (not just mid-stage).
  const STAGE_CENTER_R = pitInnerRadius + 15;
  const STAGE_HALF_WIDTH = 12.0;
  const STAGE_HALF_DEPTH = 5.2;
  const stageWedgeHalf = Math.atan2(STAGE_HALF_WIDTH + 2.4, STAGE_CENTER_R);
  const crowdTilt = Math.atan(CROWD_RAKE);
  const sinTilt = Math.sin(crowdTilt);
  const tiltQuat = new THREE.Quaternion();
  const tiltAxis = new THREE.Vector3();
  const layerWriteIdx = [0, 0, 0, 0];
  const weightPrefix = [];
  let wAcc = 0;
  for (const w of VARIANT_WEIGHTS) {
    wAcc += w;
    weightPrefix.push(wAcc);
  }

  // * Per-variant seat lift so mesh bottoms rest ON the deck (cart origin is mid-body;
  // * compact cart origins sit nearer the feet — min.y can be ≥ 0, so footLift may
  // * be negative). Bank tilt digs the downhill edge in — pad by a fraction of
  // * half-length × sin(rake).
  /** @type {{ footLift: number, bankPad: number }[]} */
  const variantSeat = variantGeos.map((geo) => {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const box = geo.boundingBox;
    if (!box) return { footLift: 0.55, bankPad: 0.1 };
    const footLift = -box.min.y;
    const halfLen = 0.5 * Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 0.2);
    return { footLift, bankPad: halfLen * sinTilt * 0.55 };
  });

  // * Hard keep-outs for stage, opposite billboard, and searchlight masts so crowd
  // * instances don't spawn inside arena props that sit in the same radial band.
  const bbRadius = pitInnerRadius + 25;
  /** @type {{ x: number, z: number, radius: number }[]} */
  const crowdKeepOuts = [
    { x: STAGE_CENTER_R, z: 0, radius: 17 }, // main stage platform + truss towers
    { x: -bbRadius, z: 0, radius: 11 }, // CART RAVE billboard spine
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

  for (let i = 0; i < crowdInstanceCount; i += 1) {
    // * Weighted variant pick first so seat lift matches the mesh we place.
    const roll = rng();
    let variant = 0;
    while (variant < weightPrefix.length - 1 && roll >= weightPrefix[variant]) variant += 1;
    if (layerWriteIdx[variant] >= capacities[variant]) {
      variant = capacities.findIndex((cap, vi) => layerWriteIdx[vi] < cap);
      if (variant < 0) continue;
    }

    // * Retry samples that land inside stage / billboard / mast volumes.
    let placed = false;
    let x = 0;
    let y = 0;
    let z = 0;
    let angle = 0;
    let scale = 0.3;
    for (let attempt = 0; attempt < 12 && !placed; attempt += 1) {
      // * Deck picked by annulus area so density stays uniform across the bowl.
      let pick = rng() * deckWeightSum;
      let deckIndex = 0;
      while (deckIndex < decks.length - 1 && pick > deckWeights[deckIndex]) {
        pick -= deckWeights[deckIndex];
        deckIndex += 1;
      }
      const deck = decks[deckIndex];
      const r0 = deck.r0 + DECK_EDGE_INSET;
      const r1 = deck.r1 - DECK_EDGE_INSET;
      if (r1 <= r0) continue;

      // * Lower bowl skips the stage wedge at angle 0 — the stage owns that
      // * grandstand end; mid/upper decks rise behind it like end-stand seating.
      // * Mid deck still carves a narrower wedge so the stage LED/truss clear the first
      // * rows that would otherwise poke through the back wall.
      const wedge = deckIndex === 0
        ? stageWedgeHalf
        : (deckIndex === 1 ? stageWedgeHalf * 0.45 : 0);
      angle = wedge > 0
        ? wedge + rng() * (Math.PI * 2 - wedge * 2)
        : rng() * Math.PI * 2;

      // * sqrt-lerp of r² keeps per-area density uniform within the deck.
      const r = Math.sqrt(r0 * r0 + rng() * (r1 * r1 - r0 * r0));
      // * Match seat lathe baseline (shellSurfaceY + cushion) so figures sit ON seats.
      const surfaceY =
        deck.y0 + SHELL_SURFACE_Y + (r - deck.r0) * CROWD_RAKE + SEAT_CUSHION_H;
      x = Math.cos(angle) * r;
      z = Math.sin(angle) * r;
      if (inAisle(deckIndex, angle, r) || isInCrowdKeepOut(x, z)) continue;

      scale = (0.25 + rng() * 0.2) * variantScaleMul[variant];
      const seat = variantSeat[variant];
      // * Foot clearance + bank-tilt pad so wheels/feet don't bury into seats/shell.
      y = surfaceY + SEAT_SURFACE_PAD + (seat.footLift + seat.bankPad) * scale;
      placed = true;
    }
    if (!placed) continue;

    const layer = crowdLayers[variant];
    const li = layerWriteIdx[variant];
    layerWriteIdx[variant] += 1;

    dummy.position.set(x, y, z);
    dummy.scale.set(scale, scale, scale);
    // * Same inward-facing yaw as before; the tilt quaternion then leans the figure
    // * about the ring tangent so it sits on the banked deck looking down at the field.
    dummy.rotation.set(0, angle + Math.PI + (rng() - 0.5) * 0.8, 0);
    tiltAxis.set(-Math.sin(angle), 0, Math.cos(angle));
    tiltQuat.setFromAxisAngle(tiltAxis, crowdTilt);
    dummy.quaternion.premultiply(tiltQuat);
    dummy.updateMatrix();
    layer.mesh.setMatrixAt(li, dummy.matrix);
    layer.baseY[li] = y;
    dummy.quaternion.toArray(layer.baseQuat, li * 4);
    _crowdColorScratch.setHex(crowdPalette[Math.floor(rng() * crowdPalette.length)]);
    // Preserve the seeded draws so changing the tint keeps every spectator in the same seat.
    const highlightRoll = rng();
    const spectatorHighlight = highlightRoll < (variant === 2 ? 0.12 : 0.05);
    const shade = spectatorHighlight ? 0 : rng();
    if (variant === 0) {
      _crowdColorScratch.multiplyScalar(highlightRoll < 0.12 ? 1.45 : 0.88 + shade * 0.22);
    } else {
      _crowdColorScratch.multiplyScalar(spectatorHighlight ? 0.88 : 0.62 + shade * 0.16);
      _crowdColorScratch.lerp(_crowdMassTint, 0.12);
    }
    layer.mesh.setColorAt(li, _crowdColorScratch);

    // * Pair blooming twin glowsticks 1:1 with each neon cart (layer 2 -> layer 3).
    if (variant === 2) {
      const stickLayer = crowdLayers[3];
      const si = layerWriteIdx[3];
      layerWriteIdx[3] += 1;
      stickLayer.mesh.setMatrixAt(si, dummy.matrix);
      stickLayer.baseY[si] = y;
      dummy.quaternion.toArray(stickLayer.baseQuat, si * 4);
      _crowdColorScratch.setHex(crowdPalette[Math.floor(rng() * crowdPalette.length)]);
      _crowdColorScratch.multiplyScalar(0.96 + rng() * 0.22);
      stickLayer.mesh.setColorAt(si, _crowdColorScratch);
    }
  }

  for (let v = 0; v < crowdLayers.length; v += 1) {
    const layer = crowdLayers[v];
    layer.fullCount = layerWriteIdx[v];
    layer.mesh.instanceMatrix.needsUpdate = true;
    if (layer.mesh.instanceColor) layer.mesh.instanceColor.needsUpdate = true;
    scene.add(layer.mesh);
  }
  // * Seating shell — modest stepped rows + muted club-plastic seats (readable
  // * grandstand, not a rainbow lathe). Crowd Y is keyed to SHELL_SURFACE_Y + cushion.
  stadiumGroup = new THREE.Group();
  stadiumGroup.add(buildAisles(decks, CROWD_RAKE, stageWedgeHalf));
  // Three poses share a texture. Bake separate cards into one static mesh so
  // neighbours can vary in height, colour and spacing without extra draws.
  {
    const canvas = document.createElement("canvas");
    const rims = [61, 54, 68];
    canvas.width = 192;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    for (let i = 0; i < 3; i++) {
      const x = 32 + i * 64;
      const y = rims[i];
      ctx.lineCap = "round";
      ctx.strokeStyle = "#c6b2ff";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x-20, y);
      ctx.lineTo(x-16, y-13);
      ctx.lineTo(x+16, y-13);
      ctx.lineTo(x+20, y);
      ctx.stroke();
      for (const side of [-1,1]) {
        const stick = i === 1 || (i === 0 ? side < 0 : side > 0);
        if (stick) {
          ctx.strokeStyle = "#fffaff";
          ctx.beginPath();
          ctx.moveTo(x+side*19,y);
          ctx.lineTo(x+side*27,y-32);
          ctx.stroke();
        }
        ctx.fillStyle = "#554572";
        ctx.fillRect(x+side*16-5,y+31,10,17);
      }
      ctx.fillStyle = "#ac97de";
      ctx.beginPath();
      ctx.moveTo(x-28,y);
      ctx.lineTo(x+28,y);
      ctx.lineTo(x+21,y+35);
      ctx.lineTo(x-21,y+35);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x-29,y,58,5);
      ctx.fillStyle = "#241733";
      ctx.fillRect(x-21,y+8,42,11);
      ctx.fillRect(x-10,y+24,20,4);
      ctx.fillStyle = "#fffaff";
      for (const dx of [-16,5]) ctx.fillRect(x+dx,y+10,10,3);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const count = 5400;
    const positions = new Float32Array(count * 12);
    const colors = new Float32Array(count * 12);
    const uvs = new Float32Array(count * 8);
    const indices = new Uint16Array(count * 6);
    const rand = makeCrowdRng(0x51de);
    // Visit 3 decks x 10 rows x 200 seats in a coprime stride. Lower quality
    // draws a prefix that still covers the whole bowl. Leave gaps at the rigs.
    let placed = 0;
    for (let i = 0; i < 6000 && placed < count; i++) {
      const slot = (i * 2293) % 6000;
      const tier = slot % 3;
      const row = Math.floor(slot / 3) % 10;
      const column = Math.floor(slot / 30);
      const deck = decks[tier];
      const wedge = tier === 0 ? stageWedgeHalf : tier === 1 ? stageWedgeHalf * 0.45 : 0;
      const a = wedge + (column + 0.25 + rand() * 0.5) / 200 * (Math.PI * 2 - 2 * wedge);
      const r = deck.r0 + 2 + (row + 0.25 + rand() * 0.5) / 10 * (deck.r1 - deck.r0 - 4);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const x = r * cos;
      const z = r * sin;
      if (inAisle(tier, a, r) || isInCrowdKeepOut(x, z)) continue;
      const y = deck.y0 + (r - deck.r0) * CROWD_RAKE;
      const height = 1.5 + rand() * 0.6;
      const pose = Math.floor(rand() * 3);
      const tint = (column + row * 3 + tier + Math.floor(rand() * 3) * 2) % crowdPalette.length;
      // A few runs of matching glow sticks in each section. Keep the
      // brightest spectators down front and the upper rows in half-light.
      const section = Math.floor(a * 8 / Math.PI + 0.5);
      const fanColor = (column + row * 2) % 5 < 2 ? (section + tier) % crowdPalette.length : tint;
      _crowdColorScratch.setHex(crowdPalette[fanColor]).multiplyScalar((1.25 + rand() * 1.25) * (1 - 0.21 * tier));
      const base = placed * 4;
      for (let j = 0; j < 4; j++) {
        const side = j % 2;
        const top = j >> 1;
        const offset = (side - 0.5) * height * 0.61;
        positions.set([x - sin * offset, y + height * (top - (80 - rims[pose]) / 128), z + cos * offset], (base + j) * 3);
        _crowdColorScratch.toArray(colors, (base + j) * 3);
        uvs.set([(pose + side) / 3, top], (base + j) * 2);
      }
      indices.set([base, base + 1, base + 2, base + 2, base + 1, base + 3], placed * 6);
      placed++;
    }
    const cards = new THREE.BufferGeometry();
    cards.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    cards.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    cards.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    cards.setIndex(new THREE.BufferAttribute(indices.subarray(0, placed * 6), 1));
    const tsl = getWebGpuTsl();
    const extrasMat = tsl
      ? tsl.createFanCardBeatTsl(map, crowdBeatPhase, crowdBeatAmp)
      : new THREE.MeshBasicMaterial({ map, alphaTest: 0.32, vertexColors: true });
    const extras = new THREE.Mesh(cards, extrasMat);
    if (tsl) {
      extras.onBeforeRender = () => {
        /** @type {any} */ (extrasMat)._syncBeat?.();
      };
    } else {
      extras.material.onBeforeCompile = shader => {
        shader.uniforms.uFanBeat = crowdBeatPhase;
        shader.uniforms.uFanAmp = crowdBeatAmp;
        shader.vertexShader = "uniform float uFanBeat, uFanAmp;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", `#include <begin_vertex>
        float fan = floor(float(gl_VertexID) * 0.25);
        float beat = uFanBeat * 6.283185 + sin(fan * 13.71) * 0.85;
        transformed.y += uFanAmp * (0.18 + 0.08 * sin(fan)) * (1.0 - cos(beat));
        transformed.x += uFanAmp * uv.y * 0.16 * sin(beat + fan);
        `);
      };
    }
    extras.name = "classicCrowdSilhouettes";
    extras.userData.noMerge = true;
    stadiumGroup.add(extras);
    crowdExtras = extras;
    applyCrowdBudget(getQualityKnobs().crowdCount);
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
      // * Matches initStage exactly: stageY(-3) + DECK_TOP_Y(1.55) = -1.45.
      const stageDeckTopY = -1.45;
      const stageUnderY = stageDeckTopY - 0.07; // Hidden inside the 0.4m stageBase slab, never coplanar.
      const midDeckR0 = decks[1].r0;
      const midDeckFrontY = decks[1].y0 + shellSurfaceY;

      // * Dark neutral apron so the stage pad reads as intentional black architecture.
      const bayMat = new THREE.MeshStandardMaterial({
        color: 0x101012,
        map: bowlSurf.map,
        roughnessMap: bowlSurf.roughnessMap,
        metalness: 0.4,
        roughness: 0.78,
        side: THREE.DoubleSide,
      });
      const bayAccentMat = new THREE.MeshStandardMaterial({
        color: 0x161618,
        map: bowlSurf.map,
        roughnessMap: bowlSurf.roughnessMap,
        metalness: 0.5,
        roughness: 0.62,
        side: THREE.DoubleSide,
      });

      // * Continuous bay floor profile (radius, height): moat outer lip → front apron →
      // * under-stage bed → rear ramp segments matching the cheek's rear chord breakpoints.
      // * Never overlaps the moat apron radial span and never rises through stageBase.
      const bayProfile = [
        new THREE.Vector2(bayApronStartR, decks[0].y0 + shellSurfaceY),
        new THREE.Vector2(bayApronStartR + 0.6, bayFloorY),
        new THREE.Vector2(stageFrontR - 0.35, bayFloorY),
        new THREE.Vector2(stageFrontR, stageUnderY),
        new THREE.Vector2(stageBackR, stageUnderY),
        new THREE.Vector2(decks[0].r1, lowerTopY - 0.06),
        new THREE.Vector2(midDeckR0, midDeckFrontY - 0.06),
        new THREE.Vector2(midDeckR0 + 0.08, midDeckFrontY - 0.06),
      ];
      const bayDeckGeo = new THREE.LatheGeometry(bayProfile, 48, bayPhiStart, bayPhiLength);
      stadiumGroup.add(new THREE.Mesh(bayDeckGeo, bayMat));

      // * Front lip ledge — stops 2cm short of stageBase so nothing rises through the stage deck.
      const lipTopY = stageDeckTopY - 0.02;
      const lipGeo = new THREE.LatheGeometry(
        [
          new THREE.Vector2(stageFrontR - 0.55, lipTopY - 0.14),
          new THREE.Vector2(stageFrontR - 0.02, lipTopY - 0.14),
          new THREE.Vector2(stageFrontR - 0.02, lipTopY),
          new THREE.Vector2(stageFrontR - 0.55, lipTopY),
        ],
        32,
        bayPhiStart,
        bayPhiLength,
      );
      stadiumGroup.add(new THREE.Mesh(lipGeo, bayAccentMat));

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
        {
          r: (bayApronStartR + decks[0].r1) * 0.5,
          y: (cheekStartY + lowerTopY + 0.06) * 0.5,
        },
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

      // * Magenta edge neon along the cheek *rake* (top of the cut), not a flat bar.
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
        for (let i = 0; i < cheekTopProfile.length - 1; i += 1) {
          const a = cheekTopProfile[i];
          const b = cheekTopProfile[i + 1];
          const midR = (a.r + b.r) * 0.5;
          const midY = (a.y + b.y) * 0.5 + 0.06;
          const segLen = Math.hypot(b.r - a.r, b.y - a.y);
          const neon = new THREE.Mesh(
            new THREE.BoxGeometry(0.1, 0.12, segLen * 0.95),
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
      color: 0x201d30,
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
          color: 0x1e1930,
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
    color: 0x161224,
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
  if (crowdExtras) {
    const ratio = THREE.MathUtils.clamp(safeBudget / crowdInstanceCount, 0, 1);
    const cards = Math.round(crowdExtras.geometry.index.count / 6 * ratio);
    crowdExtras.geometry.setDrawRange(0, cards * 6);
    crowdExtras.visible = cards > 0;
  }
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
 * Animates crowd searchlights, point lights, glow ring, and instanced cart wiggle/bounce.
 * @param {number} nowMs Current time (ms).
 */
export function updateCrowd(nowMs, sync = null) {
  const reactive = sampleArenaReactive(nowMs);
  const koT = reactive.koT;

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

  if (crowdLayers.length > 0) {
    const nowSec = nowMs * 0.001;
    const koBounceMul = 1 + koT * 0.65;
    // * The bounce rides the vertex shader, so the only per-frame cost of a tempo-locked
    // * crowd is these two writes — see attachCrowdBeatBounce.
    crowdBeatPhase.value = sync?.phase ?? beatPhase(nowMs);
    crowdBeatAmp.value = koBounceMul * (sync ? 0.5 + 0.65 * sync.low : 1);
    // * Round-robin a batch across each layer so multi-mesh crowds stay lively
    // * without rewriting every instance every frame. Paired prop layers (syncLayer)
    // * copy their host layer's exact mutated slice so glowsticks stay locked to the basket.
    for (let li = 0; li < crowdLayers.length; li += 1) {
      const layer = crowdLayers[li];
      const n = layer.mesh.count;
      if (n <= 0 || !layer.mesh.visible) continue;
      if (layer.syncLayer != null) {
        const host = crowdLayers[layer.syncLayer];
        if (!host || !host.mesh.visible || host.lastBatchEnd <= host.lastBatchStart) continue;
        const start = Math.min(host.lastBatchStart, n);
        const end = Math.min(host.lastBatchEnd, n);
        if (end <= start) continue;
        const im = layer.mesh.instanceMatrix;
        const hostArr = host.mesh.instanceMatrix.array;
        const dstArr = im.array;
        const offsetF = start * im.itemSize;
        const countF = (end - start) * im.itemSize;
        dstArr.set(hostArr.subarray(offsetF, offsetF + countF), offsetF);
        im.clearUpdateRanges();
        im.addUpdateRange(start * im.itemSize, (end - start) * im.itemSize);
        im.needsUpdate = true;
        continue;
      }
      const batchSize = Math.max(40, Math.floor(200 / crowdLayers.length));
      const batches = Math.max(1, Math.ceil(n / batchSize));
      const offset = layer.batchCursor % batches;
      layer.batchCursor = (offset + 1) % batches;
      const start = offset * batchSize;
      const end = Math.min(start + batchSize, n);
      layer.lastBatchStart = start;
      layer.lastBatchEnd = end;
      for (let i = start; i < end; i += 1) {
        layer.mesh.getMatrixAt(i, crowdAnimDummy.matrix);
        // Seat scales are positive. Read only translation and scale because yaw
        // always starts from baseQuat, never from the previous frame's rotation.
        crowdAnimDummy.position.setFromMatrixPosition(crowdAnimDummy.matrix);
        crowdAnimDummy.scale.setFromMatrixScale(crowdAnimDummy.matrix);

        const energy = ((i * 7919 + li * 104729) % 100) / 100;
        // * Beat-locked: the vertical bounce is `aCrowdBeatAmp`/`aCrowdBeatLag` on the GPU
        // * (attachCrowdBeatBounce), which is the only way every spectator can land on the
        // * kick. This pass carries what the batcher does sample fast enough: the slow yaw
        let wiggleYaw = 0;
        if (energy > 0.7) {
          wiggleYaw = Math.sin(nowSec * 6.0 + i * 0.9) * (0.18 * ((energy - 0.7) / 0.3));
        } else if (energy < 0.3) {
          wiggleYaw = Math.sin(nowSec * 0.8 + i * 0.6) * 0.04;
        }

        // * Restore saved deck height & base orientation before applying wiggle so
        // * yaw never accumulates drift across frames.
        crowdAnimDummy.position.y = layer.baseY[i];
        crowdAnimDummy.quaternion.fromArray(layer.baseQuat, i * 4);
        if (wiggleYaw !== 0) {
          crowdWiggleQuat.setFromAxisAngle(crowdWiggleAxisY, wiggleYaw);
          crowdAnimDummy.quaternion.multiply(crowdWiggleQuat);
        }
        crowdAnimDummy.matrix.compose(crowdAnimDummy.position, crowdAnimDummy.quaternion, crowdAnimDummy.scale);
        layer.mesh.setMatrixAt(i, crowdAnimDummy.matrix);
      }
      // * Partial upload bounded to the mutated batch instead of the whole buffer.
      // * clearUpdateRanges is mandatory first: ranges accumulate across frames, and an
      // * uncleared union would eventually re-upload everything.
      const im = layer.mesh.instanceMatrix;
      im.clearUpdateRanges();
      im.addUpdateRange(start * im.itemSize, (end - start) * im.itemSize);
      im.needsUpdate = true;
    }
  }
}
export { crowdLayers, crowdCarts, crowdGlow, stadiumGroup, crowdSearchlightEntries, crowdPointLightEntries, crowdBulbInstancedMesh, applyCrowdBudget };
