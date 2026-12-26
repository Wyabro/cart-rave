// waterDeathFx.js — splash + underwater-detonation VFX (plus procedural splash/boom
// audio via sfxSynth) for arenas with a water plane (Sundial Station).
// Client-local, no physics, no network traffic.
//
// The ocean plane is OPAQUE, so nothing can literally render below it — every
// "underwater" read is faked just above the surface, which is also how a detonation
// under water looks from above: a bloom of light through the surface, a foam boil,
// and bubbles. Three pieces:
//
//   1. Entry splash — when a falling cart crosses the waterline: multi-ring soft
//      foam, a mist sheet, crown droplets, spray sprites, and ballistic secondary
//      mist. Detected per frame from cart mesh positions (works for local, host,
//      and net-interpolated remote carts).
//   2. Depth burst — called by cartShatter when a cart explodes below the waterline:
//      hot neon bloom through the surface, dual shock rings, geyser spray column,
//      delayed foam boil sprites, and rising bubble churn. cartShatter also clamps
//      its own core/ring explosion to the surface so the two read as one event.
//
// Lifecycle mirrors cartShatter: shared geometries/textures live at module level;
// per-effect materials/geometries are created on spawn and disposed when the effect
// ends. The level registers the environment in its init and clears it in dispose(),
// which also tears down any effects still running.

import * as THREE from "three";
import { getWebGpuTsl } from "../scene.js";
import { CONFIG } from "../config.js";
import { playWaterSplash, playWaterDeathBoom } from "../sfxSynth.js";
import * as AudioManager from "../audioManager.js";
import { isLowQualityMode } from "../utils.js";
import { getQualityTier } from "../utils/qualityMode.js";
import { settingsStore } from "../stores/settingsStore.js";

/**
 * Returns true when impact flashes are enabled in accessibility settings.
 * @returns {boolean}
 */
function areImpactFlashesEnabled() {
  return settingsStore.getState().impactFlashesEnabled !== false;
}

/**
 * Returns true when reduced motion / steady camera comfort mode is active.
 * @returns {boolean}
 */
function isReducedMotionActive() {
  return Boolean(
    settingsStore.getState().steadyCamera
      || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
  );
}

/** Sundial Station golden-hour breeze direction (matches redRockSundialTsl.js). */
const SUNDIAL_WIND_X = 0.94;
const SUNDIAL_WIND_Z = -0.48;

/**
 * Ambient ocean caustic strength by quality tier (0 = off on low).
 * @returns {number}
 */
function resolveAmbientCausticStrength() {
  const tier = getQualityTier();
  if (tier === "low") return 0;
  if (tier === "medium") return 0.45;
  return 0.85;
}

const MAX_ACTIVE_EFFECTS = 16; // hard cap — splash + overlays + burst layers can stack
const TELEPORT_JUMP_M = 8; // per-frame Y jump larger than this is a respawn, not a fall

// ---------------------------------------------------------------------------
// Deterministic PRNG + shared procedural textures + geometries (never disposed)
// ---------------------------------------------------------------------------

/**
 * Mulberry32 PRNG so frothy sea-foam & mist textures stay repeatable.
 * @param {number} seed
 * @returns {() => number}
 */
function createSeededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Soft radial disc texture.
 * @param {number} size
 * @param {{ inner?: string, mid?: string, outer?: string }} stops
 * @returns {THREE.Texture} CanvasTexture, or 1×1 DataTexture if 2d context is unavailable
 */
