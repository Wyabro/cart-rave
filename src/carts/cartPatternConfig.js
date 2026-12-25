/**
 * cartPatternConfig.js — Pattern id registry (no Three.js / cart mesh deps).
 * Shared by customization persistence, menu UI, and cartPatterns.js wireframe masks.
 */

import { CART_COLORS } from "../config.js";

/** @typedef {typeof CART_PATTERN_IDS[number]} CartPatternId */

/** Ordered list of selectable pattern ids. */
export const CART_PATTERN_IDS = [
  "classic", "stripes", "checker", "dots", "waves", "bolt", "honeycomb", "diamond", "cubes", "chevron", "starburst", "barcode",
];

export const DEFAULT_CART_PATTERN = "classic";

const MULTICOLOR_PATTERN_IDS = Object.freeze(CART_PATTERN_IDS.filter((id) => id !== "classic"));

/**
 * How the foil moves. Each rarity adds to the last: nothing, still foil, a white
 * sweep, rainbow rims, then rainbow rims with a white flash.
 * @type {Readonly<Record<string, number>>}
 */
export const FOIL_MOTION = Object.freeze({ honeycomb: 2, diamond: 2, chevron: 3, starburst: 3, barcode: 3, bolt: 1, cubes: 1 });
const MULTICOLOR_PATTERN_SET = new Set(MULTICOLOR_PATTERN_IDS);

/** @type {Record<CartPatternId, { label: string, description: string }>} */
export const CART_PATTERNS = {
  classic: { label: "Classic", description: "Solid neon with a satin finish" },
  stripes: { label: "Stripes", description: "Racing stripes with a bright pinstripe" },
  checker: { label: "Checker", description: "A waving checkered flag" },
  // * Keep this historical id: existing saved Dots selections now load as Circuit.
  dots: { label: "Circuit", description: "Neon traces racing out of a bright chip" },
  waves: { label: "Waves", description: "Rows of curling surf with a bright crest" },
  // Keep the original IDs for saved choices, unlock progress and multiplayer.
  bolt: { label: "Storm", description: "Lightning and storm clouds edged in rainbow light" },
  honeycomb: { label: "Orbit", description: "Ringed planets in a field of foil stars" },
  diamond: { label: "Diamond", description: "Brilliant-cut stones that catch a passing light" },
  cubes: { label: "Cubes", description: "Floating crystals with a moving rainbow reflection" },
  chevron: { label: "Hot Rod", description: "Licking flames with rainbow edges" },
  starburst: { label: "Heart Rush", description: "Cut-gem hearts with rainbow rims" },
  barcode: { label: "The Last Apple", description: "One golden apple. Everyone wants it." },
};

/** The Last Apple stays golden on every paint. */
const GOLD = 0xffc21a;

const CART_COLOR_HEXES = Object.values(CART_COLORS).map(({ hex }) => hex);

/** @param {number} hex @returns {number} */
function cleanHex(hex) {
  return Number.isFinite(hex) ? Math.floor(hex) & 0xffffff : 0xff2bd6;
}

