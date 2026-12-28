import { roofDuel, roofTactic } from "./roofTactics.js";
import { SOLO_RUBBERBAND_NEUTRAL, computeSoloRubberband } from "../utils/soloRubberband.js";
import { CONFIG } from "../config.js";
import * as GameState from "../stores/gameStore.js";
import {
  AI_LEAD_DIST_CAP_M,
  applyEdgeChaseWeights,
  applyPersonalityMods,
  clampAiLeadDisplacement,
  getActiveAiDifficulty,
  getAiLeadTimeS,
  getChaseCommitMs,
  getEdgeChaseWeightMul,
  getTrailChaseMul,
  getZonePlay,
  isHardTactics,
} from "../aiDifficulty.js";
import { getRoundClockNowMs } from "../roundClock.js";
import { clamp } from "../utils.js";
import { getNpcPersonality } from "../npcNames.js";
import { rivalGoal } from "../progression/cupRivals.js";
import {
  _levelHazards,
  _octagonHazards,
  _squareArenaHazards,
  isOnSpawnBooth,
} from "../physics/arenaHazards.js";
import {
  clampAiTargetAwayFromHazards,
  clampBackroomsAiTarget,
  clampOctagonAiTarget,
  clampSquareArenaAiTarget,
  getEdgeVictimBias,
  isWideOpenRoof,
} from "./avoidance.js";
import { getArenaMap } from "./arenaMap.js";
import { GOAL_EDGE_M, GOAL_MARGIN_M } from "./driver.js";
import { botTargetPosition } from "./targets.js";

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
 * @returns {import("../utils/soloRubberband.js").SoloRubberbandFactors}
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

const AI_CAUTIOUS_MS = 8000;

/** @typedef {{ count: number, index?: number, zoneX: number, zoneZ: number, warnRemainingMs?: number|null, nextX?: number, nextZ?: number }} AiZone */

/**
 * MODE-01 Blue Light Special: the scoring-zone objective NPCs contest. Injected by gameBoot
 * from the Blue Light engine (`getBlueLightView`) so simulation keeps no import edge into
 * src/modes/. Returns the scratch view (`{ count, zoneX, zoneZ }`) or null when no zone is
 * scoring this round.
 * @type {(() => AiZone | null) | null}
 */
export let _aiZoneObjective = null;

/**
 * @param {(() => AiZone | null) | null} getter
 * @returns {void}
 */
export function setAiZoneObjective(getter) {
  _aiZoneObjective = typeof getter === "function" ? getter : null;
}

/** @type {((slotIndex:number, difficulty:string, personality?:string) => {x:number,z:number,intercept?:boolean,targetSlot?:number} | null) | null} */
export let _aiDeliveryTarget = null;

export function setAiDeliveryTarget(getter) {
  _aiDeliveryTarget = getter;
}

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
    // * Night Shift's raised banks inside the spawn ring don't trigger global caution).
    if (isOnSpawnBooth(pos)) return true;
  }
  return false;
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

