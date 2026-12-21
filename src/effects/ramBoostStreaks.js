// Rear speed-line particles. One pooled mesh per boosting cart on both renderers.
import * as THREE from "three";
import { CONFIG } from "../config.js";

const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const { smoothstep } = THREE.MathUtils;
const glint = new THREE.Color(0xfff5eb).multiplyScalar(1.35);
const maxCarts = 8;

/** @typedef {{
 *   enabled: boolean,
 *   streakDurationSec: number,
 *   streakLengthMeters: number,
 *   streakRadiusMeters?: number,
 *   streakMaxActive?: number,
 *   streakRearClearanceM?: number,
 *   streakHeightM?: number,
 *   streakChargedGoldHex?: number,
 * }} RamBoostVisualConfig */

// Lateral slope, width in mm, length, tint and dash count. Leave gaps
// between the tapered neon trails for the short, square-ended particles.
const NEON = 0, ACCENT = 1, WHITE = 2;
const lanes = [
  [-1, 19, .66, NEON], [-.88, 28, .067, ACCENT, 4], [-.73, 45, .59, NEON],
  [-.62, 10, .43, WHITE], [-.45, 32, .52, ACCENT], [-.32, 19, .053, NEON, 5],
  [-.18, 49, .73, NEON], [.02, 12, .45, WHITE], [.17, 36, .63, ACCENT],
  [.32, 16, .46, NEON], [.47, 25, .065, WHITE, 4], [.60, 47, .59, NEON],
  [.72, 11, .49, WHITE], [.84, 23, .62, ACCENT], [1, 19, .68, NEON],
].map(([slope, width, length, tint, pieces = 1], i) => ({
  slope, width: width * .001, length, tint, pieces,
  phase: (i * .618034) % 1, speed: .75 + (i * 7 % 13) * .031,
  lift: (i * 5 % 9) * .008,
  distance: .76 + (i * 11 % 17) * .015,
}));
const capacity = lanes.reduce((total, lane) => total + lane.pieces + 1, 0);
const sparse = lanes.filter((_, i) => ![3, 5, 9, 12].includes(i));
const still = lanes.filter((_, i) => i % 2 === 0);
// The first four vertices define the outer edges. Join each edge to the
// bright core with a fading strip. All three strips use the same draw call.
const indices = [];
for (let i = 0; i < capacity * 8; i += 8) {
  indices.push(i, i + 4, i + 2, i + 2, i + 4, i + 6,
    i + 4, i + 5, i + 6, i + 6, i + 5, i + 7,
    i + 5, i + 1, i + 7, i + 7, i + 1, i + 3);
}

/** @typedef {ReturnType<typeof buildEmitter>} RamBoostStreakEntry */
/** @type {RamBoostStreakEntry[]} */
const live = [];
/** @type {RamBoostStreakEntry[]} */
const free = [];
/** @type {RamBoostVisualConfig | null} */
let config;
let sceneRef, warmup;

