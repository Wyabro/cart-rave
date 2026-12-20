/**
 * ramBoostStreaks.js — Pooled wheel ribbons and release marks.
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). Owns its own `sceneRef`
 * (captured at `initRamBoostStreaks`), independent of the ambient-particles
 * module's copy.
 */

import * as THREE from "three";
import { prepareBoostRush } from "./boostRush.js";
import { CONFIG } from "../config.js";
import { getWebGpuTsl } from "../scene.js";

const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

/** @typedef {{
 *   enabled: boolean,
 *   streakDurationSec: number,
 *   streakLengthMeters: number,
 *   streakRadiusMeters?: number,
 *   streakGlowOpacity?: number,
 *   streakCoreOpacity?: number,
 *   streakSaturationMul?: number,
 *   streakBrightnessMul?: number,
 *   streakMaxActive?: number,
 *   streakRearClearanceM?: number,
 *   streakHeightM?: number,
 *   streakChargedGoldHex?: number,
 * }} RamBoostVisualConfig */

/** @typedef {{
 *   group: THREE.Group,
 *   coreMesh: THREE.Mesh,
 *   glowMesh: THREE.Mesh,
 *   coreMat: THREE.ShaderMaterial,
 *   glowMat: THREE.ShaderMaterial,
 *   birthMs: number,
 *   durationMs: number,
 *   cart: any,
 *   baseRadius: number,
 *   length: number,
 *   side: number,
 *   fan: boolean,
 *   fadingAt: number | null,
 *   lastPoseMs: number,
 * }} RamBoostStreakEntry */

/** @type {RamBoostStreakEntry[]} */
let ramBoostStreaks = [];

/** * Free-list of built-but-inactive streak entries — reused instead of allocating. */
/** @type {RamBoostStreakEntry[]} */
let ramBoostStreakFreeList = [];

/** @type {RamBoostVisualConfig | null} */
let ramBoostConfig = null;

const ramBoostStreakColorScratch = new THREE.Color();
const ramBoostStreakHslScratch = { h: 0, s: 0, l: 0 };

// Two swept surfaces meet at the wheel. The wide one carries the main
// bolt. A shorter one curls up and out, so the wake reads in profile too.
const strip = new THREE.BufferGeometry();
const points = [], coords = [], indices = [];
for (const branch of [false, true]) {
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const width = branch ? 0.38 : 1;
    const x = branch ? 2.15 * t ** 1.5 : -0.42 * Math.sin(Math.PI * t);
    const y = branch ? 1.22 * Math.sin(2.3 * t) : 0.38 * t;
    const z = branch ? t * 0.72 : t;
    const n = points.length / 3;
    if (i) indices.push(n - 2, n - 1, n, n, n - 1, n + 1);
    points.push(x - width, y, z, x + width, y + 0.3 * width, z);
    coords.push(0, t, 1, t);
  }
}
strip.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
strip.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
strip.setIndex(indices);

/** @type {THREE.Scene | null} */
let sceneRef = null;

/**
 * Captures the owning scene and resets the streak pool/config. Called once by
 * `initEffects` (composition root in effects.js) before any spawn/update runs.
 * @param {THREE.Scene} scene
 * @param {RamBoostVisualConfig | null | undefined} config
 */
export function initRamBoostStreaks(scene, config) {
  for (const s of ramBoostStreaks) {
    s.group?.parent?.remove(s.group);
    s.coreMat?.dispose?.();
    s.glowMat?.dispose?.();
  }
  for (const s of ramBoostStreakFreeList) {
    s.group?.parent?.remove(s.group);
    s.coreMat?.dispose?.();
    s.glowMat?.dispose?.();
  }
  sceneRef = scene;
  ramBoostConfig = config ?? null;
  ramBoostStreaks = [];
  ramBoostStreakFreeList = [];
  if (ramBoostConfig) {
    const reserve = Math.min(40, ramBoostConfig.streakMaxActive ?? 150);
    while (ramBoostStreakFreeList.length < reserve) ramBoostStreakFreeList.push(buildStreakEntry());
  }
}

/**
 * Returns the live streak pool array (entries pushed/removed during play).
 * Read by `initEffects` to hand back to the game boot.
 * @returns {RamBoostStreakEntry[]}
 */
