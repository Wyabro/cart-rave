/**
 * customization.js — Player cart look preferences (localStorage).
 * Preset palette IDs match CART_COLORS / PALETTE in config.js.
 *
 * Customization flow (color + pattern + sunglasses → in-game cart):
 * 1. Menu (`cart-rave-menu.js`) calls `savePlayerCustomization()` on Equip — single write path.
 * 2. `loadPlayerCustomization()` reads `cartRaveCustomization` and seeds defaults on first visit.
 * 3. `resolveCartNeonHex(slot, ctx)` picks the neon frame hex: local human → saved customization;
 *    remote humans → server-synced `slot.lookHex`; NPCs → server slot color via CART_COLORS.
 * 4. `resolveCartPatternForSlot(slot, ctx)` picks the wireframe pattern id: local human → saved;
 *    remote humans → server-synced `slot.patternId`; NPCs → name-seeded pool pick.
 * 4b. `resolveCartThemeForSlot(slot, ctx)` always returns "rave" — the sole permanent base theme.
 * 4c. `resolveCartSunglassesStyleForSlot(slot, ctx)` picks the sunglasses style id: local human →
 *     saved; remote humans → server-synced `slot.sunglassesStyle`; NPCs → name-seeded pick.
 * 5. `main.js` passes `displayColorHexForSlot` into cart spawn/recolor, calls `applyCartFrameGlow()`
 *    for neon color, then `applyCartPattern()` for the wireframe pattern overlay layer. Color and pattern are independent.
 * 6. `resolveServerColorPick()` maps custom hues to the nearest preset for PartyKit slot assignment only.
 * 7. Clients send `lookHex` + `patternId` + `sunglassesStyle` with `color_pick` / `cart_look`; the
 *    server stores them on the human slot and rebroadcasts via `slots` so every client renders the
 *    same cosmetics. Sunglasses style is baked into cloned GLTF materials at cart-build time
 *    (NET-LOOK-ACC-1), so a remote peer's style change lands on that cart's next KO respawn or
 *    rebuild, not instantly — pattern and color apply live.
 *
 * Theme selection was removed: "rave" is the only theme. Any legacy `theme` field in localStorage
 * is silently ignored on load (never re-written), so old payloads migrate cleanly.
 */

import { CART_COLORS, PALETTE } from "../config.js";
import { DEFAULT_BASKET_ID, normalizeBasketId } from "../../shared/baskets.js";
import { DEFAULT_CART_PATTERN, normalizePatternId } from "./cartPatternConfig.js";
import {
  DEFAULT_CART_THEME,
  DEFAULT_SUNGLASSES_STYLE,
  SUNGLASSES_STYLES,
} from "./cartThemeConfig.js";

import { STORAGE_KEYS, storageGetJson, storageSetJson } from "../utils/storage.js";
import { EMPLOYEE_IDS, normalizeUniform } from "../../shared/uniform.js";
import { STAFF, canWear, staffCard } from "../progression/staff.js";
import { clampCustomizationToUnlocks, isDevUnlockAll } from "../stores/unlockStore.js";

/** Re-exported for existing importers — the key itself lives in utils/storage.js. */
export const CUSTOMIZE_STORAGE_KEY = STORAGE_KEYS.customization;
export const CUSTOM_COLOR_ID = "custom";

/** Fixed neon HSL — full saturation, mid lightness for intense spectral neons. */
const CUSTOM_NEON_SAT = 100;
const CUSTOM_NEON_LIGHT = 50;
/**
 * Brand-family crimson for the custom-hue red end (CART-HUE-RED-1).
 * Spectral 0xff0000 through the 0.72 body tint + ACES OutputPass drops blue
 * and reads brick / dark-orange on all three arenas. Not a lighting add.
 */
const CUSTOM_NEON_RED_HEX = 0xff2233;
/** Degrees from 0°/360° that map to CUSTOM_NEON_RED_HEX (HSL 100/50 is orange by ~15°). */
const CUSTOM_RED_SNAP_DEG = 14;
const DEFAULT_PRESET_COLOR = PALETTE[0];

/** @type {PlayerCustomization | null} In-memory cache — invalidated on save and cross-tab storage events. */
let cachedCustomization = null;

