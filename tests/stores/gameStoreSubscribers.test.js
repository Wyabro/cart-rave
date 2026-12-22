// gameStoreSubscribers.test.js — Contract guard for gameStore's public state shape,
// RoundPhase literals, reference-identity invariants, and live subscriber inventory.
// Multiple decoupled systems (analytics, announcer, directives, Blue Light, Checkout Rush,
// diagnostics) subscribe to gameStore or poll getState() with no compile-time link.
// A field rename, literal change, or in-place mutation would fail silently without this lock.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import {
  RoundPhase,
  addScore,
  addScores,
  clearLastHitBy,
  gameStore,
  getRoundState,
  recordHit,
  resetRoundToLobby,
  setLocalCombo,
  setRoundCountdownStartedAtMs,
  setRoundEndReason,
  setRoundPhase,
  setRoundStartedAtMs,
  setRoundWinnerSlotIndex,
  setSuddenDeath,
  setSuddenDeathWinCallback,
  syncRoundPhase,
} from "../../src/stores/gameStore.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SUBSCRIBE_CALL = /\bgameStore\.subscribe\s*\(/;

/**
 * Exhaustive list of src/ modules that subscribe to gameStore.
 * If you add or remove a subscriber, update this list AND verify the new subscriber's
 * phase/score assumptions against the contract tests below.
 */
const EXPECTED_SUBSCRIBER_FILES = [
  "src/analytics/gameplayAnalytics.js",
  "src/announcer/announcerDirector.js",
  "src/directives/directiveEngine.js",
  "src/modes/blueLightSpecial.js",
  "src/modes/checkoutRound.js",
  "src/utils/gameplayDiagnostics.js",
];

/** Data keys (non-function properties) on gameStore.getState() relied on by subscribers/pollers. */
const EXPECTED_DATA_KEYS = [
  "isSuddenDeath",
  "lastHitBy",
  "lastScoringHitAt",
  "localComboExpiryMs",
  "localComboMultiplier",
  "localComboTier",
  "roundCountdownStartedAtMs",
  "roundEndReason",
  "roundPhase",
  "roundScores",
  "roundStartedAtMs",
  "roundWinnerSlotIndex",
  "suddenDeathWinCallback",
];

function walkJs(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkJs(full, acc);
    else if (entry.name.endsWith(".js")) acc.push(full);
  }
  return acc;
}

beforeEach(() => {
  resetRoundToLobby();
  setSuddenDeathWinCallback(null);
});

describe("gameStore static subscriber & schema contract", () => {
  it("tracks every src/ module calling gameStore.subscribe()", () => {
    const actual = [];
    for (const file of walkJs(join(ROOT, "src"))) {
      const text = readFileSync(file, "utf8");
      if (SUBSCRIBE_CALL.test(text)) {
        actual.push(relative(ROOT, file).replace(/\\/g, "/"));
      }
    }
    actual.sort();
    expect(actual).toEqual([...EXPECTED_SUBSCRIBER_FILES].sort());
  });

  it("pins RoundPhase string literals (compared directly by hud.js and syncRoundPhase)", () => {
    expect(RoundPhase).toEqual({
      LOBBY: "lobby",
      COUNTDOWN: "countdown",
      RUNNING: "running",
      PODIUM: "podium",
    });
  });

  it("pins gameStore data field names so renames cannot silently break getState() pollers", () => {
    const state = gameStore.getState();
    const dataKeys = Object.keys(state)
      .filter((k) => typeof state[k] !== "function")
      .sort();
    expect(dataKeys).toEqual(EXPECTED_DATA_KEYS);
  });

  it("pins getRoundState() snapshot shape", () => {
    expect(Object.keys(getRoundState()).sort()).toEqual([
      "countdownStartedAtMs",
      "endReason",
      "isSuddenDeath",
      "phase",
      "scores",
      "startedAtMs",
      "winnerSlotIndex",
    ]);
  });
});

