import {
  getActiveAiDifficulty,
  getRandomStopChance,
  getRunUpMs,
  getZonePlay,
} from "../aiDifficulty.js";
import { clamp } from "../utils.js";
import { CONFIG } from "../config.js";
import { wrapAngleRad, yawFromQuaternion } from "../physics/cartHeading.js";
import {
  AI_ZONE_HOLD_FRACTION,
  ZONE_CROWD_SPEED,
  _aiDeliveryTarget,
  _aiZoneObjective,
  ensureAiBehaviorState,
  findNearestHumanTarget,
  pickAiTarget,
  zoneCrowd,
} from "./goals.js";
import { _scratchLinvel, _scratchPos, _scratchRot, _stepRoundNowMs } from "../physics/stepState.js";
import { _getSurfaceVelocity, _levelHazards, arenaSource, isOnSpawnBooth } from "../physics/arenaHazards.js";
import { ARRIVE_M, getArenaMap } from "./arenaMap.js";
import { canIdle, drive, GOAL_EDGE_M, GOAL_MARGIN_M, pickRunUp } from "./driver.js";
import { botTargetPosition } from "./targets.js";

/** Checkout Rush: a bot carrying bags lets go of the pedal above this speed. */
const LOADED_SPEED = Object.freeze({ easy: 13, medium: 19, hard: Infinity });

const _ringScratch = {
  zone: /** @type {any} */ (null),
  classic: true,
  distance: Infinity,
  radius: 0,
  holding: false,
  preview: false,
};

/** Where a bot stands relative to the live scoring ring. */
function readZone(cart, p, zone) {
  const classic = !zone?.count;
  const distance = classic ? Infinity : Math.hypot(p.x - zone.zoneX, p.z - zone.zoneZ);
  const radius = CONFIG.modes.blueLightSpecial.radiusM;
  _ringScratch.zone = zone;
  _ringScratch.classic = classic;
  _ringScratch.distance = distance;
  _ringScratch.radius = radius;
  _ringScratch.holding = distance < radius * AI_ZONE_HOLD_FRACTION;
  _ringScratch.preview = Boolean(!classic && cart.aiTarget?.preview && zone.warnRemainingMs != null);
  return _ringScratch;
}

/** Slows a bot so it stops inside the scoring ring instead of sliding through it. */
function easeIntoZone(cart, ring, forward, absYawDiff, currentYaw) {
  const { zone, distance, radius, holding, preview } = ring;
  const p = _scratchPos;
  const lv = _scratchLinvel;
  if (cart.aiTarget?.offZone || distance >= radius + 5 || (preview && distance > radius) || forward <= 0) return forward;
  // Bleed speed before entry. Never reverse a cart already sliding backwards.
  // A short ram is useful only while the opponent is ahead and still in range.
  const defending = holding && cart.aiTarget?.defending && absYawDiff < 0.8;
  // A cart can still point outward after the chase ends. Brake before its
  // current velocity carries it through the rim, even with a small yaw error.
  const leaving = distance < radius
    && Math.hypot(p.x - zone.zoneX + lv.x * 0.45, p.z - zone.zoneZ + lv.z * 0.45) > radius;
  const limit = leaving ? 0 : defending ? getZonePlay(getActiveAiDifficulty()).ramSpeed : holding || preview ? 0 : absYawDiff > 1.2 ? 3 : distance * 1.4;
  const along = -Math.sin(currentYaw) * lv.x - Math.cos(currentYaw) * lv.z;
  if (along > limit + 1) return -0.8;
  return Math.min(forward, clamp((limit - along) * 0.16, 0, 1));
}

