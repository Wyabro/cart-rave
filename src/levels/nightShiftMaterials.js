// nightShiftMaterials.js — authored procedural surface identity for Night Shift.

import * as THREE from "three";
import { createPhysicalMaterial, getWebGpuTsl } from "../scene.js";

const SURFACE_SIZE = 256;
const SURFACE_SEED = 0x4e534d31;

/** @param {number} value */
function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** @param {number} x @param {number} y @param {number} seed */
function hashNoise(x, y, seed) {
  let value = Math.imul(x + 0x9e3779b9, 0x85ebca6b)
    ^ Math.imul(y + seed, 0xc2b2ae35);
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  return (value >>> 0) / 4294967295;
}

/**
 * Samples one causal field used by albedo, roughness, and normal generation. The facade uses
 * vertical rain streaks; the roof uses broad damp patches, aggregate, and expansion seams.
 *
 * @param {"roof" | "facade" | "metal" | "masonry"} kind
 * @param {number} x
 * @param {number} y
 * @param {number} [seed]
 */
export function sampleNightShiftSurface(kind, x, y, seed = SURFACE_SEED) {
  const fine = hashNoise(x, y, seed);
  // Roof sheets carry an East-West rolled mineral grain (stretched along X) rather than isotropic noise.
  const directionalGrain = kind === "roof"
    ? hashNoise(Math.floor(x / 6), y, seed ^ 0x517cc1b7)
    : fine;
  const coarse = hashNoise(Math.floor(x / 13), Math.floor(y / 13), seed ^ 0x91e10da5);
  const broad = hashNoise(Math.floor(x / 41), Math.floor(y / 41), seed ^ 0x6a09e667);

  let seam = 0;
  let lapRidge = 0;
  let batten = 0;
  if (kind === "roof") {
    // East-West rolled SBS membrane courses (every 32px) with staggered running-bond cross-welds
    // instead of a uniform 64x64 square tile grid. Course 2 aligns a cross-weld at x=64.
    const course = Math.floor(y / 32);
    const inCourseY = ((y % 32) + 32) % 32;
    const stagger = ((course * 96) + 128) % 256;
    const crossX = (((x + stagger) % 192) + 192) % 192;
    const longSeam = inCourseY < 2 ? 1 : 0;
    const crossSeam = crossX < 2 ? 1 : 0;
    seam = Math.max(longSeam, crossSeam);
    lapRidge = inCourseY >= 2 && inCourseY < 5 ? 1 : 0;
    batten = (((y % 128) + 128) % 128) >= 125 ? 1 : 0;
  } else if (kind === "facade") {
    seam = x % 48 < 2 || y % 72 < 2 ? 1 : 0;
  }

  const streak = kind === "facade" || kind === "metal"
    ? Math.max(0, 1 - Math.abs((x % (kind === "metal" ? 23 : 31)) - (kind === "metal" ? 11.5 : 15.5)) / 4)
      * (0.25 + 0.75 * coarse)
    : 0;
  const damp = Math.max(0, broad * 0.92 + coarse * 0.32 - 0.68);
  const aggregate = (kind === "roof" ? directionalGrain * 0.42 + fine * 0.23 : fine * 0.55)
    + coarse * (kind === "roof" ? 0.22 : 0.3)
    + broad * (kind === "roof" ? 0.13 : 0.15);
  const height = aggregate * (kind === "metal" ? 0.12 : 0.2)
    + lapRidge * 0.14 + batten * 0.22
    - seam * 0.62 - damp * 0.12 - streak * (kind === "metal" ? 0.1 : 0.18);
  const roughness = Math.max(0.34, Math.min(0.98,
    (kind === "metal" ? 0.58 : kind === "roof" ? 0.82 : 0.78)
      + aggregate * 0.14 + seam * 0.12 - batten * 0.1
      - damp * (kind === "metal" ? 0.28 : 0.38) + streak * 0.1,
  ));
  return { aggregate, damp, seam, streak, height, roughness };
}

/**
 * @param {"roof" | "facade" | "metal" | "masonry"} kind
 * @param {number} seed
 */
