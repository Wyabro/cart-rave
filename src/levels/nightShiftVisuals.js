// nightShiftVisuals.js — deterministic, visual-only architecture for Night Shift.

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { sampleArenaReactive } from "./arenaReactiveLights.js";
import { getWebGpuTsl } from "../scene.js";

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
const MOON_AZIMUTH = Math.atan2(NIGHT_SHIFT_MOON.z, NIGHT_SHIFT_MOON.x);
const SKYLINE_CORE_PALETTE = Object.freeze([0x6b7c96, 0x838b99, 0x4f6380, 0x5c667a, 0x7c7b85]);
const SKYLINE_EXTENDED_PALETTE = Object.freeze([0x3e4b66, 0x344059, 0x47526d, 0x2f3952]);
const LANDMARK_CROWN_COLOR = 0x2a4556;
const LANDMARK_CORNICE_COLOR = 0x3b485b;
const NIGHT_SHIFT_HORIZON_COLOR = 0x0b1936;
const NIGHT_SHIFT_ABYSS_COLOR = 0x000002;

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
const STREET_GROUND_Y = -95.2;
const TOWER_BOTTOM_Y = -96;
const TOWER_HALF_SIZE = 36;
const FACADE_THICKNESS = 0.8;
const MAST_HEIGHT = 20;
const STEP_TOWER_SCALES = [1, 0.74, 0.5];
const TWIN_SLAB_OFFSET = 0.28;
const TWIN_SLAB_WIDTH = 0.42;

const MARQUEE_GLYPHS = {
  N: ["10001", "11001", "10101", "10011", "10001"],
  I: ["11111", "00100", "00100", "00100", "11111"],
  G: ["01111", "10000", "10111", "10001", "01111"],
  H: ["10001", "10001", "11111", "10001", "10001"],
  T: ["11111", "00100", "00100", "00100", "00100"],
  S: ["01111", "10000", "01110", "00001", "11110"],
  F: ["11111", "10000", "11110", "10000", "10000"],
  E: ["11111", "10000", "11110", "10000", "11111"],
  R: ["11110", "10001", "11110", "10100", "10011"],
  V: ["10001", "10001", "10001", "01010", "00100"],
  C: ["01111", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "11110"],
  A: ["01110", "10001", "11111", "10001", "10001"],
  B: ["11110", "10001", "11110", "10001", "11110"],
};

/** @param {number} value */
function round3(value) {
  return Math.round(value * 1000) / 1000;
}

/** @param {number} seed */
function makeRng(seed) {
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
function angularAbs(delta) {
  const wrapped = ((delta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return Math.abs(wrapped);
}

/**
 * Maximum usable parcel span inside an orthogonal city block centered at `center` along X or Z,
 * leaving a clean >=6.6m right-of-way clearance from every avenue centerline (0, +-51, +-105...).
 *
 * @param {number} center
 */
function getBlockLotSpan(center) {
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
function getBuildingBodyColor(building) {
  let hash = 0;
  for (let i = 0; i < building.id.length; i += 1) {
    hash = (hash * 31 + building.id.charCodeAt(i)) >>> 0;
  }
  const palette = building.detail === "core" ? SKYLINE_CORE_PALETTE : SKYLINE_EXTENDED_PALETTE;
  return palette[hash % palette.length];
}

/**
 * @param {ReturnType<typeof createNightShiftCityPlan>["buildings"][number]} building
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} width
 * @param {number} height
 * @param {number} depth
 * @param {number} [color]
 */
function massBox(building, x, y, z, width, height, depth, color) {
  return {
    x,
    y,
    z,
    yaw: building.yaw,
    width,
    height,
    depth,
    color: color ?? getBuildingBodyColor(building),
  };
}

/** @param {ReturnType<typeof createNightShiftCityPlan>["buildings"][number]} building */
function getLandmarkSections(building) {
  if (building.landmark !== "twin-slab") return [building];
  const offset = building.width * TWIN_SLAB_OFFSET;
  return [-1, 1].map((side) => ({
    ...building,
    x: building.x + side * Math.cos(building.yaw) * offset,
    z: building.z - side * Math.sin(building.yaw) * offset,
    width: building.width * TWIN_SLAB_WIDTH,
  }));
}

/** @param {ReturnType<typeof createNightShiftCityPlan>["buildings"][number]} building */
function compileBuildingMasses(building) {
  const totalHeight = building.roofY - building.bottomY;
  const midY = (building.roofY + building.bottomY) / 2;
  const bodyColor = getBuildingBodyColor(building);
  const shafts = [];
  const trim = [];

  if (building.landmark === "twin-slab") {
    for (const section of getLandmarkSections(building)) {
      shafts.push(massBox(section, section.x, midY, section.z, section.width, totalHeight, section.depth));
      trim.push(massBox(section, section.x, section.roofY + 0.45, section.z,
        section.width * 1.03, 0.9, section.depth * 1.03, LANDMARK_CORNICE_COLOR));
    }
    return { shafts, trim };
  }

  if (building.landmark === "wide-midrise") {
    shafts.push(massBox(building, building.x, midY, building.z, building.width, totalHeight, building.depth));
    trim.push(massBox(
      building,
      building.x,
      building.roofY + 1.1,
      building.z,
      building.width * 1.04,
      2.2,
      building.depth * 1.04,
      LANDMARK_CORNICE_COLOR,
    ));
    return { shafts, trim };
  }

  if (building.landmark === "step-tower") {
    const slice = totalHeight / STEP_TOWER_SCALES.length;
    for (const [index, scale] of STEP_TOWER_SCALES.entries()) {
      shafts.push(massBox(
        building,
        building.x,
        building.bottomY + slice * (index + 0.5),
        building.z,
        building.width * scale,
        slice,
        building.depth * scale,
      ));
      trim.push(massBox(
        building,
        building.x,
        building.bottomY + slice * (index + 1) + 0.35,
        building.z,
        building.width * scale * 1.03,
        0.7,
        building.depth * scale * 1.03,
        LANDMARK_CORNICE_COLOR,
      ));
    }
    return { shafts, trim };
  }

  if (building.silhouette === "slab") {
    shafts.push(massBox(building, building.x, midY, building.z, building.width, totalHeight, building.depth));
    trim.push(massBox(
      building,
      building.x,
      building.roofY + 0.45,
      building.z,
      building.width * 1.03,
      0.9,
      building.depth * 1.03,
      LANDMARK_CORNICE_COLOR,
    ));
    if (building.band !== "far") {
      const cos = Math.cos(building.yaw);
      const sin = Math.sin(building.yaw);
      const mechDx = building.width * 0.14;
      const mechDz = -building.depth * 0.10;
      trim.push(massBox(
        building,
        building.x + mechDx * cos + mechDz * sin,
        building.roofY + 1.55,
        building.z - mechDx * sin + mechDz * cos,
        Math.min(7.8, building.width * 0.36),
        2.3,
        Math.min(6.4, building.depth * 0.32),
        0x2e3b4e,
      ));
      if (building.detail === "core") {
        const hvacDx = -building.width * 0.20;
        const hvacDz = building.depth * 0.14;
        trim.push(massBox(
          building,
          building.x + hvacDx * cos + hvacDz * sin,
          building.roofY + 1.05,
          building.z - hvacDx * sin + hvacDz * cos,
          Math.min(5.4, building.width * 0.26),
          1.3,
          Math.min(4.6, building.depth * 0.24),
          0x415064,
        ));
      }
    }
    return { shafts, trim };
  }

  const setbackY = building.bottomY + totalHeight * building.setbackRatio;
  shafts.push(
    massBox(building, building.x, (setbackY + building.bottomY) / 2, building.z, building.width, setbackY - building.bottomY, building.depth),
    massBox(
      building,
      building.x,
      (building.roofY + setbackY) / 2,
      building.z,
      building.width * building.setbackScale,
      building.roofY - setbackY,
      building.depth * building.setbackScale,
    ),
  );
  // Crisp cornice ledge at the setback shoulder.
  trim.push(massBox(
    building,
    building.x,
    setbackY + 0.4,
    building.z,
    building.width * 1.03,
    0.8,
    building.depth * 1.03,
    LANDMARK_CORNICE_COLOR,
  ));

  if (building.silhouette === "crown") {
    const crownColor = building.landmark ? LANDMARK_CROWN_COLOR : bodyColor;
    // Projecting rooftop parapet ledge + windowless architectural crown & spire pinnacle.
    trim.push(massBox(
      building,
      building.x,
      building.roofY + 0.55,
      building.z,
      building.width * building.setbackScale * 1.04,
      1.1,
      building.depth * building.setbackScale * 1.04,
      LANDMARK_CORNICE_COLOR,
    ));
    trim.push(massBox(
      building,
      building.x,
      building.roofY + building.crownHeight / 2,
      building.z,
      building.width * building.setbackScale * 0.72,
      building.crownHeight,
      building.depth * building.setbackScale * 0.72,
      crownColor,
    ));
    if (building.antennaHeight > 0) {
      trim.push(massBox(
        building,
        building.x,
        building.roofY + building.crownHeight + building.antennaHeight * 0.16,
        building.z,
        building.width * building.setbackScale * 0.36,
        building.antennaHeight * 0.32,
        building.depth * building.setbackScale * 0.36,
        LANDMARK_CORNICE_COLOR,
      ));
      trim.push(massBox(
        building,
        building.x,
        building.roofY + building.crownHeight + building.antennaHeight / 2,
        building.z,
        0.55,
        building.antennaHeight,
        0.55,
        0x7a8ca0,
      ));
    }
  } else if (building.detail === "core") {
    // Rooftop mechanical penthouse & parapet cap on core setback towers.
    trim.push(massBox(
      building,
      building.x,
      building.roofY + 0.5,
      building.z,
      building.width * building.setbackScale * 1.03,
      1.0,
      building.depth * building.setbackScale * 1.03,
      LANDMARK_CORNICE_COLOR,
    ));
    trim.push(massBox(
      building,
      building.x,
      building.roofY + 2.2,
      building.z,
      building.width * building.setbackScale * 0.48,
      2.6,
      building.depth * building.setbackScale * 0.42,
      0x344254,
    ));
  } else if (
    building.band === "mid"
    && !building.landmark
    && building.roofY > -28
    && building.roofY < 20
    && building.width >= 16
    && building.depth >= 16
  ) {
    // Cohesive rooftop HVAC cooling-tower or elevated water-tank clusters on select flat-roof blocks,
    // strictly centered inside the roof footprint (zero random wall attachments).
    let hash = 0;
    for (let i = 0; i < building.id.length; i += 1) {
      hash = (hash * 31 + building.id.charCodeAt(i)) >>> 0;
    }
    const mode = hash % 5;
    const c = Math.cos(building.yaw);
    const s = Math.sin(building.yaw);
    const placeOnRoof = (dx, dz, y, w, h, d, col) => {
      trim.push(massBox(
        building,
        building.x + dx * c + dz * s,
        building.roofY + y,
        building.z - dx * s + dz * c,
        w,
        h,
        d,
        col,
      ));
    };
    if (mode === 0) {
      // Twin industrial HVAC cooling-tower modules with galvanized intake hoods.
      for (const side of [-1, 1]) {
        placeOnRoof(side * 3.1, 0, 1.3, 4.2, 2.6, 5.2, 0x3b495b);
        placeOnRoof(side * 3.1, 0, 2.85, 3.4, 0.55, 4.4, 0x677788);
      }
    } else if (mode === 1) {
      // Compact urban wooden water tower on four steel legs.
      for (const lx of [-1.6, 1.6]) {
        for (const lz of [-1.6, 1.6]) {
          placeOnRoof(lx, lz, 1.4, 0.45, 2.8, 0.45, 0x596573);
        }
      }
      placeOnRoof(0, 0, 2.95, 4.2, 0.35, 4.2, 0x7a8591);
      placeOnRoof(0, 0, 4.7, 3.8, 3.2, 3.8, 0x50627b);
      placeOnRoof(0, 0, 6.55, 4.3, 0.5, 4.3, 0x4b5768);
    }
  }
  return { shafts, trim };
}

const METRO_VIADUCT_Z = -105;
const METRO_VIADUCT_Y = -24;
const METRO_VIADUCT_HALF_SPAN = 232;
// Outboard pier station. The deck cantilevers 19m past it, so the trains are wrapped against this
// line rather than the deck edge: a 49.66m consist that ran to the deck end would hang in the air.
const METRO_VIADUCT_END_PIER_X = 213;

/**
 * Picks the deterministic mid-ring tower hosting the distant construction tower crane,
 * strictly clear of the moon corridor and inner canyon.
 *
 * @param {ReturnType<typeof createNightShiftCityPlan>} plan
 */
function selectTowerCraneHost(plan) {
  const candidates = plan.buildings
    .filter((b) => (
      b.band === "mid"
      && !b.landmark
      && b.silhouette !== "crown"
      && b.x > 55
      && b.z < 45
      && b.roofY > -2
      && angularAbs(Math.atan2(b.z, b.x) - MOON_AZIMUTH) > 0.75
    ))
    .sort((a, b) => b.roofY - a.roofY || a.id.localeCompare(b.id));
  return candidates[0] ?? null;
}

/**
 * Compiles the orthogonal elevated metro rail viaduct along z = -105 (between the z = -78
 * and z = -132 city blocks) plus the distant tower-crane silhouette into skylineTrim instances
 * (0 extra draw calls; automatically gated off on Low).
 *
 * @param {ReturnType<typeof createNightShiftCityPlan>} plan
 */
function compileMetroHorizonTrim(plan) {
  const viaduct = [];
  const crane = [];

  // 1. Elevated metro viaduct: concrete box-girder deck, twin side parapets, and avenue-aligned piers.
  const span = METRO_VIADUCT_HALF_SPAN * 2;
  viaduct.push(
    { x: 0, y: METRO_VIADUCT_Y, z: METRO_VIADUCT_Z, yaw: 0, width: span, height: 1.8, depth: 5.2, color: 0x384556 },
    // Parapets stand on the deck (top +0.9) and cap out at +1.42 so the 2.15m car body and its
    // whole 0.75m window band (1.834 -> 2.586) read from the roof; the old +1.825 cap left the
    // windows only 9mm proud of the concrete.
    { x: 0, y: METRO_VIADUCT_Y + 1.16, z: METRO_VIADUCT_Z - 2.35, yaw: 0, width: span, height: 0.52, depth: 0.45, color: 0x566678 },
    { x: 0, y: METRO_VIADUCT_Y + 1.16, z: METRO_VIADUCT_Z + 2.35, yaw: 0, width: span, height: 0.52, depth: 0.45, color: 0x566678 },
  );
  const pierHeight = METRO_VIADUCT_Y - 0.9 - STREET_GROUND_Y;
  const pierMidY = STREET_GROUND_Y + pierHeight * 0.5;
  for (const pierX of [
    -METRO_VIADUCT_END_PIER_X, -159, -105, -51, 0, 51, 105, 159, METRO_VIADUCT_END_PIER_X,
  ]) {
    viaduct.push(
      { x: pierX, y: pierMidY, z: METRO_VIADUCT_Z, yaw: 0, width: 2.6, height: pierHeight, depth: 3.4, color: 0x2f3b4b },
      { x: pierX, y: METRO_VIADUCT_Y - 1.5, z: METRO_VIADUCT_Z, yaw: 0, width: 4.8, height: 1.4, depth: 5.4, color: 0x485668 },
    );
  }

  // 2. Distant lattice construction crane atop one tall East/NE mid-ring tower.
  const host = selectTowerCraneHost(plan);
  let craneStrobes = [];
  if (host) {
    const baseY = host.roofY;
    const mastH = 26;
    const jibY = baseY + mastH;
    const jibLen = 30;
    const counterLen = 11;
    const jibYaw = -Math.PI / 6;
    const cos = Math.cos(jibYaw);
    const sin = Math.sin(jibYaw);
    const placeCrane = (along, y, width, height, depth, color) => {
      crane.push({
        x: host.x + along * cos,
        y,
        z: host.z - along * sin,
        yaw: jibYaw,
        width,
        height,
        depth,
        color,
      });
    };
    // Base collar, vertical mast, operator cab, apex cathead, main jib boom, and counterweight.
    crane.push(
      { x: host.x, y: baseY + 1.1, z: host.z, yaw: 0, width: 4.6, height: 2.2, depth: 4.6, color: 0x4d5b6c },
      { x: host.x, y: baseY + mastH * 0.5, z: host.z, yaw: 0, width: 1.9, height: mastH, depth: 1.9, color: 0x7d8b98 },
      { x: host.x, y: jibY + 3.4, z: host.z, yaw: 0, width: 1.35, height: 6.8, depth: 1.35, color: 0x929fa8 },
    );
    placeCrane(2.0, jibY - 1.4, 2.4, 2.2, 2.2, 0xb88644);
    placeCrane((jibLen - counterLen) * 0.5, jibY + 0.6, jibLen + counterLen, 1.45, 1.35, 0x8b99a6);
    placeCrane(-counterLen + 1.8, jibY - 0.1, 3.6, 2.4, 2.6, 0x4d5966);
    craneStrobes = [
      { x: host.x, y: jibY + 7.2, z: host.z },
      { x: host.x + jibLen * cos, y: jibY + 1.6, z: host.z - jibLen * sin },
    ];
  }

  return { viaduct, crane, craneStrobes };
}

/** @param {ReturnType<typeof createNightShiftCityPlan>["buildings"][number]} building */
function compileLandmarkTrim(building) {
  const trim = [];
  const top = building.roofY;
  const crown = (dx, dz, y, w, h, d, color) => {
    const c = Math.cos(building.yaw);
    const s = Math.sin(building.yaw);
    trim.push(massBox(building, building.x + dx * c + dz * s, top + y,
      building.z - dx * s + dz * c, w, h, d, color));
  };
  if (building.landmark === "wide-midrise") {
    // Open steel cradle for the cylindrical cistern installed with the city meshes.
    for (const x of [-4, 4]) for (const z of [-3, 3]) {
      crown(x, z, 5.2, 1.05, 6, 1.05, 0x676071);
    }
    crown(0, 0, 8.35, 10.8, 0.6, 8.8, 0x87919a);
  } else if (building.landmark === "step-tower") {
    crown(0, 0, 1.1, 13, 2.2, 13, 0x67738a);
    crown(0, 0, 4.1, 9, 4, 9, 0x495875);
    crown(0, 0, 6.5, 7, 1, 7, 0x9ca6ad);
  } else if (building.landmark === "twin-slab") {
    const section = getLandmarkSections(building)[0];
    trim.push(massBox(section, section.x, top + 2.1, section.z, section.width * 0.72, 4.2, section.depth * 0.62, 0x586778));
    for (const y of [1, 2.4, 3.8]) {
      trim.push(massBox(section, section.x, top + y, section.z, section.width * 0.75, 0.32, section.depth * 0.65, 0x93949c));
    }
    // Mechanical cooling-tower penthouse on the second twin slab.
    const second = getLandmarkSections(building)[1];
    if (second) {
      trim.push(massBox(second, second.x, top + 1.4, second.z, second.width * 0.56, 2.8, second.depth * 0.48, 0x455365));
      trim.push(massBox(second, second.x, top + 2.95, second.z, second.width * 0.60, 0.32, second.depth * 0.52, 0x7a8896));
    }
  } else if (building.landmark === "spire") {
    // Stepped spire collar & broadcast service deck below the antenna. The generic antenna pedestal
    // from compileBuildingMasses wraps this roof from crownHeight +0 to +3.52 above it at 5.24m
    // across, so the old 3.6m upper step at +1.2 sat entirely inside it. The step is now a 6.9m cap
    // on the pedestal throat (12.7 -> 14.1 above the roof), 0.83m proud per side: 6.2m lip, 6.9m
    // collar, 5.24m pedestal, then the 0.55m mast, so the spire reads as three steps not one tube.
    crown(0, 0, building.crownHeight + 0.3, 6.2, 0.7, 6.2, 0x627386);
    crown(0, 0, building.crownHeight + 3.9, 6.9, 1.4, 6.9, 0x455568);
  }
  return trim;
}

/**
 * @param {THREE.InstancedMesh} mesh
 * @param {Array<{ x: number, y: number, z: number, yaw?: number, width: number, height: number, depth: number }>} specs
 */
function writeBoxInstances(mesh, specs) {
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const euler = new THREE.Euler();

  for (const [index, spec] of specs.entries()) {
    position.set(spec.x, spec.y, spec.z);
    euler.set(0, spec.yaw ?? 0, 0);
    rotation.setFromEuler(euler);
    scale.set(spec.width, spec.height, spec.depth);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(index, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * @param {THREE.InstancedMesh} mesh
 * @param {Array<{ x: number, y: number, z: number, yaw?: number, width: number,
 *   height: number, depth: number, color: number }>} specs
 */
function writeColoredBoxInstances(mesh, specs) {
  writeBoxInstances(mesh, specs);
  const color = new THREE.Color();
  for (const [index, spec] of specs.entries()) {
    mesh.setColorAt(index, color.setHex(spec.color));
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/**
 * @param {THREE.InstancedMesh} mesh
 * @param {Array<{ start: THREE.Vector3, end: THREE.Vector3, thickness: number,
 *   color?: number }>} beams
 */
function writeBeamInstances(mesh, beams) {
  const position = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);

  for (const [index, beam] of beams.entries()) {
    position.copy(beam.start).add(beam.end).multiplyScalar(0.5);
    direction.copy(beam.end).sub(beam.start);
    const length = direction.length();
    rotation.setFromUnitVectors(up, direction.normalize());
    scale.set(beam.thickness, length, beam.thickness);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(index, matrix);
    if (beam.color != null) mesh.setColorAt(index, new THREE.Color(beam.color));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/**
 * Creates one low-sided cylinder between two local-space endpoints. The mast is a distant
 * silhouette, so six radial sides preserve the open lattice without spending close-up geometry.
 *
 * @param {THREE.Vector3} start
 * @param {THREE.Vector3} end
 * @param {number} radius
 * @param {number} [radialSegments]
 */
function createBeamGeometry(start, end, radius, radialSegments = 6) {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radius, radius, length, radialSegments, 1, false);
  const midpoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize(),
  );
  geometry.applyMatrix4(new THREE.Matrix4().compose(
    midpoint,
    quaternion,
    new THREE.Vector3(1, 1, 1),
  ));
  return geometry;
}

/**
 * @param {THREE.BufferGeometry} geometry
 * @param {THREE.Vector3} position
 * @param {THREE.Quaternion} [quaternion]
 * @param {THREE.Vector3} [scale]
 */
function placeGeometry(
  geometry,
  position,
  quaternion = new THREE.Quaternion(),
  scale = new THREE.Vector3(1, 1, 1),
) {
  geometry.applyMatrix4(new THREE.Matrix4().compose(position, quaternion, scale));
  return geometry;
}

/** @param {THREE.BufferGeometry[]} parts */
function mergeOwnedGeometries(parts) {
  const merged = mergeGeometries(parts, false);
  parts.forEach((geometry) => geometry.dispose());
  if (!merged) throw new Error("Night Shift geometry merge failed");
  return merged;
}

/**
 * Adds one shrouded dish to paint geometry and keeps all parts attached to the same local pivot.
 * The source photograph establishes the thick shroud and feed arm; hidden rear hardware is a
 * deliberate stylized inference for the distant game prop.
 *
 * @param {THREE.BufferGeometry[]} parts
 * @param {THREE.Vector3} center
 * @param {number} radius
 * @param {number} depth
 * @param {THREE.Vector3} direction
 */
function addDishGeometry(parts, center, radius, depth, direction) {
  const axis = direction.clone().normalize();
  const cylinderRotation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    axis,
  );
  const faceCenter = center.clone().addScaledVector(axis, -depth * 0.34);
  parts.push(placeGeometry(
    new THREE.CylinderGeometry(radius, radius, depth, 16, 1, true),
    center,
    cylinderRotation,
  ));
  parts.push(placeGeometry(
    new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.14, 16, 1, false),
    faceCenter,
    cylinderRotation,
  ));
  parts.push(placeGeometry(
    new THREE.TorusGeometry(radius, Math.max(0.08, radius * 0.055), 6, 16),
    center.clone().addScaledVector(axis, depth * 0.5),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis),
  ));
  const feedStart = faceCenter.clone().addScaledVector(axis, depth * 0.25);
  const feedEnd = faceCenter.clone().addScaledVector(axis, depth * 0.95);
  parts.push(createBeamGeometry(feedStart, feedEnd, Math.max(0.07, radius * 0.05), 6));
  parts.push(placeGeometry(
    new THREE.SphereGeometry(Math.max(0.12, radius * 0.09), 8, 5),
    feedEnd,
  ));
}

/**
 * Builds the reference-informed functional mast as four bounded draw-call groups on Low and one
 * extra detail group on Full. It never receives Rapier state and cannot add gameplay collision.
 *
 * @param {THREE.Group} root
 * @param {ReturnType<typeof createNightShiftCityPlan>} plan
 * @param {{ mastMetal: THREE.Material, antennaPaint: THREE.Material }} materials
 * @param {{ reducedMotion?: boolean }} [options]
 */
function createNightShiftTelecomMast(root, plan, materials, options = {}) {
  const anchor = plan.buildings.find((building) => building.id === NIGHT_SHIFT_MAST_BUILDING_ID);
  if (!anchor) throw new Error(`Night Shift mast anchor ${NIGHT_SHIFT_MAST_BUILDING_ID} is missing`);

  const mastRoot = new THREE.Group();
  mastRoot.name = "night-shift-telecom-mast";
  mastRoot.position.set(anchor.x, anchor.roofY + anchor.crownHeight, anchor.z);
  mastRoot.rotation.y = anchor.yaw;
  const reducedMotion = options.reducedMotion ?? (
    typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true
  );

  const coreParts = [];
  const detailParts = [];
  const paintParts = [];
  coreParts.push(placeGeometry(
    new THREE.BoxGeometry(5.2, 0.42, 5.2),
    new THREE.Vector3(0, 0.21, 0),
  ));

  const levels = 5;
  const halfAt = (y) => THREE.MathUtils.lerp(2.05, 0.72, y / MAST_HEIGHT);
  const cornerSigns = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [signX, signZ] of cornerSigns) {
    coreParts.push(createBeamGeometry(
      new THREE.Vector3(signX * halfAt(0.35), 0.35, signZ * halfAt(0.35)),
      new THREE.Vector3(signX * halfAt(MAST_HEIGHT), MAST_HEIGHT, signZ * halfAt(MAST_HEIGHT)),
      0.16,
      6,
    ));
  }

  for (let level = 0; level <= levels; level += 1) {
    const y = 0.6 + level * ((MAST_HEIGHT - 0.9) / levels);
    const half = halfAt(y);
    const corners = [
      new THREE.Vector3(-half, y, -half),
      new THREE.Vector3(half, y, -half),
      new THREE.Vector3(half, y, half),
      new THREE.Vector3(-half, y, half),
    ];
    for (let side = 0; side < 4; side += 1) {
      coreParts.push(createBeamGeometry(corners[side], corners[(side + 1) % 4], 0.11, 6));
    }
  }

  for (let level = 0; level < levels; level += 1) {
    const y0 = 0.6 + level * ((MAST_HEIGHT - 0.9) / levels);
    const y1 = 0.6 + (level + 1) * ((MAST_HEIGHT - 0.9) / levels);
    const h0 = halfAt(y0);
    const h1 = halfAt(y1);
    const faces = [
      [new THREE.Vector3(-h0, y0, h0), new THREE.Vector3(h1, y1, h1), new THREE.Vector3(h0, y0, h0), new THREE.Vector3(-h1, y1, h1)],
      [new THREE.Vector3(-h0, y0, -h0), new THREE.Vector3(h1, y1, -h1), new THREE.Vector3(h0, y0, -h0), new THREE.Vector3(-h1, y1, -h1)],
      [new THREE.Vector3(h0, y0, -h0), new THREE.Vector3(h1, y1, h1), new THREE.Vector3(h0, y0, h0), new THREE.Vector3(h1, y1, -h1)],
      [new THREE.Vector3(-h0, y0, -h0), new THREE.Vector3(-h1, y1, h1), new THREE.Vector3(-h0, y0, h0), new THREE.Vector3(-h1, y1, -h1)],
    ];
    for (const [startA, endA, startB, endB] of faces) {
      coreParts.push(createBeamGeometry(startA, endA, 0.085, 5));
      detailParts.push(createBeamGeometry(startB, endB, 0.07, 5));
    }
  }

  const ladderX = -0.58;
  detailParts.push(
    createBeamGeometry(new THREE.Vector3(ladderX - 0.24, 1, -1.36), new THREE.Vector3(ladderX - 0.24, 15.8, -0.7), 0.055, 5),
    createBeamGeometry(new THREE.Vector3(ladderX + 0.24, 1, -1.36), new THREE.Vector3(ladderX + 0.24, 15.8, -0.7), 0.055, 5),
  );
  for (let rung = 0; rung < 14; rung += 1) {
    const y = 1.35 + rung * 1.02;
    const z = THREE.MathUtils.lerp(-1.34, -0.72, y / 15.8);
    detailParts.push(createBeamGeometry(
      new THREE.Vector3(ladderX - 0.25, y, z),
      new THREE.Vector3(ladderX + 0.25, y, z),
      0.045,
      5,
    ));
  }

  detailParts.push(placeGeometry(
    new THREE.BoxGeometry(1.45, 1.9, 0.9),
    new THREE.Vector3(-1.55, 1.18, 1.15),
  ));
  detailParts.push(placeGeometry(
    new THREE.BoxGeometry(1.15, 0.055, 0.66),
    new THREE.Vector3(-1.55, 1.18, 1.61),
  ));

  const panelGeometry = new THREE.BoxGeometry(0.46, 3.4, 1.02);
  for (let index = 0; index < 3; index += 1) {
    const angle = index * (Math.PI * 2 / 3);
    const position = new THREE.Vector3(Math.cos(angle) * 1.85, 17.2, Math.sin(angle) * 1.85);
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -angle, 0));
    paintParts.push(placeGeometry(panelGeometry.clone(), position, rotation));
    detailParts.push(createBeamGeometry(
      new THREE.Vector3(Math.cos(angle) * 0.65, 17.2, Math.sin(angle) * 0.65),
      position.clone().multiplyScalar(0.92).setY(17.2),
      0.08,
      5,
    ));
  }
  panelGeometry.dispose();

  addDishGeometry(
    paintParts,
    new THREE.Vector3(-1.55, 13.4, 0.7),
    1.75,
    0.72,
    new THREE.Vector3(-0.82, 0.08, 0.56),
  );

  coreParts.push(
    placeGeometry(new THREE.CylinderGeometry(0.2, 0.24, 0.55, 8), new THREE.Vector3(-0.52, 20.18, 0)),
    placeGeometry(new THREE.CylinderGeometry(0.2, 0.24, 0.55, 8), new THREE.Vector3(0.52, 20.18, 0)),
    placeGeometry(new THREE.CylinderGeometry(0.045, 0.07, 2.7, 6), new THREE.Vector3(0, 21.25, 0)),
  );

  const coreGeometry = mergeOwnedGeometries(coreParts);
  const detailGeometry = mergeOwnedGeometries(detailParts);
  const paintGeometry = mergeOwnedGeometries(paintParts);
  const mastCore = new THREE.Mesh(coreGeometry, materials.mastMetal);
  mastCore.name = "night-shift-mast-core";
  const mastDetail = new THREE.Mesh(detailGeometry, materials.mastMetal);
  mastDetail.name = "night-shift-mast-detail";
  const staticAntennas = new THREE.Mesh(paintGeometry, materials.antennaPaint);
  staticAntennas.name = "night-shift-mast-static-antennas";

  const dishPivot = new THREE.Group();
  dishPivot.name = "night-shift-mast-dish-pivot";
  dishPivot.position.set(0.95, 10.7, 0.1);
  const dishBaseYaw = 0.42;
  dishPivot.rotation.y = dishBaseYaw;
  const movingDishParts = [];
  addDishGeometry(
    movingDishParts,
    new THREE.Vector3(1.4, 0, 0),
    2.15,
    0.82,
    new THREE.Vector3(0.92, 0.06, 0.38),
  );
  movingDishParts.push(createBeamGeometry(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(1.3, 0, 0),
    0.13,
    6,
  ));
  const movingDish = new THREE.Mesh(mergeOwnedGeometries(movingDishParts), materials.antennaPaint);
  movingDish.name = "night-shift-mast-moving-dish";
  dishPivot.add(movingDish);

  const beaconGeometry = new THREE.SphereGeometry(0.28, 8, 5);
  const beaconMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    fog: false,
    toneMapped: false,
  });
  const beacons = new THREE.InstancedMesh(beaconGeometry, beaconMaterial, 2);
  beacons.name = "night-shift-mast-beacons";
  const beaconMatrix = new THREE.Matrix4();
  const beaconColor = new THREE.Color();
  for (const [index, x] of [-0.52, 0.52].entries()) {
    beaconMatrix.makeTranslation(x, 20.55, 0);
    beacons.setMatrixAt(index, beaconMatrix);
    beacons.setColorAt(index, beaconColor.setRGB(1, 0.09, 0.24));
  }
  beacons.instanceMatrix.needsUpdate = true;
  if (beacons.instanceColor) beacons.instanceColor.needsUpdate = true;

  for (const object of [mastCore, mastDetail, staticAntennas, movingDish, beacons]) {
    object.castShadow = false;
    object.receiveShadow = false;
    object.frustumCulled = true;
  }
  mastRoot.add(mastCore, mastDetail, staticAntennas, dishPivot, beacons);
  root.add(mastRoot);

  const triangleCount = (geometry) => (
    geometry.index ? geometry.index.count / 3 : geometry.getAttribute("position").count / 3
  );
  const lowTriangles = triangleCount(coreGeometry)
    + triangleCount(paintGeometry)
    + triangleCount(movingDish.geometry)
    + triangleCount(beaconGeometry) * 2;
  const fullTriangles = lowTriangles + triangleCount(detailGeometry);

  return {
    root: mastRoot,
    detail: mastDetail,
    dishPivot,
    beacons,
    diagnostics: Object.freeze({
      anchorBuildingId: anchor.id,
      anchorRoofY: anchor.roofY + anchor.crownHeight,
      localHeight: MAST_HEIGHT,
      lowDrawCalls: 4,
      fullDrawCalls: 5,
      lowTriangles,
      fullTriangles,
      hasGameplayCollider: false,
      reducedMotion,
    }),
    applyQualityTier(knobs) {
      mastDetail.visible = knobs.skyExtras !== false;
    },
    update(timeMs) {
      if (reducedMotion) return;
      dishPivot.rotation.y = dishBaseYaw + (timeMs * 0.000035) % (Math.PI * 2);
      for (let index = 0; index < 2; index += 1) {
        const wave = 0.5 + 0.5 * Math.sin(timeMs * 0.0017 + index * 2.35);
        const intensity = 0.22 + 0.78 * wave ** 6;
        beacons.setColorAt(
          index,
          beaconColor.setRGB(intensity, intensity * 0.09, intensity * 0.24),
        );
      }
      if (beacons.instanceColor) beacons.instanceColor.needsUpdate = true;
    },
    dispose() {
      root.remove(mastRoot);
      coreGeometry.dispose();
      detailGeometry.dispose();
      paintGeometry.dispose();
      movingDish.geometry.dispose();
      beaconGeometry.dispose();
      beaconMaterial.dispose();
    },
  };
}

