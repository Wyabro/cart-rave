/**
 * camera.js — Third-person chase camera follow (behind the local cart),
 * plus a cinematic fly-over camera used during the pre-round countdown.
 */

import * as THREE from "three";
import { RAPIER } from "./physics/rapierInstance.js";

// * Single reusable ray for camera-wall avoidance — lazily created once RAPIER is ready.
let _cameraRay = null;

// * Scratch look matrix for the death camera pan — reused every updateDeathCamera() call.
const _deathCamLookMat = new THREE.Matrix4();

/**
 * Camera controller modes.
 * @readonly
 * @enum {string}
 */
export const CameraMode = {
  FOLLOW: "follow",
  CINEMATIC_COUNTDOWN: "cinematic_countdown",
  CINEMATIC_PODIUM: "cinematic_podium",
  DEATH: "death",
};

/** @typedef {{
 *   followBack: number,
 *   followUp: number,
 *   lookAhead: number,
 *   lookUp: number,
 *   positionDamping: number,
 *   rotationDamping: number,
 *   snapDistance: number,
 * }} CameraFollowConfig */

/**
 * Tuning for the cinematic countdown fly-over.
 * @typedef {{
 *   radius: number,
 *   height: number,
 *   startAngle: number,
 *   angularSpeed: number,
 *   lookTargetY: number,
 * }} CinematicCountdownConfig */

/** @typedef {{
 *   pos: THREE.Vector3,
 *   quat: THREE.Quaternion,
 *   playerQuat: THREE.Quaternion,
 *   playerPosition: THREE.Vector3,
 *   targetSlot: number,
 *   forwardWorld: THREE.Vector3,
 *   desiredPos: THREE.Vector3,
 *   desiredLook: THREE.Vector3,
 *   up: THREE.Vector3,
 *   worldUp: THREE.Vector3,
 *   cartUp: THREE.Vector3,
 *   rayDir: THREE.Vector3,
 *   rayOrigin: THREE.Vector3,
 *   lookMat: THREE.Matrix4,
 *   desiredQuat: THREE.Quaternion,
 *   resetOnFollow: boolean,
 *   launchHold: number,
 *   launchHeading: THREE.Vector3,
 * }} CameraFollowState */

/**
 * Exponential damping factor for frame-rate-independent smoothing.
 * @param {number} lambda Damping rate (1/s).
 * @param {number} dt Frame delta (seconds).
 * @returns {number} Interpolation alpha in [0, 1].
 */
function dampFactor(lambda, dt) {
  return 1 - Math.exp(-lambda * dt);
}

/**
 * Allocates smoothed follow state and scratch buffers for chase camera updates.
 * @param {THREE.PerspectiveCamera} camera Camera whose initial pose seeds follow state.
 * @returns {CameraFollowState}
 */
function createCameraFollowState(camera) {
  return {
    pos: camera.position.clone(),
    resetOnFollow: false,
    launchHold: 0,
    launchHeading: new THREE.Vector3(),
    quat: camera.quaternion.clone(),
    playerQuat: new THREE.Quaternion(),
    playerPosition: new THREE.Vector3(),
    targetSlot: -1,
    forwardWorld: new THREE.Vector3(),
    desiredPos: new THREE.Vector3(),
    desiredLook: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
    worldUp: new THREE.Vector3(0, 1, 0),
    cartUp: new THREE.Vector3(0, 1, 0),
    rayDir: new THREE.Vector3(),
    rayOrigin: new THREE.Vector3(),
    lookMat: new THREE.Matrix4(),
    desiredQuat: new THREE.Quaternion(),
  };
}

/**
 * Binds follow state and tuning to a camera instance. Call once after the camera is created.
 * @param {THREE.PerspectiveCamera} camera
 * @param {CameraFollowConfig} cameraConfig Typically `CONFIG.camera`.
 */
export function initCameraFollow(camera, cameraConfig) {
  camera.userData.followState = createCameraFollowState(camera);
  camera.userData.followConfig = cameraConfig;
  camera.userData.cameraMode = CameraMode.FOLLOW;
  camera.userData.cinematicState = null;
}

/** @param {string} levelId */
export function shouldLimitCameraPitch(levelId) {
  return levelId === "zanzibar" || levelId === "classicRecord";
}

