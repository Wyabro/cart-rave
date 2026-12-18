import { getActiveRendererBackend } from "../scene.js";
import * as THREE from "three";
import { BatchedRenderer, ParticleSystem, ConstantValue, IntervalValue, PointEmitter } from "three.quarks";
import { getCurrentLevelId } from "../levels/levelManager.js";
import { createKoPulse } from "./koPulse.js";
import { updateSparks, clearSparks, prepareSparks } from "./heavyRamSparks.js";
import { settingsStore } from "../stores/settingsStore.js";

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
function effectsEnabled() {
  return settingsStore.getState().impactFlashesEnabled !== false && !reducedMotion?.matches;
}
let showImpacts = false;
export function updateImpacts(scene, carts, now) {
  if (showImpacts && getCurrentLevelId() === "classicRecord") {
    if (effectsEnabled()) updateSparks(scene, carts, now);
    else clearSparks();
  }
}

// Development-only experiment. Share one sprite batch across four KOs.
let gpu;
export async function prepare(scene) {
  if (getCurrentLevelId() !== "classicRecord") return;
  const mode = new URLSearchParams(location.search).get("quarksKo");
  showImpacts = mode === "3";
  if (getActiveRendererBackend() === "webgpu" && !gpu) {
    const [quarks, { pulseUniforms, pulseMaterial }] = await Promise.all([
      import("three.quarks/webgpu"), import("../webgpu/koPulseTsl.js"),
    ]);
    gpu = { quarks, tsl: { pulseUniforms, pulseMaterial } };
  }
  if (batch || new URLSearchParams(location.search).has("koCold")) return;
  // Render the real resources in the loading pass, including the mirror.
  const enhanced = mode === "2" || showImpacts;
  const finishSparks = showImpacts ? prepareSparks(scene) : null;
  emitBurst(scene, 0, -500, 0, enhanced ? { x: 0, z: 0, vx: 0, vz: 0, color: 0xffffff } : null);
  systems[0].emitter.position.y = -500;
  systems[0].emitter.updateMatrixWorld(true);
  if (enhanced) accents[0].pulse.group.position.y = -500;
  step(1/60);
  const saved = batch.children.map(child => child.frustumCulled);
  for (const child of batch.children) child.frustumCulled = false;
  return () => {
    finishSparks?.();
    batch.children.forEach((child, i) => { child.frustumCulled = saved[i]; });
    systems[0].stop();
    batch.visible = false;
    if (enhanced) accents[0].pulse.group.visible = false;
    cursor = remaining = 0;
  };
}
let batch, material, cursor = 0, remaining = 0;
const systems = [];
const accents = [];
function createBurst(index) {
  return new ParticleSystem({
    looping: false, duration: 0.1, autoDestroy: false, worldSpace: true,
    shape: new PointEmitter(), material,
    emissionOverTime: new ConstantValue(0),
    emissionBursts: [{ time: 0, count: new ConstantValue(84), probability: 1, cycle: 1, interval: 0 }],
    startLife: new IntervalValue(0.32, 0.82),
    startSpeed: new IntervalValue(5, 14),
    startSize: new IntervalValue(0.065, 0.31),
    behaviors: [{
      type: "Shard", clone() { return { ...this }; }, toJSON() { return { type: this.type }; },
      reset() {}, frameUpdate() {},
      initialize(p) {
        p.velocity.y = Math.abs(p.velocity.y) * 0.72 + 1;
        const accent = accents[index];
        if (accent) {
          const { color, vx, vz } = accent;
          p.velocity.x = p.velocity.x * .58 + vx;
          p.velocity.z = p.velocity.z * .58 + vz;
          p.rotation = Math.atan2(p.velocity.y, p.velocity.x);
          // Short bright chips separate from the longer cart-colored fragments.
          const chip = showImpacts && p.velocity.y > 6;
          if (chip) p.life *= .56;
          const heat = chip ? 1.15 : 0;
          p.color.set(color.r * 3 + heat, color.g * 3 + heat, color.b * 3 + heat, 1);
          return;
        }
        p.rotation = Math.atan2(p.velocity.y, p.velocity.x);
        const hot = Math.random() < 0.32;
        p.color.set(hot ? 3 : 0.1, hot ? 0.8 : 2, hot ? 0.15 : 3, 1);
      },
      update(p, dt) {
        const t = p.age / p.life;
        p.velocity.y -= 15 * dt;
        p.size.copy(p.startSize).multiplyScalar(1 - t * t);
        p.size.x *= 2.3;
        if (typeof p.rotation === "number") p.rotation += dt * 5;
        p.color.w = 1 - t * t;
      },
    }],
  });
}

export function burst(scene, x, y, z, contact = null) {
  if (getCurrentLevelId() !== "classicRecord" || !effectsEnabled()) return;
  emitBurst(scene, x, y, z, contact);
}

function emitBurst(scene, x, y, z, contact) {
  if (!batch) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = ctx.shadowColor = "white";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(3, 32);
    ctx.lineTo(42, 18);
    ctx.lineTo(61, 32);
    ctx.lineTo(30, 46);
    ctx.fill();
    material = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    batch = getActiveRendererBackend() === "webgpu" ? new gpu.quarks.BatchedRenderer() : new BatchedRenderer();
    batch.name = "quarksKo";
    scene.add(batch);
  }

  if (!systems[cursor]) {
    const system = createBurst(cursor);
    scene.add(system.emitter);
    batch.addSystem(system);
    systems[cursor] = system;
  }
  const system = systems[cursor];
  if (contact) {
    const accent = accents[cursor] ??= { pulse: createKoPulse(scene, getActiveRendererBackend() === "webgpu" ? gpu.tsl : null), color: new THREE.Color(), vx: 0, vz: 0 };
    accent.color.setHex(contact.color);
    const gain = Math.min(.36, 8 / Math.max(1, Math.hypot(contact.vx, contact.vz)));
    accent.vx = gain * contact.vx;
    accent.vz = gain * contact.vz;
    x = contact.x;
    y = .85;
    z = contact.z;
    accent.pulse.start(x, z, accent.color);
  }
  cursor = (cursor + 1) % 4;
  system.emitter.position.set(x, y, z);
  system.emitter.updateMatrixWorld(true);
  system.restart();
  batch.visible = true;
  remaining = 0.9;
}

export function step(dt) {
  if (remaining <= 0) return;
  const delta = Math.min(0.05, Math.max(0, dt));
  batch.update(delta);
  for (const accent of accents) accent?.pulse.step(delta);
  remaining -= delta;
  if (remaining <= 0) batch.visible = false;
}

export function clear() {
  clearSparks();
  if (!batch) return;
  for (const system of systems) system?.dispose();
  systems.length = 0;
  for (const accent of accents) accent?.pulse.dispose();
  accents.length = 0;
  if (batch.dispose) batch.dispose();
  else for (const child of batch.children) {
    child.dispose();
    child.material.dispose();
  }
  batch.removeFromParent();
  material.map.dispose();
  material.dispose();
  batch = material = null;
  remaining = cursor = 0;
}