/** @param {THREE.BufferGeometry} geometry @param {number} hex */
function colorGeometry(geometry, hex) {
  const color = new THREE.Color(hex);
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** @param {THREE.BufferGeometry[]} parts */
function addPaintedBox(parts, width, height, depth, x, y, z, color, yaw = 0) {
  const box = new THREE.BoxGeometry(width, height, depth);
  box.rotateY(yaw).translate(x, y, z);
  parts.push(colorGeometry(box, color));
}

/** @param {THREE.BufferGeometry[]} parts @param {string} label */
function addNightShiftStencil(parts, label, pitch, x, y, z, face) {
  const halfSpan = (label.length * 6 - 2) * pitch / 2;
  for (const [index, letter] of [...label].entries()) {
    if (letter === " ") continue;
    for (const [row, mask] of MARQUEE_GLYPHS[letter].entries()) {
      for (const match of mask.matchAll(/1+/g)) {
        const length = match[0].length;
        const column = (index * 6 + match.index + (length - 1) / 2) * pitch - halfSpan;
        const ink = new THREE.PlaneGeometry(pitch * length, pitch * 0.92);
        ink.rotateY(face < 0 ? Math.PI : 0).translate(x + face * column, y + (2 - row) * pitch, z);
        parts.push(colorGeometry(ink, 0xe1d9bf));
      }
    }
  }
}

/** @param {{ width: number, height: number, depth: number }} size */
function buildServiceHousing({ width, height, depth }) {
  const front = -depth * 0.5;
  const parts = [colorGeometry(new RoundedBoxGeometry(width * 0.96, height * 0.98, depth * 0.91, 1, 0.13), 0x354958)];
  addPaintedBox(parts, width * 0.99, height * 0.12, depth * 0.98, 0, -height * 0.44, 0, 0x1c2630);
  addPaintedBox(parts, width, height * 0.13, depth, 0, height * 0.435, 0, 0x687c87);

  // Two recessed panels sit behind the front frame. The left one is the access door.
  const doorX = -width * 0.22;
  const ventX = width * 0.225;
  for (const x of [doorX, ventX]) {
    addPaintedBox(parts, width * 0.41, height * 0.70, depth * 0.035, x, 0, front + depth * 0.052, 0x131d27);
  }
  addPaintedBox(parts, width * 0.375, height * 0.64, depth * 0.016, doorX, 0, front + depth * 0.031, 0x4b6471);
  addPaintedBox(parts, width * 0.34, height * 0.105, depth * 0.013, doorX, height * 0.205, front + depth * 0.016, 0x202b37);
  addNightShiftStencil(parts, "SERVICE", width * 0.008, doorX, height * 0.205, front + depth * 0.007, -1);
  addPaintedBox(parts, width * 0.062, height * 0.13, depth * 0.025,
    doorX - width * 0.13, -height * 0.06, front + depth * 0.016, 0x71818a);
  addPaintedBox(parts, width * 0.043, height * 0.041, depth * 0.012,
    doorX - width * 0.13, -height * 0.06, front + depth * 0.007, 0x27343f);
  // Door hinge knuckles and upper drip-edge molding stay strictly inside the housing box.
  for (const hingeY of [-0.18, 0.16]) {
    addPaintedBox(parts, width * 0.022, height * 0.075, depth * 0.022,
      doorX + width * 0.195, hingeY * height, front + depth * 0.022, 0x7b8c96);
  }
  addPaintedBox(parts, width * 0.996, height * 0.032, depth * 0.996, 0, height * 0.482, 0, 0x8094a0);

  for (let slat = -3; slat <= 3; slat++) {
    addPaintedBox(parts, width * 0.371, height * 0.037, depth * 0.032,
      ventX, slat * height * 0.075, front + depth * 0.028, slat % 2 ? 0x49606c : 0x627682);
  }
  // Front plinth kickplate hazard dashes & upper soffit bracket ribs (strictly inside housing box).
  for (let dash = -2; dash <= 2; dash++) {
    addPaintedBox(parts, width * 0.11, height * 0.068, depth * 0.014,
      dash * width * 0.18, -height * 0.44, front + depth * 0.012, dash % 2 === 0 ? 0xb88f4c : 0x1a2430);
  }
  addPaintedBox(parts, width * 0.39, height * 0.042, depth * 0.038,
    ventX, height * 0.36, front + depth * 0.026, 0x7b8f9b);
  for (const side of [-1, 1]) {
    const x = side * width * 0.467;
    addPaintedBox(parts, width * 0.057, height * 0.79, depth * 0.13, x, 0, front + depth * 0.075, 0x72848d);
    addPaintedBox(parts, width * 0.058, height * 0.19, depth * 0.093,
      x, -height * 0.29, front + depth * 0.049, 0xa78851);
    addPaintedBox(parts, width * 0.046, height * 0.73, depth * 0.54, x, 0, depth * 0.041, 0x435967);
    for (const railY of [-0.24, 0.24]) {
      addPaintedBox(parts, width * 0.048, height * 0.065, depth * 0.55,
        side * width * 0.473, railY * height, depth * 0.045, 0x72848d);
    }
    // Recessed side electrical junction meter box + vertical conduit runs (strictly within +-width/2).
    addPaintedBox(parts, width * 0.034, height * 0.22, depth * 0.18,
      side * width * 0.481, height * 0.04, depth * 0.06, 0x263544);
    addPaintedBox(parts, width * 0.016, height * 0.14, depth * 0.12,
      side * width * 0.491, height * 0.04, depth * 0.06, 0x7c909c);
    addPaintedBox(parts, width * 0.022, height * 0.62, depth * 0.032,
      side * width * 0.486, -height * 0.06, -depth * 0.10, 0x5c717f);
    addPaintedBox(parts, width * 0.064, height * 0.77, depth * 0.11, x, 0, depth * 0.43, 0x687c87);
  }
  return parts;
}

/** @param {{ width: number, height: number, depth: number }} size */
function buildEdgeBaffle({ width, height, depth }) {
  const length = Math.max(width, depth);
  const thickness = Math.min(width, depth);
  const parts = [colorGeometry(new RoundedBoxGeometry(length * 0.962, height * 0.89, thickness * 0.77, 1, 0.095), 0x172432)];
  addPaintedBox(parts, length * 0.988, height * 0.19, thickness * 0.91, 0, -height * 0.40, 0, 0x141c25);
  addPaintedBox(parts, length * 0.988, height * 0.16, thickness, 0, height * 0.42, 0, 0x71828b);
  for (const face of [-1, 1]) {
    for (const bay of [-1, 0, 1]) {
      addPaintedBox(parts, length * 0.251, height * 0.42, thickness * 0.10,
        bay * length * 0.28, -height * 0.01, face * thickness * 0.385, 0x0c141e);
      addPaintedBox(parts, length * 0.25, height * 0.055, thickness * 0.14,
        bay * length * 0.28, height * 0.19, face * thickness * 0.423, 0x657984);
    }
    for (const end of [-1, 1]) {
      const x = end * length * 0.452;
      addPaintedBox(parts, length * 0.080, height * 0.72, thickness * 0.13,
        x, 0, face * thickness * 0.429, 0x4f626f);
      addPaintedBox(parts, length * 0.056, height * 0.14, thickness * 0.036,
        x, height * 0.17, face * thickness * 0.482, 0xd4a456);
      addPaintedBox(parts, length * 0.056, height * 0.14, thickness * 0.036,
        x, -height * 0.05, face * thickness * 0.482, 0x1a222d);
      addPaintedBox(parts, length * 0.056, height * 0.12, thickness * 0.036,
        x, -height * 0.24, face * thickness * 0.482, 0xd4a456);
    }
  }
  // Top anchor bolts & flange ribs stay enclosed within the baffle collider.
  for (const bolt of [-0.42, -0.14, 0.14, 0.42]) {
    addPaintedBox(parts, length * 0.028, height * 0.035, thickness * 0.62,
      bolt * length, height * 0.48, 0, 0x8ea0ab);
  }
  if (width < depth) {
    for (const part of parts) part.rotateY(Math.PI / 2);
  }
  return parts;
}

/**
 * Replaces the plain casing meshes after collider registration. All detail lives inside the
 * dimensions of those boxes, leaving the spawn deck surfaces and open roof edge unobstructed.
 * @param {THREE.Group} root
 * @param {THREE.Mesh<THREE.BoxGeometry, THREE.Material>[]} supports
 * @param {THREE.Mesh<THREE.BoxGeometry, THREE.Material>[]} baffles
 * @param {THREE.Material} material
 */
export function createNightShiftPerimeter(root, supports, baffles, material) {
  const parts = [];
  for (const { shells, build } of [
    { shells: supports, build: buildServiceHousing },
    { shells: baffles, build: buildEdgeBaffle },
  ]) {
    for (const shell of shells) {
      shell.updateMatrix();
      for (const part of build(shell.geometry.parameters)) {
        const geometry = part.index ? part.toNonIndexed() : part;
        if (geometry !== part) part.dispose();
        parts.push(geometry.applyMatrix4(shell.matrix));
      }
      root.remove(shell);
    }
  }
  const mesh = new THREE.Mesh(mergeOwnedGeometries(parts), material);
  mesh.name = "night-shift-perimeter-casings";
  mesh.receiveShadow = true;
  root.add(mesh);
  return {
    dispose() {
      root.remove(mesh);
      mesh.geometry.dispose();
    },
  };
}

/**
 * A dot-matrix neon marquee built into the tower fascia, below the driving surface.
 * Bridges orthogonal AND diagonal stroke neighbors so curved/slanted letters ("S", "G", "N")
 * read as continuous neon tubing instead of broken horizontal bars.
 *
 * @param {THREE.BufferGeometry[]} hardware
 * @param {THREE.BufferGeometry[]} lights
 * @param {number} facadeZ
 */
function addNightShiftMarquee(hardware, lights, facadeZ) {
  const title = "NIGHT SHIFT";
  const pitch = 0.48;
  const titleWidth = (title.length * 6 - 1) * pitch;
  const diagLen = pitch * Math.SQRT2;
  for (const side of [-1, 1]) {
    const z = side * (facadeZ + FACADE_THICKNESS / 2 + 0.12);
    const marqueeCase = new RoundedBoxGeometry(titleWidth + 2.32, 3.65, 0.66, 2, 0.29);
    marqueeCase.translate(0, -2.75, z - side * 0.12);
    hardware.push(colorGeometry(mergeVertices(marqueeCase), 0x2d4050));
    marqueeCase.dispose();
    const face = new RoundedBoxGeometry(titleWidth + 1.75, 3.17, 0.28, 2, 0.13);
    face.translate(0, -2.75, z + side * 0.12);
    hardware.push(colorGeometry(mergeVertices(face), 0x101726));
    face.dispose();
    // A projecting rain hood and folded returns leave the lettering inset in shadow.
    addPaintedBox(hardware, titleWidth + 2.0, 0.22, 0.92, 0, -1.06, z + side * 0.22, 0x657788);
    addPaintedBox(hardware, titleWidth + 1.9, 0.16, 0.64, 0, -4.45, z + side * 0.16, 0x4c5867);
    // Top hanger brackets anchoring the marquee rain hood into the tower cornice below the slab.
    for (const bx of [-titleWidth * 0.44, -titleWidth * 0.15, titleWidth * 0.15, titleWidth * 0.44]) {
      addPaintedBox(hardware, 0.24, 0.56, 0.48, bx, -0.78, z + side * 0.12, 0x4c5e6f);
    }
    for (const end of [-1, 1]) {
      addPaintedBox(hardware, 0.28, 3.28, 0.78, end * (titleWidth / 2 + 0.78), -2.75, z + side * 0.19, 0x546576);
      for (const boltY of [-1.45, -2.75, -4.05]) {
        addPaintedBox(lights, 0.12, 0.12, 0.12, end * (titleWidth / 2 + 0.78), boltY, z + side * 0.56, 0x67d8e8);
      }
    }
    // Electrician access covers and a conduit run under the letter box, with clamps at each division.
    const serviceZ = z + side * 0.38;
    addPaintedBox(hardware, titleWidth - 1.2, 0.09, 0.12, 0, -4.31, serviceZ, 0x747e88);
    for (const x of [-titleWidth / 3, 0, titleWidth / 3]) {
      addPaintedBox(hardware, 1.63, 0.36, 0.14, x, -4.02, serviceZ, 0x536474);
      addPaintedBox(hardware, 1.31, 0.23, 0.052, x, -4.02, serviceZ + side * 0.08, 0x283744);
      for (const dx of [-0.74, 0.74]) {
        addPaintedBox(hardware, 0.065, 0.065, 0.045, x + dx, -4.02, serviceZ + side * 0.086, 0x8b989f);
        addPaintedBox(hardware, 0.13, 0.17, 0.17, x + dx, -4.31, serviceZ, 0x454f59);
      }
    }
    for (const rail of [-1, 1]) {
      addPaintedBox(lights, titleWidth + 1.4, 0.07, 0.07, 0, -2.75 + rail * 1.53, z + side * 0.16, 0x387d8c);
    }
    for (const [letterIndex, letter] of Array.from(title).entries()) {
      const glyph = MARQUEE_GLYPHS[letter];
      if (!glyph) continue;
      for (const [row, bits] of glyph.entries()) {
        for (let column = 0; column < bits.length; column++) {
          if (bits[column] !== "1") continue;
          const x = side * ((letterIndex * 6 + column + 0.5) * pitch - titleWidth / 2);
          const y = -2.75 + (2 - row) * pitch;
          const tint = letterIndex < 5 ? 0xffb574 : 0x85eff8;
          addPaintedBox(hardware, 0.12, 0.12, 0.29, x, y, z + side * 0.21, 0x67586a);
          const tubeZ = z + side * 0.38;
          addPaintedBox(lights, 0.18, 0.18, 0.09, x, y, tubeZ, tint);
          if (bits[column + 1] === "1") {
            addPaintedBox(lights, pitch, 0.18, 0.09, x + side * pitch / 2, y, tubeZ, tint);
          }
          if (glyph[row + 1]?.[column] === "1") {
            addPaintedBox(lights, 0.18, pitch, 0.09, x, y - pitch / 2, tubeZ, tint);
          }
          // Bridge diagonal stroke turns (e.g. "S" upper/lower bends, "G" corners, "N" slash)
          // when neither shared orthogonal corner cell is already lit.
          for (const dCol of [-1, 1]) {
            const nextCol = column + dCol;
            if (glyph[row + 1]?.[nextCol] !== "1") continue;
            if (bits[nextCol] === "1" || glyph[row + 1]?.[column] === "1") continue;
            const dx = side * dCol * pitch;
            const dy = -pitch;
            const diagBox = new THREE.BoxGeometry(diagLen, 0.17, 0.09);
            diagBox.rotateZ(Math.atan2(dy, dx)).translate(x + dx * 0.5, y + dy * 0.5, tubeZ);
            lights.push(colorGeometry(diagBox, tint));
          }
        }
      }
    }
  }
}

/**
 * Adds architectural below-grade perimeter cornice coping, drainage scupper spouts, and
 * cantilevered steel corbel ribs around all four sides of the 72m tower slab. Strictly stays
 * at y <= -0.02 and outside max(|x|, |z|) >= halfExtent so the playable roof drop is 100% open.
 *
 * @param {THREE.BufferGeometry[]} hardware
 * @param {THREE.BufferGeometry[]} lights
 * @param {number} halfExtent
 */
function addNightShiftTowerRim(hardware, lights, halfExtent) {
  const span = halfExtent * 2;
  const copingOut = halfExtent + 0.24;
  const scupperOut = halfExtent + 0.44;
  const corbelOut = halfExtent + 0.46;
  const marqueeClearHalf = 16.5;

  for (const axis of ["x", "z"]) {
    const yaw = axis === "x" ? Math.PI / 2 : 0;
    for (const side of [-1, 1]) {
      const place = (w, h, d, along, y, out, color, target = hardware) => {
        addPaintedBox(
          target,
          w,
          h,
          d,
          axis === "x" ? side * out : along,
          y,
          axis === "z" ? side * out : along,
          color,
          yaw,
        );
      };

      // Stepped architectural cornice coping & recessed shadow drip channel below the slab edge.
      place(span + 0.85, 0.28, 0.46, 0, -0.18, copingOut, 0x3b4b5d);
      place(span + 0.96, 0.14, 0.56, 0, -0.44, copingOut + 0.05, 0x5c6e7f);
      place(span + 0.72, 0.22, 0.28, 0, -0.68, halfExtent + 0.14, 0x1a2433);

      // Rainwater scupper drain spouts aligned to the perimeter drainage gutter on all four faces.
      for (const along of [-24, -12, 12, 24]) {
        place(1.05, 0.24, 0.34, along, -0.30, scupperOut, 0x263241);
        place(0.82, 0.14, 0.44, along, -0.32, scupperOut + 0.08, 0x0d131d);
        place(1.12, 0.07, 0.42, along, -0.17, scupperOut + 0.04, 0x6c7f8f);
      }

      // Cantilevered structural steel corbel ribs + fascia bolt plates every 6m (skipping N/S marquee span).
      for (let along = -30; along <= 30; along += 6) {
        if (axis === "z" && Math.abs(along) < marqueeClearHalf) continue;
        place(0.36, 0.34, 0.52, along, -0.62, corbelOut, 0x4f6173);
        place(0.28, 1.35, 0.42, along, -1.35, corbelOut - 0.06, 0x314052);
        place(0.42, 0.20, 0.48, along, -2.08, corbelOut - 0.10, 0x5d7082);
        // Subtle downward soffit wash pip on alternating structural corbels.
        if (Math.abs(along) % 12 === 6) {
          place(0.24, 0.06, 0.12, along, -0.82, corbelOut + 0.16, 0x5ec9df, lights);
        }
      }
    }
  }
}

const AC_UPDRAFT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying vec3 vTint;
  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #else
      vTint = vec3(1.0);
    #endif
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    vNormalDir = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const AC_UPDRAFT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying vec3 vTint;
  void main() {
    float vertical = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
    float angle = vUv.x * 6.2831853;
    float wispA = 0.5 + 0.5 * sin(vUv.y * 14.0 - uTime * 5.2 + sin(angle * 3.0) * 1.4);
    float wispB = 0.5 + 0.5 * sin(vUv.y * 23.0 - uTime * 7.8 + cos(angle * 5.0) * 1.1);
    float streak = pow(wispA * 0.65 + wispB * 0.35, 1.7);
    float fresnel = pow(1.0 - abs(dot(normalize(vNormalDir), normalize(vViewDir))), 1.35);
    float alpha = vertical * (0.14 + 0.28 * streak) * (0.45 + 0.55 * fresnel);
    gl_FragColor = vec4(vTint * (0.72 + 0.45 * streak), alpha * 0.36);
    // * Instance tints are linear from setColorAt; without this the plume renders ~57% too dark.
    #include <colorspace_fragment>
  }
`;

const STAGE_LED_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(0.25, 0.85, 0.92);
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const STAGE_LED_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  void main() {
    // Touring concert LED floor panel: dark anodized outer frame, corner lock-screw recesses,
    // high-contrast 4x4 sub-cell matrix with crisp black mullions and focused diode cores.
    vec2 edge = min(vUv, 1.0 - vUv);
    float minEdge = min(edge.x, edge.y);
    float outerFrame = smoothstep(0.055, 0.095, minEdge);
    float innerGroove = smoothstep(0.032, 0.055, minEdge) * (1.0 - outerFrame);

    vec2 subUv = fract(vUv * 4.0);
    vec2 subEdge = min(subUv, 1.0 - subUv);
    float cellMask = smoothstep(0.11, 0.19, min(subEdge.x, subEdge.y));
    float dCenter = length(subUv - vec2(0.5));
    float cellGlow = 1.0 - smoothstep(0.10, 0.44, dCenter);
    float diodeHotspot = 1.0 - smoothstep(0.03, 0.16, dCenter);

    // Subtle 2x2 micro-pitch grid inside each sub-cell so tiles read as real LED arrays up close.
    vec2 microUv = fract(subUv * 2.0);
    vec2 microEdge = min(microUv, 1.0 - microUv);
    float microMask = 0.78 + 0.22 * smoothstep(0.06, 0.16, min(microEdge.x, microEdge.y));

    // Corner fastener pins in the outer metal bezel.
    vec2 cornerPos = abs(vUv - vec2(0.5)) - vec2(0.455);
    float fastener = (1.0 - smoothstep(0.012, 0.024, length(cornerPos))) * (1.0 - outerFrame);

    vec3 bezel = vec3(0.018, 0.025, 0.042);
    vec3 grooveCol = vec3(0.055, 0.072, 0.105);
    vec3 led = vColor * (0.34 + 0.56 * cellGlow + 0.38 * diodeHotspot) * microMask;
    vec3 col = mix(bezel, led, outerFrame * cellMask)
      + grooveCol * innerGroove * 0.85
      + vColor * innerGroove * 0.28
      + vec3(0.24, 0.30, 0.38) * fastener;
    float alpha = mix(0.76, 0.92, outerFrame * cellMask);
    gl_FragColor = vec4(col, alpha);
    // * Instance tints are linear from setColorAt; without this the panel renders too dark.
    #include <colorspace_fragment>
  }
`;

const CLUB_WASH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CLUB_WASH_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  float goboPool(vec2 uv, vec2 center, float radius, float spin) {
    vec2 d = (uv - center) / radius;
    float r = length(d);
    float falloff = exp(-r * r * 2.4);
    float angle = atan(d.y, d.x) + spin;
    // Subtle overhead club gobo ring breakup so washes read as real stage fixtures.
    float gobo = 0.72 + 0.28 * sin(angle * 4.0) * smoothstep(0.15, 0.75, r);
    return falloff * gobo;
  }

  void main() {
    // Anchor washes to the actual Side A (west, cyan) & Side B (east, violet) stage aprons
    // plus the north/south lanes so lighting feels physically motivated.
    vec2 westStage = vec2(0.24 + 0.04 * sin(uTime * 0.36), 0.50 + 0.08 * cos(uTime * 0.31));
    vec2 eastStage = vec2(0.76 + 0.04 * cos(uTime * 0.34), 0.50 + 0.08 * sin(uTime * 0.33));
    vec2 northLane = vec2(0.50 + 0.09 * sin(uTime * 0.28 + 1.2), 0.28 + 0.04 * cos(uTime * 0.41));
    vec2 southLane = vec2(0.50 + 0.09 * cos(uTime * 0.31 + 2.4), 0.72 + 0.04 * sin(uTime * 0.39));

    float bWest = goboPool(vUv, westStage, 0.19, uTime * 0.25);
    float bEast = goboPool(vUv, eastStage, 0.19, -uTime * 0.22);
    float bNorth = goboPool(vUv, northLane, 0.15, uTime * 0.19);
    float bSouth = goboPool(vUv, southLane, 0.15, -uTime * 0.21);

    // Subtle edge fade so washes never hard-clip at the roof perimeter.
    vec2 edgeDist = min(vUv, 1.0 - vUv);
    float edgeMask = smoothstep(0.02, 0.10, min(edgeDist.x, edgeDist.y));

    vec3 cCyan = vec3(0.21, 0.85, 0.91);
    vec3 cViolet = vec3(0.64, 0.36, 1.0);
    vec3 cPink = vec3(1.0, 0.25, 0.64);
    vec3 cBlue = vec3(0.29, 0.66, 1.0);

    vec3 col = cCyan * bWest * 0.28
      + cViolet * bEast * 0.28
      + cPink * bNorth * 0.2
      + cBlue * bSouth * 0.2;

    float alpha = clamp((bWest + bEast) * 0.24 + (bNorth + bSouth) * 0.18, 0.0, 0.32) * edgeMask;
    gl_FragColor = vec4(col, alpha);
    // * The gobo palette above is authored linear; without this the washes render too dark.
    #include <colorspace_fragment>
  }
`;

const ROOF_MARKING_PAINT = 0xa59c85;
const STAGE_LANE_OFFSET = 3.52;

function stageLaneColor(x) {
  return x < 0 ? NIGHT_SHIFT_NEON_COLORS.cyan : NIGHT_SHIFT_NEON_COLORS.violet;
}

/** Draw an open chevron with its point in the supplied direction. */
function addRoofChevron(parts, x, y, z, dx, dz, color, scale = 1) {
  const angle = Math.atan2(-dz, dx);
  for (const side of [-1, 1]) {
    addPaintedBox(parts, 0.82 * scale, 0.012, 0.10 * scale,
      x + side * dz * 0.28 * scale, y, z - side * dx * 0.28 * scale,
      color, angle - side * Math.PI / 4);
  }
}

function addRampLaneStripe(parts, ramp, x, color, startSegment = 0) {
  const segments = ramp.heights.length - 1;
  const run = ramp.crestZ - ramp.toeZ;
  const toeZ = ramp.toeZ + run * startSegment / segments;
  const stripeRun = ramp.crestZ - toeZ;
  const stripeSegments = segments - startSegment;
  const geometry = new THREE.BoxGeometry(0.13, 0.012, Math.abs(stripeRun), 1, 1, stripeSegments);
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const index = startSegment + Math.round((positions.getZ(i) / stripeRun + 0.5) * stripeSegments);
    positions.setY(i, positions.getY(i) + ramp.heights[index]);
  }
  geometry.translate(x, 0.023, (toeZ + ramp.crestZ) / 2);
  geometry.computeVertexNormals();
  parts.push(colorGeometry(geometry, color));
}

/**
 * Detail shared by both graphics tiers. Hardware hugs existing prop faces and stage
 * plinths. Wayfinding is painted into the deck or onto the AC grilles. Animated EQ bars,
 * turbine rotors, stage floor tiles, club washes, party motes, and High/Med updraft shimmer
 * run deterministically in `update(timeMs)`.
 * @param {THREE.Group} root
 * @param {typeof import("./rooftop.js").NIGHT_SHIFT_BLOCKOUT_LAYOUT} layout
 * @param {number} stageTop
 * @param {number} plinthHeight
 * @param {ReturnType<typeof import("./rooftop.js").getNightShiftSpawnPlatforms>} spawnPlatforms
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function createNightShiftArenaFinish(root, layout, stageTop, plinthHeight, spawnPlatforms, options = {}) {
  const reducedMotion = options.reducedMotion ?? (
    typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true
  );
  const hardware = [];
  const lights = [];
  const eqSpecs = [];
  const steel = 0x778698;
  const dark = 0x202635;
  const route = 0xffbb4f;
  const vertical = 0xf458db;

  // Quiet warm paint marks the safe side of the roof edge. Color is reserved
  // for stage access and the two kinds of launcher.
  const mainRoof = layout.mainRoofs[0];
  addNightShiftMarquee(hardware, lights, mainRoof.depth / 2);
  addNightShiftTowerRim(hardware, lights, mainRoof.width / 2);
  for (const axis of ["x", "z"]) {
    const edge = (axis === "x" ? mainRoof.width : mainRoof.depth) / 2 - 0.85;
    for (const side of [-1, 1]) {
      for (const run of [-25, -19, -13, -7, 7, 13, 19, 25]) {
        addPaintedBox(hardware, 3.6, 0.012, 0.18,
          axis === "x" ? side * edge : run, 0.020, axis === "z" ? side * edge : run,
          ROOF_MARKING_PAINT, axis === "x" ? Math.PI / 2 : 0);
      }
    }
  }

  // Each ramp has a matched pair of lines that follow its actual curvature.
  // Carry those lines onto the stage, with a gap through the vent zone.
  for (const ramp of layout.stageRamps) {
    const uphill = Math.sign(ramp.crestZ - ramp.toeZ);
    const accent = stageLaneColor(ramp.x);
    for (const side of [-1, 1]) {
      const x = ramp.x + side * STAGE_LANE_OFFSET;
      addRampLaneStripe(lights, ramp, x, accent, side === uphill ? 0 : ramp.sideEntry.endSegment);
      addPaintedBox(lights, 0.13, 0.012, 3.8, x, stageTop + 0.023, ramp.crestZ + uphill * 1.9, accent);
      addPaintedBox(lights, 0.13, 0.012, 2.6, x, stageTop + 0.023, ramp.crestZ + uphill * 9.8, accent);
    }
    // Follow the open entry perimeter with short reflective paint strokes.
    const bendZ = ramp.toeZ + (ramp.crestZ - ramp.toeZ) * ramp.sideEntry.endSegment / (ramp.heights.length - 1);
    const edgeX = ramp.x - uphill * ramp.halfWidth;
    const paintRadius = ramp.sideEntry.width + 0.14;
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) * Math.PI / 24;
      const paint = new THREE.BoxGeometry(0.14, 0.012, 0.72);
      paint.rotateY(a);
      paint.translate(edgeX - uphill * paintRadius * Math.cos(a), 0.02,
        bendZ + uphill * paintRadius * Math.sin(a));
      hardware.push(colorGeometry(paint, ROOF_MARKING_PAINT));
    }
    for (let i = 0; i < 6; i++) {
      const along = (i + 0.5) / 6;
      addPaintedBox(hardware, 0.14, 0.012, 0.76, edgeX - uphill * paintRadius, 0.02,
        ramp.toeZ + along * (bendZ - ramp.toeZ), ROOF_MARKING_PAINT);
      addPaintedBox(hardware, 0.84, 0.012, 0.14, edgeX - uphill * paintRadius * along,
        0.02, ramp.toeZ - uphill * 0.14, ROOF_MARKING_PAINT);
    }
    const sideEntryX = ramp.x - uphill * (ramp.halfWidth + ramp.sideEntry.width);
    const sideEntryZ = ramp.toeZ + (ramp.crestZ - ramp.toeZ) * ramp.sideEntry.endSegment
      / (2 * (ramp.heights.length - 1));
    addRoofChevron(hardware, sideEntryX - uphill * 1.1, 0.025, sideEntryZ,
      uphill, 0, ROOF_MARKING_PAINT, 1.4);
    addRoofChevron(hardware, sideEntryX + uphill * 3, 0.025,
      2 * sideEntryZ - ramp.toeZ + uphill * 7.5, uphill, -uphill, ROOF_MARKING_PAINT, 1.4);
    for (const distance of [1.3, 3.2]) {
      addRoofChevron(hardware, ramp.x, 0.025, ramp.toeZ - uphill * distance,
        0, uphill, ROOF_MARKING_PAINT, 1.6);
    }

    // Flush steel transition plates at the ramp toe and crest (strictly < stageTop + 0.024).
    const plateWidth = ramp.halfWidth * 2 - 0.16;
    addPaintedBox(hardware, plateWidth, 0.012, 0.62, ramp.x, 0.014, ramp.toeZ - uphill * 0.24, 0x4b5b6c);
    addPaintedBox(hardware, plateWidth, 0.012, 0.54, ramp.x, stageTop + 0.012, ramp.crestZ + uphill * 0.22, 0x4b5b6c);
    for (const boltX of [-ramp.halfWidth + 0.55, -1.6, 1.6, ramp.halfWidth - 0.55]) {
      addPaintedBox(hardware, 0.14, 0.014, 0.14, ramp.x + boltX, 0.017, ramp.toeZ - uphill * 0.24, 0x7d8f9f);
      addPaintedBox(hardware, 0.14, 0.014, 0.14, ramp.x + boltX, stageTop + 0.015, ramp.crestZ + uphill * 0.22, 0x7d8f9f);
    }

    // Warn only along the raised edge beyond the driveable bank.
    const segments = ramp.heights.length - 1;
    const run = ramp.crestZ - ramp.toeZ;
    const outerEdgeX = ramp.x + uphill * (ramp.halfWidth - 0.16);
    for (let seg = 1; seg < segments; seg += 2) {
      const z0 = ramp.toeZ + run * (seg / segments);
      const z1 = ramp.toeZ + run * (Math.min(segments, seg + 1) / segments);
      const y0 = ramp.heights[seg];
      const y1 = ramp.heights[Math.min(segments, seg + 1)];
      const segLen = Math.hypot(z1 - z0, y1 - y0);
      const pitch = Math.atan2(y1 - y0, (z1 - z0) * uphill);
      const dash = new THREE.BoxGeometry(0.18, 0.016, segLen * 0.78);
      dash.rotateX(-pitch * uphill);
      dash.translate(outerEdgeX, (y0 + y1) * 0.5 + 0.018, (z0 + z1) * 0.5);
      hardware.push(colorGeometry(dash, seg % 4 === 1 ? 0xd9a84e : 0x394756));
    }

    // Only midfield needs ticks. The outer bank already borders the safety stripe.
    for (let seg = 2; seg <= ramp.sideEntry.endSegment; seg += 3) {
      const z = ramp.toeZ + run * (seg / segments);
      addPaintedBox(hardware, 0.14, 0.012, 0.65, sideEntryX, 0.017, z, ROOF_MARKING_PAINT);
    }

    // Open touring-truss support legs + diagonal cross-bracing under the unguarded high span
    // (purely visual, strictly tucked below the ramp soffit; zero colliders).
    for (const frac of [0.56, 0.78]) {
      const seg = Math.round(frac * segments);
      const z = ramp.toeZ + run * (seg / segments);
      const soffitY = ramp.heights[seg] - 0.22;
      if (soffitY > 0.6) {
        const legOffset = ramp.halfWidth - 0.55;
        for (const side of [-1, 1]) {
          addPaintedBox(hardware, 0.16, soffitY, 0.16, ramp.x + side * legOffset, soffitY * 0.5, z, 0x3b4958);
          addPaintedBox(hardware, 0.34, 0.06, 0.34, ramp.x + side * legOffset, 0.03, z, 0x5c6e7f);
        }
        addPaintedBox(hardware, legOffset * 2, 0.12, 0.12, ramp.x, soffitY - 0.12, z, 0x4b5a6a);
      }
    }
  }

  // Center-deck visual anchor: weathered rooftop service/party ring + gaffer-taped cable mats
  // linking SIDE A and SIDE B (strictly flush <= 0.020m, zero colliders).
  const centerRingRadius = 7.4;
  const centerRingSegments = 16;
  for (let s = 0; s < centerRingSegments; s += 1) {
    const a = (s / centerRingSegments) * Math.PI * 2;
    const segLen = (2 * Math.PI * centerRingRadius) / centerRingSegments;
    addPaintedBox(
      hardware,
      segLen * 0.86,
      0.011,
      0.24,
      Math.sin(a) * centerRingRadius,
      0.014,
      Math.cos(a) * centerRingRadius,
      s % 2 === 0 ? ROOF_MARKING_PAINT : 0x3b4a5b,
      a,
    );
  }
  // Inner hub plate + cardinal cross-ticks at (0, 0).
  addPaintedBox(hardware, 1.8, 0.011, 1.8, 0, 0.014, 0, 0x263140, Math.PI / 4);
  addPaintedBox(hardware, 1.2, 0.012, 1.2, 0, 0.016, 0, 0x49596b, Math.PI / 4);
  for (const dir of [-1, 1]) {
    addPaintedBox(hardware, 1.9, 0.011, 0.18, dir * 5.1, 0.014, 0, ROOF_MARKING_PAINT);
    addPaintedBox(hardware, 0.18, 0.011, 1.9, 0, 0.014, dir * 5.1, ROOF_MARKING_PAINT);
    // Gaffer-taped power cable mats connecting the center ring to SIDE A (west) and SIDE B (east).
    const matX = dir * 12.1;
    const accent = stageLaneColor(dir);
    addPaintedBox(hardware, 8.6, 0.011, 0.68, matX, 0.014, 0, 0x1b222e);
    for (const tapeX of [-3.2, -1.1, 1.1, 3.2]) {
      addPaintedBox(hardware, 0.24, 0.012, 0.72, matX + tapeX, 0.016, 0, 0x627385);
    }
    addPaintedBox(lights, 7.8, 0.010, 0.055, matX, 0.018, 0.26, accent);
    addPaintedBox(lights, 7.8, 0.010, 0.055, matX, 0.018, -0.26, accent);
  }

  // Put amber lead-in arrows before each corner launcher in the direction of flight.
  for (const launcher of layout.acLaunchers) {
    if (launcher.kind !== "route") continue;
    const dx = launcher.targetX - launcher.x;
    const dz = launcher.targetZ - launcher.z;
    const distanceToDeck = Math.hypot(dx, dz);
    const fx = dx / distanceToDeck;
    const fz = dz / distanceToDeck;
    for (const distance of [3.1, 4.7, 6.3]) {
      addRoofChevron(lights, launcher.x - fx * distance, 0.026, launcher.z - fz * distance,
        fx, fz, route);
    }
  }

  for (const deck of spawnPlatforms) {
    const cos = Math.cos(deck.yaw);
    const sin = Math.sin(deck.yaw);
    const placeOnDeck = (w, h, d, lx, y, lz, color, target = hardware) => {
      addPaintedBox(
        target,
        w,
        h,
        d,
        deck.x + lx * cos + lz * sin,
        y,
        deck.z - lx * sin + lz * cos,
        color,
        deck.yaw,
      );
    };
    const lipY = deck.y + deck.height / 2;
    const soffitY = deck.y - deck.height / 2;
    const halfW = deck.width / 2;
    const halfD = deck.depth / 2;

    // Front launch lip + flush side/rear steel deck-edge coping frames (zero snag above lipY + 0.025).
    placeOnDeck(deck.width - 0.24, 0.019, 0.36, 0, lipY + 0.012, -(halfD - 0.18), steel);
    placeOnDeck(deck.width - 0.24, 0.016, 0.22, 0, lipY + 0.010, halfD - 0.12, 0x4c5d6e);
    for (const side of [-1, 1]) {
      placeOnDeck(0.22, 0.016, deck.depth - 0.36, side * (halfW - 0.12), lipY + 0.010, 0, 0x4c5d6e);
    }

    for (const offset of [0.65, 1.65]) {
      const z = -halfD + offset;
      addRoofChevron(hardware, deck.x + z * sin, lipY + 0.024, deck.z + z * cos,
        -sin, -cos, ROOF_MARKING_PAINT, 1.12);
    }

    // Underside cantilever steel support brackets & recessed launch-edge soffit glow strip
    // strictly tucked under the 0.5m slab overhang (never intruding onto the driveable deck).
    placeOnDeck(deck.width - 0.45, 0.055, 0.09, 0, soffitY - 0.03, -(halfD - 0.22), NIGHT_SHIFT_NEON_COLORS.cyan, lights);
    for (const bx of [-halfW + 0.65, 0, halfW - 0.65]) {
      for (const sideZ of [-1, 1]) {
        placeOnDeck(0.24, 0.24, 0.44, bx, soffitY - 0.12, sideZ * (halfD - 0.28), 0x495b6c);
        placeOnDeck(0.18, 0.38, 0.22, bx, soffitY - 0.36, sideZ * (halfD - 0.40), 0x334252);
      }
    }
    for (const bz of [-halfD + 0.65, halfD - 0.65]) {
      for (const sideX of [-1, 1]) {
        placeOnDeck(0.44, 0.24, 0.24, sideX * (halfW - 0.28), soffitY - 0.12, bz, 0x495b6c);
      }
    }
  }

  for (const stage of layout.highRoofPlinths) {
    const inward = -Math.sign(stage.x);
    const faceX = stage.x + inward * (stage.width / 2 + 0.025);
    const accent = stage.x < 0 ? 0x43cfd8 : 0xa979ff;
    const panelY = plinthHeight * 0.5;
    // Amber jambs mark the launcher-facing landing span without crossing the deck.
    for (const side of [-1, 1]) {
      const z = stage.z + side * 3.75;
      addPaintedBox(hardware, 0.12, 0.62, 0.85, faceX, plinthHeight - 0.42, z, dark);
      addPaintedBox(lights, 0.04, 0.14, 0.68, faceX + inward * 0.08, plinthHeight - 0.24, z, route);
      addPaintedBox(lights, 0.04, 0.37, 0.14, faceX + inward * 0.08, plinthHeight - 0.46, z + side * 0.27, route);
    }
    addPaintedBox(hardware, 0.09, 1.19, 8.3, faceX, panelY, stage.z, dark);
    for (const side of [-1, 1]) {
      addPaintedBox(hardware, 0.115, 0.14, 8.65, faceX, panelY + side * 0.78, stage.z, 0x46525d);
      addPaintedBox(hardware, 0.115, 1.62, 0.16, faceX, panelY, stage.z + side * 4.24, 0x46525d);
      // Recessed vertical backlit acrylic channel framing the EQ bay.
      addPaintedBox(hardware, 0.10, 1.46, 0.14, faceX, panelY, stage.z + side * 4.52, 0x161f2b);
      addPaintedBox(lights, 0.036, 1.24, 0.045, faceX + inward * 0.055, panelY, stage.z + side * 4.52, accent);
    }
    // Lower touring base kick-plate & recessed amplifier vents beneath the EQ frame.
    addPaintedBox(hardware, 0.11, 0.34, 9.4, faceX, 0.20, stage.z, 0x263140);
    for (const ventZ of [-2.8, 0, 2.8]) {
      addPaintedBox(hardware, 0.125, 0.18, 2.1, faceX, 0.21, stage.z + ventZ, 0x101620);
      addPaintedBox(hardware, 0.132, 0.035, 1.95, faceX, 0.21, stage.z + ventZ, 0x4b5968);
    }
    addPaintedBox(lights, 0.05, 0.055, 8.1, faceX + inward * 0.05, panelY - 0.65, stage.z, accent);
    addPaintedBox(lights, 0.05, 0.055, 8.1, faceX + inward * 0.05, panelY + 0.65, stage.z, accent);
    // Outer (cliff-facing) stage plinth service fascia: ballast ribs, cable box, and accent trim.
    const backFaceX = stage.x - inward * (stage.width / 2 + 0.025);
    addPaintedBox(hardware, 0.09, 1.56, 9.2, backFaceX, plinthHeight * 0.54, stage.z, 0x161f2a);
    addPaintedBox(hardware, 0.11, 0.14, 9.5, backFaceX, plinthHeight * 0.84, stage.z, 0x566472);
    addPaintedBox(hardware, 0.11, 0.14, 9.5, backFaceX, 0.24, stage.z, 0x3b4856);
    for (const ribZ of [-3.6, -1.2, 1.2, 3.6]) {
      addPaintedBox(hardware, 0.13, plinthHeight - 0.45, 0.22, backFaceX, plinthHeight * 0.52, stage.z + ribZ, 0x455362);
    }
    addPaintedBox(lights, 0.04, 0.05, 7.6, backFaceX - inward * 0.045, plinthHeight * 0.78, stage.z, accent);
    // Beveled structural corner bumper ribs on each raised stage plinth (strictly below deck top).
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = stage.x + sx * (stage.width * 0.5 + 0.04);
        const cz = stage.z + sz * (stage.depth * 0.5 + 0.04);
        addPaintedBox(hardware, 0.28, plinthHeight - 0.14, 0.28, cx, plinthHeight * 0.5, cz, 0x3b4858);
        for (const bandY of [0.32, plinthHeight * 0.52, plinthHeight - 0.34]) {
          addPaintedBox(hardware, 0.34, 0.11, 0.34, cx, bandY, cz, 0x677988);
        }
      }
    }
    // Animated equalizers on the existing plinth face give the stages live club motion.
    const columns = [2, 4, 3, 6, 8, 5, 7, 4, 2];
    for (const [bankIndex, offset] of [-2.05, 2.05].entries()) {
      for (const [colIndex, baseBars] of columns.entries()) {
        const barZ = stage.z + offset + (colIndex - 4) * 0.31;
        eqSpecs.push({
          x: faceX + inward * 0.068,
          baseY: panelY - 0.46,
          z: barZ,
          baseHeight: baseBars * 0.115,
          phase: colIndex * 0.72 + bankIndex * 2.1 + (stage.x < 0 ? 0 : 1.4),
          accent,
        });
      }
    }

    const stageName = stage.x < 0 ? "SIDE A" : "SIDE B";
    for (const face of [-1, 1]) {
      const faceZ = stage.z + face * stage.depth / 2;
      const front = (offset) => faceZ + face * offset;
      const topRail = plinthHeight * 0.84;
      const bottomRail = plinthHeight * 0.33;
      addPaintedBox(hardware, 9.62, 1.59, 0.053,
        stage.x, plinthHeight * 0.585, front(0.031), 0x151d27);
      addPaintedBox(hardware, 9.84, 0.16, 0.091, stage.x, topRail, front(0.05), 0x5a656e);
      addPaintedBox(hardware, 9.84, 0.12, 0.091, stage.x, bottomRail, front(0.05), 0x3e4753);
      // Heavy steel base kick-plate + recessed road-case tie-down latches along bottom of flank.
      addPaintedBox(hardware, 9.84, 0.28, 0.082, stage.x, 0.18, front(0.042), 0x283342);
      for (const latchX of [-3.9, -1.65, 1.65, 3.9]) {
        addPaintedBox(hardware, 0.24, 0.14, 0.095, stage.x + latchX, 0.18, front(0.052), 0x647585);
      }
      addPaintedBox(hardware, 2.64, 0.75, 0.044,
        stage.x, plinthHeight * 0.58, front(0.068), 0x2f3b48);
      addPaintedBox(hardware, 2.41, 0.51, 0.015,
        stage.x, plinthHeight * 0.58, front(0.092), 0x15181e);
      addNightShiftStencil(hardware, stageName, 0.063, stage.x, plinthHeight * 0.58, front(0.104), face);

      for (const side of [-1, 1]) {
        addPaintedBox(hardware, 0.18, 1.46, 0.083,
          stage.x + side * 4.8, plinthHeight * 0.585, front(0.055), 0x56636d);
        // Vertical backlit acrylic channel accent flanking the SIDE A / SIDE B nameplate.
        addPaintedBox(hardware, 0.12, 0.94, 0.064,
          stage.x + side * 1.48, plinthHeight * 0.58, front(0.056), 0x121924);
        addPaintedBox(lights, 0.042, 0.78, 0.022,
          stage.x + side * 1.48, plinthHeight * 0.58, front(0.088), accent);

        // Recessed dual-18" touring subwoofer driver array with steel surround rings & dust caps.
        const x = stage.x + side * 3.16;
        const subY = plinthHeight * 0.55;
        addPaintedBox(hardware, 2.74, 0.74, 0.032, x, subY, front(0.056), 0x0e131b);
        for (const subOffset of [-0.66, 0.66]) {
          const sx = x + subOffset;
          for (const [radius, depthOffset, col] of [
            [0.31, 0.072, 0x5a6a79],
            [0.255, 0.082, 0x121822],
            [0.105, 0.092, 0x3b4858],
          ]) {
            const cone = new THREE.CylinderGeometry(radius, radius, 0.022, 16);
            cone.rotateX(Math.PI / 2).translate(sx, subY, front(depthOffset));
            hardware.push(colorGeometry(cone, col));
          }
        }
        // Protective touring grille crossbars across the subwoofer bay.
        for (const row of [-1, 1]) {
          addPaintedBox(hardware, 2.66, 0.032, 0.026, x, subY + row * 0.25, front(0.096), 0x4a5866);
        }
        for (const section of [-1, 0, 1]) {
          addPaintedBox(lights, 0.73, 0.052, 0.014,
            stage.x + side * 2.94 + section * 0.82, topRail - 0.145, front(0.083), accent);
        }
      }
    }

    // Flush touring stage-edge coping rails around the 12m x 12m top perimeter (strictly < 3.43).
    for (const side of [-1, 1]) {
      const x = stage.x + side * 5.69;
      addPaintedBox(hardware, 0.24, 0.014, 11.72, stage.x + side * 5.84, stageTop + 0.011, stage.z, 0x4d5c6c);
      addPaintedBox(hardware, 11.72, 0.014, 0.24, stage.x, stageTop + 0.011, stage.z + side * 5.84, 0x4d5c6c);
      addPaintedBox(lights, 0.063, 0.012, 7.5, x, stageTop + 0.018, stage.z, accent);
      for (const end of [-1, 1]) {
        // Corner tie-down plates + inner landing brackets framing the stage without covering its center.
        addPaintedBox(hardware, 0.56, 0.016, 0.56,
          stage.x + side * 5.64, stageTop + 0.013, stage.z + end * 5.64, 0x67798a);
        addPaintedBox(hardware, 1.24, 0.014, 0.12,
          stage.x + side * 2.85, stageTop + 0.016, stage.z + end * 2.8, steel);
        addPaintedBox(hardware, 0.12, 0.014, 1.24,
          stage.x + side * 3.42, stageTop + 0.016, stage.z + end * 2.23, steel);
      }
    }
  }

  for (const prop of layout.propBoxes) {
    const face = prop.x < 0 ? 1 : -1;
    const frontZ = prop.z + face * (prop.depth / 2 + 0.024);
    // Folded corner caps and rubbed edges follow the cabinet face.
    for (const side of [-1, 1]) {
      const x = prop.x + side * prop.width * 0.44;
      for (const end of [-1, 1]) {
        const y = prop.y + end * prop.height * 0.42;
        addPaintedBox(hardware, prop.width * 0.12, 0.1, 0.08, x - side * 0.09, y, frontZ, steel);
        addPaintedBox(hardware, 0.1, prop.height * 0.18, 0.075, x, y - end * prop.height * 0.08, frontZ, 0x4b5867);
      }
    }
    if (prop.kind === "speaker") {
      addPaintedBox(hardware, prop.width * 0.79, prop.height * 0.84, 0.05,
        prop.x, prop.y, frontZ, dark);
      for (const [offset, size] of [[-0.19, 0.26], [0.24, 0.15]]) {
        const driverY = prop.y + prop.height * offset;
        const radius = Math.min(prop.width, prop.height) * size;
        for (const [scale, faceOffset, color] of [[1, 0.042, steel], [0.81, 0.063, 0x101421], [0.35, 0.082, 0x475263]]) {
          const driver = new THREE.CylinderGeometry(radius * scale, radius * scale, 0.032, 18);
          driver.rotateX(Math.PI / 2).translate(prop.x, driverY, frontZ + face * faceOffset);
          hardware.push(colorGeometry(driver, color));
        }
      }
      // Top rigging fly-bar, rubber bumpers, and recessed side carry handles.
      const topY = prop.y + prop.height * 0.5;
      addPaintedBox(hardware, prop.width * 0.86, 0.06, prop.depth * 0.72, prop.x, topY + 0.03, prop.z, 0x262e3a);
      for (const side of [-1, 1]) {
        const sideX = prop.x + side * (prop.width * 0.5 + 0.02);
        addPaintedBox(hardware, 0.04, 0.44, 0.32, sideX, prop.y + 0.08, prop.z, dark);
        addPaintedBox(hardware, 0.055, 0.06, 0.26, sideX, prop.y + 0.08, prop.z, steel);
        addPaintedBox(hardware, 0.26, 0.10, prop.depth * 0.86, prop.x + side * (prop.width * 0.42), topY + 0.05, prop.z, 0x526170);
      }
      // 3-step clip-meter LED stack on the upper right baffle.
      for (const [barIndex, barColor] of [0x3fe0a8, 0xf2ae5a, 0xff4c75].entries()) {
        addPaintedBox(lights, 0.15, 0.052, 0.028,
          prop.x + prop.width * 0.32, prop.y + prop.height * 0.25 + barIndex * 0.095,
          frontZ + face * 0.035, barColor);
      }
    } else {
      addPaintedBox(hardware, 1.49, 1.04, 0.035, prop.x, prop.y, frontZ, dark);
      for (let louver = -3; louver <= 3; louver++) {
        const blade = new THREE.BoxGeometry(1.39, 0.058, 0.10);
        blade.rotateX(-0.32).translate(prop.x, prop.y + louver * 0.136, frontZ + face * 0.04);
        hardware.push(colorGeometry(blade, louver === 2 ? 0x9b9889 : steel));
      }
      // Top condenser fan shroud + guard crossbars and side service disconnect box.
      const topY = prop.y + prop.height * 0.5;
      const shroud = new THREE.CylinderGeometry(0.56, 0.62, 0.10, 14);
      shroud.translate(prop.x, topY + 0.05, prop.z);
      hardware.push(colorGeometry(shroud, 0x26313e));
      const well = new THREE.CylinderGeometry(0.46, 0.46, 0.03, 14);
      well.translate(prop.x, topY + 0.095, prop.z);
      hardware.push(colorGeometry(well, 0x101620));
      addPaintedBox(hardware, 0.96, 0.03, 0.05, prop.x, topY + 0.115, prop.z, steel);
      addPaintedBox(hardware, 0.05, 0.03, 0.96, prop.x, topY + 0.115, prop.z, steel);
      const sideSign = -Math.sign(prop.x);
      addPaintedBox(hardware, 0.12, 0.48, 0.34, prop.x + sideSign * (prop.width * 0.5 + 0.05), prop.y + 0.06, prop.z, 0x3b4856);
      addPaintedBox(lights, 0.08, 0.06, 0.026,
        prop.x - prop.width * 0.34, prop.y + prop.height * 0.36, frontZ + face * 0.032, 0x45e69a);
    }
  }

  for (const launcher of layout.acLaunchers) {
    const { x, z, halfWidth } = launcher;
    const border = halfWidth - 0.13;
    const diameter = border * 2;
    const surfaceY = launcher.surfaceY ?? 0;
    const color = launcher.kind === "route" ? route : vertical;
    // Recessed dark fan intake well strictly above acBases top (0.13) and below 0.185 clearance.
    addPaintedBox(hardware, diameter - 0.18, 0.012, diameter - 0.18, x, surfaceY + 0.136, z, 0x090e16);
    // Flush circular turbine bellmouth shroud collar + inner brushed intake ring.
    const bellRadius = border - 0.18;
    const segments = 16;
    for (let s = 0; s < segments; s += 1) {
      const angle = (s / segments) * Math.PI * 2;
      const segLen = (2 * Math.PI * bellRadius) / segments + 0.05;
      addPaintedBox(
        hardware,
        segLen,
        0.026,
        0.16,
        x + Math.sin(angle) * bellRadius,
        surfaceY + 0.146,
        z + Math.cos(angle) * bellRadius,
        0x364454,
        angle,
      );
      addPaintedBox(
        hardware,
        segLen * 0.92,
        0.022,
        0.055,
        x + Math.sin(angle) * (bellRadius - 0.09),
        surfaceY + 0.151,
        z + Math.cos(angle) * (bellRadius - 0.09),
        0x6c7e90,
        angle,
      );
    }
    // Outer steel curb frame + corner bolted tie-down plates.
    for (const side of [-1, 1]) {
      addPaintedBox(hardware, 0.16, 0.028, diameter, x + side * border, surfaceY + 0.145, z, steel);
      addPaintedBox(hardware, diameter, 0.028, 0.16, x, surfaceY + 0.145, z + side * border, steel);
      for (const end of [-1, 1]) {
        addPaintedBox(hardware, 0.50, 0.034, 0.50, x + side * (border - 0.15), surfaceY + 0.149,
          z + end * (border - 0.15), 0x3b4958);
        addPaintedBox(hardware, 0.12, 0.036, 0.12, x + side * (border - 0.06), surfaceY + 0.151,
          z + end * (border - 0.06), 0x778899);
        addPaintedBox(lights, 0.26, 0.022, 0.26, x + side * (border - 0.25), surfaceY + 0.164,
          z + end * (border - 0.25), color);
      }
    }
    // Structural louver cross-frame (4-spoke guard spider + recessed intake slats).
    addPaintedBox(hardware, diameter - 0.28, 0.018, 0.09, x, surfaceY + 0.156, z, 0x485869);
    addPaintedBox(hardware, 0.09, 0.018, diameter - 0.28, x, surfaceY + 0.156, z, 0x485869);
    for (let slat = -6; slat <= 6; slat++) {
      if (slat === 0) continue;
      const offset = slat * bellRadius / 7;
      const span = 2 * Math.sqrt(bellRadius ** 2 - offset ** 2);
      addPaintedBox(hardware, span, 0.009, 0.054, x, surfaceY + 0.156, z + offset, 0x718497);
    }

    if (launcher.kind === "route") {
      const yaw = Math.atan2(z - launcher.targetZ, launcher.targetX - x);
      for (const offset of [-1.13, 1.13]) {
        for (const side of [-1, 1]) {
          const cx = x + offset * Math.cos(yaw) + side * 0.24 * Math.sin(yaw);
          const cz = z - offset * Math.sin(yaw) + side * 0.24 * Math.cos(yaw);
          // Dark housing bevel beneath each chevron light pipe for crisp contrast.
          addPaintedBox(hardware, 0.80, 0.018, 0.18, cx, surfaceY + 0.159,
            cz, 0x101620, yaw + side * Math.PI / 4);
          addPaintedBox(lights, 0.74, 0.022, 0.10, cx, surfaceY + 0.171,
            cz, color, yaw + side * Math.PI / 4);
        }
      }
    } else {
      const diamond = Math.PI / 4;
      for (const side of [-1, 1]) {
        addPaintedBox(hardware, 1.34, 0.018, 0.23, x + side * 0.45, surfaceY + 0.159, z + side * 0.45, 0x101620, diamond);
        addPaintedBox(hardware, 1.34, 0.018, 0.23, x + side * 0.45, surfaceY + 0.159, z - side * 0.45, 0x101620, -diamond);
        addPaintedBox(lights, 1.24, 0.022, 0.145, x + side * 0.45, surfaceY + 0.171, z + side * 0.45, color, diamond);
        addPaintedBox(lights, 1.24, 0.022, 0.145, x + side * 0.45, surfaceY + 0.171, z - side * 0.45, color, -diamond);
      }
      addPaintedBox(hardware, 0.50, 0.018, 0.50, x, surfaceY + 0.159, z, 0x101620, diamond);
      addPaintedBox(lights, 0.38, 0.022, 0.38, x, surfaceY + 0.171, z, color, diamond);
    }
  }

  // Brushed zinc grain on the casings and impeller. The lamps have a separate diffuser.
  const finishMap = (diffuser) => {
    const grain = makeRng(0x414354);
    const pixels = new Uint8Array(64 * 64 * 4);
    for (let row = 0; row < 64; row++) {
      const stripe = grain() * 25;
      for (let col = 0; col < 64; col++) {
        const i = (row * 64 + col) * 4;
        const value = diffuser ? (col % 4 && row % 4 ? 255 : 193) : 205 + stripe + grain() * 25;
        pixels.fill(value, i, i + 3);
        pixels[i + 3] = 255;
      }
    }
    const map = new THREE.DataTexture(pixels, 64, 64);
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  };
  const zinc = finishMap(false);
  const lens = finishMap(true);
  const fixtures = new THREE.Mesh(mergeOwnedGeometries(hardware), new THREE.MeshStandardMaterial({
    map: zinc,
    vertexColors: true,
    metalness: 0.22,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  }));
  fixtures.name = "night-shift-stage-hardware";
  const signals = new THREE.Mesh(mergeOwnedGeometries(lights), new THREE.MeshBasicMaterial({
    map: lens,
    vertexColors: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  }));
  signals.name = "night-shift-stage-signals";

  // Animated flush dance-floor light tiles on Side A (cyan) & Side B (violet) raised stages.
  const stageTileSpecs = [];
  for (const stage of layout.highRoofPlinths) {
    const accent = stageLaneColor(stage.x);
    const alt = stage.x < 0 ? NIGHT_SHIFT_NEON_COLORS.blue : NIGHT_SHIFT_NEON_COLORS.pink;
    for (const side of [-1, 1]) {
      for (const offset of [-4.6, -2.75, 2.75, 4.6]) {
        stageTileSpecs.push({
          x: stage.x + side * (STAGE_LANE_OFFSET + 0.44),
          y: stageTop + 0.019,
          z: stage.z + offset,
          phase: Math.abs(offset) * 0.48 + (stage.x < 0 ? 0 : 1.8),
          accent,
          alt,
        });
      }
    }
  }
  const stageTileGeometry = new THREE.PlaneGeometry(0.42, 1.18);
  stageTileGeometry.rotateX(-Math.PI / 2);
  const stageTsl = getWebGpuTsl();
  const stageTileMaterial = stageTsl?.createNightShiftStageLedTsl
    ? stageTsl.createNightShiftStageLedTsl()
    : new THREE.ShaderMaterial({
      vertexShader: STAGE_LED_VERTEX,
      fragmentShader: STAGE_LED_FRAGMENT,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
  if (!stageTsl?.createNightShiftStageLedTsl) {
    stageTileMaterial.customProgramCacheKey = () => "night-shift-stage-led-v2";
  }
  const stageTiles = new THREE.InstancedMesh(stageTileGeometry, stageTileMaterial, stageTileSpecs.length);
  stageTiles.name = "night-shift-stage-floor-tiles";
  const tileMatrix = new THREE.Matrix4();
  for (const [index, tile] of stageTileSpecs.entries()) {
    tileMatrix.makeTranslation(tile.x, tile.y, tile.z);
    stageTiles.setMatrixAt(index, tileMatrix);
  }
  stageTiles.instanceMatrix.needsUpdate = true;

  // Slow-drifting colored club light-wash pools flush across the wet roof deck (High/Med only).
  const clubWashGeometry = new THREE.PlaneGeometry(70, 70);
  clubWashGeometry.rotateX(-Math.PI / 2);
  clubWashGeometry.translate(0, 0.026, 0);
  const clubWashMaterial = stageTsl?.createNightShiftClubWashTsl
    ? stageTsl.createNightShiftClubWashTsl()
    : new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: CLUB_WASH_VERTEX,
    fragmentShader: CLUB_WASH_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const clubWashes = new THREE.Mesh(clubWashGeometry, clubWashMaterial);
  clubWashes.name = "night-shift-club-washes";

  // Subtle rising glowing party embers / bokeh motes around the roof perimeter & stages (High/Med).
  const moteRandom = makeRng(0x4e534d54);
  const motePalette = [
    NIGHT_SHIFT_NEON_COLORS.cyan,
    NIGHT_SHIFT_NEON_COLORS.pink,
    NIGHT_SHIFT_NEON_COLORS.violet,
    0xffc966,
  ];
  const moteSpecs = Array.from({ length: 44 }, (_, index) => {
    const edge = index % 4;
    const along = (moteRandom() * 2 - 1) * 34;
    const offset = 33.5 + moteRandom() * 4.5;
    const x = edge === 0 ? offset : edge === 1 ? -offset : along;
    const z = edge === 2 ? offset : edge === 3 ? -offset : along;
    return {
      x,
      z,
      baseY: 0.4 + moteRandom() * 5.2,
      speed: 0.45 + moteRandom() * 0.65,
      sway: 0.35 + moteRandom() * 0.55,
      phase: moteRandom() * Math.PI * 2,
      size: 0.09 + moteRandom() * 0.11,
      color: motePalette[index % motePalette.length],
    };
  });
  const moteGeometry = new THREE.SphereGeometry(1, 5, 4);
  const moteMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const partyMotes = new THREE.InstancedMesh(moteGeometry, moteMaterial, moteSpecs.length);
  partyMotes.name = "night-shift-party-motes";
  const moteColor = new THREE.Color();
  for (const [index, mote] of moteSpecs.entries()) {
    partyMotes.setColorAt(index, moteColor.setHex(mote.color));
  }
  if (partyMotes.instanceColor) partyMotes.instanceColor.needsUpdate = true;

  // Live animated equalizer columns (1 instanced draw call).
  const eqGeometry = new THREE.BoxGeometry(0.036, 1, 0.23);
  const eqMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const eqBars = new THREE.InstancedMesh(eqGeometry, eqMaterial, eqSpecs.length);
  eqBars.name = "night-shift-stage-eq";

  // Spinning 6-blade dual-vane turbine rotors recessed strictly beneath the AC louver slats (y <= 0.148).
  const rotorParts = [];
  const hub = new THREE.CylinderGeometry(0.28, 0.36, 0.014, 12);
  rotorParts.push(hub);
  const hubRing = new THREE.CylinderGeometry(0.46, 0.48, 0.008, 12);
  hubRing.translate(0, -0.002, 0);
  rotorParts.push(hubRing);
  for (let blade = 0; blade < 6; blade += 1) {
    const angle = blade * (Math.PI / 3);
    const fin = new THREE.BoxGeometry(1.22, 0.008, 0.36);
    fin.translate(0.96, 0, 0.12);
    fin.rotateY(angle);
    rotorParts.push(fin);
    const innerVane = new THREE.BoxGeometry(0.87, 0.006, 0.15);
    innerVane.translate(1.03, -0.001, 0.36);
    innerVane.rotateY(angle);
    rotorParts.push(innerVane);
  }
  const rotorGeometry = mergeOwnedGeometries(rotorParts);
  const rotorMaterial = new THREE.MeshStandardMaterial({
    map: zinc,
    // Match the housing's depth bias. At shallow angles its intake otherwise hides the fan.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    color: 0x526478,
    metalness: 0.24,
    roughness: 0.78,
  });
  const rotors = new THREE.InstancedMesh(rotorGeometry, rotorMaterial, layout.acLaunchers.length);
  rotors.name = "night-shift-ac-rotors";

  // Subtle rising updraft air-shimmer columns above each launcher (High/Med only, 1 draw call).
  const updraftGeometry = new THREE.CylinderGeometry(1.52, 1.62, 1.35, 16, 1, true);
  updraftGeometry.translate(0, 0.675, 0);
  const updraftMaterial = stageTsl?.createNightShiftUpdraftTsl
    ? stageTsl.createNightShiftUpdraftTsl()
    : new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: AC_UPDRAFT_VERTEX,
    fragmentShader: AC_UPDRAFT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const updraft = new THREE.InstancedMesh(updraftGeometry, updraftMaterial, layout.acLaunchers.length);
  updraft.name = "night-shift-ac-updraft";
  const updraftMatrix = new THREE.Matrix4();
  const updraftColor = new THREE.Color();
  for (const [index, launcher] of layout.acLaunchers.entries()) {
    const plumeScale = Math.min(1, (launcher.halfWidth - 0.13) / 1.62);
    updraftMatrix.makeScale(plumeScale, 1, plumeScale);
    updraftMatrix.setPosition(launcher.x, (launcher.surfaceY ?? 0) + 0.16, launcher.z);
    updraft.setMatrixAt(index, updraftMatrix);
    updraft.setColorAt(index, updraftColor.setHex(launcher.kind === "route" ? route : vertical));
  }
  updraft.instanceMatrix.needsUpdate = true;
  if (updraft.instanceColor) updraft.instanceColor.needsUpdate = true;

  const animMatrix = new THREE.Matrix4();
  const animQuat = new THREE.Quaternion();
  const animPos = new THREE.Vector3();
  const animScale = new THREE.Vector3();
  const animColor = new THREE.Color();
  const peakColor = new THREE.Color(0xf2ae5a);
  const pulseFlashColor = new THREE.Color(0xfff4d6);
  const baseColor = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);

  // Per-launcher burst pulse state triggered when a cart fires off an AC vent.
  const LAUNCHER_PULSE_SEC = 0.55;
  const launcherIndexById = new Map(layout.acLaunchers.map((l, idx) => [l.id, idx]));
  const launcherPulseStartSec = new Float32Array(layout.acLaunchers.length).fill(-10);
  let lastAnimTimeSec = 0;

  function writeAnimatedState(timeSeconds) {
    lastAnimTimeSec = timeSeconds;
    const reactive = sampleArenaReactive(timeSeconds * 1000);
    const koBoost = 1 + reactive.koT * 0.45;
    const sdMix = reactive.koT > 0 ? reactive.koT * 0.42 : (reactive.intensityMul > 1.05 ? 0.18 : 0);

    for (const [index, spec] of eqSpecs.entries()) {
      const wave = 0.5 + 0.5 * Math.sin(timeSeconds * 4.2 + spec.phase) * Math.cos(timeSeconds * 1.9 + spec.phase * 0.5);
      const height = THREE.MathUtils.clamp(spec.baseHeight * (0.45 + 0.72 * wave) * koBoost, 0.12, 0.98);
      animPos.set(spec.x, spec.baseY + height * 0.5, spec.z);
      animScale.set(1, height, 1);
      animMatrix.compose(animPos, animQuat.identity(), animScale);
      eqBars.setMatrixAt(index, animMatrix);
      baseColor.setHex(spec.accent);
      animColor.copy(baseColor).lerp(peakColor, THREE.MathUtils.smoothstep(height, 0.56, 0.92));
      if (sdMix > 0) animColor.lerp(reactive.accentColor, sdMix);
      eqBars.setColorAt(index, animColor);
    }
    eqBars.instanceMatrix.needsUpdate = true;
    if (eqBars.instanceColor) eqBars.instanceColor.needsUpdate = true;

    let updraftDirty = false;
    for (const [index, launcher] of layout.acLaunchers.entries()) {
      const elapsed = timeSeconds - launcherPulseStartSec[index];
      const pulseT = elapsed >= 0 && elapsed < LAUNCHER_PULSE_SEC
        ? 1 - elapsed / LAUNCHER_PULSE_SEC
        : 0;
      const pulseEnv = pulseT * pulseT;
      const speed = launcher.kind === "route" ? 2.4 : 3.6;
      const yaw = (timeSeconds * speed + index * 0.8 + pulseEnv * 7.5) % (Math.PI * 2);
      animPos.set(launcher.x, (launcher.surfaceY ?? 0) + 0.143, launcher.z);
      animQuat.setFromAxisAngle(yAxis, yaw);
      const fanScale = (launcher.halfWidth - 0.31) / 1.79;
      animScale.set(fanScale, 1, fanScale);
      animMatrix.compose(animPos, animQuat, animScale);
      rotors.setMatrixAt(index, animMatrix);

      if (pulseEnv > 0 || (elapsed >= LAUNCHER_PULSE_SEC && elapsed < LAUNCHER_PULSE_SEC + 0.15)) {
        const plumeScale = Math.min(1, (launcher.halfWidth - 0.13) / 1.62);
        const xz = plumeScale * (1 + 0.24 * pulseEnv);
        const sy = 1 + 1.85 * pulseEnv;
        updraftMatrix.makeScale(xz, sy, xz);
        updraftMatrix.setPosition(launcher.x, (launcher.surfaceY ?? 0) + 0.16, launcher.z);
        updraft.setMatrixAt(index, updraftMatrix);
        updraftColor.setHex(launcher.kind === "route" ? route : vertical);
        if (pulseEnv > 0) updraftColor.lerp(pulseFlashColor, pulseEnv * 0.72);
        updraft.setColorAt(index, updraftColor);
        updraftDirty = true;
      }
    }
    rotors.instanceMatrix.needsUpdate = true;
    if (updraftDirty) {
      updraft.instanceMatrix.needsUpdate = true;
      if (updraft.instanceColor) updraft.instanceColor.needsUpdate = true;
    }

    for (const [index, tile] of stageTileSpecs.entries()) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSeconds * 3.1 + tile.phase);
      baseColor.setHex(tile.accent);
      animColor.setHex(tile.alt);
      baseColor.lerp(animColor, pulse * 0.65);
      if (reactive.koT > 0) baseColor.lerp(reactive.accentColor, reactive.koT * 0.45);
      baseColor.multiplyScalar((0.45 + 0.55 * pulse) * (1 + reactive.koT * 0.35));
      stageTiles.setColorAt(index, baseColor);
    }
    if (stageTiles.instanceColor) stageTiles.instanceColor.needsUpdate = true;

    for (const [index, mote] of moteSpecs.entries()) {
      const cycle = ((mote.baseY + timeSeconds * mote.speed) % 7.2) + 0.35;
      const fade = Math.sin(Math.min(1, (cycle - 0.35) / 7.2) * Math.PI);
      const scaleVal = mote.size * (0.45 + 0.55 * fade);
      animPos.set(
        mote.x + Math.sin(timeSeconds * 0.9 + mote.phase) * mote.sway,
        cycle,
        mote.z + Math.cos(timeSeconds * 0.75 + mote.phase) * mote.sway,
      );
      animScale.set(scaleVal, scaleVal, scaleVal);
      animMatrix.compose(animPos, animQuat.identity(), animScale);
      partyMotes.setMatrixAt(index, animMatrix);
    }
    partyMotes.instanceMatrix.needsUpdate = true;

    updraftMaterial.uniforms.uTime.value = timeSeconds % 3600;
    clubWashMaterial.uniforms.uTime.value = timeSeconds % 3600;
  }
  writeAnimatedState(0);

  for (const mesh of [fixtures, signals, eqBars, rotors, updraft, stageTiles, clubWashes]) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    root.add(mesh);
  }
  // * partyMotes rewrites every instance matrix per frame (writeAnimatedState), but
  // * InstancedMesh caches its boundingSphere on the first frustum test and never
  // * recomputes it, so culling pops motes at the frustum edge. Clearing the cache
  // * would re-walk all instances every frame for a bound that spans the arena and
  // * always intersects anyway — skip the cull instead, which costs nothing extra.
  partyMotes.castShadow = false;
  partyMotes.receiveShadow = false;
  partyMotes.frustumCulled = false;
  root.add(partyMotes);
  return {
    eqBars,
    rotors,
    updraft,
    stageTiles,
    clubWashes,
    partyMotes,
    applyQualityTier(knobs) {
      const highExtras = knobs.skyExtras !== false;
      updraft.visible = highExtras;
      clubWashes.visible = highExtras;
      partyMotes.visible = highExtras;
    },
    update(timeMs) {
      if (reducedMotion) return;
      writeAnimatedState(timeMs * 0.001);
    },
    triggerLauncherPulse(launcherId) {
      const idx = launcherIndexById.get(launcherId);
      if (idx == null) return;
      launcherPulseStartSec[idx] = lastAnimTimeSec;
    },
    dispose() {
      root.remove(fixtures, signals, eqBars, rotors, updraft, stageTiles, clubWashes, partyMotes);
      zinc.dispose();
      lens.dispose();
      for (const mesh of [fixtures, signals, eqBars, rotors, updraft, stageTiles, clubWashes, partyMotes]) {
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

const CITY_SPRAWL_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const CITY_SPRAWL_FRAGMENT = /* glsl */ `
  uniform vec3 uAbyss;
  varying vec3 vWorldPos;

  float sprawlHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float sprawlNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(sprawlHash(i), sprawlHash(i + vec2(1.0, 0.0)), u.x),
      mix(sprawlHash(i + vec2(0.0, 1.0)), sprawlHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    float dist = length(xz);

    // Exact alignment with the orthogonal avenue network:
    // - Central cross-avenues at x = 0 (for |z| >= 48) and z = 0 (for |x| >= 48).
    // - Arterial avenues at +-51m and every 54m outward (+-51, +-105, +-159, +-213, +-267, +-321, +-375...).
    vec2 ax = abs(xz);
    float outsideTower = smoothstep(37.0, 44.0, max(ax.x, ax.y));
    vec2 artPhase = abs(fract((ax - vec2(51.0)) / 54.0 + 0.5) - 0.5) * 54.0;
    float roadDistX = min(ax.y >= 46.0 ? ax.x : 999.0, ax.x >= 38.0 ? artPhase.x : 999.0);
    float roadDistZ = min(ax.x >= 46.0 ? ax.y : 999.0, ax.y >= 38.0 ? artPhase.y : 999.0);

    float onRoadX = 1.0 - smoothstep(4.6, 6.0, roadDistX);
    float onRoadZ = 1.0 - smoothstep(4.6, 6.0, roadDistZ);
    float onRoad = max(onRoadX, onRoadZ) * outsideTower;
    float atIntersection = onRoadX * onRoadZ * outsideTower;
    float curbBand = (max(
      smoothstep(4.4, 5.2, roadDistX) * (1.0 - smoothstep(5.8, 7.2, roadDistX)),
      smoothstep(4.4, 5.2, roadDistZ) * (1.0 - smoothstep(5.8, 7.2, roadDistZ))
    )) * (1.0 - onRoad * 0.85) * outsideTower;

    // Warm sodium streetlamp pools spaced every 18m along the orthogonal avenues.
    float lampAlongX = 1.0 - smoothstep(1.0, 5.4, abs(fract(xz.y / 18.0 + 0.5) - 0.5) * 18.0);
    float lampAlongZ = 1.0 - smoothstep(1.0, 5.4, abs(fract(xz.x / 18.0 + 0.5) - 0.5) * 18.0);
    float lampPool = max(onRoadX * lampAlongX, onRoadZ * lampAlongZ) * outsideTower;

    // Center dashed lane markings along avenues.
    float laneX = (1.0 - smoothstep(0.20, 0.58, roadDistX)) * step(0.45, fract(xz.y / 9.0));
    float laneZ = (1.0 - smoothstep(0.20, 0.58, roadDistZ)) * step(0.45, fract(xz.x / 9.0));
    float laneGlow = max(laneX, laneZ) * outsideTower;

    // Deep nocturnal shadow inside city blocks (real 3D buildings occupy the blocks; no 2D yellow waffle).
    float district = 0.55 + 0.45 * sprawlNoise(xz * 0.0075 + vec2(4.1, -2.7));
    float detailFade = 1.0 - smoothstep(180.0, 450.0, dist);
    float abyssFade = smoothstep(190.0, 510.0, dist);

    vec3 blockBase = vec3(0.0005, 0.0009, 0.0022);
    vec3 asphalt = vec3(0.0016, 0.0025, 0.0052);
    vec3 curbTone = vec3(0.0032, 0.0046, 0.0088);
    vec3 sodium = vec3(0.86, 0.54, 0.20);

    vec3 col = mix(blockBase, asphalt, onRoad);
    col += curbTone * curbBand * detailFade;
    col += sodium * lampPool * (0.095 + 0.055 * district) * (0.30 + 0.70 * detailFade);
    col += sodium * atIntersection * 0.11 * detailFade;
    col += vec3(0.58, 0.42, 0.22) * laneGlow * 0.085 * detailFade;

    // Fade completely to uAbyss well before the 900m disc edge so Rule 3 blacks stay deep on High & Low.
    col = mix(col, uAbyss, abyssFade);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * @param {THREE.Group} root
 * @param {ReturnType<typeof createNightShiftCityPlan>} [plan]
 */
function createNightShiftStreetGrid(root, plan = null) {
  const group = new THREE.Group();
  group.name = "night-shift-street-grid";

  const sprawlGeometry = new THREE.CircleGeometry(900, 64).rotateX(-Math.PI / 2).translate(0, STREET_GROUND_Y, 0);
  const sprawlTsl = getWebGpuTsl();
  const sprawlMaterial = sprawlTsl?.createNightShiftCitySprawlTsl
    ? sprawlTsl.createNightShiftCitySprawlTsl(NIGHT_SHIFT_ABYSS_COLOR)
    : new THREE.ShaderMaterial({
    uniforms: {
      uAbyss: { value: new THREE.Color(NIGHT_SHIFT_ABYSS_COLOR) },
    },
    vertexShader: CITY_SPRAWL_VERTEX,
    fragmentShader: CITY_SPRAWL_FRAGMENT,
    fog: false,
    toneMapped: false,
  });
  const sprawlMesh = new THREE.Mesh(sprawlGeometry, sprawlMaterial);
  sprawlMesh.name = "night-shift-city-sprawl";
  group.add(sprawlMesh);

  const parts = [];
  const streetY = -94;
  const pavement = 0x070b15;
  const curb = 0x161d2e;
  const lane = 0x765c40;
  const lamps = [0xf2b563, 0xffcc80];

  // Orthogonal sidewalk/podium pads beneath every near & mid city block, aligned strictly to its block lot.
  if (plan) {
    const seenBlocks = new Set();
    for (const building of plan.buildings) {
      if (building.band === "far") continue;
      const bx = building.blockX ?? building.x;
      const bz = building.blockZ ?? building.z;
      const blockKey = `${bx},${bz}`;
      if (seenBlocks.has(blockKey)) continue;
      seenBlocks.add(blockKey);
      const padW = getBlockLotSpan(bx) + 1.6;
      const padD = getBlockLotSpan(bz) + 1.6;
      addPaintedBox(parts, padW, 0.85, padD, bx, streetY - 0.35, bz, 0x0a0f1c, 0);
      addPaintedBox(parts, padW + 1.1, 0.28, padD + 1.1, bx, streetY - 0.82, bz, 0x141c2e, 0);
    }
  }

  // 3D road furniture along inner & mid orthogonal avenues (+-51, +-105, +-159, plus 0 outside the tower).
  const road3dOffsets = [-159, -105, -51, 51, 105, 159];
  const lampStops = [-180, -144, -108, -78, -32, -14, 14, 32, 78, 108, 144, 180];
  for (const offset of road3dOffsets) {
    for (const yaw of [0, Math.PI / 2]) {
      const alongX = yaw !== 0;
      const place = (width, height, depth, across, y, along, color) => {
        addPaintedBox(parts, width, height, depth, alongX ? along : across,
          streetY + y, alongX ? across : along, color, yaw);
      };
      place(9.6, 0.12, 390, offset, alongX ? -0.03 : 0, 0, pavement);
      for (const at of lampStops) {
        place(0.22, 0.05, 3.0, offset, 0.10, at, lane);
        for (const side of [-1, 1]) {
          const across = offset + side * 5.2;
          place(0.30, 0.20, 7.6, across, 0.02, at, curb);
          place(0.14, 3.6, 0.14, across, 1.82, at, curb);
          place(0.72, 0.22, 0.54, across - side * 0.18, 3.68, at, lamps[Math.abs(at) % 8 === 0 ? 0 : 1]);
        }
      }
    }
  }
  // Central cross-avenues (offset = 0) running North, South, East, and West outside the +-51m ring.
  for (const yaw of [0, Math.PI / 2]) {
    const alongX = yaw !== 0;
    const place = (width, height, depth, across, y, along, color) => {
      addPaintedBox(parts, width, height, depth, alongX ? along : across,
        streetY + y, alongX ? across : along, color, yaw);
    };
    for (const dir of [-1, 1]) {
      place(9.6, 0.12, 144, 0, alongX ? -0.03 : 0, dir * 126, pavement);
      for (const distAlong of [78, 132, 180]) {
        const at = dir * distAlong;
        place(0.22, 0.05, 3.0, 0, 0.10, at, lane);
        for (const side of [-1, 1]) {
          const across = side * 5.2;
          place(0.30, 0.20, 7.6, across, 0.02, at, curb);
          place(0.14, 3.6, 0.14, across, 1.82, at, curb);
          place(0.72, 0.22, 0.54, across - side * 0.18, 3.68, at, lamps[0]);
        }
      }
    }
  }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
  const roadsMesh = new THREE.Mesh(mergeOwnedGeometries(parts), material);
  roadsMesh.name = "night-shift-street-roads";
  group.add(roadsMesh);
  root.add(group);
  return {
    mesh: group,
    dispose() {
      root.remove(group);
      sprawlGeometry.dispose();
      sprawlMaterial.dispose();
      roadsMesh.geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Adds two Full-only dressing batches. Anything on the driveable roof is effectively flush;
 * solid tool props live on the unreachable mast tower, and conduit stays below the roof edge.
 *
 * @param {THREE.Group} root
 * @param {ReturnType<typeof createNightShiftCityPlan>} _plan
 * @param {{ roofDressing: THREE.Material, roofWet: THREE.Material }} materials
 */
function createNightShiftRoofDressing(root, _plan, materials) {
  const solidParts = [];
  const wetParts = [];
  const addSolid = (geometry, position, color, rotation = new THREE.Quaternion()) => {
    solidParts.push(colorGeometry(placeGeometry(geometry, position, rotation), color));
  };

  // Flush perimeter drain grates read as roof hardware beneath the painted edge marks.
  const drainAxes = ["x", "z"];
  for (const axis of drainAxes) {
    const yaw = axis === "x" ? Math.PI / 2 : 0;
    for (const side of [-1, 1]) {
      const x = axis === "x" ? side * 33.4 : 0;
      const z = axis === "z" ? side * 33.4 : 0;
      addPaintedBox(solidParts, 13.6, 0.016, 0.54, x, 0.020, z, 0x182330, yaw);
      for (const rib of [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4]) {
        addPaintedBox(solidParts, 0.12, 0.016, 0.48,
          x + (axis === "z" ? rib : 0), 0.023, z + (axis === "x" ? rib : 0), 0x384654, yaw);
      }
    }
  }

  // Orthogonal flush steel rooftop access hatches aligned cleanly to the rolled-membrane seams.
  const flushProps = [
    { x: -28.4, z: 16.5, width: 3.4, depth: 2.1 },
    { x: 28.4, z: -16.5, width: 3.4, depth: 2.1 },
    { x: -29.2, z: -24.0, width: 1.8, depth: 1.2 },
    { x: 29.2, z: 24.0, width: 1.8, depth: 1.2 },
  ];
  for (const prop of flushProps) {
    addSolid(new THREE.BoxGeometry(prop.width, 0.016, prop.depth), new THREE.Vector3(prop.x, 0.020, prop.z), 0x1a2330);
    addSolid(new THREE.BoxGeometry(prop.width - 0.24, 0.018, prop.depth - 0.24), new THREE.Vector3(prop.x, 0.023, prop.z), 0x2c394a);
    addSolid(new THREE.BoxGeometry(0.06, 0.020, prop.depth - 0.26), new THREE.Vector3(prop.x, 0.025, prop.z), 0x111722);
    addSolid(new THREE.BoxGeometry(prop.width - 0.14, 0.022, 0.16), new THREE.Vector3(prop.x, 0.026, prop.z), 0x5f7083);
  }

  for (const side of [-1, 1]) {
    solidParts.push(colorGeometry(createBeamGeometry(
      new THREE.Vector3(-24, -0.24, side * 35.86),
      new THREE.Vector3(24, -0.24, side * 35.86),
      0.09,
      6,
    ), 0x4b7180));
    solidParts.push(colorGeometry(createBeamGeometry(
      new THREE.Vector3(side * 35.86, -0.24, -24),
      new THREE.Vector3(side * 35.86, -0.24, 24),
      0.09,
      6,
    ), 0x4b7180));
  }

  const puddles = [
    { x: -27.5, z: -14.8, width: 4.4, depth: 2.6, yaw: 0.35 },
    { x: 26.8, z: 15.5, width: 3.9, depth: 2.3, yaw: -0.48 },
    { x: -18.5, z: 28.8, width: 3.4, depth: 2.0, yaw: 0.22 },
    { x: 20.5, z: -28.4, width: 4.0, depth: 2.2, yaw: -0.28 },
  ];
  for (const puddle of puddles) {
    const plane = new THREE.PlaneGeometry(puddle.width * 2, puddle.depth * 2);
    plane.rotateX(-Math.PI / 2);
    plane.rotateY(puddle.yaw);
    plane.translate(puddle.x, 0.018, puddle.z);
    wetParts.push(plane);
  }

  const solidGeometry = mergeOwnedGeometries(solidParts);
  const wetGeometry = mergeOwnedGeometries(wetParts);
  const solid = new THREE.Mesh(solidGeometry, materials.roofDressing);
  solid.name = "night-shift-roof-dressing-solid";
  const wet = new THREE.Mesh(wetGeometry, materials.roofWet);
  wet.name = "night-shift-roof-dressing-wet";
  for (const mesh of [solid, wet]) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    root.add(mesh);
  }

  const triangleCount = (geometry) => (
    geometry.index ? geometry.index.count / 3 : geometry.getAttribute("position").count / 3
  );
  const diagnostics = Object.freeze({
    fullDrawCalls: 2,
    fullTriangles: triangleCount(solidGeometry) + triangleCount(wetGeometry),
    flushPlayablePartCount: drainAxes.length * 2 + flushProps.length + puddles.length,
    unreachableSolidPropCount: 0,
    hasGameplayCollider: false,
  });

  return {
    solid,
    wet,
    diagnostics,
    applyQualityTier(knobs) {
      solid.visible = true;
      wet.visible = knobs.skyExtras !== false;
    },
    dispose() {
      root.remove(solid, wet);
      solidGeometry.dispose();
      wetGeometry.dispose();
    },
  };
}

/**
 * Returns the rotated building face that looks most directly toward the arena. Width and
 * normal offset come from the active lower or setback mass, so facade details stay attached.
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
function buildWindowBuffers(plan) {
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
function buildNeonSignSpecs(plan) {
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

/**
 * Exterior festoons run between the four spawn corners. Posts and cables sit beyond the
 * roof outline so the lit spans frame the drop and keep the stage approaches clear.
 *
 * @param {THREE.Group} root
 * @param {typeof import("./rooftop.js").NIGHT_SHIFT_BLOCKOUT_LAYOUT} layout
 */
export function createNightShiftPartyDressing(root, layout, options = {}) {
  const reducedMotion = options.reducedMotion ?? (
    typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true
  );
  const coreBulbs = [];
  const extraBulbs = [];
  const cableParts = [];

  const addCable = (start, end, radius = 0.045, color = 0x26313e) => {
    cableParts.push(colorGeometry(createBeamGeometry(start, end, radius, 4), color));
  };
  const addLanternShade = (point) => {
    const shade = new THREE.CylinderGeometry(0.065, 0.23, 0.13, 6);
    shade.translate(point.x, point.y - 0.11, point.z);
    cableParts.push(colorGeometry(shade, 0x3b4a58));
  };
  const lightAlong = (a, b) => {
    const divisions = 14;
    let last = a;
    for (let step = 1; step <= divisions; step += 1) {
      const t = step / divisions;
      const point = a.clone().lerp(b, t);
      point.y -= 4 * 1.9 * t * (1 - t);
      addCable(last, point, 0.045, 0x252f3b);
      if (step < divisions) {
        const bulb = point.clone().add(new THREE.Vector3(0, -0.23, 0));
        (step % 2 === 0 ? coreBulbs : extraBulbs).push(bulb);
        addCable(point, bulb, 0.042, 0x344352);
        addLanternShade(point);
      }
      last = point;
    }
  };

  const roof = layout.mainRoofs[0];
  const halfX = roof.width / 2;
  const halfZ = roof.depth / 2;
  const anchors = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
    const top = new THREE.Vector3(sx * (halfX + 1.24), 5.45, sz * (halfZ + 1.24));
    const foot = new THREE.Vector3(top.x, -1.55, top.z);
    addCable(foot, top, 0.10, 0x5c6e7e);
    // Steel base collar & mid-post ring stay strictly outside the roof outline.
    for (const ringY of [-0.15, 2.35, 4.95]) {
      const ring = new THREE.CylinderGeometry(0.155, 0.155, 0.14, 6);
      ring.translate(top.x, ringY, top.z);
      cableParts.push(colorGeometry(ring, 0x7a8d9c));
    }
    const collar = top.clone();
    collar.y -= 0.48;
    // Cantilevers project along each outer span. Keep both legs outside the kill edge.
    for (const [dx, dz] of [[-sx * 1.65, 0], [0, -sz * 1.65]]) {
      const tip = new THREE.Vector3(top.x + dx, top.y - 0.16, top.z + dz);
      addCable(top, tip, 0.095, 0x677989);
      addCable(collar, tip, 0.072, 0x4b5c6b);
    }
    addCable(new THREE.Vector3(sx * (halfX + 0.40), -2.52, sz * (halfZ + 0.40)), foot, 0.11, 0x4d5e6d);
    addLanternShade(top);
    coreBulbs.push(top.clone().add(new THREE.Vector3(0, -0.18, 0)));
    return top;
  });
  for (const [index, anchor] of anchors.entries()) {
    lightAlong(anchor, anchors[(index + 1) % anchors.length]);
  }

  const bulbGeometry = new THREE.SphereGeometry(0.175, 6, 4);
  const cableGeometry = mergeOwnedGeometries(cableParts);
  const bulbMaterial = new THREE.MeshBasicMaterial({
    fog: true,
    toneMapped: false,
  });
  const cableMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.54,
    roughness: 0.48,
    fog: true,
  });
  const points = [...coreBulbs, ...extraBulbs];
  const bulbs = new THREE.InstancedMesh(bulbGeometry, bulbMaterial, points.length);
  bulbs.name = "night-shift-party-bulbs";
  const bulbMatrix = new THREE.Matrix4();
  const bulbColor = new THREE.Color();
  const baseBulbColors = [];
  const festoonPalette = [
    0xffdb9b,
    0xffbc6d,
    NIGHT_SHIFT_NEON_COLORS.cyan,
    NIGHT_SHIFT_NEON_COLORS.pink,
    NIGHT_SHIFT_NEON_COLORS.violet,
  ];
  const random = makeRng(0x4e534c54);
  for (const [index, position] of points.entries()) {
    const size = 0.85 + random() * 0.25;
    bulbMatrix.makeScale(size, size * 1.14, size).setPosition(position);
    bulbs.setMatrixAt(index, bulbMatrix);
    // Warm tungsten base for 3 out of 4 bulbs; every 4th bulb carries a cohesive club accent.
    const hex = index % 4 !== 0
      ? (random() < 0.72 ? festoonPalette[0] : festoonPalette[1])
      : festoonPalette[2 + ((index >> 2) % 3)];
    const base = new THREE.Color(hex);
    baseBulbColors.push({ base, phase: index * 0.55 + random() * 1.2 });
    bulbs.setColorAt(index, base);
  }
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  const cables = new THREE.Mesh(cableGeometry, cableMaterial);
  cables.name = "night-shift-party-cables";
  for (const mesh of [bulbs, cables]) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    root.add(mesh);
  }

  return {
    bulbs,
    cables,
    applyQualityTier(knobs) {
      bulbs.count = knobs.skyExtras === false ? coreBulbs.length : points.length;
    },
    update(timeMs) {
      if (reducedMotion) return;
      const t = timeMs * 0.001;
      const reactive = sampleArenaReactive(timeMs);
      for (let index = 0; index < bulbs.count; index += 1) {
        const entry = baseBulbColors[index];
        const chase = (0.72 + 0.28 * Math.sin(t * 2.6 + entry.phase)) * (1 + reactive.koT * 0.35);
        bulbColor.copy(entry.base);
        if (reactive.koT > 0) bulbColor.lerp(reactive.accentColor, reactive.koT * 0.35);
        bulbs.setColorAt(index, bulbColor.multiplyScalar(chase));
      }
      if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    },
    dispose() {
      root.remove(bulbs, cables);
      bulbs.dispose();
      bulbGeometry.dispose();
      cableGeometry.dispose();
      bulbMaterial.dispose();
      cableMaterial.dispose();
    },
  };
}