export function getRamBoostStreaks() {
  return ramBoostStreaks;
}

/**
 * Pushes cart color toward anime-neon saturation/brightness.
 * @param {number} hex
 * @param {RamBoostVisualConfig} rb
 * @returns {THREE.Color}
 */
function getAnimeStreakColor(hex, rb) {
  const satMul = rb.streakSaturationMul ?? 1.5;
  const brightMul = rb.streakBrightnessMul ?? 1.3;
  const safeHex = Number.isFinite(hex) ? (hex >>> 0) : 0xff2bd6;
  ramBoostStreakColorScratch.setHex(safeHex);
  ramBoostStreakColorScratch.getHSL(ramBoostStreakHslScratch);
  // * Cap lightness so neon stays chromatic (high L + additive = white wash).
  ramBoostStreakColorScratch.setHSL(
    ramBoostStreakHslScratch.h,
    Math.min(1, Math.max(0.55, ramBoostStreakHslScratch.s * satMul)),
    Math.min(0.62, Math.max(0.28, ramBoostStreakHslScratch.l * brightMul)),
  );
  return ramBoostStreakColorScratch;
}

// A travelling sawtooth breaks the wake into electric forks. Each crest
// flows down the stroke instead of generating new random points per frame.
/** @param {boolean} isCore */
function createRamBoostStreakMaterial(isCore) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createRamBoostStreakTsl(isCore));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: isCore ? THREE.NormalBlending : THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      uColor: { value: new THREE.Color() },
      uAccent: { value: new THREE.Color() },
      uOpacity: { value: 1 },
      uTravel: { value: 0 },
      uIsCore: { value: isCore ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform vec3 uAccent;
      uniform float uTravel;
      uniform float uIsCore;
      varying vec2 vUv;

      void main() {
        float x = vUv.x * 2.0 - 1.0;
        float t = vUv.y;
        float wave = t * 2.25 - uTravel;
        float zig = abs(fract(wave) - 0.5) * 4.0 - 1.0;
        float fork = smoothstep(0.0, 0.32, t);
        float d = abs(x - fork * (0.46 * zig + 0.17 * sin(9.0 * wave)));
        float width = (1.0 - t) * (0.29 + 0.13 * sin(wave * 6.283)) + 0.035;
        float fade = uOpacity * (1.0 - smoothstep(0.46, 1.0, t));
        vec3 edge = mix(uColor, uAccent, smoothstep(0.18, 0.54, t));
        if (uIsCore < 0.5) {
          gl_FragColor = vec4(edge, fade * (1.0 - smoothstep(0.0, width + 0.52, d)));
          return;
        }
        float body = 1.0 - smoothstep(width * 0.64, width, d);
        float hot = 1.0 - smoothstep(0.0, width * 0.48, d);
        gl_FragColor = vec4(edge * (0.82 + body) + vec3(0.96) * hot,
          fade * (1.0 - smoothstep(width, width + 0.05, d)));
      }
    `,
  });
  mat.toneMapped = false;
  return mat;
}

/**
 * Builds a fresh (inactive) streak pool entry — shared unit geometries, own materials.
 * @returns {RamBoostStreakEntry}
 */
function buildStreakEntry() {
  const coreMat = createRamBoostStreakMaterial(true);
  const glowMat = createRamBoostStreakMaterial(false);
  const coreMesh = new THREE.Mesh(strip, coreMat);
  const glowMesh = new THREE.Mesh(strip, glowMat);
  const group = new THREE.Group();
  group.add(glowMesh);
  group.add(coreMesh);
  return {
    group,
    coreMesh,
    glowMesh,
    coreMat,
    glowMat,
    birthMs: 0,
    durationMs: 0,
    cart: null,
    baseRadius: 0,
    length: 0,
    side: 0,
    fan: false,
    fadingAt: null,
    lastPoseMs: 0,
  };
}

/** @type {THREE.Group | null} */
let _ramStreakWarmupGroup = null;

/**
 * Parks one invisible ram-boost streak (core + glow) in the scene so its custom
 * ShaderMaterial program compiles during play-entry warm-up (renderer.compile()
 * traverses invisible objects) instead of synchronously on the FIRST boost mid-round.
 *
 * @param {THREE.Scene} scene
 */
export function installRamStreakProgramWarmup(scene) {
  if (!scene) return;
  prepareBoostRush(scene);
  if (_ramStreakWarmupGroup) {
    if (_ramStreakWarmupGroup.parent !== scene) scene.add(_ramStreakWarmupGroup);
    return;
  }
  const group = new THREE.Group();
  group.name = "ramStreakProgramWarmup";
  group.visible = false;
  group.position.set(0, -500, 0);
  group.add(new THREE.Mesh(strip, createRamBoostStreakMaterial(true)));
  group.add(new THREE.Mesh(strip, createRamBoostStreakMaterial(false)));
  _ramStreakWarmupGroup = group;
  scene.add(group);
}

/**
 * WebGPU also binds resources per mesh and camera. Warm the actual pool
 * during the hidden Night Shift render, then detach it before play.
 * @param {THREE.Scene} scene
 */
export function prepareReflectedStreaks(scene) {
  const group = _ramStreakWarmupGroup;
  if (!group || group.parent !== scene || sceneRef !== scene || !ramBoostConfig?.enabled) return;
  // Cover simultaneous opening boosts without changing the live streak cap.
  const count = Math.min(40, ramBoostConfig.streakMaxActive ?? 150);
  if (ramBoostStreaks.length || count <= 0) return;
  while (ramBoostStreakFreeList.length < count) ramBoostStreakFreeList.push(buildStreakEntry());
  const entries = ramBoostStreakFreeList.slice(-count);
  for (const entry of entries) group.add(entry.group);
  return () => {
    for (const entry of entries) group.remove(entry.group);
  };
}

const isTransient = s => s.fan || s.fadingAt != null;

function acquireStreakEntry(maxActive) {
  if (ramBoostStreaks.length < maxActive) {
    const entry = ramBoostStreakFreeList.pop() ?? buildStreakEntry();
    sceneRef.add(entry.group);
    return entry;
  }
  // Retire a short launch mark first so simultaneous boosts keep both rails.
  const index = ramBoostStreaks.findIndex(isTransient);
  return ramBoostStreaks.splice(Math.max(0, index), 1)[0];
}

function canShowTrail(cart) {
  return cart?.mesh?.visible && !cart.isShattering && !cart.respawnAtMs && !cart.isSuddenDeathSpectator;
}

function startStrip(cart, now, side, fan, charged) {
  const rb = ramBoostConfig;
  const s = acquireStreakEntry(rb.streakMaxActive ?? 80);
  s.cart = cart;
  s.side = side;
  s.fan = fan;
  s.fadingAt = null;
  s.birthMs = s.lastPoseMs = now;
  s.durationMs = Math.max(1, rb.streakDurationSec * 1000);
  const color = getAnimeStreakColor(cart.cartColor, rb);
  const core = s.coreMat.uniforms;
  core.uColor.value.copy(color);
  if (charged) core.uAccent.value.setHex(rb.streakChargedGoldHex ?? 0xffb020);
  else core.uAccent.value.setHex(0x20edff);
  if (fan && charged && Math.abs(side) < 2) core.uColor.value.copy(core.uAccent.value);
  s.glowMat.uniforms.uColor.value.copy(core.uColor.value);
  s.glowMat.uniforms.uAccent.value.copy(core.uAccent.value);
  const power = cart.boostPoweredExit ? 1.15 : cart.boostChargeMultiplier || 0.3;
  s.baseRadius = (rb.streakRadiusMeters ?? 0.32) * (fan ? 0.18 : 0.76 + 0.24 * power);
  s.length = rb.streakLengthMeters * (fan ? 0.48 - 0.06 * Math.abs(side) : 0.62 + 0.38 * power);
  ramBoostStreaks.push(s);
  poseStrip(s, now);
}

const fanOrder = [0, -1, 1, -2, 2];

export function spawnRamBoostIgnitionBurst(cart, nowMs, chargeMul, powered) {
  if (!sceneRef || !ramBoostConfig?.enabled || !canShowTrail(cart) || reducedMotion?.matches) return;
  const charged = powered || chargeMul >= 0.85;
  for (let i = 0; i < (charged ? 5 : 3); i++) {
    startStrip(cart, nowMs, fanOrder[i], true, charged);
  }
}

// Keep a single pair on the visible cart, including during guest interpolation.
// Only the release fan and the short fade after boost need separate lifetimes.
export function tickRamBoostStreakSpawners(allCarts, nowMs, dtSec) {
  if (!sceneRef || !ramBoostConfig?.enabled || dtSec <= 0) return;
  for (const cart of allCarts) {
    if (!canShowTrail(cart) || !(cart.ramBoostActiveUntilMs > nowMs)) continue;
    let left = false, right = false;
    for (const s of ramBoostStreaks) {
      if (s.cart !== cart || s.fan || s.fadingAt != null) continue;
      if (s.side < 0) left = true;
      else right = true;
    }
    const charged = cart.nitroStreakCharged || cart.boostPoweredExit;
    if (!left) startStrip(cart, nowMs, -1, false, charged);
    if (!right) startStrip(cart, nowMs, 1, false, charged);
  }
}

const { smoothstep } = THREE.MathUtils;
const target = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const fadeMs = 175;

function poseStrip(s, now) {
  const rb = ramBoostConfig;
  const mesh = s.cart.mesh;
  const age = Math.max(0, now - s.birthMs);
  const quiet = reducedMotion?.matches;
  const progress = Math.min(1, age / s.durationMs);
  const rise = smoothstep(age, 0, s.fan ? 95 : 155);
  const fade = s.fan ? smoothstep(progress, 0.32, 1)
    : s.fadingAt == null ? 0 : smoothstep(now - s.fadingAt, 0, fadeMs);
  const width = s.baseRadius * (quiet ? 0.65 : 1) * (1 - 0.6 * fade);
  const travel = quiet ? 0 : age * 0.0028 + (s.side < 0 ? 0.38 : 0);
  const flutter = quiet || s.fan ? 1 : 1 + 0.10 * Math.sin(travel * 6.28);
  const length = s.length * flutter * (0.15 + 0.85 * rise) * (quiet ? 0.62 : 1) * (1 - 0.65 * fade);
  const offset = s.fan ? 0.21 : CONFIG.cart.size.x * 0.48;
  const back = CONFIG.cart.size.z * 0.5 + (rb.streakRearClearanceM ?? 0.04);
  const g = s.group;
  g.position.set(s.side * offset, (rb.streakHeightM ?? 0.22) - CONFIG.cart.visualOffset,
    back + (s.fan ? progress * 2.5 : 0)).applyQuaternion(mesh.quaternion).add(mesh.position);
  // Keep the root on the wheel. Let the tip swing behind a steering change,
  // but follow a sudden reset or a flip immediately.
  target.setFromAxisAngle(up, s.side * (s.fan ? 0.42 : 0.265)).premultiply(mesh.quaternion);
  const dt = Math.max(0, now - s.lastPoseMs) * 0.001;
  s.lastPoseMs = now;
  if (!age || quiet || s.fan || Math.abs(g.quaternion.dot(target)) < 0.94) g.quaternion.copy(target);
  else g.quaternion.slerp(target, 1 - Math.exp(-15 * dt));
  g.scale.set(s.side < 0 ? -width : width, width, length);
  const alpha = (1 - fade) * smoothstep(age, 0, 55);
  const core = s.coreMat.uniforms;
  core.uTravel.value = s.glowMat.uniforms.uTravel.value = travel;
  core.uOpacity.value = alpha * (rb.streakCoreOpacity ?? 0.97);
  s.glowMat.uniforms.uOpacity.value = alpha * (rb.streakGlowOpacity ?? 0.44);
}

export function updateRamBoostStreaks(nowMs, running = true) {
  if (!sceneRef) return;
  for (let i = ramBoostStreaks.length - 1; i >= 0; i--) {
    const s = ramBoostStreaks[i];
    const c = s.cart;
    if (!running || !(c?.ramBoostActiveUntilMs > nowMs)) s.fadingAt ??= nowMs;
    const done = s.fan ? nowMs - s.birthMs >= s.durationMs
      : s.fadingAt != null && nowMs - s.fadingAt >= fadeMs;
    if (done || !canShowTrail(c)) {
      sceneRef.remove(s.group);
      s.cart = null;
      ramBoostStreaks.splice(i, 1);
      ramBoostStreakFreeList.push(s);
    } else {
      poseStrip(s, nowMs);
    }
  }
}