/**
 * Updates third-person chase camera behind the local cart using exponential damping and snap-on-teleport.
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ slotIndex?: number, collider?: { handle: number }, body?: { handle: number, linvel?: () => {x:number,z:number} } } | null | undefined} localCart Followed driver or spectator target. Provides speed and wall raycast exclusions.
 * @param {number} dt Frame delta (seconds).
 * @param {{ x: number, y: number, z: number }} playerPos Pre-fetched cart translation for this frame.
 * @param {{ x: number, y: number, z: number, w: number }} playerRot Pre-fetched cart rotation for this frame.
 * @param {import("@dimforge/rapier3d").World | null | undefined} [physicsWorld] Rapier world for camera-wall raycasts.
 * @param {boolean} [steady] Keep pitch and roll independent of the cart.
 * @param {boolean} [limitPitch] Keep the chase view above the deck during ramps and impacts.
 */
export function updateCamera(camera, localCart, dt, playerPos, playerRot, physicsWorld, steady = false, limitPitch = false) {
  const followState = camera.userData.followState;
  const followConfig = camera.userData.followConfig;
  if (!followState || !followConfig || !playerPos || !playerRot) return;
  followState.targetSlot = localCart?.slotIndex ?? -1;

  const {
    playerQuat,
    playerPosition,
    forwardWorld,
    desiredPos,
    desiredLook,
    up,
    worldUp,
    cartUp,
    rayDir,
    rayOrigin,
    lookMat,
    desiredQuat,
    pos,
    quat,
  } = followState;

  playerQuat.set(playerRot.x, playerRot.y, playerRot.z, playerRot.w);
  forwardWorld.set(0, 0, -1).applyQuaternion(playerQuat);
  cartUp.set(0, 1, 0).applyQuaternion(playerQuat);

  // Carry the chase offset with a launched cart. Ordinary driving and nitro
  // stay below this threshold. Never derive the horizon from a tumbling cart.
  const velocity = localCart?.body?.linvel?.();
  const launched = velocity && velocity.x ** 2 + velocity.z ** 2 > 42 ** 2;
  const heading = followState.launchHeading;
  const teleported = playerPosition.distanceToSquared(playerPos) > followConfig.snapDistance ** 2;
  if (followState.resetOnFollow || teleported) {
    heading.set(0, 0, 0);
    followState.launchHold = 0;
  } else if (launched || (limitPitch && !steady && cartUp.y < 0.5)) {
    if (!heading.lengthSq()) {
      heading.set(0, 0, -1).applyQuaternion(quat);
      heading.y = 0;
      heading.normalize();
    }
    followState.launchHold = 0.18;
  }
  if (heading.lengthSq()) {
    if (!launched) followState.launchHold = Math.max(0, followState.launchHold - dt);
    if (followState.launchHold === 0 && cartUp.y > 0.8) {
      // Orbit back along the short arc instead of cutting through the cart.
      const yaw = Math.atan2(heading.z * forwardWorld.x - heading.x * forwardWorld.z,
        heading.x * forwardWorld.x + heading.z * forwardWorld.z);
      if (Math.abs(yaw) <= 7 * dt) heading.set(0, 0, 0);
      else heading.applyAxisAngle(worldUp, Math.sign(yaw) * 7 * dt);
    }
    if (heading.lengthSq()) {
      forwardWorld.copy(heading);
      pos.x += playerPos.x - playerPosition.x;
      pos.y += playerPos.y - playerPosition.y;
      pos.z += playerPos.z - playerPosition.z;
    }
  }
  playerPosition.set(playerPos.x, playerPos.y, playerPos.z);

  if (steady) {
    // Use yaw only. Near vertical, retain the view heading instead of amplifying noise.
    if (Math.abs(forwardWorld.y) > 0.95) forwardWorld.set(0, 0, -1).applyQuaternion(quat);
    forwardWorld.y = 0;
    forwardWorld.normalize();
  } else if (limitPitch && forwardWorld.y > 0.18) {
    // A nose-up cart otherwise puts the chase point below the deck.
    // Keep yaw and the full boom length. Leave shallow slopes unchanged.
    if (forwardWorld.y > 0.95) forwardWorld.set(0, 0, -1).applyQuaternion(quat);
    forwardWorld.y = 0;
    forwardWorld.setLength(Math.sqrt(1 - 0.18 ** 2));
    forwardWorld.y = 0.18;
  }

  desiredPos
    .copy(playerPosition)
    .addScaledVector(forwardWorld, -followConfig.followBack);
  desiredPos.y += followConfig.followUp + (steady ? 2.5 : 0);

  desiredLook
    .copy(playerPosition)
    .addScaledVector(forwardWorld, followConfig.lookAhead);
  desiredLook.y += followConfig.lookUp;

  // Blend cart up with world up to avoid gimbal lock when airborne or inverted.
  up.copy(worldUp);
  if (!steady && !heading.lengthSq()) up.lerp(cartUp, 0.2).normalize();

  // Pull camera in when arena geometry blocks the chase offset.
  if (physicsWorld && followConfig.followBack > 0) {
    // Start above/ahead of the cart center so the ray does not self-hit the cart body.
    rayOrigin
      .copy(playerPosition)
      .addScaledVector(up, 1.2)
      .addScaledVector(forwardWorld, 0.4);
    rayDir.subVectors(desiredPos, rayOrigin);
    const maxDist = rayDir.length();
    const minValidHit = 1.5;
    if (maxDist > 1e-4) {
      rayDir.multiplyScalar(1 / maxDist);
      if (!_cameraRay) _cameraRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
      _cameraRay.origin.x = rayOrigin.x;
      _cameraRay.origin.y = rayOrigin.y;
      _cameraRay.origin.z = rayOrigin.z;
      _cameraRay.dir.x = rayDir.x;
      _cameraRay.dir.y = rayDir.y;
      _cameraRay.dir.z = rayDir.z;
      // * Pass the Collider / RigidBody OBJECTS — Rapier's castRay reads `.handle` off
      // * them internally (`filterExcludeCollider ? filterExcludeCollider.handle : null`).
      // * Passing raw handle numbers makes the exclusion inert ((number).handle is
      // * undefined), so the target cart could occlude its own camera. These carry only a
      // * `{ handle }` shape in our types, hence the `any` cast at the Rapier boundary.
      const excludeCollider = /** @type {any} */ (localCart?.collider ?? undefined);
      const excludeRigidBody = /** @type {any} */ (localCart?.body ?? undefined);
      const hit = physicsWorld.castRay(
        _cameraRay,
        maxDist,
        true,
        RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
        undefined,
        excludeCollider,
        excludeRigidBody,
      );
      // * Accept any hit; floor distance at minValidHit so near-field noise (floor lip,
      // * self-grazing after exclude) cannot pull the camera inside ~1.5m. The old
      // * `toi >= minValidHit` gate ignored close walls entirely and left desiredPos at
      // * full chase offset through geometry when pinned ~1m from a surface.
      if (hit) {
        const hitDist = Math.max(minValidHit, hit.timeOfImpact - 0.3);
        if (hitDist < maxDist) {
          desiredPos.copy(rayOrigin).addScaledVector(rayDir, hitDist);
        }
      }
    }
  }

  lookMat.lookAt(desiredPos, desiredLook, up);
  desiredQuat.setFromRotationMatrix(lookMat);

  if (followState.resetOnFollow || pos.distanceTo(desiredPos) > followConfig.snapDistance) {
    followState.resetOnFollow = false;
    pos.copy(desiredPos);
    quat.copy(desiredQuat);
  } else {
    const posAlpha = dampFactor(followConfig.positionDamping, dt);
    const rotAlpha = dampFactor(followConfig.rotationDamping, dt);
    pos.lerp(desiredPos, posAlpha);
    quat.slerp(desiredQuat, rotAlpha);
  }

  camera.position.copy(pos);
  camera.quaternion.copy(quat);
}

