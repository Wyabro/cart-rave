// blueLightSpecial.test.js — MODE-01 Blue Light Special rules engine.
//
// Covers the invariants the mode is built on: elapsed-time accrual that is immune to frame
// rate and to a frozen loop, per-slot award stagger, leave-to-reset, the zone move cadence
// and its warn lead, the Sudden Death freeze, and the Classic / no-legal-zone fallbacks.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { gameStore } from "../../src/stores/gameStore.js";
import {
  initBlueLight,
  getZoneWireState,
  applyZoneWireState,
  updateBlueLight,
  getBlueLightView,
  getBlueLightAccrualForTest,
  getRulesetKoRewardMultiplier,
  shiftBlueLightTimersBy,
  resetBlueLightForTest,
} from "../../src/modes/blueLightSpecial.js";
import { FAN_PULL_RADIUS } from "../../src/physics/nightShiftFan.js";
import { getLevelHazards, setLevelHazards, sampleZoneFloorY } from "../../src/simulation.js";
import { UNAUTHORIZED_BREAK } from "../../src/progression/cupChapters.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";

const ACCRUAL_MS = 2500;
const STAGGER_MS = 250;
const ZONE_COUNT = 3;
const ROUND_MS = 150000;
const DWELL_MS = ROUND_MS / ZONE_COUNT;
const WARN_LEAD_MS = 5000;

/** A flat round deck with four legal candidates (see zoneCandidates.test.js for the math). */
const FLAT_DECK = {
  spawnRingRadius: 26.4,
  spawnAngleOffset: 0,
  innerRadius: 3.63,
  deckRadius: 26.4,
  hazards: null,
};

/** Candidate ring position for angle index k (matches buildZoneCandidates). */
function candidateSpot(k) {
  const ringR = FLAT_DECK.spawnRingRadius * CONFIG.modes.blueLightSpecial.candidateRingFraction;
  const angle = Math.PI / 4 + (k * Math.PI) / 2;
  return { x: ringR * Math.cos(angle), z: ringR * Math.sin(angle) };
}

let calls;
let carts;
let deps;

function makeDeps(overrides = {}) {
  calls = { addScores: [], grantCargo: [] };
  carts = [null, null, null, null];
  deps = {
    getIsHost: () => true,
    addScores: (entries) => calls.addScores.push(entries.map((e) => [...e])),
    grantCargo: (entries) => calls.grantCargo.push(entries.map((e) => [...e])),
    getAllCarts: () => carts,
    getRulesetId: () => "blueLightSpecial",
    getArenaZoneParams: () => FLAT_DECK,
    getFloorY: () => 0,
    ...overrides,
  };
  return deps;
}

/** Puts a cart at an XZ position (y above the fall plane). */
function placeCart(slot, x, z, y = 0) {
  carts[slot] = { body: { translation: () => ({ x, y, z }) } };
}

function removeCart(slot) {
  carts[slot] = null;
}

function totalPoints() {
  let sum = 0;
  for (const batch of calls.addScores) for (const [, pts] of batch) sum += pts;
  return sum;
}

/** Distinct zone centres the schedule will use — read off the live view over a round. */
function zoneAt(zeroBasedIndex) {
  return candidateSpot(zeroBasedIndex);
}

function setRunning() {
  gameStore.setState({
    roundPhase: "running",
    roundStartedAtMs: 1000,
    isSuddenDeath: false,
    // Fresh scores so a previous case cannot leak into this one.
    roundScores: { 0: 0, 1: 0, 2: 0, 3: 0 },
    lastScoringHitAt: { 0: 0, 1: 0, 2: 0, 3: 0 },
  });
}

/** Runs `ms` of ticks at a fixed frame interval, returning the last nowMs. */
function runTicks(fromMs, ms, stepMs, localSlotIndex = 0) {
  let now = fromMs;
  const end = fromMs + ms;
  // The first tick only opens the round/computes the initial state.
  updateBlueLight(now, localSlotIndex);
  while (now < end) {
    now = Math.min(end, now + stepMs);
    updateBlueLight(now, localSlotIndex);
  }
  return now;
}

beforeEach(() => {
  // * Fixed jitter so the schedule is deterministic: pick 0, then 1, then 0 (avoid-repeat).
  vi.spyOn(Math, "random").mockReturnValue(0);
  resetBlueLightForTest();
  initBlueLight(makeDeps());
  CONFIG.modes.blueLightSpecial = {
    ...CONFIG.modes.blueLightSpecial,
    enabled: true,
    zoneCount: ZONE_COUNT,
    warnLeadMs: WARN_LEAD_MS,
    accrualMs: ACCRUAL_MS,
    staggerMs: STAGGER_MS,
    grantsCargo: true,
  };
  CONFIG.round = { ...CONFIG.round, durationMs: ROUND_MS };
  setRunning();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetBlueLightForTest();
  gameStore.setState({ roundPhase: "lobby", roundStartedAtMs: 0, isSuddenDeath: false });
});

