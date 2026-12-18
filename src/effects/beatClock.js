/**
 * One beat clock for everything that animates in an arena.
 *
 * Before this, nothing in Cart Rave was tempo-locked: the crowd bounced on a free-running
 * 0.207 Hz sine, the stage EQ bars ran their own sines and the booth neon breathed on a third,
 * so the room read as "lit" rather than "playing". `ARENA_BPM` is the same 128 the menu's 2D
 * rave uses, so the arena and the menu share a tempo without either reading a store.
 *
 * This is a *visual* tempo, not audio analysis — the music beds are not synced to it, and no
 * caller should pretend otherwise. What it buys is that every animated system agrees on where
 * the downbeat is, which is the whole difference between a party and a chandelier.
 *
 * Pure and allocation-free: these run per instance per frame.
 */

/** Shared arena tempo. Matches the menu's rave BPM. */
export const ARENA_BPM = 128;

/** Milliseconds per beat at `ARENA_BPM` (468.75 ms). */
export const BEAT_MS = 60000 / ARENA_BPM;

/**
 * Continuous beat position at `timeMs`.
 *
 * @param {number} timeMs Level update clock in milliseconds.
 * @returns {number}
 */
export function beatAt(timeMs) {
  return timeMs / BEAT_MS;
}

/** Cart Rave light radius in meters. Both ends of the sweep lie outside the lit band. */
export function vinylWaveRadius(timeMs, reducedMotion, flashesEnabled) {
  if (reducedMotion || !flashesEnabled) return -1;
  const beat = beatAt(timeMs);
  return 4 + 6.5 * (beat - 4 * Math.floor(beat / 4));
}

/**
 * Phase within the current beat, 0 → 1.
 *
 * @param {number} timeMs
 * @returns {number}
 */
export function beatPhase(timeMs) {
  const p = beatAt(timeMs) % 1;
  // * JS `%` keeps the sign, so a negative clock would hand back a negative phase and every
  // * envelope built on it would overshoot 1. Wrap into 0..1 instead.
  return p < 0 ? p + 1 : p;
}

/**
 * Downbeat envelope: 1 on the beat, decaying to 0 at the next one.
 *
 * @param {number} timeMs
 * @param {number} [sharp] Higher tightens the fall — 1 is a ramp, 4+ is a strobe-ish snap.
 * @returns {number} 0 → 1
 */
export function beatPulse(timeMs, sharp = 3) {
  return Math.pow(1 - beatPhase(timeMs), sharp);
}

/**
 * Offbeat envelope: 1 halfway between beats, 0 on them. Opposite of `beatPulse`, for
 * systems that should answer the kick rather than hit with it.
 *
 * @param {number} timeMs
 * @param {number} [sharp]
 * @returns {number} 0 → 1
 */
export function offbeatPulse(timeMs, sharp = 3) {
  return Math.pow(1 - Math.abs(beatPhase(timeMs) * 2 - 1), sharp);
}
