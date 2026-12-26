// waterDeathFx.js — splash + underwater-detonation VFX (plus procedural splash/boom
// audio via sfxSynth) for arenas with a water plane (Sundial Station).
// Client-local, no physics, no network traffic.
//
// The ocean plane is OPAQUE, so nothing can literally render below it — every
// "underwater" read is faked just above the surface, which is also how a detonation
// under water looks from above: a bloom of light through the surface, a foam boil,
// and bubbles. Two pieces:
//
//   1. Entry splash — a cart crossing the waterline kicks up a hollow crown,
//      breaking spray, foam and ballistic droplets. Detected from client meshes.
//   2. Depth burst — called by cartShatter when a cart explodes below the waterline:
//      hot neon bloom through the surface, dual shock rings, geyser spray column,
//      delayed surface foam, and rising bubble churn. cartShatter also clamps
//      its own core/ring explosion to the surface so the two read as one event.
//
// Lifecycle mirrors cartShatter: shared geometries/textures live at module level;
// per-effect materials/geometries are created on spawn and disposed when the effect
// ends. The level registers the environment in its init and clears it in dispose(),
// which also tears down any effects still running.

import { staticTextureContext } from "../graphics/staticTextureContext.js";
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

// Local presentation controls. Gravity is in m/s² and only affects the splash.
const WATER_SPLASH = {
  scale: 1,
  opacity: 0.94,
  gravity: 19.5,
  streakSeconds: 0.042,
  rippleOpacity: 0.24,
  // Cart breakup only. Increase the radius and ballistic height independently
  // of the entry splash, pooled debris, and additive light at the center.
  deathSpread: 1.45,
  deathHeight: 1.55,
};

const MAX_ACTIVE_EFFECTS = 16; // hard cap — splash + overlays + burst layers can stack
const TELEPORT_JUMP_M = 8; // per-frame Y jump larger than this is a respawn, not a fall

// ---------------------------------------------------------------------------
// Deterministic PRNG + shared procedural textures + geometries (never disposed)
// ---------------------------------------------------------------------------

