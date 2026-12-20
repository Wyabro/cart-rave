// Rear speed-line particles. One pooled mesh per boosting cart on both renderers.
import * as THREE from "three";
import { CONFIG } from "../config.js";

const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const { smoothstep } = THREE.MathUtils;
const paper = new THREE.Color(0xfff9ed).multiplyScalar(1.6);
const ink = new THREE.Color(0x100b21);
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

// Cross-section of the fan. Uneven gaps group hairlines around bold strokes.
// Each row specifies lateral slope, width in millimetres, length, ink and dash count.
const NEON = 0, ACCENT = 1, WHITE = 2;
const lanes = [
  [-1, 16, .62, WHITE], [-.95, 9, .41, NEON], [-.85, 47, .58, NEON],
  [-.75, 30, .059, ACCENT, 6], [-.64, 12, .79, WHITE], [-.58, 23, .65, NEON],
  [-.49, 62, .68, WHITE], [-.40, 14, .72, ACCENT], [-.32, 10, .48, NEON],
  [-.24, 35, .077, WHITE, 5], [-.14, 46, .54, NEON], [-.06, 13, .73, WHITE],
  [.01, 20, .64, ACCENT], [.09, 55, .70, NEON], [.16, 9, .58, WHITE],
  [.23, 14, .45, WHITE], [.32, 26, .047, NEON, 7], [.43, 47, .60, ACCENT],
  [.51, 14, .70, WHITE], [.58, 22, .51, NEON], [.69, 58, .64, WHITE],
  [.80, 11, .5, NEON], [.85, 22, .056, ACCENT, 5], [.96, 28, .73, NEON], [1, 9, .52, WHITE],
].map(([slope, width, length, tint, pieces = 1], i) => ({
  slope, width: width * .001, length, tint, pieces,
  phase: (i * .618034) % 1, speed: .75 + (i * 7 % 13) * .031,
  lift: (i * 5 % 9) * .008,
  distance: .71 + (i * 11 % 17) * .018,
}));
// Stagger long particles so one can leave while the next enters.
// Keep both edges on Low, even when the particle budget is smaller.
const capacity = lanes.reduce((total, lane) => total + lane.pieces + 1, 0);
const sparse = lanes.filter((_, i) => [0, 2, 3, 5, 6, 10, 12, 13, 17, 18, 20, 21, 22, 24].includes(i));
const still = lanes.filter((_, i) => i % 3 === 0);
// Each particle has an ink outline and a narrower coloured face.
const indices = [];
for (let i = 0; i < capacity * 8; i += 4) indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);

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
    vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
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
  s.neon.setHex(cart.cartColor ?? 0xff2bd6).multiplyScalar(1.85);
  if (powered || cart.nitroStreakCharged || strength >= .85) {
    s.accent.setHex(config.streakChargedGoldHex ?? 0xffb020).multiplyScalar(2);
  } else s.accent.copy(s.neon).lerp(paper, .55);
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

// A longer outside edge cuts the ends on a bias. Keep dash gaps intact.
function stroke(s, a, b, lane, width, tint, alpha) {
  const { positions, colors, count } = s;
  const bias = width * .32;
  for (let i = 0; i < 4; i++) {
    const t = i < 2 ? a : b;
    const side = i % 2 ? 1 : -1;
    const w = width * (.36 + t * .57);
    const x = lane.slope * (.24 + t * s.spread);
    positions.setXYZ(count + i, x + side * w, t * lane.lift + side * w * .07, t * s.reach + side * bias);
    colors.setXYZW(count + i, tint.r, tint.g, tint.b, alpha);
  }
  s.count += 4;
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
    const tint = lane.tint === NEON ? s.neon : lane.tint === ACCENT ? s.accent : paper;
    const phase = lane.phase + lane.speed * time;
    const head = (phase - Math.floor(phase)) / lane.pieces;
    for (let j = 0; j <= lane.pieces; j++) {
      const end = head + j / lane.pieces;
      const a = Math.max(exit, end - lane.length);
      const b = Math.min(opening * lane.distance, end);
      if (b - a < .008) continue;
      const alpha = 1 - smoothstep(a, lane.distance - .18, lane.distance);
      stroke(s, a, b, lane, lane.width + .025, ink, alpha);
      stroke(s, a, b, lane, lane.width, tint, alpha);
      if (s.count >= limit * 8) break;
    }
    if (s.count >= limit * 8) break;
  }
  s.mesh.geometry.setDrawRange(0, s.count / 4 * 6);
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
