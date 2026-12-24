import { applyCartRaveHit } from "./physics/cartRaveCombat.js";
import { poweredExitReady, startRamBoost } from "./physics/boost.js";
import { resolveCargoSpill } from "./physics/spill.js";
// simulation.js — core physics + arcade driving simulation (extracted)

import { yawFromQuaternion, wrapAngleRad } from "./physics/cartHeading.js";
export { yawFromQuaternion, headingYawFromQuat, wrapAngleRad } from "./physics/cartHeading.js";
import * as THREE from "three";
import { mark } from "./utils/perfSpans.js";
import { RAPIER, isRapierExclusive } from "./physics/rapierInstance.js";
import { CONFIG } from "./config.js";
import * as GameState from "./stores/gameStore.js";
import { queueHostCollisionEvent } from "./hostCollisionBatch.js";
import { rivalGoal } from "./progression/cupRivals.js";
import { getNpcPersonality } from "./npcNames.js";
import { getRoundClockNowMs } from "./roundClock.js";
import { ChallengeTracker } from "./stores/challengeStore.js";
import { PROGRESSION_EVENTS } from "./progression/eventIds.js";
import {
  computeSoloRubberband,
  SOLO_RUBBERBAND_NEUTRAL,
} from "./utils/soloRubberband.js";
import { clamp } from "./utils.js";
import { recordDiagEvent } from "./utils/diagnostics.js";
import {
  applyEdgeChaseWeights,
  applyPersonalityMods,
  AI_LEAD_DIST_CAP_M,
  clampAiLeadDisplacement,
  getActiveAiDifficulty,
  getAiLeadTimeS,
  getEdgeChaseWeightMul,
  getPodiumContestMs,
  getRandomStopChance,
  getReachOuter,
  getStuckWindowMs,
  getTrailChaseMul,
  getChaseCommitMs,
  getZonePlay,
  isHardTactics,
} from "./aiDifficulty.js";

/** When true, NPC chase/nitro use solo score rubberband (set from main for solo mode only). */
let _soloRubberbandActive = false;

/**
 * Enables solo-only AI rubberband. Multiplayer must leave this false.
 * @param {boolean} active
 */
export function setSoloRubberbandActive(active) {
  _soloRubberbandActive = Boolean(active);
}

/**
 * Live solo rubberband factors for NPC chase + nitro (neutral when inactive).
 * @param {Array<any> | null | undefined} netSlots
 * @returns {import("./utils/soloRubberband.js").SoloRubberbandFactors}
 */
export function getSoloRubberbandFactors(netSlots) {
  if (!_soloRubberbandActive) return SOLO_RUBBERBAND_NEUTRAL;
  const cfg = CONFIG.cart?.ramBoost?.soloRubberband;
  if (cfg && cfg.enabled === false) return SOLO_RUBBERBAND_NEUTRAL;
  const scores = GameState.getRoundState()?.scores || {};
  const factors = computeSoloRubberband(scores, netSlots, cfg);
  // * Hard: slightly less forgiving trail ease-off (stacks on rubberband).
  if (factors.band === "trail" && factors.chaseMul !== 1) {
    const scaled = getTrailChaseMul(factors.chaseMul, getActiveAiDifficulty());
    return { ...factors, chaseMul: scaled };
  }
  return factors;
}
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
/** @type {number | undefined} */
let _stepRoundNowMs = undefined;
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

// * Per-cart physics state scratch — populated once at the top of each per-cart
// * control pass in runFixedPhysicsStep, then read by every downstream helper
// * (applyArcadeControls, applyEnvironmentResponse, AI, ramming). Rapier getters
// * like body.translation()/.linvel()/.angvel()/.rotation() allocate a fresh JS
// * object at the WASM boundary on every call; caching into these plain objects
// * collapses ~14 allocs/cart/step down to 4.
const _scratchPos = { x: 0, y: 0, z: 0 };
const _scratchRot = { x: 0, y: 0, z: 0, w: 1 };
const _scratchLinvel = { x: 0, y: 0, z: 0 };
const _scratchAngvel = { x: 0, y: 0, z: 0 };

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
  if (body && typeof body.mass === "function") return body.mass();
  return 1;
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
  const floor = CONFIG.cart.ramBoost.boostedMaxSpeed;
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
  let cruiseSpeed = CONFIG.driving.maxSpeed;
  let cruiseAccel = CONFIG.driving.accel;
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
    cruiseSpeed = CONFIG.driving.maxSpeed * speedMul;
    cruiseAccel = CONFIG.driving.accel * accelMul;
  }
  const nitroSpeed = Math.max(rb.boostedMaxSpeed, cruiseSpeed * rb.nitroCruiseFactor);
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
    // Advance the existing meter only while holding boost in a turning slide.
    if (liveDrift && slide && cart.driftUntilMs > nowMs && axis.boostHeld) {
      cart.driftPressMs ??= cart.boostChargeStartedAtMs;
      const room = chargeCfg.boostChargeTimeMs - (nowMs - cart.boostChargeStartedAtMs);
      cart.boostChargeStartedAtMs -= Math.min(Math.max(0, room), dtFixed * 2000 * slide);
      cart.driftChargeSec = Math.min(0.25, (cart.driftChargeSec ?? 0) + dtFixed * slide);
    }
    const chargeElapsedMs = nowMs - cart.boostChargeStartedAtMs;
    // * Reconcile replays older nitro:false samples that would cancel a live hold and
    // * reset charge progress (inconsistent fire). Only honor release/cancel on live ticks;
    // * full-charge auto-release still runs in replay so host-matched windows can complete.
    const honorRelease = !callbacks?.isReconcileReplay;

    const fullCharge = axis.boostHeld && chargeElapsedMs >= chargeCfg.boostChargeTimeMs;
    if (axis.boostCancel) {
      cancelNpcBoostCharge(cart, nowMs, callbacks);
    } else if (fullCharge || (!axis.boostHeld && honorRelease)) {
      const heldMs = liveDrift && cart.driftPressMs != null ? nowMs - cart.driftPressMs : chargeElapsedMs;
      // Fractional fixed-step timestamps can put six ticks just over 100 ms.
      if (fullCharge || heldMs > (liveDrift ? 100.000001 : 100)) {
        // Proportional burst — tap for a small dash, hold for the big boom.
        const proportionalMultiplier = clamp(
          chargeElapsedMs / chargeCfg.boostChargeTimeMs,
          chargeCfg.boostMinMultiplier,
          chargeCfg.boostMaxMultiplier,
        );
        cart.isChargingBoost = false;
        cart.boostChargeMultiplier = proportionalMultiplier;
        // Short player bursts spend less time in nitro. The cooldown
        // starts after propulsion ends so rapid taps cannot overlap windows.
        const boostDurationMs = rb.durationSec * 1.5 * 1000 * (liveDrift ? proportionalMultiplier : 1);
        cart.boostCooldownUntilMs = nowMs + chargeCfg.boostCooldownMs + (cart.driftEnabled ? boostDurationMs : 0);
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
      : instant ? rb.boostedMaxSpeed : nitroForward ? nitroSpeed : cruiseSpeed;
    let accelRate = nitroForward
      ? (rb.boostedAccel ?? CONFIG.driving.accel * (CONFIG.ramming.nitroAccelMultiplier ?? 1.6))
      : axis.forward > 0 ? cruiseAccel : CONFIG.driving.accel;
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

  // * Surface levels (Slickrock) deliberately STEER around their solid props with
  // * `applyCircularKeepOutAvoidance` instead of bouncing off them — tests/physics/
  // * wallKeepOutBounce.test.js pins that: a `wall: true` zone published with a
  // * `sampleDriveSurface` must return null here. Do not add `_surfaceKeepOuts` to this lookup.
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
  const maxStrip = (CONFIG.cart.ramBoost?.boostedAccel ?? CONFIG.driving.accel) * dtFixed;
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
 * @returns {{ rammer: any, victim: any, rammerState: any, victimState: any } | null}
 */
export function resolveCartRamCollision(c1, c2) {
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
      first = a === b ? c1.slotIndex <= c2.slotIndex : a > b;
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
function ramKnockbackForClosing(closingSpeed, victim, isBoosting) {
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
  const impulseMagBase = Math.max(
    0,
    Math.min(
      CONFIG.ramming.strength * closingSpeed * getBodyMass(victim.body) * cargoRamIncoming,
      CONFIG.ramming.maxImpulse
    )
  );
  const boostMul = CONFIG.ramming.boostImpulseMultiplier ?? 2;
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
  const mass = getBodyMass(cart.body);
  const weight = clamp(getBodyMass(other.body) / mass, 0.8, 1.2);
  const target = Math.min(20, incoming * CONFIG.ramming.clashRebound * weight * (boosted ? 1.25 : 1));
  return clamp((target - liveOut) * mass, 0, CONFIG.ramming.maxImpulse);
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
  let fxIntensity = 0;

  const cfg = CONFIG.ramming;
  const projection = v => v.x * _toVictim.x + v.z * _toVictim.z;
  const incoming = projection(rammerState.linvel);
  const opposing = -projection(victimState.linvel);
  const direct = initial && haveToVictim && incoming >= Math.min(8, cfg.clashMinSpeed) && incoming >= 0.85 * planarSpeed(rammerState.linvel)
    && facesContact(rammer, 1);
  const clash = direct && Math.min(incoming, opposing) >= cfg.clashMinSpeed
    && Math.min(incoming, opposing) >= cfg.clashRatio * Math.max(incoming, opposing)
    && opposing >= 0.85 * planarSpeed(victimState.linvel) && facesContact(victim, -1);

  let force = 0;
  let counter = 0;
  _planarDir.set(rv.x, 0, rv.z);
  if (clash) {
    _planarDir.copy(_toVictim);
    force = rebound(victim, rammer, incoming, isRammerBoosting, projection(victim.body.linvel()));
    counter = rebound(rammer, victim, opposing, nowMs <= (victim.ramBoostActiveUntilMs || 0), -projection(rv));
  } else {
    // Preserve the live response for glancing hits and ordinary shoves.
    if (speed >= cfg.minSpeed && speed > 1e-6 && haveToVictim) {
      _planarDir.multiplyScalar(1 / _planarDir.length());
      if (_planarDir.dot(_toVictim) >= cfg.alignmentDotMin) {
        const vv = victimState.linvel;
        const closing = Math.max(speed, speed - (vv.x * _planarDir.x + vv.z * _planarDir.z));
        force = ramKnockbackForClosing(closing, victim, isRammerBoosting).impulseMag;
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
    if (closing > 0) presentation = ramKnockbackForClosing(closing, victim, isRammerBoosting).fxIntensity;
  }
  if (presentation > 0) {
    emitRamContact(rammer, victim, rp, vp, presentation, isRammerBoosting, clash, callbacks, isHost);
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
    rammer.comboTier = Math.min((rammer.comboTier || 0) + 1, maxTier);
    rammer.comboExpiryMs = nowPerf + decayMs;

    if (callbacks?.localCart === rammer) {
      GameState.setLocalCombo(rammer.comboTier, rammer.comboExpiryMs);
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
        isBoosting: isRammerBoosting,
        clash,
        presentationOnly: fxIntensity <= 0,
        intensity: presentation,
        midpoint: { x: (rp.x + vp.x) / 2, y: (rp.y + vp.y) / 2, z: (rp.z + vp.z) / 2 },
      });
    }
  }
}

const _aiToTarget = new THREE.Vector3();

const AI_CAUTIOUS_MS = 8000;

/**
 * Active-level hazard descriptor for NPC AI avoidance. `null` = Classic Record's circular
 * model (center hole + outer rim), handled entirely by the annulus clamp. When set (e.g. the
 * Backrooms level), NPCs additionally avoid the listed axis-aligned square voids.
 *
 * @type {{
 *   squareHoles: { x: number, z: number }[],
 *   half: number,
 *   holeCenter?: number,
 *   arenaHalf?: number,
 *   avoidMargin: number,
 *   influenceBand: number,
 *   suctionBand?: number,
 *   circularKeepOuts?: {
 *     x: number, z: number, radius: number, margin?: number,
 *     solid?: boolean, wall?: boolean,
 *   }[],
 *   acLaunchers?: readonly any[],
 * } | null}
 */
let _levelHazards = null;
let cartRaveCombat = false;

/** @typedef {{ count: number, index?: number, zoneX: number, zoneZ: number, warnRemainingMs?: number|null, nextX?: number, nextZ?: number }} AiZone */

/**
 * MODE-01 Blue Light Special: the scoring-zone objective NPCs contest. Injected by gameBoot
 * from the Blue Light engine (`getBlueLightView`) so simulation keeps no import edge into
 * src/modes/. Returns the scratch view (`{ count, zoneX, zoneZ }`) or null when no zone is
 * scoring this round.
 * @type {(() => AiZone | null) | null}
 */
let _aiZoneObjective = null;

/**
 * @param {(() => AiZone | null) | null} getter
 * @returns {void}
 */
export function setAiZoneObjective(getter) {
  _aiZoneObjective = typeof getter === "function" ? getter : null;
}

/** @type {((slotIndex:number, difficulty:string, personality?:string) => {x:number,z:number,intercept?:boolean} | null) | null} */
let _aiDeliveryTarget = null;

export function setAiDeliveryTarget(getter) {
  _aiDeliveryTarget = getter;
}

/** @type {readonly any[] | null} */
let _levelAcLaunchers = null;

/** @type {((x: number, z: number) => { y: number, onCap: boolean }) | null} */
let _sampleDriveSurface = null;
/** @type {{ arenaHalf?: number, circularKeepOuts?: Array<{ x: number, z: number, radius: number, margin?: number, wall?: boolean }> } | null} */
let _roundArenaHazards = null;

/** @type {((cart: any) => void) | null} */
let _resolveCliffContact = null;

/** @type {((cart: any, dt: number, roundNowMs?: number) => void) | null} */
let _applySurfaceMotion = null;

/** @type {((cart: any, position: { x: number, y?: number, z: number }, verticalSpeed: number, roundNowMs?: number) => { x: number, z: number } | null) | null} */
let _getSurfaceVelocity = null;

/** @type {NonNullable<typeof _levelHazards>["circularKeepOuts"] | null} */
let _surfaceKeepOuts = null;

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
 * Open-octagon hazard descriptor (e.g. Sundial Station): every edge is a kill zone, plus
 * optional circular keep-outs (center podium). Kept separate from `_levelHazards` because
 * the square-void machinery above assumes `squareHoles` exists on every code path.
 *
 * @type {{
 *   arenaHalf?: number,
 *   circumRadius?: number,
 *   podiumFloorY?: (x: number, z: number) => number,
 *   circularKeepOuts?: {
 *     x: number, z: number, radius: number, margin?: number,
 *     solid?: boolean, wall?: boolean,
 *   }[],
 * } | null}
 */
let _octagonHazards = null;

/**
 * Open-square arena hazard descriptor (e.g. Night Shift rooftop): all four outer edges
 * are kill drops, plus optional axis-aligned solid `boxKeepOuts` (raised stage plinths,
 * ground props, corner spawn supports).
 *
 * @type {{
 *   arenaHalf?: number,
 *   boxKeepOuts?: readonly {
 *     x: number, z: number, hx: number, hz: number,
 *     margin?: number, maxY?: number, solid?: boolean, wall?: boolean, isHighRoof?: boolean,
 *   }[],
 *   acLaunchers?: readonly any[],
 *   stageRamps?: readonly { x: number, halfWidth: number, crestZ: number, toeZ: number, heights: readonly number[],
 *     sideEntry?: { width: number, endSegment: number, weights: readonly number[] } }[],
 * } | null}
 */
let _squareArenaHazards = null;

/**
 * Vertical travel that follows a drivable ramp should keep ground authority.
 * Check the cart's clearance over the surface so hops still use air control.
 *
 * @param {{x: number, y: number, z: number}} pos
 * @param {{x: number, z: number}} velocity
 */
function getRampTravelVelocityY(pos, velocity) {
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
 * True when a position sits on arena high ground (Sundial's center podium or a Night Shift
 * raised stage at y >= 2.8m). Used at ram time to credit the HIGH GROUND scoring bonus.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} [y=0]
 * @returns {boolean}
 */
export function isOnPodiumHighGround(x, z, y = 0) {
  const zones = _octagonHazards?.circularKeepOuts;
  if (zones && zones.length > 0) {
    for (let i = 0; i < zones.length; i += 1) {
      const dx = x - zones[i].x;
      const dz = z - zones[i].z;
      const r = zones[i].radius + 0.5;
      if (dx * dx + dz * dz <= r * r) return true;
    }
  }
  const boxes = _squareArenaHazards?.boxKeepOuts;
  if (boxes && boxes.length > 0 && y >= 2.8) {
    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i];
      if (!box.isHighRoof) continue;
      if (Math.abs(x - box.x) <= box.hx + 0.5 && Math.abs(z - box.z) <= box.hz + 0.5) {
        return true;
      }
    }
  }
  return false;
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
  _getSurfaceVelocity = hazards?.getSurfaceVelocity ?? null;
  _resolveCliffContact = hazards?.resolveCliffContact ?? null;
  _surfaceKeepOuts = _sampleDriveSurface ? hazards?.circularKeepOuts ?? null : null;
  _handleEnvironmentContact = hazards?.handleEnvironmentContact ?? null;
  _levelAcLaunchers = hazards?.acLaunchers?.length ? hazards.acLaunchers : null;
  _levelHazards =
    hazards && Array.isArray(hazards.squareHoles) && hazards.squareHoles.length > 0
      ? hazards
      : null;
  _octagonHazards =
    hazards && hazards.isOctagon === true && hazards.arenaHalf != null && !_levelHazards
      ? hazards
      : null;
  _squareArenaHazards =
    hazards && hazards.isSquareArena === true && hazards.arenaHalf != null && !_levelHazards && !_octagonHazards
      ? hazards
      : null;
  // * SLICKROCK-HAZARDS-1: a level can publish a drive surface that is neither a square hole
  // * field, an octagon nor a square arena — Slickrock's cap is an ellipse. Without this branch
  // * its `arenaHalf` was never classified at all, so the bot rim keep-out, the boost abort at
  // * the lip and the wall keep-out bounce all silently did nothing on that level.
  _roundArenaHazards =
    hazards && hazards.isRoundArena === true && hazards.arenaHalf != null
      && !_levelHazards && !_octagonHazards && !_squareArenaHazards
      ? hazards
      : null;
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
 * Pushes an XZ point out of every square-void avoidance box (Chebyshev metric), nudging it
 * along its axis of least penetration. Two passes settle points near a box corner.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin] Additional safety buffer (meters) added during cautious phase.
 * @returns {{ x: number, z: number }}
 */
function pushPointOutOfSquareHoles(x, z, extraMargin = 0) {
  const holes = _levelHazards.squareHoles;
  const need = _levelHazards.half + _levelHazards.avoidMargin + extraMargin;
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < holes.length; i += 1) {
      const dx = px - holes[i].x;
      const dz = pz - holes[i].z;
      const ax = Math.abs(dx);
      const az = Math.abs(dz);
      if (ax < need && az < need) {
        if (need - ax <= need - az) px = holes[i].x + (dx >= 0 ? need : -need);
        else pz = holes[i].z + (dz >= 0 ? need : -need);
      }
    }
  }
  return { x: px, z: pz };
}