describe("round open", () => {
  it("previews and scores the drivable Sundial center only on the middle rotation", () => {
    initBlueLight(makeDeps({
      getArenaZoneParams: () => ({ ...FLAT_DECK, hazards: { hasDrivablePodium: true } }),
      getFloorY: (x, z) => x === 0 && z === 0 ? 0.5 : 0,
    }));
    placeCart(0, 0, 0, 0.5);
    updateBlueLight(0);
    updateBlueLight(DWELL_MS - 1000);
    expect(getBlueLightView()).toMatchObject({ nextX: 0, nextZ: 0, nextY: 0.5, personalInside: false });
    runTicks(DWELL_MS, ACCRUAL_MS + 100, 50);
    expect(getBlueLightView()).toMatchObject({ zoneLabel: "CENTER", zoneY: 0.5, personalInside: true });
    expect(totalPoints()).toBe(1);
    updateBlueLight(2 * DWELL_MS);
    expect(getBlueLightView().personalInside).toBe(false);
  });

  it("opens the first zone on the first RUNNING frame with a full dwell", () => {
    updateBlueLight(0);
    const view = getBlueLightView();
    expect(view).not.toBeNull();
    expect(view.index).toBe(0);
    expect(view.count).toBe(ZONE_COUNT);
    expect(view.remainingMs).toBe(DWELL_MS);
    expect(view.warnRemainingMs).toBeNull();
  });

  it("scores nothing before anyone is in the zone", () => {
    runTicks(0, 20000, 16);
    expect(calls.addScores).toEqual([]);
  });

  it("clears the view outside the RUNNING phase", () => {
    updateBlueLight(0);
    expect(getBlueLightView()).not.toBeNull();
    gameStore.setState({ roundPhase: "podium" });
    updateBlueLight(16);
    expect(getBlueLightView()).toBeNull();
  });
});

describe("accrual", () => {
  it("awards a slot's first point at accrualMs and staggers the next slot by staggerMs", () => {
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    placeCart(1, zone.x, zone.z);

    let now = runTicks(0, ACCRUAL_MS, 50);
    expect(calls.addScores).toEqual([[[0, 1]]]); // slot 0 only

    now = runTicks(now, STAGGER_MS, 50);
    expect(calls.addScores).toEqual([[[0, 1]], [[1, 1]]]);
  });

  it("is frame-interval invariant: a 12s stay is worth 4 points at 30, 60 and 144 Hz", () => {
    for (const stepMs of [1000 / 30, 1000 / 60, 1000 / 144]) {
      resetBlueLightForTest();
      calls.addScores.length = 0;
      setRunning();
      const zone = zoneAt(0);
      placeCart(0, zone.x, zone.z);
      runTicks(0, 12000, stepMs);
      expect(totalPoints()).toBe(4); // 12s / 2.5s
    }
  });

  it("never credits more than MAX_TICK (100 ms) after a frozen-loop gap", () => {
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    updateBlueLight(0); // opens the round
    // A 10 second gap (backgrounded tab) must not bank 10s of accrual.
    updateBlueLight(10000);
    expect(getBlueLightAccrualForTest().msInside[0]).toBe(100);
    expect(calls.addScores).toEqual([]);
  });

  it("keeps the accrual when a cart leaves and comes back (presence is cumulative)", () => {
    // * Playtest 2026-12: driving through the ring has to pay. Only the zone MOVE clears it.
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    let now = runTicks(0, ACCRUAL_MS - 200, 50);
    expect(calls.addScores).toEqual([]);
    removeCart(0);
    now = runTicks(now, 5000, 50); // long gone, no reset
    placeCart(0, zone.x, zone.z);
    now = runTicks(now, 600, 50);
    expect(totalPoints()).toBe(1); // the earlier 2.3s still counted
  });

  it("accumulates presence across several short visits", () => {
    const zone = zoneAt(0);
    let now = 0;
    updateBlueLight(0);
    // * Five 600 ms visits spread over the same zone: 3 s total → one point at 2.5 s.
    for (let i = 0; i < 5; i += 1) {
      placeCart(0, zone.x, zone.z);
      now = runTicks(now, 600, 50);
      removeCart(0);
      now = runTicks(now, 400, 50);
    }
    expect(totalPoints()).toBe(1);
  });

  it("does not score a cart below the fall plane", () => {
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z, -50);
    runTicks(0, ACCRUAL_MS + 500, 50);
    expect(calls.addScores).toEqual([]);
  });

  it("does not score a cart outside the radius", () => {
    const zone = zoneAt(0);
    placeCart(0, zone.x + CONFIG.modes.blueLightSpecial.radiusM + 0.5, zone.z);
    runTicks(0, ACCRUAL_MS * 2, 50);
    expect(calls.addScores).toEqual([]);
  });

  it("mirrors every award into life cargo while grantsCargo is on", () => {
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    runTicks(0, ACCRUAL_MS * 2, 50);
    expect(calls.grantCargo).toEqual(calls.addScores);
  });

  it("leaves life cargo alone when grantsCargo is off", () => {
    CONFIG.modes.blueLightSpecial.grantsCargo = false;
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    runTicks(0, ACCRUAL_MS * 2, 50);
    expect(totalPoints()).toBeGreaterThan(0);
    expect(calls.grantCargo).toEqual([]);
  });

  it("awards through the injected addScores only on the host", () => {
    deps.getIsHost = () => false;
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    runTicks(0, ACCRUAL_MS * 2, 50);
    expect(calls.addScores).toEqual([]);
  });
});

