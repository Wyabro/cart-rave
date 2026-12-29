/**
 * Render-only match camera. Each mode produces a position, aim and vertical
 * FOV. One compositor moves between them without interpolating Euler angles.
 */
import { getEffectiveBoostChargeTimeMs, getEffectiveBoostedMaxSpeed } from "./directives/directiveModifiers.js";
import * as THREE from "three";
import { advanceArenaIntro, applyIntroCartPose, composeArenaIntro, createArenaIntro } from "./ui/arenaIntroPaths.js";
import { RAPIER } from "./physics/rapierInstance.js";

export const CameraMode = {
  FOLLOW: "follow",
  CINEMATIC_COUNTDOWN: "cinematic_countdown",
  CINEMATIC_PODIUM: "cinematic_podium",
  DEATH: "death",
};

const { clamp, damp, smoothstep, lerp, DEG2RAD } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);
const IDENTITY = new THREE.Quaternion();
const motionPreference = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const finitePoint = p => Number.isFinite(p?.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const seconds = dt => Number.isFinite(dt) && dt > 0 ? dt : 0;

/** @typedef {typeof import("./config.js").CONFIG.camera} CameraConfig */

/** @param {THREE.PerspectiveCamera} camera @param {CameraConfig} config */
export function initCameraFollow(camera, config) {
  // Each camera gets its own live tuning. Never write debug settings to CONFIG.
  camera.userData.followConfig = { ...config };
  camera.userData.baseFov ??= camera.fov;
  camera.userData.cameraMode = CameraMode.FOLLOW;
  camera.userData.cinematicState = null;
  camera.userData.deathState = null;
  camera.userData.followState = {
    reset: true, steady: false, suddenDeath: false, slot: null,
    elapsed: 0, yaw: 0, pitch: 0, hold: 0,
    charge: 0, boostKick: 0, boostFovPunch: 0, boostAge: 0, boostStrength: 0, boostReleasing: false,
    speed: 0, pace: 0, boost: 0, boostTarget: 0, slip: 0, bank: 0, height: config.baseHeight, lift: 0, fanLift: 0,
    clearance: Infinity, blockedFor: 0, overRamp: false, focus: 10, roll: 0,
    playerPosition: new THREE.Vector3(), anchor: new THREE.Vector3(),
    rim: new THREE.Vector3(), pivot: new THREE.Vector3(), previousPivot: new THREE.Vector3(),
    falling: false, fall: null,
    rotation: new THREE.Quaternion(), forward: new THREE.Vector3(),
    right: new THREE.Vector3(), cartUp: new THREE.Vector3(),
    bias: new THREE.Vector3(), lead: new THREE.Vector3(),
    pos: new THREE.Vector3(), aim: new THREE.Vector3(),
    origin: new THREE.Vector3(), direction: new THREE.Vector3(),
    upperOrigin: new THREE.Vector3(), upperDirection: new THREE.Vector3(),
    kick: new THREE.Vector3(), kickVelocity: new THREE.Vector3(),
    shake: new THREE.Vector2(), shakeDrive: new THREE.Vector2(), shakeRate: 0, contacts: 0,
    punch: 0, punchVelocity: 0, look: new THREE.Matrix4(),
    transition: null,
  };
}

// 1. Follow the horizontal bearing, never the cart's roll. Hold the last
// reliable bearing through a launch or inversion. Return along the short arc.
function trackCart(s, cfg, dt, p, rotation, vx, vz, boost, airborne, limitRampPitch, context) {
  const { arena, floorY } = context;
  s.falling = Number.isFinite(floorY) && p.y < floorY - 1.5;
  if (s.reset || !s.falling) {
    s.fall = null;
    s.rim.copy(p);
  }
  s.pivot.copy(p);
  // Without an arena descriptor the space below the rim is unknown.
  if (s.falling && !arena) {
    s.pivot.sub(s.rim).setY(0).clampLength(0, 2).add(s.rim);
    s.pivot.y = floorY - 1.5;
  }
  const speed = Math.hypot(vx, vz);
  s.rotation.copy(rotation).normalize();
  s.forward.set(0, 0, -1).applyQuaternion(s.rotation);
  s.cartUp.copy(UP).applyQuaternion(s.rotation);
  const unstable = s.cartUp.y < 0.55 || Math.abs(s.forward.y) > 0.85;
  const bearing = Math.atan2(-s.forward.x, -s.forward.z);
  if (s.reset) {
    s.yaw = unstable ? 0 : bearing;
    s.hold = s.bank = s.slip = s.speed = s.pace = s.boost = s.boostTarget = s.pitch = s.lift = s.fanLift = 0;
    s.anchor.copy(s.pivot);
    s.previousPivot.copy(s.pivot);
    s.bias.setScalar(0);
    s.clearance = Infinity;
    s.blockedFor = 0;
    s.overRamp = false;
    s.height = cfg.baseHeight + (s.steady ? 2.5 : 0);
    s.reset = false;
  }
  if (unstable || speed > 42 || s.falling) s.hold = 0.18;
  else s.hold = Math.max(0, s.hold - dt);

  const turn = s.hold > 0 ? 0 : wrap(bearing - s.yaw);
  s.yaw += clamp(damp(0, turn, cfg.rotationDamping, dt), -6.5 * dt, 6.5 * dt);
  const slope = s.steady || s.hold > 0 || airborne ? 0
    : clamp(s.forward.y, -0.16, limitRampPitch ? 0.18 : 0.21);
  s.pitch = damp(s.pitch, slope, 9, dt);
  s.forward.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
  s.right.crossVectors(s.forward, UP);

  // Integrate exponential follow over the segment the cart traveled this
  // frame. Treating it as stationary at the endpoint makes lag vary with dt.
  const h = cfg.positionDamping * dt;
  if (h > 0) {
    const weight = -Math.expm1(-h);
    const previousWeight = weight / h - (1 - weight);
    s.anchor.lerp(s.pivot, weight)
      .addScaledVector(s.previousPivot.sub(s.pivot), previousWeight);
  }
  s.previousPivot.copy(s.pivot);
  // Keep extreme launches in frame.
  s.anchor.sub(s.pivot).clampLength(0, 0.85).add(s.pivot);
  s.playerPosition.copy(p);
  s.height = damp(s.height, cfg.baseHeight + (s.steady ? 2.5 : 0), 8, dt);
  // A quick reading drives the lens and shutter. Its difference from the
  // slower reading measures changes in speed without differentiating 60 Hz samples.
  const target = s.falling ? 0 : smoothstep(speed, 6, getEffectiveBoostedMaxSpeed());
  s.pace = damp(s.pace, target, 12, dt);
  s.speed = damp(s.speed, target, 5, dt);
  // Two equal damping stages. Integrate both over dt so pullback starts
  // and ends with a soft shoulder even on a short tap.
  const goal = boost ? 1 : 0;
  const step = (boost ? 15 : 9) * dt;
  const decay = Math.exp(-step);
  s.boost = goal + (s.boost - goal + step * (s.boostTarget - goal)) * decay;
  s.boostTarget = goal + (s.boostTarget - goal) * decay;
  const lateral = s.hold > 0 ? 0 : vx * s.right.x + vz * s.right.z;
  s.slip = damp(s.slip, clamp(lateral * 0.046, -0.7, 0.7), cfg.lateralLagStiffness, dt);
  const bank = clamp(turn * 3 - lateral * 0.045, -1, 1) * smoothstep(speed, 2, 14);
  s.bank = s.steady || motionPreference?.matches ? 0 : damp(s.bank, bank, 8, dt);
}

// 2. The supplied normal points from the local cart toward the contact.
// The critically damped impulse peaks at t = 1 / rate with displacement
// velocity / (e * rate). Adding velocity preserves continuity on stacked hits.
const RECOIL_RATE = 22;
const MAX_SHAKE = 1.25 * DEG2RAD;
export function kickCamera(camera, nx, ny, nz, strength) {
  const s = camera?.userData?.followState;
  if (!s || s.steady || motionPreference?.matches || !Number.isFinite(strength) || strength <= 0) return;
  if (getCameraMode(camera) !== CameraMode.FOLLOW && getCameraMode(camera) !== CameraMode.DEATH) return;
  const length = Math.hypot(nx, ny, nz);
  if (!Number.isFinite(length)) return;
  if (length < 1e-5) s.direction.copy(s.forward);
  else s.direction.set(nx, ny, nz).divideScalar(length);
  const amplitude = camera.userData.followConfig.impactRecoilScale;
  const unit = Math.E * RECOIL_RATE;
  s.kickVelocity.addScaledVector(s.direction, -strength * unit * amplitude)
    .clampLength(0, 1.5 * unit * amplitude);
  s.punchVelocity = Math.min(s.punchVelocity + strength * unit * 1.35, unit * 2.1);

  // Side hits roll the lens. Front hits and landings pitch it. Vary the
  // rebound period per contact without sampling the simulation's RNG.
  const impulse = strength * amplitude * 0.036;
  s.shakeDrive.x -= s.direction.dot(s.right) * impulse;
  s.shakeDrive.y += (s.direction.y - 0.7 * s.direction.dot(s.forward)) * impulse;
  s.shakeDrive.clampLength(0, Math.sqrt(Math.max(0, MAX_SHAKE ** 2 - s.shake.lengthSq())));
  s.shakeRate = 42 - 6 * Math.abs(s.direction.y) + 2.5 * Math.sin(++s.contacts * 2.4);
}

export function punchBoostCamera(camera, strength) {
  const s = camera?.userData?.followState;
  if (!s || s.steady || motionPreference?.matches || getCameraMode(camera) !== CameraMode.FOLLOW
    || !Number.isFinite(strength)) return;
  // Keep the charge framing on release. The lens opens as the cart stretches.
  s.boostAge = 0;
  s.boostStrength = clamp(strength, 0, 1.2);
  s.boostFovPunch = s.boostKick = 0;
  s.boostReleasing = true;
}

function clearBoost(s) {
  s.charge = s.boostKick = s.boostFovPunch = s.boostAge = 0;
  s.boostReleasing = false;
}

function updateBoostRelease(s, dt, cfg) {
  if (!s.boostReleasing) return;
  s.boostAge += dt;
  const peak = cfg.boostRiseSec;
  const end = peak + 0.28 + 0.1 * s.boostStrength;
  const pulse = smoothstep(s.boostAge, 0, peak) * (1 - smoothstep(s.boostAge, peak, end));
  s.boostKick = (0.15 + 0.16 * s.boostStrength) * pulse;
  s.boostFovPunch = (1.60 + 1.7 * s.boostStrength) * pulse;
  if (s.boostAge >= end) s.boostReleasing = false;
}

function clearImpact(s) {
  clearBoost(s);
  s.kick.setScalar(0);
  s.kickVelocity.setScalar(0);
  s.shake.setScalar(0);
  s.shakeDrive.setScalar(0);
  s.shakeRate = 0;
  s.punch = s.punchVelocity = 0;
}

function applyImpact(s, dt) {
  if (s.steady || motionPreference?.matches) {
    clearImpact(s);
    return 0;
  }
  const decay = Math.exp(-RECOIL_RATE * dt);
  const offset = s.direction.copy(s.kickVelocity).addScaledVector(s.kick, RECOIL_RATE);
  s.kick.addScaledVector(offset, dt).multiplyScalar(decay);
  s.kickVelocity.addScaledVector(offset, -RECOIL_RATE * dt).multiplyScalar(decay);
  const punchRate = s.punchVelocity + RECOIL_RATE * s.punch;
  s.punch = (s.punch + punchRate * dt) * decay;
  s.punchVelocity = (s.punchVelocity - RECOIL_RATE * punchRate * dt) * decay;
  s.pos.add(s.kick);
  if (s.shakeRate) {
    // Rotate each angle/drive pair through the elapsed phase, damping both.
    // A second hit adds drive without snapping the current angle.
    const { shake, shakeDrive } = s;
    const fade = Math.exp(-14 * dt);
    const c = fade * Math.cos(s.shakeRate * dt), k = fade * Math.sin(s.shakeRate * dt);
    const { x, y } = shake;
    shake.multiplyScalar(c).addScaledVector(shakeDrive, k);
    shakeDrive.set(shakeDrive.x * c - x * k, shakeDrive.y * c - y * k);
    if (shake.lengthSq() + shakeDrive.lengthSq() < 1e-10) {
      shake.setScalar(0);
      shakeDrive.setScalar(0);
      s.shakeRate = 0;
    }
  }
  return Math.min(2.1, s.punch);
}

// Interpolate the target and orbit about it. A straight line between
// opposite camera positions would pass through the target and flip the view.
function startBlend(camera, duration, returning = false) {
  const s = camera.userData.followState;
  const offset = new THREE.Vector3(0, 0, s.focus).applyQuaternion(camera.quaternion);
  s.transition = {
    elapsed: 0, duration, fov: camera.fov, roll: s.roll,
    // A guest can receive a respawn before the shatter shot has lifted.
    rise: returning && s.fall ? Math.max(0, s.fall.floorY + 3 - camera.position.y) : 0,
    aim: camera.position.clone().sub(offset),
    angle: Math.atan2(offset.x, offset.z), arc: 0,
    radius: Math.hypot(offset.x, offset.z), height: offset.y,
  };
}

function present(camera, dt, fov, roll = 0, pitch = 0) {
  const s = camera.userData.followState;
  const cfg = camera.userData.followConfig;
  const { pos, aim, transition: t } = s;
  if (t) {
    // A cross-arena respawn needs a longer move than a same-booth return.
    if (!t.elapsed) t.duration = Math.max(t.duration, Math.min(0.75, t.aim.distanceTo(aim) / 85));
    t.elapsed += dt;
    const riseTime = Math.min(.31, t.rise / 90);
    const k = smoothstep(t.elapsed, riseTime, t.duration);
    const delta = s.direction.subVectors(pos, aim);
    const bearing = Math.atan2(delta.x, delta.z);
    // Unwrap the destination too, so steering across ±π cannot reverse the blend.
    t.arc += wrap(bearing - t.angle - t.arc);
    const angle = t.angle + k * t.arc;
    const radius = lerp(t.radius, Math.hypot(delta.x, delta.z), k);
    const height = lerp(t.height, delta.y, k);
    aim.lerpVectors(t.aim, aim, k);
    if (riseTime) aim.y += t.rise * smoothstep(t.elapsed, 0, riseTime) * (1 - k);
    pos.set(Math.sin(angle) * radius, height, Math.cos(angle) * radius).add(aim);
    roll = lerp(t.roll, roll, k);
    fov = lerp(t.fov, fov, k);
    if (k === 1) s.transition = null;
  }
  s.focus = pos.distanceTo(aim);
  s.roll = s.steady || motionPreference?.matches ? 0 : roll;
  camera.position.copy(pos);
  camera.quaternion.setFromRotationMatrix(s.look.lookAt(pos, aim, UP));
  if (pitch) camera.rotateX(pitch);
  if (s.roll) camera.rotateZ(s.roll);
  if (!camera.userData.cinematicState?.onStage) fov = clamp(fov, cfg.minFov - 2.1, cfg.maxFov);
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

// 3. Prefer a nearby rival to the objective. Project onto the horizontal
// plane so an opponent falling through a pit cannot drag the gaze down.
function frameAction(s, cfg, dt, cart, vx, vy, vz, context, airborne) {
  const { anchor, forward, right, pos, aim, lead } = s;
  const { nearEdge, carts, zone } = context;
  s.lift = damp(s.lift, airborne ? 1 : nearEdge ? 0.72 : 0, 6, dt);

  let dx = 0, dz = 0, nearest = 8 ** 2;
  if (carts) {
    for (const other of carts) {
      if (!other || other === cart || other.isShattering || other.isSuddenDeathSpectator || other.respawnAtMs) continue;
      const p = other.mesh?.position;
      if (!finitePoint(p) || Math.abs(p.y - anchor.y) > 3) continue;
      const x = p.x - anchor.x, z = p.z - anchor.z;
      const dist = x * x + z * z;
      if (dist >= nearest || x * forward.x + z * forward.z < -1.5) continue;
      nearest = dist;
      dx = x;
      dz = z;
    }
  }
  if (nearest === 64 && zone && Number.isFinite(zone.zoneX) && Number.isFinite(zone.zoneZ)) {
    const x = zone.zoneX - anchor.x, z = zone.zoneZ - anchor.z;
    if (x * forward.x + z * forward.z > 0) {
      dx = x;
      dz = z;
    }
  }
  lead.set(dx, 0, dz).multiplyScalar(0.1).clampLength(0, 0.55);
  if (!s.hold) {
    // A 0.2 s velocity prediction, blended at 12%. Do not steer the view in reverse.
    const ahead = Math.max(0, vx * forward.x + vz * forward.z);
    lead.addScaledVector(forward, ahead * 0.024).addScaledVector(right, s.slip * 0.5);
  }
  lead.clampLength(0, 0.85);
  s.bias.lerp(lead, 1 - Math.exp(-6 * dt));

  // Ease back under acceleration and tip in slightly on the brakes. A cart
  // pinned against a wall cannot sustain the extra distance of a moving boost.
  const surge = s.steady || motionPreference?.matches ? 0 : 0.96 * (s.pace - s.speed);
  const distance = cfg.baseDistance + 0.48 * s.speed + surge + cfg.boostPullback * s.boost * s.pace + s.boostKick
    + cfg.airbornePullback * s.lift;
  pos.copy(anchor).addScaledVector(forward, -distance).addScaledVector(right, -s.slip);
  pos.y += s.height - cfg.baseDistance * s.pitch + 1.45 * s.lift;
  aim.copy(anchor).addScaledVector(forward, cfg.lookAhead).add(s.bias);
  aim.y += cfg.lookAtHeightOffset + cfg.lookAhead * s.pitch - 0.42 * s.lift;
  // Above the Night Shift fan, keep the landing patch and the driver in
  // frame together. Bank jumps and the corner spawns stay in normal chase.
  if (context.arena === "rooftop" && anchor.y > 7) {
    const high = smoothstep(anchor.y, 7, 33);
    pos.addScaledVector(forward, high * (distance - 4.5));
    pos.y += high * 6;
    aim.addScaledVector(forward, high * (1.4 - cfg.lookAhead));
    aim.y -= high * 1.2;
  }
  // The landing patch leaves the frame halfway through a fan launch,
  // before the overhead view takes over. Keep it within 20 degrees of
  // centre on both legs of the flight, releasing smoothly on touchdown.
  if (context.arena === "rooftop") {
    // Detect the impulse before the height threshold and hold through fast descent.
    const launched = vy > 24 || anchor.y > 7 || (s.fanLift > .5 && vy < -12);
    s.fanLift = damp(s.fanLift, launched ? 1 : 0, 14, dt);
    if (s.fanLift > .001) {
      const floor = Number.isFinite(context.floorY) ? context.floorY : 0;
      const floorAngle = Math.atan2(pos.y - floor, Math.hypot(pos.x - anchor.x, pos.z - anchor.z));
      const limit = pos.y - Math.hypot(pos.x - aim.x, pos.z - aim.z) * Math.tan(floorAngle - 20 * DEG2RAD);
      aim.y = lerp(aim.y, Math.min(aim.y, limit), s.fanLift);
    }
  }
  // Keep the ordinary chase boom above the deck until the fall shot takes over.
  if ((airborne || s.falling) && Number.isFinite(context.floorY)) {
    pos.y = Math.max(pos.y, context.floorY + 2.6);
    aim.y -= 2.4 * smoothstep(context.floorY - s.playerPosition.y, 0, 5);
  }
  if (!s.steady && !motionPreference?.matches) {
    const idle = 1 - smoothstep(Math.hypot(vx, vz), 0, 5);
    const breath = idle * (cart?.isChargingBoost ? 0.024 : 0.015);
    pos.addScaledVector(right, breath * Math.sin(2.3 * s.elapsed));
    pos.y += breath * Math.sin(3.1 * s.elapsed);
  }
}

// Choose one side of the cart at the lip. Tumbling, a wall bounce or crossing
// the center of a shaft must never reverse the shot. The camera looks back
// across an open drop, or down through the opening of an enclosed shaft.
function frameFall(s, context) {
  const { playerPosition: p, pos, aim } = s;
  const { arena, holes, floorY, waterY } = context;
  const quiet = s.steady || motionPreference?.matches;
  if (!s.fall) {
    const hole = holes?.squareHoles?.find(h =>
      Math.abs(p.x - h.x) <= holes.squareHalf + 1 && Math.abs(p.z - h.z) <= holes.squareHalf + 1);
    const center = arena === "classicRecord" && Math.hypot(p.x, p.z) < context.centerRadius + 1;
    const entry = Math.atan2(-s.forward.x, -s.forward.z);
    const out = Math.atan2(p.x, p.z);
    const side = wrap(entry - out) < 0 ? -1 : 1;
    // In the record's outer trench, look along the wall instead of into it.
    const tangent = arena === "classicRecord" ? 1.52 : 1.04;
    const turn = hole || center ? 0 : wrap(out + side * tangent - entry);
    s.fall = { entry, turn, floorY, hole, center, half: holes?.squareHalf, depth: 0 };
  }
  const fall = s.fall;
  const targetY = Number.isFinite(waterY) ? Math.max(waterY, p.y) : p.y;
  const depth = Math.max(0, floorY - p.y);
  const k = smoothstep(depth, 1.5, 7);
  const arc = smoothstep(depth, 1.5, quiet ? 17 : 13);
  const sweep = quiet || fall.hole || fall.center ? 0 : .21 * smoothstep(depth, 13, 55);
  const angle = fall.entry + arc * fall.turn + sweep;
  const distance = fall.center || fall.hole ? 2.2 : quiet ? 5 : 8;
  const x = Math.sin(angle), z = Math.cos(angle);
  const height = quiet ? 12 : fall.center || fall.hole ? 8 : 6.5;
  const descent = smoothstep(depth, 7, 17);
  const y = lerp(Math.max(floorY + 3, targetY + height), targetY + height, descent);
  // Rotate the boom around the subject. A straight line across it can flip
  // the horizon. Keep the initial camera above the deck as it crosses the lip.
  const radius = lerp(Math.hypot(pos.x - p.x, pos.z - p.z), distance, k);
  const bearing = Math.atan2(pos.x - p.x, pos.z - p.z);
  const theta = bearing + k * wrap(angle - bearing);
  pos.set(p.x + Math.sin(theta) * radius, lerp(pos.y, y, k), p.z + Math.cos(theta) * radius);
  aim.lerp(p, smoothstep(depth, 1.5, 4));
  aim.y = lerp(aim.y, targetY - .35, k);
  // Ease inside the aperture before descending. A wall can force the eye
  // directly over the cart. Keep the bearing even across that vertical pole.
  if (fall.hole || fall.center) {
    if (fall.hole) {
      const half = fall.half - .65;
      pos.x = lerp(pos.x, fall.hole.x + clamp(pos.x - fall.hole.x, -half, half), k);
      pos.z = lerp(pos.z, fall.hole.z + clamp(pos.z - fall.hole.z, -half, half), k);
    } else {
      const scale = Math.min(1, (context.centerRadius - .6) / Math.max(.01, Math.hypot(pos.x, pos.z)));
      pos.x *= lerp(1, scale, k);
      pos.z *= lerp(1, scale, k);
    }
    const reach = Math.max(.4, (pos.x - p.x) * x + (pos.z - p.z) * z);
    aim.x = lerp(aim.x, pos.x - reach * x, k);
    aim.z = lerp(aim.z, pos.z - reach * z, k);
  }
  fall.depth = k;
}

// 4. Sweep a sphere along the final chase boom. The obstruction is an
// absolute distance limit, independent of the unconstrained tracking state.
// Use object identity. Rapier can reuse numeric handles in the next arena.
const cameraExclusions = new WeakSet();
export function excludeFromCameraSweep(collider) {
  cameraExclusions.add(collider);
}
const blocksCamera = collider => !cameraExclusions.has(collider);

let feeler;
function sweepBoom(world, cart, origin, direction, pos) {
  direction.subVectors(pos, origin);
  const length = direction.length();
  if (length < 1e-4) return null;
  direction.divideScalar(length);
  feeler ??= new RAPIER.Ball(0.32);
  const flags = RAPIER.QueryFilterFlags;
  // Dynamic carts and flying debris must not bump the camera. Rapier
  // expects the excluded objects themselves, not their numeric handles.
  return world.castShape(origin, IDENTITY, direction, feeler, 0, length, true,
    flags.ONLY_FIXED | flags.EXCLUDE_SENSORS, undefined, cart?.collider, cart?.body, blocksCamera);
}

function protectView(s, cfg, dt, world, cart, floorY) {
  if (!world || !RAPIER) return;
  const { pos, aim, origin, direction } = s;
  origin.copy(s.pivot);
  origin.y += 0.9;
  if (Number.isFinite(floorY)) origin.y = Math.max(origin.y, floorY + 0.6);
  const length = origin.distanceTo(pos);
  let hit = sweepBoom(world, cart, origin, direction, pos);
  if (hit && (s.overRamp || hit.time_of_impact < 0.5 || Math.abs(hit.normal1?.y) > 0.7)) {
    // A ramp can overlap the lower probe while the camera is already
    // above its deck. Check the upper path before collapsing onto the cart.
    const upper = s.upperOrigin.copy(origin);
    upper.y = Math.min(pos.y, origin.y + 2.6);
    // Keep checking the upper path until both probes clear the far edge.
    // The edge normal can turn horizontal even on a thin ramp.
    s.overRamp = !sweepBoom(world, cart, upper, s.upperDirection, pos);
    if (s.overRamp) hit = null;
  } else s.overRamp = false;
  const limit = hit ? clamp(hit.time_of_impact - 0.06, 0.35, length) : length;
  if (hit) {
    // Follow a receding wall slowly. Renew the hold on every contact,
    // including when a grazing hit is slightly farther than the last one.
    s.clearance = limit <= s.clearance ? limit
      : damp(s.clearance, limit, cfg.occlusionRecoverSpeed, dt);
    s.blockedFor = 0.09;
  } else if (Number.isFinite(s.clearance)) {
    const recoverDt = Math.max(0, dt - s.blockedFor);
    s.blockedFor = Math.max(0, s.blockedFor - dt);
    s.clearance = Math.min(limit, damp(s.clearance, limit, cfg.occlusionRecoverSpeed, recoverDt));
    if (length - s.clearance < 0.002) s.clearance = Infinity;
  }
  if (s.clearance < length) {
    pos.copy(origin).addScaledVector(direction, s.clearance);
    // Shorten the look-ahead in tight quarters to keep the cart in shot.
    aim.lerp(origin, 1 - s.clearance / length);
  }
}

// A downward ray includes the rotating record. Ignore loose debris and carts.
let groundRay;
function isAirborne(world, cart, pos, reach, vy) {
  if (!world || !RAPIER || !reach) return Math.abs(vy) > 3;
  groundRay ??= new RAPIER.Ray(new THREE.Vector3(), { x: 0, y: -1, z: 0 });
  groundRay.origin.copy(pos);
  const flags = RAPIER.QueryFilterFlags;
  return !world.castRay(groundRay, reach, true, flags.EXCLUDE_DYNAMIC | flags.EXCLUDE_SENSORS,
    undefined, cart?.collider, cart?.body);
}

/**
 * @param {THREE.PerspectiveCamera} camera
 * @param {any} localCart
 * @param {number} dt
 * @param {{x:number,y:number,z:number}} playerPos
 * @param {{x:number,y:number,z:number,w:number}} playerRot
 * @param {import("@dimforge/rapier3d").World} [physicsWorld]
 * @param {boolean} [steady]
 * @param {boolean} [limitRampPitch]
 * @param {{carts?:any[],zone?:{zoneX:number,zoneZ:number},groundReach?:number,nearEdge?:boolean,floorY?:number,now?:number,suddenDeath?:boolean,arena?:string,holes?:any,centerRadius?:number,waterY?:number|null}} [context]
 */
export function updateCamera(camera, localCart, dt, playerPos, playerRot, physicsWorld, steady = false, limitRampPitch = false, context = {}) {
  const s = camera.userData.followState;
  const cfg = camera.userData.followConfig;
  if (!s || !finitePoint(playerPos) || !finitePoint(playerRot) || !Number.isFinite(playerRot.w)) return;
  dt = seconds(dt);
  s.steady = steady;
  s.elapsed += dt;
  const v = localCart?.body?.linvel?.();
  const vx = Number.isFinite(v?.x) ? v.x : 0;
  const vz = Number.isFinite(v?.z) ? v.z : 0;
  // Sudden Death relocates tied carts without entering death mode.
  // Follow a new spectator target with the same blend used for respawns.
  const slot = localCart?.slotIndex ?? null;
  const enteringSuddenDeath = context.suddenDeath && !s.suddenDeath;
  const travel = dt * Math.hypot(vx, Number.isFinite(v?.y) ? v.y : 0, vz);
  const relocated = s.playerPosition.distanceToSquared(playerPos) > (cfg.snapDistance + travel) ** 2;
  if (!s.reset && (enteringSuddenDeath || s.slot !== slot || relocated)) {
    startBlend(camera, 0.5, true);
    clearImpact(s);
    s.reset = true;
  }
  s.slot = slot;
  s.suddenDeath = Boolean(context.suddenDeath);
  const boost = !localCart?.isChargingBoost && localCart?.ramBoostActiveUntilMs > (context.now ?? performance.now());
  const airborne = isAirborne(physicsWorld, localCart, playerPos, context.groundReach, v?.y);
  trackCart(s, cfg, dt, playerPos, playerRot, vx, vz, boost, airborne, limitRampPitch, context);
  if (steady || motionPreference?.matches || localCart?.respawnAtMs) {
    clearBoost(s);
  } else {
    const elapsed = (context.now ?? performance.now()) - localCart?.boostChargeStartedAtMs;
    const charge = localCart?.isChargingBoost && Number.isFinite(elapsed)
      ? clamp(elapsed / getEffectiveBoostChargeTimeMs(), 0, 1) : 0;
    s.charge = damp(s.charge, charge, 8, dt);
    updateBoostRelease(s, dt, cfg);
  }
  frameAction(s, cfg, dt, localCart, vx, v?.y, vz, context, airborne || s.falling);
  const punch = applyImpact(s, dt);
  if (s.falling && context.arena) frameFall(s, context);
  protectView(s, cfg, dt, physicsWorld, localCart, s.fall?.depth === 1 ? undefined : context.floorY);
  const base = camera.userData.baseFov;
  const wide = cfg.speedFovMax * (0.53 * s.speed + (0.25 + 0.22 * s.boost) * s.pace);
  const fov = steady ? Math.max(64, base) : motionPreference?.matches ? base : clamp(base + wide + s.boostFovPunch
    - s.charge * cfg.chargeTighten, cfg.minFov, cfg.maxFov) - punch;
  const intro = camera.userData.cinematicState?.intro;
  const extraFov = intro && finitePoint(localCart?.spawn)
    ? composeArenaIntro(intro, localCart.spawn, s.pos, s.aim, steady || motionPreference?.matches)
    : 0;
  const maxRoll = cfg.maxRollDeg * DEG2RAD;
  present(camera, dt, fov + extraFov, clamp(s.bank * maxRoll + s.shake.x, -maxRoll, maxRoll), s.shake.y);
}

const DEFAULT_CINEMATIC_CONFIG = {
  radius: 28,
  height: 14,
  startAngle: 0,
  angularSpeed: 0.51,
  lookTargetY: 1.5,
};

/** Allocates cinematic fly-over scratch state for either orbit. */
function clearPodiumOffset(camera) {
  if (getCameraMode(camera) === CameraMode.CINEMATIC_PODIUM && camera.view?.enabled) camera.clearViewOffset();
}

function beginOrbit(camera, mode, config, target = null) {
  if (!camera?.userData?.followState) return;
  const center = new THREE.Vector3();
  if (finitePoint(target)) center.copy(target);
  const dx = camera.position.x - center.x, dz = camera.position.z - center.z;
  startBlend(camera, 0.7);
  clearImpact(camera.userData.followState);
  camera.userData.deathState = null;
  clearPodiumOffset(camera);
  camera.userData.cameraMode = mode;
  camera.userData.cinematicState = {
    config, center, target: center.clone(),
    angle: dx || dz ? Math.atan2(dz, dx) : config.startAngle,
  };
}

export function beginCinematicCountdown(camera, configOverrides, levelId, startsAtMs) {
  // The host enters twice, at the opening and again at digit 3. Preserve
  // both the in-progress shot and the local chase state across that boundary.
  const active = camera?.userData?.cinematicState?.intro;
  if (active && active.levelId === levelId && Number.isFinite(startsAtMs)) {
    active.startsAtMs = startsAtMs;
    return;
  }
  beginOrbit(camera, CameraMode.CINEMATIC_COUNTDOWN, { ...DEFAULT_CINEMATIC_CONFIG, ...configOverrides });
  const orbit = camera?.userData?.cinematicState;
  if (orbit) orbit.intro = createArenaIntro(levelId, startsAtMs);
}

/** Pure representative view for the shader and composer warm-up. */
export function getCinematicCountdownWarmupPose(configOverrides) {
  const config = { ...DEFAULT_CINEMATIC_CONFIG, ...configOverrides };
  return {
    position: new THREE.Vector3(
      Math.cos(config.startAngle) * config.radius,
      config.height,
      Math.sin(config.startAngle) * config.radius,
    ),
    lookAt: new THREE.Vector3(0, config.lookTargetY, 0),
  };
}

function updateOrbit(camera, dt) {
  const orbit = camera.userData.cinematicState;
  if (!orbit) return;
  dt = seconds(dt);
  const s = camera.userData.followState;
  const { config, center, target } = orbit;
  center.lerp(target, 1 - Math.exp(-8 * dt));
  if (!orbit.intro || !(s.steady || motionPreference?.matches)) orbit.angle += config.angularSpeed * dt;
  s.pos.set(Math.cos(orbit.angle) * config.radius, config.height,
    Math.sin(orbit.angle) * config.radius).add(center);
  s.aim.copy(center);
  s.aim.y += config.lookTargetY;
  present(camera, dt, camera.userData.baseFov);
}

// Return true when the caller should solve this frame via the ordinary
// local chase path. Never substitute a different cart on an unassigned peer.
export function updateCinematicCountdown(camera, dt, nowMs, localCart) {
  const intro = camera?.userData?.cinematicState?.intro;
  if (intro) {
    advanceArenaIntro(intro, nowMs);
    if (localCart?.body && localCart._displayReady && !localCart.isShattering
      && finitePoint(localCart.spawn) && finitePoint(localCart._displayPos)
      && finitePoint(localCart._displayQuat) && Number.isFinite(localCart._displayQuat.w)) {
      if (!intro.tracking) {
        intro.tracking = true;
        const s = camera.userData.followState;
        s.reset = true;
        s.transition = null;
        if (intro.waiting) startBlend(camera, 0.45);
      }
      // Both the follow camera and the local mesh read this display pose.
      applyIntroCartPose(intro, localCart, localCart._displayPos, localCart._displayQuat);
      return true;
    }
    // Hold the last good view through a transient gap in the slot table.
    if (intro.tracking) return false;
    intro.waiting = true;
  }
  updateOrbit(camera, dt);
  return false;
}

function returnToChase(camera, duration) {
  if (!camera?.userData) return;
  clearPodiumOffset(camera);
  const s = camera.userData.followState;
  if (s && getCameraMode(camera) !== CameraMode.FOLLOW) {
    startBlend(camera, duration, true);
    clearImpact(s);
    s.reset = true;
  }
  camera.userData.cameraMode = CameraMode.FOLLOW;
  camera.userData.cinematicState = null;
  camera.userData.deathState = null;
}

export function endCinematicCountdown(camera) {
  // Already using the player's exact follow pose. Resetting here would
  // freeze the boom at GO and lag behind the first steering input.
  if (camera?.userData?.cinematicState?.intro?.landed) {
    camera.userData.cameraMode = CameraMode.FOLLOW;
    camera.userData.cinematicState = null;
    return;
  }
  returnToChase(camera, 0.65);
}

export const PODIUM_WINNER_CAM_MS = 3000;
const DEFAULT_PODIUM_CONFIG = {
  radius: 6,
  height: 1.8,
  startAngle: 0,
  angularSpeed: 0.4,
  lookTargetY: 0.8,
};

export function beginCinematicPodium(camera, targetPos, configOverrides) {
  beginOrbit(camera, CameraMode.CINEMATIC_PODIUM, { ...DEFAULT_PODIUM_CONFIG, ...configOverrides }, targetPos);
}

export function setCinematicPodiumTarget(camera, targetPos) {
  if (getCameraMode(camera) !== CameraMode.CINEMATIC_PODIUM || !finitePoint(targetPos)) return;
  const orbit = camera.userData.cinematicState;
  if (!orbit || orbit.onStage) return;
  if (orbit.target.distanceToSquared(targetPos) > 4 ** 2) {
    // A winner resolved after the center fallback deserves a new ease-in.
    startBlend(camera, 0.5);
    orbit.center.copy(targetPos);
  }
  orbit.target.copy(targetPos);
}

export function updateCinematicPodium(camera, dt) {
  if (!camera.userData.cinematicState?.onStage) updateOrbit(camera, dt);
}

// A replay uses the same compositor, screen adaptation and static-geometry
// sweep as the chase camera. Reset obstruction history at a deliberate cut.
export function presentReplay(camera, world, shot, seconds, eye, aim, fov, roll, shift, top) {
  const orbit = camera.userData.cinematicState;
  const s = camera.userData.followState;
  if (!orbit || !s || !finitePoint(eye) || !finitePoint(aim)) return;
  orbit.onStage = true;
  s.transition = null;
  if (orbit.shot !== shot) {
    orbit.shot = shot;
    s.clearance = Infinity;
    s.blockedFor = 0;
    s.overRamp = false;
  }
  s.pos.copy(eye);
  s.aim.copy(aim);
  const distance = eye.distanceTo(aim);
  const half = Math.tan(fov * DEG2RAD / 2);
  const right = s.direction.subVectors(aim, eye).cross(UP).normalize();
  s.aim.addScaledVector(right, -2 * shift * distance * half * 16 / 9);
  s.aim.y += 2 * top * distance * half;
  s.pivot.copy(aim);
  s.pivot.y -= .9;
  protectView(s, camera.userData.followConfig, seconds - (orbit.shotTime ?? seconds), world, null);
  orbit.shotTime = seconds;
  const vertical = 2 * Math.atan(half * Math.max(1, (16 / 9) / camera.aspect)) / DEG2RAD;
  present(camera, 0, Math.min(vertical, 115), roll);
  camera.updateMatrixWorld();
}

// The flash covers the move from the winner's arena position to the stage.
// Use the same compositor so the next transition starts at this exact pose.
export function presentVictoryStage(camera, stage, lift, seconds, still, results = 0) {
  const orbit = camera.userData.cinematicState;
  const s = camera.userData.followState;
  if (!orbit || !s || getCameraMode(camera) !== CameraMode.CINEMATIC_PODIUM) return;
  orbit.onStage = true;
  s.transition = null;
  const pan = smoothstep(seconds, .24, 1.62);
  const pull = 1 - (1 - clamp((seconds - .15) / 1.86, 0, 1)) ** 3;
  s.pos.set(-3.8 * (1 - pull), 1.75 + lift * .46 + pull * 1.7, 6.5 + pull * 11.25 + .32 * seconds);
  s.aim.set(-1.85 * (1 - pull), lift + 1.18 - pull * 1.38, 0);
  const half = Math.tan((37 - 5 * pull) * DEG2RAD / 2);
  // Leave the upper third for the title. Retain all four carts on narrow screens.
  s.aim.y += s.pos.distanceTo(s.aim) * half * .114 * pan;
  // Shift the optical center without moving the camera behind arena scenery.
  // Match the receipt column / bottom sheet in results.css.
  const stacked = camera.aspect <= 1.1;
  const rail = stacked ? 0 : .34 * results;
  const shiftY = (stacked ? -.225 : .055) * results;
  const fit = Math.max(stacked ? 1 + 1.17 * results : 1, (16 / 9) / (camera.aspect * (1 - rail)));
  const fov = 2 * Math.atan(half * fit) / DEG2RAD;
  stage.localToWorld(s.pos);
  stage.localToWorld(s.aim);
  present(camera, 0, Math.min(fov, 115), still ? 0 : -.032 * (1 - pan));
  // A lens reset can clear the offset without changing the requested framing.
  // Use the actual view as our cache so a reset cannot strand fourth behind the receipt.
  const view = camera.view;
  const offsetX = camera.aspect * rail / 2;
  if (results && (!view?.enabled || view.fullWidth !== camera.aspect ||
      view.offsetX !== offsetX || view.offsetY !== -shiftY)) {
    camera.setViewOffset(camera.aspect, 1, offsetX, -shiftY, camera.aspect, 1);
  }
}

export function beginDeathCamera(camera, deathWorldPos, waterY = null, now = null) {
  const s = camera?.userData?.followState;
  if (!s || !finitePoint(deathWorldPos)) return;
  const fall = s.fall;
  startBlend(camera, fall ? .16 : .45);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const lookTarget = new THREE.Vector3().copy(deathWorldPos);
  const driftEndPos = camera.position.clone().addScaledVector(forward, 2.5);
  if (fall) {
    // The mesh stops at the explosion. Its physics body can keep falling.
    if (Number.isFinite(waterY)) lookTarget.y = Math.max(lookTarget.y, waterY);
    driftEndPos.copy(camera.position);
    if (fall.hole || fall.center) {
      lookTarget.x = s.aim.x;
      lookTarget.z = s.aim.z;
    }
  } else if (Number.isFinite(waterY) && lookTarget.y < waterY) {
    lookTarget.y = waterY;
    driftEndPos.subVectors(camera.position, lookTarget);
    driftEndPos.y = 0;
    driftEndPos.clampLength(10, 20).add(lookTarget);
    driftEndPos.y = Math.max(camera.position.y, waterY + 8);
  }
  if (Math.hypot(lookTarget.x - driftEndPos.x, lookTarget.z - driftEndPos.z) < (fall ? .15 : 2)) {
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const reach = fall ? .4 : 4;
    driftEndPos.x = lookTarget.x - forward.x * reach;
    driftEndPos.z = lookTarget.z - forward.z * reach;
  }
  clearPodiumOffset(camera);
  camera.userData.cameraMode = CameraMode.DEATH;
  camera.userData.cinematicState = null;
  camera.userData.deathState = { driftEndPos, lookTarget, start: now, elapsed: 0 };
}

export function updateDeathCamera(camera, dt, now = null) {
  const state = camera.userData.deathState;
  if (!state) return;
  dt = seconds(dt);
  const s = camera.userData.followState;
  s.pos.copy(state.driftEndPos);
  s.aim.copy(state.lookTarget);
  if (s.fall) {
    // Hold the blast, then rise vertically out of the shaft BEFORE crossing
    // the deck to the spawn. Use the shatter clock even during hit stop.
    state.elapsed = Number.isFinite(now) && Number.isFinite(state.start)
      ? Math.max(0, (now - state.start) / 1000) : state.elapsed + dt;
    const quiet = s.steady || motionPreference?.matches;
    const lift = smoothstep(state.elapsed, quiet ? .18 : .34, .94);
    s.pos.y += Math.max(0, s.fall.floorY + 5 - s.pos.y) * lift;
    s.aim.y += Math.max(0, s.fall.floorY - 2 - s.aim.y) * smoothstep(state.elapsed, .62, .98);
  }
  present(camera, dt, camera.userData.baseFov);
}

export function endDeathCamera(camera) {
  returnToChase(camera, 0.48);
}

export function getCameraMode(camera) {
  return camera?.userData?.cameraMode || CameraMode.FOLLOW;
}

/** @param {string} levelId */
export function shouldLimitCameraPitch(levelId) {
  return levelId === "zanzibar" || levelId === "classicRecord";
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
  const target = carts[follow?.slot]?.mesh;
  if (camera.userData.cameraMode !== CameraMode.FOLLOW || !target?.visible) {
    if (follow) follow.blockerUntil = null;
    return;
  }
  if (!follow.blockerUntil || follow.blockerSlot !== follow.slot) {
    follow.blockerSlot = follow.slot;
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
