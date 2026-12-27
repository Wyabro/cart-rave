import { playSfx } from "../audioManager.js";
import { zoneSparks } from "../effects/contactFx.js";
import { showArenaPulse } from "../effects/koPulse.js";
// MODE-01 floor decals. The scoring boundary is the centre of the bright rim.
// Draw textures once. Only terrain or target changes resample the grid.
import * as THREE from "three";

const RING_LIFT_M = 0.06;
const RIM = 356;
const REFLECTION_HEIGHT = 0.85;
/** HDR linear cyan driving the active zone bloom pass on bloom-enabled tiers. */
const ACTIVE_HDR_CYAN = /** @type {const} */ ([1.25, 2.05, 2.22]);
/** HDR linear gold multiplier for Closing Shift overdrive. */
const ACTIVE_HDR_CLOSING_GOLD = /** @type {const} */ ([2.2, 1.85, 0.95]);

function decal(preview) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  ctx.translate(512, 512);
  ctx.beginPath();
  ctx.arc(0, 0, RIM, 0, Math.PI * 2);
  if (preview) {
    ctx.setLineDash([RIM * Math.PI / 24, RIM * Math.PI / 40]);
    ctx.strokeStyle = "#ffb020";
    ctx.lineWidth = 12;
    ctx.shadowColor = "#ff9500";
    ctx.shadowBlur = 12;
    ctx.stroke();
  } else {
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, RIM);
    fill.addColorStop(0, "rgba(0,140,150,.22)");
    fill.addColorStop(.82, "rgba(0,157,167,.25)");
    fill.addColorStop(1, "rgba(0,190,205,.40)");
    ctx.fillStyle = fill;
    ctx.fill();
    // A broad pool of light survives presets without bloom. The HDR core
    // drives the existing bloom pass on presets that enable it.
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 512);
    for (const [offset, alpha] of [[-72, 0], [-25, .05], [-9, .28], [0, .75],
      [10, .28], [30, .095], [62, .03], [95, 0]]) {
      halo.addColorStop((RIM + offset) / 512, `rgba(0,245,255,${alpha})`);
    }
    ctx.fillStyle = halo;
    ctx.fillRect(-512, -512, 1024, 1024);
    ctx.shadowColor = "#00ffff";
    ctx.shadowBlur = 16;
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#00faff";
    ctx.stroke();
    ctx.shadowBlur = 5;
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#b4ffff";
    ctx.stroke();
    ctx.fillStyle = "#49ffff";
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      for (const x of [-28, -7, 14]) {
        ctx.beginPath();
        ctx.moveTo(x, 26 - RIM);
        ctx.lineTo(x + 13, 26 - RIM);
        ctx.lineTo(x + 26, 44 - RIM);
        ctx.lineTo(x + 13, 62 - RIM);
        ctx.lineTo(x, 62 - RIM);
        ctx.lineTo(x + 13, 44 - RIM);
        ctx.fill();
      }
    }
  }
  return texture(canvas);
}

function texture(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function marker(preview) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const accent = preview ? "#ffb020" : "#22efff";
  if (preview) {
    ctx.beginPath();
    ctx.roundRect(10, 5, 236, 78, 14);
    ctx.fillStyle = "#100b19";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = "italic 900 62px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("NEXT", 128, 66);
  }
  ctx.beginPath();
  ctx.moveTo(92, 86);
  ctx.lineTo(164, 86);
  ctx.lineTo(128, 124);
  ctx.closePath();
  ctx.lineWidth = 5;
  ctx.strokeStyle = preview ? "#100b19" : "#ffffff";
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.fill();
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture(canvas), depthWrite: false, toneMapped: false,
  }));
  sprite.scale.set(3.6, 1.8, 1);
  sprite.center.y = 0;
  return sprite;
}

function floorMesh(radius, preview) {
  const size = radius * 1024 / RIM;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 32, 32),
    new THREE.MeshBasicMaterial({
      map: decal(preview), transparent: true, depthWrite: false, toneMapped: false,
    }));
  if (!preview) mesh.material.color.setRGB(...ACTIVE_HDR_CYAN);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// A continuous fade avoids drawing individual streaks across the road.
