import { CONFIG } from "../config.js";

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
 *   suctionBand?: number,
 *   circularKeepOuts?: {
 *     x: number, z: number, radius: number, margin?: number,
 *     solid?: boolean, wall?: boolean,
 *   }[],
 *   acLaunchers?: readonly any[],
 * } | null}
 */
export let _levelHazards = null;

/** @type {readonly any[] | null} */
export let _levelAcLaunchers = null;

/** @type {{ arenaHalf?: number, circularKeepOuts?: Array<{ x: number, z: number, radius: number, margin?: number, wall?: boolean }> } | null} */
export let _roundArenaHazards = null;

/** @type {((cart: any, position: { x: number, y?: number, z: number }, verticalSpeed: number, roundNowMs?: number) => { x: number, z: number } | null) | null} */
export let _getSurfaceVelocity = null;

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
export let _octagonHazards = null;

/**
 * Open-square arena hazard descriptor (e.g. Night Shift rooftop): all four outer edges
 * are kill drops, plus optional axis-aligned solid `boxKeepOuts` (walls,
 * ground props, corner spawn supports).
 *
 * @type {{
 *   arenaHalf?: number,
 *   boxKeepOuts?: readonly {
 *     x: number, z: number, hx: number, hz: number,
 *     margin?: number, maxY?: number, solid?: boolean, wall?: boolean,
 *   }[],
 *   acLaunchers?: readonly any[],
 *   hasSpawnBooths?: boolean,
 *   isHighGround?: (x: number, z: number) => boolean,
 * } | null}
 */
export let _squareArenaHazards = null;

/** The loaded arena's own descriptor. A new object each time an arena loads. */
export let arenaSource = { hazards: /** @type {any} */ (null), levelId: /** @type {string | null} */ (null) };

/**
 * Classifies a level's hazard descriptor. Physics and the bots both read the result.
 *
 * @param {any} hazards The descriptor given to `setLevelHazards`, or `null` for Classic Record.
 * @param {string | null} [levelId]
 * @returns {void}
 */
export function setArenaHazards(hazards, levelId = null) {
  arenaSource = { hazards, levelId };
  _getSurfaceVelocity = hazards?.getSurfaceVelocity ?? null;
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
 * True when a position sits on arena high ground (Sundial's center podium or a Night Shift
 * bank deck at y >= 2.8m). Used at ram time to credit the HIGH GROUND scoring bonus.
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
  return y >= 2.8 && !!_squareArenaHazards?.isHighGround?.(x, z);
}

/**
 * Chebyshev keep-out radius around each square void (hole half + AI margin).
 *
 * @param {number} [extraMargin]
 * @returns {number}
 */
export function squareHoleKeepOutRadius(extraMargin = 0) {
  return _levelHazards.half + _levelHazards.avoidMargin + extraMargin;
}

/**
 * @param {number} px
 * @param {number} pz
 * @returns {{ cheb: number, hole: { x: number, z: number } }}
 */
export function nearestSquareHole(px, pz) {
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

// Night Shift has a continuous riding surface *and* floating corner booths.
// Only levels without booths (Red Rock Rim) spawn on the terrain itself.
export function usesSurfaceSpawns() {
  return !!arenaSource.hazards?.sampleDriveSurface && !arenaSource.hazards.hasSpawnBooths;
}

/**
 * True when a cart pose is on a spawn booth deck (height AND spawn-ring XZ).
 * Height alone is not enough: Night Shift high roofs sit above platformY - 0.5.
 * Red Rock Rim has no booths, and its shoulders rise to that height out at the ring.
 *
 * @param {{ x?: number, y?: number, z?: number } | null | undefined} pos
 * @returns {boolean}
 */
export function isOnSpawnBooth(pos) {
  if (!pos || pos.y <= CONFIG.booth.platformY - 0.5 || usesSurfaceSpawns()) return false;
  if (_squareArenaHazards?.hasSpawnBooths) {
    // Four identical diagonal booths. Fold into the first quadrant, then
    // rotate into deck space so a jump crossing the same radius stays airborne.
    const x = Math.abs(pos.x), z = Math.abs(pos.z);
    const along = (x + z) * Math.SQRT1_2 - CONFIG.cart.spawnRingRadius;
    const across = (x - z) * Math.SQRT1_2;
    return pos.y >= CONFIG.booth.platformY + CONFIG.booth.platformThickness / 2
      && pos.y <= CONFIG.cart.spawnHeight + 0.1
      && Math.abs(along) <= CONFIG.booth.platformDepth / 2
      && Math.abs(across) <= CONFIG.booth.platformWidth / 2;
  }
  const dist = Math.hypot(pos.x, pos.z);
  const boothInnerR =
    CONFIG.cart.spawnRingRadius - CONFIG.booth.platformDepth / 2 - 0.5;
  return dist >= boothInnerR;
}
