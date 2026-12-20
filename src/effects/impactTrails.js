import * as THREE from "three";

// One dynamic draw for the visible bursts. The ribbon heads and tails are
// evaluated at two absolute ages, so their length does not depend on frame rate.
const MAX_VERTICES = 24576;
const Y = new THREE.Vector3(0, 1, 0);
const amber = new THREE.Color(1.7, .33, .035);
const hot = new THREE.Color(2.6, 1.45, .48);
const cyan = new THREE.Color(.035, 1.1, 1.7);
const pink = new THREE.Color(1.5, .035, .66);
const ice = new THREE.Color(.68, 1.55, 1.88);
const sat = x => Math.min(1, Math.max(0, x));

export function createImpactTrails() {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(MAX_VERTICES * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(new Float32Array(MAX_VERTICES * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", color);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  }));
  mesh.name = "cinematicImpactTrails";
  mesh.material.forceSinglePass = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 12;

  const width = new THREE.Vector3(), sight = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tip = new THREE.Vector3(), previous = new THREE.Vector3(), branch = new THREE.Vector3();
  let count = 0, seed = 0;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function vertex(p, tint, value, offset = 0) {
    position.setXYZ(count, p.x + width.x * offset, p.y + width.y * offset, p.z + width.z * offset);
    color.setXYZ(count++, tint.r * value, tint.g * value, tint.b * value);
  }

  function line(camera, start, end, size, tint, power, taper = .08) {
    if (count + 6 > MAX_VERTICES) return;
    width.subVectors(start, end).cross(sight.subVectors(camera.position, end)).normalize().multiplyScalar(size * .5);
    const tail = power * (.22 + taper * .65);
    vertex(start, tint, power, 1);
    vertex(start, tint, power, -1);
    vertex(end, tint, tail, taper);
    vertex(end, tint, tail, taper);
    vertex(start, tint, power, -1);
    vertex(end, tint, tail, -taper);
  }

  function flight(p, shot, lateral, rise, depth, t, drag, gravity) {
    const d = (1 - Math.exp(-drag * t)) / drag;
    p.copy(shot.origin).addScaledVector(shot.right, lateral * d).addScaledVector(shot.back, depth * d);
    p.y += rise * d - gravity * t * t * .5;
  }

  function sparks(camera, shot, t, low) {
    const { strength, neon, ko } = shot;
    const total = ko ? 172 : shot.kind === "light" ? 19 : neon ? 32 : 78;
    const scale = ko ? 1.34 : neon ? .9 : .52 + .77 * strength;
    const n = Math.ceil(total * (low ? .45 : 1));
    for (let i = 0; i < n; i++) {
      const heat = random(), fast = ko && i % 3 === 0;
      const speed = scale * (.46 + random() * .68);
      const dx = (i % 2 ? 1 : -1) * speed * (fast ? 2 + random() * 5 : 7 + random() * 22);
      const dy = speed * (fast ? 14 + random() * 9 : -4 + random() * 18);
      const dz = (random() - .57) * 15;
      const life = (.26 + random() * .41) * (ko ? 1.34 : .77);
      const s = t + .022 - random() ** 3 * (ko ? .15 : .055);
      const w = (.014 + random() ** 3 * .041) * scale;
      const length = (.016 + random() * .033) * (ko ? 1.75 : 1.35);
      if (s <= 0 || s >= life) continue;
      const drag = 2.8 + heat * 2.3;
      flight(a, shot, dx, dy, dz, s, drag, 17);
      if (!ko && a.y < shot.origin.y - 1.06) continue;
      flight(b, shot, dx, dy, dz, Math.max(0, s - length), drag, 17);
      const power = sat((1 - s / life) * 1.6) * (.55 + heat) * strength;
      const tint = neon ? (heat < .43 ? pink : cyan) : (heat < .7 ? amber : hot);
      line(camera, a, b, w, tint, power);
      if (!low) line(camera, a, b, w * 3.5, tint, power * .13);
    }
    if (!ko || neon) return;
    // The longer gold streamers give a single KO a different silhouette
    // from the short, flat spray of a heavy cart impact.
    const rays = low ? 9 : 18;
    for (let i = 0; i < rays; i++) {
      const angle = (i + .5) * Math.PI / rays;
      const speed = 12 + random() * 11;
      const dx = speed * Math.cos(angle), dy = speed * Math.sin(angle) * .89, dz = random() * 16 - 9;
      const life = .38 + random() * .43, s = t - .035 * random(), tail = .12 + random() * .13;
      if (s < .01 || s > life) continue;
      flight(a, shot, dx, dy, dz, s, 2.46, 19);
      for (let j = 1; j <= 8; j++) {
        flight(b, shot, dx, dy, dz, Math.max(0, s - tail * j / 8), 2.46, 19);
        const power = (1 - j * .11) * (1 - s / life);
        line(camera, a, b, .054 * (1 - .081 * j), j < 4 ? hot : amber, power * 1.7, .92);
        if (s <= tail * j / 8) break;
        a.copy(b);
      }
    }
  }

  function bolt(camera, shot, dest, tint, power, size) {
    previous.copy(shot.origin);
    const reach = dest.distanceTo(previous);
    for (let j = 1; j <= 13; j++) {
      tip.lerpVectors(shot.origin, dest, j / 13);
      if (j < 13) {
        tip.addScaledVector(shot.right, (random() - .5) * reach * .13);
        tip.y += (random() - .5) * reach * .12;
      }
      const k = power * (1 - j * .044);
      line(camera, previous, tip, size * 3.4, tint, k * .32, 1);
      line(camera, previous, tip, size, tint, k * 1.75, .8);
      if (j % 4 === 0) {
        branch.copy(tip).addScaledVector(shot.right, (random() - .5) * 1.7);
        branch.y += random() * 1.35;
        line(camera, tip, branch, size * .54, ice, k);
      }
      previous.copy(tip);
    }
  }

  function fracture(camera, shot, t, low) {
    const scale = shot.ko ? 1.72 : .91;
    for (let i = 0; i < (shot.ko ? (low ? 14 : 35) : (low ? 9 : 22)); i++) {
      const dx = (i % 2 ? 1 : -1) * (5 + random() * 17) * scale;
      const dy = (-3 + random() * 17) * scale, dz = 10 * (random() - .6);
      const size = (.09 + random() ** 2 * .43) * scale;
      const angle = random() * 6.28 + t * (random() * 15 - 7);
      const spin = t * 14 + random() * 6.28;
      const life = (.29 + random() * .4) * (shot.ko ? 1.35 : .74);
      const k = sat((1 - t / life) * 1.45) * shot.strength;
      if (!k || count + 3 > MAX_VERTICES) continue;
      flight(a, shot, dx, dy, dz, t + .036, 3.38, 15);
      if (!shot.ko && a.y < shot.origin.y - 1.05) continue;
      const tint = i % 2 ? cyan : pink;
      b.copy(a).addScaledVector(shot.right, size * Math.cos(angle)).addScaledVector(Y, size * Math.sin(angle));
      c.copy(a).addScaledVector(shot.right, -size * .5 * Math.sin(angle) * Math.cos(spin))
        .addScaledVector(Y, size * .5 * Math.cos(angle) * Math.cos(spin)).addScaledVector(shot.back, size * .42 * Math.sin(spin));
      vertex(a, tint, k * .21);
      vertex(b, tint, k * 1.2);
      vertex(c, ice, k * .46);
      line(camera, b, c, .024, ice, k);
      line(camera, a, b, .017, tint, k);
    }
    const power = sat(1 - t / (shot.ko ? .41 : .20)) * shot.strength;
    if (!power) return;
    // Split the bolt every 1/15 second, independently of the render cadence.
    seed ^= Math.floor(t * 15) * 7161;
    for (let i = 0; i < (shot.ko ? 6 : 3); i++) {
      const r = (1.9 + random() * 2.3) * scale * (.66 + .52 * sat(t * 11));
      a.copy(shot.origin).addScaledVector(shot.right, i % 2 ? r : -r).addScaledVector(shot.back, random() * 2);
      a.y += (i < 2 ? 1 : -.5) * r * (.13 + .63 * random());
      bolt(camera, shot, a, i % 3 === 0 ? pink : cyan, power, .044 * scale);
    }
    if (shot.ko) {
      a.copy(shot.origin).addScaledVector(shot.right, -1.6).addScaledVector(Y, 8);
      bolt(camera, shot, a, ice, power, .08);
      a.copy(shot.origin).addScaledVector(shot.right, 9).addScaledVector(Y, 1.9);
      bolt(camera, shot, a, pink, power, .093);
    }
  }

  function draw(camera, shot, t, low) {
    if (shot.neon) {
      seed = shot.seed ^ 0x89a2;
      fracture(camera, shot, t, low);
    }
    // Lightning branches change with age. Keep the ballistic paths fixed.
    seed = shot.seed;
    sparks(camera, shot, t, low);
    const glow = Math.exp(-t * 15) * shot.strength;
    if (glow > .02) {
      for (const side of [-1, 1]) {
        a.copy(shot.origin).addScaledVector(shot.right, 3.6 * side);
        line(camera, shot.origin, a, .091, shot.neon ? cyan : hot, glow * 1.8);
        line(camera, shot.origin, a, .38, shot.neon ? cyan : hot, glow * .19);
      }
    }
  }

  function glints(camera, receipt, t, low) {
    const w = receipt.scale.x;
    const right = tip.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = branch.set(0, 1, 0).applyQuaternion(camera.quaternion);
    seed = 27845;
    for (let i = 0; i < (low ? 20 : 60) && t < 1.35; i++) {
      const s = t - .21 * random();
      const r = (.72 + random() * .62) * (1 - Math.exp(-5 * s)) * w * 2.45;
      const theta = random() * 2 * Math.PI;
      if (s <= 0) continue;
      a.copy(receipt.position).addScaledVector(right, Math.cos(theta) * r + .9 * w)
        .addScaledVector(up, Math.sin(theta) * r * .67 + (1.3 - 2 * s * s) * w);
      const k = sat((1.2 - s) * 1.33) * sat(s * 17);
      b.copy(a).addScaledVector(right, w * .07 * Math.sin(s * 9 + i));
      c.copy(a).addScaledVector(up, w * .13);
      line(camera, a, b, .045 * w, hot, k);
      line(camera, a, c, .024 * w, amber, k);
    }
    for (const sign of [-1, 1]) {
      const size = .33 * w * (Math.exp(-((t - (sign > 0 ? .46 : .87)) ** 2) / .013)
        + Math.exp(-((t - (sign > 0 ? 2.1 : 2.35)) ** 2) / .019));
      if (size < .01) continue;
      a.set(.49 * sign, .86 * sign, 0).multiplyScalar(w).applyQuaternion(receipt.quaternion).add(receipt.position);
      for (const dir of [-1, 1]) {
        line(camera, a, b.copy(a).addScaledVector(right, dir * size * 1.6), size * .13, hot, 2);
        line(camera, a, c.copy(a).addScaledVector(up, dir * size), size * .08, hot, 2);
      }
    }
  }

  function flush() {
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count);
    if (count) {
      for (const attr of [position, color]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, count * 3);
        attr.needsUpdate = true;
      }
    }
    count = 0;
  }

  return { mesh, draw, glints, flush };
}