describe("personal HUD progress", () => {
  it("tracks the selected slot's staggered first award, then each full accrual segment", () => {
    const zone = zoneAt(0);
    placeCart(1, zone.x, zone.z);
    let now = runTicks(0, 1000, 50, 1);
    let view = getBlueLightView();
    expect(view.personalInside).toBe(true);
    expect(view.personalRemainingMs).toBe(1750); // 2500 ms + slot 1's 250 ms stagger
    expect(view.personalProgress01).toBeCloseTo(1000 / 2750, 5);

    now = runTicks(now, 1750, 50, 1);
    view = getBlueLightView();
    expect(totalPoints()).toBe(1);
    expect(view.personalRemainingMs).toBe(ACCRUAL_MS);
    expect(view.personalProgress01).toBe(0);

    runTicks(now, 1000, 50, 1);
    view = getBlueLightView();
    expect(view.personalRemainingMs).toBe(1500);
    expect(view.personalProgress01).toBeCloseTo(0.4, 5);
  });

  it("keeps accumulated progress while the local cart is outside, without advancing it", () => {
    const zone = zoneAt(0);
    placeCart(2, zone.x, zone.z);
    let now = runTicks(0, 1000, 50, 2);
    expect(getBlueLightView().personalInside).toBe(true);

    removeCart(2);
    now = runTicks(now, 500, 50, 2);
    const view = getBlueLightView();
    expect(view.personalInside).toBe(false);
    expect(view.personalRemainingMs).toBe(2000); // first threshold for slot 2 is 3000 ms
    expect(view.personalProgress01).toBeCloseTo(1 / 3, 5);
    expect(getBlueLightAccrualForTest().msInside[0]).toBe(0); // no cross-slot HUD leakage
  });

  it("resets personal progress and remaining time when the zone moves", () => {
    const zone = zoneAt(0);
    placeCart(3, zone.x, zone.z);
    let now = runTicks(0, 1000, 50, 3);
    expect(getBlueLightView().personalProgress01).toBeGreaterThan(0);

    removeCart(3);
    runTicks(now, DWELL_MS - 1000, 100, 3);
    const view = getBlueLightView();
    expect(view.index).toBe(1);
    expect(view.personalInside).toBe(false);
    expect(view.personalProgress01).toBe(0);
    expect(view.personalRemainingMs).toBe(ACCRUAL_MS + 3 * STAGGER_MS);
  });
});

