import { staticTextureContext } from "./graphics/staticTextureContext.js";
import { scatterCupProps } from "./effects/cupDebris.js";
import { eliminationBurst } from "./effects/contactFx.js";
import { bindCartJoints, solveCartJoints } from "./effects/cartRagdoll.js";
// cartShatter.js — "Shatter & Explosion" death VFX for falling carts (SHATTER-GFX-1).
//
// * Detaches a cart's visual meshes and breaks its caster joints in flight
// * (presentation only, no Rapier bodies), and spawns a shader-crafted neon-plasma
// * detonation at the cart center:
// *   1. Starburst / anamorphic impact flash + secondary aftershock pop (toneMapped: false)
// *   2. Turbulent Fresnel plasma fireball core + eroding outer ember shell (custom GLSL)
// *   3. Multi-axis radial-striation shockwave rings (horizontal + angled 3D wave, custom GLSL)
// *   4. Velocity-aligned ballistic spark needles (InstancedMesh, shaft-ricochet aware)
// *   5. Dual-tone billowing soot & inner-lit smoke plumes (procedural multi-lobe cloud texture)
// *   6. Sculpted cooling cart-scrap bars & broken neon-tube shards (InstancedMesh)
// *   7. Wide ambient neon blast halo + Cart Rave shaft-wall neon bounce flare (custom GLSL,
// *      zero dynamic PointLights -> zero arena-wide shader recompile hitches)
// *   8. Slow curling ember motes hanging after the main blast
// *
// * Shared textures/geometries live at module level; cleanup returns warmed effects to the pool.
// * Overflow effects release their own resources. Per-instance shatter-part geometries are disposed on
// * cleanup while shared source geometries (rave GLTF / procedural shared wheel+hub) are
// * left alone. Every material archetype is pre-anchored by installShatterProgramWarmup.
// * Physics sync is disabled while shattering so syncCartMeshFromPhysics leaves the root
// * pose frozen; doRespawn calls cleanupShatter to tear everything down.

import * as THREE from "three";

import { resetCartPulseScale } from "./animations.js";
import { getWebGpuTsl } from "./scene.js";
import { settingsStore } from "./stores/settingsStore.js";
import { getQualityTier } from "./utils/qualityMode.js";
import { getWaterDeathSurfaceY, spawnWaterDeathBurst, spawnSecondarySplash } from "./effects/waterDeathFx.js";

// * Tuning — kept lightweight for 60fps with 4 carts potentially shattering at once.
const SHATTER_GRAVITY = 14.0; // m/s^2 — slightly stronger than world gravity for a "juicy" fall
const SHATTER_LINEAR_SPEED_MIN = 2.5; // m/s — min outward burst speed per part
const SHATTER_LINEAR_SPEED_MAX = 6.5; // m/s — max outward burst speed per part
const SHATTER_UPWARD_BIAS = 2.0; // m/s — initial upward kick so parts lift before falling
const SHATTER_ANGULAR_SPEED_MAX = 6.0; // rad/s — max tumble rate per axis
const SHATTER_DURATION_MS = 1200; // ms — full VFX lifecycle (flash & plasma front-loaded)

const EXPLOSION_CORE_START_SCALE = 0.4;
const EXPLOSION_CORE_END_SCALE = 2.65;
const EXPLOSION_SHELL_START_SCALE = 0.58;
const EXPLOSION_SHELL_END_SCALE = 3.95;
const EXPLOSION_FLASH_PEAK_SCALE = 4.8;

const SHATTER_WALL_RESTITUTION = 0.5; // energy kept by debris bouncing off the shaft wall
const SHATTER_WALL_MAX_PENETRATION = 2.5; // m — deeper than this means the part is outside the shaft, leave it

// * Reused scratch math objects — zero per-frame allocations across potentially many parts.
const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _worldScale = new THREE.Vector3();
const _worldMat = new THREE.Matrix4();
const _outwardDir = new THREE.Vector3();
const _angVelAxis = new THREE.Vector3();
const _deltaQuat = new THREE.Quaternion();
const _instPos = new THREE.Vector3();
const _instScale = new THREE.Vector3();
const _instQuat = new THREE.Quaternion();
const _instEuler = new THREE.Euler();
const _instMat = new THREE.Matrix4();
const _sparkDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _tmpColor = new THREE.Color();
const _instColor = new THREE.Color();
const _hotWhite = new THREE.Color(0xffffff);
const _ember = new THREE.Color(0xff9238);
const _sootDark = new THREE.Color(0x161220);
const _steelDark = new THREE.Color(0x3a404d);
const _dustLight = new THREE.Color(0xd8d2b0);
const _dustMid = new THREE.Color(0xb8af88);
const _tileOffWhite = new THREE.Color(0xdfd9be);
const _tileCardboard = new THREE.Color(0xb49f78);
const _nightVapor = new THREE.Color(0x4a6aa8);

// ---------------------------------------------------------------------------
// Deterministic seeded PRNG for procedural canvas textures
// ---------------------------------------------------------------------------

/**
 * Simple Mulberry32 PRNG so procedural explosion textures are repeatable across runs.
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

// ---------------------------------------------------------------------------
// Shared procedural textures + geometries (never disposed)
// ---------------------------------------------------------------------------

/**
 * Crisp starburst + subtle horizontal anamorphic lens flare texture for impact pops.
 * @param {number} size
 * @returns {THREE.Texture}
 */
