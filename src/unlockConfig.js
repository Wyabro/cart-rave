/**
 * unlockConfig.js — Shop prices and permanent unlock goals for cosmetics + levels.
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

const E = PROGRESSION_EVENTS;

/**
 * An item is free, a feat, or for sale.
 * - Feat: `event` and `goal`, with an optional second route in `alternate`.
 * - For sale: `price` in Store Credit. `was` lists the retired goals. A profile
 *   from before the shop turns its progress toward them into points once.
 * @typedef {{ free?: boolean, price?: number, title?: string, was?: Array<[string, number]>, event?: string, goal?: number, alternate?: {event: string, goal: number}, hint: string }} CosmeticUnlock
 */

/** Rarity sets the price. Judge it by how special the item looks on the cart. */
const COMMON = 200, RARE = 500, EPIC = 1000;
const RARITIES = ["", "Common", "Rare", "Epic", "Legendary"];

/** Shelf position: free items, then each price, then the feats no points can buy. */
export const rarityRank = (/** @type {{ free?: boolean, price?: number } | undefined} */ def) =>
  !def || def.free ? 0 : def.price ? [COMMON, RARE, EPIC].indexOf(def.price) + 1 : 4;

/** @returns {string} Empty for free items. */
export const rarityOf = (/** @type {{ free?: boolean, price?: number } | undefined} */ def) => RARITIES[rarityRank(def)];

/** @param {number} price @param {...[string, number]} was @returns {CosmeticUnlock} */
const sale = (price, ...was) => ({ price, was, hint: `${price.toLocaleString("en-US")} Store Credit` });

/** Cubes needs 150 KOs. A profile with KOs from before the shop keeps this goal. */
export const OLD_CUBES_GOAL = 50;

/** @type {Record<string, CosmeticUnlock>} */
export const PATTERN_UNLOCKS = {
  classic: { free: true, hint: "Default look" },
  stripes: { free: true, hint: "Default pattern" },
  checker: { free: true, hint: "Default pattern" },
  dots: sale(COMMON, [E.COMBO_T2, 8]),
  waves: sale(COMMON, [E.COMBO_T3, 5]),
  honeycomb: sale(RARE, [E.KO_VOID, 6]),
  diamond: sale(RARE, [E.KO_VOID, 30]),
  chevron: sale(EPIC, [E.ROUND_COMPLETE, 2]),
  starburst: sale(EPIC, [E.SPILL, 12]),
  barcode: sale(EPIC, [E.ROUND_SCORED, 8]),
  bolt: { event: E.SUDDEN_DEATH_WIN, goal: 3, alternate: { event: E.ROUND_WIN, goal: 12 }, hint: "3 Sudden Death wins or 12 wins" },
  cubes: { event: E.KO_VOID, goal: 150, hint: "150 KOs" },
};

/** @type {Record<string, CosmeticUnlock>} */
export const SUNGLASSES_UNLOCKS = {
  silverMirror: { free: true, hint: "Default shades" },
  blueMirror: sale(COMMON, [E.SPILL, 25]),
  redMirror: sale(COMMON, [E.SUDDEN_DEATH_WIN, 1], [E.ROUND_WIN, 4]),
  purpleMirror: sale(COMMON, [E.KO_AGGRESSOR, 5], [E.KO_VOID, 35]),
  roseMirror: sale(COMMON, [E.ROUND_WIN, 2]),
  obsidianMirror: sale(RARE, [E.ROUND_COMPLETE, 10]),
  hazardMirror: sale(RARE, [E.ROUND_WIN, 5]),
  sunsetMirror: sale(RARE, [E.ROUND_COMPLETE, 4]),
  lagoonMirror: sale(RARE, [E.SPILL, 8]),
  goldMirror: sale(EPIC, [E.KO_VOID, 20]),
  pearlMirror: sale(EPIC, [E.ROUND_SCORED, 5]),
  greenMirror: { event: E.UNTOUCHABLE, goal: 1, hint: "Win without spilling" },
};

/** Custom hue slider. */
const CUSTOM_COLOR_UNLOCK = sale(COMMON, [E.ROUND_COMPLETE, 3]);

/**
 * Feats count independent lifetime totals. Claw Machine uses a single completed round.
 * @type {Record<string, { title?: string, hint: string, price?: number, was?: Array<[string, number]>, goals?: Array<[string, number]> }>}
 */
export const BASKET_UNLOCKS = {
  "breakfast-of-champions": sale(COMMON, [E.ROUND_WIN, 1]),
  "night-shift": sale(COMMON, [E.ROUND_COMPLETE, 20]),
  "clean-up": sale(COMMON, [E.SPILL, 10]),
  "desert-loot": sale(RARE, [E.KO_VOID, 15]),
  "sweet-tooth": sale(RARE, [E.ROUND_SCORED, 3]),
  "splash-pack": sale(RARE, [E.SPILL, 5]),
  "rocket-fuel": sale(EPIC, [E.SPILL, 16]),
  "rave-crew": sale(EPIC, [E.COMBO_T2, 3]),
  "triple-scoop": sale(EPIC, [E.ROUND_WIN, 3]),
  "claw-machine": { title: "Collect Them All", hint: "KO all 3 opponents in one round", goals: [[E.UNIQUE_VICTIMS, 3]] },
  jackpot: { title: "Lucky Sevens", hint: "7 wins, 7 KOs and 7 spills caused", goals: [[E.ROUND_WIN, 7], [E.KO_VOID, 7], [E.SPILL, 7]] },
};

/** Everything for sale, by the key a purchase is saved under. Never rename a key. */
export const SHOP = /** @type {Record<string, { price: number, was: Array<[string, number]>, hint: string }>} */ (Object.fromEntries(/** @type {Array<[string, any]>} */ ([
  ...Object.entries(PATTERN_UNLOCKS).map(([id, def]) => ["pattern:" + id, def]),
  ...Object.entries(SUNGLASSES_UNLOCKS).map(([id, def]) => ["shades:" + id, def]),
  ...Object.entries(BASKET_UNLOCKS).map(([id, def]) => ["basket:" + id, def]),
  ["paint:custom", CUSTOM_COLOR_UNLOCK],
]).filter(([, def]) => def.price)));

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