/** After a ram, drive clear for a moment and come back with speed. */
function takeRunUp(map, now, cart) {
  cart.aiRunUpUntilMs ??= 0;
  const hit = now >= cart.aiRunUpUntilMs && cart.lastRamTimeMs > cart.aiRunUpUntilMs;
  if (hit) cart.aiRunUpUntilMs = now + getRunUpMs(getActiveAiDifficulty());
  const arrived = Math.hypot(cart.aiTarget.x - _scratchPos.x, cart.aiTarget.z - _scratchPos.z) < ARRIVE_M;
  if (!hit && !(now < cart.aiRunUpUntilMs && arrived)) return;
  const spot = pickRunUp(map);
  if (!spot) return;
  cart.aiTarget = { ...spot, aiDriveIntent: "patrol" };
  // Finish separating after contact before taking another swing at the player.
  if (arenaSource.hazards?.acLaunchers?.[0]?.kind === "fan" && getActiveAiDifficulty() === "hard") {
    cart.aiTarget.tactic = "roofRunUp";
  }
  cart.aiNextDecisionMs = cart.aiRunUpUntilMs;
}

const ZONE_BACK_MS = 2000;
const ZONE_CHARGE_MS = 1200;
const ZONE_RUN_OUT_M = 3;

function canStartZoneRun(now, cart, allCarts, ring) {
  const { zone } = ring;
  const duration = ZONE_BACK_MS + ZONE_CHARGE_MS;
  const warning = zone.index === zone.count - 1 ? 0 : CONFIG.modes.blueLightSpecial.warnLeadMs;
  return ring.holding && zone.remainingMs >= warning + duration
    && cart.aiZonePlan?.breakAtMs >= now + duration
    && Math.hypot(_scratchLinvel.x, _scratchLinvel.z) <= ZONE_CROWD_SPEED
    && !allCarts?.some(other => other?.aiRunUpUntilMs > now);
}

// Check the full reverse lane each tick. Leave braking room at the far end
// and keep the nose pointed at the group for a straight return.
function clearZoneRun(map, cart, allCarts, crowd, ring) {
  const p = _scratchPos;
  const yaw = yawFromQuaternion(_scratchRot);
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  const ahead = (p.x - crowd.x) * dx + (p.z - crowd.z) * dz;
  if (ahead <= 0.65 * Math.hypot(p.x - crowd.x, p.z - crowd.z)) return false;
  const back = ring.radius + ZONE_RUN_OUT_M - (p.x - ring.zone.zoneX) * dx - (p.z - ring.zone.zoneZ) * dz;
  for (const other of allCarts) {
    const op = other !== cart && botTargetPosition(other);
    if (!op || Math.abs(op.y - p.y) > 1.5) continue;
    const along = (op.x - p.x) * dx + (op.z - p.z) * dz;
    if (along > 0 && along < back + 2 && Math.abs((op.x - p.x) * dz - (op.z - p.z) * dx) < 2) return false;
  }
  if (map.floorVelocity) {
    for (let m = 0; m <= back; m++) {
      if (map.floorVelocity(p.x + dx * m, p.z + dz * m, _stepRoundNowMs)) return false;
    }
  }
  const end = { x: p.x + dx * back, z: p.z + dz * back };
  return map.floorLeft(p.x, p.z) >= GOAL_MARGIN_M + map.pull && !map.inFan(p.x, p.z)
    && map.outerFloorLeft(end.x, end.z) >= GOAL_EDGE_M
    && map.holeLeft(end.x, end.z) >= GOAL_EDGE_M + map.pull
    && map.solidLeft(end.x, end.z, p.y) >= GOAL_MARGIN_M
    && !map.inFan(end.x, end.z)
    && map.pathClear(p, end, GOAL_MARGIN_M, p.y)
    && map.pathClear(end, crowd, GOAL_MARGIN_M, p.y);
}

