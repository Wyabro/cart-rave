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

/** @type {ReadonlyArray<CartPatternId>} */
// Reuse the original save IDs. Each layer indexes the same three inks in
// the 3D material and the small portrait on the staff board.
/** @type {Record<string, [number, string][]>} */
export const GRAPHIC_TILES = {
  chevron: [
    // Swept flame, bright core and two detached embers. The ends join at y=68.
    [1, "M0 0H128V68C98 43 105 23 115 10C73 30 91 67 60 77C77 53 43 38 58 7C18 33 42 67 20 87C22 70 10 73 0 68Z"],
    [2, "M0 96C25 99 39 85 43 48C61 85 36 93 63 101C62 81 98 85 96 43C111 71 92 100 128 96V111C95 120 94 93 83 92C77 122 60 110 38 94C26 112 10 111 0 111Z"],
    [2, "M12 53Q0 39 20 23Q24 42 12 53 M75 41Q65 24 84 16Q84 31 75 41"],
  ],
  starburst: [
    // An eight-bit chomper with a pair of offset hearts.
    [1, "M0 0H128V128H0Z"],
    [0, "M16 32H32V16H48V32H80V16H96V32H112V48H120V88H104V104H88V96H40V104H24V88H8V48H16Z"],
    [1, "M24 48H48V64H24Z M80 48H104V64H80Z M32 72H96V80H88V88H40V80H32Z"],
    [2, "M32 48H40V56H32Z M88 48H96V56H88Z M40 72H48V80H40Z M80 72H88V80H80Z"],
    [2, "M4 8H12V12H16V8H24V20H20V24H16V28H12V24H8V20H4Z M104 100H112V104H116V100H124V112H120V116H116V120H112V116H108V112H104Z"],
    [0, "M48 108H64V116H48Z M72 108H80V116H72Z M56 4H72V12H56Z"],
  ],
  barcode: [
    // Die-cut sale tag with an eyelet and a scanner strip at the foot.
    [1, "M0 0H128V128H0Z"],
    [0, "M9 38L38 9H119V119H9Z"],
    [2, "M17 84H111V111H17Z M20 39L40 19L45 24L25 44Z"],
    [1, "M31 54a7 7 0 1 0 .1 0 M46 76L91 18H105L60 76Z"],
    [2, "M43 34a13 13 0 1 0 26 0a13 13 0 1 0 -26 0 M79 61a13 13 0 1 0 26 0a13 13 0 1 0 -26 0"],
    [1, "M51 34a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M87 61a5 5 0 1 0 10 0a5 5 0 1 0 -10 0"],
    [1, "M22 87h4v21h-4Z M29 87h8v18h-8Z M40 87h3v18h-3Z M48 87h5v18h-5Z M56 87h9v21h-9Z M68 87h3v21h-3Z M74 87h5v18h-5Z M83 87h9v18h-9Z M95 87h3v18h-3Z M102 87h4v21h-4Z"],
  ],
};
const MULTICOLOR_PATTERN_IDS = Object.freeze(["honeycomb", "diamond", "cubes", ...Object.keys(GRAPHIC_TILES)]);
const MULTICOLOR_PATTERN_SET = new Set(MULTICOLOR_PATTERN_IDS);

/** @type {Record<CartPatternId, { label: string, description: string }>} */
export const CART_PATTERNS = {
  classic: { label: "Classic", description: "Solid neon with a satin finish" },
  stripes: { label: "Stripes", description: "Racing stripes with notched edges" },
  checker: { label: "Checker", description: "A waving checkered flag" },
  // * Keep this historical id: existing saved Dots selections now load as Circuit.
  dots: { label: "Circuit", description: "Printed traces, solder pads and microchips" },
  waves: { label: "Waves", description: "Breaking waves with curling foam" },
  // Keep the original IDs for saved choices, unlock progress and multiplayer.
  bolt: { label: "Storm", description: "Forked lightning with glowing branches" },
  honeycomb: { label: "Orbit", description: "Ringed planets in a field of foil stars" },
  diamond: { label: "Diamond", description: "A moving glint across brilliant-cut diamonds" },
  cubes: { label: "Cubes", description: "Floating crystals with a moving rainbow reflection" },
  chevron: { label: "Hot Rod", description: "Two-tone flames with a white-hot core" },
  starburst: { label: "Bit Crush", description: "Pixel monsters and extra lives" },
  barcode: { label: "Price Check", description: "Sale tags with a barcode and a big discount" },
};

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
 * Whether a pattern uses the selected-color-led multicolor shader path.
 * @param {string} patternId
 * @returns {boolean}
 */
