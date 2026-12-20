// Contract tests for per-arena music (src/music/levelMusic.js):
// * every quickplay arena has at least one track (a new arena can't ship silent),
// * every referenced file actually exists in public/sounds/ (catches typos),
// * resolveLevelMusic never returns empty (playGameMusic always has something),
// * multi-song lists are preserved and returned as copies (caller shuffles in place).

import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { LEVEL_MUSIC, resolveLevelMusic, shuffleLevelMusic } from "../../src/music/levelMusic.js";
import { QUICKPLAY_ARENA_IDS } from "../../shared/arenaPool.js";

const SOUNDS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../public/sounds",
);

describe("LEVEL_MUSIC", () => {
  it("alternates Checkout tracks without changing Test Arena", () => {
    const tracks = resolveLevelMusic("lastCheckout");
    expect(tracks).toEqual(["last-checkout-1.opus", "last-checkout-2.opus"]);
    expect(resolveLevelMusic("testArena")).toEqual(["music.opus"]);
    for (const previous of tracks) expect(shuffleLevelMusic(tracks, previous)[0]).not.toBe(previous);
  });
  it("gives every quickplay arena at least one track", () => {
    for (const id of QUICKPLAY_ARENA_IDS) {
      expect(LEVEL_MUSIC[id]?.length, `arena ${id} has no music`).toBeGreaterThan(0);
    }
  });

  it("references only files that exist in public/sounds/", () => {
    for (const [id, files] of Object.entries(LEVEL_MUSIC)) {
      for (const file of files) {
        expect(existsSync(path.join(SOUNDS_DIR, file)), `${id} → missing ${file}`).toBe(true);
      }
    }
  });

  it("alternates Red Rock Rim openers when a new playlist is prepared", () => {
    const tracks = resolveLevelMusic("slickrockDivide");
    expect(tracks).toEqual(["red-rock-rim.opus", "red-rock-rim-2.opus"]);
    for (const previous of tracks) {
      expect(shuffleLevelMusic(tracks, previous)[0]).not.toBe(previous);
    }
  });

  it("keeps the intended assignments (Cart Rave 2, Storerooms 2, Sundial 2, Night Shift 2)", () => {
    expect(LEVEL_MUSIC.classicRecord).toEqual(["music.opus", "song2.opus"]);
    expect(LEVEL_MUSIC.backrooms).toEqual(["storerooms.opus", "storerooms2.opus"]);
    expect(LEVEL_MUSIC.zanzibar).toEqual(["song3.opus", "song4.opus"]);
    expect(LEVEL_MUSIC.rooftop).toEqual(["nightshift.opus", "nightshift2.opus"]);
  });
});

describe("resolveLevelMusic", () => {
  it("returns the arena's list", () => {
    expect(resolveLevelMusic("zanzibar")).toEqual(["song3.opus", "song4.opus"]);
  });

  it("returns a copy, not the shared array (caller shuffles in place)", () => {
    const a = resolveLevelMusic("classicRecord");
    a.reverse();
    expect(LEVEL_MUSIC.classicRecord).toEqual(["music.opus", "song2.opus"]);
  });

  it("falls back to a non-empty default for unknown / nullish ids", () => {
    expect(resolveLevelMusic("testArena").length).toBeGreaterThan(0);
    expect(resolveLevelMusic(null).length).toBeGreaterThan(0);
    expect(resolveLevelMusic(undefined).length).toBeGreaterThan(0);
  });
});

describe("shuffleLevelMusic", () => {
  it("never mutates the input array and preserves all tracks", () => {
    const input = ["nightshift.opus", "nightshift2.opus"];
    const result = shuffleLevelMusic(input, null, () => 0);
    expect(input).toEqual(["nightshift.opus", "nightshift2.opus"]);
    expect([...result].sort()).toEqual([...input].sort());
  });

  it("never repeats the previous opening track on multi-song levels", () => {
    const twoSongs = ["nightshift.opus", "nightshift2.opus"];
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      expect(shuffleLevelMusic(twoSongs, "nightshift.opus", () => r)[0]).toBe("nightshift2.opus");
      expect(shuffleLevelMusic(twoSongs, "nightshift2.opus", () => r)[0]).toBe("nightshift.opus");
    }

    const threeSongs = ["a.opus", "b.opus", "c.opus"];
    for (const r of [0, 0.3, 0.6, 0.999]) {
      const next = shuffleLevelMusic(threeSongs, "a.opus", () => r);
      expect(next[0]).not.toBe("a.opus");
      expect([...next].sort()).toEqual(threeSongs);
    }
  });

  it("handles single-track and empty lists safely", () => {
    expect(shuffleLevelMusic(["only.opus"], "only.opus", () => 0)).toEqual(["only.opus"]);
    expect(shuffleLevelMusic([], "only.opus", () => 0)).toEqual([]);
  });
});