describe("zone movement", () => {
  it("keeps the schedule aligned with the round through 200 ms frames", () => {
    runTicks(0, DWELL_MS, 200);
    expect(getBlueLightAccrualForTest().runningMs).toBe(DWELL_MS);
    expect(getBlueLightView().index).toBe(1);
    expect(getBlueLightView().remainingMs).toBe(DWELL_MS);
  });

  it("assigns no pre-boundary time to a cart already standing at the next target", () => {
    const next = zoneAt(1);
    placeCart(0, next.x, next.z);
    let now = runTicks(0, DWELL_MS - 50, 50);
    now = runTicks(now, 50, 50);
    expect(getBlueLightView().index).toBe(1);
    expect(getBlueLightAccrualForTest().msInside[0]).toBe(0);
    runTicks(now, 100, 50);
    expect(getBlueLightAccrualForTest().msInside[0]).toBe(100);
  });

  it("warns warnLeadMs before the move and teleports exactly on the dwell boundary", () => {
    let now = runTicks(0, DWELL_MS - WARN_LEAD_MS - 100, 50);
    expect(getBlueLightView().warnRemainingMs).toBeNull();
    expect(getBlueLightView().index).toBe(0);

    now = runTicks(now, 200, 50);
    expect(getBlueLightView().warnRemainingMs).not.toBeNull();
    expect(getBlueLightView().nextLabel).not.toBeNull();
    expect(getBlueLightView().index).toBe(0); // still the old zone

    now = runTicks(now, WARN_LEAD_MS + 100, 50);
    expect(getBlueLightView().index).toBe(1);
    expect(getBlueLightView().warnRemainingMs).toBeNull();
  });

  it("moves to a different candidate and never repeats back-to-back", () => {
    // * Math.random() is pinned to 0, so the avoid-repeat rule pins the schedule to
    // * candidate 0 → 1 → 0: SE, SW, SE (candidate k sits at 45° + k·90°).
    const zones = [];
    let now = 0;
    updateBlueLight(0);
    zones.push(getBlueLightView().zoneLabel);
    for (let i = 1; i < ZONE_COUNT; i += 1) {
      now = runTicks(now, DWELL_MS, 100);
      zones.push(getBlueLightView().zoneLabel);
    }
    expect(zones).toEqual(["SE", "SW", "SE"]);
  });

  it("keeps the last zone open through the closing horn (no phantom move)", () => {
    runTicks(0, DWELL_MS * 3 + 5000, 100);
    const view = getBlueLightView();
    expect(view.index).toBe(ZONE_COUNT - 1);
    expect(view.warnRemainingMs).toBeNull();
  });

  it("resets accrual on the move so a cart standing in the new zone starts from zero", () => {
    // * A cart parked on candidate 1, which is the second zone in the pinned schedule.
    const next = zoneAt(1);
    placeCart(0, next.x, next.z);
    let now = runTicks(0, DWELL_MS - 100, 50); // zone 0 open, cart elsewhere
    expect(calls.addScores).toEqual([]);
    now = runTicks(now, 200 + ACCRUAL_MS - 500, 50); // zone 1 just opened
    expect(calls.addScores).toEqual([]); // not instant: the dwell paid nothing retroactively
    now = runTicks(now, 600, 50);
    expect(totalPoints()).toBe(1);
  });
});

describe("Sudden Death stays a zone race", () => {
  it("keeps accruing in Sudden Death so the next zone point can end the round", () => {
    // * KO points are 0 under Blue Light (getRulesetKoRewardMultiplier), so SD cannot be
    // * decided by a ring-out — the zone has to keep scoring or the round would stall.
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    let now = runTicks(0, 3000, 50);
    gameStore.setState({ isSuddenDeath: true });
    now = runTicks(now, 1500, 50);
    expect(totalPoints()).toBe(1);
    expect(getBlueLightView().index).toBe(0);
  });

  it("keeps the zone schedule running through Sudden Death", () => {
    updateBlueLight(0);
    gameStore.setState({ isSuddenDeath: true });
    runTicks(0, DWELL_MS + 500, 100);
    expect(getBlueLightView().index).toBe(1);
  });
});

describe("KO reward gate", () => {
  it("pays nothing for a ring-out while the zone is live", () => {
    updateBlueLight(0);
    expect(getRulesetKoRewardMultiplier()).toBe(0);
  });

  it("leaves Classic KO rewards alone", () => {
    deps.getRulesetId = () => "classic";
    updateBlueLight(0);
    expect(getRulesetKoRewardMultiplier()).toBe(1);
  });

  it("leaves KO rewards alone when the arena offered no legal zone", () => {
    deps.getArenaZoneParams = () => ({ ...FLAT_DECK, deckRadius: 6 });
    updateBlueLight(0);
    expect(getRulesetKoRewardMultiplier()).toBe(1);
  });
});

describe("frozen states", () => {
  it("excludes the paused span while preserving full slow-frame schedule deltas", () => {
    let now = runTicks(0, 30000, 50);
    shiftBlueLightTimersBy(10000);
    now += 10050;
    updateBlueLight(now);
    expect(getBlueLightAccrualForTest().runningMs).toBe(30050);
    expect(getBlueLightView().index).toBe(0);
  });

  it("a Solo pause/resume round clock shift does not restart the round", () => {
    // * roundLifecycle.handleSoloPauseOverlay shifts roundStartedAtMs by the paused time.
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    let now = runTicks(0, 30000, 50);
    expect(getBlueLightView().index).toBe(0);
    gameStore.setState({ roundStartedAtMs: 30000 });
    now = runTicks(now, 100, 50);
    expect(getBlueLightView().index).toBe(0); // same zone, not back to a fresh round
    expect(getBlueLightAccrualForTest().runningMs).toBeGreaterThan(30000);
  });

  it("starts a fresh round when the phase re-enters RUNNING", () => {
    let now = runTicks(0, DWELL_MS + 500, 100);
    expect(getBlueLightView().index).toBe(1);
    gameStore.setState({ roundPhase: "podium" });
    updateBlueLight(now);
    expect(getBlueLightView()).toBeNull();
    setRunning();
    updateBlueLight(now + 16);
    expect(getBlueLightView().index).toBe(0);
  });
});

