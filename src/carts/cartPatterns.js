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
 *    Human foil (`opts.allowFoil`) tints the CartFrame with a 1-order grating lobe.
 */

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
  FOIL_PRINTS,
  getFoilGroove,
  getPatternAccentHexes,
  isFoilPattern,
  isMulticolorPattern,
  normalizePatternId,
} from "./cartPatternConfig.js";
import { publicUrl } from "../utils/publicUrl.js";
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
  chevron: Object.freeze({ repeat: 1.33, periodX: 128, periodY: 128, cell: 128 }),
  starburst: Object.freeze({ repeat: 1.35, periodX: 128, periodY: 128, cell: 128 }),
  barcode: Object.freeze({ repeat: 1.27, periodX: 128, periodY: 128, cell: 128 }),
  stripes: Object.freeze({ repeat: 1.85, periodX: 64, periodY: 64, cell: 64 }),
  checker: Object.freeze({ repeat: 2, periodX: 128, periodY: 128, cell: 32 }),
  dots: Object.freeze({ repeat: 1.5, periodX: 64, periodY: 64, cell: 32 }),
  waves: Object.freeze({ repeat: 1, periodX: 128, periodY: 128, cell: 64 }),
  bolt: Object.freeze({ repeat: 1.6, periodX: 128, periodY: 128, cell: 128 }),
  honeycomb: Object.freeze({ repeat: 1.5, periodX: 64, periodY: 128, cell: 64 }),
  diamond: Object.freeze({ repeat: 1.85, periodX: 64, periodY: 64, cell: 64 }),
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
  // Full-color prints catch the traveling reflection on bright metal and
  // gilding. Preserve shadow detail and skin tones outside the highlight.
  "\t\tif ( uFoilPrism > 2.5 ) {",
  "\t\t\tvec2 tile = vCartPatternUv * uPatternRepeat + uPatternOffset;",
  "\t\t\tfloat sweep = fract( dot( tile, vec2( 0.85, 0.38 ) ) + foilQAcross * 0.16 - uFoilPhase );",
  "\t\t\tfloat metal = smoothstep( 0.12, 0.56, dot( cartPatternSampleEmissive, vec3( 0.36, 0.44, 0.20 ) ) );",
  "\t\t\tfloat band = abs( 2.0 * sweep - 1.0 );",
  "\t\t\tfoilGlint = metal * smoothstep( 0.90, 1.0, band );",
  "\t\t\tfoilLambda = 425.0 + 230.0 * smoothstep( 0.28, 0.95, band );",
  "\t\t\tfoilW = max( 0.2 * foilW, metal * smoothstep( 0.2, 0.59, band ) * uFoilMask * uFoilStrength );",
  // Diamond catches a traveling white reflection on its silver facets (blue channel).
  "\t\t} else if ( uFoilPrism > 1.5 ) {",
  "\t\t\tvec2 tile = vCartPatternUv * uPatternRepeat;",
  "\t\t\tfloat sweep = fract( dot( tile, vec2( 1.0, 0.5 ) ) - uFoilPhase );",
  "\t\t\tfoilGlint = smoothstep( 0.18, 0.82, cartPatternSampleEmissive.b ) * smoothstep( 0.73, 1.0, abs( 2.0 * sweep - 1.0 ) );",
  "\t\t\tfoilW = max( foilW, foilGlint * uFoilMask * uFoilStrength );",
  // Cubes reserves green for cut edges. Fold the spectrum so it wraps without a seam.
  "\t\t} else if ( uFoilPrism > 0.5 ) {",
  "\t\t\tvec2 tile = vCartPatternUv * uPatternRepeat;",
  "\t\t\tfloat sweep = fract( tile.x + tile.y + dot( foilN, vec3( 0.29, 0.0, 0.37 ) ) + foilQAcross * 0.25 - uFoilPhase );",
  "\t\t\tfloat edge = smoothstep( 0.22, 0.85, cartPatternSampleEmissive.g );",
  "\t\t\tfoilLambda = mix( foilLambda, 420.0 + 240.0 * abs( 2.0 * sweep - 1.0 ), edge );",
  "\t\t\tfoilGlint = edge * smoothstep( 0.86, 1.0, abs( 2.0 * sweep - 1.0 ) );",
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
  const scale = isFoilPattern(patternId) ? 2 : 1;
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  if (scale > 1) ctx.scale(scale, scale);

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
    case "stripes": {
      // Broad racing bands with a thin pinstripe and staggered cutouts.
      for (let x = -size; x <= size; x += 64) {
        ctx.save();
        ctx.transform(1, 0, 1, 1, x, 0);
        ctx.fillStyle = dark;
        ctx.fillRect(0, 0, 24, size);
        ctx.fillRect(30, 0, 5, size);
        ctx.fillStyle = "#848484";
        ctx.fillRect(0, 0, 4, size);
        ctx.fillStyle = glow;
        for (let y = 0; y < size; y += 64) {
          for (let i = 0; i < 3; i++) ctx.fillRect(8, y + i * 8, 16, 4);
        }
        ctx.restore();
      }
      break;
    }
    case "checker": {
      // Distort a racing flag by one full wave per tile. Both sides of
      // every cell share the same edge curve, including at the wrap.
      const cell = PATTERN_MASK_LAYOUTS.checker.cell;
      const edge = (x, y) => y + (9 + 3 * Math.cos(y * Math.PI / 64)) * Math.sin(x * Math.PI / 64);
      for (let row = -1; row <= 4; row++) {
        const y = row * cell;
        for (let col = 0; col < 4; col++) {
          const x = col * cell;
          if ((row + col) % 2) continue;
          ctx.beginPath();
          for (let i = 0; i <= cell; i += 2) ctx.lineTo(x + i, edge(x + i, y));
          for (let i = cell; i >= 0; i -= 2) ctx.lineTo(x + i, edge(x + i, y + cell));
          ctx.closePath();
          ctx.fillStyle = dark;
          ctx.fill();
        }
      }
      break;
    }
    case "dots": {
      // Circuit retains the saved dots ID. Tracks meet at opposite tile edges.
      const cell = PATTERN_MASK_LAYOUTS.dots.periodX;
      const traces = new Path2D(
        "M0 6H18L28 16H46L56 6H64 M0 13H15L26 24H35 M64 13H58L50 21V36L42 44H28" +
        " M0 52H12L20 44V33L12 25H0 M64 25H57V39L44 52H34 M0 59H18L26 51V36H36" +
        " M64 59H50L45 64 M38 64V58H29 M38 0V8H32 M45 0L39 6 M8 64V59 M8 0V6",
      );
      ctx.fillStyle = "#111111";
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += cell) {
        for (let x = 0; x < size; x += cell) {
          ctx.save();
          ctx.translate(x, y);
          ctx.strokeStyle = glow;
          ctx.lineWidth = 2.6;
          ctx.stroke(traces);
          // Plated pads, dark drill holes and a chip with fine connector pins.
          for (const [px, py] of [[35, 24], [28, 44], [36, 36], [32, 8], [10, 25], [34, 52], [50, 29]]) {
            ctx.beginPath();
            ctx.arc(px, py, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = glow;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(px, py, 1.5, 0, Math.PI * 2);
            ctx.fillStyle = dark;
            ctx.fill();
          }
          ctx.fillStyle = "#bcbcbc";
          for (let p = 0; p < 4; p++) ctx.fillRect(1, 31 + 4 * p, 16, 2);
          ctx.fillStyle = dark;
          ctx.fillRect(4, 29, 10, 18);
          ctx.strokeStyle = "#939393";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(5, 30, 8, 16);
          ctx.fillStyle = glow;
          ctx.fillRect(7, 32, 3, 3);
          ctx.restore();
        }
      }
      break;
    }
    case "waves": {
      // CartFrame's three rows of openings cross the mask near 38, 61 and 82
      // units from the top of the texture. Place each crest on the plastic between rows.
      ctx.fillStyle = "#101010";
      ctx.fillRect(0, 0, size, size);
      ctx.translate(0, size);
      ctx.scale(1, -1);
      const swell = new Path2D("M0 47C21 47 13 5 43 6Q59 5 61 24C34 10 31 50 64 47V88H0Z");
      const foam = new Path2D(
        "M0 47C13 46 14 26 23 16Q21 10 29 11Q28 5 36 7Q40 0 46 6Q54 3 55 11Q63 12 61 24" +
        " Q57 18 54 22Q50 18 46 22Q40 22 41 29Q37 35 45 42C26 31 46 10 54 16C25 2 26 52 0 47Z",
      );
      const streak = new Path2D("M0 55C21 52 24 34 30 24Q23 53 9 56Q31 53 33 37Q37 53 64 55C45 60 41 56 34 51Q22 61 0 55Z");
      const spray = new Path2D("M52 27Q60 33 53 35Q49 34 52 27Z M15 17Q8 12 10 9Q15 6 15 17Z");
      const pitch = size / 3;
      // A low swell at the rim keeps full crests clear of the handle.
      for (let col = 0; col < 3; col++) {
        ctx.save();
        ctx.translate(col * pitch, 12);
        ctx.scale(pitch / 64, 0.35);
        ctx.fillStyle = "#484848";
        ctx.fill(streak);
        ctx.restore();
      }
      for (let row = 0; row < 2; row++) {
        for (let col = -1; col < 3; col++) {
          ctx.save();
          ctx.translate(col * pitch + (row ? 17 : 18), row ? 67 : 45);
          ctx.scale(pitch / 64, 0.52);
          ctx.fillStyle = row ? "#363636" : "#535353";
          ctx.fill(swell);
          ctx.fillStyle = "#a8a8a8";
          ctx.fill(streak);
          ctx.fillStyle = row ? glow : "#f3f3f3";
          ctx.fill(foam);
          ctx.fill(spray);
          ctx.beginPath();
          ctx.arc(60, 37, 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      break;
    }
    case "bolt": {
      // Storm. One continuous strike crosses each vertical tile boundary.
      // The short branches share the main channel and taper into fine leaders.
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, size, size);
      ctx.translate(0, size);
      ctx.scale(1, -1);
      const strike = new Path2D(
        "M58 0L60 7L55 12L58 18L42 28L47 29L39 36L42 43L31 49L44 46L51 49L58 46L53 57" +
        "L68 66L67 70L78 77L72 81L83 87L71 89L60 98L62 104L52 113L55 119L58 128",
      );
      const forks = new Path2D(
        "M58 18L74 25L79 32L88 33L85 38L104 51L101 58L117 68 M39 36L27 35L24 40L15 41L10 51" +
        " M53 57L46 64L35 66L38 69L22 79L26 83L17 96 M78 77L86 71L97 73L116 60" +
        " M60 98L47 102L36 99L25 106L27 108L12 120 M71 89L87 97L90 103L106 110",
      );
      const leaders = new Path2D(
        "M79 32L87 22L94 21L108 12 M104 51L110 48L116 52L125 48 M24 40L22 27L10 19" +
        " M97 73L109 83L120 84L124 89 M26 83L30 86L29 94L36 99 M35 66L25 64L19 70L7 71" +
        " M90 103L86 112L92 113L90 122 M47 102L38 112L32 114L29 124",
      );
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const [width, intensity] of [[20, 31], [12, 52], [7, 95], [4, 185], [2.3, 255]]) {
        for (const y of [-size, 0, size]) {
          ctx.save();
          ctx.translate(0, y);
          ctx.strokeStyle = `rgb(${intensity},${intensity},${intensity})`;
          ctx.lineWidth = width * 0.25;
          ctx.stroke(leaders);
          ctx.lineWidth = width * 0.56;
          ctx.stroke(forks);
          ctx.lineWidth = width;
          ctx.stroke(strike);
          ctx.restore();
        }
      }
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
    case "diamond": {
      // Interlaced silver bands with a brilliant-cut stone in each opening.
      const step = PATTERN_MASK_LAYOUTS.diamond.cell;
      ctx.fillStyle = "#a05f00";
      ctx.fillRect(0, 0, size, size);
      const ribbon = (x, y, direction, reach) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(direction * Math.PI / 4);
        const w = reach * 2;
        ctx.fillStyle = "#00ff00";
        ctx.fillRect(-reach, -4, w, 8);
        ctx.fillStyle = direction > 0 ? "#960069" : "#005da2";
        ctx.fillRect(-reach, -2.5, w, 5);
        ctx.fillStyle = "#0000ff";
        ctx.fillRect(-reach, -2.5, w, 2);
        ctx.restore();
      };
      for (const direction of [1, -1]) {
        for (let x = -size; x <= size; x += step) ribbon(x + size / 2, size / 2, direction, size);
      }
      for (let y = 0; y <= size; y += step) {
        for (let x = 0; x <= size; x += step) {
          ribbon(x, y, 1, 10);
          for (const offset of [0, step / 2]) {
            ctx.save();
            ctx.translate(x + step / 2 - offset, y + offset);
            // The basket's second UV points up. Keep the wide table at the top.
            const outline = new Path2D("M-17 4L-10 12H10L17 4L0 -15Z");
            ctx.strokeStyle = "#00ff00";
            ctx.lineWidth = 4;
            ctx.stroke(outline);
            ctx.fillStyle = "#0000ff";
            ctx.fill(outline);
            ctx.fillStyle = "#00837c";
            ctx.fill(new Path2D("M-17 4H-7L0 -15Z M0 12L7 4L10 12Z"));
            ctx.fillStyle = "#f0000f";
            ctx.fill(new Path2D("M-10 12L-7 4L0 12Z M7 4H17L0 -15Z"));
            ctx.fillStyle = "#0052ad";
            ctx.fill(new Path2D("M0 4H7L0 -15Z M10 12L17 4H12Z"));
            ctx.fillStyle = "#5900a6";
            ctx.fill(new Path2D("M-7 4L0 12L0 4Z M-17 4L-10 12L-12 4Z"));
            ctx.fillStyle = "#0000ff";
            ctx.fillRect(-16, 3, 32, 1.5);
            star(11, 10, 7, "#0000ff");
            ctx.restore();
          }
          star(x, y, 4, "#0000ff");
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

// Load a print only when equipped or when its sample is visible. The texture
// object is shared. Decode once before the locker caches its offscreen pass.
const printLoads = new Map();

export function preparePatternSamples() {
  for (const id of Object.keys(FOIL_PRINTS)) getPatternMaskTexture(id);
  return Promise.all(printLoads.values());
}

/** @param {CartPatternId} patternId */
function getPatternMaskTexture(patternId) {
  const id = normalizePatternId(patternId);
  const cached = maskTextureCache.get(id);
  if (cached) return cached;

  if (FOIL_PRINTS[id]) {
    if (typeof Image === "undefined") return getFallbackWhiteMaskTexture();
    const image = new Image();
    const print = new THREE.Texture();
    print.colorSpace = THREE.SRGBColorSpace;
    print.wrapS = print.wrapT = id === "starburst" ? THREE.RepeatWrapping : THREE.MirroredRepeatWrapping;
    image.src = publicUrl(FOIL_PRINTS[id]);
    const ready = image.decode().then(() => {
      print.image = image;
      print.needsUpdate = true;
    }).catch(error => console.warn("[cart pattern] Could not load", id, error));
    printLoads.set(id, ready);
    maskTextureCache.set(id, print);
    return print;
  }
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
    uPatternOffset: { value: 0 },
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
    shader.uniforms.uPatternOffset = uniforms.uPatternOffset;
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
          "uniform float uPatternOffset;",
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
          "\t\tvec3 cartPatternSample = texture2D( uPatternMask, vCartPatternUv * uPatternRepeat + uPatternOffset ).rgb;",
          "\t\tif ( uPatternMulticolor > 1.5 ) {",
          "\t\t\tdiffuseColor.rgb = mix( diffuseColor.rgb, cartPatternSample, uPatternStrength );",
          "\t\t} else if ( uPatternMulticolor > 0.5 ) {",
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
          "\t\tcartPatternSampleEmissive = texture2D( uPatternMask, vCartPatternUv * uPatternRepeat + uPatternOffset ).rgb;",
          "\t\tif ( uPatternMulticolor > 1.5 ) {",
          "\t\t\ttotalEmissiveRadiance = mix( totalEmissiveRadiance, cartPatternSampleEmissive * 0.42, uPatternStrength );",
          "\t\t} else if ( uPatternMulticolor > 0.5 ) {",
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
 * @param {boolean} [allowFoil] Human carts only. NPCs keep the printed pattern dry.
 */
function applyPatternToFrameMaterial(mat, patternId, neonHex, useUv1 = false, allowFoil = false) {
  const uniforms = ensureFramePatternInjection(mat, useUv1);
  const id = normalizePatternId(patternId);
  const enabled = id !== "classic";
  const hex = Number.isFinite(neonHex) ? neonHex : 0xffffff;
  const ud = /** @type {any} */ (mat.userData);

  if (enabled || useUv1) {
    uniforms.uPatternMask.value = getPatternMaskTexture(id);
    // On the rear panel, UV1 runs right to left and top to bottom. Rotate
    // the printed graphic about the panel center. Flat locker samples use UV0.
    const orient = useUv1 && FOIL_PRINTS[id];
    const repeat = repeatForPattern(id);
    uniforms.uPatternRepeat.value = orient ? -repeat : repeat;
    uniforms.uPatternOffset.value = orient ? (1 + repeat) / 2 : 0;
    uniforms.uPatternStrength.value = PATTERN_OVERLAY_OPACITY;
    // 0 = grayscale, 1 = three ink weights, 2 = full-color print.
    uniforms.uPatternMulticolor.value = FOIL_PRINTS[id] ? 2 : isMulticolorPattern(id) ? 1 : 0;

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

    if (isMulticolorPattern(id) && !FOIL_PRINTS[id]) {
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
  uniforms.uFoilPrism.value = !groove ? 0 : FOIL_PRINTS[id] ? 3 : id === "diamond" ? 2 : id === "cubes" ? 1 : 0;
  if (groove) {
    uniforms.uFoilStrength.value = 1;
    uniforms.uFoilMask.value = 1;
    uniforms.uFoilPitch.value = groove.pitchNm;
    uniforms.uFoilGain.value = id === "cubes" || FOIL_PRINTS[id] ? 0.9 : FOIL_GAIN;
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
 * @param {{ allowFoil?: boolean, allowWebGpuTsl?: boolean }} [opts] `allowFoil` is human-only; `allowWebGpuTsl` opts live gameplay carts into WebGPU NodeMaterial (preview carts stay WebGL).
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
