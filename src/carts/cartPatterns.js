/**
 * cartPatterns.js — Pattern detail baked into the cart wireframe body material.
 *
 * Pattern flow (menu → state → 3D cart):
 * 1. Menu PATTERNS tab calls `savePlayerCustomization({ pattern })` (customization.js).
 * 2. `loadPlayerCustomization().pattern` is read when spawning or recoloring carts.
 * 3. `resolveCartPatternForSlot()` picks the pattern id (local human → saved; remote humans →
 *    server-synced `slot.patternId`; NPCs → name-seeded pool pick — NET-LOOK-ACC-1).
 * 4. `applyCartPattern(mesh, patternId, neonHex, opts)` injects a mask sampler into the CartFrame's
 *    own MeshPhysicalMaterial (via `onBeforeCompile`) so pattern "valleys" read as darker
 *    tinted neon while the base wireframe keeps full emissive bloom — no second draw pass.
 *    Pattern foil (`opts.allowFoil`) tints the CartFrame with a 1-order grating lobe.
 */

import { staticTextureContext } from "../graphics/staticTextureContext.js";
import * as THREE from "three";
import { getWebGpuTsl } from "../scene.js";
import { settingsStore } from "../stores/settingsStore.js";
import {
  cartEmissiveIntensityForHex,
  emissiveRefHexForNeonHex,
} from "../utils.js";
import {
  FOIL_LAMBDA_MIN_NM,
  FOIL_LAMBDA_SPAN_NM,
  FOIL_SIGMA,
  FOIL_MOTION,
  getFoilGroove,
  getPatternAccentHexes,
  isFoilPattern,
  isMulticolorPattern,
  normalizePatternId,
} from "./cartPatternConfig.js";
import { drawPatternArt } from "./patternArt.js";
import { CART_WEAR_CACHE_KEY } from "./cartWear.js";

/** @typedef {import("./cartPatternConfig.js").CartPatternId} CartPatternId */

/** @type {Map<CartPatternId, THREE.Texture>} */
const maskTextureCache = new Map();

/** 1×1 white fallback so classic carts never bind a null sampler2D. */
let fallbackWhiteMaskTexture = null;
function getFallbackWhiteMaskTexture() {
  if (fallbackWhiteMaskTexture) return fallbackWhiteMaskTexture;
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  fallbackWhiteMaskTexture = tex;
  return tex;
}

export const PATTERN_MASK_SIZE = 128;
const MASK_REPEAT = 3;

// * Tile periods divide PATTERN_MASK_SIZE exactly. That is the seam contract: the generated
// * geometry reaches the opposite texture edge in the same phase before RepeatWrapping samples it.
export const PATTERN_MASK_LAYOUTS = Object.freeze({
  stripes: Object.freeze({ repeat: 1.6, periodX: 64, periodY: 128, cell: 64 }),
  checker: Object.freeze({ repeat: 2, periodX: 128, periodY: 128, cell: 32 }),
  dots: Object.freeze({ repeat: 2, periodX: 128, periodY: 128, cell: 128 }),
  waves: Object.freeze({ repeat: 1.8, periodX: 64, periodY: 64, cell: 32 }),
  honeycomb: Object.freeze({ repeat: 1.5, periodX: 64, periodY: 128, cell: 64 }),
  diamond: Object.freeze({ repeat: 2.1, periodX: 128, periodY: 128, cell: 64 }),
  chevron: Object.freeze({ repeat: 1.8, periodX: 128, periodY: 128, cell: 64 }),
  starburst: Object.freeze({ repeat: 2.1, periodX: 128, periodY: 128, cell: 64 }),
  barcode: Object.freeze({ repeat: 2.1, periodX: 128, periodY: 128, cell: 64 }),
  bolt: Object.freeze({ repeat: 1.9, periodX: 128, periodY: 128, cell: 64 }),
  cubes: Object.freeze({ repeat: 1.75, periodX: 128, periodY: 128, cell: 64 }),
});

const PATTERN_REPEAT = { classic: 1 };

/** @param {string} id @returns {number} */
function repeatForPattern(id) {
  return PATTERN_MASK_LAYOUTS[id]?.repeat ?? PATTERN_REPEAT[id] ?? MASK_REPEAT;
}

// * Overlay tuning — pattern valleys read as darker tinted neon; wire bloom stays full.
// * Reproduces the retired coplanar-overlay material in-shader: valley fragments blend
// * `uPatternStrength` of the way toward a `TINT_SCALE` diffuse tint + an emissive whose
// * radiance matches the old overlay (tint colour × `EMISSIVE_BOOST` intensity curve).
// * CART-COLOR-DEPTH-1 — the deep body base makes the old valley tint read too close to black.
// * Lift the patterned area without touching the classic path or the shared cart bloom curve.
const PATTERN_OVERLAY_TINT_SCALE = 0.38;
const FOIL_TINT_SCALE = 0.11;
const PATTERN_OVERLAY_EMISSIVE_BOOST = 0.40;
const PATTERN_OVERLAY_OPACITY = 0.95;

// * customProgramCacheKey values — patterned (enabled) vs unpatterned (classic) get distinct
// * programs so three never reuses one for the other. Two non-classic patterns share the ON
// * key and differ only by the uPatternMask texture uniform (no recompile on pattern swap).
const PATTERN_CACHE_KEY_ON = "cartPattern:1";
const PATTERN_CACHE_KEY_OFF = "cartPattern:0";

