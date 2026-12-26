import { fadeOutSfx, playSfx, registerSfx } from "../audioManager.js";

// Audition levels, relative to the player's effects volume.
const gains = {
  dialTick: .56, scanBeep: .74, cardFlip: .67, ratchet: .78,
  punchIn: .86, playHead: .86, refund: .94, badCredit: .94, shopBell: .76,
};

// The second take swaps stereo channels so it travels back without reversing the hit.
const flips = { next: [0, 470], previous: [580, 470] };

/** @type {AudioContext | undefined} */
let context;
let lastTick = -Infinity;

/** @param {(name: string) => string} soundUrl @param {AudioContext} audioContext */
export function registerMenuSounds(soundUrl, audioContext) {
  context = audioContext;
  for (const key of Object.keys(gains)) {
    registerSfx(key, soundUrl(`menu/${key}.opus`), key === "cardFlip" ? { sprite: flips } : {});
  }
}

/** @param {keyof typeof gains} key @param {string} [sprite] */
export function playMenuSound(key, sprite) {
  if (key === "dialTick") {
    // Hover can move focus before the first gesture. Don't queue ticks for audio unlock.
    const now = performance.now();
    if (context?.state !== "running" || now - lastTick < 55) return null;
    lastTick = now;
  }
  return playSfx(key, sprite, { volume: gains[key] });
}

/** @type {"refund" | "badCredit"} */
let nextArcade = "refund";
/** @type {{key: string, id: number} | null} */
let arcade = null;

export function stopArcadeSound() {
  if (arcade) fadeOutSfx(arcade.key, arcade.id, 30);
  arcade = null;
}

export function playArcadeSound() {
  stopArcadeSound();
  const id = playMenuSound(nextArcade);
  if (id == null) return;
  arcade = { key: nextArcade, id };
  nextArcade = nextArcade === "refund" ? "badCredit" : "refund";
}
