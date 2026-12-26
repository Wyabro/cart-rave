// graphicsToggles.js — live GFX/quality toggle bridge between the DOM menu and main().
//
// * cart-rave-menu.js executes at import time, before main() has built the composer
// * or the quality-rebuild machinery, so it cannot receive the real handlers directly.
// * main() registers its closures here once they exist; until then the exported
// * toggles no-op — the same semantics as the former window.__cartRave_toggle*
// * optional-call globals this module replaces.

/** @type {((enabled: boolean) => void) | null} */
let postFxHandler = null;
/** @type {((tier: import("../utils/qualityMode.js").QualityTier) => void) | null} */
let qualityTierHandler = null;
/** @type {(() => void) | null} */
let motionBlurHandler = null;
/** @type {(() => void) | null} */
let displayHandler = null;

/**
 * Called once from main() when the composer passes and quality-rebuild flow exist.
 * @param {{ togglePostFx: (enabled: boolean) => void, applyQualityTier: (tier: import("../utils/qualityMode.js").QualityTier) => void, applyMotionBlur?: () => void, applyDisplay?: () => void }} handlers
 */
export function registerGraphicsToggleHandlers({ togglePostFx, applyQualityTier, applyMotionBlur, applyDisplay }) {
  postFxHandler = togglePostFx;
  qualityTierHandler = applyQualityTier;
  motionBlurHandler = applyMotionBlur ?? null;
  displayHandler = applyDisplay ?? null;
}

/** Applies resolution, render scale and brightness to the live scene. */
export function applyDisplay() {
  displayHandler?.();
}

/** Applies the saved motion blur setting to the live scene. */
export function applyMotionBlur() {
  motionBlurHandler?.();
}

/**
 * Applies the Post-FX (bloom + arcade/fx passes) setting to the live scene.
 * @param {boolean} enabled
 */
export function togglePostFx(enabled) {
  postFxHandler?.(enabled);
}

/**
 * Applies a quality tier to the live scene, rebuilding visuals in place.
 * @param {import("../utils/qualityMode.js").QualityTier} tier
 */
export function applyQualityTier(tier) {
  qualityTierHandler?.(tier);
}
