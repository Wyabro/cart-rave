// Night Shift skyline layout and facade data. This module creates no scene or physics objects.

export const NIGHT_SHIFT_CITY_SEED = 0x4e534331;
export const NIGHT_SHIFT_MAST_BUILDING_ID = "near-1";
export const NIGHT_SHIFT_MOON = Object.freeze({
  x: -82,
  y: 43,
  z: -235,
  radius: 26,
});
export const NIGHT_SHIFT_NEON_COLORS = Object.freeze({
  cyan: 0x36d8e8,
  violet: 0xa45cff,
  pink: 0xff3fa4,
  blue: 0x4aa8ff,
});
const NEON_KEYS = Object.freeze(Object.keys(NIGHT_SHIFT_NEON_COLORS));
export const MOON_AZIMUTH = Math.atan2(NIGHT_SHIFT_MOON.z, NIGHT_SHIFT_MOON.x);

// Orthogonal metropolitan avenue & city-block lattice:
// - Playable tower occupies [-36, 36] x [-36, 36], framed by perimeter avenues at +-51m.
// - Central cross-avenues run along x = 0 (for |z| >= 51) and z = 0 (for |x| >= 51).
// - Arterial avenues repeat every 54m outward (+-51, +-105, +-159, +-213, +-267, +-321, +-375).
// - Every city block sits cleanly between avenue curbs with cardinal 0 / 90 deg building yaws.
export const NIGHT_SHIFT_AVENUE_OFFSETS = Object.freeze([
  -375, -321, -267, -213, -159, -105, -51, 0, 51, 105, 159, 213, 267, 321, 375,
]);
const BLOCK_AXIS_CENTERS = Object.freeze([
  -348, -294, -240, -186, -132, -78, -25.5, 25.5, 78, 132, 186, 240, 294, 348,
]);
const CARDINAL_YAWS = Object.freeze([0, Math.PI / 2, Math.PI, -Math.PI / 2]);

// Five authored hero landmarks anchored on prime orthogonal blocks around the arena (clear of moon vista).
const NEAR_LANDMARKS = Object.freeze([
  Object.freeze({ landmark: "crown-mast", silhouette: "crown", bx: 25.5, bz: -132, yaw: 0, width: 34, depth: 32, roofY: 24, setbackScale: 0.62, setbackRatio: 0.58, crownHeight: 6.2, antennaHeight: 0, neonAccent: "cyan" }),
  Object.freeze({ landmark: "step-tower", silhouette: "setback", bx: -132, bz: -25.5, yaw: Math.PI / 2, width: 32, depth: 32, roofY: 32, setbackScale: 0.7, setbackRatio: 0.42, crownHeight: 0, antennaHeight: 0, neonAccent: null }),
  Object.freeze({ landmark: "wide-midrise", silhouette: "slab", bx: 25.5, bz: 132, yaw: Math.PI, width: 36, depth: 28, roofY: 11, setbackScale: 1, setbackRatio: 1, crownHeight: 0, antennaHeight: 0, neonAccent: null }),
  Object.freeze({ landmark: "twin-slab", silhouette: "slab", bx: 132, bz: 25.5, yaw: -Math.PI / 2, width: 38, depth: 26, roofY: 18, setbackScale: 1, setbackRatio: 1, crownHeight: 0, antennaHeight: 0, neonAccent: "violet" }),
  Object.freeze({ landmark: "spire", silhouette: "crown", bx: -132, bz: 78, yaw: Math.PI / 2, width: 26, depth: 26, roofY: 40, setbackScale: 0.56, setbackRatio: 0.62, crownHeight: 9.5, antennaHeight: 11, neonAccent: "blue" }),
]);

const MOON_CORRIDOR_HALF_WIDTH = 0.27;
export const STREET_GROUND_Y = -95.2;

