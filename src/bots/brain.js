import * as THREE from "three";
import {
  getActiveAiDifficulty,
  getRandomStopChance,
  getRunUpMs,
  getStuckWindowMs,
  getZonePlay,
  isHardTactics,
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
import {
  _getSurfaceVelocity,
  _levelHazards,
  _octagonHazards,
  _roundArenaHazards,
  _squareArenaHazards,
  _surfaceKeepOuts,
  isOnSpawnBooth,
  nearestSquareHole,
  squareHoleKeepOutRadius,
} from "../physics/arenaHazards.js";
import { ARRIVE_M } from "./arenaMap.js";
import {
  BACKROOMS_OUTER_RIM_BAND,
  BOX_KEEPOUT_AVOID_BAND,
  OCTAGON_RIM_BAND,
  SQUARE_ARENA_RIM_BAND,
  aimAcrossBelt,
  applyBackroomsOuterRimAvoidance,
  applyBoxKeepOutAvoidance,
  applyCircularKeepOutAvoidance,
  applyClassicCenterHoleAvoidance,
  applyClassicOuterRimAvoidance,
  applyOctagonRimAvoidance,
  applySquareArenaRimAvoidance,
  applySquareHoleAvoidance,
  beltSafeArenaHalf,
  boxKeepOutTangentEscape,
  circularKeepOutTangentEscape,
  clampBackroomsAiTarget,
  findBlockingSquareHole,
  findElevationWaypointForTarget,
  gutterWaypointAroundHole,
  isInsideSquareHoleZone,
  isNpcNearHazardEdge,
  isOverRaisedStage,
  nearestLevelBoxKeepOut,
  nearestLevelCircularKeepOut,
  octagonEdgeDistance,
  octagonOutwardAxis,
  octagonSecondsToEdge,
  routeAroundAcLauncher,
  routeAroundBlockingBox,
  routeBackroomsChaseTarget,
  routeClassicHoleTarget,
  shouldNpcPanicReverseSquareHole,
  squareArenaSecondsToEdge,
  squareHolePathCrosses,
  zoneHoleWaypoint,
} from "./avoidance.js";
import { canIdle, drive, getDriverMap, pickRunUp } from "./driver.js";

const _aiToTarget = new THREE.Vector3();

/** Where a bot stands relative to the live scoring ring. */
function readZone(cart, p, zone) {
  const classic = !zone?.count;
  const distance = classic ? Infinity : Math.hypot(p.x - zone.zoneX, p.z - zone.zoneZ);
  const radius = CONFIG.modes.blueLightSpecial.radiusM;
  return {
    zone,
    classic,
    distance,
    radius,
    holding: distance < radius * AI_ZONE_HOLD_FRACTION,
    preview: !classic && cart.aiTarget?.preview && zone.warnRemainingMs != null,
  };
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
 * The new driver takes over once the goal is known. See driver.js.
 * @param {NonNullable<ReturnType<typeof getDriverMap>>} map
 */
function driveByMap(map, now, cart, allCarts, netSlots) {
  const p = _scratchPos;
  const ring = readZone(cart, p, _aiZoneObjective?.());
  if (ring.classic) takeRunUp(map, now, cart);
  const target = cart.aiTarget;
  const guarding = target.tactic === "guard";
  const distance = Math.hypot(target.x - p.x, target.z - p.z);
  const ringMoved = !ring.classic && target.zoneIndex != null && (
    target.zoneIndex !== (ring.zone.index ?? 0)
    || (!ring.preview && (target.defending || target.zoneHold) && !ring.holding));
  if (ringMoved || (distance < ARRIVE_M && ring.classic && !guarding)) cart.aiNextDecisionMs = now;

  // Bots hunt players. A ring is worth clearing of anyone.
  const isPrey = (other) => !ring.classic || netSlots?.[other.slotIndex]?.kind === "human";
  const move = drive(map, now, cart, allCarts, isPrey, ring.holding || (guarding && distance < 5));
  if (cart.aiPlanEscaping) return { forward: move.forward, turn: move.turn };
  let forward = easeIntoZone(cart, ring, move.forward, Math.abs(move.yawError), yawFromQuaternion(_scratchRot));
  if (guarding && distance < 5 && Math.hypot(_scratchLinvel.x, _scratchLinvel.z) > distance * 2) forward = Math.min(forward, 0);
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

  const map = getDriverMap();
  if (now < cart.aiPauseUntilMs && (!map || canIdle(map))) {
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
    if (map || p.y < CONFIG.booth.platformY + 0.5) {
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
    if (map && (now < cart.aiReverseUntilMs || !canIdle(map))) allowPause = false;
    // Standing still on a moving belt rides it over the edge.
    if (allowPause && !belt && !_aiDeliveryTarget && !(_aiZoneObjective?.()?.count > 0) && Math.random() < getRandomStopChance(onBackrooms, getActiveAiDifficulty())) {
      cart.aiPauseUntilMs = now + (400 + Math.random() * 700);
      cart.aiLastProgressMs = now;
      // * Don't re-roll a pause the instant this one ends — commit to driving for a beat.
      cart.aiNextDecisionMs = cart.aiPauseUntilMs + (600 + Math.random() * 400);
      return { forward: 0, turn: 0 };
    }
  }

  if (map) return driveByMap(map, now, cart, allCarts, netSlots);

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

  const ring = readZone(cart, p, _aiZoneObjective?.());
  const { zone: liveZone, classic, holding: holdingZone, preview } = ring;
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
  if (now >= cart.aiAvoidanceCommitUntilMs) forward = easeIntoZone(cart, ring, forward, absYawDiff, currentYaw);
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
