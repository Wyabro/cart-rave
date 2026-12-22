import { clearSurfaceFx } from "./surfaceFx.js";
import { disposeDriftSparks } from "./driftFeedback.js";
import { clearContactFx } from "./contactFx.js";
import * as THREE from "three";
import { settingsStore } from "../stores/settingsStore.js";
import { isLowQualityMode } from "../utils/qualityMode.js";
import { CONFIG } from "../config.js";

// Keep four short sprays in one draw. Separate storage prevents an impact
// from taking a slot away from a confirmed knockout.
const COUNT = 26;
const LIFE = 0.28;
const seen = new WeakMap();
const up = new THREE.Vector3(0, 1, 0);
const direction = new THREE.Vector3();
const transform = new THREE.Object3D();
const amber = new THREE.Color(3.2, 1.1, .15);
const hot = new THREE.Color(3.6, 2.6, 1.3);
const sprays = [];
let mesh, cursor = 0;

function ensureMesh(scene) {
  if (mesh && mesh.parent !== scene) scene.add(mesh);
  if (!mesh) {
    mesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(.038, 1, 4),
      new THREE.MeshBasicMaterial({
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
      COUNT * 4,
    );
    mesh.name = "heavyRamSparks";
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, i % 4 ? amber : hot);
    scene.add(mesh);
  }
}

// Compile the instanced spark material during the same hidden draw as the KO.
export function prepareSparks(scene) {
  ensureMesh(scene);
  mesh.count = 1;
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, -500, 0));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.visible = true;
  return () => {
    if (mesh) mesh.visible = false;
  };
}

const motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
function enabled() {
  return !motion?.matches && settingsStore.getState().impactFlashesEnabled !== false;
}

// Both local and replicated clashes carry normalized impulse. Remote events
// without a contact vector fan out in the direction of the existing clash.
export function emitHeavyRam(scene, x, y, z, intensity, angle) {
  if (!Number.isFinite(intensity) || intensity < 0.55 || !enabled()) return;
  emit(scene, { x, y: y - .55, z, vx: Math.cos(angle), vz: Math.sin(angle) },
    performance.now(), 20 * intensity, 8 + Math.round(18 * THREE.MathUtils.smoothstep(intensity, .55, 1)));
}

function emit(scene, hit, now, speed, size = COUNT) {
  ensureMesh(scene);
  const spray = sprays[cursor] ??= { velocities: new Float32Array(COUNT * 3) };
  cursor = (cursor + 1) % 4;
  spray.size = size;
  spray.hit = hit;
  spray.start = now;
  const angle = Math.atan2(hit.vz, hit.vx);
  for (let i = 0; i < size; i++) {
    // A narrow hot core leads the wider amber spray.
    const core = i % 4 === 0;
    const a = angle + (i / size - .5) * (core ? .54 : 1.65);
    const v = Math.min(22, speed * .82) * (core ? 1 : .42 + .42 * ((i * 13) % 23) / 22);
    spray.velocities[i*3] = Math.cos(a) * v;
    spray.velocities[i*3+1] = 1 + (i * 7 % 17) * (core ? .14 : .41);
    spray.velocities[i*3+2] = Math.sin(a) * v;
  }
}

export function updateSparks(scene, carts, now) {
  for (const cart of carts) {
    const hit = cart?.koContact;
    if (!hit || seen.get(cart) === hit) continue;
    seen.set(cart, hit);
    const speed = (hit.vx * hit.dx + hit.vz * hit.dz) / Math.max(.001, Math.hypot(hit.dx, hit.dz));
    if (Number.isFinite(speed) && speed >= CONFIG.scoring.criticalVelocityThreshold && now - hit.time < 150) {
      emit(scene, hit, now, speed);
    }
  }
  if (!mesh) return;
  if (!enabled()) {
    mesh.visible = false;
    sprays.length = cursor = 0;
    return;
  }
  const stride = isLowQualityMode() ? 2 : 1;
  let count = 0;
  for (const { start, hit, velocities, size } of sprays) {
    const t = (now - start) / 1000;
    if (t < 0 || t >= LIFE) continue;
    const fade = 1 - t / LIFE;
    for (let i = 0; i < size; i += stride) {
      direction.fromArray(velocities, i * 3);
      transform.position.set(hit.x, hit.y + .55 - 11*t*t, hit.z).addScaledVector(direction, t);
      direction.y -= 22*t;
      transform.scale.set(fade, fade * direction.length() * .057, fade);
      if (direction.lengthSq() > 1e-8) {
        transform.quaternion.setFromUnitVectors(up, direction.normalize());
      }
      transform.updateMatrix();
      mesh.setMatrixAt(count++, transform.matrix);
    }
  }
  mesh.count = count;
  mesh.visible = count > 0;
  if (count) mesh.instanceMatrix.needsUpdate = true;
}

export function clearSparks() {
  clearSurfaceFx();
  clearContactFx();
  disposeDriftSparks();
  if (!mesh) return;
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
  mesh.dispose();
  mesh = null;
  cursor = sprays.length = 0;
}
