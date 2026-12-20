/**
 * Shared themed basket collection definitions (BASKET-01 / BASKET-08-INTEGRATE).
 * Single source of truth imported by both client (`src/`) and server (`party/`).
 *
 * Unknown or unenabled IDs always normalize to {@link DEFAULT_BASKET_ID} ("groceries")
 * so server validation, late joiners, and older saves stay consistent.
 */

/**
 * @typedef {(
 *   | "groceries"
 *   | "rave-crew"
 *   | "breakfast-of-champions"
 *   | "desert-loot"
 *   | "night-shift"
 *   | "clean-up"
 *   | "claw-machine"
 *   | "jackpot"
 *   | "sweet-tooth"
 *   | "rocket-fuel"
 *   | "splash-pack"
 *   | "triple-scoop"
 * )} BasketId
 */

/**
 * @typedef {object} BasketCollectionDef
 * @property {BasketId} id Stable collection identifier (saved locally + synced over network).
 * @property {string} label Player-facing name in the Customize screen.
 * @property {string} description Short player-facing subtitle / tooltip.
 * @property {string | null} modelPath Runtime GLB path under `public/` (null = GroceryPool runtime).
 * @property {string | null} layoutPath Runtime JSON stage/base layout path under `public/` (null when unused).
 * @property {string | null} loopClip Animation clip name looped while mounted in the cart.
 * @property {string | null} spillClip Animation clip name played once on knockout / spill.
 * @property {number} loopSpeed Animation timeScale for the idle/dance loop (1 = authored tempo).
 * @property {number} spillDurationMs How long the detached knockout copy stays visible before removal.
 * @property {string} accentHex Primary chip accent color.
 * @property {string} accentEdge Secondary chip accent color.
 * @property {string} thumbPath Relative WebP thumbnail path under `public/`.
 */

/** @type {BasketId} */
export const DEFAULT_BASKET_ID = "groceries";

/**
 * Themed basket collections in locker order.
 * Order and accent colors match the ART-14 Customize screen specification.
 *
 * @type {readonly Readonly<BasketCollectionDef>[]}
 */