/**
 * Clears the in-memory customization cache so the next load reads localStorage.
 */
export function invalidateCustomizationCache() {
  cachedCustomization = null;
}

export const DEFAULT_CUSTOM_HUE = 280;

/**
 * Default cart look when nothing is stored yet (preset pink, silver mirror sunglasses).
 * @returns {PlayerCustomization}
 */
function getDefaultCustomization() {
  return normalizeCustomization({
    colorMode: "preset",
    color: DEFAULT_PRESET_COLOR,
    customHue: DEFAULT_CUSTOM_HUE,
    pattern: DEFAULT_CART_PATTERN,
    sunglassesStyle: DEFAULT_SUNGLASSES_STYLE,
    basketId: DEFAULT_BASKET_ID,
  });
}

/**
 * @typedef {"preset" | "custom"} ColorMode
 * @typedef {import("./cartPatternConfig.js").CartPatternId} CartPatternId
 * @typedef {import("./cartThemeConfig.js").CartThemeId} CartThemeId
 * @typedef {import("./cartThemeConfig.js").SunglassesStyleId} SunglassesStyleId
 * @typedef {import("../../shared/baskets.js").BasketId} BasketId
 * @typedef {{ colorMode: ColorMode, color: string, customHue: number, pattern: CartPatternId, sunglassesStyle: SunglassesStyleId, basketId: BasketId, uniform:string, hex: number, cssHex: string }} PlayerCustomization
 */

/**
 * * Normalizes an arbitrary value to a valid sunglasses style id from {@link SUNGLASSES_STYLES},
 * * falling back to {@link DEFAULT_SUNGLASSES_STYLE}. Unknown / missing values silently
 * * default to silver mirror.
 *
 * @param {unknown} value
 * @returns {SunglassesStyleId}
 */
function normalizeSunglassesStyleId(value) {
  if (typeof value === "string"
    && SUNGLASSES_STYLES.some((s) => s.id === value)) {
    return /** @type {SunglassesStyleId} */ (value);
  }
  return DEFAULT_SUNGLASSES_STYLE;
}

/**
 * @param {number} hue hue in degrees
 * @returns {number} normalized hue in degrees
 */
export function normalizeHue(hue) {
  const h = Number(hue);
  if (!Number.isFinite(h)) return DEFAULT_CUSTOM_HUE;
  return ((Math.round(h) % 360) + 360) % 360;
}

/**
 * @param {number} h 0–360
 * @param {number} s 0–100
 * @param {number} l 0–100
 * @returns {number} 24-bit RGB hex
 */
function hslToHex(h, s, l) {
  const hue = normalizeHue(h);
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) { r = c; g = x; b = 0; }
  else if (hue < 120) { r = x; g = c; b = 0; }
  else if (hue < 180) { r = 0; g = c; b = x; }
  else if (hue < 240) { r = 0; g = x; b = c; }
  else if (hue < 300) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }
  const ri = Math.round((r + m) * 255);
  const gi = Math.round((g + m) * 255);
  const bi = Math.round((b + m) * 255);
  return (ri << 16) | (gi << 8) | bi;
}

/**
 * @param {number} hue 0–360
 * @param {number} center 0–360
 * @returns {number} shortest angular distance in degrees
 */
function hueAngularDistance(hue, center) {
  return Math.min(Math.abs(hue - center), 360 - Math.abs(hue - center));
}

/**
 * Converts a custom hue to vivid in-game neon hex (HSL 100%, 50%).
 * Snaps warm hues near 0° to CUSTOM_NEON_RED_HEX (no red roster preset — only neonOrange).
 * Snaps to exact CART_COLORS when on a preset angle. Bloom is balanced separately
 * via emissiveRefHexForNeonHex() in utils.js (nearest-preset intensity reference).
 *
 * @param {number} hue
 * @returns {number}
 */
function hueToNeonHex(hue) {
  const h = normalizeHue(hue);

  if (hueAngularDistance(h, 0) <= CUSTOM_RED_SNAP_DEG) {
    return CUSTOM_NEON_RED_HEX;
  }

  for (const p of PRESET_HUES) {
    if (hueAngularDistance(h, p.hue) < 0.5) return CART_COLORS[p.id].hex;
  }

  return hslToHex(h, CUSTOM_NEON_SAT, CUSTOM_NEON_LIGHT);
}

