import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { MULTIPLAYER_LEVEL_IDS, QUICKPLAY_ARENA_IDS } from "../../shared/arenaPool.js";
import { ARENA_BY_ID, ARENA_CATALOG } from "../../src/levels/arenaCatalog.js";
import { LEVEL_IMPORTERS, resolveLevelId } from "../../src/levels/index.js";
import { FREE_LEVEL, LEVEL_UNLOCKS } from "../../src/unlockConfig.js";
import {
  normalizeState,
  unlockStore,
  onUnlockGranted,
} from "../../src/stores/unlockStore.js";
import { LEVEL_MUSIC } from "../../src/music/levelMusic.js";
import { ARENA_AMBIENCE } from "../../src/ambience/arenaAmbience.js";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const INDEX_HTML = readFileSync(path.join(ROOT_DIR, "index.html"), "utf8");
const MENU_LEVEL_IDS = new Set(
  [...INDEX_HTML.matchAll(/\bdata-level="([^"]+)"/g)].map((match) => match[1]),
);

describe("ARENA_CATALOG", () => {
  it("matches the Worker quickplay pool in deterministic order", () => {
    const catalogQuickplayIds = ARENA_CATALOG
      .filter((arena) => arena.quickplay)
      .map((arena) => arena.id);

    expect(catalogQuickplayIds).toEqual(QUICKPLAY_ARENA_IDS);
  });

  it("lists exactly the player-facing arenas in the menu", () => {
    expect(MENU_LEVEL_IDS).toEqual(new Set(MULTIPLAYER_LEVEL_IDS));
  });

  it("gives every player-facing arena complete authoring metadata and audio assets", () => {
    for (const id of MULTIPLAYER_LEVEL_IDS) {
      const arena = ARENA_BY_ID[id];
      expect(arena.music.length, `${arena.id} has no music`).toBeGreaterThan(0);
      expect(arena.ambience.bed, `${arena.id} has no ambience bed`).toBeTruthy();
      expect(LEVEL_UNLOCKS[arena.id], `${arena.id} has no unlock policy`).toBeTruthy();
      expect(LEVEL_MUSIC[arena.id]).toBe(arena.music);
      expect(ARENA_AMBIENCE[arena.id]).toBe(arena.ambience);
      for (const asset of [...arena.music, `ambience/${arena.ambience.bed}.opus`]) {
        expect(existsSync(path.join(ROOT_DIR, "public/sounds", asset)), asset).toBe(true);
      }
    }
  });

  it("keeps every catalog arena loadable while allowing importer-only dev extras", () => {
    for (const arena of ARENA_CATALOG) {
      expect(LEVEL_IMPORTERS[arena.id], `${arena.id} has no importer`).toBeTypeOf("function");
    }
  });
});

describe("resolveLevelId", () => {
  it("accepts catalog ids and falls back to the arena every player owns", () => {
    for (const arena of ARENA_CATALOG) {
      expect(resolveLevelId(arena.id)).toBe(arena.id);
    }
    // * The fallback must be an UNLOCKED arena, not a named one — UNLOCK-ORDER-1 moved
    // * `free` off Cart Rave, so hardcoding it here would drop a fresh player into a
    // * locked arena on any path that loses the saved selection.
    expect(resolveLevelId("typo-arena")).toBe(FREE_LEVEL);
    expect(resolveLevelId(null)).toBe(FREE_LEVEL);
    expect(resolveLevelId(undefined)).toBe(FREE_LEVEL);
    expect(resolveLevelId("constructor")).toBe(FREE_LEVEL);
    expect(resolveLevelId("__proto__")).toBe(FREE_LEVEL);
  });
});