function makeSoftDiscTexture(size, stops) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const data = new Uint8Array([255, 255, 255, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }
  const c = size * 0.5;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, stops.inner ?? "rgba(255,255,255,1)");
  g.addColorStop(0.4, stops.mid ?? "rgba(255,255,255,0.45)");
  g.addColorStop(0.75, stops.outer ?? "rgba(255,255,255,0.06)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Frothy scalloped sea-foam ring with lacy bubble clusters.
 * @param {number} size
 * @returns {THREE.Texture} CanvasTexture, or 1×1 DataTexture if 2d context is unavailable
 */
function makeSoftRingTexture(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const data = new Uint8Array([255, 255, 255, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }
  const rand = createSeededRandom(0x50a11a);
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(c, c, c * 0.36, c, c, c * 0.96);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.26, "rgba(255,255,255,0.18)");
  g.addColorStop(0.5, "rgba(255,255,255,0.92)");
  g.addColorStop(0.76, "rgba(255,255,255,0.38)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // * Scalloped sea-foam puffs along the ring crest so the wave breaks organically.
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const r = c * (0.58 + (rand() - 0.5) * 0.18);
    const pr = c * (0.08 + rand() * 0.1);
    const px = c + Math.cos(a) * r;
    const py = c + Math.sin(a) * r;
    const pg = ctx.createRadialGradient(px, py, 0, px, py, pr);
    pg.addColorStop(0, `rgba(255,255,255,${0.42 + rand() * 0.3})`);
    pg.addColorStop(0.6, "rgba(255,255,255,0.18)");
    pg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // * Soft center knock-out so the ring reads as lacy foam edge, not a filled disc.
  const hole = ctx.createRadialGradient(c, c, 0, c, c, c * 0.44);
  hole.addColorStop(0, "rgba(0,0,0,1)");
  hole.addColorStop(0.78, "rgba(0,0,0,1)");
  hole.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = hole;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";

  // * Fine aerated bubble flecks on the foam body.
  ctx.globalCompositeOperation = "source-atop";
  for (let i = 0; i < 72; i += 1) {
    const a = rand() * Math.PI * 2;
    const r = c * (0.48 + rand() * 0.42);
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    ctx.fillStyle = `rgba(255,255,255,${0.2 + rand() * 0.45})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.7 + rand() * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Multi-lobe turbulent froth & sunlit sea-mist puff texture (replaces flat radial discs).
 * @param {number} size
 * @param {number} seed
 * @param {number} density 0.5..1.2 lobe opacity multiplier
 * @returns {THREE.Texture}
 */
function makeFrothyMistTexture(size, seed, density = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }
  const rand = createSeededRandom(seed);
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const lobes = 15;
  for (let i = 0; i < lobes; i += 1) {
    const ring = i < 4 ? 0.12 : 0.28;
    const ang = (i / lobes) * Math.PI * 2 + (rand() - 0.5) * 0.55;
    const dist = c * (ring + rand() * 0.22);
    const lx = c + Math.cos(ang) * dist;
    const ly = c + Math.sin(ang) * dist;
    const r = c * (0.22 + rand() * 0.2);
    // * Subtle sunlit top highlight vs cooler underside for volumetric cloud read.
    const lift = Math.round(215 + ((c - ly) / c) * 28 + (rand() - 0.5) * 20);
    const ch = Math.max(175, Math.min(255, lift));
    const a = (i < 4 ? 0.34 : 0.24) * density;
    const g = ctx.createRadialGradient(lx, ly, r * 0.08, lx, ly, r);
    g.addColorStop(0, `rgba(${ch},${ch},${ch},${a})`);
    g.addColorStop(0.55, `rgba(${ch},${ch},${ch},${a * 0.5})`);
    g.addColorStop(1, `rgba(${ch},${ch},${ch},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // * Crisp foam speckles along upper rim.
  for (let i = 0; i < 24; i += 1) {
    const ang = rand() * Math.PI * 2;
    const dist = c * (0.18 + rand() * 0.45);
    const sx = c + Math.cos(ang) * dist;
    const sy = c + Math.sin(ang) * dist;
    ctx.fillStyle = `rgba(255,255,255,${(0.14 + rand() * 0.24) * density})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.0 + rand() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalCompositeOperation = "destination-in";
  const mask = ctx.createRadialGradient(c, c, c * 0.32, c, c, c * 0.96);
  mask.addColorStop(0, "rgba(255,255,255,1)");
  mask.addColorStop(0.74, "rgba(255,255,255,0.72)");
  mask.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Streaked aerated water-plume froth texture for spray wisps.
 * @returns {THREE.Texture} CanvasTexture, or 1×1 DataTexture if 2d context is unavailable
 */
function makeSprayStreakTexture() {
  const w = 64;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const data = new Uint8Array([255, 255, 255, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }
  const rand = createSeededRandom(0x597a71);
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5;
  // * Layered upward aerated ribbons instead of one smooth column.
  for (let i = 0; i < 11; i += 1) {
    const rx = cx + (rand() - 0.5) * w * 0.44;
    const ry = h * (0.28 + rand() * 0.56);
    const rw = w * (0.12 + rand() * 0.14);
    const rh = h * (0.26 + rand() * 0.24);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(1, rh / rw);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rw);
    const a = 0.26 + rand() * 0.24;
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.42})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rw, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // * Soft top/bottom fade mask so plume feet melt into waterline & tips break cleanly.
  ctx.globalCompositeOperation = "destination-in";
  const vMask = ctx.createLinearGradient(0, 0, 0, h);
  vMask.addColorStop(0, "rgba(255,255,255,0)");
  vMask.addColorStop(0.2, "rgba(255,255,255,0.85)");
  vMask.addColorStop(0.75, "rgba(255,255,255,1)");
  vMask.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = vMask;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// * Lazy textures — module-level canvas work breaks Node test imports
// * (no document / getContext("2d") === null). Built on first splash/burst or warmup.
/** @type {{
 *   foamRing: THREE.Texture,
 *   mist: THREE.Texture,
 *   bloom: THREE.Texture,
 *   spray: THREE.Texture,
 *   bubble: THREE.Texture,
 *   foamSheet: THREE.Texture,
 * } | null} */
let _tex = null;

/**
 * @returns {{
 *   foamRing: THREE.Texture,
 *   mist: THREE.Texture,
 *   bloom: THREE.Texture,
 *   spray: THREE.Texture,
 *   bubble: THREE.Texture,
 *   foamSheet: THREE.Texture,
 * }}
 */
function getWaterTextures() {
  if (_tex) return _tex;
  if (typeof document === "undefined") {
    const data = new Uint8Array([255, 255, 255, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1);
    fallback.needsUpdate = true;
    _tex = {
      foamRing: fallback,
      mist: fallback,
      bloom: fallback,
      spray: fallback,
      bubble: fallback,
      foamSheet: fallback,
    };
    return _tex;
  }
  _tex = {
    foamRing: makeSoftRingTexture(128),
    mist: makeFrothyMistTexture(128, 0x4157a, 0.92),
    bloom: makeSoftDiscTexture(64, {
      inner: "rgba(255,255,255,1)",
      mid: "rgba(255,255,255,0.5)",
      outer: "rgba(255,255,255,0.04)",
    }),
    spray: makeSprayStreakTexture(),
    bubble: makeSoftDiscTexture(32, {
      inner: "rgba(255,255,255,0.95)",
      mid: "rgba(255,255,255,0.35)",
      outer: "rgba(255,255,255,0)",
    }),
    foamSheet: makeFrothyMistTexture(128, 0xf0a35, 1.1),
  };
  return _tex;
}

/**
 * Sculpted hollow flared water-splash crown (LatheGeometry, open center void + open top/bottom, base at y=0).
 * Wide inner base radius (0.82 m) keeps the fall-camera sightline open so cart breakup reads clearly.
 * @returns {THREE.LatheGeometry}
 */
function buildSplashCrownGeometry() {
  const pts = [
    new THREE.Vector2(0.82, 0.0),
    new THREE.Vector2(0.92, 0.22),
    new THREE.Vector2(1.08, 0.48),
    new THREE.Vector2(1.28, 0.76),
    new THREE.Vector2(1.5, 1.02),
    new THREE.Vector2(1.66, 1.15),
  ];
  return new THREE.LatheGeometry(pts, 28);
}

/**
 * Sculpted aerated geyser column (curved fountain LatheGeometry with base seated at y=0,
 * wide churning foot narrowing through the waist and flaring into a breaking crest).
 * @returns {THREE.LatheGeometry}
 */
function buildGeyserColumnGeometry() {
  const pts = [
    new THREE.Vector2(0.86, 0.0),
    new THREE.Vector2(0.64, 0.28),
    new THREE.Vector2(0.46, 0.68),
    new THREE.Vector2(0.42, 1.12),
    new THREE.Vector2(0.54, 1.54),
    new THREE.Vector2(0.76, 1.9),
  ];
  return new THREE.LatheGeometry(pts, 32);
}

/**
 * Sleek 4-sided water droplet teardrop aligned along +Y (unit length 1.0)
 * for velocity-aligned instanced spray arcs.
 * @returns {THREE.BufferGeometry}
 */
function buildWaterStreakGeometry() {
  const geo = new THREE.BufferGeometry();
  const w = 0.046;
  const midY = 0.2;
  const verts = new Float32Array([
    0, 0.5, 0, -w, midY, 0, 0, midY, w,
    0, 0.5, 0, 0, midY, w, w, midY, 0,
    0, 0.5, 0, w, midY, 0, 0, midY, -w,
    0, 0.5, 0, 0, midY, -w, -w, midY, 0,
    0, -0.5, 0, 0, midY, w, -w, midY, 0,
    0, -0.5, 0, w, midY, 0, 0, midY, w,
    0, -0.5, 0, 0, midY, -w, w, midY, 0,
    0, -0.5, 0, -w, midY, 0, 0, midY, -w,
  ]);
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

const _planeGeo = new THREE.PlaneGeometry(1, 1);
const _splashCrownGeo = buildSplashCrownGeometry();
const _geyserColumnGeo = buildGeyserColumnGeometry();
const _waterStreakGeo = buildWaterStreakGeometry();

// * Shared scratch math objects for zero-alloc per-frame instanced water-arc updates.
const _arcPos = new THREE.Vector3();
const _arcScale = new THREE.Vector3();
const _arcQuat = new THREE.Quaternion();
const _arcDir = new THREE.Vector3();
const _arcMat = new THREE.Matrix4();
const _arcCol = new THREE.Color();
const _upAxis = new THREE.Vector3(0, 1, 0);

const _tmpColor = new THREE.Color();
const _warmGlow = new THREE.Color(0xff9040); // sunset-water tint mixed into neon blooms
const _sunsetRim = new THREE.Color(0xffcca0);
const _foamWhite = new THREE.Color(0xfff6ec);
const _deepFoam = new THREE.Color(0xd8ecf5);
const _sunlitSpray = new THREE.Color(0xfff0db);
const _shadowSpray = new THREE.Color(0x6e8aa6);

const WATER_PLUME_VERTEX_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform float uSeed;
  uniform float uMode;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vCrest;

  void main() {
    vUv = uv;
    float ang = uv.x * 6.2831853;
    float h = uv.y;
    // * Scalloped crown lobes + rising wave ripples along the water sheet.
    float lobes = sin(ang * mix(7.0, 5.0, uMode) + uSeed)
      + 0.55 * cos(ang * 13.0 - uSeed * 1.4 - uProgress * 4.5);
    float flare = h * h * (0.14 + uProgress * mix(0.28, 0.16, uMode)) * (0.65 + 0.35 * lobes);
    float ripple = sin(h * 11.0 - uProgress * 10.5 + ang * 3.0 + uSeed) * 0.055 * h;
    vCrest = lobes * 0.5 + 0.5;

    vec3 radial = vec3(position.x, 0.0, position.z);
    vec3 rDir = length(radial) > 1e-4 ? normalize(radial) : vec3(1.0, 0.0, 0.0);
    vec3 displaced = position + rDir * (flare + ripple);
    displaced.y += lobes * 0.07 * h * (1.0 - uMode * 0.3);

    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATER_PLUME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform float uSeed;
  uniform float uMode;
  uniform float uOpacity;
  uniform vec3 uBaseColor;
  uniform vec3 uRimColor;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vCrest;

  float waterFroth(vec2 p) {
    float a = sin(p.x * 1.1 + sin(p.y * 0.9)) * cos(p.y * 1.3 - cos(p.x * 0.8));
    float b = sin(p.x * 2.3 - p.y * 1.7 + 1.4) * 0.55;
    float c = cos(p.x * 3.9 + p.y * 2.9 - 0.8) * 0.3;
    return clamp((a + b + c) * 0.34 + 0.52, 0.0, 1.0);
  }

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);
    float ndotv = abs(dot(N, V));
    float fresnel = pow(max(1.0 - ndotv, 1e-5), 1.9);

    // * Upward-scrolling aerated water streaks with high-contrast vertical foam ribbons.
    vec2 flowUv = vec2(vUv.x * mix(10.0, 11.0, uMode) + uSeed * 0.3, vUv.y * 5.2 - uProgress * 6.8);
    float froth = waterFroth(flowUv);
    float fine = waterFroth(flowUv * 2.1 + vec2(2.1, -uProgress * 3.6));
    float ribbons = 0.55 + 0.45 * sin(vUv.x * 6.2831853 * mix(8.0, 10.0, uMode) + froth * 3.2 + uSeed);
    float body = clamp(smoothstep(0.14, 0.92, froth * 0.58 + fine * 0.38 + ribbons * 0.22 + vCrest * 0.12), 0.0, 1.0);

    // * Lacy breaking top edge + soft waterline base blend (zero hard cylinder rim).
    float topCutoff = mix(0.62, 0.55, uMode) + body * 0.38 - uProgress * 0.42;
    float topMask = 1.0 - smoothstep(topCutoff - 0.14, topCutoff + 0.08, vUv.y);
    float baseMask = smoothstep(0.0, 0.14, vUv.y);
    float erode = smoothstep(uProgress * 0.65 - 0.12, uProgress * 0.65 + 0.28, body);
    float mask = topMask * baseMask * erode;
    if (mask < 0.01) discard;

    // * Aerated white-foam crests + golden-sunset / neon Fresnel rim glint.
    float foamCap = smoothstep(0.45, 0.92, vUv.y) * 0.45 + smoothstep(0.55, 0.88, body) * 0.55;
    vec3 col = mix(uBaseColor, vec3(1.0, 0.98, 0.95), clamp(foamCap * 0.72, 0.0, 0.85));
    col = mix(col, uRimColor * 1.35, clamp(fresnel * 0.78 + uMode * 0.18, 0.0, 0.92));
    col = min(col * (0.95 + fresnel * 0.55), vec3(2.2));

    float alpha = clamp(mask * uOpacity * (0.55 + fresnel * 0.55 + foamCap * 0.25), 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Shared water-plume / splash-crown ShaderMaterial (uMode 0 = flared entry crown,
 * 1 = tall aerated underwater detonation geyser). Single GL program covers both.
 *
 * @param {THREE.Color} baseColor
 * @param {THREE.Color} rimColor
 * @param {number} seed
 * @param {number} mode 0 = entry splash crown, 1 = geyser column
 * @returns {THREE.ShaderMaterial}
 */
function makeWaterPlumeMaterial(baseColor, rimColor, seed, mode) {
  const tsl = getWebGpuTsl();
  if (tsl?.createWaterPlumeTsl) {
    return tsl.createWaterPlumeTsl(baseColor, rimColor, seed, mode);
  }
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uProgress: { value: 0 },
      uSeed: { value: seed },
      uMode: { value: mode },
      uOpacity: { value: 0 },
      uBaseColor: { value: baseColor.clone() },
      uRimColor: { value: rimColor.clone() },
    },
    vertexShader: WATER_PLUME_VERTEX_SHADER,
    fragmentShader: WATER_PLUME_FRAGMENT_SHADER,
  });
}

// ---------------------------------------------------------------------------
// Water-plane impact ripple distortion (shader injection on ocean material)
// ---------------------------------------------------------------------------

const MAX_WATER_RIPPLES = 4;

/**
 * Active surface-ripple slots driving the ocean material's normal crests.
 * @type {{ x: number, z: number, startMs: number, strength: number, durationMs: number }[]}
 */
const rippleSlots = Array.from({ length: MAX_WATER_RIPPLES }, () => ({
  x: 0,
  z: 0,
  startMs: -1e9,
  strength: 0,
  durationMs: 1,
}));

/** Shared Vector4 array bound into the water material (xy=origin, z=startSec, w=strength). */
const rippleDataVecs = [
  new THREE.Vector4(0, 0, -1000, 0),
  new THREE.Vector4(0, 0, -1000, 0),
  new THREE.Vector4(0, 0, -1000, 0),
  new THREE.Vector4(0, 0, -1000, 0),
];

/**
 * @type {{
 *   uRippleData: { value: THREE.Vector4[] },
 *   uRippleTime: { value: number },
 *   uAmbientCaustic: { value: number },
 * } | null}
 */
let waterRippleUniforms = null;
/** True when the active water material owns its own ocean shader (skips legacy caustic diffuse wash). */
let waterRippleHasOceanShader = false;

/**
 * Injects concentric impact-ripple normal crests into a MeshPhysicalMaterial ocean.
 * Safe to call once per material; subsequent calls no-op.
 *
 * @param {THREE.Material | null | undefined} mat
 * @returns {void}
 */
function patchWaterMaterialForRipples(mat) {
  if (!mat) return;
  waterRippleHasOceanShader = Boolean(mat.userData?.sundialOceanPatched);
  const ambientCaustic = waterRippleHasOceanShader ? 0 : resolveAmbientCausticStrength();
  if (mat.userData?.waterRipplePatched) {
    if (mat.userData.waterRippleUniforms) {
      waterRippleUniforms = mat.userData.waterRippleUniforms;
      waterRippleUniforms.uAmbientCaustic.value = ambientCaustic;
    }
    return;
  }
  mat.userData.waterRipplePatched = true;

  const localUniforms = {
    uRippleData: { value: rippleDataVecs },
    uRippleTime: { value: 0 },
    uAmbientCaustic: { value: ambientCaustic },
  };
  waterRippleUniforms = localUniforms;
  mat.userData.waterRippleUniforms = localUniforms;

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === "function") prevOnBeforeCompile(shader, renderer);

    // * Refresh caustic strength at compile time from current tier (0 for Sundial's ocean shader).
    const causticStr = mat.userData?.sundialOceanPatched ? 0 : resolveAmbientCausticStrength();
    localUniforms.uAmbientCaustic.value = causticStr;

    shader.uniforms.uRippleData = localUniforms.uRippleData;
    shader.uniforms.uRippleTime = localUniforms.uRippleTime;
    shader.uniforms.uAmbientCaustic = localUniforms.uAmbientCaustic;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vWaterWorldPos;",
      )
      .replace(
        "#include <project_vertex>",
        [
          "#include <project_vertex>",
          "\tvWaterWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
        ].join("\n"),
      );

    // * Perturb normals after the standard normal-map pass so impact crests stack on
    // * the drifting ocean normals instead of replacing them.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform vec4 uRippleData[4];",
          "uniform float uRippleTime;",
          "uniform float uAmbientCaustic;",
          "varying vec3 vWaterWorldPos;",
        ].join("\n"),
      )
      .replace(
        "#include <normal_fragment_maps>",
        [
          "#include <normal_fragment_maps>",
          "{",
          "\tvec2 wXZ = vWaterWorldPos.xz;",
          "\tvec3 rippleN = vec3( 0.0 );",
          "\tfloat sheen = 0.0;",
          "\tfor ( int i = 0; i < 4; i ++ ) {",
          "\t\tfloat str = uRippleData[ i ].w;",
          "\t\tif ( str < 0.001 ) continue;",
          "\t\tfloat age = uRippleTime - uRippleData[ i ].z;",
          "\t\tif ( age < 0.0 || age > 4.0 ) continue;",
          "\t\tvec2 d = wXZ - uRippleData[ i ].xy;",
          "\t\tfloat dist = length( d );",
          "\t\tfloat speed = 15.0;",
          "\t\tfloat waveR = age * speed;",
          "\t\t// * Three trailing crests behind the front for multi-band detail.",
          "\t\tfloat crest = 0.0;",
          "\t\tfor ( int k = 0; k < 3; k ++ ) {",
          "\t\t\tfloat rk = waveR - float( k ) * 1.45;",
          "\t\t\tfloat band = dist - rk;",
          "\t\t\tfloat width = 0.48 + float( k ) * 0.18;",
          "\t\t\tcrest += exp( -band * band / ( width * width ) ) * ( 1.0 - float( k ) * 0.3 );",
          "\t\t}",
          "\t\tfloat envelope = str * exp( -age * 0.72 ) * ( 1.0 - smoothstep( waveR * 0.15, waveR + 3.5, dist ) );",
          "\t\tenvelope *= smoothstep( 0.0, 0.9, dist );",
          "\t\tfloat amp = crest * envelope;",
          "\t\tsheen += amp;",
          "\t\tvec2 dir = dist > 1e-4 ? d / dist : vec2( 0.0 );",
          "\t\trippleN += vec3( dir.x, 0.0, dir.y ) * amp * 2.2;",
          "\t}",
          "\t// * Always-on ambient caustic lace (cheap multi-sine; quality-scaled).",
          "\tfloat caust = 0.0;",
          "\tif ( uAmbientCaustic > 0.01 ) {",
          "\t\tfloat ct = uRippleTime * 0.55;",
          "\t\tvec2 cp = wXZ * 0.085;",
          "\t\tfloat c1 = sin( cp.x * 3.1 + ct ) * sin( cp.y * 2.7 - ct * 0.8 );",
          "\t\tfloat c2 = sin( ( cp.x * 0.75 - cp.y ) * 4.0 + ct * 1.25 );",
          "\t\tfloat c3 = sin( cp.x * 5.2 + cp.y * 3.4 - ct * 0.55 );",
          "\t\tcaust = c1 * 0.45 + c2 * 0.35 + c3 * 0.25;",
          "\t\tcaust = pow( max( clamp( caust * 0.5 + 0.5, 0.0, 1.0 ), 1e-5 ), 2.4 );",
          "\t\t// * Mild normal tilt so highlights crawl (not a second normal map).",
          "\t\trippleN += vec3( c1, 0.0, c2 ) * ( 0.12 * uAmbientCaustic );",
          "\t\tsheen += caust * 0.35 * uAmbientCaustic;",
          "\t}",
          "\tif ( dot( rippleN, rippleN ) > 0.0 ) {",
          "\t\t// * rippleN is accumulated entirely in WORLD space: the impact term is a",
          "\t\t// * vWaterWorldPos-derived radial direction, and the caustic term is a world-XZ",
          "\t\t// * tilt. But at <normal_fragment_maps> three's `normal` is in VIEW space, so",
          "\t\t// * adding it raw meant the bump itself rotated with the camera instead of",
          "\t\t// * staying put in the world — crest highlights swam as you turned. viewMatrix",
          "\t\t// * is orthonormal, so mat3() of it is the correct direction transform and no",
          "\t\t// * inverse-transpose is needed. Do not 'simplify' this back.",
          "\t\tnormal = normalize( normal + mat3( viewMatrix ) * rippleN );",
          "\t}",
          "\tdiffuseColor.a = clamp( diffuseColor.a + sheen * 0.01, 0.0, 1.0 );",
          "\tdiffuseColor.rgb += vec3( 0.14, 0.18, 0.2 ) * sheen * 0.55;",
          "\t// * Warm sun-kissed caustic flecks (subtle).",
          "\tif ( caust > 0.01 ) {",
          "\t\tdiffuseColor.rgb += vec3( 0.12, 0.16, 0.14 ) * caust * 0.22 * uAmbientCaustic;",
          "\t}",
          "}",
        ].join("\n"),
      );
  };

  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => {
    const base = typeof prevKey === "function" ? prevKey() : "";
    return `${base}|waterRippleV2caustic`;
  };
  mat.needsUpdate = true;
}

/**
 * Pushes a surface-ripple impulse into the next free (or oldest) slot.
 *
 * @param {number} x World X
 * @param {number} z World Z
 * @param {number} strength 0..1.5 peak normal amplitude scale
 * @param {number} [durationMs=2200]
 * @returns {void}
 */
function pushSurfaceRipple(x, z, strength, durationMs = 2200) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const now = performance.now();
  let idx = 0;
  let oldest = Infinity;
  for (let i = 0; i < MAX_WATER_RIPPLES; i += 1) {
    const age = now - rippleSlots[i].startMs;
    if (age > rippleSlots[i].durationMs) {
      idx = i;
      oldest = -1;
      break;
    }
    if (rippleSlots[i].startMs < oldest) {
      oldest = rippleSlots[i].startMs;
      idx = i;
    }
  }
  const slot = rippleSlots[idx];
  slot.x = x;
  slot.z = z;
  slot.startMs = now;
  slot.strength = Math.min(1.5, Math.max(0.2, Number.isFinite(strength) ? strength : 0.6));
  slot.durationMs = durationMs;
}

/**
 * Syncs ripple slot state into the ocean material uniforms. Call once per frame.
 * @param {number} nowMs
 * @returns {void}
 */
function updateRippleUniforms(nowMs) {
  if (!waterRippleUniforms) return;
  const nowSec = nowMs * 0.001;
  waterRippleUniforms.uRippleTime.value = nowSec;
  waterRippleUniforms.uAmbientCaustic.value = waterRippleHasOceanShader ? 0 : resolveAmbientCausticStrength();
  for (let i = 0; i < MAX_WATER_RIPPLES; i += 1) {
    const s = rippleSlots[i];
    const age = nowMs - s.startMs;
    const live = age >= 0 && age < s.durationMs && s.strength > 0;
    // * Smooth linear decay to 0 so the shader envelope never hard-cuts at durationMs.
    const fade = live ? s.strength * (1 - age / s.durationMs) : 0;
    const vec = waterRippleUniforms.uRippleData?.value?.[i] ?? rippleDataVecs[i];
    vec.set(s.x, s.z, s.startMs * 0.001, fade);
  }
}

function clearRippleSlots() {
  for (let i = 0; i < MAX_WATER_RIPPLES; i += 1) {
    rippleSlots[i].startMs = -1e9;
    rippleSlots[i].strength = 0;
    rippleDataVecs[i].set(0, 0, -1000, 0);
    waterRippleUniforms?.uRippleData?.value?.[i]?.set(0, 0, -1000, 0);
  }
  delayedRipples.length = 0;
  if (waterRippleUniforms) waterRippleUniforms.uRippleTime.value = 0;
}

/**
 * Delayed ripple impulses (e.g. depth-charge secondary pulse). Fired from the
 * per-frame driver so dispose/clear never leaves a stray setTimeout behind.
 * @type {{ fireAtMs: number, x: number, z: number, strength: number, durationMs: number }[]}
 */
const delayedRipples = [];

/**
 * @param {number} delayMs
 * @param {number} x
 * @param {number} z
 * @param {number} strength
 * @param {number} [durationMs=1600]
 * @returns {void}
 */
function scheduleSurfaceRipple(delayMs, x, z, strength, durationMs = 1600) {
  delayedRipples.push({
    fireAtMs: performance.now() + delayMs,
    x,
    z,
    strength,
    durationMs,
  });
}

/**
 * @param {number} nowMs
 * @returns {void}
 */
function flushDelayedRipples(nowMs) {
  for (let i = delayedRipples.length - 1; i >= 0; i -= 1) {
    if (nowMs >= delayedRipples[i].fireAtMs) {
      const d = delayedRipples[i];
      pushSurfaceRipple(d.x, d.z, d.strength, d.durationMs);
      delayedRipples.splice(i, 1);
    }
  }
}

/**
 * Ripple overlay ShaderMaterial — factored out so the program-warmup anchor and
 * spawnRippleOverlay create byte-identical shader source (one program cache entry).
 * uBands/uCaustic are uniforms, not defines, so lowQ shares the same program.
 *
 * @param {boolean} lowQ
 * @param {number} intensity
 * @param {THREE.Color} color
 * @returns {THREE.ShaderMaterial}
 */
function makeRippleOverlayMaterial(lowQ, intensity, color) {
  const tsl = getWebGpuTsl();
  if (tsl?.createWaterRippleOverlayTsl) {
    return tsl.createWaterRippleOverlayTsl(lowQ, intensity, color);
  }
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uProgress: { value: 0 },
      uIntensity: { value: 0.55 + intensity * 0.55 },
      uColor: { value: color.clone() },
      uBands: { value: lowQ ? 2.0 : 4.0 },
      // * 1 = full Shadertoy-style caustic lace; 0 = ring crests only (low quality).
      uCaustic: { value: lowQ ? 0.0 : 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform float uBands;
      uniform float uCaustic;
      varying vec2 vUv;

      // * Cheap multi-lobe water caustic (Shadertoy-flavored FBM-of-sines, no textures).
      // * Always returns [0,1] — pow() on negatives is undefined in GLSL and can NaN
      // * the whole framebuffer when this large additive disc covers the view.
      float causticField(vec2 p, float t) {
        float a = 0.0;
        // * Two rotated lattices + a slower envelope — reads as light through chop.
        vec2 q = p * 9.0;
        a += sin(q.x + t * 2.1) * sin(q.y * 1.3 - t * 1.7);
        a += sin(q.x * 1.4 - q.y + t * 2.8) * 0.65;
        vec2 r = vec2(
          q.x * 0.8 - q.y * 0.6,
          q.x * 0.6 + q.y * 0.8
        );
        a += sin(r.x * 1.7 + t * 1.9) * sin(r.y * 1.5 - t * 2.4) * 0.55;
        return clamp(a * 0.5 + 0.5, 0.0, 1.0);
      }

      void main() {
        vec2 p = vUv - 0.5;
        float d = length(p) * 2.0;
        float ang = length(p) > 1e-5 ? atan(p.y, p.x) : 0.0;
        // * Soft edge of the disc so the overlay doesn't clip as a hard square.
        float disc = 1.0 - smoothstep(0.92, 1.0, d);
        float rings = 0.0;
        for (float i = 0.0; i < 4.0; i += 1.0) {
          if (i >= uBands) break;
          // * Rings born at center and expand with staggered phase.
          float phase = clamp(uProgress * 1.15 - i * 0.12, 0.0, 1.0);
          float ringR = phase;
          float band = abs(d - ringR);
          float width = 0.035 + i * 0.012 + phase * 0.02;
          float crest = exp(-band * band / (width * width));
          // * Trailing half-crest for thickness (mul, not pow — avoids undefined pow(neg, 2.0)).
          float trailOff = band - width * 1.4;
          float trail = exp(-(trailOff * trailOff) / (width * width * 2.5)) * 0.35;
          rings += (crest + trail) * (1.0 - phase) * (1.0 - i * 0.18);
        }
        // * Inner damp so the center isn't a solid glow after the crest leaves.
        rings *= smoothstep(0.0, 0.12, d) * disc;

        // * Caustic lace rides the ring energy (not a solid disc fill).
        float caust = 0.0;
        if (uCaustic > 0.5) {
          float t = uProgress * 6.5;
          float field = causticField(p * (1.0 + uProgress * 0.8), t);
          // * Angular sparkle so crests break into wet highlights.
          float spokes = 0.55 + 0.45 * sin(ang * 7.0 - t * 1.4 + d * 10.0);
          caust = pow(max(field, 1e-5), 2.4) * spokes * rings;
        }

        float energy = rings + caust * 0.85;
        float alpha = clamp(energy * uIntensity * (1.0 - uProgress * 0.55), 0.0, 1.0);
        vec3 col = uColor * (0.7 + rings * 0.8 + caust * 0.9);
        // * Cool white hotspots on caustic peaks.
        col = mix(col, vec3(0.85, 0.95, 1.0), clamp(caust * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Multi-band expanding ripple disc (visual complement to the water-normal distortion).
 * Reads at grazing angles where normal crests alone can disappear.
 *
 * @param {THREE.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} intensity
 * @param {number} [neonHex]
 * @returns {void}
 */
const _rippleTintColor = new THREE.Color(0xd8f0ff);

function spawnRippleOverlay(scene, x, y, z, intensity, neonHex = 0xc8e8ff) {
  if (!scene || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  if (active.length >= MAX_ACTIVE_EFFECTS) return;
  const lowQ = isLowQualityMode();
  const startMs = performance.now();
  const durationMs = 1400 + intensity * 600;
  const endScale = 6.5 + intensity * 5.5;

  _tmpColor.setHex(neonHex).lerp(_rippleTintColor, 0.65);

  const mat = makeRippleOverlayMaterial(lowQ, intensity, _tmpColor);

  const mesh = new THREE.Mesh(_planeGeo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y + 0.03, z);
  mesh.scale.setScalar(0.8);
  // * Avoid z-fighting with foam rings slightly above.
  mesh.renderOrder = 2;
  scene.add(mesh);

  addEffect({
    step(now) {
      const elapsed = Math.max(0, now - startMs);
      const t = Math.min(1, elapsed / durationMs);
      const e = 1 - (1 - t) * (1 - t) * (1 - t) * (1 - t);
      mat.uniforms.uProgress.value = t;
      mesh.scale.setScalar(0.8 + (endScale - 0.8) * e);
      return t < 1;
    },
    teardown() {
      scene.remove(mesh);
      mat.dispose();
    },
  });
}

/** @type {{ scene: THREE.Scene, waterY: number, waterMat?: THREE.Material | null } | null} */
let env = null;

/** @type {Set<ReturnType<typeof setTimeout>>} */
const pendingSplashTimers = new Set();

function clearPendingSplashTimers() {
  for (const id of pendingSplashTimers) clearTimeout(id);
  pendingSplashTimers.clear();
}

// ---------------------------------------------------------------------------
// Fixed-capacity Secondary Re-entry Splash Pool (Beat 6: falling hero debris)
// ---------------------------------------------------------------------------
const MAX_SECONDARY_SPLASHES = 6;
const SECONDARY_DROPS_PER_SLOT = 6;
const SECONDARY_TOTAL_DROPS = MAX_SECONDARY_SPLASHES * SECONDARY_DROPS_PER_SLOT;

/**
 * @type {{
 *   group: THREE.Group,
 *   dropMesh: THREE.InstancedMesh,
 *   dropMat: THREE.MeshBasicMaterial,
 *   slots: {
 *     active: boolean,
 *     startMs: number,
 *     lifeMs: number,
 *     x: number,
 *     z: number,
 *     scale: number,
 *     ring: THREE.Mesh,
 *     ringMat: THREE.MeshBasicMaterial,
 *     plume: THREE.Sprite,
 *     plumeMat: THREE.SpriteMaterial,
 *     drops: { x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number }[],
 *     tint: THREE.Color,
 *   }[],
 *   disposables: { dispose?: () => void }[],
 * } | null}
 */
let secondaryPool = null;

/**
 * Lazily initializes the fixed-capacity secondary splash pool in `env.scene`.
 * Zero GPU buffer allocations happen during gameplay once initialized.
 * @returns {typeof secondaryPool}
 */
function ensureSecondaryPool() {
  if (!env) return null;
  if (secondaryPool) return secondaryPool;
  const tex = getWaterTextures();
  const group = new THREE.Group();
  group.name = "waterSecondarySplashPool";
  const disposables = [];

  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const dropMesh = new THREE.InstancedMesh(_waterStreakGeo, dropMat, SECONDARY_TOTAL_DROPS);
  dropMesh.name = "waterSecondarySplashDrops";
  dropMesh.frustumCulled = false;
  dropMesh.visible = false;
  _arcMat.makeScale(0, 0, 0);
  for (let i = 0; i < SECONDARY_TOTAL_DROPS; i += 1) {
    dropMesh.setMatrixAt(i, _arcMat);
    dropMesh.setColorAt(i, _foamWhite);
  }
  dropMesh.instanceMatrix.needsUpdate = true;
  if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
  group.add(dropMesh);
  disposables.push(dropMat, dropMesh);

  const slots = [];
  for (let i = 0; i < MAX_SECONDARY_SPLASHES; i += 1) {
    const ringMat = new THREE.MeshBasicMaterial({
      map: tex.foamRing,
      color: _foamWhite,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(_planeGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    group.add(ring);

    const plumeMat = new THREE.SpriteMaterial({
      map: tex.spray,
      color: _sunlitSpray,
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const plume = new THREE.Sprite(plumeMat);
    plume.center.set(0.5, 0);
    plume.visible = false;
    group.add(plume);

    disposables.push(ringMat, plumeMat);
    const drops = Array.from({ length: SECONDARY_DROPS_PER_SLOT }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      w: 0.5,
    }));
    slots.push({
      active: false,
      startMs: 0,
      lifeMs: 650,
      x: 0,
      z: 0,
      scale: 1,
      ring,
      ringMat,
      plume,
      plumeMat,
      drops,
      tint: _foamWhite.clone(),
    });
  }

  env.scene.add(group);
  secondaryPool = { group, dropMesh, dropMat, slots, disposables };
  return secondaryPool;
}

function disposeSecondaryPool() {
  if (!secondaryPool) return;
  secondaryPool.group.parent?.remove(secondaryPool.group);
  for (const d of secondaryPool.disposables) d.dispose?.();
  secondaryPool = null;
}

/**
 * Counts currently live primary ocean ripples (strength >= 0.4).
 * @param {number} nowMs
 * @returns {number}
 */
function countLivePrimaryRipples(nowMs) {
  let count = 0;
  for (let i = 0; i < MAX_WATER_RIPPLES; i += 1) {
    const s = rippleSlots[i];
    const age = nowMs - s.startMs;
    if (age >= 0 && age < s.durationMs && s.strength >= 0.4) count += 1;
  }
  return count;
}

/**
 * Reusable pooled mini-splash for falling hero debris re-entering the ocean (Beat 6).
 * Uses a fixed 6-slot pool with zero per-frame allocations.
 *
 * @param {{ x: number, z: number }} pos World XZ position of debris water re-entry.
 * @param {number} [scale=1] Relative size multiplier (clamped 0.4..1.8).
 * @param {number | null} [neonHex=null] Optional reflected cart neon tint (25% mix).
 * @returns {boolean} True if a pooled slot was activated.
 */
export function spawnSecondarySplash(pos, scale = 1, neonHex = null) {
  if (!env || !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return false;
  if (getQualityTier() === "low") return false;
  const pool = ensureSecondaryPool();
  if (!pool) return false;

  const now = performance.now();
  const safeScale = Number.isFinite(scale) ? Math.min(1.8, Math.max(0.4, scale)) : 1;
  const reduced = isReducedMotionActive();

  // Pick first free slot, or recycle the oldest active slot.
  let chosen = pool.slots[0];
  let oldestStart = Infinity;
  for (let i = 0; i < MAX_SECONDARY_SPLASHES; i += 1) {
    const s = pool.slots[i];
    if (!s.active) {
      chosen = s;
      break;
    }
    if (s.startMs < oldestStart) {
      oldestStart = s.startMs;
      chosen = s;
    }
  }

  chosen.active = true;
  chosen.startMs = now;
  chosen.lifeMs = reduced ? 540 : 680;
  chosen.x = pos.x;
  chosen.z = pos.z;
  chosen.scale = safeScale * (reduced ? 0.8 : 1);
  if (Number.isFinite(neonHex)) {
    chosen.tint.setHex(/** @type {number} */ (neonHex));
    chosen.tint.lerp(_foamWhite, 0.72);
  } else {
    chosen.tint.copy(_foamWhite);
  }

  chosen.ring.position.set(pos.x, env.waterY + 0.04, pos.z);
  chosen.ring.scale.setScalar(0.35 * chosen.scale);
  chosen.ring.visible = true;

  chosen.plume.position.set(pos.x, env.waterY + 0.03, pos.z);
  chosen.plume.scale.set(0.3 * chosen.scale, 0.15 * chosen.scale, 1);
  chosen.plume.visible = true;

  for (let i = 0; i < SECONDARY_DROPS_PER_SLOT; i += 1) {
    const d = chosen.drops[i];
    const ang = (i / SECONDARY_DROPS_PER_SLOT) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const hSpd = (0.9 + Math.random() * 1.6) * chosen.scale;
    d.x = pos.x + Math.cos(ang) * 0.14;
    d.y = env.waterY + 0.08;
    d.z = pos.z + Math.sin(ang) * 0.14;
    d.vx = Math.cos(ang) * hSpd;
    d.vy = (2.8 + Math.random() * 2.0) * chosen.scale;
    d.vz = Math.sin(ang) * hSpd;
    d.w = (0.42 + Math.random() * 0.28) * chosen.scale;
  }

  // Push a gentle ripple only if primary KO ripples aren't saturating the 4 slots.
  if (countLivePrimaryRipples(now) < 2) {
    pushSurfaceRipple(pos.x, pos.z, 0.28 * safeScale, 1100);
  }

  return true;
}

/**
 * Steps all active pooled secondary splashes (zero per-frame allocations).
 * @param {number} nowMs
 * @param {number} dt
 * @returns {void}
 */
function updateSecondaryPool(nowMs, dt) {
  if (!secondaryPool || !env) return;

  let anyActive = false;
  let dirtyDrops = false;
  const waterY = env.waterY;

  for (let sIdx = 0; sIdx < MAX_SECONDARY_SPLASHES; sIdx += 1) {
    const slot = secondaryPool.slots[sIdx];
    const baseInstance = sIdx * SECONDARY_DROPS_PER_SLOT;
    if (!slot.active) continue;

    const elapsed = Math.max(0, nowMs - slot.startMs);
    const t = Math.min(1, elapsed / slot.lifeMs);
    if (t >= 1) {
      slot.active = false;
      slot.ring.visible = false;
      slot.plume.visible = false;
      _arcMat.makeScale(0, 0, 0);
      for (let j = 0; j < SECONDARY_DROPS_PER_SLOT; j += 1) {
        secondaryPool.dropMesh.setMatrixAt(baseInstance + j, _arcMat);
      }
      dirtyDrops = true;
      continue;
    }

    anyActive = true;
    dirtyDrops = true;
    const e = easeOutQuart(t);
    slot.ring.scale.setScalar((0.4 + 1.15 * e) * slot.scale);
    slot.ringMat.opacity = 0.62 * (1 - t) * (1 - t * 0.35);

    const rise = t < 0.28 ? t / 0.28 : Math.max(0, 1 - (t - 0.28) / 0.72);
    slot.plume.scale.set(
      (0.32 + 0.38 * rise) * slot.scale,
      (0.14 + 0.72 * rise) * slot.scale,
      1,
    );
    slot.plumeMat.opacity = 0.68 * rise;

    const dropFade = Math.max(0, 1 - t * t);
    for (let j = 0; j < SECONDARY_DROPS_PER_SLOT; j += 1) {
      const d = slot.drops[j];
      d.vy -= 16 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < waterY + 0.02) {
        _arcMat.makeScale(0, 0, 0);
      } else {
        const spd = Math.hypot(d.vx, d.vy, d.vz);
        if (spd > 1e-4) {
          _arcDir.set(d.vx / spd, d.vy / spd, d.vz / spd);
          _arcQuat.setFromUnitVectors(_upAxis, _arcDir);
        } else {
          _arcQuat.identity();
        }
        const len = Math.min(0.55, Math.max(0.1, spd * 0.055)) * (0.45 + 0.55 * dropFade);
        const w = d.w * (0.45 + 0.55 * dropFade);
        _arcPos.set(d.x, d.y, d.z);
        _arcScale.set(w, len, w);
        _arcMat.compose(_arcPos, _arcQuat, _arcScale);
      }
      secondaryPool.dropMesh.setMatrixAt(baseInstance + j, _arcMat);
      secondaryPool.dropMesh.setColorAt(baseInstance + j, slot.tint);
    }
  }

  secondaryPool.dropMesh.visible = anyActive;
  if (dirtyDrops) {
    secondaryPool.dropMesh.instanceMatrix.needsUpdate = true;
    if (secondaryPool.dropMesh.instanceColor) {
      secondaryPool.dropMesh.instanceColor.needsUpdate = true;
    }
  }
}

/**
 * Live effects. Each entry owns its scene objects and disposables and exposes a
 * step(now, dt) that returns false when finished.
 * @type {{ step: (now: number, dt: number) => boolean, teardown: () => void }[]}
 */
const active = [];

/**
 * Registers (or clears) the active level's water plane for death FX. Clearing tears
 * down any effects still playing. Call from level init / dispose.
 *
 * When `waterMat` is provided, impact ripples inject concentric normal crests into
 * the ocean shader so the plane itself distorts (not just overlay rings).
 *
 * @param {{ scene: THREE.Scene, waterY: number, waterMat?: THREE.Material | null } | null} params
 * @returns {void}
 */
export function setWaterDeathEnvironment(params) {
  for (const fx of active) fx.teardown();
  active.length = 0;
  disposeSecondaryPool();
  clearPendingSplashTimers();
  clearRippleSlots();
  waterRippleUniforms = null;
  waterRippleHasOceanShader = false;
  if (!params) {
    env = null;
    return;
  }
  env = params;
  if (params.waterMat) {
    patchWaterMaterialForRipples(params.waterMat);
  }
}

/**
 * Water surface height of the active level, or null when the level has no water.
 * Used by cartShatter to clamp underwater explosion origins to the surface.
 *
 * @returns {number | null}
 */
export function getWaterDeathSurfaceY() {
  return env ? env.waterY : null;
}

/**
 * Diagnostic: number of splash/burst effects currently animating. A count that never
 * drains back to zero means the per-frame driver (frameVisuals) is not running.
 * Reached via the window.CartClashWaterFx console handle (not exported — no in-code callers).
 *
 * @returns {number}
 */
function getActiveWaterFxCount() {
  let secondaryCount = 0;
  if (secondaryPool) {
    for (let i = 0; i < MAX_SECONDARY_SPLASHES; i += 1) {
      if (secondaryPool.slots[i].active) secondaryCount += 1;
    }
  }
  return active.length + secondaryCount;
}

// * Agent-facing console API (same convention as CartClashDevUnlocks): dynamic imports
// * from the console get a different Vite module instance, so debugging must go
// * through this handle to reach the instance the game actually uses.
if (typeof window !== "undefined") {
  window.CartClashWaterFx = {
    getActiveWaterFxCount,
    getWaterDeathSurfaceY,
    spawnWaterDeathBurst,
    spawnSecondarySplash,
  };
}

/** Pushes an effect, dropping the request when at the cap (never the oldest — an
 * in-flight teardown mid-step would corrupt the update loop's iteration). */
function addEffect(fx) {
  if (active.length >= MAX_ACTIVE_EFFECTS) {
    fx.teardown();
    return;
  }
  active.push(fx);
}

/**
 * @param {number} t 0..1
 * @returns {number}
 */
function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

/**
 * @param {number} t 0..1
 * @returns {number}
 */
function easeOutQuart(t) {
  const u = 1 - t;
  return 1 - u * u * u * u;
}

/**
 * Entry splash at (x, waterY, z): multi-ring soft foam + mist sheet + spray crown
 * + ballistic droplets. Intensity scales size, particle counts, and spray energy.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} intensity 0..1 — scales ring size and droplet count/speed.
 * @returns {void}
 */
function spawnSplash(x, z, intensity) {
  if (!env || !Number.isFinite(x) || !Number.isFinite(z)) return;
  const { scene, waterY } = env;
  const startMs = performance.now();
  const lowQ = isLowQualityMode();
  const tex = getWaterTextures();
  // * Recorded splash wins when the drop-in asset exists (public/sounds/water-splash.ogg,
  // * registered at boot only if the file is actually served); synth is the fallback.
  if (AudioManager.hasSfx("waterSplash")) {
    // * Run-2: "sells it much better ... but lacks variation and is a bit too loud."
    // * Run-4: "a tad louder now, a bit more varied still — very close to perfect."
    // * One recording, so variation comes from playback: rate widened ±14% → ±22%
    // * (pitch+length, same trick as playCartCrash), gain wobble widened, base level
    // * nudged 0.45→0.52. Big falls also layer a detuned low "body" copy slightly
    // * behind the main hit so heavy splashes read as a different take.
    AudioManager.playSfx("waterSplash", null, {
      rate: 0.78 + Math.random() * 0.44,
      volume: (0.52 + intensity * 0.3) * (0.82 + Math.random() * 0.22),
    });
    if (intensity > 0.4 && Math.random() < 0.65) {
      const timerId = setTimeout(() => {
        pendingSplashTimers.delete(timerId);
        if (!env) return;
        AudioManager.playSfx("waterSplash", null, {
          rate: 0.58 + Math.random() * 0.16,
          volume: (0.2 + intensity * 0.14) * (0.85 + Math.random() * 0.15),
        });
      }, 50 + Math.random() * 90);
      pendingSplashTimers.add(timerId);
    }
  } else {
    playWaterSplash(intensity);
  }

  // * True ocean-plane distortion + multi-band visual ripple overlay.
  pushSurfaceRipple(x, z, 0.45 + intensity * 0.85, 2000 + intensity * 800);
  if (active.length >= MAX_ACTIVE_EFFECTS) return;
  spawnRippleOverlay(scene, x, waterY, z, intensity, 0xd8f0ff);
  if (active.length >= MAX_ACTIVE_EFFECTS) return;

  const group = new THREE.Group();
  group.position.set(x, waterY + 0.04, z);

  const disposables = [];

  // --- Concentric soft foam rings (primary + delayed secondary) ---
  const ringSpecs = lowQ
    ? [{ delayMs: 0, lifeMs: 720, start: 0.9, end: 4.2 + intensity * 2.2, peak: 0.9 }]
    : [
      { delayMs: 0, lifeMs: 680, start: 0.75, end: 4.0 + intensity * 2.5, peak: 0.95 },
      { delayMs: 70, lifeMs: 900, start: 1.1, end: 6.0 + intensity * 3.2, peak: 0.55 },
      { delayMs: 160, lifeMs: 1100, start: 1.4, end: 7.5 + intensity * 2.8, peak: 0.32 },
      { delayMs: 280, lifeMs: 1300, start: 1.8, end: 9.0 + intensity * 2.2, peak: 0.18 },
    ];
  /** @type {{ mesh: THREE.Mesh, mat: THREE.MeshBasicMaterial, delayMs: number, lifeMs: number, start: number, end: number, peak: number }[]} */
  const rings = [];
  for (const spec of ringSpecs) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex.foamRing,
      color: _foamWhite,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(_planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(spec.start);
    group.add(mesh);
    rings.push({ mesh, mat, ...spec });
    disposables.push(mat);
  }

  // --- Soft impact disc (white-blue contact flash under the cart) ---
  const discMat = new THREE.MeshBasicMaterial({
    map: tex.mist,
    color: 0xe8f4ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(_planeGeo, discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.01;
  disc.scale.setScalar(0.8);
  group.add(disc);
  disposables.push(discMat);

  // --- Vertical/outward directional spray fans (NormalBlending so dark debris reads cleanly) ---
  const flashesOn = areImpactFlashesEnabled();
  const reduced = isReducedMotionActive();
  const plumeCount = lowQ ? 3 : 5;
  /** @type {{ sprite: THREE.Sprite, mat: THREE.SpriteMaterial, delayMs: number, lifeMs: number, peakH: number, peakW: number, x: number, z: number, outVx: number, outVz: number }[]} */
  const plumes = [];
  for (let i = 0; i < plumeCount; i += 1) {
    const a = (i / plumeCount) * Math.PI * 2 + Math.random() * 0.35;
    const r = 0.62 + Math.random() * 0.32;
    const mat = new THREE.SpriteMaterial({
      map: tex.spray,
      color: i % 2 === 0 ? _sunlitSpray : _shadowSpray,
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.center.set(0.5, 0); // * Grow upward from the waterline.
    sprite.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
    sprite.scale.set(0.4, 0.2, 1);
    group.add(sprite);
    plumes.push({
      sprite,
      mat,
      delayMs: i * 18,
      lifeMs: 460 + Math.random() * 200,
      peakH: (1.1 + intensity * 0.7 + Math.random() * 0.35) * (reduced ? 0.78 : 1),
      peakW: 0.55 + Math.random() * 0.4 + intensity * 0.3,
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      outVx: Math.cos(a) * (1.2 + intensity * 1.1) * (reduced ? 0.65 : 1),
      outVz: Math.sin(a) * (1.2 + intensity * 1.1) * (reduced ? 0.65 : 1),
    });
    disposables.push(mat);
  }

  // --- Soft mist cloud hanging over the impact ---
  const mistCount = lowQ ? 3 : 6;
  /** @type {{ sprite: THREE.Sprite, mat: THREE.SpriteMaterial, vx: number, vy: number, vz: number, startS: number, endS: number, delayMs: number, lifeMs: number }[]} */
  const mists = [];
  for (let i = 0; i < mistCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const mat = new THREE.SpriteMaterial({
      map: tex.mist,
      color: i % 2 === 0 ? 0xffffff : 0xd8ecf8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const startS = 0.5 + Math.random() * 0.4;
    sprite.scale.setScalar(startS);
    sprite.position.set(Math.cos(a) * 0.2, 0.15, Math.sin(a) * 0.2);
    group.add(sprite);
    mists.push({
      sprite,
      mat,
      vx: Math.cos(a) * (0.4 + Math.random() * 0.9),
      vy: 0.35 + Math.random() * 0.7,
      vz: Math.sin(a) * (0.4 + Math.random() * 0.9),
      startS,
      endS: startS * (2.4 + Math.random() * 1.8 + intensity),
      delayMs: 40 + Math.random() * 100,
      lifeMs: 700 + Math.random() * 400,
    });
    disposables.push(mat);
  }

  // --- Velocity-aligned crown droplets (InstancedMesh water streaks with bounce) ---
  const count = lowQ ? 14 + Math.round(intensity * 8) : 26 + Math.round(intensity * 18);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const dropMesh = new THREE.InstancedMesh(_waterStreakGeo, dropMat, count);
  dropMesh.frustumCulled = false;
  /** @type {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number, warm: number }[]} */
  const dropItems = [];
  for (let i = 0; i < count; i += 1) {
    // * Crown: biased into a ring of launch angles (not pure random sphere).
    const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    const elev = 0.55 + Math.random() * 0.85;
    const vHoriz = 1.2 + Math.random() * (2.8 + intensity * 3.0);
    const vUp = 4.2 + Math.random() * (5.8 + intensity * 5.2);
    dropItems.push({
      x: Math.cos(a) * 0.36,
      y: 0.12,
      z: Math.sin(a) * 0.36,
      vx: Math.cos(a) * vHoriz * Math.cos(elev * 0.35),
      vy: vUp,
      vz: Math.sin(a) * vHoriz * Math.cos(elev * 0.35),
      w: 0.75 + Math.random() * 0.65,
      warm: Math.random() * 0.4,
    });
    _arcMat.makeScale(0.001, 0.001, 0.001);
    dropMesh.setMatrixAt(i, _arcMat);
    dropMesh.setColorAt(i, _foamWhite);
  }
  dropMesh.instanceMatrix.needsUpdate = true;
  if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
  group.add(dropMesh);
  disposables.push(dropMat, dropMesh);

  // --- Secondary fine mist points (smaller, slower, hang longer) ---
  const fineCount = lowQ ? 0 : 14 + Math.round(intensity * 10);
  let fineGeo = null;
  let fineMat = null;
  let fineVel = [];
  if (fineCount > 0) {
    const finePos = new Float32Array(fineCount * 3);
    fineVel = [];
    for (let i = 0; i < fineCount; i += 1) {
      const a = Math.random() * Math.PI * 2;
      finePos[i * 3 + 0] = Math.cos(a) * 0.2;
      finePos[i * 3 + 1] = 0.2 + Math.random() * 0.3;
      finePos[i * 3 + 2] = Math.sin(a) * 0.2;
      fineVel.push({
        x: Math.cos(a) * (0.3 + Math.random() * 1.2),
        y: 1.2 + Math.random() * 2.5,
        z: Math.sin(a) * (0.3 + Math.random() * 1.2),
      });
    }
    fineGeo = new THREE.BufferGeometry();
    fineGeo.setAttribute("position", new THREE.BufferAttribute(finePos, 3));
    fineMat = new THREE.PointsMaterial({
      map: tex.mist,
      color: 0xffffff,
      size: 0.38,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    group.add(new THREE.Points(fineGeo, fineMat));
    disposables.push(fineMat, fineGeo);
  }

  // --- Sculpted flared 3D splash crown (Fresnel aerated water-sheet shader) ---
  const crownSeed = Math.random() * 60;
  const crownMat = makeWaterPlumeMaterial(_deepFoam, _sunsetRim, crownSeed, 0);
  const crownMesh = new THREE.Mesh(_splashCrownGeo, crownMat);
  crownMesh.name = "waterSplashCrown";
  crownMesh.position.y = 0.01;
  crownMesh.scale.set(0.6, 0.15, 0.6);
  group.add(crownMesh);
  disposables.push(crownMat);

  // --- Surface foam chunks (thicker lingering white patches) ---
  const chunkCount = lowQ ? 2 : 5;
  /** @type {{ sprite: THREE.Sprite, mat: THREE.SpriteMaterial, vx: number, vz: number, startS: number, endS: number, delayMs: number, lifeMs: number }[]} */
  const chunks = [];
  for (let i = 0; i < chunkCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const mat = new THREE.SpriteMaterial({
      map: tex.foamSheet,
      color: 0xfff8f0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const startS = 0.35 + Math.random() * 0.25;
    sprite.scale.setScalar(startS);
    sprite.position.set(Math.cos(a) * 0.25, 0.05, Math.sin(a) * 0.25);
    group.add(sprite);
    chunks.push({
      sprite,
      mat,
      vx: Math.cos(a) * (0.35 + Math.random() * 0.7),
      vz: Math.sin(a) * (0.35 + Math.random() * 0.7),
      startS,
      endS: startS * (2.2 + Math.random() * 1.4),
      delayMs: 80 + Math.random() * 120,
      lifeMs: 850 + Math.random() * 350,
    });
    disposables.push(mat);
  }

  scene.add(group);
  const durationMs = 1150 + intensity * 250;

  addEffect({
    step(now, dt) {
      const elapsed = Math.max(0, now - startMs);
      const t = Math.min(1, elapsed / durationMs);

      // Foam rings.
      for (const ring of rings) {
        const local = (elapsed - ring.delayMs) / ring.lifeMs;
        if (local < 0 || local >= 1) {
          ring.mesh.visible = false;
          continue;
        }
        ring.mesh.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        const e = easeOutQuart(lt);
        ring.mesh.scale.setScalar(ring.start + (ring.end - ring.start) * e);
        // * Soft foam: bright early edge, long milky fade.
        ring.mat.opacity = ring.peak * (1 - lt) * (1 - lt * 0.4);
      }

      // Contact disc flash (suppressed when impactFlashesEnabled === false).
      const discT = Math.min(1, elapsed / 240);
      if (!flashesOn || discT >= 1) {
        disc.visible = false;
        discMat.opacity = 0;
      } else {
        disc.visible = true;
        disc.scale.setScalar(0.8 + easeOutCubic(discT) * (2.2 + intensity * 1.2));
        discMat.opacity = (reduced ? 0.32 : 0.48) * Math.max(0, 1 - discT) * (discT < 0.12 ? discT / 0.12 : 1);
      }

      // Directional spray fans — erupt outward/upward around the hollow crown rim.
      for (const p of plumes) {
        const local = (elapsed - p.delayMs) / p.lifeMs;
        if (local < 0 || local >= 1) {
          p.sprite.visible = false;
          continue;
        }
        p.sprite.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        const rise = lt < 0.32 ? lt / 0.32 : 1 - (lt - 0.32) / 0.68;
        const h = 0.15 + rise * p.peakH;
        const w = p.peakW * (0.55 + rise * 0.7) * (1 + lt * 0.35);
        p.sprite.scale.set(w, h, 1);
        p.sprite.position.set(
          p.x + p.outVx * lt * 0.65,
          0.02 + rise * 0.18,
          p.z + p.outVz * lt * 0.65,
        );
        p.mat.opacity = 0.72 * rise * (1 - lt * 0.35);
      }

      // Sculpted hollow flared 3D splash crown — caps height at 1.4–1.85 m so center stays open.
      const crownT = Math.min(1, elapsed / (560 + intensity * 140));
      if (crownT >= 1) {
        crownMesh.visible = false;
      } else {
        crownMesh.visible = true;
        const crownRise = crownT < 0.28 ? easeOutCubic(crownT / 0.28) : Math.max(0, 1 - (crownT - 0.28) / 0.72);
        const crownRadius = 1.0 + easeOutQuart(crownT) * (1.15 + intensity * 0.75);
        const crownHeight = (0.18 + crownRise * (.88 + intensity * .26)) * (reduced ? 0.8 : 1);
        crownMesh.scale.set(crownRadius, crownHeight, crownRadius);
        crownMat.uniforms.uProgress.value = crownT;
        crownMat.uniforms.uOpacity.value = 0.88 * crownRise;
      }

      // Foam chunks (gentle downwind drift).
      const chunkDrag = Math.exp(-1.5 * dt);
      const windScale = reduced ? 0.35 : 0.75;
      for (const c of chunks) {
        const local = (elapsed - c.delayMs) / c.lifeMs;
        if (local < 0 || local >= 1) {
          c.sprite.visible = false;
          continue;
        }
        c.sprite.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        c.sprite.position.x += (c.vx + SUNDIAL_WIND_X * windScale) * dt;
        c.sprite.position.z += (c.vz + SUNDIAL_WIND_Z * windScale) * dt;
        c.vx *= chunkDrag;
        c.vz *= chunkDrag;
        const sc = c.startS + (c.endS - c.startS) * easeOutCubic(lt);
        c.sprite.scale.setScalar(sc);
        c.mat.opacity = 0.48 * Math.sin(Math.min(1, lt) * Math.PI) * (1 - lt * 0.3);
      }

      // Downwind mist sprites.
      const mistDragXZ = Math.exp(-1.2 * dt);
      const mistDragY = Math.exp(-0.5 * dt);
      for (const m of mists) {
        const local = (elapsed - m.delayMs) / m.lifeMs;
        if (local < 0 || local >= 1) {
          m.sprite.visible = false;
          continue;
        }
        m.sprite.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        m.sprite.position.x += (m.vx + SUNDIAL_WIND_X * windScale * 1.15) * dt;
        m.sprite.position.y += m.vy * dt;
        m.sprite.position.z += (m.vz + SUNDIAL_WIND_Z * windScale * 1.15) * dt;
        m.vx *= mistDragXZ;
        m.vy *= mistDragY;
        m.vz *= mistDragXZ;
        const sc = m.startS + (m.endS - m.startS) * easeOutCubic(lt);
        m.sprite.scale.setScalar(sc);
        m.mat.opacity = 0.38 * Math.sin(Math.min(1, lt) * Math.PI);
      }

      // Velocity-aligned crown water-spray arcs — stretch along parabolic trajectory with surface bounce.
      const dropT = Math.min(1, elapsed / 950);
      if (dropT >= 1) {
        dropMesh.visible = false;
      } else {
        dropMesh.visible = true;
        const dropFade = Math.max(0, 1 - dropT * dropT);
        for (let i = 0; i < dropItems.length; i += 1) {
          const d = dropItems[i];
          d.vy -= 22 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          if (d.y < 0.02 && d.vy < 0) {
            d.y = 0.02;
            d.vy *= -0.28;
            d.vx *= 0.7;
            d.vz *= 0.7;
          }
          const spd = Math.hypot(d.vx, d.vy, d.vz);
          if (spd > 1e-4) {
            _arcDir.set(d.vx / spd, d.vy / spd, d.vz / spd);
            _arcQuat.setFromUnitVectors(_upAxis, _arcDir);
          } else {
            _arcQuat.identity();
          }
          const len = Math.min(0.95, Math.max(0.14, spd * 0.068)) * (0.45 + 0.55 * dropFade);
          const w = d.w * (0.45 + 0.55 * dropFade);
          _arcPos.set(d.x, d.y, d.z);
          _arcScale.set(w, len, w);
          _arcMat.compose(_arcPos, _arcQuat, _arcScale);
          dropMesh.setMatrixAt(i, _arcMat);
          _arcCol.copy(_foamWhite).lerp(_sunsetRim, d.warm * (0.4 + 0.6 * dropT));
          dropMesh.setColorAt(i, _arcCol);
        }
        dropMesh.instanceMatrix.needsUpdate = true;
        if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
        dropMat.opacity = 0.95 * dropFade;
      }

      // Fine mist points.
      if (fineGeo && fineMat) {
        const fp = fineGeo.attributes.position;
        for (let i = 0; i < fineVel.length; i += 1) {
          const v = fineVel[i];
          v.y -= 8 * dt;
          fp.array[i * 3 + 0] += v.x * dt;
          fp.array[i * 3 + 1] += v.y * dt;
          fp.array[i * 3 + 2] += v.z * dt;
        }
        fp.needsUpdate = true;
        fineMat.opacity = 0.5 * Math.max(0, 1 - t);
      }

      return t < 1;
    },
    teardown() {
      scene.remove(group);
      for (const d of disposables) d.dispose?.();
    },
  });
}

/**
 * Underwater-detonation surface dressing at (x, waterY, z): neon-tinted light bloom,
 * dual shock rings, geyser spray column, delayed foam boil sprites, and rising bubble
 * churn. cartShatter calls this alongside its (surface-clamped) core/ring explosion.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} neonHex Victim's neon color — tinted toward warm sunset water.
 * @returns {void}
 */
export function spawnWaterDeathBurst(x, z, neonHex) {
  if (!env || !Number.isFinite(x) || !Number.isFinite(z)) return;
  const { scene, waterY } = env;
  const startMs = performance.now();
  const lowQ = isLowQualityMode();
  const tex = getWaterTextures();
  playWaterDeathBoom();

  // * Stronger surface distortion for depth charges + multi-band overlay.
  pushSurfaceRipple(x, z, 1.15, 2800);
  // * Secondary delayed pulse (shock returns to surface) — frame-driven, not setTimeout.
  scheduleSurfaceRipple(220, x, z, 0.55, 1600);
  if (active.length >= MAX_ACTIVE_EFFECTS) return;
  spawnRippleOverlay(scene, x, waterY, z, 1.0, neonHex);
  spawnRippleOverlay(scene, x, waterY, z, 0.7, 0xffe0c0);
  if (active.length >= MAX_ACTIVE_EFFECTS) return;

  const group = new THREE.Group();
  group.position.set(x, waterY + 0.05, z);

  const tier = getQualityTier();
  const flashesOn = areImpactFlashesEnabled();
  const reduced = isReducedMotionActive();

  const neonCol = new THREE.Color(Number.isFinite(neonHex) ? neonHex : 0xff9040);
  // * Reflected cart neon (25-35% tint) blended into sunset-water rim & spray without blowing out bloom.
  const neonWarm = _sunsetRim.clone().lerp(neonCol, 0.32);
  const hotFlash = _sunlitSpray.clone().lerp(neonCol, 0.35);

  const disposables = [];

  // --- Light bloom through the surface (soft disc, not a hard circle) ---
  const bloomMat = new THREE.MeshBasicMaterial({
    map: tex.bloom,
    color: neonWarm,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bloom = new THREE.Mesh(_planeGeo, bloomMat);
  bloom.rotation.x = -Math.PI / 2;
  bloom.scale.setScalar(1.2);
  group.add(bloom);
  disposables.push(bloomMat);

  // --- Secondary wider residual heat glow ---
  const residualMat = new THREE.MeshBasicMaterial({
    map: tex.mist,
    color: neonHex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const residual = new THREE.Mesh(_planeGeo, residualMat);
  residual.rotation.x = -Math.PI / 2;
  residual.position.y = 0.01;
  residual.scale.setScalar(1.5);
  group.add(residual);
  disposables.push(residualMat);

  // --- Dual sharp shock rings ---
  const shockSpecs = lowQ
    ? [{ delayMs: 0, lifeMs: 320, start: 0.8, end: 5.5, peak: 0.95 }]
    : [
      { delayMs: 0, lifeMs: 300, start: 0.7, end: 5.2, peak: 1.0 },
      { delayMs: 70, lifeMs: 480, start: 1.0, end: 8.0, peak: 0.65 },
      { delayMs: 160, lifeMs: 700, start: 1.3, end: 10.5, peak: 0.35 },
    ];
  /** @type {{ mesh: THREE.Mesh, mat: THREE.MeshBasicMaterial, delayMs: number, lifeMs: number, start: number, end: number, peak: number }[]} */
  const shocks = [];
  for (const spec of shockSpecs) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex.foamRing,
      color: hotFlash,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(_planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.02;
    mesh.scale.setScalar(spec.start);
    group.add(mesh);
    shocks.push({ mesh, mat, ...spec });
    disposables.push(mat);
  }

  // --- Hollow flared water crown (replaces tall sightline-blocking center geyser;
  //     capped at 1.4-1.9 m tall with open center void so falling camera sees cart breakup) ---
  const geyserSeed = Math.random() * 80;
  const geyserBaseCol = _deepFoam.clone().lerp(neonCol, 0.25);
  const geyserRimCol = _sunsetRim.clone().lerp(neonCol, 0.32);
  const geyserMat = makeWaterPlumeMaterial(geyserBaseCol, geyserRimCol, geyserSeed, 1);
  const geyser = new THREE.Mesh(_splashCrownGeo, geyserMat);
  geyser.name = "waterDeathGeyser";
  geyser.position.y = 0.02;
  geyser.scale.set(1.15, 0.22, 1.15);
  group.add(geyser);
  disposables.push(geyserMat);

  // --- Directional spray fans angled outward/upward (NormalBlending for golden-hour contrast) ---
  const plumeCount = lowQ ? 3 : 6;
  const sprayTintLit = _sunlitSpray.clone().lerp(neonCol, 0.26);
  const sprayTintShadow = _shadowSpray.clone().lerp(neonCol, 0.22);
  /** @type {{ sprite: THREE.Sprite, mat: THREE.SpriteMaterial, delayMs: number, lifeMs: number, peakH: number, peakW: number, baseX: number, baseZ: number, outVx: number, outVz: number }[]} */
  const plumes = [];
  for (let i = 0; i < plumeCount; i += 1) {
    const a = (i / plumeCount) * Math.PI * 2 + Math.random() * 0.3;
    const r = 0.85 + Math.random() * 0.35;
    const mat = new THREE.SpriteMaterial({
      map: tex.spray,
      color: i % 2 === 0 ? sprayTintLit : sprayTintShadow,
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.center.set(0.5, 0);
    sprite.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
    sprite.scale.set(0.5, 0.25, 1);
    group.add(sprite);
    plumes.push({
      sprite,
      mat,
      delayMs: 30 + i * 20,
      lifeMs: 560 + Math.random() * 240,
      peakH: (1.35 + Math.random() * 0.55) * (reduced ? 0.78 : 1),
      peakW: 0.65 + Math.random() * 0.45,
      baseX: Math.cos(a) * r,
      baseZ: Math.sin(a) * r,
      outVx: Math.cos(a) * (1.8 + Math.random() * 1.4) * (reduced ? 0.65 : 1),
      outVz: Math.sin(a) * (1.8 + Math.random() * 1.4) * (reduced ? 0.65 : 1),
    });
    disposables.push(mat);
  }

  // --- Delayed foam boil (soft ring + drifting boil sprites) ---
  const boilMat = new THREE.MeshBasicMaterial({
    map: tex.foamRing,
    color: _foamWhite,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const boil = new THREE.Mesh(_planeGeo, boilMat);
  boil.rotation.x = -Math.PI / 2;
  boil.position.y = 0.04;
  boil.scale.setScalar(1);
  group.add(boil);
  disposables.push(boilMat);

  const boilSpriteCount = lowQ ? 3 : 7;
  /** @type {{ sprite: THREE.Sprite, mat: THREE.SpriteMaterial, vx: number, vz: number, startS: number, endS: number, delayMs: number, lifeMs: number }[]} */
  const boilSprites = [];
  for (let i = 0; i < boilSpriteCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const mat = new THREE.SpriteMaterial({
      map: tex.mist,
      color: i % 2 === 0 ? _foamWhite : _deepFoam,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const startS = 0.4 + Math.random() * 0.35;
    sprite.scale.setScalar(startS);
    sprite.position.set(Math.cos(a) * 0.3, 0.08, Math.sin(a) * 0.3);
    group.add(sprite);
    boilSprites.push({
      sprite,
      mat,
      vx: Math.cos(a) * (0.5 + Math.random() * 1.4),
      vz: Math.sin(a) * (0.5 + Math.random() * 1.4),
      startS,
      endS: startS * (2.6 + Math.random() * 2),
      delayMs: 180 + Math.random() * 160,
      lifeMs: 700 + Math.random() * 350,
    });
    disposables.push(mat);
  }

  // --- Bubble churn (soft points rising + spreading) ---
  const bubbleCount = lowQ ? 12 : 24;
  const bubblePositions = new Float32Array(bubbleCount * 3);
  const bubbleVel = [];
  for (let i = 0; i < bubbleCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 1.6;
    bubblePositions[i * 3 + 0] = Math.cos(a) * r;
    bubblePositions[i * 3 + 1] = 0.06 + Math.random() * 0.12;
    bubblePositions[i * 3 + 2] = Math.sin(a) * r;
    bubbleVel.push({
      x: Math.cos(a) * (0.5 + Math.random() * 1.1),
      y: 0.25 + Math.random() * 0.55,
      z: Math.sin(a) * (0.5 + Math.random() * 1.1),
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 4 + Math.random() * 6,
    });
  }
  const bubbleGeo = new THREE.BufferGeometry();
  bubbleGeo.setAttribute("position", new THREE.BufferAttribute(bubblePositions, 3));
  const bubbleMat = new THREE.PointsMaterial({
    map: tex.bubble,
    color: 0xfff6e8,
    size: lowQ ? 0.14 : 0.2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bubbles = new THREE.Points(bubbleGeo, bubbleMat);
  group.add(bubbles);
  disposables.push(bubbleMat, bubbleGeo);

  // --- Velocity-aligned water-ejected spray arcs (InstancedMesh, thin sunlit + 30% reflected neon rim) ---
  const sprayCount = tier === "low" ? 12 : tier === "medium" ? 20 : tier === "ultra" ? 40 : 28;
  const sprayMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprayMesh = new THREE.InstancedMesh(_waterStreakGeo, sprayMat, sprayCount);
  sprayMesh.name = "waterDeathSprayArcs";
  sprayMesh.frustumCulled = false;
  /** @type {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number, neonMix: number }[]} */
  const sprayItems = [];
  for (let i = 0; i < sprayCount; i += 1) {
    const a = (i / sprayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    // * Outward/upward fan angles (25-58 deg) keep the center sightline clear.
    const elev = 0.44 + Math.random() * 0.58;
    const speed = (4.4 + Math.random() * 6.8) * (reduced ? 0.78 : 1);
    sprayItems.push({
      x: Math.cos(a) * (0.55 + Math.random() * 0.35),
      y: 0.12,
      z: Math.sin(a) * (0.55 + Math.random() * 0.35),
      vx: Math.cos(a) * Math.cos(elev) * speed,
      vy: Math.sin(elev) * speed + 1.8,
      vz: Math.sin(a) * Math.cos(elev) * speed,
      w: 0.72 + Math.random() * 0.55,
      neonMix: 0.25 + Math.random() * 0.1,
    });
    _arcMat.makeScale(0.001, 0.001, 0.001);
    sprayMesh.setMatrixAt(i, _arcMat);
    sprayMesh.setColorAt(i, hotFlash);
  }
  sprayMesh.instanceMatrix.needsUpdate = true;
  if (sprayMesh.instanceColor) sprayMesh.instanceColor.needsUpdate = true;
  group.add(sprayMesh);
  disposables.push(sprayMat, sprayMesh);

  // --- Downwind mist sheets (NormalBlending so golden-hour silhouettes never fog out) ---
  const steamCount = lowQ ? 2 : 5;
  /** @type {{ sprite: THREE.Sprite, mat: THREE.SpriteMaterial, vx: number, vy: number, vz: number, startS: number, endS: number, delayMs: number, lifeMs: number }[]} */
  const steams = [];
  for (let i = 0; i < steamCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const mat = new THREE.SpriteMaterial({
      map: tex.mist,
      color: i % 2 === 0 ? _sunlitSpray : _shadowSpray,
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const startS = 0.5 + Math.random() * 0.4;
    sprite.scale.setScalar(startS);
    sprite.position.set(Math.cos(a) * 0.6, 0.15, Math.sin(a) * 0.6);
    group.add(sprite);
    steams.push({
      sprite,
      mat,
      vx: Math.cos(a) * (0.3 + Math.random() * 0.5),
      vy: 0.45 + Math.random() * 0.65,
      vz: Math.sin(a) * (0.3 + Math.random() * 0.5),
      startS,
      endS: startS * (2.6 + Math.random() * 1.6),
      delayMs: 180 + Math.random() * 180,
      lifeMs: 800 + Math.random() * 400,
    });
    disposables.push(mat);
  }

  // --- Secondary surface foam ring cascade (white, non-neon) ---
  const foamCascadeSpecs = lowQ
    ? []
    : [
      { delayMs: 120, lifeMs: 900, start: 1.2, end: 7.5, peak: 0.4 },
      { delayMs: 280, lifeMs: 1100, start: 1.8, end: 10.0, peak: 0.22 },
    ];
  /** @type {{ mesh: THREE.Mesh, mat: THREE.MeshBasicMaterial, delayMs: number, lifeMs: number, start: number, end: number, peak: number }[]} */
  const foamCascades = [];
  for (const spec of foamCascadeSpecs) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex.foamRing,
      color: _foamWhite,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(_planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.035;
    mesh.scale.setScalar(spec.start);
    group.add(mesh);
    foamCascades.push({ mesh, mat, ...spec });
    disposables.push(mat);
  }

  scene.add(group);
  const durationMs = 1400;
  const boilDelayMs = 180;

  addEffect({
    step(now, dt) {
      const elapsed = Math.max(0, now - startMs);
      const t = Math.min(1, elapsed / durationMs);
      const eased = easeOutCubic(t);

      // Brief waterline impact flash (gated to 0 when impactFlashesEnabled === false).
      const flashT = Math.min(1, elapsed / 160);
      if (!flashesOn || flashT >= 1) {
        bloomMat.opacity = 0;
        bloom.visible = false;
      } else {
        const flashIn = Math.min(1, elapsed / 45);
        bloomMat.opacity = (reduced ? 0.28 : 0.52) * flashIn * Math.max(0, 1 - flashT * flashT);
        bloom.visible = bloomMat.opacity > 0.001;
        bloom.scale.setScalar(1.0 + easeOutCubic(flashT) * 3.6);
      }

      // Residual heat sheet (suppressed when impactFlashesEnabled === false).
      if (!flashesOn) {
        residualMat.opacity = 0;
        residual.visible = false;
      } else {
        residual.scale.setScalar(1.4 + eased * 5.2);
        residualMat.opacity = (reduced ? 0.16 : 0.28) * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - t * 0.3);
        residual.visible = residualMat.opacity > 0.001;
      }

      // Shock rings (softened when impactFlashesEnabled === false).
      const shockScale = flashesOn ? (reduced ? 0.55 : 0.78) : 0.22;
      for (const s of shocks) {
        const local = (elapsed - s.delayMs) / s.lifeMs;
        if (local < 0 || local >= 1) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        const e = easeOutQuart(lt);
        s.mesh.scale.setScalar(s.start + (s.end - s.start) * e);
        s.mat.opacity = s.peak * shockScale * (1 - lt) * (1 - lt * 0.3);
      }

      // Hollow flared water crown (1.4-1.9 m tall, open center void for fall camera sightline).
      const gLocal = (elapsed - 20) / 760;
      if (gLocal < 0 || gLocal >= 1) {
        geyser.visible = false;
      } else {
        geyser.visible = true;
        const gT = Math.min(1, Math.max(0, gLocal));
        const gRise = gT < 0.26 ? easeOutCubic(gT / 0.26) : Math.max(0, 1 - (gT - 0.26) / 0.74);
        const gRad = 1.15 + easeOutQuart(gT) * (reduced ? 0.85 : 1.2);
        const gH = (0.22 + gRise * 1.10) * (reduced ? 0.8 : 1);
        geyser.scale.set(gRad, gH, gRad);
        geyserMat.uniforms.uProgress.value = gT;
        geyserMat.uniforms.uOpacity.value = 0.88 * gRise;
      }

      // Outward/upward directional spray fans (NormalBlending).
      for (const p of plumes) {
        const local = (elapsed - p.delayMs) / p.lifeMs;
        if (local < 0 || local >= 1) {
          p.sprite.visible = false;
          continue;
        }
        p.sprite.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        const rise = lt < 0.3 ? lt / 0.3 : 1 - (lt - 0.3) / 0.7;
        p.sprite.scale.set(p.peakW * (0.6 + rise * 0.75), 0.18 + rise * p.peakH, 1);
        p.sprite.position.set(
          p.baseX + p.outVx * lt * 0.7,
          0.03 + rise * 0.22,
          p.baseZ + p.outVz * lt * 0.7,
        );
        p.mat.opacity = 0.78 * rise;
      }

      // Foam boil ring (delayed).
      const boilT = Math.min(1, Math.max(0, (elapsed - boilDelayMs) / (durationMs - boilDelayMs)));
      boilMat.opacity = 0.6 * Math.sin(Math.min(1, boilT) * Math.PI);
      boil.visible = elapsed >= boilDelayMs && boilMat.opacity > 0.001;
      boil.scale.setScalar(1 + boilT * 8.2);

      // Boil sprites.
      const boilDrag = Math.exp(-1.4 * dt);
      for (const b of boilSprites) {
        const local = (elapsed - b.delayMs) / b.lifeMs;
        if (local < 0 || local >= 1) {
          b.sprite.visible = false;
          continue;
        }
        b.sprite.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        b.sprite.position.x += b.vx * dt;
        b.sprite.position.z += b.vz * dt;
        b.sprite.position.y = 0.08 + lt * 0.25;
        b.vx *= boilDrag;
        b.vz *= boilDrag;
        const sc = b.startS + (b.endS - b.startS) * easeOutCubic(lt);
        b.sprite.scale.setScalar(sc);
        b.mat.opacity = 0.5 * Math.sin(Math.min(1, lt) * Math.PI);
      }

      // Downwind mist.
      const steamDrag = Math.exp(-0.8 * dt);
      const windScale = reduced ? 0.4 : 0.95;
      for (const s of steams) {
        const local = (elapsed - s.delayMs) / s.lifeMs;
        if (local < 0 || local >= 1) {
          s.sprite.visible = false;
          continue;
        }
        s.sprite.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        s.sprite.position.x += (s.vx + SUNDIAL_WIND_X * windScale) * dt;
        s.sprite.position.y += s.vy * dt;
        s.sprite.position.z += (s.vz + SUNDIAL_WIND_Z * windScale) * dt;
        s.vx *= steamDrag;
        s.vz *= steamDrag;
        const sc = s.startS + (s.endS - s.startS) * easeOutCubic(lt);
        s.sprite.scale.setScalar(sc);
        s.mat.opacity = 0.36 * Math.sin(Math.min(1, lt) * Math.PI);
      }

      // White foam cascade rings.
      for (const f of foamCascades) {
        const local = (elapsed - f.delayMs) / f.lifeMs;
        if (local < 0 || local >= 1) {
          f.mesh.visible = false;
          continue;
        }
        f.mesh.visible = true;
        const lt = Math.min(1, Math.max(0, local));
        const e = easeOutQuart(lt);
        f.mesh.scale.setScalar(f.start + (f.end - f.start) * e);
        f.mat.opacity = f.peak * (1 - lt) * (1 - lt * 0.35);
      }

      // Bubbles with slight lateral wobble.
      const pos = bubbleGeo.attributes.position;
      for (let i = 0; i < bubbleVel.length; i += 1) {
        const v = bubbleVel[i];
        v.wobble += v.wobbleSpeed * dt;
        pos.array[i * 3 + 0] += (v.x + Math.sin(v.wobble) * 0.15) * dt;
        pos.array[i * 3 + 1] += v.y * dt;
        pos.array[i * 3 + 2] += (v.z + Math.cos(v.wobble * 0.9) * 0.15) * dt;
      }
      pos.needsUpdate = true;
      bubbleMat.opacity = 0.85 * Math.sin(boilT * Math.PI);

      // Velocity-aligned neon/foam spray arcs erupting from the depth charge.
      const sprayT = Math.min(1, elapsed / 920);
      if (sprayT >= 1) {
        sprayMesh.visible = false;
      } else {
        sprayMesh.visible = true;
        const sprayFade = Math.max(0, 1 - sprayT * sprayT);
        for (let i = 0; i < sprayItems.length; i += 1) {
          const s = sprayItems[i];
          s.vy -= 18 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.z += s.vz * dt;
          if (s.y < 0.02 && s.vy < 0) {
            s.y = 0.02;
            s.vy *= -0.22;
            s.vx *= 0.65;
            s.vz *= 0.65;
          }
          const spd = Math.hypot(s.vx, s.vy, s.vz);
          if (spd > 1e-4) {
            _arcDir.set(s.vx / spd, s.vy / spd, s.vz / spd);
            _arcQuat.setFromUnitVectors(_upAxis, _arcDir);
          } else {
            _arcQuat.identity();
          }
          const len = Math.min(1.15, Math.max(0.16, spd * 0.075)) * (0.45 + 0.55 * sprayFade);
          const w = s.w * (0.42 + 0.58 * sprayFade);
          _arcPos.set(s.x, s.y, s.z);
          _arcScale.set(w, len, w);
          _arcMat.compose(_arcPos, _arcQuat, _arcScale);
          sprayMesh.setMatrixAt(i, _arcMat);
          _arcCol.copy(_foamWhite).lerp(hotFlash, s.neonMix * (1 - sprayT * 0.35));
          sprayMesh.setColorAt(i, _arcCol);
        }
        sprayMesh.instanceMatrix.needsUpdate = true;
        if (sprayMesh.instanceColor) sprayMesh.instanceColor.needsUpdate = true;
        sprayMat.opacity = 0.98 * sprayFade;
      }

      return t < 1;
    },
    teardown() {
      scene.remove(group);
      for (const d of disposables) d.dispose?.();
    },
  });
}

/**
 * Per-frame driver: detects falling carts crossing the waterline (spawning entry
 * splashes) and advances all live effects. No-ops instantly when the active level
 * has no water. Call once per rendered frame.
 *
 * @param {any[]} allCarts Slot carts (entries may be null).
 * @param {number} now Current time in milliseconds (performance.now() clock).
 * @param {number} dt Frame delta in seconds.
 * @returns {void}
 */
export function updateWaterDeathFx(allCarts, now, dt) {
  if (!env) return;
  const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;

  // * Drive ocean-plane ripple distortion uniforms & pooled secondary splashes every frame.
  flushDelayedRipples(now);
  updateRippleUniforms(now);
  updateSecondaryPool(now, safeDt);

  const visualOffset = CONFIG.cart.visualOffset;
  for (let i = 0; i < (allCarts?.length ?? 0); i += 1) {
    const cart = allCarts[i];
    if (!cart?.mesh) continue;
    if (!cart.mesh.visible) {
      cart._waterFxLastY = undefined;
      continue;
    }
    const bodyY = cart.mesh.position.y - visualOffset;
    const lastY = cart._waterFxLastY;
    cart._waterFxLastY = bodyY;
    if (lastY == null) continue;
    const drop = lastY - bodyY;
    // Downward waterline crossing at falling speed — teleports (respawns, sudden-death
    // spectator parking) jump farther than any real fall can in one frame.
    if (lastY >= env.waterY && bodyY < env.waterY && drop > 0 && drop < TELEPORT_JUMP_M) {
      const vy = drop / Math.max(safeDt, 1 / 240);
      if (vy > 2.5) {
        spawnSplash(cart.mesh.position.x, cart.mesh.position.z, Math.min(1, (vy - 2.5) / 16));
      }
    }
  }

  for (let i = active.length - 1; i >= 0; i -= 1) {
    if (!active[i].step(now, safeDt)) {
      active[i].teardown();
      active.splice(i, 1);
    }
  }
}

/** @type {THREE.Group | null} */
let _programWarmupGroup = null;

/**
 * Parks a live ripple-overlay ShaderMaterial in the scene (invisible —
 * renderer.compile() traverses invisible objects, render skips them).
 *
 * Splash teardowns dispose their materials; at refcount zero three.js deletes the
 * GL program, so the next water death recompiles the ripple shader synchronously —
 * a mid-round hitch. The anchor keeps the program referenced forever. The splash's
 * sprite/points/basic archetypes are covered by the shatter warmup (shared program
 * cache); only the ripple shader source is unique to this module.
 *
 * @param {THREE.Scene} scene
 * @returns {void}
 */
export function installWaterFxProgramWarmup(scene) {
  if (!scene) return;
  if (_programWarmupGroup) {
    if (_programWarmupGroup.parent !== scene) scene.add(_programWarmupGroup);
    return;
  }
  const tex = getWaterTextures();
  const group = new THREE.Group();
  group.name = "waterFxProgramWarmup";
  group.visible = false;
  group.position.set(0, -500, 0);

  // 1. Expanding caustic ripple overlay ShaderMaterial.
  _tmpColor.setHex(0xc8e8ff);
  group.add(new THREE.Mesh(_planeGeo, makeRippleOverlayMaterial(false, 1, _tmpColor)));

  // 2. Aerated water-plume / flared splash-crown ShaderMaterial (single program via uMode).
  group.add(new THREE.Mesh(
    _geyserColumnGeo,
    makeWaterPlumeMaterial(_deepFoam, _sunsetRim, 0, 1),
  ));

  // 3. InstancedMesh velocity-aligned water arcs (MeshBasicMaterial + instanceColor, toneMapped: false).
  const warmArcs = new THREE.InstancedMesh(_waterStreakGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), 1);
  warmArcs.setMatrixAt(0, new THREE.Matrix4());
  warmArcs.setColorAt(0, _foamWhite);
  group.add(warmArcs);

  // 4. Frothy mist + directional spray fan sprite + foam ring plane archetypes (NormalBlending).
  group.add(new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex.mist,
    transparent: true,
    depthWrite: false,
  })));
  group.add(new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex.spray,
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
  })));
  group.add(new THREE.Mesh(_planeGeo, new THREE.MeshBasicMaterial({
    map: tex.foamRing,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })));

  _programWarmupGroup = group;
  scene.add(group);
}
