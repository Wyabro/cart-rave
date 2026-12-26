import { spawnTrashBurst } from "../effects.js";
import { playSfx } from "../audioManager.js";

// Shared by full basket spills and partial Checkout Rush drops. No cargo,
// physics or scoring changes here. Motion settings can mute just the burst.
export function playSpillFeedback(pos, count, speed, particles = true) {
  const intensity = Math.min(0.35 + count / 10 + speed / 30, 1.2);
  if (particles) spawnTrashBurst(pos, intensity, "grocery");
  playSfx("grocerySpill", undefined, { volume: Math.min(1, .52 + intensity * .48) });
}

// Cargo tumbles out near the contact even when the cart receives a large
// launch impulse. Limit the inherited vector as a whole to preserve heading.
export function spillVelocity(vx, vz, angle) {
  const carry = Math.min(.4, 3 / Math.max(1, Math.hypot(vx, vz)));
  const scatter = 2.1 + Math.random() * 2.2;
  return {
    x: vx * carry + Math.cos(angle) * scatter,
    y: 4.2 + Math.random() * 2.2,
    z: vz * carry + Math.sin(angle) * scatter,
  };
}
