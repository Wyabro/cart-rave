import { applyCartRaveHit } from "./physics/cartRaveCombat.js";
import { poweredExitReady, powerRamWindow, startRamBoost } from "./physics/boost.js";
import { resolveCargoSpill } from "./physics/spill.js";
// simulation.js — core physics + arcade driving simulation (extracted)

import { yawFromQuaternion, wrapAngleRad } from "./physics/cartHeading.js";
export { yawFromQuaternion, headingYawFromQuat, wrapAngleRad } from "./physics/cartHeading.js";
import * as THREE from "three";
import { mark } from "./utils/perfSpans.js";
import { RAPIER, isRapierExclusive } from "./physics/rapierInstance.js";
import { CONFIG } from "./config.js";
import {
  getEffectiveAccel,
  getEffectiveBoostChargeTimeMs,
  getEffectiveBoostCooldownMs,
  getEffectiveBoostedMaxSpeed,
  getEffectiveMaxSpeed,
  getEffectiveRammingStrength,
} from "./directives/directiveModifiers.js";
import * as GameState from "./stores/gameStore.js";
import { queueHostCollisionEvent } from "./hostCollisionBatch.js";
import { ChallengeTracker } from "./stores/challengeStore.js";
import { PROGRESSION_EVENTS } from "./progression/eventIds.js";
import { clamp } from "./utils.js";
import { recordDiagEvent } from "./utils/diagnostics.js";
import {
  _scratchAngvel,
  _scratchLinvel,
  _scratchPos,
  _scratchRot,
  _stepRoundNowMs,
  setStepRoundNowMs,
} from "./physics/stepState.js";
import {
  _getSurfaceVelocity,
  _levelAcLaunchers,
  _levelHazards,
  _octagonHazards,
  _roundArenaHazards,
  _squareArenaHazards,
  isOnPodiumHighGround,
  isOnSpawnBooth,
  nearestSquareHole,
  setArenaHazards,
  squareHoleKeepOutRadius,
} from "./physics/arenaHazards.js";
export { isOnPodiumHighGround, isOnSpawnBooth } from "./physics/arenaHazards.js";
export {
  aiZoneCommitted,
  findNearestHumanTarget,
  getSoloRubberbandFactors,
  pickAiZoneTarget,
  setAiDeliveryTarget,
  setAiZoneObjective,
  setSoloRubberbandActive,
} from "./bots/goals.js";
export { getAiAxis } from "./bots/brain.js";
export { setAiPeelHazards } from "./bots/driver.js";
export { findBlockingSquareHole, getEdgeVictimBias, isNpcNearHazardEdge } from "./bots/avoidance.js";

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _upVecScratch = new THREE.Vector3(0, 1, 0);
const _tipQuatScratch = new THREE.Quaternion();
const _toVictim = new THREE.Vector3();
const _planarDir = new THREE.Vector3();
const _colliderMap = new Map();
const _impulse = { x: 0, y: 0, z: 0 };
const _torqueImpulse = { x: 0, y: 0, z: 0 };
const _pendingRamStepImpulse = { x: 0, y: 0, z: 0 };
const _remoteAxis = { forward: 0, turn: 0, boostHeld: false };
const _collisionCallbacks = { localCart: null, isReconcileReplay: false };

/**
 * Replaces `_collisionCallbacks` contents for the current step so optional flags
 * (such as `isReconcileReplay` or replay-only hooks) never leak across steps.
 *
 * @param {any | null | undefined} callbacks
 * @param {any | null | undefined} localCart
 */
function syncCollisionCallbacks(callbacks, localCart) {
  for (const key in _collisionCallbacks) {
    if (Object.hasOwn(_collisionCallbacks, key)) {
      delete _collisionCallbacks[key];
    }
  }
  if (callbacks) Object.assign(_collisionCallbacks, callbacks);
  _collisionCallbacks.localCart = localCart ?? null;
  _collisionCallbacks.isReconcileReplay = Boolean(callbacks?.isReconcileReplay);
}

// * Set at the top of each runFixedPhysicsStep so sub-helpers (suction credit refresh) can
// * host-gate authoritative-only side effects without threading isHost through every call.
let _stepIsHost = false;
const _holeOverhangState = {
  floorInnerR: 0,
  overhanging: false,
  nearestEdge: 0,
  commit: 0,
  dirX: 0,
  dirZ: 0,
};
const _envContactPos = { x: 0, y: 0, z: 0 };
const _cartPopProbeNormal = { x: 0, y: 0, z: 0 };
const _cartPopProbeZeroAngularVelocity = { x: 0, y: 0, z: 0 };

/** @param {{ x: number, y: number, z: number, w: number }} rotation @returns {number} */
function upDotFromRotation(rotation) {
  return 1 - 2 * (rotation.x * rotation.x + rotation.z * rotation.z);
}

/** @param {{ x: number, y: number, z: number }} angvel @returns {number} */
function pitchRollSpeed(angvel) {
  return Math.hypot(angvel.x, angvel.z);
}

// * Ramming pair state scratch — populated once per cart-cart collision pair in
// * processCollisionEvents, shared by qualification scoring + impulse application.
const _ramStateA = { pos: { x: 0, y: 0, z: 0 }, linvel: { x: 0, y: 0, z: 0 } };
const _ramStateB = { pos: { x: 0, y: 0, z: 0 }, linvel: { x: 0, y: 0, z: 0 } };
// * Rammer's LIVE (post-collision) state — the knockback impulse reads this so forward-ram
// * feel matches the pre-fix game; attribution stays on the pre-step buffers above. (AI-1)
const _ramImpulseState = { pos: { x: 0, y: 0, z: 0 }, linvel: { x: 0, y: 0, z: 0 } };

/**
 * * Fetches a cart body's translation/rotation/linvel/angvel ONCE into the module
 * * scratch cache. Must be called at the top of each per-cart control pass before
 * * any helper reads body state. Position/rotation/angvel stay valid for the whole
 * * pass (only world.step() mutates them); linvel is re-fetched via
 * * {@link rereadLinvelIntoScratch} after each impulse-applying sub-helper because
 * * Rapier applyImpulse immediately mutates the body's live linvel.
 *
 * @param {any | null | undefined} cart
 * @returns {void}
 */
function readBodyStateIntoScratch(cart) {
  const body = cart?.body;
  if (!body) return;
  const p = body.translation();
  _scratchPos.x = p.x;
  _scratchPos.y = p.y;
  _scratchPos.z = p.z;
  const r = body.rotation();
  _scratchRot.x = r.x;
  _scratchRot.y = r.y;
  _scratchRot.z = r.z;
  _scratchRot.w = r.w;
  const lv = body.linvel();
  _scratchLinvel.x = lv.x;
  _scratchLinvel.y = lv.y;
  _scratchLinvel.z = lv.z;
  const av = body.angvel();
  _scratchAngvel.x = av.x;
  _scratchAngvel.y = av.y;
  _scratchAngvel.z = av.z;
}

/**
 * * Fetches a cart body's translation + linvel into a ramming state buffer.
 *
 * @param {any} cart
 * @param {{ pos: { x: number, y: number, z: number }, linvel: { x: number, y: number, z: number } }} out
 * @returns {void}
 */
function readRamStateInto(cart, out) {
  const body = cart.body;
  const p = body.translation();
  out.pos.x = p.x;
  out.pos.y = p.y;
  out.pos.z = p.z;
  const lv = body.linvel();
  out.linvel.x = lv.x;
  out.linvel.y = lv.y;
  out.linvel.z = lv.z;
}

/**
 * * Like {@link readRamStateInto}, but takes linvel from the cart's PRE-step snapshot —
 * * the closing velocity at the instant of contact, before Rapier's solver arrested it.
 *
 * Cart-on-cart ram qualification MUST read this. Post-step linvel is what the contact
 * left behind, and a reverse shove (reverseMaxSpeed 8 m/s) carries little momentum, so
 * the solver zeroes or bounces it in the same step — post-step reads ~0, the hit fails
 * `minSpeed`/alignment, and no ram is credited. The victim still gets knocked off by raw
 * contact response, so it reads "FELL OFF" with no attacker → no points (the reverse-ram
 * bug). Pre-step velocity is the same signal the floor-thud impact already trusts
 * (`_preStepLinvel`, populated at the top of runSimulationStep). Position stays post-step
 * (current translation) so rammer→victim direction is measured at the contact.
 *
 * @param {any} cart
 * @param {{ pos: { x: number, y: number, z: number }, linvel: { x: number, y: number, z: number } }} out
 * @returns {void}
 */
function readRamStateIntoPreStep(cart, out) {
  const body = cart.body;
  const p = body.translation();
  out.pos.x = p.x;
  out.pos.y = p.y;
  out.pos.z = p.z;
  // * Fall back to the live linvel if the pre-step snapshot hasn't been taken yet
  // * (first frame a cart exists, before runSimulationStep's capture loop).
  const lv = cart._preStepLinvel || body.linvel();
  out.linvel.x = lv.x;
  out.linvel.y = lv.y;
  out.linvel.z = lv.z;
}

/**
 * * Writes planar forward/right basis vectors from a body rotation quaternion.
 * * Flattens Y so driving controls stay correct when the cart is tilted or airborne.
 */
function setPlanarBasisFromRotation(rot, forward, right) {
  forward.set(0, 0, -1).applyQuaternion(_quat.set(rot.x, rot.y, rot.z, rot.w));
  forward.y = 0;
  if (forward.lengthSq() > 1e-6) {
    forward.normalize();
  } else {
    forward.set(0, 0, -1);
  }
  right.crossVectors(forward, _up).normalize();
}

function getBodyMass(body) {
  const m = body?.mass?.();
  return Number.isFinite(m) && m > 0 ? m : 1;
}

// Scale only the queued horizontal ram, after simultaneous contacts combine.
// Keep the direction, vertical motion and any speed the cart already had.
export function ramLaunchScale(velocity, impulse, mass) {
  if (!(mass > 0)) return 1;
  const dx = impulse.x / mass;
  const dz = impulse.z / mass;
  const speed = Math.hypot(velocity.x + dx, velocity.z + dz);
  const { launchSoftStart: start, launchSoftLimit: limit } = CONFIG.ramming;
  if (speed <= start || limit <= start) return 1;
  const current = Math.hypot(velocity.x, velocity.z);
  if (speed <= current) return 1;
  const excess = speed - start;
  const range = limit - start;
  const target = Math.max(current, start + range * excess / (range + excess));
  // Solve |v + scale * deltaV| = target for the outgoing intersection.
  const a = dx * dx + dz * dz;
  const b = velocity.x * dx + velocity.z * dz;
  return (Math.sqrt(b * b + a * (target - current) * (target + current)) - b) / a;
}

// Preserve impact for 50 ms, then shed only excess horizontal speed for
// 200 ms. The host owns this transient, just like the queued ram itself.
function startCenterRecovery(cart, before, mass, impulse) {
  const after = Math.hypot(before.x + impulse.x / mass, before.z + impulse.z / mass);
  const excess = after - Math.max(CONFIG.ramming.launchSoftStart, planarSpeed(before));
  if (!(excess > 0)) return;
  const pos = cart.body.translation();
  const center = Math.min(1, (16 - Math.hypot(pos.x, pos.z)) / 4);
  if (center > 0) {
    const strength = center * Math.min(1, excess / 15);
    cart.centerRecovery = { age: 0, strength, rate: 9 * strength * (cartRaveCombat ? 0.25 : 1) };
  }
}

function stepCenterRecovery(cart, dt) {
  const recovery = cart.centerRecovery;
  if (cart.respawnAtMs != null || cart.isSuddenDeathSpectator) {
    cart.centerRecovery = null;
    return;
  }
  const from = Math.max(0.05, recovery.age);
  recovery.age += dt;
  const elapsed = Math.min(0.25, recovery.age) - from;
  // The steering window outlasts the speed reduction. Never restart braking
  // when the cart accelerates again on a second bounce.
  if (recovery.age >= 1.1) cart.centerRecovery = null;
  if (from >= 0.25 || !recovery.rate) return;
  const v = cart.body.linvel();
  const speed = planarSpeed(v);
  const floor = getEffectiveBoostedMaxSpeed();
  if (speed <= floor) {
    recovery.rate = 0;
    return;
  }
  if (elapsed > 0) {
    const scale = Math.max(floor / speed, Math.exp(-recovery.rate * elapsed));
    cart.body.setLinvel({ x: v.x * scale, y: v.y, z: v.z * scale }, true);
  }
}

function planarSpeed(v) {
  return Math.hypot(v.x, v.z);
}

/**
 * * Writes planar forward/right unit vectors from a yaw angle (Y-up, -Z forward at yaw 0).
 * @param {number} yaw
 * @param {THREE.Vector3} forward Out — mutated in place.
 * @param {THREE.Vector3} right Out — mutated in place.
 */
export function setForwardRightFromYaw(yaw, forward, right) {
  forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  right.crossVectors(forward, _up).normalize();
}

function principalInertiaForTranslatedBox(mass, hx, hy, hz, comOffset) {
  const ix0 = (mass / 12) * (4 * hy * hy + 4 * hz * hz);
  const iy0 = (mass / 12) * (4 * hx * hx + 4 * hz * hz);
  const iz0 = (mass / 12) * (4 * hx * hx + 4 * hy * hy);

  const { x, y, z } = comOffset;
  const r2 = x * x + y * y + z * z;

  return {
    ix: ix0 + mass * (r2 - x * x),
    iy: iy0 + mass * (r2 - y * y),
    iz: iz0 + mass * (r2 - z * z),
  };
}

/**
 * @param {any} body
 * @param {any} collider
 * @param {{ label?: string, hx: number, hy: number, hz: number, colliderLocalY: number, comY?: number, massMul?: number, baseMass?: number }} dims
 *   `comY` — center-of-mass height override (default -0.55 "weeble" low-CG).
 *   `massMul` / `baseMass` — optional life-cargo mass scale (CARGO-WT-1); pass stored
 *   base mass so repeated applies do not compound.
 */
export function applyCartMassPropertiesOverride(
  body,
  collider,
  { hx, hy, hz, colliderLocalY, comY = -0.55, massMul = 1, baseMass: baseMassOpt },
) {
  let baseMass = baseMassOpt ?? collider?.mass?.() ?? body?.mass?.() ?? 1;
  if (!Number.isFinite(baseMass) || baseMass <= 0) baseMass = 1;
  const mul = Number.isFinite(massMul) && massMul > 0 ? massMul : 1;
  const mass = baseMass * mul;

  if (typeof collider?.setDensity === "function") {
    collider.setDensity(0);
  }

  const targetCom = new RAPIER.Vector3(0, comY, 0);
  const comOffset = { x: 0, y: comY - colliderLocalY, z: 0 };

  const { ix, iy, iz } = principalInertiaForTranslatedBox(mass, hx, hy, hz, comOffset);

  body.setAdditionalMassProperties(
    mass,
    targetCom,
    new RAPIER.Vector3(ix, iy, iz),
    RAPIER.RotationOps.identity(),
    true
  );

  if (typeof body.recomputeMassPropertiesFromColliders === "function") {
    body.recomputeMassPropertiesFromColliders(true);
  }
}

/**
 * * Inner radius of the flat physics playing surface (matches arena `playInnerR`).
 * * Returns `CONFIG.record.innerRadius` directly; no longer adds `holeClearance`.
 */
function getRecordFloorInnerR() {
  return CONFIG.record.innerRadius;
}

/**
 * * Overhang state for center-hole response. Uses oriented footprint projection so tipped
 * * carts (V1 pitch/roll) trigger low-friction + assist only when an edge crosses the lip.
 *
 * @param {any} out Reused output object — mutated in place.
 */
function writeCenterHoleOverhangState(cart, pos, out) {
  const floorInnerR = getRecordFloorInnerR();
  const posX = pos.x;
  const posZ = pos.z;
  const distanceFromCenter = Math.hypot(posX, posZ);

  const hx = CONFIG.cart.size.x / 2;
  const hz = CONFIG.cart.size.z / 2;
  const maxReach = hx + hz;

  out.floorInnerR = floorInnerR;

  if (distanceFromCenter - maxReach >= floorInnerR) {
    out.overhanging = false;
    out.nearestEdge = distanceFromCenter - maxReach;
    out.commit = 0;
    out.dirX = 0;
    out.dirZ = 0;
    return out;
  }

  const assistBand = CONFIG.record.holeAssist?.lowFrictionBandM ?? 1.5;

  // * Dead center: fully over the open hole — full assist, no radial unstick.
  if (distanceFromCenter < 1e-3) {
    out.overhanging = true;
    out.nearestEdge = 0;
    out.commit = 1;
    out.dirX = 0;
    out.dirZ = 0;
    return out;
  }

  const dirX = posX / distanceFromCenter;
  const dirZ = posZ / distanceFromCenter;

  // * Use the cached rotation from the per-cart scratch (_scratchRot) instead of a fresh
  // * body.rotation() getter call. The caller (applyEnvironmentResponse) guarantees the
  // * scratch is populated for this cart and that no world.step() has run since.
  setPlanarBasisFromRotation(_scratchRot, _forward, _right);
  const radialReach =
    Math.abs(hx * (_right.x * dirX + _right.z * dirZ)) +
    Math.abs(hz * (_forward.x * dirX + _forward.z * dirZ));
  const nearestEdge = distanceFromCenter - radialReach;
  const overhanging = nearestEdge < floorInnerR;
  const commit = overhanging
    ? Math.max(0, Math.min(1, (floorInnerR - nearestEdge) / Math.max(assistBand, 1e-3)))
    : 0;

  out.overhanging = overhanging;
  out.nearestEdge = nearestEdge;
  out.commit = commit;
  out.dirX = dirX;
  out.dirZ = dirZ;
  return out;
}

/**
 * * Re-reads only linvel into the module scratch. Used between sub-helpers that apply
 * * impulses (which mutate the body's live linvel) so the next helper sees fresh velocity.
 *
 * @param {any} cart
 * @returns {void}
 */
function rereadLinvelIntoScratch(cart) {
  const lv = cart.body.linvel();
  _scratchLinvel.x = lv.x;
  _scratchLinvel.y = lv.y;
  _scratchLinvel.z = lv.z;
}

/**
 * HOLE-FRICTION-COMBINE-1 — which friction *mode* a cart should be in.
 *
 * Rapier defaults both friction and restitution combine rules to Average
 * (`ColliderDesc` in @dimforge/rapier3d). Setting cart μ to holeAssist.lowFriction
 * (0.05) while the deck is 0.8 therefore felt like ~0.425, not 0.05. Mode `hole`
 * pairs low μ with FrictionCombineRule.Min so the authored value wins; mode
 * `normal` restores Average so floors keep the grip they were tuned against
 * (gotchas.md — floors deliberately keep Average; walls already own Min).
 *
 * Min is collider-wide while active (cart–cart and other contacts slip too).
 * Accepted for v1 — there is no cheap "Min only vs floor" without contact hooks.
 *
 * @param {{
 *   overhanging?: boolean,
 *   centerHoleEnabled?: boolean,
 *   respawning?: boolean,
 * }} opts
 * @returns {"normal" | "hole"}
 */