/**
 * @param {number} hue
 * @returns {string}
 */
export function hueToNeonCss(hue) {
  const hex = hueToNeonHex(hue);
  return `#${hex.toString(16).padStart(6, "0")}`;
}

/**
 * @param {number} hex 24-bit RGB
 * @returns {number} hue 0–360
 */
function hexToHue(hex) {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-6) return 0;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return h;
}

/** Preset palette hues — computed once; CART_COLORS hex values are immutable at runtime. */
const PRESET_HUES = PALETTE.map((id) => ({
  id,
  hue: hexToHue(CART_COLORS[id].hex),
}));

/**
 * @param {number} hue
 * @returns {string}
 */
function nearestPresetForHue(hue) {
  const target = normalizeHue(hue);
  let best = PALETTE[0];
  let bestDist = Infinity;
  for (const p of PRESET_HUES) {
    const dist = hueAngularDistance(target, p.hue);
    if (dist < bestDist) {
      bestDist = dist;
      best = p.id;
    }
  }
  return best;
}

/**
 * @param {unknown} raw
 * @returns {PlayerCustomization}
 */
export function normalizeCustomization(raw) {
  const fallbackPreset = PALETTE[0];
  let colorMode = "preset";
  let color = fallbackPreset;
  let customHue = DEFAULT_CUSTOM_HUE;
  let pattern = DEFAULT_CART_PATTERN;
  let sunglassesStyle = DEFAULT_SUNGLASSES_STYLE;
  let basketId = DEFAULT_BASKET_ID;

  if (raw && typeof raw === "object") {
    const obj = /** @type {Record<string, unknown>} */ (raw);
    if (typeof obj.pattern === "string") {
      pattern = normalizePatternId(obj.pattern);
    }
    // * Legacy `theme` field is intentionally ignored — "rave" is the sole permanent theme.
    if (typeof obj.sunglassesStyle === "string") {
      sunglassesStyle = normalizeSunglassesStyleId(obj.sunglassesStyle);
    }
    if (typeof obj.basketId === "string") {
      basketId = normalizeBasketId(obj.basketId);
    }
    if (obj.colorMode === "custom") colorMode = "custom";
    if (typeof obj.customHue === "number" && Number.isFinite(obj.customHue)) {
      customHue = normalizeHue(obj.customHue);
    } else if (typeof obj.customHue === "string" && obj.customHue.trim() !== "") {
      customHue = normalizeHue(Number(obj.customHue));
    }
    if (typeof obj.color === "string") {
      if (obj.color === CUSTOM_COLOR_ID) {
        colorMode = "custom";
      } else if (PALETTE.includes(obj.color)) {
        color = obj.color;
        if (colorMode !== "custom") colorMode = "preset";
      }
    }
  }

  if (colorMode === "custom") {
    color = CUSTOM_COLOR_ID;
  } else if (!PALETTE.includes(color)) {
    color = fallbackPreset;
  }

  const hex = colorMode === "custom"
    ? hueToNeonHex(customHue)
    : (CART_COLORS[color]?.hex ?? CART_COLORS[fallbackPreset].hex);

  return {
    colorMode: /** @type {any} */ (colorMode),
    color,
    customHue,
    pattern,
    sunglassesStyle,
    basketId,
    uniform: normalizeUniform(/** @type {any} */ (raw)?.uniform),
    hex,
    cssHex: `#${hex.toString(16).padStart(6, "0")}`,
  };
}

/**
 * @param {PlayerCustomization} normalized
 * @returns {object}
 */
function buildStoragePayload(normalized) {
  return {
    colorMode: normalized.colorMode,
    color: normalized.colorMode === "custom" ? CUSTOM_COLOR_ID : normalized.color,
    customHue: normalized.customHue,
    pattern: normalized.pattern,
    sunglassesStyle: normalized.sunglassesStyle,
    basketId: normalized.basketId,
    uniform: normalized.uniform,
  };
}

export function employeeLook(id) {
  const entry = STAFF[id];
  const base = normalizeCustomization({ ...entry, uniform: id });
  const hex = entry.hex ?? base.hex;
  return { ...base, hex, cssHex: "#" + hex.toString(16).padStart(6, "0") };
}

