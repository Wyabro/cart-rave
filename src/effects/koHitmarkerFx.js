// koHitmarkerFx.js — AAA world-space KO hit pop + kinetic ram clash VFX.
// Client-local VFX at the victim / collision midpoint so every peer sees crisp impact read.
// Zero-alloc pooled slots, NaN-safe GLSL, deterministic seeded spark trajectories,
// velocity-aligned instanced ballistic spark needles, and starburst/anamorphic core flash.
// No physics, no network.

import { stepArenaPulse, clearArenaPulse } from "./koPulse.js";
import { disposeCinematicImpacts } from "./cinematicImpacts.js";
import { emitHeavyRam, updateSparks, clearSparks } from "./heavyRamSparks.js";
import * as THREE from "three";
import { isLowQualityMode } from "../utils.js";
import { getWebGpuTsl, getWebGpuUltraFx } from "../scene.js";
import { settingsStore } from "../stores/settingsStore.js";

const _reducedMotionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
function impactFlashesAllowed() {
  return !_reducedMotionQuery?.matches && settingsStore.getState().impactFlashesEnabled !== false;
}

const MAX_ACTIVE = 10;
const MAX_SPARKS_PER_SLOT = 20;

const _planeGeo = new THREE.PlaneGeometry(1, 1);
// * Tapered 4-sided diamond needle aligned along +Y so quaternion.setFromUnitVectors(+Y, velDir)
// * stretches each ballistic spark directly along its flight path.
const _sparkNeedleGeo = new THREE.ConeGeometry(0.042, 0.52, 4, 1);
_sparkNeedleGeo.translate(0, 0.14, 0);

const _color = new THREE.Color();
const _white = new THREE.Color(0xffffff);
const _upAxis = new THREE.Vector3(0, 1, 0);
const _velDir = new THREE.Vector3();
const _instPos = new THREE.Vector3();
const _instQuat = new THREE.Quaternion();
const _instScale = new THREE.Vector3();
const _instMat = new THREE.Matrix4();
const _sparkColor = new THREE.Color();

let _spawnCounter = 1;
const noContacts = [];
let experiment;
let loadingExperiment;
if (import.meta.env?.DEV && typeof window !== "undefined" && new URLSearchParams(window.location.search).has("quarksKo")) {
  loadingExperiment = import("./quarksKo.js");
}

export async function prepareKoExperiment(scene) {
  if (!loadingExperiment) return;
  const fx = await loadingExperiment;
  const finish = await fx.prepare(scene);
  experiment = fx;
  return finish;
}

/**
 * Deterministic Mulberry32 PRNG for reproducible spark trajectories.
 * @param {number} seed
 * @returns {() => number}
 */
function createSeededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Radial striated plasma shockwave ring shader (NaN-safe, HDR-friendly).
 * @param {THREE.Color} color
 * @returns {THREE.ShaderMaterial}
 */