export function resolveCartFrictionMode(opts = {}) {
  if (opts.respawning) return "normal";
  if (opts.centerHoleEnabled === false) return "normal";
  if (!opts.overhanging) return "normal";
  return "hole";
}

/**
 * Rapier CoefficientCombineRule values. Prefer the live enum after initRapier();
 * numeric fallbacks match the crate (Average=0, Min=1) so unit tests with mock
 * colliders do not need WASM.
 *
 * @param {"normal" | "hole"} mode
 * @returns {number}
 */
function frictionCombineRuleForMode(mode) {
  const rules = RAPIER?.CoefficientCombineRule;
  if (mode === "hole") return rules?.Min ?? 1;
  return rules?.Average ?? 0;
}

/**
 * Applies cart friction + combine rule for `mode`, writing WASM only on transition.
 * Cache lives on `cart._frictionMode` — every other setFriction site must clear it
 * or go through this helper (see applyGeometryUnstick).
 *
 * @param {any | null | undefined} cart
 * @param {"normal" | "hole"} mode
 * @returns {void}
 */
export function applyCartFrictionMode(cart, mode) {
  if (!cart?.collider) return;
  const next = mode === "hole" ? "hole" : "normal";
  if (cart._frictionMode === next) return;

  const friction =
    next === "hole"
      ? (CONFIG.record.holeAssist?.lowFriction ?? 0)
      : (CONFIG.cart.friction ?? 1.1);

  if (typeof cart.collider.setFriction === "function") {
    cart.collider.setFriction(friction);
  }
  if (typeof cart.collider.setFrictionCombineRule === "function") {
    cart.collider.setFrictionCombineRule(frictionCombineRuleForMode(next));
  }
  cart._frictionMode = next;
}

/**
 * Applies continuous arena contact response for one cart.
 *
 * Flat record driving uses Rapier-native linear/angular damping set at body spawn —
 * no per-frame planar impulses on the open floor. Manual X/Z damping impulses fight the
 * trimesh contact solver and cause micro-hopping.
 *
 * Center-hole: once the oriented footprint overhangs the assist lip, hole mode drops
 * friction to `holeAssist.lowFriction` with FrictionCombineRule.Min (HOLE-FRICTION-COMBINE-1)
 * and a gentle inward + downward assist (ramped by overhang depth) helps the cart slide
 * off the chamfer and tumble through. Carts fully on the flat annulus keep normal grip
 * and receive no assist. Fall scoring still happens via `CONFIG.fall.yThreshold` in gameFlow.
 *
 * Reads pos/rot from the module scratch cache (populated by the caller via
 * {@link readBodyStateIntoScratch}); avoids redundant Rapier getter allocations.
 *
 * @param {any} cart Cart entity with Rapier body/collider.
 * @param {number} dtFixed Fixed physics timestep in seconds (drives hole assist impulses).
 */
function applyEnvironmentResponse(cart, dtFixed) {
  if (!cart?.body || !cart.collider) return;

  // * Mid-fall / shatter window: force normal mode so Min does not stick across
  // * respawn. Do not early-return before the restore (HOLE-FRICTION-COMBINE-1).
  const respawning = cart.respawnAtMs != null;
  const centerHoleEnabled = !(
    CONFIG.record.centerHole && CONFIG.record.centerHole.enabled === false
  );

  if (respawning || !centerHoleEnabled) {
    applyCartFrictionMode(cart, "normal");
    return;
  }

  const { overhanging, commit, dirX, dirZ } = writeCenterHoleOverhangState(
    cart,
    _scratchPos,
    _holeOverhangState,
  );

  const mode = resolveCartFrictionMode({
    overhanging,
    centerHoleEnabled: true,
    respawning: false,
  });
  applyCartFrictionMode(cart, mode);

  if (mode !== "hole") return;

  cart.body.wakeUp();
  if (!dtFixed || dtFixed <= 0) return;

  const mass = getBodyMass(cart.body);
  const downAccel =
    (CONFIG.record.holeAssist?.approachDownAccel ?? 5.0) +
    (CONFIG.record.holeAssist?.fallThroughAccel ?? 16.0) * commit;
  const inAccel = (CONFIG.record.holeAssist?.unstickAccel ?? 32.0) * 0.3 * commit;

  _impulse.x = dirX ? -dirX * inAccel * mass * dtFixed : 0;
  _impulse.y = -downAccel * mass * dtFixed;
  _impulse.z = dirZ ? -dirZ * inAccel * mass * dtFixed : 0;
  cart.body.applyImpulse(_impulse, true);
}

// Pending inputs retain their identity across rewinds. Keep prediction data
// off the wire and let it expire when its input leaves the pending queue.
const boostFrames = new WeakMap();

function applyBoostLaunch(cart, rb, nitroSpeed, vForward, mass) {
  const chargeCfg = rb.boostCharge;
  const proportionalMultiplier = cart.boostChargeMultiplier;
  const poweredExit = cart.boostPoweredExit;
  const strength = (proportionalMultiplier - chargeCfg.boostMinMultiplier)
    / (chargeCfg.boostMaxMultiplier - chargeCfg.boostMinMultiplier);
  const bonus = poweredExit ? rb.overspeedCapBonus
    : THREE.MathUtils.lerp(rb.tapCapBonus, rb.fullCapBonus, strength);
  // Limit only the added speed. A collision can already have sent us faster.
  const launchDelta = Math.min(Math.max(0, nitroSpeed + bonus - vForward),
    chargeCfg.burstImpulse * proportionalMultiplier * (poweredExit ? 1.15 : 1));
  // Track only speed supplied by this burst, never collision overspeed.
  cart.boostLaunchSpeed = launchDelta > 0 ? vForward + launchDelta : 0;
  const burstMag = mass * launchDelta;
  _impulse.x = _forward.x * burstMag;
  _impulse.y = _forward.y * burstMag;
  _impulse.z = _forward.z * burstMag;
  cart.body.applyImpulse(_impulse, true);
  cart.body.wakeUp();
  return launchDelta;
}

/**
 * @param {number} nowMs
 * @param {any} [callbacks] Injected helpers (FX, audio, local-cart identity). Optional
 *   but required for Auto-Charge Boost auto-release FX (onBoostRelease).
 *
 * Caller invariant: {@link readBodyStateIntoScratch} has been called for `cart` so that
 * `_scratchPos`, `_scratchRot`, `_scratchLinvel`, and `_scratchAngvel` hold this cart's
 * current pose + velocities. Position/rotation/angvel stay valid for the whole pass
 * (only world.step() mutates them); linvel is re-read after each impulse-applying
 * sub-helper via {@link rereadLinvelIntoScratch} since applyImpulse mutates live linvel.
 */
function applyArcadeControls(cart, axis, dtFixed, nowMs, callbacks, guestInput = null) {
  const pos = _scratchPos;
  const rot = _scratchRot;
  const linvel = _scratchLinvel;
  const mass = getBodyMass(cart.body);

  // * Ground authority blends continuously with vertical velocity. A binary
  // * vertVel < 2.0 check caused a twitch in control authority when bouncing;
  // * smoothstep over [1.5, 2.5] fades ground grip (1.0) into air control
  // * (airControlFactor). The yThreshold gate still drops authority fully
  // * once the cart is below the arena floor (fallen).
  const vertVel = Math.abs(linvel.y - getRampTravelVelocityY(pos, linvel));
  const groundBlend = pos.y > CONFIG.fall.yThreshold
    ? THREE.MathUtils.smoothstep(vertVel, 1.5, 2.5)
    : 1;
  const controlFactor = THREE.MathUtils.lerp(
    1,
    CONFIG.driving.airControlFactor,
    groundBlend,
  );

  const yaw = yawFromQuaternion(rot);
  setForwardRightFromYaw(yaw, _forward, _right);

  // Steering grip and throttle act relative to the ground beneath the cart.
  // A stationary floor supplies no velocity. On a belt, grip preserves carry
  // even when the cart is facing across the belt.
  const surface = _getSurfaceVelocity?.(cart, pos, linvel.y, _stepRoundNowMs);
  const vx = linvel.x - (surface?.x ?? 0);
  const vz = linvel.z - (surface?.z ?? 0);
  const vForward = _forward.x * vx + _forward.y * linvel.y + _forward.z * vz;
  const vRight = _right.x * vx + _right.y * linvel.y + _right.z * vz;

  // Consume each accepted hop once, including straight hops.
  // Reconciliation reuses live grip. Replayed inputs must never advance the
  // slide timer, consume another hop or accumulate any extra charge.
  const axleOffset = 0.88; // metres from the center to either caster pair
  const liveDrift = cart.driftEnabled && !callbacks?.isReconcileReplay;
  let slide = cart.driftEnabled ? cart.driftMix ?? 0 : 0;
  if (liveDrift) {
    const turning = Math.abs(axis.turn) >= 0.1;
    const canSlide = turning && vForward > 5 && !cart.pendingRam && !axis.chargeLocked
      && !(cart.ramBoostActiveUntilMs > nowMs);
    if (cart.hopAwaitingLand && cart.driftHopSeen !== cart.lastHopAtMs) {
      cart.driftHopSeen = cart.lastHopAtMs;
      if (canSlide && !cart.driftMix && nowMs - cart.lastHopAtMs < 80) {
        cart.driftUntilMs = nowMs + 750;
      }
    }
    if (!canSlide) cart.driftUntilMs = 0;
    const active = cart.driftUntilMs > nowMs;
    slide = clamp((cart.driftMix ?? 0) + dtFixed * (active ? 10 : -5), 0, 1);
    cart.driftMix = slide;
    cart.driftSide = vRight + axleOffset * _scratchAngvel.y;
  }

  if (axis.forward !== 0 || axis.turn !== 0) {
    cart.body.wakeUp();
  }

  const rb = CONFIG.cart.ramBoost;
  const chargeCfg = rb.boostCharge;

  // Use the same cargo speed for the launch ceiling and sustained throttle.
  const baseMaxSpeed = getEffectiveMaxSpeed();
  const baseAccel = getEffectiveAccel();
  const boostedMaxSpeed = getEffectiveBoostedMaxSpeed();
  let cruiseSpeed = baseMaxSpeed;
  let cruiseAccel = baseAccel;
  const cargoCfg = CONFIG.cargo;
  if (cargoCfg) {
    const w = cart.cargoFullness01 ?? 0;
    const full = Math.max(1, cargoCfg.fullScore ?? 8);
    const baselineW = (cargoCfg.baselinePoints ?? 3) / full;
    const speedAt0 = cargoCfg.driveSpeedAtStripped ?? 1;
    const speedAt1 = cargoCfg.driveSpeedAtBoss ?? 1;
    const accelAt0 = cargoCfg.driveAccelAtStripped ?? 1;
    const accelAt1 = cargoCfg.driveAccelAtBoss ?? 1;
    let speedMul = 1;
    let accelMul = 1;
    if (baselineW <= 1e-6) {
      speedMul = THREE.MathUtils.lerp(speedAt0, speedAt1, w);
      accelMul = THREE.MathUtils.lerp(accelAt0, accelAt1, w);
    } else if (w <= baselineW) {
      const t = w / baselineW;
      speedMul = THREE.MathUtils.lerp(speedAt0, 1, t);
      accelMul = THREE.MathUtils.lerp(accelAt0, 1, t);
    } else {
      const t = (w - baselineW) / (1 - baselineW);
      speedMul = THREE.MathUtils.lerp(1, speedAt1, t);
      accelMul = THREE.MathUtils.lerp(1, accelAt1, t);
    }
    cruiseSpeed = baseMaxSpeed * speedMul;
    cruiseAccel = baseAccel * accelMul;
  }
  const nitroSpeed = Math.max(boostedMaxSpeed, cruiseSpeed * rb.nitroCruiseFactor);
  let launchDelta = 0;
  const replay = callbacks?.isReconcileReplay;
  const frame = guestInput && replay && !cart._localHostBoostLatched
    ? boostFrames.get(guestInput) : null;
  const beforeLaunch = frame && frame.start !== cart.lastRamBoostTimeMs && cart.ramBoostActiveUntilMs > nowMs;
  if (guestInput && !replay) boostFrames.set(guestInput, { start: cart.lastRamBoostTimeMs, launch: false });
  // The snapshot rewinds velocity, but the release and cooldown already ran.
  // Recompute the capped impulse from the corrected speed only on its input.
  if (frame?.launch && !beforeLaunch && cart.ramBoostActiveUntilMs > nowMs) {
    launchDelta = applyBoostLaunch(cart, rb, nitroSpeed, vForward, mass);
  }

  // * Re-arm charge while boost is held and we are not already charging / in nitro.
  // * Non-host reconcile replays older nitro:false frames which cancel charge; keydown
  // * only fires once, so the bar stayed dead until re-press (NH-BOOST retest). Host
  // * remotes already re-arm via rising-edge drain → triggerRamBoost.
  // * chargeLocked: countdown/lobby/podium (INPUT-LOCK-1) — do not start or release.
  if (
    chargeCfg?.enabled
    && !axis.chargeLocked
    && axis.boostHeld
    && !cart.isChargingBoost
  ) {
    if (callbacks?.triggerRamBoost) {
      callbacks.triggerRamBoost(cart, nowMs, { silent: Boolean(callbacks.isReconcileReplay) });
    } else {
      startRamBoost(cart, nowMs);
    }
  }

  // * Auto-Charge Boost: while charging, standard nitro is suppressed. The cart still
  // * drives normally (grip/yaw/drift untouched). Three release paths:
  // *   1. Early release > 100ms — proportional burst (tap = small dash, hold = big boom).
  // *   2. Early release <= 100ms — silent cancel (no boost, just stop SFX).
  // *   3. Full charge fires automatically, including accelerated drift charges.
  if (chargeCfg?.enabled && cart.isChargingBoost && !axis.chargeLocked) {
    const boostChargeTimeMs = getEffectiveBoostChargeTimeMs();
    // Advance the existing meter only while holding boost in a turning slide.
    if (liveDrift && slide && cart.driftUntilMs > nowMs && axis.boostHeld) {
      cart.driftPressMs ??= cart.boostChargeStartedAtMs;
      const room = boostChargeTimeMs - (nowMs - cart.boostChargeStartedAtMs);
      cart.boostChargeStartedAtMs -= Math.min(Math.max(0, room), dtFixed * 2000 * slide);
      cart.driftChargeSec = Math.min(0.25, (cart.driftChargeSec ?? 0) + dtFixed * slide);
    }
    const chargeElapsedMs = nowMs - cart.boostChargeStartedAtMs;
    // * Reconcile replays older nitro:false samples that would cancel a live hold and
    // * reset charge progress (inconsistent fire). Only honor release/cancel on live ticks;
    // * full-charge auto-release still runs in replay so host-matched windows can complete.
    const honorRelease = !callbacks?.isReconcileReplay;

    const fullCharge = axis.boostHeld && chargeElapsedMs >= boostChargeTimeMs;
    if (axis.boostCancel) {
      cancelNpcBoostCharge(cart, nowMs, callbacks);
    } else if (fullCharge || (!axis.boostHeld && honorRelease)) {
      const heldMs = liveDrift && cart.driftPressMs != null ? nowMs - cart.driftPressMs : chargeElapsedMs;
      // Fractional fixed-step timestamps can put six ticks just over 100 ms.
      if (fullCharge || heldMs > (liveDrift ? 100.000001 : 100)) {
        // Proportional burst — tap for a small dash, hold for the big boom.
        const proportionalMultiplier = clamp(
          chargeElapsedMs / boostChargeTimeMs,
          chargeCfg.boostMinMultiplier,
          chargeCfg.boostMaxMultiplier,
        );
        cart.isChargingBoost = false;
        cart.boostChargeMultiplier = proportionalMultiplier;
        // Short player bursts spend less time in nitro. The cooldown
        // starts after propulsion ends so rapid taps cannot overlap windows.
        const boostDurationMs = rb.durationSec * 1.5 * 1000 * (liveDrift ? proportionalMultiplier : 1);
        cart.boostCooldownUntilMs = nowMs + getEffectiveBoostCooldownMs() + (cart.driftEnabled ? boostDurationMs : 0);
        cart.ramBoostActiveUntilMs = nowMs + boostDurationMs;
        cart.ramBoostDurationMs = boostDurationMs;
        cart.lastRamBoostTimeMs = nowMs;
        cart.ramBoostStreakCarry = 0;
        // * Gold energy trails only for a near-full release; early taps stay simple cart neon.
        cart.nitroStreakCharged = proportionalMultiplier >= 0.85;

        // * Launch burst impulse — forward kick scaled by mass × proportional multiplier.
        const poweredExit = cart.driftEnabled && poweredExitReady(cart, proportionalMultiplier, nowMs);
        cart.boostPoweredExit = Boolean(poweredExit);
        launchDelta = applyBoostLaunch(cart, rb, nitroSpeed, vForward, mass);
        if (guestInput) boostFrames.set(guestInput, { start: nowMs, launch: true });

        cart.npcBoostChargeTargetSlotIndex = null;
        callbacks?.onBoostRelease?.(cart);
      } else {
        // * Released before 100ms — cancel charge silently, no boost.
        cart.isChargingBoost = false;
        cart.npcBoostChargeTargetSlotIndex = null;
        callbacks?.onBoostCancel?.(cart);
      }
    }
  }

  // * A charging cart must not also benefit from a lingering nitro window, so treat
  // * nitro as inactive while the charge is building. Once released above, the freshly
  // * set ramBoostActiveUntilMs re-enables nitro for the normal drive pass this frame.
  const nitroActive = rb.enabled && !beforeLaunch
    && !cart.isChargingBoost
    && nowMs <= cart.ramBoostActiveUntilMs;
  if (!beforeLaunch && !nitroActive && !cart.isChargingBoost && cart.ramBoostDurationMs) {
    cart.boostPoweredExit = false;
    cart.boostLaunchSpeed = 0;
    cart.ramBoostDurationMs = 0;
  }
  const nitroForward = nitroActive && axis.forward > 0;

  // * Continuous grip: full grip at zero steer, drift grip at full lock — eliminates the
  // * step-function snap that caused violent jitter when transitioning into/out of a drift.
  const steerMag = Math.abs(axis.turn);
  const gripBase = THREE.MathUtils.lerp(
    CONFIG.driving.lateralGrip,
    CONFIG.driving.lateralGrip * CONFIG.driving.driftGripFactor,
    steerMag,
  );
  let grip = gripBase;
  if (nitroForward && rb.nitroGripFactor != null) {
    grip *= rb.nitroGripFactor;
  }
  // * Living Cargo top-heavy handling — a fuller cart (higher round score) slides wider.
  // * Life-cargo weight (cargoLoad.js): baseline grip stays 1.0; boss slides wider.
  const cargoWeight01 = cart.cargoFullness01 ?? 0;
  const cargoGripFullFactor = CONFIG.cargo?.gripFullFactor;
  if (cargoGripFullFactor != null && cargoWeight01 > 0) {
    const full = Math.max(1, CONFIG.cargo?.fullScore ?? 8);
    const baselineW = (CONFIG.cargo?.baselinePoints ?? 3) / full;
    if (cargoWeight01 > baselineW && baselineW < 1) {
      const t = (cargoWeight01 - baselineW) / (1 - baselineW);
      grip *= THREE.MathUtils.lerp(1, cargoGripFullFactor, t);
    }
  }
  // * Clamp the lateral grip delta-v so it can only kill vRight, never reverse it.
  // * Without this, a large grip * dtFixed product overshoots zero and induces jitter.
  let dvRight = THREE.MathUtils.clamp(
    (-vRight) * grip * dtFixed,
    -Math.abs(vRight),
    Math.abs(vRight),
  );
  // The front casters sit 0.88 m ahead of the center. Their lateral speed
  // is vRight - yaw * 0.88. Account for the heading change over this step.
  // Steer around that axle without adding speed or absorbing a ram.
  const pivot = !cart.pendingRam && !nitroActive && vForward > 5 ? slide : 0;
  if (pivot) {
    const yaw = _scratchAngvel.y;
    const target = yaw * (axleOffset - vForward * dtFixed);
    const correction = (target - vRight) * Math.min(1, 42 * dtFixed);
    const limit = 120 * dtFixed;
    const braking = clamp(correction, Math.max(-limit, Math.min(0, -vRight)),
      Math.min(limit, Math.max(0, -vRight)));
    dvRight += pivot * (braking - dvRight);
  }
  // Keep normal grip during forward driving, drift hops and nitro. Blend back to
  // full grip at both ends so extreme launches still brake quickly.
  const slip = Math.abs(vRight);
  if (!slide && !nitroActive && !cart.hopAwaitingLand && slip > 8 && slip > Math.abs(vForward)) {
    const limit = CONFIG.driving.maxLateralDecel * dtFixed;
    const mix = THREE.MathUtils.smoothstep(slip, 8, 12) * (1 - THREE.MathUtils.smoothstep(slip, 20, 32));
    dvRight += mix * (clamp(dvRight, -limit, limit) - dvRight);
  }
  const recovering = _stepIsHost && cartRaveCombat && !replay && cart.raveRecoverySteps > 0;
  if (recovering) {
    cart.raveRecoverySteps--;
    dvRight *= 0.75;
  }
  const gripMag = mass * dvRight;
  _impulse.x = _right.x * gripMag;
  _impulse.y = _right.y * gripMag;
  _impulse.z = _right.z * gripMag;
  cart.body.applyImpulse(_impulse, true);

  if (axis.forward !== 0) {
    // Instant NPC boosts have no launch impulse. Keep their existing runway
    // speed and braking so the bot's safety check uses the same speed.
    const instant = nitroForward && cart.boostChargeMultiplier === 0;
    let targetSpeed = axis.forward < 0 ? -CONFIG.driving.reverseMaxSpeed
      : instant ? boostedMaxSpeed : nitroForward ? nitroSpeed : cruiseSpeed;
    let accelRate = nitroForward
      ? (rb.boostedAccel ?? baseAccel * (CONFIG.ramming.nitroAccelMultiplier ?? 1.6))
      : axis.forward > 0 ? cruiseAccel : baseAccel;
    if (nitroForward && rb.launchAccelMul != null && rb.launchWindowSec > 0) {
      const boostDurationMs =
        cart.ramBoostDurationMs > 0 && cart.boostChargeMultiplier !== 0
          ? cart.ramBoostDurationMs
          : rb.durationSec * 1000;
      const nitroElapsedSec = Math.max(
        0,
        (boostDurationMs - (cart.ramBoostActiveUntilMs - nowMs)) / 1000,
      );
      if (nitroElapsedSec < rb.launchWindowSec) {
        accelRate *= rb.launchAccelMul;
      }
    }
    // Budget for sideways momentum. Do not add a second source of speed.
    if (slide && targetSpeed > 0 && !nitroForward) {
      const available = Math.sqrt(Math.max(0, targetSpeed ** 2 - vRight ** 2));
      targetSpeed = Math.min(targetSpeed, Math.max(vForward, available));
    }
    // The cached body velocity predates the launch. Do not accelerate twice
    // or brake away the peak on the release step.
    // Rapier already removes speed through drag and floor friction. Follow
    // a falling target instead of adding 28 m/s² of braking to those losses.
    // Above cruise the curve can slow the cart but cannot replace lost speed.
    if (!beforeLaunch && !launchDelta && cart.boostLaunchSpeed) {
      const age = Math.max(0, nowMs - cart.lastRamBoostTimeMs) / 1000;
      const coast = cart.boostLaunchSpeed - rb.overspeedDecayAccel * age;
      if (!nitroForward || instant || vForward <= targetSpeed || coast <= targetSpeed) {
        cart.boostLaunchSpeed = 0;
      } else {
        targetSpeed = Math.min(coast, vForward);
      }
    }
    if (recovering) accelRate *= 0.35;
    const speedError = targetSpeed - (vForward + launchDelta);
    const maxDeltaV = nitroForward && !instant && speedError < 0
      ? (launchDelta > 0 ? 0 : rb.overspeedDecayAccel * dtFixed)
      : accelRate * controlFactor * dtFixed;
    const dvForward = Math.max(-maxDeltaV, Math.min(maxDeltaV, speedError));
    if (Math.abs(dvForward) > 1e-4) {
      const driveMag = mass * dvForward;
      _impulse.x = _forward.x * driveMag;
      _impulse.y = _forward.y * driveMag;
      _impulse.z = _forward.z * driveMag;
      cart.body.applyImpulse(_impulse, true);
    }
  }

  // Only player hops get extra yaw. Keep torque at neutral to arrest spin
  // when the driver releases steering before the tires touch down.
  const airTurn = cart.driftEnabled && cart.hopAwaitingLand && cart.hopAirborne
    && pos.y > CONFIG.fall.yThreshold && !cart.pendingRam;
  if (airTurn && axis.turn !== 0) cart.lastAirTurnHop = cart.lastHopAtMs;
  const settleTurn = airTurn && cart.lastAirTurnHop === cart.lastHopAtMs;
  if (axis.turn !== 0 || pivot || settleTurn) {
    // * angvel is stable across linear impulses — safe to read from the cached scratch.
    const av = _scratchAngvel;
    // Restore yaw only on launch bounces. Keep throttle, drift and the
    // initial impact unchanged. Intentional hops use a separate target.
    const recovery = _stepIsHost ? cart.centerRecovery : null;
    let steering = controlFactor + (1 - controlFactor) * 0.5 * slide;
    if (recovery && groundBlend > 0 && !cart.hopAwaitingLand && !cart.pendingRam
        && pos.y > CONFIG.fall.yThreshold) {
      const fadeIn = THREE.MathUtils.smoothstep(recovery.age, 0.05, 0.15);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(recovery.age, 0.8, 1.1);
      steering += (1 - steering) * 0.65 * recovery.strength * fadeIn * fadeOut;
    }
    // The tires resist rotation on the ground. Match that response in
    // flight before applying the turn bonus (Night Shift driving trial).
    if (airTurn) steering = CONFIG.cart.hop.turnMultiplier * 0.74;
    const desiredYawRate = axis.turn * CONFIG.driving.tankYawRate * steering;
    const yawError = desiredYawRate - av.y;
    const torqueImpulseY = yawError * CONFIG.driving.yawResponsiveness * mass * dtFixed
      * (axis.turn === 0 && !airTurn ? pivot * 0.35 : 1);
    _torqueImpulse.x = 0;
    _torqueImpulse.y = torqueImpulseY;
    _torqueImpulse.z = 0;
    cart.body.applyTorqueImpulse(_torqueImpulse, true);

    // * Apply extraYawDamping as an opposing angular impulse proportional to current yaw rate.
    // * Counter-torque scales with steer magnitude so light steering keeps authority while
    // * full-lock turns bleed off overshoot (prevents the high-responsiveness torque from
    // * swinging the cart past the intended heading).
    const yawDamp = CONFIG.driving.extraYawDamping ?? 0;
    if (yawDamp > 0) {
      _torqueImpulse.x = 0;
      _torqueImpulse.y = -av.y * yawDamp * steerMag * mass * dtFixed;
      _torqueImpulse.z = 0;
      cart.body.applyTorqueImpulse(_torqueImpulse, true);
    }

    const speedForDrift = Math.abs(vForward);
    if (axis.turn !== 0 && speedForDrift > 0.25) {
      const driftMul = nitroActive && rb.nitroDriftMul != null ? rb.nitroDriftMul : 1;
      const driftMag =
        speedForDrift *
        CONFIG.driving.driftImpulseStrength *
        (1 - pivot) *
        driftMul *
        controlFactor *
        mass *
        dtFixed *
        axis.turn *
        Math.sign(vForward || 1);
      _impulse.x = _right.x * driftMag;
      _impulse.y = _right.y * driftMag;
      _impulse.z = _right.z * driftMag;
      cart.body.applyImpulse(_impulse, true);
    }
  }

  // * Re-read linvel before the sub-helpers: the impulses above mutated the body's live
  // * linvel, and applyEnvironmentResponse/applySquareHoleLipAssist/applyGeometryUnstick
  // * all read post-drive velocity. Position and rotation are unchanged (no world.step()
  // * has run), so _scratchPos/_scratchRot stay valid for all sub-helpers.
  rereadLinvelIntoScratch(cart);
  applyEnvironmentResponse(cart, dtFixed);
  rereadLinvelIntoScratch(cart);
  // * Storerooms registers a suctionBand → holes pull carts in (replaces the outward rescue).
  // * Other square-void levels (none today) fall back to the gentle lip rescue.
  if (_levelHazards?.suctionBand) {
    applySquareHoleSuction(cart, dtFixed, nowMs);
  } else {
    applySquareHoleLipAssist(cart, dtFixed, nowMs);
  }
  rereadLinvelIntoScratch(cart);
  // * Solid un-climbable obstacles (Storerooms furniture pile) shove pressing carts back out.
  applyWallKeepOutBounce(cart, dtFixed);
  rereadLinvelIntoScratch(cart);
  applyGeometryUnstick(cart, dtFixed, nowMs);

  // * Pitch/roll angular clamp intentionally off — V1 tipping must stay free near the hole lip.

  // * Spilling Cart VFX trigger — fires after 0.5s of continuous tipping past 0.3 up-dot.
  {
    _tipQuatScratch.set(rot.x, rot.y, rot.z, rot.w);
    _upVecScratch.set(0, 1, 0).applyQuaternion(_tipQuatScratch);
    const upDot = _upVecScratch.y;
    if (upDot < 0.3 && !cart.hasSpilled) {
      if (!cart.tipOverStartMs) {
        cart.tipOverStartMs = nowMs;
      } else if (nowMs - cart.tipOverStartMs > 500) {
        if (!callbacks?.isReconcileReplay) {
          if (callbacks?.onSpill) callbacks.onSpill(cart, nowMs);
          else if (_stepIsHost) resolveCargoSpill(cart, nowMs);
          cart.hasSpilled = true;
          cart.tipOverStartMs = null;
        }
      }
    } else {
      cart.tipOverStartMs = null;
    }
  }
}