/**
 * Chebyshev keep-out radius around each square void (hole half + AI margin).
 *
 * @param {number} [extraMargin]
 * @returns {number}
 */
function squareHoleKeepOutRadius(extraMargin = 0) {
  return _levelHazards.half + _levelHazards.avoidMargin + extraMargin;
}

/**
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin]
 * @returns {boolean}
 */
function isInsideSquareHoleZone(x, z, extraMargin = 0) {
  const need = squareHoleKeepOutRadius(extraMargin);
  for (let i = 0; i < _levelHazards.squareHoles.length; i += 1) {
    const h = _levelHazards.squareHoles[i];
    if (Math.abs(x - h.x) < need && Math.abs(z - h.z) < need) return true;
  }
  return false;
}

/**
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @param {number} minX
 * @param {number} minZ
 * @param {number} maxX
 * @param {number} maxZ
 * @returns {boolean}
 */
function segmentIntersectsAabb(ax, az, bx, bz, minX, minZ, maxX, maxZ) {
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dz, dz];
  const q = [ax - minX, maxX - ax, az - minZ, maxZ - az];
  for (let i = 0; i < 4; i += 1) {
    if (Math.abs(p[i]) < 1e-8) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * @param {number} fx
 * @param {number} fz
 * @param {number} tx
 * @param {number} tz
 * @param {number} [extraMargin]
 * @returns {{ x: number, z: number } | null}
 */
export function findBlockingSquareHole(fx, fz, tx, tz, extraMargin = 0) {
  if (!_levelHazards?.squareHoles) return null;
  const need = squareHoleKeepOutRadius(extraMargin);
  for (let i = 0; i < _levelHazards.squareHoles.length; i += 1) {
    const h = _levelHazards.squareHoles[i];
    if (segmentIntersectsAabb(
      fx, fz, tx, tz,
      h.x - need, h.z - need, h.x + need, h.z + need,
    )) {
      return h;
    }
  }
  return null;
}

/**
 * True when an NPC is inside the near-edge band of the active level hazard model
 * (Backrooms corner voids, open-octagon rim, classic center hole). Used by rare
 * hop edge-saves so bots don't only juke on open floor.
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} [extraProximityM=3.2]
 * @returns {boolean}
 */
export function isNpcNearHazardEdge(px, pz, extraProximityM = 3.2) {
  const prox = Number.isFinite(extraProximityM) ? extraProximityM : 3.2;
  if (_levelHazards?.arenaHalf != null) {
    const { cheb } = nearestSquareHole(px, pz);
    const keepOut = squareHoleKeepOutRadius(0);
    if (cheb < keepOut + prox) return true;
    if (Math.max(Math.abs(px), Math.abs(pz)) > _levelHazards.arenaHalf - prox) return true;
    if (_levelHazards.circularKeepOuts?.length > 0) {
      for (let i = 0; i < _levelHazards.circularKeepOuts.length; i += 1) {
        const ko = _levelHazards.circularKeepOuts[i];
        if (Math.hypot(px - ko.x, pz - ko.z) < ko.radius + (ko.margin ?? 1.5) + prox * 0.75) {
          return true;
        }
      }
    }
    return false;
  }
  if (_octagonHazards) {
    if (octagonEdgeDistance(px, pz) > _octagonHazards.arenaHalf - prox) return true;
    if (_octagonHazards.circularKeepOuts?.length > 0) {
      for (let i = 0; i < _octagonHazards.circularKeepOuts.length; i += 1) {
        const ko = _octagonHazards.circularKeepOuts[i];
        if (Math.hypot(px - ko.x, pz - ko.z) < ko.radius + (ko.margin ?? 1.5) + prox * 0.75) {
          return true;
        }
      }
    }
    return false;
  }
  if (_roundArenaHazards) {
    if (Math.hypot(px, pz) > _roundArenaHazards.arenaHalf - prox) return true;
    const zones = _roundArenaHazards.circularKeepOuts;
    if (zones?.length > 0) {
      for (let i = 0; i < zones.length; i += 1) {
        const ko = zones[i];
        if (Math.hypot(px - ko.x, pz - ko.z) < ko.radius + (ko.margin ?? 1.5) + prox * 0.75) {
          return true;
        }
      }
    }
    return false;
  }
  if (_squareArenaHazards) {
    return Math.max(Math.abs(px), Math.abs(pz)) > _squareArenaHazards.arenaHalf - prox;
  }
  if (CONFIG.record.centerHole?.enabled !== false) {
    const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
    if (Math.hypot(px, pz) < holeLip + prox) return true;
  }
  return false;
}

/**
 * @param {number} px
 * @param {number} pz
 * @returns {{ cheb: number, hole: { x: number, z: number } }}
 */
function nearestSquareHole(px, pz) {
  let bestCheb = Infinity;
  let bestHole = _levelHazards.squareHoles[0];
  for (let i = 0; i < _levelHazards.squareHoles.length; i += 1) {
    const h = _levelHazards.squareHoles[i];
    const cheb = Math.max(Math.abs(px - h.x), Math.abs(pz - h.z));
    if (cheb < bestCheb) {
      bestCheb = cheb;
      bestHole = h;
    }
  }
  return { cheb: bestCheb, hole: bestHole };
}

/**
 * Gutter waypoint on the outer corner of a void's keep-out box toward the chase target.
 *
 * @param {{ x: number, z: number }} hole
 * @param {number} tx
 * @param {number} tz
 * @param {boolean} cautious
 * @returns {{ x: number, z: number }}
 */
function gutterWaypointAroundHole(hole, tx, tz, cautious) {
  const pad = _levelHazards.avoidMargin + (cautious ? 0.55 : 0.35);
  const offset = _levelHazards.half + pad;
  const sx = tx >= hole.x ? 1 : -1;
  const sz = tz >= hole.z ? 1 : -1;
  return { x: hole.x + sx * offset, z: hole.z + sz * offset };
}

/**
 * Routes a chase target around square voids — direct line only when it misses every hole.
 *
 * @param {number} fx
 * @param {number} fz
 * @param {number} tx
 * @param {number} tz
 * @param {boolean} cautious
 * @returns {{ x: number, z: number }}
 */
function routeBackroomsChaseTarget(fx, fz, tx, tz, cautious) {
  const routeMargin = cautious ? 0.22 : 0.06;
  const lip = squareHoleKeepOutRadius(0);

  // * Both ends in the outer gutter — go direct unless the segment crosses the void box.
  if (nearestSquareHole(tx, tz).cheb >= lip - 0.15
    && nearestSquareHole(fx, fz).cheb >= lip - 0.35
    && !findBlockingSquareHole(fx, fz, tx, tz, -0.05)) {
    return clampBackroomsAiTarget(tx, tz, cautious);
  }

  const hole = findBlockingSquareHole(fx, fz, tx, tz, routeMargin);
  if (!hole) {
    return clampBackroomsAiTarget(tx, tz, cautious);
  }

  // * Pick a visible corner around the blocking hole before falling back to a gutter
  // * waypoint — the old axis shortcut returned (tx, fz) when already outside X, which
  // * drove straight back into the pit and stalled Classic bots opposite a target.
  const corner = zoneHoleWaypoint(fx, fz, tx, tz, hole);
  if (corner) {
    return clampBackroomsAiTarget(corner.x, corner.z, cautious);
  }

  const wp = gutterWaypointAroundHole(hole, tx, tz, cautious);
  return clampBackroomsAiTarget(wp.x, wp.z, cautious);
}

// A stationary goal directly across a hole can project back onto the bot itself.
// Aim for a visible corner instead. Re-evaluate the second leg as we round it.
function zoneHoleWaypoint(px, pz, tx, tz, hole) {
  const offset = squareHoleKeepOutRadius(_levelHazards.influenceBand);
  let best = null;
  let cost = Infinity;
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sz = -1; sz <= 1; sz += 2) {
      const x = hole.x + sx * offset;
      const z = hole.z + sz * offset;
      const first = Math.hypot(x - px, z - pz);
      if (first < 1 || findBlockingSquareHole(px, pz, x, z)) continue;
      const distance = first + Math.hypot(tx - x, tz - z)
        + (findBlockingSquareHole(x, z, tx, tz) ? offset : 0);
      if (distance < cost) {
        best = { x, z };
        cost = distance;
      }
    }
  }
  return best;
}

/**
 * Pushes an XZ point outside registered circular keep-out zones (e.g. center furniture).
 *
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin]
 * @returns {{ x: number, z: number }}
 */
function pushPointOutOfCircularKeepOuts(x, z, extraMargin = 0) {
  const zones = (_levelHazards ?? _octagonHazards)?.circularKeepOuts;
  if (!zones?.length) return { x, z };
  let px = x;
  let pz = z;
  for (let i = 0; i < zones.length; i += 1) {
    const ko = zones[i];
    const dx = px - ko.x;
    const dz = pz - ko.z;
    const dist = Math.hypot(dx, dz);
    const minDist = ko.radius + (ko.margin ?? 1.5) + extraMargin;
    if (dist >= minDist) continue;
    if (dist > 1e-6) {
      const scale = minDist / dist;
      px = ko.x + dx * scale;
      pz = ko.z + dz * scale;
    } else {
      px = ko.x + minDist;
      pz = ko.z;
    }
  }
  return { x: px, z: pz };
}

// * Wall keep-outs (Storerooms furniture pile) steer tangentially from further out than the
// * radial band: a tangent curves the approach without braking it, so engaging early is
// * cheap. Radial-only repulsion cannot route around an obstacle at all — aimed at the
// * center it is exactly anti-parallel to the heading, so it yields zero lateral steer and
// * the bot just drives in, flips, and re-approaches (playtest 2026-08-14).
const WALL_TANGENT_REACH_MUL = 2.2; // × margin beyond the keep-out edge where the tangent engages
const WALL_TANGENT_GAIN = 2.1; // tangent weight at a fully head-on approach

/**
 * Blends repulsion away from circular keep-out zones into a planar heading.
 *
 * Zones flagged `wall` (un-climbable obstacles) also get a tangential term so the heading
 * curves *around* them. The tangent is weighted by how head-on the approach is, which is
 * exactly where the radial term degenerates, and it picks the side that stays closer to the
 * chase target so the bot takes the short way round.
 *
 * @param {number} px
 * @param {number} pz
 * @param {THREE.Vector3} dir
 * @param {number} [targetX] Chase target X, biasing which way to round a wall zone.
 * @param {number} [targetZ] Chase target Z.
 */
export function applyCircularKeepOutAvoidance(px, pz, dir, targetX, targetZ) {
  const zones = (_levelHazards ?? _octagonHazards)?.circularKeepOuts ?? _surfaceKeepOuts;
  if (!zones?.length) return;
  let rx = 0;
  let rz = 0;
  let tx = 0;
  let tz = 0;
  for (let i = 0; i < zones.length; i += 1) {
    const ko = zones[i];
    const dx = px - ko.x;
    const dz = pz - ko.z;
    const dist = Math.hypot(dx, dz);
    const edge = ko.radius + (ko.margin ?? 1.5);
    const band = ko.margin ?? 1.5;
    const len = dist || 1;
    const outX = dx / len;
    const outZ = dz / len;

    if (ko.wall) {
      const reach = edge + band * WALL_TANGENT_REACH_MUL;
      if (dist < reach) {
        // * headOn: 1 when driving straight at the center, 0 when already tangent or leaving.
        const headOn = clamp(-(dir.x * outX + dir.z * outZ), 0, 1);
        if (headOn > 0) {
          const esc = circularKeepOutTangentEscape(px, pz, ko, targetX, targetZ);
          const proximity = clamp((reach - dist) / (reach - ko.radius || 1), 0, 1);
          const w = headOn * proximity * WALL_TANGENT_GAIN;
          tx += esc.x * w;
          tz += esc.z * w;
        }
      }
    }

    if (dist >= edge + band) continue;
    const strength = clamp((edge + band - dist) / band, 0, 2.4);
    rx += outX * strength;
    rz += outZ * strength;
  }
  if (rx === 0 && rz === 0 && tx === 0 && tz === 0) return;
  dir.x += rx * 1.6 + tx;
  dir.z += rz * 1.6 + tz;
  if (dir.lengthSq() < 1e-6) dir.set(rx + tx, 0, rz + tz);
  dir.normalize();
}

/**
 * Nearest registered circular keep-out on the active square-void level (Storerooms center
 * furniture), by signed surface distance. `null` when the level has none. Used by the wedge
 * break-out so a bot sawing the furniture face circles the RIGHT obstacle. (AI-2)
 *
 * @param {number} px
 * @param {number} pz
 * @returns {{ x: number, z: number, radius: number, margin?: number } | null}
 */
function nearestLevelCircularKeepOut(px, pz) {
  const zones = _levelHazards?.circularKeepOuts;
  if (!zones?.length) return null;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < zones.length; i += 1) {
    const ko = zones[i];
    const d = Math.hypot(px - ko.x, pz - ko.z) - ko.radius;
    if (d < bestD) {
      bestD = d;
      best = ko;
    }
  }
  return best;
}

/**
 * Tangent escape heading (unit XZ) for a cart grinding a SOLID circular keep-out — 90° to the
 * outward radial so the bot circles the obstacle instead of sawing its near face. Of the two
 * tangents, picks the one pointing more toward the chase target (the shorter way round). (AI-2)
 *
 * @param {number} px Cart X.
 * @param {number} pz Cart Z.
 * @param {{ x: number, z: number }} zone Keep-out center.
 * @param {number} [targetX] Chase target X (biases which way to circle).
 * @param {number} [targetZ] Chase target Z.
 * @returns {{ x: number, z: number }}
 */
export function circularKeepOutTangentEscape(px, pz, zone, targetX, targetZ) {
  const dx = px - zone.x;
  const dz = pz - zone.z;
  const dist = Math.hypot(dx, dz) || 1;
  let tx = -dz / dist;
  let tz = dx / dist;
  if (typeof targetX === "number" && typeof targetZ === "number") {
    const toTx = targetX - px;
    const toTz = targetZ - pz;
    if (tx * toTx + tz * toTz < 0) {
      tx = -tx;
      tz = -tz;
    }
  }
  return { x: tx, z: tz };
}

const SQUARE_HOLE_TTE_WINDOW_S = 0.45;
const SQUARE_HOLE_PANIC_REVERSE_TTE_S = 0.32;

/**
 * Time-to-physical-lip panic for a Storerooms square void. 0 when not diving.
 * Exported for tests (STOREROOMS-NPC-SELFKO-2).
 *
 * @param {number} cheb Chebyshev distance from the hole center.
 * @param {number} towardHoleSpeed Speed toward the hole (m/s). ≤ 0.5 → 0.
 * @param {number} half Physical void half-extent (the floor lip).
 * @returns {number} 0..1.6
 */
export function computeSquareHoleTtePanic(cheb, towardHoleSpeed, half) {
  if (towardHoleSpeed <= 0.5) return 0;
  const gap = cheb - half;
  if (gap <= 0) return 1.6;
  const tte = gap / towardHoleSpeed;
  return clamp((SQUARE_HOLE_TTE_WINDOW_S - tte) / SQUARE_HOLE_TTE_WINDOW_S, 0, 1) * 1.6;
}

const SQUARE_HOLE_PATH_HORIZON_S = 0.5;
const SQUARE_HOLE_PATH_MARGIN_M = 0.6;

/**
 * True when the cart's current velocity carries it over a square void within the
 * panic horizon. A cart sliding along the lip or cutting past a corner misses the
 * void and must keep driving. Exported for tests (STOREROOMS-NPC-PATH-1).
 *
 * @param {number} relX Cart X minus hole center X.
 * @param {number} relZ Cart Z minus hole center Z.
 * @param {number} vx
 * @param {number} vz
 * @param {number} half Physical void half-extent.
 * @returns {boolean}
 */
