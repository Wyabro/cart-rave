import * as THREE from "three";
import { settingsStore } from "../stores/settingsStore.js";
import { isLowQualityMode } from "../utils/qualityMode.js";
import { playImpactAccent } from "../sfxSynth.js";
import { playRamSurge } from "../audioManager.js";
import { clearRamRise } from "./ramApproach.js";
import { createKoCues, ramCue } from "./impactCues.js";
import { createImpactTrails } from "./impactTrails.js";
import { createFinalReceipt } from "./finalReceipt.js";

const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const mutedMotion = () => reduced?.matches || settingsStore.getState().impactFlashesEnabled === false;
const finite = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const kos = createKoCues();
const projection = new THREE.Vector3();
const approach = new THREE.Vector3();
const direction = new THREE.Vector3();
let approachTime = -Infinity;
// The last two slots belong to KOs. Ambient pileups cannot evict a confirmation.
const shots = Array.from({ length: 6 }, () => ({
  origin: new THREE.Vector3(), right: new THREE.Vector3(), back: new THREE.Vector3(),
  kind: "", onSurge: null, ko: false, neon: false, strength: 0, start: 0, seed: 0, attacker: -1,
}));
let trails, receipt, receiptStart = null;
let ramIndex = 0, koIndex = 0, serial = 0, lastRamAudio = -Infinity;
let lastPhase = "";

function attach(scene) {
  trails ??= createImpactTrails();
  if (trails.mesh.parent !== scene) scene.add(trails.mesh);
  receipt ??= createFinalReceipt();
  if (receipt && receipt.mesh.parent !== scene) scene.add(receipt.mesh);
}

// Use the existing offscreen warmup draw on both renderers.
export function prepareCinematicImpacts(scene) {
  attach(scene);
  trails.mesh.geometry.setDrawRange(0, 3);
  trails.mesh.visible = true;
  if (receipt) {
    receipt.mesh.position.set(0, -500, 0);
    receipt.mesh.visible = true;
  }
  return () => {
    trails.mesh.visible = false;
    if (receipt) receipt.mesh.visible = false;
  };
}

export function clearCinematicImpacts() {
  for (const shot of shots) shot.kind = "";
  kos.reset();
  approachTime = -Infinity;
  lastRamAudio = -Infinity;
  clearRamRise();
  receiptStart = null;
  if (receipt) receipt.mesh.visible = false;
  if (trails) trails.mesh.visible = false;
}

export function disposeCinematicImpacts() {
  clearCinematicImpacts();
  for (const item of [trails, receipt]) {
    if (!item) continue;
    item.mesh.removeFromParent();
    item.mesh.geometry.dispose();
    item.mesh.material.map?.dispose();
    item.mesh.material.dispose();
  }
  trails = receipt = null;
}

function onScreen(camera, p) {
  if (!camera?.matrixWorldInverse || !finite(p)) return false;
  projection.copy(p).project(camera);
  return Math.abs(projection.x) < .96 && Math.abs(projection.y) < .96 && Math.abs(projection.z) < 1;
}

function startBurst(kind, ko, position, strength, now, attacker = -1) {
  if (!finite(position)) return;
  const shot = shots[ko ? 4 + koIndex++ % 2 : ramIndex++ % 4];
  shot.kind = kind;
  shot.attacker = attacker;
  shot.ko = ko;
  shot.neon = kind === "nitro" || kind === "chain";
  shot.start = now;
  shot.strength = strength;
  shot.origin.copy(position);
  shot.origin.y += ko ? .23 : .48;
  shot.seed = ++serial * 7161;
  shot.right.set(0, 0, 0);
  return shot;
}

// In a pileup the guest may see only a weak follow-up contact after the
// carts stop. Keep the last fast approach from the existing render sample.
export function rememberGuestApproach(position, velocity, now) {
  if (velocity.x ** 2 + velocity.z ** 2 < 16 ** 2) return;
  approach.copy(position);
  direction.set(velocity.x, 0, velocity.z).normalize();
  approachTime = now;
}

