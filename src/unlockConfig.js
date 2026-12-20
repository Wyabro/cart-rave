/**
 * unlockConfig.js — Permanent unlock goals for cosmetics + levels.
 * Progress is lifetime (not daily rotation). Events match ChallengeTracker event ids.
 *
 * ## Dev unlock override (AI agents / local testing)
 *
 * In Vite **development** builds (`import.meta.env.DEV`), all cosmetics and levels
 * are treated as unlocked by default so agents are not blocked by progression gates.
 *
 * - **Default (dev):** everything unlocked
 * - **Test real locks (any build, incl. production):** set localStorage
 *   `cartRaveDevUnlocks` = `"off"`, or `?devUnlocks=off` once — that URL lever works
 *   in production on purpose, because FTUE playtests run against a prod build
 * - **Force unlock in any build (incl. production):** `cartRaveDevUnlocks` = `"all"`,
 *   set **manually** — localStorage or `window.CartClashDevUnlocks.enableAll()`
 * - **`?devUnlocks=all` is DEV-only** (SEC-UNLOCK-1). Ungated it made
 *   `…/?devUnlocks=all` a shareable link that permanently unlocked everything for
 *   whoever clicked it. See `resolveDevUnlockParam` below.
 * - **Query / set from console:** `window.CartClashDevUnlocks`
 *
 * Production builds never auto-unlock; only an explicit `"all"` key overrides, and no
 * URL can write that key in production.
 *
 * See also: `isDevUnlockAll()` in `src/stores/unlockStore.js`, `.cursorrules`.
 */

import { DEFAULT_CART_PATTERN } from "./carts/cartPatternConfig.js";
import { DEFAULT_SUNGLASSES_STYLE } from "./carts/cartThemeConfig.js";
import { ARENA_CATALOG } from "./levels/arenaCatalog.js";
import { PROGRESSION_EVENTS } from "./progression/eventIds.js";

/** localStorage key — values: `"all"` | `"off"` | absent */
export const DEV_UNLOCKS_STORAGE_KEY = "cartRaveDevUnlocks";

/**
 * SEC-UNLOCK-1 — decide what a `?devUnlocks=` URL should write to localStorage.
 *
 * The two directions are deliberately asymmetric:
 * - `off` **removes** privileges, so it is harmless from a stranger's link and stays
 *   available in every build — production FTUE playtests require it
 *   (docs/playtest/README.md).
 * - `all` **grants** privileges. Ungated it made `…/?devUnlocks=all` a shareable link
 *   that permanently unlocked everything, so it is now DEV-only. The manual localStorage
 *   key and `window.CartClashDevUnlocks` still work in production by design.
 *
 * `isDev` is a parameter rather than an `import.meta.env.DEV` read in here on purpose:
 * vitest runs with DEV true, so reading it internally would make the production branch
 * untestable.
 *
 * @param {string} search Full `location.search` (leading `?` and other params are fine).
 * @param {boolean} isDev Pass `import.meta.env.DEV` from the caller.
 * @returns {"all" | "off" | null} Value to persist, or null to leave storage untouched.
 */
export function resolveDevUnlockParam(search, isDev) {
  const raw = new URLSearchParams(search || "").get("devUnlocks");
  if (raw === "off") return "off";
  if (raw === "all") return isDev ? "all" : null;
  return null;
}

/**
 * Pattern unlock table. `classic` is always free.
 * @type {Record<string, { free?: boolean, event?: string, goal?: number, alternate?: {event: string, goal: number}, hint: string }>}
 */
export const PATTERN_UNLOCKS = {
  classic: { free: true, hint: "Default look" },
  stripes: { free: true, hint: "Default pattern" },
  checker: { free: true, hint: "Default pattern" },
  // * combo_t2 fires at comboTier 2 = SAVAGE (config.js combos table), not RAMPAGE.
  chevron: { event: PROGRESSION_EVENTS.ROUND_COMPLETE, goal: 2, hint: "Finish 2 rounds" },
  starburst: { event: PROGRESSION_EVENTS.SPILL, goal: 12, hint: "Cause 12 spills" },
  barcode: { event: PROGRESSION_EVENTS.ROUND_SCORED, goal: 8, hint: "Score in 8 rounds" },
  dots: { event: PROGRESSION_EVENTS.COMBO_T2, goal: 8, hint: "Reach SAVAGE 8 times" },
  waves: { event: PROGRESSION_EVENTS.COMBO_T3, goal: 5, hint: "Reach CARNAGE 5 times" },
  bolt: { event: PROGRESSION_EVENTS.SUDDEN_DEATH_WIN, goal: 3, alternate: { event: PROGRESSION_EVENTS.ROUND_WIN, goal: 12 }, hint: "3 Sudden Death wins or 12 wins" },
  honeycomb: { event: PROGRESSION_EVENTS.KO_VOID, goal: 6, hint: "6 KOs" },
  diamond: { event: PROGRESSION_EVENTS.KO_VOID, goal: 30, hint: "30 KOs" },
  cubes: { event: PROGRESSION_EVENTS.KO_VOID, goal: 50, hint: "50 KOs" },
};

