/**
 * qualityMode.js — graphics quality tier ("low" | "medium" | "high-lite" | "high").
 *
 * Kept separate from utils.js so config.js can read quality without a circular
 * import (utils.js imports CART_COLORS from config.js).
 *
 * Tier resolution order: menu-preview LOD (forced low) → session auto-quality
 * override → persisted user setting (settingsStore, with touch-device default).
 * `isLowQualityMode()` remains as a compat shim (`tier === "low"`) for call
 * sites that only need the binary distinction.
 */

import { settingsStore } from "../stores/settingsStore.js";

/** @typedef {"low" | "medium" | "high-lite" | "high" | "ultra"} QualityTier */

/** Ordered worst→best; used by the auto-quality watchdog to step down. */
const QUALITY_TIER_ORDER = /** @type {QualityTier[]} */ (["low", "medium", "high-lite", "high", "ultra"]);

/** @type {boolean} */
let menuPreviewVisualLod = false;
/** @type {QualityTier | null} */
let sessionTierOverride = null;
/** @type {QualityTier | null} */
let materialTier = null;

/**
 * Arms menu-preview visual LOD for the duration of a level init.
 * Does not persist a user preference.
 * @param {boolean} enabled
 * @returns {void}
 */
export function setMenuPreviewVisualLod(enabled) {
  menuPreviewVisualLod = enabled === true;
}

/**
 * Resolves the active quality tier.
 * @returns {QualityTier}
 */
export function getQualityTier() {
  if (menuPreviewVisualLod) return "low";
  if (sessionTierOverride != null) return sessionTierOverride;
  const tier = settingsStore.getState().qualityTier;
  return QUALITY_TIER_ORDER.includes(tier) ? tier : "high";
}

/**
 * Returns true when the lowest quality tier is active — menu-preview LOD,
 * session auto step-down, explicit setting, or touch-device default.
 * @returns {boolean}
 */
export function isLowQualityMode() {
  return getQualityTier() === "low";
}

/**
 * Persists the quality tier preference to settingsStore.
 * Clears any session auto-quality override so the user's choice wins.
 * @param {QualityTier} tier
 * @returns {void}
 */
export function setQualityTier(tier) {
  sessionTierOverride = materialTier = null;
  settingsStore.getState().setQualityTier(tier);
}

/**
 * Session-only tier override (auto-quality watchdog). Does not persist.
 * Pass `null` to clear the override.
 * @param {QualityTier | null} tier
 * @param {{ automatic?: boolean }} [opts] A watchdog step, taken while the game is running.
 * @returns {void}
 */
export function setSessionQualityTier(tier, { automatic = false } = {}) {
  if (automatic) materialTier ??= sessionTierOverride ?? getConfiguredQualityTier();
  else materialTier = null;
  if (tier == null) {
    sessionTierOverride = null;
    return;
  }
  sessionTierOverride = QUALITY_TIER_ORDER.includes(tier) ? tier : null;
}

/** True while an automatic step is being applied to the arena on screen. */
let liveQualityStep = false;

/** @param {boolean} live */
export function setLiveQualityStep(live) {
  liveQualityStep = live;
}

/**
 * An automatic step runs mid-round with no loading screen. Three.js rebuilds every
 * lit material when the light list, a light map or a shadow binding changes, so
 * those stay as loaded during one of these and settle at the next covered load.
 * @returns {boolean}
 */
export function isLiveQualityStep() {
  return liveQualityStep;
}

/**
 * The tier that cart shaders were built for. A knocked-out cart gets new materials
 * mid-round, and those must match the shaders already compiled for the session.
 * @returns {QualityTier}
 */
export function getMaterialQualityTier() {
  return materialTier ?? getQualityTier();
}

/** @returns {QualityTier | null} */
export function getSessionQualityTierOverride() {
  return sessionTierOverride;
}

/**
 * Returns the persisted user quality tier, ignoring session overrides and menu LOD.
 * @returns {QualityTier}
 */
export function getConfiguredQualityTier() {
  const tier = settingsStore.getState().qualityTier;
  return QUALITY_TIER_ORDER.includes(tier) ? tier : "high";
}

/**
 * One tier down ("high"→"high-lite"→"medium"→"low"); returns null when already at "low".
 * @param {QualityTier} tier
 * @returns {QualityTier | null}
 */
export function stepDownQualityTier(tier) {
  const idx = QUALITY_TIER_ORDER.indexOf(tier);
  return idx > 0 ? QUALITY_TIER_ORDER[idx - 1] : null;
}

/**
 * One tier up ("low"→"medium"→"high-lite"→"high"); returns null when already at "high" or "ultra"
 * ("ultra" is strictly opt-in WebGPU — auto-quality never auto-promotes into it).
 * @param {QualityTier} tier
 * @returns {QualityTier | null}
 */
export function stepUpQualityTier(tier) {
  if (tier === "high" || tier === "ultra") return null;
  const idx = QUALITY_TIER_ORDER.indexOf(tier);
  return idx >= 0 && idx < QUALITY_TIER_ORDER.length - 1 ? QUALITY_TIER_ORDER[idx + 1] : null;
}

/**
 * Signed rank comparison between two tiers (< 0 if a < b, 0 if equal, > 0 if a > b).
 * @param {QualityTier} a
 * @param {QualityTier} b
 * @returns {number}
 */
export function compareQualityTiers(a, b) {
  return QUALITY_TIER_ORDER.indexOf(a) - QUALITY_TIER_ORDER.indexOf(b);
}