function fastApproach(position, now) {
  if (now - approachTime > 250 || approach.distanceToSquared(position) > 3.8 ** 2) return false;
  const x = position.x - approach.x, z = position.z - approach.z;
  return x * direction.x + z * direction.z > 0 && Math.abs(x * direction.z - z * direction.x) < 1.6;
}

// This is the same midpoint for a local hit and the host collision replay.
// The existing presentation layer already merges predicted and echoed rams.
export function showRamImpact(position, intensity, boosted, now = performance.now(), onSurge = null) {
  if (!finite(position)) return;
  // Preserve a light spray after prediction slows a cart. Approach speed
  // alone cannot qualify a graze for a heavy or Nitro cue.
  if (intensity >= .1 && intensity < .25 && fastApproach(position, now)) intensity = .25;
  const kind = ramCue(intensity, boosted);
  if (!kind) return;
  // Several prediction steps can report one contact while the carts overlap.
  for (let i = 0; i < 4; i++) {
    const other = shots[i];
    if (other.kind === kind && now - other.start < 80 && other.origin.distanceToSquared(position) < 1.4 ** 2) return;
  }
  const strength = kind === "light" ? intensity * .55 : Math.min(1, intensity / (boosted ? 1.26 : 1));
  const shot = startBurst(kind, false, position, strength, now);
  if (shot) shot.onSurge = onSurge;
}

/** @param {{early?: boolean, sudden?: boolean, final?: boolean, strength?: number}} [options] */
export function showKoImpact(camera, carts, attacker, victim, options = {}, now = performance.now()) {
  const kind = kos.receive(attacker, victim, now, options);
  if (!kind) return;
  if (kind === "receipt") {
    receiptStart = now;
    playImpactAccent(kind, 1);
    return;
  }
  const target = carts?.[victim]?.mesh?.position;
  const scorer = carts?.[attacker]?.mesh?.position;
  // The second victim may be behind the camera. Continue the arc from the
  // previous burst if visible, otherwise mark the credited cart.
  let position = target;
  if (!onScreen(camera, target)) {
    const previous = shots[4 + (koIndex + 1) % 2];
    position = kind === "chain" && previous.attacker === attacker && previous.kind && onScreen(camera, previous.origin)
      ? previous.origin : scorer;
  }
  const strength = options.strength ?? 1;
  if (options.early || onScreen(camera, position)) playImpactAccent(kind, strength);
  startBurst(kind, true, position, strength, now, attacker);
}

export function updateCinematicImpacts(scene, camera, now, phase) {
  if (phase !== "running" && phase !== "podium") {
    if (phase !== lastPhase) clearCinematicImpacts();
    lastPhase = phase;
    return;
  }
  lastPhase = phase;
  if (!camera || !scene) return;
  if (!trails || trails.mesh.parent !== scene) attach(scene);
  const still = mutedMotion();
  const low = isLowQualityMode();
  for (const shot of shots) {
    if (!shot.kind) continue;
    const age = Math.max(0, (now - shot.start) / 1000);
    if (age > (shot.ko ? .94 : .72)) {
      shot.kind = "";
      continue;
    }
    if (shot.right.lengthSq() === 0) {
      // Lock the fan to the view at contact, not to subsequent camera movement.
      shot.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      shot.right.y = 0;
      if (shot.right.lengthSq() < .0001) shot.right.set(1, 0, 0);
      shot.right.normalize();
      shot.back.set(-shot.right.z, 0, shot.right.x);
      if (!shot.ko && now - lastRamAudio > 75 && shot.origin.distanceToSquared(camera.position) < 26 ** 2) {
        if (playRamSurge(shot.kind, shot.strength)) shot.onSurge?.();
        else playImpactAccent(shot.kind, shot.strength);
        lastRamAudio = now;
      }
      shot.onSurge = null;
    }
    if (still) shot.kind = "";
    else if (shot.origin.distanceToSquared(camera.position) < 58 ** 2) trails.draw(camera, shot, age, low);
  }
  if (receiptStart != null && receipt) {
    const age = Math.max(0, (now - receiptStart) / 1000);
    receipt.update(camera, age, still);
    if (!receipt.mesh.visible) receiptStart = null;
    else if (!still) trails.glints(camera, receipt.mesh, age, low);
  }
  trails.flush();
}
