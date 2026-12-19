// Self-contained: ko-match.mjs injects this function's source into the page.
export function createLifeEventTracker(rec) {
  if (!Array.isArray(rec.falls) || !Array.isArray(rec.respawns)) {
    throw new Error("Life event logs are required");
  }
  const dead = new Set();
  return (carts, stamp) => {
    for (const cart of carts) {
      if (!cart?.body) continue;
      if (cart.respawnAtMs != null && !dead.has(cart)) {
        dead.add(cart);
        rec.falls.push([stamp, cart.slotIndex]);
      }
      if (cart.respawnAtMs == null && dead.delete(cart)) {
        rec.respawns.push([stamp, cart.slotIndex]);
      }
    }
  };
}
