function bodyMass(body) {
  const m = typeof body?.mass === "function" ? body.mass() : NaN;
  return Number.isFinite(m) && m > 0 ? m : 1;
}

// Cart Rave only. Called on the host after the standard contact has been credited.
export function applyCartRaveHit(attacker, target, now, clash = false) {
  if (!attacker?.body || !target?.body) return;
  correctAngle(attacker, target);
  const impulse = target.pendingRam?.impulse;
  if (!impulse && !clash) {
    applyTapShove(attacker, target, now);
  } else if (impulse && !clash && Math.hypot(impulse.x, impulse.z) >= 20 * bodyMass(target.body)) {
    target.raveRecoverySteps = 12; // 200 ms at 60 Hz
  }
}

// Only fill a missing shove on a fast minimum-charge tap.
export function applyTapShove(attacker, target, now) {
  if (!attacker?.body || !target?.body) return;
  if (target.pendingRam || !(attacker.ramBoostActiveUntilMs > now) ||
      !(attacker.boostChargeMultiplier > 0 && attacker.boostChargeMultiplier <= .31)) return;
  const v = attacker._preStepLinvel;
  if (!v || Math.hypot(v.x, v.z) < 16) return;
  const a = attacker.body.translation(), d = target.body.translation();
  const x = d.x - a.x, z = d.z - a.z;
  const distance = Math.hypot(x, z);
  if (distance < .001 || v.x * x + v.z * z < 8 * distance) return;
  const scale = 5 * bodyMass(target.body) / distance;
  target.pendingRam = {
    impulse: { x: x * scale, y: 0, z: z * scale },
    moment: 0, remainingSteps: 1, totalSteps: 1
  };
}

// Only redirect a glancing shove that reversed an outward approach.
// Keep the original magnitude and recompute the yaw moment as in queueRam.
export function correctAngle(attacker, target, v = attacker?._preStepLinvel) {
  if (!attacker?.body || !target?.body) return false;
  const ram = target.pendingRam;
  const impulse = ram?.impulse;
  if (!impulse || !v) return false;
  const a = attacker.body.translation(), p = target.body.translation();
  const x = p.x - a.x, z = p.z - a.z;
  const distance = Math.hypot(x, z), speed = Math.hypot(v.x, v.z);
  if (distance < .001 || speed < 8) return false;
  const approach = (v.x * x + v.z * z) / distance;
  if (approach < 8 || approach >= .85 * speed || x * p.x + z * p.z <= 0 ||
      v.x * p.x + v.z * p.z <= 0 || impulse.x * p.x + impulse.z * p.z >= 0) return false;
  const scale = Math.hypot(impulse.x, impulse.z) / speed;
  impulse.x = v.x * scale;
  impulse.z = v.z * scale;
  ram.moment = x * impulse.z - z * impulse.x;
  return true;
}
