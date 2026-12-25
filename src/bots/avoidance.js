/**
 * Keeps the goals bots pick for themselves away from edges and obstacles, and tells how
 * close a spot is to a drop. Driving there safely is up to driver.js.
 */
import { CONFIG } from "../config.js";
import { clamp } from "../utils.js";
import { getActiveAiDifficulty, getReachOuter } from "../aiDifficulty.js";
import {
  _levelHazards,
  _octagonHazards,
  _roundArenaHazards,
  _squareArenaHazards,
  nearestSquareHole,
  squareHoleKeepOutRadius,
} from "../physics/arenaHazards.js";
import { getArenaMap } from "./arenaMap.js";

const NEAR_DROP_M = 4; // carts closer to a drop than this are worth going after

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

/**
 * Pushes an XZ point out of every active solid box keep-out (2 passes settle corners).
 *
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin=0]
 * @returns {{ x: number, z: number }}
 */
function pushPointOutOfBoxKeepOuts(x, z, extraMargin = 0) {
  const boxes = _squareArenaHazards?.boxKeepOuts;
  if (!boxes?.length) return { x, z };
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < boxes.length; i += 1) {
      const ko = boxes[i];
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

/** Night Shift's deck, where a chase covers far more ground than on the other arenas. */
export function isWideOpenRoof() {
  return (_squareArenaHazards?.arenaHalf ?? 0) > 30;
}

/**
 * Clamps a target point into the safe open-square roof and out of solid box keep-outs.
 *
 * @param {number} x
 * @param {number} z
 * @param {boolean} cautious
 * @param {{ reachOuter?: boolean }} [opts]
 * @returns {{ x: number, z: number }}
 */
export function clampSquareArenaAiTarget(x, z, cautious, opts = {}) {
  const arenaHalf = _squareArenaHazards.arenaHalf;
  const margin = cautious ? 6.5 : (opts.reachOuter ? 2.5 : 5.0);
  const maxCoord = arenaHalf - margin;
  const outX = clamp(x, -maxCoord, maxCoord);
  const outZ = clamp(z, -maxCoord, maxCoord);
  const kept = pushPointOutOfBoxKeepOuts(outX, outZ, cautious ? 0.8 : 0.3);
  return {
    x: clamp(kept.x, -maxCoord, maxCoord),
    z: clamp(kept.z, -maxCoord, maxCoord),
  };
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
 * * Regular-octagon edge metric (flats normal to the k·45° directions, matching the
 * * Sundial Station deck): a point is on the deck iff this distance ≤ the apothem.
 */
function octagonEdgeDistance(x, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  return Math.max(ax, az, (ax + az) * Math.SQRT1_2);
}

/**
 * * Open-octagon arenas: clamp a target inside the deck apothem (every edge is a kill
 * * zone, so the inset is wider than Backrooms' walled clamp) + circular keep-outs.
 */
export function clampOctagonAiTarget(x, z, cautious, opts = {}) {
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
export function clampAiTargetAwayFromHazards(x, z, cautious, opts = {}) {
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
 * AI-DAY-1: read-only edge/void proximity of a point (0..1). Used by chase-weight + solo finisher boost.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function getEdgeVictimBias(x, z) {
  const map = getArenaMap();
  const room = Math.min(map.outerFloorLeft(x, z), map.holeLeft(x, z) - map.pull);
  return clamp(1 - room / NEAR_DROP_M, 0, 1);
}