export const BASKET_COLLECTIONS = Object.freeze([
  Object.freeze({
    id: "groceries",
    label: "Groceries",
    description: "Classic supermarket haul",
    modelPath: null,
    layoutPath: null,
    loopClip: null,
    spillClip: null,
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#ffae46",
    accentEdge: "#38d9a9",
    thumbPath: "brand/baskets/groceries.webp",
  }),
  Object.freeze({
    id: "rave-crew",
    label: "Rave Crew",
    description: "Twelve dancing spectators",
    modelPath: "models/baskets/rave-crew.glb",
    layoutPath: null,
    loopClip: "Dance",
    spillClip: "Knockout",
    // * rave-crew.glb Dance clip is 2.0s (4 beats @ 120 BPM) → timeScale 1.0 = 120 BPM.
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#ff48ca",
    accentEdge: "#00f0ff",
    thumbPath: "brand/baskets/rave-crew.webp",
  }),
  Object.freeze({
    id: "breakfast-of-champions",
    label: "Breakfast of Champions",
    description: "Cereal, milk, bakery and juice",
    modelPath: "models/baskets/breakfast-of-champions.glb",
    layoutPath: "models/baskets/breakfast-of-champions.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#ffd873",
    accentEdge: "#ffae46",
    thumbPath: "brand/baskets/breakfast-of-champions.webp",
  }),
  Object.freeze({
    id: "desert-loot",
    label: "Desert Loot",
    description: "Cacti, relics and canyon finds",
    modelPath: "models/baskets/desert-loot.glb",
    layoutPath: "models/baskets/desert-loot.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#bd95ff",
    accentEdge: "#ff8752",
    thumbPath: "brand/baskets/desert-loot.webp",
  }),
  Object.freeze({
    id: "night-shift",
    label: "Night Shift",
    description: "Tools, cones and hard hats",
    modelPath: "models/baskets/night-shift.glb",
    layoutPath: "models/baskets/night-shift.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#ff8752",
    accentEdge: "#ffd873",
    thumbPath: "brand/baskets/night-shift.webp",
  }),
  Object.freeze({
    id: "clean-up",
    label: "Clean Up",
    description: "Buckets, suds and sponges",
    modelPath: "models/baskets/clean-up.glb",
    layoutPath: "models/baskets/clean-up.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#5ee6ff",
    accentEdge: "#38d9a9",
    thumbPath: "brand/baskets/clean-up.webp",
  }),
  Object.freeze({
    id: "claw-machine",
    label: "Claw Machine",
    description: "Arcade plushies and capsules",
    modelPath: "models/baskets/claw-machine.glb",
    layoutPath: "models/baskets/claw-machine.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#fc95bc",
    accentEdge: "#bd95ff",
    thumbPath: "brand/baskets/claw-machine.webp",
  }),
  Object.freeze({
    id: "jackpot",
    label: "Jackpot",
    description: "Chips, dice and gold bars",
    modelPath: "models/baskets/jackpot.glb",
    layoutPath: "models/baskets/jackpot.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#ffdf5b",
    accentEdge: "#ff48ca",
    thumbPath: "brand/baskets/jackpot.webp",
  }),
  Object.freeze({
    id: "sweet-tooth",
    label: "Sweet Tooth",
    description: "Donuts, a bakery box and coffee to go",
    modelPath: "models/baskets/sweet-tooth.glb",
    layoutPath: "models/baskets/sweet-tooth.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#ff438a",
    accentEdge: "#65eaff",
    thumbPath: "brand/baskets/sweet-tooth.webp",
  }),
  Object.freeze({
    id: "rocket-fuel",
    label: "Rocket Fuel",
    description: "Rockets, a helmet and one big red button",
    modelPath: "models/baskets/rocket-fuel.glb",
    layoutPath: "models/baskets/rocket-fuel.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#ffd952",
    accentEdge: "#2adfff",
    thumbPath: "brand/baskets/rocket-fuel.webp",
  }),
  Object.freeze({
    // Keep both original IDs for saved selections, rewards and room messages.
    id: "splash-pack",
    label: "Got Milk?",
    description: "Milk cartons, glass bottles and cookies",
    modelPath: "models/baskets/splash-pack.glb",
    layoutPath: "models/baskets/splash-pack.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#e5faff",
    accentEdge: "#1960e9",
    thumbPath: "brand/baskets/splash-pack.webp",
  }),
  Object.freeze({
    id: "triple-scoop",
    label: "Alien Abduction",
    description: "They came for the cow. They took the whole farm.",
    modelPath: "models/baskets/triple-scoop.glb",
    layoutPath: "models/baskets/triple-scoop.json",
    loopClip: "Idle",
    spillClip: "Knockout",
    loopSpeed: 1,
    spillDurationMs: 2000,
    accentHex: "#78ec26",
    accentEdge: "#674bd2",
    thumbPath: "brand/baskets/triple-scoop.webp",
  }),
]);

/** @type {readonly BasketId[]} */
export const BASKET_COLLECTION_IDS = Object.freeze(
  BASKET_COLLECTIONS.map((b) => b.id),
);

/**
 * Only the roster owner (Solo or the room server) draws baskets. Keep existing
 * assignments when a disconnected human is replaced by an NPC.
 * @param {Array<{kind: string, basketId?: string | null}>} slots
 */
export function assignNpcBaskets(slots) {
  const used = new Set(slots.map(slot => slot.basketId));
  const available = BASKET_COLLECTION_IDS.filter(id => !used.has(id));
  for (const slot of slots) {
    if (slot.kind !== "npc" || slot.basketId) continue;
    const index = Math.floor(Math.random() * available.length);
    slot.basketId = available.splice(index, 1)[0] ?? DEFAULT_BASKET_ID;
  }
}

/**
 * Normalizes any raw value to a valid enabled {@link BasketId}.
 * Unknown, missing, or malformed values fall back to {@link DEFAULT_BASKET_ID} ("groceries").
 *
 * @param {unknown} raw
 * @returns {BasketId}
 */
export function normalizeBasketId(raw) {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (BASKET_COLLECTION_IDS.includes(/** @type {BasketId} */ (trimmed))) {
      return /** @type {BasketId} */ (trimmed);
    }
  }
  return DEFAULT_BASKET_ID;
}

/**
 * Returns the {@link BasketCollectionDef} for an id (falling back to Groceries).
 *
 * @param {unknown} id
 * @returns {Readonly<BasketCollectionDef>}
 */
export function getBasketCollection(id) {
  const normalized = normalizeBasketId(id);
  return BASKET_COLLECTIONS.find((b) => b.id === normalized) ?? BASKET_COLLECTIONS[0];
}

/**
 * Whether a basket id uses a standalone animated GLB rather than the GroceryPool pile.
 *
 * @param {unknown} id
 * @returns {boolean}
 */
export function isGlbBasket(id) {
  return Boolean(getBasketCollection(id).modelPath);
}
