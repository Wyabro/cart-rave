// arenaPool.test.js — Quickplay catalog-order rotation (QP-ORDER-1)

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MULTIPLAYER_LEVEL_IDS,
  QUICKPLAY_ARENA_IDS,
  isAllowedHostLevelId,
  nextQuickplayArenaId,
} from "../../shared/arenaPool.js";

describe("isAllowedHostLevelId", () => {
  it("accepts The Last Checkout in Friends and Solo but keeps it out of public rooms", () => {
    expect(isAllowedHostLevelId("lastCheckout", "KALE7")).toBe(true);
    expect(isAllowedHostLevelId("lastCheckout", "solo123")).toBe(true);
    expect(isAllowedHostLevelId("lastCheckout", "quickplay2")).toBe(false);
  });
  it("accepts production arenas and rooftop in any room", () => {
    expect(isAllowedHostLevelId("classicRecord", "KALE7")).toBe(true);
    expect(isAllowedHostLevelId("slickrockDivide", "quickplay")).toBe(true);
    expect(isAllowedHostLevelId("rooftop", "quickplay")).toBe(true);
  });

  it("rejects prototype keys and testArena in friends/quickplay", () => {
    expect(isAllowedHostLevelId("constructor", "KALE7")).toBe(false);
    expect(isAllowedHostLevelId("__proto__", "quickplay")).toBe(false);
    expect(isAllowedHostLevelId("testArena", "KALE7")).toBe(false);
    expect(isAllowedHostLevelId("testArena", "testdrive1")).toBe(true);
    expect(isAllowedHostLevelId("testArena", "soloabc")).toBe(true);
  });
});

describe("nextQuickplayArenaId", () => {
  it("advances classicRecord → backrooms → zanzibar → rooftop → slickrockDivide → classicRecord", () => {
    expect(nextQuickplayArenaId("classicRecord")).toBe("backrooms");
    expect(nextQuickplayArenaId("backrooms")).toBe("zanzibar");
    expect(nextQuickplayArenaId("zanzibar")).toBe("rooftop");
    expect(nextQuickplayArenaId("rooftop")).toBe("slickrockDivide");
    expect(nextQuickplayArenaId("slickrockDivide")).toBe("classicRecord");
  });

  it("adds Checkout after Red Rock Rim on Friends rematches", () => {
    expect(nextQuickplayArenaId("slickrockDivide", MULTIPLAYER_LEVEL_IDS)).toBe("lastCheckout");
    expect(nextQuickplayArenaId("lastCheckout", MULTIPLAYER_LEVEL_IDS)).toBe("classicRecord");
  });

  it("returns the first entry when current is unknown", () => {
    expect(nextQuickplayArenaId("testArena")).toBe("classicRecord");
    expect(nextQuickplayArenaId("nope")).toBe(QUICKPLAY_ARENA_IDS[0]);
  });

  it("returns the sole entry for a singleton pool", () => {
    expect(nextQuickplayArenaId("classicRecord", ["classicRecord"])).toBe("classicRecord");
    expect(nextQuickplayArenaId("other", ["onlyOne"])).toBe("onlyOne");
  });

  it("returns current when the pool is empty", () => {
    expect(nextQuickplayArenaId("classicRecord", [])).toBe("classicRecord");
  });

  it("differs from current when the pool has multiple unique entries", () => {
    for (const id of QUICKPLAY_ARENA_IDS) {
      expect(nextQuickplayArenaId(id)).not.toBe(id);
    }
  });

  it("party/index.ts starts fresh Quickplay with a random pool entry", () => {
    const src = readFileSync(new URL("../../party/index.ts", import.meta.url), "utf8");
    expect(src).toMatch(/Math\.random\(\)\s*\*\s*QUICKPLAY_ARENA_IDS\.length/);
    // * Rematch order stays sequential — do not force every new room onto pool[0].
    expect(src).not.toMatch(/this\.#currentLevelId\s*=\s*QUICKPLAY_ARENA_IDS\[0\]/);
  });

  it("that random pick is gated on the SHARD predicate, not an exact room name", () => {
    // * QUICKPLAY-SHARD-1. The assertion above pins the random pick itself but says nothing
    // * about the branch it sits inside, so a shard silently losing its arena roll — and its
    // * "medium" AI difficulty, which is set in the same block — would be invisible to this
    // * suite. An exact `this.name === "quickplay"` leaves every quickplay2..N room on the
    // * hardcoded default arena with AI "easy", broadcast to joiners as authoritative.
    const src = readFileSync(new URL("../../party/index.ts", import.meta.url), "utf8");
    expect(src).toMatch(/if \(isQuickplayRoom\(this\.name\) && QUICKPLAY_ARENA_IDS\.length > 0\)/);
    expect(src).not.toMatch(/this\.name === "quickplay"/);
  });

  it("levelOrchestration rematch path uses nextQuickplayArenaId", () => {
    const src = readFileSync(
      new URL("../../src/orchestration/levelOrchestration.js", import.meta.url),
      "utf8",
    );
    expect(src).toMatch(/nextQuickplayArenaId\(\s*getCurrentLevelId\(\)\s*\)/);
    expect(src).not.toMatch(/Math\.random\(\)\s*\*\s*pool\.length/);
  });
});

describe("FRIENDS-ROTATE-1 rematch seam (source-read pins)", () => {
  const roundSrc = readFileSync(
    new URL("../../src/orchestration/roundLifecycle.js", import.meta.url),
    "utf8",
  );

  it("guards in-flight rotation for quickplay and friends before side effects", () => {
    expect(roundSrc).toMatch(/mode === "quickplay" \|\| mode === "friends"/);
    expect(roundSrc).toMatch(/rotatesArena && getArenaRotationInFlight\(\)/);
    expect(roundSrc).not.toMatch(/quickplay" && getArenaRotationInFlight/);
  });

  it("rotatesArena rematch picks the next catalog arena with no Math.random", () => {
    expect(roundSrc).toMatch(
      /if \(rotatesArena\) \{[\s\S]*pickNextQuickplayArenaId\(\)[\s\S]*adoptRoomLevelAsHost/,
    );
    const seam = roundSrc.slice(
      roundSrc.indexOf("function onHostPlayAgainClick"),
      roundSrc.indexOf("function clearPodiumRoundTimeout"),
    );
    expect(seam).not.toMatch(/Math\.random\(/);
  });

  it("skips pre-rotation rematchResetWorld when rotatesArena", () => {
    const seam = roundSrc.slice(
      roundSrc.indexOf("function onHostPlayAgainClick"),
      roundSrc.indexOf("function clearPodiumRoundTimeout"),
    );
    expect(seam).toMatch(/if \(!rotatesArena\) \{\s*Entities\.rematchResetWorld\(\);/);
    expect(seam.indexOf("if (!rotatesArena)")).toBeLessThan(
      seam.indexOf("Entities.rematchResetWorld"),
    );
  });
});