/**
 * Mulberry32 PRNG so foam and spray textures stay repeatable.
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

function whitePixel() {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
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
  const ctx = staticTextureContext(canvas);
  if (!ctx) return whitePixel();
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

/** Stamp an aerated foam ring or a patch of broken foam onto the water. */
function makeFoamTexture(ring) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = staticTextureContext(canvas);
  if (!ctx) return whitePixel();
  const rand = createSeededRandom(ring ? 0x50a11a : 0xf0a35);
  // A thin, continuous leading edge holds up when viewed from a distance.
  if (ring) {
    const g = ctx.createRadialGradient(64, 64, 27, 64, 64, 53);
    g.addColorStop(0, "rgba(124,175,187,0)");
    g.addColorStop(0.58, "rgba(176,219,229,0.48)");
    g.addColorStop(0.72, "rgba(255,249,225,0.92)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  // Cut holes in overlapping foam islands, then pick out individual bubble rims.
  for (let i = 0; i < 230; i++) {
    const a = rand() * Math.PI * 2;
    const r = ring ? 42 + 3.5 * Math.sin(9 * a) + (rand() - 0.5) * 14 : 44 * Math.sqrt(rand());
    const x = 64 + r * Math.cos(a), y = 64 + r * Math.sin(a);
    const cutout = i >= 88 && i < 155;
    const radius = i < 88 ? 2 + rand() * (ring ? 3 : 7) : 0.8 + rand() * (cutout ? 3.8 : 1.9);
    ctx.globalCompositeOperation = cutout ? "destination-out" : "source-over";
    ctx.fillStyle = i < 88 ? "rgba(202,229,230,0.46)" : "rgba(255,252,231,0.92)";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A fan of tapered jets with broken tips, anchored at the sprite's bottom. */
function makeSprayStreakTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 128;
  const ctx = staticTextureContext(canvas);
  if (!ctx) return whitePixel();
  const rand = createSeededRandom(0x597a71);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "#fff6d7");
  grad.addColorStop(0.42, "rgba(250,255,255,0.86)");
  grad.addColorStop(0.8, "rgba(157,207,221,0.47)");
  grad.addColorStop(1, "rgba(148,196,217,0)");
  // Broken, diverging strands and detached beads. Leave transparent gaps at
  // different heights so repeated fans never read as a row of straight jets.
  for (let i = 0; i < 28; i++) {
    const side = rand() * 2 - 1;
    const foot = 48 + (rand() - 0.5) * 44;
    const tip = 48 + side * 40;
    const y = 4 + rand() ** 1.5 * 77 + Math.abs(side) * 12;
    const width = 1.5 + rand() * 4.5;
    const phase = rand() * Math.PI * 2;
    ctx.fillStyle = grad;
    for (let row = 122; row > y; row -= 1.8 + rand() * 2) {
      const t = (122 - row) / (122 - y);
      if (rand() < t * t * .54) continue;
      const x = foot + (tip - foot) * t + Math.sin(phase + t * 10) * 2.4;
      const r = (width * (1 - t) + 1.25) * (.45 + rand() * .85);
      ctx.beginPath();
      ctx.arc(x + rand() * 3 - 1.5, row, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// * Lazy textures — module-level canvas work breaks Node test imports
// * (no document / getContext("2d") === null). Built on first splash/burst or warmup.
/** @type {{
 *   foamRing: THREE.Texture,
 *   bloom: THREE.Texture,
 *   spray: THREE.Texture,
 *   bubble: THREE.Texture,
 *   foamSheet: THREE.Texture,
 * } | null} */
let _tex = null;

/**
 * @returns {{
 *   foamRing: THREE.Texture,
 *   bloom: THREE.Texture,
 *   spray: THREE.Texture,
 *   bubble: THREE.Texture,
 *   foamSheet: THREE.Texture,
 * }}
 */
function getWaterTextures() {
  if (_tex) return _tex;
  if (typeof document === "undefined") {
    const fallback = whitePixel();
    _tex = {
      foamRing: fallback,
      bloom: fallback,
      spray: fallback,
      bubble: fallback,
      foamSheet: fallback,
    };
    return _tex;
  }
  _tex = {
    foamRing: makeFoamTexture(true),
    bloom: makeSoftDiscTexture(64, {
      inner: "rgba(255,255,255,1)",
      mid: "rgba(255,255,255,0.5)",
      outer: "rgba(255,255,255,0.04)",
    }),
    spray: makeSprayStreakTexture(),
    bubble: makeSoftDiscTexture(32, {
      inner: "rgba(122,181,204,0.24)",
      mid: "rgba(187,229,242,0.49)",
      outer: "rgba(255,247,223,0.95)",
    }),
    foamSheet: makeFoamTexture(false),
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
    new THREE.Vector2(0.87, 0.22),
    new THREE.Vector2(0.94, 0.48),
    new THREE.Vector2(1.03, 0.76),
    new THREE.Vector2(1.14, 1.02),
    new THREE.Vector2(1.27, 1.15),
  ];
  return new THREE.LatheGeometry(pts, 56);
}

// The rounded head catches the sun. The tapered tail fades to cool seawater.
// Shared by both renderers, including the pooled debris splashes.
function buildWaterStreakGeometry() {
  const geo = new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.5),
    new THREE.Vector2(0.028, -0.12),
    new THREE.Vector2(0.052, 0.2),
    new THREE.Vector2(0.04, 0.4),
    new THREE.Vector2(0, 0.5),
  ], 6);
  const colors = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4), 4);
  for (let i = 0; i < colors.count; i++) {
    const y = geo.attributes.position.getY(i);
    const head = THREE.MathUtils.smoothstep(y, -0.18, 0.4);
    colors.setXYZW(i, 0.24 + 1.12 * head, 0.54 + 0.68 * head, 0.68 + 0.34 * head,
      THREE.MathUtils.smoothstep(y, -0.5, 0.14));
  }
  geo.setAttribute("color", colors);
  return geo;
}

function makeSprayMaterial() {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: WATER_SPLASH.opacity,
    blending: THREE.NormalBlending,
    depthWrite: false,
    toneMapped: false,
  });
}

function makeBubbleMaterial(lowQ) {
  return new THREE.PointsMaterial({
    map: getWaterTextures().bubble,
    color: 0xfff6e8,
    size: lowQ ? 0.14 : 0.2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    blending: THREE.NormalBlending,
    depthWrite: false,
  });
}

const _planeGeo = new THREE.PlaneGeometry(1, 1);

