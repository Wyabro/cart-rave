import { sundialFx } from "./sundialFx.js";
import * as THREE from "three";
import { settingsStore } from "../stores/settingsStore.js";

// Local presentation only. Each arena owns one fixed-size set of visuals.
let active, roof;
const wheel = new THREE.Vector3();
const right = new THREE.Vector3();
export function clearSurfaceFx() {
  active?.dispose();
  roof?.puddles?.reset();
  roof = null;
  active = null;
}

export function prepareSurfaceFx(scene, level) {
  clearSurfaceFx();
  if (level === "rooftop") {
    // The roof mirror owns the uniforms. Follow the current mirror when
    // changing quality without keeping a disposed roof texture alive.
    roof = scene.getObjectByName("night-shift-blockout")?.userData;
    return;
  }
  if (level === "zanzibar") {
    const coast = sundialFx();
    active = { ...own(coast.root), ...coast };
  }
  if (level === "backrooms") active = skidMarks();
  if (level === "classicRecord") active = landingRings();
  if (level === "lastCheckout") active = beltFlecks();
  if (!active) return;
  const { root } = active;
  scene.add(root);
  // Include these materials in the arena's existing shader warmup.
  root.position.y = -500;
  root.visible = true;
  root.traverse(obj => { obj.frustumCulled = false; });
  if (root.isInstancedMesh) {
    root.count = 1;
    root.setColorAt(0, new THREE.Color());
  }
  return () => {
    root.visible = false;
    root.position.y = 0;
    if (root.isInstancedMesh) root.count = 0;
  };
}

export function setBeltMotion(speed, laneAt, directions) {
  active?.belts?.(speed, laneAt, directions);
}

export function hasSurfaceFx() { return Boolean(active || roof?.puddles); }

export function sampleSurface(cart, velocity, hubs, count, now) {
  if (roof?.puddles) {
    roof.puddles.sampled = true;
    roof.puddles.sample(cart, count, hubs, now, velocity);
    return;
  }
  if (!active) return;
  const air = cart.hopAirborne || cart.hopAwaitingLand;
  active.sampled = true;
  if (active.hop) {
    active.hop(cart, count, hubs, now);
    return;
  }
  if (air || !count) return;
  const mesh = cart.mesh;
  right.set(1, 0, 0).applyQuaternion(mesh.quaternion);
  for (let i = 0; i < count; i++) {
    wheel.copy(hubs[i]).applyQuaternion(mesh.quaternion).add(mesh.position);
    active.contact(wheel, hubs[i].x < 0 ? 0 : 1, velocity, now);
  }
}

export function stepSurfaceFx(now, enabled, camera = null) {
  const surface = active ?? roof?.puddles;
  if (!surface) return;
  if (!enabled || !surface.sampled) surface.reset();
  surface.draw(now, camera, enabled);
  surface.sampled = false;
}

function own(root) {
  root.visible = false;
  return {
    root, sampled: false,
    dispose() {
      root.removeFromParent();
      root.traverse(obj => {
        obj.geometry?.dispose();
        obj.material?.map?.dispose();
        obj.material?.dispose();
        if (obj.isInstancedMesh) obj.dispose();
      });
    },
  };
}

function skidMarks() {
  // One draw for both fading tracks. Each crossing uses a separate quad.
  const capacity = 160;
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(capacity * 18), 3);
  const rgba = new THREE.BufferAttribute(new Float32Array(capacity * 24), 4);
  geo.setAttribute("position", pos);
  geo.setAttribute("color", rgba);
  const root = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, vertexColors: true, side: THREE.DoubleSide,
  }));
  root.name = "tileSkids";
  root.frustumCulled = false;
  const ink = new THREE.Color(0x170f20);
  const pieces = Array.from({ length: capacity }, () => ({ born: -Infinity, opacity: 0 }));
  const last = [new THREE.Vector3(), new THREE.Vector3()];
  const seen = [-Infinity, -Infinity];
  let cursor = 0, until = 0;
  return {
    ...own(root),
    contact(p, side, v, now) {
      const a = last[side];
      const slip = Math.abs(v.x * right.x + v.z * right.z);
      const length = a.distanceTo(p);
      if (now - seen[side] < 100 && slip > 1.6 && length > .015 && length < 1.8) {
        const dx = (p.z - a.z) * .0775 / length;
        const dz = (a.x - p.x) * .0775 / length;
        const part = pieces[cursor];
        part.born = now;
        part.opacity = Math.min(.74, slip * .12);
        for (let j = 0; j < 6; j++) {
          const end = j === 2 || j === 4 || j === 5 ? p : a;
          const sign = j === 0 || j === 2 || j === 4 ? 1 : -1;
          pos.setXYZ(cursor * 6 + j, end.x + dx * sign, end.y, end.z + dz * sign);
        }
        cursor = (cursor + 1) % capacity;
        until = now + 2450;
        pos.needsUpdate = true;
      }
      a.copy(p);
      seen[side] = now;
    },
    draw(now) {
      root.visible = now < until;
      if (!root.visible) return;
      for (let i = 0; i < capacity; i++) {
        const piece = pieces[i];
        if (piece.born === -Infinity) continue;
        const alpha = piece.opacity * THREE.MathUtils.clamp((piece.born + 2450 - now) / 1330, 0, 1);
        for (let j = 0; j < 6; j++) rgba.setXYZW(i * 6 + j, ink.r, ink.g, ink.b, alpha);
      }
      rgba.needsUpdate = true;
    },
    reset() {
      if (until) {
        for (const piece of pieces) piece.born = -Infinity;
        rgba.array.fill(0);
        rgba.needsUpdate = true;
      }
      until = 0;
      seen.fill(-Infinity);
    },
  };
}