// * PATTERNS-FOIL-1 — luminance-preserving hue mix. Do not add HDR on wires (bloom bomb).
const FOIL_GAIN = 0.75;
const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const PRISM_CYCLE_MS = 6400;
const FOIL_LIGHT_DIR = new THREE.Vector3(0.35, 0.85, 0.4).normalize();

/** Injected after emissivemap so tests can lock the grating contract. */
export const FOIL_EMISSIVE_GLSL = [
  "\tif ( uFoilStrength > 0.0 ) {",
  "\t\tvec3 foilN = normalize( vFoilN ) * ( gl_FrontFacing ? 1.0 : -1.0 );",
  "\t\tvec3 foilMaskW = uPatternMulticolor > 0.5",
  "\t\t\t? cartPatternSampleEmissive",
  "\t\t\t: vec3( 1.0 - cartPatternSampleEmissive.r, cartPatternSampleEmissive.r, 0.0 );",
  "\t\tfloat foilMaskSum = foilMaskW.r + foilMaskW.g + foilMaskW.b;",
  "\t\tvec3 foilT;",
  "\t\tif ( foilMaskSum < 0.0001 ) {",
  "\t\t\tfoilT = normalize( vFoilT0 );",
  "\t\t} else {",
  "\t\t\tvec3 foilMaskN = foilMaskW / foilMaskSum;",
  "\t\t\tvec3 foilTRaw = foilMaskN.r * vFoilT0 + foilMaskN.g * vFoilT1 + foilMaskN.b * vFoilT2;",
  "\t\t\tfoilT = length( foilTRaw ) > 1e-4 ? normalize( foilTRaw ) : normalize( vFoilT0 );",
  "\t\t}",
  "\t\tvec3 foilWo = normalize( cameraPosition - vCartWorldPos );",
  "\t\tvec3 foilWi = normalize( uFoilLightDir );",
  "\t\tvec3 foilQ = foilWi + foilWo;",
  "\t\tfloat foilQAcross = abs( dot( foilQ, foilT ) );",
  `\t\tfloat foilLambda = ${FOIL_LAMBDA_MIN_NM.toFixed(1)} + ${FOIL_LAMBDA_SPAN_NM.toFixed(1)} * fract( foilQAcross * ( uFoilPitch / 1000.0 ) );`,
  "\t\tvec3 foilGRaw = cross( foilN, foilT );",
  "\t\tvec3 foilG = length( foilGRaw ) > 1e-4 ? normalize( foilGRaw ) : vec3( 0.0 );",
  `\t\tfloat foilAlong = dot( foilQ, foilG ) / ${FOIL_SIGMA.toFixed(2)};`,
  "\t\tfloat foilDensity = exp( -0.5 * foilAlong * foilAlong );",
  "\t\tfloat foilFront = step( 0.0, dot( foilN, foilWi ) ) * step( 0.0, dot( foilN, foilWo ) );",
  "\t\tfloat foilW = foilDensity * foilFront * uFoilMask * uFoilStrength;",
  "\t\tfloat foilGlint = 0.0;",
  // Mode 2: a white reflection sweeps across the pale rims (blue channel).
  "\t\tif ( uFoilPrism > 1.5 && uFoilPrism < 2.5 ) {",
  "\t\t\tvec2 tile = vCartPatternUv * uPatternRepeat;",
  "\t\t\tfloat sweep = fract( dot( tile, vec2( 1.0, 0.5 ) ) - uFoilPhase );",
  "\t\t\tfoilGlint = smoothstep( 0.18, 0.82, cartPatternSampleEmissive.b ) * smoothstep( 0.73, 1.0, abs( 2.0 * sweep - 1.0 ) );",
  "\t\t\tfoilW = max( foilW, foilGlint * uFoilMask * uFoilStrength );",
  // Modes 1 and 3 reserve green for rims. Fold the spectrum so it wraps without a seam.
  // Mode 1 adds a white flash.
  "\t\t} else if ( uFoilPrism > 0.5 ) {",
  "\t\t\tvec2 tile = vCartPatternUv * uPatternRepeat;",
  "\t\t\tfloat sweep = fract( tile.x + tile.y + dot( foilN, vec3( 0.29, 0.0, 0.37 ) ) + foilQAcross * 0.25 - uFoilPhase );",
  "\t\t\tfloat edge = smoothstep( 0.22, 0.85, cartPatternSampleEmissive.g );",
  "\t\t\tfoilLambda = mix( foilLambda, 420.0 + 240.0 * abs( 2.0 * sweep - 1.0 ), edge );",
  "\t\t\tfoilGlint = edge * step( uFoilPrism, 2.5 ) * smoothstep( 0.86, 1.0, abs( 2.0 * sweep - 1.0 ) );",
  "\t\t\tfoilW = max( foilW, edge * uFoilMask * uFoilStrength );",
  "\t\t}",
  "\t\tvec3 foilSpectral = vec3(",
  "\t\t\tsmoothstep( 500.0, 600.0, foilLambda ) * ( 1.0 - smoothstep( 650.0, 720.0, foilLambda ) ),",
  "\t\t\tsmoothstep( 450.0, 530.0, foilLambda ) * ( 1.0 - smoothstep( 580.0, 650.0, foilLambda ) ),",
  "\t\t\tsmoothstep( 380.0, 440.0, foilLambda ) * ( 1.0 - smoothstep( 490.0, 560.0, foilLambda ) )",
  "\t\t);",
  "\t\tvec3 foilRgb = foilSpectral * ( 0.35 + 0.65 * uFoilNeon );",
  "\t\tvec3 foilHue = foilRgb / max( max( foilRgb.r, foilRgb.g ), max( foilRgb.b, 0.0001 ) );",
  "\t\tfoilHue = mix( foilHue, vec3( 1.0 ), 0.92 * foilGlint );",
  "\t\tfloat foilEmissiveLum = max( max( totalEmissiveRadiance.r, totalEmissiveRadiance.g ), totalEmissiveRadiance.b );",
  "\t\tfloat foilDiffuseLum = max( max( diffuseColor.r, diffuseColor.g ), max( diffuseColor.b, 0.08 ) );",
  "\t\ttotalEmissiveRadiance = mix( totalEmissiveRadiance, foilHue * foilEmissiveLum, foilW * uFoilGain );",
  "\t\tdiffuseColor.rgb = mix( diffuseColor.rgb, foilHue * foilDiffuseLum, foilW * uFoilGain );",
  "\t}",
].join("\n");