// * Progression chain + its save migration. The chain is Sundial (free)
// * -> Storerooms (1 round on Sundial) -> Cart Rave (1 round on Storerooms)
// * -> Night Shift (1 round on Cart Rave), while ARENA_CATALOG's array order
// * stays the quickplay rotation (asserted above).
describe("unlock progression order", () => {
  it("starts at Sundial Station and chains through Night Shift (1 round each)", () => {
    expect(FREE_LEVEL).toBe("zanzibar");
    expect(LEVEL_UNLOCKS.zanzibar.free).toBe(true);
    expect(LEVEL_UNLOCKS.backrooms.roundsOnLevel).toBe("zanzibar");
    expect(LEVEL_UNLOCKS.backrooms.goal).toBe(1);
    expect(LEVEL_UNLOCKS.classicRecord.roundsOnLevel).toBe("backrooms");
    expect(LEVEL_UNLOCKS.classicRecord.goal).toBe(1);
    expect(LEVEL_UNLOCKS.classicRecord.free).toBeUndefined();
    expect(LEVEL_UNLOCKS.rooftop.roundsOnLevel).toBe("classicRecord");
    expect(LEVEL_UNLOCKS.rooftop.goal).toBe(1);
    expect(LEVEL_UNLOCKS.rooftop.free).toBeUndefined();
  });

  it("every gate names an arena that is earlier in the chain", () => {
    // * Guards against a future edit producing a cycle or a gate on a locked arena.
    const order = ["zanzibar", "backrooms", "classicRecord", "rooftop", "slickrockDivide", "lastCheckout"];
    for (const [i, id] of order.entries()) {
      const gate = LEVEL_UNLOCKS[id].roundsOnLevel;
      if (!gate) continue;
      expect(order.indexOf(gate), `${id} gated on ${gate}`).toBeLessThan(i);
    }
  });

  it("hint copy names the arena the gate actually reads", () => {
    expect(LEVEL_UNLOCKS.backrooms.hint).toContain("Sundial Station");
    expect(LEVEL_UNLOCKS.classicRecord.hint).toContain("The Storerooms");
    expect(LEVEL_UNLOCKS.rooftop.hint).toContain("Cart Rave");
  });

  it("a fresh save gets Sundial only — never Cart Rave or Night Shift", () => {
    for (const raw of [null, undefined, {}, { levels: {} }, { levels: { backrooms: true } }]) {
      const state = normalizeState(raw);
      expect(state.levels.zanzibar).toBe(true);
      expect(state.levels.classicRecord).toBeUndefined();
      expect(state.levels.rooftop).toBeUndefined();
    }
  });

  it("unlocks Checkout for existing Red Rock Rim players at boot", () => {
    const prev = unlockStore.getState();
    try {
      unlockStore.setState(normalizeState({ roundsByLevel: { slickrockDivide: 1 } }));
      unlockStore.getState().reevaluate();
      expect(unlockStore.getState().levels.lastCheckout).toBe(true);
    } finally {
      unlockStore.setState(prev);
    }
  });

  it("grants Red Rock Rim on boot for a saved Night Shift round", () => {
    const prev = unlockStore.getState();
    try {
      unlockStore.setState(normalizeState({ roundsByLevel: { rooftop: 1 } }));
      unlockStore.getState().reevaluate();
      expect(unlockStore.getState().levels.slickrockDivide).toBe(true);
    } finally {
      unlockStore.setState(prev);
    }
  });

  it("a save written before the flip keeps Cart Rave", () => {
    // * Grandfathered by the merge, not by a force-write: every pre-flip save carries
    // * classicRecord: true because it was the free level when it was written.
    const state = normalizeState({ levels: { classicRecord: true }, killsByLevel: { classicRecord: 7 } });
    expect(state.levels.classicRecord).toBe(true);
    expect(state.levels.zanzibar).toBe(true);
    expect(state.killsByLevel.classicRecord).toBe(7);
  });

  it("playing 1 round on each arena unlocks the next arena in sequence", () => {
    const prev = unlockStore.getState();
    const grants = [];
    const unsub = onUnlockGranted((msg) => grants.push(msg));
    try {
      unlockStore.setState(normalizeState(null));

      expect(unlockStore.getState().levels.backrooms).toBeUndefined();
      expect(unlockStore.getState().levels.classicRecord).toBeUndefined();
      expect(unlockStore.getState().levels.rooftop).toBeUndefined();

      unlockStore.getState().recordRoundOnLevel("zanzibar");
      expect(unlockStore.getState().levels.backrooms).toBe(true);
      expect(unlockStore.getState().roundsByLevel.zanzibar).toBe(1);
      expect(grants).toContain("The Storerooms unlocked!");

      unlockStore.getState().recordRoundOnLevel("backrooms");
      expect(unlockStore.getState().levels.classicRecord).toBe(true);
      expect(unlockStore.getState().roundsByLevel.backrooms).toBe(1);
      expect(grants).toContain("Cart Rave unlocked!");

      unlockStore.getState().recordRoundOnLevel("classicRecord");
      expect(unlockStore.getState().levels.rooftop).toBe(true);
      expect(unlockStore.getState().roundsByLevel.classicRecord).toBe(1);
      expect(grants).toContain("Night Shift unlocked!");
      expect(unlockStore.getState().levels.slickrockDivide).toBeUndefined();
      unlockStore.getState().recordRoundOnLevel("rooftop");
      expect(unlockStore.getState().levels.slickrockDivide).toBe(true);
      expect(grants).toContain("Red Rock Rim unlocked!");
      expect(unlockStore.getState().levels.lastCheckout).toBeUndefined();
      unlockStore.getState().recordRoundOnLevel("slickrockDivide");
      expect(grants).toContain("The Last Checkout unlocked!");
    } finally {
      unsub();
      unlockStore.setState(prev);
    }
  });
});
