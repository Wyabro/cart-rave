/**
 * cartThemeConfig.js — Cart theme registry + sunglasses style presets (no Three.js / cart mesh deps).
 * Shared by customization persistence, menu UI, cartThemes.js, and cartRaveGltf.js.
 *
 * The themed-cart picker has been removed. "rave" is the sole permanent base configuration for
 * the GLTF cart; the only player-selectable cosmetic is the sunglasses "Mirror Finish" style.
 */

import { FINISHES } from "../../shared/uniform.js";

/** @typedef {"rave"} CartThemeId */
/** @typedef {'wireframe' | 'solid' | 'hybrid'} FrameGeometry */
/** @typedef {'neonFull' | 'accentTint' | 'fixedBase'} ColorPolicy */
/** @typedef {'allow' | 'disable'} PatternPolicy */
/** @typedef {'standard' | 'hoverPad' | 'whitewall' | 'woodHub' | 'constructionTires'} WheelModule */
/** @typedef {'chrome' | 'welded' | 'wood' | 'brass'} HandleStyle */
/** @typedef {'default' | 'hidden' | 'themed'} FacePolicy */

/**
 * @typedef {Object} CartFrameMaterialPreset
 * @property {number} metalness
 * @property {number} roughness
 * @property {number} clearcoat
 * @property {number} clearcoatRoughness
 * @property {number} emissiveMul — multiplier applied to cart emissive intensity
 * @property {boolean} toneMapped
 */

/**
 * @typedef {Object} CartGhostMaterialPreset
 * @property {number} opacity
 * @property {number} transmission
 * @property {number} ior
 */

/**
 * @typedef {Object} SunglassesStyleDef
 * @property {string} id — stable programmatic key (used by resolveSunglassesStyle)
 * @property {string} label — display name shown in the picker UI
 * @property {string} finishKey — matching wheel and grip save key
 * @property {number} color — legacy single hex; still the menu chip glow + emissive tint base
 * @property {number} frameColor — solid frame colour coordinated with the lens palette
 * @property {readonly string[]} gradient — mirror gradient stops (CSS hex), hot core → cool
 *   edge. Drives the per-style reflection env map (cartRaveGltf getSunglassesStyleEnvMap)
 *   and the picker swatch sweep — the "Pit Viper" iridescent read (Wyatt reference
 *   2026-07-16: orange core melting through gold/cyan to deep blue at the rim).
 * @property {number} metalness
 * @property {number} roughness
 * @property {number} clearcoat
 * @property {number} envMapIntensity — environment map reflectivity multiplier for mirror finish
 */

/**
 * @typedef {typeof SUNGLASSES_STYLES[number]["id"]} SunglassesStyleId
 */

/**
 * @typedef {Object} CartThemeDef
 * @property {CartThemeId} id
 * @property {string} label
 * @property {FrameGeometry} frameGeometry
 * @property {ColorPolicy} colorPolicy
 * @property {PatternPolicy} patternPolicy
 * @property {WheelModule} wheelModule
 * @property {HandleStyle} handleStyle
 * @property {FacePolicy} facePolicy
 * @property {readonly string[]} propIds
 * @property {CartFrameMaterialPreset} frameMaterial
 * @property {number} baseHex - fixed body tint or menu swatch base
 * @property {number} accentHex - trim / emissive accent or menu swatch highlight
 * @property {CartGhostMaterialPreset} [ghost] - Ghost theme translucent material tuning
 */

/**
 * * Selectable theme ids. The theme picker UI has been removed — "rave" is the sole permanent
 * * base configuration for the GLTF cart. The registry + helpers remain so cartThemes.js and
 * * the spawn path can still resolve a CartThemeDef by id.
 */
export const DEFAULT_CART_THEME = "rave";

/**
 * * Twelve "Mirror Finish" sunglasses styles. Each is a metallic mirrored lens color
 * * applied to the GLB face assembly (solid frame + procedural lenses) in cartRaveGltf.js.
 * @type {ReadonlyArray<SunglassesStyleDef>}
 */
