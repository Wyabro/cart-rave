/**
 * unlockStore.js — Lifetime unlock progress + grants for cosmetics and levels.
 *
 * ## Dev unlock override
 * @see unlockConfig.js header — `isDevUnlockAll()` below. In `import.meta.env.DEV`,
 * all gates open unless localStorage `cartRaveDevUnlocks` === `"off"`.
 *
 * SEC-UNLOCK-1: `?devUnlocks=all` only applies in DEV builds — it used to be a
 * shareable production link that unlocked everything. `?devUnlocks=off` still works
 * in every build (prod FTUE playtests need it). See `resolveDevUnlockParam`.
 */
import { BASKET_COLLECTIONS, DEFAULT_BASKET_ID } from "../../shared/baskets.js";
import { CART_PATTERNS } from "../carts/cartPatternConfig.js";
import { PROGRESSION_EVENTS } from "../progression/eventIds.js";
import { createStore } from "zustand/vanilla";
import { STORAGE_KEYS, storageGetJson, storageSetJson, storageGet, storageSet } from "../utils/storage.js";
import {
  BASKET_UNLOCKS,
  PATTERN_UNLOCKS,
  SUNGLASSES_UNLOCKS,
  LEVEL_UNLOCKS,
  FREE_PATTERN,
  FREE_SUNGLASSES,
  FREE_LEVEL,
  DEV_UNLOCKS_STORAGE_KEY,
  OLD_CUBES_GOAL,
  SHOP,
  rarityOf,
  resolveDevUnlockParam,
} from "../unlockConfig.js";
import { getBalance, hasBought, keepsOldCubes, openWallet } from "./wallet.js";

