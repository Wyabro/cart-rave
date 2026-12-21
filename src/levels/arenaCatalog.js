// arenaCatalog.js — Pure authoring metadata shared by client-side arena consumers.

/**
 * @typedef {"classic" | "liminal" | "sunset"} ArenaMenuTheme
 */

/**
 * @typedef {object} ArenaUnlockDefinition
 * @property {boolean} [free]
 * @property {string} [roundsOnLevel]
 * @property {string} [killsOnLevel]
 * @property {number} [goal]
 * @property {string} hint
 */

/**
 * @typedef {object} ArenaDefinition
 * @property {string} id Stable runtime and persistence identifier.
 * @property {string} displayName Player-facing arena name.
 * @property {ArenaMenuTheme} menuTheme Menu preview palette.
 * @property {boolean} quickplay Whether the Worker may place this arena in rotation.
 * @property {readonly string[]} music Filenames under public/sounds/.
 * @property {Readonly<{ bed: string, hype?: string }>} ambience Ambience layer keys.
 * @property {Readonly<ArenaUnlockDefinition>} unlock Progression policy.
 */

/**
 * * Keep simulation, hazards, importers, and presentation tuning out of this catalog.
 * * Those systems have runtime dependencies and remain in their existing modules.
 * *
 * * ARRAY ORDER IS NOT PROGRESSION ORDER. The entries flagged quickplay define its rotation and must
 * * keep matching shared/arenaPool.js QUICKPLAY_ARENA_IDS (QP-ORDER-1, asserted in
 * * tests/arenaCatalog.test.js). Progression lives entirely in each arena's `unlock`
 * * block: Sundial Station is free, and playing 1 round on each arena unlocks the next
 * * (Sundial Station → The Storerooms → Cart Rave → Night Shift → Red Rock Rim → The Last Checkout).
 * @type {readonly Readonly<ArenaDefinition>[]}
 */
export const ARENA_CATALOG = Object.freeze([
  Object.freeze({
    id: "classicRecord",
    displayName: "Cart Rave",
    menuTheme: "classic",
    quickplay: true,
    music: Object.freeze(["music.opus", "song2.opus"]),
    ambience: Object.freeze({
      bed: "classic_crowd_bed",
      hype: "classic_crowd_hype",
    }),
    unlock: Object.freeze({
      roundsOnLevel: "backrooms",
      goal: 1,
      hint: "Play 1 round on The Storerooms",
    }),
  }),
  Object.freeze({
    id: "backrooms",
    displayName: "The Storerooms",
    menuTheme: "liminal",
    quickplay: true,
    music: Object.freeze(["storerooms.opus", "storerooms2.opus"]),
    ambience: Object.freeze({ bed: "backrooms_bed" }),
    unlock: Object.freeze({
      roundsOnLevel: "zanzibar",
      goal: 1,
      hint: "Play 1 round on Sundial Station",
    }),
  }),
  Object.freeze({
    id: "zanzibar",
    displayName: "Sundial Station",
    menuTheme: "sunset",
    quickplay: true,
    music: Object.freeze(["song3.opus", "song4.opus"]),
    ambience: Object.freeze({ bed: "zanzibar_bed" }),
    unlock: Object.freeze({
      free: true,
      hint: "Always available",
    }),
  }),
  Object.freeze({
    id: "rooftop",
    displayName: "Night Shift",
    menuTheme: "classic",
    quickplay: true,
    music: Object.freeze(["nightshift.opus", "nightshift2.opus"]),
    ambience: Object.freeze({ bed: "rooftop_bed" }),
    unlock: Object.freeze({
      roundsOnLevel: "classicRecord",
      goal: 1,
      hint: "Play 1 round on Cart Rave",
    }),
  }),
  Object.freeze({
    id: "slickrockDivide",
    displayName: "Red Rock Rim",
    menuTheme: "classic",
    quickplay: true,
    music: Object.freeze(["red-rock-rim.opus", "red-rock-rim-2.opus"]),
    ambience: Object.freeze({ bed: "slickrock_bed" }),
    unlock: Object.freeze({
      roundsOnLevel: "rooftop",
      goal: 1,
      hint: "Play 1 round on Night Shift",
    }),
  }),
  Object.freeze({
    id: "lastCheckout",
    displayName: "The Last Checkout",
    menuTheme: "classic",
    quickplay: false,
    music: Object.freeze(["last-checkout-1.opus", "last-checkout-2.opus"]),
    ambience: Object.freeze({ bed: "classic_crowd_bed" }),
    unlock: Object.freeze({
      roundsOnLevel: "slickrockDivide",
      goal: 1,
      hint: "Play 1 round on Red Rock Rim",
    }),
  }),
  Object.freeze({
    id: "testArena",
    displayName: "Test Arena",
    menuTheme: "classic",
    quickplay: false,
    music: Object.freeze([]),
    ambience: Object.freeze({ bed: "" }),
    unlock: Object.freeze({
      free: true,
      hint: "Dev",
    }),
  }),
]);

/** @type {Readonly<Record<string, Readonly<ArenaDefinition>>>} */
export const ARENA_BY_ID = Object.freeze(
  Object.fromEntries(ARENA_CATALOG.map((arena) => [arena.id, arena])),
);
