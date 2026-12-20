import { CONFIG } from "../config.js";
import { clamp } from "../utils.js";

/**
 * Arms the spill VFX / spill_rush announce window. Drive surge comes from the
 * stripped weight curve (spillBoost speed/accel muls stay 1.0).
 * @param {any | null | undefined} cart
 */
export function armSpillBoost(cart, nowMs = performance.now()) {
  if (!cart || !CONFIG.cargo?.spillBoost) return;
  cart.spillBoostUntilMs = nowMs + (CONFIG.cargo.spillBoost.durationMs ?? 0);
}

/**
 * Strip life cargo to glass/fast (survive spill). Host + remote spill paths.
 * @param {any | null | undefined} cart
 */
export function stripLifeCargo(cart) {
  if (!cart) return;
  cart.lifeCargoPoints = 0;
}

/**
 * Fill level 0–3: 0 = stripped, 1–3 = the three `fillPhases` buckets.
 *
 * THE single source for "which step is this cart on" — `lifeCargoVisibleCount` (the 3D bay)
 * and the CARGO-HUD-1 nameplate chip both read it, so the chip cannot drift out of sync with
 * the basket it exists to summarize.
 *
 * @param {number} lifeCargoPoints
 * @returns {0 | 1 | 2 | 3}
 */
export function cargoFillLevelFor(lifeCargoPoints) {
  const full = Math.max(1, CONFIG.cargo?.fullScore ?? 8);
  const life = clamp(Number(lifeCargoPoints) || 0, 0, full);
  if (life <= 0) return 0;
  if (life >= full) return 3;
  const t = life / full;
  if (t < 0.5) return 1;
  return 2;
}

/**
 * Living Cargo — fuller (boss) carts drop a bigger mess.
 * @param {any | null | undefined} cart
 * @returns {number} Grocery count for this cart's spill.
 */
export function spillCountForCart(cart) {
  const cargoCfg = CONFIG.cargo;
  if (!cargoCfg) return 6;
  // * Stripped/empty cargo emits zero items — no phantom groceries on cargo-0 spills (BASKET-SYNC-01).
  if (
    cart
    && typeof cart.lifeCargoPoints === "number"
    && Number.isFinite(cart.lifeCargoPoints)
    && cart.lifeCargoPoints <= 0
  ) {
    return 0;
  }
  const base = cargoCfg.spillCountBase ?? 6;
  const max = cargoCfg.spillCountMax ?? base;
  return Math.round(base + (max - base) * (cart?.cargoFullness01 ?? 0));
}

// Keep physical debris before the mass change. Scoring reads the stripped cart.
export function resolveCargoSpill(cart, nowMs, beforeStrip = null, award = null) {
  const fillLevel = cargoFillLevelFor(cart?.lifeCargoPoints);
  const count = fillLevel <= 0 ? 0 : spillCountForCart(cart);
  beforeStrip?.(count, fillLevel);
  stripLifeCargo(cart);
  armSpillBoost(cart, nowMs);
  award?.();
  return { count, fillLevel };
}