export function squareHolePathCrosses(relX, relZ, vx, vz, half) {
  const reach = half + SQUARE_HOLE_PATH_MARGIN_M;
  let enter = 0;
  let exit = SQUARE_HOLE_PATH_HORIZON_S;
  for (const [pos, vel] of [[relX, vx], [relZ, vz]]) {
    if (Math.abs(vel) < 1e-6) {
      if (Math.abs(pos) > reach) return false;
      continue;
    }
    const a = (-reach - pos) / vel;
    const b = (reach - pos) / vel;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  return enter <= exit;
}

/**
 * True when a Storerooms NPC should panic-reverse off a square void. Position lip
 * check or short time-to-physical-lip while diving. Exported for tests.
 *
 * @param {{
 *   cheb: number,
 *   half: number,
 *   keepOut: number,
 *   speed: number,
 *   towardHole: number,
 *   insideZone: boolean,
 * }} opts
 * @returns {boolean}
 */
export function shouldNpcPanicReverseSquareHole(opts) {
  const speed = opts.speed;
  if (speed <= 1.0) return false;
  // * Inside the void keep-out: panic-reverse unless already actively escaping outward
  // * (prevents slamming an escaping forward cart backward into the hole).
  if (opts.insideZone) return opts.towardHole > -0.15;
  const diving = opts.towardHole > 0.45;
  if (!diving) return false;
  if (opts.cheb < opts.keepOut + 0.22) return true;
  const approachSpeed = speed * opts.towardHole;
  if (approachSpeed <= 0.5) return false;
  const gap = opts.cheb - opts.half;
  const tte = gap <= 0 ? 0 : gap / approachSpeed;
  return tte < SQUARE_HOLE_PANIC_REVERSE_TTE_S;
}

/**
 * Steers an NPC heading away from Storerooms square corner voids.
 * Static radial + Classic-style TTE panic to the physical lip (max, not sum).
 */
function applySquareHoleAvoidance(px, pz, lv, dir, targetX, targetZ) {
  const holes = _levelHazards.squareHoles;
  const half = _levelHazards.half;
  const edge = half + _levelHazards.avoidMargin;
  const band = _levelHazards.influenceBand;
  let rx = 0;
  let rz = 0;
  for (let i = 0; i < holes.length; i += 1) {
    const dx = px - holes[i].x;
    const dz = pz - holes[i].z;
    const cheb = Math.max(Math.abs(dx), Math.abs(dz));
    const len = Math.hypot(dx, dz) || 1;
    // * Radial from hole → cart (outward). Diving = velocity toward hole = −(lv · radial).
    const radialX = dx / len;
    const radialZ = dz / len;
    const towardHoleSpeed = -(lv.x * radialX + lv.z * radialZ);
    const panic = computeSquareHoleTtePanic(cheb, towardHoleSpeed, half);
    if (cheb >= edge + band && panic <= 0) continue;
    const strength = cheb < edge + band ? clamp((edge + band - cheb) / band, 0, 2.2) : 0;
    const movingTowardHole = towardHoleSpeed > 0.5;
    // * Gutter: tangent-first; light radial only when diving (avoids "scared of whole corner").
    // * Inside lip: stronger peel-off so unforced void dives drop.
    const inGutterBand = cheb >= edge;
    const radialScale = inGutterBand
      ? (movingTowardHole ? 0.15 : 0)
      : 0.60;
    // * STOREROOMS-NPC-SELFKO-2 L1: TTE panic maxes with the static radial (not sum).
    const radialMag = Math.max(radialScale > 0 ? strength * radialScale : 0, panic);
    if (radialMag > 0) {
      rx += radialX * radialMag;
      rz += radialZ * radialMag;
    }

    // * Near the lip, bias tangent toward the chase target.
    if (strength > 0.12 && targetX != null && targetZ != null) {
      const tanAX = -radialZ;
      const tanAZ = radialX;
      const tanBX = radialZ;
      const tanBZ = -radialX;
      const toTx = targetX - px;
      const toTz = targetZ - pz;
      const pickA = toTx * tanAX + toTz * tanAZ;
      const pickB = toTx * tanBX + toTz * tanBZ;
      const useTan = pickA >= pickB;
      const tanX = useTan ? tanAX : tanBX;
      const tanZ = useTan ? tanAZ : tanBZ;
      const tanGain = inGutterBand ? 1.4 : 1.1;
      rx += tanX * strength * tanGain;
      rz += tanZ * strength * tanGain;
    }
  }
  if (rx === 0 && rz === 0) return;
  const GAIN = 0.82;
  dir.x += rx * GAIN;
  dir.z += rz * GAIN;
  if (dir.lengthSq() < 1e-6) dir.set(rx, 0, rz);
  dir.normalize();
}

/**
 * Steers an NPC's heading away from the Classic Record center hole when the cart is
 * within the influence band of the physics lip. Radial outward push strength ramps
 * from 0 at the outer edge of the influence band to max at the hole lip.
 *
 * @param {number} px Cart world X.
 * @param {number} pz Cart world Z.
 * @param {THREE.Vector3} dir Normalized planar heading (modified in place).
 */
function applyClassicCenterHoleAvoidance(px, pz, lv, dir) {
  const innerR = CONFIG.record.innerRadius;
  const holeClearance = CONFIG.record.physics?.holeClearance ?? 0.45;
  const edge = innerR + holeClearance;
  const band = 4.5;
  const dist = Math.hypot(px, pz);

  // * Speed-aware panic (bot-suicide triage 2026-07-16): at maxSpeed 23.5 m/s a cart
  // * crosses the whole 4.5 m band in ~0.2 s — distance-based strength alone never
  // * turned fast carts in time (soak: ~half of 63 unforced falls/round were the hole).
  // * Engage by time-to-lip along the inward radial velocity, same shape as the
  // * outer-rim time-to-edge panic below.
  let panic = 0;
  if (dist > 1e-3) {
    const inwardSpeed = -(lv.x * (px / dist) + lv.z * (pz / dist));
    if (inwardSpeed > 0.5) {
      const tte = (dist - edge) / inwardSpeed;
      panic = clamp((0.9 - tte) / 0.9, 0, 1) * 1.6;
    }
  }

  if (dist >= edge + band && panic <= 0) return;

  const strength = Math.max(clamp((edge + band - dist) / band, 0, 1.6), panic);
  let rx, rz;
  if (dist > 1e-3) {
    rx = px / dist;
    rz = pz / dist;
  } else {
    rx = 1;
    rz = 0;
  }

  dir.x += rx * strength * 1.1;
  dir.z += rz * strength * 1.1;
  if (dir.lengthSq() < 1e-6) dir.set(rx, 0, rz);
  dir.normalize();
}

/**
 * * Classic disc outer rim — inward heading push. The rim had NO reactive avoidance
 * * (only the 0.84/0.95 target clamp), so momentum, drift impulses, and target jitter
 * * carried bots straight off (playtest 2026-07-15: "they don't stop at the edge").
 * * Time-to-edge gating keeps it out of the way of AI-4 edge-camper chases: a slow,
 * * controlled approach to a rim-side target feels nothing; a bot about to fly off does.
 *
 * @param {number} px
 * @param {number} pz
 * @param {{ x: number, z: number }} lv Planar linvel (module scratch).
 * @param {THREE.Vector3} dir Heading to adjust in place.
 */
function applyClassicOuterRimAvoidance(px, pz, lv, dir, radius = CONFIG.record.radius) {
  const dist = Math.hypot(px, pz);
  if (dist < 1e-3) return;
  const rx = px / dist;
  const rz = pz / dist;
  const gap = radius - dist;

  // * Thin static band so idle drift at the lip still gets a nudge…
  let strength = clamp((1.6 - gap) / 1.6, 0, 1);
  // * …and a speed-aware panic that engages by time-to-edge, not distance.
  const outwardSpeed = lv.x * rx + lv.z * rz;
  if (outwardSpeed > 0.5) {
    const tte = gap / outwardSpeed;
    strength = Math.max(strength, clamp((0.55 - tte) / 0.55, 0, 1) * 1.6);
  }
  if (strength <= 0) return;

  dir.x -= rx * strength * 1.1;
  dir.z -= rz * strength * 1.1;
  if (dir.lengthSq() < 1e-6) dir.set(-rx, 0, -rz);
  dir.normalize();
}

/**
 * * Routes a Classic-disc AI path around the center hole. Backrooms has had this since
 * * AI-2 (routeBackroomsChaseTarget); Classic relied on the reactive radial push alone,
 * * so any wander/chase target across the disc drew a chord straight over the hole —
 * * at 23.5 m/s the 4.5 m reactive band gave ~0.2 s of correction, i.e. none (soak
 * * 2026-07-16: 63 unforced NPC falls in 118 s, ~half down the hole). When the straight
 * * segment to the target passes inside the hole's safe circle, returns a tangent-side
 * * waypoint that clears it; null when the direct line is already safe.
 *
 * @param {number} fx Cart X.
 * @param {number} fz Cart Z.
 * @param {number} tx Target X.
 * @param {number} tz Target Z.
 * @returns {{ x: number, z: number } | null}
 */
function routeClassicHoleTarget(fx, fz, tx, tz) {
  const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
  const safeR = holeLip + 2.4;
  const dx = tx - fx;
  const dz = tz - fz;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return null;
  // * Closest approach of the segment to the origin (hole center).
  const t = clamp(-(fx * dx + fz * dz) / len2, 0, 1);
  if (t <= 0 || t >= 1) return null; // hole is behind or beyond the target — direct is fine
  const cx = fx + dx * t;
  const cz = fz + dz * t;
  const d = Math.hypot(cx, cz);
  if (d >= safeR) return null;
  // * Waypoint: push the closest-approach point out to a clearing circle. A segment
  // * through the exact center gets an arbitrary perpendicular side.
  let nx, nz;
  if (d > 1e-3) {
    nx = cx / d;
    nz = cz / d;
  } else {
    const invLen = 1 / Math.sqrt(len2);
    nx = -dz * invLen;
    nz = dx * invLen;
  }
  const wpR = safeR + 1.2;
  return { x: nx * wpR, z: nz * wpR };
}

/**
 * Pure octagon rim avoidance strength: static band + Classic-style time-to-edge panic.
 * Used by applyOctagonRimAvoidance and unit tests (AI-ARENA-SELFKO-1).
 *
 * @param {number} px Cart world X.
 * @param {number} pz Cart world Z.
 * @param {number} lvx Linear velocity X.
 * @param {number} lvz Linear velocity Z.
 * @param {number} apothem Octagon apothem (arenaHalf).
 * @param {number} [band=OCTAGON_RIM_BAND]
 * @returns {number} Strength ≥ 0 (0 outside the band).
 */
export function computeOctagonRimStrength(px, pz, lvx, lvz, apothem, band = OCTAGON_RIM_BAND) {
  const edgeDist = octagonEdgeDistance(px, pz);
  // * Static lip band (position-only). TTE is NOT gated on this band — Classic outer
  // * rim panics at 0.55 s (~13 m at maxSpeed). NPC-SELFKO-3 soak: Sundial 30 unforced
  // * NPC falls / 150 s because TTE only ran inside 5.25 m (0.22 s at 23.5 m/s).
  let strength = 0;
  if (edgeDist > apothem - band) {
    strength = clamp((edgeDist - (apothem - band)) / band, 0, 1.5);
  }
  const tte = octagonSecondsToEdge(px, pz, lvx, lvz, apothem);
  if (tte < 0.55) {
    strength = Math.max(strength, clamp((0.55 - tte) / 0.55, 0, 1) * 1.6);
  }
  return strength;
}

/**
 * * Steers an octagon-arena NPC's heading inward when it's within the rim influence band.
 * * Sundial Station's outer rim is the only kill edge, so — unlike a center hole — bots must
 * * be pushed toward center. Robust across all eight flats (pushes along −position).
 * * AI-ARENA-SELFKO-1: Classic-style TTE panic on top of the static band (max, not sum).
 *
 * @param {number} px Cart world X.
 * @param {number} pz Cart world Z.
 * @param {{ x: number, z: number }} lv Planar linear velocity.
 * @param {THREE.Vector3} dir Normalized planar heading (modified in place).
 */
function applyOctagonRimAvoidance(px, pz, lv, dir, inset = 0) {
  if (!_octagonHazards) return;
  const apothem = _octagonHazards.arenaHalf ?? CONFIG.record.radius;
  // * AI-3 band 5.25 + gain 1.26; SELFKO-1 adds speed-aware TTE via computeOctagonRimStrength.
  // * NPC-SELFKO-3: push along the true octagon-flat normal, not −position.
  const strength = computeOctagonRimStrength(px, pz, lv.x, lv.z, apothem - inset);
  if (strength <= 0) return;
  const axis = octagonOutwardAxis(px, pz);
  dir.x += -axis.x * strength * 1.26;
  dir.z += -axis.z * strength * 1.26;
  if (dir.lengthSq() < 1e-6) dir.set(-axis.x, 0, -axis.z);
  dir.normalize();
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

/**
 * Abort opportunistic nitro when the bot→runway segment exits the Backrooms/Storerooms
 * outer pit or slams into a solid circular keep-out (e.g. center furniture).
 *
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @param {number} [marginM=1.5]
 * @returns {boolean}
 */
export function boostSegmentExitsBackrooms(ax, az, bx, bz, marginM = 1.5) {
  // * The square-hole level uses the Chebyshev rim; a round cap publishes `isRoundArena` and
  // * the same test becomes a radius, so a boost still aborts before it carries a cart over the
  // * lip. Slickrock had neither, so nitro never aborted there at all.
  const rim = _levelHazards ?? _roundArenaHazards;
  if (rim?.arenaHalf == null) return false;
  const margin = Number.isFinite(marginM) ? marginM : 1.5;
  const safe = rim.arenaHalf - margin;
  const outside = _roundArenaHazards && rim === _roundArenaHazards
    ? (x, z) => Math.hypot(x, z) > safe
    : (x, z) => Math.max(Math.abs(x), Math.abs(z)) > safe;
  if (outside(ax, az)) return true;
  if (outside(bx, bz)) return true;
  const zones = rim.circularKeepOuts;
  if (zones?.length > 0) {
    const abX = bx - ax;
    const abZ = bz - az;
    const abLenSq = abX * abX + abZ * abZ;
    for (let i = 0; i < zones.length; i += 1) {
      const ko = zones[i];
      const clearR = ko.radius + (ko.margin ?? 1.5) * 0.5;
      let cx = ax;
      let cz = az;
      if (abLenSq > 1e-8) {
        const t = clamp(((ko.x - ax) * abX + (ko.z - az) * abZ) / abLenSq, 0, 1);
        cx = ax + t * abX;
        cz = az + t * abZ;
      }
      if (Math.hypot(cx - ko.x, cz - ko.z) < clearR) return true;
    }
  }
  return false;
}

const SQUARE_ARENA_RIM_BAND = 5.0;
const BOX_KEEPOUT_AVOID_BAND = 2.6;

/**
 * Pushes an XZ point out of every active solid box keep-out (2 passes settle corners).
 *
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin=0]
 * @param {number} [py=0]
 * @returns {{ x: number, z: number }}
 */
function pushPointOutOfBoxKeepOuts(x, z, extraMargin = 0, py = 0) {
  const boxes = _squareArenaHazards?.boxKeepOuts;
  if (!boxes?.length) return { x, z };
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < boxes.length; i += 1) {
      const ko = boxes[i];
      if (py > (ko.maxY ?? Infinity)) continue;
      const needX = ko.hx + (ko.margin ?? 1.2) + extraMargin;
      const needZ = ko.hz + (ko.margin ?? 1.2) + extraMargin;
      const dx = px - ko.x;
      const dz = pz - ko.z;
      const ax = Math.abs(dx);
      const az = Math.abs(dz);
      if (ax < needX && az < needZ) {
        const penX = needX - ax;
        const penZ = needZ - az;
        if (penX <= penZ) {
          px = ko.x + (dx >= 0 ? needX : -needX);
        } else {
          pz = ko.z + (dz >= 0 ? needZ : -needZ);
        }
      }
    }
  }
  return { x: px, z: pz };
}

/**
 * Tangent escape heading (unit XZ) around a solid AABB keep-out, choosing the side
 * pointing closer to the chase target.
 *
 * @param {number} px
 * @param {number} pz
 * @param {{ x: number, z: number, hx: number, hz: number }} box
 * @param {number} [targetX]
 * @param {number} [targetZ]
 * @returns {{ x: number, z: number }}
 */
export function boxKeepOutTangentEscape(px, pz, box, targetX, targetZ) {
  const cx = clamp(px, box.x - box.hx, box.x + box.hx);
  const cz = clamp(pz, box.z - box.hz, box.z + box.hz);
  let dx = px - cx;
  let dz = pz - cz;
  let dist = Math.hypot(dx, dz);
  if (dist < 1e-6) {
    const penX = box.hx - Math.abs(px - box.x);
    const penZ = box.hz - Math.abs(pz - box.z);
    if (penX <= penZ) {
      dx = px >= box.x ? 1 : -1;
      dz = 0;
    } else {
      dx = 0;
      dz = pz >= box.z ? 1 : -1;
    }
    dist = 1;
  }
  let tx = -dz / dist;
  let tz = dx / dist;
  if (typeof targetX === "number" && typeof targetZ === "number") {
    const toTx = targetX - px;
    const toTz = targetZ - pz;
    if (tx * toTx + tz * toTz < 0) {
      tx = -tx;
      tz = -tz;
    }
  }
  return { x: tx, z: tz };
}

/**
 * Steers an AI heading around solid box keep-outs (Night Shift plinths, props, spawn supports).
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} py
 * @param {THREE.Vector3} dir
 * @param {number} [targetX]
 * @param {number} [targetZ]
 */
export function applyBoxKeepOutAvoidance(px, pz, py, dir, targetX, targetZ) {
  const boxes = _squareArenaHazards?.boxKeepOuts;
  if (!boxes?.length) return;
  let rx = 0;
  let rz = 0;
  let tx = 0;
  let tz = 0;
  for (let i = 0; i < boxes.length; i += 1) {
    const ko = boxes[i];
    if (py > (ko.maxY ?? Infinity)) continue;
    const cx = clamp(px, ko.x - ko.hx, ko.x + ko.hx);
    const cz = clamp(pz, ko.z - ko.hz, ko.z + ko.hz);
    const dx = px - cx;
    const dz = pz - cz;
    const dist = Math.hypot(dx, dz);
    const margin = ko.margin ?? 1.2;
    const reach = margin + BOX_KEEPOUT_AVOID_BAND;
    if (dist >= reach) continue;

    let outX, outZ;
    if (dist > 1e-6) {
      outX = dx / dist;
      outZ = dz / dist;
    } else {
      const penX = ko.hx - Math.abs(px - ko.x);
      const penZ = ko.hz - Math.abs(pz - ko.z);
      outX = penX <= penZ ? (px >= ko.x ? 1 : -1) : 0;
      outZ = penX <= penZ ? 0 : (pz >= ko.z ? 1 : -1);
    }

    if (ko.wall) {
      const headOn = clamp(-(dir.x * outX + dir.z * outZ), 0, 1);
      if (headOn > 0) {
        const esc = boxKeepOutTangentEscape(px, pz, ko, targetX, targetZ);
        const proximity = clamp((reach - dist) / reach, 0, 1);
        const w = headOn * proximity * WALL_TANGENT_GAIN;
        tx += esc.x * w;
        tz += esc.z * w;
      }
    }

    const strength = clamp((reach - dist) / BOX_KEEPOUT_AVOID_BAND, 0, 2.2);
    rx += outX * strength;
    rz += outZ * strength;
  }
  if (rx === 0 && rz === 0 && tx === 0 && tz === 0) return;
  dir.x += rx * 1.5 + tx;
  dir.z += rz * 1.5 + tz;
  if (dir.lengthSq() < 1e-6) dir.set(rx + tx, 0, rz + tz);
  dir.normalize();
}

/**
 * Nearest active box keep-out by signed surface distance (for tangent-escape commit).
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} py
 * @returns {{ box: any, dist: number } | null}
 */
function nearestLevelBoxKeepOut(px, pz, py) {
  const boxes = _squareArenaHazards?.boxKeepOuts;
  if (!boxes?.length) return null;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < boxes.length; i += 1) {
    const ko = boxes[i];
    if (py > (ko.maxY ?? Infinity)) continue;
    const cx = clamp(px, ko.x - ko.hx, ko.x + ko.hx);
    const cz = clamp(pz, ko.z - ko.hz, ko.z + ko.hz);
    const d = Math.hypot(px - cx, pz - cz);
    if (d < bestD) {
      bestD = d;
      best = ko;
    }
  }
  return best ? { box: best, dist: bestD } : null;
}

/**
 * Returns the first active solid box keep-out whose inflated AABB intersects segment A→B,
 * or null if the path is clear.
 *
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @param {number} [py=0]
 * @param {number} [extraMargin=0.3]
 * @returns {any | null}
 */
function findBlockingBoxKeepOut(ax, az, bx, bz, py = 0, extraMargin = 0.3) {
  const boxes = _squareArenaHazards?.boxKeepOuts;
  if (!boxes?.length) return null;
  for (let i = 0; i < boxes.length; i += 1) {
    const ko = boxes[i];
    if (py > (ko.maxY ?? Infinity)) continue;
    const pad = extraMargin;
    if (segmentIntersectsAabb(
      ax, az, bx, bz,
      ko.x - ko.hx - pad, ko.z - ko.hz - pad,
      ko.x + ko.hx + pad, ko.z + ko.hz + pad,
    )) {
      return ko;
    }
  }
  return null;
}

