// blueLightVisuals.js — the world side of MODE-01: a cyan floor ring while the zone scores,
// an amber ghost ring on the NEXT target during the warn lead.
//
// Two meshes, built once on the first Blue Light frame and reused for the rest of the
// session (no per-frame allocation, no per-round rebuild). The ring is a plain
// MeshBasicMaterial — it is not part of the cart material traverse (frozen by AGENTS.md)
// and it takes no lighting, so an arena's exposure budget cannot swallow it.
//
// Wave 1 verifies the WebGL path only; the WebGPU Ultra pipeline renders this as a regular
// scene mesh and is unverified until a parity capture exists.

import * as THREE from "three";

const ZONE_COLOR = 0x22e6ff; // --color-cyan, the Living Store's default accent
const WARN_COLOR = 0xffb020; // charged-boost gold, already used for "about to happen"
const RING_LIFT_M = 0.06; // above the sampled floor so it never z-fights the deck
const RING_SEGMENTS = 96;

/** @type {THREE.Group | null} */
let _group = null;
/** @type {THREE.Mesh | null} */
let _edge = null;
/** @type {THREE.Mesh | null} */
let _disc = null;
/** @type {THREE.Mesh | null} */
let _next = null;
/** @type {THREE.MeshBasicMaterial | null} */
let _edgeMat = null;
/** @type {THREE.MeshBasicMaterial | null} */
let _discMat = null;
/** @type {THREE.MeshBasicMaterial | null} */
let _nextMat = null;
let _builtRadius = -1;

/**
 * @param {THREE.Scene | null | undefined} scene
 * @param {number} radiusM
 * @returns {void}
 */
function build(scene, radiusM) {
  if (_group || !scene) return;
  const outer = radiusM;
  const inner = Math.max(0.1, radiusM - 0.22);

  _group = new THREE.Group();
  _group.name = "blueLightZone";
  _group.visible = false;
  _group.renderOrder = 3;

  _edgeMat = new THREE.MeshBasicMaterial({
    color: ZONE_COLOR,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  _edge = new THREE.Mesh(new THREE.RingGeometry(inner, outer, RING_SEGMENTS), _edgeMat);
  _edge.rotation.x = -Math.PI / 2;

  _discMat = new THREE.MeshBasicMaterial({
    color: ZONE_COLOR,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  _disc = new THREE.Mesh(new THREE.CircleGeometry(inner, RING_SEGMENTS), _discMat);
  _disc.rotation.x = -Math.PI / 2;

  _nextMat = new THREE.MeshBasicMaterial({
    color: WARN_COLOR,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  _next = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(0.1, inner), outer, RING_SEGMENTS),
    _nextMat,
  );
  _next.rotation.x = -Math.PI / 2;
  _next.visible = false;

  _group.add(_edge);
  _group.add(_disc);
  _group.add(_next);
  scene.add(_group);
  _builtRadius = radiusM;
}

/**
 * Conform a horizontal Ring/Circle geometry to the sampled drive surface. Local +Z becomes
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
 * @param {{ zoneX: number, zoneY: number, zoneZ: number, warnRemainingMs: number | null,
 *   nextX: number, nextY?: number, nextZ: number } | null} view
 * @param {THREE.Scene | null | undefined} scene
 * @param {number} nowMs performance.now()
 * @param {number} radiusM
 * @param {(x: number, z: number) => number | null} [getFloorY]
 * @returns {void}
 */
export function updateBlueLightVisuals(view, scene, nowMs, radiusM, getFloorY) {
  if (!view || !scene) {
    if (_group) _group.visible = false;
    return;
  }
  build(scene, radiusM);
  if (!_group) return;
  // * An arena swap can hand us a fresh scene; keep the ring parented to the live one.
  if (_group.parent !== scene) scene.add(_group);

  // * A live arena swap rebuilds the ring at the new radius (one-shot, not per frame).
  if (Math.abs(_builtRadius - radiusM) > 0.01) {
    disposeBlueLightVisuals(scene);
    build(scene, radiusM);
    if (!_group) return;
  }

  _group.visible = true;
  _edge.position.set(view.zoneX, view.zoneY + RING_LIFT_M, view.zoneZ);
  _disc.position.copy(_edge.position);
  conformToFloor(_edge, view.zoneX, view.zoneZ, view.zoneY, getFloorY);
  conformToFloor(_disc, view.zoneX, view.zoneZ, view.zoneY, getFloorY);

  // * Gentle breathing so a stationary ring still reads as "live".
  const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.004);
  if (_edgeMat) _edgeMat.opacity = 0.72 + pulse * 0.28;
  if (_discMat) _discMat.opacity = 0.05 + pulse * 0.04;
  if (_edgeMat) _edgeMat.color.setHex(ZONE_COLOR);
  if (_discMat) _discMat.color.setHex(ZONE_COLOR);

  const hasNext = view.warnRemainingMs != null;
  if (_next) {
    _next.visible = hasNext;
    if (hasNext) {
      const nextY = view.nextY ?? view.zoneY;
      _next.position.set(view.nextX, nextY + RING_LIFT_M, view.nextZ);
      conformToFloor(_next, view.nextX, view.nextZ, nextY, getFloorY);
      // * Fast blink for the last seconds of the lead — urgency without a new sound.
      const blink = 0.5 + 0.5 * Math.sin(nowMs * 0.012);
      if (_nextMat) _nextMat.opacity = 0.25 + blink * 0.45;
    }
  }
}

/**
 * Remove the ring from the scene and free its geometry (called on a radius change).
 * @param {THREE.Scene | null | undefined} scene
 * @returns {void}
 */
function disposeBlueLightVisuals(scene) {
  if (!_group) return;
  if (scene) scene.remove(_group);
  _edge?.geometry.dispose();
  _disc?.geometry.dispose();
  _next?.geometry.dispose();
  _edgeMat?.dispose();
  _discMat?.dispose();
  _nextMat?.dispose();
  _group = null;
  _edge = null;
  _disc = null;
  _next = null;
  _edgeMat = null;
  _discMat = null;
  _nextMat = null;
  _builtRadius = -1;
}