export function isMulticolorPattern(patternId) {
  return MULTICOLOR_PATTERN_SET.has(normalizePatternId(patternId));
}

/** Earned patterns that carry view-dependent foil. Classic / Stripes / Checker stay dry. */
export const FOIL_PATTERN_IDS = Object.freeze([
  "dots", "waves", "bolt", "honeycomb", "diamond", "cubes",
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
  cubes: Object.freeze({ angles: foilTriple((2 * Math.PI) / 3, Math.PI / 3), pitchNm: 1180 }),
});

/**
 * Whether a pattern may receive the foil lobe (id only — callers still gate humans).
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

  if (GRAPHIC_TILES[id]) {
    const [h, s, l] = rgbToHsl(base);
    const accent = id === "starburst" ? hslToHex(h + 155, .95, .72)
      : id === "chevron" ? 0xffef98 : 0xfff4e1;
    return [base, hslToHex(h - 20, s, l * .18), accent];
  }

  if (id === "diamond") {
    // Dark satin ribbon under a pale, cool ribbon. Keep both near the chosen hue.
    const [h, s, l] = rgbToHsl(base);
    return [base, hslToHex(h - 25, s, l * 0.32), hslToHex(h - 32, s, l + (1 - l) * 0.92)];
  }

  // Orbit. Put each planet in a darker shade of its own sky.
  const [h, s, l] = rgbToHsl(base);
  const nearest = nearestCartColorIndex(base);
  const firstAnchor = CART_COLOR_HEXES[(nearest + 1) % CART_COLOR_HEXES.length];
  return [base, hslToHex(h - 25, s, l * 0.31), blendHex(firstAnchor, 0xffffff, 0.38)];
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
 * SVG mask tile for wireframe stroke previews (menu cart + mini chips).
 * @param {CartPatternId} patternId
 * @param {string} patternUid unique id prefix for SVG defs
 * @returns {string}
 */