/**
 * Picks the shortest clear corner waypoint around a blocking solid box (e.g. Night Shift's
 * 12×12 stage plinths) so ground bots route around stages proactively instead of hitting them.
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} tx
 * @param {number} tz
 * @param {number} [py=0]
 * @returns {{ x: number, z: number } | null}
 */
export function routeAroundBlockingBox(px, pz, tx, tz, py = 0) {
  const box = findBlockingBoxKeepOut(px, pz, tx, tz, py, 0.8);
  if (!box || !_squareArenaHazards) return null;
  const clearance = (box.margin ?? 1.5) + 1.6;
  const maxCoord = _squareArenaHazards.arenaHalf - 3.5;
  const offX = box.hx + clearance;
  const offZ = box.hz + clearance;
  let best = null;
  let bestCost = Infinity;
  let fallback = null;
  let fallbackCost = Infinity;
  const boxes = _squareArenaHazards.boxKeepOuts || [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = clamp(box.x + sx * offX, -maxCoord, maxCoord);
      const cz = clamp(box.z + sz * offZ, -maxCoord, maxCoord);
      const cost = Math.hypot(cx - px, cz - pz) + Math.hypot(tx - cx, tz - cz);
      if (cost < fallbackCost) {
        fallbackCost = cost;
        fallback = { x: cx, z: cz };
      }
      let blocked = false;
      for (let i = 0; i < boxes.length; i += 1) {
        const other = boxes[i];
        if (py > (other.maxY ?? Infinity)) continue;
        if (
          Math.abs(cx - other.x) < other.hx + 0.5
          && Math.abs(cz - other.z) < other.hz + 0.5
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      if (cost < bestCost) {
        bestCost = cost;
        best = { x: cx, z: cz };
      }
    }
  }
  return best ?? fallback;
}

/**
 * Exact seconds-to-edge along planar velocity on an axis-aligned square arena.
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} lvx
 * @param {number} lvz
 * @param {number} arenaHalf
 * @returns {number}
 */
export function squareArenaSecondsToEdge(px, pz, lvx, lvz, arenaHalf) {
  let minT = Infinity;
  if (lvx > 0.5) minT = Math.min(minT, (arenaHalf - px) / lvx);
  else if (lvx < -0.5) minT = Math.min(minT, (arenaHalf + px) / -lvx);
  if (lvz > 0.5) minT = Math.min(minT, (arenaHalf - pz) / lvz);
  else if (lvz < -0.5) minT = Math.min(minT, (arenaHalf + pz) / -lvz);
  return minT;
}

/**
 * Steers an open-square arena NPC inward when approaching any of the four exposed kill edges.
 *
 * @param {number} px
 * @param {number} pz
 * @param {{ x: number, z: number }} lv
 * @param {THREE.Vector3} dir
 */
function applySquareArenaRimAvoidance(px, pz, lv, dir, arenaHalf = _squareArenaHazards.arenaHalf) {
  const strength = computeBackroomsOuterRimStrength(
    px, pz, lv.x, lv.z, arenaHalf, SQUARE_ARENA_RIM_BAND,
  );
  if (strength <= 0) return;
  const axis = squareFloorOutwardAxis(px, pz);
  dir.x -= axis.x * strength * 1.35;
  dir.z -= axis.z * strength * 1.35;
  if (dir.lengthSq() < 1e-6) dir.set(-axis.x, 0, -axis.z);
  dir.normalize();
}

/** Extra braking room (m) per m/s of belt carrying a bot toward the drop. */
const BELT_EDGE_ROOM_S = 0.4;
/** Drive speed (m/s) used to work out how far upstream to aim. */
const BELT_AIM_SPEED = 14;

/**
 * A moving floor carries the cart while it drives. Aim upstream so the resulting path
 * still leads to the target. Exported for tests (CHECKOUT-BELT-AI-1).
 *
 * @param {{ x: number, z: number }} dir Unit heading toward the target; changed in place.
 * @param {{ x: number, z: number }} belt Floor velocity.
 */
export function aimAcrossBelt(dir, belt) {
  const along = belt.x * dir.x + belt.z * dir.z;
  // Only the sideways carry needs correcting.
  const sideX = belt.x - along * dir.x;
  const sideZ = belt.z - along * dir.z;
  const x = dir.x - sideX / BELT_AIM_SPEED;
  const z = dir.z - sideZ / BELT_AIM_SPEED;
  const len = Math.hypot(x, z) || 1;
  dir.x = x / len;
  dir.z = z / len;
}

/**
 * Deck half-size a bot should respect. A belt running outward shortens the room it has
 * to stop, because the floor keeps carrying the cart while it brakes.
 *
 * @param {number} px
 * @param {number} pz
 * @param {{ x: number, z: number } | null | undefined} belt
 * @param {number} arenaHalf
 * @returns {number}
 */
export function beltSafeArenaHalf(px, pz, belt, arenaHalf) {
  if (!belt) return arenaHalf;
  const outward = Math.abs(px) > Math.abs(pz) ? belt.x * Math.sign(px) : belt.z * Math.sign(pz);
  return outward > 0 ? arenaHalf - outward * BELT_EDGE_ROOM_S : arenaHalf;
}

/**
 * Abort opportunistic nitro when the bot→target runway leaves the safe square roof
 * or slams into a solid box obstacle (plinth / prop / spawn support).
 *
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @param {number} [py=0]
 * @param {number} [marginM=1.5]
 * @returns {boolean}
 */
export function boostSegmentExitsSquareArena(ax, az, bx, bz, py = 0, marginM = 1.5) {
  if (!_squareArenaHazards) return false;
  const margin = Number.isFinite(marginM) ? marginM : 1.5;
  const safe = _squareArenaHazards.arenaHalf - margin;
  if (Math.max(Math.abs(ax), Math.abs(az)) > safe) return true;
  if (Math.max(Math.abs(bx), Math.abs(bz)) > safe) return true;
  return Boolean(findBlockingBoxKeepOut(ax, az, bx, bz, py, 0.35));
}

/** Night Shift's deck, where a chase covers far more ground than on the other arenas. */
function isWideOpenRoof() {
  return (_squareArenaHazards?.arenaHalf ?? 0) > 30;
}

/**
 * True above a raised stage or its ramp. A cart that is only flying past at that height
 * comes back down on its own, so chasing it means staying on the deck.
 *
 * @param {number} x
 * @param {number} z
 * @returns {boolean}
 */
export function isOverRaisedStage(x, z) {
  const reach = 2;
  for (const box of _squareArenaHazards?.boxKeepOuts ?? []) {
    if (box.isHighRoof && Math.abs(x - box.x) <= box.hx + reach && Math.abs(z - box.z) <= box.hz + reach) return true;
  }
  for (const ramp of _squareArenaHazards?.stageRamps ?? []) {
    if (Math.abs(x - ramp.x) <= ramp.halfWidth + reach
      && z >= Math.min(ramp.toeZ, ramp.crestZ) && z <= Math.max(ramp.toeZ, ramp.crestZ)) return true;
  }
  return false;
}

const LAUNCHER_DETOUR_CLEARANCE_M = 2.6;
const LAUNCHER_DETOUR_RANGE_M = 24;

/**
 * Waypoint beside an AC launcher that sits on the way to a ground-level target. Crossing
 * a grille costs about two seconds in the air, or drops the bot on a stage, so it only
 * makes sense as a deliberate climb. Exported for tests (NIGHT-SHIFT-CHASE-1).
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} tx
 * @param {number} tz
 * @returns {{ x: number, z: number } | null}
 */
export function routeAroundAcLauncher(px, pz, tx, tz) {
  const launchers = _levelAcLaunchers;
  if (!launchers?.length) return null;
  const dx = tx - px;
  const dz = tz - pz;
  const length = Math.hypot(dx, dz);
  if (length < 1e-3) return null;
  const ux = dx / length;
  const uz = dz / length;
  for (const launcher of launchers) {
    const half = (launcher.halfWidth ?? 2.1) + LAUNCHER_DETOUR_CLEARANCE_M;
    const relX = launcher.x - px;
    const relZ = launcher.z - pz;
    // A target standing on the grille is worth the ride.
    const onto = launcher.halfWidth ?? 2.1;
    if (Math.abs(tx - launcher.x) < onto && Math.abs(tz - launcher.z) < onto) continue;
    const ahead = relX * ux + relZ * uz;
    if (ahead <= 0 || ahead > LAUNCHER_DETOUR_RANGE_M || ahead > length) continue;
    const side = relX * -uz + relZ * ux; // + = grille is on the (-uz, ux) side of the path
    const reach = half * (Math.abs(ux) + Math.abs(uz));
    if (Math.abs(side) >= reach) continue;
    const away = side > 0 ? -1 : 1;
    return { x: launcher.x - uz * away * reach, z: launcher.z + ux * away * reach };
  }
  return null;
}

/**
 * Finds the route AC launcher whose target roof matches an elevated chase target.
 *
 * @param {number} targetX
 * @param {number} targetZ
 * @returns {any | null}
 */
export function findRouteAcLauncherForTarget(targetX, targetZ) {
  const launchers = _levelAcLaunchers;
  if (!launchers?.length) return null;
  let best = null;
  let bestD2 = Infinity;
  for (let i = 0; i < launchers.length; i += 1) {
    const l = launchers[i];
    if (l.kind !== "route" || !Number.isFinite(l.targetX) || !Number.isFinite(l.targetZ)) continue;
    const dx = targetX - l.targetX;
    const dz = targetZ - l.targetZ;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = l;
    }
  }
  return best;
}

/**
 * Chooses the best ground-to-stage elevation waypoint for a Night Shift bot chasing an
 * elevated target: either the matching stage ramp (climbing straight if already on it,
 * or entering via its closer toe/midfield side-entry apron) or the matching route AC
 * launcher, whichever is closer from `(fromX, fromZ)`.
 *
 * @param {number} fromX
 * @param {number} fromZ
 * @param {number} targetX
 * @param {number} targetZ
 * @returns {{ x: number, z: number, kind: "ramp" | "launcher" } | null}
 */
export function findElevationWaypointForTarget(fromX, fromZ, targetX, targetZ) {
  const launcher = findRouteAcLauncherForTarget(targetX, targetZ);
  /** @type {{ x: number, z: number, kind: "ramp" | "launcher" } | null} */
  let best = launcher
    ? { x: launcher.x, z: launcher.z, kind: "launcher" }
    : null;
  let bestD2 = best
    ? (best.x - fromX) ** 2 + (best.z - fromZ) ** 2
    : Infinity;

  const ramps = _squareArenaHazards?.stageRamps;
  if (ramps?.length) {
    let ramp = null;
    let bestRampDx = Infinity;
    for (let i = 0; i < ramps.length; i += 1) {
      const dx = Math.abs(targetX - ramps[i].x);
      if (dx < bestRampDx) {
        bestRampDx = dx;
        ramp = ramps[i];
      }
    }
    if (ramp) {
      const run = ramp.crestZ - ramp.toeZ;
      const uphill = Math.sign(run) || 1;
      const progress = (fromZ - ramp.toeZ) / run;
      const onRampLane = Math.abs(fromX - ramp.x) <= ramp.halfWidth + 0.6
        && progress >= -0.05 && progress <= 1.05;
      if (onRampLane) {
        return { x: ramp.x, z: ramp.crestZ + uphill * 2.5, kind: "ramp" };
      }

      const toeX = ramp.x;
      const toeZ = ramp.toeZ - uphill * 3.0;
      const toeD2 = (toeX - fromX) ** 2 + (toeZ - fromZ) ** 2;
      if (toeD2 < bestD2) {
        bestD2 = toeD2;
        best = { x: toeX, z: toeZ, kind: "ramp" };
      }

      if (ramp.sideEntry) {
        const inward = -uphill;
        const segments = Math.max(1, ramp.heights.length - 1);
        const sideMidZ = ramp.toeZ + run * (ramp.sideEntry.endSegment * 0.5) / segments;
        const sideX = ramp.x + inward * (ramp.halfWidth + ramp.sideEntry.width * 0.65);
        const sideD2 = (sideX - fromX) ** 2 + (sideZDiff(sideMidZ, fromZ)) ** 2;
        if (sideD2 < bestD2) {
          bestD2 = sideD2;
          best = { x: sideX, z: sideMidZ, kind: "ramp" };
        }
      }
    }
  }
  return best;
}

/** @param {number} a @param {number} b */
function sideZDiff(a, b) {
  return a - b;
}

/**
 * Clamps a target point into the safe open-square roof and out of solid box keep-outs.
 *
 * @param {number} x
 * @param {number} z
 * @param {boolean} cautious
 * @param {{ reachOuter?: boolean, allowHighRoof?: boolean, py?: number }} [opts]
 * @returns {{ x: number, z: number }}
 */
export function clampSquareArenaAiTarget(x, z, cautious, opts = {}) {
  const arenaHalf = _squareArenaHazards.arenaHalf;
  const margin = cautious ? 6.5 : (opts.reachOuter ? 2.5 : 5.0);
  const maxCoord = arenaHalf - margin;
  const outX = clamp(x, -maxCoord, maxCoord);
  const outZ = clamp(z, -maxCoord, maxCoord);
  if (opts.allowHighRoof) return { x: outX, z: outZ };
  const kept = pushPointOutOfBoxKeepOuts(outX, outZ, cautious ? 0.8 : 0.3, opts.py ?? 0);
  return {
    x: clamp(kept.x, -maxCoord, maxCoord),
    z: clamp(kept.z, -maxCoord, maxCoord),
  };
}

/**
 * Abort opportunistic nitro when the bot→target segment leaves the safe octagon deck.
 * No-ops (false) when not on an octagon arena — never mis-fire on Classic/Storerooms.
 * Safe zone is convex (regular octagon), so endpoint checks are exact for the segment.
 *
 * @param {number} ax Bot X.
 * @param {number} az Bot Z.
 * @param {number} bx Target X.
 * @param {number} bz Target Z.
 * @param {number} [marginM=1.25] Inset from apothem (meters).
 * @returns {boolean}
 */
export function boostSegmentExitsOctagon(ax, az, bx, bz, marginM = 1.25) {
  if (!_octagonHazards) return false;
  const apothem = _octagonHazards.arenaHalf ?? CONFIG.record.radius;
  const margin = Number.isFinite(marginM) ? marginM : 1.25;
  const safe = apothem - margin;
  if (octagonEdgeDistance(ax, az) > safe) return true;
  if (octagonEdgeDistance(bx, bz) > safe) return true;
  return false;
}

/**
 * Classic Record is a circular floor, not an octagon. Keep its boost runway check
 * separate so callers do not accidentally treat the missing octagon hazards as safe.
 * @param {number} ax Bot X.
 * @param {number} az Bot Z.
 * @param {number} bx Runway-end X.
 * @param {number} bz Runway-end Z.
 * @param {number} [marginM=1.25] Inset from the outer death rim (meters).
 * @returns {boolean}
 */
export function boostSegmentExitsClassicDisc(ax, az, bx, bz, marginM = 1.25) {
  if (_levelHazards || _octagonHazards || _squareArenaHazards || _roundArenaHazards || CONFIG.record.centerHole?.enabled === false) {
    return false;
  }
  const margin = Number.isFinite(marginM) ? marginM : 1.25;
  const safeRadius = CONFIG.record.radius - margin;
  return Math.hypot(ax, az) > safeRadius || Math.hypot(bx, bz) > safeRadius;
}

/**
 * Sundial "near the kill rim" band, meters in from the octagon apothem. One
 * constant for BOTH the steering push (applyOctagonRimAvoidance) and the
 * inward escape-commit trigger — these drifted apart during AI-3 (5.25 vs 5.0)
 * and describe the same conceptual band.
 */
const OCTAGON_RIM_BAND = 5.25;

/**
 * * True during the first 8s of a round or while any human is still on a spawn booth.
 */
function isAiCautiousPhase(allCarts, netSlots) {
  const round = GameState.getRoundState();
  if (round.phase !== "running" || !round.startedAtMs) return true;
  // * startedAtMs lives in the getRoundClockNowMs() domain (timeOrigin +
  // * performance.now()); the physics-step `now` handed to getAiAxis is bare
  // * performance.now(). Subtracting the two gave ≈ -timeOrigin (~-1.75e12),
  // * which is always < AI_CAUTIOUS_MS, so bots were pinned in cautious phase for
  // * the ENTIRE match — the reachOuter/booth tuning past the first 8s never ran.
  // * Read the round clock in its own domain instead.
  if (getRoundClockNowMs() - round.startedAtMs < AI_CAUTIOUS_MS) return true;

  for (let i = 0; i < (netSlots?.length ?? 0); i += 1) {
    const s = netSlots[i];
    if (!s || s.kind !== "human" || !s.connId) continue;
    const cart = allCarts?.[i];
    if (!cart?.body) continue;
    const pos = cart.body.translation();
    // * "On a spawn booth" = elevated AND out at booth radius (uses isOnSpawnBooth so
    // * Night Shift's 3.4m high roofs inside the spawn ring don't trigger global caution).
    if (isOnSpawnBooth(pos)) return true;
  }
  return false;
}

const BACKROOMS_OUTER_RIM_BAND = 2.4;
const BACKROOMS_OUTER_RIM_TTE_S = 0.55;

/**
 * Unit XZ pointing at the nearest square-floor edge (the outward death axis).
 *
 * @param {number} px
 * @param {number} pz
 * @returns {{ x: number, z: number }}
 */
function squareFloorOutwardAxis(px, pz) {
  const ax = Math.abs(px);
  const az = Math.abs(pz);
  if (ax > az) return { x: px >= 0 ? 1 : -1, z: 0 };
  if (az > ax) return { x: 0, z: pz >= 0 ? 1 : -1 };
  const s = Math.SQRT1_2;
  return { x: (px >= 0 ? s : -s), z: (pz >= 0 ? s : -s) };
}

/**
 * Storerooms outer-pit avoidance strength: thin static band + Classic-style TTE panic.
 * Exported for tests (STOREROOMS-NPC-SELFKO-2 L2).
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} lvx
 * @param {number} lvz
 * @param {number} arenaHalf
 * @param {number} [band=BACKROOMS_OUTER_RIM_BAND]
 * @returns {number}
 */
export function computeBackroomsOuterRimStrength(
  px, pz, lvx, lvz, arenaHalf, band = BACKROOMS_OUTER_RIM_BAND,
) {
  const cheb = Math.max(Math.abs(px), Math.abs(pz));
  const gap = arenaHalf - cheb;
  let strength = gap < band ? clamp((band - gap) / band, 0, 1) : 0;
  const axis = squareFloorOutwardAxis(px, pz);
  const outwardSpeed = lvx * axis.x + lvz * axis.z;
  if (outwardSpeed > 0.5) {
    const tte = gap / outwardSpeed;
    strength = Math.max(
      strength,
      clamp((BACKROOMS_OUTER_RIM_TTE_S - tte) / BACKROOMS_OUTER_RIM_TTE_S, 0, 1) * 1.6,
    );
  }
  return strength;
}