/** Object-space groove axes → world T0..T2 / N. No screen derivatives. */
export const FOIL_VERTEX_GLSL = [
  "\tvCartWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
  "\tvec3 foilN = normalize( mat3( modelMatrix ) * objectNormal );",
  "\tvec3 foilFallbackAxis = abs( objectNormal.z ) < 0.9 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );",
  "\tvec3 foilFallbackT = normalize( cross( foilN, normalize( mat3( modelMatrix ) * foilFallbackAxis ) ) );",
  "\tvec3 foilAxis0 = normalize( mat3( modelMatrix ) * vec3( uFoilGroove0.x, 0.0, uFoilGroove0.y ) );",
  "\tvec3 foilAxis1 = normalize( mat3( modelMatrix ) * vec3( uFoilGroove1.x, 0.0, uFoilGroove1.y ) );",
  "\tvec3 foilAxis2 = normalize( mat3( modelMatrix ) * vec3( uFoilGroove2.x, 0.0, uFoilGroove2.y ) );",
  "\tvec3 foilT0 = cross( foilN, foilAxis0 );",
  "\tvec3 foilT1 = cross( foilN, foilAxis1 );",
  "\tvec3 foilT2 = cross( foilN, foilAxis2 );",
  "\tvFoilT0 = length( foilT0 ) > 1e-4 ? normalize( foilT0 ) : foilFallbackT;",
  "\tvFoilT1 = length( foilT1 ) > 1e-4 ? normalize( foilT1 ) : foilFallbackT;",
  "\tvFoilT2 = length( foilT2 ) > 1e-4 ? normalize( foilT2 ) : foilFallbackT;",
  "\tvFoilN = foilN;",
].join("\n");

/** @type {THREE.Color} */
const _patternColor = new THREE.Color();

/**
 * Monochrome masks are grayscale (white = full neon glow, black = darker valley).
 * Multicolor masks encode the three accent weights in RGB on a black background.
 * @param {CartPatternId} patternId
 * @returns {HTMLCanvasElement}
 */
