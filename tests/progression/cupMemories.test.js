import { describe, expect, it } from "vitest";
import {
  createCupMemories,
  getCupReaction,
  isValidCupMemories,
  rememberCupResult,
} from "../../src/progression/cupMemories.js";

const first = {
  matchIndex: 0,
  order: ["player", "wayne", "kevin", "karen"],
  scores: [9, 7, 5, 1],
  retry: false,
  improved: false,
};

describe("Produce Problems memories", () => {
  it("starts each Cup with no dialogue and no shared state", () => {
    const before = createCupMemories();
    Object.freeze(before.aheadOf);
    Object.freeze(before);
    const after = rememberCupResult(before, first);
    expect(isValidCupMemories(before)).toBe(true);
    expect(getCupReaction(before)).toBeNull();
    expect(before).toEqual(createCupMemories());
    expect(after.aheadOf).toEqual({ karen: 1, kevin: 1, wayne: 1 });
    expect(getCupReaction(after)).toMatchObject({ speaker: "Kevin", text: expect.stringContaining("paint") });
  });

  it("tracks head-to-head finishes by identity, including losing rounds", () => {
    const second = rememberCupResult(createCupMemories(), {
      ...first, order: ["wayne", "player", "karen", "kevin"],
    });
    expect(second.aheadOf).toEqual({ karen: 1, kevin: 1, wayne: 0 });
    expect(getCupReaction(second).speaker).toBe("Wayne");
    const third = rememberCupResult(second, {
      ...first, matchIndex: 1, order: ["karen", "kevin", "player", "wayne"],
    });
    expect(third.aheadOf).toEqual({ karen: 1, kevin: 1, wayne: 1 });
    expect(getCupReaction(third).speaker).toBe("Karen");
  });

  it("remembers a worse retry and a better retry without erasing earlier finishes", () => {
    const original = rememberCupResult(createCupMemories(), {
      ...first, order: ["wayne", "player", "kevin", "karen"],
    });
    const worse = rememberCupResult(original, {
      ...first, retry: true, order: ["kevin", "wayne", "karen", "player"],
    });
    expect(worse.aheadOf).toEqual(original.aheadOf);
    expect(worse).toMatchObject({ attempts: 2, retries: 1 });
    expect(getCupReaction(worse).speaker).toBe("Kevin");
    const better = rememberCupResult(worse, { ...first, retry: true, improved: true });
    expect(better).toMatchObject({ attempts: 3, retries: 2, aheadOf: { karen: 2, kevin: 2, wayne: 1 } });
    expect(getCupReaction(better).text).toContain("moved up");
    expect(isValidCupMemories(better)).toBe(true);
  });

  it("restores the reaction and changes Kevin's line after repeated losses", () => {
    const firstWin = rememberCupResult(createCupMemories(), first);
    const restored = JSON.parse(JSON.stringify(firstWin));
    expect(getCupReaction(restored)).toEqual(getCupReaction(firstWin));
    const nextWin = rememberCupResult(restored, { ...first, matchIndex: 1 });
    expect(getCupReaction(nextWin)).toMatchObject({ speaker: "Kevin", text: expect.stringContaining("pattern") });
    expect(getCupReaction(nextWin)).not.toEqual(getCupReaction(firstWin));
  });

  it("only calls a one-point finish for a player in the front pair", () => {
    const result = { ...first, scores: [9, 8, 5, 1] };
    const close = rememberCupResult(createCupMemories(), result);
    expect(getCupReaction(close).text).toContain("One point");
    for (const round of [
      { ...result, scores: [8, 8, 5, 1] },
      { ...result, order: ["kevin", "karen", "wayne", "player"] },
    ]) {
      expect(getCupReaction(rememberCupResult(createCupMemories(), round)).text).not.toContain("One point");
    }
  });

  it("reacts to a repeat winner without playing yesterday's line again", () => {
    const result = { ...first, order: ["kevin", "karen", "wayne", "player"] };
    const original = rememberCupResult(createCupMemories(), result);
    const repeat = rememberCupResult(original, { ...result, matchIndex: 1 });
    expect(getCupReaction(original).speaker).toBe("Kevin");
    expect(getCupReaction(repeat).speaker).toBe("Karen");
    expect(repeat.aheadOf).toEqual({ karen: 0, kevin: 0, wayne: 0 });
  });

  it("keeps old memories readable without guessing how many KOs they contained", () => {
    const old = rememberCupResult(createCupMemories(), first);
    delete old.complaints;
    old.reactionId = "complaint";
    expect(isValidCupMemories(old)).toBe(true);
    expect(getCupReaction(old).text).toBe("I have documented everything.");
    expect(rememberCupResult(old, { ...first, retry: true }).complaints).toBe(0);
    expect(isValidCupMemories({ ...createCupMemories(), complaints: 1 })).toBe(false);
    for (const n of [-1, 0.5, "1", null, Infinity, NaN]) {
      expect(isValidCupMemories({ ...old, complaints: n })).toBe(false);
      expect(rememberCupResult(old, { ...first, retry: true, karenKOs: n })).toBe(old);
    }
  });

  it("gives each KO a page, even when Karen wins or the retry keeps the old standings", () => {
    const round = { ...first, order: ["karen", "player", "kevin", "wayne"] };
    const won = rememberCupResult(createCupMemories(), { ...round, karenKOs: 3 });
    expect(won.complaints).toBe(3);
    expect(won.aheadOf.karen).toBe(0);
    expect(getCupReaction(won)).toEqual({ speaker: "Karen", text: "Complaint #3. I laminated the skid marks." });
    const retry = rememberCupResult(won, { ...round, retry: true, karenKOs: 1 });
    expect(getCupReaction(retry).text).toContain("Complaint #4.");
    expect(getCupReaction(JSON.parse(JSON.stringify(retry)))).toEqual(getCupReaction(retry));
    expect(rememberCupResult(retry, { ...round, retry: true }).complaints).toBe(4);
  });

  it("can revisit the first round after the fifth and resets for a new campaign", () => {
    let memory = createCupMemories();
    for (let matchIndex = 0; matchIndex < 5; matchIndex++) {
      memory = rememberCupResult(memory, { ...first, matchIndex });
      expect(isValidCupMemories(memory)).toBe(true);
    }
    expect(getCupReaction(memory).text).toContain("binder");
    memory = rememberCupResult(memory, { ...first, retry: true });
    expect(memory).toMatchObject({ attempts: 6, retries: 1 });
    expect(isValidCupMemories(memory)).toBe(true);
    expect(createCupMemories().attempts).toBe(0);
  });

  it("rejects corrupt saves and unknown dialogue keys", () => {
    const good = rememberCupResult(createCupMemories(), first);
    for (const invalid of [
      null, {}, [], { ...good, reactionId: "toString" }, { ...good, reactionId: "bogus" },
      { ...good, reactionId: null }, { ...good, attempts: Infinity }, { ...good, retries: -1 },
      { ...good, retries: 1 }, { ...good, aheadOf: { ...good.aheadOf, wayne: 2 } },
      { ...good, aheadOf: { ...good.aheadOf, karen: 0.1 } }, { ...good, aheadOf: null },
    ]) {
      expect(isValidCupMemories(invalid)).toBe(false);
      expect(getCupReaction(invalid)).toBeNull();
    }
  });

  it("ignores incomplete or foreign results", () => {
    const memory = createCupMemories();
    for (const invalid of [
      { ...first, scores: [4, 3, 2] }, { ...first, scores: [4, 3, 2, NaN] },
      { ...first, order: ["player", "wayne", "wayne", "karen"] },
      { ...first, order: ["player", "kevin", "karen", "greg"] },
      { ...first, matchIndex: 5 }, { ...first, retry: true },
    ]) {
      expect(rememberCupResult(memory, invalid)).toBe(memory);
    }
  });
});