describe("gameStore subscriber transition & immutability contracts", () => {
  it("delivers synchronous (state, prevState) transitions across the full round lifecycle", () => {
    const transitions = [];
    const unsub = gameStore.subscribe((state, prev) => {
      if (state.roundPhase !== prev.roundPhase) {
        transitions.push(`${prev.roundPhase}->${state.roundPhase}`);
      }
    });

    syncRoundPhase(RoundPhase.COUNTDOWN);
    syncRoundPhase(RoundPhase.RUNNING);
    setRoundPhase(RoundPhase.PODIUM);
    resetRoundToLobby();
    unsub();

    expect(transitions).toEqual([
      "lobby->countdown",
      "countdown->running",
      "running->podium",
      "podium->lobby",
    ]);
  });

  it("syncRoundPhase clears leftover Rampage combo BEFORE emitting countdown or running", () => {
    setLocalCombo(3, 999_999);
    const seenOnCountdown = [];
    const seenOnRunning = [];

    const unsub = gameStore.subscribe((state, prev) => {
      if (state.roundPhase !== prev.roundPhase) {
        if (state.roundPhase === RoundPhase.COUNTDOWN) seenOnCountdown.push(state.localComboTier);
        if (state.roundPhase === RoundPhase.RUNNING) seenOnRunning.push(state.localComboTier);
      }
    });

    syncRoundPhase(RoundPhase.COUNTDOWN);
    setLocalCombo(2, 999_999);
    syncRoundPhase(RoundPhase.RUNNING);
    unsub();

    expect(seenOnCountdown).toEqual([0]);
    expect(seenOnRunning).toEqual([0]);
    expect(gameStore.getState().localComboExpiryMs).toBe(0);
    expect(gameStore.getState().localComboMultiplier).toBe(1.0);
  });

  it("resetRoundToLobby resets all round fields in one atomic notification without dropping suddenDeathWinCallback", () => {
    const sdCb = () => {};
    setSuddenDeathWinCallback(sdCb);
    setRoundPhase(RoundPhase.PODIUM);
    setRoundStartedAtMs(12345);
    setRoundCountdownStartedAtMs(10000);
    setRoundWinnerSlotIndex(1);
    setRoundEndReason("timer");
    addScore(1, 3);
    recordHit(2, 1, true, 18);
    setSuddenDeath(true);
    setLocalCombo(2, 50_000);

    let notifications = 0;
    const unsub = gameStore.subscribe(() => {
      notifications += 1;
    });
    resetRoundToLobby();
    unsub();

    expect(notifications).toBe(1);
    const s = gameStore.getState();
    expect(s.roundPhase).toBe(RoundPhase.LOBBY);
    expect(s.roundStartedAtMs).toBe(0);
    expect(s.roundCountdownStartedAtMs).toBe(0);
    expect(s.roundWinnerSlotIndex).toBeNull();
    expect(s.roundEndReason).toBeNull();
    expect(s.roundScores).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 });
    expect(s.lastScoringHitAt).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 });
    expect(s.lastHitBy.size).toBe(0);
    expect(s.isSuddenDeath).toBe(false);
    expect(s.localComboTier).toBe(0);
    expect(s.suddenDeathWinCallback).toBe(sdCb);
  });

  it("replaces roundScores reference on addScore/addScores (announcerDirector checks state.roundScores !== prevState.roundScores)", () => {
    const sawNewRef = [];
    const unsub = gameStore.subscribe((state, prev) => {
      sawNewRef.push(state.roundScores !== prev.roundScores);
    });

    addScore(0, 1);
    addScores([[1, 2], [2, 1]]);
    unsub();

    expect(sawNewRef).toEqual([true, true]);
  });

  it("replaces lastHitBy Map reference on recordHit/clearLastHitBy without mutating prevState", () => {
    const diffs = [];
    const unsub = gameStore.subscribe((state, prev) => {
      diffs.push({
        newMapRef: state.lastHitBy !== prev.lastHitBy,
        prevSize: prev.lastHitBy.size,
        nextSize: state.lastHitBy.size,
      });
    });

    recordHit(1, 0, false, 12);
    clearLastHitBy(1);
    unsub();

    expect(diffs).toEqual([
      { newMapRef: true, prevSize: 0, nextSize: 1 },
      { newMapRef: true, prevSize: 1, nextSize: 0 },
    ]);
  });

  it("normalizes invalid roundEndReason values to null", () => {
    setRoundEndReason("timer");
    expect(gameStore.getState().roundEndReason).toBe("timer");
    setRoundEndReason("lastStanding");
    expect(gameStore.getState().roundEndReason).toBe("lastStanding");
    setRoundEndReason(/** @type {any} */ ("unexpected"));
    expect(gameStore.getState().roundEndReason).toBeNull();
  });
});