function renderPatternMaskCanvas(patternId) {
  const size = PATTERN_MASK_SIZE;
  const canvas = document.createElement("canvas");
  // Keep the fine rings and beveled edges sharp in Customize. Generate
  // once per design, at the same UV scale as the 128-unit artwork.
  const scale = patternId === "classic" ? 1 : patternId === "honeycomb" || patternId === "cubes" ? 2 : 4;
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = staticTextureContext(canvas);
  if (!ctx) return canvas;
  if (scale > 1) ctx.scale(scale, scale);

  if (drawPatternArt(ctx, patternId, FOIL_MOTION[patternId] % 2 === 1)) return canvas;

  const glow = "#ffffff";
  const dark = "#000000";

  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Four-point glints link the final three finishes. A unit radius gives
  // the same shape on ring edges, diamond corners and crystal corners.
  const star = (x, y, radius, color) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(radius, radius);
    ctx.fillStyle = color;
    ctx.fill(new Path2D("M0 -1 Q0.12 -0.1 0.85 0 Q0.12 0.1 0 1 Q-0.12 0.1 -0.85 0 Q-0.12 -0.1 0 -1Z"));
    ctx.restore();
  };

  switch (patternId) {
    case "classic": {
      // The basket's second UV runs from the rim to the base. Keep the
      // solid neon paint, with a soft satin highlight down to the base.
      const satin = ctx.createLinearGradient(0, size, 0, 0);
      satin.addColorStop(0.2, "#bcbcbc");
      satin.addColorStop(0.34, glow);
      satin.addColorStop(0.7, "#676767");
      satin.addColorStop(0.84, "#757575");
      ctx.fillStyle = satin;
      ctx.fillRect(0, 0, size, size);
      break;
    }
    case "honeycomb": {
      // Orbit. The crescent, sky and ring reflect along different foil axes.
      ctx.fillStyle = "#00f300";
      ctx.fillRect(0, 0, size, size);
      const cell = PATTERN_MASK_LAYOUTS.honeycomb.cell;
      const planet = ctx.createRadialGradient(-7, 9, 0, 0, 0, 16);
      planet.addColorStop(0, "#0000ff");
      planet.addColorStop(0.4, "#b0004f");
      planet.addColorStop(0.66, "#ff0000");
      planet.addColorStop(0.97, "#16e900");
      planet.addColorStop(1, "#0000ff");
      for (let row = 0; row <= size / cell; row++) {
        for (let col = -1; col <= size / cell; col++) {
          ctx.save();
          ctx.translate(30 + cell * col + (row & 1) * cell / 2, cell * row - (row & 1 ? 16 : 12));
          // Alternate long and short glints among the pinpoints.
          for (const [x, y, radius] of [[23, -21, 9], [-23, 19, 5], [4, 32, 7]]) {
            star(x, y, radius, "#0000ff");
          }
          ctx.fillStyle = "#780087";
          for (const [x, y, r] of [[-20, -11, 2.2], [29, 6, 1.6], [-8, 23, 1.3], [14, 24, 1], [-19, -21, 1.1], [29, -4, 1.3]]) {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.rotate(-0.46);
          // Each ring passes behind the lit hemisphere and in front of the shadow.
          for (let half = 0; half < 2; half++) {
            if (half) {
              ctx.fillStyle = planet;
              ctx.beginPath();
              ctx.arc(0, 0, 16, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = "#0000ff";
              ctx.fill(new Path2D("M-15 0Q-13 18 5 15Q-11 12 -15 0Z"));
            }
            const from = half * Math.PI;
            ctx.beginPath();
            ctx.ellipse(0, 0, 26, 7.5, 0, from, from + Math.PI);
            ctx.lineWidth = 5.5;
            ctx.strokeStyle = "#00ff00";
            ctx.stroke();
            ctx.strokeStyle = "#0000ff";
            ctx.lineWidth = 3.2;
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(0, 0, 30, 11.5, 0, from, from + Math.PI);
            ctx.strokeStyle = "#f0000f";
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          star(-22, -4, 4, "#0000ff");
          ctx.restore();
        }
      }
      break;
    }
    case "cubes": {
      // Two nested cubes. Each band has three planes, a polished edge
      // and a dark return. The inner jewel remains legible through the foil.
      const ink = "#0000ff", neon = "#ff0000", ice = "#00ff00";
      const cell = PATTERN_MASK_LAYOUTS.cubes.cell;
      ctx.fillStyle = "#0000a0";
      ctx.fillRect(0, 0, size, size);
      const face = (color, d) => {
        ctx.fillStyle = color;
        ctx.fill(new Path2D(d));
      };
      for (let row = -1; row <= size / cell; row++) {
        for (let col = -1; col <= size / cell; col++) {
          ctx.save();
          ctx.translate(16 + col * cell + (row & 1) * cell / 2, 35 + row * cell);
          // A fine edge around the outer shell catches the moving reflection.
          face(ice, "M0 -32L28 -16V16L0 32L-28 16V-16Z");
          // Ground shadow and top facets.
          face(ink, "M0 -31L27 -16V16L0 31L-27 16V-16Z");
          face(ice, "M0 -30L26 -15L0 0L-26 -15Z");
          face("#cd3200", "M0 -27L22 -15L0 -3L-22 -15Z");
          face("#6b0094", "M0 -27L22 -15L0 -3Z");
          // Left and right faces turn away from the light at different angles.
          face("#9f0060", "M-26 -15L0 0V30L-26 15Z");
          face(neon, "M0 0L26 -15V15L0 30Z");
          face("#006699", "M0 0L26 -15V-12L0 3Z");
          face("#dd2200", "M-26 -15L0 0V3L-26 -12Z");
          // Recessed cutout and reflective inner walls.
          face(ink, "M0 -21L18 -11V11L0 21L-18 11V-11Z");
          face("#009966", "M-18 -11V11L-13 7V-8Z");
          face("#fa0500", "M-18 11L0 21V15L-13 7Z");
          face(ice, "M0 21L18 11L13 7L0 15Z");
          face("#770088", "M18 11V-11L13 -8V7Z");
          face("#6c0093", "M0 -20L16 -11L12 -8L0 -14L-12 -8L-16 -11Z");
          face(ice, "M0 -12L10 -6L0 0L-10 -6Z");
          face(neon, "M-10 -6L0 0V12L-10 6Z");
          face("#946b00", "M10 -6L0 0V12L10 6Z");
          face(ice, "M-10 -6L0 0L10 -6V-4L1 1V11L-1 11V1L-10 -4Z");
          face("#00af50", "M-10 6L-10 -6L-7 -4V4L0 9V12Z");
          face(ice, "M-26 -15L-24 -14V12L-26 15Z M26 -15V15L23 13V-11Z");
          face("#00b04f", "M0 30L26 15L23 13L0 27Z");
          if ((row + col) % 2 === 0) {
            star(-21, -15, 12, ice);
            star(20, 15, 5, ice);
          } else {
            star(17, 17, 9, ice);
          }
          ctx.restore();
        }
      }
      break;
    }
    default:
      break;
  }

  return canvas;
}

/** @param {CartPatternId} patternId */
function getPatternMaskTexture(patternId) {
  const id = normalizePatternId(patternId);
  const cached = maskTextureCache.get(id);
  if (cached) return cached;

  const canvas = renderPatternMaskCanvas(id);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = repeatForPattern(id);
  tex.repeat.set(rep, rep);
  tex.colorSpace = THREE.NoColorSpace;
  maskTextureCache.set(id, tex);
  return tex;
}

/**
 * Injects the pattern mask sampler into a CartFrame MeshPhysicalMaterial once (idempotent).
 * Returns the persistent uniform bag so callers can retune it without recompiling.
 *
 * The injected chunk modulates the standard color / emissive pipeline (it never replaces
 * `diffuseColor` or `totalEmissiveRadiance` wholesale), so per-frame recolor / leader-glow /
 * boost-pulse mutations of `material.color` / `material.emissive` keep flowing through.
 *
 * `useUv1` selects the second UV channel (`TEXCOORD_1` → three attribute `uv1`) for mask
 * sampling. The cartrave4 body's `TEXCOORD_0` carries a fragmented Tripo unwrap (plus the baked
 * albedo + wire-emissive), which shreds oriented patterns; a clean box-unwrapped `uv1` reads
 * correctly. Meshes without a second channel (procedural CartFrame) fall back to `uv`.
 *
 * @param {THREE.Material} mat
 * @param {boolean} [useUv1] Sample the mask from `uv1` (clean channel) instead of `uv`.
 * @returns {Record<string, THREE.IUniform>}
 */
function ensureFramePatternInjection(mat, useUv1 = false) {
  const ud = /** @type {any} */ (mat.userData);
  if (ud.cartPatternUniforms) return ud.cartPatternUniforms;

  // Both renderers read this phase when they upload the material. Leave the
  // mask and the cart still. Only the reflection travels over the cut edges.
  const prism = { value: 0 };
  /** @type {Record<string, THREE.IUniform>} */
  const uniforms = {
    uPatternMask: { value: getFallbackWhiteMaskTexture() },
    uPatternRepeat: { value: MASK_REPEAT },
    uPatternStrength: { value: 0 },
    uPatternMulticolor: { value: 0 },
    uPatternTint: { value: new THREE.Color(1, 1, 1) },
    uPatternEmissive: { value: new THREE.Color(0, 0, 0) },
    uPatternAccentA: { value: new THREE.Color(1, 1, 1) },
    uPatternAccentB: { value: new THREE.Color(1, 1, 1) },
    uPatternAccentC: { value: new THREE.Color(1, 1, 1) },
    uPatternAccentEmissiveA: { value: new THREE.Color(0, 0, 0) },
    uPatternAccentEmissiveB: { value: new THREE.Color(0, 0, 0) },
    uPatternAccentEmissiveC: { value: new THREE.Color(0, 0, 0) },
    uFoilStrength: { value: 0 },
    uFoilPrism: prism,
    uFoilPhase: {
      get value() {
        if (!prism.value || reducedMotion?.matches || settingsStore.getState().impactFlashesEnabled === false) return 0;
        return (performance.now() % PRISM_CYCLE_MS) / PRISM_CYCLE_MS;
      },
    },
    uFoilMask: { value: 1 },
    uFoilPitch: { value: 1180 },
    uFoilGain: { value: FOIL_GAIN },
    uFoilGroove0: { value: new THREE.Vector2(1, 0) },
    uFoilGroove1: { value: new THREE.Vector2(0, 1) },
    uFoilGroove2: { value: new THREE.Vector2(-1, 0) },
    uFoilLightDir: { value: FOIL_LIGHT_DIR.clone() },
    uFoilNeon: { value: new THREE.Color(1, 1, 1) },
  };
  ud.cartPatternUniforms = uniforms;
  ud.cartPatternEnabled = false;
  ud.cartPatternUv1 = !!useUv1;

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === "function") prevOnBeforeCompile.call(mat, shader, renderer);

    shader.uniforms.uPatternMask = uniforms.uPatternMask;
    shader.uniforms.uPatternRepeat = uniforms.uPatternRepeat;
    shader.uniforms.uPatternStrength = uniforms.uPatternStrength;
    shader.uniforms.uPatternMulticolor = uniforms.uPatternMulticolor;
    shader.uniforms.uPatternTint = uniforms.uPatternTint;
    shader.uniforms.uPatternEmissive = uniforms.uPatternEmissive;
    shader.uniforms.uPatternAccentA = uniforms.uPatternAccentA;
    shader.uniforms.uPatternAccentB = uniforms.uPatternAccentB;
    shader.uniforms.uPatternAccentC = uniforms.uPatternAccentC;
    shader.uniforms.uPatternAccentEmissiveA = uniforms.uPatternAccentEmissiveA;
    shader.uniforms.uPatternAccentEmissiveB = uniforms.uPatternAccentEmissiveB;
    shader.uniforms.uPatternAccentEmissiveC = uniforms.uPatternAccentEmissiveC;
    shader.uniforms.uFoilStrength = uniforms.uFoilStrength;
    shader.uniforms.uFoilPrism = uniforms.uFoilPrism;
    shader.uniforms.uFoilPhase = uniforms.uFoilPhase;
    shader.uniforms.uFoilMask = uniforms.uFoilMask;
    shader.uniforms.uFoilPitch = uniforms.uFoilPitch;
    shader.uniforms.uFoilGain = uniforms.uFoilGain;
    shader.uniforms.uFoilGroove0 = uniforms.uFoilGroove0;
    shader.uniforms.uFoilGroove1 = uniforms.uFoilGroove1;
    shader.uniforms.uFoilGroove2 = uniforms.uFoilGroove2;
    shader.uniforms.uFoilLightDir = uniforms.uFoilLightDir;
    shader.uniforms.uFoilNeon = uniforms.uFoilNeon;

    // * Route mask sampling through the chosen UV channel. `uv` is declared in three's vertex
    // * prefix; the second channel (`uv1`) is NOT declared unless a map uses it (our body maps
    // * only use `uv`), so we declare `attribute vec2 uv1;` ourselves — three rewrites it to
    // * `in vec2 uv1;` for GLSL3. The geometry must carry a `uv1` attribute (TEXCOORD_1).
    const patternUvAttr = useUv1 ? "uv1" : "uv";
    const foilVertexPars = [
      "uniform vec2 uFoilGroove0;",
      "uniform vec2 uFoilGroove1;",
      "uniform vec2 uFoilGroove2;",
      "varying vec3 vCartWorldPos;",
      "varying vec3 vFoilT0;",
      "varying vec3 vFoilT1;",
      "varying vec3 vFoilT2;",
      "varying vec3 vFoilN;",
    ].join("\n");
    const vertexCommon = useUv1
      ? `#include <common>\nattribute vec2 uv1;\nvarying vec2 vCartPatternUv;\n${foilVertexPars}`
      : `#include <common>\nvarying vec2 vCartPatternUv;\n${foilVertexPars}`;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", vertexCommon)
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>\n\tvCartPatternUv = ${patternUvAttr};`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>\n${FOIL_VERTEX_GLSL}`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform sampler2D uPatternMask;",
          "uniform float uPatternRepeat;",
          "uniform float uPatternStrength;",
          "uniform float uPatternMulticolor;",
          "uniform vec3 uPatternTint;",
          "uniform vec3 uPatternEmissive;",
          "uniform vec3 uPatternAccentA;",
          "uniform vec3 uPatternAccentB;",
          "uniform vec3 uPatternAccentC;",
          "uniform vec3 uPatternAccentEmissiveA;",
          "uniform vec3 uPatternAccentEmissiveB;",
          "uniform vec3 uPatternAccentEmissiveC;",
          "uniform float uFoilStrength;",
          "uniform float uFoilPrism;",
          "uniform float uFoilPhase;",
          "uniform float uFoilMask;",
          "uniform float uFoilPitch;",
          "uniform float uFoilGain;",
          "uniform vec3 uFoilLightDir;",
          "uniform vec3 uFoilNeon;",
          "varying vec2 vCartPatternUv;",
          "varying vec3 vCartWorldPos;",
          "varying vec3 vFoilT0;",
          "varying vec3 vFoilT1;",
          "varying vec3 vFoilT2;",
          "varying vec3 vFoilN;",
          "",
        ].join("\n"),
      )
      // * Monochrome patterns retain darker valleys. RGB textures route their three line
      // * families through brand-aligned accent uniforms without a shader-program swap.
      .replace(
        "#include <color_fragment>",
        [
          "#include <color_fragment>",
          "\tif ( uPatternStrength > 0.0 ) {",
          "\t\tvec3 cartPatternSample = texture2D( uPatternMask, vCartPatternUv * uPatternRepeat ).rgb;",
          "\t\tif ( uPatternMulticolor > 0.5 ) {",
          "\t\t\tvec3 cartPatternWeights = cartPatternSample * uPatternStrength;",
          "\t\t\tfloat cartPatternWeight = min( cartPatternWeights.r + cartPatternWeights.g + cartPatternWeights.b, 1.0 );",
          "\t\t\tvec3 cartPatternAccent = ( cartPatternWeights.r * uPatternAccentA + cartPatternWeights.g * uPatternAccentB + cartPatternWeights.b * uPatternAccentC ) / max( cartPatternWeight, 0.0001 );",
          "\t\t\tdiffuseColor.rgb = mix( diffuseColor.rgb, cartPatternAccent, cartPatternWeight );",
          "\t\t} else {",
          "\t\t\tfloat cartPatternValley = ( 1.0 - cartPatternSample.r ) * uPatternStrength;",
          "\t\t\tdiffuseColor.rgb = mix( diffuseColor.rgb, uPatternTint, cartPatternValley );",
          "\t\t}",
          "\t}",
        ].join("\n"),
      )
      // * Dim monochrome valleys, or use the same RGB classification for multicolor emissive.
      .replace(
        "#include <emissivemap_fragment>",
        [
          "#include <emissivemap_fragment>",
          "\tvec3 cartPatternSampleEmissive = vec3( 1.0 );",
          "\tif ( uPatternStrength > 0.0 ) {",
          "\t\tcartPatternSampleEmissive = texture2D( uPatternMask, vCartPatternUv * uPatternRepeat ).rgb;",
          "\t\tif ( uPatternMulticolor > 0.5 ) {",
          "\t\t\tvec3 cartPatternEmissiveWeights = cartPatternSampleEmissive * uPatternStrength;",
          "\t\t\tfloat cartPatternEmissiveWeight = min( cartPatternEmissiveWeights.r + cartPatternEmissiveWeights.g + cartPatternEmissiveWeights.b, 1.0 );",
          "\t\t\tvec3 cartPatternAccentEmissive = ( cartPatternEmissiveWeights.r * uPatternAccentEmissiveA + cartPatternEmissiveWeights.g * uPatternAccentEmissiveB + cartPatternEmissiveWeights.b * uPatternAccentEmissiveC ) / max( cartPatternEmissiveWeight, 0.0001 );",
          "\t\t\ttotalEmissiveRadiance = mix( totalEmissiveRadiance, cartPatternAccentEmissive, cartPatternEmissiveWeight );",
          "\t\t} else {",
          "\t\t\tfloat cartPatternValleyEmissive = ( 1.0 - cartPatternSampleEmissive.r ) * uPatternStrength;",
          "\t\t\ttotalEmissiveRadiance = mix( totalEmissiveRadiance, uPatternEmissive, cartPatternValleyEmissive );",
          "\t\t}",
          "\t}",
          FOIL_EMISSIVE_GLSL,
        ].join("\n"),
      );
  };

  // * Enabled state + UV channel gate the program cache: patterned/unpatterned never collide,
  // * and a `uv`-compiled program is never reused for a `uv1` body (distinct vertex shaders).
  mat.customProgramCacheKey = () => {
    const u = /** @type {any} */ (mat.userData);
    const base = u.cartPatternEnabled ? PATTERN_CACHE_KEY_ON : PATTERN_CACHE_KEY_OFF;
    // * Wear (cartWear.js) injects into the same onBeforeCompile chain on rave GLTF bodies;
    // * the procedural fallback body has none, so the two must never share a program.
    const wear = u.cartWear === true ? `:${CART_WEAR_CACHE_KEY}` : "";
    return `${base}:${u.cartPatternUv1 ? "uv1" : "uv"}${wear}`;
  };

  // * First injection on an already-compiled material must trigger a recompile.
  mat.needsUpdate = true;
  return uniforms;
}