/**
 * Hard-cancels a host NPC charge when its target or path becomes unsafe. This differs
 * from the human early-release branch: it never applies a burst or opens nitro.
 *
 * @param {any} cart
 * @param {number} nowMs
 * @param {{ onBoostCancel?: (cart: any) => void }} [callbacks]
 * @returns {boolean} true when a live charge was cancelled
 */
export function cancelNpcBoostCharge(cart, nowMs, callbacks) {
  if (!cart?.isChargingBoost) return false;
  cart.isChargingBoost = false;
  cart.boostChargeStartedAtMs = 0;
  cart.boostChargeMultiplier = 1;
  cart.nitroStreakCharged = false;
  // * NPC instant, charged, and cancelled attempts share one cooldown family.
  cart.lastRamBoostTimeMs = nowMs;
  cart.npcBoostChargeTargetSlotIndex = null;
  callbacks?.onBoostCancel?.(cart);
  return true;
}

// * Storerooms void suction (playtest 2026-07-15: the outward lip rescue made the holes feel
// * safe and kills near-impossible). Replaces that rescue on any level that registers a
// * `suctionBand` — a cart in the flat-floor band just outside a void is dragged toward it,
// * pull ramping with depth so the OUTER half is escapable at full throttle while deep capture,
// * or a shove, commits. Symmetric across humans and NPCs (asymmetric physics reads as
// * cheating); bots keep clear via the widened keep-out in the level's aiHazards. The band
// * WIDTH is owned by the level (`_levelHazards.suctionBand`); these are the force-feel knobs.
const SUCTION_PEAK_ACCEL = 33; // m/s² inward at the floor lip, linear to 0 at the band's outer edge (+10% per playtest 2026-07-16)
const SUCTION_CAPTURE_GAIN = 2.4; // extra inward m/s² per m/s of shove-in velocity (depth-scaled)
const SUCTION_CREDIT_DEPTH = 0.4; // only keep kill-credit alive once this deep in the band
const SUCTION_CREDIT_KEEPALIVE_MS = 2600; // recent-ram window refreshed while suction holds a cart
const SUCTION_CREDIT_THROTTLE_MS = 500; // min gap between credit re-stamps per cart

/**
 * * Pure suction solve for a point inside a registered `suctionBand`. Returns the inward pull
 * acceleration (m/s²) and unit direction toward the nearest void, plus band depth (0 at the
 * outer edge → 1 at the lip), or null when outside every band or no band is registered.
 * Exported for tests; the impulse application + credit keepalive live in applySquareHoleSuction.
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} vx Planar velocity X (for the shove-in capture assist).
 * @param {number} vz Planar velocity Z.
 * @returns {{ inwardX: number, inwardZ: number, accel: number, depth: number } | null}
 */
export function computeSquareHoleSuction(px, pz, vx, vz) {
  const bandWidth = _levelHazards?.suctionBand;
  if (!bandWidth) return null;
  const { cheb, hole } = nearestSquareHole(px, pz);
  const depth = clamp((_levelHazards.half + bandWidth - cheb) / bandWidth, 0, 1);
  if (depth <= 0) return null;

  const dx = px - hole.x;
  const dz = pz - hole.z;
  const len = Math.hypot(dx, dz) || 1;
  const inwardX = -dx / len;
  const inwardZ = -dz / len;

  const towardHole = vx * inwardX + vz * inwardZ; // + = already sliding / being shoved inward
  let accel = depth * SUCTION_PEAK_ACCEL;
  if (towardHole > 0) accel += towardHole * SUCTION_CAPTURE_GAIN * depth;

  return { inwardX, inwardZ, accel, depth };
}

/**
 * * Storerooms void suction — see the SUCTION_* block. Reads pos + linvel from the module
 * scratch cache (populated by the caller). The force runs wherever the cart's physics is
 * simulated (host: all carts; client: its predicted local cart) so prediction stays consistent;
 * the kill-credit refresh is host-gated via `_stepIsHost`.
 *
 * @param {any} cart
 * @param {number} dtFixed
 * @param {number} nowMs
 */
function applySquareHoleSuction(cart, dtFixed, nowMs) {
  if (!_levelHazards?.suctionBand || !cart?.body || cart.respawnAtMs != null || !dtFixed) return;

  const pos = _scratchPos;
  const lv = _scratchLinvel;
  const s = computeSquareHoleSuction(pos.x, pos.z, lv.x, lv.z);
  if (!s) return;

  const mass = getBodyMass(cart.body);
  const mag = s.accel * mass * dtFixed;
  _impulse.x = s.inwardX * mag;
  _impulse.y = 0;
  _impulse.z = s.inwardZ * mag;
  cart.body.applyImpulse(_impulse, true);
  cart.body.wakeUp();

  // * Kill-credit keepalive (host only): while suction drags a just-rammed cart in, keep the
  // * shover's attribution fresh so a slow drag-to-fall still credits them, not "fell off". The
  // * ordinary ram→fall path already fits inside hitWindowMs; this only covers lingering captures.
  if (
    _stepIsHost
    && s.depth > SUCTION_CREDIT_DEPTH
    && (cart.slotIndex ?? -1) >= 0
    && cart.lastRammedAtMs != null
    && nowMs - cart.lastRammedAtMs < SUCTION_CREDIT_KEEPALIVE_MS
    && nowMs - (cart.suctionCreditStampMs ?? 0) > SUCTION_CREDIT_THROTTLE_MS
  ) {
    const prior = GameState.getLastHitBy().get(cart.slotIndex);
    if (prior && prior.attackerSlotIndex >= 0 && prior.attackerSlotIndex !== cart.slotIndex) {
      GameState.recordHit(
        cart.slotIndex,
        prior.attackerSlotIndex,
        prior.wasCritical,
        prior.impactSpeed,
        prior.fromPodium,
      );
      cart.suctionCreditStampMs = nowMs;
    }
  }
}

// * Wall keep-out bounce (Storerooms furniture pile). Rapier's contact solver alone cannot
// * free a cart pressing into the hull: arcade drive re-feeds the contact every tick, and
// * applyGeometryUnstick only arms after 2s under 1.2 m/s AND under 0.45m of travel, so a cart
// * sawing the face at 2-3 m/s never qualifies. STORE-PILE-1's 0.9m origin pad missed
// * head-on contact (body origin sits ~hz outside the hull). Depth is now measured from the
// * hull surface to the cart's forward half-extent. Drive-strip removes only this frame's
// * inward drive increment — not a full linvel reflect, which would throw into the corner
// * voids. Symmetric across humans and NPCs. Only `wall` zones qualify, so Sundial's
// * drivable podium is untouched.
const WALL_BOUNCE_PRESS = 0.3; // m extra press beyond cart hz where the pad still counts
const WALL_BOUNCE_PEAK_ACCEL = 17; // m/s² outward at full penetration, for a stationary wedge
const BOX_WALL_BOUNCE_PEAK_ACCEL = 42; // m/s² stronger outward bounce off flat stage plinth walls
const WALL_BOUNCE_MAX_DV = 4; // m/s outward cap per step — stops a hole-feeding launch
const BOX_WALL_BOUNCE_MAX_DV = 6.5; // m/s outward cap for flat stage wall bounce
const WALL_BOUNCE_MAX_Y = 1.6; // m — above this a cart is ON the pile, not wedged against it