function reflectionStrip(radius) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const fade = ctx.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, "rgba(0,255,255,0)");
  fade.addColorStop(1, "rgba(0,255,255,.17)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const map = texture(canvas);
  // The bottom row stays on the rim. Project the free row toward the camera.
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 96, 1, true);
  geo.rotateX(Math.PI / 2);
  for (let i = 0; i < geo.attributes.position.count; i++) geo.attributes.position.setZ(i, 0);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    forceSinglePass: true, blending: THREE.AdditiveBlending,
  }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function updateReflection(reflection, eye, active) {
  const dst = reflection.geometry.attributes.position;
  const centre = reflection.position;
  const row = dst.count / 2;
  // Read the floor grid already fitted to the arena, never resample physics per frame.
  const grid = active.geometry.attributes.position;
  const { widthSegments: cells, width } = active.geometry.parameters;
  const stride = cells + 1;
  for (let i = 0; i < row; i++) {
    const bottom = i + row;
    const x = dst.getX(bottom);
    const y = dst.getY(bottom);
    const h = dst.getZ(bottom);
    const dx = eye.x - centre.x - x;
    const dy = centre.z - eye.z - y;
    const scale = Math.min(REFLECTION_HEIGHT / (REFLECTION_HEIGHT + Math.max(0, eye.y - centre.y - h)),
      2.1 / Math.max(0.01, Math.hypot(dx, dy)));
    const endX = x + dx * scale;
    const endY = y + dy * scale;
    const u = THREE.MathUtils.clamp(endX / width + 0.5, 0, 1) * cells;
    const v = THREE.MathUtils.clamp(0.5 - endY / width, 0, 1) * cells;
    const col = Math.min(cells - 1, Math.floor(u));
    const line = Math.min(cells - 1, Math.floor(v));
    const a = line * stride + col;
    const b = a + stride;
    const near = THREE.MathUtils.lerp(grid.getZ(a), grid.getZ(a + 1), u - col);
    const far = THREE.MathUtils.lerp(grid.getZ(b), grid.getZ(b + 1), u - col);
    dst.setXYZ(i, endX, endY, THREE.MathUtils.lerp(near, far, v - line));
  }
  dst.needsUpdate = true;
}

function build(radius) {
  const reflection = reflectionStrip(radius);
  const positions = reflection.geometry.attributes.position;
  if (positions instanceof THREE.BufferAttribute) positions.setUsage(THREE.DynamicDrawUsage);
  reflection.frustumCulled = false;
  reflection.renderOrder = 2;
  reflection.material.color.setRGB(1, 2.2, 2.4);
  const active = floorMesh(radius, false);
  const next = floorMesh(radius, true);
  const pointer = marker(false);
  const label = marker(true);
  const group = new THREE.Group();
  group.name = "blueLightZone";
  group.renderOrder = 3;
  group.visible = false;
  group.add(active, reflection, next, pointer, label);
  return { group, reflection, active, next, pointer, label, radius };
}

/** @type {ReturnType<typeof build> | null} */
let zone = null;
let lastZone = null;
/** @type {number | null} */
let outsideSince = null;

function ensureZone(radiusM) {
  if (zone && Math.abs(zone.radius - radiusM) > 0.01) {
    zone.group.removeFromParent();
    for (const item of [zone.active, zone.reflection, zone.next, zone.pointer, zone.label]) {
      item.material.map.dispose();
      item.material.dispose();
    }
    zone.reflection.geometry.dispose();
    zone.active.geometry.dispose();
    zone.next.geometry.dispose();
    zone = null;
  }
  return zone ??= build(radiusM);
}

/**
 * Upload both decals and their markers during the hidden draw, before the first
 * scoring frame. Leave the live zone index and floor sampling to the round.
 * @param {THREE.Scene} scene
 * @param {number} radiusM
 */
export function prepareBlueLightVisuals(scene, radiusM) {
  const { group } = ensureZone(radiusM);
  const { parent, visible } = group;
  const scale = group.scale.clone();
  const saved = group.children.map(obj => ({ obj, visible: obj.visible, culled: obj.frustumCulled }));
  if (parent !== scene) scene.add(group);
  group.visible = true;
  group.scale.setScalar(0);
  for (const { obj } of saved) {
    obj.visible = true;
    obj.frustumCulled = false;
  }
  return () => {
    for (const state of saved) {
      state.obj.visible = state.visible;
      state.obj.frustumCulled = state.culled;
    }
    group.scale.copy(scale);
    group.visible = visible;
    if (parent !== scene) {
      group.removeFromParent();
      parent?.add(group);
    }
  };
}

/**
 * Conform a horizontal decal geometry to the sampled drive surface. Local +Z becomes
 * world +Y after the mesh's -90° X rotation, so only the position attribute needs updating.
 * Terrain is static; recompute only when the target, centre height or sampler changes.
 *
 * @param {THREE.Mesh | null} mesh
 * @param {number} centreX
 * @param {number} centreZ
 * @param {number} centreY
 * @param {((x: number, z: number) => number | null) | undefined} getFloorY
 */
