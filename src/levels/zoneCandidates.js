// zoneCandidates.js — MODE-01 Blue Light Special: where a scoring zone may sit.
//
// Pure geometry, no THREE. The arena owns the numbers; this module only
// proposes candidate centres and rejects the ones that would be unfair to stand in.
//
// Preferred placement: candidates sit on a ring at `candidateRingFraction × spawnRingRadius`,
// on the diagonals *between* the four spawn angles. If hazards leave fewer than two diagonals,
// a constrained angle/radius search finds full-footprint alternatives and spaces them apart.
//
// Rejections (a candidate must clear all of them):
//   - the centre hole: |centre| >= innerRadius + radiusM + clearFromHoleM
//   - the deck edge:   |centre| + radiusM + clearFromEdgeM <= recordRadius
//                      (or Chebyshev inside `arenaHalf` for a square/octagon arena)
//   - Storerooms square voids: no overlap with any `squareHoles` footprint
//   - podium / plinth keep-outs and solid box keep-outs: no overlap
//
// A level that still yields fewer than two candidates reports an explicit Classic fallback
// before play (see blueLightSpecial).

import { FAN_PULL_RADIUS } from "../physics/nightShiftFan.js";

/** @typedef {{ x: number, z: number, label: string }} ZoneCandidate */

/**
 * Compass label for a candidate centre — readable as a HUD "NEXT: NE" prompt.
 * Eight sectors from atan2, so a candidate sitting exactly on an axis (spawn-offset
 * arenas such as Night Shift) still gets a distinct label instead of colliding with
 * its neighbour in a plain sign-of-x/sign-of-z quadrant.
 * @param {number} x
 * @param {number} z
 * @returns {string}
 */
export function labelFor(x, z) {
  const SECTORS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
  const sector = Math.round(Math.atan2(z, x) / (Math.PI / 4));
  return SECTORS[((sector % 8) + 8) % 8];
}

/**
 * Chebyshev overlap test — square arenas and square voids are axis-aligned.
 * @param {number} cx
 * @param {number} cz
 * @param {number} boxX
 * @param {number} boxZ
 * @param {number} boxHalfX
 * @param {number} boxHalfZ
 * @returns {boolean}
 */
function chebyshevOverlaps(cx, cz, boxX, boxZ, boxHalfX, boxHalfZ) {
  return Math.abs(cx - boxX) < boxHalfX && Math.abs(cz - boxZ) < boxHalfZ;
}

/**
 * @param {object} params
 * @param {number} params.spawnRingRadius Current level's spawn ring radius (meters).
 * @param {number} params.spawnAngleOffset Current level's spawn angle offset (radians).
 * @param {number} params.innerRadius Current level's inner hole radius (meters).
 * @param {number} params.deckRadius Current level's record radius (meters).
 * @param {number} params.radiusM Zone radius (meters).
 * @param {number} params.candidateRingFraction Fraction of the spawn ring to sit on.
 * @param {number} params.clearFromHoleM Extra margin outside innerRadius + radiusM.
 * @param {number} params.clearFromEdgeM Extra margin inside the deck edge.
 * @param {{ arenaHalf?: number|null, squareHoles?: ReadonlyArray<{x:number,z:number}>|null,
 *   squareHalf?: number|null,
 *   acLaunchers?: ReadonlyArray<{kind:string,x:number,z:number,halfWidth:number}>|null,
 *   circularKeepOuts?: ReadonlyArray<{x:number,z:number,radius:number}>|null,
 *   boxKeepOuts?: ReadonlyArray<{x:number,z:number,hx:number,hz:number}>|null,
 *   isOnSurface?: ((x:number,z:number)=>boolean)|null,
 *   sampleFloorY?: ((x:number,z:number)=>number|null)|null } | null} [params.hazards]
 * @returns {ZoneCandidate[]} Zero to four candidates, in slot order around the ring.
 */
