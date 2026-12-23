// Local presentation only. Hits come from host knockback or its collision event.
const recent = new Map();
let notice = null;
export const combatSummary = { bestTier: 0, assists: 0 };

export function resetCombatFeedback() {
  recent.clear();
  notice = null;
  combatSummary.bestTier = combatSummary.assists = 0;
}

export function noteCombo(tier) {
  if (tier > combatSummary.bestTier) combatSummary.bestTier = tier;
}

export function noteHit(slot, boosted, now = performance.now(), intensity = 0) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 4) return;
  recent.set(slot, now);
  // Spill and collision can arrive in either order.
  const spill = notice?.slot === slot && notice.spill && now - notice.time < 250;
  notice = { slot, time: now, boosted, heavy: intensity >= .55, spill, hit: true };
}

export function noteSpill(slot, now = performance.now()) {
  const hit = notice?.slot === slot && notice.hit && now - notice.time < 900;
  notice = { slot, time: now, hit, boosted: hit && notice.boosted, heavy: hit && notice.heavy, spill: true };
}

export function noteFall(event, local, now = performance.now()) {
  const slot = event.victimSlotIndex;
  const last = recent.get(slot);
  recent.delete(slot);
  if (event.isKill && local >= 0 && slot !== local && event.attackerSlotIndex !== local
      && Number.isInteger(event.attackerSlotIndex) && event.attackerSlotIndex >= 0
      && last != null && now >= last && now - last <= 3000) {
    combatSummary.assists++;
    notice = { slot, time: now, assist: true };
  }
}

export function attackNotice(now = performance.now()) {
  return notice && now - notice.time < 1400 ? notice : null;
}
