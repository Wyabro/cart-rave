// @vitest-environment happy-dom
//
// Run-7 2e residual: non-host snapGaps* / prediction hold used wall time at
// onmessage. A hitchy Intel client inflated gaps and false-tripped hold while
// the host kept 40Hz. Gaps prefer snapshot tHost (host send cadence).
import { describe, it, expect, beforeEach } from "vitest";
import { MSG } from "../../shared/protocol.js";
import { getRoundClockNowMs } from "../../src/roundClock.js";
import {
  getLastSnapshotArrivalGapMs,
  consumeSnapshotArrivalGapMs,
  getLatestSnap,
  getNetFlowStats,
  getSnapshotSilenceMs,
  __netcodeTestHooks as hooks,
} from "../../src/netcode.js";

describe("snapshot arrival host-domain (2e)", () => {
  beforeEach(() => {
    hooks.resetNetState();
    hooks.resetNetFlowStatsForTest();
    hooks.setHostStateForTest({ isHost: false, youConnId: "c1", netSlots: [] });
  });

  it("counts inter-arrival gaps from tHost (client wall delay does not inflate)", () => {
    // * Steady 25ms host cadence — gap must stay 25 even if wall time between
    // * note* calls is large (client stall then burst process).
    hooks.noteSnapshotArrivalForTest(1_000_000);
    hooks.noteSnapshotArrivalForTest(1_000_025);

    const flow = getNetFlowStats();
    expect(getLastSnapshotArrivalGapMs()).toBe(25);
    expect(flow.snapGapsOver100).toBe(0);
    expect(flow.snapGapMaxMs).toBe(25);
    expect(flow.snapCount).toBe(1);
  });

  it("records a real host send stall as a large tHost gap", () => {
    hooks.noteSnapshotArrivalForTest(2_000_000);
    hooks.noteSnapshotArrivalForTest(2_000_800); // 800ms host silence
    expect(getLastSnapshotArrivalGapMs()).toBe(800);
    expect(getNetFlowStats().snapGapsOver100).toBe(1);
    expect(getNetFlowStats().snapGapMaxMs).toBe(800);
  });

  it("keeps a host stall for one reconcile even when a healthy snapshot arrives in the same frame", () => {
    hooks.setHostIdForTest("host");
    const start = getRoundClockNowMs();
    const send = (seq, ms, sender = "host") => hooks.dispatchP2P(
      { type: MSG.hostTransform, tHost: start + ms, seq, carts: [] }, sender,
    );
    send(1, 0);
    expect(consumeSnapshotArrivalGapMs()).toBe(0);
    send(2, 700);
    send(3, 725);
    send(3, 2000); // Duplicate sequence.
    send(4, 3000, "old-host");
    expect(getLatestSnap()?.seq).toBe(3);
    expect(getLastSnapshotArrivalGapMs()).toBe(25);
    expect(getNetFlowStats().snapGapMaxMs).toBe(700);
    expect(consumeSnapshotArrivalGapMs()).toBe(700);
    expect(consumeSnapshotArrivalGapMs()).toBe(0);
    expect(getLastSnapshotArrivalGapMs()).toBe(25);
    send(4, 750);
    expect(consumeSnapshotArrivalGapMs()).toBe(25);
  });

  it("does not sum healthy host intervals during a guest stall", () => {
    for (let n = 0; n < 25; n++) hooks.noteSnapshotArrivalForTest(2_000_000 + n * 25);
    expect(consumeSnapshotArrivalGapMs()).toBe(25);
    expect(getNetFlowStats().snapGapsOver100).toBe(0);
  });

  it("resets the gap and its clock anchor only on an accepted rematch spawn", () => {
    hooks.bufferState(1000, 4, []);
    hooks.noteSnapshotArrivalForTest(1000);
    hooks.noteSnapshotArrivalForTest(1700);
    hooks.applyHostSpawnSnapshot({ seq: 3, tHost: 1750, carts: [] });
    expect(consumeSnapshotArrivalGapMs()).toBe(700);
    hooks.noteSnapshotArrivalForTest(2400);
    hooks.applyHostSpawnSnapshot({ seq: 5, tHost: 2450, carts: [] });
    expect(consumeSnapshotArrivalGapMs()).toBe(0);
    hooks.noteSnapshotArrivalForTest(4500);
    expect(consumeSnapshotArrivalGapMs()).toBe(0);
    hooks.noteSnapshotArrivalForTest(4525);
    expect(consumeSnapshotArrivalGapMs()).toBe(25);
  });

  it("ignores non-positive tHost jumps (reorder / epoch)", () => {
    hooks.noteSnapshotArrivalForTest(3_000_100);
    hooks.noteSnapshotArrivalForTest(3_000_050); // went backwards — ignored
    expect(getNetFlowStats().snapCount).toBe(0);
    hooks.noteSnapshotArrivalForTest(3_000_125);
    // * lastTHost stayed 3_000_100; gap to 125 = 25.
    expect(getLastSnapshotArrivalGapMs()).toBe(25);
    expect(getNetFlowStats().snapCount).toBe(1);
  });

  it("does not report silence on the host peer", () => {
    hooks.setHostStateForTest({ isHost: true });
    hooks.noteSnapshotArrivalForTest(4_000_000);
    expect(getSnapshotSilenceMs()).toBe(0);
  });

  it("a 200ms host tHost gap exceeds holdAfterSnapGapMs (150) for skip/hold gates", () => {
    hooks.noteSnapshotArrivalForTest(4_100_000);
    hooks.noteSnapshotArrivalForTest(4_100_200);
    expect(getLastSnapshotArrivalGapMs()).toBe(200);
    expect(getLastSnapshotArrivalGapMs()).toBeGreaterThan(150);
  });
});