// Measured in cart-root metres. Match the tilted basket, rear handle and wheel
// rows separately so a view over the rim or between wheels can stay clear.
const cartBounds = [
  new THREE.Box3(new THREE.Vector3(-.87, -.5, -1.32), new THREE.Vector3(.87, .95, 1.19)),
  new THREE.Box3(new THREE.Vector3(-.9, .95, .96), new THREE.Vector3(.9, 1.26, 1.29)),
  new THREE.Box3(new THREE.Vector3(-1.14, -1.4, -1.24), new THREE.Vector3(-.43, -.37, 1.24)),
  new THREE.Box3(new THREE.Vector3(.43, -1.4, -1.24), new THREE.Vector3(1.14, -.37, 1.24)),
];
const cargoBounds = new THREE.Box3(new THREE.Vector3(-.75, .94, -.8), new THREE.Vector3(.75, 1.29, .8));
const toCart = new THREE.Matrix4();
const sight = new THREE.Ray();
const contact = new THREE.Vector3();
const blockerHoldMs = 90;
const blockerExitRadius = 2.8;

/** @param {THREE.Box3} box @param {number} lengthSq */
function blocksView(box, lengthSq) {
  return box.containsPoint(sight.origin) ||
    (sight.intersectBox(box, contact) !== null && contact.distanceToSquared(sight.origin) < lengthSq);
}