// Single-sided sheets avoid a second transparent draw for every foam layer.
// Local +Z points up after the plane's quarter turn about X.
function surfaceSheet(material, disposables = null, divisions = 6) {
  const geometry = new THREE.PlaneGeometry(1, 1, divisions, divisions);
  const positions = geometry.attributes.position;
  if (positions instanceof THREE.BufferAttribute) positions.setUsage(THREE.DynamicDrawUsage);
  disposables?.push(geometry);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function followSurface(mesh, centerLift) {
  if (!mesh.visible || !env?.surfaceLift) return;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld.elements;
  if (Math.abs(m[9]) < 1e-6) return;
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), v = pos.getY(i);
    const x = m[0]*u + m[4]*v + m[12], z = m[2]*u + m[6]*v + m[14];
    pos.setZ(i, (env.surfaceLift(x, z) - centerLift) / m[9]);
  }
  pos.needsUpdate = true;
}

function followSwell(group, waterY) {
  if (!env?.surfaceLift) return;
  const { x, z } = group.position;
  const lift = env.surfaceLift(x, z);
  group.position.y = waterY + lift + 0.075;
  for (const mesh of group.children) {
    if (mesh.geometry instanceof THREE.PlaneGeometry) followSurface(mesh, lift);
  }
}
const _splashCrownGeo = buildSplashCrownGeometry();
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
const _sunsetRim = new THREE.Color(0xffcca0);
const _foamWhite = new THREE.Color(0xfff6ec);
const _deepFoam = new THREE.Color(0x70a7b9);
const _sunlitSpray = new THREE.Color(0xfff0db);
const _shadowSpray = new THREE.Color(0x93bacb);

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
    displaced.y += (lobes * 0.16 - 0.16) * h;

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
    vec2 flowUv = vec2(vUv.x * mix(43.0, 49.0, uMode) + uSeed * 0.3, vUv.y * 5.2 - uProgress * 6.8);
    float froth = waterFroth(flowUv);
    float fine = waterFroth(flowUv * 3.6 + vec2(2.1, -uProgress * 3.6));
    float ribbons = 0.55 + 0.45 * sin(vUv.x * 6.2831853 * mix(8.0, 10.0, uMode) + froth * 3.2 + uSeed);
    float body = clamp(smoothstep(0.14, 0.92, froth * 0.58 + fine * 0.38 + ribbons * 0.22 + vCrest * 0.12), 0.0, 1.0);

    // * Lacy breaking top edge + soft waterline base blend (zero hard cylinder rim).
    float topCutoff = 0.26 + 0.48 * body + 0.29 * vCrest - 0.25 * uProgress;
    float topMask = 1.0 - smoothstep(topCutoff - 0.05, topCutoff + 0.02, vUv.y);
    float baseMask = smoothstep(0.0, 0.095, vUv.y);
    float threshold = 0.08 + 0.42 * vUv.y + 0.46 * uProgress;
    float erode = smoothstep(threshold - 0.08, threshold + 0.08, body * 0.63 + fine * 0.37);
    float mask = topMask * baseMask * erode;
    if (mask < 0.01) discard;

    // * Aerated white-foam crests + golden-sunset / neon Fresnel rim glint.
    float foamCap = smoothstep(0.45, 0.92, vUv.y) * 0.45 + smoothstep(0.55, 0.88, body) * 0.55;
    vec3 col = mix(uBaseColor, vec3(1.0, 0.98, 0.95), clamp(foamCap * 0.72, 0.0, 0.85));
    col = mix(col, uRimColor * 1.35, clamp(fresnel * 0.78 + uMode * 0.18, 0.0, 0.92));
    col = min(col * (0.95 + fresnel * 0.55), vec3(2.2));

    float alpha = clamp(mask * uOpacity * (0.34 + fresnel * 0.44 + foamCap * 0.30), 0.0, 0.96);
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
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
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
  const opacity = WATER_SPLASH.rippleOpacity * (0.5 + 0.5 * intensity);
  const tsl = getWebGpuTsl();
  if (tsl?.createWaterRippleOverlayTsl) {
    return tsl.createWaterRippleOverlayTsl(lowQ, opacity, color);
  }
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    uniforms: {
      uProgress: { value: 0 },
      uIntensity: { value: opacity },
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
          float width = 0.012 + i * 0.004 + phase * 0.009;
          float crest = exp(-band * band / (width * width));
          // * Trailing half-crest for thickness (mul, not pow — avoids undefined pow(neg, 2.0)).
          float trailOff = band - width * 1.4;
          float trail = exp(-(trailOff * trailOff) / (width * width * 2.5)) * 0.35;
          rings = max(rings, (crest + trail) * (1.0 - phase) * (1.0 - i * 0.18));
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

        // Let the actual wave normals carry the light. Leave only thin foam crests.
        float energy = rings * 0.48 + caust * 0.78;
        float alpha = clamp(energy * uIntensity * (1.0 - uProgress), 0.0, 0.5);
        vec3 col = mix(uColor, vec3(1.0, 0.93, 0.78), min(caust, 1.0));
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
  const endScale = (6.5 + intensity * 5.5) * WATER_SPLASH.scale;

  _tmpColor.setHex(neonHex).lerp(_rippleTintColor, 0.65);

  const mat = makeRippleOverlayMaterial(lowQ, intensity, _tmpColor);

  const mesh = surfaceSheet(mat);
  mesh.position.set(x, y + 0.06, z);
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
      followSurface(mesh, 0);
      return t < 1;
    },
    teardown() {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mat.dispose();
    },
  });
}

