// Keep physics and presentation independent of the scheduler. Read the live tune
// each time so a change made during a directive also survives its expiry.
import { CONFIG } from "../config.js";

const factors = {
  "ramming.strength": 1,
  "cart.ramBoost.cooldownSec": 1,
  "cart.ramBoost.boostCharge.boostChargeTimeMs": 1,
  "cart.ramBoost.boostCharge.boostCooldownMs": 1,
  "cart.ramBoost.boostedMaxSpeed": 1,
  "driving.maxSpeed": 1,
  "driving.accel": 1,
};
const paths = Object.keys(factors);

/** @param {readonly import("./directives.js").DirectiveOverride[]} [overrides] Omit to clear the window. */
export function setDirectiveModifiers(overrides) {
  for (const path of paths) factors[path] = 1;
  if (!overrides) return;
  for (const { path, mul } of overrides) {
    if (!Object.hasOwn(factors, path) || !Number.isFinite(mul)) {
      console.warn(`[directives] Invalid override "${path}" — skipped.`);
      continue;
    }
    factors[path] *= mul;
  }
}

/** Replay tapes store factors in directive table order. */
export function getDirectiveMultiplier(path) {
  return factors[path];
}

// Fixed property reads only on the per-step and per-frame paths.
export function getEffectiveRammingStrength() {
  return CONFIG.ramming.strength * factors["ramming.strength"];
}

export function getEffectiveBoostCooldownSec() {
  return CONFIG.cart.ramBoost.cooldownSec * factors["cart.ramBoost.cooldownSec"];
}

export function getEffectiveBoostChargeTimeMs(base = CONFIG.cart.ramBoost.boostCharge.boostChargeTimeMs) {
  return base * factors["cart.ramBoost.boostCharge.boostChargeTimeMs"];
}

export function getEffectiveBoostCooldownMs(base = CONFIG.cart.ramBoost.boostCharge.boostCooldownMs) {
  return base * factors["cart.ramBoost.boostCharge.boostCooldownMs"];
}

export function getEffectiveBoostedMaxSpeed() {
  return CONFIG.cart.ramBoost.boostedMaxSpeed * factors["cart.ramBoost.boostedMaxSpeed"];
}

export function getEffectiveMaxSpeed() {
  return CONFIG.driving.maxSpeed * factors["driving.maxSpeed"];
}

export function getEffectiveAccel() {
  return CONFIG.driving.accel * factors["driving.accel"];
}
