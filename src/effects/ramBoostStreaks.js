/**
 * ramBoostStreaks.js — Pooled wheel ribbons and release marks.
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). Owns its own `sceneRef`
 * (captured at `initRamBoostStreaks`), independent of the ambient-particles
 * module's copy.
 */

import * as THREE from "three";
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

// Local +Z points back from the wheels. A shallow upsweep and a clipped,
// narrowing end make each ribbon readable from the side and from chase.
const strip = new THREE.BufferGeometry();
const points = [], coords = [], indices = [];
for (let i = 0; i <= 16; i++) {
  const z = i / 16;
  const width = (0.68 + 0.32 * THREE.MathUtils.smoothstep(z, 0, 0.14)) * (1 - 0.86 * z ** 3);
  const lift = 0.36 * z * z;
  const n = points.length / 3;
  if (n) indices.push(n - 2, n - 1, n, n, n - 1, n + 1);
  points.push(-width, lift, z, width, lift, z);
  coords.push(0, z, 1, z);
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

// One ink-edged ribbon and a soft additive halo. The angled marks run
// toward the tail like the slashes on the HUD. Mirror in cartRaveTsl.js.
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
        float d = abs(x);
        float t = vUv.y;
        float fade = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.58, 1.0, t + x * 0.09));
        if (uIsCore < 0.5) {
          gl_FragColor = vec4(uColor, uOpacity * fade * (1.0 - smoothstep(0.0, 1.0, d)));
          return;
        }
        float phase = abs(fract(t * 3.0 - x * 0.32 - uTravel) - 0.5);
        float dash = 1.0 - smoothstep(0.16, 0.21, phase);
        float edge = 1.0 - smoothstep(0.34, 0.41, d);
        float ink = 1.0 - smoothstep(0.41, 0.49, d);
        float stripe = 1.0 - smoothstep(0.055, 0.12, abs(x + 0.23));
        float ticks = (1.0 - smoothstep(0.09, 0.16, abs(x - 0.72))) * dash;
        vec3 col = mix(vec3(0.032, 0.006, 0.058), uColor * (1.1 + 0.42 * dash), edge);
        col = mix(col, uAccent * 1.6, max(stripe, ticks));
        gl_FragColor = vec4(col, uOpacity * fade * max(ink, ticks));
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
  else core.uAccent.value.copy(color).lerp(white, 0.62);
  if (fan && charged && Math.abs(side) < 2) core.uColor.value.copy(core.uAccent.value);
  s.glowMat.uniforms.uColor.value.copy(core.uColor.value);
  const power = cart.boostPoweredExit ? 1.15 : cart.boostChargeMultiplier || 0.3;
  s.baseRadius = (rb.streakRadiusMeters ?? 0.32) * (fan ? 0.42 : 0.76 + 0.24 * power);
  s.length = rb.streakLengthMeters * (fan ? 0.91 - 0.12 * Math.abs(side) : 0.62 + 0.38 * power);
  ramBoostStreaks.push(s);
  poseStrip(s, now);
}

const white = new THREE.Color(1, 1, 1);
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
  const length = s.length * (0.15 + 0.85 * rise) * (quiet ? 0.62 : 1) * (1 - 0.65 * fade);
  const offset = s.fan ? 0.21 : CONFIG.cart.size.x * 0.48;
  const back = CONFIG.cart.size.z * 0.5 + (rb.streakRearClearanceM ?? 0.04);
  const g = s.group;
  g.position.set(s.side * offset, (rb.streakHeightM ?? 0.22) - CONFIG.cart.visualOffset,
    back + (s.fan ? progress * 1.85 : 0)).applyQuaternion(mesh.quaternion).add(mesh.position);
  // Keep the root on the wheel. Let the tip swing behind a steering change,
  // but follow a sudden reset or a flip immediately.
  target.setFromAxisAngle(up, s.side * (s.fan ? 0.30 : 0.135)).premultiply(mesh.quaternion);
  const dt = Math.max(0, now - s.lastPoseMs) * 0.001;
  s.lastPoseMs = now;
  if (!age || quiet || s.fan || Math.abs(g.quaternion.dot(target)) < 0.94) g.quaternion.copy(target);
  else g.quaternion.slerp(target, 1 - Math.exp(-15 * dt));
  g.scale.set(s.side < 0 ? -width : width, width, length);
  const alpha = (1 - fade) * smoothstep(age, 0, 55);
  const core = s.coreMat.uniforms;
  core.uTravel.value = quiet ? 0 : age * 0.004;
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
