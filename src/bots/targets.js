import { CONFIG } from "../config.js";

// Read the live pose each physics tick. The host stamps fallEntryTimeMs
// after physics and awards the KO later, at the arena's deeper death plane.
export function botTargetPosition(cart) {
  if (!cart?.body || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) return null;
  const p = cart.body.translation?.();
  return !p || p.y < (CONFIG.fall?.entryYThreshold ?? -2) ? null : p;
}
