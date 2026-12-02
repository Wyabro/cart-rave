// nightShiftMaterials.js — authored procedural surface identity for Night Shift.

import * as THREE from "three";
import { createPhysicalMaterial } from "../scene.js";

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
  const coarse = hashNoise(Math.floor(x / 13), Math.floor(y / 13), seed ^ 0x91e10da5);
  const broad = hashNoise(Math.floor(x / 41), Math.floor(y / 41), seed ^ 0x6a09e667);
  const seam = kind === "roof"
    ? (x % 64 < 2 || y % 64 < 2 ? 1 : 0)
    : kind === "facade"
      ? (x % 48 < 2 || y % 72 < 2 ? 1 : 0)
      : 0;
  const streak = kind === "facade" || kind === "metal"
    ? Math.max(0, 1 - Math.abs((x % (kind === "metal" ? 23 : 31)) - (kind === "metal" ? 11.5 : 15.5)) / 4)
      * (0.25 + 0.75 * coarse)
    : 0;
  const damp = Math.max(0, broad * 0.92 + coarse * 0.32 - 0.68);
  const aggregate = fine * 0.55 + coarse * 0.3 + broad * 0.15;
  const height = aggregate * (kind === "metal" ? 0.12 : 0.2)
    - seam * 0.62 - damp * 0.12 - streak * (kind === "metal" ? 0.1 : 0.18);
  const roughness = Math.max(0.34, Math.min(0.98,
    (kind === "metal" ? 0.58 : 0.78)
      + aggregate * 0.16 + seam * 0.12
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
 * Creates the full Night Shift surface palette. All hero materials are matte, worn, and
 * blue-charcoal; painted metal accents stay restrained so AC route colors remain dominant.
 */
export function createNightShiftMaterialBundle() {
  const roofSource = buildSurfaceTextures("roof", SURFACE_SEED);
  const facadeSource = buildSurfaceTextures("facade", SURFACE_SEED ^ 0x3c6ef372);
  const metalSource = buildSurfaceTextures("metal", SURFACE_SEED ^ 0xbb67ae85);
  const puddleMaps = buildPuddleTextures(SURFACE_SEED ^ 0x9e3779b9);
  const roofMaps = cloneSurface(roofSource, 7, 7);
  const highRoofMaps = cloneSurface(roofSource, 1.5, 1.5);
  const deckMaps = cloneSurface(roofSource, 1, 0.75);
  const facadeMaps = cloneSurface(facadeSource, 5, 12);
  const masonrySource = buildSurfaceTextures("masonry", SURFACE_SEED ^ 0x719d);
  const masonryMaps = cloneSurface(masonrySource, 2, 7);
  const mastMaps = cloneSurface(metalSource, 3, 10);
  const antennaMaps = cloneSurface(metalSource, 2, 3);
  const allTextures = [
    ...Object.values(roofSource), ...Object.values(facadeSource), ...Object.values(metalSource),
    ...Object.values(puddleMaps),
    ...Object.values(roofMaps), ...Object.values(highRoofMaps),
    ...Object.values(masonrySource), ...Object.values(masonryMaps),
    ...Object.values(deckMaps), ...Object.values(facadeMaps),
    ...Object.values(mastMaps), ...Object.values(antennaMaps),
  ];

  const materials = {
    roof: createPhysicalMaterial({ ...roofMaps, color: 0xdbe9ff, metalness: 0.13, roughness: 0.78, normalScale: new THREE.Vector2(0.48, 0.48) }),
    highRoof: createPhysicalMaterial({ ...highRoofMaps, color: 0xe5edff, metalness: 0.1, roughness: 1, normalScale: new THREE.Vector2(0.32, 0.32) }),
    utility: createPhysicalMaterial({
      color: 0x1d293b,
      metalness: 0.34,
      roughness: 0.78,
      roughnessMap: antennaMaps.roughnessMap,
      normalMap: antennaMaps.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
    }),
    spawnPlatform: createPhysicalMaterial({ ...deckMaps, color: 0xcce9ff, metalness: 0.2, roughness: 1, normalScale: new THREE.Vector2(0.3, 0.3) }),
    spawnSupport: createPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.23,
      roughness: 0.9,
      roughnessMap: antennaMaps.roughnessMap,
      normalMap: antennaMaps.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
    }),
    tower: createPhysicalMaterial({ ...facadeMaps, color: 0xc7d7ff, metalness: 0.16, roughness: 1, normalScale: new THREE.Vector2(0.42, 0.42) }),
    brace: new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true, toneMapped: false }),
    skylineCore: createPhysicalMaterial({ ...masonryMaps, color: 0xffffff, metalness: 0.08, roughness: 0.9 }),
    skylineExtended: createPhysicalMaterial({ ...masonryMaps, color: 0xffffff, metalness: 0.04, roughness: 0.94 }),
    mastMetal: createPhysicalMaterial({ ...mastMaps, color: 0xb7cad0, metalness: 0.62, roughness: 0.72, normalScale: new THREE.Vector2(0.26, 0.26) }),
    antennaPaint: createPhysicalMaterial({ ...antennaMaps, color: 0xb4c3cf, metalness: 0.26, roughness: 0.78, normalScale: new THREE.Vector2(0.22, 0.22) }),
    beacon: createPhysicalMaterial({ color: 0xff365c, emissive: 0xff365c, emissiveIntensity: 1.6, metalness: 0.02, roughness: 0.28 }),
    roofDressing: createPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.14,
      roughness: 0.84,
      roughnessMap: roofSource.roughnessMap,
      normalMap: roofSource.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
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