export const SUNGLASSES_STYLES = Object.freeze([
  { id: "silverMirror", label: "Silver", finishKey: "silver", frameColor: 0x8d96a6, gradient: Object.freeze(["#f4f7ff", "#c5d0df", "#5b6677", "#070b13"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "goldMirror", label: "Gold", finishKey: "brass", frameColor: 0xb98223, gradient: Object.freeze(["#ff6a00", "#ffd23a", "#2ee6c8", "#1a4fd6"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "blueMirror", label: "Blue", finishKey: "blue", frameColor: 0x245fc4, gradient: Object.freeze(["#d9f4ff", "#38b6ff", "#2a6cff", "#141fa8"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "redMirror", label: "Red", finishKey: "ruby", frameColor: 0xc52f49, gradient: Object.freeze(["#ffd23a", "#ff5a2e", "#ff1f3a", "#8f1290"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "greenMirror", label: "Green", finishKey: "green", frameColor: 0x15966b, gradient: Object.freeze(["#f2ff6a", "#3aff9e", "#19e07a", "#0a7fa8"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "purpleMirror", label: "Purple", finishKey: "violet", frameColor: 0x7245ad, gradient: Object.freeze(["#ff5ad6", "#b455ff", "#9b3cff", "#2a1e9e"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "obsidianMirror", label: "Obsidian", finishKey: "obsidian", frameColor: 0x1a2029, gradient: Object.freeze(["#3a4757", "#1c242e", "#0d1219", "#010204"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "hazardMirror", label: "Hazard", finishKey: "hazard", frameColor: 0x3a4a00, gradient: Object.freeze(["#f7ff4a", "#baff00", "#557a00", "#080c00"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "pearlMirror", label: "Pearl", finishKey: "pearl", frameColor: 0xf0e7ee, gradient: Object.freeze(["#ffffff", "#ffd8f3", "#bcefff", "#d8c9ff"]), metalness: 1.0, roughness: 0.02, clearcoat: 1.0, envMapIntensity: 1.5 },
  { id: "sunsetMirror", label: "Sunset", finishKey: "sunset", frameColor: 0x712843, gradient: Object.freeze(["#fffbbc", "#ff813e", "#e32775", "#390e37"]), metalness: 1, roughness: .12, clearcoat: 1, envMapIntensity: 1.4 },
  { id: "lagoonMirror", label: "Lagoon", finishKey: "aqua", frameColor: 0x063765, gradient: Object.freeze(["#cbfff4", "#16f4d8", "#116798", "#051c48"]), metalness: 1, roughness: .08, clearcoat: 1, envMapIntensity: 1.4 },
  { id: "roseMirror", label: "Rose", finishKey: "rose", frameColor: 0x68274b, gradient: Object.freeze(["#fff6ee", "#ffaaca", "#d44587", "#410d25"]), metalness: 1, roughness: .15, clearcoat: 1, envMapIntensity: 1.4 },
].map(style => ({ ...style, color: FINISHES[style.finishKey] })));

/** Stable fallback when no sunglasses style is supplied to the GLTF material pipeline. */
export const DEFAULT_SUNGLASSES_STYLE = "silverMirror";

/**
 * * Cart theme registry. Only "rave" remains — it is the permanent base configuration for the
 * * GLTF cart (frame material preset, color/pattern/face policies, base/accent swatch hexes).
 * * The themed-cart picker was removed; non-rave branches in cartThemes.js are now dead code
 * * that never executes because normalizeThemeId() always resolves to "rave".
 *
 * @type {Record<CartThemeId, CartThemeDef>}
 */
export const CART_THEMES = {
  rave: {
    id: "rave",
    label: "Rave",
    frameGeometry: "wireframe",
    colorPolicy: "neonFull",
    patternPolicy: "allow",
    wheelModule: "standard",
    handleStyle: "chrome",
    facePolicy: "default",
    propIds: [],
    frameMaterial: {
      metalness: 0.55,
      roughness: 0.16,
      clearcoat: 0.25,
      clearcoatRoughness: 0.06,
      emissiveMul: 1.15,
      toneMapped: false,
    },
    baseHex: 0xff7a1a,
    accentHex: 0x22e6ff,
  },
};

/**
 * @param {unknown} value
 * @returns {CartThemeId}
 */
export function normalizeThemeId(value) {
  if (typeof value === "string" && value === DEFAULT_CART_THEME) {
    return /** @type {CartThemeId} */ (value);
  }
  return DEFAULT_CART_THEME;
}

/**
 * @param {string | null | undefined} themeId
 * @returns {CartThemeDef}
 */
export function getCartTheme(themeId) {
  return CART_THEMES[normalizeThemeId(themeId)];
}

/**
 * * Resolves a sunglasses style id to its {@link SunglassesStyleDef}, falling back to
 * * {@link DEFAULT_SUNGLASSES_STYLE} when the id is missing or unknown.
 *
 * @param {string | null | undefined} styleId
 * @returns {SunglassesStyleDef}
 */
export function resolveSunglassesStyle(styleId) {
  const id = typeof styleId === "string"
    ? styleId
    : DEFAULT_SUNGLASSES_STYLE;
  return SUNGLASSES_STYLES.find((s) => s.id === id)
    ?? SUNGLASSES_STYLES.find((s) => s.id === DEFAULT_SUNGLASSES_STYLE)
    ?? SUNGLASSES_STYLES[0];
}