/**
 * Use the actual smoothed eye and the synced meshes, including remote interpolation.
 * The renderer restores only these roots after drawing this frame.
 * @param {THREE.PerspectiveCamera} camera
 * @param {Array<{mesh?: THREE.Object3D, lifeCargoPoints?: number} | null>} carts
 * @param {THREE.Object3D[]} hidden
 * @param {number} [now] Monotonic render time in milliseconds.
 */
export function hideCameraBlockers(camera, carts, hidden, now = performance.now()) {
  const follow = camera.userData.followState;
  const target = carts[follow?.targetSlot]?.mesh;
  if (camera.userData.cameraMode !== CameraMode.FOLLOW || !target?.visible) {
    if (follow) follow.blockerUntil = null;
    return;
  }
  if (!follow.blockerUntil || follow.blockerSlot !== follow.targetSlot) {
    follow.blockerSlot = follow.targetSlot;
    follow.blockerUntil = new WeakMap();
  }
  const until = follow.blockerUntil;
  const segment = camera.position.distanceTo(target.position);
  for (const cart of carts) {
    const mesh = cart?.mesh;
    if (!mesh || mesh === target) continue;
    // Skip distant rivals before inverting their transforms.
    if (!mesh.visible || camera.position.distanceToSquared(mesh.position) > (segment + 3) ** 2) {
      until.delete(mesh);
      continue;
    }
    // Transform the finite camera-to-driver segment into the rival's frame
    // so the test follows its tilt without scanning any model geometry.
    toCart.copy(mesh.matrixWorld).invert();
    sight.origin.copy(camera.position).applyMatrix4(toCart);
    sight.direction.copy(target.position).applyMatrix4(toCart).sub(sight.origin);
    const lengthSq = sight.direction.lengthSq();
    if (lengthSq < 1e-8) continue;
    sight.direction.normalize();
    let blocked = (cart.lifeCargoPoints ?? 0) > 0 && blocksView(cargoBounds, lengthSq);
    for (let i = 0; !blocked && i < cartBounds.length; i++) blocked = blocksView(cartBounds[i], lengthSq);
    if (blocked) until.set(mesh, now + blockerHoldMs);
    else {
      // A tumbling basket can still fill the screen after its wheels clear
      // the center line. Only extend a real hit, and only near that segment.
      if (now >= (until.get(mesh) ?? 0)) continue;
      const along = THREE.MathUtils.clamp(-sight.origin.dot(sight.direction), 0, Math.sqrt(lengthSq));
      if (sight.at(along, contact).lengthSq() > blockerExitRadius ** 2) {
        until.delete(mesh);
        continue;
      }
    }
    hidden.push(mesh);
    mesh.visible = false;
  }
}

// === Cinematic countdown camera ===

const DEFAULT_CINEMATIC_CONFIG = {
  radius: 28,
  height: 14,
  startAngle: 0,
  // * CAM-OPEN-1: -15% from 0.6. The opening orbit is the only look at the arena a
  // * player gets before the fight starts; at 0.6 rad/s it read as a swing-past.
  // * Podium has its own config (DEFAULT_PODIUM_CONFIG) and is untouched.
  angularSpeed: 0.51,
  lookTargetY: 1.5,
};

