// levelMusic.js — which in-game music tracks belong to which arena.
//
// Per-level assignments are authored in levels/arenaCatalog.js. This module keeps
// the music API stable for callers and owns fallback/copy behavior.

import { ARENA_CATALOG } from "../levels/arenaCatalog.js";

/**
 * Arena id → ordered list of music filenames (in public/sounds/). Every quickplay
 * arena needs at least one track — contract-tested against shared/arenaPool.js.
 * @type {Record<string, readonly string[]>}
 */
export const LEVEL_MUSIC = Object.fromEntries(
  ARENA_CATALOG
    .filter((arena) => arena.music.length > 0)
    .map((arena) => [arena.id, arena.music]),
);
// The local Checkout preview borrows a slot. Keep the plain test arena unchanged.
LEVEL_MUSIC.lastCheckout = Object.freeze(["last-checkout-1.opus", "last-checkout-2.opus"]);

/** Fallback for any arena not in the map (e.g. testArena) — the original main track. */
const DEFAULT_MUSIC = ["music.opus"];

/**
 * Resolve an arena's music filenames. Never returns empty (falls back to the main
 * track) so playGameMusic always has something to play.
 * @param {string | null | undefined} levelId
 * @returns {string[]} filenames (not URLs)
 */
export function resolveLevelMusic(levelId) {
  const list = levelId ? LEVEL_MUSIC[levelId] : null;
  return list && list.length > 0 ? list.slice() : DEFAULT_MUSIC.slice();
}

/**
 * Shuffle a level's music list without mutating the input. When the list has
 * more than one track and {@link lastOpener} is supplied, guarantees the new
 * opening track (`result[0]`) differs from {@link lastOpener} so 2-song arenas
 * alternate cleanly and 3+ song arenas never open with the same track twice.
 * @param {readonly string[]} files
 * @param {string | null | undefined} [lastOpener]
 * @param {() => number} [rng]
 * @returns {string[]}
 */
export function shuffleLevelMusic(files, lastOpener = null, rng = Math.random) {
  const out = files.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  if (out.length > 1 && lastOpener && out[0] === lastOpener) {
    const swapIdx = 1 + Math.floor(rng() * (out.length - 1));
    [out[0], out[swapIdx]] = [out[swapIdx], out[0]];
  }
  return out;
}