/** One bot leaves a settled crowd. The normal driver handles the return at full speed. */
function backOutOfZone(map, now, cart, allCarts, ring) {
  const p = _scratchPos;
  const goal = cart.aiTarget;
  const backing = goal.tactic === "zoneBack";
  const charging = goal.tactic === "zoneCharge";
  const watching = !backing && !charging;
  const { zone, distance, radius } = ring;
  const live = zone?.count && goal.zoneIndex === (zone.index ?? 0) && zone.warnRemainingMs == null
    && cart.respawnAtMs == null && !cart.isSuddenDeathSpectator && cart.fallEntryTimeMs == null
    && !cart.pendingRam && !cart.hopAirborne && !cart.isChargingBoost && now >= (cart.ramBoostActiveUntilMs ?? 0)
    && now >= cart.aiReverseUntilMs && !cart.aiPlanEscaping;
  const crowd = live && (!watching || canStartZoneRun(now, cart, allCarts, ring))
    && zoneCrowd(cart, p, allCarts, zone, watching);
  if (watching) {
    if (!crowd) {
      if (goal.crowdSinceMs != null) goal.crowdSinceMs = null;
      return false;
    }
    goal.crowdSinceMs ??= now;
    if (now - goal.crowdSinceMs < 700 || !clearZoneRun(map, cart, allCarts, crowd, ring)) return false;
    // The first eligible bot reserves the group's cooldown on the existing
    // replayed run-up timer. A respawn clears both this and the current goal.
    cart.aiRunUpUntilMs = now + 12000;
    cart.aiTarget = { ...crowd, zoneIndex: goal.zoneIndex, tactic: "zoneBack", aiDriveIntent: "recover" };
    cart.aiDriveIntent = "recover";
    cart.aiNextDecisionMs = now + ZONE_BACK_MS;
    cart.aiMotionAnchorMs = null;
    return true;
  }
  if (crowd && backing && distance >= radius + ZONE_RUN_OUT_M) {
    // Aim two metres through the group so the driver's arrival margin falls beyond it.
    const scale = 2 / Math.hypot(crowd.x - p.x, crowd.z - p.z);
    const aim = map.keepInside(crowd.x + (crowd.x - p.x) * scale, crowd.z + (crowd.z - p.z) * scale,
      GOAL_MARGIN_M, p.y, GOAL_EDGE_M);
    cart.aiTarget = { ...aim, zoneIndex: goal.zoneIndex, tactic: "zoneCharge", aiDriveIntent: "chase" };
    cart.aiDriveIntent = "chase";
    cart.aiNextDecisionMs = now + ZONE_CHARGE_MS;
    return false;
  }
  if (crowd && backing && clearZoneRun(map, cart, allCarts, crowd, ring)) return true;
  if (crowd && charging && Math.hypot(p.x - goal.x, p.z - goal.z) > ARRIVE_M) return false;

  // The group scattered, the lane closed, or the ring is moving. Replan now.
  cart.aiTarget = { x: zone?.zoneX ?? p.x, z: zone?.zoneZ ?? p.z, aiDriveIntent: "chase" };
  cart.aiNextDecisionMs = now;
  return false;
}

/**
 * Drives toward a goal that is already settled. See driver.js.
 * @param {ReturnType<typeof getArenaMap>} map
 */