export function ownsLook(look) {
  if (isDevUnlockAll()) return true;
  if (!canWear(look.uniform, staffCard())) return false;
  if (EMPLOYEE_IDS.includes(look.uniform)) return true;
  const allowed = clampCustomizationToUnlocks(look);
  return ["colorMode", "pattern", "sunglassesStyle", "basketId"].every(k => allowed[k] === look[k]);
}

let myCart = null;

export function loadMyCart() {
  loadPlayerCustomization();
  return myCart;
}

/** Keep My Cart under the original keys even while wearing an employee look. */
export function loadPlayerCustomization() {
  if (cachedCustomization) return cachedCustomization;
  const raw = storageGetJson(CUSTOMIZE_STORAGE_KEY, null);
  myCart = raw ? normalizeCustomization(clampCustomizationToUnlocks(raw)) : getDefaultCustomization();
  if (!raw) storageSetJson(CUSTOMIZE_STORAGE_KEY, buildStoragePayload(myCart));
  if (EMPLOYEE_IDS.includes(myCart.uniform) || !ownsLook(myCart)) myCart.uniform = "";
  const id = raw?.employee;
  cachedCustomization = EMPLOYEE_IDS.includes(id) && (isDevUnlockAll() || staffCard()[id])
    ? employeeLook(id) : myCart;
  return cachedCustomization;
}

export function loadOutfits() {
  const saved = storageGetJson(STORAGE_KEYS.outfits, []);
  return Array.isArray(saved) ? saved.filter(o => typeof o?.name === "string" && o.name.trim() && o.look)
    .map(o => ({ name: o.name.slice(0, 22), look: normalizeCustomization(o.look) }))
    .filter(o => !EMPLOYEE_IDS.includes(o.look.uniform) && ownsLook(o.look)) : [];
}

export function saveOutfit(name, look) {
  const label = name.trim().slice(0, 22);
  const outfit = normalizeCustomization(look);
  if (!label || EMPLOYEE_IDS.includes(outfit.uniform) || !ownsLook(outfit)) return false;
  const hooks = loadOutfits();
  if (hooks.some(h => h.name.toLowerCase() === label.toLowerCase())) return false;
  hooks.push({ name: label, look: outfit });
  return storageSetJson(STORAGE_KEYS.outfits, hooks);
}

export function removeOutfit(name) {
  return storageSetJson(STORAGE_KEYS.outfits, loadOutfits().filter(o => o.name !== name));
}

/**
 * Syncs customization across browser tabs via the storage event.
 */
export function wireCustomizationStorageSync() {
  if (typeof window === "undefined" || window.__cartRaveCustomizationStorageSync) return;
  window.__cartRaveCustomizationStorageSync = true;
  window.addEventListener("storage", (e) => {
    if (e.key !== CUSTOMIZE_STORAGE_KEY) return;
    invalidateCustomizationCache();
    const detail = loadPlayerCustomization();
    window.dispatchEvent(new CustomEvent("cartrave:customization-changed", { detail }));
  });
}

/**
 * @param {{ colorMode?: ColorMode, color?: string, customHue?: number, pattern?: string, sunglassesStyle?: string, basketId?: string, uniform?:string }} input
 * @returns {PlayerCustomization}
 */
export function savePlayerCustomization(input = {}) {
  const safeInput = input && typeof input === "object" ? input : {};
  const current = loadPlayerCustomization();
  const id = normalizeUniform(safeInput.uniform ?? myCart.uniform);
  const fixed = EMPLOYEE_IDS.includes(id);
  const next = { ...myCart, ...safeInput, uniform: id };
  if (safeInput.colorMode === "preset" && next.color === CUSTOM_COLOR_ID) next.color = DEFAULT_PRESET_COLOR;
  const normalized = fixed ? employeeLook(id) : normalizeCustomization(next);
  if (!ownsLook(normalized)) return current;
  const savedCart = fixed ? myCart : normalized;
  const payload = { ...buildStoragePayload(savedCart), employee: fixed ? id : "" };
  if (!storageSetJson(CUSTOMIZE_STORAGE_KEY, payload)) return current;
  myCart = savedCart;
  cachedCustomization = normalized;

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cartrave:customization-changed", { detail: normalized }));
  }

  return normalized;
}

