// Only the isolated Cart Rave Solo Classic replay server injects these hooks.
// WeakMap state does not enter recorded cart deltas or leak into another trial.
const recovery = new WeakMap();
let branchMode;

export function setTrial(mode) {
  branchMode = mode;
}

function previewMode() {
  const request = globalThis.replayRequest;
  return branchMode ?? (request?.brakeScale !== undefined ? "grip" : request?.ramPreview);
}

export function previewHit(attacker, target, now, initial) {
  const mode = previewMode();
  if (!mode || !initial) return;
  if (mode === "angled" || mode === "grip") correctAngle(attacker, target);
  const mass = target.body.mass();
  const impulse = target.pendingRam?.impulse;
  if (impulse && mode !== "minimum" && Math.hypot(impulse.x, impulse.z) >= 20 * mass) {
    recovery.set(target, 12);
  }
  if (mode === "recovery" || impulse || !(attacker.ramBoostActiveUntilMs > now) ||
      !(attacker.boostChargeMultiplier > 0 && attacker.boostChargeMultiplier <= .31)) return;
  const v = attacker._preStepLinvel;
  if (!v || Math.hypot(v.x, v.z) < 16) return;
  const a = attacker.body.translation(), d = target.body.translation();
  const x = d.x - a.x, z = d.z - a.z;
  const distance = Math.hypot(x, z);
  if (distance < .001 || v.x * x + v.z * z < 8 * distance) return;
  const scale = 5 * mass / distance;
  target.pendingRam = {
    impulse: { x: x * scale, y: 0, z: z * scale },
    moment: 0, remainingSteps: 1, totalSteps: 1
  };
}

// Read before driveScale consumes the shared 12-step (200 ms) window.
export function gripScale(cart) {
  const mode = previewMode();
  return mode === "grip" && recovery.has(cart) ? .75 : 1;
}

export function driveScale(cart) {
  const left = recovery.get(cart);
  if (!left) return 1;
  if (left === 1) recovery.delete(cart);
  else recovery.set(cart, left - 1);
  return .35;
}

// Only redirect a glancing shove that reversed an outward approach.
// Keep the original magnitude and recompute the yaw moment as in queueRam.
export function correctAngle(attacker, target, v = attacker._preStepLinvel) {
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