/** Pad reach from the keep-out surface: cart forward half-extent + press. */
function wallBounceReach() {
  return CONFIG.cart.size.z / 2 + WALL_BOUNCE_PRESS;
}

/**
 * * Pure bounce solve for a body origin near a `wall` circular keep-out. Depth is 0 when
 * the origin is `reach` metres outside the keep-out radius (nose just short of the hull)
 * and 1 at the keep-out surface. Walk-out accel does not depend on speed — drive-strip
 * lives in {@link resolveWallKeepOutDeltaV}. Exported for tests.
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} [_vx] unused; kept so call sites and tests stay stable
 * @param {number} [_vz] unused
 * @returns {{ outX: number, outZ: number, accel: number, depth: number, isBox?: boolean } | null}
 */
export function computeWallKeepOutBounce(px, pz, _vx, _vz, py = 0) {
  const reach = wallBounceReach();
  let best = null;
  let bestDepth = 0;

  // * Surface levels (Slickrock) leave their solid props to the colliders instead of bouncing
  // * carts off them; bots steer around them. tests/physics/wallKeepOutBounce.test.js pins
  // * that: a `wall: true` zone published with a `sampleDriveSurface` must return null here.
  const zones = (_levelHazards ?? _octagonHazards)?.circularKeepOuts;
  if (zones?.length) {
    for (let i = 0; i < zones.length; i += 1) {
      const ko = zones[i];
      if (!ko.wall) continue;
      const dx = px - ko.x;
      const dz = pz - ko.z;
      const dist = Math.hypot(dx, dz);
      const surfaceGap = dist - ko.radius;
      const depth = clamp((reach - surfaceGap) / reach, 0, 1);
      if (depth <= 0 || depth <= bestDepth) continue;
      const len = dist || 1;
      bestDepth = depth;
      best = dist > 1e-6
        ? { outX: dx / len, outZ: dz / len, depth }
        : { outX: 1, outZ: 0, depth };
    }
  }

  const boxes = _squareArenaHazards?.boxKeepOuts;
  if (boxes?.length) {
    for (let i = 0; i < boxes.length; i += 1) {
      const ko = boxes[i];
      if (!ko.wall) continue;
      if (py > (ko.maxY ?? WALL_BOUNCE_MAX_Y)) continue;
      const cx = clamp(px, ko.x - ko.hx, ko.x + ko.hx);
      const cz = clamp(pz, ko.z - ko.hz, ko.z + ko.hz);
      const dx = px - cx;
      const dz = pz - cz;
      const dist = Math.hypot(dx, dz);
      const depth = clamp((reach - dist) / reach, 0, 1);
      if (depth <= 0 || depth <= bestDepth) continue;
      bestDepth = depth;
      if (dist > 1e-6) {
        best = { outX: dx / dist, outZ: dz / dist, depth, isBox: true };
      } else {
        const penX = ko.hx - Math.abs(px - ko.x);
        const penZ = ko.hz - Math.abs(pz - ko.z);
        best = penX <= penZ
          ? { outX: px >= ko.x ? 1 : -1, outZ: 0, depth: 1, isBox: true }
          : { outX: 0, outZ: pz >= ko.z ? 1 : -1, depth: 1, isBox: true };
      }
    }
  }
  if (!best) return null;

  const peakAccel = best.isBox ? BOX_WALL_BOUNCE_PEAK_ACCEL : WALL_BOUNCE_PEAK_ACCEL;
  return {
    outX: best.outX,
    outZ: best.outZ,
    accel: best.depth * peakAccel,
    depth: best.depth,
    isBox: best.isBox === true,
  };
}

/**
 * * Outward planar Δv for one physics step. Walk-out accel plus (when still driving in)
 * this frame's inward drive increment, capped so a ram cannot launch into a void.
 *
 * @param {number} vx
 * @param {number} vz
 * @param {{ outX: number, outZ: number, depth: number, accel: number, isBox?: boolean }} bounce
 * @param {number} dtFixed
 * @returns {{ dvx: number, dvz: number }}
 */
export function resolveWallKeepOutDeltaV(vx, vz, bounce, dtFixed) {
  if (!bounce || !dtFixed) return { dvx: 0, dvz: 0 };
  const inward = -(vx * bounce.outX + vz * bounce.outZ);
  const maxStrip = (CONFIG.cart.ramBoost?.boostedAccel ?? getEffectiveAccel()) * dtFixed;
  let outwardDv = bounce.accel * dtFixed;
  if (inward > 0) {
    // Flat stage walls also reflect part of incoming speed so carts bounce cleanly off instead of sticking.
    outwardDv += bounce.isBox ? Math.min(inward * 1.45, maxStrip * 2.2) : Math.min(inward, maxStrip);
  }
  const maxDv = bounce.isBox ? BOX_WALL_BOUNCE_MAX_DV : WALL_BOUNCE_MAX_DV;
  outwardDv = Math.min(outwardDv, maxDv);
  return { dvx: bounce.outX * outwardDv, dvz: bounce.outZ * outwardDv };
}

/**
 * * Storerooms furniture-pile bounce — see the WALL_BOUNCE_* block. Reads pos + linvel from
 * the module scratch cache (populated by the caller). Runs wherever the cart's physics is
 * simulated (host: all carts; client: its predicted local cart) so prediction stays consistent.
 *
 * @param {any} cart
 * @param {number} dtFixed
 */
function applyWallKeepOutBounce(cart, dtFixed) {
  if (!cart?.body || cart.respawnAtMs != null || !dtFixed) return;

  const pos = _scratchPos;
  // * A cart launched onto the pile top is inside the radius but not wedged — leave it be.
  // * Square-arena box keep-outs carry per-box maxY so carts on high roofs are unaffected.
  if (!_squareArenaHazards?.boxKeepOuts?.length && pos.y > WALL_BOUNCE_MAX_Y) return;

  const lv = _scratchLinvel;
  const b = computeWallKeepOutBounce(pos.x, pos.z, lv.x, lv.z, pos.y);
  if (!b) return;

  const d = resolveWallKeepOutDeltaV(lv.x, lv.z, b, dtFixed);
  if (d.dvx === 0 && d.dvz === 0) return;

  const mass = getBodyMass(cart.body);
  _impulse.x = d.dvx * mass;
  _impulse.y = 0;
  _impulse.z = d.dvz * mass;
  cart.body.applyImpulse(_impulse, true);
  cart.body.wakeUp();
}

/**
 * * Backrooms void lip — outward impulse so carts (especially NPCs) don't slide down chamfers.
 * Superseded by suction on levels that register a `suctionBand` (see applyArcadeControls);
 * retained for any future square-void level that wants the gentle rescue instead.
 *
 * Reads pos + linvel from the module scratch cache (populated by the caller); avoids
 * redundant Rapier getter allocations.
 *
 * @param {any} cart
 * @param {number} dtFixed
 */
function applySquareHoleLipAssist(cart, dtFixed, nowMs) {
  if (!_levelHazards?.arenaHalf || !cart?.body || cart.respawnAtMs != null || !dtFixed) return;

  // * Stand down after a qualified ram: this outward shove was fighting the shover's
  // * kill — a rammed cart got rescued from the very hole it was knocked toward, which
  // * read as "my hit did nothing" and made Storerooms kills feel impossible
  // * (playtest 2026-07-15). The window comfortably outlasts the 3-step ram spread.
  if (nowMs != null && cart.lastRammedAtMs != null && nowMs - cart.lastRammedAtMs < 1200) return;

  const pos = _scratchPos;
  const { cheb, hole } = nearestSquareHole(pos.x, pos.z);
  const lip = squareHoleKeepOutRadius(0);
  // * Only when hugging the lip — don't fight NPCs driving through outer gutters.
  if (cheb >= lip + 0.45) return;

  const dx = pos.x - hole.x;
  const dz = pos.z - hole.z;
  const len = Math.hypot(dx, dz) || 1;
  const outwardX = dx / len;
  const outwardZ = dz / len;
  const lv = _scratchLinvel;
  const towardHole = -(lv.x * outwardX + lv.z * outwardZ);
  const urgency = clamp((lip + 0.45 - cheb) / 0.45, 0, 1);
  if (urgency <= 0 || towardHole < 0.35) return;

  const mass = getBodyMass(cart.body);
  // * The local human can see the void and may be committing to a deliberate edge play, so
  // * give them only a faint safety nudge instead of a full outward shove that fights their
  // * input. NPCs (and remote carts) keep the full assist — they rely on it to not slide in.
  const assistScale = cart === _collisionCallbacks.localCart ? 0.4 : 1;
  const baseOut = (3 + urgency * 6) * mass * dtFixed * assistScale;
  _impulse.x = outwardX * baseOut;
  _impulse.z = outwardZ * baseOut;
  const boost = towardHole * 8 * mass * dtFixed * assistScale;
  _impulse.x += outwardX * boost;
  _impulse.z += outwardZ * boost;
  _impulse.y = urgency * 2 * mass * dtFixed * assistScale;
  cart.body.applyImpulse(_impulse, true);
  cart.body.wakeUp();
}

/**
 * Applies periodic upward / jitter impulses when a cart has been wedged against static
 * geometry for a few seconds — frees many trimesh / hull snags before the 10s idle respawn.
 *
 * Reads pos + linvel from the module scratch cache (populated by the caller); avoids
 * redundant Rapier getter allocations.
 *
 * @param {any} cart
 * @param {number} dtFixed
 * @param {number} nowMs
 */
function applyGeometryUnstick(cart, dtFixed, nowMs) {
  if (!cart?.body || cart.respawnAtMs != null || !dtFixed || dtFixed <= 0) return;

  const pos = _scratchPos;
  if (isOnSpawnBooth(pos)) {
    cart.unstickStillSinceMs = 0;
    return;
  }

  const lv = _scratchLinvel;
  const planarSpeed = Math.hypot(lv.x, lv.z);
  const moved = Math.hypot(pos.x - cart.idleAnchorX, pos.z - cart.idleAnchorZ);
  const stuckCfg = CONFIG.fall?.stuck;
  const radiusM = stuckCfg?.positionRadiusM ?? 0.45;

  if (planarSpeed > 1.2 || moved > radiusM) {
    cart.unstickStillSinceMs = 0;
    return;
  }

  if (!Number.isFinite(cart.unstickStillSinceMs) || cart.unstickStillSinceMs <= 0) {
    cart.unstickStillSinceMs = nowMs;
    return;
  }

  const stuckMs = nowMs - cart.unstickStillSinceMs;
  const unstickAfterMs = stuckCfg?.unstickAfterMs ?? 2000;
  if (stuckMs < unstickAfterMs) return;

  cart.body.wakeUp();
  const mass = getBodyMass(cart.body);
  const phase = (cart.slotIndex || 0) * 1.37;
  const jitter = nowMs * 0.003 + phase;
  _impulse.x = Math.cos(jitter) * 2.2 * mass * dtFixed;
  _impulse.y = 3.0 * mass * dtFixed;
  _impulse.z = Math.sin(jitter) * 2.2 * mass * dtFixed;
  cart.body.applyImpulse(_impulse, true);
  // * HOLE-FRICTION-COMBINE-1 — hole mode owns friction while overhanging. Unstick
  // * impulse may still free a wedge; the μ cut must not overwrite lowFriction/Min
  // * (call order: env then unstick). Non-hole: cut μ and clear the mode cache so
  // * the next env pass re-applies normal cleanly.
  if (cart._frictionMode === "hole") return;
  if (cart.collider?.setFriction) {
    cart.collider.setFriction((CONFIG.cart.friction ?? 1.1) * 0.35);
    cart._frictionMode = null;
  }
}