function buildSurfaceTextures(kind, seed) {
  const heightField = new Float32Array(SURFACE_SIZE * SURFACE_SIZE);
  const albedoCanvas = document.createElement("canvas");
  const roughnessCanvas = document.createElement("canvas");
  const normalCanvas = document.createElement("canvas");
  for (const canvas of [albedoCanvas, roughnessCanvas, normalCanvas]) {
    canvas.width = SURFACE_SIZE;
    canvas.height = SURFACE_SIZE;
  }
  const albedoContext = albedoCanvas.getContext("2d");
  const roughnessContext = roughnessCanvas.getContext("2d");
  const normalContext = normalCanvas.getContext("2d");
  const albedo = albedoContext.createImageData(SURFACE_SIZE, SURFACE_SIZE);
  const roughness = roughnessContext.createImageData(SURFACE_SIZE, SURFACE_SIZE);
  const normal = normalContext.createImageData(SURFACE_SIZE, SURFACE_SIZE);

  for (let y = 0; y < SURFACE_SIZE; y += 1) {
    for (let x = 0; x < SURFACE_SIZE; x += 1) {
      const sample = sampleNightShiftSurface(kind, x, y, seed);
      const index = y * SURFACE_SIZE + x;
      const pixel = index * 4;
      const course = Math.floor(y / 16);
      const brickX = x + (course % 2) * 24;
      const joint = kind === "masonry" && (y % 16 < 2 || brickX % 48 < 2);
      const brickTone = kind === "masonry"
        ? 16 * Math.sin(course * 2.7 + Math.floor(brickX / 48) * 3.8) : 0;
      heightField[index] = sample.height - (joint ? 0.48 : 0);

      const base = kind === "roof" ? [39, 48, 61]
        : kind === "metal" ? [92, 108, 116]
          : kind === "masonry" ? [146, 128, 123] : [21, 29, 43];
      const wear = brickTone - (joint ? 46 : 0) + sample.aggregate * (kind === "metal" ? 19 : 15)
        - sample.damp * 18 - sample.seam * 10 - sample.streak * (kind === "metal" ? 8 : 12);
      albedo.data[pixel] = clampByte(base[0] + wear + (kind === "roof" ? sample.damp * 2 : 0));
      albedo.data[pixel + 1] = clampByte(base[1] + wear + sample.damp * 3);
      albedo.data[pixel + 2] = clampByte(base[2] + wear + sample.damp * 7);
      albedo.data[pixel + 3] = 255;

      const rough = clampByte(sample.roughness * 255);
      roughness.data[pixel] = rough;
      roughness.data[pixel + 1] = rough;
      roughness.data[pixel + 2] = rough;
      roughness.data[pixel + 3] = 255;
    }
  }

  const sampleHeight = (x, y) => heightField[
    ((y + SURFACE_SIZE) % SURFACE_SIZE) * SURFACE_SIZE
      + ((x + SURFACE_SIZE) % SURFACE_SIZE)
  ];
  for (let y = 0; y < SURFACE_SIZE; y += 1) {
    for (let x = 0; x < SURFACE_SIZE; x += 1) {
      const dx = sampleHeight(x + 1, y) - sampleHeight(x - 1, y);
      const dy = sampleHeight(x, y + 1) - sampleHeight(x, y - 1);
      const nx = -dx * 1.8;
      const ny = dy * 1.8;
      const nz = 1;
      const invLength = 1 / Math.hypot(nx, ny, nz);
      const pixel = (y * SURFACE_SIZE + x) * 4;
      normal.data[pixel] = clampByte((nx * invLength * 0.5 + 0.5) * 255);
      normal.data[pixel + 1] = clampByte((ny * invLength * 0.5 + 0.5) * 255);
      normal.data[pixel + 2] = clampByte((nz * invLength * 0.5 + 0.5) * 255);
      normal.data[pixel + 3] = 255;
    }
  }

  albedoContext.putImageData(albedo, 0, 0);
  roughnessContext.putImageData(roughness, 0, 0);
  normalContext.putImageData(normal, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(roughnessCanvas);
  const normalMap = new THREE.CanvasTexture(normalCanvas);
  for (const texture of [map, roughnessMap, normalMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
  }
  return { map, roughnessMap, normalMap };
}

/** @param {{ map: THREE.Texture, roughnessMap: THREE.Texture, normalMap: THREE.Texture }} source @param {number} x @param {number} y */
function cloneSurface(source, x, y) {
  const cloned = {
    map: source.map.clone(),
    roughnessMap: source.roughnessMap.clone(),
    normalMap: source.normalMap.clone(),
  };
  for (const texture of Object.values(cloned)) {
    texture.repeat.set(x, y);
    texture.needsUpdate = true;
  }
  return cloned;
}

/**
 * Soft elliptical falloff used to bake practical light pools in metre space. Returns 1 at the
 * centre and 0 at the ellipse edge with no hard cutoff (a real lamp pool has no rim).
 *
 * @param {number} dx metres from the pool centre, already axis-scaled
 * @param {number} dz
 */
function poolFalloff(dx, dz) {
  const d2 = dx * dx + dz * dz;
  return d2 >= 1 ? 0 : (1 - d2) ** 2;
}

// Continuous runoff follows the roof pitch. Interpolate across drainage cells so
// wet areas do not end in square steps across the membrane.
function runoffNoise(x, z, seed) {
  const i = Math.floor(x), j = Math.floor(z);
  const dx = x - i, dz = z - j;
  const u = dx * dx * (3 - 2 * dx);
  const v = dz * dz * (3 - 2 * dz);
  const a = hashNoise(i, j, seed) * (1 - u) + hashNoise(i + 1, j, seed) * u;
  const b = hashNoise(i, j + 1, seed) * (1 - u) + hashNoise(i + 1, j + 1, seed) * u;
  return a * (1 - v) + b * v;
}

/**
 * Rounded-box occlusion: 1 inside the footprint, smoothstepped to 0 `feather` metres outside.
 *
 * @param {number} xM
 * @param {number} zM
 * @param {number} halfX
 * @param {number} halfZ
 * @param {number} feather
 */
function footprintOcclusion(xM, zM, halfX, halfZ, feather) {
  const dx = Math.max(0, Math.abs(xM) - halfX);
  const dz = Math.max(0, Math.abs(zM) - halfZ);
  const t = Math.min(1, Math.hypot(dx, dz) / feather);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Samples the full-arena 72m x 72m directional roof deck surface (u, v in [0, 1], where u spans
 * West->East -36..+36m along the stage-to-stage fight axis and v spans +36..-36m North->South).
 * Replaces repetitive uniform square tiles with directional East-West rolled bitumen membrane
 * courses, staggered cross-welds, galvanized expansion-batten rails, perimeter scupper drainage
 * troughs, tar repair patches, and cart tire-scuff wear lanes.
 *
 * The deck is also the only surface the player reads at speed, so the fixtures that exist as
 * geometry — the perimeter string-light runs and the two stage floods — bake their pools here.
 * That buys value structure and stage-side identity for zero lights, draw calls, or triangles.
 *
 * @param {number} u
 * @param {number} v
 * @param {number} [seed]
 * @param {boolean} [detailed]
 */
export function sampleNightShiftRoofDeck(u, v, seed = SURFACE_SEED, detailed = false) {
  const xM = (u - 0.5) * 72;
  const zM = (0.5 - v) * 72;
  const absX = Math.abs(xM);
  const absZ = Math.abs(zM);

  // 1. Directional East-West rolled SBS membrane sheets (1.5m course width, matching 6x normal repeat).
  const courseFloat = (zM + 36) / 1.5;
  const courseIdx = Math.floor(courseFloat);
  const courseFrac = courseFloat - courseIdx;
  const sheetTone = (hashNoise(courseIdx, 19, seed ^ 0x243f6a88) - 0.5) * 11;
  const rollGrain = hashNoise(Math.floor((xM + 36) * 3.2), Math.floor((zM + 36) * 21.0), seed ^ 0x13198a2e);
  const fineGrain = hashNoise(Math.floor((xM + 36) * 14.0), Math.floor((zM + 36) * 14.0), seed ^ 0x85a308d3);

  // Staggered cross-lap welds every ~9m along each 1.5m sheet so seams never form squares.
  const staggerM = ((courseIdx * 3.7) % 9 + 9) % 9;
  const alongRoll = ((xM + 36 + staggerM) % 9 + 9) % 9;
  const isLongWeld = courseFrac < 0.055;
  const isLapHighlight = courseFrac >= 0.055 && courseFrac < 0.115;
  const isCrossWeld = alongRoll < 0.11;
  const tarSeam = isLongWeld || isCrossWeld ? 1 : 0;

  // 2. Galvanized structural expansion-joint batten rails framing the central fight bay (z = +-13.5m, +-27m)
  // plus subtle longitudinal structural rib joints at x = +-16.5m (outside center launchers, inside stages).
  const distBattenZ = Math.min(Math.abs(absZ - 13.5), Math.abs(absZ - 27.0));
  const isBattenZ = distBattenZ < 0.14 && absX < 34.2;
  const isFastenerZ = distBattenZ < 0.07 && Math.abs((((xM + 36) % 1.2) - 0.6)) < 0.08 && absX < 34.0;
  const isSubJointX = Math.abs(absX - 16.5) < 0.08 && absZ < 34.2;

  // 3. Perimeter scupper drainage gutter apron (33.8m..35.4m) & damp rainwater runoff pockets.
  const rimMax = Math.max(absX, absZ);
  const inGutter = rimMax > 33.7 && rimMax < 35.35;
  const gutterGroove = Math.abs(rimMax - 33.75) < 0.11 || Math.abs(rimMax - 35.3) < 0.11;
  const macroDamp = Math.max(
    0,
    runoffNoise(xM / 5.5, zM / 3.8, seed ^ 0x6a09e667) * 0.86
      + runoffNoise(xM / 1.8, zM / 0.82, seed ^ 0xbb67ae85) * 0.42
      + (fineGrain - 0.5) * 0.09 - 0.73,
  );
  const damp = Math.min(1, macroDamp * 1.55 + (inGutter ? 0.24 : 0));

  // 4. Deterministic torched-bitumen repair patches (asymmetric rectangular patches aligned to X/Z).
  const patchCellX = Math.floor((xM + 36) / 12);
  const patchCellZ = Math.floor((zM + 36) / 6);
  const patchRoll = hashNoise(patchCellX + 7, patchCellZ + 13, seed ^ 0x3c6ef372);
  const localPX = ((xM + 36) / 12) - patchCellX;
  const localPZ = ((zM + 36) / 6) - patchCellZ;
  const inPatch = patchRoll > 0.78
    && localPX > 0.18 && localPX < 0.74
    && localPZ > 0.22 && localPZ < 0.76;
  const patchBorder = inPatch && (
    localPX < 0.22 || localPX > 0.70 || localPZ < 0.27 || localPZ > 0.71
  );

  // 5. Directional gameplay wear: pale scuffed mineral aggregate + burnished tire lanes along the
  // East-West stage fight corridor, the diagonal corner spawn run-ins, and a combat drift ring.
  const stageCorridorWear = Math.exp(-((zM / 4.8) ** 2)) * (absX < 20 ? 1 : 0) * (0.45 + 0.55 * rollGrain);
  const diagDistA = Math.abs(xM - zM) * 0.7071;
  const diagDistB = Math.abs(xM + zM) * 0.7071;
  const cornerRunIn = (Math.exp(-((diagDistA / 2.2) ** 2)) + Math.exp(-((diagDistB / 2.2) ** 2)))
    * (rimMax > 13 && rimMax < 31 ? 0.75 : 0);
  const radial = Math.hypot(xM, zM);
  const driftRing = Math.exp(-(((radial - 13.5) / 2.4) ** 2)) * (0.35 + 0.65 * fineGrain);
  const scuff = Math.min(1, stageCorridorWear * 0.65 + cornerRunIn * 0.55 + driftRing * 0.48);

  let r = 34 + sheetTone + (rollGrain - 0.5) * 8 + (fineGrain - 0.5) * 6;
  let g = 43 + sheetTone + (rollGrain - 0.5) * 9 + (fineGrain - 0.5) * 6;
  let b = 56 + sheetTone * 1.1 + (rollGrain - 0.5) * 10 + (fineGrain - 0.5) * 7;

  if (isLapHighlight) {
    r += 5;
    g += 6;
    b += 8;
  }
  if (inPatch) {
    r -= 13;
    g -= 14;
    b -= 13;
    if (patchBorder) {
      r -= 13;
      g -= 13;
      b -= 13;
    }
  }
  if (inGutter) {
    r -= 5;
    g -= 5;
    b -= 4;
  }
  if (tarSeam || gutterGroove || isSubJointX) {
    r -= 10;
    g -= 11;
    b -= 12;
  }
  if (isBattenZ) {
    r = 66 + (fineGrain - 0.5) * 8;
    g = 77 + (fineGrain - 0.5) * 8;
    b = 91 + (fineGrain - 0.5) * 9;
    if (isFastenerZ) {
      r -= 24;
      g -= 26;
      b -= 28;
    }
  }

  // Pale mineral scuff along traffic lanes, offset by dark damp pockets. The fight bay is where
  // every round is driven, so this is the deck's real surface story — it has to beat the membrane
  // seam tone, not sit under it.
  r += scuff * 21 - damp * 19;
  g += scuff * 23 - damp * 18;
  b += scuff * 26 - damp * 14;

  // 6. Baked practicals. Perimeter string-light runs sit on the coping every 4.5m; the two stage
  // rigs throw a warm flood inward across the fight bay and drop their own LED wash at the plinth.
  const rimDist = Math.max(absX, absZ);
  const alongRun = absX >= absZ ? zM : xM;
  const bulbGap = Math.abs((((alongRun / 4.5) % 1) + 1.5) % 1 - 0.5) * 4.5;
  const rimBandPool = Math.exp(-(((rimDist - 31.4) / 4.1) ** 2)) * 0.52;
  const bulbHotspot = Math.exp(-((bulbGap / 1.45) ** 2))
    * Math.exp(-(((rimDist - 32.6) / 2.2) ** 2)) * 0.9;
  const rimPool = rimBandPool + bulbHotspot;
  const stageFlood = poolFalloff((absX - 15.4) / 11.5, absZ / 13.5) * 1.15;
  // Paired light streaks from the equalizer panels. Damp mineral grains catch
  // more light along the line of sight. Leave the central fighting area clear.
  const stageWashPool = poolFalloff((absX - 20.4) / 9.7, absZ / 9.2);
  const stageStreak = poolFalloff((absX - 21.4) / 8, (absZ - 2.7) / 2.6);
  const reflected = (stageWashPool * 0.65 + stageStreak) * (0.42 + damp + rollGrain * 0.36);
  const ventDist = Math.max(Math.abs(xM - Math.sign(zM) * 13), Math.abs(absZ - 23));
  const amber = Math.max(0, 1 - Math.abs(ventDist - 2) / 1.65) ** 2;

  // 7. Occlusion: the two 12m stage plinths sit on their own shadow, the parapet shades the coping
  // edge, and the open centre stays the darkest band so the pools above it read as light.
  const stageOcclusion = footprintOcclusion(xM, zM, 29.2, 6.2, 2.0);
  const parapetOcclusion = Math.exp(-(((rimDist - 33.4) / 4.6) ** 2)) * 0.62;
  const centreVoid = Math.exp(-((Math.hypot(xM, zM) / 11.5) ** 2)) * 0.22;
  const occlusion = 1 - Math.min(0.72, stageOcclusion * 0.40 + parapetOcclusion * 0.44 + centreVoid);
  r *= occlusion;
  g *= occlusion;
  b *= occlusion;

  const poolLight = rimPool * 0.9 + stageFlood;
  r += poolLight * 24 + stageWashPool * (xM < 0 ? 5 : 48);
  g += poolLight * 17 + stageWashPool * (xM < 0 ? 52 : 10);
  b += poolLight * 10 + stageWashPool * (xM < 0 ? 61 : 64);
  r += reflected * (xM < 0 ? 4 : 41) + amber * 46;
  g += reflected * (xM < 0 ? 41 : 8) + amber * 26;
  b += reflected * 52 + amber * 6;

  // Membrane relief for the deck's own normal map: welds are grooves, battens stand proud, lap
  // edges catch the key. Replaces the tiled 6x6 micro normal that read as a uniform grid.
  let height = (fineGrain - 0.5) * 0.12
    + (rollGrain - 0.5) * 0.07
    + (isLapHighlight ? 0.18 : 0)
    + (isBattenZ ? 0.62 : 0)
    - (isFastenerZ ? 0.36 : 0)
    - (tarSeam ? 0.50 : 0)
    - (patchBorder ? 0.22 : 0)
    - (gutterGroove ? 0.34 : 0)
    - (isSubJointX ? 0.24 : 0)
    - damp * 0.06;

  let roughness = Math.max(
    0.36,
    Math.min(
      0.97,
      0.84
        + (fineGrain - 0.5) * 0.08
        + tarSeam * 0.08
        - (isBattenZ ? 0.24 : 0)
        - scuff * 0.12
        - damp * 0.46
        - rimPool * 0.03
        - stageFlood * 0.03
        - stageWashPool * 0.05,
    ),
  );

  if (detailed) {
    // Two broken pairs of wheel arcs through the turning lanes. Their
    // edges fade across several texels to keep distant highlights stable.
    const breakup = runoffNoise(xM * 0.86, zM * 0.86, seed ^ 0x46df5319);
    // Reject texels outside each arc's falloff before computing its radius.
    let rubber = 0;
    if (xM > 0 && xM < 20 && Math.abs(zM + 2.9) < 13.2) {
      const radius = Math.sqrt((xM - 4.3) ** 2 + (zM + 2.9) ** 2);
      rubber = poolFalloff((Math.abs(radius - 12.4) - 0.58) / 0.22, (xM - 10) / 10);
    }
    if (zM > -12 && zM < 2 && Math.abs(xM + 6.7) < 11.57) {
      const radius = Math.sqrt((xM + 6.7) ** 2 + (zM - 4.1) ** 2);
      rubber = Math.max(rubber, poolFalloff((Math.abs(radius - 10.8) - 0.58) / 0.19, (zM + 5) / 7));
    }
    rubber *= 0.32 + 0.68 * breakup;
    // Water sits in low areas beside welds. Raised metal stays exposed.
    const metal = isBattenZ || isSubJointX;
    const water = metal ? 0 : Math.min(1, Math.max(0, (damp - 0.12) * 2.1));
    const polished = metal ? (isFastenerZ ? 0.12 : 0.8) : 0;
    const grit = (fineGrain - 0.5) * (1 - water) * (1 - polished);
    const wear = (breakup - 0.5) * 9 + grit * 13 - rubber * 24
      + polished * (8 + 11 * rollGrain) - water * 6;
    r += wear;
    g += wear;
    b += wear;
    height = height * (1 - water * 0.75) + grit * 0.12 - rubber * 0.045;
    roughness = Math.max(0.21, Math.min(0.98, roughness + 0.07 + grit * 0.09
      - water * 0.34 - rubber * 0.22 - polished * 0.35 - (patchBorder ? 0.18 : 0)));
  }

  return {
    r: clampByte(r),
    g: clampByte(g),
    b: clampByte(b),
    roughness,
    height,
    pool: Math.min(1, poolLight),
    occlusion,
    courseIdx,
    isBattenZ,
    rollGrain,
    scuff,
    damp,
  };
}

/**
 * Builds the non-repeating 1024x1024 full-roof albedo, roughness, and normal DataTextures so the
 * 72m main roof reads as directional rolled membrane + structural bays + traffic wear (and works
 * in headless tests without a DOM 2D canvas).
 *
 * The normal map is derived from the deck's own height field at ~14cm/texel. It replaces the
 * tiled 6x6 roof micro normal, whose seam lattice was the most legible feature on the play
 * surface — a uniform grid that read as graph paper rather than as welded membrane.
 *
 * @param {number} seed
 * @param {boolean} detailed
 */
function buildRoofDeckTextures(seed, detailed) {
  const size = 1024;
  const albedoBytes = new Uint8Array(size * size * 4);
  const roughBytes = new Uint8Array(size * size * 4);
  const normalBytes = new Uint8Array(size * size * 4);
  const heightField = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const sample = sampleNightShiftRoofDeck(u, v, seed, detailed);
      const index = y * size + x;
      const o = index * 4;
      albedoBytes[o] = sample.r;
      albedoBytes[o + 1] = sample.g;
      albedoBytes[o + 2] = sample.b;
      albedoBytes[o + 3] = 255;
      // Three reads roughness from green. Share the runoff and membrane grain
      // with the reflection pass without allocating a second roof texture.
      roughBytes[o] = clampByte(sample.damp * 255);
      roughBytes[o + 1] = clampByte(sample.roughness * 255);
      roughBytes[o + 2] = clampByte(sample.rollGrain * 255);
      roughBytes[o + 3] = 255;
      heightField[index] = sample.height;
    }
  }
  const heightAt = (x, y) => heightField[
    ((y + size) % size) * size + ((x + size) % size)
  ];
  const normalStrength = 0.9;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = heightAt(x + 1, y) - heightAt(x - 1, y);
      const dy = heightAt(x, y + 1) - heightAt(x, y - 1);
      const nx = -dx * normalStrength;
      const ny = dy * normalStrength;
      const invLength = 1 / Math.hypot(nx, ny, 1);
      const o = (y * size + x) * 4;
      normalBytes[o] = clampByte((nx * invLength * 0.5 + 0.5) * 255);
      normalBytes[o + 1] = clampByte((ny * invLength * 0.5 + 0.5) * 255);
      normalBytes[o + 2] = clampByte((invLength * 0.5 + 0.5) * 255);
      normalBytes[o + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(albedoBytes, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.DataTexture(roughBytes, size, size, THREE.RGBAFormat);
  const normalMap = new THREE.DataTexture(normalBytes, size, size, THREE.RGBAFormat);
  for (const tex of [map, roughnessMap, normalMap]) {
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
  }
  return { map, roughnessMap, normalMap };
}

/**
 * Samples one meter-scale point of the 3-style procedural skyscraper facade (used by unit tests
 * to verify determinism, glass/pier roughness contrast, mechanical bands, and bounded lighting).
 *
 * @param {number} uMeters
 * @param {number} vMeters
 * @param {number} [buildingSeed]
 */
export function sampleNightShiftSkylineFacade(uMeters, vMeters, buildingSeed = 0.2) {
  const style = buildingSeed < 0.36 ? 0 : buildingSeed < 0.70 ? 1 : 2;
  const floorH = style === 0 ? 3.6 : style === 1 ? 3.9 : 3.4;
  const bayW = style === 0 ? 3.2 : style === 1 ? 3.4 : 2.8;
  const story = Math.floor(vMeters / floorH);
  const bay = Math.floor(uMeters / bayW);
  const fy = ((vMeters / floorH) % 1 + 1) % 1;
  const fx = ((uMeters / bayW) % 1 + 1) % 1;

  const spandrelFrac = style === 0 ? 0.18 : style === 1 ? 0.28 : 0.44;
  const pierFrac = style === 0 ? 0.08 : style === 1 ? 0.32 : 0.05;
  const mechPeriod = style === 2 ? 9 : 11;
  const isMechanicalFloor = ((story % mechPeriod) + mechPeriod) % mechPeriod === 4;
  const isSpandrel = fy < spandrelFrac || fy > 0.96;
  const isPier = fx < pierFrac * 0.5 || fx > 1 - pierFrac * 0.5;
  const isGlass = !isSpandrel && !isPier && !isMechanicalFloor;

  const seedInt = Math.floor(buildingSeed * 10000);
  const floorRoll = hashNoise(story + seedInt, 11, SURFACE_SEED ^ 0x243f6a88);
  const clusterRoll = hashNoise(Math.floor(bay / 3) + seedInt, story, SURFACE_SEED ^ 0x85a308d3);
  const bayRoll = hashNoise(bay + seedInt, story, SURFACE_SEED ^ 0x13198a2e);
  const lit = isGlass && floorRoll > 0.31 && (clusterRoll > 0.51 || bayRoll > 0.78);

  const roughness = isGlass ? 0.16 : isMechanicalFloor ? 0.78 : 0.85;
  const height = isGlass ? -0.45 : isMechanicalFloor ? -0.20 : 0.35;
  const emissiveR = lit ? (style === 1 ? 1.0 : 0.85) * (0.65 + 0.35 * bayRoll) : 0;
  const emissiveG = lit ? (style === 1 ? 0.78 : 0.88) * (0.65 + 0.35 * bayRoll) : 0;
  const emissiveB = lit ? (style === 1 ? 0.44 : 0.96) * (0.65 + 0.35 * bayRoll) : 0;
  return {
    style,
    isGlass,
    isMechanicalFloor,
    lit,
    roughness,
    height,
    emissiveR,
    emissiveG,
    emissiveB,
  };
}

/**
 * Injects a meter-scale, 3-style procedural skyscraper facade shader (Modern Glass Curtain-Wall,
 * Art-Deco Precast Limestone, Horizontal Ribbon-Window) into `skylineCore` / `skylineExtended`.
 * Automatically masks off horizontal roofs (`|objectNormal.y| > 0.5`) and derives a unique
 * deterministic architectural style + office-lighting pattern per tower from `instanceMatrix`.
 *
 * @param {THREE.MeshPhysicalMaterial} material
 * @param {{ cacheKey: string, emissiveGain: number, coolTint: [number, number, number], arena?: boolean }} config
 */
function applySkylineFacadeShader(material, { cacheKey, emissiveGain, coolTint, arena = false }) {
  const previousCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    if (previousCompile) previousCompile(shader, renderer);
    shader.uniforms.uSkylineEmissiveGain = { value: emissiveGain };
    shader.uniforms.uSkylineCoolTint = { value: new THREE.Vector3(...coolTint) };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSkylineMeters;
        varying vec2 vSkylineCapMeters;
        varying vec2 vSkylineFootprint;
        varying float vSkylineWallMask;
        varying float vSkylineSeed;
        varying float vSkylineRoofDist;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 nsScale = vec3(
            length(instanceMatrix[0].xyz),
            length(instanceMatrix[1].xyz),
            length(instanceMatrix[2].xyz)
          );
          vec2 nsOrigin = instanceMatrix[3].xz;
        #else
          vec3 nsScale = vec3(30.0, 120.0, 30.0);
          vec2 nsOrigin = vec2(0.0);
        #endif
        float nsAlong = abs(objectNormal.x) > 0.5 ? position.z * nsScale.z : position.x * nsScale.x;
        float nsUp = (position.y + 0.5) * nsScale.y;
        vSkylineMeters = vec2(nsAlong, nsUp);
        vSkylineCapMeters = vec2(position.x * nsScale.x, position.z * nsScale.z);
        vSkylineFootprint = nsScale.xz;
        vSkylineWallMask = 1.0 - smoothstep(0.35, 0.65, abs(objectNormal.y));
        vSkylineSeed = fract(sin(dot(floor(nsOrigin * 0.73 + nsScale.xz * 1.31 + 0.25), vec2(127.1, 311.7))) * 43758.5453);
        vSkylineRoofDist = (0.5 - position.y) * nsScale.y;
        ${arena ? `// One curtain wall style around all four sides. Different occupied bays per face.
        vSkylineSeed = 0.18 + dot(nsOrigin, vec2(0.004, 0.002));
        vSkylineRoofDist -= 3.7;` : ""}`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uSkylineEmissiveGain;
        uniform vec3 uSkylineCoolTint;
        varying vec2 vSkylineMeters;
        varying vec2 vSkylineCapMeters;
        varying vec2 vSkylineFootprint;
        varying float vSkylineWallMask;
        varying float vSkylineSeed;
        varying float vSkylineRoofDist;

        float nsHash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float nsStyle = vSkylineSeed < 0.36 ? 0.0 : (vSkylineSeed < 0.70 ? 1.0 : 2.0);
        float nsFloorH = nsStyle < 0.5 ? 3.6 : (nsStyle < 1.5 ? 3.9 : 3.4);
        float nsBayW = nsStyle < 0.5 ? 3.2 : (nsStyle < 1.5 ? 3.4 : 2.8);
        vec2 nsGrid = vec2(vSkylineMeters.x / nsBayW, vSkylineMeters.y / nsFloorH);
        vec2 nsCell = floor(nsGrid);
        vec2 nsLocal = fract(nsGrid);
        vec2 nsFW = max(fwidth(nsGrid), vec2(0.012));

        float nsSpandrelH = nsStyle < 0.5 ? 0.20 : (nsStyle < 1.5 ? 0.30 : 0.44);
        float nsPierW = nsStyle < 0.5 ? 0.09 : (nsStyle < 1.5 ? 0.34 : 0.06);
        float nsPaneY = smoothstep(nsSpandrelH - nsFW.y, nsSpandrelH + nsFW.y, nsLocal.y)
          * (1.0 - smoothstep(0.95 - nsFW.y, 0.95 + nsFW.y, nsLocal.y));
        float nsPaneX = smoothstep(nsPierW * 0.5 - nsFW.x, nsPierW * 0.5 + nsFW.x, nsLocal.x)
          * (1.0 - smoothstep(1.0 - nsPierW * 0.5 - nsFW.x, 1.0 - nsPierW * 0.5 + nsFW.x, nsLocal.x));
        // Subtle center mullion on Style 0 glass curtain walls.
        float nsMullion = nsStyle < 0.5
          ? (1.0 - smoothstep(0.025, 0.025 + nsFW.x, abs(nsLocal.x - 0.5)))
          : 0.0;
        float nsMechPeriod = nsStyle > 1.5 ? 9.0 : 11.0;
        float nsIsMech = step(0.5, 1.0 - abs(mod(nsCell.y, nsMechPeriod) - 4.0));
        float nsRoofMargin = smoothstep(1.3, 2.4, vSkylineRoofDist);
        float nsGlassMask = nsPaneX * nsPaneY * (1.0 - nsMullion) * (1.0 - nsIsMech) * nsRoofMargin * vSkylineWallMask;

        // Distinct nocturnal wall tones per style: dark slate-glass vs weathered stone vs concrete.
        vec3 nsWallColor = nsStyle < 0.5
          ? vec3(0.085, 0.115, 0.175)
          : (nsStyle < 1.5 ? vec3(0.19, 0.205, 0.245) : vec3(0.14, 0.165, 0.215));
        vec3 nsGlassColor = mix(vec3(0.028, 0.052, 0.095), vec3(0.055, 0.095, 0.165), 1.0 - nsLocal.y);
        float nsLouver = 0.75 + 0.25 * sin(nsLocal.y * 28.0);
        vec3 nsMechColor = vec3(0.045, 0.06, 0.09) * nsLouver;
        vec3 nsArchAlbedo = mix(nsWallColor, nsMechColor, nsIsMech * vSkylineWallMask);
        nsArchAlbedo = mix(nsArchAlbedo, nsGlassColor, nsGlassMask);
        // Authored rooftop cap detail on visible midrise roofs: raised perimeter parapet curb,
        // recessed dark gravel/tar membrane, and directional rolled roofing seam bays.
        vec2 nsEdgeClear = vSkylineFootprint * 0.5 - abs(vSkylineCapMeters);
        float nsMinClear = min(nsEdgeClear.x, nsEdgeClear.y);
        float nsParapetBand = 1.0 - smoothstep(0.85, 1.15, nsMinClear);
        // Stagger membrane joints, darken the drain channel and catch moonlight
        // on the wet courses. Filter the seams before they shrink below a pixel.
        vec2 nsRoll = vSkylineCapMeters / vec2(2.2, 7.6);
        nsRoll.y += 0.5 * mod(floor(nsRoll.x), 2.0);
        vec2 nsJoint = abs(fract(nsRoll + 0.5) - 0.5) * vec2(2.2, 7.6);
        float nsWidth = max(0.08, max(fwidth(vSkylineCapMeters.x), fwidth(vSkylineCapMeters.y)));
        float nsSeam = (1.0 - smoothstep(0.0, nsWidth, min(nsJoint.x, nsJoint.y))) * min(1.0, 0.13 / nsWidth);
        float nsDamp = nsHash21(floor(nsRoll) + floor(vSkylineSeed * 31.0));
        float nsWell = smoothstep(0.9, 2.3, nsMinClear);
        vec3 nsCapMembrane = vec3(0.060, 0.084, 0.118) * (0.82 + 0.35 * nsDamp - 0.4 * nsSeam) * mix(0.36, 1.0, nsWell);
        vec3 nsRoofCapColor = mix(nsCapMembrane, vec3(0.044, 0.061, 0.085), nsParapetBand);
        nsArchAlbedo = mix(nsRoofCapColor, nsArchAlbedo, vSkylineWallMask);
        diffuseColor.rgb *= nsArchAlbedo * 2.4;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.72 - 0.32 * nsDamp * nsWell, mix(0.86, 0.15, nsGlassMask), vSkylineWallMask);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float nsSeedOffset = floor(vSkylineSeed * 97.0);
        float nsFloorOcc = nsHash21(vec2(nsCell.y + nsSeedOffset, 7.3));
        float nsSuiteOcc = nsHash21(vec2(floor(nsCell.x / 3.0) + nsSeedOffset, nsCell.y * 1.37));
        float nsBayOcc = nsHash21(vec2(nsCell.x + nsSeedOffset * 1.7, nsCell.y + 3.1));
        float nsLit = step(0.31, nsFloorOcc) * max(step(0.51, nsSuiteOcc), step(0.78, nsBayOcc));
        float nsInteriorShade = mix(0.55, 1.0, 1.0 - (nsLocal.y - nsSpandrelH) / max(0.2, 0.95 - nsSpandrelH));
        // Lowered shades and office partitions. Fade fine detail before it shimmers.
        float nsDetail = 1.0 - smoothstep(0.08, 0.26, max(nsFW.x, nsFW.y));
        float nsShade = smoothstep(0.0, 0.09, nsLocal.y - (0.98 - 0.51 * nsBayOcc));
        float nsDivider = 1.0 - smoothstep(0.01, 0.08, abs(nsLocal.x - 0.73));
        float nsBlinds = 1.0 - nsDetail * (0.52 * nsShade + 0.32 * nsDivider);
        float nsTemp = nsHash21(vec2(nsCell.x * 1.3 + nsSeedOffset, nsCell.y * 2.1 + 19.0));
        vec3 nsWarm = vec3(1.0, 0.79, 0.44);
        vec3 nsNeutral = vec3(0.84, 0.91, 1.0);
        vec3 nsCool = vec3(0.52, 0.78, 1.0);
        vec3 nsWindowHue = nsStyle > 0.5 && nsStyle < 1.5
          ? mix(nsWarm, nsNeutral, step(0.76, nsTemp))
          : (nsTemp < 0.52 ? nsWarm : (nsTemp < 0.82 ? nsNeutral : nsCool));
        float nsLum = (0.64 + 0.50 * nsBayOcc) * nsInteriorShade * nsBlinds;
        // Distinct cool reflections in unlit glazing under the roof cap.
        vec3 nsSky = mix(vec3(0.008, 0.018, 0.046), vec3(0.058, 0.035, 0.085), nsLocal.y);
        vec3 nsReflection = nsSky * (1.0 - nsLit) * (0.35 + 0.65 * nsSuiteOcc);
        totalEmissiveRadiance = (nsWindowHue * uSkylineCoolTint * nsLit * nsLum + nsReflection)
          * nsGlassMask * uSkylineEmissiveGain;`,
      );
  };
}

/**
 * Builds deterministic organic puddle maps (feathered irregular alpha, dark mirror-wet albedo,
 * and glossy-center/matte-rim roughness) so roof puddles read as real rain sheen instead of
 * sharp geometric ovals.
 *
 * @param {number} seed
 */
function buildPuddleTextures(seed) {
  const size = SURFACE_SIZE;
  const albedoCanvas = document.createElement("canvas");
  const alphaCanvas = document.createElement("canvas");
  const roughnessCanvas = document.createElement("canvas");
  for (const canvas of [albedoCanvas, alphaCanvas, roughnessCanvas]) {
    canvas.width = size;
    canvas.height = size;
  }
  const albedoCtx = albedoCanvas.getContext("2d");
  const alphaCtx = alphaCanvas.getContext("2d");
  const roughnessCtx = roughnessCanvas.getContext("2d");
  const albedo = albedoCtx.createImageData(size, size);
  const alpha = alphaCtx.createImageData(size, size);
  const roughness = roughnessCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    const ny = (y + 0.5) / size * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5) / size * 2 - 1;
      const dist = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const wobble = 0.14 * Math.sin(angle * 2 + 0.7)
        + 0.09 * Math.cos(angle * 3 - 1.1)
        + 0.055 * Math.sin(angle * 5 + 2.3)
        + 0.03 * Math.cos(angle * 7 - 0.4);
      const grain = hashNoise(Math.floor(x / 6), Math.floor(y / 6), seed ^ 0x517cc1b7);
      const fine = hashNoise(x, y, seed ^ 0x2f6e2b1);
      const edgeRadius = 0.76 + wobble + (grain - 0.5) * 0.08;

      const t = Math.max(0, Math.min(1, (edgeRadius - dist) / 0.22));
      const mask = t * t * (3 - 2 * t);
      const core = Math.max(0, Math.min(1, (edgeRadius - 0.12 - dist) / 0.24));
      const coreSmooth = core * core * (3 - 2 * core);

      // Subtle oil-sheen iridescence near the wet core, dark damp concrete at the outer ring.
      const sheen = Math.sin(nx * 5.2 + ny * 4.1 + grain * 2.4) * 0.5 + 0.5;
      const r = clampByte(11 + coreSmooth * (9 + sheen * 8) + fine * 3);
      const g = clampByte(17 + coreSmooth * (14 + (1 - sheen) * 9) + fine * 3);
      const b = clampByte(28 + coreSmooth * (22 + sheen * 11) + fine * 4);

      const pixel = (y * size + x) * 4;
      albedo.data[pixel] = r;
      albedo.data[pixel + 1] = g;
      albedo.data[pixel + 2] = b;
      albedo.data[pixel + 3] = 255;

      const alphaByte = clampByte(mask * 218);
      alpha.data[pixel] = alphaByte;
      alpha.data[pixel + 1] = alphaByte;
      alpha.data[pixel + 2] = alphaByte;
      alpha.data[pixel + 3] = 255;

      const roughByte = clampByte((0.46 - coreSmooth * 0.38 + fine * 0.04) * 255);
      roughness.data[pixel] = roughByte;
      roughness.data[pixel + 1] = roughByte;
      roughness.data[pixel + 2] = roughByte;
      roughness.data[pixel + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedo, 0, 0);
  alphaCtx.putImageData(alpha, 0, 0);
  roughnessCtx.putImageData(roughness, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const alphaMap = new THREE.CanvasTexture(alphaCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughnessCanvas);
  for (const texture of [map, alphaMap, roughnessMap]) {
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.anisotropy = 4;
  }
  return { map, alphaMap, roughnessMap };
}

/**
 * Creates only the Night Shift weathered main roof material and its 3 deck DataTextures
 * (albedo, roughness, normal) without building skyline, masonry, facade, or puddle bundles.
 * @param {boolean} [detailed]
 */
export function createNightShiftRoofMaterial(detailed = false) {
  const roofDeckSource = buildRoofDeckTextures(SURFACE_SEED ^ 0x524f4f46, detailed);
  const textures = Object.values(roofDeckSource);
  const material = createPhysicalMaterial({
    map: roofDeckSource.map,
    roughnessMap: roofDeckSource.roughnessMap,
    normalMap: roofDeckSource.normalMap,
    color: 0xa8b6cd,
    metalness: 0.11,
    roughness: 0.84,
    normalScale: detailed ? new THREE.Vector2(0.44, 0.44) : new THREE.Vector2(0.30, 0.30),
  });
  return {
    material,
    textures,
    dispose() {
      material.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}

/**
 * Creates the full Night Shift surface palette. All hero materials are matte, worn, and
 * blue-charcoal; painted metal accents stay restrained so AC route colors remain dominant.
 * @param {boolean} [webgl]
 * @param {boolean} [detailed]
 */
export function createNightShiftMaterialBundle(webgl = false, detailed = false) {
  const roofSource = buildSurfaceTextures("roof", SURFACE_SEED);
  const roofPack = createNightShiftRoofMaterial(detailed);
  const facadeSource = buildSurfaceTextures("facade", SURFACE_SEED ^ 0x3c6ef372);
  const metalSource = buildSurfaceTextures("metal", SURFACE_SEED ^ 0xbb67ae85);
  const puddleMaps = buildPuddleTextures(SURFACE_SEED ^ 0x9e3779b9);
  // * NIGHT-SHIFT-PLINTH-1: the `masonry` palette branch existed and was never instantiated, which
  // * is exactly the surface the plinth and the ramp side walls needed — they shipped flat
  // * 0x1d293b next to neighbours with full map+roughness+normal triplets.
  const masonrySource = buildSurfaceTextures("masonry", SURFACE_SEED ^ 0x5a17c0de);
  // * Course pitch parity. `buildSurfaceTextures("roof")` draws 8 membrane courses per tile, so a
  // * 1.5 m course needs a 12 m tile. The stage deck is 12 m (HIGH_ROOF_SIZE) → repeat 1; the
  // * 7.0 x 5.0 m spawn deck is the same 12 m tile scaled down.
  const highRoofMaps = cloneSurface(roofSource, 1, 1);
  const deckMaps = cloneSurface(roofSource, 7 / 12, 5 / 12);
  // * One 6 m masonry tile: the 12 x 2.8 m plinth face takes (2, 0.47), which is square in metres.
  const utilityMaps = cloneSurface(masonrySource, 2, 0.47);
  // * NIGHT-SHIFT-SLAB-EDGE-1: the roof slab is 72 m square and 0.6 m thick, and every one of its
  // * faces used to sample the whole plan-view deck bake — 141 mm per texel across against 1.17 mm
  // * up, a 120:1 smear of 1.5 m courses into the fascia a player looks along from the lip. The
  // * sides get the tiled roof surface at a 5 m tile instead.
  const fasciaMaps = cloneSurface(roofSource, 72 / 5, 0.6 / 5);
  const mastMaps = cloneSurface(metalSource, 3, 10);
  const antennaMaps = cloneSurface(metalSource, 2, 3);
  const allTextures = [
    ...Object.values(roofSource), ...roofPack.textures,
    ...Object.values(facadeSource), ...Object.values(metalSource),
    ...Object.values(puddleMaps),
    ...Object.values(highRoofMaps), ...Object.values(deckMaps),
    ...Object.values(mastMaps), ...Object.values(antennaMaps),
    ...Object.values(masonrySource), ...Object.values(utilityMaps), ...Object.values(fasciaMaps),
  ];

  const webGpuTsl = webgl ? null : getWebGpuTsl();
  // All occupied buildings share glass, blinds and rain wear. Keep a deeper
  // sign band and quieter interior lights immediately below the playable roof.
  const facade = (role, emissiveGain, coolTint) => {
    const extended = role === "extended";
    const normalStrength = extended ? 0.12 : 0.16;
    const raw = createPhysicalMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1,
      metalness: extended ? 0.18 : 0.28,
      roughness: extended ? 0.9 : 0.85,
      normalMap: facadeSource.normalMap,
      normalScale: new THREE.Vector2(normalStrength, normalStrength),
    });
    const config = { cacheKey: `night-shift-skyline-arch-${role}-v4`, emissiveGain, coolTint, arena: role === "arena" };
    if (webGpuTsl?.createNightShiftSkylineTsl) {
      const nodeMaterial = webGpuTsl.createNightShiftSkylineTsl(raw, config);
      raw.dispose();
      return nodeMaterial;
    }
    applySkylineFacadeShader(raw, config);
    return raw;
  };
  const skylineTrim = createPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.26,
    roughness: 0.82,
    roughnessMap: antennaMaps.roughnessMap,
    normalMap: antennaMaps.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
  });

  const materials = {
    roof: roofPack.material,
    highRoof: createPhysicalMaterial({ ...highRoofMaps, color: 0xc2d2ea, metalness: 0.12, roughness: 0.84, normalScale: new THREE.Vector2(0.32, 0.32) }),
    // * Cool-tinted so the brick generator reads as painted blockwork in the arena's palette
    // * rather than introducing the generator's warm base tone.
    utility: createPhysicalMaterial({
      ...utilityMaps,
      color: 0x93a2b8,
      metalness: 0.34,
      roughness: 0.78,
      normalScale: new THREE.Vector2(0.24, 0.24),
    }),
    // * Tiled roof surface for the slab's sides and underside (see fasciaMaps).
    fascia: createPhysicalMaterial({
      ...fasciaMaps,
      color: 0x8c99ad,
      metalness: 0.11,
      roughness: 0.86,
      normalScale: new THREE.Vector2(0.3, 0.3),
    }),
    spawnPlatform: createPhysicalMaterial({ ...deckMaps, color: 0xb6c8e0, metalness: 0.14, roughness: 0.80, normalScale: new THREE.Vector2(0.3, 0.3) }),
    tower: facade("arena", 0.68, [0.96, 0.98, 1.0]),
    brace: new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true, toneMapped: false }),
    skylineCore: facade("core", 0.9, [1.0, 0.98, 0.95]),
    skylineExtended: facade("extended", 0.56, [0.82, 0.88, 1.0]),
    skylineTrim,
    mastMetal: createPhysicalMaterial({ ...mastMaps, color: 0xb7cad0, metalness: 0.62, roughness: 0.72, normalScale: new THREE.Vector2(0.26, 0.26) }),
    antennaPaint: createPhysicalMaterial({ ...antennaMaps, color: 0xb4c3cf, metalness: 0.26, roughness: 0.78, normalScale: new THREE.Vector2(0.22, 0.22) }),
    roofDressing: createPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.14,
      roughness: 0.84,
      roughnessMap: roofSource.roughnessMap,
      normalMap: roofSource.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
    roofWet: createPhysicalMaterial({
      ...puddleMaps,
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      metalness: 0.56,
      roughness: 0.16,
      clearcoat: 0.88,
      clearcoatRoughness: 0.08,
    }),
  };

  return {
    materials,
    textures: allTextures,
    disposeTextures() {
      allTextures.forEach((texture) => texture.dispose());
    },
  };
}