function makeRingMaterial(color) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createKoRingTsl(color));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: color.clone() },
      uIntensity: { value: 1 },
      uSeed: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - 0.5;
        float d = length(p) * 2.0;
        float angle = (abs(p.x) + abs(p.y) > 1e-5) ? atan(p.y, p.x) : 0.0;
        float disc = 1.0 - smoothstep(0.90, 1.0, d);

        // * Radial striations give the shockwave carved 3D energy instead of a plain circle.
        float rays = 0.72 + 0.28 * sin(angle * 12.0 + uSeed * 6.28318);
        float fineRays = 0.82 + 0.18 * sin(angle * 28.0 - uProgress * 6.0 + uSeed * 13.0);
        float striation = rays * fineRays;

        // * Sharp leading crest + soft trailing wake + early hot core.
        float r = clamp(uProgress * 1.04, 0.0, 1.0);
        float band = abs(d - r);
        float width = 0.036 + uProgress * 0.032;
        float crest = exp(-(band * band) / max(0.0001, width * width));
        float trailDist = max(0.0, r - d);
        float trail = exp(-(trailDist * trailDist) / max(0.0001, width * width * 4.5)) * 0.42 * step(d, r);
        float core = exp(-d * d * 20.0) * (1.0 - uProgress) * 0.75;

        float fadeOut = (1.0 - uProgress * 0.55) * (1.0 - smoothstep(0.76, 1.0, uProgress));
        float a = (crest * striation + trail * rays + core) * disc * uIntensity * fadeOut;
        vec3 col = mix(uColor, vec3(1.0), clamp(crest * 0.55 + core * 0.5, 0.0, 1.0));
        gl_FragColor = vec4(col * (0.78 + crest * 0.75), clamp(a, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Starburst + horizontal anamorphic impact flash shader (replaces raw white square).
 * NaN-safe, zero-texture procedural glint.
 * @param {THREE.Color} color
 * @returns {THREE.ShaderMaterial}
 */
function makeCoreFlashMaterial(color) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createKoCoreFlashTsl(color));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: color.clone() },
      uIntensity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        float edge = 1.0 - smoothstep(0.85, 1.0, d);

        // * Crisp hot core + 4-point starburst + wide anamorphic flare bar.
        float core = exp(-d * d * 14.0);
        float hBar = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.4) * 0.92;
        float vBar = exp(-abs(p.x) * 16.0) * exp(-abs(p.y) * 4.2) * 0.55;
        vec2 diag = vec2(p.x + p.y, p.x - p.y) * 0.7071;
        float diagStar = (exp(-abs(diag.x) * 18.0) + exp(-abs(diag.y) * 18.0)) * exp(-d * 3.8) * 0.35;

        float life = 1.0 - smoothstep(0.0, 1.0, uProgress);
        float punch = life * life;
        float shape = (core + hBar + vBar + diagStar) * edge;
        float alpha = clamp(shape * punch * uIntensity, 0.0, 1.0);
        vec3 col = mix(uColor, vec3(1.0), clamp(core * 0.85 + hBar * 0.4, 0.0, 1.0));
        gl_FragColor = vec4(col * (0.9 + core * 0.8), alpha);
      }
    `,
  });
}

/**
 * @typedef {{
 *   group: THREE.Group,
 *   ringA: { mesh: THREE.Mesh, mat: THREE.ShaderMaterial },
 *   ringB: { mesh: THREE.Mesh, mat: THREE.ShaderMaterial },
 *   core: { mesh: THREE.Mesh, mat: THREE.ShaderMaterial },
 *   sparksMesh: THREE.InstancedMesh,
 *   sparksMat: THREE.MeshBasicMaterial,
 *   sparkPos: Float32Array,
 *   sparkVel: Float32Array,
 *   sparkLen: Float32Array,
 *   sparkCount: number,
 *   startMs: number,
 *   durationMs: number,
 *   ringAScaleEnd: number,
 *   ringBScaleEnd: number,
 *   ringBDelayMs: number,
 *   ringBEnabled: boolean,
 *   coreScaleStart: number,
 *   coreScaleEnd: number,
 *   coreLifeFrac: number,
 *   intensity: number,
 *   gravity: number,
 *   scene: THREE.Scene | null,
 * }} HitmarkerSlot
 */

/** @type {HitmarkerSlot[]} */
const activeSlots = [];

/** @type {HitmarkerSlot[]} */
const freeSlots = [];

/**
 * Builds one reusable pooled hitmarker slot (3 draw calls max: 2 rings + 1 core + 1 instanced sparks).
 * @returns {HitmarkerSlot}
 */
function createSlot() {
  const group = new THREE.Group();
  group.name = "koHitmarkerSlot";

  const ringAMat = makeRingMaterial(_white);
  const ringAMesh = new THREE.Mesh(_planeGeo, ringAMat);
  ringAMesh.rotation.x = -Math.PI / 2;
  ringAMesh.renderOrder = 8;
  group.add(ringAMesh);

  const ringBMat = makeRingMaterial(_white);
  const ringBMesh = new THREE.Mesh(_planeGeo, ringBMat);
  ringBMesh.renderOrder = 8;
  group.add(ringBMesh);

  const coreMat = makeCoreFlashMaterial(_white);
  const coreMesh = new THREE.Mesh(_planeGeo, coreMat);
  coreMesh.rotation.x = -Math.PI / 2;
  coreMesh.renderOrder = 10;
  group.add(coreMesh);

  const sparksMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const sparksMesh = new THREE.InstancedMesh(_sparkNeedleGeo, sparksMat, MAX_SPARKS_PER_SLOT);
  sparksMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparksMesh.frustumCulled = false;
  sparksMesh.renderOrder = 9;
  group.add(sparksMesh);

  return {
    group,
    ringA: { mesh: ringAMesh, mat: ringAMat },
    ringB: { mesh: ringBMesh, mat: ringBMat },
    core: { mesh: coreMesh, mat: coreMat },
    sparksMesh,
    sparksMat,
    sparkPos: new Float32Array(MAX_SPARKS_PER_SLOT * 3),
    sparkVel: new Float32Array(MAX_SPARKS_PER_SLOT * 3),
    sparkLen: new Float32Array(MAX_SPARKS_PER_SLOT),
    sparkCount: 0,
    startMs: 0,
    durationMs: 520,
    ringAScaleEnd: 3.6,
    ringBScaleEnd: 5.2,
    ringBDelayMs: 45,
    ringBEnabled: true,
    coreScaleStart: 1.1,
    coreScaleEnd: 2.8,
    coreLifeFrac: 0.32,
    intensity: 1,
    gravity: 14,
    scene: null,
  };
}

/**
 * Acquires a pooled slot (reclaiming the oldest active slot if pool is full).
 * @returns {HitmarkerSlot}
 */
function acquireSlot() {
  if (freeSlots.length > 0) {
    return /** @type {HitmarkerSlot} */ (freeSlots.pop());
  }
  if (activeSlots.length >= MAX_ACTIVE) {
    const oldest = /** @type {HitmarkerSlot} */ (activeSlots.shift());
    if (oldest.scene && oldest.group.parent === oldest.scene) {
      oldest.scene.remove(oldest.group);
    }
    oldest.scene = null;
    return oldest;
  }
  return createSlot();
}

/**
 * Releases a slot back to the free-list (detached from scene, zero GPU disposal churn).
 * @param {HitmarkerSlot} slot
 */
function releaseSlot(slot) {
  if (slot.scene && slot.group.parent === slot.scene) {
    slot.scene.remove(slot.group);
  }
  slot.scene = null;
  slot.group.visible = false;
  freeSlots.push(slot);
}

/**
 * Initializes spark needle positions and deterministic ballistic velocities on a slot.
 * @param {HitmarkerSlot} slot
 * @param {number} count
 * @param {number} speedMin
 * @param {number} speedMax
 * @param {number} elevMin
 * @param {number} elevMax
 * @param {number} seed
 */
function seedSparks(slot, count, speedMin, speedMax, elevMin, elevMax, seed) {
  const rng = createSeededRng(seed);
  const clampedCount = Math.min(MAX_SPARKS_PER_SLOT, Math.max(0, count));
  slot.sparkCount = clampedCount;
  slot.sparksMesh.count = clampedCount;

  for (let i = 0; i < clampedCount; i += 1) {
    const i3 = i * 3;
    slot.sparkPos[i3] = 0;
    slot.sparkPos[i3 + 1] = 0;
    slot.sparkPos[i3 + 2] = 0;
    // * Stratified azimuth + deterministic jitter prevents clumped gaps.
    const a = ((i + rng() * 0.75) / Math.max(1, clampedCount)) * Math.PI * 2;
    const elev = elevMin + rng() * (elevMax - elevMin);
    const spd = speedMin + rng() * (speedMax - speedMin);
    const radial = Math.cos(elev) * spd;
    slot.sparkVel[i3] = Math.cos(a) * radial;
    slot.sparkVel[i3 + 1] = Math.sin(elev) * spd;
    slot.sparkVel[i3 + 2] = Math.sin(a) * radial;
    slot.sparkLen[i] = 0.7 + rng() * 0.85;
  }
}

/**
 * World-space KO hitmarker: dual 3D striated plasma rings + starburst/anamorphic core
 * + velocity-aligned instanced ballistic spark needles at (x, y, z).
 *
 * @param {THREE.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} [neonHex=0xff2bd6]
 * @param {number} [intensity=1] 0.4..1.2
 * @returns {void}
 */
export function spawnKoWorldHitmarker(scene, x, y, z, neonHex = 0xff2bd6, intensity = 1, contact = null) {
  if (!scene) return;
  if (experiment) {
    const mode = new URLSearchParams(window.location.search).get("quarksKo");
    if (mode === "1") experiment.burst(scene, x, y, z);
    if ((mode === "2" || mode === "3") && contact) experiment.burst(scene, x, y, z, contact);
  }
  const lowQ = isLowQualityMode();
  const safeI = Number.isFinite(intensity) ? intensity : 1;
  const I = Math.min(1.2, Math.max(0.35, safeI));
  const seed = (_spawnCounter++ * 2654435761) >>> 0;

  _color.setHex(neonHex >>> 0);
  const slot = acquireSlot();
  slot.scene = scene;
  slot.group.visible = true;
  slot.group.position.set(x, y, z);
  slot.startMs = performance.now();
  slot.durationMs = 540 + I * 180;
  slot.intensity = I;
  slot.gravity = 14.5;

  // Ring A: primary ground-plane striated shockwave
  slot.ringA.mat.uniforms.uColor.value.copy(_color);
  slot.ringA.mat.uniforms.uIntensity.value = 0.95 + I * 0.35;
  slot.ringA.mat.uniforms.uProgress.value = 0;
  slot.ringA.mat.uniforms.uSeed.value = (seed & 0xff) / 255;
  slot.ringA.mesh.rotation.set(-Math.PI / 2, 0, (seed & 0xf) * 0.4);
  slot.ringA.mesh.scale.setScalar(0.35);
  slot.ringA.mesh.visible = true;
  slot.ringAScaleEnd = (lowQ ? 3.3 : 3.8) * I;

  // Ring B: tilted 3D secondary plasma wave (gives volumetric silhouette from follow cam)
  slot.ringBEnabled = !lowQ;
  slot.ringBDelayMs = 42;
  slot.ringBScaleEnd = 5.3 * I;
  slot.ringB.mat.uniforms.uColor.value.copy(_color);
  slot.ringB.mat.uniforms.uIntensity.value = 0.62 * (0.85 + I * 0.35);
  slot.ringB.mat.uniforms.uProgress.value = 0;
  slot.ringB.mat.uniforms.uSeed.value = ((seed >> 8) & 0xff) / 255;
  slot.ringB.mesh.rotation.set(-Math.PI / 2 + 0.52, (seed & 0x1f) * 0.2, 0.34);
  slot.ringB.mesh.scale.setScalar(0.35);
  slot.ringB.mesh.visible = false;

  // Starburst + anamorphic flare core
  slot.core.mat.uniforms.uColor.value.copy(_color);
  slot.core.mat.uniforms.uIntensity.value = 1.05 + I * 0.25;
  slot.core.mat.uniforms.uProgress.value = 0;
  slot.core.mesh.rotation.set(-Math.PI / 2 + 0.32, 0, ((seed >> 4) & 0xf) * 0.15);
  slot.coreScaleStart = 1.2 * I;
  slot.coreScaleEnd = 3.2 * I;
  slot.coreLifeFrac = 0.34;
  slot.core.mesh.scale.setScalar(slot.coreScaleStart);
  slot.core.mesh.visible = true;

  // Velocity-aligned ballistic spark needles
  _sparkColor.copy(_color).lerp(_white, 0.42);
  slot.sparksMat.color.copy(_sparkColor);
  slot.sparksMat.opacity = 1;
  seedSparks(slot, lowQ ? 10 : 18, 4.5 * I, 13.5 * I, 0.28, 1.08, seed);

  scene.add(slot.group);
  activeSlots.push(slot);
  if (!lowQ && impactFlashesAllowed()) {
    triggerImpactFlashLight(scene, x, y + 0.8, z, _color, 42 * I, 260);
    getWebGpuUltraFx()?.emitCartRaveUltraSparks(x, y + 0.3, z, neonHex, 28, 1.25);
  }
}

/**
 * Snappy world-space kinetic ram clash burst for cart-on-cart collisions.
 * Lighter, tighter, and faster than a KO hitmarker so chained rams feel visceral
 * without ever reading as a kill confirm.
 *
 * @param {THREE.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} [neonHex=0x22e6ff]
 * @param {number} [intensity=0.7] 0.25..1.35
 * @param {boolean} [isBoosting=false]
 * @returns {void}
 */
export function spawnRamClashFx(scene, x, y, z, neonHex = 0x22e6ff, intensity = 0.7, isBoosting = false, angle = undefined) {
  if (!scene) return;
  const lowQ = isLowQualityMode();
  const safeI = Number.isFinite(intensity) ? intensity : 0.7;
  const I = Math.min(1.15, Math.max(0.25, safeI)) * (isBoosting ? 1.18 : 0.92);
  const seed = (_spawnCounter++ * 1597334677) >>> 0;

  _color.setHex(neonHex >>> 0);
  const slot = acquireSlot();
  slot.scene = scene;
  slot.group.visible = true;
  slot.group.position.set(x, y, z);
  slot.startMs = performance.now();
  slot.durationMs = (isBoosting ? 200 : 155) + I * 45;
  slot.intensity = I;
  slot.gravity = 16.0;

  if (!loadingExperiment) emitHeavyRam(scene, x, y, z, safeI, angle ?? (seed & 0xf) * 0.4);

  // Single tilted clash ring
  slot.ringA.mat.uniforms.uColor.value.copy(_color);
  slot.ringA.mat.uniforms.uIntensity.value = (isBoosting ? 0.85 : 0.65) * I;
  slot.ringA.mat.uniforms.uProgress.value = 0;
  slot.ringA.mat.uniforms.uSeed.value = (seed & 0xff) / 255;
  slot.ringA.mesh.rotation.set(-Math.PI / 2 + 0.42, (seed & 0xf) * 0.4, 0.22);
  slot.ringA.mesh.scale.setScalar(0.25);
  slot.ringA.mesh.visible = true;
  slot.ringAScaleEnd = (isBoosting ? 2.45 : 1.85) * I;

  // No secondary ring on non-KO rams (keeps visual hierarchy distinct from KO!)
  slot.ringBEnabled = false;
  slot.ringB.mesh.visible = false;

  // Snappy starburst glint at contact point
  slot.core.mat.uniforms.uColor.value.copy(_color);
  slot.core.mat.uniforms.uIntensity.value = (isBoosting ? 0.95 : 0.72) * I;
  slot.core.mat.uniforms.uProgress.value = 0;
  slot.core.mesh.rotation.set(-Math.PI / 2 + 0.48, 0, ((seed >> 3) & 0xf) * 0.2);
  slot.coreScaleStart = 0.75 * I;
  slot.coreScaleEnd = (isBoosting ? 2.2 : 1.65) * I;
  slot.coreLifeFrac = 0.52;
  slot.core.mesh.scale.setScalar(slot.coreScaleStart);
  slot.core.mesh.visible = true;

  // Let the metallic spray take over once a hit reaches its threshold.
  _sparkColor.copy(_color).lerp(_white, isBoosting ? 0.55 : 0.45);
  slot.sparksMat.color.copy(_sparkColor);
  slot.sparksMat.opacity = 1;
  const sparkCount = safeI >= .55 ? 0 : (lowQ ? 2 : 4);
  seedSparks(slot, sparkCount, 4.0 * I, (isBoosting ? 12.0 : 9.0) * I, 0.22, 0.95, seed);

  scene.add(slot.group);
  activeSlots.push(slot);
  if (!lowQ && isBoosting && impactFlashesAllowed()) {
    triggerImpactFlashLight(scene, x, y + 0.6, z, _color, 26 * I, 180);
    if (safeI < .55) getWebGpuUltraFx()?.emitCartRaveUltraSparks(x, y + 0.2, z, neonHex, 5, 1.0);
  }
}

/**
 * Steps a single pooled slot forward by dt. Returns false when complete.
 * @param {HitmarkerSlot} slot
 * @param {number} now
 * @param {number} dt
 * @returns {boolean}
 */
function stepSlot(slot, now, dt) {
  const elapsed = Math.max(0, now - slot.startMs);
  const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
  const t = Math.min(1, elapsed / slot.durationMs);
  if (t >= 1) return false;

  // Ring A
  const lifeA = slot.durationMs * 0.86;
  const uA = Math.min(1, Math.max(0, elapsed / lifeA));
  if (uA < 1) {
    slot.ringA.mesh.visible = true;
    const eA = 1 - (1 - uA) * (1 - uA) * (1 - uA);
    slot.ringA.mat.uniforms.uProgress.value = uA;
    slot.ringA.mesh.scale.setScalar(0.3 + (slot.ringAScaleEnd - 0.3) * eA);
  } else {
    slot.ringA.mesh.visible = false;
  }

  // Ring B (KO secondary tilted 3D shockwave)
  if (slot.ringBEnabled) {
    const localB = (elapsed - slot.ringBDelayMs) / slot.durationMs;
    if (localB >= 0 && localB < 1) {
      slot.ringB.mesh.visible = true;
      const eB = 1 - (1 - localB) * (1 - localB) * (1 - localB);
      slot.ringB.mat.uniforms.uProgress.value = localB;
      slot.ringB.mesh.scale.setScalar(0.35 + (slot.ringBScaleEnd - 0.35) * eB);
    } else {
      slot.ringB.mesh.visible = false;
    }
  }

  // Starburst / anamorphic core flash
  const uCore = elapsed / (slot.durationMs * slot.coreLifeFrac);
  if (uCore < 1) {
    slot.core.mesh.visible = true;
    const eCore = 1 - (1 - uCore) * (1 - uCore);
    slot.core.mat.uniforms.uProgress.value = uCore;
    slot.core.mesh.scale.setScalar(slot.coreScaleStart + (slot.coreScaleEnd - slot.coreScaleStart) * eCore);
  } else {
    slot.core.mesh.visible = false;
  }

  // Velocity-aligned instanced ballistic spark needles
  const count = slot.sparkCount;
  const drag = Math.exp(-2.4 * safeDt);
  const fade = Math.max(0, 1 - t * t);
  const thickness = 0.65 + 0.55 * (1 - t);
  for (let i = 0; i < count; i += 1) {
    const i3 = i * 3;
    slot.sparkVel[i3] *= drag;
    slot.sparkVel[i3 + 1] = slot.sparkVel[i3 + 1] * drag - slot.gravity * safeDt;
    slot.sparkVel[i3 + 2] *= drag;

    slot.sparkPos[i3] += slot.sparkVel[i3] * safeDt;
    slot.sparkPos[i3 + 1] += slot.sparkVel[i3 + 1] * safeDt;
    slot.sparkPos[i3 + 2] += slot.sparkVel[i3 + 2] * safeDt;

    const vx = slot.sparkVel[i3];
    const vy = slot.sparkVel[i3 + 1];
    const vz = slot.sparkVel[i3 + 2];
    const spd = Math.hypot(vx, vy, vz);
    if (spd > 1e-4) {
      _velDir.set(vx / spd, vy / spd, vz / spd);
    } else {
      _velDir.set(0, 1, 0);
    }
    _instQuat.setFromUnitVectors(_upAxis, _velDir);
    _instPos.set(slot.sparkPos[i3], slot.sparkPos[i3 + 1], slot.sparkPos[i3 + 2]);
    // * Stretch needle length proportionally to speed so fast bursts read as crisp streaks.
    const stretch = Math.min(2.6, Math.max(0.35, spd * 0.14)) * slot.sparkLen[i] * (0.45 + 0.55 * fade);
    _instScale.set(thickness, stretch, thickness);
    _instMat.compose(_instPos, _instQuat, _instScale);
    slot.sparksMesh.setMatrixAt(i, _instMat);
  }
  slot.sparksMesh.instanceMatrix.needsUpdate = true;
  slot.sparksMat.opacity = fade * (0.78 + slot.intensity * 0.22);

  return true;
}

/** @type {THREE.PointLight | null} Pooled brief impact flash light (M4 GFX-05, zero recompile). */
let _impactFlashLight = null;
let _impactFlashStartMs = 0;
let _impactFlashDurationMs = 220;
let _impactFlashPeak = 0;

/**
 * Triggers the pooled dynamic impact light at a collision/KO site (client-local, non-Low).
 * @param {THREE.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {THREE.Color} color
 * @param {number} peakIntensity
 * @param {number} durationMs
 */
function triggerImpactFlashLight(scene, x, y, z, color, peakIntensity, durationMs) {
  if (!scene || isLowQualityMode() || !impactFlashesAllowed()) return;
  // * Only fire when pre-attached by installKoHitmarkerProgramWarmup so mid-round impacts
  // * never add a new PointLight to the scene graph (zero shader recompile).
  if (!_impactFlashLight || _impactFlashLight.parent !== scene) return;
  _impactFlashLight.position.set(x, y, z);
  _impactFlashLight.color.copy(color);
  _impactFlashLight.intensity = peakIntensity;
  _impactFlashStartMs = performance.now();
  _impactFlashDurationMs = durationMs;
  _impactFlashPeak = peakIntensity;
}

/**
 * Advance hitmarkers & ram clash FX. Call once per frame from frameVisuals.
 * @param {number} now
 * @param {number} dt
 */
export function updateKoHitmarkers(now, dt, scene = null, carts = null) {
  if (experiment && scene && carts) experiment.updateImpacts(scene, carts, now);
  if (!loadingExperiment && scene) updateSparks(scene, noContacts, now);
  stepArenaPulse(dt);
  experiment?.step(dt);
  if (_impactFlashLight && _impactFlashLight.intensity > 0) {
    if (!impactFlashesAllowed()) {
      _impactFlashLight.intensity = 0;
    } else {
      const t = Math.min(1, Math.max(0, (now - _impactFlashStartMs) / Math.max(1, _impactFlashDurationMs)));
      const falloff = (1 - t) * (1 - t);
      _impactFlashLight.intensity = t >= 1 ? 0 : _impactFlashPeak * falloff;
    }
  }
  for (let i = activeSlots.length - 1; i >= 0; i -= 1) {
    if (!stepSlot(activeSlots[i], now, dt)) {
      releaseSlot(activeSlots[i]);
      activeSlots.splice(i, 1);
    }
  }
}

/**
 * Return all live hitmarkers to the pool (level dispose / menu).
 */
export function clearKoHitmarkers() {
  disposeCinematicImpacts();
  clearArenaPulse();
  clearSparks();
  experiment?.clear();
  if (_impactFlashLight) _impactFlashLight.intensity = 0;
  for (let i = activeSlots.length - 1; i >= 0; i -= 1) {
    releaseSlot(activeSlots[i]);
  }
  activeSlots.length = 0;
}

/** @type {THREE.Group | null} */
let _programWarmupGroup = null;

/**
 * Warm the first three impacts. WebGPU binds resources per mesh and camera,
 * so compiling equivalent materials on separate meshes still costs a live frame.
 *
 * @param {THREE.Scene} scene
 */
export function installKoHitmarkerProgramWarmup(scene) {
  if (!scene) return;
  if (!_programWarmupGroup) {
    _programWarmupGroup = new THREE.Group();
    _programWarmupGroup.name = "koHitmarkerProgramWarmup";
    _programWarmupGroup.visible = false;
    _programWarmupGroup.position.set(0, -500, 0);
  }
  if (_programWarmupGroup.parent !== scene) scene.add(_programWarmupGroup);

  // Two rams can overlap a KO. scene.add moves each slot
  // out of this hidden group. Reuse the same meshes on a rematch.
  if (!activeSlots.length) {
    const warmCount = 3;
    _programWarmupGroup.clear();
    while (freeSlots.length < warmCount) freeSlots.push(createSlot());
    for (const slot of freeSlots.slice(-warmCount)) {
      slot.group.visible = true;
      slot.ringA.mesh.visible = slot.ringB.mesh.visible = slot.core.mesh.visible = true;
      slot.sparksMesh.count = 1;
      _programWarmupGroup.add(slot.group);
    }
  }
  // * Pre-attach pooled impact flash light at intensity 0 so first ram/KO never recompiles shaders.
  if (!isLowQualityMode()) {
    if (!_impactFlashLight) {
      _impactFlashLight = new THREE.PointLight(0xffffff, 0, 22, 1.8);
      _impactFlashLight.name = "koImpactFlashLight";
    }
    if (_impactFlashLight.parent !== scene) scene.add(_impactFlashLight);
  }
}