function patternMaskTileSvg(patternId, patternUid) {
  const id = normalizePatternId(patternId);
  const uid = patternUid || "pat";
  switch (id) {
    case "stripes":
      return `<pattern id="${uid}-tile" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <rect width="14" height="14" fill="white"/>
        <path d="M0 0H5V14H0Z M7 0H8V14H7Z" fill="black"/>
        <path d="M2 2H5 M2 5H5 M2 8H5" stroke="white"/>
      </pattern>`;
    case "checker":
      return `<pattern id="${uid}-tile" width="20" height="10" patternUnits="userSpaceOnUse">
        <rect width="20" height="10" fill="white"/>
        <path d="M0 0Q2.5 3 5 2V7Q2.5 8 0 5Z M5 7Q7.5 6 10 5V10Q7.5 11 5 12Z M5 -3Q7.5 -4 10 -5V0Q7.5 1 5 2Z M10 0Q12.5 -3 15 -2V3Q12.5 2 10 5Z M10 10Q12.5 7 15 8V13H10Z M15 3Q17.5 4 20 5V10Q17.5 9 15 8Z" fill="black"/>
      </pattern>`;
    case "dots":
      return `<pattern id="${uid}-tile" width="16" height="16" patternUnits="userSpaceOnUse">
        <rect width="16" height="16" fill="white"/>
        <path d="M0 4H5L8 7V12H16 M0 12H3L5 14V16 M5 0V1L8 4H16 M12 4V8" fill="none" stroke="black" stroke-width="1.8"/>
        <circle cx="12" cy="8" r="2.2"/><rect x="1" y="6" width="4" height="4"/>
      </pattern>`;
    case "waves":
      return `<pattern id="${uid}-tile" width="16" height="10" patternUnits="userSpaceOnUse">
        <rect width="16" height="10" fill="white"/>
        <path d="M0 8C6 8 5 0 12 0Q16 0 15 5C10 0 8 10 16 8V10H0Z" fill="black"/>
      </pattern>`;
    case "bolt":
      return `<pattern id="${uid}-tile" width="16" height="14" patternUnits="userSpaceOnUse">
        <rect width="16" height="14" fill="white"/>
        <path d="M8 0L5 5L10 4L7 8L11 9L8 14 M7 8L3 8L1 12 M10 4L13 3L15 5" stroke="black" stroke-width="1.6" fill="none"/>
      </pattern>`;
    default:
      return "";
  }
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
  const graphic = GRAPHIC_TILES[patternId];
  if (graphic) {
    const paths = graphic.map(([ink, d]) => `<path fill="${colors[ink]}" d="${d}"/>`).join("");
    return `<pattern id="${uid}-tile" width="26" height="26" viewBox="0 0 128 128" patternUnits="userSpaceOnUse">${paths}</pattern>`;
  }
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
    case "diamond":
      return `<pattern id="${uid}-tile" width="16" height="16" patternUnits="userSpaceOnUse">
        <path d="M0 0L16 16" stroke="${accentA}" stroke-width="3"/>
        <path d="M0 16L16 0" stroke="${base}" stroke-width="5"/>
        <path d="M0 16L16 0" stroke="${accentB}" stroke-width="3"/>
        <path d="M3 0L5 -3H11L13 0L8 5Z M3 16L5 13H11L13 16L8 21Z" fill="${accentA}"/>
        <path d="M5 0L8 4L10 0Z M5 16L8 13L10 16Z" fill="${accentB}"/>
      </pattern>`;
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

  if (isMulticolorPattern(id)) {
    const colors = getPatternAccentCss(id, colorCss);
    const tile = multicolorTileSvg(id, uid, colors);
    if (!tile) return { defs: "", overlay: "" };
    return {
      defs: `${tile}${basketWireClipSvg(uid, basketPath, gridLines)}`,
      overlay: `<g clip-path="url(#${uid}-wire)">
        <rect x="44" y="50" width="156" height="70" fill="${colors[0]}"/>
        <rect x="44" y="50" width="156" height="70" fill="url(#${uid}-tile)"/>
      </g>`,
    };
  }

  const tile = patternMaskTileSvg(id, uid);
  if (!tile) return { defs: "", overlay: "" };

  return {
    defs: `${tile}
    <mask id="${uid}-mask">
      <rect x="0" y="0" width="220" height="180" fill="white"/>
      <rect x="44" y="50" width="156" height="70" fill="url(#${uid}-tile)"/>
    </mask>`,
    overlay: `<g mask="url(#${uid}-mask)">
      <path d="${basketPath}" fill="none" stroke="${colorCss}" stroke-width="7" stroke-linejoin="round"/>
      ${gridLines.map((d) => `<path d="${d}" stroke="${colorCss}" stroke-width="3" stroke-linecap="round"/>`).join("")}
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

  if (isMulticolorPattern(id)) {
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

  const tile = patternMaskTileSvg(id, uid);
  return `<svg viewBox="0 0 44 36" width="32" height="26" style="overflow:visible;">
    <defs>${tile}
      <mask id="${uid}-mask">
        <rect width="44" height="36" fill="white"/>
        <rect x="10" y="10" width="30" height="14" fill="url(#${uid}-tile)"/>
      </mask>
    </defs>
    <path d="M2 6 L10 6 L14 20" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>
    <g mask="url(#${uid}-mask)">
      <path d="${basket}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>
      ${grid.map((d) => `<path d="${d}" stroke="${c}" stroke-width="1.2" stroke-linecap="round"/>`).join("")}
    </g>
    <circle cx="16" cy="30" r="3.5" fill="none" stroke="${c}" stroke-width="2"/>
    <circle cx="34" cy="30" r="3.5" fill="none" stroke="${c}" stroke-width="2"/>
  </svg>`;
}