/**
 * Applies (or clears) a pattern on a CartFrame material by retuning the injected uniforms.
 * Classic uses satin shading on the authored basket and stays solid on the fallback mesh.
 * A recompile only happens when the enabled state itself flips (uses a distinct cache key).
 *
 * @param {THREE.Material} mat
 * @param {CartPatternId} patternId
 * @param {number} neonHex
 * @param {boolean} [useUv1] Sample the mask from the clean `uv1` channel (see injection docs).
 * @param {boolean} [allowFoil] Enable foil on eligible prints.
 */
function applyPatternToFrameMaterial(mat, patternId, neonHex, useUv1 = false, allowFoil = false) {
  const uniforms = ensureFramePatternInjection(mat, useUv1);
  const id = normalizePatternId(patternId);
  const enabled = id !== "classic";
  const hex = Number.isFinite(neonHex) ? neonHex : 0xffffff;
  const ud = /** @type {any} */ (mat.userData);

  if (enabled || useUv1) {
    uniforms.uPatternMask.value = getPatternMaskTexture(id);
    uniforms.uPatternRepeat.value = repeatForPattern(id);
    uniforms.uPatternStrength.value = PATTERN_OVERLAY_OPACITY;
    // 0 = grayscale, 1 = three ink weights.
    uniforms.uPatternMulticolor.value = isMulticolorPattern(id) ? 1 : 0;

    // * Linear-space neon (setHex already converts sRGB → linear under ColorManagement).
    const inkScale = isFoilPattern(id) ? FOIL_TINT_SCALE : PATTERN_OVERLAY_TINT_SCALE;
    _patternColor.setHex(hex);
    /** @type {THREE.Color} */ (uniforms.uFoilNeon.value).copy(_patternColor);
    /** @type {THREE.Color} */ (uniforms.uPatternTint.value)
      .copy(_patternColor)
      .multiplyScalar(inkScale);

    const refHex = emissiveRefHexForNeonHex(hex);
    const emissiveIntensity = cartEmissiveIntensityForHex(refHex, PATTERN_OVERLAY_EMISSIVE_BOOST);
    /** @type {THREE.Color} */ (uniforms.uPatternEmissive.value)
      .copy(_patternColor)
      .multiplyScalar(inkScale * emissiveIntensity);

    if (isMulticolorPattern(id)) {
      const accents = getPatternAccentHexes(id, hex);
      const accentUniforms = [
        uniforms.uPatternAccentA,
        uniforms.uPatternAccentB,
        uniforms.uPatternAccentC,
      ];
      const accentEmissiveUniforms = [
        uniforms.uPatternAccentEmissiveA,
        uniforms.uPatternAccentEmissiveB,
        uniforms.uPatternAccentEmissiveC,
      ];
      for (let i = 0; i < accents.length; i += 1) {
        _patternColor.setHex(accents[i]);
        /** @type {THREE.Color} */ (accentUniforms[i].value).copy(_patternColor);
        const accentIntensity = cartEmissiveIntensityForHex(
          emissiveRefHexForNeonHex(accents[i]),
          PATTERN_OVERLAY_EMISSIVE_BOOST,
        );
        /** @type {THREE.Color} */ (accentEmissiveUniforms[i].value)
          .copy(_patternColor)
          .multiplyScalar(accentIntensity);
      }
    }
  } else {
    uniforms.uPatternStrength.value = 0;
    uniforms.uPatternMulticolor.value = 0;
  }

  const groove = allowFoil && isFoilPattern(id) ? getFoilGroove(id) : null;
  uniforms.uFoilPrism.value = groove ? FOIL_MOTION[id] ?? 0 : 0;
  if (groove) {
    uniforms.uFoilStrength.value = 1;
    uniforms.uFoilMask.value = 1;
    uniforms.uFoilPitch.value = groove.pitchNm;
    uniforms.uFoilGain.value = FOIL_MOTION[id] % 2 ? 0.9 : FOIL_GAIN;
    const grooveUniforms = [uniforms.uFoilGroove0, uniforms.uFoilGroove1, uniforms.uFoilGroove2];
    for (let i = 0; i < 3; i += 1) {
      const angle = groove.angles[i];
      /** @type {THREE.Vector2} */ (grooveUniforms[i].value).set(Math.cos(angle), Math.sin(angle));
    }
    /** @type {THREE.Vector3} */ (uniforms.uFoilLightDir.value).copy(FOIL_LIGHT_DIR);
  } else {
    uniforms.uFoilStrength.value = 0;
  }

  if (ud.cartPatternEnabled !== enabled) {
    ud.cartPatternEnabled = enabled;
    // * Program cache key changed (classic ↔ patterned) — force a recompile on WebGL materials.
    if (!/** @type {any} */ (mat).isNodeMaterial) {
      mat.needsUpdate = true;
    }
  }
}