/**
 * Allocates cinematic fly-over scratch state.
 * @param {THREE.PerspectiveCamera} camera
 * @param {CinematicCountdownConfig} config
 * @returns {{
 *   config: CinematicCountdownConfig,
 *   angle: number,
 *   lookTarget: THREE.Vector3,
 *   desiredPos: THREE.Vector3,
 *   lookMat: THREE.Matrix4,
 *   desiredQuat: THREE.Quaternion,
 *   podiumTargetPos?: THREE.Vector3,
 * } | null}
 */
function createCinematicState(camera, config) {
  // ! Without a valid follow state, the cinematic-to-follow handoff cannot seed
  // ! the follow pose; refuse to start so the caller falls back to follow mode.
  if (!camera.userData.followState) return null;
  return {
    config,
    angle: config.startAngle,
    lookTarget: new THREE.Vector3(0, config.lookTargetY, 0),
    desiredPos: new THREE.Vector3(),
    lookMat: new THREE.Matrix4(),
    desiredQuat: new THREE.Quaternion(),
    podiumTargetPos: /** @type {THREE.Vector3 | undefined} */ (undefined),
  };
}

/**
 * Switches the camera into cinematic countdown mode and begins a fly-over orbit.
 * Call when the round enters the COUNTDOWN phase.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {Partial<CinematicCountdownConfig>} [configOverrides]
 */
export function beginCinematicCountdown(camera, configOverrides) {
  if (!camera) return;
  const config = { ...DEFAULT_CINEMATIC_CONFIG, ...configOverrides };
  const state = createCinematicState(camera, config);
  if (!state) return;

  // * Seed orbit angle from the camera's current XZ bearing so the fly-over
  // * begins from wherever the chase camera happened to be, avoiding a hard cut.
  const cur = camera.position;
  state.angle = Math.atan2(cur.z, cur.x) || config.startAngle;

  // * Cinematics take exclusive control — drop any death-cam residue so the
  // * frame loop cannot fall back to DEATH while mode is countdown.
  camera.userData.deathState = null;
  camera.userData.cameraMode = CameraMode.CINEMATIC_COUNTDOWN;
  camera.userData.cinematicState = state;
}

/**
 * A representative pose along the countdown fly-over orbit — any single point works, since
 * the whole circle shares the same radius/height framing — for the shader/composer warm-up
 * pass to render from once before the countdown camera ever shows it live for real. That
 * hard-cut to a wide, high, previously-never-rendered vantage point is what was stalling the
 * countdown (new shader variants / draw calls only that framing exercises). Pure: does not
 * touch `camera` or its `userData`.
 * @param {Partial<CinematicCountdownConfig>} [configOverrides]
 * @returns {{ position: THREE.Vector3, lookAt: THREE.Vector3 }}
 */
export function getCinematicCountdownWarmupPose(configOverrides) {
  const config = { ...DEFAULT_CINEMATIC_CONFIG, ...configOverrides };
  const position = new THREE.Vector3(
    Math.cos(config.startAngle) * config.radius,
    config.height,
    Math.sin(config.startAngle) * config.radius,
  );
  const lookAt = new THREE.Vector3(0, config.lookTargetY, 0);
  return { position, lookAt };
}

// * Shared world-up / aim scratch for cinematic look matrices — avoid per-frame alloc.
const _cinematicUp = new THREE.Vector3(0, 1, 0);
const _cinematicAim = new THREE.Vector3();

/**
 * Updates the cinematic fly-over. Orbits the arena center on a fixed-radius
 * circle at a constant angular rate, looking at the center.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {number} dt Frame delta (seconds).
 */
export function updateCinematicCountdown(camera, dt) {
  const state = camera.userData.cinematicState;
  if (!state) return;
  const { config, lookTarget, desiredPos, lookMat, desiredQuat } = state;

  state.angle += config.angularSpeed * dt;

  desiredPos.set(
    Math.cos(state.angle) * config.radius,
    config.height,
    Math.sin(state.angle) * config.radius,
  );

  lookMat.lookAt(desiredPos, lookTarget, _cinematicUp);
  desiredQuat.setFromRotationMatrix(lookMat);

  // * Direct copy (no damping) — the slow orbit rate keeps motion smooth, and
  // * the follow state's damped lerp will absorb the pose gap on handoff.
  camera.position.copy(desiredPos);
  camera.quaternion.copy(desiredQuat);
}

