import * as THREE from "three";
import { CONFIG } from "../config.js";
import { isOnSpawnBooth } from "../physics/arenaHazards.js";
import { yawFromQuaternion } from "../physics/cartHeading.js";
import { setForwardRightFromYaw } from "../simulation.js";
import { clamp } from "../utils.js";
import {
  boostSegmentExitsBackrooms,
  boostSegmentExitsClassicDisc,
  boostSegmentExitsOctagon,
  boostSegmentExitsSquareArena,
  findBlockingSquareHole,
  getEdgeVictimBias,
} from "./avoidance.js";
import { getDriverMap } from "./driver.js";

const BOOST_MARGIN_M = 1.5;
const HOP_CLEAR_S = 0.95; // time in the air, and a moment to brake after landing

const _npcChargeFwd = new THREE.Vector3();
const _npcChargeRight = new THREE.Vector3();

/**
 * Returns a conservative target point for the dangerous opening of an NPC boost.
 * The cart keeps steering after this point, but six metres was too short to stop an
 * escape/recovery boost from entering a death rim before the AI could turn back.
 */
function npcBoostRunwayEndpoint(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-6) return null;
  // * About 0.7 s at boosted top speed: long enough to cover the launch danger,
  // * short enough that an inward attack on the 26.4 m Classic floor remains valid.
  const runwayM = Math.max(12, Math.min(20, CONFIG.cart.ramBoost.boostedMaxSpeed * 0.7));
  const runDistance = Math.max(distance, runwayM);
  return {
    x: from.x + (dx / distance) * runDistance,
    z: from.z + (dz / distance) * runDistance,
  };
}

export function npcBoostPathIsUnsafe(from, to) {
  const runwayEnd = npcBoostRunwayEndpoint(from, to);
  if (!runwayEnd) return true;
  const map = getDriverMap();
  if (map) {
    return map.outerFloorLeft(runwayEnd.x, runwayEnd.z) < BOOST_MARGIN_M
      || !map.pathClear(from, runwayEnd, BOOST_MARGIN_M, from.y);
  }
  if (findBlockingSquareHole(from.x, from.z, runwayEnd.x, runwayEnd.z, 0.6)) return true;

  if (CONFIG.record.centerHole?.enabled !== false) {
    const holeLip = CONFIG.record.innerRadius + (CONFIG.record.physics?.holeClearance ?? 0.45);
    const minClear = holeLip + 1.5;
    const abX = runwayEnd.x - from.x;
    const abZ = runwayEnd.z - from.z;
    const abLenSq = abX * abX + abZ * abZ;
    if (abLenSq > 1e-8) {
      const t = clamp((-from.x * abX - from.z * abZ) / abLenSq, 0, 1);
      if (Math.hypot(from.x + t * abX, from.z + t * abZ) < minClear) return true;
    } else if (Math.hypot(from.x, from.z) < minClear) {
      return true;
    }
  }

  return Boolean(
    boostSegmentExitsClassicDisc(from.x, from.z, runwayEnd.x, runwayEnd.z, 1.25)
    || boostSegmentExitsOctagon(from.x, from.z, runwayEnd.x, runwayEnd.z, 1.25)
    || boostSegmentExitsSquareArena(from.x, from.z, runwayEnd.x, runwayEnd.z, from.y ?? 0, 1.5)
    || boostSegmentExitsBackrooms(from.x, from.z, runwayEnd.x, runwayEnd.z, 1.5),
  );
}

/** Would a hop right now come down past an edge? Neither pedal nor wheel does much in the air. */
export function npcHopIsUnsafe(from, velocity) {
  const map = getDriverMap();
  return map != null && map.secondsToDrop(from.x, from.z, velocity.x, velocity.z, HOP_CLEAR_S) < Infinity;
}

function npcChargeTarget(npc, carts) {
  const targetIndex = npc.npcBoostChargeTargetSlotIndex;
  return Number.isInteger(targetIndex) ? carts?.[targetIndex] ?? null : null;
}

export const NPC_TARGET_MAX_VERTICAL_DELTA_M = 2.0;

function npcChargeTargetIsLiveOnFloor(target, npcY = null) {
  if (!target?.body || target.respawnAtMs != null || target.isSuddenDeathSpectator) return false;
  const tp = target.body.translation();
  if (tp.y < CONFIG.fall.yThreshold) return false;
  if (isOnSpawnBooth(tp)) return false;
  if (npcY != null && Math.abs(tp.y - npcY) > NPC_TARGET_MAX_VERTICAL_DELTA_M) return false;
  return true;
}

function canContinueNpcChargedAttack(npc, carts) {
  if (!npc?.body) return false;
  const p = npc.body.translation();
  const target = npcChargeTarget(npc, carts);
  if (!npcChargeTargetIsLiveOnFloor(target, p.y)) return false;
  const op = target.body.translation();
  const dist = Math.hypot(op.x - p.x, op.z - p.z);
  const ncfg = CONFIG.cart.ramBoost.npc;
  if (dist < ncfg.minTargetDistance || dist > ncfg.maxTargetDistance) return false;
  if (getEdgeVictimBias(p.x, p.z) >= (ncfg.finisherEdgeBiasMin ?? 0.35)) return false;
  return !npcBoostPathIsUnsafe(p, op);
}

function npcAbortBurstIsAllowed(npc, carts) {
  if (!npc?.body) return false;
  const p = npc.body.translation();
  if (!npcChargeTargetIsLiveOnFloor(npcChargeTarget(npc, carts), p.y)) return false;
  const ncfg = CONFIG.cart.ramBoost.npc;
  if (getEdgeVictimBias(p.x, p.z) >= (ncfg.finisherEdgeBiasMin ?? 0.35)) return false;
  // * Burst impulse uses body yaw (`_forward`), not steer dir or last target XZ.
  const yaw = yawFromQuaternion(npc.body.rotation());
  setForwardRightFromYaw(yaw, _npcChargeFwd, _npcChargeRight);
  if (_npcChargeFwd.lengthSq() < 1e-8) return false;
  const headingEnd = { x: p.x + _npcChargeFwd.x, z: p.z + _npcChargeFwd.z };
  return !npcBoostPathIsUnsafe(p, headingEnd);
}

/**
 * Host NPC charge overlay for getAiAxis.
 * Keep holding while the locked target is still a legal ram; abort-burst only for a
 * live floor target whose cart-yaw runway is clear; otherwise hard-cancel.
 *
 * @param {any} npc
 * @param {any[]|null|undefined} carts
 * @returns {{ boostHeld: boolean, boostCancel?: boolean } | null}
 */
export function resolveNpcChargeHold(npc, carts) {
  if (!npc?.isChargingBoost || npc.npcBoostChargeTargetSlotIndex == null) return null;
  if (canContinueNpcChargedAttack(npc, carts)) return { boostHeld: true };
  if (npcAbortBurstIsAllowed(npc, carts)) return { boostHeld: false };
  return { boostHeld: false, boostCancel: true };
}