function landingRings() {
  const root = new THREE.Group();
  root.name = "vinylLanding";
  const rings = [0xff37c0, 0x42edff, 0xff37c0].map(color => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.036, 96), new THREE.MeshBasicMaterial({
      color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    ring.rotation.x = -Math.PI / 2;
    root.add(ring);
    return ring;
  });
  let airborne = null, start = -Infinity;
  return {
    ...own(root),
    hop(cart, count, hubs, now) {
      if (cart.hopAirborne) airborne = cart;
      if (!count || cart.hopAwaitingLand || cart.hopAirborne || airborne !== cart) return;
      airborne = null;
      if (settingsStore.getState().impactFlashesEnabled === false) return;
      start = now;
      root.position.copy(cart.mesh.position);
      root.position.y += hubs[0].y + .025;
    },
    draw(now) {
      root.visible = now - start < 1034;
      if (!root.visible) return;
      for (let i = 0; i < rings.length; i++) {
        const age = (now - start - i * 100) / 834;
        const ring = rings[i];
        ring.visible = age >= 0 && age < 1;
        if (!ring.visible) continue;
        ring.scale.setScalar(1.42 + 6 * (1 - (1 - age) ** 2));
        ring.material.opacity = .96 * (1 - age) ** 1.45;
      }
    },
    reset() { airborne = null; start = -Infinity; },
  };
}

function beltFlecks() {
  const capacity = 32;
  const root = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), capacity);
  root.name = "beltFriction";
  root.frustumCulled = false;
  const pose = new THREE.Object3D();
  const rubber = new THREE.Color(0x413c40), gold = new THREE.Color(0xe9af54);
  const flecks = Array.from({ length: capacity }, () => ({
    born: -Infinity, start: new THREE.Vector3(), velocity: new THREE.Vector3(),
  }));
  const next = [0, 0];
  let speed = 0, laneAt, directions, cursor = 0, seed = 123;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  return {
    ...own(root),
    belts(value, sample, signs) { speed = value; laneAt = sample; directions = signs; },
    contact(p, side, v, now) {
      if (Math.abs(speed) < 1 || now < next[side]) return;
      const lane = laneAt(p.x, p.z);
      if (lane < 0) return;
      const alongX = lane === 1 || lane === 3;
      const belt = speed * directions[lane] * (lane >= 2 ? -1 : 1);
      const opposition = -(alongX ? v.x : v.z) * Math.sign(belt);
      if (opposition <= 1.5) return;
      next[side] = now + 1000 / Math.min(36, 8 + opposition * 1.7);
      const fleck = flecks[cursor];
      cursor = (cursor + 1) % capacity;
      fleck.born = now;
      fleck.start.copy(p);
      fleck.start.y += .06;
      fleck.velocity.copy(right).multiplyScalar((side ? 1 : -1) * (.6 + random() * 3));
      fleck.velocity.y = 1 + random() * 1.8;
      fleck.velocity[alongX ? "x" : "z"] += belt * (.5 + random() * .65);
    },
    draw(now) {
      let count = 0;
      for (let i = 0; i < capacity; i++) {
        const fleck = flecks[i];
        const t = (now - fleck.born) / 1000;
        if (t < 0 || t >= .33) continue;
        pose.position.copy(fleck.start).addScaledVector(fleck.velocity, t);
        pose.position.y = Math.max(fleck.start.y, pose.position.y - 9 * t * t);
        pose.rotation.set(t * 13, t * 18, t * 7);
        pose.scale.set(.046, .038, .11).multiplyScalar(1 - (t / .33) ** 2);
        pose.updateMatrix();
        root.setMatrixAt(count, pose.matrix);
        root.setColorAt(count++, i % 4 === 0 ? gold : rubber);
      }
      root.visible = count > 0;
      root.count = count;
      if (count) {
        root.instanceMatrix.needsUpdate = true;
        root.instanceColor.needsUpdate = true;
      }
    },
    reset() {
      for (const fleck of flecks) fleck.born = -Infinity;
      next.fill(0);
    },
  };
}