/**
 * Exits cinematic mode and returns to follow mode. Seeds the follow state with
 * the camera's current cinematic pose so the existing damped lerp naturally
 * blends back to the standard chase position over ~0.5s (positionDamping=10,
 * rotationDamping=12 at 60fps converge ~99% within that window).
 *
 * Call when the round transitions to PLAYING (GO!).
 *
 * @param {THREE.PerspectiveCamera} camera
 */
export function endCinematicCountdown(camera) {
  if (!camera) return;
  const followState = camera.userData.followState;
  if (followState) {
    // * Seed the follow buffers with the live cinematic pose. The next
    // * updateCamera call computes a fresh desiredPos from the cart and the
    // * damped lerp pulls pos/quat toward it — this is the smooth handoff.
    followState.pos.copy(camera.position);
    followState.quat.copy(camera.quaternion);
  }
  camera.userData.cameraMode = CameraMode.FOLLOW;
  camera.userData.cinematicState = null;
  camera.userData.deathState = null;
}

/**
 * Pure winner-cam duration before the results UI is allowed to cover the shot.
 * Kept on the camera module so UI + round flow share one source of truth.
 * Purely local presentation — never transmitted, safe to tune without netcode
 * impact. Any player input during the shot skips straight to results (main.js).
 */
// * FEEL-1 (2026-07-14): 2400→3000 — a longer, more triumphant victory hold before
// * the results panel covers the shot (Wyatt). Any input still skips to results.
export const PODIUM_WINNER_CAM_MS = 3000;

const DEFAULT_PODIUM_CONFIG = {
  radius: 6.0,
  height: 1.8,
  startAngle: 0,
  // * ~0.4 rad/s ≈ 69° over PODIUM_WINNER_CAM_MS — a readable victory arc; the
  // * orbit keeps drifting behind the results panel afterward.
  angularSpeed: 0.4,
  lookTargetY: 0.8,
};

/**
 * Switches camera into cinematic victory-lap podium mode orbiting the winning cart (or arena center).
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ x: number, y: number, z: number }} [targetPos]
 * @param {Partial<CinematicCountdownConfig>} [configOverrides]
 */
export function beginCinematicPodium(camera, targetPos, configOverrides) {
  if (!camera) return;
  const config = { ...DEFAULT_PODIUM_CONFIG, ...configOverrides };
  const state = createCinematicState(camera, config);
  if (!state) return;

  const cur = camera.position;
  const tx = targetPos?.x ?? 0;
  const ty = targetPos?.y ?? 0;
  const tz = targetPos?.z ?? 0;
  state.angle = Math.atan2(cur.z - tz, cur.x - tx) || config.startAngle;
  state.podiumTargetPos = new THREE.Vector3(tx, ty, tz);

  // * Same exclusive-control rule as countdown — death residue cannot steal the shot.
  camera.userData.deathState = null;
  camera.userData.cameraMode = CameraMode.CINEMATIC_PODIUM;
  camera.userData.cinematicState = state;
}

/**
 * Re-aims the podium orbit center (e.g. when the winner slot resolves late on clients).
 * No-op when not in podium mode.
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ x: number, y: number, z: number }} targetPos
 */
export function setCinematicPodiumTarget(camera, targetPos) {
  const state = camera?.userData?.cinematicState;
  if (!state || camera.userData.cameraMode !== CameraMode.CINEMATIC_PODIUM) return;
  if (!targetPos) return;
  if (!state.podiumTargetPos) state.podiumTargetPos = new THREE.Vector3();
  state.podiumTargetPos.set(targetPos.x ?? 0, targetPos.y ?? 0, targetPos.z ?? 0);
}

/**
 * Updates the low-angle cinematic podium orbit around the winning cart.
 * @param {THREE.PerspectiveCamera} camera
 * @param {number} dt Frame delta (seconds).
 */
