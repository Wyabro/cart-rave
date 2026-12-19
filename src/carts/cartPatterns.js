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
import {
  cartEmissiveIntensityForHex,
  emissiveRefHexForNeonHex,
} from "../utils.js";
import {
  FOIL_LAMBDA_MIN_NM,
  FOIL_LAMBDA_SPAN_NM,
  FOIL_SIGMA,
  getFoilGroove,
  getPatternAccentHexes,
  isFoilPattern,
  isMulticolorPattern,
  normalizePatternId,
} from "./cartPatternConfig.js";
import { CART_WEAR_CACHE_KEY } from "./cartWear.js";

/** @typedef {import("./cartPatternConfig.js").CartPatternId} CartPatternId */

/** @type {Map<CartPatternId, THREE.CanvasTexture>} */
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
  stripes: Object.freeze({ repeat: 1.85, periodX: 64, periodY: 64, cell: 64 }),
  checker: Object.freeze({ repeat: 2, periodX: 128, periodY: 128, cell: 32 }),
  dots: Object.freeze({ repeat: 1.5, periodX: 64, periodY: 64, cell: 32 }),
  waves: Object.freeze({ repeat: 1.55, periodX: 64, periodY: 64, cell: 32 }),
  bolt: Object.freeze({ repeat: 1.6, periodX: 64, periodY: 128, cell: 64 }),
  honeycomb: Object.freeze({ repeat: 1.5, periodX: 64, periodY: 128, cell: 64 }),
  diamond: Object.freeze({ repeat: 1.25, periodX: 64, periodY: 64, cell: 64 }),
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
  // Cubes reserves green for cut edges. Fold the spectrum so it wraps without a seam.
  "\t\tif ( uFoilPrism > 0.5 ) {",
  "\t\t\tvec2 tile = vCartPatternUv * uPatternRepeat;",
  "\t\t\tfloat sweep = fract( tile.x + tile.y + dot( foilN, vec3( 0.29, 0.0, 0.37 ) ) + foilQAcross * 0.25 );",
  "\t\t\tfloat edge = smoothstep( 0.22, 0.85, cartPatternSampleEmissive.g );",
  "\t\t\tfoilLambda = mix( foilLambda, 420.0 + 240.0 * abs( 2.0 * sweep - 1.0 ), edge );",
  "\t\t\tfoilW = max( foilW, edge * uFoilMask * uFoilStrength );",
  "\t\t}",
  "\t\tvec3 foilSpectral = vec3(",
  "\t\t\tsmoothstep( 500.0, 600.0, foilLambda ) * ( 1.0 - smoothstep( 650.0, 720.0, foilLambda ) ),",
  "\t\t\tsmoothstep( 450.0, 530.0, foilLambda ) * ( 1.0 - smoothstep( 580.0, 650.0, foilLambda ) ),",
  "\t\t\tsmoothstep( 380.0, 440.0, foilLambda ) * ( 1.0 - smoothstep( 490.0, 560.0, foilLambda ) )",
  "\t\t);",
  "\t\tvec3 foilRgb = foilSpectral * ( 0.35 + 0.65 * uFoilNeon );",
  "\t\tvec3 foilHue = foilRgb / max( max( foilRgb.r, foilRgb.g ), max( foilRgb.b, 0.0001 ) );",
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

  switch (patternId) {
    case "classic": {
      // The basket's second UV runs from the rim to the base. Keep the
      // solid neon paint, with a satin highlight and a bright lower lip.
      const satin = ctx.createLinearGradient(0, size, 0, 0);
      satin.addColorStop(0.2, "#bcbcbc");
      satin.addColorStop(0.34, glow);
      satin.addColorStop(0.7, "#676767");
      satin.addColorStop(0.75, "#404040");
      satin.addColorStop(0.765, glow);
      satin.addColorStop(0.78, glow);
      satin.addColorStop(0.81, "#757575");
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
      // The first foil finish. Paired circuit traces turn through chamfered corners.
      const circuit = new Path2D("M0 8H14L23 17V39L32 48H48L56 56V64 M8 64V46L0 38 M56 0V8H64 M38 0V14L48 24H64 M0 24H9L15 30V49L24 58V64 M24 0V7 M54 38H64");
      const branch = new Path2D("M0 16H11L18 23V42L32 56H44L50 62V64 M50 0V13L53 16H64 M32 0V14L44 26V34L54 44H64 M0 44L3 47V64 M3 0V2 M32 64V56");
      ctx.fillStyle = "#292929";
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 64) {
        for (let x = 0; x < size; x += 64) {
          ctx.save();
          ctx.translate(x, y);
          ctx.lineWidth = 6;
          ctx.strokeStyle = glow;
          ctx.stroke(circuit);
          ctx.lineWidth = 2;
          ctx.strokeStyle = "#bcbcbc";
          ctx.stroke(branch);
          ctx.fillStyle = dark;
          ctx.fillRect(26, 24, 14, 14);
          ctx.fillStyle = glow;
          ctx.fillRect(29, 27, 8, 8);
          ctx.restore();
        }
      }
      break;
    }
    case "waves": {
      // Stagger the crests. Two bright foam lines follow each swell.
      ctx.fillStyle = "#282828";
      ctx.fillRect(0, 0, size, size);
      const wave = new Path2D("M0 12 C22 12 24 -19 51 -8 Q34 -7 38 1 Q42 11 64 12 V38 H0Z");
      const curl = new Path2D("M0 24 C24 24 26 1 34 -1 C29 6 42 24 64 24");
      for (let row = -1; row <= 4; row++) {
        for (let col = -1; col <= 2; col++) {
          ctx.save();
          ctx.translate(col * 64 + (row & 1) * 32, row * 32);
          ctx.fillStyle = "#4d4d4d";
          ctx.fill(wave);
          ctx.lineWidth = 4;
          ctx.strokeStyle = glow;
          ctx.stroke(new Path2D("M0 12 C22 12 24 -19 51 -8 Q34 -7 38 1 Q42 11 64 12"));
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = "#bcbcbc";
          ctx.stroke(curl);
          ctx.fillStyle = glow;
          ctx.fill(new Path2D("M42 1Q45 -6 52 -4Q49 -1 42 1 M55 -5L58 -8L61 -5L58 -2Z"));
          ctx.restore();
        }
      }
      break;
    }
    case "bolt": {
      // Wide, angular strokes stay visible through the basket openings.
      ctx.fillStyle = "#171717";
      ctx.fillRect(0, 0, size, size);
      const bolt = new Path2D("M4 -16L-20 4L-4 3L-22 24L21 -5L5 -4L24 -16Z");
      for (let row = -1; row <= 3; row++) {
        for (let col = -1; col <= 2; col++) {
          ctx.save();
          ctx.translate(col * 64 + (row & 1) * 32, row * 64 + 12);
          ctx.strokeStyle = "#555555";
          ctx.lineWidth = 3;
          ctx.stroke(new Path2D("M-28 -27L-13 -27L-32 -9 M28 0L9 16H24L6 32"));
          ctx.lineJoin = "round";
          ctx.lineWidth = 9;
          ctx.strokeStyle = "#595959";
          ctx.stroke(bolt);
          ctx.lineWidth = 5;
          ctx.strokeStyle = dark;
          ctx.stroke(bolt);
          ctx.fillStyle = glow;
          ctx.fill(bolt);
          ctx.fill(new Path2D("M-23 -20L-21 -14L-15 -12L-21 -10L-23 -4L-25 -10L-31 -12L-25 -14Z"));
          ctx.restore();
        }
      }
      break;
    }
    case "honeycomb": {
      // Orbit keeps Honeycomb's save slot. Each planet has a broken ring
      // that passes behind the top half and in front of the lower half.
      ctx.fillStyle = "#00dc00";
      ctx.fillRect(0, 0, size, size);
      const cell = PATTERN_MASK_LAYOUTS.honeycomb.cell;
      for (let row = -1; row <= size / cell; row++) {
        for (let col = -1; col <= size / cell; col++) {
          ctx.save();
          // Offset the two rows into the solid strips between basket openings.
          ctx.translate(30 + cell * col + (row & 1) * cell / 2, cell * row - (row & 1 ? 16 : 12));
          ctx.fillStyle = "#0000ff";
          ctx.fill(new Path2D("M23 -31 Q24 -22 32 -21 Q24 -20 23 -11 Q22 -20 14 -21 Q22 -22 23 -31Z"));
          ctx.fillStyle = "#ff0000";
          ctx.fill(new Path2D("M-24 11 L-22 16 L-17 18 L-22 20 L-24 25 L-26 20 L-31 18 L-26 16Z"));
          ctx.fillStyle = "#c0003f";
          ctx.fill(new Path2D("M5 26 L8 31 L14 33 L8 35 L5 40 L3 35 L-3 33 L3 31Z"));
          ctx.beginPath();
          ctx.arc(-20, -11, 2.5, 0, Math.PI * 2);
          ctx.moveTo(30, 8);
          ctx.arc(28, 8, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.rotate(-0.46);
          ctx.scale(0.86, 0.86);
          ctx.strokeStyle = "#0000ff";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(0, 0, 27, 7, 0, Math.PI, 2 * Math.PI);
          ctx.stroke();
          ctx.fillStyle = "#ef1000";
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#6b0094";
          ctx.fill(new Path2D("M-15 0 A15 15 0 0 1 11 -10 Q-6 -13 -10 10 Q-15 6 -15 0Z"));
          ctx.beginPath();
          ctx.ellipse(0, 0, 27, 7, 0, 0, Math.PI);
          ctx.stroke();
          ctx.restore();
        }
      }
      break;
    }
    case "diamond": {
      // Alternating overpasses and faceted stones in the open diamonds.
      const step = PATTERN_MASK_LAYOUTS.diamond.cell;
      ctx.fillStyle = "#001500";
      ctx.fillRect(0, 0, size, size);
      const ribbon = (x, y, direction, reach) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(direction * Math.PI / 4);
        const w = reach * 2;
        ctx.fillStyle = "#00ff00";
        ctx.fillRect(-reach, -5, w, 10);
        ctx.fillStyle = direction > 0 ? "#ff0000" : "#5900a6";
        ctx.fillRect(-reach, -3, w, 6);
        ctx.fillStyle = "#0000f0";
        ctx.fillRect(-reach, -3, w, 1.4);
        ctx.restore();
      };
      for (const direction of [1, -1]) {
        for (let x = -size; x <= size; x += step) ribbon(x + size / 2, size / 2, direction, size);
      }
      for (let y = 0; y <= size; y += step) {
        for (let x = 0; x <= size; x += step) {
          ribbon(x, y, 1, 12);
          for (const offset of [0, step / 2]) {
            ctx.save();
            ctx.translate(x + step / 2 - offset, y + offset);
            ctx.scale(1.35, 1.35);
            ctx.fillStyle = "#00ff00";
            ctx.fill(new Path2D("M0 -12L11 0L0 12L-11 0Z"));
            ctx.fillStyle = "#0000ff";
            ctx.fill(new Path2D("M0 -10L9 0L0 10L-9 0Z"));
            ctx.fillStyle = "#ff0000";
            ctx.fill(new Path2D("M0 -10L9 0L0 10L-4 0Z"));
            ctx.fillStyle = "#009966";
            ctx.fill(new Path2D("M-9 0L-4 0L0 10Z M0 -10L9 0L4 0Z"));
            ctx.fillStyle = "#006600";
            ctx.fill(new Path2D("M4 0L9 0L0 10Z"));
            ctx.restore();
          }
        }
      }
      break;
    }
    case "cubes": {
      // Two nested cubes. Each band has three planes, a polished edge
      // and a dark return. The inner jewel remains legible through the foil.
      const ink = "#0000ff", neon = "#ff0000", ice = "#00ff00";
      const cell = PATTERN_MASK_LAYOUTS.cubes.cell;
      ctx.fillStyle = "#000083";
      ctx.fillRect(0, 0, size, size);
      const face = (color, d) => {
        ctx.fillStyle = color;
        ctx.fill(new Path2D(d));
      };
      for (let row = -1; row <= size / cell; row++) {
        for (let col = -1; col <= size / cell; col++) {
          ctx.save();
          ctx.translate(16 + col * cell + (row & 1) * cell / 2, 35 + row * cell);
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
          face(ice, "M0 -12L10 -6L0 0L-10 -6Z");
          face(neon, "M-10 -6L0 0V12L-10 6Z");
          face("#946b00", "M10 -6L0 0V12L10 6Z");
          face(ice, "M-26 -15L-24 -14V12L-26 15Z M26 -15V15L23 13V-11Z");
          face("#00b04f", "M0 30L26 15L23 13L0 27Z");
          if ((row + col) % 2 === 0) {
            face(ice, "M-20 -26L-18 -18L-10 -16L-18 -14L-20 -6L-22 -14L-30 -16L-22 -18Z");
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

/**
 * Cached pattern mask texture (white = glow, dark = valley). Repeat baked into the texture
 * as a fallback; the shader also multiplies UVs by {@link MASK_REPEAT} via `uPatternRepeat`.
 * @param {CartPatternId} patternId
 * @returns {THREE.CanvasTexture}
 */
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
    uFoilPrism: { value: 0 },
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
    uniforms.uPatternRepeat.value = repeatForPattern(id);
    uniforms.uPatternStrength.value = PATTERN_OVERLAY_OPACITY;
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
  uniforms.uFoilPrism.value = groove && id === "cubes" ? 1 : 0;
  if (groove) {
    uniforms.uFoilStrength.value = 1;
    uniforms.uFoilMask.value = 1;
    uniforms.uFoilPitch.value = groove.pitchNm;
    uniforms.uFoilGain.value = id === "cubes" ? 0.9 : FOIL_GAIN;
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
    // * Program cache key changed (classic ↔ patterned) — force a recompile.
    mat.needsUpdate = true;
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
    tsl.upgradeCartMaterialToTsl(/** @type {THREE.Mesh} */ (frameMesh), mat.userData.cartPatternUniforms, useUv1);
  }
}