/**
 * Removes legacy pattern meshes from older builds (flat-panel overlays + the coplanar
 * CartFramePattern sibling that predated the in-material mask).
 * @param {THREE.Object3D} root
 */
function removeLegacyPatternMeshes(root) {
  for (const name of ["CartPatternOverlays", "CartFramePattern"]) {
    const legacy = root.getObjectByName(name);
    if (!legacy) continue;

    legacy.traverse((child) => {
      const c = /** @type {any} */ (child);
      if (!c.isMesh) return;
      if (!c.userData?.sharesCartFrameGeometry) c.geometry?.dispose();
      const mat = c.material;
      if (mat && !Array.isArray(mat)) mat.dispose?.();
    });
    legacy.parent?.remove(legacy);
  }
}

/**
 * Applies or clears a pattern on the merged CartFrame wireframe material.
 * The base CartFrame keeps full neon bloom; masked "valleys" read as darker tinted detail.
 *
 * @param {THREE.Object3D | null | undefined} root
 * @param {CartPatternId | string} patternId
 * @param {number} [neonHex] Cart neon hex for the valley tint (independent of base glow).
 * @param {{ allowFoil?: boolean, allowWebGpuTsl?: boolean }} [opts] `allowFoil` enables the pattern finish; `allowWebGpuTsl` opts live gameplay carts into WebGPU NodeMaterial (preview carts stay WebGL).
 */