/**
 * Preset id sent to PartyKit when the player uses a custom hue (server has no custom slot).
 * @returns {string}
 */
export function resolveServerColorPick() {
  const custom = loadPlayerCustomization();
  if (custom.colorMode === "custom") return nearestPresetForHue(custom.customHue);
  if (PALETTE.includes(custom.color)) return custom.color;
  return DEFAULT_PRESET_COLOR;
}

/**
 * Deterministic per-NPC look seed. Hashes the server-assigned slot name (synced to
 * every client via `slots`), so all peers derive the SAME random-feeling cosmetics
 * with zero extra network traffic. djb2 over the name string.
 *
 * @param {{ name?: string, slotId?: number } | null | undefined} slot
 * @returns {number} Non-negative 32-bit hash.
 */
function npcLookSeed(slot) {
  const name = (slot && typeof (/** @type {any} */ (slot).name) === "string")
    ? /** @type {any} */ (slot).name
    : "npc";
  let h = 5381;
  for (let i = 0; i < name.length; i += 1) {
    h = ((h << 5) + h + name.charCodeAt(i)) | 0;
  }
  return h >>> 0;
}

/**
 * NPC pattern pool — "classic" (plain) stays in the mix so not every bot looks
 * decorated; the rest are the unlockable wireframe patterns. Deterministic pick
 * from the slot-name seed keeps all peers in agreement.
 * @type {ReadonlyArray<CartPatternId>}
 */
// * Four Classic entries keep the old ~27% plain-cart chance (4/15) while every
// * decorated pattern is reachable. The fixed order is part of the peer-stable name roll.
const NPC_PATTERN_POOL = Object.freeze([
  "classic", "classic", "classic", "classic",
  "stripes", "checker", "dots", "waves", "bolt", "honeycomb", "diamond", "cubes", "chevron", "starburst", "barcode",
]);

/**
 * Pattern id for a cart mesh — local human uses saved pattern; NPCs draw a stable
 * pseudo-random pattern from their name seed; remote humans use the server-synced
 * `slot.patternId` (NET-LOOK-ACC-1), falling back to classic if absent/unrecognized.
 *
 * @param {{ kind?: string, connId?: string, name?: string, patternId?: string | null, cupPattern?: string } | null | undefined} slot
 * @param {{ youConnId?: string | null, isLocalHuman?: boolean }} [ctx]
 * @returns {CartPatternId}
 */
export function resolveCartPatternForSlot(slot, ctx = {}) {
  const isLocal = ctx.isLocalHuman ?? isLocalHumanSlot(slot, ctx.youConnId);
  if (isLocal) return loadPlayerCustomization().pattern;
  if (slot?.kind === "npc") {
    if (slot.cupPattern) return normalizePatternId(slot.cupPattern);
    return NPC_PATTERN_POOL[npcLookSeed(slot) % NPC_PATTERN_POOL.length];
  }
  return normalizePatternId(slot?.patternId);
}

/**
 * Cart theme id for a cart mesh — always "rave". Theme selection was removed; "rave" is the
 * sole permanent base configuration. The signature is kept so the spawn path
 * (`main.js` / `entities.js`) and `cartThemes.js` continue to resolve a CartThemeDef by id
 * without touching those modules.
 *
 * @param {{ kind?: string, connId?: string } | null | undefined} _slot — unused; kept for API stability
 * @param {{ youConnId?: string | null, isLocalHuman?: boolean }} [_ctx] - unused; kept for API stability
 * @returns {CartThemeId}
 */
export function resolveCartThemeForSlot(_slot, _ctx = {}) {
  return DEFAULT_CART_THEME;
}

/**
 * Sunglasses style id for a cart mesh — local human uses saved style; NPCs draw a
 * stable pseudo-random mirror style from their name seed (offset from the pattern
 * roll so pattern/style pairings vary independently); remote humans use the
 * server-synced `slot.sunglassesStyle` (NET-LOOK-ACC-1), falling back to silver
 * mirror if absent/unrecognized. Style is baked into cart materials at build time,
 * so callers resolving this for an already-spawned remote cart only see it applied
 * on that cart's next rebuild (KO respawn) — see cartOrchestration.js.
 *
 * @param {{ kind?: string, connId?: string, name?: string, sunglassesStyle?: string | null, cupStyle?: string } | null | undefined} slot
 * @param {{ youConnId?: string | null, isLocalHuman?: boolean }} [ctx]
 * @returns {SunglassesStyleId}
 */