/**
 * Steers a Storerooms NPC heading inward when it is about to leave the square floor.
 *
 * @param {number} px
 * @param {number} pz
 * @param {{ x: number, z: number }} lv
 * @param {THREE.Vector3} dir
 */
function applyBackroomsOuterRimAvoidance(px, pz, lv, dir) {
  const arenaHalf = _levelHazards.arenaHalf ?? 34;
  const strength = computeBackroomsOuterRimStrength(px, pz, lv.x, lv.z, arenaHalf);
  if (strength <= 0) return;
  const axis = squareFloorOutwardAxis(px, pz);
  dir.x -= axis.x * strength * 1.1;
  dir.z -= axis.z * strength * 1.1;
  if (dir.lengthSq() < 1e-6) dir.set(-axis.x, 0, -axis.z);
  dir.normalize();
}

/**
 * * Clamps a patrol / chase target for Backrooms — square arena bounds + void keep-out only.
 * Does not use the Classic vinyl annulus (that capped outer reach at ~23 m).
 */
export function clampBackroomsAiTarget(x, z, cautious, opts = {}) {
  const arenaHalf = _levelHazards.arenaHalf ?? 34;
  // * STOREROOMS-NPC-SELFKO-2 L2: non-cautious inset past the 1.25 m outward
  // * chamfer + cart nose so chase targets cannot sit on the dump ramp.
  const edgeInset = cautious ? 3.2 : 2.8;
  const maxCoord = arenaHalf - edgeInset;
  let outX = clamp(x, -maxCoord, maxCoord);
  let outZ = clamp(z, -maxCoord, maxCoord);
  // * STOREROOMS-NPC-SELFKO-2 L1: never a negative extra — that placed chase /
  // * gutter targets inside the suction band.
  const holeExtra = opts.cornerPatrol
    ? (cautious ? 0.1 : 0.05)
    : (cautious ? 0.3 : 0.15);
  const pushed = pushPointOutOfSquareHoles(outX, outZ, holeExtra);
  outX = pushed.x;
  outZ = pushed.z;
  const kept = pushPointOutOfCircularKeepOuts(outX, outZ, cautious ? 0.8 : 0.3);
  return { x: kept.x, z: kept.z };
}

/**
 * * Patrol target in the outer corner gutter between each void and the arena perimeter.
 *
 * @param {boolean} cautious
 * @param {number} [slotIndex]
 */
function pickBackroomsCornerPatrolTarget(cautious, slotIndex = 0) {
  const arenaHalf = _levelHazards.arenaHalf ?? 34;
  const holeCenter = _levelHazards.holeCenter ?? 18;
  const holeOuter = holeCenter + _levelHazards.half;
  const gutterMin = holeOuter + (cautious ? 0.55 : 0.1);
  const gutterMax = arenaHalf - (cautious ? 3.2 : 2.6);
  const corners = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
  ];
  const corner = corners[(slotIndex + Math.floor(Math.random() * 2)) % corners.length];
  const [sx, sz] = corner;
  const patrolOpts = { cornerPatrol: true };

  const roll = Math.random();
  if (roll < 0.5) {
    // * Deep corner pocket — sqrt bias pushes picks toward the outer hide spots.
    const c = gutterMin + Math.sqrt(Math.random()) * Math.max(0.8, gutterMax - gutterMin);
    const j = (Math.random() - 0.5) * 0.8;
    return clampBackroomsAiTarget(sx * c + j, sz * c + j, cautious, patrolOpts);
  }
  const outer = gutterMax - Math.random() * 0.6;
  const lane = gutterMin + Math.random() * Math.max(0.8, gutterMax - gutterMin);
  if (roll < 0.71) {
    // * Gutter lane along outer wall.
    return clampBackroomsAiTarget(sx * outer, sz * lane, cautious, patrolOpts);
  }
  return clampBackroomsAiTarget(sx * lane, sz * outer, cautious, patrolOpts);
}

/**
 * * Random wander anywhere on the Backrooms square floor (not the Classic annulus).
 */
function pickBackroomsWanderTarget(cautious) {
  const arenaHalf = _levelHazards.arenaHalf ?? 34;
  const inset = cautious ? 6.0 : 3.0;
  const span = Math.max(1, (arenaHalf - inset) * 2);
  const outX = -arenaHalf + inset + Math.random() * span;
  const outZ = -arenaHalf + inset + Math.random() * span;
  return clampBackroomsAiTarget(outX, outZ, cautious);
}

/**
 * * Regular-octagon edge metric (flats normal to the k·45° directions, matching the
 * * Sundial Station deck): a point is on the deck iff this distance ≤ the apothem.
 */
function octagonEdgeDistance(x, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  return Math.max(ax, az, (ax + az) * Math.SQRT1_2);
}

/**
 * Unit XZ pointing at the nearest octagon death flat (the outward death axis).
 * Exported for tests (NPC-SELFKO-3).
 *
 * @param {number} px
 * @param {number} pz
 * @returns {{ x: number, z: number }}
 */
export function octagonOutwardAxis(px, pz) {
  const ax = Math.abs(px);
  const az = Math.abs(pz);
  const diag = (ax + az) * Math.SQRT1_2;
  if (diag >= ax && diag >= az) {
    const s = Math.SQRT1_2;
    return { x: px >= 0 ? s : -s, z: pz >= 0 ? s : -s };
  }
  if (ax >= az) return { x: px >= 0 ? 1 : -1, z: 0 };
  return { x: 0, z: pz >= 0 ? 1 : -1 };
}

/**
 * Seconds to the octagon lip along the current outward-flat velocity.
 * Infinity when not diving at the rim. Exported for tests (NPC-SELFKO-3).
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} lvx
 * @param {number} lvz
 * @param {number} apothem
 * @returns {number}
 */
export function octagonSecondsToEdge(px, pz, lvx, lvz, apothem) {
  const axis = octagonOutwardAxis(px, pz);
  const outwardSpeed = lvx * axis.x + lvz * axis.z;
  if (outwardSpeed <= 0.5) return Infinity;
  const gap = apothem - octagonEdgeDistance(px, pz);
  if (gap <= 0) return 0;
  return gap / outwardSpeed;
}

/**
 * * Open-octagon arenas: clamp a target inside the deck apothem (every edge is a kill
 * * zone, so the inset is wider than Backrooms' walled clamp) + circular keep-outs.
 */
function clampOctagonAiTarget(x, z, cautious, opts = {}) {
  const apothem = _octagonHazards.arenaHalf ?? CONFIG.record.radius;
  const edgeInset = cautious ? 4.5 : 2.5;
  const maxCoord = Math.max(1, apothem - edgeInset);
  let outX = clamp(x, -maxCoord, maxCoord);
  let outZ = clamp(z, -maxCoord, maxCoord);
  const diag = (Math.abs(outX) + Math.abs(outZ)) * Math.SQRT1_2;
  if (diag > maxCoord) {
    const s = maxCoord / diag;
    outX *= s;
    outZ *= s;
  }
  // * allowPodium: keep a chase target on the high ground so bots can contest a camper
  // * instead of being pushed off the podium keep-out.
  if (opts.allowPodium) return { x: outX, z: outZ };
  const kept = pushPointOutOfCircularKeepOuts(outX, outZ, cautious ? 0.8 : 0.3);
  return { x: kept.x, z: kept.z };
}

/**
 * * Clamps a target point into a safe annulus — tighter band during cautious phase.
 */
function clampAiTargetAwayFromHazards(x, z, cautious, opts = {}) {
  if (_octagonHazards) {
    return clampOctagonAiTarget(x, z, cautious);
  }
  if (_squareArenaHazards) {
    return clampSquareArenaAiTarget(x, z, cautious, opts);
  }
  if (_levelHazards?.arenaHalf != null) {
    return clampBackroomsAiTarget(x, z, cautious);
  }

  if (_roundArenaHazards) {
    const margin = cautious ? 5 : opts.reachOuter ? 2 : 4;
    const limit = _roundArenaHazards.arenaHalf - margin;
    const scale = limit / Math.max(limit, Math.hypot(x, z));
    return { x: x * scale, z: z * scale };
  }

  // * Flat square arenas (e.g. Test Arena): clamp to safe inner square bounds.
  if (CONFIG.record.centerHole?.enabled === false) {
    const maxCoord = cautious ? 20 : 24;
    return { x: clamp(x, -maxCoord, maxCoord), z: clamp(z, -maxCoord, maxCoord) };
  }

  const dist = Math.hypot(x, z);
  let angle = dist > 1e-3 ? Math.atan2(z, x) : Math.random() * Math.PI * 2;
  const innerLimit = cautious
    ? CONFIG.record.innerRadius * 2.2
    : CONFIG.record.innerRadius * 1.8;
  // * reachOuter (human chase) lets bots follow edge-campers closer to the rim; patrol and
  // * wander keep the tighter default so idle bots don't drift into the outer kill band.
  // * AI-3: Cart Rave edge caution — pulled the idle/patrol caps in (0.72→0.68, 0.88→0.84) so
  // * non-chasing bots keep more margin from the outer rim.
  // * AI-4: edge-camp punish — nudged the chase reachOuter caps out (0.78→0.82, 0.92→0.95) so a
  // * bot chasing a rim-camper follows it closer to the edge before the annulus cap stops it.
  const outerLimit = cautious
    ? CONFIG.record.radius * (opts.reachOuter ? getReachOuter(0.82, getActiveAiDifficulty()) : 0.68)
    : CONFIG.record.radius * (opts.reachOuter ? getReachOuter(0.95, getActiveAiDifficulty()) : 0.84);
  const r = clamp(dist, innerLimit, outerLimit);
  let outX = Math.cos(angle) * r;
  let outZ = Math.sin(angle) * r;
  // * Square-void levels (Backrooms): also keep the target clear of the corner holes.
  if (_levelHazards) {
    const pushed = pushPointOutOfSquareHoles(outX, outZ, cautious ? 1.0 : 0.4);
    outX = pushed.x;
    outZ = pushed.z;
    const kept = pushPointOutOfCircularKeepOuts(outX, outZ, cautious ? 0.8 : 0.3);
    outX = kept.x;
    outZ = kept.z;
  }
  return { x: outX, z: outZ };
}

/**
 * Hard-only: 0..1 how close a point is to a death edge (higher = nearer hazard).
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
function hardEdgeVictimBias(x, z) {
  if (_levelHazards?.arenaHalf != null) {
    const { cheb } = nearestSquareHole(x, z);
    const keepOut = squareHoleKeepOutRadius(0);
    const band = 4.0;
    if (cheb < keepOut + band) return clamp(1 - (cheb - keepOut) / band, 0, 1);
    return 0;
  }
  if (_octagonHazards) {
    const edgeDist = octagonEdgeDistance(x, z);
    const half = _octagonHazards.arenaHalf;
    const fromRim = half - edgeDist;
    if (fromRim < 4.0) return clamp(1 - fromRim / 4.0, 0, 1);
    return 0;
  }
  if (_squareArenaHazards) {
    const cheb = Math.max(Math.abs(x), Math.abs(z));
    const fromRim = _squareArenaHazards.arenaHalf - cheb;
    if (fromRim < 4.5) return clamp(1 - fromRim / 4.5, 0, 1);
    return 0;
  }
  if (CONFIG.record.centerHole?.enabled !== false) {
    const dist = Math.hypot(x, z);
    const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
    const outer = CONFIG.record.radius;
    let bias = 0;
    if (dist < holeLip + 4) bias = Math.max(bias, clamp(1 - (dist - holeLip) / 4, 0, 1));
    if (dist > outer - 4) bias = Math.max(bias, clamp(1 - (outer - dist) / 4, 0, 1));
    return bias;
  }
  return 0;
}

/**
 * AI-DAY-1: read-only edge/void proximity of a point (0..1). Used by chase-weight + solo finisher boost.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function getEdgeVictimBias(x, z) {
  return hardEdgeVictimBias(x, z);
}

/**
 * True when a cart pose is on a spawn booth deck (height AND spawn-ring XZ).
 * Height alone is not enough: Night Shift high roofs sit above platformY - 0.5.
 *
 * @param {{ x?: number, y?: number, z?: number } | null | undefined} pos
 * @returns {boolean}
 */
export function isOnSpawnBooth(pos) {
  if (!pos || pos.y <= CONFIG.booth.platformY - 0.5) return false;
  const dist = Math.hypot(pos.x, pos.z);
  const boothInnerR =
    CONFIG.cart.spawnRingRadius - CONFIG.booth.platformDepth / 2 - 0.5;
  return dist >= boothInnerR;
}

export function findNearestHumanTarget(fromPos, allCarts, netSlots, slotIndex = 0) {
  let nearestPos = null;
  let humanSlot = -1;
  let nearestWeightedD2 = Infinity;
  let nearestVel = null;
  // * AI-DAY-1: difficulty-scaled intercept; planar lead clamped so proximity gates still fire.
  const leadTimeS = getAiLeadTimeS(getActiveAiDifficulty());
  const fallYThreshold = CONFIG.fall.yThreshold;

  // * Rubberbanding: fetch current round scores to prioritize match leader
  const roundState = GameState.getRoundState();
  const roundScores = roundState.scores || {};
  let topScore = -Infinity;
  let minScore = Infinity;
  let activeHumans = 0;

  for (let i = 0; i < (netSlots?.length ?? 0); i += 1) {
    const s = netSlots?.[i];
    if (s?.kind === "human" && s.connId) {
      activeHumans += 1;
      const sc = Number(roundScores[i] || 0);
      topScore = Math.max(topScore, sc);
      minScore = Math.min(minScore, sc);
    }
  }

  for (let i = 0; i < (allCarts?.length ?? 0); i += 1) {
    const s = netSlots?.[i];
    if (!s || s.kind !== "human" || !s.connId) continue;
    const cart = allCarts[i];
    if (!cart?.body || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) continue;
    const hp = cart.body.translation();
    if (hp.y < fallYThreshold) continue;
    if (isOnSpawnBooth(hp)) continue;
    const dx = hp.x - fromPos.x;
    const dz = hp.z - fromPos.z;
    let d2 = dx * dx + dz * dz;

    // * Multi-human score rubberband: prioritize leader; ease off trailing humans.
    const sc = Number(roundScores[i] || 0);
    if (activeHumans > 1 && topScore > 0) {
      if (sc === topScore) {
        d2 *= 0.65; // Appears 35% closer → higher chase priority against leader
      } else if (sc === minScore && sc < topScore) {
        d2 *= 1.30; // Appears 30% farther → lower priority against trailing player
      }
    }

    // * Hard-only: prefer victims near an edge / void (appear closer → higher chase priority).
    if (isHardTactics(getActiveAiDifficulty())) {
      const edgeBias = hardEdgeVictimBias(hp.x, hp.z);
      if (edgeBias > 0) d2 *= 1 - Math.min(0.35, edgeBias);
    }

    if (d2 < nearestWeightedD2) {
      nearestWeightedD2 = d2;
      nearestPos = hp;
      humanSlot = i;
      nearestVel = cart.body.linvel();
    }
  }
  if (!nearestPos) return null;

  const jitter = _levelHazards?.arenaHalf != null ? 0.5 : 1.8;
  const rawLeadX = nearestVel ? nearestVel.x * leadTimeS : 0;
  const rawLeadZ = nearestVel ? nearestVel.z * leadTimeS : 0;
  // The short lead suits a close fight. Across Night Shift it left bots trailing the
  // player, so Medium and Hard aim further ahead the longer the chase (NIGHT-SHIFT-CHASE-1).
  const reach = isWideOpenRoof() && getActiveAiDifficulty() !== "easy"
    ? clamp(Math.hypot(nearestPos.x - fromPos.x, nearestPos.z - fromPos.z) / 24 / leadTimeS, 1, 2.2) : 1;
  const lead = clampAiLeadDisplacement(rawLeadX * reach, rawLeadZ * reach, AI_LEAD_DIST_CAP_M * reach);
  let targetX = nearestPos.x + lead.x;
  let targetZ = nearestPos.z + lead.z;

  // * Sudden Death Tactics: Flanking / Pincer angles & Edge push bias
  if (roundState.isSuddenDeath) {
    // 1. Pincer offset based on NPC slotIndex
    const pincerSign = (slotIndex % 2 === 0) ? 1 : -1;
    const speed = nearestVel ? Math.hypot(nearestVel.x, nearestVel.z) : 0;
    if (speed > 0.5) {
      const vx = nearestVel.x / speed;
      const vz = nearestVel.z / speed;
      // Perpendicular flank vector
      targetX += -vz * pincerSign * 2.5;
      targetZ += vx * pincerSign * 2.5;
    }

    // 2. Outward edge push: if target is near an edge/void and NPC is inside, push target point toward edge
    // * Hard Sudden Death: bias inward instead — they don't self-KO to aggression.
    const distToCenter = Math.hypot(nearestPos.x, nearestPos.z);
    const npcDistToCenter = Math.hypot(fromPos.x, fromPos.z);
    if (npcDistToCenter < distToCenter) {
      const outDirX = nearestPos.x / (distToCenter || 1);
      const outDirZ = nearestPos.z / (distToCenter || 1);
      if (isHardTactics(getActiveAiDifficulty())) {
        targetX -= outDirX * 2.0;
        targetZ -= outDirZ * 2.0;
      } else {
        targetX += outDirX * 2.0;
        targetZ += outDirZ * 2.0;
      }
    }
  }

  return {
    x: targetX + (Math.random() - 0.5) * jitter,
    y: nearestPos.y,
    humanSlot,
    z: targetZ + (Math.random() - 0.5) * jitter,
  };
}

function pickAiPatrolTarget(cautious = false, slotIndex = 0) {
  if (_levelHazards?.arenaHalf != null) {
    // * Heavy corner-gutter bias — sweep hide pockets even when not chasing a human.
    if (Math.random() < 0.84) {
      return pickBackroomsCornerPatrolTarget(cautious, slotIndex);
    }
    return pickBackroomsWanderTarget(cautious);
  }
  if (_squareArenaHazards) {
    const span = _squareArenaHazards.arenaHalf - (cautious ? 8 : 6);
    const rx = (Math.random() * 2 - 1) * span;
    const rz = (Math.random() * 2 - 1) * span;
    return clampSquareArenaAiTarget(rx, rz, cautious);
  }

  const angle = Math.random() * Math.PI * 2;
  const r = CONFIG.record.radius * (
    cautious
      ? 0.58 + Math.random() * 0.12
      : 0.68 + Math.random() * 0.14
  );
  return clampAiTargetAwayFromHazards(Math.cos(angle) * r, Math.sin(angle) * r, cautious);
}