export function applyCartPattern(root, patternId, neonHex, opts) {
  if (!root) return;

  removeLegacyPatternMeshes(root);

  const frameMesh = root.getObjectByName("CartFrame");
  if (!(/** @type {any} */ (frameMesh)?.isMesh)) return;

  const mat = /** @type {THREE.Mesh} */ (frameMesh).material;
  if (!mat || Array.isArray(mat)) return;

  // * Prefer the clean second UV channel when the body carries one (re-UV'd cartrave4 export);
  // * meshes with only TEXCOORD_0 (procedural CartFrame, current GLB) fall back to `uv`.
  const useUv1 = !!(/** @type {THREE.Mesh} */ (frameMesh).geometry?.getAttribute?.("uv1"));

  applyPatternToFrameMaterial(
    mat,
    normalizePatternId(patternId),
    neonHex ?? 0xffffff,
    useUv1,
    opts?.allowFoil === true,
  );

  // * M4 GFX-03: only upgrade live gameplay carts (explicit opt-in) to WebGPU NodeMaterial;
  // * Menu & Customize CartPreview own a WebGLRenderer and must stay MeshPhysicalMaterial.
  const tsl = opts?.allowWebGpuTsl === true ? getWebGpuTsl() : null;
  if (tsl && mat.userData?.cartPatternUniforms) {
    const frame = /** @type {THREE.Mesh} */ (frameMesh);
    tsl.upgradeCartMaterialToTsl(frame, mat.userData.cartPatternUniforms, useUv1);
    if (frame.material !== mat) {
      syncBasketUprights(root, frame);
      let stillUsed = false;
      root.traverse((child) => {
        const c = /** @type {any} */ (child);
        if (!c.isMesh || c === frame) return;
        if (Array.isArray(c.material) ? c.material.includes(mat) : c.material === mat) {
          stillUsed = true;
        }
      });
      if (!stillUsed) mat.dispose?.();
    }
  }
}

/**
 * The two upright meshes use the basket's finish. Keep them on the same
 * material and uniform clock after a WebGPU upgrade or a respawn.
 * @param {THREE.Object3D} root
 * @param {THREE.Mesh} frame
 */
export function syncBasketUprights(root, frame) {
  for (const name of ["tripo_part_15", "tripo_part_16"]) {
    const post = /** @type {THREE.Mesh} */ (root.getObjectByName(name));
    if (!post?.geometry?.hasAttribute("uv1")) continue;
    post.material = frame.material;
    post.onBeforeRender = frame.onBeforeRender;
  }
}
