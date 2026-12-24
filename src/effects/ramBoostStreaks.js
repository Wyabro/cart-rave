/**
 * ramBoostStreaks.js — Nitro afterimage streak meshes (pooled shader trails).
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). Owns its own `sceneRef`
 * (captured at `initRamBoostStreaks`), independent of the ambient-particles
 * module's copy.
 */

import * as THREE from "three";
import * as Simulation from "../simulation.js";
import { settingsStore } from "../stores/settingsStore.js";
import { CONFIG } from "../config.js";
import { clamp } from "../utils.js";
import { getWebGpuTsl } from "../scene.js";

const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
let emitters = new WeakMap();

/** @typedef {{
 *   enabled: boolean,
 *   streakDurationSec: number,
 *   streakLengthMeters: number,
 *   streakSpawnRatePerSec: number,
 *   streakRadiusMeters?: number,
 *   streakTipRadiusScale?: number,
 *   streakGlowRadiusMul?: number,
 *   streakGlowOpacity?: number,
 *   streakCoreOpacity?: number,
 *   streakSaturationMul?: number,
 *   streakBrightnessMul?: number,
 *   streakSecondaryChance?: number,
 *   streakMaxActive?: number,
 *   streakPulseHz?: number,
 *   streakRearClearanceM?: number,
 *   streakHeightM?: number,
 *   streakChargedIntensityMul?: number,
 *   streakChargedGoldHex?: number,
 *   streakChargedGoldChance?: number,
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
 *   baseCoreOpacity: number,
 *   baseGlowOpacity: number,
 * }} RamBoostStreakEntry */

/** @type {RamBoostStreakEntry[]} */
let ramBoostStreaks = [];

/** * Free-list of built-but-inactive streak entries — reused instead of allocating. */
/** @type {RamBoostStreakEntry[]} */
let ramBoostStreakFreeList = [];

/** @type {RamBoostVisualConfig | null} */
let ramBoostConfig = null;

const ramBoostStreakAlignQuat = new THREE.Quaternion();
const ramBoostCylinderAxisY = new THREE.Vector3(0, 1, 0);
const ramBoostStreakScratchOrigin = new THREE.Vector3();
const ramBoostStreakScratchPos = new THREE.Vector3();
const ramBoostStreakScratchForward = new THREE.Vector3();
const ramBoostStreakScratchRight = new THREE.Vector3();
const ramBoostStreakColorScratch = new THREE.Color();
const ramBoostStreakHslScratch = { h: 0, s: 0, l: 0 };

/** @type {THREE.CylinderGeometry | null} */
let streakCoreUnitGeo = null;