function pickAiRandomWanderTarget(fromPos, cautious, slotIndex = 0) {
  if (_levelHazards?.arenaHalf != null) {
    if (cautious) {
      if (Math.random() < 0.65) return pickBackroomsCornerPatrolTarget(true, slotIndex);
      return pickBackroomsWanderTarget(true);
    }
    const dist = Math.max(Math.abs(fromPos.x), Math.abs(fromPos.z));
    const arenaHalf = _levelHazards.arenaHalf;
    if (dist > arenaHalf * 0.38 || Math.random() < 0.7) {
      return pickBackroomsCornerPatrolTarget(false, slotIndex);
    }
    return pickBackroomsWanderTarget(false);
  }
  if (_squareArenaHazards) {
    const cheb = Math.max(Math.abs(fromPos.x), Math.abs(fromPos.z));
    const span = cheb > _squareArenaHazards.arenaHalf - 8
      ? _squareArenaHazards.arenaHalf * 0.45
      : _squareArenaHazards.arenaHalf - (cautious ? 8 : 6);
    const rx = (Math.random() * 2 - 1) * span;
    const rz = (Math.random() * 2 - 1) * span;
    return clampSquareArenaAiTarget(rx, rz, cautious);
  }

  if (cautious) {
    const minR = CONFIG.record.innerRadius * 2.5;
    const maxR = CONFIG.record.radius * 0.65;
    const r = minR + Math.sqrt(Math.random()) * (maxR - minR);
    const angle = Math.random() * Math.PI * 2;
    return clampAiTargetAwayFromHazards(Math.cos(angle) * r, Math.sin(angle) * r, true);
  }

  const dist = Math.hypot(fromPos.x, fromPos.z);
  const edgeBiasStart = CONFIG.record.radius * 0.78;
  if (dist > edgeBiasStart) {
    const angle = Math.random() * Math.PI * 2;
    const r = CONFIG.record.radius * (0.38 + Math.random() * 0.22);
    return clampAiTargetAwayFromHazards(Math.cos(angle) * r, Math.sin(angle) * r, false);
  }

  const minR = CONFIG.record.innerRadius * 2.0;
  const maxR = CONFIG.record.radius * 0.85;
  const r = minR + Math.sqrt(Math.random()) * (maxR - minR);
  const angle = Math.random() * Math.PI * 2;
  return clampAiTargetAwayFromHazards(Math.cos(angle) * r, Math.sin(angle) * r, false);
}

/**
 * @param {any} cart
 */
function ensureAiBehaviorState(cart) {
  if (cart.aiPauseUntilMs == null) cart.aiPauseUntilMs = 0;
  if (cart.aiReverseUntilMs == null) cart.aiReverseUntilMs = 0;
  if (cart.aiSteerGain == null) cart.aiSteerGain = 1.1;
  if (cart.aiLastProgressMs == null) cart.aiLastProgressMs = 0;
  if (cart.aiLastDistToTarget == null) cart.aiLastDistToTarget = Infinity;
  if (cart.aiAvoidanceCommitUntilMs == null) cart.aiAvoidanceCommitUntilMs = 0;
  if (cart.aiContestPodiumUntilMs == null) cart.aiContestPodiumUntilMs = 0;
  if (!cart.aiPersonalityBase) {
    // * Carts carry their NPC name on `.label` (createCart), never `.name` — the old
    // * `cart.name` was always undefined, so every bot fell back to slotIndex%4
    // * behavior while the HUD/nametag badge resolved personality from the name. The
    // * two disagreed (a bot badged AGGRESSOR drove like a lurker; solo never had an
    // * aggressor at all). Read `.label` so behavior matches the shown badge.
    cart.aiPersonalityBase = getNpcPersonality(cart.label ?? cart.slotIndex);
  }
  const diff = getActiveAiDifficulty();
  if (cart.aiDifficultyApplied !== diff || !cart.aiPersonality) {
    cart.aiPersonality = applyPersonalityMods(cart.aiPersonalityBase, diff);
    cart.aiDifficultyApplied = diff;
  }
}

/** Fraction of the zone radius a bot treats as "comfortably inside" when holding it. */
const AI_ZONE_HOLD_FRACTION = 0.55;

/**
 * MODE-01 Blue Light Special: whether a bot is playing the ring right now. Lower
 * difficulties notice a new ring late and take breaks from it ({@link getZonePlay}).
 * @param {any} cart Carries its own plan for the current ring.
 * @param {AiZone} zone
 * @param {boolean} inside
 * @param {number} nowMs
 * @returns {boolean}
 */
export function aiZoneCommitted(cart, zone, inside, nowMs) {
  const play = getZonePlay(getActiveAiDifficulty());
  /** @param {readonly number[]} range */
  const roll = ([min, max]) => (max > min ? min + Math.random() * (max - min) : min);
  const index = zone.index ?? 0;
  let plan = cart.aiZonePlan;
  if (!plan || plan.index !== index || nowMs < plan.madeAtMs) {
    // A bot already playing this ring has nothing to react to.
    const reactMs = cart.aiTarget?.zoneIndex === index ? 0 : roll(play.reactMs);
    plan = cart.aiZonePlan = { index, madeAtMs: nowMs, awayUntilMs: nowMs + reactMs, breakAtMs: null };
  }
  if (nowMs < plan.awayUntilMs) return false;
  if (inside) plan.breakAtMs ??= nowMs + roll(play.holdMs);
  if (plan.breakAtMs != null && nowMs >= plan.breakAtMs) {
    plan.awayUntilMs = nowMs + roll(play.breakMs);
    plan.breakAtMs = null;
    return false;
  }
  return true;
}

/**
 * The zone objective for one NPC decision — same `{ x, z, aiDriveIntent }` shape as
 * {@link pickAiTarget} so every downstream route/clamp/boost path is unchanged.
 *
 *   1. Outside the hold margin → drive for the zone centre (bot boost logic then commits at
 *      rivals within range on the way in).
 *   2. Inside, with a rival near the zone → ram that rival out of it.
 *   3. Inside alone → hold the centre until the zone moves.
 *
 * @param {any} cart
 * @param {{ x: number, y: number, z: number }} fromPos
 * @param {any[] | null} allCarts
 * @param {AiZone} zone Engine view (scratch object).
 * @param {boolean} cautious
 * @returns {{ x: number, z: number, aiDriveIntent: "chase" | "patrol", defending?: boolean, preview?: boolean }}
 */
export function pickAiZoneTarget(cart, fromPos, allCarts, zone, cautious) {
  const radiusM = CONFIG.modes?.blueLightSpecial?.radiusM ?? 6.5;
  const play = getZonePlay(getActiveAiDifficulty());
  const podium = _octagonHazards?.podiumFloorY && zone.zoneX === 0 && zone.zoneZ === 0;
  const toZoneX = zone.zoneX - fromPos.x;
  const toZoneZ = zone.zoneZ - fromPos.z;
  const distance = Math.hypot(toZoneX, toZoneZ);
  // Only use the public warning. Turn in place while scoring. A distant bot
  // cannot earn a fresh point in the final two seconds, so it can leave early.
  if (zone.warnRemainingMs != null && zone.warnRemainingMs <= play.previewMs
    && Number.isFinite(zone.nextX) && Number.isFinite(zone.nextZ)) {
    const next = _octagonHazards?.podiumFloorY && zone.nextX === 0 && zone.nextZ === 0
      ? { x: 0, z: 0 } : clampAiTargetAwayFromHazards(zone.nextX, zone.nextZ, cautious);
    return { ...next, aiDriveIntent: distance <= radiusM ? "patrol" : "chase", preview: true };
  }
  if (distance > radiusM * AI_ZONE_HOLD_FRACTION) {
    if (podium) return { x: 0, z: 0, aiDriveIntent: "chase" };
    return { ...clampAiTargetAwayFromHazards(zone.zoneX, zone.zoneZ, cautious), aiDriveIntent: "chase" };
  }

  const all = allCarts ?? [];
  const fallY = CONFIG.fall?.yThreshold ?? -10;
  // Keep defensive targets inside the scoring area. Lurkers only engage close intruders.
  const style = cart.aiPersonality?.name;
  const nearZone = radiusM * (style === "aggressor" ? 0.95 : style === "lurker" ? 0.4 : 0.72)
    * play.defendReach;
  let best = null;
  let bestD2 = Infinity;
  for (let i = 0; i < all.length; i += 1) {
    const other = all[i];
    if (!other || other === cart || other.respawnAtMs != null || other.isSuddenDeathSpectator) continue;
    if (typeof other.body?.translation !== "function") continue;
    const op = other.body.translation();
    if (op.y < fallY) continue;
    const dzx = op.x - zone.zoneX;
    const dzz = op.z - zone.zoneZ;
    if (dzx * dzx + dzz * dzz > nearZone * nearZone) continue;
    const d2 = (op.x - fromPos.x) ** 2 + (op.z - fromPos.z) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = op;
    }
  }
  if (best) {
    return {
      ...(podium ? clampOctagonAiTarget(best.x, best.z, cautious, { allowPodium: true })
        : clampAiTargetAwayFromHazards(best.x, best.z, cautious, { reachOuter: true })),
      aiDriveIntent: "chase",
      defending: true,
    };
  }
  return { x: zone.zoneX, z: zone.zoneZ, aiDriveIntent: "patrol" };
}

/**
 * Picks a world-space XZ target for one NPC cart.
 *
 * @param {any} cart
 * @param {{ x: number, y: number, z: number }} fromPos Current cart position.
 * @param {any[]|null} allCarts All slot carts.
 * @param {any[]|null} netSlots Network slot metadata.
 * @param {number} nowMs Current time in milliseconds.
 * @param {number} [slotIndex] Cart slot for corner-sweep variety.
 * @returns {{ x: number, y?: number, z: number, aiDriveIntent?: "chase" | "patrol", tactic?:string, humanSlot?:number, intercept?:boolean, zoneIndex?:number, zoneHold?:boolean, offZone?:boolean, preview?:boolean, defending?:boolean }}
 */
function pickAiTarget(cart, fromPos, allCarts, netSlots, nowMs, slotIndex = 0) {
  ensureAiBehaviorState(cart);
  const delivery = _aiDeliveryTarget?.(slotIndex, getActiveAiDifficulty(), cart.aiPersonality?.name);
  if (delivery) return { x: delivery.x, z: delivery.z, aiDriveIntent: "chase", intercept: delivery.intercept };
  const personality = cart.aiPersonality;
  const cautious = isAiCautiousPhase(allCarts, netSlots);
  const humanTarget = findNearestHumanTarget(fromPos, allCarts, netSlots, slotIndex);
  const roll = Math.random();

  // * MODE-01: a Blue Light zone outranks every other NPC goal — the zone IS the score.
  const zoneObjective = _aiZoneObjective?.();
  if (zoneObjective && zoneObjective.count > 0) {
    const radiusM = CONFIG.modes.blueLightSpecial.radiusM;
    const inside = Math.hypot(fromPos.x - zoneObjective.zoneX, fromPos.z - zoneObjective.zoneZ) < radiusM;
    if (!aiZoneCommitted(cart, zoneObjective, inside, nowMs)) {
      // Off the ring for now. Drive somewhere that leaves it open.
      let away = pickAiPatrolTarget(cautious, slotIndex);
      for (let i = 0; i < 6 && Math.hypot(away.x - zoneObjective.zoneX, away.z - zoneObjective.zoneZ) < radiusM + 3; i += 1) {
        away = pickAiPatrolTarget(cautious, slotIndex);
      }
      return { ...away, aiDriveIntent: "patrol", offZone: true };
    }
    const target = pickAiZoneTarget(cart, fromPos, allCarts, zoneObjective, cautious);
    return { ...target, zoneIndex: zoneObjective.index ?? 0, zoneHold: target.aiDriveIntent === "patrol" };
  }

  const roundState = GameState.getRoundState();
  const isSuddenDeath = roundState.isSuddenDeath;
  const roundScores = roundState.scores || {};
  let topScore = 0;
  for (let key in roundScores) topScore = Math.max(topScore, Number(roundScores[key] || 0));

  let humanWeight = cautious ? personality.humanWeight * 0.85 : personality.humanWeight;
  let patrolWeight = personality.patrolWeight;

  // 1. Sudden Death Bloodhound Override: boost human chase weight across ALL personalities
  if (isSuddenDeath) {
    humanWeight = Math.max(humanWeight, 0.88);
    patrolWeight = 0.05;
  } else if (topScore >= 2) {
    // 2. Match Point Leader Pressure: boost chase weight by 1.25x when a player is on Match Point
    humanWeight = Math.min(0.95, humanWeight * 1.25);
  }

  if (_levelHazards?.arenaHalf != null && !isSuddenDeath) {
    const easyTier = getActiveAiDifficulty() === "easy";
    if (humanTarget && !cautious) {
      humanWeight = Math.max(humanWeight, easyTier ? 0.55 : 0.70);
      patrolWeight = Math.min(patrolWeight, easyTier ? 0.25 : 0.15);
    } else if (!cautious) {
      humanWeight = 0.30;
      patrolWeight = 0.40;
    }
  }

  // 3. Solo rubberband — ease off when the human is crushed; hunt harder when stomping.
  let soloDistanceMul = 1;
  if (!isSuddenDeath && _soloRubberbandActive) {
    const solo = getSoloRubberbandFactors(netSlots);
    soloDistanceMul = solo.distanceMul;
    if (solo.chaseMul !== 1) {
      humanWeight = Math.min(0.97, Math.max(0.12, humanWeight * solo.chaseMul));
      if (solo.band === "trail") {
        // * Trailing human: slightly more patrol so the field breathes.
        patrolWeight = Math.min(0.55, patrolWeight * 1.15);
      } else if (solo.band === "lead") {
        patrolWeight = Math.max(0.04, patrolWeight * 0.75);
      }
    }
  }

  // * Proximity aggression: a human within ~8m gets hunted almost regardless of personality,
  // * patrol mood, or cautious phase. Bots should turn and ram the player right next to them
  // * instead of committing to a weighted/far target and cruising past (the "drives past
  // * nearby players" complaint). Only ever raises chase weight — never fights Bloodhound.
  // * AI-4 edge-camp punish (~+15%): widened the aggression range 7→8m and raised the commit
  // * 0.9→0.95 so a rim-camper gets hunted harder. Uniform on every arena (Cart Rave /
  // * Storerooms / Sundial) — the cross-arena "same increase as Sundial" lever.
  // * Solo rubberband distanceMul scales effective proximity² (trail shrinks range, lead widens).
  if (humanTarget) {
    const closeDx = humanTarget.x - fromPos.x;
    const closeDz = humanTarget.z - fromPos.z;
    if ((closeDx * closeDx + closeDz * closeDz) * soloDistanceMul < 64) {
      humanWeight = Math.max(humanWeight, 0.95);
    }
  }

  // * AI-DAY-1 lever 2: edge-aware chase weight (solo/quickplay effective — not multi-human ranking).
  // * Rim / hole-lip camps raise hunt weight and trim patrol so bots leave mid-arena loops.
  // * SD bonus is halved so bloodhound does not stack into pure pinball.
  if (humanTarget) {
    const edgeBias = hardEdgeVictimBias(humanTarget.x, humanTarget.z);
    const edgeMul = getEdgeChaseWeightMul(getActiveAiDifficulty());
    const edged = applyEdgeChaseWeights({
      humanWeight,
      patrolWeight,
      edgeBias,
      mul: edgeMul,
      isSuddenDeath,
    });
    humanWeight = edged.humanWeight;
    patrolWeight = edged.patrolWeight;
  }

  // Night Shift is wide enough that a chase takes several decisions. Re-rolling each one
  // sent bots off on patrol halfway to the player (NIGHT-SHIFT-CHASE-1).
  if (isWideOpenRoof() && humanTarget) {
    if (nowMs < (cart.aiChaseUntilMs ?? 0)) humanWeight = 1;
    else if (roll < humanWeight) cart.aiChaseUntilMs = nowMs + getChaseCommitMs(getActiveAiDifficulty());
  }

  // A Cup rival can change the chase point, never the route around a pit.
  if (cart.cupRival && !isSuddenDeath) {
    const goal = rivalGoal(cart, fromPos, allCarts, humanTarget, nowMs, roll, isOnSpawnBooth);
    if (goal) {
      const target = _levelHazards?.arenaHalf != null
        ? routeBackroomsChaseTarget(fromPos.x, fromPos.z, goal.x, goal.z, cautious)
        : clampAiTargetAwayFromHazards(goal.x, goal.z, cautious, { py: fromPos.y });
      return { ...target, y: goal.y ?? 0, tactic: goal.tactic, humanSlot: humanTarget?.humanSlot,
        aiDriveIntent: goal.tactic === "guard" ? "patrol" : "chase" };
    }
  }

  if (roll < humanWeight && humanTarget) {
    if (_levelHazards?.arenaHalf != null) {
      if (!findBlockingSquareHole(fromPos.x, fromPos.z, humanTarget.x, humanTarget.z, 0.04)) {
        return { ...clampBackroomsAiTarget(humanTarget.x, humanTarget.z, cautious), aiDriveIntent: "chase" };
      }
      return {
        ...routeBackroomsChaseTarget(fromPos.x, fromPos.z, humanTarget.x, humanTarget.z, cautious),
        aiDriveIntent: "chase",
      };
    }
    // * Sundial high-ground contest: if the human is camping the podium, drive onto it to
    // * ram them off instead of being repelled by the keep-out. Gated to real campers so bots
    // * don't loiter on empty high ground. Hard also contests whenever the podium scores
    // * (human on high ground counts — same allowPodium path).
    if (_octagonHazards && isOnPodiumHighGround(humanTarget.x, humanTarget.z)) {
      // * FEEL-2 (2026-07-14): 1500→1650 (~+10%) — bots stay committed to the high-ground
      // * contest ~10% longer, so they fight harder for the bigger ART-4 podium zone.
      const contestMs = getPodiumContestMs(1650, getActiveAiDifficulty());
      cart.aiContestPodiumUntilMs = nowMs + contestMs;
      return {
        ...clampOctagonAiTarget(humanTarget.x, humanTarget.z, cautious, { allowPodium: true }),
        aiDriveIntent: "chase",
      };
    }
    if (_squareArenaHazards) {
      const targetElevated = (humanTarget.y ?? 0) > 2.4;
      return {
        ...clampSquareArenaAiTarget(humanTarget.x, humanTarget.z, cautious, {
          reachOuter: true,
          allowHighRoof: targetElevated,
          py: fromPos.y,
        }),
        y: humanTarget.y ?? 0,
        aiDriveIntent: "chase",
      };
    }
    // * reachOuter: when chasing a human, let the goal reach closer to the arena rim so bots
    // * follow edge-campers instead of stopping short at the safe-annulus cap.
    return {
      ...clampAiTargetAwayFromHazards(humanTarget.x, humanTarget.z, cautious, { reachOuter: true }),
      aiDriveIntent: "chase",
    };
  }

  if (roll < humanWeight + patrolWeight) {
    return { ...pickAiPatrolTarget(cautious, slotIndex), aiDriveIntent: "patrol" };
  }
  return { ...pickAiRandomWanderTarget(fromPos, cautious, slotIndex), aiDriveIntent: "patrol" };
}

