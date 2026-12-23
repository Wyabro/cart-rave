import { beforeEach, describe, expect, it } from "vitest";
import {
  attackNotice, combatSummary, noteCombo, noteFall, noteHit, noteSpill,
} from "../../src/scoring/combatFeedback.js";
import { resetMatchStats, snapshotMatchStats } from "../../src/scoring/matchStats.js";

const fall = { victimSlotIndex: 2, attackerSlotIndex: 1, isKill: true };

describe("Classic combat feedback", () => {
  beforeEach(resetMatchStats);

  it.each([true, false])("combines hit and spill in either order, spill first %s", first => {
    if (first) noteSpill(2, 10);
    noteHit(2, true, 30, .55);
    if (!first) noteSpill(2, 50);
    expect(attackNotice(60)).toMatchObject({ slot: 2, hit: true, boosted: true, heavy: true, spill: true });
    expect(attackNotice(1500)).toBeNull();
  });

  it("does not transfer a boost to a different victim", () => {
    noteHit(1, true, 10);
    noteSpill(2, 20);
    expect(attackNotice(30)).toMatchObject({ slot: 2, boosted: false, spill: true });
  });

  it("credits one setup per victim life without changing KO counters", () => {
    const before = snapshotMatchStats();
    noteHit(2, false, 100);
    noteFall(fall, 0, 3100);
    noteFall(fall, 0, 3101);
    expect(combatSummary.assists).toBe(1);
    expect(attackNotice(3102)).toMatchObject({ assist: true, slot: 2 });
    expect(snapshotMatchStats()).toEqual(before);
  });

  it("ignores late, self and local finishes", () => {
    noteHit(2, false, 1);
    noteFall(fall, 0, 3002);
    noteHit(2, true, 3100);
    noteFall({ ...fall, isKill: false }, 0, 3200);
    noteHit(2, false, 3300);
    noteFall({ ...fall, attackerSlotIndex: 0 }, 0, 3400);
    expect(combatSummary.assists).toBe(0);
  });

  it("retains a live chain without a knockout and clears it on rematch", () => {
    noteCombo(3);
    noteCombo(1);
    expect(combatSummary.bestTier).toBe(3);
    noteHit(2, true, 10);
    resetMatchStats();
    noteFall(fall, 0, 20);
    expect(attackNotice(30)).toBeNull();
    expect(combatSummary).toEqual({ bestTier: 0, assists: 0 });
  });
});
