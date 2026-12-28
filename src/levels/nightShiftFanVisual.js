import { createFanSparks } from "./nightShiftFanSparks.js";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FAN_PERIOD_MS, FAN_PULL_RADIUS, getFanPhase } from "../physics/nightShiftFan.js";
import { NIGHT_SHIFT_NEON_COLORS } from "./nightShiftCityPlan.js";

// Fit the authored stack below the contact-shadow plane (45 mm).
export const GRILLE_SCALE_Y = .4;
const TAU = 2 * Math.PI;
const COLORS = { idle: NIGHT_SHIFT_NEON_COLORS.cyan, pull: 0xffac27, warning: 0xff271a, blast: 0xffffff };

function merge(parts) {
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

function fitRotor(rotor, radius, zinc, hardwareDetail) {
  if (rotor) {
    // Restore the true shaft axis of the asymmetric, normalized stock model.
    // Preserve the pitched normals while fitting under the flat guard.
    const { rotorOffset: offset, rotorExtent: extent } = rotor.geometry.userData;
    const pos = rotor.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = (pos.getX(i) * extent[0] + offset[0]) * radius;
      const z = (pos.getZ(i) * extent[1] + offset[1]) * radius;
      pos.setXYZ(i, x, pos.getY(i) * .022, z);
    }
    rotor.geometry.computeBoundingBox();
    rotor.geometry.computeBoundingSphere();
    return rotor;
  }

  const parts = [];
  for (let i = 0; i < 6; i++) {
    const angle = i * TAU / 6;
    const blade = new T.BoxGeometry(radius * .84, .012, 1.06);
    blade.translate(.53 * radius, 0, .36).rotateY(angle);
    parts.push(blade);
    const lip = new T.BoxGeometry(radius * .52, .008, .25);
    lip.translate(.63 * radius, .002, 1).rotateY(angle);
    parts.push(lip);
  }
  const geometry = merge(parts);
  const material = new T.MeshStandardMaterial({
    ...hardwareDetail, map: zinc, color: 0xa9bfd0, metalness: .28, roughness: .58,
  });
  return { geometry, material, dispose() { geometry.dispose(); material.dispose(); } };
}

// Show the blast footprint permanently. Add the intake perimeter during suction,
// then light the inner stripe immediately before launch, even with motion disabled.
function createIndicators(radius, lens) {
  const band = (r, width, y) => new T.RingGeometry(r - width, r, 96)
    .rotateX(-Math.PI / 2).translate(0, y * GRILLE_SCALE_Y, 0);
  const parts = [band(radius, .19, .082), band(.76, .10, .098)];
  const core = parts[0].index.count + parts[1].index.count;
  // The suction perimeter sits on the roof, above the 14 mm mirror.
  for (let i = 0; i < 24; i++) {
    const arc = new T.RingGeometry(FAN_PULL_RADIUS - .11, FAN_PULL_RADIUS, 5, 1, i * TAU / 24, .16);
    parts.push(arc.rotateX(-Math.PI / 2).translate(0, .035, 0));
  }
  const warning = band(radius - .65, .16, .097);
  parts.push(warning);
  const geometry = merge(parts);
  const pull = geometry.index.count - warning.index.count;
  const material = new T.MeshBasicMaterial({ map: lens, toneMapped: false });
  const phaseRing = new T.Mesh(geometry, material);
  phaseRing.name = "night-shift-fan-phase";
  return { phaseRing, core, pull };
}