/**
 * Sunglasses unlock table. Silver Mirror is free.
 * @type {Record<string, { free?: boolean, event?: string, goal?: number, alternate?: {event: string, goal: number}, hint: string }>}
 */
export const SUNGLASSES_UNLOCKS = {
  silverMirror: { free: true, hint: "Default shades" },
  goldMirror: { event: PROGRESSION_EVENTS.KO_VOID, goal: 20, hint: "20 KOs" },
  blueMirror: { event: PROGRESSION_EVENTS.SPILL, goal: 25, hint: "Cause 25 spills" },
  redMirror: { event: PROGRESSION_EVENTS.SUDDEN_DEATH_WIN, goal: 1, alternate: { event: PROGRESSION_EVENTS.ROUND_WIN, goal: 4 }, hint: "1 Sudden Death win or 4 wins" },
  greenMirror: { event: PROGRESSION_EVENTS.UNTOUCHABLE, goal: 1, hint: "Win without spilling" },
  purpleMirror: { event: PROGRESSION_EVENTS.KO_AGGRESSOR, goal: 5, alternate: { event: PROGRESSION_EVENTS.KO_VOID, goal: 35 }, hint: "5 Aggressor KOs or 35 KOs" },
  obsidianMirror: { event: PROGRESSION_EVENTS.ROUND_COMPLETE, goal: 10, hint: "Finish 10 rounds" },
  hazardMirror: { event: PROGRESSION_EVENTS.ROUND_WIN, goal: 5, hint: "5 round wins" },
  sunsetMirror: { event: PROGRESSION_EVENTS.ROUND_COMPLETE, goal: 4, hint: "Finish 4 rounds" },
  lagoonMirror: { event: PROGRESSION_EVENTS.SPILL, goal: 8, hint: "Cause 8 spills" },
  roseMirror: { event: PROGRESSION_EVENTS.ROUND_WIN, goal: 2, hint: "Win 2 rounds" },
  pearlMirror: { event: PROGRESSION_EVENTS.ROUND_SCORED, goal: 5, hint: "Score in 5 rounds" },
};

/** Custom hue slider unlock. */
export const CUSTOM_COLOR_UNLOCK = {
  event: PROGRESSION_EVENTS.ROUND_COMPLETE,
  goal: 3,
  hint: "Finish 3 rounds",
};

// Independent lifetime counters. Claw Machine uses a single completed round.
const E = PROGRESSION_EVENTS;
export const BASKET_UNLOCKS = {
  "breakfast-of-champions": { title: "Most Important Win of the Day", hint: "Win a round", goals: [[E.ROUND_WIN, 1]] },
  "clean-up": { title: "Cleanup on Aisle Five", hint: "Cause 10 spills", goals: [[E.SPILL, 10]] },
  "rave-crew": { title: "Party Starter", hint: "Reach SAVAGE 3 times", goals: [[E.COMBO_T2, 3]] },
  "desert-loot": { title: "Dust Collector", hint: "Score 15 KOs", goals: [[E.KO_VOID, 15]] },
  "night-shift": { title: "Working Overtime", hint: "Finish 20 rounds", goals: [[E.ROUND_COMPLETE, 20]] },
  "claw-machine": { title: "Collect Them All", hint: "KO all 3 opponents in one round", goals: [[E.UNIQUE_VICTIMS, 3]] },
  "sweet-tooth": { title: "Sugar Rush", hint: "Score in 3 rounds", goals: [[E.ROUND_SCORED, 3]] },
  "rocket-fuel": { title: "Lift Off", hint: "Cause 16 spills", goals: [[E.SPILL, 16]] },
  "splash-pack": { title: "Spilled Milk", hint: "Cause 5 spills", goals: [[E.SPILL, 5]] },
  "triple-scoop": { title: "Take Me to Your Leader", hint: "Win 3 rounds", goals: [[E.ROUND_WIN, 3]] },
  jackpot: { title: "Lucky Sevens", hint: "7 wins, 7 KOs and 7 spills caused", goals: [[E.ROUND_WIN, 7], [E.KO_VOID, 7], [E.SPILL, 7]] },
};

/**
 * Level gates (menu solo/select). Invites can still load any level at runtime.
 * @type {Record<string, { free?: boolean, roundsOnLevel?: string, killsOnLevel?: string, goal?: number, label: string, hint: string }>}
 */
export const LEVEL_UNLOCKS = Object.fromEntries(
  ARENA_CATALOG.map((arena) => [
    arena.id,
    { ...arena.unlock, label: arena.displayName },
  ]),
);

export const FREE_PATTERN = DEFAULT_CART_PATTERN;
export const FREE_SUNGLASSES = DEFAULT_SUNGLASSES_STYLE;
/**
 * The arena every player has from a cold install — the fallback clampLevelIdToUnlocks
 * drops to when a saved selection is locked. Must stay in step with whichever catalog
 * entry carries `unlock.free` (UNLOCK-ORDER-1 moved that from Cart Rave to Sundial).
 */
export const FREE_LEVEL = "zanzibar";