export function resolveCartSunglassesStyleForSlot(slot, ctx = {}) {
  const isLocal = ctx.isLocalHuman ?? isLocalHumanSlot(slot, ctx.youConnId);
  if (isLocal) return loadPlayerCustomization().sunglassesStyle;
  if (slot?.kind === "npc") {
    if (slot.cupStyle) return normalizeSunglassesStyleId(slot.cupStyle);
    const idx = (npcLookSeed(slot) >>> 3) % SUNGLASSES_STYLES.length;
    return SUNGLASSES_STYLES[idx].id;
  }
  return normalizeSunglassesStyleId(slot?.sunglassesStyle);
}

/**
 * Local humans use their saved basket. Other carts use the roster's basket,
 * with Groceries as the fallback for old or unknown selections.
 *
 * @param {{ kind?: string, connId?: string, basketId?: string | null } | null | undefined} slot
 * @param {{ youConnId?: string | null, isLocalHuman?: boolean }} [ctx]
 * @returns {BasketId}
 */
export function resolveCartBasketForSlot(slot, ctx = {}) {
  const isLocal = ctx.isLocalHuman ?? isLocalHumanSlot(slot, ctx.youConnId);
  if (isLocal) return loadPlayerCustomization().basketId;
  return normalizeBasketId(slot?.basketId);
}

/**
 * @param {{ connId?: string, kind?: string } | null | undefined} slot
 * @param {string | null | undefined} youConnId
 * @returns {boolean}
 */
function isLocalHumanSlot(slot, youConnId) {
  return Boolean(
    slot
    && slot.kind === "human"
    && youConnId
    && slot.connId === youConnId,
  );
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function normalizeLookHex(value) {
  // * Number(null) === 0, Number("") === 0, Number(" ") === 0, Number(false) === 0 — reject
  // * non-numeric types and blank strings so a pre-cosmetic human slot falls through to
  // * CART_COLORS instead of painting pure black neon (0x000000).
  if (typeof value === "number") {
    return Number.isFinite(value) ? (Math.floor(value) & 0xffffff) : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? (Math.floor(n) & 0xffffff) : null;
  }
  return null;
}

/**
 * @param {{ lookHex?: number | null, color?: string, kind?: string } | null | undefined} slot
 * @returns {number | null}
 */
function lookHexFromSlot(slot) {
  if (!slot || slot.kind !== "human") return null;
  return normalizeLookHex(slot.lookHex);
}

/**
 * Neon frame hex for a cart mesh.
 * Local human → localStorage; remote human → slot.lookHex; NPC → CART_COLORS[slot.color].
 *
 * @param {{ color?: string | number, kind?: string, connId?: string, lookHex?: number | null } | null | undefined} slot
 * @param {{ youConnId?: string | null, isLocalHuman?: boolean }} [ctx]
 * @returns {number}
 */
export function resolveCartNeonHex(slot, ctx = {}) {
  if (!slot) return 0x888888;

  const isLocal = ctx.isLocalHuman ?? isLocalHumanSlot(slot, ctx.youConnId);
  if (isLocal) {
    return loadPlayerCustomization().hex;
  }

  const syncedLook = lookHexFromSlot(/** @type {any} */ (slot));
  if (syncedLook !== null) return syncedLook;

  const c = slot.color;
  if (typeof c === "number" && Number.isFinite(c)) return Math.floor(c) & 0xffffff;
  return CART_COLORS[c]?.hex ?? 0x888888;
}

/**
 * CSS hex for a cart slot — customization for the local human, server color for everyone else.
 *
 * @param {{ color?: string | number, kind?: string, connId?: string } | null | undefined} slot
 * @param {{ youConnId?: string | null, isLocalHuman?: boolean }} [ctx]
 * @returns {string}
 */
export function resolveCartNeonCss(slot, ctx = {}) {
  const hex = resolveCartNeonHex(slot, ctx);
  return `#${hex.toString(16).padStart(6, "0")}`;
}