const SEARCHLIGHT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying vec3 vTint;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #else
      vTint = vec3(0.72, 0.86, 1.0);
    #endif
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec4 mvPosition = viewMatrix * worldPos;
    vNormalDir = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const SEARCHLIGHT_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  varying vec3 vTint;
  #include <fog_pars_fragment>
  void main() {
    float along = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.55);
    float edge = pow(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 1.35);
    float alpha = along * edge * 0.24;
    gl_FragColor = vec4(vTint, alpha);
    // * Additive blending means the stock fog_fragment is wrong here: mixing toward fogColor would
    // * add a flat haze slab exactly where the beam is. Scale the beam's own radiance down instead
    // * (transmittance, same FogExp2 curve every facade uses) and leave the 0.24 alpha envelope alone.
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      gl_FragColor.rgb *= 1.0 - fogFactor;
    #endif
    // * Instance tints arrive linear from setColorAt, so the cyan was landing at 0.036/0.687/0.791
    // * on screen instead of 0.21/0.85/0.91.
    #include <colorspace_fragment>
  }
`;

/**
 * Adds High/Medium ambient city life strictly outside the playable roof: pulsing skyline
 * aviation strobes, four slow-sweeping distant rooftop searchlights, and drifting traffic
 * glints along the -94m street grid. Zero gameplay colliders; gated off on Low.
 *
 * @param {THREE.Group} root
 * @param {ReturnType<typeof createNightShiftCityPlan>} plan
 * @param {{ reducedMotion?: boolean, craneStrobes?: Array<{ x: number, y: number, z: number }> }} [options]
 */
function createNightShiftAmbientCity(root, plan, options = {}) {
  const reducedMotion = options.reducedMotion ?? (
    typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true
  );
  const extraStrobes = options.craneStrobes ?? [];
  const random = makeRng(plan.seed ^ 0x6a09e667);

  // 1. Pulsing aviation warning strobes atop the tallest skyline towers + distant tower crane.
  const strobeTargets = plan.buildings
    .filter((b) => (
      b.id !== NIGHT_SHIFT_MAST_BUILDING_ID
      && (b.band === "near" || b.silhouette === "crown")
      && b.roofY > -5
      && Math.hypot(b.x, b.z) > 95
    ))
    .sort((a, b) => (b.roofY + b.crownHeight + b.antennaHeight) - (a.roofY + a.crownHeight + a.antennaHeight))
    .slice(0, 14)
    .map((b, index) => ({
      x: b.x,
      y: b.roofY + b.crownHeight + b.antennaHeight + 0.8,
      z: b.z,
      phase: index * 1.13 + random() * 2.0,
      rate: 0.0014 + random() * 0.0007,
    }));
  for (const [index, pt] of extraStrobes.entries()) {
    strobeTargets.push({
      x: pt.x,
      y: pt.y,
      z: pt.z,
      phase: 0.5 + index * 1.4,
      rate: 0.0021,
    });
  }
  const strobeGeometry = new THREE.SphereGeometry(0.55, 6, 4);
  // Fogged like every facade: the 95m beacons keep 98.8% of their peak while the 398m ones lose
  // 18.9% and shift toward the haze colour, so distance is no longer inverted at the skyline.
  const strobeMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const strobes = new THREE.InstancedMesh(strobeGeometry, strobeMaterial, Math.max(1, strobeTargets.length));
  strobes.name = "night-shift-skyline-strobes";

  // 2. Four slow-sweeping rooftop searchlight cones anchored strictly above all rooftop
  // hardware (never inside the telecom mast, water tank, or spires) and aimed upward/outward
  // into open sky so beams never clip through any building or tower silhouette.
  const getBuildingClearTopY = (b) => {
    // A flat-roof core building carries compileBuildingMasses' parapet cap (top roofY + 1.0) and
    // mechanical penthouse (roofY + 0.9 .. roofY + 3.5), so the non-landmark clearance has to be
    // 3.5; at the old 2.8 the cone base (clearTop + 0.6) sat 0.1m inside the penthouse cap.
    const landmarkExtra = b.landmark === "wide-midrise" ? 17.5
      : b.landmark === "step-tower" ? 7.8
        : b.landmark === "twin-slab" ? 5.0
          : b.landmark === "spire" ? 2.5
            : 3.5;
    return b.roofY + b.crownHeight + b.antennaHeight + landmarkExtra;
  };
  const beamHeight = 155;
  const searchlightCandidates = plan.buildings
    .filter((b) => b.id !== NIGHT_SHIFT_MAST_BUILDING_ID && b.landmark !== "wide-midrise")
    .filter((b) => b.band === "near" || (b.band === "mid" && b.detail === "core"))
    .filter((b) => angularAbs(Math.atan2(b.z, b.x) - MOON_AZIMUTH) > 0.65)
    .sort((a, b) => getBuildingClearTopY(b) - getBuildingClearTopY(a));
  const searchlightColors = [
    NIGHT_SHIFT_NEON_COLORS.cyan,
    NIGHT_SHIFT_NEON_COLORS.pink,
    NIGHT_SHIFT_NEON_COLORS.violet,
    NIGHT_SHIFT_NEON_COLORS.blue,
  ];
  const searchlightAnchors = searchlightCandidates
    .slice(0, 4)
    .map((b, index) => {
      const startY = getBuildingClearTopY(b) + 0.6;
      // Aim outward away from the arena & away from inner towers so the rising cone stays in open sky.
      const outwardYaw = Math.atan2(b.x, b.z) + (index % 2 === 0 ? 0.35 : -0.35);
      return {
        buildingId: b.id,
        x: b.x,
        y: startY,
        z: b.z,
        baseYaw: outwardYaw,
        phase: index * 1.65,
        tilt: 0.11 + (index % 2) * 0.04,
        color: searchlightColors[index % searchlightColors.length],
      };
    });
  const beamGeometry = new THREE.CylinderGeometry(7.8, 0.55, beamHeight, 12, 1, true);
  beamGeometry.translate(0, beamHeight * 0.5, 0);
  const beamTsl = getWebGpuTsl();
  const beamMaterial = beamTsl?.createNightShiftSearchlightTsl
    ? beamTsl.createNightShiftSearchlightTsl(0.00115)
    : new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: SEARCHLIGHT_VERTEX,
    fragmentShader: SEARCHLIGHT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: true,
  });
  const searchlights = new THREE.InstancedMesh(beamGeometry, beamMaterial, Math.max(1, searchlightAnchors.length));
  searchlights.name = "night-shift-searchlights";
  const beamColor = new THREE.Color();
  for (const [index, anchor] of searchlightAnchors.entries()) {
    searchlights.setColorAt(index, beamColor.setHex(anchor.color));
  }
  if (searchlights.instanceColor) searchlights.instanceColor.needsUpdate = true;

  // 3. Lively street-level traffic glints along the aligned -94m orthogonal avenue grid (+-51, +-105, +-159)
  // plus two 6-car elevated metro trains gliding along the z = -105 transit viaduct (same 1 InstancedMesh).
  const roadOffsets = [-159, -105, -51, 51, 105, 159];
  const trafficSpecs = [];
  for (const offset of roadOffsets) {
    for (const alongX of [false, true]) {
      for (const dir of [-1, 1]) {
        for (let car = 0; car < 4; car += 1) {
          trafficSpecs.push({
            kind: "street",
            offset: offset + dir * 2.25,
            // The painted avenue strip from createNightShiftStreetGrid tops out at -93.97
            // (streetY -94 - 0.03 + half of the 0.12m paint); the 0.32m glint box centres at
            // -93.81 so its underside sits on the paint instead of hovering 0.36m over it.
            y: -93.81,
            alongX,
            dir,
            start: -185 + random() * 370,
            speed: 14 + random() * 14,
            span: 370,
            scale: [1, 1, 1],
            color: car % 2 === 0 ? 0xfff0c2 : 0xff3b6b,
          });
        }
      }
    }
  }
  // Two opposing 6-car articulated elevated metro trains gliding along the orthogonal z = -105 viaduct.
  // Each car is composed of a dark metallic body shell, roof HVAC pod, 4 distinct lit passenger windows,
  // inter-car articulated bellows coupler, and bright headlights / taillights (all inside 1 InstancedMesh).
  let metroCarCount = 0;
  let metroPartCount = 0;
  // Every part stores its fixed offset from the train's lead car centre; one wrapped head position
  // per train per frame then drives the whole consist. Wrapping each part on its own tore a 49.66m
  // consist across the seam for 49.66/452 = 11% of a pass.
  const pushMetroPart = (train, crossOffset, y, partOffset, partScale, color) => {
    trafficSpecs.push({
      kind: "metro",
      train,
      offset: crossOffset,
      y,
      alongX: true,
      partOffset,
      scale: partScale,
      color,
    });
    metroPartCount += 1;
  };
  const metroSpeed = 28;
  const metroCarSpacing = 8.4;
  // Consist reach measured from the lead car centre: head/cab light pods are 3.72m out plus half
  // their 0.22m depth, and the tail cab centre sits 5 * 8.4m back, so the consist is 49.66m long.
  const metroNoseReach = 3.83;
  const metroTailReach = 5 * metroCarSpacing + 3.83;
  const metroTrains = [];
  for (const [trainIdx, dir] of [-1, 1].entries()) {
    // The lead centre may only sweep the pier span minus the consist: +-(213 - 45.83) .. (213 - 3.83).
    const headMin = -METRO_VIADUCT_END_PIER_X + metroTailReach;
    const headMax = METRO_VIADUCT_END_PIER_X - metroNoseReach;
    // dir mirrors the whole consist, so the -x-bound train carries the mirrored window.
    const wrapMin = dir > 0 ? headMin : -headMax;
    const wrapMax = dir > 0 ? headMax : -headMin;
    metroTrains.push({
      dir,
      headStart: trainIdx === 0 ? -95 : 80,
      wrapMin,
      wrapSpan: wrapMax - wrapMin,
      head: 0,
    });
    const trackZ = METRO_VIADUCT_Z + dir * 1.1;
    const baseY = METRO_VIADUCT_Y + 2.05;
    for (let car = 0; car < 6; car += 1) {
      const carOffset = -dir * car * metroCarSpacing;
      // 1. Dark brushed-steel car body shell (7.4m long x 2.15m tall x 2.05m wide).
      pushMetroPart(trainIdx, trackZ, baseY, carOffset, [2.7, 6.7, 4.22], 0x222d3c);
      // 2. Recessed dark roof HVAC condenser pod + lower transit stripe.
      pushMetroPart(trainIdx, trackZ, baseY + 1.25, carOffset, [1.55, 1.35, 2.35], 0x3a495c);
      pushMetroPart(trainIdx, trackZ, baseY - 0.58, carOffset, [2.78, 0.72, 4.18], 0x29a7bd);
      // 3. Four crisp glowing passenger window bays along each car (protruding slightly through both sides).
      for (const winOff of [-2.45, -0.82, 0.82, 2.45]) {
        pushMetroPart(trainIdx, trackZ, baseY + 0.16, carOffset + winOff, [2.82, 2.35, 0.68], 0x9cf2ff);
      }
      // 4. Inter-car dark articulated bellows coupler between adjacent cars.
      if (car < 5) {
        pushMetroPart(trainIdx, trackZ, baseY - 0.08, carOffset - dir * (metroCarSpacing * 0.5), [2.25, 5.4, 0.72], 0x121822);
      }
      // 5. Lead cab warm headlights & tail cab crimson taillights.
      if (car === 0) {
        pushMetroPart(trainIdx, trackZ, baseY - 0.35, carOffset + dir * 3.72, [2.1, 1.4, 0.22], 0xfff3c4);
      }
      if (car === 5) {
        pushMetroPart(trainIdx, trackZ, baseY - 0.35, carOffset - dir * 3.72, [2.1, 1.4, 0.22], 0xff3b68);
      }
      metroCarCount += 1;
    }
  }
  const trafficGeometry = new THREE.BoxGeometry(0.76, 0.32, 1.75);
  // Traffic glints share the scene's FogExp2 (0.00115) with every facade, so a car 262m out no
  // longer reads as bright as one 46m out.
  const trafficMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const traffic = new THREE.InstancedMesh(trafficGeometry, trafficMaterial, trafficSpecs.length);
  traffic.name = "night-shift-street-traffic";
  const trafficColor = new THREE.Color();
  for (const [index, car] of trafficSpecs.entries()) {
    traffic.setColorAt(index, trafficColor.setHex(car.color));
  }
  if (traffic.instanceColor) traffic.instanceColor.needsUpdate = true;

  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3(1, 1, 1);
  const strobeColor = new THREE.Color();

  for (const [index, target] of strobeTargets.entries()) {
    matrix.makeTranslation(target.x, target.y, target.z);
    strobes.setMatrixAt(index, matrix);
  }
  strobes.instanceMatrix.needsUpdate = true;

  function writeAmbientState(timeMs) {
    const t = timeMs * 0.001;
    for (const [index, target] of strobeTargets.entries()) {
      const wave = 0.5 + 0.5 * Math.sin(timeMs * target.rate + target.phase);
      const intensity = 0.16 + 0.84 * wave ** 8;
      strobes.setColorAt(index, strobeColor.setRGB(intensity, intensity * 0.12, intensity * 0.22));
    }
    if (strobes.instanceColor) strobes.instanceColor.needsUpdate = true;

    for (const [index, anchor] of searchlightAnchors.entries()) {
      const sweep = Math.sin(t * 0.22 + anchor.phase) * 0.30;
      const sway = Math.cos(t * 0.15 + anchor.phase) * 0.045;
      euler.set(anchor.tilt + sway, anchor.baseYaw + sweep, 0, "YXZ");
      quat.setFromEuler(euler);
      pos.set(anchor.x, anchor.y, anchor.z);
      matrix.compose(pos, quat, scale);
      searchlights.setMatrixAt(index, matrix);
    }
    searchlights.instanceMatrix.needsUpdate = true;

    // One wrapped head per train, then every part is head + fixed offset with no further modulo:
    // the consist can no longer be split across the wrap seam.
    for (const train of metroTrains) {
      const raw = train.headStart + train.dir * metroSpeed * t;
      train.head = train.wrapMin + ((raw - train.wrapMin) % train.wrapSpan + train.wrapSpan) % train.wrapSpan;
    }

    for (const [index, car] of trafficSpecs.entries()) {
      let along;
      if (car.kind === "metro") {
        along = metroTrains[car.train].head + car.partOffset;
      } else {
        const span = car.span ?? 360;
        along = ((car.start + car.dir * car.speed * t + span * 0.5) % span + span) % span - span * 0.5;
      }
      pos.set(car.alongX ? along : car.offset, car.y, car.alongX ? car.offset : along);
      euler.set(0, car.alongX ? Math.PI / 2 : 0, 0);
      quat.setFromEuler(euler);
      scale.set(car.scale[0], car.scale[1], car.scale[2]);
      matrix.compose(pos, quat, scale);
      traffic.setMatrixAt(index, matrix);
    }
    scale.set(1, 1, 1);
    traffic.instanceMatrix.needsUpdate = true;
  }
  writeAmbientState(0);

  // InstancedMesh derives its bounds from the instance matrices, so the blanket
  // `frustumCulled = false` is gone. Strobes never move: one bake is exact.
  strobes.computeBoundingSphere();
  // Beams only pivot about their anchors, which a single baked bbox sphere does not survive once
  // the four cones sweep +-0.3rad of yaw over 155m, so bound them from the anchors plus the cone
  // reach (155m shaft + 7.8m base radius).
  const beamCentre = new THREE.Vector3();
  for (const anchor of searchlightAnchors) beamCentre.add(pos.set(anchor.x, anchor.y, anchor.z));
  beamCentre.divideScalar(Math.max(1, searchlightAnchors.length));
  let beamReach = 0;
  for (const anchor of searchlightAnchors) {
    pos.set(anchor.x, anchor.y, anchor.z);
    beamReach = Math.max(beamReach, beamCentre.distanceTo(pos));
  }
  searchlights.boundingSphere = new THREE.Sphere(beamCentre, beamReach + beamHeight + 8);
  // Street cars sweep the whole +-185m avenue envelope and the metro runs to the +-213m piers, so
  // one sphere covering that envelope is exact for every frame instead of being rebuilt per frame.
  traffic.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -93.7, 0), 268);

  for (const mesh of [strobes, searchlights, traffic]) {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  // Low hides all three meshes, so update has to stop writing them too: the per-frame cost was
  // ~194 matrix.compose + setMatrixAt calls, a 12.4KB instanceMatrix upload, and the strobe /
  // searchlight uploads, for geometry that is not drawn at all.
  let cityVisible = true;

  return {
    strobes,
    searchlights,
    traffic,
    diagnostics: Object.freeze({
      strobeCount: strobeTargets.length,
      craneStrobeCount: extraStrobes.length,
      searchlightCount: searchlightAnchors.length,
      trafficCount: trafficSpecs.length,
      metroCarCount,
      metroPartCount,
      hasGameplayCollider: false,
      reducedMotion,
    }),
    applyQualityTier(knobs) {
      const fullCity = knobs.skyExtras !== false;
      cityVisible = fullCity;
      strobes.visible = fullCity;
      searchlights.visible = fullCity;
      traffic.visible = fullCity;
    },
    update(timeMs) {
      if (reducedMotion || !cityVisible) return;
      writeAmbientState(timeMs);
    },
    dispose() {
      root.remove(strobes, searchlights, traffic);
      for (const mesh of [strobes, searchlights, traffic]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

/**
 * Builds exposed facade faces, corner-deck braces, and three batched skyline depth bands.
 * This module never receives Rapier's world, so it cannot change gameplay collision.
 *
 * @param {THREE.Group} root
 * @param {ReturnType<typeof createNightShiftCityPlan>} plan
 * @param {ReturnType<typeof import("./rooftop.js").getNightShiftSpawnPlatforms>} spawnPlatforms
 * @param {{ tower: THREE.Material, brace: THREE.Material,
 *   skylineCore: THREE.Material, skylineExtended: THREE.Material,
 *   skylineTrim?: THREE.Material,
 *   mastMetal: THREE.Material, antennaPaint: THREE.Material,
 *   roofDressing: THREE.Material, roofWet: THREE.Material }} materials
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function createNightShiftCityArchitecture(root, plan, spawnPlatforms, materials, options = {}) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  // Keep tower facade shells strictly below the 0.6m main roof slab (-0.62) and inset east/west
  // walls so neither the roof perimeter nor the four tower corners ever z-fight.
  const towerTopY = -0.62;
  const towerHeight = towerTopY - TOWER_BOTTOM_Y;
  const towerMidY = (towerTopY + TOWER_BOTTOM_Y) * 0.5;
  const innerSpan = TOWER_HALF_SIZE * 2 - FACADE_THICKNESS;
  const towerSpecs = [
    { x: 0, y: towerMidY, z: TOWER_HALF_SIZE, width: TOWER_HALF_SIZE * 2, height: towerHeight, depth: FACADE_THICKNESS },
    { x: 0, y: towerMidY, z: -TOWER_HALF_SIZE, width: TOWER_HALF_SIZE * 2, height: towerHeight, depth: FACADE_THICKNESS },
    { x: TOWER_HALF_SIZE, y: towerMidY, z: 0, width: FACADE_THICKNESS, height: towerHeight, depth: innerSpan },
    { x: -TOWER_HALF_SIZE, y: towerMidY, z: 0, width: FACADE_THICKNESS, height: towerHeight, depth: innerSpan },
  ];
  const tower = new THREE.InstancedMesh(unitBox, materials.tower, towerSpecs.length);
  tower.name = "night-shift-tower-shell";
  writeBoxInstances(tower, towerSpecs);

  const beams = [];
  const deckBraceStart = beams.length;
  for (const platform of spawnPlatforms) {
    const signX = Math.sign(platform.x) || 1;
    const signZ = Math.sign(platform.z) || 1;
    // Keep corner knee-struts strictly beneath the cornice shadow reveal (y <= -0.58) so nothing clips
    // through the cornice coping or service housings above the deck.
    const slabUndersideY = -0.58;
    const outerCornerX = signX * (TOWER_HALF_SIZE + 0.35);
    const outerCornerZ = signZ * (TOWER_HALF_SIZE + 0.35);
    beams.push(
      {
        start: new THREE.Vector3(outerCornerX - signX * 5.2, slabUndersideY, outerCornerZ),
        end: new THREE.Vector3(outerCornerX, -5.5, outerCornerZ),
        thickness: 0.32,
        color: 0x3b5875,
      },
      {
        start: new THREE.Vector3(outerCornerX, slabUndersideY, outerCornerZ - signZ * 5.2),
        end: new THREE.Vector3(outerCornerX, -5.5, outerCornerZ),
        thickness: 0.32,
        color: 0x3b5875,
      },
      {
        start: new THREE.Vector3(outerCornerX - signX * 2.8, slabUndersideY, outerCornerZ - signZ * 2.8),
        end: new THREE.Vector3(outerCornerX, -8.5, outerCornerZ),
        thickness: 0.40,
        color: 0x2f7f96,
      },
    );
  }
  const deckBraceCount = beams.length - deckBraceStart;

  // Horizontal spandrel floor plates sit cleanly in the 3.2m gap BETWEEN tower window rows
  // (windows at y = -8 - r*5.8 with half-height 1.3 -> exact spandrel midpoints at -10.9 - k*11.6).
  const facadeBandStart = beams.length;
  for (let bandIndex = 0; bandIndex < 8; bandIndex += 1) {
    const y = -10.9 - bandIndex * 11.6;
    const bandColor = bandIndex % 4 === 2
      ? 0x7a4bc7
      : 0x2d9eb0;
    beams.push(
      { start: new THREE.Vector3(-35.7, y, 36.45), end: new THREE.Vector3(35.7, y, 36.45), thickness: 0.22, color: bandColor },
      { start: new THREE.Vector3(-35.7, y, -36.45), end: new THREE.Vector3(35.7, y, -36.45), thickness: 0.22, color: bandColor },
      { start: new THREE.Vector3(36.45, y, -35.7), end: new THREE.Vector3(36.45, y, 35.7), thickness: 0.22, color: bandColor },
      { start: new THREE.Vector3(-36.45, y, -35.7), end: new THREE.Vector3(-36.45, y, 35.7), thickness: 0.22, color: bandColor },
    );
  }
  const facadeBandCount = beams.length - facadeBandStart;

  for (const x of [-36.45, 36.45]) {
    for (const z of [-36.45, 36.45]) {
      beams.push({
        start: new THREE.Vector3(x, -95, z),
        end: new THREE.Vector3(x, -0.58, z),
        thickness: 0.48,
        color: 0x3b638a,
      });
    }
  }
  // Recessed cove trim tucked cleanly inside the below-grade cornice shadow reveal (y = -0.52).
  beams.push(
    { start: new THREE.Vector3(-36, -0.52, 36.22), end: new THREE.Vector3(36, -0.52, 36.22), thickness: 0.20, color: 0x30aec2 },
    { start: new THREE.Vector3(-36, -0.52, -36.22), end: new THREE.Vector3(36, -0.52, -36.22), thickness: 0.20, color: 0x30aec2 },
    { start: new THREE.Vector3(36.22, -0.52, -36), end: new THREE.Vector3(36.22, -0.52, 36), thickness: 0.20, color: 0x30aec2 },
    { start: new THREE.Vector3(-36.22, -0.52, -36), end: new THREE.Vector3(-36.22, -0.52, 36), thickness: 0.20, color: 0x30aec2 },
  );
  const rimBraceStart = beams.length;
  for (const side of [-1, 1]) {
    for (const along of [-27, -16, -9, 9, 16, 27]) {
      beams.push(
        {
          start: new THREE.Vector3(along, -0.51, side * (TOWER_HALF_SIZE + 0.52)),
          end: new THREE.Vector3(along, -1.83, side * (TOWER_HALF_SIZE + 0.32)),
          thickness: 0.23,
          color: 0x455966,
        },
        {
          start: new THREE.Vector3(side * (TOWER_HALF_SIZE + 0.52), -0.51, along),
          end: new THREE.Vector3(side * (TOWER_HALF_SIZE + 0.32), -1.83, along),
          thickness: 0.23,
          color: 0x455966,
        },
      );
    }
  }
  const rimBraceCount = beams.length - rimBraceStart;
  const braces = new THREE.InstancedMesh(unitBox, materials.brace, beams.length);
  braces.name = "night-shift-tower-structure";
  writeBeamInstances(braces, beams);

  const coreSpecs = [];
  const extendedSpecs = [];
  const coreTrimSpecs = [];
  const extendedTrimSpecs = [];
  for (const building of plan.buildings) {
    const { shafts, trim } = compileBuildingMasses(building);
    if (building.detail === "core") {
      coreSpecs.push(...shafts);
      coreTrimSpecs.push(...trim);
      if (building.landmark) coreTrimSpecs.push(...compileLandmarkTrim(building));
    } else {
      extendedSpecs.push(...shafts);
      extendedTrimSpecs.push(...trim);
    }
  }
  const metroHorizon = compileMetroHorizonTrim(plan);
  extendedTrimSpecs.push(...metroHorizon.viaduct, ...metroHorizon.crane);

  const attachSkylineFacadeAttrs = (baseGeo, specs) => {
    if (!getWebGpuTsl()?.createNightShiftSkylineTsl) return baseGeo;
    const g = baseGeo.clone();
    const scales = new Float32Array(specs.length * 3);
    const origins = new Float32Array(specs.length * 2);
    for (let i = 0; i < specs.length; i += 1) {
      const s = specs[i];
      scales[i * 3] = s.width;
      scales[i * 3 + 1] = s.height;
      scales[i * 3 + 2] = s.depth;
      origins[i * 2] = s.x;
      origins[i * 2 + 1] = s.z;
    }
    g.setAttribute("aNsScale", new THREE.InstancedBufferAttribute(scales, 3));
    g.setAttribute("aNsOrigin", new THREE.InstancedBufferAttribute(origins, 2));
    return g;
  };
  const coreSkylineGeo = attachSkylineFacadeAttrs(unitBox, coreSpecs);
  const coreSkyline = new THREE.InstancedMesh(coreSkylineGeo, materials.skylineCore, coreSpecs.length);
  coreSkyline.name = "night-shift-skyline-core";
  writeColoredBoxInstances(coreSkyline, coreSpecs);
  const extendedSkylineGeo = attachSkylineFacadeAttrs(unitBox, extendedSpecs);
  const extendedSkyline = new THREE.InstancedMesh(extendedSkylineGeo, materials.skylineExtended, extendedSpecs.length);
  extendedSkyline.name = "night-shift-skyline-extended";
  writeColoredBoxInstances(extendedSkyline, extendedSpecs);
  const allTrimSpecs = [...coreTrimSpecs, ...extendedTrimSpecs];
  const skylineTrim = new THREE.InstancedMesh(
    unitBox,
    materials.skylineTrim ?? materials.skylineCore,
    Math.max(1, allTrimSpecs.length),
  );
  skylineTrim.name = "night-shift-skyline-trim";
  writeColoredBoxInstances(skylineTrim, allTrimSpecs);

  const tankGeometry = new THREE.LatheGeometry([
    [0, 8.54], [4.9, 8.54], [5.42, 9.04], [5.55, 9.19], [5.55, 9.47], [5.36, 9.55],
    [5.36, 12.07], [5.54, 12.14], [5.54, 12.47], [5.36, 12.56],
    [5.36, 15.12], [5.6, 15.25], [5.6, 15.56], [5.34, 15.74],
    [4.1, 16.58], [2.05, 17.32], [0.93, 17.48], [0.83, 17.83], [0, 17.83],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 24);
  // Galvanized shell, raised steel hoops and a dark cap under the city lights.
  const tankBands = new Float32Array(tankGeometry.attributes.position.count * 3);
  const steel = new THREE.Color();
  for (let i = 0; i < tankGeometry.attributes.position.count; i++) {
    const y = tankGeometry.attributes.position.getY(i);
    const hoop = Math.abs(y - 12.3) < 0.2 || Math.abs(y - 9.33) < 0.18 || Math.abs(y - 15.4) < 0.2;
    steel.setHex(hoop ? 0xe1f4ff : y > 15.7 ? 0x4a5269 : 0x8399ae).toArray(tankBands, i*3);
  }
  tankGeometry.setAttribute("color", new THREE.BufferAttribute(tankBands, 3));
  const tankSteel = (materials.skylineTrim ?? materials.skylineCore).clone();
  tankSteel.vertexColors = true;
  const tankSpecs = plan.buildings.filter(building => building.landmark === "wide-midrise")
    .map(building => massBox(building, building.x, building.roofY, building.z, 1, 1, 0.79, 0x839db4));
  const rooftopTanks = new THREE.InstancedMesh(tankGeometry, tankSteel, tankSpecs.length);
  rooftopTanks.name = "night-shift-rooftop-cisterns";
  writeColoredBoxInstances(rooftopTanks, tankSpecs);

  const windowBuffers = buildWindowBuffers(plan);
  // A shared pane texture keeps framing and interior depth visible across both tiers.
  const paneSize = 64;
  const pixels = new Uint8Array(paneSize * paneSize * 4);
  for (let y = 0; y < paneSize; y++) {
    for (let x = 0; x < paneSize; x++) {
      const frame = x < 4 || x >= 60 || y < 4 || y >= 60 ||
        (x >= 30 && x < 33) || (y >= 47 && y < 50);
      const curtain = x > 44 ? 0.55 + 0.12 * Math.cos(x * 0.9) : 1;
      const shade = frame ? 27 : (126 + y * 1.75) * curtain;
      const offset = (y * paneSize + x) * 4;
      pixels.set([shade, shade, Math.min(255, shade * 1.05), 255], offset);
    }
  }
  const windowMap = new THREE.DataTexture(pixels, paneSize, paneSize);
  windowMap.generateMipmaps = true;
  windowMap.minFilter = THREE.LinearMipmapLinearFilter;
  windowMap.magFilter = THREE.LinearFilter;
  windowMap.needsUpdate = true;
  const windowMaterial = new THREE.MeshBasicMaterial({
    map: windowMap,
    color: 0xffffff,
    fog: true,
    toneMapped: false,
  });
  const allWindowSpecs = [...windowBuffers.core, ...windowBuffers.extended];
  const skylineWindows = new THREE.InstancedMesh(unitBox, windowMaterial, Math.max(1, allWindowSpecs.length));
  skylineWindows.name = "night-shift-windows";
  writeColoredBoxInstances(skylineWindows, allWindowSpecs);

  const neonSignSpecs = buildNeonSignSpecs(plan);
  const neonMaterial = new THREE.MeshBasicMaterial({
    color: 0xe6e6e6,
    fog: true,
    toneMapped: false,
  });
  const allNeonSpecs = [...neonSignSpecs.core, ...neonSignSpecs.extended];
  const skylineNeon = new THREE.InstancedMesh(unitBox, neonMaterial, Math.max(1, allNeonSpecs.length));
  skylineNeon.name = "night-shift-neon";
  writeColoredBoxInstances(skylineNeon, allNeonSpecs);

  for (const mesh of [tower, braces, coreSkyline, extendedSkyline, skylineTrim, rooftopTanks]) {
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    root.add(mesh);
  }
  root.add(skylineWindows, skylineNeon);
  const telecomMast = createNightShiftTelecomMast(root, plan, materials, options);
  const roofDressing = createNightShiftRoofDressing(root, plan, materials);
  const streets = createNightShiftStreetGrid(root, plan);
  const ambientCity = createNightShiftAmbientCity(root, plan, {
    ...options,
    craneStrobes: metroHorizon.craneStrobes,
  });

  function applyQualityTier(knobs) {
    const fullCity = knobs.skyExtras !== false;
    extendedSkyline.visible = fullCity;
    skylineWindows.count = fullCity ? allWindowSpecs.length : windowBuffers.core.length;
    skylineNeon.count = fullCity ? allNeonSpecs.length : neonSignSpecs.core.length;
    skylineNeon.visible = skylineNeon.count > 0;
    skylineTrim.count = fullCity ? allTrimSpecs.length : coreTrimSpecs.length;
    telecomMast.applyQualityTier(knobs);
    roofDressing.applyQualityTier(knobs);
    ambientCity.applyQualityTier(knobs);
  }

  const diagnostics = Object.freeze({
    seed: plan.seed,
    bandCounts: plan.bandCounts,
    lowBuildingCount: coreSpecs.length + coreTrimSpecs.length,
    fullBuildingCount: coreSpecs.length + extendedSpecs.length + allTrimSpecs.length,
    lowTowerCount: plan.lowBuildingCount,
    fullTowerCount: plan.buildings.length,
    lowWindowCount: windowBuffers.core.length,
    fullWindowCount: allWindowSpecs.length,
    lowNeonSignCount: neonSignSpecs.core.length,
    fullNeonSignCount: allNeonSpecs.length,
    structuralBeamCount: beams.length,
    rimBraceCount,
    deckBraceCount,
    facadeBandCount,
    lowDrawCalls: 9 + telecomMast.diagnostics.lowDrawCalls,
    fullDrawCalls: 9 + telecomMast.diagnostics.fullDrawCalls + roofDressing.diagnostics.fullDrawCalls,
    telecomMast: telecomMast.diagnostics,
    roofDressing: roofDressing.diagnostics,
    ambientCity: ambientCity.diagnostics,
    metroViaductParts: metroHorizon.viaduct.length,
    towerCraneParts: metroHorizon.crane.length,
  });
  root.userData.nightShiftCity = diagnostics;

  return {
    extendedSkyline,
    skylineWindows,
    skylineNeon,
    skylineTrim,
    streets: streets.mesh,
    telecomMast,
    roofDressing,
    ambientCity,
    diagnostics,
    applyQualityTier,
    update(timeMs) {
      telecomMast.update(timeMs);
      ambientCity.update(timeMs);
    },
    dispose() {
      telecomMast.dispose();
      roofDressing.dispose();
      streets.dispose();
      ambientCity.dispose();
      root.remove(
        tower,
        braces,
        coreSkyline,
        extendedSkyline,
        skylineTrim,
        rooftopTanks,
        skylineWindows,
        skylineNeon,
      );
      unitBox.dispose();
      if (coreSkylineGeo !== unitBox) coreSkylineGeo.dispose();
      if (extendedSkylineGeo !== unitBox) extendedSkylineGeo.dispose();
      tankGeometry.dispose();
      tankSteel.dispose();
      windowMap.dispose();
      windowMaterial.dispose();
      neonMaterial.dispose();
      delete root.userData.nightShiftCity;
    },
  };
}

const STAR_GRID_WIDTH = 144;
const STAR_GRID_HEIGHT = 72;
const MOON_MAP_SIZE = 256;
const LUNAR_MARIA = [
  [-0.36, 0.34, 0.39, 0.21, 0.28],
  [-0.12, 0.19, 0.23, 0.31, 0.25],
  [0.32, 0.37, 0.23, 0.23, 0.35],
  [0.49, 0.04, 0.23, 0.17, 0.27],
  [0.20, -0.32, 0.31, 0.17, 0.26],
  [-0.47, -0.32, 0.21, 0.29, 0.22],
];

// Distant blocks beyond the modeled city. Two silhouettes share the sky draw call.
function createDistantBlocks() {
  const w = 2048, h = 64;
  const pixels = new Uint8Array(w * h * 4);
  const random = makeRng(0x6e696768);
  for (const far of [true, false]) {
    for (let left = 0; left < w;) {
      const width = (far ? 5 : 9) + Math.floor(random() * 12);
      const height = Math.floor(15 + random() ** 2 * (far ? 40 : 25));
      const warm = random() < 0.55;
      for (let y = 0; y < height; y++) {
        const setback = y > height - 5 ? 2 : 0;
        const occupied = random() > 0.38;
        for (let x = setback; x < width - setback; x++) {
          const i = (y * w + (left + x) % w) * 4;
          const lit = occupied && y % 3 === 1 && x % 2 && random() > 0.43;
          pixels[i] = lit ? (warm ? 106 : 43) : 4;
          pixels[i + 1] = lit ? 69 : 6;
          pixels[i + 2] = lit ? (warm ? 37 : 113) : 15;
          // Bake distance haze into the facade. Only gaps admit sky light.
          if (far) {
            pixels[i] = 6 + pixels[i] * 0.55;
            pixels[i + 1] = 8 + pixels[i + 1] * 0.55;
            pixels[i + 2] = 17 + pixels[i + 2] * 0.55;
          }
          pixels[i + 3] = 255;
        }
      }
      left += width + 1 + Math.floor(random() * 5);
    }
  }
  const map = new THREE.DataTexture(pixels, w, h);
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function createNightShiftStarMap() {
  const random = makeRng(0x4e53534b);
  const cells = new Uint8Array(STAR_GRID_WIDTH * STAR_GRID_HEIGHT * 4);
  for (let i = 0; i < cells.length; i += 4) {
    if (random() > 0.34) continue;
    cells[i] = 62 + Math.floor(random() * 132);
    cells[i + 1] = 62 + Math.floor(random() * 132);
    cells[i + 2] = 38 + Math.floor(random() ** 1.75 * 218);
    cells[i + 3] = Math.floor(random() * 256);
  }
  const texture = new THREE.DataTexture(cells, STAR_GRID_WIDTH, STAR_GRID_HEIGHT);
  texture.needsUpdate = true;
  return texture;
}

function createNightShiftMoonMap() {
  const random = makeRng(0x4e534d4f);
  const craters = Array.from({ length: 36 }, () => {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * 0.94;
    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      radius: 0.022 + random() ** 2 * 0.077,
    };
  });
  // A bright southern impact basin stays readable when the moon is small on screen.
  craters.push({ x: -0.18, y: -0.62, radius: 0.115 });

  const surface = new Uint8Array(MOON_MAP_SIZE ** 2);
  for (let py = 0; py < MOON_MAP_SIZE; py++) {
    const y = (py + 0.5) / MOON_MAP_SIZE * 2 - 1;
    for (let px = 0; px < MOON_MAP_SIZE; px++) {
      const x = (px + 0.5) / MOON_MAP_SIZE * 2 - 1;
      // Broad mare shapes first, with uneven edges and fine mineral grain.
      const ridge = Math.sin(x * 18 + y * 6) * Math.sin(y * 21 - x * 5);
      let shade = 0.82 + ridge * 0.044 + (random() - 0.5) * 0.09;
      for (const [mx, my, width, height, depth] of LUNAR_MARIA) {
        const dx = (x - mx) / width;
        const dy = (y - my) / height;
        const basin = dx * dx + dy * dy + ridge * 0.24;
        shade -= depth * (1 - THREE.MathUtils.smoothstep(basin, 0.18, 1.45));
      }
      for (const crater of craters) {
        const dx = (x - crater.x) / crater.radius;
        const dy = (y - crater.y) / crater.radius;
        const radius2 = dx * dx + dy * dy;
        if (radius2 > 1.75) continue;
        const rim = 1 - THREE.MathUtils.smoothstep(Math.abs(radius2 - 0.87), 0.04, 0.70);
        const bowl = 1 - THREE.MathUtils.smoothstep(radius2, 0.20, 0.77);
        shade += rim * (0.10 + (dx - dy) * 0.08) - bowl * 0.13;
      }
      surface[py * MOON_MAP_SIZE + px] = Math.round(THREE.MathUtils.clamp(shade, 0, 1) * 255);
    }
  }
  const texture = new THREE.DataTexture(surface, MOON_MAP_SIZE, MOON_MAP_SIZE, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const NIGHT_SHIFT_SKY_VERTEX = /* glsl */ `
  varying vec3 vSkyRay;
  void main() {
    vSkyRay = position;
    vec3 cameraRay = mat3(viewMatrix) * position;
    gl_Position = projectionMatrix * vec4(cameraRay, 1.0);
    gl_Position.z = gl_Position.w;
  }