describe("fallbacks", () => {
  it("does nothing under the Classic ruleset", () => {
    deps.getRulesetId = () => "classic";
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    runTicks(0, ACCRUAL_MS * 2, 50);
    expect(getBlueLightView()).toBeNull();
    expect(calls.addScores).toEqual([]);
  });

  it("falls back to Classic when the arena yields no legal zone", () => {
    deps.getArenaZoneParams = () => ({ ...FLAT_DECK, deckRadius: 6 });
    const zone = zoneAt(0);
    placeCart(0, zone.x, zone.z);
    runTicks(0, ACCRUAL_MS * 2, 50);
    expect(getBlueLightView()).toBeNull();
    expect(calls.addScores).toEqual([]);
  });

  it("does nothing when the mode is disabled in config", () => {
    CONFIG.modes.blueLightSpecial.enabled = false;
    runTicks(0, 5000, 50);
    expect(getBlueLightView()).toBeNull();
  });
});

it("restores Friends progress from a host snapshot and continues after migration", async () => {
  const { encodeHostStateSnapshot, decodeHostStateSnapshot } = await import("../../src/netcode/binary.js");
  deps.getZoneSeed = () => 31337;
  updateBlueLight(0);
  updateBlueLight(DWELL_MS);
  const { zoneX, zoneZ } = getBlueLightView();
  placeCart(0, zoneX, zoneZ);
  runTicks(DWELL_MS, ACCRUAL_MS - 50, 50);
  const zone = getZoneWireState();
  const packet = encodeHostStateSnapshot({ seq: 1, tHost: 10000, carts: [], zone });
  const decoded = decodeHostStateSnapshot(packet);
  expect(decoded.zone).toEqual(zone);
  gameStore.setState({ roundPhase: "lobby" });
  setRunning();
  deps.getIsHost = () => false;
  updateBlueLight(100);
  applyZoneWireState([999, ...zone.slice(1)]);
  expect(getBlueLightView().index).toBe(0);
  applyZoneWireState(decoded.zone);
  expect(getBlueLightView()).toMatchObject({ index: 1, zoneX, zoneZ, personalRemainingMs: 50 });
  updateBlueLight(400);
  expect(totalPoints()).toBe(0);
  deps.getIsHost = () => true;
  updateBlueLight(450);
  expect(totalPoints()).toBe(1);
  expect(getZoneWireState()[7]).toBe(2 * ACCRUAL_MS);
});

describe("Friends snapshot loss", () => {
  it.each([0, 1, 2, 3])("recovers the rotation and award for slot %i before promotion", async (slot) => {
    const { encodeHostStateSnapshot, decodeHostStateSnapshot } = await import("../../src/netcode/binary.js");
    deps.getZoneSeed = () => 31337;
    const tick = 25;
    const award = DWELL_MS + ACCRUAL_MS + slot * STAGGER_MS;
    const packets = new Map();
    const start = DWELL_MS - 250;
    updateBlueLight(0, slot);
    for (let t = start; t <= award + tick; t += tick) {
      updateBlueLight(t, slot);
      if (t === DWELL_MS) {
        const { zoneX, zoneZ } = getBlueLightView();
        for (let i = 0; i < 4; i++) placeCart(i, zoneX, zoneZ);
      }
      packets.set(t, encodeHostStateSnapshot({
        seq: t / tick, tHost: t, carts: [], zone: getZoneWireState(),
      }));
    }
    const expected = getBlueLightAccrualForTest();
    const { zoneX, zoneZ } = getBlueLightView();
    expect(totalPoints()).toBe(slot + 1);

    // Reuse the rules engine as a late guest with a separate clock.
    gameStore.setState({ roundPhase: "lobby" });
    updateBlueLight(0, slot);
    setRunning();
    deps.getIsHost = () => false;
    calls.addScores.length = calls.grantCargo.length = 0;
    const receive = t => applyZoneWireState(decodeHostStateSnapshot(packets.get(t)).zone);
    updateBlueLight(10, slot);
    receive(start);
    expect(getBlueLightView().index).toBe(0);
    // Drop the rotation and all updates until one tick before the award.
    updateBlueLight(500, slot);
    receive(award - tick);
    expect(getBlueLightView()).toMatchObject({
      index: 1, zoneX, zoneZ, occupantsMask: 15, personalRemainingMs: tick,
    });
    // Lose the award frame. Deliver the next snapshot twice, then an old one.
    receive(award + tick);
    receive(award + tick);
    receive(award - tick);
    expect(getBlueLightAccrualForTest()).toEqual(expected);
    expect(getBlueLightView().personalRemainingMs).toBe(ACCRUAL_MS - tick);
    expect(calls.addScores).toEqual([]);
    expect(calls.grantCargo).toEqual([]);

    deps.getIsHost = () => true;
    runTicks(500, ACCRUAL_MS - 2 * tick, tick, slot);
    const forSlot = batches => batches.flat().filter(([i]) => i === slot);
    expect(forSlot(calls.addScores)).toEqual([]);
    expect(forSlot(calls.grantCargo)).toEqual([]);
    updateBlueLight(500 + ACCRUAL_MS - tick, slot);
    expect(forSlot(calls.addScores)).toEqual([[slot, 1]]);
    expect(forSlot(calls.grantCargo)).toEqual([[slot, 1]]);
  });
});

