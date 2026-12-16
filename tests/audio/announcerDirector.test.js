// announcerDirector.test.js — PA-QUIET-1 same-fall flavor skip.
// The director is a module singleton subscribed to gameStore; reset the registry
// per test so fall-burst / first-spill / refund maps start clean.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** @type {typeof import("../../src/announcer/announcerDirector.js")} */
let director;
/** @type {typeof import("../../src/stores/gameStore.js").gameStore} */
let gameStore;
/** @type {typeof import("../../src/stores/gameStore.js").RoundPhase} */
let RoundPhase;
/** @type {import("vitest").Mock} */
let announce;
let zoneScoringActive = false;

function announcedIds() {
  return announce.mock.calls.map((call) => call[0]);
}

/**
 * @param {Partial<import("../../src/announcer/announcerDirector.js").AnnouncerDirectorFall>} fall
 */
function fall(partial) {
  director.announcerDirectorOnFall({
    victimSlotIndex: 1,
    attackerSlotIndex: 0,
    comboTier: 0,
    ...partial,
  });
}

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ now: 0, toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });

  announce = vi.fn(() => ({ type: "played" }));
  zoneScoringActive = false;
  ({ gameStore, RoundPhase } = await import("../../src/stores/gameStore.js"));
  director = await import("../../src/announcer/announcerDirector.js");

  gameStore.setState({ roundPhase: RoundPhase.LOBBY });
  director.initAnnouncerDirector({
    announce,
    getNetSlots: () => [{ name: "P1" }, { name: "P2" }, { name: "P3" }, { name: "P4" }],
    getLocalSlotIndex: () => 0,
    isZoneScoringActive: () => zoneScoringActive,
    getRemainingRoundMs: () => 120000,
  });
  gameStore.setState({ roundPhase: RoundPhase.RUNNING });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("same-fall flavor skip", () => {
  it("skips critical_ko on the first attributed KO — first_spill owns the line", () => {
    fall({ wasCritical: true });
    expect(announcedIds()).toEqual(["first_spill"]);
  });

  it("fires critical_ko on an isolated later crit with no combo, refund, or pileup", () => {
    fall({ wasCritical: false });
    expect(announcedIds()).toEqual(["first_spill"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 2, wasCritical: true });
    expect(announcedIds()).toEqual(["critical_ko"]);
  });

  it("fires leader_down on an isolated later leader KO", () => {
    fall({ wasCritical: false });
    expect(announcedIds()).toEqual(["first_spill"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 2, victimWasLeader: true });
    expect(announcedIds()).toEqual(["leader_down"]);
  });

  it("skips critical_ko on a pileup fall — double_spill owns the line", () => {
    fall({ wasCritical: false });
    expect(announcedIds()).toEqual(["first_spill"]);

    announce.mockClear();
    vi.advanceTimersByTime(200);
    fall({ victimSlotIndex: 2, wasCritical: true });
    expect(announcedIds()).toEqual(["double_spill"]);
  });
});

describe("combo tier-up last-announced (PA-COMBO-1)", () => {
  it("skips combo on the first-spill KO — first_spill owns the line", () => {
    fall({ comboTier: 1 });
    expect(announcedIds()).toEqual(["first_spill"]);
  });

  it("does not re-announce rampage after a played tier-1 line", () => {
    fall({ comboTier: 0 });
    expect(announcedIds()).toEqual(["first_spill"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 2, comboTier: 1 });
    expect(announcedIds()).toEqual(["rampage"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 3, comboTier: 1 });
    expect(announcedIds()).toEqual([]);
  });

  it("retries savage when the first tier-2 announce was discarded", () => {
    fall({ comboTier: 0 });
    announce.mockClear();
    vi.advanceTimersByTime(1500);

    announce.mockImplementationOnce(() => ({ type: "discarded" }));
    fall({ victimSlotIndex: 2, comboTier: 2 });
    expect(announcedIds()).toEqual(["savage"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 3, comboTier: 2 });
    expect(announcedIds()).toEqual(["savage"]);
  });

  it("does not retry savage after a queued tier-2 line", () => {
    fall({ comboTier: 0 });
    announce.mockClear();
    vi.advanceTimersByTime(1500);

    announce.mockImplementationOnce(() => ({ type: "queued" }));
    fall({ victimSlotIndex: 2, comboTier: 2 });
    expect(announcedIds()).toEqual(["savage"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 3, comboTier: 2 });
    expect(announcedIds()).toEqual([]);
  });
});

describe("zone-scoring combo suppression", () => {
  it("suppresses multiplier lines but preserves ordinary KO feedback and Classic passthrough", () => {
    zoneScoringActive = true;
    fall({ comboTier: 0, wasCritical: true });
    expect(announcedIds()).toEqual(["first_spill"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 2, comboTier: 3, wasCritical: true });
    expect(announcedIds()).toEqual(["critical_ko"]); // ordinary hit feedback remains

    announce.mockClear();
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 3, comboTier: 3 });
    expect(announcedIds()).toEqual([]);

    zoneScoringActive = false;
    vi.advanceTimersByTime(1500);
    fall({ victimSlotIndex: 1, comboTier: 3 });
    expect(announcedIds()).toEqual(["carnage"]);
  });
});