`;

const NIGHT_SHIFT_SKY_FRAGMENT = /* glsl */ `
  uniform sampler2D uStars;
  uniform sampler2D uDistrict;
  uniform sampler2D uMoonMap;
  uniform vec2 uStarGrid;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uAbyss;
  uniform vec3 uCityGlow;
  uniform vec3 uMoonPosition;
  uniform vec3 uMoonRight;
  uniform vec3 uMoonUp;
  uniform vec3 uMoonTint;
  uniform float uMoonRadius;
  uniform float uStarThreshold;
  uniform float uTime;
  uniform float uCloudStrength;
  varying vec3 vSkyRay;

  float skyHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float skyNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
      mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float skyClouds(vec2 p) {
    float value = 0.0;
    float amp = 0.54;
    for (int i = 0; i < 3; i++) {
      value += amp * skyNoise(p);
      p = p * 2.07 + vec2(13.4, -7.8);
      amp *= 0.48;
    }
    return value;
  }

  void main() {
    const float PI = 3.141592653589793;
    vec3 ray = normalize(vSkyRay);
    // Above the horizon: blend uHorizon to uZenith. Below the horizon: fade seamlessly
    // into uAbyss so the 900m ground disc dissolves into deep night with zero skybox edge.
    vec3 color = mix(uHorizon, uZenith, smoothstep(0.02, 0.52, ray.y));
    color = mix(uAbyss, color, smoothstep(-0.08, 0.02, ray.y));

    // Soft nocturnal urban horizon glow just above the skyline to separate dark tower silhouettes.
    float azimuth = atan(ray.z, ray.x);
    float horizonBand = exp(-max(0.0, ray.y) * 7.0) * smoothstep(-0.04, 0.025, ray.y);
    float cityWave = 0.72 + 0.28 * sin(azimuth * 2.0 + 0.9) * cos(azimuth * 3.0 - 0.5);
    vec3 neonHaze = mix(vec3(0.07, 0.20, 0.34), vec3(0.30, 0.10, 0.30), 0.5 + 0.5 * sin(azimuth * 3.0 - 0.8));
    color += (uCityGlow + neonHaze * 0.36) * horizonBand * cityWave;
    // Thin warm smog line hugging the skyline so tower silhouettes pop against it.
    float smog = exp(-pow(max(0.0, ray.y - 0.012) * 30.0, 2.0)) * smoothstep(-0.02, 0.012, ray.y);
    color += vec3(0.20, 0.09, 0.07) * smog * (0.55 + 0.45 * cityWave) * uCloudStrength;

    // Moon direction for atmospheric scatter & rim-lit cloud wisps.
    vec3 toMoon = uMoonPosition;
    vec3 moonDir = normalize(toMoon);
    float moonAlign = max(0.0, dot(ray, moonDir));

    // Layered drifting night clouds (dark silhouette base + silver-blue moonlit rim).
    float cloudMask = 0.0;
    if (uCloudStrength > 0.01 && ray.y > 0.025) {
      vec2 baseUV = ray.xz / (ray.y + 0.20);
      vec2 cloudUV = vec2(baseUV.x * 0.72, baseUV.y * 1.38) + vec2(uTime * 0.007, uTime * 0.0025);
      float rawCloud = skyClouds(cloudUV);
      float wisp = smoothstep(0.44, 0.76, rawCloud);
      float horizonFade = smoothstep(0.025, 0.22, ray.y) * (1.0 - smoothstep(0.68, 0.95, ray.y));
      cloudMask = wisp * horizonFade * uCloudStrength;
      vec3 cloudDark = uZenith * 0.45;
      float moonRim = pow(moonAlign, 3.5);
      vec3 cloudLit = mix(vec3(0.055, 0.095, 0.19), uMoonTint * 0.34, moonRim);
      vec3 cloudColor = mix(cloudDark, cloudLit, smoothstep(0.44, 0.80, rawCloud) * (0.22 + 0.78 * moonRim));
      color = mix(color, cloudColor, cloudMask * 0.72);
    }

    vec2 uv = vec2(azimuth / (2.0 * PI), asin(clamp(ray.y, -1.0, 1.0)) / PI) + 0.5;
    vec2 grid = uv * uStarGrid;
    vec2 cellUV = (floor(grid) + 0.5) / uStarGrid;
    vec4 star = texture2D(uStars, vec2(fract(cellUV.x), cellUV.y));
    vec2 offset = (fract(grid) - star.rg) * vec2(max(0.15, length(ray.xz)), 1.0);
    float pixel = length(fwidth(ray)) * uStarGrid.y / PI;
    float size = mix(0.020, 0.056, star.b);
    float point = 1.0 - smoothstep(size * 0.28, size + pixel * 0.42, length(offset));
    float visible = step(uStarThreshold, star.b) * smoothstep(0.045, 0.23, ray.y) * (1.0 - cloudMask * 0.78);
    vec3 starlight = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.82, 0.65), star.a);
    color += starlight * point * visible * star.b * 1.08;
    // Uniform angular scale keeps rooflines and windows straight across the skyline.
    vec4 district = texture2D(uDistrict, vec2(uv.x, (ray.y + 0.036) / 0.19));
    // The moon stays fixed on the sky behind every district.
    float along = dot(toMoon, ray);
    vec3 closest = (along * ray - toMoon) / uMoonRadius;
    float radial = length(closest);
    if (along > 0.0 && radial < 3.4) {
      float outerFade = 1.0 - smoothstep(2.1, 3.4, radial);
      float wideGlow = exp(-max(0.0, radial - 0.95) * 1.55) * outerFade * 0.038;
      float aureole = (1.0 - smoothstep(0.96, 1.55, radial)) * 0.058;
      color += uMoonTint * (wideGlow + aureole) * (1.0 - cloudMask * 0.35);
      if (radial < 1.008) {
        vec3 normal = closest - ray * sqrt(max(0.0, 1.0 - radial * radial));
        vec2 face = vec2(dot(normal, uMoonRight), dot(normal, uMoonUp));
        float surface = texture2D(uMoonMap, face * 0.5 + 0.5).r;
        float key = max(0.0, dot(normal, normalize(vec3(-0.48, 0.58, 0.65))));
        vec3 moon = uMoonTint * (0.20 + 0.80 * key) * (0.22 + 0.78 * surface);
        color = mix(color, moon, 1.0 - smoothstep(0.992, 1.008, radial));
      }
    }

    color = mix(color, district.rgb, district.a * smoothstep(-0.036, 0.0, ray.y));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * Renders the moon, sky gradient, drifting nocturnal clouds, urban horizon glow, and stars
 * together behind the arena in one draw.
 * @param {THREE.Scene} scene
 * @param {THREE.Group} root
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function createNightShiftAtmosphere(scene, root, options = {}) {
  const previousFog = scene.fog;
  scene.fog = new THREE.FogExp2(0x0c1b3a, 0.00115);

  const reducedMotion = options.reducedMotion ?? (
    typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true
  );
  const stars = createNightShiftStarMap();
  const district = createDistantBlocks();
  const moonMap = createNightShiftMoonMap();
  const { x, y, z, radius } = NIGHT_SHIFT_MOON;
  const moonPosition = new THREE.Vector3(x, y, z);
  const moonFacing = moonPosition.clone().negate().normalize();
  const moonRight = new THREE.Vector3(0, 1, 0).cross(moonFacing).normalize();
  const moonTint = new THREE.Color(0xcfd7e6);
  const highZenith = new THREE.Color(0x020510);
  const lowZenith = new THREE.Color(0x000208);
  const highHorizon = new THREE.Color(NIGHT_SHIFT_HORIZON_COLOR);
  const lowHorizon = new THREE.Color(0x050c1d);
  const highCityGlow = new THREE.Color(0x141d38);
  const lowCityGlow = new THREE.Color(0x070d1e);
  // The playfield has to stay the brightest surface. At 1.32 the disc clipped to white and its
  // aureole bloomed over the deck, so the moon — not the roof — was the frame's focal point.
  const fullMoonGain = 0.75;
  const skyGeometry = new THREE.SphereGeometry(1, 24, 12);
  const skyTsl = getWebGpuTsl();
  const skyMaterial = skyTsl?.createNightShiftSkyTsl
    ? skyTsl.createNightShiftSkyTsl({
      stars,
      district,
      moonMap,
      starGrid: new THREE.Vector2(STAR_GRID_WIDTH, STAR_GRID_HEIGHT),
      zenith: highZenith,
      horizon: new THREE.Color(NIGHT_SHIFT_HORIZON_COLOR),
      abyss: new THREE.Color(NIGHT_SHIFT_ABYSS_COLOR),
      cityGlow: highCityGlow,
      moonPosition,
      moonRight,
      moonUp: moonFacing.clone().cross(moonRight),
      moonTint: moonTint.clone().multiplyScalar(fullMoonGain),
      moonRadius: radius,
    })
    : new THREE.ShaderMaterial({
    uniforms: {
      uStars: { value: stars },
      uDistrict: { value: district },
      uMoonMap: { value: moonMap },
      uStarGrid: { value: new THREE.Vector2(STAR_GRID_WIDTH, STAR_GRID_HEIGHT) },
      uZenith: { value: highZenith.clone() },
      uHorizon: { value: new THREE.Color(NIGHT_SHIFT_HORIZON_COLOR) },
      uAbyss: { value: new THREE.Color(NIGHT_SHIFT_ABYSS_COLOR) },
      uCityGlow: { value: highCityGlow.clone() },
      uMoonPosition: { value: moonPosition },
      uMoonRight: { value: moonRight },
      uMoonUp: { value: moonFacing.cross(moonRight) },
      uMoonTint: { value: moonTint.clone().multiplyScalar(fullMoonGain) },
      uMoonRadius: { value: radius },
      uStarThreshold: { value: 0.16 },
      uTime: { value: 0 },
      uCloudStrength: { value: 1 },
    },
    vertexShader: NIGHT_SHIFT_SKY_VERTEX,
    fragmentShader: NIGHT_SHIFT_SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
  });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.name = "night-shift-sky";
  sky.frustumCulled = false;
  // Opaque arena geometry can occlude the shader before it runs on covered pixels.
  sky.renderOrder = 100;
  root.add(sky);

  return {
    applyQualityTier(knobs) {
      const low = knobs.skyExtras === false;
      skyMaterial.uniforms.uStarThreshold.value = low ? 0.35 : 0.16;
      skyMaterial.uniforms.uMoonTint.value.copy(moonTint).multiplyScalar(low ? 0.90 : fullMoonGain);
      skyMaterial.uniforms.uZenith.value.copy(low ? lowZenith : highZenith);
      skyMaterial.uniforms.uHorizon.value.copy(low ? lowHorizon : highHorizon);
      skyMaterial.uniforms.uCityGlow.value.copy(low ? lowCityGlow : highCityGlow);
      skyMaterial.uniforms.uCloudStrength.value = low ? 0.28 : 1;
    },
    update(timeMs) {
      if (reducedMotion) return;
      skyMaterial.uniforms.uTime.value = (timeMs * 0.001) % 3600;
    },
    dispose() {
      scene.fog = previousFog;
      root.remove(sky);
      skyGeometry.dispose();
      skyMaterial.dispose();
      stars.dispose();
      district.dispose();
      moonMap.dispose();
    },
  };
}