function driveToGoal(map, now, cart, allCarts, netSlots, lostTarget) {
  const p = _scratchPos;
  const ring = readZone(cart, p, _aiZoneObjective?.());
  const previous = cart.aiTarget;
  if (previous.zoneIndex != null) {
    if (backOutOfZone(map, now, cart, allCarts, ring)) return { forward: -1, turn: 0 };
    if (cart.aiTarget !== previous) lostTarget = true;
  }
  if (ring.classic && !_aiDeliveryTarget && cart.aiTarget?.tactic !== "grudge") takeRunUp(map, now, cart);
  const target = cart.aiTarget;
  const guarding = target.tactic === "guard";
  const distance = Math.hypot(target.x - p.x, target.z - p.z);
  const ringMoved = !ring.classic && target.zoneIndex != null && (
    target.zoneIndex !== (ring.zone.index ?? 0)
    || (!ring.preview && (target.defending || target.zoneHold) && !ring.holding));
  if (ringMoved || (distance < ARRIVE_M && ring.classic && !guarding)) cart.aiNextDecisionMs = now;

  // Bots hunt players. A ring is worth clearing of anyone, and some Cup rivals have scores to settle.
  const feuding = target.tactic === "feud" || target.tactic === "grudge";
  const positioning = target.tactic === "roofRunUp"
    || target.tactic === "fanSetup" || target.tactic === "fanDodge" || target.tactic === "fanWait";
  const isPrey = (other) => {
    if (target.tactic === "roofDuel") return other.slotIndex === target.targetSlot;
    return !positioning && (!ring.classic || feuding || netSlots?.[other.slotIndex]?.kind === "human");
  };
  const waiting = ring.holding || (guarding && distance < 5) || target.tactic === "fanWait";
  const move = drive(map, now, cart, allCarts, isPrey, waiting, lostTarget);
  if (cart.aiPlanEscaping || target.tactic === "zoneCharge") return { forward: move.forward, turn: move.turn };
  if (target.tactic === "fanWait") {
    // Face the intended contact and coast until it is time to accelerate.
    const yaw = yawFromQuaternion(_scratchRot);
    const error = wrapAngleRad(Math.atan2(p.x - target.x, p.z - target.z) - yaw);
    const speed = -Math.sin(yaw)*_scratchLinvel.x - Math.cos(yaw)*_scratchLinvel.z;
    return { forward: speed > 3 ? -1 : 0, turn: clamp(error * 1.5, -1, 1) };
  }
  let forward = easeIntoZone(cart, ring, move.forward, Math.abs(move.yawError), yawFromQuaternion(_scratchRot));
  if (guarding && distance < 5 && Math.hypot(_scratchLinvel.x, _scratchLinvel.z) > distance * 2) forward = Math.min(forward, 0);
  if (_aiDeliveryTarget && cart.lifeCargoPoints > 0 && !target.intercept
    && Math.hypot(_scratchLinvel.x, _scratchLinvel.z) > LOADED_SPEED[getActiveAiDifficulty()]) forward = Math.min(forward, 0);
  return { forward, turn: move.turn };
}

