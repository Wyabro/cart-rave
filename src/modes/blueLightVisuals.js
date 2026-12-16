// MODE-01 floor decals. The scoring boundary is the centre of the bright rim.
// Draw textures once. Only terrain or target changes resample the grid.
import * as THREE from "three";

const RING_LIFT_M = 0.06;
const RIM = 448;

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
    fill.addColorStop(0, "rgba(0,203,226,.20)");
    fill.addColorStop(.82, "rgba(0,222,245,.27)");
    fill.addColorStop(1, "rgba(0,248,255,.52)");
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowColor = "#00ffff";
    ctx.shadowBlur = 28;
    ctx.lineWidth = 15;
    ctx.strokeStyle = "#00faff";
    ctx.stroke();
    ctx.shadowBlur = 9;
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#d6ffff";
    ctx.stroke();
    ctx.fillStyle = "#49ffff";
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      for (const x of [-28, -7, 14]) {
        ctx.beginPath();
        ctx.moveTo(x, -426);
        ctx.lineTo(x + 13, -426);
        ctx.lineTo(x + 26, -405);
        ctx.lineTo(x + 13, -384);
        ctx.lineTo(x, -384);
        ctx.lineTo(x + 13, -405);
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
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// One transparent strip around the rim. The vertical fade leaves the road visible.
function lightShafts(radius) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const fade = ctx.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, "rgba(0,255,255,0)");
  fade.addColorStop(1, "rgba(0,255,255,.55)");
  ctx.fillStyle = fade;
  ctx.fillRect(58, 0, 12, 128);
  ctx.globalAlpha = .25;
  ctx.fillRect(48, 0, 32, 128);
  const map = texture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = 16;
  const geo = new THREE.CylinderGeometry(radius, radius, 2.4, 96, 1, true);
  geo.translate(0, 1.2, 0);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    forceSinglePass: true, blending: THREE.AdditiveBlending,
  }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function build(scene, radius) {
  const beams = lightShafts(radius);
  const active = floorMesh(radius, false);
  const next = floorMesh(radius, true);
  const pointer = marker(false);
  const label = marker(true);
  const group = new THREE.Group();
  group.name = "blueLightZone";
  group.renderOrder = 3;
  group.add(active, beams, next, pointer, label);
  scene.add(group);
  return { group, beams, active, next, pointer, label, radius };
}

/** @type {ReturnType<typeof build> | null} */
let zone = null;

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
    // Cylinder UVs run from zero at the deck to one at the top.
    const lift = mesh.geometry.type === "CylinderGeometry" ? mesh.geometry.attributes.uv.getY(i) * 2.4 : 0;
    attr.setZ(i, lift + (Number.isFinite(floorY) ? floorY - centreY : 0));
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
 * @param {{ personalInside?: boolean, zoneX: number, zoneY: number, zoneZ: number, warnRemainingMs: number | null,
 *   nextX: number, nextY?: number, nextZ: number } | null} view
 * @param {THREE.Scene | null | undefined} scene
 * @param {number} nowMs performance.now()
 * @param {number} radiusM
 * @param {(x: number, z: number) => number | null} [getFloorY]
 * @returns {void}
 */
export function updateBlueLightVisuals(view, scene, nowMs, radiusM, getFloorY) {
  if (!view || !scene) {
    if (zone) zone.group.visible = false;
    return;
  }
  if (zone && Math.abs(zone.radius - radiusM) > 0.01) {
    zone.group.removeFromParent();
    for (const item of [zone.active, zone.beams, zone.next, zone.pointer, zone.label]) {
      item.material.map.dispose();
      item.material.dispose();
    }
    zone.beams.geometry.dispose();
    zone.active.geometry.dispose();
    zone.next.geometry.dispose();
    zone = null;
  }
  zone ??= build(scene, radiusM);
  const { group, beams, active, next, pointer, label } = zone;
  if (group.parent !== scene) scene.add(group);
  group.visible = true;
  active.position.set(view.zoneX, view.zoneY + RING_LIFT_M, view.zoneZ);
  conformToFloor(active, view.zoneX, view.zoneZ, view.zoneY, getFloorY);
  active.material.opacity = 0.96 + 0.04 * Math.sin(nowMs * 0.004);
  beams.visible = pointer.visible = !view.personalInside;
  if (beams.visible) {
    beams.position.copy(active.position);
    conformToFloor(beams, view.zoneX, view.zoneZ, view.zoneY, getFloorY);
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
