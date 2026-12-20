// Presentation only. Combo tiers count rams too, so they cannot identify a double KO.
const CHAIN_MS = 1400; // Same interval as the announcer's fall burst, per attacker here.
const EARLY_MS = 5000; // Match the rim-confirm window in cartOrchestration.
const validSlot = slot => Number.isInteger(slot) && slot >= 0 && slot < 4;

export function ramCue(intensity, boosted) {
  if (!Number.isFinite(intensity) || intensity < .25) return null;
  if (boosted) return "nitro";
  // Normalized rams cap at 1 without Nitro. Only the strongest spark sprays get the heavy cue.
  return intensity >= .8 ? "heavy" : "light";
}

export function createKoCues() {
  const victims = new Map();
  const lastByAttacker = new Map();
  let finished = false;

  function reset() {
    victims.clear();
    lastByAttacker.clear();
    finished = false;
  }

  // The scorer can see a rim confirmation before the fall. Other viewers
  // get the finalized fall only. Either may arrive first on the scorer.
  function receive(attacker, victim, now, { early = false, sudden = false, final = false } = {}) {
    if (finished || !validSlot(attacker) || !validSlot(victim) || attacker === victim) return null;
    if (early && sudden) return null; // A simultaneous fall can reverse the result.
    if (final && !early) {
      finished = true;
      return "receipt";
    }
    const seen = victims.get(victim);
    if (seen?.attacker === attacker) {
      if (seen.early && now - seen.time <= EARLY_MS) {
        if (!early) victims.set(victim, { attacker, time: now, early });
        return null;
      }
      // The wire layer also rejects duplicate event IDs. Cover a reordered
      // early message and legacy snapshots during the respawn interval.
      if (now - seen.time < 600) return null;
    }
    const last = lastByAttacker.get(attacker);
    victims.set(victim, { attacker, time: now, early });
    lastByAttacker.set(attacker, { victim, time: now });
    return last && last.victim !== victim && now - last.time <= CHAIN_MS ? "chain" : "single";
  }

  return { receive, reset };
}