function makeStarburstTexture(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = staticTextureContext(canvas);
  if (!ctx) {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // * Soft radial bloom core.
  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.78);
  core.addColorStop(0, "rgba(255,255,255,1)");
  core.addColorStop(0.16, "rgba(255,255,255,0.92)");
  core.addColorStop(0.4, "rgba(255,255,255,0.28)");
  core.addColorStop(0.76, "rgba(255,255,255,0.04)");
  core.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // * Horizontal anamorphic flare bar (arcade punch without hard edges).
  ctx.save();
  ctx.translate(c, c);
  ctx.scale(1, 0.13);
  const anam = ctx.createRadialGradient(0, 0, 0, 0, 0, c * 0.98);
  anam.addColorStop(0, "rgba(255,255,255,0.95)");
  anam.addColorStop(0.32, "rgba(255,255,255,0.45)");
  anam.addColorStop(0.72, "rgba(255,255,255,0.08)");
  anam.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = anam;
  ctx.beginPath();
  ctx.arc(0, 0, c * 0.98, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // * 6-point asymmetric diffraction spikes.
  const spikeAngles = [0.22, Math.PI / 3 + 0.18, (2 * Math.PI) / 3 + 0.15];
  const spikeLengths = [0.88, 0.72, 0.78];
  for (let i = 0; i < spikeAngles.length; i += 1) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(spikeAngles[i]);
    ctx.scale(1, 0.085);
    const len = c * spikeLengths[i];
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, len);
    g.addColorStop(0, "rgba(255,255,255,0.75)");
    g.addColorStop(0.35, "rgba(255,255,255,0.28)");
    g.addColorStop(0.8, "rgba(255,255,255,0.03)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, len, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural multi-lobe turbulent cloud puff texture for billowing smoke & soot.
 * Scalloped cluster of overlapping soft puffs with subtle tonal depth (no plain circle).
 * @param {number} size
 * @returns {THREE.Texture}
 */
function makeBillowSmokeTexture(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = staticTextureContext(canvas);
  if (!ctx) {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }
  const rand = createSeededRandom(0x51a77e1);
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // * Base cloud body — clustered turbulent lobes with varied brightness for 3D puff read.
  const lobeCount = 16;
  for (let i = 0; i < lobeCount; i += 1) {
    const ring = i < 5 ? 0.14 : 0.31;
    const ang = (i / lobeCount) * Math.PI * 2 + (rand() - 0.5) * 0.65;
    const dist = c * (ring + rand() * 0.2);
    const lx = c + Math.cos(ang) * dist;
    const ly = c + Math.sin(ang) * dist;
    const r = c * (0.24 + rand() * 0.22);
    // * Upper-left rim catches hotter light; lower-right stays denser for volume.
    const shade = Math.round(190 + (c - ly) / c * 32 + (rand() - 0.5) * 34);
    const ch = Math.max(145, Math.min(255, shade));
    const peakA = i < 5 ? 0.36 : 0.26;
    const g = ctx.createRadialGradient(lx, ly, r * 0.08, lx, ly, r);
    g.addColorStop(0, `rgba(${ch},${ch},${ch},${peakA})`);
    g.addColorStop(0.55, `rgba(${ch},${ch},${ch},${peakA * 0.55})`);
    g.addColorStop(1, `rgba(${ch},${ch},${ch},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // * Soft radial mask so no lobe ever touches the square quad border.
  ctx.globalCompositeOperation = "destination-in";
  const mask = ctx.createRadialGradient(c, c, c * 0.35, c, c, c * 0.96);
  mask.addColorStop(0, "rgba(255,255,255,1)");
  mask.addColorStop(0.75, "rgba(255,255,255,0.75)");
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
 * Smooth radial glow disc for wide bounce halos and drifting ember motes.
 * @param {number} size
 * @returns {THREE.Texture}
 */
function makeGlowHaloTexture(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = staticTextureContext(canvas);
  if (!ctx) {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.24, "rgba(255,255,255,0.68)");
  g.addColorStop(0.56, "rgba(255,255,255,0.18)");
  g.addColorStop(0.84, "rgba(255,255,255,0.03)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// * Lazy texture bag — module-level canvas work breaks Node/happy-dom imports
// * (no document, or getContext("2d") === null). Built on first explosion spawn or warmup.
/** @type {{ starburst: THREE.Texture, billowSmoke: THREE.Texture, glowHalo: THREE.Texture } | null} */
let _tex = null;

/**
 * @returns {{ starburst: THREE.Texture, billowSmoke: THREE.Texture, glowHalo: THREE.Texture }}
 */
function getExplosionTextures() {
  if (_tex) return _tex;
  if (typeof document === "undefined") {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    _tex = { starburst: fallback, billowSmoke: fallback, glowHalo: fallback };
    return _tex;
  }
  _tex = {
    starburst: makeStarburstTexture(128),
    billowSmoke: makeBillowSmokeTexture(128),
    glowHalo: makeGlowHaloTexture(64),
  };
  return _tex;
}

// ---------------------------------------------------------------------------
// Shared procedural geometries (never disposed)
// ---------------------------------------------------------------------------

/**
 * Builds a tapered 4-sided diamond needle aligned along +Y (unit length 1.0)
 * so velocity-oriented sparks read cleanly from every camera angle without going edge-on.
 * @returns {THREE.BufferGeometry}
 */
function buildSparkNeedleGeometry() {
  const geo = new THREE.BufferGeometry();
  // * Asymmetric sleek needle: sharp leading tip (+0.5), tapered glowing tail (-0.5).
  const w = 0.028;
  const midY = 0.16;
  const verts = new Float32Array([
    // Top pyramid (tip at y = +0.5)
    0, 0.5, 0, -w, midY, 0, 0, midY, w,
    0, 0.5, 0, 0, midY, w, w, midY, 0,
    0, 0.5, 0, w, midY, 0, 0, midY, -w,
    0, 0.5, 0, 0, midY, -w, -w, midY, 0,
    // Bottom pyramid (tail at y = -0.5)
    0, -0.5, 0, 0, midY, w, -w, midY, 0,
    0, -0.5, 0, w, midY, 0, 0, midY, w,
    0, -0.5, 0, 0, midY, -w, w, midY, 0,
    0, -0.5, 0, -w, midY, 0, 0, midY, -w,
  ]);
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sculpted bent L-bracket frame bar silhouette (shopping-cart wire/chassis scrap)
 * as a single indexed BufferGeometry (zero external merge helpers required).
 * @returns {THREE.BufferGeometry}
 */
function buildBentScrapBarGeometry() {
  const geo = new THREE.BufferGeometry();
  // * Two angled rectangular bar legs meeting at a crisp elbow.
  const b1 = new THREE.BoxGeometry(0.24, 0.032, 0.036);
  b1.translate(0.1, 0, 0);
  const b2 = new THREE.BoxGeometry(0.16, 0.032, 0.036);
  b2.rotateZ(1.18);
  b2.translate(-0.045, 0.068, 0);

  const g1 = b1.toNonIndexed();
  const g2 = b2.toNonIndexed();
  const p1 = g1.getAttribute("position").array;
  const p2 = g2.getAttribute("position").array;
  const n1 = g1.getAttribute("normal").array;
  const n2 = g2.getAttribute("normal").array;

  const pos = new Float32Array(p1.length + p2.length);
  pos.set(p1, 0);
  pos.set(p2, p1.length);
  const norm = new Float32Array(n1.length + n2.length);
  norm.set(n1, 0);
  norm.set(n2, n1.length);

  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  b1.dispose();
  b2.dispose();
  g1.dispose();
  g2.dispose();
  return geo;
}

const _sharedPlasmaCoreGeo = new THREE.SphereGeometry(0.5, 28, 20);
const _sharedPlasmaShellGeo = new THREE.SphereGeometry(0.5, 24, 16);
const _sharedRingPlaneGeo = new THREE.PlaneGeometry(1, 1);
const _sharedShaftCylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true);
const _sharedSparkNeedleGeo = buildSparkNeedleGeometry();
const _sharedScrapBarGeo = buildBentScrapBarGeometry();
const _sharedNeonRodGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.32, 6);
const _sharedTileChipGeo = new THREE.BoxGeometry(0.24, 0.018, 0.19);

// ---------------------------------------------------------------------------
// Custom GLSL shader factories (shared between spawn & program warmup)
// ---------------------------------------------------------------------------

const PLASMA_VERTEX_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform float uSeed;
  uniform float uShellMode;
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vDisplace;

  float trigTurbulence(vec3 p) {
    float n = sin(p.x * 4.3 + uSeed) * cos(p.y * 4.1 - uSeed * 0.7) * sin(p.z * 4.7 + uSeed * 1.3);
    vec3 q = vec3(
      p.x * 0.8 - p.z * 0.6,
      p.y * 0.9 + p.x * 0.4,
      p.z * 0.8 + p.y * 0.5
    );
    n += 0.55 * sin(q.x * 8.1 - uProgress * 5.2 + uSeed) * cos(q.y * 7.6 + q.z * 7.9);
    return n;
  }

  void main() {
    vLocalPos = position;
    float turb = trigTurbulence(position * 1.9 + vec3(0.0, -uProgress * 1.2, 0.0));
    float amp = mix(0.065, 0.115, uShellMode) * (0.3 + uProgress * 0.85);
    vDisplace = turb;
    vec3 displaced = position + normal * (turb * amp);
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLASMA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform float uSeed;
  uniform float uShellMode;
  uniform float uOpacity;
  uniform vec3 uHotColor;
  uniform vec3 uNeonColor;
  uniform vec3 uEmberColor;
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying float vDisplace;

  float plasmaFbm(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    vec3 q = p;
    for (int i = 0; i < 3; i++) {
      float wave = sin(q.x + cos(q.y * 1.17 + q.z * 0.83)) * cos(q.z - sin(q.x * 0.91 + q.y * 1.13));
      v += a * (wave * 0.5 + 0.5);
      q = vec3(
        q.x * 1.65 - q.z * 1.15 + 1.3,
        q.y * 1.75 + q.x * 0.95 - 0.7,
        q.z * 1.60 + q.y * 1.10 + 0.9
      );
      a *= 0.5;
    }
    return clamp(v, 0.0, 1.0);
  }

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);
    float ndotv = abs(dot(N, V));
    float fresnel = pow(max(1.0 - ndotv, 1e-5), mix(1.6, 2.2, uShellMode));
    // * Soft volumetric limb feathering so the plasma never reads as a hard geometric sphere edge.
    float softEdge = smoothstep(0.0, mix(0.28, 0.42, uShellMode), ndotv);

    vec3 sampleP = normalize(vLocalPos + vec3(1e-4)) * mix(4.2, 5.4, uShellMode)
      + vec3(uSeed * 0.37, -uProgress * 3.4, uSeed * 0.61);
    float field = plasmaFbm(sampleP);
    // * Sharpen turbulence into fiery tongues and torn voids.
    float energy = clamp(smoothstep(0.18, 0.88, field * 0.84 + (vDisplace * 0.5 + 0.5) * 0.24), 0.0, 1.0);

    // * Progressive erosion: fast incandescent core, then tears open into neon-ember wisps.
    float erodeStart = mix(0.08, 0.02, uShellMode);
    float threshold = smoothstep(erodeStart, 0.92, uProgress) * 0.94;
    float mask = smoothstep(threshold - 0.12, threshold + 0.16, energy);
    if (mask * softEdge < 0.01) discard;

    // * Blazing ember-white seam along the tearing plasma edge.
    float crackEdge = smoothstep(threshold - 0.05, threshold + 0.06, energy)
      * (1.0 - smoothstep(threshold + 0.06, threshold + 0.22, energy));

    // * Color ramp: rapid snap from white-hot core -> deep saturated victim neon -> glowing amber/ember fissures.
    float heat = clamp((1.0 - uProgress * 2.6) * (0.4 + energy * 0.7), 0.0, 1.0);
    vec3 bodyCol = mix(uNeonColor * 1.25, uHotColor * 1.45, heat * mix(0.88, 0.42, uShellMode));
    bodyCol = mix(bodyCol, uEmberColor * 1.35, clamp(uProgress * 0.6 + crackEdge * 0.72, 0.0, 0.85));

    float rimBoost = mix(0.55 + fresnel * 1.15, 0.35 + fresnel * 1.55, uShellMode);
    float hotBoost = mix(1.35, 1.05, uShellMode) * (1.0 - uProgress * 0.48);
    vec3 col = bodyCol * (rimBoost * hotBoost + crackEdge * 1.25);
    col = min(col, vec3(2.4));

    float alpha = clamp(mask * softEdge * uOpacity * mix(0.85, 0.68, uShellMode), 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SHOCKWAVE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHOCKWAVE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform float uSeed;
  uniform float uIntensity;
  uniform vec3 uHotColor;
  uniform vec3 uNeonColor;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    float d = length(p) * 2.0;
    float disc = 1.0 - smoothstep(0.88, 1.0, d);
    if (disc < 0.005) discard;

    float ang = (d > 1e-4) ? atan(p.y, p.x) : 0.0;
    // * Subtle radial energy striations so the shock front reads as kinetic plasma.
    float rays = 0.68
      + 0.2 * sin(ang * 13.0 + uSeed * 3.1 - uProgress * 6.0)
      + 0.12 * cos(ang * 23.0 - uSeed * 2.3 + d * 8.0);

    float ringR = mix(0.14, 0.92, uProgress);
    float band = d - ringR;
    float width = 0.045 + uProgress * 0.055;
    // * Sharp leading shock crest + softer inner plasma wake behind it.
    float crest = exp(-(band * band) / max(width * width, 1e-4));
    float wakeDist = max(-band, 0.0);
    float wake = exp(-(wakeDist * wakeDist) / max(width * width * 7.5, 1e-4))
      * step(band, 0.02) * 0.42;

    float wave = (crest * (0.85 + 0.3 * rays) + wake * rays) * disc;
    // * Knock out extreme center once the crest clears it.
    wave *= smoothstep(0.0, 0.14, d);

    float fade = (1.0 - uProgress) * (1.0 - uProgress * 0.3);
    float alpha = clamp(wave * fade * uIntensity, 0.0, 1.0);
    vec3 col = mix(uNeonColor * 1.15, uHotColor * 1.55, clamp(crest * (1.0 - uProgress * 0.45), 0.0, 1.0));
    col = min(col, vec3(2.4));
    gl_FragColor = vec4(col, alpha);
  }
`;

const SHAFT_FLARE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  void main() {
    vUv = uv;
    vLocalPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHAFT_FLARE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uIntensity;
  uniform vec2 uBlastDir;
  uniform float uBlastBias;
  uniform vec3 uHotColor;
  uniform vec3 uNeonColor;
  varying vec2 vUv;
  varying vec3 vLocalPos;

  void main() {
    // * Vertical soft bell curve — brightest at blast altitude, fades cleanly to top & bottom edges.
    float vy = vUv.y * 2.0 - 1.0;
    float vert = exp(-vy * vy * 3.8) * (1.0 - smoothstep(0.75, 1.0, abs(vy)));

    // * Circumferential proximity to detonation inside the 44.3m shaft wall so a tight
    // * localized neon pool lights up beside the dying cart rather than half the stadium.
    vec2 wallDir = (length(vLocalPos.xz) > 1e-4) ? normalize(vLocalPos.xz) : vec2(1.0, 0.0);
    float facing = dot(wallDir, uBlastDir) * 0.5 + 0.5;
    float angular = mix(1.0, 0.08 + 1.05 * pow(max(facing, 1e-5), 8.0), uBlastBias);

    // * Subtle vertical panel-seam shimmer matching plated shaft walls.
    float ribs = 0.86 + 0.14 * sin(vUv.x * 6.2831853 * 16.0);

    float energy = vert * angular * ribs * uIntensity;
    vec3 col = mix(uNeonColor, uHotColor, clamp(energy * 0.55, 0.0, 0.65)) * 1.25;
    col = min(col, vec3(2.0));
    gl_FragColor = vec4(col, clamp(energy, 0.0, 0.95));
  }
`;

/**
 * Turbulent Fresnel plasma fireball ShaderMaterial (shared by core & outer shell).
 * @param {THREE.Color} hotColor
 * @param {THREE.Color} neonColor
 * @param {THREE.Color} emberColor
 * @param {number} seed
 * @param {number} shellMode 0 = hot inner core, 1 = outer Fresnel plasma shell
 * @returns {THREE.ShaderMaterial}
 */
function makePlasmaFireballMaterial(hotColor, neonColor, emberColor, seed, shellMode) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createPlasmaFireballTsl(hotColor, neonColor, emberColor, seed, shellMode));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uProgress: { value: 0 },
      uSeed: { value: seed },
      uShellMode: { value: shellMode },
      uOpacity: { value: 1 },
      uHotColor: { value: hotColor.clone() },
      uNeonColor: { value: neonColor.clone() },
      uEmberColor: { value: emberColor.clone() },
    },
    vertexShader: PLASMA_VERTEX_SHADER,
    fragmentShader: PLASMA_FRAGMENT_SHADER,
  });
}

/**
 * Kinetic radial-striation shockwave ShaderMaterial.
 * @param {THREE.Color} hotColor
 * @param {THREE.Color} neonColor
 * @param {number} seed
 * @param {number} intensity
 * @returns {THREE.ShaderMaterial}
 */
function makeShockwaveMaterial(hotColor, neonColor, seed, intensity) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createShockwaveTsl(hotColor, neonColor, seed, intensity));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uProgress: { value: 0 },
      uSeed: { value: seed },
      uIntensity: { value: intensity },
      uHotColor: { value: hotColor.clone() },
      uNeonColor: { value: neonColor.clone() },
    },
    vertexShader: SHOCKWAVE_VERTEX_SHADER,
    fragmentShader: SHOCKWAVE_FRAGMENT_SHADER,
  });
}

/**
 * Cart Rave knockout shaft wall neon bounce ShaderMaterial (zero PointLight recompile).
 * @param {THREE.Color} hotColor
 * @param {THREE.Color} neonColor
 * @param {THREE.Vector2} blastDir
 * @param {number} blastBias 0..1 radial offset weighting
 * @returns {THREE.ShaderMaterial}
 */
function makeShaftFlareMaterial(hotColor, neonColor, blastDir, blastBias) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createShaftFlareTsl(hotColor, neonColor, blastDir, blastBias));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    toneMapped: false,
    uniforms: {
      uIntensity: { value: 0 },
      uBlastDir: { value: blastDir.clone() },
      uBlastBias: { value: blastBias },
      uHotColor: { value: hotColor.clone() },
      uNeonColor: { value: neonColor.clone() },
    },
    vertexShader: SHAFT_FLARE_VERTEX_SHADER,
    fragmentShader: SHAFT_FLARE_FRAGMENT_SHADER,
  });
}

// * Optional knockout-shaft wall (Classic Record) and per-arena death theme
// * ("classicRecord" | "backrooms" | "rooftop"). Registered by level init and cleared
// * on level dispose; null = default explosion. Purely visual, client-local.
/** @type {{ wallR: number, topY: number } | null} */
let shatterShaft = null;
/** @type {"classicRecord" | "backrooms" | "rooftop" | null} */
let shatterArenaTheme = null;

/**
 * * Registers (or clears) the active level's shatter environment: optional knockout-shaft
 * * cylinder (`wallR`, `topY`) for debris ricochet/flare and optional `arenaTheme` for
 * * arena-specific death finishes (Cart Rave pit updraft, Storerooms dust/tile flutter,
 * * Night Shift rooftop crosswind vapor).
 *
 * @param {{ wallR?: number | null, topY?: number | null, arenaTheme?: "classicRecord" | "backrooms" | "rooftop" | null } | null} params
 * @returns {void}
 */
export function setShatterEnvironment(params) {
  if (!params) {
    shatterShaft = null;
    shatterArenaTheme = null;
    return;
  }
  const hasShaft = typeof params.wallR === "number" && typeof params.topY === "number";
  shatterShaft = hasShaft ? { wallR: params.wallR, topY: params.topY } : null;
  shatterArenaTheme = params.arenaTheme ?? (hasShaft ? "classicRecord" : null);
}

/**
 * Ease helpers — keep animation readable without importing an animation lib.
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
 * Fast attack then long decay (for flash opacity).
 * @param {number} t 0..1 normalized over full duration
 * @param {number} peakAt fraction of duration where opacity peaks
 * @returns {number}
 */
function flashEnvelope(t, peakAt = 0.06) {
  if (t <= peakAt) return t / peakAt;
  return Math.max(0, 1 - (t - peakAt) / (1 - peakAt));
}

/**
 * Reflects a local-space particle's velocity inside the knockout shaft wall if active.
 * @param {number} ox Explosion origin X in world space
 * @param {number} oy Explosion origin Y in world space
 * @param {number} oz Explosion origin Z in world space
 * @param {{ x: number, y: number, z: number, vx: number, vy: number, vz: number }} p
 * @param {number} restitution
 * @returns {void}
 */
function bounceLocalParticleInShaft(ox, oy, oz, p, restitution) {
  if (!shatterShaft) return;
  const wy = oy + p.y;
  if (wy >= shatterShaft.topY) return;
  const wx = ox + p.x;
  const wz = oz + p.z;
  const r = Math.hypot(wx, wz);
  const pen = r - shatterShaft.wallR;
  if (pen > 0 && pen < SHATTER_WALL_MAX_PENETRATION && r > 1e-4) {
    const ux = wx / r;
    const uz = wz / r;
    const vRad = p.vx * ux + p.vz * uz;
    if (vRad > 0) {
      const j = (1 + restitution) * vRad;
      p.vx -= j * ux;
      p.vz -= j * uz;
    }
    const snapR = shatterShaft.wallR - 0.06;
    p.x = ux * snapR - ox;
    p.z = uz * snapR - oz;
  }
}

// Expand quads in the active pass's view space, including the floor mirror.
// RGBA vertex colors give each instance an independent fade, even for soot.
function makeBillboards(map, additive, capacity) {
  const plane = new THREE.PlaneGeometry();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.attributes.position);
  geometry.setAttribute("uv", plane.attributes.uv);
  for (const [name, size] of Object.entries({ puff: 4, color: 4, spin: 1 })) {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    geometry.setAttribute(name, attr.setUsage(THREE.DynamicDrawUsage));
  }
  geometry.instanceCount = 1;
  const params = {
    map, transparent: true, vertexColors: true, depthWrite: false, toneMapped: !additive,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  };
  const tsl = getWebGpuTsl();
  const material = tsl ? tsl.createBlastBillboardTsl(params) : new THREE.MeshBasicMaterial(params);
  if (!tsl) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = "attribute vec4 puff; attribute float spin;\n" + shader.vertexShader.replace(
        "#include <project_vertex>",
        /* glsl */ `vec4 mvPosition = modelViewMatrix * vec4(puff.xyz, 1.0);
        float c = cos(spin), s = sin(spin);
        mvPosition.xy += mat2(c, s, -s, c) * position.xy * puff.w;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    };
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function writeBillboard(batch, x, y, z, scale, rotation, color, opacity) {
  const i = batch.geometry.instanceCount++;
  const a = batch.geometry.attributes;
  a.puff.setXYZW(i, x, y, z, scale);
  a.spin.setX(i, rotation);
  a.color.setXYZW(i, color.r, color.g, color.b, opacity);
}

function uploadBillboards(batch) {
  const { puff, spin, color } = batch.geometry.attributes;
  batch.visible = batch.geometry.instanceCount > 0;
  if (batch.visible) puff.needsUpdate = spin.needsUpdate = color.needsUpdate = true;
}

/**
 * * Spawns a multi-layer shader-crafted explosion VFX at the given world position.
 * * Warm slots retain render resources. Particle velocities and transforms reset per KO.
 *
 * @param {THREE.Object3D} scene
 * @param {{ x: number, y: number, z: number }} origin World position.
 * @param {number} neonHex Player neon color for the explosion tint.
 * @param {any} [slot] Exclusive lease until cleanup.
 * @returns {any} Explosion state bag consumed by updateShatterEffect / cleanupShatter.
 */
function spawnExplosion(scene, origin, neonHex, slot = acquireSlot(scene)) {
  const prev = slot?.template;
  const tier = getQualityTier();
  const lowQ = tier === "low";
  const medium = tier === "medium";
  const tex = getExplosionTextures();
  const group = prev?.group ?? new THREE.Group();
  group.visible = true;
  if (prev) {
    for (const child of group.children) child.visible = false;
  }
  function activate(child) {
    child.visible = true;
    if (!prev) group.add(child);
  }
  group.name = "cartShatterExplosion";
  group.position.set(origin.x, origin.y, origin.z);

  const safeHex = Number.isFinite(neonHex) ? (neonHex >>> 0) : 0xffffff;
  _tmpColor.setHex(safeHex);
  const neonBase = _tmpColor.clone();
  const hotCore = neonBase.clone().lerp(_hotWhite, 0.78);
  const midFire = neonBase.clone().lerp(_hotWhite, 0.25);
  const emberTint = neonBase.clone().lerp(_ember, 0.58);
  const sootTint = _sootDark.clone().lerp(neonBase, 0.16);
  const baseSeed = Math.random() * 100;

  function resetPlasma(mat, seed) {
    const u = mat.uniforms;
    u.uHotColor.value.copy(hotCore);
    u.uNeonColor.value.copy(neonBase);
    u.uSeed.value = seed;
    u.uProgress.value = 0;
    if (u.uEmberColor) u.uEmberColor.value.copy(emberTint);
    if (u.uOpacity) u.uOpacity.value = 0;
  }

  // --- 1. Starburst / anamorphic impact flash (reads from any camera angle) ---
  const flashMat = prev?.flashMat ?? new THREE.SpriteMaterial({
    map: tex.starburst,
    color: hotCore,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const flash = prev?.flash ?? new THREE.Sprite(flashMat);
  flashMat.color.copy(hotCore);
  flashMat.opacity = 0;
  flash.scale.setScalar(0.5);
  flash.material.rotation = (Math.random() - 0.5) * 0.5;
  activate(flash);

  // --- 1b. Delayed neon aftershock starburst ---
  const flash2Mat = prev?.flash2Mat ?? new THREE.SpriteMaterial({
    map: tex.starburst,
    color: midFire,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const flash2 = prev?.flash2 ?? new THREE.Sprite(flash2Mat);
  flash2Mat.color.copy(midFire);
  flash2Mat.opacity = 0;
  flash2.scale.setScalar(0.35);
  flash2.material.rotation = flash.material.rotation + 0.55;
  activate(flash2);

  // --- 2. Turbulent Fresnel plasma fireball core (custom GLSL) ---
  const coreMat = prev?.coreMat ?? makePlasmaFireballMaterial(hotCore, neonBase, emberTint, baseSeed, 0);
  resetPlasma(coreMat, baseSeed);
  const coreMesh = prev?.coreMesh ?? new THREE.Mesh(_sharedPlasmaCoreGeo, coreMat);
  coreMesh.scale.setScalar(EXPLOSION_CORE_START_SCALE);
  coreMesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
  activate(coreMesh);

  // --- 3. Eroding outer plasma/ember shell (custom GLSL, same program) ---
  const glowMat = prev?.glowMat ?? makePlasmaFireballMaterial(hotCore, neonBase, emberTint, baseSeed + 17.3, 1);
  resetPlasma(glowMat, baseSeed + 17.3);
  const glowMesh = prev?.glowMesh ?? new THREE.Mesh(_sharedPlasmaShellGeo, glowMat);
  glowMesh.scale.setScalar(EXPLOSION_SHELL_START_SCALE);
  glowMesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
  activate(glowMesh);

  // --- 4. Shader-driven multi-axis shockwave rings ---
  /** @type {{ mesh: THREE.Mesh, mat: THREE.ShaderMaterial, delayMs: number, lifeMs: number, startScale: number, endScale: number, peakOpacity: number }[]} */
  const rings = [];
  const tiltYaw = Math.random() * Math.PI * 2;
  const ringSpecs = lowQ
    ? [{ delayMs: 0, lifeMs: 520, startScale: 0.9, endScale: 7.4, opacity: 1.1, tiltX: -Math.PI / 2, tiltZ: 0 }]
    : [
      { delayMs: 0, lifeMs: 500, startScale: 0.85, endScale: 7.8, opacity: 1.15, tiltX: -Math.PI / 2, tiltZ: 0 },
      { delayMs: 45, lifeMs: 650, startScale: 0.9, endScale: 8.8, opacity: 0.88, tiltX: -Math.PI / 2 + 0.58, tiltZ: tiltYaw },
      { delayMs: 120, lifeMs: 880, startScale: 1.4, endScale: 11.4, opacity: 0.52, tiltX: -Math.PI / 2, tiltZ: 0 },
    ];
  if (medium) ringSpecs.pop();
  for (let i = 0; i < ringSpecs.length; i += 1) {
    const spec = ringSpecs[i];
    const ringMat = prev?.rings[i].mat ?? makeShockwaveMaterial(hotCore, neonBase, baseSeed + i * 11.7, spec.opacity);
    resetPlasma(ringMat, baseSeed + i * 11.7);
    const ringMesh = prev?.rings[i].mesh ?? new THREE.Mesh(_sharedRingPlaneGeo, ringMat);
    ringMesh.rotation.set(spec.tiltX, 0, spec.tiltZ);
    ringMesh.scale.setScalar(spec.startScale);
    activate(ringMesh);
    ringMesh.visible = false;
    rings.push({
      mesh: ringMesh,
      mat: ringMat,
      delayMs: spec.delayMs,
      lifeMs: spec.lifeMs,
      startScale: spec.startScale,
      endScale: spec.endScale,
      peakOpacity: spec.opacity,
    });
  }

  // --- 5. Dual-tone billowing smoke plumes (dark soot exterior + hot inner vapor) ---
  const smokes = [];
  // At most 14 smoke puffs and 8 arena plumes share the two smoke batches.
  const soot = prev?.soot ?? makeBillboards(tex.billowSmoke, false, 22);
  const glow = prev?.glow ?? makeBillboards(tex.billowSmoke, true, 22);
  activate(soot);
  activate(glow);
  const smokeCount = lowQ ? 6 : medium ? 10 : 14;
  for (let i = 0; i < smokeCount; i += 1) {
    const isInnerGlow = i % 3 === 0;
    const a = (i / smokeCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const elev = (isInnerGlow ? 0.25 : 0.08) + Math.random() * 0.65;
    const speed = isInnerGlow ? (1.2 + Math.random() * 1.9) : (1.8 + Math.random() * 2.8);
    const startScale = (isInnerGlow ? 0.42 : 0.55) + Math.random() * 0.35;
    const position = new THREE.Vector3(
      Math.cos(a) * (isInnerGlow ? 0.14 : 0.26),
      (Math.random() - 0.15) * 0.24,
      Math.sin(a) * (isInnerGlow ? 0.14 : 0.26),
    );
    smokes.push({
      position, rotation: Math.random() * Math.PI * 2,
      color: isInnerGlow ? midFire.clone().lerp(emberTint, 0.35) : sootTint.clone(),
      additive: isInnerGlow,
      vx: Math.cos(a) * speed * Math.cos(elev),
      vy: (isInnerGlow ? 1.1 : 0.75) + Math.random() * 1.65 + Math.sin(elev) * 0.5,
      vz: Math.sin(a) * speed * Math.cos(elev),
      startScale,
      endScale: startScale * ((isInnerGlow ? 2.6 : 3.2) + Math.random() * 1.9),
      delayMs: (isInnerGlow ? 0 : 25) + Math.random() * 75,
      lifeMs: (isInnerGlow ? 580 : 820) + Math.random() * 340,
      spin: (Math.random() - 0.5) * 1.4,
      peakAlpha: isInnerGlow ? 0.52 : 0.62,
    });
  }

  // --- 6. Velocity-aligned ballistic spark needles (InstancedMesh) ---
  const sparkCount = lowQ ? 14 : medium ? 24 : 36;
  const sparkMat = prev?.sparkMat ?? new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sparkMesh = prev?.sparkMesh ?? new THREE.InstancedMesh(_sharedSparkNeedleGeo, sparkMat, sparkCount);
  sparkMesh.frustumCulled = false;
  /** @type {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, width: number, lifeMul: number, warmMix: number }[]} */
  const sparkItems = [];
  for (let i = 0; i < sparkCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const elev = 0.12 + Math.random() * 1.25;
    const speed = 7.2 + Math.random() * 13.5;
    const item = {
      x: (Math.random() - 0.5) * 0.2,
      y: (Math.random() - 0.5) * 0.2,
      z: (Math.random() - 0.5) * 0.2,
      vx: Math.cos(a) * Math.cos(elev) * speed,
      vy: Math.sin(elev) * speed + 2.2,
      vz: Math.sin(a) * Math.cos(elev) * speed,
      width: 0.95 + Math.random() * 0.85,
      lifeMul: 0.76 + Math.random() * 0.45,
      warmMix: Math.random() * 0.5,
    };
    sparkItems.push(item);
    _instMat.makeScale(0.001, 0.001, 0.001);
    sparkMesh.setMatrixAt(i, _instMat);
    sparkMesh.setColorAt(i, hotCore);
  }
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  activate(sparkMesh);

  // --- 6b. Slow curling ember motes (hang in the air after the blast) ---
  const emberCount = lowQ ? 6 : medium ? 10 : 16;
  const emberPositions = prev?.emberPositions ?? new Float32Array(emberCount * 3);
  /** @type {{ x: number, y: number, z: number, phase: number, freq: number }[]} */
  const emberVel = [];
  for (let i = 0; i < emberCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const elev = 0.35 + Math.random() * 0.95;
    const speed = 1.1 + Math.random() * 3.1;
    emberPositions[i * 3] = 0;
    emberPositions[i * 3 + 1] = 0;
    emberPositions[i * 3 + 2] = 0;
    emberVel.push({
      x: Math.cos(a) * Math.cos(elev) * speed,
      y: Math.sin(elev) * speed + 1.1,
      z: Math.sin(a) * Math.cos(elev) * speed,
      phase: Math.random() * Math.PI * 2,
      freq: 3.5 + Math.random() * 4.5,
    });
  }
  const embers = prev?.embers ?? makeBillboards(tex.glowHalo, true, emberCount);
  const emberColor = emberTint.clone().lerp(hotCore, 0.35);
  activate(embers);
  for (const batch of [soot, glow, embers]) {
    batch.geometry.instanceCount = 1;
    batch.geometry.attributes.color.setXYZW(0, 0, 0, 0, 0);
    batch.geometry.attributes.color.needsUpdate = true;
  }

  // --- 6c. Sculpted cooling cart-scrap bars + broken neon rods (2 InstancedMeshes) ---
  const scrapBarCount = lowQ ? 4 : medium ? 7 : 10;
  const scrapBarMat = prev?.scrapBarMat ?? new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    toneMapped: true,
  });
  const scrapBarMesh = prev?.scrapBarMesh ?? new THREE.InstancedMesh(_sharedScrapBarGeo, scrapBarMat, scrapBarCount);
  scrapBarMesh.frustumCulled = false;
  /** @type {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, rx: number, ry: number, rz: number, ax: number, ay: number, az: number, s: number }[]} */
  const scrapBars = [];
  for (let i = 0; i < scrapBarCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const elev = 0.2 + Math.random() * 0.95;
    const speed = 3.2 + Math.random() * 6.4;
    const item = {
      x: (Math.random() - 0.5) * 0.3,
      y: (Math.random() - 0.5) * 0.3,
      z: (Math.random() - 0.5) * 0.3,
      vx: Math.cos(a) * Math.cos(elev) * speed,
      vy: Math.sin(elev) * speed + 1.5,
      vz: Math.sin(a) * Math.cos(elev) * speed,
      rx: Math.random() * Math.PI * 2,
      ry: Math.random() * Math.PI * 2,
      rz: Math.random() * Math.PI * 2,
      ax: (Math.random() - 0.5) * 14,
      ay: (Math.random() - 0.5) * 14,
      az: (Math.random() - 0.5) * 14,
      s: 0.75 + Math.random() * 0.85,
    };
    scrapBars.push(item);
    _instMat.makeScale(item.s, item.s, item.s);
    scrapBarMesh.setMatrixAt(i, _instMat);
    scrapBarMesh.setColorAt(i, emberTint);
  }
  scrapBarMesh.instanceMatrix.needsUpdate = true;
  if (scrapBarMesh.instanceColor) scrapBarMesh.instanceColor.needsUpdate = true;
  activate(scrapBarMesh);

  const neonRodCount = lowQ ? 3 : medium ? 5 : 8;
  const neonRodMat = prev?.neonRodMat ?? new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const neonRodMesh = prev?.neonRodMesh ?? new THREE.InstancedMesh(_sharedNeonRodGeo, neonRodMat, neonRodCount);
  neonRodMesh.frustumCulled = false;
  /** @type {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, rx: number, ry: number, rz: number, ax: number, ay: number, az: number, s: number }[]} */
  const neonRods = [];
  for (let i = 0; i < neonRodCount; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const elev = 0.25 + Math.random() * 1.0;
    const speed = 3.8 + Math.random() * 6.8;
    const item = {
      x: (Math.random() - 0.5) * 0.25,
      y: (Math.random() - 0.5) * 0.25,
      z: (Math.random() - 0.5) * 0.25,
      vx: Math.cos(a) * Math.cos(elev) * speed,
      vy: Math.sin(elev) * speed + 1.8,
      vz: Math.sin(a) * Math.cos(elev) * speed,
      rx: Math.random() * Math.PI * 2,
      ry: Math.random() * Math.PI * 2,
      rz: Math.random() * Math.PI * 2,
      ax: (Math.random() - 0.5) * 16,
      ay: (Math.random() - 0.5) * 16,
      az: (Math.random() - 0.5) * 16,
      s: 0.7 + Math.random() * 0.8,
    };
    neonRods.push(item);
    _instMat.makeScale(item.s, item.s, item.s);
    neonRodMesh.setMatrixAt(i, _instMat);
    neonRodMesh.setColorAt(i, hotCore);
  }
  neonRodMesh.instanceMatrix.needsUpdate = true;
  if (neonRodMesh.instanceColor) neonRodMesh.instanceColor.needsUpdate = true;
  activate(neonRodMesh);

  // --- 7. Wide ambient neon blast bounce halo (horizontal soft light pool) ---
  const haloMat = prev?.haloMat ?? new THREE.MeshBasicMaterial({
    map: tex.glowHalo,
    color: neonBase.clone().lerp(hotCore, 0.22),
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const haloDisc = prev?.haloDisc ?? new THREE.Mesh(_sharedRingPlaneGeo, haloMat);
  haloMat.color.copy(neonBase).lerp(hotCore, 0.22);
  haloMat.opacity = 0;
  haloDisc.rotation.x = -Math.PI / 2;
  haloDisc.position.y = 0.06;
  haloDisc.scale.setScalar(0.9);
  activate(haloDisc);

  // --- 8. Cart Rave knockout shaft wall neon bounce sleeve (High/Med inside shaft) ---
  /** @type {THREE.Mesh | null} */
  let shaftFlareMesh = null;
  /** @type {THREE.ShaderMaterial | null} */
  let shaftFlareMat = null;
  if (shatterShaft && !lowQ) {
    const radialDist = Math.hypot(origin.x, origin.z);
    if (radialDist < shatterShaft.wallR + 1.5 && origin.y < shatterShaft.topY + 2.5) {
      const yMin = origin.y - 3.6;
      const yMax = Math.min(shatterShaft.topY - 0.05, origin.y + 3.6);
      const flareHeight = yMax - yMin;
      if (flareHeight > 0.6) {
        const blastDir = radialDist > 1e-3
          ? new THREE.Vector2(origin.x / radialDist, origin.z / radialDist)
          : new THREE.Vector2(1, 0);
        const blastBias = Math.min(1, radialDist / Math.max(shatterShaft.wallR, 0.5));
        shaftFlareMat = prev?.shaftFlareMat ?? makeShaftFlareMaterial(hotCore, neonBase, blastDir, blastBias);
        shaftFlareMesh = prev?.shaftFlareMesh ?? new THREE.Mesh(_sharedShaftCylinderGeo, shaftFlareMat);
        const u = shaftFlareMat.uniforms;
        u.uBlastDir.value.copy(blastDir);
        u.uBlastBias.value = blastBias;
        u.uHotColor.value.copy(hotCore);
        u.uNeonColor.value.copy(neonBase);
        u.uIntensity.value = 0;
        const wallRadius = Math.max(0.5, shatterShaft.wallR - 0.08);
        shaftFlareMesh.scale.set(wallRadius, flareHeight, wallRadius);
        const centerWorldY = (yMin + yMax) * 0.5;
        // * Position in group-local space so cylinder sits centered on world shaft axis (0, *, 0).
        shaftFlareMesh.position.set(-origin.x, centerWorldY - origin.y, -origin.z);
        activate(shaftFlareMesh);
      }
    }
  }

  // --- 9. Arena-specific death finishes (DEATH-ARENA-GFX-1) ---
  // * - classicRecord: rising pit-shaft neon club-haze updraft + buoyant ember lift
  // * - backrooms: warm fluorescent dust billows + fluttering acoustic-tile/cardboard chips
  // * - rooftop: high-altitude crosswind shear + cool navy/city-neon skyline vapor wisps
  const arenaTheme = shatterArenaTheme;
  const arenaPlumes = [];
  /** @type {THREE.InstancedMesh | null} */
  let tileChipMesh = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let tileChipMat = null;
  /** @type {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, rx: number, ry: number, rz: number, ax: number, ay: number, az: number, s: number, phase: number, freq: number }[] | null} */
  let tileChips = null;
  let windX = 0;
  let windZ = 0;
  let emberBuoyancy = 0;

  if (arenaTheme === "classicRecord" && shatterShaft) {
    const radialDist = Math.hypot(origin.x, origin.z);
    if (radialDist < shatterShaft.wallR + 1.5 && origin.y < shatterShaft.topY + 2.5) {
      emberBuoyancy = 5.4; // * Embers draft upward out of the pit shaft.
      const updraftCount = lowQ ? 3 : medium ? 5 : 8;
      for (let i = 0; i < updraftCount; i += 1) {
        const a = (i / updraftCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
        const r = 0.2 + Math.random() * 0.9;
        const startScale = 0.75 + Math.random() * 0.45;
        const position = new THREE.Vector3(Math.cos(a) * r, 0.1 + Math.random() * 0.5, Math.sin(a) * r);
        arenaPlumes.push({
          position, rotation: Math.random() * Math.PI * 2,
          color: i % 2 === 0 ? neonBase.clone().lerp(hotCore, 0.25) : neonBase.clone().lerp(emberTint, 0.35),
          additive: true,
          vx: Math.cos(a) * (0.4 + Math.random() * 1.1),
          vy: 4.8 + Math.random() * 3.8,
          vz: Math.sin(a) * (0.4 + Math.random() * 1.1),
          startScale,
          endScale: startScale * (3.0 + Math.random() * 1.8),
          delayMs: 35 + i * 28,
          lifeMs: 850 + Math.random() * 300,
          spin: (Math.random() - 0.5) * 1.6,
          peakAlpha: 0.44,
          dragXZ: 0.7,
          dragY: 0.25,
        });
      }
    }
  } else if (arenaTheme === "backrooms") {
    // * Liminal fluorescent dust cloud billowing out of the void / ceiling drop.
    const dustCount = lowQ ? 3 : medium ? 5 : 7;
    for (let i = 0; i < dustCount; i += 1) {
      const a = (i / dustCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const spd = 1.1 + Math.random() * 2.1;
      const startScale = 0.65 + Math.random() * 0.4;
      const position = new THREE.Vector3(Math.cos(a) * 0.3, (Math.random() - 0.1) * 0.3, Math.sin(a) * 0.3);
      arenaPlumes.push({
        position, rotation: Math.random() * Math.PI * 2,
        color: i % 2 === 0 ? _dustLight.clone() : _dustMid.clone(),
        additive: false,
        vx: Math.cos(a) * spd,
        vy: 0.9 + Math.random() * 1.4,
        vz: Math.sin(a) * spd,
        startScale,
        endScale: startScale * (3.1 + Math.random() * 1.7),
        delayMs: 25 + i * 24,
        lifeMs: 900 + Math.random() * 280,
        spin: (Math.random() - 0.5) * 0.9,
        peakAlpha: 0.54,
        dragXZ: 1.7,
        dragY: 0.75,
      });
    }

    // * Fluttering flat off-white acoustic ceiling-tile & cardboard chips (InstancedMesh).
    const chipCount = lowQ ? 5 : medium ? 8 : 12;
    tileChipMat = prev?.tileChipMat ?? new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      toneMapped: true,
    });
    tileChipMesh = prev?.tileChipMesh ?? new THREE.InstancedMesh(_sharedTileChipGeo, tileChipMat, chipCount);
    tileChipMesh.name = "storeroomsTileChips";
    tileChipMesh.frustumCulled = false;
    tileChips = [];
    for (let i = 0; i < chipCount; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const elev = 0.35 + Math.random() * 0.85;
      const spd = 2.4 + Math.random() * 4.4;
      const item = {
        x: (Math.random() - 0.5) * 0.4,
        y: (Math.random() - 0.1) * 0.35,
        z: (Math.random() - 0.5) * 0.4,
        vx: Math.cos(a) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 2.2,
        vz: Math.sin(a) * Math.cos(elev) * spd,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        ax: (Math.random() - 0.5) * 9,
        ay: (Math.random() - 0.5) * 7,
        az: (Math.random() - 0.5) * 9,
        s: 0.65 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        freq: 4.5 + Math.random() * 4.0,
      };
      tileChips.push(item);
      _instMat.makeScale(item.s, item.s, item.s);
      tileChipMesh.setMatrixAt(i, _instMat);
      _instColor.copy(_tileOffWhite).lerp(_tileCardboard, Math.random() * 0.65);
      tileChipMesh.setColorAt(i, _instColor);
    }
    tileChipMesh.instanceMatrix.needsUpdate = true;
    if (tileChipMesh.instanceColor) tileChipMesh.instanceColor.needsUpdate = true;
    activate(tileChipMesh);
  } else if (arenaTheme === "rooftop") {
    // * High-altitude rooftop crosswind gust + streaming skyline vapor wisps.
    const windAng = 0.62 + (Math.random() - 0.5) * 0.35;
    const windSpeed = 6.2;
    windX = Math.cos(windAng) * windSpeed;
    windZ = Math.sin(windAng) * windSpeed;
    emberBuoyancy = 2.6;

    const vaporCount = lowQ ? 3 : medium ? 5 : 7;
    for (let i = 0; i < vaporCount; i += 1) {
      const spread = (Math.random() - 0.5) * 1.1;
      const isNeonTint = i % 2 === 0;
      const startScale = 0.6 + Math.random() * 0.45;
      const position = new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.2) * 0.4, (Math.random() - 0.5) * 0.5);
      arenaPlumes.push({
        position, rotation: Math.random() * Math.PI * 2,
        color: isNeonTint ? _nightVapor.clone().lerp(neonBase, 0.45) : _nightVapor.clone(),
        additive: isNeonTint,
        vx: windX * (0.55 + Math.random() * 0.45) + spread,
        vy: 1.4 + Math.random() * 1.9,
        vz: windZ * (0.55 + Math.random() * 0.45) - spread,
        startScale,
        endScale: startScale * (3.2 + Math.random() * 1.6),
        delayMs: 20 + i * 28,
        lifeMs: 880 + Math.random() * 280,
        spin: (Math.random() - 0.5) * 1.4,
        peakAlpha: isNeonTint ? 0.36 : 0.46,
        dragXZ: 0.45,
        dragY: 0.55,
      });
    }
  }

  scene.add(group);

  return {
    slot,
    motionQuery: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"),
    group,
    originX: origin.x,
    originY: origin.y,
    originZ: origin.z,
    arenaTheme,
    windX,
    windZ,
    emberBuoyancy,
    hotCore,
    neonBase,
    emberTint,
    flash,
    flashMat,
    flash2,
    flash2Mat,
    coreMesh,
    coreMat,
    glowMesh,
    glowMat,
    rings,
    smokes,
    arenaPlumes,
    tileChipMesh,
    tileChipMat,
    tileChips,
    sparkMesh,
    sparkMat,
    sparkItems,
    soot, glow, embers, emberPositions, emberColor, emberSize: lowQ ? 0.2 : 0.3,
    emberVel,
    scrapBarMesh,
    scrapBarMat,
    scrapBars,
    neonRodMesh,
    neonRodMat,
    neonRods,
    haloDisc,
    haloMat,
    shaftFlareMesh,
    shaftFlareMat,
    startMs: performance.now(),
    durationMs: SHATTER_DURATION_MS,
    // * Legacy aliases kept so any external debug that poked core/ring still finds something.
    ringMesh: rings[0]?.mesh ?? null,
    ringMat: rings[0]?.mat ?? null,
  };
}

/**
 * * Detaches a cart's visual meshes, carries their momentum through the impact,
 * * spawns an explosion at the cart center, and sets `cart.isShattering = true` so
 * * {@link syncCartMeshFromPhysics} stops updating the root pose.
 *
 * * Per-instance geometries are disposed on cleanup; shared source geometries
 * * (rave GLTF, procedural shared wheel/hub) are never disposed here.
 *
 * @param {any} cart Cart entity from {@link createCart}.
 * @param {THREE.Scene} scene Active Three.js scene (parts + explosion are reparented here).
 * @param {number} [neonHex=0xffffff] Player neon color for the explosion tint.
 * @returns {void}
 */
export function triggerCartShatter(cart, scene, neonHex = 0xffffff) {
  const mesh = cart?.mesh;
  if (!mesh || !scene || typeof mesh.traverse !== "function") {
    // eslint-disable-next-line no-console
    console.warn(
      "[cartShatter] triggerCartShatter skipped — invalid args:",
      "cart=", cart,
      "cart.mesh=", cart?.mesh,
      "scene=", scene,
      "traverseType=", cart?.mesh ? typeof cart.mesh.traverse : "n/a",
      "slotIndex=", cart?.slotIndex,
    );
    return;
  }
  // * Guard against double-trigger (host scheduleRespawn + late falls[] tail replay).
  if (cart.isShattering) return;

  cart.isShattering = true;

  // * A squash/boost tween in flight at KO time would leave mesh.scale mid-pulse
  // * (cancel skips onComplete) — snap back to base before debris capture so the
  // * shatter parts and the eventual respawn rebuild both see the true scale.
  resetCartPulseScale(mesh);

  // * Safety: detach any Camera children from the cart root before the root is frozen
  // * during shatter, preventing the camera from snapping away mid-explosion.
  const cameraChildren = mesh.children.filter((c) => c.isCamera);
  for (const cam of cameraChildren) {
    cam.updateWorldMatrix(true, false);
    _worldMat.copy(cam.matrixWorld);
    _worldMat.decompose(_worldPos, _worldQuat, _worldScale);
    mesh.remove(cam);
    scene.add(cam);
    cam.position.copy(_worldPos);
    cam.quaternion.copy(_worldQuat);
    cam.scale.copy(_worldScale);
  }

  // * Capture cart center in world space. Used as the explosion origin + outward bias point.
  const cartCenterWorld = new THREE.Vector3();
  mesh.updateMatrixWorld(true);
  mesh.getWorldPosition(cartCenterWorld);

  // * Stash the death world position on the cart so the death camera can pan toward it.
  cart._shatterDeathPos = cartCenterWorld.clone();

  /** @type {{ mesh: THREE.Mesh, cartMatrix: THREE.Matrix4, mount: THREE.Object3D | null, localMatrix: THREE.Matrix4, vel: THREE.Vector3, angVel: THREE.Vector3, sharedGeometry: boolean }[]} */
  const parts = [];

  // * Phase 1 — read-only traversal: collect all target meshes into a flat array,
  // * pruning entire cargoBay / cargoSupport / themedBasket subtrees so hidden
  // * grocery support instances or themed basket props never detach on death.
  /** @type {THREE.Mesh[]} */
  const meshesToShatter = [];
  const isExcludedShatterNode = (node) => Boolean(
    node.name === "cargoBay"
    || node.name === "cargoSupport"
    || node.name === "themedBasket"
    || node.name === "themedBasketBase"
    || node.userData?.isThemedBasket
    || node.userData?.isCupActor
    || node.userData?.isCargoSupport,
  );
  if (Array.isArray(mesh.children)) {
    /** @type {THREE.Object3D[]} */
    const stack = [mesh];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) continue;
      if (node !== mesh && isExcludedShatterNode(node)) continue;
      if (/** @type {any} */ (node).isMesh && /** @type {any} */ (node).geometry) {
        meshesToShatter.push(/** @type {THREE.Mesh} */ (node));
      }
      if (Array.isArray(node.children)) {
        for (let i = node.children.length - 1; i >= 0; i -= 1) {
          stack.push(node.children[i]);
        }
      }
    }
  } else {
    mesh.traverse((child) => {
      let cur = child;
      while (cur && cur !== mesh) {
        if (isExcludedShatterNode(cur)) return;
        cur = cur.parent;
      }
      if (child.isMesh && child.geometry) {
        meshesToShatter.push(child);
      }
    });
  }

  // Sample before respawn clears the body. Bound the carry so an extreme
  // launch does not take the whole effect out of the death camera's view.
  const gentle = settingsStore.getState().steadyCamera || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const v = cart.body?.linvel?.() ?? cart._lastNetLinvel;
  const w = cart.body?.angvel?.() ?? cart._lastNetAngvel;
  const incoming = new THREE.Vector3(v?.x || 0, v?.y || 0, v?.z || 0);
  const carry = new THREE.Vector3(incoming.x, 0, incoming.z).multiplyScalar(.19).clampLength(0, 5);
  const spin = new THREE.Vector3(w?.x || 0, w?.y || 0, w?.z || 0).multiplyScalar(.4).clampLength(0, 4);
  const energy = Math.min(1, Math.hypot(incoming.x, incoming.z, incoming.y * .45) / 34);
  const force = gentle ? .46 : .72 + energy * .46;

  // * Phase 2 — reparent each mesh to the scene at its captured world pose.
  // Keep the original local poses for podium portraits of eliminated carts.
  const toCart = mesh.matrixWorld.clone().invert();
  for (const child of meshesToShatter) {
    child.updateWorldMatrix(true, false);
    _worldMat.copy(child.matrixWorld);
    _worldMat.decompose(_worldPos, _worldQuat, _worldScale);

    // Reattach replay copies to their original wheel and fork pivots.
    const mount = child.parent;
    const localMatrix = child.matrix.clone();
    child.parent?.remove(child);
    scene.add(child);
    child.position.copy(_worldPos);
    child.quaternion.copy(_worldQuat);
    child.scale.copy(_worldScale);
    child.updateMatrixWorld(true);

    _outwardDir.set(
      _worldPos.x - cartCenterWorld.x,
      0,
      _worldPos.z - cartCenterWorld.z,
    );
    if (_outwardDir.lengthSq() < 1e-6) {
      const a = Math.random() * Math.PI * 2;
      _outwardDir.set(Math.cos(a), 0, Math.sin(a));
    } else {
      _outwardDir.normalize();
    }

    const speed = (SHATTER_LINEAR_SPEED_MIN
      + Math.random() * (SHATTER_LINEAR_SPEED_MAX - SHATTER_LINEAR_SPEED_MIN)) * force;
    const vel = new THREE.Vector3(
      _outwardDir.x * speed,
      (SHATTER_UPWARD_BIAS + Math.random() * 1.5) * force,
      _outwardDir.z * speed,
    ).addScaledVector(carry, gentle ? .3 : 1);

    const angVel = new THREE.Vector3(
      (Math.random() - 0.5) * 2 * SHATTER_ANGULAR_SPEED_MAX,
      (Math.random() - 0.5) * 2 * SHATTER_ANGULAR_SPEED_MAX,
      (Math.random() - 0.5) * 2 * SHATTER_ANGULAR_SPEED_MAX,
    ).multiplyScalar(force).addScaledVector(spin, gentle ? .3 : 1);

    parts.push({
      mesh: child,
      cartMatrix: new THREE.Matrix4().multiplyMatrices(toCart, _worldMat),
      mount, localMatrix,
      vel,
      angVel,
      sharedGeometry: Boolean(
        child.userData?.isSharedGeometry
        || child.userData?.sharesCartFrameGeometry
        || mount?.userData?.isRaveGltf
        || mesh.userData?.isRaveGltf,
      ),
    });
  }

  mesh.visible = false;
  if (cart.contactShadow) cart.contactShadow.visible = false;

  // * Underwater deaths (Sundial Station): clamp the explosion to the waterline and
  // * layer the water-death burst on top.
  const waterY = getWaterDeathSurfaceY();
  let explosionOrigin = cartCenterWorld;
  if (waterY != null && cartCenterWorld.y < waterY) {
    explosionOrigin = new THREE.Vector3(cartCenterWorld.x, waterY + 0.08, cartCenterWorld.z);
    // Move only detached visuals. Preserve the death pose for replay and scoring.
    const lift = explosionOrigin.y - cartCenterWorld.y;
    for (const part of parts) {
      part.mesh.position.y = Math.max(waterY + .05, part.mesh.position.y + lift);
      part.vel.y += gentle ? .8 : 2.6;
      part.vel.x *= .65;
      part.vel.z *= .65;
    }
    spawnWaterDeathBurst(cartCenterWorld.x, cartCenterWorld.z, neonHex);
  }
  const rig = gentle ? null : bindCartJoints(mesh, parts, incoming, energy);
  if (cart.cupRival) {
    scatterCupProps(scene, parts, cart, cart.fallEntryPos ?? cartCenterWorld, gentle);
  }
  const explosion = spawnExplosion(scene, explosionOrigin, neonHex);
  eliminationBurst(scene, explosionOrigin, neonHex);

  const tier = getQualityTier();
  const impacts = tier === "low" ? 0 : tier === "medium" ? 2 : tier === "ultra" ? 6 : 4;
  cart._shatterState = { parts, rig, force, explosion, waterY, neonHex, impacts: explosionOrigin === cartCenterWorld ? 0 : impacts };
}

/**
 * * True while a cart's shatter animation is still playing (elapsed < duration).
 *
 * @param {any} cart Cart entity.
 * @param {number} now Current time in milliseconds (performance.now() clock).
 * @returns {boolean}
 */
export function isShatterAnimating(cart, now) {
  const explosion = cart?._shatterState?.explosion;
  return Boolean(explosion) && now < explosion.startMs + explosion.durationMs;
}

/**
 * * Per-frame shatter animation: integrates detached cart parts and updates all
 * * explosion shaders, instanced velocity sparks, billowing smoke, cooling scrap,
 * * and optional shaft-wall neon flare.
 *
 * @param {any} cart Cart entity with `_shatterState`.
 * @param {number} dt Frame delta in seconds.
 * @param {number} now Current time in milliseconds.
 * @param {THREE.Camera} [camera] Active view, including the death camera.
 * @returns {boolean} True while the shatter owns the cart pose.
 */
export function updateShatterEffect(cart, dt, now, camera) {
  const state = cart?._shatterState;
  if (!state?.explosion || state.finished) return false;
  // Sudden Death can keep this state until round cleanup. The parts are
  // separate scene children and outlast the explosion group's fade.
  if (!isShatterAnimating(cart, now)) {
    state.finished = true;
    state.explosion.group.visible = false;
    for (const part of state.parts) part.mesh.visible = false;
    return false;
  }

  // * Animate detached cart parts: simple Euler integration with downward gravity + shaft ricochet.
  for (const part of state.parts) {
    const oldY = part.mesh.position.y;
    part.vel.y -= SHATTER_GRAVITY * dt;
    part.mesh.position.x += part.vel.x * dt;
    part.mesh.position.y += part.vel.y * dt;
    part.mesh.position.z += part.vel.z * dt;

    if (state.impacts > 0 && oldY > state.waterY && part.mesh.position.y <= state.waterY) {
      spawnSecondarySplash(part.mesh.position, .85, state.neonHex);
      state.impacts--;
    }
    if (shatterShaft && part.mesh.position.y < shatterShaft.topY) {
      const px = part.mesh.position.x;
      const pz = part.mesh.position.z;
      const r = Math.hypot(px, pz);
      const pen = r - shatterShaft.wallR;
      if (pen > 0 && pen < SHATTER_WALL_MAX_PENETRATION && r > 1e-4) {
        const ux = px / r;
        const uz = pz / r;
        const vRad = part.vel.x * ux + part.vel.z * uz;
        if (vRad > 0) {
          const j = (1 + SHATTER_WALL_RESTITUTION) * vRad;
          part.vel.x -= j * ux;
          part.vel.z -= j * uz;
          part.angVel.multiplyScalar(0.85);
        }
        const snapR = shatterShaft.wallR - 0.05;
        part.mesh.position.x = ux * snapR;
        part.mesh.position.z = uz * snapR;
      }
    }

    _angVelAxis.copy(part.angVel);
    const angSpeed = _angVelAxis.length();
    if (angSpeed > 1e-6) {
      _angVelAxis.multiplyScalar(1 / angSpeed);
      _deltaQuat.setFromAxisAngle(_angVelAxis, angSpeed * dt);
      part.mesh.quaternion.premultiply(_deltaQuat);
    }
  }

  const ex = state.explosion;

  const elapsed = Math.max(0, now - ex.startMs);
  if (state.rig && (ex.motionQuery?.matches || settingsStore.getState().steadyCamera)) state.rig = null;
  solveCartJoints(state.rig, dt, elapsed, shatterShaft);
  // A falling camera can enter the additive blast. Fade the light at the
  // actual explosion origin (including waterline clamping), not the debris.
  const distance = camera ? camera.getWorldPosition(_worldPos).distanceTo(ex.group.position) : 6;
  const light = THREE.MathUtils.smoothstep(distance, 0.75, 6);
  // Preserve the attack and expansion. Fade only the tail before host respawn.
  const tail = 1 - THREE.MathUtils.smoothstep(elapsed, 680, 960);
  ex.group.visible = tail > 0;
  const flash = settingsStore.getState().impactFlashesEnabled === false
    || ex.motionQuery?.matches ? 0 : light;
  const progress = Math.min(1, elapsed / ex.durationMs);
  const eased = easeOutCubic(progress);
  const easedFast = easeOutQuart(Math.min(1, elapsed / 420));

  // * 1. Primary starburst flash: crisp white-hot pop in first ~45ms, quick tail.
  const flashT = Math.min(1, elapsed / 220);
  const flashEnv = flashEnvelope(flashT, 0.14);
  ex.flashMat.opacity = flashEnv * 0.98 * flash;
  const blastScale = .7 + .3 * state.force;
  const flashScale = 0.65 + flashEnv * EXPLOSION_FLASH_PEAK_SCALE * blastScale * (1 - flashT * 0.25);
  ex.flash.scale.set(flashScale * 1.25, flashScale * 0.92, 1);
  ex.flash.material.rotation += 0.9 * dt;

  // * 1b. Secondary aftershock starburst (~95–290ms).
  if (ex.flash2 && ex.flash2Mat) {
    const f2 = Math.min(1, Math.max(0, (elapsed - 95) / 210));
    const f2Env = f2 > 0 ? flashEnvelope(f2, 0.2) : 0;
    ex.flash2Mat.opacity = f2Env * 0.58 * flash;
    const f2Scale = 0.75 + f2Env * 2.75;
    ex.flash2.scale.set(f2Scale * 1.15, f2Scale * 0.95, 1);
    ex.flash2.material.rotation -= 1.2 * dt;
  }

  // * 2. Turbulent plasma core fireball (custom GLSL).
  const coreT = Math.min(1, elapsed / 760);
  const coreScale = EXPLOSION_CORE_START_SCALE
    + (EXPLOSION_CORE_END_SCALE - EXPLOSION_CORE_START_SCALE) * easedFast;
  ex.coreMesh.scale.setScalar(coreScale * blastScale);
  ex.coreMesh.rotation.y += 1.4 * dt;
  ex.coreMesh.rotation.x += 0.7 * dt;
  ex.coreMat.uniforms.uProgress.value = coreT;
  ex.coreMat.uniforms.uOpacity.value = Math.max(0, 1 - Math.pow(coreT, 0.7)) * 0.96 * light;

  // * 3. Outer Fresnel plasma/ember shell (longer-lived billowing mantle).
  const shellT = Math.min(1, elapsed / 980);
  const shellScale = EXPLOSION_SHELL_START_SCALE
    + (EXPLOSION_SHELL_END_SCALE - EXPLOSION_SHELL_START_SCALE) * easeOutCubic(shellT);
  ex.glowMesh.scale.setScalar(shellScale * blastScale);
  ex.glowMesh.rotation.y -= 0.9 * dt;
  ex.glowMesh.rotation.z += 0.55 * dt;
  ex.glowMat.uniforms.uProgress.value = shellT;
  ex.glowMat.uniforms.uOpacity.value = Math.max(0, 1 - Math.pow(shellT, 0.85)) * 0.85 * light * tail;

  // * 4. Multi-axis shader shockwaves.
  for (const ring of ex.rings) {
    const local = (elapsed - ring.delayMs) / ring.lifeMs;
    if (local < 0 || local >= 1) {
      ring.mesh.visible = false;
      continue;
    }
    ring.mesh.visible = true;
    const lt = Math.min(1, Math.max(0, local));
    const re = easeOutQuart(lt);
    const scale = ring.startScale + (ring.endScale - ring.startScale) * re;
    ring.mesh.scale.setScalar(scale);
    ring.mat.uniforms.uProgress.value = lt;
    ring.mat.uniforms.uIntensity.value = ring.peakOpacity * light * tail;
  }

  // * 5. Dual-tone billowing smoke plumes (with optional rooftop crosswind shear).
  const windPushX = ex.windX || 0;
  const windPushZ = ex.windZ || 0;
  ex.soot.geometry.instanceCount = 0;
  ex.glow.geometry.instanceCount = 0;
  for (const particles of [ex.smokes, ex.arenaPlumes]) {
    const arena = particles === ex.arenaPlumes;
    const wind = arena ? 0.35 : 0.45;
    for (const p of particles) {
      const t = (elapsed - p.delayMs) / p.lifeMs;
      if (t < 0 || t >= 1) continue;
      p.vx += windPushX * wind * dt;
      p.vz += windPushZ * wind * dt;
      const pos = p.position;
      pos.x += p.vx * dt;
      pos.y += p.vy * dt;
      pos.z += p.vz * dt;
      const drag = Math.exp(-(p.dragXZ ?? 1.9) * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= Math.exp(-(p.dragY ?? 0.65) * dt);
      p.rotation += p.spin * dt;
      const size = p.startScale + (p.endScale - p.startScale) * easeOutCubic(t);
      const alpha = p.peakAlpha * Math.sin(t * Math.PI) * (1 - t * (arena ? 0.2 : 0.22)) * tail;
      writeBillboard(p.additive ? ex.glow : ex.soot, pos.x, pos.y, pos.z,
        size, p.rotation, p.color, alpha * (p.additive ? light : 1));
    }
  }
  uploadBillboards(ex.soot);
  uploadBillboards(ex.glow);

  // * 6. Velocity-aligned ballistic spark needles (InstancedMesh).
  if (ex.sparkMesh && ex.sparkItems) {
    const sparkDrag = Math.exp(-0.85 * dt);
    for (let i = 0; i < ex.sparkItems.length; i += 1) {
      const sp = ex.sparkItems[i];
      const st = Math.min(1, elapsed / (780 * sp.lifeMul));
      if (st >= 1) {
        _instMat.makeScale(0, 0, 0);
        ex.sparkMesh.setMatrixAt(i, _instMat);
        continue;
      }
      sp.vy -= 20 * dt;
      sp.vx = (sp.vx + windPushX * 0.5 * dt) * sparkDrag;
      sp.vz = (sp.vz + windPushZ * 0.5 * dt) * sparkDrag;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      bounceLocalParticleInShaft(ex.originX, ex.originY, ex.originZ, sp, 0.55);

      const speed = Math.hypot(sp.vx, sp.vy, sp.vz);
      if (speed > 1e-4) {
        _sparkDir.set(sp.vx / speed, sp.vy / speed, sp.vz / speed);
        _instQuat.setFromUnitVectors(_upAxis, _sparkDir);
      } else {
        _instQuat.identity();
      }
      const fade = 1 - st * st;
      const len = Math.min(1.85, Math.max(0.24, speed * 0.095)) * (0.45 + 0.55 * fade);
      const width = sp.width * (0.4 + 0.6 * fade);
      _instPos.set(sp.x, sp.y, sp.z);
      _instScale.set(width, len, width);
      _instMat.compose(_instPos, _instQuat, _instScale);
      ex.sparkMesh.setMatrixAt(i, _instMat);

      // * Cool from incandescent white-hot -> vivid player neon -> warm amber ember over flight.
      if (st < 0.3) {
        _instColor.copy(ex.hotCore).lerp(sp.warmMix > 0.25 ? _ember : ex.neonBase, st / 0.3);
      } else {
        const base = sp.warmMix > 0.25 ? _ember : ex.neonBase;
        _instColor.copy(base).lerp(ex.emberTint, (st - 0.3) / 0.7);
      }
      _instColor.multiplyScalar(0.55 + 1.45 * fade);
      ex.sparkMesh.setColorAt(i, _instColor);
    }
    ex.sparkMesh.instanceMatrix.needsUpdate = true;
    if (ex.sparkMesh.instanceColor) ex.sparkMesh.instanceColor.needsUpdate = true;
    const overallSparkT = Math.min(1, elapsed / 920);
    ex.sparkMat.opacity = Math.max(0, 1 - overallSparkT * overallSparkT) * light;
  }

  // * 6b. Slow curling ember motes (buoyant updraft in Cart Rave pit; crosswind drift on Night Shift).
  if (ex.embers) {
    const pos = ex.emberPositions;
    const embT = Math.min(1, elapsed / 1160);
    const alpha = 0.92 * (1 - embT * embT) * tail * light;
    const size = ex.emberSize * (1 - embT * 0.38);
    ex.embers.geometry.instanceCount = 0;
    const embDrag = Math.exp(-0.55 * dt);
    const embGrav = 4.2 - (ex.emberBuoyancy || 0);
    const tSec = elapsed * 0.001;
    for (let i = 0; i < ex.emberVel.length; i += 1) {
      const v = ex.emberVel[i];
      v.y -= embGrav * dt;
      v.x = (v.x + windPushX * 0.65 * dt) * embDrag;
      v.z = (v.z + windPushZ * 0.65 * dt) * embDrag;
      const curlX = Math.sin(tSec * v.freq + v.phase) * 0.75;
      const curlZ = Math.cos(tSec * v.freq * 0.85 + v.phase) * 0.75;
      pos[i * 3 + 0] += (v.x + curlX) * dt;
      pos[i * 3 + 1] += v.y * dt;
      pos[i * 3 + 2] += (v.z + curlZ) * dt;
      writeBillboard(ex.embers, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], size, 0, ex.emberColor, alpha);
    }
    uploadBillboards(ex.embers);
  }

  // * 6c. Sculpted cooling cart-scrap bars + broken neon rods (InstancedMesh).
  const debT = Math.min(1, elapsed / ex.durationMs);
  if (ex.scrapBarMesh && ex.scrapBars) {
    for (let i = 0; i < ex.scrapBars.length; i += 1) {
      const d = ex.scrapBars[i];
      d.vy -= 16 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      bounceLocalParticleInShaft(ex.originX, ex.originY, ex.originZ, d, 0.48);
      d.rx += d.ax * dt;
      d.ry += d.ay * dt;
      d.rz += d.az * dt;
      _instPos.set(d.x, d.y, d.z);
      _instEuler.set(d.rx, d.ry, d.rz);
      _instQuat.setFromEuler(_instEuler);
      const shrink = d.s * Math.max(0.01, 1 - debT * 0.35);
      _instScale.set(shrink, shrink, shrink);
      _instMat.compose(_instPos, _instQuat, _instScale);
      ex.scrapBarMesh.setMatrixAt(i, _instMat);
      // * Hot blast-heated edge cools to dark scuffed steel.
      _instColor.copy(ex.emberTint).lerp(_steelDark, Math.min(1, debT * 1.6));
      ex.scrapBarMesh.setColorAt(i, _instColor);
    }
    ex.scrapBarMesh.instanceMatrix.needsUpdate = true;
    if (ex.scrapBarMesh.instanceColor) ex.scrapBarMesh.instanceColor.needsUpdate = true;
    ex.scrapBarMat.opacity = 0.96 * Math.max(0, 1 - debT * 1.05) * tail;
  }

  if (ex.neonRodMesh && ex.neonRods) {
    for (let i = 0; i < ex.neonRods.length; i += 1) {
      const d = ex.neonRods[i];
      d.vy -= 15.5 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      bounceLocalParticleInShaft(ex.originX, ex.originY, ex.originZ, d, 0.52);
      d.rx += d.ax * dt;
      d.ry += d.ay * dt;
      d.rz += d.az * dt;
      _instPos.set(d.x, d.y, d.z);
      _instEuler.set(d.rx, d.ry, d.rz);
      _instQuat.setFromEuler(_instEuler);
      const shrink = d.s * Math.max(0.01, 1 - debT * 0.4);
      _instScale.set(shrink, shrink, shrink);
      _instMat.compose(_instPos, _instQuat, _instScale);
      ex.neonRodMesh.setMatrixAt(i, _instMat);
      const glowFade = Math.max(0, 1 - debT * 1.15);
      _instColor.copy(ex.hotCore).lerp(ex.neonBase, Math.min(1, debT * 2.1)).multiplyScalar(0.35 + glowFade * 1.1);
      ex.neonRodMesh.setColorAt(i, _instColor);
    }
    ex.neonRodMesh.instanceMatrix.needsUpdate = true;
    if (ex.neonRodMesh.instanceColor) ex.neonRodMesh.instanceColor.needsUpdate = true;
    ex.neonRodMat.opacity = 0.98 * Math.max(0, 1 - debT * 1.1) * tail * light;
  }

  // * 7. Wide ambient neon blast bounce halo.
  if (ex.haloDisc && ex.haloMat) {
    ex.haloDisc.scale.setScalar(1.0 + eased * 7.6);
    const haloEnv = progress < 0.1
      ? progress / 0.1
      : Math.max(0, 1 - (progress - 0.1) / 0.9);
    ex.haloMat.opacity = 0.42 * haloEnv * haloEnv * light * tail;
  }

  // * 8. Cart Rave knockout shaft wall neon bounce sleeve.
  if (ex.shaftFlareMat) {
    const sfT = Math.min(1, elapsed / 420);
    const sfEnv = flashEnvelope(sfT, 0.12);
    ex.shaftFlareMat.uniforms.uIntensity.value = sfEnv * 0.72 * flash;
  }

  // * 9. Storerooms fluttering acoustic-tile / cardboard chips (InstancedMesh).
  if (ex.tileChipMesh && ex.tileChips && ex.tileChipMat) {
    const tSec = elapsed * 0.001;
    const chipDrag = Math.exp(-1.65 * dt);
    for (let i = 0; i < ex.tileChips.length; i += 1) {
      const c = ex.tileChips[i];
      c.vy -= 5.8 * dt;
      c.vx *= chipDrag;
      c.vz *= chipDrag;
      const flutterX = Math.sin(tSec * c.freq + c.phase) * 1.1;
      const flutterZ = Math.cos(tSec * c.freq * 0.9 + c.phase) * 1.1;
      c.x += (c.vx + flutterX) * dt;
      c.y += c.vy * dt;
      c.z += (c.vz + flutterZ) * dt;
      c.rx += c.ax * dt;
      c.ry += c.ay * dt;
      c.rz += c.az * dt;
      _instPos.set(c.x, c.y, c.z);
      _instEuler.set(c.rx, c.ry, c.rz);
      _instQuat.setFromEuler(_instEuler);
      const shrink = c.s * Math.max(0.01, 1 - debT * 0.25);
      _instScale.set(shrink, shrink, shrink);
      _instMat.compose(_instPos, _instQuat, _instScale);
      ex.tileChipMesh.setMatrixAt(i, _instMat);
    }
    ex.tileChipMesh.instanceMatrix.needsUpdate = true;
    ex.tileChipMat.opacity = 0.94 * Math.max(0, 1 - debT * 1.05) * tail;
  }
  return true;
}

/**
 * * Tears down all shatter state: removes detached parts + explosion from the scene,
 * * disposes per-instance geometries (skipping shared source geometries) and all
 * * per-instance materials, then clears `cart._shatterState` and `cart.isShattering`.
 *
 * * Called by {@link doRespawn} when the cart teleports back to spawn.
 *
 * @param {any} cart Cart entity with `_shatterState`.
 * @param {THREE.Scene | null | undefined} scene Active Three.js scene.
 * @returns {void}
 */
export function cleanupShatter(cart, scene, opts = {}) {
  const state = cart?._shatterState;
  if (!state) return;

  // * Dispose + remove detached parts.
  const disposedMats = new Set();
  for (const part of state.parts) {
    if (scene) scene.remove(part.mesh);
    if (!part.sharedGeometry && part.mesh.geometry) {
      part.mesh.geometry.dispose();
    }
    const mat = part.mesh.material;
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        if (!m || m === opts?.retainFrame || disposedMats.has(m) || m.userData?.isSharedMaterial) continue;
        disposedMats.add(m);
      }
    }
  }
  // * PORT-03A: When called right before rebuildCartVisualsIntoRoot (respawn/rematch),
  // * disposing cart-part materials synchronously drops Three.js WebGLProgram.usedTimes
  // * to 0 for unique/all-shattered cart shaders (Material_tripo_part_0/1/7/15), causing
  // * gl.deleteProgram() followed 1 frame later by a 800-1315 ms synchronous HLSL recompile.
  // * Deferring disposal by 2 animation frames lets the rebuilt cart render first (cache hit,
  // * usedTimes 1 -> 2) before the old materials are freed cleanly (usedTimes 2 -> 1).
  if (disposedMats.size > 0) {
    const disposeAll = () => {
      for (const m of disposedMats) {
        m.dispose?.();
      }
    };
    if (opts?.deferPartMaterialDispose && typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        requestAnimationFrame(disposeAll);
      });
    } else {
      disposeAll();
    }
  }

  const ex = state.explosion;
  if (ex) {
    ex.group.removeFromParent();
    ex.group.visible = false;
    if (ex.slot && !ex.slot.retired) ex.slot.busy = false;
    else disposeExplosion(ex);
  }

  cart._shatterState = null;
  cart.isShattering = false;
  cart._shatterDeathPos = null;

  if (cart.mesh) cart.mesh.visible = true;
  if (cart.contactShadow) cart.contactShadow.visible = true;
}

// Four live carts plus one overlap slot. Extra effects use private resources so a late cleanup
// can never hide a newer blast or steal a slot from another cart.
let pool = null;

function disposeExplosion(ex) {
  ex.group.removeFromParent();
  for (const child of ex.group.children) {
    child.material.dispose();
    if (child.isInstancedMesh) child.dispose();
    if (child.geometry.isInstancedBufferGeometry) child.geometry.dispose();
  }
}

function poolKey() {
  return [Boolean(getWebGpuTsl()), getQualityTier(), shatterArenaTheme, Boolean(shatterShaft)].join("/");
}

function acquireSlot(scene) {
  if (pool?.scene !== scene || pool.key !== poolKey()) return null;
  const slot = pool.slots.find(item => !item.busy);
  if (slot) slot.busy = true;
  return slot ?? null;
}

/** Warm the actual objects in the main and mirror passes under the loading overlay. */
export function installShatterProgramWarmup(scene) {
  if (!scene) return;
  const key = poolKey();
  if (pool && (pool.scene !== scene || pool.key !== key)) {
    pool.group.removeFromParent();
    for (const slot of pool.slots) {
      slot.retired = true;
      if (!slot.busy) disposeExplosion(slot.template);
    }
    pool = null;
  }
  if (!pool) {
    const group = new THREE.Group();
    group.name = "shatterProgramWarmup";
    group.visible = false;
    group.position.y = -500;
    // Include the optional wall flare and updraft even for a first KO outside the pit.
    const origin = { x: 0, y: (shatterShaft?.topY ?? 0) - 4, z: 0 };
    const slots = Array.from({ length: 5 }, () => ({
      template: spawnExplosion(group, origin, 0xffffff, null),
      busy: false,
      retired: false,
    }));
    pool = { scene, key, group, slots };
  }
  if (pool.group.parent !== scene) scene.add(pool.group);
  for (const slot of pool.slots) {
    if (slot.busy) continue;
    const { group } = slot.template;
    group.visible = true;
    for (const child of group.children) child.visible = true;
    if (group.parent !== pool.group) pool.group.add(group);
  }
}