function nextAiDecisionMs(now, personality) {
  const min = personality?.decisionIntervalMin ?? 300;
  const max = personality?.decisionIntervalMax ?? 800;
  const interval = min + Math.random() * (max - min);
  // A bag can change hands and reach checkout within a single patrol interval.
  if (!_aiDeliveryTarget) return now + interval;
  const difficulty = getActiveAiDifficulty();
  return now + Math.min(interval, difficulty === "hard" ? 130 : difficulty === "medium" ? 230 : Infinity);
}

/**
 * Computes tank-steer input for one NPC cart toward its current AI target.
 *
 * Caller invariant: {@link readBodyStateIntoScratch} has been called for `cart` so that
 * `_scratchPos`, `_scratchLinvel`, and `_scratchRot` hold this cart's current state.
 * getAiAxis is read-only (applies no impulses), so the scratch stays valid for the
 * immediately-following {@link applyArcadeControls} call without re-fetching.
 *
 * @param {number} now Current time in milliseconds.
 * @param {any} cart Active cart object.
 * @param {any[]|null} allCarts All slot carts.
 * @param {any[]|null} netSlots Network slot metadata.
 * @returns {{ forward: number, turn: number, boostHeld?: boolean, boostCancel?: boolean }}
 */
export function getAiAxis(now, cart, allCarts, netSlots) {
  ensureAiBehaviorState(cart);

  if (now < cart.aiPauseUntilMs) {
    cart.aiDriveIntent = "patrol";
    cart.aiLastProgressMs = now;
    cart.aiMotionAnchorMs = null;
    const idleWobble = Math.sin(now * 0.002 + (cart.slotIndex || 0)) * 0.12;
    return { forward: 0, turn: clamp(idleWobble, -0.18, 0.18) };
  }

  const p = _scratchPos;

  // * Spawn platform: force bots to drive toward the arena center until they roll
  // * off the booth and land on the main floor. Uses isOnSpawnBooth so elevated
  // * arenas (Night Shift's 3.4m high roofs) don't trigger a false spawn-deck override.
  const onSpawnPlatform = isOnSpawnBooth(p);
  if (onSpawnPlatform) {
    cart.aiDriveIntent = "recover";
    // * Classic disc: "toward center" must stop SHORT of the center hole — with the
    // * raw {0,0} target, freshly-landed bots carried a dead-center heading at speed
    // * and dove straight in (playtest 2026-07-15). Mid-annulus point on the same
    // * inbound line keeps the roll-off direction identical, minus the suicide.
    if (!_levelHazards && !_octagonHazards && !_squareArenaHazards && !_roundArenaHazards && CONFIG.record.centerHole?.enabled !== false) {
      const dCenter = Math.hypot(p.x, p.z) || 1;
      const midR = CONFIG.record.radius * 0.55;
      cart.aiTarget = { x: (p.x / dCenter) * midR, z: (p.z / dCenter) * midR };
    } else {
      cart.aiTarget = { x: 0, z: 0 };
    }
    cart._aiWorkingTarget = null;
    cart.aiNextDecisionMs = now + 200;
    cart.aiLastProgressMs = now;
    cart.aiLastDistToTarget = Math.hypot(p.x, p.z);
    if (p.y < CONFIG.booth.platformY + 0.5) {
      // * Still on/near the booth deck — nudge forward with a gentle random swerve
      // * so bots don't sit idle or drive in a perfect straight line off the lip.
      const toCenterX = -p.x;
      const toCenterZ = -p.z;
      const toCenterLen = Math.hypot(toCenterX, toCenterZ) || 1;
      const toTarget = _aiToTarget.set(toCenterX / toCenterLen, 0, toCenterZ / toCenterLen);
      const desiredYaw = Math.atan2(-toTarget.x, -toTarget.z);
      const currentYaw = yawFromQuaternion(_scratchRot);
      const yawDiff = wrapAngleRad(desiredYaw - currentYaw);
      const swerve = Math.sin(now * 0.0015 + (cart.slotIndex || 0) * 1.9) * 0.25;
      return { forward: 0.85, turn: clamp(yawDiff * 0.8 + swerve, -1, 1) };
    }
    // * Already dropped — let the normal AI pick a real target this tick.
  }

  const belt = _getSurfaceVelocity?.(cart, p, _scratchLinvel.y, _stepRoundNowMs) ?? null;
  const slotIndex = cart.slotIndex || 0;
  const onBackrooms = _levelHazards?.arenaHalf != null;

  if (now >= cart.aiNextDecisionMs) {
    cart.aiTarget = pickAiTarget(cart, p, allCarts, netSlots, now, slotIndex);
    cart.aiDriveIntent = cart.aiTarget.aiDriveIntent ?? "patrol";
    cart._aiWorkingTarget = null;
    const pcfg = cart.aiPersonality;
    cart.aiNextDecisionMs = nextAiDecisionMs(now, pcfg);
    const minG = pcfg?.steerGainMin ?? 1.0;
    const maxG = pcfg?.steerGainMax ?? 1.5;
    cart.aiSteerGain = minG + Math.random() * (maxG - minG);
    cart.aiLastProgressMs = now;
    cart.aiLastDistToTarget = Infinity;

    // * Random short stop to break up constant circling — but never freeze when a human
    // * is close or bearing down. A bot sitting idle next to a player reads as broken, and
    // * this pause was the #1 "AI stops for no reason" offender (was 14% every 0.15-0.95s).
    let allowPause = true;
    const nearHumanForPause = findNearestHumanTarget(p, allCarts, netSlots, slotIndex);
    if (nearHumanForPause) {
      const humanDist = Math.hypot(nearHumanForPause.x - p.x, nearHumanForPause.z - p.z);
      if (humanDist < 9) allowPause = false;
    }
    // * MODE-01: a bot idling inside a scoring zone reads as "not contesting it", so the
    // * random stop is off for the whole round while a zone is live.
    // Standing still on a moving belt rides it over the edge.
    if (allowPause && !belt && !_aiDeliveryTarget && !(_aiZoneObjective?.()?.count > 0) && Math.random() < getRandomStopChance(onBackrooms, getActiveAiDifficulty())) {
      cart.aiPauseUntilMs = now + (400 + Math.random() * 700);
      cart.aiLastProgressMs = now;
      // * Don't re-roll a pause the instant this one ends — commit to driving for a beat.
      cart.aiNextDecisionMs = cart.aiPauseUntilMs + (600 + Math.random() * 400);
      return { forward: 0, turn: 0 };
    }
  }

  // * Backrooms: re-route only when the path actually crosses a void (not wide safety bubbles).
  if (_levelHazards?.arenaHalf != null) {
    const { cheb, hole } = nearestSquareHole(p.x, p.z);
    const lip = squareHoleKeepOutRadius(0);
    const targetX = cart.aiTarget?.x ?? p.x;
    const targetZ = cart.aiTarget?.z ?? p.z;

    const blocker = findBlockingSquareHole(p.x, p.z, targetX, targetZ, 0.05);
    if (blocker) {
      const waypoint = cart.aiTarget?.zoneIndex != null
        ? zoneHoleWaypoint(p.x, p.z, targetX, targetZ, blocker) : null;
      cart._aiWorkingTarget = waypoint ?? routeBackroomsChaseTarget(p.x, p.z, targetX, targetZ, false);
    } else {
      cart._aiWorkingTarget = null;
    }

    const lv = _scratchLinvel;
    const speed = Math.hypot(lv.x, lv.z);
    const toHoleX = hole.x - p.x;
    const toHoleZ = hole.z - p.z;
    const toHoleLen = Math.hypot(toHoleX, toHoleZ) || 1;
    const towardHole = speed > 1e-3
      ? (lv.x * toHoleX + lv.z * toHoleZ) / (speed * toHoleLen)
      : 0;
    // * STOREROOMS-NPC-SELFKO-2 L1: also reverse on short TTE, not only lip + 0.22.
    // * STOREROOMS-NPC-PATH-1: and only when the path really crosses the void.
    if (now >= cart.aiReverseUntilMs && squareHolePathCrosses(p.x - hole.x, p.z - hole.z, lv.x, lv.z, _levelHazards.half)
      && shouldNpcPanicReverseSquareHole({
      cheb,
      half: _levelHazards.half,
      keepOut: lip,
      speed,
      towardHole,
      insideZone: isInsideSquareHoleZone(p.x, p.z, -0.08),
    })) {
      cart.aiReverseUntilMs = now + (420 + Math.random() * 280);
      const rawEscape = gutterWaypointAroundHole(hole, targetX, targetZ, false);
      const escape = clampBackroomsAiTarget(rawEscape.x, rawEscape.z, false);
      if (!cart.aiTarget) cart.aiTarget = { x: escape.x, z: escape.z };
      else {
        cart.aiTarget.x = escape.x;
        cart.aiTarget.z = escape.z;
      }
      cart._aiWorkingTarget = null;
    }
  }

  // * Night Shift: if chasing an elevated target on a high roof from the ground, pick
  // * the closer elevation route (stage ramp or route AC launcher); otherwise proactively
  // * route around any blocking stage plinth or spawn support before hitting its flat wall.
  if (_squareArenaHazards && !onSpawnPlatform) {
    const targetY = cart.aiTarget?.y ?? 0;
    if (p.y < 2.2 && targetY > 2.4 && isOverRaisedStage(cart.aiTarget.x, cart.aiTarget.z)) {
      const waypoint = findElevationWaypointForTarget(p.x, p.z, cart.aiTarget.x, cart.aiTarget.z);
      cart._aiWorkingTarget = waypoint ? { x: waypoint.x, z: waypoint.z } : null;
    } else if (cart.aiTarget) {
      cart._aiWorkingTarget = routeAroundBlockingBox(p.x, p.z, cart.aiTarget.x, cart.aiTarget.z, p.y)
        ?? (p.y < 2.2 ? routeAroundAcLauncher(p.x, p.z, cart.aiTarget.x, cart.aiTarget.z) : null);
    } else {
      cart._aiWorkingTarget = null;
    }
  }

  // * Classic disc: proactive re-route around the center hole (working target only —
  // * cart.aiTarget stays put so the bot resumes its real goal once past the hole).
  if (!_levelHazards && !_octagonHazards && !_squareArenaHazards && !_roundArenaHazards && CONFIG.record.centerHole?.enabled !== false && !onSpawnPlatform) {
    cart._aiWorkingTarget = routeClassicHoleTarget(
      p.x, p.z,
      cart.aiTarget?.x ?? p.x, cart.aiTarget?.z ?? p.z,
    );
  }

  const activeTarget = cart._aiWorkingTarget || cart.aiTarget;
  const toTarget = _aiToTarget.set(activeTarget.x - p.x, 0, activeTarget.z - p.z);
  const distToTarget = Math.sqrt(toTarget.lengthSq());

  if (distToTarget < 0.5) {
    cart.aiTarget = pickAiTarget(cart, p, allCarts, netSlots, now, slotIndex);
    cart.aiDriveIntent = cart.aiTarget.aiDriveIntent ?? "patrol";
    cart._aiWorkingTarget = null;
    cart.aiNextDecisionMs = nextAiDecisionMs(now, cart.aiPersonality);
    cart.aiLastProgressMs = now;
    const newTarget = cart.aiTarget;
    toTarget.set(newTarget.x - p.x, 0, newTarget.z - p.z);
  }

  const lv = _scratchLinvel;
  const speed = Math.hypot(lv.x, lv.z);
  if (distToTarget < cart.aiLastDistToTarget - 0.35) {
    cart.aiLastProgressMs = now;
  }
  cart.aiLastDistToTarget = distToTarget;

  const liveZone = _aiZoneObjective?.();
  const classic = !liveZone?.count;
  const zoneDistance = classic ? Infinity : Math.hypot(p.x - liveZone.zoneX, p.z - liveZone.zoneZ);
  const zoneRadius = CONFIG.modes.blueLightSpecial.radiusM;
  const holdingZone = zoneDistance < zoneRadius * AI_ZONE_HOLD_FRACTION;
  const preview = !classic && cart.aiTarget?.preview && liveZone.warnRemainingMs != null;
  if (!classic && cart.aiTarget?.zoneIndex != null && (
    cart.aiTarget.zoneIndex !== (liveZone.index ?? 0)
    || (!preview && (cart.aiTarget.defending || cart.aiTarget.zoneHold) && !holdingZone)
  )) cart.aiNextDecisionMs = now;
  const sundialClassic = classic && !!_octagonHazards?.podiumFloorY;
  const discClassic = classic && !_levelHazards && !_squareArenaHazards && !_octagonHazards
    && !_roundArenaHazards && CONFIG.record.centerHole?.enabled !== false;
  // Frequent target changes reset distance progress even against a wall or post.
  // Measure actual displacement across decisions. Ignore spawn drops and recovery.
  const trackMotion = Boolean(_levelHazards) || _squareArenaHazards || sundialClassic || !classic;
  if (trackMotion && (cart.aiMotionAnchorMs == null || onSpawnPlatform || holdingZone
    || now < cart.aiReverseUntilMs || Math.hypot(p.x - cart.aiMotionX, p.z - cart.aiMotionZ) > 1.5)) {
    cart.aiMotionAnchorMs = now;
    cart.aiMotionX = p.x;
    cart.aiMotionZ = p.z;
  }
  const stuckForMs = now - (trackMotion ? cart.aiMotionAnchorMs : cart.aiLastProgressMs);
  const isStuck = !holdingZone && speed < 1.4 && stuckForMs > getStuckWindowMs(getActiveAiDifficulty());

  // * Hard: after a failed close-range ram grind, disengage via short tangent escape
  // * instead of reversing into the same line (reuse avoidance-commit window).
  let hardDisengaged = false;
  if (
    isHardTactics(getActiveAiDifficulty())
    && isStuck
    && now >= (cart.aiAvoidanceCommitUntilMs || 0)
  ) {
    const nearHuman = findNearestHumanTarget(p, allCarts, netSlots, slotIndex);
    if (nearHuman) {
      const dHuman = Math.hypot(nearHuman.x - p.x, nearHuman.z - p.z);
      if (dHuman < 6) {
        cart.aiAvoidanceCommitUntilMs = now + 700;
        cart.aiLastProgressMs = now;
        hardDisengaged = true;
      }
    }
  }

  // * Reverse only when genuinely wedged (isStuck). The old code also reversed 25% of the
  // * time just for being within 2.8m of the target — which made bots back off exactly as
  // * they closed on a player. Pressing the attack is the fun read; keep driving.
  if (!hardDisengaged && now >= cart.aiReverseUntilMs && isStuck) {
    const reverseChance = stuckForMs > 2500 ? 0.90 : 0.65;

    // * Hazard proximity gate — forbid reverse when near a death edge to avoid
    // * backing the cart into a hole / void it can't see.
    let nearHazard = false;
    if (_levelHazards?.arenaHalf != null) {
      // * Backrooms: check distance to nearest square corner void.
      const { cheb } = nearestSquareHole(p.x, p.z);
      const keepOut = squareHoleKeepOutRadius(0);
      nearHazard = cheb < keepOut + 3.0;
      // * STOREROOMS-NPC-SELFKO-2 L2: the surrounding pit is also a death edge.
      const rimCheb = Math.max(Math.abs(p.x), Math.abs(p.z));
      if (rimCheb > _levelHazards.arenaHalf - 3.5) nearHazard = true;
      // * The center furniture is a SOLID circular keep-out, not a death void — a bot
      // * wedged against it SHOULD reverse off (Wyatt: "reverse if touching it for >1s").
      // * So it is deliberately excluded from the no-reverse gate here; only the corner
      // * voids forbid reversing. Backing off the furniture heads inward toward mid-arena,
      // * well short of the corner voids at ~holeCenter. (AI-2 Storerooms wedge)
    } else if (_octagonHazards) {
      // * Open octagon: the outer rim is the death edge — never reverse near it.
      nearHazard = octagonEdgeDistance(p.x, p.z) > _octagonHazards.arenaHalf - 3.5;
      if (!nearHazard && _octagonHazards.circularKeepOuts?.length > 0) {
        for (let i = 0; i < _octagonHazards.circularKeepOuts.length; i += 1) {
          const ko = _octagonHazards.circularKeepOuts[i];
          // * `solid` keep-outs (Sundial podium) are drivable obstacles, not death
          // * voids — a bot wedged against one SHOULD reverse off it, same rule as
          // * the Storerooms center furniture (AI-2). Only true voids forbid reverse.
          if (ko.solid) continue;
          if (Math.hypot(p.x - ko.x, p.z - ko.z) < ko.radius + (ko.margin ?? 1.5) + 2.5) {
            nearHazard = true;
            break;
          }
        }
      }
    } else if (_squareArenaHazards) {
      // * Open square roof: all four outer edges are death drops — never reverse near them.
      // * Solid box keep-outs (plinths, props, spawn supports) are excluded so wedged bots can reverse off.
      const rimCheb = Math.max(Math.abs(p.x), Math.abs(p.z));
      nearHazard = rimCheb > _squareArenaHazards.arenaHalf - 3.5;
    } else if (_roundArenaHazards) {
      // * Round cap (Slickrock): the lip is the death edge and it is a radius, not a Chebyshev
      // * rim — a stuck bot that reverses 600-1500 ms there backs straight off the cap. Without
      // * this branch the chain fell through to Classic's `CONFIG.record.radius` numbers and
      // * reported "safe" everywhere on the 33 m cap.
      nearHazard = Math.hypot(p.x, p.z) > _roundArenaHazards.arenaHalf - 3.5;
    } else if (CONFIG.record.centerHole?.enabled !== false) {
      // * Classic: check distance to center-hole physics lip AND the outer rim —
      // * both are death edges, and blind 600-1500ms reverses walked bots straight
      // * off the rim (playtest 2026-07-15).
      const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
      const distFromCenter = Math.hypot(p.x, p.z);
      nearHazard = distFromCenter < holeLip + 3.0
        || distFromCenter > CONFIG.record.radius - 3.0;
    }

    if (Math.random() < reverseChance && !nearHazard) {
      cart.aiReverseUntilMs = now + (600 + Math.random() * 900);
      // * When reversing near a hazard, drive forward/away instead of a new random target.
      cart.aiTarget = pickAiTarget(cart, p, allCarts, netSlots, now, slotIndex);
      toTarget.set(cart.aiTarget.x - p.x, 0, cart.aiTarget.z - p.z);
    } else if (nearHazard) {
      // * Too close to an edge to reverse — pick a target that pulls the bot away and
      // * COMMIT to it. Without resetting the stuck clock + deferring the next re-pick,
      // * `isStuck` stayed latched and this branch re-ran every 60Hz substep, thrashing
      // * targets so the bot ground in place near the edge (the freeze-near-hazard bug).
      cart.aiTarget = pickAiTarget(cart, p, allCarts, netSlots, now, slotIndex);
      cart._aiWorkingTarget = null;
      toTarget.set(cart.aiTarget.x - p.x, 0, cart.aiTarget.z - p.z);
      cart.aiLastProgressMs = now;
      cart.aiMotionAnchorMs = null;
      cart.aiNextDecisionMs = Math.max(cart.aiNextDecisionMs, now + 450);
    }
  }

  if (toTarget.lengthSq() < 1e-6) {
    return { forward: 0, turn: 0 };
  }
  toTarget.normalize();

  // * Steer the heading away from arena hazards (hole voids, center pit, furniture).
  if (_levelHazards) {
    // * Backrooms: square-void keep-out zones + circular furniture avoidance.
    applySquareHoleAvoidance(p.x, p.z, lv, toTarget, activeTarget.x, activeTarget.z);
    applyBackroomsOuterRimAvoidance(p.x, p.z, lv, toTarget);
    applyCircularKeepOutAvoidance(p.x, p.z, toTarget, cart.aiTarget.x, cart.aiTarget.z);
  } else if (_octagonHazards) {
    // * Open octagon: steer away from the outer kill rim always, and around the center
    // * podium keep-out UNLESS this bot is actively contesting a camper on the high ground.
    const zone = _aiZoneObjective?.();
    if (!(now < cart.aiContestPodiumUntilMs || (zone?.count && zone.zoneX === 0 && zone.zoneZ === 0))) {
      applyCircularKeepOutAvoidance(p.x, p.z, toTarget);
    }
    // Leave turning space before the corner posts, which sit inside the lip.
    applyOctagonRimAvoidance(p.x, p.z, lv, toTarget, sundialClassic ? 2.5 : 0);
  } else if (_squareArenaHazards) {
    // * Open square roof: steer away from all four exposed edges and around solid box obstacles.
    applyBoxKeepOutAvoidance(p.x, p.z, p.y, toTarget, activeTarget.x, activeTarget.z);
    if (belt) aimAcrossBelt(toTarget, belt);
    applySquareArenaRimAvoidance(p.x, p.z, lv, toTarget, beltSafeArenaHalf(p.x, p.z, belt, _squareArenaHazards.arenaHalf));
  } else if (_roundArenaHazards) {
    applyCircularKeepOutAvoidance(p.x, p.z, toTarget, activeTarget.x, activeTarget.z);
    applyClassicOuterRimAvoidance(p.x, p.z, lv, toTarget, _roundArenaHazards.arenaHalf);
  } else if (_surfaceKeepOuts) {
    applyCircularKeepOutAvoidance(p.x, p.z, toTarget, activeTarget.x, activeTarget.z);
  } else if (CONFIG.record.centerHole?.enabled !== false) {
    // * Classic Record: reactive radial push away from the center hole + the rim.
    applyClassicCenterHoleAvoidance(p.x, p.z, lv, toTarget);
    // Leave room for the cart body and a turn before its center crosses the rim.
    applyClassicOuterRimAvoidance(p.x, p.z, lv, toTarget, discClassic ? CONFIG.record.radius - 1.6 : CONFIG.record.radius);
  }

  // * Avoidance commitment — when a bot is in the hazard avoidance band and its speed
  // * drops below 2.0 m/s (oscillating), lock it onto a tangent escape vector for 1.5s
  // * to break the loop: drive away cleanly before turning back to chase.
  let inAvoidanceBand = false;
  let escapeMode = "tangent"; // "tangent" (circle a void) | "inward" (leave a kill rim)
  let escapeKeepOut = null; // solid circular obstacle to circle, when that's the wedge (AI-2)
  let escapeBoxKeepOut = null; // solid AABB obstacle to circle (Night Shift plinths/props/supports)
  if (_levelHazards?.arenaHalf != null) {
    const { cheb } = nearestSquareHole(p.x, p.z);
    const edge = _levelHazards.half + _levelHazards.avoidMargin;
    const band = _levelHazards.influenceBand;
    inAvoidanceBand = cheb < edge + band;
    // * Center furniture (Storerooms): a solid circular obstacle a bot saws against while
    // * chasing a human parked on the far side. Give it the same tangent-escape commit the
    // * corner voids get so it circles the furniture instead of grinding it. (AI-2)
    const ko = nearestLevelCircularKeepOut(p.x, p.z);
    if (ko) {
      const koReach = ko.radius + (ko.margin ?? 1.5) + (_levelHazards.influenceBand ?? 2);
      if (Math.hypot(p.x - ko.x, p.z - ko.z) < koReach) {
        inAvoidanceBand = true;
        escapeKeepOut = ko;
      }
    }
    // * STOREROOMS-NPC-SELFKO-2 L2: oscillating on the outer pit must flee inward.
    const rimCheb = Math.max(Math.abs(p.x), Math.abs(p.z));
    if (rimCheb > _levelHazards.arenaHalf - BACKROOMS_OUTER_RIM_BAND) {
      inAvoidanceBand = true;
      escapeMode = "inward";
      escapeKeepOut = null;
    }
  } else if (_octagonHazards) {
    // * Sundial octagon: the outer rim is the only kill edge, so a wedged/oscillating bot
    // * near it must escape *inward* (toward center), not tangent along the drop.
    const apothem = _octagonHazards.arenaHalf ?? CONFIG.record.radius;
    if (octagonEdgeDistance(p.x, p.z) > apothem - OCTAGON_RIM_BAND) {
      inAvoidanceBand = true;
      escapeMode = "inward";
    }
  } else if (_squareArenaHazards) {
    const nearBox = nearestLevelBoxKeepOut(p.x, p.z, p.y);
    if (nearBox && nearBox.dist < (nearBox.box.margin ?? 1.2) + BOX_KEEPOUT_AVOID_BAND) {
      inAvoidanceBand = true;
      escapeBoxKeepOut = nearBox.box;
    }
    const rimCheb = Math.max(Math.abs(p.x), Math.abs(p.z));
    if (rimCheb > _squareArenaHazards.arenaHalf - SQUARE_ARENA_RIM_BAND) {
      inAvoidanceBand = true;
      escapeMode = "inward";
      escapeBoxKeepOut = null;
    }
  } else if (_roundArenaHazards) {
    const band = 4.5;
    if (Math.hypot(p.x, p.z) > _roundArenaHazards.arenaHalf - band) {
      inAvoidanceBand = true;
      escapeMode = "inward";
    }
  } else if (CONFIG.record.centerHole?.enabled !== false) {
    const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
    const band = 4.5;
    const radius = Math.hypot(p.x, p.z);
    inAvoidanceBand = radius < holeLip + band;
    if (discClassic && radius > CONFIG.record.radius - 3) {
      inAvoidanceBand = true;
      escapeMode = "inward";
    }
  }

  const lvScratch = _scratchLinvel;
  const speedCheck = Math.hypot(lvScratch.x, lvScratch.z);
  // * Solid furniture arms the escape commit at sawing speeds too — a bot grinding
  // * the Storerooms centerpiece at 2-3 m/s never dropped under the 2.0 gate, so it
  // * ground there forever (playtest 2026-07-15 residual of AI-2). Death voids keep
  // * the tight gate: committing at speed near a lip would drive carts along the edge.
  const commitSpeedCap = (escapeKeepOut || escapeBoxKeepOut) ? 3.2 : 2.0;
  // A scoring hold is intentional. Keep active hazard steering and panic reverses.
  if (!holdingZone && inAvoidanceBand && speedCheck < commitSpeedCap && now >= cart.aiAvoidanceCommitUntilMs) {
    cart.aiAvoidanceCommitUntilMs = now + 1500;
  }

  if (now < cart.aiAvoidanceCommitUntilMs) {
    cart.aiDriveIntent = "escape";
    // * Escape vector — tangent to circle a void, or straight inward to leave a kill rim.
    let escapeX, escapeZ;
    if (escapeBoxKeepOut) {
      const esc = boxKeepOutTangentEscape(
        p.x, p.z, escapeBoxKeepOut, activeTarget.x, activeTarget.z,
      );
      escapeX = esc.x;
      escapeZ = esc.z;
    } else if (escapeKeepOut) {
      // * Circle the solid furniture toward the chase target, not the nearest corner void.
      const esc = circularKeepOutTangentEscape(
        p.x, p.z, escapeKeepOut, cart.aiTarget.x, cart.aiTarget.z,
      );
      escapeX = esc.x;
      escapeZ = esc.z;
    } else if (escapeMode === "inward") {
      const dist = Math.hypot(p.x, p.z) || 1;
      escapeX = -p.x / dist;
      escapeZ = -p.z / dist;
    } else if (_levelHazards?.arenaHalf != null) {
      const { hole } = nearestSquareHole(p.x, p.z);
      const dx = p.x - hole.x;
      const dz = p.z - hole.z;
      const dist = Math.hypot(dx, dz) || 1;
      escapeX = -dz / dist;
      escapeZ = dx / dist;
    } else {
      const dist = Math.hypot(p.x, p.z) || 1;
      escapeX = -p.z / dist;
      escapeZ = p.x / dist;
    }
    toTarget.set(escapeX, 0, escapeZ);
  }

  // * NPC-BOOST-1: save the final safe steering direction after hazard avoidance.
  // * The frame-level boost selector may use it for an instant escape/recovery boost.
  if (!cart.aiBoostDirection) cart.aiBoostDirection = { x: 0, z: 0 };
  cart.aiBoostDirection.x = p.x + toTarget.x * 6;
  cart.aiBoostDirection.z = p.z + toTarget.z * 6;

  const desiredYaw = Math.atan2(-toTarget.x, -toTarget.z);
  const currentYaw = yawFromQuaternion(_scratchRot);
  const yawDiff = wrapAngleRad(desiredYaw - currentYaw);

  const slotPhase = (cart.slotIndex || 0) * 1.7;
  const steerWobble = Math.sin(now * 0.0022 + slotPhase) * 0.1;
  const turn = clamp(yawDiff * cart.aiSteerGain + steerWobble, -1, 1);

  // At a Sundial corner, turn toward the deck. Only back up while the nose
  // points out across the nearest flat. Recheck each step instead of timing a reverse.
  if (sundialClassic && octagonEdgeDistance(p.x, p.z) > _octagonHazards.arenaHalf - 3.5
    && now < cart.aiAvoidanceCommitUntilMs) {
    const axis = octagonOutwardAxis(p.x, p.z);
    const facingOut = -Math.sin(currentYaw) * axis.x - Math.cos(currentYaw) * axis.z;
    if (facingOut > 0.35) return { forward: -0.65, turn };
    if (facingOut > -0.2) return { forward: 0, turn };
  }

  if (now < cart.aiReverseUntilMs) {
    cart.aiDriveIntent = "recover";
    return {
      forward: -(0.5 + Math.random() * 0.3),
      turn,
    };
  }

  // * Continuous throttle trim: ease from full (1.0) down to 0.6 as the heading
  // * error grows across [2.0, 3.0] rad — keeps bots driving while turning.
  const absYawDiff = Math.abs(yawDiff);
  const yawThrottleBlend = THREE.MathUtils.smoothstep(absYawDiff, 2.0, 3.0);
  let forward = THREE.MathUtils.lerp(1, 0.6, yawThrottleBlend);
  if (onBackrooms) {
    const { cheb } = nearestSquareHole(p.x, p.z);
    const lip = squareHoleKeepOutRadius(0);
    if (cheb < lip + 0.55) {
      const t = clamp((lip + 0.55 - cheb) / 0.55, 0, 1);
      forward *= 1 - t * 0.42;
    }
    // * Cap throttle smoothly down toward 0.6 across the inner lip band [lip, lip+0.12]
    // * without ever accelerating a cart that was already trimmed slower.
    if (cheb < lip + 0.12) {
      const lipBlend = THREE.MathUtils.smoothstep(cheb, lip, lip + 0.12);
      forward = Math.min(forward, THREE.MathUtils.lerp(0.6, 1, lipBlend));
    }
    // * Storerooms outer-pit TTE braking (matches Classic / Octagon / Night Shift).
    const outerTte = squareArenaSecondsToEdge(
      p.x, p.z, lv.x, lv.z, _levelHazards.arenaHalf ?? 34,
    );
    if (outerTte < 0.8) {
      forward *= clamp(outerTte / 0.8, 0.3, 1);
    }
    if (outerTte < 0.38 && Math.abs(yawDiff) > 1.05) {
      forward = -0.85;
    }
  } else if (!_octagonHazards && !_squareArenaHazards && CONFIG.record.centerHole?.enabled !== false) {
    // * Classic disc time-to-death braking — bots held forward 1.0 all the way off
    // * both edges ("doesn't stop at the edge", playtest 2026-07-15). Ease throttle
    // * by seconds-to-edge along the current radial velocity: braking starts sooner
    // * the faster the approach, recovers as avoidance turns the heading.
    const distFromCenter = Math.hypot(p.x, p.z);
    if (distFromCenter > 1e-3) {
      const radialSpeed = (lv.x * p.x + lv.z * p.z) / distFromCenter; // + = outward
      let secondsToEdge = Infinity;
      if (radialSpeed > 0.5) {
        secondsToEdge = (CONFIG.record.radius - distFromCenter) / radialSpeed;
      } else if (radialSpeed < -0.5) {
        const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
        secondsToEdge = (distFromCenter - holeLip) / -radialSpeed;
      }
      if (secondsToEdge < 0.8) {
        forward *= clamp(secondsToEdge / 0.8, 0.3, 1);
      }
      // * Emergency brake (bot-suicide triage 2026-07-16): under ~0.38 s to a death
      // * edge with the nose still committed toward it (>~60° of yaw to recover),
      // * throttle-trim alone cannot bleed 20+ m/s — slam reverse. Nose-direction
      // * gate keeps this from backing a recovered cart over the edge it just left.
      if (discClassic && radialSpeed > 0.5) {
        // Yaw error measures the target, not the drop. Brake only while pointing
        // out. Reversing a cart that has already turned inward pushes it off.
        const noseOut = -Math.sin(currentYaw) * p.x - Math.cos(currentYaw) * p.z;
        if (secondsToEdge < 0.48 && noseOut > 0) forward = -0.85;
      } else if (secondsToEdge < 0.38 && Math.abs(yawDiff) > 1.05) {
        forward = -0.85;
      }
    }
  } else if (_roundArenaHazards) {
    const r = Math.hypot(p.x, p.z);
    const outward = (p.x * lv.x + p.z * lv.z) / Math.max(0.001, r);
    const noseOut = -Math.sin(currentYaw) * p.x - Math.cos(currentYaw) * p.z;
    if (outward > 1 && _roundArenaHazards.arenaHalf - r < outward * 0.38 && noseOut > 0) forward = -0.85;
  } else if (_squareArenaHazards) {
    // * Open-square roof time-to-death brake across all four exposed edges.
    const secondsToEdge = squareArenaSecondsToEdge(
      p.x, p.z, lv.x, lv.z, beltSafeArenaHalf(p.x, p.z, belt, _squareArenaHazards.arenaHalf),
    );
    if (secondsToEdge < 0.8) {
      forward *= clamp(secondsToEdge / 0.8, 0.3, 1);
    }
    if (secondsToEdge < 0.38 && Math.abs(yawDiff) > 1.05) {
      forward = -0.85;
    }
  } else if (_octagonHazards) {
    // * NPC-SELFKO-3: Classic time-to-death brake on the octagon. Wander/patrol bots
    // * held forward 1.0 off the flats (soak: 30 unforced NPC falls / 150 s).
    const apothem = _octagonHazards.arenaHalf ?? CONFIG.record.radius;
    const secondsToEdge = octagonSecondsToEdge(p.x, p.z, lv.x, lv.z, apothem - (sundialClassic ? 2.5 : 0));
    if (secondsToEdge < 0.8) {
      forward *= clamp(secondsToEdge / 0.8, 0.3, 1);
    }
    if (sundialClassic && secondsToEdge < 0.48) {
      const axis = octagonOutwardAxis(p.x, p.z);
      if (-Math.sin(currentYaw) * axis.x - Math.cos(currentYaw) * axis.z > 0) forward = -0.85;
    } else if (secondsToEdge < 0.38 && Math.abs(yawDiff) > 1.05) {
      forward = -0.85;
    }
  }
  if (!cart.aiTarget?.offZone && zoneDistance < zoneRadius + 5 && (!preview || zoneDistance <= zoneRadius)
    && now >= cart.aiAvoidanceCommitUntilMs && forward > 0) {
    // Bleed speed before entry. Never reverse a cart already sliding backwards.
    // A short ram is useful only while the opponent is ahead and still in range.
    const defending = holdingZone && cart.aiTarget?.defending && absYawDiff < 0.8;
    // A cart can still point outward after the chase ends. Brake before its
    // current velocity carries it through the rim, even with a small yaw error.
    const leaving = zoneDistance < zoneRadius
      && Math.hypot(p.x - liveZone.zoneX + lv.x * 0.45, p.z - liveZone.zoneZ + lv.z * 0.45) > zoneRadius;
    const limit = leaving ? 0 : defending ? getZonePlay(getActiveAiDifficulty()).ramSpeed : holdingZone || preview ? 0 : absYawDiff > 1.2 ? 3 : zoneDistance * 1.4;
    const along = -Math.sin(currentYaw) * lv.x - Math.cos(currentYaw) * lv.z;
    if (along > limit + 1) forward = -0.8;
    else forward = Math.min(forward, clamp((limit - along) * 0.16, 0, 1));
  }
  if (cart.aiTarget?.tactic === "guard" && !cart._aiWorkingTarget && distToTarget < 5
    && forward > 0 && now >= cart.aiAvoidanceCommitUntilMs && !isNpcNearHazardEdge(p.x, p.z)) {
    forward = Math.min(forward, Math.max(0, (distToTarget - 1) * .2));
  }
  if (_aiDeliveryTarget && forward > 0 && cart.aiDriveIntent === "chase") {
    const difficulty = getActiveAiDifficulty();
    if (difficulty === "hard") {
      // Brake for a tight pickup or return turn instead of circling the goal.
      if (absYawDiff > 0.9 && speed > 13 && distToTarget < 13
        && -Math.sin(currentYaw) * lv.x - Math.cos(currentYaw) * lv.z > 9) forward = -0.85;
    } else if (!cart.aiTarget?.intercept && cart.lifeCargoPoints > 0
      && speed > (difficulty === "easy" ? 11 : 16)) forward = 0;
  }
  return { forward, turn };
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
        const ram = resolveCartRamCollision(c1, c2);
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
    const ram = resolveCartRamCollision(a, b);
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
  _stepRoundNowMs = roundNowMs;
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