describe("Friends promotion before an award", () => {
  it.each([0, 1, 2, 3])("credits slot %i once from its last confirmed progress", async (slot) => {
    const { encodeHostStateSnapshot, decodeHostStateSnapshot } = await import("../../src/netcode/binary.js");
    deps.getZoneSeed = () => 31337;
    updateBlueLight(0, slot);
    const { zoneX, zoneZ } = getBlueLightView();
    placeCart(slot, zoneX, zoneZ);
    const last = ACCRUAL_MS + slot * STAGGER_MS - 25;
    runTicks(0, last, 25, slot);
    const packet = encodeHostStateSnapshot({ seq: last / 25, tHost: last, carts: [], zone: getZoneWireState() });
    gameStore.setState({ roundPhase: "lobby" });
    updateBlueLight(0, slot);
    setRunning();
    deps.getIsHost = () => false;
    updateBlueLight(10, slot);
    applyZoneWireState(decodeHostStateSnapshot(packet).zone);
    updateBlueLight(510, slot);
    expect(getBlueLightView().personalRemainingMs).toBe(25);
    expect(totalPoints()).toBe(0);
    deps.getIsHost = () => true;
    updateBlueLight(534, slot);
    expect(totalPoints()).toBe(0);
    updateBlueLight(535, slot);
    // A delayed pre-promotion packet must not rewind the new host.
    applyZoneWireState(decodeHostStateSnapshot(packet).zone);
    updateBlueLight(560, slot);
    expect(calls.addScores).toEqual([[[slot, 1]]]);
    expect(calls.grantCargo).toEqual([[[slot, 1]]]);
  });
});

