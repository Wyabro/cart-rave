import { CONFIG } from "../config.js";
import { getEffectiveBoostCooldownSec } from "../directives/directiveModifiers.js";

export function poweredExitReady(cart, charge, now) {
  return cart.driftChargeSec >= 0.2 && charge >= 0.7 && now - cart.driftHopSeen <= 1250;
}

// A driver can trade the end of a charge for a short chance to open at tier two.
// Use the same launch clock as propulsion. Holding through auto-fire is safe but
// cannot earn this bonus.
export function powerRamWindow(cart, nowMs) {
  const rb = CONFIG.cart.ramBoost;
  const elapsed = nowMs - cart.lastRamBoostTimeMs;
  return !!cart.boostPoweredExit && cart.boostChargeMultiplier < rb.boostCharge.boostMaxMultiplier
    && elapsed >= 0 && elapsed <= CONFIG.combo.powerRamMs && nowMs <= cart.ramBoostActiveUntilMs;
}

/** @param {{instant?: boolean}} [opts] */
export function startRamBoost(cart, nowMs, opts = {}) {
  if (!cart?.body) return;
  // * SD-SPECTATOR-CHARGE-1: parked SD spectators are inert — the sim never
  // * reaches their release/cancel, so a charge started here would loop
  // * chargeUp SFX until endRound's stopAllChargeSfx().
  if (cart.isSuddenDeathSpectator) return;
  const rb = CONFIG.cart.ramBoost;
  if (!rb.enabled) return;
  if (nowMs <= cart.ramBoostActiveUntilMs) return;
  if (cart.isChargingBoost) return;

  const chargeCfg = rb.boostCharge;
  const useCharge = !opts.instant && chargeCfg?.enabled;

  if (useCharge) {
    // * Cooldown gate — block re-charging until boostCooldownMs passes after the last burst.
    if (nowMs < cart.boostCooldownUntilMs) return;
    cart.isChargingBoost = true;
    cart.boostChargeStartedAtMs = nowMs;
    if (cart.driftEnabled) {
      cart.driftPressMs = nowMs;
      cart.driftChargeSec = 0;
    }
    cart.boostChargeMultiplier = chargeCfg.boostMaxMultiplier;
    // * Trail style is only "charged" after release — not while holding charge.
    cart.nitroStreakCharged = false;
    return "charge";
  }

  // * Instant path (NPCs, or when the charge mechanic is disabled): legacy behavior.
  if (nowMs - cart.lastRamBoostTimeMs < getEffectiveBoostCooldownSec() * 1000) return;
  cart.ramBoostActiveUntilMs = nowMs + rb.durationSec * 1000;
  cart.lastRamBoostTimeMs = nowMs;
  // * Instant nitro = simple cart-color trail (charge release sets gold energy style).
  cart.nitroStreakCharged = false;
  cart.boostChargeMultiplier = 0;
  cart.ramBoostStreakCarry = 0;
  return "instant";
}
