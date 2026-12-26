import { Vector3 } from "three";
import { fadeOutSfx, playRamRise, playSfx } from "../audioManager.js";

// Reuse the same four velocity samples as the wheel animation. Never query
// physics or infer an impact here. A last-second dodge only gets the rise.
const samples = Array.from({ length: 4 }, () => ({
  frame: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
}));
let riseTarget = null;
let riseId = null;
let riseUntil = -Infinity;
let passTarget = null;
let passId = null;
let passStarted = -Infinity;
const cameraRight = new Vector3();

function cancelPass() {
  if (passId != null) fadeOutSfx("flyby", passId, 40);
  passTarget = passId = null;
}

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
  if (other && passTarget === samples[other.slotIndex]) cancelPass();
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
  cancelPass();
  passStarted = -Infinity;
  if (riseId != null) fadeOutSfx("powerSurge", riseId, 18);
  riseTarget = null;
  riseId = null;
  riseUntil = -Infinity;
  for (const s of samples) s.frame = -1;
}

// Predict only the last quarter second. Allow for steering once the sweep
// starts, but cut it if the carts veer apart or turn into a head-on.
export function updateFlyby(localSlot, now, camera) {
  const a = samples[localSlot];
  if (a?.frame !== now) {
    if (passTarget) cancelPass();
    return;
  }
  if (passTarget && now - passStarted >= 270) passTarget = passId = null;
  if (!passTarget && now - passStarted < 1500) return;
  for (const b of samples) {
    if (a === b || b.frame !== now || (passTarget && b !== passTarget)) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const vx = a.vx - b.vx, vz = a.vz - b.vz;
    const speedSq = vx * vx + vz * vz;
    if (!(speedSq >= (passTarget ? 12 : 18) ** 2)) continue;
    if (!passTarget && b.vx ** 2 + b.vz ** 2 < 10 ** 2) continue;
    const t = (dx * vx + dz * vz) / speedSq;
    if (passTarget ? t > .38 : !(t >= .16 && t <= .27)) continue;
    const missSq = (dx - vx * t) ** 2 + (dz - vz * t) ** 2;
    if (!(Math.abs(b.y - a.y + (b.vy - a.vy) * t) <= 1.3)) continue;
    if (passTarget) {
      if (missSq >= 1.35 ** 2 && missSq <= 6 ** 2) return;
      break;
    }
    if (!(missSq >= 2.3 ** 2 && missSq <= 4.6 ** 2)) continue;
    // vx/vz are local minus rival. Pick the rival's screen direction once.
    // For nearly parallel overtakes use the change in bearing, so a small
    // steering correction doesn't outweigh which side the cart passes on.
    cameraRight.set(1, 0, 0);
    if (camera?.quaternion) cameraRight.applyQuaternion(camera.quaternion);
    const across = -vx * cameraRight.x - vz * cameraRight.z;
    const rightward = across ** 2 > .01 * speedSq ? across > 0 : dz * vx - dx * vz > 0;
    passId = playSfx("flyby", rightward ? "leftToRight" : "rightToLeft", { volume: .94 });
    passTarget = b;
    passStarted = now;
    return;
  }
  if (passTarget) cancelPass();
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