describe("guest late-sync recovery (MODE-01)", () => {
  it("skips arena checks on Classic guest frames", () => {
    let reads = 0;
    deps.getRulesetId = () => "classic";
    deps.getIsHost = () => false;
    deps.getArenaZoneParams = () => { reads++; return FLAT_DECK; };
    for (const t of [0, 16, 32, 48]) updateBlueLight(t);
    expect(reads).toBe(0);
    expect(getBlueLightView()).toBeNull();
  });

  it("recovers when a guest enters RUNNING before rulesetId and zoneSeed arrive", () => {
    deps.getZoneSeed = () => 31337;
    updateBlueLight(0);
    updateBlueLight(DWELL_MS + 100);
    const { zoneX, zoneZ } = getBlueLightView();
    const wire = getZoneWireState();

    // Guest starts RUNNING while ruleset/seed are still at lobby defaults.
    resetBlueLightForTest();
    setRunning();
    let guestRuleset = "classic";
    let guestSeed = 0;
    initBlueLight(makeDeps({
      getIsHost: () => false,
      getRulesetId: () => guestRuleset,
      getZoneSeed: () => guestSeed,
    }));
    updateBlueLight(10);
    expect(getBlueLightView()).toBeNull();

    // Ruleset and seed arrive late, then the next host snapshot lands.
    guestRuleset = "blueLightSpecial";
    guestSeed = 31337;
    updateBlueLight(26);
    applyZoneWireState(wire);
    expect(getBlueLightView()).toMatchObject({ index: 1, zoneX, zoneZ });
  });

  it("recovers when a host snapshot arrives before the guest's first RUNNING frame", () => {
    deps.getZoneSeed = () => 42424;
    updateBlueLight(0);
    updateBlueLight(DWELL_MS + 200);
    const { zoneX, zoneZ } = getBlueLightView();
    const wire = getZoneWireState();

    resetBlueLightForTest();
    setRunning();
    initBlueLight(makeDeps({
      getIsHost: () => false,
      getRulesetId: () => "blueLightSpecial",
      getZoneSeed: () => 42424,
    }));
    // Apply wire before any updateBlueLight call in RUNNING.
    applyZoneWireState(wire);
    expect(getBlueLightView()).toMatchObject({ index: 1, zoneX, zoneZ });
  });

  it("re-latches on a guest when zoneSeed transitions from 0 to the room seed", () => {
    deps.getZoneSeed = () => 51515;
    updateBlueLight(0);
    updateBlueLight(DWELL_MS + 300);
    const hostView = getBlueLightView();
    const wire = getZoneWireState();

    resetBlueLightForTest();
    setRunning();
    let guestSeed = 0;
    initBlueLight(makeDeps({
      getIsHost: () => false,
      getRulesetId: () => "blueLightSpecial",
      getZoneSeed: () => guestSeed,
    }));
    updateBlueLight(0);
    updateBlueLight(100);
    guestSeed = 51515;
    applyZoneWireState(wire);
    expect(getBlueLightView()).toMatchObject({
      index: 1,
      zoneX: hostView.zoneX,
      zoneZ: hostView.zoneZ,
    });
  });

  it("recovers when a guest's arena finishes swapping after RUNNING starts without thrashing on fresh hazard wrappers", () => {
    const podiumFloor = (x, z) => x === 0 && z === 0 ? 0.5 : 0;
    const onSurface = () => true;
    deps.getZoneSeed = () => 77777;
    deps.getArenaZoneParams = () => ({
      ...FLAT_DECK,
      hazards: { arenaHalf: 26.4, isOnSurface: onSurface, hasDrivablePodium: true },
    });
    deps.getFloorY = podiumFloor;
    updateBlueLight(0);
    updateBlueLight(DWELL_MS);
    const hostCenter = getBlueLightView();
    const wire = getZoneWireState();
    expect(hostCenter.zoneLabel).toBe("CENTER");

    resetBlueLightForTest();
    setRunning();
    let currentArena = null;
    initBlueLight(makeDeps({
      getIsHost: () => false,
      getZoneSeed: () => 77777,
      getArenaZoneParams: () => currentArena,
      getFloorY: podiumFloor,
    }));
    updateBlueLight(10);
    expect(getBlueLightView()).toBeNull();

    // Arena finishes loading and returns a fresh hazards wrapper every frame (like getLevelHazards).
    currentArena = {
      ...FLAT_DECK,
      hazards: { arenaHalf: 26.4, isOnSurface: onSurface, hasDrivablePodium: true },
    };
    deps.getArenaZoneParams = () => ({
      ...FLAT_DECK,
      hazards: { arenaHalf: 26.4, isOnSurface: onSurface, hasDrivablePodium: true },
    });
    updateBlueLight(26);
    applyZoneWireState(wire);
    expect(getBlueLightView()).toMatchObject({ index: 1, zoneLabel: "CENTER", zoneX: 0, zoneZ: 0 });
    // Next frame with a brand-new hazards wrapper must NOT reset runningMs.
    updateBlueLight(42);
    expect(getBlueLightAccrualForTest().runningMs).toBe(wire[1]);
  });
});

it.each([["circuit", 6], ["cross", 5]])("uses the %s route only in local Solo", (route, count) => {
  initBlueLight(makeDeps({ getSoloRoute: () => route }));
  updateBlueLight(0);
  expect(getBlueLightView()).toMatchObject({ count, remainingMs: ROUND_MS / count });
  runTicks(0, ROUND_MS / count + 100, 50);
  expect(getBlueLightView().index).toBe(1);
});
it("ignores Solo route settings with a shared room seed", () => {
  initBlueLight(makeDeps({ getSoloRoute: () => "cross", getZoneSeed: () => 123 }));
  updateBlueLight(0);
  expect(getBlueLightView().count).toBe(3);
});

function roofArena() {
  return {
    spawnRingRadius: CONFIG.cart.spawnRingRadiusByLevel.rooftop,
    spawnAngleOffset: CONFIG.cart.spawnAngleOffsetByLevel.rooftop,
    innerRadius: 0,
    deckRadius: CONFIG.record.radius,
    hazards: getLevelHazards(),
  };
}

