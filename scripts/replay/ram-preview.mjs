import { applyTapShove, correctAngle } from "../../src/physics/cartRaveCombat.js";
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
  if (mode !== "recovery") applyTapShove(attacker, target, now);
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