/** @typedef {{ scene: THREE.Scene, waterY: number, waterMat?: THREE.Material | null, surfaceLift?: (x: number, z: number) => number }} WaterEnvironment */
/** @type {WaterEnvironment | null} */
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

  const dropMat = makeSprayMaterial();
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
      depthWrite: false,
    });
    const ring = surfaceSheet(ringMat, disposables, 2);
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
  chosen.scale = safeScale * WATER_SPLASH.scale * (reduced ? 0.8 : 1);
  if (Number.isFinite(neonHex)) {
    chosen.tint.setHex(/** @type {number} */ (neonHex));
    chosen.tint.lerp(_foamWhite, 0.72);
  } else {
    chosen.tint.copy(_foamWhite);
  }

  chosen.ringMat.opacity = 0;
  chosen.ring.position.set(pos.x, env.waterY + 0.065, pos.z);
  chosen.ring.scale.setScalar(0.35 * chosen.scale);
  chosen.ring.visible = true;

  chosen.plumeMat.opacity = 0;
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
 * @returns {void}
 */
function updateSecondaryPool(nowMs) {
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
    followSurface(slot.ring, 0);
    const lift = env.surfaceLift?.(slot.x, slot.z) ?? 0;
    slot.plume.position.y = waterY + lift + 0.03;
    slot.ringMat.opacity = WATER_SPLASH.opacity * 0.62 * (1 - t) * (1 - t * 0.35);

    const rise = t < 0.28 ? t / 0.28 : Math.max(0, 1 - (t - 0.28) / 0.72);
    slot.plume.scale.set(
      (0.32 + 0.38 * rise) * slot.scale,
      (0.14 + 0.72 * rise) * slot.scale,
      1,
    );
    slot.plumeMat.opacity = WATER_SPLASH.opacity * 0.68 * rise;

    const dropFade = Math.max(0, 1 - t * t);
    for (let j = 0; j < SECONDARY_DROPS_PER_SLOT; j += 1) {
      const d = slot.drops[j];
      composeDroplet(d, elapsed * 0.001, waterY + 0.02, dropFade);
      _arcMat.elements[13] += lift;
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
 * @param {WaterEnvironment | null} params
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
  if (_bubbleAnchor) {
    _bubbleAnchor.removeFromParent();
    _bubbleAnchor.geometry.dispose();
    _bubbleAnchor.material.dispose();
    _bubbleAnchor = null;
  }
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

// Use the same drifting sun as the water. Shaded spray retains a blue edge.
function sunWeight(angle) {
  const sun = env?.waterMat?.userData?.sundialOceanUniforms?.uOceanSunDir?.value;
  const alignment = sun ? sun.x * Math.cos(angle) + sun.z * Math.sin(angle)
    : Math.cos(angle - CONFIG.postFx.sunAzimuthByLevel.zanzibar);
  return 0.5 + 0.5 * alignment;
}

// Solve the flight from launch time. Changing frame rate never changes the arc.
// The drop shortens to a bead at the apex and collapses as it rejoins the sea.
function composeDroplet(drop, seconds, floor, fade) {
  const fallSpeed = WATER_SPLASH.gravity * seconds;
  const y = drop.y + (drop.vy - 0.5 * fallSpeed) * seconds;
  if (seconds <= 0 || y <= floor) {
    _arcMat.makeScale(0, 0, 0);
    return;
  }
  _arcDir.set(drop.vx, drop.vy - fallSpeed, drop.vz);
  const speed = _arcDir.length();
  if (speed > 1e-5) _arcQuat.setFromUnitVectors(_upAxis, _arcDir.divideScalar(speed));
  else _arcQuat.identity();
  const size = fade * Math.min(1, seconds * 32, (y - floor) * 5);
  const width = drop.w * size;
  const length = Math.max(0.12 * drop.w, speed * WATER_SPLASH.streakSeconds) * size;
  _arcPos.set(drop.x + drop.vx * seconds, y, drop.z + drop.vz * seconds);
  _arcScale.set(width, length, width);
  _arcMat.compose(_arcPos, _arcQuat, _arcScale);
}

/** One instanced arc batch for either the entry crown or the neon depth burst. */
function createSprayArcs(count, intensity, reduced, neon = null) {
  const mat = makeSprayMaterial();
  const mesh = new THREE.InstancedMesh(_waterStreakGeo, mat, count);
  mesh.name = neon ? "waterDeathSprayArcs" : "waterSplashArcs";
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const burst = neon && !reduced;
  const spread = burst ? WATER_SPLASH.deathSpread : 1;
  // Flight time and peak speed grow with the square root of the target height.
  const lift = burst ? Math.sqrt(WATER_SPLASH.deathHeight) : 1;
  const energy = (0.74 + 0.26 * intensity) * (reduced ? 0.75 : 1);
  let end = 0;
  const drops = Array.from({ length: count }, (_, i) => {
    const a = (i + Math.random() * 0.8) * Math.PI * 2 / count;
    const radius = (0.85 + Math.random() * 0.42) * spread;
    // A few steep jets clear the crown. Lower drops race ahead of the foam.
    const elevation = burst
      ? (i % 3 === 0 ? 1.07 + Math.random() * 0.24 : 0.52 + Math.random() * 0.52)
      : 0.55 + Math.random() * 0.76;
    const speed = energy * (6.8 + Math.random() * 2.8);
    const horizontal = speed * Math.cos(elevation) * (neon ? 1.12 : 0.9) * spread / lift;
    const vy = speed * Math.sin(elevation) * lift;
    const delay = Math.random() * 0.08;
    const y = 0.12;
    const flight = (vy + Math.sqrt(vy * vy + 2 * WATER_SPLASH.gravity * y)) / WATER_SPLASH.gravity;
    end = Math.max(end, delay + flight);
    _arcCol.copy(_deepFoam).lerp(_sunlitSpray, sunWeight(a));
    if (neon) _arcCol.lerp(neon, 0.24);
    mesh.setColorAt(i, _arcCol);
    return {
      x: Math.cos(a) * radius, y, z: Math.sin(a) * radius,
      vx: Math.cos(a) * horizontal, vy, vz: Math.sin(a) * horizontal,
      w: (0.62 + Math.random() * 0.74) * energy * lift, delay,
    };
  });
  mesh.visible = false;
  return {
    mesh,
    step(elapsed) {
      const seconds = elapsed * 0.001;
      mesh.visible = seconds < end;
      if (!mesh.visible) return;
      const fade = THREE.MathUtils.smoothstep(seconds / end, burst ? 0.44 : 0.54, 1);
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        composeDroplet(d, seconds - d.delay, 0, 1 - 0.55 * fade);
        mesh.setMatrixAt(i, _arcMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mat.opacity = WATER_SPLASH.opacity * (1 - fade);
    },
  };
}

// Keep foam horizontal on the water, even when the fall camera moves below the rim.
function createSurfaceFoam(group, count, delay, reduced, disposables, reach = 1) {
  const patches = [];
  const map = getWaterTextures().foamSheet;
  const wind = reduced ? 0.25 : 0.56;
  const patchScale = Math.sqrt(reach);
  for (let i = 0; i < count; i++) {
    const angle = (i + Math.random()) * Math.PI * 2 / count;
    const mat = new THREE.MeshBasicMaterial({
      map, color: _foamWhite, transparent: true, opacity: 0, depthWrite: false,
    });
    const mesh = surfaceSheet(mat, disposables, 2);
    mesh.rotation.set(-Math.PI / 2, 0, angle);
    mesh.visible = false;
    group.add(mesh);
    disposables.push(mat);
    patches.push({
      mesh, x: Math.cos(angle), z: Math.sin(angle), size: (0.9 + Math.random()) * patchScale,
      start: delay + Math.random() * 105, life: 750 + Math.random() * 280,
    });
  }
  return (elapsed) => {
    for (const p of patches) {
      const age = (elapsed - p.start) / p.life;
      p.mesh.visible = age > 0 && age < 1;
      if (!p.mesh.visible) continue;
      const spread = easeOutCubic(age);
      const radius = (0.74 + 1.6 * spread) * reach;
      p.mesh.position.set(p.x * radius + SUNDIAL_WIND_X * age * wind, 0.065,
        p.z * radius + SUNDIAL_WIND_Z * age * wind);
      const size = p.size * (0.5 + spread);
      p.mesh.scale.set(size, size * 0.69, 1);
      p.mesh.material.opacity = 0.78 * WATER_SPLASH.opacity * Math.sin(Math.PI * age);
    }
  };
}

/**
 * Entry splash at (x, waterY, z): multi-ring foam + spray crown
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

  const group = new THREE.Group();
  group.position.set(x, waterY + 0.04, z);
  group.scale.setScalar(WATER_SPLASH.scale);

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
      depthWrite: false,
    });
    const mesh = surfaceSheet(mat, disposables);
    mesh.scale.setScalar(spec.start);
    group.add(mesh);
    rings.push({ mesh, mat, ...spec });
    disposables.push(mat);
  }

  // --- Soft impact disc (white-blue contact flash under the cart) ---
  const discMat = new THREE.MeshBasicMaterial({
    map: tex.bloom,
    color: 0xe8f4ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const disc = surfaceSheet(discMat, disposables);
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
      color: _shadowSpray.clone().lerp(_sunlitSpray, sunWeight(a)),
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    mat.rotation = (Math.random() - 0.5) * 0.42;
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

  const count = lowQ ? 14 + Math.round(intensity * 8) : 26 + Math.round(intensity * 18);
  const drops = createSprayArcs(count, intensity, reduced);
  group.add(drops.mesh);
  disposables.push(drops.mesh.material, drops.mesh);

  // --- Sculpted flared 3D splash crown (Fresnel aerated water-sheet shader) ---
  const crownSeed = Math.random() * 60;
  const crownMat = makeWaterPlumeMaterial(_deepFoam, _sunsetRim, crownSeed, 0);
  const crownMesh = new THREE.Mesh(_splashCrownGeo, crownMat);
  crownMesh.name = "waterSplashCrown";
  crownMesh.position.y = 0.01;
  crownMesh.scale.set(0.6, 0.15, 0.6);
  group.add(crownMesh);
  disposables.push(crownMat);

  const foam = createSurfaceFoam(group, lowQ ? 2 : 5, 80, reduced, disposables);

  scene.add(group);
  const durationMs = 1150 + intensity * 250;

  addEffect({
    step(now) {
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
        ring.mat.opacity = WATER_SPLASH.opacity * ring.peak * (1 - lt) * (1 - lt * 0.4);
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
        const rise = 4 * lt * (1 - lt);
        const h = 0.15 + rise * p.peakH;
        const w = p.peakW * (0.55 + rise * 0.7) * (1 + lt * 0.35);
        p.sprite.scale.set(w, h, 1);
        p.sprite.position.set(
          p.x + p.outVx * lt * 0.65,
          0.02 + rise * 0.18,
          p.z + p.outVz * lt * 0.65,
        );
        p.mat.opacity = WATER_SPLASH.opacity * rise * (1 - lt * 0.35);
      }

      // Sculpted hollow flared 3D splash crown — caps height at 1.4–1.85 m so center stays open.
      const crownT = Math.min(1, elapsed / (560 + intensity * 140));
      if (crownT >= 1) {
        crownMesh.visible = false;
      } else {
        crownMesh.visible = true;
        const crownRise = crownT < 0.28 ? easeOutCubic(crownT / 0.28) : Math.max(0, 1 - (crownT - 0.28) / 0.72);
        const crownRadius = 0.9 + easeOutQuart(crownT) * (0.80 + intensity * 0.42);
        const crownHeight = (0.18 + crownRise * (.88 + intensity * .26)) * (reduced ? 0.8 : 1);
        crownMesh.scale.set(crownRadius, crownHeight, crownRadius);
        crownMat.uniforms.uProgress.value = crownT;
        crownMat.uniforms.uOpacity.value = WATER_SPLASH.opacity * crownRise;
      }

      foam(elapsed);
      followSwell(group, waterY);
      drops.step(elapsed);

      return t < 1;
    },
    teardown() {
      scene.remove(group);
      for (const d of disposables) d.dispose?.();
    },
  });
  spawnRippleOverlay(scene, x, waterY, z, intensity, 0xd8f0ff);
}

/**
 * Underwater-detonation surface dressing at (x, waterY, z): neon-tinted light bloom,
 * dual shock rings, geyser spray column, delayed surface foam, and rising bubble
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

  // One foam overlay shared by both pulses to keep the center clear.
  pushSurfaceRipple(x, z, 1.15, 2800);
  // * Secondary delayed pulse (shock returns to surface) — frame-driven, not setTimeout.
  scheduleSurfaceRipple(220, x, z, 0.55, 1600);
  if (active.length >= MAX_ACTIVE_EFFECTS) return;

  const group = new THREE.Group();
  group.position.set(x, waterY + 0.05, z);
  group.scale.setScalar(WATER_SPLASH.scale);

  const tier = getQualityTier();
  const flashesOn = areImpactFlashesEnabled();
  const reduced = isReducedMotionActive();
  const spread = reduced ? 1 : WATER_SPLASH.deathSpread;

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
  });
  const bloom = surfaceSheet(bloomMat, disposables);
  bloom.scale.setScalar(1.2);
  group.add(bloom);
  disposables.push(bloomMat);

  // --- Secondary wider residual heat glow ---
  const residualMat = new THREE.MeshBasicMaterial({
    map: tex.bloom,
    color: neonCol,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const residual = surfaceSheet(residualMat, disposables);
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
    });
    const mesh = surfaceSheet(mat, disposables);
    mesh.position.y = 0.02;
    mesh.scale.setScalar(spec.start);
    group.add(mesh);
    shocks.push({ mesh, mat, ...spec });
    disposables.push(mat);
  }

  // Keep the hollow sheet below 1.9 m. Detached spray carries the extra height.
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
    // Rotate the gaps on each impact. Narrow high fans alternate with wider,
    // lower fans that overtake the expanding sheet.
    const offset = Math.random();
    const a = (reduced ? 0 : geyserSeed) + (i / plumeCount) * Math.PI * 2 + offset * 0.3;
    const r = (0.85 + Math.random() * 0.35) * spread;
    const highJet = !reduced && i % 2 === 0;
    const drift = reduced ? 0.65 : (highJet ? 0.95 : spread);
    const mat = new THREE.SpriteMaterial({
      map: tex.spray,
      color: sprayTintShadow.clone().lerp(sprayTintLit, sunWeight(a)),
      transparent: true,
      opacity: 0,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    mat.rotation = (Math.random() - 0.5) * 0.42;
    sprite.center.set(0.5, 0);
    sprite.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
    sprite.scale.set(0.5, 0.25, 1);
    group.add(sprite);
    plumes.push({
      sprite,
      mat,
      delayMs: 30 + (reduced ? i * 20 : offset * (highJet ? 40 : 100)),
      lifeMs: (highJet ? 710 : 560) + Math.random() * 240,
      peakH: highJet ? (1.55 + Math.random() * 0.68) * WATER_SPLASH.deathHeight
        : (1.03 + Math.random() * 0.92) * (reduced ? 0.78 : 1),
      peakW: (0.55 + Math.random() * 0.69) * (highJet ? 0.90 : spread),
      baseX: Math.cos(a) * r,
      baseZ: Math.sin(a) * r,
      outVx: Math.cos(a) * (1.8 + Math.random() * 1.4) * drift,
      outVz: Math.sin(a) * (1.8 + Math.random() * 1.4) * drift,
    });
    disposables.push(mat);
  }

  // --- Delayed foam boil (ring + drifting foam patches) ---
  const boilMat = new THREE.MeshBasicMaterial({
    map: tex.foamRing,
    color: _foamWhite,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const boil = surfaceSheet(boilMat, disposables);
  boil.position.y = 0.04;
  boil.scale.setScalar(1);
  group.add(boil);
  disposables.push(boilMat);

  const foam = createSurfaceFoam(group, lowQ ? 3 : 7, 180, reduced, disposables, spread);

  // --- Bubble churn ---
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
  const bubbleMat = makeBubbleMaterial(lowQ);
  const bubbles = new THREE.Points(bubbleGeo, bubbleMat);
  bubbles.frustumCulled = false;
  group.add(bubbles);
  disposables.push(bubbleMat, bubbleGeo);

  const sprayCount = tier === "low" ? 12 : tier === "medium" ? 20 : tier === "ultra" ? 40 : 28;
  const drops = createSprayArcs(sprayCount, 1, reduced, neonCol);
  group.add(drops.mesh);
  disposables.push(drops.mesh.material, drops.mesh);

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
      depthWrite: false,
    });
    const mesh = surfaceSheet(mat, disposables);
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
        s.mesh.scale.setScalar((s.start + (s.end - s.start) * e) * spread);
        s.mat.opacity = s.peak * shockScale * (1 - lt) * (1 - lt * 0.3);
      }

      // Widen quickly so the camera can see the cart through the center.
      const gLocal = (elapsed - 20) / 760;
      if (gLocal < 0 || gLocal >= 1) {
        geyser.visible = false;
      } else {
        geyser.visible = true;
        const gT = Math.min(1, Math.max(0, gLocal));
        const gRise = gT < 0.26 ? easeOutCubic(gT / 0.26) : Math.max(0, 1 - (gT - 0.26) / 0.74);
        const gRad = (1.05 + easeOutQuart(gT) * (reduced ? 0.66 : 0.94)) * spread;
        const gH = reduced ? (0.22 + gRise * 1.10) * 0.8 : 0.22 + gRise * 1.25;
        geyser.scale.set(gRad, gH, gRad);
        geyserMat.uniforms.uProgress.value = gT;
        geyserMat.uniforms.uOpacity.value = WATER_SPLASH.opacity * gRise * (reduced ? 1 : 0.84);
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
        const rise = 4 * lt * (1 - lt);
        p.sprite.scale.set(p.peakW * (0.6 + rise * 0.75), 0.18 + rise * p.peakH, 1);
        p.sprite.position.set(
          p.baseX + p.outVx * lt * 0.7,
          0.03 + rise * 0.22,
          p.baseZ + p.outVz * lt * 0.7,
        );
        p.mat.opacity = WATER_SPLASH.opacity * rise;
      }

      // Foam boil ring (delayed).
      const boilT = Math.min(1, Math.max(0, (elapsed - boilDelayMs) / (durationMs - boilDelayMs)));
      boilMat.opacity = WATER_SPLASH.opacity * 0.6 * Math.sin(boilT * Math.PI);
      boil.visible = elapsed >= boilDelayMs && boilMat.opacity > 0.001;
      boil.scale.setScalar((1 + boilT * 8.2) * spread);

      foam(elapsed);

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
        f.mesh.scale.setScalar((f.start + (f.end - f.start) * e) * spread);
        f.mat.opacity = WATER_SPLASH.opacity * f.peak * (1 - lt) * (1 - lt * 0.35);
      }

      followSwell(group, waterY);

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
      bubbleMat.opacity = WATER_SPLASH.opacity * 0.85 * Math.sin(boilT * Math.PI);
      bubbles.visible = bubbleMat.opacity > 0.001;

      drops.step(elapsed);

      return t < 1;
    },
    teardown() {
      scene.remove(group);
      for (const d of disposables) d.dispose?.();
    },
  });
  spawnRippleOverlay(scene, x, waterY, z, 1.0, neonCol.getHex());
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
  updateSecondaryPool(now);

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
/** @type {THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null} */
let _bubbleAnchor = null;

// Compile the delayed bubble sprite during Sundial's existing warmup draw.
function warmBubblePipeline(group) {
  if (!env || _bubbleAnchor) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
  _bubbleAnchor = new THREE.Points(geo, makeBubbleMaterial(isLowQualityMode()));
  group.add(_bubbleAnchor);
}

/**
 * Retain the splash programs between impacts. The loading draw temporarily
 * reveals this group at zero scale so both renderers compile the live variants.
 *
 * @param {THREE.Scene} scene
 * @returns {void}
 */
export function installWaterFxProgramWarmup(scene) {
  if (!scene) return;
  if (_programWarmupGroup) {
    if (_programWarmupGroup.parent !== scene) scene.add(_programWarmupGroup);
    warmBubblePipeline(_programWarmupGroup);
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
    _splashCrownGeo,
    makeWaterPlumeMaterial(_deepFoam, _sunsetRim, 0, 1),
  ));

  // 3. Match the live vertex tint, instance color and blending.
  const warmArcs = new THREE.InstancedMesh(_waterStreakGeo, makeSprayMaterial(), 1);
  warmArcs.setMatrixAt(0, new THREE.Matrix4());
  warmArcs.setColorAt(0, _foamWhite);
  group.add(warmArcs);

  // 4. Directional spray fan and surface foam.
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
  })));

  warmBubblePipeline(group);
  _programWarmupGroup = group;
  scene.add(group);
}
