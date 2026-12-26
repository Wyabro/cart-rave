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
  _aiDeliveryTarget,
  _aiZoneObjective,
  ensureAiBehaviorState,
  findNearestHumanTarget,
  pickAiTarget,
} from "./goals.js";
import { _scratchLinvel, _scratchPos, _scratchRot, _stepRoundNowMs } from "../physics/stepState.js";
import { _getSurfaceVelocity, _levelHazards, arenaSource, isOnSpawnBooth } from "../physics/arenaHazards.js";
import { ARRIVE_M, getArenaMap } from "./arenaMap.js";
import { canIdle, drive, pickRunUp } from "./driver.js";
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
  cart.aiNextDecisionMs = cart.aiRunUpUntilMs;
}

/**
 * Drives toward a goal that is already settled. See driver.js.
 * @param {ReturnType<typeof getArenaMap>} map
 */
function driveToGoal(map, now, cart, allCarts, netSlots, lostTarget) {
  const p = _scratchPos;
  const ring = readZone(cart, p, _aiZoneObjective?.());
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
  const isPrey = (other) => !ring.classic || feuding || netSlots?.[other.slotIndex]?.kind === "human";
  const move = drive(map, now, cart, allCarts, isPrey, ring.holding || (guarding && distance < 5), lostTarget);
  if (cart.aiPlanEscaping) return { forward: move.forward, turn: move.turn };
  let forward = easeIntoZone(cart, ring, move.forward, Math.abs(move.yawError), yawFromQuaternion(_scratchRot));
  if (guarding && distance < 5 && Math.hypot(_scratchLinvel.x, _scratchLinvel.z) > distance * 2) forward = Math.min(forward, 0);
  if (_aiDeliveryTarget && cart.lifeCargoPoints > 0 && !target.intercept
    && Math.hypot(_scratchLinvel.x, _scratchLinvel.z) > LOADED_SPEED[getActiveAiDifficulty()]) forward = Math.min(forward, 0);
  return { forward, turn: move.turn };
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
  // * arenas (Night Shift's 3.4m high roofs) don't trigger a false spawn-deck override.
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
  if (lostTarget || now >= cart.aiNextDecisionMs) {
    cart.aiTarget = pickAiTarget(cart, p, allCarts, netSlots, now, slotIndex);
    cart.aiDriveIntent = cart.aiTarget.aiDriveIntent ?? "patrol";
    const pcfg = cart.aiPersonality;
    cart.aiNextDecisionMs = nextAiDecisionMs(now, pcfg);
    const minG = pcfg?.steerGainMin ?? 1.0;
    const maxG = pcfg?.steerGainMax ?? 1.5;
    cart.aiSteerGain = minG + Math.random() * (maxG - minG);

    // * Random short stop to break up constant circling — but never freeze when a human
    // * is close or bearing down. A bot sitting idle next to a player reads as broken, and
    // * this pause was the #1 "AI stops for no reason" offender (was 14% every 0.15-0.95s).
    let allowPause = true;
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

  return driveToGoal(map, now, cart, allCarts, netSlots, lostTarget);
}