function conformToFloor(mesh, centreX, centreZ, centreY, getFloorY) {
  if (!mesh || !getFloorY) return;
  const data = mesh.userData;
  if (
    data.blueLightX === centreX && data.blueLightZ === centreZ
    && data.blueLightY === centreY && data.blueLightSampler === getFloorY
  ) return;
  const attr = mesh.geometry.getAttribute("position");
  for (let i = 0; i < attr.count; i += 1) {
    const localX = attr.getX(i);
    const localY = attr.getY(i);
    const floorY = getFloorY(centreX + localX, centreZ - localY);
    attr.setZ(i, Number.isFinite(floorY) ? floorY - centreY : 0);
  }
  attr.needsUpdate = true;
  mesh.geometry.computeBoundingSphere();
  data.blueLightX = centreX;
  data.blueLightZ = centreZ;
  data.blueLightY = centreY;
  data.blueLightSampler = getFloorY;
}

/**
 * Per-frame ring update. `view` is the engine's scratch view (blueLightSpecial.js) or null.
 * @param {{ index?: number, closingShift?: boolean, personalInside?: boolean, zoneX: number, zoneY: number, zoneZ: number, warnRemainingMs: number | null,
 *   nextX: number, nextY?: number, nextZ: number } | null} view
 * @param {THREE.Scene | null | undefined} scene
 * @param {number} nowMs performance.now()
 * @param {number} radiusM
 * @param {(x: number, z: number) => number | null} [getFloorY]
 * @param {THREE.Vector3} [eye] Camera position in world space.
 * @param {boolean} [driving] Whether the local player controls a live cart.
 * @returns {void}
 */
export function updateBlueLightVisuals(view, scene, nowMs, radiusM, getFloorY, eye, driving = true) {
  if (!view || !scene) {
    lastZone = null;
    outsideSince = null;
    if (zone) zone.group.visible = false;
    return;
  }
  const { group, reflection, active, next, pointer, label } = ensureZone(radiusM);
  // Use the scoring flag for the local slot. A moving ring can land under a stationary cart.
  // Require a real exit before replaying a pulse at a chattering boundary.
  if (!driving) outsideSince = null;
  else if (group.parent !== scene || view.index !== lastZone) {
    outsideSince = view.personalInside ? null : -Infinity;
  } else if (!view.personalInside) {
    outsideSince ??= nowMs;
  } else {
    if (outsideSince != null && nowMs - outsideSince >= 300) playSfx("zoneEntry", undefined, { volume: .94 });
    outsideSince = null;
  }
  if (group.parent === scene && lastZone != null && view.index !== lastZone) {
    if (view.index != null && view.index > lastZone) playSfx("zoneMove", undefined, { volume: .75 });
    zoneSparks(scene, view, radiusM);
    showArenaPulse(scene, view.zoneX, view.zoneZ, view.zoneY, view.closingShift ? 0xffc83d : 0x20efff);
  }
  lastZone = view.index;
  if (group.parent !== scene) scene.add(group);
  group.visible = true;
  active.position.set(view.zoneX, view.zoneY + RING_LIFT_M, view.zoneZ);
  conformToFloor(active, view.zoneX, view.zoneZ, view.zoneY, getFloorY);
  const pulseSpeed = view.closingShift ? 0.011 : 0.004;
  if (view.closingShift) active.material.color.setRGB(...ACTIVE_HDR_CLOSING_GOLD);
  else active.material.color.setRGB(...ACTIVE_HDR_CYAN);
  active.material.opacity = view.closingShift
    ? 0.90 + 0.10 * Math.sin(nowMs * pulseSpeed)
    : 0.96 + 0.04 * Math.sin(nowMs * pulseSpeed);
  pointer.visible = !view.personalInside;
  reflection.visible = Boolean(eye);
  if (eye) {
    reflection.position.copy(active.position);
    reflection.material.opacity = view.personalInside ? 0.28 : 0.95;
    conformToFloor(reflection, view.zoneX, view.zoneZ, view.zoneY, getFloorY);
    updateReflection(reflection, eye, active);
  }
  pointer.position.set(view.zoneX, view.zoneY + 1.7, view.zoneZ);

  label.visible = next.visible = view.warnRemainingMs != null;
  if (next.visible) {
    const y = view.nextY ?? view.zoneY;
    next.position.set(view.nextX, y + RING_LIFT_M, view.nextZ);
    conformToFloor(next, view.nextX, view.nextZ, y, getFloorY);
    label.position.set(view.nextX, y + 0.8, view.nextZ);
    next.material.opacity = 0.86 + 0.14 * Math.sin(nowMs * 0.008);
  }
}
