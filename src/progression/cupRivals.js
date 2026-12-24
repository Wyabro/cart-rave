// Only Solo campaign carts carry this marker. Keep decisions on the cart so
// the replay captures the same rival, attacker and deadline as the host.
// On a first try at Match 1, Kevin stays beside the player and hops more often,
// so a new player sees the move before needing it.
export function markCupRivals(carts, slots, opening = false) {
  for (const cart of carts ?? []) {
    const slot = slots?.[cart?.slotIndex];
    if (!cart || slot?.kind !== "npc" || !["Karen","Kevin","Wayne","Gary","Greg","Earl"].includes(slot.name)) continue;
    cart.cupRival = slot.name;
    cart.showsOff = opening && slot.name === "Kevin";
    cart.grudgeSlot = null;
    cart.grudgeUntilMs = 0;
  }
}

export function fileComplaint(victim, attacker, now) {
  if (victim?.cupRival !== "Karen" || !attacker || victim === attacker) return;
  victim.grudgeSlot = attacker.slotIndex;
  victim.grudgeUntilMs = now + 7500;
}

// Choose an aim point only. Normal routing, steering and collision rules apply.
export function rivalGoal(cart, origin, carts, human, now, roll, onBooth) {
  if (cart.cupRival === "Karen" && now < cart.grudgeUntilMs) {
    const other = carts?.[cart.grudgeSlot];
    if (!other?.body || other.respawnAtMs != null || other.isSuddenDeathSpectator || other.fallEntryTimeMs != null) return null;
    const p = other.body.translation();
    if (onBooth(p) || Math.abs(p.y - origin.y) > 2.4) return null;
    return { x:p.x, y:p.y, z:p.z, tactic:"grudge" };
  }
  if (!human) return null;
  const dx = human.x - origin.x, dz = human.z - origin.z;
  const distance = Math.hypot(dx, dz);
  if (cart.cupRival === "Kevin" && roll < (cart.showsOff ? .8 : .42) && distance > 4 && distance < 19) {
    const v = carts?.[human.humanSlot]?.body?.linvel?.();
    const speed = v && Math.hypot(v.x, v.z);
    if (!(speed > 5)) return null;
    const side = dx * v.z - dz * v.x > 0 ? -2.6 : 2.6;
    return { x:human.x + (side*v.z - 2*v.x)/speed, y:human.y,
      z:human.z - (side*v.x + 2*v.z)/speed, tactic:"shadow" };
  }
  if (cart.cupRival === "Wayne" && distance > 8 && roll < .55) {
    // Guard the inside lane of the nearest corner. Break cover at close range.
    const x = Math.sign(origin.x || 1) * 10;
    const z = Math.sign(origin.z || 1) * 10;
    return { x, z, tactic:"guard" };
  }
  // Greg tails from a careful distance and waits behind a corner. He breaks
  // cover when his target slows down, turns to fight or gets too close.
  if (cart.cupRival === "Greg" && distance > 7 && roll < .6) {
    const v = carts?.[human.humanSlot]?.body?.linvel?.();
    const speed = v ? Math.hypot(v.x, v.z) : 0;
    if (speed > 6) {
      const back = distance > 16 ? 6 : 10;
      return { x:human.x - v.x/speed*back, y:human.y, z:human.z - v.z/speed*back, tactic:"tail" };
    }
    if (distance > 15) {
      const x = Math.sign(human.x || origin.x || 1) * 14;
      const z = Math.sign(human.z || origin.z || 1) * 14;
      return Math.hypot(x-origin.x, z-origin.z) > 3 ? { x, z, tactic:"hide" } : null;
    }
  }
  return null;
}

export function showOffHop(npc, player, p, velocity, now) {
  if (npc.cupRival !== "Kevin" || npc.aiTarget?.tactic !== "shadow"
    || !player?.body || player.respawnAtMs != null || player.isSuddenDeathSpectator
    || Math.hypot(velocity.x, velocity.z) < 5 || now - (npc.lastHopAtMs || 0) < (npc.showsOff ? 4000 : 6500)) return false;
  const other = player.body.translation();
  return Math.abs(other.y - p.y) < 1.5 && Math.hypot(other.x-p.x, other.z-p.z) < 10;
}