// * URL one-shot: ?devUnlocks=off works in any build; ?devUnlocks=all is DEV-only
// * (SEC-UNLOCK-1 — see resolveDevUnlockParam). A null result leaves storage untouched.
if (typeof window !== "undefined") {
  try {
    const next = resolveDevUnlockParam(window.location.search || "", Boolean(import.meta.env.DEV));
    if (next) storageSet(DEV_UNLOCKS_STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
}

/**
 * Whether progression gates should be ignored (everything unlocked).
 *
 * | Build | localStorage `cartRaveDevUnlocks` | Result |
 * |-------|-----------------------------------|--------|
 * | DEV   | absent / `"all"`                  | unlock all |
 * | DEV   | `"off"`                           | real gates |
 * | PROD  | absent                            | real gates |
 * | PROD  | `"all"`                           | unlock all |
 *
 * How the key gets set, per build:
 *
 * | Route                     | DEV | PROD |
 * |---------------------------|-----|------|
 * | `?devUnlocks=off`         | yes | yes  |
 * | `?devUnlocks=all`         | yes | **no — SEC-UNLOCK-1** |
 * | localStorage by hand      | yes | yes  |
 * | `CartClashDevUnlocks.*()` | yes | yes  |
 *
 * So a PROD `"all"` is genuinely manual now: no URL can produce it.
 *
 * @returns {boolean}
 */
export function isDevUnlockAll() {
  const flag = storageGet(DEV_UNLOCKS_STORAGE_KEY, null);
  if (flag === "all") return true;
  if (flag === "off") return false;
  return Boolean(import.meta.env.DEV);
}

if (typeof window !== "undefined") {
  // * Agent-facing console API — do not remove without updating .cursorrules / unlockConfig docs.
  window.CartClashDevUnlocks = {
    /** @returns {boolean} */
    isActive: () => isDevUnlockAll(),
    /** Unlock everything (persists). */
    enableAll: () => {
      storageSet(DEV_UNLOCKS_STORAGE_KEY, "all");
      console.info("[CartClashDevUnlocks] all cosmetics/levels unlocked — hard refresh if UI already open");
    },
    /** Use real progression gates even in Vite dev. */
    enableGates: () => {
      storageSet(DEV_UNLOCKS_STORAGE_KEY, "off");
      console.info("[CartClashDevUnlocks] real unlock gates ON — hard refresh if UI already open");
    },
    /** Clear override (dev → unlock all; prod → real gates). */
    clear: () => {
      try {
        localStorage.removeItem(DEV_UNLOCKS_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      console.info("[CartClashDevUnlocks] override cleared — hard refresh if UI already open");
    },
    help: () => {
      console.info(
        "[CartClashDevUnlocks] DEV defaults to unlock-all.\n" +
          "  CartClashDevUnlocks.enableGates()  // test real locks in dev\n" +
          "  CartClashDevUnlocks.enableAll()    // force unlock\n" +
          "  CartClashDevUnlocks.clear()        // reset override\n" +
          "  ?devUnlocks=off                    // URL one-shot, any build\n" +
          "  ?devUnlocks=all                    // URL one-shot, DEV builds only",
      );
    },
  };
}

/**
 * @typedef {{
 *   events: Record<string, number>,
 *   killsByLevel: Record<string, number>,
 *   roundsByLevel: Record<string, number>,
 *   patterns: Record<string, boolean>,
 *   sunglasses: Record<string, boolean>,
 *   baskets: Record<string, boolean>,
 *   legacyDiamond: boolean,
 *   customColor: boolean,
 *   levels: Record<string, boolean>,
 * }} UnlockState
 */

/** @returns {UnlockState} */
function emptyState() {
  return {
    events: {},
    killsByLevel: {
      classicRecord: 0,
      backrooms: 0,
      zanzibar: 0,
      rooftop: 0,
      slickrockDivide: 0,
      lastCheckout: 0,
    },
    roundsByLevel: {
      classicRecord: 0,
      backrooms: 0,
      zanzibar: 0,
      rooftop: 0,
      slickrockDivide: 0,
      lastCheckout: 0,
    },
    patterns: { [FREE_PATTERN]: true },
    sunglasses: { [FREE_SUNGLASSES]: true },
    baskets: { [DEFAULT_BASKET_ID]: true },
    legacyDiamond: false,
    customColor: false,
    levels: { [FREE_LEVEL]: true, testArena: true },
  };
}

function isPlainObject(v) {
  return Boolean(v && typeof v === "object" && !Array.isArray(v));
}

function safeCount(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
}

/**
 * @param {Record<string, number>} base
 * @param {unknown} raw
 * @returns {Record<string, number>}
 */
function mergeCounterMap(base, raw) {
  const out = { ...base };
  if (!isPlainObject(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

/**
 * @param {Record<string, boolean>} base
 * @param {unknown} raw
 * @returns {Record<string, boolean>}
 */
function mergeBoolMap(base, raw) {
  const out = { ...base };
  if (!isPlainObject(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

/**
 * Merge a persisted blob onto a fresh state, forcing the always-owned entitlements.
 *
 * Exported for tests only (the save-migration semantics below are worth two assertions
 * and are otherwise reachable only through module-level storage).
 * @param {unknown} raw
 * @returns {UnlockState}
 */
export function normalizeState(raw) {
  const base = emptyState();
  if (!isPlainObject(raw)) return base;
  const o = /** @type {Record<string, unknown>} */ (raw);
  base.events = mergeCounterMap(base.events, o.events);
  base.killsByLevel = mergeCounterMap(base.killsByLevel, o.killsByLevel);
  base.roundsByLevel = mergeCounterMap(base.roundsByLevel, o.roundsByLevel);
  base.patterns = mergeBoolMap(base.patterns, o.patterns);
  base.sunglasses = mergeBoolMap(base.sunglasses, o.sunglasses);
  if (o.baskets && typeof o.baskets === "object") {
    for (const { id } of BASKET_COLLECTIONS) if (o.baskets[id] === true) base.baskets[id] = true;
    base.legacyDiamond = o.legacyDiamond === true;
  } else {
    // Only grant the eight collections available before basket gates.
    for (const id of ["groceries", "rave-crew", "breakfast-of-champions", "desert-loot",
      "night-shift", "clean-up", "claw-machine", "jackpot"]) base.baskets[id] = true;
    base.legacyDiamond = base.events.ko_npc > 0;
  }
  if (typeof o.customColor === "boolean") base.customColor = o.customColor;
  base.levels = mergeBoolMap(base.levels, o.levels);
  base.patterns[FREE_PATTERN] = true;
  base.sunglasses[FREE_SUNGLASSES] = true;
  // * Force ONLY the current free level. UNLOCK-ORDER-1 made Cart Rave the last arena
  // * earned, so forcing it here would hand it to anyone whose save has ever been
  // * written — including a brand-new player who takes one KO on Sundial and reloads.
  // * Saves from before the flip are grandfathered by the spread above, which carries
  // * their existing `classicRecord: true` through untouched: nobody loses an arena
  // * they had, and nobody gains one they did not.
  base.levels[FREE_LEVEL] = true;
  base.levels.testArena = true;
  return base;
}

function loadPersisted() {
  // This runs before customization.js writes its first default. From then on
  // the explicit baskets field distinguishes new profiles, even after reloads.
  const saved = storageGetJson(STORAGE_KEYS.unlocks, null);
  const oldCart = !saved && storageGetJson(STORAGE_KEYS.customization, null);
  return normalizeState(saved ?? (oldCart && typeof oldCart === "object" ? {} : null));
}

/**
 * @param {UnlockState} state
 */
function persist(state) {
  storageSetJson(STORAGE_KEYS.unlocks, {
    events: state.events,
    killsByLevel: state.killsByLevel,
    roundsByLevel: state.roundsByLevel,
    patterns: state.patterns,
    sunglasses: state.sunglasses,
    baskets: state.baskets,
    legacyDiamond: state.legacyDiamond,
    customColor: state.customColor,
    levels: state.levels,
  });
}

/** @type {Array<(msg: string) => void>} */
const unlockListeners = [];

/**
 * @param {(msg: string) => void} fn
 * @returns {() => void}
 */
export function onUnlockGranted(fn) {
  unlockListeners.push(fn);
  return () => {
    const i = unlockListeners.indexOf(fn);
    if (i >= 0) unlockListeners.splice(i, 1);
  };
}

/**
 * @param {string} msg
 */
function notifyUnlock(msg) {
  for (const fn of unlockListeners) {
    try {
      fn(msg);
    } catch {
      /* ignore */
    }
  }
}

/**
 * "goldMirror" → "Gold Mirror" — grant messages are player-facing (HUD + menu toasts).
 * @param {string} id
 * @returns {string}
 */
function humanizeUnlockId(id) {
  return id
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

function routes(def, id) {
  const main = id === "cubes" && keepsOldCubes() ? { event: def.event, goal: OLD_CUBES_GOAL } : def;
  return def.alternate ? [main, def.alternate] : [main];
}

const qualifies = (def, id, state) => routes(def, id)
  .some(({ event, goal }) => event && safeCount(state.events[event]) >= goal);

/**
 * Recompute permanent grants from lifetime counters (idempotent).
 * @param {UnlockState} state
 * @returns {{ state: UnlockState, granted: string[] }}
 */
function evaluateGrants(state) {
  const granted = [];
  const next = {
    ...state,
    baskets: { ...state.baskets },
    patterns: { ...state.patterns },
    sunglasses: { ...state.sunglasses },
    levels: { ...state.levels },
    events: { ...state.events },
    killsByLevel: { ...state.killsByLevel },
    roundsByLevel: { ...state.roundsByLevel },
  };

  for (const [id, def] of Object.entries(PATTERN_UNLOCKS)) {
    if (def.free || def.price || next.patterns[id]) continue;
    if (qualifies(def, id, next)) {
      next.patterns[id] = true;
      granted.push(`${CART_PATTERNS[id].label} pattern unlocked!`);
    }
  }

  for (const [id, def] of Object.entries(SUNGLASSES_UNLOCKS)) {
    if (def.free || def.price || next.sunglasses[id]) continue;
    if (qualifies(def, id, next)) {
      next.sunglasses[id] = true;
      granted.push(`${humanizeUnlockId(id)} shades unlocked!`);
    }
  }

  for (const { id, label } of BASKET_COLLECTIONS) {
    const def = BASKET_UNLOCKS[id];
    if (!def?.goals || next.baskets[id]) continue;
    if (def.goals.every(([event, goal]) => (next.events[event] || 0) >= goal)) {
      next.baskets[id] = true;
      granted.push(`${label} basket unlocked!`);
    }
  }

  for (const [levelId, def] of Object.entries(LEVEL_UNLOCKS)) {
    if (def.free || next.levels[levelId]) continue;
    if (def.roundsOnLevel) {
      const n = safeCount(next.roundsByLevel[def.roundsOnLevel]);
      if (n >= (def.goal || 0)) {
        next.levels[levelId] = true;
        granted.push(`${def.label} unlocked!`);
      }
    } else if (def.killsOnLevel) {
      const n = safeCount(next.killsByLevel[def.killsOnLevel]);
      if (n >= (def.goal || 0)) {
        next.levels[levelId] = true;
        granted.push(`${def.label} unlocked!`);
      }
    }
  }

  return { state: next, granted };
}

export const unlockStore = createStore((set, get) => ({
  ...loadPersisted(),

  /**
   * @param {string} event
   * @param {number} [amount]
   */
  recordEvent: (event, amount = 1) => {
    if (!event || !Number.isFinite(amount) || amount <= 0) return;
    const prev = get();
    const events = {
      ...prev.events,
      [event]: event === PROGRESSION_EVENTS.UNIQUE_VICTIMS
        ? Math.max(safeCount(prev.events[event]), amount) : safeCount(prev.events[event]) + amount,
    };
    const { state: next, granted } = evaluateGrants({ ...prev, events });
    set(next);
    persist(next);
    for (const msg of granted) notifyUnlock(msg);
  },

  /**
   * @param {string} levelId
   * @param {number} [amount]
   */
  recordKillOnLevel: (levelId, amount = 1) => {
    if (!levelId || !Number.isFinite(amount) || amount <= 0) return;
    const prev = get();
    const killsByLevel = {
      ...prev.killsByLevel,
      [levelId]: safeCount(prev.killsByLevel[levelId]) + amount,
    };
    const { state: next, granted } = evaluateGrants({ ...prev, killsByLevel });
    set(next);
    persist(next);
    for (const msg of granted) notifyUnlock(msg);
  },

  /**
   * @param {string} levelId
   * @param {number} [amount]
   */
  recordRoundOnLevel: (levelId, amount = 1) => {
    if (!levelId || !Number.isFinite(amount) || amount <= 0) return;
    const prev = get();
    const roundsByLevel = {
      ...prev.roundsByLevel,
      [levelId]: safeCount(prev.roundsByLevel[levelId]) + amount,
    };
    const { state: next, granted } = evaluateGrants({ ...prev, roundsByLevel });
    set(next);
    persist(next);
    for (const msg of granted) notifyUnlock(msg);
  },

  /** Re-run grants after load (handles raised/lowered goals). */
  reevaluate: () => {
    const { state: next, granted } = evaluateGrants(get());
    set(next);
    persist(next);
    for (const msg of granted) notifyUnlock(msg);
  },
}));

/** Earned under the old goals, or bought since. @param {UnlockState} state @param {string} key */
function owns(state, key) {
  if (hasBought(key)) return true;
  const [kind, id] = key.split(":");
  if (kind === "paint") return state.customColor;
  return !!{ pattern: state.patterns, shades: state.sunglasses, basket: state.baskets }[kind]?.[id];
}

/**
 * What a profile's progress toward the retired goals is worth. 15 of 30 KOs for
 * Diamond pays half its price. Items already owned pay nothing.
 * @param {UnlockState} state
 */
function progressValue(state) {
  let points = 0;
  for (const [key, { price, was = [] }] of Object.entries(SHOP)) {
    if (owns(state, key)) continue;
    /** @type {Array<[string, number]>} */
    const goals = key === "pattern:diamond" && state.legacyDiamond ? [...was, [PROGRESSION_EVENTS.KO_NPC, 15]] : was;
    points += price * Math.max(0, ...goals.map(([event, goal]) => Math.min(1, safeCount(state.events[event]) / goal)));
  }
  return Math.round(points);
}

/** Points this visit's one-time conversion added, for a single menu notice. */
export const convertedPoints = openWallet(
  progressValue(unlockStore.getState()),
  safeCount(unlockStore.getState().events[PROGRESSION_EVENTS.KO_VOID]) > 0,
);

// Ensure free unlocks + catch-up grants on boot.
unlockStore.getState().reevaluate();

// ─── Query helpers ───────────────────────────────────────────────────────────

/**
 * @param {string} patternId
 * @returns {boolean}
 */
export function isPatternUnlocked(patternId) {
  if (isDevUnlockAll()) return true;
  const def = PATTERN_UNLOCKS[patternId];
  if (!def || def.free) return true;
  return owns(unlockStore.getState(), "pattern:" + patternId);
}

/**
 * @param {string} styleId
 * @returns {boolean}
 */
export function isSunglassesUnlocked(styleId) {
  if (isDevUnlockAll()) return true;
  const def = SUNGLASSES_UNLOCKS[styleId];
  if (!def || def.free) return true;
  return owns(unlockStore.getState(), "shades:" + styleId);
}

/** @returns {boolean} */
function isCustomColorUnlocked() {
  if (isDevUnlockAll()) return true;
  return owns(unlockStore.getState(), "paint:custom");
}

/**
 * @param {string} levelId
 * @returns {boolean}
 */
export function isLevelUnlocked(levelId) {
  if (isDevUnlockAll()) return true;
  const def = LEVEL_UNLOCKS[levelId];
  if (!def || def.free) return true;
  return Boolean(unlockStore.getState().levels[levelId]);
}

/** A price tag. The meter fills with the balance. */
function saleStatus(key, unlocked) {
  const { price, hint } = SHOP[key];
  return { unlocked, price, key, goal: price, progress: Math.min(price, getBalance()), hint, rarity: rarityOf(SHOP[key]) };
}

/** @returns {{unlocked: boolean, progress: number, goal: number, hint: string, rarity: string, title?: string, counts?: number[], price?: number, key?: string}} */
export function getBasketUnlockStatus(id) {
  const state = unlockStore.getState();
  const def = BASKET_UNLOCKS[id];
  if (def?.price) return saleStatus("basket:" + id, isDevUnlockAll() || owns(state, "basket:" + id));
  const counts = def?.goals.map(([event, goal]) => Math.min(goal, state.events[event] || 0)) ?? [];
  return {
    unlocked: isDevUnlockAll() || !!state.baskets[id],
    title: def?.title ?? "Starter basket", hint: def?.hint ?? "Ready for work",
    counts, goal: def?.goals[0][1] ?? 1, progress: counts[0] ?? 1, rarity: rarityOf(def),
  };
}

/** @returns {{unlocked: boolean, progress: number, goal: number, hint: string, rarity: string, price?: number, key?: string, event?: string, routes?: Array<{progress: number, goal: number}>}} */
function cosmeticStatus(def, id, unlocked, key) {
  if (def?.price) return saleStatus(key, unlocked);
  if (!def || def.free || isDevUnlockAll()) {
    return { unlocked, progress: 1, goal: 1, hint: def?.hint ?? "", rarity: rarityOf(def), routes: [] };
  }
  const state = unlockStore.getState();
  const choices = routes(def, id).map(({ event, goal }) => ({
    progress: Math.min(goal, state.events[event] || 0), goal, event,
  }));
  const hint = id === "cubes" ? `${choices[0].goal} KOs` : def.hint;
  return { unlocked, ...choices[0], hint, rarity: rarityOf(def), routes: choices };
}

export function getPatternUnlockStatus(patternId) {
  return cosmeticStatus(PATTERN_UNLOCKS[patternId], patternId, isPatternUnlocked(patternId), "pattern:" + patternId);
}

export function getSunglassesUnlockStatus(styleId) {
  return cosmeticStatus(SUNGLASSES_UNLOCKS[styleId], styleId, isSunglassesUnlocked(styleId), "shades:" + styleId);
}

export function getCustomColorUnlockStatus() {
  return saleStatus("paint:custom", isCustomColorUnlocked());
}

/**
 * @param {string} levelId
 * @returns {{ unlocked: boolean, progress: number, goal: number, hint: string }}
 */
export function getLevelUnlockStatus(levelId) {
  const def = LEVEL_UNLOCKS[levelId];
  if (isDevUnlockAll() || !def || def.free) {
    return {
      unlocked: true,
      progress: 1,
      goal: 1,
      hint: isDevUnlockAll() ? "Dev unlock all" : (def?.hint || ""),
    };
  }
  const state = unlockStore.getState();
  const progress = def.roundsOnLevel
    ? (state.roundsByLevel[def.roundsOnLevel] || 0)
    : (state.killsByLevel[def.killsOnLevel || ""] || 0);
  const goal = def.goal || 1;
  return {
    unlocked: isLevelUnlocked(levelId),
    progress: Math.min(progress, goal),
    goal,
    hint: def.hint,
  };
}

/**
 * Clamp a loaded customization payload to unlocked options.
 * @param {{ colorMode?: string, color?: string, basketId?: string, pattern?: string, sunglassesStyle?: string }} c
 * @returns {{ colorMode?: string, color?: string, basketId?: string, pattern?: string, sunglassesStyle?: string }}
 */
export function clampCustomizationToUnlocks(c) {
  const out = { ...c };
  if (out.basketId && !getBasketUnlockStatus(out.basketId).unlocked) out.basketId = DEFAULT_BASKET_ID;
  if ((out.colorMode === "custom" || out.color === "custom") && !isCustomColorUnlocked()) {
    delete out.color;
    out.colorMode = "preset";
  }
  if (out.pattern && !isPatternUnlocked(out.pattern)) {
    out.pattern = FREE_PATTERN;
  }
  if (out.sunglassesStyle && !isSunglassesUnlocked(out.sunglassesStyle)) {
    out.sunglassesStyle = FREE_SUNGLASSES;
  }
  return out;
}

/**
 * @param {string | null | undefined} levelId
 * @returns {string}
 */
export function clampLevelIdToUnlocks(levelId) {
  if (levelId && isLevelUnlocked(levelId)) return levelId;
  return FREE_LEVEL;
}

export const UnlockTracker = {
  recordEvent: (event, amount = 1) => unlockStore.getState().recordEvent(event, amount),
  recordKillOnLevel: (levelId, amount = 1) =>
    unlockStore.getState().recordKillOnLevel(levelId, amount),
  recordRoundOnLevel: (levelId, amount = 1) =>
    unlockStore.getState().recordRoundOnLevel(levelId, amount),
};