export const STEP_TOWER_SCALES = [1, 0.74, 0.5];
const TWIN_SLAB_OFFSET = 0.28;
const TWIN_SLAB_WIDTH = 0.42;

/** @param {number} value */
function round3(value) {
  return Math.round(value * 1000) / 1000;
}

/** @param {number} seed */
export function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {number} delta */
export function angularAbs(delta) {
  const wrapped = ((delta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return Math.abs(wrapped);
}

/**
 * Maximum usable parcel span inside an orthogonal city block centered at `center` along X or Z,
 * leaving a clean >=6.6m right-of-way clearance from every avenue centerline (0, +-51, +-105...).
 *
 * @param {number} center
 */
export function getBlockLotSpan(center) {
  return Math.abs(center) < 50 ? 35.6 : 39.2;
}

/**
 * Produces the deterministic orthogonal city-block layout before any Three.js object is allocated.
 * Every building sits inside a curbed city block between avenues (0, +-51, +-105, +-159...) with
 * an exact cardinal yaw (0 / +-90 / 180 deg). Inner blocks form dense 3D street canyons below the
 * roof edge; near landmarks and mid/far downtown blocks build a 360 deg metropolitan skyline while
 * keeping low-rise waterfront blocks under the moon vista so NIGHT_SHIFT_MOON stays cleanly framed.
 *
 * @param {number} [seed]
 */
export function createNightShiftCityPlan(seed = NIGHT_SHIFT_CITY_SEED) {
  const random = makeRng(seed);
  const buildings = [];
  const occupiedLandmarkBlocks = new Set(NEAR_LANDMARKS.map((item) => `${item.bx},${item.bz}`));

  // 1. Five authored near hero landmarks on prime orthogonal blocks.
  for (const [index, spec] of NEAR_LANDMARKS.entries()) {
    buildings.push(Object.freeze({
      id: `near-${index + 1}`,
      band: "near",
      landmark: spec.landmark,
      detail: "core",
      x: round3(spec.bx),
      z: round3(spec.bz),
      blockX: spec.bx,
      blockZ: spec.bz,
      yaw: round3(spec.yaw),
      width: round3(spec.width),
      depth: round3(spec.depth),
      roofY: round3(spec.roofY),
      bottomY: STREET_GROUND_Y - 2.4,
      silhouette: spec.silhouette,
      setbackScale: spec.setbackScale,
      setbackRatio: spec.setbackRatio,
      crownHeight: spec.crownHeight,
      antennaHeight: spec.antennaHeight,
      neonAccent: spec.neonAccent,
    }));
  }

  // 2. Enumerate orthogonal city blocks outward across the metropolitan grid.
  const candidateBlocks = [];
  for (const bx of BLOCK_AXIS_CENTERS) {
    for (const bz of BLOCK_AXIS_CENTERS) {
      if (Math.abs(bx) < 50 && Math.abs(bz) < 50) continue;
      if (occupiedLandmarkBlocks.has(`${bx},${bz}`)) continue;
      const dist = Math.hypot(bx, bz);
      if (dist > 398) continue;
      candidateBlocks.push({ bx, bz, dist });
    }
  }
  candidateBlocks.sort((a, b) => (a.dist - b.dist) || (a.bx - b.bx) || (a.bz - b.bz));

  let midIndex = 0;
  let farIndex = 0;
  let coreMidQuota = 36;

  for (const block of candidateBlocks) {
    const { bx, bz, dist } = block;
    const angle = Math.atan2(bz, bx);
    const inMoonCorridor = angularAbs(angle - MOON_AZIMUTH) < MOON_CORRIDOR_HALF_WIDTH;
    const isInnerCanyon = Math.max(Math.abs(bx), Math.abs(bz)) <= 80;
    const band = dist <= 232 ? "mid" : "far";
    const spanX = getBlockLotSpan(bx);
    const spanZ = getBlockLotSpan(bz);

    if (dist > 335 && random() < 0.24) continue;

    // Subdivide ~45% of inner/mid blocks into 2 side-by-side orthogonal parcels separated by a
    // 3.4m service alley so city blocks have authentic multi-building urban density.
    const canSubdivide = dist <= 215 && !inMoonCorridor;
    const subdivide = canSubdivide && random() < (isInnerCanyon ? 0.58 : 0.42);
    const splitAlongX = spanX >= spanZ ? random() < 0.72 : random() < 0.28;
    const parcelCount = subdivide ? 2 : 1;

    for (let parcel = 0; parcel < parcelCount; parcel += 1) {
      const alley = 3.4;
      const lotW = subdivide && splitAlongX ? (spanX - alley) * 0.5 : spanX;
      const lotD = subdivide && !splitAlongX ? (spanZ - alley) * 0.5 : spanZ;
      const sign = parcel === 0 ? -1 : 1;
      const px = subdivide && splitAlongX ? bx + sign * ((lotW + alley) * 0.5) : bx;
      const pz = subdivide && !splitAlongX ? bz + sign * ((lotD + alley) * 0.5) : bz;

      const yaw = CARDINAL_YAWS[Math.floor(random() * CARDINAL_YAWS.length)];
      const rotated90 = Math.abs(Math.sin(yaw)) > 0.5;
      const maxLocalW = rotated90 ? lotD : lotW;
      const maxLocalD = rotated90 ? lotW : lotD;
      const fillW = band === "far" ? 0.78 + random() * 0.18 : 0.76 + random() * 0.20;
      const fillD = band === "far" ? 0.76 + random() * 0.18 : 0.74 + random() * 0.22;
      const width = Math.max(13.5, maxLocalW * fillW);
      const depth = Math.max(13.5, maxLocalD * fillD);

      const clusterWave = 0.5 + 0.5 * Math.sin(bx * 0.021 + 0.7) * Math.cos(bz * 0.019 - 0.4);
      let roofY;
      if (inMoonCorridor) {
        roofY = -42 + random() * 20;
      } else if (isInnerCanyon) {
        roofY = -30 + random() * 22.5;
      } else if (band === "mid") {
        const isHighRise = random() < (0.56 + 0.22 * clusterWave);
        roofY = isHighRise
          ? -3 + random() * 29 * (0.65 + 0.35 * clusterWave)
          : -28 + random() * 20;
      } else {
        const taper = Math.max(0.32, 1 - Math.max(0, dist - 255) / 195);
        const isTower = random() < 0.52;
        roofY = isTower
          ? (-10 + random() * 34) * taper - (1 - taper) * 14
          : -42 + random() * 24 * taper;
      }

      const silhouetteRoll = random();
      const silhouette = inMoonCorridor || roofY < -18
        ? (silhouetteRoll < 0.62 ? "slab" : "setback")
        : (silhouetteRoll < 0.26 ? "slab" : silhouetteRoll < 0.74 ? "setback" : "crown");

      const useCore = band === "mid"
        && !inMoonCorridor
        && coreMidQuota > 0
        && parcel === 0
        && (isInnerCanyon ? random() < 0.52 : roofY > -4);
      if (useCore) coreMidQuota -= 1;

      const neonChance = inMoonCorridor ? 0 : (band === "mid" && roofY > -8 ? 0.14 : 0.06);
      const neonAccent = random() < neonChance
        ? NEON_KEYS[Math.floor(random() * NEON_KEYS.length)]
        : null;

      const nextNum = band === "mid" ? ++midIndex : ++farIndex;
      buildings.push(Object.freeze({
        id: `${band}-${nextNum}`,
        band,
        landmark: null,
        detail: useCore ? "core" : "extended",
        x: round3(px),
        z: round3(pz),
        blockX: bx,
        blockZ: bz,
        yaw: round3(yaw),
        width: round3(width),
        depth: round3(depth),
        roofY: round3(roofY),
        bottomY: STREET_GROUND_Y - (band === "far" ? 18 : 2.4),
        silhouette,
        setbackScale: round3(0.60 + random() * 0.18),
        setbackRatio: round3(0.56 + random() * 0.18),
        crownHeight: silhouette === "crown" ? round3(3.4 + random() * 3.2) : 0,
        antennaHeight: silhouette === "crown" && roofY > 2 && random() < 0.48
          ? round3(4.5 + random() * 6.5)
          : 0,
        neonAccent,
      }));
    }
  }

  return Object.freeze({
    seed: seed >>> 0,
    buildings: Object.freeze(buildings),
    bandCounts: Object.freeze({
      near: buildings.filter((building) => building.band === "near").length,
      mid: buildings.filter((building) => building.band === "mid").length,
      far: buildings.filter((building) => building.band === "far").length,
    }),
    lowBuildingCount: buildings.filter((building) => building.detail === "core").length,
  });
}

/** @param {ReturnType<typeof createNightShiftCityPlan>["buildings"][number]} building */
export function getLandmarkSections(building) {
  if (building.landmark !== "twin-slab") return [building];
  const offset = building.width * TWIN_SLAB_OFFSET;
  return [-1, 1].map((side) => ({
    ...building,
    x: building.x + side * Math.cos(building.yaw) * offset,
    z: building.z - side * Math.sin(building.yaw) * offset,
    width: building.width * TWIN_SLAB_WIDTH,
  }));
}

/**
 * Return all four faces at this height so windows and signs follow the building setbacks.
 *
 * @param {ReturnType<typeof createNightShiftCityPlan>["buildings"][number]} building
 * @param {number} y
 * @param {number} surfaceOffset
 */
function getPerimeterFacadeFrames(building, y, surfaceOffset) {
  const totalHeight = building.roofY - building.bottomY;
  const setbackY = building.bottomY + totalHeight * building.setbackRatio;
  let massScale = 1;
  if (building.landmark === "step-tower") {
    const tier = Math.floor((y - building.bottomY) / totalHeight * STEP_TOWER_SCALES.length);
    massScale = STEP_TOWER_SCALES[Math.min(STEP_TOWER_SCALES.length - 1, Math.max(0, tier))];
  } else if (building.silhouette !== "slab" && y >= setbackY) {
    massScale = building.setbackScale;
  }
  const halfWidth = building.width * massScale * 0.5;
  const halfDepth = building.depth * massScale * 0.5;
  const cos = Math.cos(building.yaw);
  const sin = Math.sin(building.yaw);
  const localX = { x: cos, z: -sin };
  const localZ = { x: sin, z: cos };
  const faces = [
    { normalX: localX.x, normalZ: localX.z, halfNormal: halfWidth, faceWidth: halfDepth * 2 },
    { normalX: -localX.x, normalZ: -localX.z, halfNormal: halfWidth, faceWidth: halfDepth * 2 },
    { normalX: localZ.x, normalZ: localZ.z, halfNormal: halfDepth, faceWidth: halfWidth * 2 },
    { normalX: -localZ.x, normalZ: -localZ.z, halfNormal: halfDepth, faceWidth: halfWidth * 2 },
  ];
  return faces.map((face) => ({
    x: building.x + face.normalX * (face.halfNormal + surfaceOffset),
    z: building.z + face.normalZ * (face.halfNormal + surfaceOffset),
    yaw: Math.atan2(face.normalX, face.normalZ),
    faceWidth: face.faceWidth,
  }));
}

/** @param {number} r @param {number} g @param {number} b */
function rgbToHex(r, g, b) {
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

/** @param {ReturnType<typeof createNightShiftCityPlan>} plan */
export function buildWindowBuffers(plan) {
  /** @type {Array<{ x: number, y: number, z: number, yaw: number, width: number, height: number, depth: number, color: number }>} */
  const core = [];
  /** @type {typeof core} */
  const extended = [];
  const random = makeRng(plan.seed ^ 0xbb67ae85);

  for (const building of plan.buildings.flatMap(getLandmarkSections)) {
    if (building.silhouette === "slab" && !building.landmark) continue;
    const specs = building.detail === "core" ? core : extended;
    const cool = random() < 0.42;
    const brightness = building.detail === "core" ? 0.62 + random() * 0.22 : 0.44 + random() * 0.18;
    const color = rgbToHex(
      brightness * (cool ? 0.64 : 1.0),
      brightness * (cool ? 0.86 : 0.85),
      brightness * (cool ? 1.0 : 0.54),
    );
    // Four storey bands at 3.1m pitch instead of one 0.42m strip: a single band under the cornice
    // is 1-3px at the 132-398m skyline standoff and reads as one glowing wire per block.
    for (let row = 0; row < 4; row += 1) {
      const bandY = building.roofY - 1.35 - row * 3.1;
      for (const face of getPerimeterFacadeFrames(building, bandY, 0.05)) {
        // getPerimeterFacadeFrames derives the outward normal from the yaw it returns, so keep only
        // the two faces whose normal points back at the arena: the far pair is never in view from
        // the roof and cost the same instance slots.
        if (Math.sin(face.yaw) * -building.x + Math.cos(face.yaw) * -building.z <= 0) continue;
        specs.push({
          x: face.x,
          y: bandY,
          z: face.z,
          yaw: face.yaw,
          width: face.faceWidth * 0.88,
          height: 0.42,
          depth: 0.10,
          color,
        });
      }
    }
  }

  // The arena's own tower needs occupied floors below the roof. These four facade grids make
  // the drop legible from the chase camera instead of reading as one unbroken black slab.
  const towerFaces = [
    { axis: "x", fixed: 36.45, yaw: Math.PI / 2 },
    { axis: "x", fixed: -36.45, yaw: -Math.PI / 2 },
    { axis: "z", fixed: 36.45, yaw: 0 },
    { axis: "z", fixed: -36.45, yaw: Math.PI },
  ];
  for (const face of towerFaces) {
    for (let row = 0; row < 14; row += 1) {
      for (let column = 0; column < 12; column += 1) {
        if (random() > 0.58) continue;
        const across = -30 + column * 5.4;
        const y = -8 - row * 5.8;
        const brightness = 0.6 + random() * 0.4;
        const cool = random() < 0.18;
        core.push({
          x: face.axis === "x" ? face.fixed : across,
          y,
          z: face.axis === "z" ? face.fixed : across,
          yaw: face.yaw,
          width: 2.0,
          height: 2.6,
          depth: 0.18,
          color: rgbToHex(
            brightness * (cool ? 0.6 : 1),
            brightness * (cool ? 0.82 : 0.8),
            brightness * (cool ? 1 : 0.38),
          ),
        });
      }
    }
  }
  return { core, extended };
}

/** @param {ReturnType<typeof createNightShiftCityPlan>} plan */
export function buildNeonSignSpecs(plan) {
  const core = [];
  const extended = [];
  for (const building of plan.buildings) {
    if (!building.neonAccent) continue;
    // Sleek 4-sided architectural crown parapet LED cove trim tucked cleanly beneath the roof
    // cornice (replaces giant solid colored bricks stuck over mid-wall office windows).
    const y = building.roofY - 0.26;
    const specs = building.detail === "core" ? core : extended;
    const color = NIGHT_SHIFT_NEON_COLORS[building.neonAccent];
    for (const section of getLandmarkSections(building)) {
      for (const face of getPerimeterFacadeFrames(section, y, 0.06)) {
        specs.push({
          x: face.x,
          y,
          z: face.z,
          yaw: face.yaw,
          width: face.faceWidth * 0.96,
          height: 0.28,
          depth: 0.12,
          color,
        });
      }
    }
  }
  return { core, extended };
}