export function updateCinematicPodium(camera, dt) {
  const state = camera.userData.cinematicState;
  if (!state) return;
  const { config, lookTarget, desiredPos, lookMat, desiredQuat, podiumTargetPos } = state;
  const center = podiumTargetPos || lookTarget;

  state.angle += config.angularSpeed * dt;

  desiredPos.set(
    center.x + Math.cos(state.angle) * config.radius,
    center.y + config.height,
    center.z + Math.sin(state.angle) * config.radius,
  );

  _cinematicAim.set(center.x, center.y + config.lookTargetY, center.z);
  lookMat.lookAt(desiredPos, _cinematicAim, _cinematicUp);
  desiredQuat.setFromRotationMatrix(lookMat);

  camera.position.copy(desiredPos);
  camera.quaternion.copy(desiredQuat);
}

// === Death camera ===

/**
 * Switches the camera into death mode. The camera carries a fraction of its
 * forward momentum, gently decelerating to a stop over ~300ms while beginning
 * a smooth pan toward the death look target (the explosion center). Call when
 * the local cart's `isShattering` flag becomes true.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ x: number, y: number, z: number }} deathWorldPos World-space center of the explosion.
 * @param {number | null} [waterY] Surface height for underwater knockouts.
 */
export function beginDeathCamera(camera, deathWorldPos, waterY = null) {
  if (!camera) return;
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const lookTarget = new THREE.Vector3(deathWorldPos.x, deathWorldPos.y, deathWorldPos.z);
  const driftEndPos = camera.position.clone().addScaledVector(forward, 2.5);
  if (waterY != null && deathWorldPos.y < waterY) {
    // Frame the surface splash from above, outside the expanding flash.
    lookTarget.y = waterY;
    driftEndPos.copy(camera.position).sub(lookTarget);
    driftEndPos.y = 0;
    driftEndPos.clampLength(10, 20).add(lookTarget);
    driftEndPos.y = Math.max(camera.position.y, waterY + 8);
  }
  camera.userData.cameraMode = CameraMode.DEATH;
  camera.userData.deathState = {
    startPos: camera.position.clone(),
    driftEndPos,
    lookTarget,
    startQuat: camera.quaternion.clone(),
    startMs: performance.now(),
    driftDurationMs: 300,
    panDurationMs: 800,
  };
}

/**
 * Updates the death camera each frame. Position gently decelerates from a
 * forward drift to a stop over ~300ms while the look direction smoothly pans
 * from the initial orientation toward the death target over ~800ms.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {number} dt Frame delta in seconds (unused — time-driven via startMs).
 */
export function updateDeathCamera(camera, dt) {
  const state = camera.userData.deathState;
  if (!state) return;

  const elapsed = performance.now() - state.startMs;

  // * Drift: ease-out from startPos to driftEndPos over driftDurationMs.
  const driftProgress = Math.min(1, elapsed / state.driftDurationMs);
  const driftEased = 1 - Math.pow(1 - driftProgress, 3);
  camera.position.lerpVectors(state.startPos, state.driftEndPos, driftEased);

  // * Pan: eased slerp from startQuat toward lookTarget over panDurationMs.
  const panProgress = Math.min(1, elapsed / state.panDurationMs);
  const panEased = 1 - Math.pow(1 - panProgress, 3);

  const lookMat = _deathCamLookMat;
  lookMat.lookAt(camera.position, state.lookTarget, new THREE.Vector3(0, 1, 0));
  const targetQuat = new THREE.Quaternion().setFromRotationMatrix(lookMat);

  camera.quaternion.copy(state.startQuat).slerp(targetQuat, panEased);
}

/**
 * Reset on the next valid chase pose, after camera wall checks.
 *
 * Call when `isShattering` becomes false (doRespawn / cleanupShatter).
 *
 * @param {THREE.PerspectiveCamera} camera
 */
export function endDeathCamera(camera) {
  if (!camera) return;
  const followState = camera.userData.followState;
  if (followState) followState.resetOnFollow = true;
  camera.userData.cameraMode = CameraMode.FOLLOW;
  camera.userData.deathState = null;
}

/**
 * @param {THREE.PerspectiveCamera} camera
 * @returns {string} Current camera mode (see CameraMode).
 */
export function getCameraMode(camera) {
  return camera?.userData?.cameraMode || CameraMode.FOLLOW;
}