/** @type {THREE.CylinderGeometry | null} */
let streakGlowUnitGeo = null;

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
  emitters = new WeakMap();
  sceneRef = scene;
  ramBoostConfig = config ?? null;
  ramBoostStreaks = [];
  ramBoostStreakFreeList = [];
  if (ramBoostConfig) {
    ensureStreakGeometries(ramBoostConfig);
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
 * Builds shared unit streak geometries (scaled per instance for perf).
 * @param {RamBoostVisualConfig} rb
 */
function ensureStreakGeometries(rb) {
  const tipScale = rb.streakTipRadiusScale ?? 0.12;
  const glowMul = rb.streakGlowRadiusMul ?? 3.6;
  if (!streakCoreUnitGeo) {
    streakCoreUnitGeo = new THREE.CylinderGeometry(tipScale, 1, 1, 8, 1);
  }
  if (!streakGlowUnitGeo) {
    streakGlowUnitGeo = new THREE.CylinderGeometry(tipScale * 1.2, glowMul * 1.15, 1, 8, 1);
  }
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

/**
 * Nitro afterimage streak shader — scrolling energy bands on the unit cylinder shell
 * (Y = length). NOTE: these are *hollow* shells, so every fragment sits on the outer
 * radius — do NOT use length(position.xz) as a soft disk falloff (that zeros the trail).
 * Additive + toneMapped off so bloom still picks them up.
 * @param {boolean} isCore Hot white-leaning core vs soft colored sheath.
 * @returns {THREE.ShaderMaterial}
 */
function createRamBoostStreakMaterial(isCore) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createRamBoostStreakTsl(isCore));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // * Shell is thin; both sides so camera angles don't lose the filament.
    side: THREE.DoubleSide,
    // Additive streaks keep both faces without a separate back-face draw.
    forceSinglePass: true,
    uniforms: {
      uColor: { value: new THREE.Color(1, 1, 1) },
      uOpacity: { value: 1 },
      // * 0 at spawn → 1 at death (age fraction).
      uLife: { value: 0 },
      uTime: { value: 0 },
      uSeed: { value: 0 },
      uIsCore: { value: isCore ? 1 : 0 },
      // * 1 = charge-release energy + gold path; 0 = simple solid cart afterimage (instant/NPC).
      uCharged: { value: 0 },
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
      uniform float uLife;
      uniform float uTime;
      uniform float uSeed;
      uniform float uIsCore;
      uniform float uCharged;
      varying vec2 vUv;

      void main() {
        float along = vUv.y;
        float around = vUv.x;
        float isCore = step(0.5, uIsCore);
        float ends = smoothstep(0.0, 0.1, along) * (1.0 - smoothstep(0.82, 1.0, along));
        float lifeFade = 1.0 - uLife * uLife;

        // --- Instant / NPC: sculpted plasma slipstream in cart neon (NaN-safe) ---
        if (uCharged < 0.5) {
          float tFast = uTime * 14.0 + uSeed;
          float slip = 0.68 + 0.32 * sin(along * 10.0 - tFast + around * 6.28318);
          float tailFade = smoothstep(0.0, 0.22, along) * (1.0 - smoothstep(0.72, 1.0, along));
          float body = tailFade * lifeFade;
          float gain = mix(0.88, 1.08, isCore) * (0.82 + 0.28 * slip);
          vec3 col = uColor * gain;
          float alpha = clamp(uOpacity * body * mix(0.95, 1.18, isCore) * (0.78 + 0.22 * slip), 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
          return;
        }

        // --- Charge-release: scrolling energy on cart/gold color (NaN-safe pow) ---
        float t = uTime * 18.0 + uSeed;
        float band = 0.5 + 0.5 * sin(along * 14.0 - t * 1.35 + uSeed * 0.4);
        band = pow(max(0.0001, clamp(band, 0.0, 1.0)), 1.6);
        float band2 = 0.5 + 0.5 * sin(along * 7.0 - t * 0.7 + around * 6.28318);
        band2 = pow(max(0.0001, clamp(band2, 0.0, 1.0)), 2.2);
        float crackle = 0.5 + 0.5 * sin(along * 55.0 - t * 2.8 + around * 18.0 + uSeed);
        crackle = pow(max(0.0001, clamp(crackle, 0.0, 1.0)), 5.0);

        float body = ends * lifeFade;
        float energy = body * (0.6 + band * 0.7 + band2 * 0.35 + crackle * 0.85);

        vec3 neon = uColor;
        // * Run-6: core gain + bloomBoost trimmed — the >1 radiance stack bloomed the
        // * core to white; the streak should stay the cart's neon.
        float gain = mix(0.95, 1.12, isCore) * (0.75 + band * 0.35 + crackle * 0.45);
        vec3 col = neon * gain;
        col += neon * crackle * mix(0.15, 0.35, isCore);

        float alphaMul = mix(1.05, 1.35, isCore);
        float alpha = clamp(uOpacity * energy * alphaMul, 0.0, 1.0);
        float bloomBoost = mix(1.0, 1.15, isCore);
        gl_FragColor = vec4(col * bloomBoost, alpha);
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
  const coreMesh = new THREE.Mesh(streakCoreUnitGeo, coreMat);
  const glowMesh = new THREE.Mesh(streakGlowUnitGeo, glowMat);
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
    baseCoreOpacity: 0.52,
    baseGlowOpacity: 0.62,
  };
}

/** @type {THREE.Group | null} */
let _ramStreakWarmupGroup = null;

/**
 * Parks one invisible ram-boost streak (core + glow) in the scene so its custom
 * ShaderMaterial program compiles during play-entry warm-up (renderer.compile()
 * traverses invisible objects) instead of synchronously on the FIRST boost mid-round.
 *
 * Streak entries are pool-built lazily on first spawn (buildStreakEntry), so without
 * this the opening boost of a match triggers a program compile — a visible hitch
 * during exactly the first 30s the round is warming up. Mirrors the shatter /
 * hitmarker / water-death anchors. The streak program is a single source keyed on
 * uniforms (uIsCore/uCharged are uniforms, not defines), so one anchor covers every
 * variant. Uses a throwaway geometry so it never pre-seeds the shared unit geos
 * (ensureStreakGeometries) with default dims before the real rb config lands.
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
  const geo = new THREE.CylinderGeometry(0.12, 1, 1, 6, 1);
  group.add(new THREE.Mesh(geo, createRamBoostStreakMaterial(true)));
  group.add(new THREE.Mesh(geo, createRamBoostStreakMaterial(false)));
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

/**
 * Gets a streak entry to (re)activate: reuse a freed entry, lazily build up to
 * `maxActive`, or — once the pool is fully built and active — recycle the
 * oldest active streak (matching the legacy trim-oldest behavior).
 * @param {number} maxActive
 * @returns {RamBoostStreakEntry}
 */
function acquireStreakEntry(maxActive) {
  if (ramBoostStreaks.length >= maxActive) return ramBoostStreaks.shift();
  const freed = ramBoostStreakFreeList.pop();
  if (freed) {
    sceneRef.add(freed.group);
    return freed;
  }
  const built = buildStreakEntry();
  sceneRef.add(built.group);
  return built;
}

function visible(cart) {
  return cart?.mesh?.visible && !cart.isShattering && !cart.respawnAtMs && !cart.isSuddenDeathSpectator;
}

const ignitionFan = [0, -1, 1, -2, 2];

export function spawnRamBoostIgnitionBurst(cart, nowMs, chargeMul, powered) {
  if (!ramBoostConfig?.enabled || !visible(cart) || reducedMotion?.matches
    || settingsStore.getState().impactFlashesEnabled === false) return;
  const count = powered || chargeMul >= .85 ? 5 : chargeMul >= .55 ? 4 : 3;
  const yaw = Simulation.headingYawFromQuat(cart.mesh.quaternion);
  for (let i = 0; i < count; i++) {
    const side = ignitionFan[i];
    spawnStreak(cart, nowMs, cart.mesh.position, yaw + side * .105, side * .14,
      1.2 - Math.abs(side) * .17, count === 5 && i < (powered ? 4 : 3), i);
  }
}

// Each tapered cylinder stays at its point of emission in world space.
function spawnStreak(cart, birthMs, origin, yaw, lateral, lengthMul, gold, index) {
  const rb = ramBoostConfig;
  const maxActive = rb.streakMaxActive ?? 150;
  if (!sceneRef || maxActive <= 0) return;
  Simulation.setForwardRightFromYaw(yaw, ramBoostStreakScratchForward, ramBoostStreakScratchRight);
  const back = ramBoostStreakScratchForward.negate();
  ramBoostStreakAlignQuat.setFromUnitVectors(ramBoostCylinderAxisY, back);

  const quiet = reducedMotion?.matches;
  const charged = gold || cart.nitroStreakCharged === true;
  const charge = charged ? clamp(cart.boostChargeMultiplier || 1, 0, 1) : 0;
  const fade = cart._bleedUntil > birthMs ? Math.min(1, (cart._bleedUntil - birthMs) / 180) : 1;
  const intensity = 1 + ((rb.streakChargedIntensityMul ?? 1.25) - 1) * charge;
  const radius = (rb.streakRadiusMeters ?? .014) * (charged ? 1 + .12 * charge : .82);
  const length = rb.streakLengthMeters * fade * lengthMul * (quiet ? .6 : charged ? 1 : .78);
  const color = gold ? ramBoostStreakColorScratch.setHex(rb.streakChargedGoldHex ?? 0xffb020)
    : getAnimeStreakColor(cart.cartColor, rb);
  const clearance = CONFIG.cart.size.z * .5 + (rb.streakRearClearanceM ?? .1);
  ramBoostStreakScratchPos.copy(origin)
    .addScaledVector(back, clearance + length * .5)
    .addScaledVector(ramBoostStreakScratchRight, lateral);
  ramBoostStreakScratchPos.y += (rb.streakHeightM ?? .4) - CONFIG.cart.visualOffset;

  const entry = acquireStreakEntry(maxActive);
  const seed = index * 2.4;
  const core = entry.coreMat.uniforms;
  const glow = entry.glowMat.uniforms;
  core.uColor.value.copy(color);
  glow.uColor.value.copy(color);
  core.uLife.value = glow.uLife.value = 0;
  core.uTime.value = glow.uTime.value = birthMs * .001;
  core.uSeed.value = seed;
  glow.uSeed.value = seed + 17.3;
  core.uCharged.value = glow.uCharged.value = charged && !quiet ? 1 : 0;
  entry.group.position.copy(ramBoostStreakScratchPos);
  entry.group.quaternion.copy(ramBoostStreakAlignQuat);
  entry.group.scale.set(radius, length, radius);
  entry.birthMs = birthMs;
  entry.durationMs = Math.max(1, rb.streakDurationSec * 1000);
  entry.cart = cart;
  entry.baseRadius = radius;
  entry.length = length;
  entry.baseCoreOpacity = fade * (rb.streakCoreOpacity ?? .52) * (quiet ? .48 : charged ? intensity : .8);
  entry.baseGlowOpacity = fade * (rb.streakGlowOpacity ?? .62) * (quiet ? .28 : charged ? intensity : .7);
  core.uOpacity.value = entry.baseCoreOpacity;
  glow.uOpacity.value = entry.baseGlowOpacity;
  ramBoostStreaks.push(entry);
}

export function tickRamBoostStreakSpawners(allCarts, nowMs, dtSec) {
  const rb = ramBoostConfig;
  if (!rb?.enabled || dtSec <= 0 || !(rb.streakSpawnRatePerSec > 0)) return;
  const quiet = reducedMotion?.matches;
  const interval = 1000 / (rb.streakSpawnRatePerSec * (quiet ? .5 : 1));
  for (const cart of allCarts) {
    if (!visible(cart) || !(cart.ramBoostActiveUntilMs > nowMs || cart._bleedUntil > nowMs)) {
      emitters.delete(cart);
      continue;
    }
    const pos = cart.mesh.position;
    const yaw = Simulation.headingYawFromQuat(cart.mesh.quaternion);
    let prev = emitters.get(cart);
    if (!prev) {
      prev = { pos: new THREE.Vector3(), yaw, time: 0, next: 0, index: 0, until: 0 };
      emitters.set(cart, prev);
    }
    // Do not bridge a respawn, a long pause or a network position correction.
    if (prev.until <= nowMs || nowMs > prev.time + 150 || nowMs < prev.time
      || pos.distanceToSquared(prev.pos) > 36) {
      prev.pos.copy(pos);
      prev.yaw = yaw;
      prev.time = nowMs;
      prev.next = nowMs;
      prev.index = 0;
    }
    // Sample the rendered path at each emission time, even on slow frames.
    const elapsed = nowMs - prev.time;
    const turn = Simulation.wrapAngleRad(yaw - prev.yaw);
    const goldRate = cart.nitroStreakCharged
      ? (rb.streakChargedGoldChance ?? .4) * (.15 + .85 * (cart.boostChargeMultiplier || 1)) : 0;
    while (prev.next <= nowMs) {
      const t = elapsed > 0 ? (prev.next - prev.time) / elapsed : 1;
      const origin = ramBoostStreakScratchOrigin.lerpVectors(prev.pos, pos, t);
      const heading = prev.yaw + turn * t;
      // Distribute colour and side accents over successive emissions so
      // they cannot clump or leave a long gap in a charged trail.
      const i = prev.index++;
      const side = ((i * .618034 + .25) % 1 - .5) * .62;
      const gold = Math.floor((i + 1) * goldRate) > Math.floor(i * goldRate);
      spawnStreak(cart, prev.next, origin, heading, side, .91 + (i * .37) % .2, gold, i);
      if (!quiet && (i * .414214 + .5) % 1 < (rb.streakSecondaryChance ?? .28)) {
        const offset = Math.sign(-side) * (.36 + (i * .17) % .28);
        const accent = !gold && (i * .73205) % 1 < goldRate;
        spawnStreak(cart, prev.next, origin, heading, offset, .71, accent, i + 17);
      }
      prev.next += interval;
    }
    prev.pos.copy(pos);
    prev.yaw = yaw;
    prev.time = nowMs;
    prev.until = cart._bleedUntil > nowMs ? cart._bleedUntil : cart.ramBoostActiveUntilMs;
  }
}

/**
 * Ages out ram-boost streak meshes and updates opacity/pulse.
 * @param {number} nowMs Current time (ms).
 */
export function updateRamBoostStreaks(nowMs, running = true) {
  if (!sceneRef) return;
  const quiet = reducedMotion?.matches;
  const pulseHz = quiet ? 0 : ramBoostConfig?.streakPulseHz ?? 0;
  for (let i = ramBoostStreaks.length - 1; i >= 0; i--) {
    const s = ramBoostStreaks[i];
    const t = Math.max(0, (nowMs - s.birthMs) / s.durationMs);
    if (t >= 1 || !running || !visible(s.cart)) {
      sceneRef.remove(s.group);
      s.cart = null;
      ramBoostStreaks.splice(i, 1);
      ramBoostStreakFreeList.push(s);
      continue;
    }

    // Each filament shimmers out of phase. The shader also fades its tips.
    const fade = 1 - THREE.MathUtils.smoothstep(t, .22, 1);
    // Extend from the original emission point. Scaling about the centre
    // alone would push the front of the streak back under the bumper.
    const grow = THREE.MathUtils.smoothstep(nowMs - s.birthMs, 0, 28);
    const length = s.length * (quiet ? 1 : .45 + .55 * grow + .18 * t);
    const axis = ramBoostStreakScratchForward.copy(ramBoostCylinderAxisY).applyQuaternion(s.group.quaternion);
    s.group.position.addScaledVector(axis, (length - s.group.scale.y) * .5);
    s.group.scale.y = length;
    const timeSec = quiet ? 0 : nowMs * .001;
    const pulse = pulseHz > 0
      ? 1 + .08 * Math.sin(timeSec * 2 * Math.PI * pulseHz + s.coreMat.uniforms.uSeed.value) : 1;
    s.coreMat.uniforms.uLife.value = t;
    s.coreMat.uniforms.uTime.value = timeSec;
    s.coreMat.uniforms.uOpacity.value = fade * s.baseCoreOpacity * pulse;
    s.glowMat.uniforms.uLife.value = t;
    s.glowMat.uniforms.uTime.value = timeSec;
    s.glowMat.uniforms.uOpacity.value = fade * s.baseGlowOpacity * pulse;
  }
}