it("keeps the seeded Friends roof route, previews the bank and scores across its ramp and crest", () => {
  setLevelHazards(getNightShiftBlockoutHazards(), "rooftop");
  try {
    initBlueLight(makeDeps({ getArenaZoneParams: roofArena, getFloorY: sampleZoneFloorY, getZoneSeed: () => 1 }));
    updateBlueLight(0);
    const radius = CONFIG.modes.blueLightSpecial.radiusM;
    const distance = roofArena().spawnRingRadius * CONFIG.modes.blueLightSpecial.candidateRingFraction;
    expect(getBlueLightView().zoneZ).toBeCloseTo(distance);
    expect(distance - radius).toBeGreaterThan(FAN_PULL_RADIUS);
    updateBlueLight(DWELL_MS - 1000);
    const preview = getBlueLightView();
    expect(preview.nextX).toBeCloseTo(-distance);
    expect(preview.nextY).toBeGreaterThan(1);
    expect(preview.nextY).toBe(sampleZoneFloorY(preview.nextX, preview.nextZ));
    for (const [slot, x] of [[0, -29], [1, -19]]) {
      placeCart(slot, x, 0, sampleZoneFloorY(x, 0) + .4);
    }
    runTicks(DWELL_MS, ACCRUAL_MS + STAGGER_MS + 100, 50);
    expect(getBlueLightView()).toMatchObject({ zoneLabel: "W", personalInside: true });
    expect(totalPoints()).toBe(2);
  } finally {
    setLevelHazards(null);
  }
});

it.each([["standard", 3], ["cross", 5], ["circuit", 6], ["Lockdown", 5]])(
  "previews the Night Shift fan, scores on the grille and rotates away in %s", (route, count) => {
    setLevelHazards(getNightShiftBlockoutHazards(), "rooftop");
    try {
      initBlueLight(makeDeps({
        getArenaZoneParams: roofArena, getFloorY: sampleZoneFloorY,
        getSoloRoute: () => route, getPatrol: () => route === "Lockdown" ? UNAUTHORIZED_BREAK[4].patrol : null,
      }));
      const index = Math.floor(count / 2), dwell = ROUND_MS / count;
      const warning = runTicks(0, dwell * index - 1000, 100);
      expect(getBlueLightView()).toMatchObject({ nextLabel: "FAN", nextX: 0, nextZ: 0, nextY: 0 });
      runTicks(warning, 1000, 50);
      placeCart(0, 0, 0, .4);
      placeCart(1, 7, 0, .4);
      placeCart(2, 9, 0, .4);
      const now = runTicks(index * dwell, ACCRUAL_MS + STAGGER_MS + 100, 50);
      expect(getBlueLightView()).toMatchObject({ index, count, zoneLabel: "FAN", zoneX: 0, zoneZ: 0, personalInside: true });
      expect(totalPoints()).toBe(2);
      runTicks(now, (index + 1) * dwell - now + 100, 100);
      expect(getBlueLightView().zoneLabel).not.toBe("FAN");
    } finally {
      setLevelHazards(null);
    }
  },
);

it("keeps the Lockdown patrol clear of the banks and edge with one deliberate fan stop", () => {
  const patrol = UNAUTHORIZED_BREAK[4].patrol, r = CONFIG.modes.blueLightSpecial.radiusM;
  const { arenaHalf, boxKeepOuts, acLaunchers, sampleFloorY } = getNightShiftBlockoutHazards();
  patrol.forEach(([x, z], i) => {
    expect(Math.max(Math.abs(x), Math.abs(z)) + r).toBeLessThan(arenaHalf);
    for (const box of boxKeepOuts) expect(Math.abs(x-box.x) > box.hx+r || Math.abs(z-box.z) > box.hz+r).toBe(true);
    if (i === 2) expect([x, z]).toEqual([0, 0]);
    else for (const vent of acLaunchers) expect(Math.hypot(x-vent.x, z-vent.z) - r).toBeGreaterThanOrEqual(FAN_PULL_RADIUS + 1);
    for (let a = 0; a < 2*Math.PI; a += Math.PI/64) {
      expect(sampleFloorY(x+r*Math.sin(a), z+r*Math.cos(a))).toBe(0);
    }
    if (i) expect(Math.hypot(x-patrol[i-1][0], z-patrol[i-1][1])).toBeGreaterThan(2*r);
  });
  initBlueLight(makeDeps({ getPatrol: () => patrol }));
  updateBlueLight(0);
  expect(getBlueLightView()).toMatchObject({ count: 5, zoneX: 0, zoneZ: 19, remainingMs: ROUND_MS / 5 });
  runTicks(0, ROUND_MS / 5 + 100, 50);
  expect(getBlueLightView()).toMatchObject({ index: 1, zoneX: -16 });
});
it("ignores a patrol with a shared room seed", () => {
  initBlueLight(makeDeps({ getPatrol: () => [[1, 1], [9, 9]], getZoneSeed: () => 123 }));
  updateBlueLight(0);
  expect(getBlueLightView().count).toBe(3);
});
