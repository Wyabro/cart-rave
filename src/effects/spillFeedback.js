import { spawnTrashBurst } from "../effects.js";
import { playGrocerySpill } from "../sfxSynth.js";

// Shared by full basket spills and partial Checkout Rush drops. No cargo,
// physics or scoring changes here. Motion settings can mute just the burst.
export function playSpillFeedback(pos, count, speed, particles = true) {
  const intensity = Math.min(0.35 + count / 10 + speed / 30, 1.2);
  if (particles) spawnTrashBurst(pos, intensity, "grocery");
  playGrocerySpill(count, intensity);
}