export function findNearestHumanTarget(fromPos, allCarts, netSlots, slotIndex = 0) {
  let nearestPos = null;
  let humanSlot = -1;
  let nearestWeightedD2 = Infinity;
  let nearestVel = null;
  // * AI-DAY-1: difficulty-scaled intercept; planar lead clamped so proximity gates still fire.
  const leadTimeS = getAiLeadTimeS(getActiveAiDifficulty());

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
    const hp = botTargetPosition(cart);
    if (!hp || isOnSpawnBooth(hp)) continue;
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
      const edgeBias = getEdgeVictimBias(hp.x, hp.z);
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
export function ensureAiBehaviorState(cart) {
  if (cart.aiPauseUntilMs == null) cart.aiPauseUntilMs = 0;
  if (cart.aiReverseUntilMs == null) cart.aiReverseUntilMs = 0;
  if (cart.aiSteerGain == null) cart.aiSteerGain = 1.1;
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
export const AI_ZONE_HOLD_FRACTION = 0.55;
export const ZONE_CROWD_SPEED = 3; // m/s

/** The group to drive through. Ignore arrivals at speed while looking for a stalemate. */
export function zoneCrowd(cart, p, allCarts, zone, settled) {
  const radius = CONFIG.modes.blueLightSpecial.radiusM;
  let x = 0, z = 0, count = 0;
  for (const other of allCarts ?? []) {
    if (other === cart) continue;
    const op = botTargetPosition(other);
    if (!op || isOnSpawnBooth(op) || Math.abs(op.y - p.y) > 1.5
      || Math.hypot(op.x - zone.zoneX, op.z - zone.zoneZ) > (settled ? radius * 0.75 : radius)) continue;
    if (settled) {
      const v = other.body.linvel();
      if (Math.hypot(v.x, v.z) > ZONE_CROWD_SPEED) continue;
    }
    x += op.x;
    z += op.z;
    count++;
  }
  return count >= 2 ? { x: x / count, z: z / count } : null;
}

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
  // Lockdown moves every 30 seconds. Spend less of each stop off duty.
  const awayScale = cart.partTimeLockdown ? .75 : 1;
  /** @param {readonly number[]} range */
  const roll = ([min, max]) => (max > min ? min + Math.random() * (max - min) : min);
  const index = zone.index ?? 0;
  let plan = cart.aiZonePlan;
  if (!plan || plan.index !== index || nowMs < plan.madeAtMs) {
    // A bot already playing this ring has nothing to react to.
    const reactMs = cart.aiTarget?.zoneIndex === index ? 0 : roll(play.reactMs) * awayScale;
    plan = cart.aiZonePlan = { index, madeAtMs: nowMs, awayUntilMs: nowMs + reactMs, breakAtMs: null };
  }
  if (nowMs < plan.awayUntilMs) return false;
  if (inside) plan.breakAtMs ??= nowMs + roll(play.holdMs);
  if (plan.breakAtMs != null && nowMs >= plan.breakAtMs) {
    plan.awayUntilMs = nowMs + roll(play.breakMs) * awayScale;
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
 * @returns {{ x: number, z: number, aiDriveIntent: "chase" | "patrol", defending?: boolean, preview?: boolean, targetSlot?: number }}
 */
export function pickAiZoneTarget(cart, fromPos, allCarts, zone, cautious) {
  const radiusM = CONFIG.modes?.blueLightSpecial?.radiusM ?? 6.5;
  const difficulty = getActiveAiDifficulty();
  const play = getZonePlay(difficulty);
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
  const holdRadius = radiusM * AI_ZONE_HOLD_FRACTION;
  if (distance > holdRadius) {
    if (podium) return { x: 0, z: 0, aiDriveIntent: "chase" };
    return { ...clampAiTargetAwayFromHazards(zone.zoneX, zone.zoneZ, cautious), aiDriveIntent: "chase" };
  }

  const all = allCarts ?? [];
  // Keep defensive targets inside the scoring area. Lurkers only engage close intruders.
  const style = cart.aiPersonality?.name;
  const nearZone = radiusM * (style === "aggressor" ? 0.95 : style === "lurker" ? 0.4 : 0.72)
    * play.defendReach;
  let best = null;
  let targetSlot;
  let bestD2 = Infinity;
  for (let i = 0; i < all.length; i += 1) {
    const other = all[i];
    if (other === cart) continue;
    const op = botTargetPosition(other);
    if (!op) continue;
    const dzx = op.x - zone.zoneX;
    const dzz = op.z - zone.zoneZ;
    const centerD2 = dzx * dzx + dzz * dzz;
    const d2 = (op.x - fromPos.x) ** 2 + (op.z - fromPos.z) ** 2;
    if (centerD2 > nearZone * nearZone) {
      // A defender can stop farther from center than it normally defends.
      // Contest a slow neighbor sharing that same space, even in a 1v1.
      if (difficulty !== "easy" || centerD2 > holdRadius * holdRadius || d2 > holdRadius * holdRadius) continue;
      const v = other.body.linvel?.();
      if (!v || Math.hypot(v.x, v.z) > ZONE_CROWD_SPEED) continue;
    }
    if (d2 < bestD2) {
      bestD2 = d2;
      best = op;
      targetSlot = i;
    }
  }
  if (best) {
    return {
      ...(podium ? clampOctagonAiTarget(best.x, best.z, cautious, { allowPodium: true })
        : clampAiTargetAwayFromHazards(best.x, best.z, cautious, { reachOuter: true })),
      aiDriveIntent: "chase",
      defending: true,
      targetSlot,
    };
  }
  return { x: zone.zoneX, z: zone.zoneZ, aiDriveIntent: "patrol" };
}

/** The spot nearest to a cart that a bot at height `fromY` can drive to. */
function spotNear({ x, y = 0, z }, fromY) {
  const map = getArenaMap();
  return { ...map.keepInside(x, z, GOAL_MARGIN_M, fromY, GOAL_EDGE_M), y };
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
 * @returns {{ x: number, y?: number, z: number, aiDriveIntent?: "chase" | "patrol", tactic?:string, targetSlot?:number, intercept?:boolean, zoneIndex?:number, zoneHold?:boolean, offZone?:boolean, preview?:boolean, defending?:boolean, crowdSinceMs?:number }}
 */
export function pickAiTarget(cart, fromPos, allCarts, netSlots, nowMs, slotIndex = 0) {
  ensureAiBehaviorState(cart);
  const delivery = _aiDeliveryTarget?.(slotIndex, getActiveAiDifficulty(), cart.aiPersonality?.name);
  if (delivery && (delivery.targetSlot == null || botTargetPosition(allCarts?.[delivery.targetSlot]))) {
    return { x: delivery.x, z: delivery.z, aiDriveIntent: "chase", intercept: delivery.intercept, targetSlot: delivery.targetSlot };
  }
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
      return { ...spotNear(away, fromPos.y), aiDriveIntent: "patrol", offZone: true };
    }
    const target = pickAiZoneTarget(cart, fromPos, allCarts, zoneObjective, cautious);
    const zoneIndex = zoneObjective.index ?? 0;
    const goal = { ...target, zoneIndex, zoneHold: target.aiDriveIntent === "patrol" };
    // Carry the observation across normal retargets, never across a break or a ring move.
    if (cart.aiTarget?.zoneIndex === zoneIndex && cart.aiTarget.crowdSinceMs != null) {
      return { ...goal, crowdSinceMs: cart.aiTarget.crowdSinceMs };
    }
    return goal;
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
    const edgeBias = getEdgeVictimBias(humanTarget.x, humanTarget.z);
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
      return { ...spotNear(goal, fromPos.y), tactic: goal.tactic, targetSlot: goal.targetSlot,
        aiDriveIntent: goal.tactic === "guard" ? "patrol" : "chase" };
    }
  }

  const roof = roofTactic(_squareArenaHazards, cart, fromPos, allCarts, humanTarget, getActiveAiDifficulty());
  if (!isSuddenDeath && humanTarget && _squareArenaHazards?.acLaunchers?.[0]?.kind === "fan"
    && getActiveAiDifficulty() === "hard" && roof?.tactic !== "fanDodge") {
    const duel = roofDuel(cart, fromPos, allCarts, netSlots, humanTarget.humanSlot, nowMs, getArenaMap(), roof);
    if (duel) return { ...duel, ...spotNear(duel, fromPos.y) };
  }
  if (roof) return roof;

  if (roll < humanWeight && humanTarget) {
    // The driver finds its own way around, so it chases the player's real spot.
    return { ...spotNear(humanTarget, fromPos.y), aiDriveIntent: "chase", targetSlot: humanTarget.humanSlot };
  }

  const spot = roll < humanWeight + patrolWeight
    ? pickAiPatrolTarget(cautious, slotIndex) : pickAiRandomWanderTarget(fromPos, cautious, slotIndex);
  return { ...spotNear(spot, fromPos.y), aiDriveIntent: "patrol" };
}
