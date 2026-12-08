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
  const lit = isGlass && floorRoll > 0.38 && (clusterRoll > 0.62 || bayRoll > 0.84);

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
 * @param {{ cacheKey: string, emissiveGain: number, coolTint: [number, number, number] }} config
 */
function applySkylineFacadeShader(material, { cacheKey, emissiveGain, coolTint }) {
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
        vSkylineWallMask = 1.0 - smoothstep(0.35, 0.65, abs(objectNormal.y));
        vSkylineSeed = fract(sin(dot(floor(nsOrigin * 0.5 + 0.25), vec2(127.1, 311.7))) * 43758.5453);
        vSkylineRoofDist = (0.5 - position.y) * nsScale.y;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uSkylineEmissiveGain;
        uniform vec3 uSkylineCoolTint;
        varying vec2 vSkylineMeters;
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
        // Dark rooftop tar membrane on horizontal caps.
        nsArchAlbedo = mix(vec3(0.055, 0.072, 0.105), nsArchAlbedo, vSkylineWallMask);
        diffuseColor.rgb *= nsArchAlbedo * 2.4;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.86, 0.15, nsGlassMask);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float nsSeedOffset = floor(vSkylineSeed * 97.0);
        float nsFloorOcc = nsHash21(vec2(nsCell.y + nsSeedOffset, 7.3));
        float nsSuiteOcc = nsHash21(vec2(floor(nsCell.x / 3.0) + nsSeedOffset, nsCell.y * 1.37));
        float nsBayOcc = nsHash21(vec2(nsCell.x + nsSeedOffset * 1.7, nsCell.y + 3.1));
        float nsLit = step(0.38, nsFloorOcc) * max(step(0.62, nsSuiteOcc), step(0.84, nsBayOcc));
        float nsInteriorShade = mix(0.55, 1.0, 1.0 - (nsLocal.y - nsSpandrelH) / max(0.2, 0.95 - nsSpandrelH));
        float nsBlinds = (nsLocal.x > 0.62 && nsBayOcc > 0.58) ? 0.55 : 1.0;
        float nsTemp = nsHash21(vec2(nsCell.x * 1.3 + nsSeedOffset, nsCell.y * 2.1 + 19.0));
        vec3 nsWarm = vec3(1.0, 0.79, 0.44);
        vec3 nsNeutral = vec3(0.84, 0.91, 1.0);
        vec3 nsCool = vec3(0.52, 0.78, 1.0);
        vec3 nsWindowHue = nsStyle > 0.5 && nsStyle < 1.5
          ? mix(nsWarm, nsNeutral, step(0.76, nsTemp))
          : (nsTemp < 0.52 ? nsWarm : (nsTemp < 0.82 ? nsNeutral : nsCool));
        float nsLum = (0.58 + 0.42 * nsBayOcc) * nsInteriorShade * nsBlinds;
        totalEmissiveRadiance = nsWindowHue * uSkylineCoolTint * nsLit * nsGlassMask * nsLum * uSkylineEmissiveGain;`,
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
  const mastMaps = cloneSurface(metalSource, 3, 10);
  const antennaMaps = cloneSurface(metalSource, 2, 3);
  const allTextures = [
    ...Object.values(roofSource), ...Object.values(facadeSource), ...Object.values(metalSource),
    ...Object.values(puddleMaps),
    ...Object.values(roofMaps), ...Object.values(highRoofMaps),
    ...Object.values(deckMaps), ...Object.values(facadeMaps),
    ...Object.values(mastMaps), ...Object.values(antennaMaps),
  ];

  const skylineCore = createPhysicalMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1,
    metalness: 0.28,
    roughness: 0.85,
    normalMap: facadeSource.normalMap,
    normalScale: new THREE.Vector2(0.16, 0.16),
  });
  applySkylineFacadeShader(skylineCore, {
    cacheKey: "night-shift-skyline-arch-core-v2",
    emissiveGain: 0.9,
    coolTint: [1.0, 0.98, 0.95],
  });
  const skylineExtended = createPhysicalMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1,
    metalness: 0.18,
    roughness: 0.9,
    normalMap: facadeSource.normalMap,
    normalScale: new THREE.Vector2(0.12, 0.12),
  });
  applySkylineFacadeShader(skylineExtended, {
    cacheKey: "night-shift-skyline-arch-extended-v2",
    emissiveGain: 0.52,
    coolTint: [0.82, 0.88, 1.0],
  });
  const skylineTrim = createPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.26,
    roughness: 0.82,
    roughnessMap: antennaMaps.roughnessMap,
    normalMap: antennaMaps.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
  });

  const materials = {
    roof: createPhysicalMaterial({ ...roofMaps, color: 0xdbe9ff, metalness: 0.2, roughness: 0.58, normalScale: new THREE.Vector2(0.48, 0.48) }),
    highRoof: createPhysicalMaterial({ ...highRoofMaps, color: 0xe5edff, metalness: 0.1, roughness: 1, normalScale: new THREE.Vector2(0.32, 0.32) }),
    utility: createPhysicalMaterial({
      color: 0x1d293b,
      metalness: 0.34,
      roughness: 0.78,
      roughnessMap: antennaMaps.roughnessMap,
      normalMap: antennaMaps.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
    }),
    spawnPlatform: createPhysicalMaterial({ ...deckMaps, color: 0xcce9ff, metalness: 0.24, roughness: 0.72, normalScale: new THREE.Vector2(0.3, 0.3) }),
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
    skylineCore,
    skylineExtended,
    skylineTrim,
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