describe("leader-change gating during Sudden Death (SD-SCORE-STALE-1)", () => {
  it("announces new_leader on a running-phase score commit when NOT in SD", () => {
    // * Scores commit while phase is running (addScore commits before the SD win
    // * callback) — a fresh sole leader at 2 vs 1/1/1 must fire the line.
    gameStore.setState({ roundScores: { 0: 2, 1: 1, 2: 1, 3: 1 } });
    expect(announcedIds()).toEqual(["new_leader"]);
  });

  it("stays silent on score commits while isSuddenDeath is set", () => {
    gameStore.setState({ isSuddenDeath: true });
    // * The SD-winning commit makes the winner the new sole leader — without the
    // * !isSuddenDeath gate this fires a stray line exactly at the podium verdict.
    gameStore.setState({ roundScores: { 0: 4, 1: 3, 2: 3, 3: 0 } });
    expect(announcedIds()).toEqual([]);
  });

  it("stays silent when SD resolves straight from a tied top (no prior leader)", () => {
    // * Tie means evaluateLeaderChange never latched a sole leader, so the first
    // * SD score would announce one — the gate must suppress it.
    gameStore.setState({ roundScores: { 0: 3, 1: 3, 2: 0, 3: 0 } });
    expect(announcedIds()).toEqual([]);

    gameStore.setState({ isSuddenDeath: true });
    gameStore.setState({ roundScores: { 0: 4, 1: 3, 2: 0, 3: 0 } });
    expect(announcedIds()).toEqual([]);
  });
});

describe("QA pass regressions", () => {
  it("skips combo tier-up on a pileup fall so double_spill owns the line and combo survives for next KO", () => {
    fall({ victimSlotIndex: 1, attackerSlotIndex: 0, comboTier: 0 });
    expect(announcedIds()).toEqual(["first_spill"]);

    announce.mockClear();
    vi.advanceTimersByTime(200); // within 1400ms fall-burst window
    fall({ victimSlotIndex: 2, attackerSlotIndex: 0, comboTier: 1 });
    expect(announcedIds()).toEqual(["double_spill"]);

    announce.mockClear();
    vi.advanceTimersByTime(1500); // isolated next KO
    fall({ victimSlotIndex: 3, attackerSlotIndex: 0, comboTier: 1 });
    expect(announcedIds()).toEqual(["rampage"]);
  });

  it("falls back to new_leader after comeback has already fired once in the round", () => {
    gameStore.setState({ roundScores: { 0: 4, 1: 0, 2: 0, 3: 0 } });
    announce.mockClear();

    // P2 climbs from 4-down to lead -> comeback
    gameStore.setState({ roundScores: { 0: 4, 1: 5, 2: 0, 3: 0 } });
    expect(announcedIds()).toEqual(["comeback"]);

    announce.mockClear();
    // P3 also trailed by >=3 earlier; taking the lead later must fall back to new_leader
    gameStore.setState({ roundScores: { 0: 4, 1: 5, 2: 6, 3: 0 } });
    expect(announcedIds()).toEqual(["new_leader"]);
  });

  it("resets per-round tracking on a direct RUNNING -> COUNTDOWN transition", () => {
    fall({ victimSlotIndex: 1, attackerSlotIndex: 0, comboTier: 0 });
    expect(announcedIds()).toEqual(["first_spill"]);

    announce.mockClear();
    gameStore.setState({ roundPhase: RoundPhase.COUNTDOWN });
    gameStore.setState({ roundPhase: RoundPhase.RUNNING });

    fall({ victimSlotIndex: 2, attackerSlotIndex: 0, comboTier: 0 });
    expect(announcedIds()).toEqual(["first_spill"]);
  });

  it("near-miss scan works at early clock (<400ms), ignores vertical/shattering opponents, and does not mutate carts", () => {
    const makeCart = (x, y, z, vx, opts = {}) => ({
      body: {
        translation: () => ({ x, y, z }),
        linvel: () => ({ x: vx, y: 0, z: 0 }),
      },
      isRamBoosting: true,
      lastRamTimeMs: 0,
      respawnAtMs: null,
      isShattering: false,
      ...opts,
    });

    const local = makeCart(0, 0, 0, 0, { isRamBoosting: false });
    const highOpp = makeCart(1, 4, 0, 12); // vertically separated
    const shatteringOpp = makeCart(1, 0, 0, 12, { isShattering: true });
    director.announcerDirectorNearMissScan([local, highOpp, shatteringOpp], 0, 100);
    vi.advanceTimersByTime(400);
    expect(announcedIds()).toEqual([]);

    const validOpp = makeCart(1, 0.5, 0, 12);
    director.announcerDirectorNearMissScan([local, validOpp], 0, 100);
    expect("_nearMissClose" in validOpp).toBe(false);
    vi.advanceTimersByTime(350);
    expect(announcedIds()).toEqual(["close_call"]);
  });
});
