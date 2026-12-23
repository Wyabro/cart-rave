// Only the isolated Cart Rave Solo Classic replay server injects these hooks.
// WeakMap state does not enter recorded cart deltas or leak into another trial.
const recovery = new WeakMap();
let branchMode;

export function setTrial(mode) {
  branchMode = mode;
}

export function previewHit(attacker, target, now, initial) {
  const mode = branchMode ?? globalThis.replayRequest?.ramPreview;
  if (!mode || !initial) return;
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

export function driveScale(cart) {
  const left = recovery.get(cart);
  if (!left) return 1;
  if (left === 1) recovery.delete(cart);
  else recovery.set(cart, left - 1);
  return .35;
}
