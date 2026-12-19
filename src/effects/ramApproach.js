import { fadeOutSfx, playRamRise } from "../audioManager.js";

// Reuse the same four velocity samples as the wheel animation. Never query
// physics or infer an impact here. A last-second dodge only gets the rise.
const samples = Array.from({ length: 4 }, () => ({
  frame: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
}));
let riseId = null;
let riseUntil = -Infinity;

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
  riseId = null;
  riseUntil = -Infinity;
  for (const s of samples) s.frame = -1;
}

export function updateRamRise(localSlot, now) {
  if (now < riseUntil) return;
  const a = samples[localSlot];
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
    riseId = playRamRise(.38 / contact);
    riseUntil = now + 700;
    return;
  }
}