// Only discount motion shared by both carts. Use the full horizontal velocity
// difference so a hard glancing hit still counts even with little radial motion.
function coastingDelta(a, b) {
  if (a.x * b.x + a.z * b.z <= 0) return Infinity;
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * * Returns a ramming qualification score for rammer → victim, or 0 if the hit does not qualify.
 *
 * Reads pre-fetched pos + linvel from the supplied ram state buffers instead of calling
 * the Rapier getters again. State is fetched once per pair in {@link resolveCartRamCollision}
 * and shared with {@link applyRammingImpulse}.
 *
 * @param {{ pos: { x: number, y: number, z: number }, linvel: { x: number, y: number, z: number } }} rammerState
 * @param {{ pos: { x: number, y: number, z: number }, linvel: { x: number, y: number, z: number } }} victimState
 * @returns {number}
 */
export function getRammingQualificationScore(rammerState, victimState) {
  const rv = rammerState.linvel;
  const speed = planarSpeed(rv);
  if (speed < CONFIG.ramming.minSpeed) return 0;

  _planarDir.set(rv.x, 0, rv.z);
  const dirLen = _planarDir.length();
  if (dirLen <= 1e-6) return 0;
  _planarDir.multiplyScalar(1 / dirLen);

  const vv = victimState.linvel;
  if (coastingDelta(rv, vv) < CONFIG.ramming.minSpeed) return 0;
  const closingSpeed = Math.max(speed, speed + (-(vv.x * _planarDir.x + vv.z * _planarDir.z)));

  const rp = rammerState.pos;
  const vp = victimState.pos;
  _toVictim.set(vp.x - rp.x, 0, vp.z - rp.z);
  if (_toVictim.lengthSq() < 1e-6) return 0;
  _toVictim.normalize();

  if (_planarDir.dot(_toVictim) < CONFIG.ramming.alignmentDotMin) return 0;

  return closingSpeed;
}

/**
 * * Picks the dominant rammer/victim pair for a cart-on-cart collision.
 *
 * Fetches each cart's pos + linvel ONCE into the module ram-state buffers, then shares
 * them with {@link getRammingQualificationScore} (both directions) and the downstream
 * {@link applyRammingImpulse}. Collapses ~12 Rapier getter allocs per pair down to 4.
 *
 * @param {any} c1
 * @param {any} c2
 * @param {number} [nowMs]
 * @returns {{ rammer: any, victim: any, rammerState: any, victimState: any } | null}
 */
export function resolveCartRamCollision(c1, c2, nowMs = Number.POSITIVE_INFINITY) {
  readRamStateIntoPreStep(c1, _ramStateA);
  readRamStateIntoPreStep(c2, _ramStateB);

  const score1 = getRammingQualificationScore(_ramStateA, _ramStateB);
  const score2 = getRammingQualificationScore(_ramStateB, _ramStateA);
  if (score1 <= 0 && score2 <= 0) return null;
  // Both qualification scores can include the same closing speed. For
  // opposing approaches, credit the faster inbound cart in either pair order.
  let first = score1 >= score2;
  if (score1 > 0 && score2 > 0) {
    const dx = _ramStateB.pos.x - _ramStateA.pos.x;
    const dz = _ramStateB.pos.z - _ramStateA.pos.z;
    const a = _ramStateA.linvel.x * dx + _ramStateA.linvel.z * dz;
    const b = -(_ramStateB.linvel.x * dx + _ramStateB.linvel.z * dz);
    const distance = Math.hypot(dx, dz);
    if (a >= 0.85 * distance * planarSpeed(_ramStateA.linvel)
      && b >= 0.85 * distance * planarSpeed(_ramStateB.linvel)) {
      if (a === b) {
        const boost1 = nowMs <= (c1.ramBoostActiveUntilMs || 0);
        const boost2 = nowMs <= (c2.ramBoostActiveUntilMs || 0);
        first = boost1 !== boost2 ? boost1 : c1.slotIndex <= c2.slotIndex;
      } else {
        first = a > b;
      }
    }
  }
  if (first) {
    return { rammer: c1, victim: c2, rammerState: _ramStateA, victimState: _ramStateB };
  }
  return { rammer: c2, victim: c1, rammerState: _ramStateB, victimState: _ramStateA };
}

/**
 * Shared knockback/FX math for one closing speed, so the live post-collision
 * read and the solver-arrest fallback present identical curves.
 *
 * RAM-ARREST-1 — pure math, no side effects. Callers gate impulse, combo,
 * and host-tail eligibility; intensity alone never credits anything.
 */
function ramKnockbackForClosing(closingSpeed, victim, isBoosting, relativeSpeed) {
  const victimWeight01 = victim.cargoFullness01 ?? 0;
  const cargoCfg = CONFIG.cargo;
  let cargoRamIncoming = 1;
  if (cargoCfg) {
    const full = Math.max(1, cargoCfg.fullScore ?? 8);
    const baselineW = (cargoCfg.baselinePoints ?? 3) / full;
    const at0 = cargoCfg.ramIncomingAtStripped ?? 1;
    const at1 = cargoCfg.ramIncomingAtBoss ?? 1;
    if (baselineW <= 1e-6) {
      cargoRamIncoming = THREE.MathUtils.lerp(at0, at1, victimWeight01);
    } else if (victimWeight01 <= baselineW) {
      cargoRamIncoming = THREE.MathUtils.lerp(at0, 1, victimWeight01 / baselineW);
    } else {
      cargoRamIncoming = THREE.MathUtils.lerp(
        1,
        at1,
        (victimWeight01 - baselineW) / (1 - baselineW),
      );
    }
  }
  const mass = getBodyMass(victim.body);
  const boostMul = CONFIG.ramming.boostImpulseMultiplier ?? 2;
  const ramStrength = getEffectiveRammingStrength();
  const base = ramStrength * closingSpeed * mass * cargoRamIncoming;
  let limit = CONFIG.ramming.maxImpulse;
  // For carts travelling together, cap the shove by the speed difference
  // through 2 m/s. Ease back to the original limit by 4 m/s, before nitro.
  if (relativeSpeed < 4) {
    const gentle = ramStrength * relativeSpeed * mass * cargoRamIncoming;
    limit = THREE.MathUtils.lerp(Math.min(gentle, limit), limit, THREE.MathUtils.smoothstep(relativeSpeed, 2, 4));
    if (isBoosting && relativeSpeed > 2) {
      // Ease toward this hit's available impulse. Keep at least the ordinary
      // shove after nitro, and restore the full multiplier at 4 m/s.
      const full = Math.min(base, CONFIG.ramming.maxImpulse);
      const t = (relativeSpeed - 2) / 2;
      const nitroLimit = THREE.MathUtils.lerp(Math.min(gentle, full), full, t / (4 - 3 * t));
      limit = Math.min(limit, Math.max(nitroLimit, limit / boostMul));
    }
  }
  const impulseMagBase = Math.max(0, Math.min(base, limit));
  const impulseMag = isBoosting ? impulseMagBase * boostMul : impulseMagBase;
  return { impulseMag, fxIntensity: Math.min(impulseMag / CONFIG.ramming.maxImpulse, 1.35) };
}

/**
 * Impact presentation for one qualified contact (SFX, trash, squash, shake).
 *
 * RAM-ARREST-1 — extracted verbatim from applyRammingImpulse's live path; no
 * physics, attribution, combo, or tail writes. Reconcile replay stays quiet via
 * the localRammerOptimistic gate, exactly as before.
 */
function emitRamContact(rammer, victim, rp, vp, intensity, boosted, clash, callbacks, isHost) {
  if (!callbacks?.onRamContact) return;
  const localCart = callbacks.localCart;
  if (!isHost && (localCart !== rammer || intensity <= 0)) return;
  callbacks.onRamContact({
    rammer, victim, intensity, boosted, clash, localCart, isHost,
    fromX: -_toVictim.x, fromZ: -_toVictim.z,
    midpoint: GameState.getRoundState().phase === "running"
      ? { x: (rp.x + vp.x) / 2, y: (rp.y + vp.y) / 2, z: (rp.z + vp.z) / 2 }
      : null,
  });
}

function queueRam(victim, x, z, rp, vp) {
  const impulse = { x, y: 0, z };
  const spread = CONFIG.ramming.spreadSteps;
  const steps = Number.isSafeInteger(spread) && spread > 0 ? spread : 1;
  // Approximate the yaw moment from the rammer offset. Center hits cancel.
  const moment = (rp.z - vp.z) * impulse.x - (rp.x - vp.x) * impulse.z;
  if (!victim.pendingRam) {
    victim.pendingRam = { impulse, moment, remainingSteps: steps, totalSteps: steps };
  } else {
    const appliedFraction = 1 - (victim.pendingRam.remainingSteps / victim.pendingRam.totalSteps);
    victim.pendingRam.moment = (victim.pendingRam.moment ?? 0) * (1 - appliedFraction) + moment;
    victim.pendingRam.impulse.x = (victim.pendingRam.impulse.x * (1 - appliedFraction)) + impulse.x;
    victim.pendingRam.impulse.y = (victim.pendingRam.impulse.y * (1 - appliedFraction)) + impulse.y;
    victim.pendingRam.impulse.z = (victim.pendingRam.impulse.z * (1 - appliedFraction)) + impulse.z;
    victim.pendingRam.remainingSteps = Math.max(victim.pendingRam.remainingSteps, steps);
    victim.pendingRam.totalSteps = Math.max(victim.pendingRam.totalSteps, steps);
  }
}

function facesContact(cart, sign) {
  const rotation = cart.body.rotation?.();
  if (!rotation) return false;
  setPlanarBasisFromRotation(rotation, _forward, _right);
  return sign * _forward.dot(_toVictim) >= 0.8;
}

// Target an outgoing speed, subtracting any rebound already supplied by Rapier.
function rebound(cart, other, incoming, boosted, liveOut) {
  if (!Number.isFinite(incoming) || !Number.isFinite(liveOut)) return 0;
  const mass = getBodyMass(cart.body);
  const otherMass = getBodyMass(other.body);
  if (!Number.isFinite(mass) || mass <= 0 || !Number.isFinite(otherMass) || otherMass <= 0) return 0;
  const weight = clamp(otherMass / mass, 0.8, 1.2);
  const target = Math.min(20, incoming * CONFIG.ramming.clashRebound * weight * (boosted ? 1.25 : 1));
  const impulse = clamp((target - liveOut) * mass, 0, CONFIG.ramming.maxImpulse);
  return Number.isFinite(impulse) ? impulse : 0;
}

// A sustained push keeps the live response and the existing scoring cooldown.
export function applyRammingImpulse(rammer, victim, rammerState, victimState, callbacks, isHost, nowMs, initial = true) {
  // Replaying inputs cannot establish a new authoritative ram contact.
  if (callbacks?.isReconcileReplay) return;

  // * Critical hits and the original shove use LIVE velocity, so forward-ram feel
  // * matches the pre-fix game. A near-stationary reverse shove reads ~0 here → no ram impulse
  // * (the victim is still moved by raw contact response, exactly as before). Attribution is
  // * DECOUPLED below: resolveCartRamCollision already qualified this pair from the PRE-step
  // * closing velocity, so the KO credits the shover even when this live velocity is ~0. (AI-1)
  readRamStateInto(rammer, _ramImpulseState);
  const rv = _ramImpulseState.linvel;
  const speed = planarSpeed(rv);

  const rp = rammerState.pos;
  const vp = victimState.pos;
  _toVictim.set(vp.x - rp.x, 0, vp.z - rp.z);
  const haveToVictim = _toVictim.lengthSq() >= 1e-6;
  if (haveToVictim) _toVictim.normalize();

  const isRammerBoosting = nowMs <= (rammer.ramBoostActiveUntilMs || 0);
  const isVictimBoosting = nowMs <= (victim.ramBoostActiveUntilMs || 0);
  let fxIntensity = 0;

  const cfg = CONFIG.ramming;
  const relativeSpeed = coastingDelta(rammerState.linvel, victimState.linvel);
  const projection = v => v.x * _toVictim.x + v.z * _toVictim.z;
  const incoming = projection(rammerState.linvel);
  const opposing = -projection(victimState.linvel);
  const direct = initial && haveToVictim && incoming >= Math.min(8, cfg.clashMinSpeed) && incoming >= 0.85 * planarSpeed(rammerState.linvel)
    && facesContact(rammer, 1);
  const clash = direct && Math.min(incoming, opposing) >= cfg.clashMinSpeed
    && Math.min(incoming, opposing) >= cfg.clashRatio * Math.max(incoming, opposing)
    && opposing >= 0.85 * planarSpeed(victimState.linvel) && facesContact(victim, -1);
  const clashBoosted = isRammerBoosting || (clash && isVictimBoosting);

  let force = 0;
  let counter = 0;
  _planarDir.set(rv.x, 0, rv.z);
  if (clash) {
    _planarDir.copy(_toVictim);
    force = rebound(victim, rammer, incoming, isRammerBoosting, projection(victim.body.linvel()));
    counter = rebound(rammer, victim, opposing, isVictimBoosting, -projection(rv));
  } else {
    // Preserve the live response for glancing hits and ordinary shoves.
    if (speed >= cfg.minSpeed && speed > 1e-6 && haveToVictim) {
      _planarDir.multiplyScalar(1 / _planarDir.length());
      if (_planarDir.dot(_toVictim) >= cfg.alignmentDotMin) {
        const vv = victimState.linvel;
        const closing = Math.max(speed, speed - (vv.x * _planarDir.x + vv.z * _planarDir.z));
        force = ramKnockbackForClosing(closing, victim, isRammerBoosting, relativeSpeed).impulseMag;
      }
    }
    if (direct && incoming >= 8 && incoming + opposing >= 8) {
      const mass = getBodyMass(victim.body);
      // Queue the larger of the live shove and the missing transfer once.
      const transferred = Math.max(0, projection(victim.body.linvel()) + opposing);
      const target = Math.min(isRammerBoosting ? 50 : 36, cfg.directTransfer * Math.min(incoming, incoming + opposing)
        * (isRammerBoosting ? 1.3 : 1));
      const missing = Math.min(cfg.maxImpulse, (target - transferred) * mass);
      if (missing > force) {
        force = missing;
        _planarDir.copy(_toVictim);
      }
    }
  }
  if (force > 0 || counter > 0) {
    fxIntensity = Math.min(Math.max(force, counter) / cfg.maxImpulse, 1.35);
    if (isHost) {
      if (force > 0) queueRam(victim, _planarDir.x * force, _planarDir.z * force, rp, vp);
      if (counter > 0) queueRam(rammer, -_toVictim.x * counter, -_toVictim.z * counter, vp, rp);
    }
  }
  // One presentation per pair. Arrested contacts can have sound without
  // creating another shove or counting a combo.
  let presentation = fxIntensity;
  if (clash || !presentation || (direct && speed < cfg.minSpeed)) {
    const closing = getRammingQualificationScore(rammerState, victimState);
    if (closing > 0) presentation = ramKnockbackForClosing(closing, victim, clashBoosted, relativeSpeed).fxIntensity;
  }
  if (presentation > 0) {
    emitRamContact(rammer, victim, rp, vp, presentation, clashBoosted, clash, callbacks, isHost);
    victim.lastRamTimeMs = nowMs;
    rammer.lastRamTimeMs = nowMs;
  }
  // Stage A: record last hit for scoring attribution (host only) and update combo tier. Runs for
  // the pre-qualified pair regardless of the live impulse above, so a reverse shove (knocked off
  // by contact, ~0 live velocity) still credits the shover its KO + points. (AI-1)
  const nowPerf = nowMs;
  const attackerSlotIndex = rammer.slotIndex ?? -1;
  const victimSlotIndex = victim.slotIndex ?? -1;
  if (isHost && attackerSlotIndex >= 0 && victimSlotIndex >= 0 && !victim.respawnAtMs && !victim.isSuddenDeathSpectator) {
    // * Critical hit is velocity-based (decision D1): a fast ram, not a nitro-boosted one.
    // * `speed` is the rammer's live planar speed at contact (m/s); the KO Event carries it as
    // * impactSpeed and derives the critical bonus. A reverse shove is slow → impactSpeed ~0,
    // * never critical (matches its gentle feel).
    const impactSpeed = speed;
    const wasCritical = impactSpeed >= (CONFIG.scoring?.criticalVelocityThreshold ?? Infinity);
    // * High-ground credit (Sundial podium + Night Shift raised stages): captured at contact
    // * time — the attacker may roll off the high ground before the victim falls.
    const fromPodium = isOnPodiumHighGround(rp.x, rp.z, rp.y);
    GameState.recordHit(victimSlotIndex, attackerSlotIndex, wasCritical, impactSpeed, fromPodium);
    if (cartRaveCombat && initial) applyCartRaveHit(rammer, victim, nowMs, clash);
    callbacks?.onCreditedRam?.(victimSlotIndex, vp);
    if (import.meta.env?.DEV && typeof window !== "undefined" && /[?&]quarksKo=[23](&|$)/.test(window.location?.search)) {
      victim.koContact = {
        attackerSlotIndex, x: vp.x, z: vp.z,
        vx: rammerState.linvel.x - victimState.linvel.x,
        vz: rammerState.linvel.z - victimState.linvel.z,
        time: nowMs, y: vp.y, dx: vp.x - rp.x, dz: vp.z - rp.z,
      };
    }
    // * Stamped for applySquareHoleLipAssist: a just-rammed cart is being deliberately
    // * shoved, and the lip assist must not fight the shover's kill. Set here (not at
    // * the impulse) so solver-arrested reverse shoves count too (AI-1).
    victim.lastRammedAtMs = nowPerf;
  }

  // Update combo tier for attacker and refresh local store if rammer is local player.
  // * Gated on fxIntensity > 0 — a real knockback impulse landed — so combo stays tied to
  // * actual rams (its pre-fix behavior). A contactless reverse shove or a solver-arrested
  // * head-on still credits the KO via recordHit above, but does NOT inflate the combo streak.
  // * isReconcileReplay: client prediction already applied combo/challenges on the live
  // * path; replaying pending inputs must not re-increment tiers or double-count
  // * combo_t2/t3 challenges (non-host reconcile at ~40 Hz). SPILL credit is spill-time
  // * only (SPILL-RAM-CREDIT-1), not ram-time.
  if (
    !callbacks?.isReconcileReplay
    && (isHost || callbacks?.localCart === rammer)
    && fxIntensity > 0
    && attackerSlotIndex >= 0
    && victimSlotIndex >= 0
    && !victim.respawnAtMs
    && !victim.isSuddenDeathSpectator
  ) {
    const maxTier = CONFIG.combo?.maxTier ?? 3;
    const decayMs = CONFIG.combo?.decayMs ?? 5000;
    // Only a square, high-speed opening shove qualifies. Do not reward a
    // solver-arrested contact, the other cart's rebound, or repeated overlap.
    const powerRam = !rammer.comboTier && direct && force > 0
      && incoming >= CONFIG.scoring.criticalVelocityThreshold
      && powerRamWindow(rammer, nowMs) && callbacks?.allowsPowerCombo?.();
    rammer.comboTier = Math.min(powerRam ? 2 : (rammer.comboTier || 0) + 1, maxTier);
    rammer.comboExpiryMs = nowPerf + decayMs;

    if (callbacks?.localCart === rammer) {
      GameState.setLocalCombo(rammer.comboTier, rammer.comboExpiryMs);
      if (powerRam) callbacks.onPowerCombo?.();
      if (rammer.comboTier === 2) ChallengeTracker.record(PROGRESSION_EVENTS.COMBO_T2);
      if (rammer.comboTier === 3) ChallengeTracker.record(PROGRESSION_EVENTS.COMBO_T3);
    }
  }

  // Guests hear arrested contacts without receiving another hit credit.
  if (isHost && presentation > 0) {
    const slotA = rammer.slotIndex;
    const slotB = victim.slotIndex;
    if (slotA >= 0 && slotB >= 0) {
      if (fxIntensity > 0 && callbacks?.localCart === rammer && !callbacks.isReconcileReplay) callbacks.onLocalHit?.(slotB, isRammerBoosting, presentation);
      queueHostCollisionEvent({
        slotA,
        slotB,
        rammerSlot: rammer.slotIndex,
        isBoosting: clashBoosted,
        clash,
        presentationOnly: fxIntensity <= 0,
        intensity: presentation,
        midpoint: { x: (rp.x + vp.x) / 2, y: (rp.y + vp.y) / 2, z: (rp.z + vp.z) / 2 },
      });
    }
  }
}

let cartRaveCombat = false;

/** @type {((x: number, z: number) => { y: number, onCap: boolean }) | null} */
let _sampleDriveSurface = null;
/** @type {((cart: any) => void) | null} */
let _resolveCliffContact = null;

/** @type {((cart: any, dt: number, roundNowMs?: number) => void) | null} */
let _applySurfaceMotion = null;

/** @type {((handle: number, cart: any, nowMs: number) => boolean) | null} */
let _handleEnvironmentContact = null;

/**
 * Computes the fixed launch velocity for a Night Shift AC unit. Route units aim at a roof
 * center from the cart's live position; the chaos unit cancels planar travel and fires straight
 * up. Exported so the authored route and strength contract can be tested without Rapier.
 *
 * @param {any} launcher
 * @param {{ x: number, y?: number, z: number }} position
 * @returns {{ x: number, y: number, z: number } | null}
 */
export function computeAcLauncherVelocity(launcher, position) {
  if (!launcher || !position || !Number.isFinite(launcher.verticalSpeed)) return null;
  if (
    (launcher.kind !== "route" && launcher.kind !== "stage")
    || !Number.isFinite(launcher.targetX)
    || !Number.isFinite(launcher.targetZ)
    || !Number.isFinite(launcher.horizontalSpeed)
  ) {
    return null;
  }
  const dx = launcher.targetX - position.x;
  const dz = launcher.targetZ - position.z;
  const distance = Math.hypot(dx, dz);
  if (launcher.horizontalSpeed === 0 || distance < 1e-4) return { x: 0, y: launcher.verticalSpeed, z: 0 };
  return {
    x: (dx / distance) * launcher.horizontalSpeed,
    y: launcher.verticalSpeed,
    z: (dz / distance) * launcher.horizontalSpeed,
  };
}

/**
 * Applies at most one level AC launch to a cart. A launcher stays latched until the cart exits
 * its footprint, which prevents the vertical unit from re-firing as the same airborne cart
 * descends. The independent cooldowns still allow deliberate chains across different units.
 *
 * @param {any} cart
 * @param {number} nowMs
 * @returns {string | null} Fired launcher id.
 */
function applyLevelAcLauncher(cart, nowMs) {
  const launchers = _levelAcLaunchers;
  if (!launchers?.length || !cart?.body || cart.respawnAtMs != null) return null;

  const position = cart.body.translation();
  const state = cart._acLauncherState ??= {
    latched: Object.create(null),
    cooldownUntilMs: Object.create(null),
  };

  for (const launcher of launchers) {
    const halfWidth = launcher.halfWidth ?? 2.1;
    const dx = Math.abs(position.x - launcher.x);
    const dz = Math.abs(position.z - launcher.z);
    if (dx > halfWidth || dz > halfWidth) {
      // A vertical launch can settle a few centimeters outside its trigger
      // after firing at the lip. Rearm only after the cart clears that rim.
      const releaseHalfWidth = halfWidth + (launcher.kind === "stage" ? 0.25 : 0);
      if (dx > releaseHalfWidth || dz > releaseHalfWidth) state.latched[launcher.id] = false;
      continue;
    }
    if (
      state.latched[launcher.id]
      || (launcher.surfaceY != null && position.y < launcher.surfaceY)
      || position.y > (launcher.maxBodyY ?? 1.55)
      || nowMs < (state.cooldownUntilMs[launcher.id] ?? Number.NEGATIVE_INFINITY)
    ) {
      continue;
    }

    const current = cart.body.linvel();
    if (Math.abs(current.y) > (launcher.maxVerticalSpeed ?? 2)) continue;
    const velocity = computeAcLauncherVelocity(launcher, position);
    if (!velocity) continue;
    const rawMass = cart.body.mass?.() ?? 1;
    const mass = Number.isFinite(rawMass) && rawMass > 0 ? rawMass : 1;
    _impulse.x = (velocity.x - current.x) * mass;
    _impulse.y = (velocity.y - current.y) * mass;
    _impulse.z = (velocity.z - current.z) * mass;
    cart.body.applyImpulse(_impulse, true);
    state.latched[launcher.id] = true;
    state.cooldownUntilMs[launcher.id] = nowMs + (launcher.cooldownMs ?? 750);
    return launcher.id;
  }
  return null;
}

/**
 * Vertical travel that follows a drivable ramp should keep ground authority.
 * Check the cart's clearance over the surface so hops still use air control.
 *
 * @param {{x: number, y: number, z: number}} pos
 * @param {{x: number, z: number}} velocity
 */
export function getRampTravelVelocityY(pos, velocity) {
  if (_sampleDriveSurface) {
    const surface = _sampleDriveSurface(pos.x, pos.z);
    const clearance = pos.y - surface.y;
    if (surface.onCap && clearance > 0 && clearance <= CONFIG.cart.size.y / 2 + 0.4) {
      // Estimate the climb over a fixed planar distance so full-speed bank
      // travel does not look like airborne motion to the grip blend.
      const speed = Math.hypot(velocity.x, velocity.z);
      if (speed > 0.01) {
        const halfSpan = 0.5 / speed;
        const dx = velocity.x * halfSpan;
        const dz = velocity.z * halfSpan;
        const ahead = _sampleDriveSurface(pos.x + dx, pos.z + dz);
        const behind = _sampleDriveSurface(pos.x - dx, pos.z - dz);
        return (ahead.y - behind.y) * speed;
      }
    }
    return 0;
  }
  const ramps = _squareArenaHazards?.stageRamps;
  if (!ramps) return 0;
  for (const ramp of ramps) {
    const run = ramp.crestZ - ramp.toeZ;
    const lateralOffset = Math.abs(pos.x - ramp.x);
    const progress = (pos.z - ramp.toeZ) / run;
    if (progress < 0 || progress > 1) continue;
    const segmentCount = ramp.heights.length - 1;
    const sample = progress * segmentCount;
    const index = Math.min(Math.floor(sample), segmentCount - 1);
    const rise = ramp.heights[index + 1] - ramp.heights[index];
    const height = ramp.heights[index] + rise * (sample - index);
    let surfaceY = height;
    let travelY = velocity.z * rise * segmentCount / run;
    const entry = ramp.sideEntry;
    const along = (sample - (entry?.endSegment ?? 0)) * Math.abs(run) / segmentCount;
    // Below the bridge the bank returns to the floor across its full width.
    if (entry && along > 0 && (lateralOffset > ramp.halfWidth || pos.y < height)) {
      const length = entry.endSegment * Math.abs(run) / segmentCount;
      if (along >= length) continue;
      const t = along / length;
      surfaceY = ramp.heights[entry.endSegment] * (1 - t * t * (3 - 2 * t));
      travelY = -6 * t * (1 - t) * ramp.heights[entry.endSegment] * velocity.z * Math.sign(run) / length;
    }
    if (lateralOffset > ramp.halfWidth) {
      if (!entry) continue;
      const across = lateralOffset - ramp.halfWidth;
      const halfSpan = Math.sqrt(Math.max(0, (ramp.halfWidth + entry.width) ** 2 - along ** 2));
      const width = halfSpan - ramp.halfWidth;
      if (across > width) continue;
      const columns = entry.weights.length - 1;
      const u = (1 - across / width) * columns;
      const column = Math.min(Math.floor(u), columns - 1);
      const change = entry.weights[column + 1] - entry.weights[column];
      const weight = entry.weights[column] + change * (u - column);
      const widthSpeed = -along * velocity.z * Math.sign(run) / halfSpan;
      const speed = velocity.x * Math.sign(pos.x - ramp.x) - across * widthSpeed / width;
      travelY = travelY * weight - speed * surfaceY * change * columns / width;
      surfaceY *= weight;
    }
    const clearance = pos.y - surfaceY;
    if (clearance > 0 && clearance <= CONFIG.cart.size.y / 2 + 0.25) return travelY;
  }
  return 0;
}

/**
 * Classifies a fall position against the active level's high-value scoring kill zones.
 * "corner_void": inside a Storerooms square-void footprint (small skirt past the lip so
 * carts nudged over the chamfer still count). Levels without square voids return null.
 *
 * @param {{ x: number, y: number, z: number }} p Victim body translation at the fall.
 * @returns {"corner_void" | null}
 */
export function classifyLevelKillZone(p) {
  const holes = _levelHazards?.squareHoles;
  if (holes && _levelHazards.half != null) {
    const need = _levelHazards.half + 1;
    for (let i = 0; i < holes.length; i += 1) {
      if (Math.abs(p.x - holes[i].x) < need && Math.abs(p.z - holes[i].z) < need) {
        return "corner_void";
      }
    }
  }
  return null;
}

/**
 * Registers the active level's NPC hazard model. Pass `null` (or a level with no special
 * hazards) to restore the default circular Classic Record behavior.
 *
 * @param {(typeof _levelHazards & {
 *   isOctagon?: boolean,
 *   podiumFloorY?: (x: number, z: number) => number,
 *   isSquareArena?: boolean,
 *   isRoundArena?: boolean,
 *   sampleDriveSurface?: NonNullable<typeof _sampleDriveSurface>,
 *   applySurfaceMotion?: NonNullable<typeof _applySurfaceMotion>,
 *   getSurfaceVelocity?: NonNullable<typeof _getSurfaceVelocity>,
 *   resolveCliffContact?: NonNullable<typeof _resolveCliffContact>,
 *   handleEnvironmentContact?: NonNullable<typeof _handleEnvironmentContact>,
 *   stageRamps?: NonNullable<typeof _squareArenaHazards>["stageRamps"],
 *   boxKeepOuts?: readonly {
 *     x: number, z: number, hx: number, hz: number,
 *     margin?: number, maxY?: number, solid?: boolean, wall?: boolean, isHighRoof?: boolean,
 *   }[],
 * }) | null} hazards
 * @param {string | null} [levelId] Loaded arena, independent of menu selection.
 */
export function setLevelHazards(hazards, levelId = null) {
  cartRaveCombat = levelId === "classicRecord";
  _sampleDriveSurface = hazards?.sampleDriveSurface ?? null;
  _applySurfaceMotion = hazards?.applySurfaceMotion ?? null;
  _resolveCliffContact = hazards?.resolveCliffContact ?? null;
  _handleEnvironmentContact = hazards?.handleEnvironmentContact ?? null;
  setArenaHazards(hazards, levelId);
}

/**
 * Floor height of the active level's drive surface at (x, z), or null when the level has no
 * surface of its own. Additive surface (Slickrock) pays one closed-form call per spawn.
 *
 * @param {number} x
 * @param {number} z
 * @returns {number | null}
 */
export function sampleLevelFloorY(x, z) {
  if (!_sampleDriveSurface) return null;
  const surface = _sampleDriveSurface(x, z);
  const y = typeof surface === "number" ? surface : surface?.y;
  return Number.isFinite(y) ? y : null;
}

/**
 * Consolidated hazard view of the active level for consumers that only need the *forbidden
 * regions* — currently MODE-01 zone placement, which must not drop a scoring ring into a
 * square void, on a podium keep-out, or past the deck edge. Read-only; `null` means the level
 * published no hazard descriptor (Classic Record's circular annulus, handled by the callee).
 *
 * @returns {{
 *   arenaHalf: number | null,
 *   squareHoles: ReadonlyArray<{ x: number, z: number }> | null,
 *   squareHalf: number | null,
 *   circularKeepOuts: ReadonlyArray<{ x: number, z: number, radius: number, margin?: number }> | null,
 *   boxKeepOuts: ReadonlyArray<{ x: number, z: number, hx: number, hz: number, margin?: number }> | null,
 *   isOnSurface: ((x: number, z: number) => boolean) | null,
 *   hasDrivablePodium: boolean,
 *   sampleFloorY: ((x: number, z: number) => number | null) | null,
 * } | null}
 */
export function getLevelHazards() {
  // * The four hazard descriptors are separate unions (square voids / octagon / square
  // * arena / round arena); reading across them needs the loose view.
  const h = /** @type {any} */ (_levelHazards ?? _octagonHazards ?? _squareArenaHazards ?? _roundArenaHazards);
  if (!h) return null;
  return {
    arenaHalf: h.arenaHalf ?? null,
    squareHoles: h.squareHoles ?? null,
    squareHalf: h.half ?? null,
    circularKeepOuts: h.circularKeepOuts ?? null,
    boxKeepOuts: h.boxKeepOuts ?? null,
    isOnSurface: h.isOnSurface ?? null,
    hasDrivablePodium: Boolean(_octagonHazards?.podiumFloorY),
    sampleFloorY: h.sampleFloorY ?? null,
  };
}

/**
 * Sample the Blue Light decal without changing cart spawn or surface physics.
 */
export function sampleZoneFloorY(x, z) {
  return _octagonHazards?.podiumFloorY?.(x, z) ?? sampleLevelFloorY(x, z);
}

/**
 * True when Sundial-style open-octagon hazards are active (not Classic / Storerooms).
 * @returns {boolean}
 */
export function isOctagonArenaActive() {
  return !!_octagonHazards;
}

export function isSquareArenaActive() {
  return !!_squareArenaHazards;
}

/**
 * True when a round-cap arena (Slickrock) is active. Publishes the same rim/boost/bot
 * contract as the square and octagon shapes, so callers must not fall back to Classic's
 * circular `CONFIG.record` numbers when this is true.
 * @returns {boolean}
 */
export function isRoundArenaActive() {
  return !!_roundArenaHazards;
}

/**
 * True when Backrooms/Storerooms square-void hazards are active.
 * @returns {boolean}
 */
export function isBackroomsArenaActive() {
  return _levelHazards?.arenaHalf != null;
}

function ensurePreStepLinvel(cart) {
  if (!cart._preStepLinvel) {
    cart._preStepLinvel = { x: 0, y: 0, z: 0 };
  }
  return cart._preStepLinvel;
}

function classifyEnvironmentCollision(otherHandle, callbacks) {
  if (callbacks.recordColliderHandles?.includes(otherHandle)) return "floor";
  // * ZAN-BOLLARD-PT-1: posts (Sundial bollards + gnomon) are their own class — the
  // * metallic clang. Other verticals (pit wall, booth legs) stay "edge": FX only.
  if (callbacks.bollardColliderHandles?.includes(otherHandle)) return "clang";
  if (otherHandle === callbacks.pitWallColliderHandle) return "edge";
  if (callbacks.boothColliderHandles?.includes(otherHandle)) return "edge";
  return "floor";
}

function getEnvironmentImpact(cart, envType, impacts, state) {
  const pre = cart._preStepLinvel;

  if (envType === "floor") {
    // * state.linvel is the pre-step snapshot (readRamStateInto) — the fall speed is
    // * read off it, the same signal the floor-thud path always trusted.
    const fallSpeed = -((pre ?? state.linvel).y);
    if (fallSpeed <= impacts.floorFallSpeedThreshold) return null;
    return Math.min(1.0, (fallSpeed - impacts.floorFallSpeedThreshold) / impacts.intensityRange);
  }

  // * ZAN-BOLLARD-PT-1: the edge clang is the Δv the impact produced in ONE substep.
  // * state.linvel is the PRE-step snapshot, and the old code subtracted it from
  // * itself — Δv was always 0, so edge impacts never fired (bollards, gnomon and
  // * booth legs were all silent; ZAN-BOLLARD-CLASS-1's "matching booth legs" premise
  // * assumed a path that was dead). processCollisionEvents drains after world.step,
  // * so the body's live linvel is the post-impact velocity — that is the sample.
  // * The +4 cart solver iterations spread the impulse, so real impact Δv is
  // * ~1.6–1.7 m/s at any approach speed — CONFIG.edgeDeltaVThreshold (0.75) and
  // * edgeIntensityRange (6) are tuned to that measured floor.
  if (!pre) return null;
  const live = cart.body.linvel();
  const dvXZ = Math.hypot(live.x - pre.x, live.z - pre.z);
  if (dvXZ <= impacts.edgeDeltaVThreshold) return null;
  return Math.min(1.0, (dvXZ - impacts.edgeDeltaVThreshold) / impacts.edgeIntensityRange);
}

function getEnvironmentContactPosition(envType, impacts, state, out) {
  const rp = state.pos;
  out.x = rp.x;
  out.y = rp.y + impacts.contactYOffset;
  out.z = rp.z;

  if (envType !== "edge") return out;

  const pitInnerRadius =
    (CONFIG.record.radius + impacts.pitRadiusOffset) * impacts.pitRadiusScale;
  const dist = Math.hypot(rp.x, rp.z);
  if (dist <= 1e-3) return out;

  // * ZAN-BOLLARD-PT-1: the outward projection to the pit ring is only correct for
  // * contacts already AT the ring (the pit wall). It used to push every edge impact
  // * there — booth legs, corner bollards and the gnomon are inboard posts, so their
  // * sparks floated over the void instead of sitting on the thing that was hit.
  // * Outboard overshoot (a cart past the ring, falling) still snaps back to the ring.
  if (dist >= pitInnerRadius) {
    const scale = pitInnerRadius / dist;
    out.x = rp.x * scale;
    out.z = rp.z * scale;
  }
  return out;
}

/**
 * Cart pairs currently in physical contact (keyed by ordered slot indexes). Rapier only
 * emits a collision event on the STARTED/stopped edges, so ram qualification used to get
 * exactly one attempt per touch — at the (often slow) first-contact velocity. Two carts
 * grinding in a furball then shoved each other off with no attribution and no knockback
 * ever qualifying (the playtest "hits do nothing" / unattributed-fall report; a 100 s
 * 3-NPC soak produced 6 falls and ZERO attributed rams). Pairs in this map are re-offered
 * to {@link resolveCartRamCollision} each substep, on a per-pair cooldown.
 * @type {Map<string, { a: any, b: any, lastRamAtMs: number, lastSoftTapAtMs?: number }>}
 */
const _activeCartContacts = new Map();

/** Re-qualification cooldown per contact pair — one hit's spread impulse (~spreadSteps
 *  substeps) must land and separate the pair before the same sustained contact may fire
 *  again, or a single hard ram held in contact would machine-gun impulses. */
const RAM_SUSTAINED_REQUALIFY_MS = 500;

// * AUDIO-RAM-IMPACT-1 — soft contact taps. Every crash SFX sat behind the SCORING gate
// * (minSpeed + alignment cone), so sub-threshold bumps were resolved silently by raw contact
// * response and rams felt mute exactly when carts "just bump". Mirror of hop-land's
// * fires-even-below-threshold rule: an unqualified touch fires a quiet tap via
// * callbacks.onSoftContact(closing01). No credit, no knockback, no particles.
const SOFT_TAP_COOLDOWN_MS = 250;
const SOFT_TAP_MIN_CLOSING = 1e-4;

/**
 * * Planar closing speed (m/s) between two carts along their center-line, clamped ≥ 0.
 * @param {{ body: any }} a
 * @param {{ body: any }} b
 * @returns {number}
 */
function planarClosingSpeedBetween(a, b) {
  const va = a.body.linvel();
  const vb = b.body.linvel();
  const pa = a.body.translation();
  const pb = b.body.translation();
  const dx = pb.x - pa.x;
  const dz = pb.z - pa.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return 0;
  const inv = 1 / Math.sqrt(lenSq);
  const rel = (vb.x - va.x) * (dx * inv) + (vb.z - va.z) * (dz * inv);
  return Math.max(0, -rel);
}

/**
 * * Fire the soft contact tap for an unqualified cart-cart touch, cooldown-guarded per pair.
 * * Host hears every pair; a non-host only hears pairs involving its own cart (remote-vs-remote
 * * taps arrive via nothing today — acceptable: those are far away and out of ram range).
 * @param {any} a
 * @param {any} b
 * @param {any | null | undefined} callbacks
 * @param {boolean} isHost
 * @param {number} nowMs
 * @param {{ a: any, b: any, lastRamAtMs: number, lastSoftTapAtMs?: number }} rec
 *        Live _activeCartContacts record for this pair
 */
function fireSoftContactTap(a, b, callbacks, isHost, nowMs, rec) {
  if (!callbacks?.onSoftContact) return;
  if (!(isHost || callbacks.localCart === a || callbacks.localCart === b)) return;
  if (nowMs - (rec.lastSoftTapAtMs || 0) < SOFT_TAP_COOLDOWN_MS) return;
  const closing = planarClosingSpeedBetween(a, b);
  if (closing <= SOFT_TAP_MIN_CLOSING) return;
  rec.lastSoftTapAtMs = nowMs;
  callbacks.onSoftContact(Math.min(closing / CONFIG.ramming.minSpeed, 1));
}

/** * Max planar separation (m) for a tracked contact pair before it is dropped as stale.
 * Two carts in physical contact keep their body origins within one full cart length
 * (2 × CONFIG.cart.size.z half-extent) even end-to-end; doubling that leaves margin for
 * tilt / round-cuboid corner contact, while the two closest spawn-ring slots sit tens of
 * meters apart. Prunes pairs whose Rapier stopped edge never fired (teleport-to-spawn,
 * Sudden Death setEnabled(false)) so they cannot re-qualify an attributed ram from
 * across the arena (RAM-CONTACT-STALE-1). */
const RAM_SUSTAINED_MAX_SEPARATION_M = CONFIG.cart.size.z * 4;
const RAM_SUSTAINED_MAX_SEPARATION_SQ = RAM_SUSTAINED_MAX_SEPARATION_M ** 2;

/** @param {any} c1 @param {any} c2 @returns {string} */
function cartPairKey(c1, c2) {
  const s1 = c1.slotIndex ?? -1;
  const s2 = c2.slotIndex ?? -1;
  return s1 <= s2 ? `${s1}|${s2}` : `${s2}|${s1}`;
}

// Rapier converts the vertical landing impulse into a large one-step
// friction loss. Recover only that step's horizontal speed on a flat floor.
// Never undo a ram, a wall hit, a moving surface or a change of direction.
function preserveHopSpeed(world, cart, callbacks, velocity) {
  const before = cart._preWorldLinvel;
  if (!cart.driftEnabled || cart.pendingRam || !before || before.y >= 0 || velocity.y < 0
      || !world.contactPairsWith || !world.contactPair || isRapierExclusive()) return;
  const speed = Math.hypot(velocity.x, velocity.z);
  const incoming = Math.hypot(before.x, before.z);
  if (speed >= incoming || (speed > 0.01 &&
      before.x * velocity.x + before.z * velocity.z < 0.99 * incoming * speed)) return;
  if (_getSurfaceVelocity?.(cart, cart.body.translation(), velocity.y, _stepRoundNowMs)) return;
  let supported = false, blocked = false;
  world.contactPairsWith(cart.collider, other => {
    if (!other || blocked) return;
    if (_colliderMap.has(other.handle) || classifyEnvironmentCollision(other.handle, callbacks) !== "floor"
        || other.parent()?.isFixed() === false) {
      blocked = true;
      return;
    }
    world.contactPair(cart.collider, other, manifold => {
      if (!manifold.numSolverContacts()) return;
      if (Math.abs(manifold.normal().y) < 0.999) blocked = true;
      else supported = true;
    });
  });
  if (!supported || blocked) return;
  // At low speed static friction can stop the wheels altogether.
  const direction = speed > 0.01 ? velocity : before;
  const ratio = speed > 0.01 ? incoming / speed : 1;
  cart.body.setLinvel({ x: direction.x * ratio, y: velocity.y, z: direction.z * ratio }, true);
}

function processCollisionEvents(world, eventQueue, allCarts, callbacks, isHost, nowMs) {
  _colliderMap.clear();
  for (const c of allCarts || []) {
    if (c && c.collider) {
      _colliderMap.set(c.collider.handle, c);
    }
  }

  const impacts = CONFIG.environmentImpacts;

  eventQueue.drainCollisionEvents((h1, h2, started) => {
    const cc1 = _colliderMap.get(h1);
    const cc2 = _colliderMap.get(h2);
    if (cc1 && cc2 && cc1 !== cc2 && !started) {
      // * Cart pair separated — stop tracking it for sustained re-qualification.
      if (!callbacks?.isReconcileReplay) {
        _activeCartContacts.delete(cartPairKey(cc1, cc2));
      }
      return;
    }
    if (!started) return;
    const c1 = cc1;
    const c2 = cc2;

    if (c1 && c2) {
      if (c1 !== c2) {
        // * Track the live contact; the post-drain sweep below re-attempts qualification
        // * while the pair stays in contact (grinding), not just on this started edge.
        // * Preserve cooldown timestamps only when the same cart instances re-fire started
        // * (never carry cooldown across a respawn/new-match cart object reusing the slot).
        const pairKey = cartPairKey(c1, c2);
        const existing = _activeCartContacts.get(pairKey);
        const samePair = existing
          && ((existing.a === c1 && existing.b === c2) || (existing.a === c2 && existing.b === c1));
        const rec = samePair ? existing : { a: c1, b: c2, lastRamAtMs: 0 };
        _activeCartContacts.set(pairKey, rec);
        if (callbacks?.isReconcileReplay) return;
        const ram = resolveCartRamCollision(c1, c2, nowMs);
        if (ram) {
          applyRammingImpulse(
            ram.rammer,
            ram.victim,
            ram.rammerState,
            ram.victimState,
            callbacks,
            isHost,
            nowMs,
          );
          rec.lastRamAtMs = nowMs; // this touch fired — cooldown before any sustained re-fire
        } else {
          // * AUDIO-RAM-IMPACT-1 — unqualified touch: quiet tap instead of silence.
          fireSoftContactTap(c1, c2, callbacks, isHost, nowMs, rec);
        }
      }
    } else if (c1 || c2) {
      const cart = c1 || c2;
      const otherHandle = c1 ? h2 : h1;
      // Custom props can consume the contact without falling through to floor / wall effects.
      const authoritativeCart = isHost && !callbacks?.isReconcileReplay ? cart : null;
      if (_handleEnvironmentContact?.(otherHandle, authoritativeCart, nowMs)) return;
      const envType = classifyEnvironmentCollision(otherHandle, callbacks);
      // * Fetch this cart's pos + linvel ONCE; shared by impact + contact-pos math.
      readRamStateInto(cart, _ramStateA);

      // * Hop landing (rising-edge floor contact after takeoff). Fires even when fall
      // * speed is below the normal floor-impact threshold so soft hops still thud.
      // * Local cart: always (prediction + host). Remote/NPC: host only.
      // * Suppresses the generic floor impact on the same contact to avoid double-thud.
      let hopLandedThisContact = false;
      if (
        envType === "floor" &&
        cart.hopAwaitingLand &&
        cart.hopAirborne
      ) {
        cart.hopAwaitingLand = false;
        cart.hopAirborne = false;
        hopLandedThisContact = true;
        const isLocal = callbacks.localCart === cart;
        if (isLocal || isHost) preserveHopSpeed(world, cart, callbacks, _ramStateA.linvel);
        if ((isLocal || isHost) && callbacks.onHopLand) {
          const fallSpeed = Math.max(0, -(cart._preStepLinvel?.y ?? _ramStateA.linvel.y));
          const landI = Math.min(1, Math.max(0.22, fallSpeed / 10));
          callbacks.onHopLand(cart, landI);
        }
      }

      const intensity = getEnvironmentImpact(cart, envType, impacts, _ramStateA);
      // * ZAN-BOLLARD-PT-1 diag (?diag only — no-op otherwise): what the impact path
      // * actually sees for env contacts. Missing events = the collision event never
      // * reaches the drain; envType wrong = classification; gated edge = Δv below
      // * threshold; ungated = the impact fired and the sound path is the suspect.
      recordDiagEvent("sim", "env_impact", {
        envType,
        gated: !(intensity != null && intensity > impacts.minIntensity),
        intensity: intensity == null ? null : Math.round(intensity * 1000) / 1000,
        otherHandle,
        slot: cart.slotIndex ?? null,
        started,
      });
      if (intensity == null || intensity <= impacts.minIntensity) return;

      const contactPos = getEnvironmentContactPosition(envType, impacts, _ramStateA, _envContactPos);

      if (isHost) {
        callbacks.onEnvironmentImpact?.({
          cart, intensity, type: envType, landed: hopLandedThisContact,
          position: { x: contactPos.x, y: contactPos.y, z: contactPos.z },
        });
      }

      if (isHost) {
        const slotIndex = cart.slotIndex;
        // * Hop landings never broadcast — clients already play their own predicted
        // * landing thud, and a replayed generic floor impact would double-thud.
        if (slotIndex >= 0 && !hopLandedThisContact) {
          queueHostCollisionEvent({
            slotA: slotIndex,
            slotB: envType === "floor" ? -1 : -2,
            intensity,
            midpoint: { x: contactPos.x, y: contactPos.y, z: contactPos.z },
          });
        }
      }
    }
  });

  // * Sustained-contact re-qualification: pairs still touching get a fresh qualification
  // * attempt each substep (per-pair cooldown). A cart that drifted into contact slowly and
  // * THEN accelerated/boosted into its opponent now lands a real, attributed ram instead of
  // * silently shoving them off. Stale pairs (respawn/teardown/world rebuild) are pruned by
  // * identity against the live collider map — separation normally removes them via the
  // * stopped edge above.
  for (const [key, rec] of _activeCartContacts) {
    const { a, b } = rec;
    if (
      !a?.body ||
      !b?.body ||
      _colliderMap.get(a.collider?.handle) !== a ||
      _colliderMap.get(b.collider?.handle) !== b
    ) {
      _activeCartContacts.delete(key);
      continue;
    }
    // * Separation guard — a pair this far apart is not touching, whatever the stopped
    // * edge said (or never fired). The geometric cone can realign from across the arena
    // * and the stale pair would re-fire a fully attributed ram + knockback without it.
    const pa = a.body.translation();
    const pb = b.body.translation();
    const dx = pa.x - pb.x;
    const dz = pa.z - pb.z;
    if (dx * dx + dz * dz > RAM_SUSTAINED_MAX_SEPARATION_SQ) {
      _activeCartContacts.delete(key);
      continue;
    }
    if (nowMs - rec.lastRamAtMs < RAM_SUSTAINED_REQUALIFY_MS) continue;
    const ram = resolveCartRamCollision(a, b, nowMs);
    if (ram && !callbacks?.isReconcileReplay) {
      applyRammingImpulse(ram.rammer, ram.victim, ram.rammerState, ram.victimState, callbacks, isHost, nowMs, false);
      rec.lastRamAtMs = nowMs;
    } else if (nowMs - (rec.lastSoftTapAtMs || 0) >= SOFT_TAP_COOLDOWN_MS) {
      // * AUDIO-RAM-IMPACT-1 — sustained grind re-taps on its own cooldown.
      fireSoftContactTap(a, b, callbacks, isHost, nowMs, rec);
    }
  }
}

/**
 * * Drops every tracked sustained-contact pair involving `cart` from `_activeCartContacts`.
 *
 * Called from {@link resetCartTransientState} (entities.js) on respawn/rematch so a pair
 * whose Rapier stopped edge never fired (teleport-to-spawn while touching, Sudden Death
 * `setEnabled(false)` mid-contact) cannot re-qualify a ram from across the arena
 * (RAM-CONTACT-STALE-1). The separation guard in {@link processCollisionEvents} is the
 * backstop for pairs no code path resets.
 *
 * @param {any} cart
 * @returns {void}
 */
export function clearActiveCartContactsForCart(cart) {
  if (!cart) return;
  cart.raveRecoverySteps = 0;
  for (const [key, rec] of _activeCartContacts) {
    if (rec.a === cart || rec.b === cart) _activeCartContacts.delete(key);
  }
}

// ── PIT-PT-1 measurement probe ──────────────────────────────────────────────
// * TEMPORARY. Evidence-gathering for the Cart Rave pit residuals (burial that worsens
// * with depth; wall partly drivable on a wheels-first landing). Records nothing but
// * pose — it never reads or writes gameplay state — and compiles to a property read
// * when `?diag` is absent. Remove once the follow-up fix card closes.
// *
// * Deliberately logs RAW pose and does the geometry offline: the collider radii come
// * from a tangent-fit derivation in arena.js that this file must not duplicate, and
// * keeping the numbers raw means the analysis can be redone without a re-flight.

/** Radial distance (m) past which a cart counts as "at the pit", paired with the Y gate. */
const PIT_PROBE_OPEN_RADIUS = 42;
/** * Y gate for opening an episode. Radius alone would fire on dancefloor-edge traffic. */
const PIT_PROBE_OPEN_Y = -2;

/**
 * Open fall episodes keyed by cart. WeakMap so a destroyed cart cannot leak an episode.
 * @type {WeakMap<any, { rMax: number, yAtRMax: number, thetaAtRMax: number,
 *   yawAtRMax: number, vRadial: number, vy: number, grip: number, minY: number,
 *   startMs: number }>}
 */
let _pitEpisodes = new WeakMap();

/** Test seam — drops any in-flight episodes between cases. */
export function __resetPitProbeForTest() {
  _pitEpisodes = new WeakMap();
}

/**
 * Ground authority as `applyArcadeControls` computes it (1 = full grip, airControlFactor
 * = full air). Recomputed here from POST-step pose: burial is a post-contact question and
 * the control-time scratch is the previous frame's state.
 *
 * @param {number} posY
 * @param {number} vy
 * @returns {number}
 */
function pitProbeGrip(posY, vy) {
  const groundBlend = posY > CONFIG.fall.yThreshold
    ? THREE.MathUtils.smoothstep(Math.abs(vy), 1.5, 2.5)
    : 1;
  return THREE.MathUtils.lerp(1, CONFIG.driving.airControlFactor, groundBlend);
}

/** @param {number} v @returns {number} */
function round3(v) {
  return Math.round(v * 1000) / 1000;
}

/** @param {{ x: number, y: number, z: number } | null | undefined} point */
function roundPoint3(point) {
  if (!point) return null;
  return { x: round3(point.x), y: round3(point.y), z: round3(point.z) };
}

/**
 * Rapier collider handles JSON.stringify as denormals. Integers stay as-is for tests.
 * @param {unknown} handle
 * @returns {{ handleIndex: number|null, handleGen: number|null }}
 */
function colliderHandleParts(handle) {
  if (typeof handle !== "number" || Number.isNaN(handle)) {
    return { handleIndex: null, handleGen: null };
  }
  if (Number.isInteger(handle) && handle >= 0 && handle <= 0xffffffff) {
    return { handleIndex: handle, handleGen: 0 };
  }
  const bits = new Float64Array(1);
  bits[0] = handle;
  const u32 = new Uint32Array(bits.buffer);
  return { handleIndex: u32[0] >>> 0, handleGen: u32[1] >>> 0 };
}

/**
 * Pose/shape identity that survives JSON. Serialized `.handle` values do not.
 * @param {any} collider
 */
function colliderPoseIdentity(collider) {
  const translation = collider?.translation?.();
  const rotation = collider?.rotation?.();
  return {
    shapeType: collider?.shapeType?.() ?? null,
    tx: translation ? round3(translation.x) : null,
    ty: translation ? round3(translation.y) : null,
    tz: translation ? round3(translation.z) : null,
    yaw: rotation ? round3(yawFromQuaternion(rotation)) : null,
  };
}

/**
 * Samples every cart's radial excursion into the pit, once per fixed step AFTER
 * `world.step`. One `pit`/`fall` event is emitted per episode, at the KO — not per
 * contact, and not after the KO: tracking through the shatter + respawn delay would let
 * post-KO ricochets dominate `rMax` and measure the wrong thing.
 *
 * @param {any[]} allCarts
 * @param {number} nowMs
 */
function samplePitProbe(allCarts, nowMs) {
  if (typeof window === "undefined" || !window.__ccDiagActive) return;
  for (const cart of allCarts || []) {
    if (!cart?.body) continue;
    const ep = _pitEpisodes.get(cart);
    const pos = cart.body.translation();
    const lv = cart.body.linvel();
    // * The KO closes the episode: respawnAtMs is set at the fall, and yThreshold is
    // * where the fall is scored. Nothing in normal play goes deeper.
    const koed = cart.respawnAtMs != null || pos.y < CONFIG.fall.yThreshold;

    if (!ep) {
      if (koed) continue;
      const r = Math.hypot(pos.x, pos.z);
      if (r <= PIT_PROBE_OPEN_RADIUS || pos.y >= PIT_PROBE_OPEN_Y) continue;
      // * Seed from the opening pose rather than -Infinity: a cart that crosses the gate
      // * and KOs on the very next step is still one real fall, and an unseeded episode
      // * would have had no sample to report and been dropped silently.
      _pitEpisodes.set(cart, {
        rMax: r,
        yAtRMax: pos.y,
        thetaAtRMax: Math.atan2(pos.z, pos.x),
        yawAtRMax: yawFromQuaternion(cart.body.rotation()),
        vRadial: r > 1e-6 ? (lv.x * pos.x + lv.z * pos.z) / r : 0,
        vy: lv.y,
        grip: pitProbeGrip(pos.y, lv.y),
        minY: pos.y,
        startMs: nowMs,
      });
      continue;
    }

    if (koed) {
      _pitEpisodes.delete(cart);
      if (!Number.isFinite(ep.rMax)) continue;
      recordDiagEvent("pit", "fall", {
        rMax: round3(ep.rMax),
        yAtRMax: round3(ep.yAtRMax),
        thetaAtRMax: round3(ep.thetaAtRMax),
        yawAtRMax: round3(ep.yawAtRMax),
        vRadial: round3(ep.vRadial),
        vy: round3(ep.vy),
        grip: round3(ep.grip),
        minY: round3(ep.minY),
        durMs: Math.round(nowMs - ep.startMs),
        // * Config half-extent basis — burial vs the drawn wall depends on heading, so
        // * the offline pass needs both of these against yawAtRMax, not one half-width.
        hx: CONFIG.cart?.size?.x ?? 0,
        hz: CONFIG.cart?.size?.z ?? 0,
      });
      continue;
    }

    if (pos.y < ep.minY) ep.minY = pos.y;
    const r = Math.hypot(pos.x, pos.z);
    if (r > ep.rMax) {
      ep.rMax = r;
      ep.yAtRMax = pos.y;
      ep.thetaAtRMax = Math.atan2(pos.z, pos.x);
      ep.yawAtRMax = yawFromQuaternion(cart.body.rotation());
      // * Outward-positive radial speed at the deepest point.
      ep.vRadial = r > 1e-6 ? (lv.x * pos.x + lv.z * pos.z) / r : 0;
      ep.vy = lv.y;
      ep.grip = pitProbeGrip(pos.y, lv.y);
    }
  }
}

// ── CART-POP-1 measurement probe ───────────────────────────────────────────
// * Diagnostic-only post-step attribution for the cross-arena floor-pop report.
// * It records a rising episode once, with the live Rapier manifold material and
// * support data. Normal play pays only the `?diag` property read.

const CART_POP_PROBE_RISE_VY = 0.75;
const CART_POP_PROBE_RESET_VY = 0.25;
const CART_POP_PROBE_RECORD_DETAIL_CAP = 8;
const CART_POP_PROBE_TIMELINE_CAP = 60;
/** @type {WeakMap<any, { rising: boolean, supportTimeline?: any[] }>} */
let _cartPopProbeState = new WeakMap();

/** Test seam — drops per-cart rising latches between cases. */
export function __resetCartPopProbeForTest() {
  _cartPopProbeState = new WeakMap();
}

/**
 * Records the last pre-solver floor-support frames. It runs only with diagnostics active;
 * the later rise event snapshots this bounded history so we can find the frame support vanishes.
 *
 * @param {any} world
 * @param {any[]} allCarts
 * @param {number} nowMs
 * @param {any} callbacks
 */
function sampleCartPopSupportTimeline(world, allCarts, nowMs, callbacks) {
  if (typeof window === "undefined" || !window.__ccDiagActive) return;
  // * Nested contactPairsWith+contactPair borrows the WASM world; skip while
  // * arena/cart/grocery bodies are being created (mpIntegration ?diag joiner panic).
  if (isRapierExclusive()) return;
  if (!world?.contactPairsWith || !world?.contactPair) return;

  for (const cart of allCarts || []) {
    if (!cart?.body || !cart.collider) continue;
    let recordPairs = 0;
    let supportPairs = 0;
    let supportPoints = 0;
    world.contactPairsWith(cart.collider, (other) => {
      if (!other || !callbacks.recordColliderHandles?.includes(other.handle)) return;
      recordPairs += 1;
      world.contactPair(cart.collider, other, (manifold) => {
        const contacts = manifold.numContacts?.() ?? 0;
        const normalY = Math.abs(manifold.normal(_cartPopProbeNormal)?.y ?? 0);
        if (normalY >= 0.7 && contacts > 0) {
          supportPairs += 1;
          supportPoints += contacts;
        }
      });
    });

    const state = _cartPopProbeState.get(cart) || { rising: false };
    const timeline = state.supportTimeline || (state.supportTimeline = []);
    const pos = cart.body.translation();
    const lv = cart.body.linvel();
    timeline.push({
      t: Math.round(nowMs),
      y: round3(pos.y),
      radius: round3(Math.hypot(pos.x, pos.z)),
      vy: round3(lv.y),
      recordPairs,
      supportPairs,
      supportPoints,
    });
    if (timeline.length > CART_POP_PROBE_TIMELINE_CAP) timeline.shift();
    _cartPopProbeState.set(cart, state);
  }
}

/**
 * @param {any} world
 * @param {any[]} allCarts
 * @param {number} nowMs
 */
function sampleCartPopProbe(world, allCarts, nowMs) {
  if (typeof window === "undefined" || !window.__ccDiagActive) {
    _cartPopProbeState = new WeakMap();
    return;
  }
  if (isRapierExclusive()) return;
  if (!world?.contactPairsWith || !world?.contactPair) return;

  const cartHandles = new Set();
  for (const candidate of allCarts || []) {
    if (candidate?.collider?.handle != null) cartHandles.add(candidate.collider.handle);
  }

  for (const cart of allCarts || []) {
    if (!cart?.body || !cart.collider) continue;
    const lv = cart.body.linvel();
    const state = _cartPopProbeState.get(cart) || { rising: false };
    if (lv.y <= CART_POP_PROBE_RESET_VY) state.rising = false;
    if (state.rising || lv.y < CART_POP_PROBE_RISE_VY) {
      _cartPopProbeState.set(cart, state);
      continue;
    }

    let staticContacts = 0;
    let supportContacts = 0;
    let maxSupportNormalY = 0;
    let maxRestitution = 0;
    let maxImpulse = 0;
    let cartContact = false;
    let recordContacts = 0;
    let unclassifiedStaticContacts = 0;
    let recordContactDetailOverflow = 0;
    const recordContactDetails = [];
    const contactClasses = { floor: 0, edge: 0, clang: 0 };
    world.contactPairsWith(cart.collider, (other) => {
      if (!other) return;
      if (cartHandles.has(other.handle)) {
        cartContact = true;
        return;
      }
      staticContacts += 1;
      const contactClass = classifyEnvironmentCollision(other.handle, _collisionCallbacks);
      const recordIndex = _collisionCallbacks.recordColliderHandles?.indexOf(other.handle) ?? -1;
      if (recordIndex >= 0) {
        recordContacts += 1;
      } else if (contactClass === "floor") {
        // classifyEnvironmentCollision intentionally defaults unknown static geometry to
        // floor for FX. Keep that fallback separate in the pop trace.
        unclassifiedStaticContacts += 1;
      }
      contactClasses[contactClass] = (contactClasses[contactClass] || 0) + 1;
      world.contactPair(cart.collider, other, (manifold, flipped = false) => {
        const normalY = Math.abs(manifold.normal(_cartPopProbeNormal)?.y ?? 0);
        if (normalY >= 0.7) supportContacts += 1;
        maxSupportNormalY = Math.max(maxSupportNormalY, normalY);
        maxRestitution = Math.max(maxRestitution, manifold.restitution?.() ?? 0);
        const count = manifold.numContacts?.() ?? 0;
        let contactMaxImpulse = 0;
        let strongestContact = -1;
        let maxTangentImpulse = 0;
        for (let i = 0; i < count; i += 1) {
          const impulse = manifold.contactImpulse?.(i) ?? 0;
          if (impulse > contactMaxImpulse) strongestContact = i;
          contactMaxImpulse = Math.max(contactMaxImpulse, impulse);
          maxTangentImpulse = Math.max(
            maxTangentImpulse,
            Math.hypot(manifold.contactTangentImpulseX?.(i) ?? 0, manifold.contactTangentImpulseY?.(i) ?? 0),
          );
        }
        maxImpulse = Math.max(maxImpulse, contactMaxImpulse);
        if (recordIndex >= 0) {
          if (recordContactDetails.length < CART_POP_PROBE_RECORD_DETAIL_CAP) {
            const point1 = strongestContact >= 0 ? manifold.localContactPoint1?.(strongestContact) : null;
            const point2 = strongestContact >= 0 ? manifold.localContactPoint2?.(strongestContact) : null;
            const solverContacts = manifold.numSolverContacts?.() ?? 0;
            let maxSolverFriction = 0;
            let maxSolverRestitution = 0;
            for (let i = 0; i < solverContacts; i += 1) {
              maxSolverFriction = Math.max(maxSolverFriction, manifold.solverContactFriction?.(i) ?? 0);
              maxSolverRestitution = Math.max(maxSolverRestitution, manifold.solverContactRestitution?.(i) ?? 0);
            }
            const handleParts = colliderHandleParts(other.handle);
            const pose = colliderPoseIdentity(other);
            recordContactDetails.push({
              handleIndex: handleParts.handleIndex,
              handleGen: handleParts.handleGen,
              index: recordIndex,
              ...pose,
              fid1: strongestContact >= 0 ? manifold.contactFid1?.(strongestContact) ?? null : null,
              fid2: strongestContact >= 0 ? manifold.contactFid2?.(strongestContact) ?? null : null,
              solverPoint: solverContacts > 0 ? roundPoint3(manifold.solverContactPoint?.(0)) : null,
              normalY: round3(normalY),
              contacts: count,
              maxImpulse: round3(contactMaxImpulse),
              strongestContact,
              cartSubshape: flipped ? manifold.subshape2?.() ?? null : manifold.subshape1?.() ?? null,
              surfaceSubshape: flipped ? manifold.subshape1?.() ?? null : manifold.subshape2?.() ?? null,
              cartPoint: roundPoint3(flipped ? point2 : point1),
              surfacePoint: roundPoint3(flipped ? point1 : point2),
              contactDistance: strongestContact >= 0 ? round3(manifold.contactDist?.(strongestContact) ?? 0) : null,
              maxTangentImpulse: round3(maxTangentImpulse),
              solverContacts,
              maxSolverFriction: round3(maxSolverFriction),
              maxSolverRestitution: round3(maxSolverRestitution),
            });
          } else {
            recordContactDetailOverflow += 1;
          }
        }
      });
    });

    const pos = cart.body.translation();
    const radius = Math.hypot(pos.x, pos.z);
    const rotation = cart.body.rotation();
    const angvel = cart.body.angvel?.() || _cartPopProbeZeroAngularVelocity;
    const preVy = cart._preStepLinvel?.y ?? lv.y;
    const preWorldVy = cart._preWorldLinvel?.y ?? preVy;
    const preWorldOrientation = cart._preWorldOrientation;
    recordDiagEvent("cart_pop", "rise", {
      slot: cart.slotIndex ?? null,
      x: round3(pos.x),
      y: round3(pos.y),
      z: round3(pos.z),
      radius: round3(radius),
      theta: round3(Math.atan2(pos.z, pos.x)),
      preWorldUpDot: round3(preWorldOrientation?.upDot ?? upDotFromRotation(rotation)),
      upDot: round3(upDotFromRotation(rotation)),
      preWorldPitchRollSpeed: round3(preWorldOrientation?.pitchRollSpeed ?? pitchRollSpeed(angvel)),
      pitchRollSpeed: round3(pitchRollSpeed(angvel)),
      preVy: round3(preVy),
      preWorldVy: round3(preWorldVy),
      preWorldPlanarSpeed: round3(Math.hypot(
        cart._preWorldLinvel?.x ?? 0,
        cart._preWorldLinvel?.z ?? 0,
      )),
      vy: round3(lv.y),
      deltaVy: round3(lv.y - preVy),
      worldDeltaVy: round3(lv.y - preWorldVy),
      planarSpeed: round3(Math.hypot(lv.x, lv.z)),
      staticContacts,
      supportContacts,
      contactClasses,
      recordContacts,
      unclassifiedStaticContacts,
      recordContactDetails,
      recordContactDetailOverflow,
      supportTimeline: state.supportTimeline?.map((sample) => ({ ...sample })) || [],
      maxSupportNormalY: round3(maxSupportNormalY),
      maxRestitution: round3(maxRestitution),
      maxImpulse: round3(maxImpulse),
      cartContact,
      hop: Boolean(cart.hopAwaitingLand || cart.hopAirborne),
      ram: Boolean(cart.pendingRam),
      respawning: cart.respawnAtMs != null,
      t: Math.round(nowMs),
    });
    state.rising = true;
    _cartPopProbeState.set(cart, state);
  }
}

/**
 * Runs one fixed-timestep physics update: controls, pending rams, world step, and collisions.
 *
 * @param {object} params
 * @param {any} params.world Rapier physics world.
 * @param {any} params.eventQueue Rapier event queue for collision draining.
 * @param {any[]} params.allCarts All cart entities in slot order.
 * @param {any|null} params.localCart Local human cart (may be null on non-host observers).
 * @param {Map|null} params.remoteInputs Host-side remote input map (connId → input).
 * @param {any[]} [params.npcs] NPC cart entities controlled by host AI.
 * @param {number} params.dt Fixed timestep in seconds.
 * @param {number} params.now Current time in milliseconds.
 * @param {number} [params.roundNowMs] Round-clock timestamp (timeOrigin + performance.now()) for surface sync.
 * @param {boolean} params.isHost Whether this client runs authoritative physics.
 * @param {any} [params.callbacks] Injected helpers (getAxis, FX, collider handles, etc.).
 * @param {any|null} [params.localInputOverride] Optional input override for client-side prediction replay.
 */
export function runFixedPhysicsStep({
  world,
  eventQueue,
  allCarts,
  localCart,
  remoteInputs,
  npcs = [],
  dt,
  now,
  roundNowMs,
  isHost,
  callbacks = {},
  localInputOverride = null,
}) {
  const getAxis = callbacks.getAxis || (() => ({ forward: 0, turn: 0 }));
  const getAiAxis = callbacks.getAiAxis || null;
  _stepIsHost = isHost;
  setStepRoundNowMs(roundNowMs);
  syncCollisionCallbacks(callbacks, localCart);

  // Save pre-step linear velocities for collision impact calculations
  const hopCfg = CONFIG.cart?.hop;
  const hopLandingMaxMs = hopCfg?.landingMaxMs ?? 900;
  const hopAirborneVy = hopCfg?.airborneVy ?? 1.15;
  for (const cart of allCarts || []) {
    if (cart && cart.body) {
      const lv = cart.body.linvel();
      const pre = ensurePreStepLinvel(cart);
      pre.x = lv.x;
      pre.y = lv.y;
      pre.z = lv.z;

      // * Hop landing edge-detect: mark airborne after takeoff; time out stale awaits
      // * so ordinary floor bumps never re-fire a thud.
      if (cart.hopAwaitingLand) {
        if (lv.y > hopAirborneVy) cart.hopAirborne = true;
        if (now - (cart.lastHopAtMs || 0) > hopLandingMaxMs) {
          cart.hopAwaitingLand = false;
          cart.hopAirborne = false;
        }
      }
    }
  }

  // 1. Local player
  // * INPUT-LOCK-1: one phase gate for host/solo sampled input. Prediction
  // * (localInputOverride) stays ungated — that path only runs while running.
  const canDrive = GameState.getRoundState().phase === "running";
  if (localCart?.body && !localCart.isSuddenDeathSpectator) {
    let axis;
    if (localInputOverride) {
      axis = {
        forward: localInputOverride.throttle ?? 0,
        turn: localInputOverride.steer ?? 0,
        boostHeld: localInputOverride.nitro ?? false,
      };
      if (localInputOverride.hop && callbacks.triggerHopRef) {
        callbacks.triggerHopRef(localCart, now);
      }
    } else {
      axis = getAxis();
      // * Driving input is locked outside the running phase so carts cannot be
      // * throttle/turn/nitro-driven during countdown, lobby, or podium. Hop is
      // * gated separately in main.js input handlers. Host still *receives*
      // * client_input outside running; apply is gated here (drain is lever B).
      if (!canDrive) {
        axis.forward = 0;
        axis.turn = 0;
        axis.boostHeld = false;
        axis.chargeLocked = true;
        // * Silent-cancel a leaked charge so GO cannot inherit elapsed time
        // * and auto-release. Do not stamp cooldown (cancelNpcBoostCharge would).
        if (localCart.isChargingBoost) {
          localCart.isChargingBoost = false;
          localCart.boostChargeStartedAtMs = 0;
          localCart.npcBoostChargeTargetSlotIndex = null;
          callbacks?.onBoostCancel?.(localCart);
        }
      }
    }
    // * Populate scratch once for this cart; applyArcadeControls + its sub-helpers all
    // * read pos/rot/angvel from the cache (stable across the pass — no world.step() runs
    // * between here and the next cart). linvel is re-read internally after each impulse.
    readBodyStateIntoScratch(localCart);
    applyArcadeControls(localCart, axis, dt, now, callbacks, isHost ? null : localInputOverride);
  }

  // 2. Remote players (host only)
  // * resolveCartForConn is injected by the caller (main.js) so this module stays
  // * free of netSlots / connId knowledge. Skip spectator carts.
  if (isHost && canDrive && remoteInputs && callbacks.resolveCartForConn) {
    for (const [connId, input] of remoteInputs.entries()) {
      const remoteCart = callbacks.resolveCartForConn(connId);
      if (!remoteCart || !remoteCart.body || remoteCart.isSuddenDeathSpectator) continue;
      _remoteAxis.forward = input.throttle ?? 0;
      _remoteAxis.turn = input.steer ?? 0;
      _remoteAxis.boostHeld = input.nitro ?? false;
      readBodyStateIntoScratch(remoteCart);
      applyArcadeControls(
        remoteCart,
        _remoteAxis,
        dt,
        now,
        callbacks,
      );
    }
  }

  // 3. NPC AI (host only) — skip spectator carts.
  if (isHost && getAiAxis && npcs.length > 0) {
    for (const npc of npcs) {
      if (!npc || !npc.body || npc.isSuddenDeathSpectator) continue;
      // * Populate scratch once; getAiAxis (read-only) and applyArcadeControls share it.
      // * getAiAxis may call pickAiTarget → findNearestHumanTarget/isAiCautiousPhase,
      // * which iterate OTHER carts via their own .translation() calls — those do not
      // * touch _scratchPos, so this NPC's cached state survives the AI decision pass.
      if (!canDrive) continue;
      readBodyStateIntoScratch(npc);
      applyArcadeControls(npc, getAiAxis(now, npc), dt, now, callbacks);
    }
  }

  // 4. Pending ramming impulses
  for (const cart of allCarts || []) {
    if (!cart?.body) continue;
    if (!cart.pendingRam) {
      if (isHost && cart.centerRecovery) stepCenterRecovery(cart, dt);
      continue;
    }
    cart.centerRecovery = null;
    const { impulse, totalSteps } = cart.pendingRam;
    const denom = Math.max(1, totalSteps);
    _pendingRamStepImpulse.x = impulse.x / denom;
    _pendingRamStepImpulse.y = impulse.y / denom;
    _pendingRamStepImpulse.z = impulse.z / denom;
    const before = cart.body.linvel();
    const mass = getBodyMass(cart.body);
    const scale = ramLaunchScale(before, _pendingRamStepImpulse, mass);
    _pendingRamStepImpulse.x *= scale;
    _pendingRamStepImpulse.z *= scale;
    if (isHost && scale < 1) startCenterRecovery(cart, before, mass, _pendingRamStepImpulse);
    cart.body.applyImpulse(_pendingRamStepImpulse, true);
    // The solver can already roll the cart on contact. Avoid adding a second tip.
    if (isHost && CONFIG.ramming.tipTorqueScale > 0 && Math.abs(before.y) < 1.5
      && cart.body.rotation && cart.body.applyTorqueImpulse && cart.body.angvel) {
      const angular = cart.body.angvel();
      setPlanarBasisFromRotation(cart.body.rotation(), _forward, _right);
      const side = (_right.x * impulse.x + _right.z * impulse.z) * scale / mass;
      const strength = THREE.MathUtils.smoothstep(Math.abs(side), 8, 20);
      if (strength > 0 && Math.hypot(angular.x, angular.z) < 0.5) {
        const amount = strength * CONFIG.ramming.tipTorqueScale * mass / denom;
        const roll = Math.sign(side) * amount * 2.5;
        const offset = (cart.pendingRam.moment ?? 0) / Math.hypot(impulse.x, impulse.z);
        _torqueImpulse.x = _forward.x * roll;
        _torqueImpulse.z = _forward.z * roll;
        _torqueImpulse.y = clamp(offset, -1, 1) * amount;
        cart.body.applyTorqueImpulse(_torqueImpulse, true);
      }
    }
    cart.pendingRam.remainingSteps--;
    // * Massive hit spills groceries even if the cart stays upright.
    if (
      !cart.hasSpilled &&
      Math.hypot(impulse.x, impulse.y, impulse.z) > 50
    ) {
      if (callbacks?.onSpill) callbacks.onSpill(cart, now);
      else if (isHost) resolveCargoSpill(cart, now);
      cart.hasSpilled = true;
    }
    if (cart.pendingRam.remainingSteps <= 0) cart.pendingRam = null;
  }

  // 5. Host-authoritative level launchers. Apply after controls/ram impulses so the authored
  // launch vector wins this step; ordinary host snapshots carry the result to remote clients.
  if (isHost && GameState.getRoundState().phase === "running") {
    for (const cart of allCarts || []) {
      if (cart?.body && !cart.isSuddenDeathSpectator) {
        const firedId = applyLevelAcLauncher(cart, now);
        if (firedId) cart.centerRecovery = null;
        if (firedId && !callbacks?.isReconcileReplay) {
          callbacks?.onAcLauncherFired?.(firedId, cart);
        }
      }
    }
  } else if (!isHost && _levelAcLaunchers?.length && localCart?.body && !callbacks?.isReconcileReplay
    && GameState.getRoundState().phase === "running") {
    // Non-host client presentation-only edge trigger: detect when host snapshot lifts the
    // local cart off a launcher footprint so remote players hear/see their own launch too.
    const lp = localCart.body.translation();
    const lv = localCart.body.linvel();
    const prevVy = localCart._prevAcLauncherVy ?? 0;
    localCart._prevAcLauncherVy = lv.y;
    if (lv.y > 7.5 && prevVy <= 2.5 && now >= (localCart._clientAcFxCooldownUntilMs ?? 0)) {
      for (const launcher of _levelAcLaunchers) {
        const hw = (launcher.halfWidth ?? 2.1) + 0.8;
        if (Math.abs(lp.x - launcher.x) <= hw && Math.abs(lp.z - launcher.z) <= hw) {
          localCart._clientAcFxCooldownUntilMs = now + (launcher.cooldownMs ?? 750);
          callbacks?.onAcLauncherFired?.(launcher.id, localCart);
          break;
        }
      }
    }
  }

  // 6. Step world
  if (world && eventQueue) {
    // Snapshot after controls and pending impulses, before contact friction.
    const diagnose = typeof window !== "undefined" && window.__ccDiagActive;
    for (const cart of allCarts || []) {
      if (!cart?.body || (!diagnose && !(cart.driftEnabled && cart.hopAwaitingLand && cart.hopAirborne))) continue;
      const lv = cart.body.linvel();
      const preWorld = cart._preWorldLinvel || (cart._preWorldLinvel = { x: 0, y: 0, z: 0 });
      preWorld.x = lv.x;
      preWorld.y = lv.y;
      preWorld.z = lv.z;
      if (diagnose) {
        const rotation = cart.body.rotation();
        const angvel = cart.body.angvel?.() || _cartPopProbeZeroAngularVelocity;
        const preWorldOrientation = cart._preWorldOrientation || (cart._preWorldOrientation = {
          upDot: 1,
          pitchRollSpeed: 0,
        });
        preWorldOrientation.upDot = upDotFromRotation(rotation);
        preWorldOrientation.pitchRollSpeed = pitchRollSpeed(angvel);
      }
    }
    if (diagnose) sampleCartPopSupportTimeline(world, allCarts, now, callbacks);
    // * Named span so a KO-adjacent host freeze can be attributed to (or ruled out of)
    // * the Rapier step vs shatter VFX / PA audio (perfSpans → longframe.spans).
    mark("physics.step", () => world.step(eventQueue));
    if (_applySurfaceMotion && GameState.getRoundState().phase === "running") {
      if (isHost) {
        for (const cart of allCarts || []) _applySurfaceMotion(cart, dt, roundNowMs);
      } else if (localCart) {
        _applySurfaceMotion(localCart, dt, roundNowMs);
      }
    }
    if (isHost && _resolveCliffContact && !isRapierExclusive()) {
      for (const cart of allCarts || []) _resolveCliffContact(cart);
    }
    syncCollisionCallbacks(callbacks, localCart);
    processCollisionEvents(world, eventQueue, allCarts, _collisionCallbacks, isHost, now);
    if (isHost && canDrive && !callbacks.isReconcileReplay) callbacks.onHostObjectiveStep?.(allCarts, dt);
    // * PIT-PT-1 probe (temporary, ?diag only) — post-step pose, so it sees where the
    // * solver actually left the cart rather than where control application read it.
    samplePitProbe(allCarts, now);
    sampleCartPopProbe(world, allCarts, now);
  }
}
