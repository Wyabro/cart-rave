import { getDebugParams } from "../utils/debugParams.js";
import * as THREE from "three";
import { getQualityTier, isLowQualityMode } from "../utils/qualityMode.js";
import { settingsStore } from "../stores/settingsStore.js";

let pool;
let pending = 0;

export async function prepareContactFx(scene, webgpu, rooftop = false, arena = null) {
  if (isLowQualityMode() || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  if (pool?.scene === scene && pool.rooftop === rooftop && pool.arenaId === arena?.id && pool.webgpu === !!webgpu) return;
  clearContactFx();
  const request = pending;
  try {
    const { createContactPool } = await import("./contactPool.js");
    const gpu = webgpu ? await import("three.quarks/webgpu") : null;
    if (request !== pending) return;
    pool = createContactPool(scene, gpu?.BatchedRenderer, rooftop, arena, getDebugParams().impactParticles);
    pool.arenaId = arena?.id;
    pool.webgpu = !!webgpu;
    return pool.warm();
  } catch (error) {
    clearContactFx();
    console.warn("Contact particles unavailable", error);
  }
}

export function clearContactFx() {
  pending++;
  pool?.dispose();
  pool = null;
}

// A full-speed unboosted rear impact measured .24 in Solo. The existing
// clash ring starts at .25, so listen to the contact before that cutoff.
export function strike(scene, position, angle, intensity) {
  if (!pool || pool.scene !== scene || !Number.isFinite(intensity) || intensity < .20) return;
  const tier = pool.detailedContacts && getQualityTier();
  pool.hit(position.x, (position.y ?? 0) + .38, position.z, Number.isFinite(angle) ? angle : 0, intensity,
    tier === "high" || tier === "ultra");
}

export function eliminationBurst(scene, pos, color) {
  if (pool && pool.scene === scene && settingsStore.getState().impactFlashesEnabled !== false) {
    pool.eliminate(pos, color);
  }
}

export function wetRate(speed) {
  return pool?.rooftop ? Math.min(165, Math.max(0, speed - 3) * 10) : 0;
}

const right = new THREE.Vector3();
const across = new THREE.Vector3();
export function sprayWater(mesh, hubs, count, rate, velocity = null) {
  if (!pool?.rooftop || !count) return;
  right.set(1, 0, 0).applyQuaternion(mesh.quaternion);
  // Fan around the actual wake, even when reversing or sliding broadside.
  // Project the wheel pair onto that axis so each jet stays on its own side.
  if (velocity) across.set(-velocity.z, 0, velocity.x).normalize();
  else across.copy(right);
  const sign = across.dot(right) < 0 ? -1 : 1;
  for (let i = 0; i < count; i++) {
    point.copy(hubs[i]).applyQuaternion(mesh.quaternion).add(mesh.position);
    point.y += .085;
    pool.tire(i, point, rate, across, sign * Math.sign(hubs[i].x));
  }
}

const point = new THREE.Vector3();
export function tireHaze(mesh, hubs, count, slip, strength, slot = 0) {
  if (!pool || !count || (slip != null && Math.abs(slip) <= .15)) return;
  // Shoves have no measured axle slip. Keep that haze centered.
  const rate = Math.min(90, Math.abs(slip ?? 1) * 185) * strength;
  right.set(slip ?? 0, 0, 0).applyQuaternion(mesh.quaternion);
  for (let i = 0; i < count; i++) {
    point.copy(hubs[i]).applyQuaternion(mesh.quaternion).add(mesh.position);
    point.y += .12;
    pool.tire(slot * 2 + i, point, rate, right);
  }
}

function eventsEnabled() {
  return !isLowQualityMode() && settingsStore.getState().impactFlashesEnabled !== false;
}

export function zoneSparks(scene, view, radius) {
  if (pool?.scene === scene && eventsEnabled()) pool?.events?.zone(view, radius);
}

export function podiumFoil(scene, tips) {
  if (pool?.scene === scene && eventsEnabled()) pool?.events?.celebrate(tips);
}

export function poseRoundEvents(round, carts, slots, colorFor, now, reduced, localSlot = -1, transition = null) {
  return pool?.events?.frame(round, carts, slots, colorFor, now,
    !reduced && eventsEnabled(), localSlot, transition);
}

export function stepContactFx(dt, reduced) {
  if (!pool) return;
  pool.step(dt, reduced || isLowQualityMode(), settingsStore.getState().impactFlashesEnabled !== false);
}