function nextAiDecisionMs(now, personality, scale = 1) {
  const min = personality?.decisionIntervalMin ?? 300;
  const max = personality?.decisionIntervalMax ?? 800;
  const interval = (min + Math.random() * (max - min)) * scale;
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

  const map = getArenaMap();
  // Check even between scheduled decisions. A paused bot drops the goal
  // immediately and picks a new one when it starts driving again.
  const targetSlot = cart.aiTarget?.targetSlot;
  const lostTarget = !cart.aiTarget || (targetSlot != null && !botTargetPosition(allCarts?.[targetSlot]));
  if (now < cart.aiPauseUntilMs && canIdle(map)) {
    if (lostTarget) cart.aiTarget = null;
    cart.aiDriveIntent = "patrol";
    cart.aiMotionAnchorMs = null;
    const idleWobble = Math.sin(now * 0.002 + (cart.slotIndex || 0)) * 0.12;
    return { forward: 0, turn: clamp(idleWobble, -0.18, 0.18) };
  }

  const p = _scratchPos;

  // * Spawn platform: force bots to drive toward the arena center until they roll
  // * off the booth and land on the main floor. Uses isOnSpawnBooth so elevated
  // * arenas (Night Shift's raised banks) don't trigger a false spawn-deck override.
  if (isOnSpawnBooth(p)) {
    cart.aiDriveIntent = "recover";
    const dCenter = Math.hypot(p.x, p.z) || 1;
    const outX = p.x / dCenter;
    const outZ = p.z / dCenter;
    // * Classic disc: "toward center" must stop SHORT of the center hole — with the
    // * raw {0,0} target, freshly-landed bots carried a dead-center heading at speed
    // * and dove straight in (playtest 2026-07-15). Mid-annulus point on the same
    // * inbound line keeps the roll-off direction identical, minus the suicide.
    if (!arenaSource.hazards && CONFIG.record.centerHole?.enabled !== false) {
      const midR = CONFIG.record.radius * 0.55;
      cart.aiTarget = { x: outX * midR, z: outZ * midR };
    } else {
      cart.aiTarget = { x: 0, z: 0 };
    }
    cart.aiNextDecisionMs = now + 200;
    // * Still on/near the booth deck — nudge forward with a gentle random swerve
    // * so bots don't sit idle or drive in a perfect straight line off the lip.
    const yawDiff = wrapAngleRad(Math.atan2(outX, outZ) - yawFromQuaternion(_scratchRot));
    const swerve = Math.sin(now * 0.0015 + (cart.slotIndex || 0) * 1.9) * 0.25;
    return { forward: 0.85, turn: clamp(yawDiff * 0.8 + swerve, -1, 1) };
  }

  const slotIndex = cart.slotIndex || 0;
  const oldTactic = cart.aiTarget?.tactic;
  if (oldTactic === "fanWait") cart.aiMotionAnchorMs = null;
  const hit = oldTactic === "fanRam" && cart.lastRamTimeMs > (cart.aiRunUpUntilMs ?? 0);
  if (lostTarget || hit || now >= cart.aiNextDecisionMs) {
    cart.aiTarget = pickAiTarget(cart, p, allCarts, netSlots, now, slotIndex);
    cart.aiDriveIntent = cart.aiTarget.aiDriveIntent ?? "patrol";
    const pcfg = cart.aiPersonality;
    cart.aiNextDecisionMs = nextAiDecisionMs(now, pcfg, cart.cupDecisionScale);
    if (arenaSource.hazards?.acLaunchers?.[0]?.kind === "fan" && cart.aiTarget.zoneIndex == null
      && getActiveAiDifficulty() !== "easy") {
      const close = Math.hypot(p.x, p.z) < 16;
      if (close || cart.aiTarget.tactic) {
        const interval = cart.aiTarget.tactic === "fanWait" ? 50 : 150;
        cart.aiNextDecisionMs = Math.min(cart.aiNextDecisionMs, now + interval);
      }
    }
    const minG = pcfg?.steerGainMin ?? 1.0;
    const maxG = pcfg?.steerGainMax ?? 1.5;
    cart.aiSteerGain = minG + Math.random() * (maxG - minG);

    // * Random short stop to break up constant circling — but never freeze when a human
    // * is close or bearing down. A bot sitting idle next to a player reads as broken, and
    // * this pause was the #1 "AI stops for no reason" offender (was 14% every 0.15-0.95s).
    let allowPause = !cart.aiTarget.tactic?.startsWith("fan") && cart.aiTarget.tactic !== "bankRam";
    const nearHumanForPause = findNearestHumanTarget(p, allCarts, netSlots, slotIndex);
    if (nearHumanForPause) {
      const humanDist = Math.hypot(nearHumanForPause.x - p.x, nearHumanForPause.z - p.z);
      if (humanDist < 9) allowPause = false;
    }
    if (now < cart.aiReverseUntilMs || !canIdle(map)) allowPause = false;
    // Standing still on a moving belt rides it over the edge.
    if (_getSurfaceVelocity?.(cart, p, _scratchLinvel.y, _stepRoundNowMs)) allowPause = false;
    // * MODE-01: a bot idling inside a scoring zone reads as "not contesting it", so the
    // * random stop is off for the whole round while a zone is live.
    if (allowPause && !_aiDeliveryTarget && !(_aiZoneObjective?.()?.count > 0)
      && Math.random() < getRandomStopChance(_levelHazards?.arenaHalf != null, getActiveAiDifficulty())) {
      cart.aiPauseUntilMs = now + (400 + Math.random() * 700);
      // * Don't re-roll a pause the instant this one ends — commit to driving for a beat.
      cart.aiNextDecisionMs = cart.aiPauseUntilMs + (600 + Math.random() * 400);
      return { forward: 0, turn: 0 };
    }
  }

  return driveToGoal(map, now, cart, allCarts, netSlots, lostTarget || hit || (map.banked && oldTactic !== cart.aiTarget?.tactic));
}