function buildEmitter() {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(capacity * 8 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(capacity * 8 * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setIndex(indices);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
    side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // The vertices move every frame. Bound the whole plume, including powered turns.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 2), 4);
  const group = new THREE.Group();
  group.name = "rearSpeedLines";
  group.add(mesh);
  return {
    group, mesh, material, positions, colors, neon: new THREE.Color(), accent: new THREE.Color(),
    cart: null, birth: 0, last: 0, stop: null, strength: 0, reach: 0, spread: 0, count: 0,
  };
}

export function initRamBoostStreaks(scene, rb) {
  for (const s of [...live, ...free]) {
    s.group.removeFromParent();
    s.mesh.geometry.dispose();
    s.material.dispose();
  }
  live.length = free.length = 0;
  sceneRef = scene;
  config = rb;
  if (rb?.enabled) {
    const count = Math.min(maxCarts, rb.streakMaxActive ?? maxCarts);
    for (let i = 0; i < count; i++) free.push(buildEmitter());
  }
}

export function getRamBoostStreaks() {
  return live;
}

// Compile the vertex-colour material during the hidden level render. Night
// Shift also warms each real mesh for its reflected WebGPU pass.
export function installRamStreakProgramWarmup(scene) {
  if (!scene) return;
  if (!warmup) {
    warmup = new THREE.Group();
    warmup.name = "ramStreakProgramWarmup";
    warmup.visible = false;
    warmup.position.y = -500;
    warmup.add(buildEmitter().mesh);
  }
  if (warmup.parent !== scene) scene.add(warmup);
}

export function prepareReflectedStreaks(scene) {
  if (!warmup || warmup.parent !== scene || sceneRef !== scene || live.length || !free.length) return;
  const entries = free.slice();
  for (const s of entries) warmup.add(s.group);
  return () => {
    for (const s of entries) warmup.remove(s.group);
  };
}

function visible(cart) {
  return cart?.mesh?.visible && !cart.isShattering && !cart.respawnAtMs && !cart.isSuddenDeathSpectator;
}

function start(cart, now, strength, powered) {
  if (!config?.enabled || !sceneRef || !visible(cart)) return;
  for (const s of live) if (s.cart === cart && s.stop == null) return;
  if (live.length >= Math.min(maxCarts, config.streakMaxActive ?? maxCarts)) {
    const old = live.findIndex(s => s.stop != null);
    if (old < 0) return;
    free.push(live.splice(old, 1)[0]);
  }
  const s = free.pop() ?? buildEmitter();
  s.cart = cart;
  s.birth = s.last = now;
  s.stop = null;
  s.strength = powered ? 1.15 : strength;
  s.neon.setHex(cart.cartColor ?? 0xff2bd6).multiplyScalar(2.15);
  if (powered || cart.nitroStreakCharged || strength >= .85) {
    s.accent.setHex(config.streakChargedGoldHex ?? 0xffb020).multiplyScalar(1.9);
  } else s.accent.copy(s.neon).lerp(glint, .17);
  s.group.quaternion.copy(cart.mesh.quaternion);
  sceneRef.add(s.group);
  live.push(s);
  draw(s, now);
}

export function spawnRamBoostIgnitionBurst(cart, nowMs, chargeMul, powered) {
  start(cart, nowMs, chargeMul, powered);
}

export function tickRamBoostStreakSpawners(allCarts, nowMs, dtSec) {
  if (!config?.enabled || dtSec <= 0) return;
  for (const cart of allCarts) {
    if (cart?.ramBoostActiveUntilMs > nowMs) {
      start(cart, nowMs, cart.boostChargeMultiplier || .3, cart.boostPoweredExit);
    }
  }
}

// Use the uncut particle length for the taper as it travels past the bumper.
// Dashes keep their square caps and a much tighter halo.
function stroke(s, a, b, end, lane, tint, alpha) {
  const { positions, colors, count } = s;
  const dash = lane.pieces > 1;
  for (let i = 0; i < 8; i++) {
    const t = i % 4 < 2 ? a : b;
    const side = i % 2 ? 1 : -1;
    const core = i >= 4;
    const taper = (end - t) / lane.length;
    const w = lane.width * (dash ? .78 : .26 + .74 * taper);
    const radius = w * (core ? .58 : dash ? 1.35 : 2.05);
    const x = lane.slope * (.27 + t * s.spread);
    positions.setXYZ(count + i, x + side * radius, t * lane.lift, t * s.reach);
    const opacity = core ? alpha * (dash ? 1 : .54 + .46 * taper) : 0;
    const light = core && !dash ? .12 * taper : 0;
    colors.setXYZW(count + i, tint.r + light, tint.g + light, tint.b + light, opacity);
  }
  s.count += 8;
}

function draw(s, now) {
  const { group, cart, strength } = s;
  const mesh = cart.mesh;
  const age = Math.max(0, now - s.birth);
  const quiet = reducedMotion?.matches;
  const dt = Math.max(0, now - s.last) * .001;
  s.last = now;
  const back = CONFIG.cart.size.z * .5 + (config.streakRearClearanceM ?? .04);
  group.position.set(0, (config.streakHeightM ?? .22) - CONFIG.cart.visualOffset, back)
    .applyQuaternion(mesh.quaternion).add(mesh.position);
  // Trail the rendered heading through a turn, including guest interpolation.
  if (quiet || Math.abs(group.quaternion.dot(mesh.quaternion)) < .94) group.quaternion.copy(mesh.quaternion);
  else group.quaternion.slerp(mesh.quaternion, 1 - Math.exp(-18 * dt));

  const opening = smoothstep(age, 0, 145);
  const burst = quiet ? 0 : 1 - smoothstep(age, 130, 355);
  const exit = s.stop == null ? 0 : smoothstep(now - s.stop, 0, 175);
  const power = quiet ? .58 : .68 + .32 * strength + .07 * burst;
  s.reach = config.streakLengthMeters * power;
  s.spread = (config.streakRadiusMeters ?? .95) * power;
  s.material.opacity = smoothstep(age, 0, 65) * (1 - exit);
  s.count = 0;
  const time = quiet ? 0 : age / (config.streakDurationSec * 1000);
  const limit = config.streakMaxActive ?? capacity;
  const pattern = quiet ? still : limit < capacity ? sparse : lanes;
  for (const lane of pattern) {
    const tint = lane.tint === NEON ? s.neon : lane.tint === ACCENT ? s.accent : glint;
    const phase = lane.phase + lane.speed * time;
    const head = (phase - Math.floor(phase)) / lane.pieces;
    for (let j = 0; j <= lane.pieces; j++) {
      const end = head + j / lane.pieces;
      const a = Math.max(exit, end - lane.length);
      const b = Math.min(opening * lane.distance, end);
      if (b - a < .008) continue;
      const alpha = 1 - smoothstep(a, lane.distance - .18, lane.distance);
      stroke(s, a, b, end, lane, tint, alpha);
      if (s.count >= limit * 8) break;
    }
    if (s.count >= limit * 8) break;
  }
  s.mesh.geometry.setDrawRange(0, s.count / 8 * 18);
  s.positions.needsUpdate = s.colors.needsUpdate = true;
}

export function updateRamBoostStreaks(nowMs, running = true) {
  for (let i = live.length - 1; i >= 0; i--) {
    const s = live[i];
    if (!running || !(s.cart?.ramBoostActiveUntilMs > nowMs)) s.stop ??= nowMs;
    if (!visible(s.cart) || (s.stop != null && nowMs - s.stop >= 175)) {
      s.group.removeFromParent();
      s.cart = null;
      live.splice(i, 1);
      free.push(s);
    } else {
      draw(s, nowMs);
    }
  }
}