function mistTexture() {
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  for (let i = 0; i < 4096; i++) {
    const u = (i % 64 - 31.5) / 32, v = (Math.floor(i / 64) - 31.5) / 32;
    pixels[i * 4 + 3] = 255 * Math.max(0, 1 - u * u - v * v) ** 3;
  }
  const map = new T.DataTexture(pixels, 64, 64);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function createNightShiftFanVisual(root, fan, options) {
  const { reducedMotion, lens, zinc, hardwareDetail } = options;
  const rotor = fitRotor(options.rotor, fan.halfWidth - .74, zinc, hardwareDetail);
  rotor.geometry.scale(1, GRILLE_SCALE_Y, 1);
  const rotors = new T.InstancedMesh(rotor.geometry, rotor.material, 1);
  rotors.name = "night-shift-ac-rotors";
  const { phaseRing, core, pull } = createIndicators(fan.halfWidth, lens);
  const sparks = reducedMotion ? null : createFanSparks(phaseRing, fan.halfWidth, options.tsl);
  const mist = mistTexture();
  const updraft = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    map: mist, color: 0x92dfff, transparent: true, depthWrite: false, side: T.DoubleSide,
    blending: T.AdditiveBlending, toneMapped: false, forceSinglePass: true,
  }), 20);
  updraft.name = "night-shift-ac-updraft";
  const debris = new T.InstancedMesh(new T.PlaneGeometry(.16, .27), new T.MeshBasicMaterial({
    map: zinc, color: 0xffe6b7, side: T.DoubleSide,
  }), 32);
  debris.name = "night-shift-fan-debris";
  for (const mesh of [rotors, phaseRing, updraft, debris]) {
    mesh.position.set(fan.x, fan.surfaceY, fan.z);
    root.add(mesh);
  }
  // The instances move significantly between first pull and full blast.
  for (const mesh of [updraft, debris]) {
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 3, 0), FAN_PULL_RADIUS + 3);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }

  const pose = new T.Object3D();
  let extras = !reducedMotion;
  let lastMs = -1;
  function update(elapsedMs) {
    const frozen = reducedMotion && lastMs >= 0;
    lastMs = elapsedMs;
    const t = elapsedMs % FAN_PERIOD_MS;
    const phase = getFanPhase(t);
    const blast = phase === "blast";
    // Let the last embers fade after the grille has already gone safe.
    const tail = elapsedMs >= FAN_PERIOD_MS && t < 700;
    const seconds = blast ? (t - 13500)/1000 : tail ? .5 + t/1000 : (t - 10000)/1000;
    sparks?.update(tail ? "blast" : phase, seconds, extras);
    const color = COLORS[phase];
    phaseRing.material.color.setHex(color);
    phaseRing.geometry.setDrawRange(0, phase === "pull" ? pull : phase === "warning" ? Infinity : core);
    updraft.visible = extras && blast;
    debris.visible = extras && phase !== "idle";
    if (frozen) return;

    // Integrate a linear spin-up over 3.5 s, then coast down over 0.5 s.
    // Two idle turns plus four extra turns gives a seamless period boundary.
    const charge = T.MathUtils.clamp((t - 10000) / 3500, 0, 1);
    const burst = blast ? (t - 13500) / 500 : 0;
    const turns = 2 * t / FAN_PERIOD_MS + 3.5 * charge ** 2 + burst - .5 * burst ** 2;
    pose.matrix.makeRotationY(turns * TAU).setPosition(0, .057 * GRILLE_SCALE_Y, 0);
    rotors.setMatrixAt(0, pose.matrix);
    rotors.instanceMatrix.needsUpdate = true;
    if (!debris.visible) return;

    // Paper spirals in from the suction boundary and leaves in the same jet.
    const scale = Math.min(1, charge * 8, (1 - burst) * 4);
    pose.scale.setScalar(scale);
    for (let i = 0; i < debris.count; i++) {
      const seed = (i * .41421356) % 1;
      const a = i * 2.4 + charge ** 2 * 3 + burst;
      const r = (FAN_PULL_RADIUS - 3 * seed) * (1 - charge ** 2) + (1 + seed * 3) * charge ** 2 + burst;
      const y = .32 + .8 * seed + .16 * Math.sin(a * 6) + burst * (4 + 6 * seed);
      pose.position.set(r * Math.cos(a), y, r * Math.sin(a));
      pose.rotation.set(a * 4, a, a * 2);
      pose.updateMatrix();
      debris.setMatrixAt(i, pose.matrix);
    }
    debris.instanceMatrix.needsUpdate = true;
    if (!blast) return;

    // A pressure front races up through the sparks, then thins as it widens.
    const front = 1 - (1 - burst) ** 2;
    updraft.material.opacity = .16 * (1 - burst ** 1.5);
    for (let i = 0; i < updraft.count; i++) {
      const a = i * 2.4 + front * .85;
      const r = 1 + (i % 5) * .62 + burst * 1.4;
      const height = 1.6 + front * (10 + i % 6);
      pose.position.set(r * Math.sin(a), height * (.16 + burst * .48), r * Math.cos(a));
      pose.rotation.set(0, a, .06 + .14 * burst);
      pose.scale.set(3.4 + burst, height * 1.4, 1);
      pose.updateMatrix();
      updraft.setMatrixAt(i, pose.matrix);
    }
    updraft.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return {
    rotors, phaseRing, updraft, debris, update,
    applyQualityTier(enabled) {
      extras = enabled && !reducedMotion;
      update(lastMs);
    },
    dispose() {
      sparks?.dispose();
      root.remove(rotors, phaseRing, updraft, debris);
      rotors.dispose();
      rotor.dispose();
      mist.dispose();
      for (const mesh of [phaseRing, updraft, debris]) {
        if (mesh instanceof T.InstancedMesh) mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