export function buildZoneCandidates(params) {
  const {
    spawnRingRadius,
    spawnAngleOffset = 0,
    innerRadius,
    deckRadius,
    radiusM,
    candidateRingFraction,
    clearFromHoleM = 0,
    clearFromEdgeM = 0,
    hazards = null,
  } = params ?? {};

  if (!Number.isFinite(spawnRingRadius) || !Number.isFinite(radiusM) || radiusM <= 0) return [];
  const wantedR = spawnRingRadius * (Number.isFinite(candidateRingFraction) ? candidateRingFraction : 0.55);
  if (!(wantedR > 0)) return [];

  // Night Shift inherits Classic's record radius, which would pull every ring
  // into the fan. Use the roof bounds and keep the whole zone clear of suction.
  const fan = hazards?.acLaunchers?.find((a) => a.kind === "fan" && a.x === 0 && a.z === 0);
  const hole = Number.isFinite(innerRadius) ? innerRadius : 0;
  const excluded = fan ? Math.max(hole, FAN_PULL_RADIUS, fan.halfWidth) : hole;
  const minFromOrigin = excluded + radiusM + clearFromHoleM;
  const extents = (fan && hazards?.arenaHalf != null ? [hazards.arenaHalf] : [deckRadius, hazards?.arenaHalf])
    .filter((v) => Number.isFinite(v));
  const maxFromOrigin = extents.length > 0 ? Math.min(...extents) - radiusM - clearFromEdgeM : Infinity;
  if (minFromOrigin > maxFromOrigin) return [];
  const ringR = Math.min(Math.max(wantedR, minFromOrigin), maxFromOrigin);

  /** @type {ZoneCandidate[]} */
  const out = [];

  /** @param {number} x @param {number} z @returns {boolean} */
  function isLegal(x, z) {
    // Spawn and respawn use these four positions, including on fallback searches.
    for (let slot = 0; slot < 4; slot++) {
      const angle = spawnAngleOffset + slot * Math.PI / 2;
      if (Math.hypot(x - spawnRingRadius * Math.cos(angle),
        z - spawnRingRadius * Math.sin(angle)) <= radiusM) return false;
    }
    // * Square / octagon arenas publish `arenaHalf`: a zone must be inside the deck in both axes.
    if (hazards?.arenaHalf != null) {
      if (Math.abs(x) + radiusM + clearFromEdgeM > hazards.arenaHalf) return false;
      if (Math.abs(z) + radiusM + clearFromEdgeM > hazards.arenaHalf) return false;
    }

    if (hazards?.squareHoles && hazards.squareHalf != null) {
      const need = hazards.squareHalf + radiusM + clearFromEdgeM;
      for (const hole of hazards.squareHoles) {
        if (chebyshevOverlaps(x, z, hole.x, hole.z, need, need)) return false;
      }
    }

    if (hazards?.circularKeepOuts) {
      for (const keepOut of hazards.circularKeepOuts) {
        const dx = x - keepOut.x;
        const dz = z - keepOut.z;
        const need = keepOut.radius + radiusM + clearFromEdgeM;
        if (dx * dx + dz * dz < need * need) return false;
      }
    }

    if (hazards?.boxKeepOuts) {
      for (const box of hazards.boxKeepOuts) {
        const needX = box.hx + radiusM + clearFromEdgeM;
        const needZ = box.hz + radiusM + clearFromEdgeM;
        if (chebyshevOverlaps(x, z, box.x, box.z, needX, needZ)) return false;
      }
    }

    // * Expanded keep-outs check the whole footprint analytically. Non-flat/custom arenas also
    // * publish surface predicates: sample the centre and perimeter so no part hangs over a cliff
    // * or hides under an unsampled height. The visual ring conforms to the same height function.
    if (typeof hazards?.isOnSurface === "function" || typeof hazards?.sampleFloorY === "function") {
      for (let i = 0; i <= 32; i += 1) {
        const angle = ((i - 1) * Math.PI) / 16;
        const px = i === 0 ? x : x + radiusM * Math.cos(angle);
        const pz = i === 0 ? z : z + radiusM * Math.sin(angle);
        if (typeof hazards.isOnSurface === "function" && !hazards.isOnSurface(px, pz)) return false;
        if (typeof hazards.sampleFloorY === "function" && !Number.isFinite(hazards.sampleFloorY(px, pz))) {
          return false;
        }
      }
    }
    return true;
  }

  /** @param {number} x @param {number} z @returns {void} */
  function add(x, z) {
    if (!isLegal(x, z)) return;
    for (const existing of out) {
      if (Math.hypot(existing.x - x, existing.z - z) < 0.01) return;
    }
    out.push({ x, z, label: labelFor(x, z) });
  }

  // * Preserve the original four diagonal targets on arenas where they are fair.
  for (let k = 0; k < 4; k += 1) {
    const angle = spawnAngleOffset + Math.PI / 4 + (k * Math.PI) / 2;
    add(ringR * Math.cos(angle), ringR * Math.sin(angle));
  }

  // * Corner hazards can invalidate every diagonal (Storerooms), and cacti can leave only one
  // * (Red Rock Rim). Only those broken layouts use a denser angle/radius search; healthy arenas
  // * keep their established positions and distribution.
  if (out.length < 2) {
    const searchMax = Number.isFinite(maxFromOrigin) ? maxFromOrigin : ringR;
    const radii = [ringR];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const r = minFromOrigin + (searchMax - minFromOrigin) * t;
      if (r > 0 && radii.every((existing) => Math.abs(existing - r) > 0.01)) radii.push(r);
    }

    /** @type {ZoneCandidate[]} */
    const pool = [];
    for (const r of radii) {
      for (let k = 0; k < 16; k += 1) {
        const angle = spawnAngleOffset + Math.PI / 8 + (k * Math.PI) / 8;
        const x = r * Math.cos(angle);
        const z = r * Math.sin(angle);
        if (!isLegal(x, z)) continue;
        if ([...out, ...pool].some((existing) => Math.hypot(existing.x - x, existing.z - z) < 0.01)) {
          continue;
        }
        pool.push({ x, z, label: labelFor(x, z) });
      }
    }

    // * Farthest-point selection prevents the search order from clustering all targets beside
    // * one hazard. Prefer coverage of the arena while retaining every valid original diagonal.
    while (pool.length > 0 && out.length < 4) {
      let bestIndex = 0;
      let bestDistance = -Infinity;
      for (let i = 0; i < pool.length; i += 1) {
        const candidate = pool[i];
        const nearest = out.length > 0
          ? Math.min(...out.map((existing) => Math.hypot(existing.x - candidate.x, existing.z - candidate.z)))
          : Infinity;
        if (nearest > bestDistance) {
          bestDistance = nearest;
          bestIndex = i;
        }
      }
      out.push(pool.splice(bestIndex, 1)[0]);
    }
  }

  return out;
}
