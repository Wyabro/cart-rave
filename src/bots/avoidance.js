import { CONFIG } from "../config.js";
import { clamp } from "../utils.js";
import { getActiveAiDifficulty, getReachOuter } from "../aiDifficulty.js";
import {
  _levelAcLaunchers,
  _levelHazards,
  _octagonHazards,
  _roundArenaHazards,
  _squareArenaHazards,
  _surfaceKeepOuts,
  nearestSquareHole,
  squareHoleKeepOutRadius,
} from "../physics/arenaHazards.js";
import { getDriverMap } from "./driver.js";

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
 * @param {number} x
 * @param {number} z
 * @param {number} [extraMargin]
 * @returns {boolean}
 */
export function isInsideSquareHoleZone(x, z, extraMargin = 0) {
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
 * Gutter waypoint on the outer corner of a void's keep-out box toward the chase target.
 *
 * @param {{ x: number, z: number }} hole
 * @param {number} tx
 * @param {number} tz
 * @param {boolean} cautious
 * @returns {{ x: number, z: number }}
 */
export function gutterWaypointAroundHole(hole, tx, tz, cautious) {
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
export function routeBackroomsChaseTarget(fx, fz, tx, tz, cautious) {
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
export function zoneHoleWaypoint(px, pz, tx, tz, hole) {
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
export function nearestLevelCircularKeepOut(px, pz) {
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
export function applySquareHoleAvoidance(px, pz, lv, dir, targetX, targetZ) {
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
export function applyClassicCenterHoleAvoidance(px, pz, lv, dir) {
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
export function applyClassicOuterRimAvoidance(px, pz, lv, dir, radius = CONFIG.record.radius) {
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
export function routeClassicHoleTarget(fx, fz, tx, tz) {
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
export function applyOctagonRimAvoidance(px, pz, lv, dir, inset = 0) {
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

export const SQUARE_ARENA_RIM_BAND = 5.0;

export const BOX_KEEPOUT_AVOID_BAND = 2.6;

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
export function nearestLevelBoxKeepOut(px, pz, py) {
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
export function applySquareArenaRimAvoidance(px, pz, lv, dir, arenaHalf = _squareArenaHazards.arenaHalf) {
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
export function isWideOpenRoof() {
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
export const OCTAGON_RIM_BAND = 5.25;

export const BACKROOMS_OUTER_RIM_BAND = 2.4;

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
export function applyBackroomsOuterRimAvoidance(px, pz, lv, dir) {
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
 * * Regular-octagon edge metric (flats normal to the k·45° directions, matching the
 * * Sundial Station deck): a point is on the deck iff this distance ≤ the apothem.
 */
export function octagonEdgeDistance(x, z) {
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
  const map = getDriverMap();
  if (!map) return hardEdgeVictimBias(x, z);
  const room = Math.min(map.outerFloorLeft(x, z), map.holeLeft(x, z) - map.pull);
  return clamp(1 - room / NEAR_DROP_M, 0, 1);
}
