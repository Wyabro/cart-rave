import { fadeOutSfx, playRamRise } from "../audioManager.js";

// Reuse the same four velocity samples as the wheel animation. Never query
// physics or infer an impact here. A last-second dodge only gets the rise.
const samples = Array.from({ length: 4 }, () => ({
  frame: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
}));
let riseTarget = null;
let riseId = null;
let riseUntil = -Infinity;

export function ramContactFeedback(rammer, victim, intensity, local, now, clash = false) {
  if (victim && intensity >= .55) victim._shoveSmokeUntilMs = now + 320;
  if (!local || !rammer || !victim) return;
  // Both noses connected in a clash even though only one cart gets hit credit.
  const connected = local === rammer || (clash && local === victim);
  if (connected && intensity >= .20 && (local.ramBoostActiveUntilMs > now || local._boostFxUntil)) {
    local._boostContactUntil = local.ramBoostActiveUntilMs || local._boostFxUntil;
    local._boostHitLanded = true;
  }
  const other = local === rammer ? victim : local === victim ? rammer : null;
  if (other && riseTarget === samples[other.slotIndex]) riseTarget = null;
}

// Observe the rendered boost window so guest prediction and host-only releases
// share the same end cue. A cancelled boost or respawn ends silently.
export function missedBoost(cart, now, running) {
  if (!cart) return false;
  const hostEnded = cart._hostBoostEnded && !cart.ramBoostActiveUntilMs;
  cart._hostBoostEnded = false;
  const until = hostEnded ? now : cart.ramBoostActiveUntilMs;
  if (!running || !cart.mesh?.visible || cart.respawnAtMs || cart.isShattering
    || cart.isSuddenDeathSpectator) {
    cart._boostFxUntil = cart._bleedUntil = cart._boostContactUntil = 0;
    return false;
  }
  if (!until && !hostEnded) {
    cart._boostFxUntil = cart._boostContactUntil = 0;
    return false;
  }
  if (until > now) {
    if (!cart._boostFxUntil) {
      cart._boostHitLanded = cart._boostContactUntil > now && cart._boostContactUntil <= until;
      cart._bleedUntil = 0;
    }
    cart._boostFxUntil = until;
    return false;
  }
  if (!cart._boostFxUntil) return false;
  cart._boostFxUntil = cart._boostContactUntil = 0;
  if (cart._boostHitLanded || now - until > 200) return false;
  cart._bleedUntil = now + 180;
  return true;
}

export function sampleRamApproach(slot, position, velocity, now) {
  const s = samples[slot];
  if (!s || !position || !velocity) return;
  s.frame = now;
  s.x = position.x;
  s.y = position.y;
  s.z = position.z;
  s.vx = velocity.x;
  s.vy = velocity.y;
  s.vz = velocity.z;
}

export function clearRamRise() {
  if (riseId != null) fadeOutSfx("powerSurge", riseId, 18);
  riseTarget = null;
  riseId = null;
  riseUntil = -Infinity;
  for (const s of samples) s.frame = -1;
}

export function updateRamRise(localSlot, now) {
  const a = samples[localSlot];
  if (now < riseUntil) {
    const b = riseTarget;
    if (riseId != null && a?.frame === now && b?.frame === now
      && (b.x - a.x) * (a.vx - b.vx) + (b.z - a.z) * (a.vz - b.vz) <= 0) {
      fadeOutSfx("powerSurge", riseId, 70);
      riseId = riseTarget = null;
    }
    return;
  }
  if (!a || a.frame !== now) return;
  for (const b of samples) {
    if (a === b || b.frame !== now) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const vx = a.vx - b.vx, vz = a.vz - b.vz;
    const speedSq = vx * vx + vz * vz;
    if (speedSq < 16 ** 2) continue;
    // Closest point along the current paths. Allow for two cart noses.
    const closest = (dx * vx + dz * vz) / speedSq;
    const contact = closest - 2 / Math.sqrt(speedSq);
    if (!(contact >= .20 && contact <= .38)) continue;
    if ((dx - vx * closest) ** 2 + (dz - vz * closest) ** 2 > 1.35 ** 2) continue;
    if (Math.abs(b.y - a.y - (a.vy - b.vy) * contact) > 1.25) continue;
    riseTarget = b;
    riseId = playRamRise(.38 / contact);
    riseUntil = now + 700;
    return;
  }
}
