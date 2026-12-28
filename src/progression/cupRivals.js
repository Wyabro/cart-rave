import { botTargetPosition } from "../bots/targets.js";

// Only Solo campaign carts carry this marker. Keep decisions on the cart so
// the replay captures the same rival, attacker and deadline as the host.
// On a first try at Match 1, Kevin stays beside the player and hops more often,
// so a new player sees the move before needing it.
// In Chapter 2 everybody is a suspect, so the rivals also go after each other.
export function markCupRivals(carts, slots, opening = false, match = null) {
  const matchIndex = match?.matchIndex;
  const partTime = match?.chapter === 2 && match.difficulty === "easy";
  const suspicious = !!slots?.some(slot => slot?.kind === "npc" && slot.name === "Greg");
  for (const cart of carts ?? []) {
    const slot = slots?.[cart?.slotIndex];
    if (!cart || slot?.kind !== "npc" || !["Karen","Kevin","Wayne","Gary","Greg","Earl"].includes(slot.name)) continue;
    cart.cupRival = slot.name;
    // Ease into the selected tier each chapter. Reach its regular tempo on
    // match five. Boss rounds have no match index. Replay records this scalar.
    cart.cupDecisionScale = Number.isInteger(matchIndex) && matchIndex >= 0 && matchIndex < 5
      ? 1 + (4 - matchIndex) * .02 : 1;
    cart.suspicious = suspicious;
    cart.partTimeSundial = partTime && matchIndex === 2;
    cart.partTimeLockdown = partTime && matchIndex === 4;
    cart.feudUntilMs = 0;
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

// The best rival to ram: near, on the same floor, and close to a drop, where a
// hit can finish the job. The player still comes first in a close fight.
function suspect(cart, origin, carts, reach, onBooth) {
  let best = null, near = reach;
  for (const other of carts ?? []) {
    if (!other?.cupRival || other === cart || other.fallEntryTimeMs != null) continue;
    const p = botTargetPosition(other);
    if (!p) continue;
    const gap = Math.hypot(p.x-origin.x, p.z-origin.z);
    const d = Math.max(Math.abs(p.x), Math.abs(p.z)) > 20 ? gap*.5 : gap;
    if (d >= near || Math.abs(p.y-origin.y) > 2.4 || onBooth(p)) continue;
    const v = other.body.linvel(), lead = Math.min(.6, gap/24);
    near = d;
    best = { x:p.x+v.x*lead, y:p.y, z:p.z+v.z*lead, tactic:"feud", targetSlot:other.slotIndex };
  }
  return best;
}

// Choose an aim point only. Normal routing, steering and collision rules apply.
export function rivalGoal(cart, origin, carts, human, now, roll, onBooth) {
  if (cart.cupRival === "Karen" && now < cart.grudgeUntilMs) {
    const other = carts?.[cart.grudgeSlot];
    const p = botTargetPosition(other);
    if (!p || other.fallEntryTimeMs != null || onBooth(p) || Math.abs(p.y - origin.y) > 2.4) return null;
    return { x:p.x, y:p.y, z:p.z, tactic:"grudge", targetSlot:cart.grudgeSlot };
  }
  if (cart.suspicious) {
    const player = human ? Math.hypot(human.x-origin.x, human.z-origin.z) : Infinity;
    const settled = now < cart.feudUntilMs;
    // On Part-Time Sundial, redirect a few more distant chases toward
    // nearer rivals. Close encounters and Karen's revenge stay intact.
    if ((settled || roll > (cart.partTimeSundial ? .40 : .45)) && player > 9) {
      const other = suspect(cart, origin, carts, Math.min(24, player), onBooth);
      if (other && !settled) cart.feudUntilMs = now + 2500;
      if (other) return other;
    }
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
      z:human.z - (side*v.x + 2*v.z)/speed, tactic:"shadow", targetSlot:human.humanSlot };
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
      return { x:human.x - v.x/speed*back, y:human.y, z:human.z - v.z/speed*back, tactic:"tail", targetSlot:human.humanSlot };
    }
    if (distance > 15) {
      const x = Math.sign(human.x || origin.x || 1) * 14;
      const z = Math.sign(human.z || origin.z || 1) * 14;
      return Math.hypot(x-origin.x, z-origin.z) > 3 ? { x, z, tactic:"hide", targetSlot:human.humanSlot } : null;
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