/** @param {number} hex @returns {[number, number, number]} */
function rgb(hex) {
  const n = cleanHex(hex);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** @param {number} a @param {number} b @param {number} amount @returns {number} */
function blendHex(a, b, amount) {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const t = Math.max(0, Math.min(1, amount));
  return (
    (Math.round(ar + (br - ar) * t) << 16)
    | (Math.round(ag + (bg - ag) * t) << 8)
    | Math.round(ab + (bb - ab) * t)
  ) >>> 0;
}

/** @param {number} hex @returns {number} */
function nearestCartColorIndex(hex) {
  const [r, g, b] = rgb(hex);
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < CART_COLOR_HEXES.length; i += 1) {
    const [cr, cg, cb] = rgb(CART_COLOR_HEXES[i]);
    const distance = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/** @param {number} hex @returns {[number, number, number]} h 0–360, s/l 0–1 */
function rgbToHsl(hex) {
  const [r8, g8, b8] = rgb(hex);
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

/** @param {number} h 0–360 @param {number} s 0–1 @param {number} l 0–1 @returns {number} */
function hslToHex(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const light = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) { r = c; g = x; }
  else if (hue < 120) { r = x; g = c; }
  else if (hue < 180) { g = c; b = x; }
  else if (hue < 240) { g = x; b = c; }
  else if (hue < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return (
    (Math.round((r + m) * 255) << 16)
    | (Math.round((g + m) * 255) << 8)
    | Math.round((b + m) * 255)
  ) >>> 0;
}

/**
 * Cubes fills whole faces. A 0.9 hop to other CART_COLORS replaces the selected neon.
 * Custom red's nearest roster color is neonOrange, so those hops land on yellow/green
 * and the cart reads orange (CART-HUE-RED-1). Keep faces in the selected family:
 * base, cooler hue, RGB-scaled shade (HSL lightness zeros green/blue on red and
 * re-opens the ACES brick-orange trap).
 * @param {number} base
 * @returns {[number, number, number]}
 */
function cubesFamilyAccents(base) {
  const [h, s, l] = rgbToHsl(base);
  const [r, g, b] = rgb(base);
  const shade = (
    (Math.round(r * 0.245) << 16)
    | (Math.round(g * 0.245) << 8)
    | Math.round(b * 0.245)
  ) >>> 0;
  return [base, hslToHex(h - 26, s, l + (1 - l) * 0.84), shade];
}

/**
 * @param {unknown} value
 * @returns {CartPatternId}
 */
export function normalizePatternId(value) {
  if (typeof value === "string" && CART_PATTERN_IDS.includes(value)) {
    return /** @type {CartPatternId} */ (value);
  }
  return DEFAULT_CART_PATTERN;
}

/**
 * Whether the pattern uses multiple ink colors or a full-color print.
 * @param {string} patternId
 * @returns {boolean}
 */
export function isMulticolorPattern(patternId) {
  return MULTICOLOR_PATTERN_SET.has(normalizePatternId(patternId));
}

/** Earned patterns that carry view-dependent foil. Classic / Stripes / Checker stay dry. */
export const FOIL_PATTERN_IDS = Object.freeze([
  "dots", "waves", "bolt", "honeycomb", "diamond", "cubes", "chevron", "starburst", "barcode",
]);
const FOIL_PATTERN_SET = new Set(FOIL_PATTERN_IDS);

/**
 * @param {number} primary
 * @param {number} step
 * @returns {readonly [number, number, number]}
 */
function foilTriple(primary, step) {
  return Object.freeze([primary, primary + step, primary + 2 * step]);
}

/**
 * Object-space groove angles about Y (radians) and pitch (nm).
 * Multicolor RGB selects among the three axes. Mono blends axis 0 and axis 1 (90°).
 * @type {Readonly<Record<string, { readonly angles: readonly [number, number, number], readonly pitchNm: number }>>}
 */
export const FOIL_GROOVES = Object.freeze({
  dots: Object.freeze({ angles: foilTriple(0, Math.PI / 2), pitchNm: 1400 }),
  waves: Object.freeze({ angles: foilTriple(1.2, Math.PI / 2), pitchNm: 1100 }),
  bolt: Object.freeze({ angles: foilTriple(Math.PI / 2, Math.PI / 2), pitchNm: 900 }),
  honeycomb: Object.freeze({ angles: foilTriple(Math.PI / 6, Math.PI / 3), pitchNm: 1250 }),
  diamond: Object.freeze({ angles: foilTriple(Math.PI / 4, Math.PI / 3), pitchNm: 1050 }),
  chevron: Object.freeze({ angles: foilTriple(Math.PI / 8, Math.PI / 3), pitchNm: 960 }),
  starburst: Object.freeze({ angles: foilTriple(Math.PI / 3, Math.PI / 4), pitchNm: 1150 }),
  barcode: Object.freeze({ angles: foilTriple(-Math.PI / 6, Math.PI / 3), pitchNm: 1290 }),
  cubes: Object.freeze({ angles: foilTriple((2 * Math.PI) / 3, Math.PI / 3), pitchNm: 1180 }),
});

/**
 * Whether the pattern has a foil finish on player and NPC carts.
 * @param {string} patternId
 * @returns {boolean}
 */
export function isFoilPattern(patternId) {
  return FOIL_PATTERN_SET.has(normalizePatternId(patternId));
}

/**
 * Groove field for a foil pattern, or null when the id stays dry.
 * @param {string} patternId
 * @returns {{ angles: readonly [number, number, number], pitchNm: number } | null}
 */
export function getFoilGroove(patternId) {
  const id = normalizePatternId(patternId);
  return FOIL_GROOVES[id] ?? null;
}

/** Visible-band fold. Raw `pitchNm × |q·T|` lands in IR under the preview key light. */
export const FOIL_LAMBDA_MIN_NM = 380;
export const FOIL_LAMBDA_SPAN_NM = 340;
/** Groove-plane Gaussian width. 0.045 hit 0.05% of preview samples (invisible). */
export const FOIL_SIGMA = 0.28;

/**
 * View-dependent foil weight for one sample (no spectral RGB).
 * Mirrors the L1 grating chunk so tests can lock preview visibility.
 * @param {{ qAcross: number, qAlong: number, front: boolean, pitchNm: number }} sample
 * @returns {{ lambda: number, weight: number }}
 */
export function sampleFoilLobe(sample) {
  const pitchNm = Number.isFinite(sample.pitchNm) ? sample.pitchNm : 1180;
  const folded = Math.abs(sample.qAcross) * (pitchNm / 1000);
  const frac = folded - Math.floor(folded);
  const lambda = FOIL_LAMBDA_MIN_NM + FOIL_LAMBDA_SPAN_NM * frac;
  const along = sample.qAlong / FOIL_SIGMA;
  const density = Math.exp(-0.5 * along * along);
  const front = sample.front ? 1 : 0;
  return {
    lambda,
    weight: density * front,
  };
}

/**
 * Selected cart neon plus two accents for a multicolor pattern.
 * Orbit uses a deep sky and contrasting rings. Diamond uses light and dark facets.
 * Cubes paints filled faces, so its accents stay in the selected neon family.
 * @param {string} patternId
 * @param {number} neonHex
 * @returns {[number, number, number]}
 */
export function getPatternAccentHexes(patternId, neonHex) {
  const id = normalizePatternId(patternId);
  const base = cleanHex(neonHex);
  if (!isMulticolorPattern(id)) return [base, base, base];
  if (id === "cubes") return cubesFamilyAccents(base);

  // Orbit. Put each planet in a darker shade of its own sky.
  const [h, s, l] = rgbToHsl(base);
  const nearest = nearestCartColorIndex(base);
  // Pink rims lift blue and yellow. Their next roster color sinks into the ground.
  const firstAnchor = nearest === 1 || nearest === 3 ? CART_COLOR_HEXES[0] : CART_COLOR_HEXES[(nearest + 1) % CART_COLOR_HEXES.length];
  // Shade toward violet from either side of the wheel, the way a night sky does.
  // Yellow needs a longer step to clear brown.
  const shift = h > 90 && h < 265 ? 25 : h > 40 && h <= 90 ? -80 : -25;
  const deep = hslToHex(h + shift, s, l * 0.31);
  const rim = blendHex(firstAnchor, 0xffffff, 0.38);
  if (id === "barcode") return [GOLD, blendHex(GOLD, 0xffffff, 0.62), hslToHex(h + shift, s, l * 0.42)];
  // The rainbow finishes read their rim from the second ink.
  return FOIL_MOTION[id] % 2 ? [base, rim, deep] : [base, deep, rim];
}

/** @param {number} hex @returns {string} */
function cssHex(hex) {
  return `#${cleanHex(hex).toString(16).padStart(6, "0")}`;
}

/** @param {string} value @returns {number} */
function hexFromCss(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(value || "");
  return match ? Number.parseInt(match[1], 16) : 0xff2bd6;
}

/** @param {string} patternId @param {string} colorCss @returns {[string, string, string]} */
function getPatternAccentCss(patternId, colorCss) {
  const [base, accentA, accentB] = getPatternAccentHexes(patternId, hexFromCss(colorCss));
  return [cssHex(base), cssHex(accentA), cssHex(accentB)];
}

/**
 * SVG tile for multicolor patterns. Its line families mirror the runtime mask.
 * @param {CartPatternId} patternId
 * @param {string} patternUid
 * @param {[string, string, string]} colors
 * @returns {string}
 */
function multicolorTileSvg(patternId, patternUid, colors) {
  const [base, accentA, accentB] = colors;
  const uid = patternUid || "pat";
  const [deep, rim] = FOIL_MOTION[patternId] % 2 ? [accentB, accentA] : [accentA, accentB];
  const tile = (art) => `<pattern id="${uid}-tile" width="16" height="16" patternUnits="userSpaceOnUse">
    <rect width="16" height="16" fill="${deep}"/>${art}</pattern>`;
  switch (patternId) {
    case "honeycomb":
      return `<pattern id="${uid}-tile" width="22" height="19" patternUnits="userSpaceOnUse">
        <g transform="translate(11 10) rotate(-26)">
          <ellipse rx="9.5" ry="2.7" fill="none" stroke="${accentB}" stroke-width="1.7"/>
          <circle r="6" fill="${accentA}"/>
          <circle cx="-1" cy="-1" r="4.5" fill="${base}"/>
          <path d="M-9.5 0A9.5 2.7 0 0 0 9.5 0" fill="none" stroke="${accentB}" stroke-width="1.7"/>
        </g>
        <path d="M3 0L4 3L6 4L4 5L3 8L2 5L0 4L2 3Z" fill="${accentB}"/>
      </pattern>`;
    case "stripes":
      return tile(`<path d="M-4 12L12 -4M4 20L20 4" stroke="${base}" stroke-width="6"/><path d="M0 16L16 0" stroke="${rim}"/>`);
    case "checker":
      return tile(`<path d="M0 0Q4 3 8 0V8Q4 11 0 8ZM8 8Q12 5 16 8V16Q12 13 8 16Z" fill="${base}"/>`);
    case "dots":
      return tile(`<path d="M0 8H16M8 0V16M0 3L3 0M13 16L16 13" stroke="${base}" stroke-width="1.6"/><path d="M5 5H11V11H5Z" fill="${base}" stroke="${rim}"/>`);
    case "waves":
      return tile(`<path d="M0 12C4 12 4 3 10 3Q15 3 14 9C11 5 8 11 16 12V16H0Z" fill="${base}" stroke="${rim}"/>`);
    case "diamond":
      return tile(`<path d="M5 3H11L14 7L8 14L2 7Z" fill="${base}" stroke="${rim}"/><path d="M2 7H14M8 14L6 7L8 3L10 7Z" fill="none" stroke="${rim}" stroke-width=".7"/>`);
    case "chevron":
      return tile(`<path d="M4 16C0 9 8 8 6 0C12 4 9 8 12 7C15 11 12 13 12 16Z" fill="${base}" stroke="${rim}"/>`);
    case "starburst":
      return tile(`<path d="M8 14L2 7C1 1 7 1 8 5C9 1 15 1 14 7Z" fill="${base}" stroke="${rim}"/>`);
    case "barcode":
      return tile(`<circle cx="8" cy="9" r="5" fill="${base}" stroke="${rim}"/><path d="M8 5Q9 1 12 1Q12 4 8 5Z" fill="${rim}"/>`);
    case "bolt":
      return tile(`<path d="M10 0L4 9H8L5 16L13 7H9L12 0Z" fill="${base}" stroke="${rim}"/>`);
    case "cubes":
      return `<pattern id="${uid}-tile" width="16" height="16" patternUnits="userSpaceOnUse">
        <path d="M8 1L15 5V11L8 15L1 11V5Z" fill="${accentB}" stroke="${accentA}" stroke-width="1.5"/>
        <path d="M8 4L12 6L8 8L4 6Z" fill="${accentA}"/>
        <path d="M4 6L8 8V12L4 10Z" fill="${base}"/>
        <path d="M12 6L8 8V12L12 10Z" fill="${accentA}" opacity=".6"/>
      </pattern>`;
    default:
      return "";
  }
}

/** @param {string} uid @param {string} basketPath @param {string[]} gridLines @returns {string} */
function basketWireClipSvg(uid, basketPath, gridLines) {
  return `<clipPath id="${uid}-wire">
    <path d="${basketPath}" fill="none" stroke="white" stroke-width="7" stroke-linejoin="round"/>
    ${gridLines.map((d) => `<path d="${d}" fill="none" stroke="white" stroke-width="3" stroke-linecap="round"/>`).join("")}
  </clipPath>`;
}

/**
 * SVG pattern preview parts for the menu cart — masks wireframe strokes, not flat panels.
 * @param {CartPatternId} patternId
 * @param {string} colorCss
 * @param {string} patternUid unique id prefix for SVG defs
 * @returns {{ defs: string, overlay: string }}
 */
export function patternSvgParts(patternId, colorCss, patternUid) {
  const id = normalizePatternId(patternId);
  if (id === "classic") return { defs: "", overlay: "" };

  const uid = patternUid || "pat";
  const basketPath = "M44 50 L200 50 L182 120 L60 120 Z";
  const gridLines = [
    "M50 72 L196 72",
    "M54 92 L190 92",
    "M82 50 L78 120",
    "M120 50 L120 120",
    "M158 50 L162 120",
  ];

  const colors = getPatternAccentCss(id, colorCss);
  return {
    defs: `${multicolorTileSvg(id, uid, colors)}${basketWireClipSvg(uid, basketPath, gridLines)}`,
    overlay: `<g clip-path="url(#${uid}-wire)">
      <rect x="44" y="50" width="156" height="70" fill="${colors[0]}"/>
      <rect x="44" y="50" width="156" height="70" fill="url(#${uid}-tile)"/>
    </g>`,
  };
}

let miniCartSvgUidCounter = 0;

/**
 * Mini cart SVG for pattern chip buttons (matches color-chip mini cart scale).
 * @param {CartPatternId} patternId
 * @param {string} colorCss
 * @returns {string}
 */
export function makePatternMiniCartSvg(patternId, colorCss) {
  const id = normalizePatternId(patternId);
  const c = colorCss || "#ff2bd6";
  miniCartSvgUidCounter += 1;
  const uid = `m${miniCartSvgUidCounter}`;
  const basket = "M10 10 L40 10 L36 24 L14 24 Z";
  const grid = ["M12 16 L38 16", "M14 20 L36 20", "M18 10 L17 24", "M26 10 L26 24", "M32 10 L33 24"];

  if (id === "classic") {
    return `<svg viewBox="0 0 44 36" width="32" height="26" style="overflow:visible;">
      <path d="M2 6 L10 6 L14 20" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>
      <path d="${basket}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>
      ${grid.map((d) => `<path d="${d}" stroke="${c}" stroke-width="1.2" stroke-linecap="round"/>`).join("")}
      <circle cx="16" cy="30" r="3.5" fill="none" stroke="${c}" stroke-width="2"/>
      <circle cx="34" cy="30" r="3.5" fill="none" stroke="${c}" stroke-width="2"/>
    </svg>`;
  }

  const colors = getPatternAccentCss(id, c);
  const tile = multicolorTileSvg(id, uid, colors);
  const clip = `<clipPath id="${uid}-wire"><path d="${basket}" fill="none" stroke="white" stroke-width="2" stroke-linejoin="round"/>${grid.map((d) => `<path d="${d}" fill="none" stroke="white" stroke-width="1.2" stroke-linecap="round"/>`).join("")}</clipPath>`;
  return `<svg viewBox="0 0 44 36" width="32" height="26" style="overflow:visible;">
    <defs>${tile}${clip}</defs>
    <path d="M2 6 L10 6 L14 20" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>
    <g clip-path="url(#${uid}-wire)"><rect x="10" y="10" width="30" height="14" fill="${colors[0]}"/><rect x="10" y="10" width="30" height="14" fill="url(#${uid}-tile)"/></g>
    <circle cx="16" cy="30" r="3.5" fill="none" stroke="${c}" stroke-width="2"/><circle cx="34" cy="30" r="3.5" fill="none" stroke="${c}" stroke-width="2"/>
  </svg>`;
}
