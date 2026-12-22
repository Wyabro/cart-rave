import { getDebugParams } from "../utils/debugParams.js";
import * as THREE from "three";
import { getQualityTier, isLowQualityMode } from "../utils/qualityMode.js";
import { settingsStore } from "../stores/settingsStore.js";

let pool;
let pending = 0;

export async function prepareContactFx(scene, webgpu, rooftop = false) {
  if (isLowQualityMode() || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  if (pool?.scene === scene && pool.rooftop === rooftop) return;
  clearContactFx();
  const request = pending;
  try {
    const { createContactPool } = await import("./contactPool.js");
    const gpu = webgpu ? await import("three.quarks/webgpu") : null;
    if (request !== pending) return;
    const detailedContacts = getDebugParams().impactParticles;
    pool = createContactPool(scene, gpu?.BatchedRenderer, rooftop, detailedContacts);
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
  const strength = Math.min(1, .55 + (intensity - .20) * 5);
  const tier = pool.detailedContacts && getQualityTier();
  pool.hit(position.x, (position.y ?? 0) + .38, position.z, angle ?? 0, strength,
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
export function sprayWater(mesh, hubs, count, rate) {
  if (!pool?.rooftop) return;
  right.set(1, 0, 0).applyQuaternion(mesh.quaternion);
  for (let i = 0; i < count; i++) {
    point.copy(hubs[i]).applyQuaternion(mesh.quaternion).add(mesh.position);
    point.y += .085;
    pool.tire(i, point, rate, right, Math.sign(hubs[i].x));
  }
}

const point = new THREE.Vector3();
export function tireHaze(mesh, hubs, count, slip, strength) {
  if (!pool || Math.abs(slip) <= .15) return;
  const rate = Math.min(90, Math.abs(slip) * 185) * strength;
  for (let i = 0; i < count; i++) {
    point.copy(hubs[i]).applyQuaternion(mesh.quaternion).add(mesh.position);
    point.y += .12;
    pool.tire(i, point, rate);
  }
}

export function stepContactFx(dt, reduced) {
  if (!pool) return;
  pool.step(dt, reduced || isLowQualityMode(), settingsStore.getState().impactFlashesEnabled !== false);
}
