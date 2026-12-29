// @vitest-environment happy-dom
// happy-dom: gameLoop.js transitively imports nipplejs (via touchControls), which
// touches `window` at module load; the default node environment throws on import.
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import * as Netcode from "../../src/netcode.js";
import {
  runGameLoop,
  runPhysicsStep,
  createGameLoopState,
  resetReconciliationState,
} from "../../src/gameLoop.js";
// * CHUNK-MEMBER-1 L1: counters live on the analytics leaf, not gameLoop exports.
import {
  recordMatchFrameForTelemetry,
  resetMatchFrameTelemetry,
  getMatchFrameTelemetry,
} from "../../src/analytics/matchFrameTelemetry.js";

// * Drive the rAF game loop deterministically: the loop self-schedules via
// * requestAnimationFrame, so we capture the scheduled step and invoke it by hand
// * one frame at a time. This exercises the unrecoverable-error circuit breaker
// * without a real Rapier crash (which can't be reproduced on demand).
describe("gameLoop resilience — circuit breaker", () => {
  /** @type {((now: number) => void)[]} */
  let scheduled;
  let originalRaf;

  function tick(now) {
    const cb = scheduled.pop();
    scheduled = [];
    cb(now);
  }

  const WASM_POISON = "recursive use of an object detected which would lead to unsafe aliasing in rust";

  beforeEach(() => {
    scheduled = [];
    originalRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => {
      scheduled.push(cb);
      return scheduled.length;
    };
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
  });

  it("bails to menu exactly once on an unrecoverable wasm error, and keeps the outer loop alive", () => {
    const onFatalError = vi.fn();
    const onStepError = vi.fn();
    const onFrame = vi.fn(() => {
      throw new Error(WASM_POISON);
    });

    runGameLoop(createGameLoopState(), {
      shouldSkipTiming: () => false,
      onFrame,
      onStepError,
      onFatalError,
    });

    // Three consecutive poisoned frames.
    tick(16);
    tick(32);
    tick(48);

    // Fatal handler fires once (not on every re-throw — that was the beacon-flood bug).
    expect(onFatalError).toHaveBeenCalledTimes(1);
    // Unrecoverable errors never route through the recoverable onStepError path.
    expect(onStepError).not.toHaveBeenCalled();
    // Outer rAF stays alive so the menu (post-bail) still animates.
    expect(scheduled.length).toBe(1);
  });

  it("treats a transient error as recoverable — onStepError each frame, never fatal", () => {
    const onFatalError = vi.fn();
    const onStepError = vi.fn();
    const onFrame = vi.fn(() => {
      throw new Error("transient cosmetic glitch");
    });

    runGameLoop(createGameLoopState(), {
      shouldSkipTiming: () => false,
      onFrame,
      onStepError,
      onFatalError,
    });

    tick(16);
    tick(32);

    expect(onStepError).toHaveBeenCalledTimes(2);
    expect(onFatalError).not.toHaveBeenCalled();
    expect(scheduled.length).toBe(1);
  });

  it("escalates a sustained streak of transient errors to fatal", () => {
    const onFatalError = vi.fn();
    const onStepError = vi.fn();
    const onFrame = vi.fn(() => {
      throw new Error("transient cosmetic glitch");
    });

    runGameLoop(createGameLoopState(), {
      shouldSkipTiming: () => false,
      onFrame,
      onStepError,
      onFatalError,
    });

    // 60th consecutive throw trips the streak ceiling (MAX_STEP_ERROR_STREAK).
    for (let i = 1; i <= 60; i += 1) tick(i * 16);

    expect(onStepError).toHaveBeenCalledTimes(59);
    expect(onFatalError).toHaveBeenCalledTimes(1);
  });

  it("a clean frame resets the tripwire so a later fault can trip fresh", () => {
    const onFatalError = vi.fn();
    let shouldThrow = true;
    const onFrame = vi.fn(() => {
      if (shouldThrow) throw new Error(WASM_POISON);
    });

    runGameLoop(createGameLoopState(), {
      shouldSkipTiming: () => false,
      onFrame,
      onFatalError,
    });

    tick(16); // fatal #1
    shouldThrow = false;
    tick(32); // clean frame — clears fatalHandled
    shouldThrow = true;
    tick(48); // fatal #2 (must fire again, not be suppressed by the earlier handling)

    expect(onFatalError).toHaveBeenCalledTimes(2);
  });

  it("a menu/overlay frame (shouldSkipTiming) resets the tripwire without running onFrame", () => {
    const onFatalError = vi.fn();
    const onFrame = vi.fn(() => {
      throw new Error(WASM_POISON);
    });
    let skip = false;

    runGameLoop(createGameLoopState(), {
      shouldSkipTiming: () => skip,
      onFrame,
      onFatalError,
    });

    tick(16); // fatal #1
    skip = true;
    tick(32); // menu frame — onFrame not called, tripwire reset
    expect(onFrame).toHaveBeenCalledTimes(1);
    skip = false;
    tick(48); // fatal #2 fires fresh after the reset
    expect(onFatalError).toHaveBeenCalledTimes(2);
  });
});

describe("gameLoop resilience — resume guard (tab-focus stutter)", () => {
  /** @type {((now: number) => void)[]} */
  let scheduled;
  let originalRaf;

  function tick(now) {
    const cb = scheduled.pop();
    scheduled = [];
    cb(now);
  }

  beforeEach(() => {
    scheduled = [];
    originalRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => {
      scheduled.push(cb);
      return scheduled.length;
    };
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
  });

  it("drops the debt on a long stall instead of replaying it as a catch-up burst", () => {
    /** @type {{ dt: number, acc: number }[]} */
    const frames = [];
    const state = createGameLoopState();
    runGameLoop(state, {
      shouldSkipTiming: () => false,
      onFrame: (ctx) => {
        // Capture accumulator AFTER the loop's dt bookkeeping (onFrame runs post-bump).
        frames.push({ dt: ctx.dt, acc: +state.accumulator.toFixed(4) });
      },
    });

    state.lastT = 1000; // known baseline (bypass the performance.now() seed)
    tick(1016); // +16ms — normal frame
    tick(6016); // +5000ms gap — resume guard must fire
    tick(6032); // +16ms — normal cadence resumes

    expect(frames[0].dt).toBeCloseTo(0.016, 3);
    expect(frames[0].acc).toBeCloseTo(0.016, 3);

    // Resume frame: dt forced to 0 and the ~5s of debt dropped (not clamped to 50ms
    // and replayed — that would leave acc ≈ 0.066 and burst physics substeps).
    expect(frames[1].dt).toBe(0);
    expect(frames[1].acc).toBe(0);

    // Next frame is a clean 16ms again.
    expect(frames[2].dt).toBeCloseTo(0.016, 3);
    expect(frames[2].acc).toBeCloseTo(0.016, 3);
  });

  it("treats a merely-slow frame (below the resume threshold) as normal, clamped time", () => {
    /** @type {{ dt: number }[]} */
    const frames = [];
    const state = createGameLoopState();
    runGameLoop(state, {
      shouldSkipTiming: () => false,
      onFrame: (ctx) => frames.push({ dt: ctx.dt }),
    });

    state.lastT = 1000;
    tick(1200); // +200ms — a bad hitch but below RESUME_GAP_S (250ms): clamp, don't reset
    expect(frames[0].dt).toBeCloseTo(0.05, 3); // clamped to the 50ms ceiling, not zeroed
  });

  it("keeps the sim stepping on a chronically slow device (every frame over the gap)", () => {
    // * The NET-2 "welded to spawn" mechanism: a SwiftShader/overloaded client renders every
    // * frame slower than RESUME_GAP_S. Zeroing the accumulator on each of those frames means
    // * no physics substep — and non-host input sampling lives inside the substep loop — so
    // * the player can never move. Only the FIRST over-gap frame may be treated as a resume.
    /** @type {{ dt: number, acc: number }[]} */
    const frames = [];
    const state = createGameLoopState();
    runGameLoop(state, {
      shouldSkipTiming: () => false,
      onFrame: (ctx) => frames.push({ dt: ctx.dt, acc: +state.accumulator.toFixed(4) }),
    });

    state.lastT = 1000;
    tick(1300); // +300ms — first over-gap frame: genuine resume (debt dropped)
    tick(1600); // +300ms — second consecutive: chronic slowness, must step
    tick(1900); // +300ms — third: still stepping
    expect(frames[0].dt).toBe(0);
    expect(frames[0].acc).toBe(0);
    expect(frames[1].dt).toBeCloseTo(0.05, 3); // clamped, NOT zeroed
    expect(frames[1].acc).toBeCloseTo(0.05, 3); // accumulator grows → substeps will run
    expect(frames[2].dt).toBeCloseTo(0.05, 3);
    expect(frames[2].acc).toBeCloseTo(0.1, 3);
  });

  it("a normal frame re-arms the resume guard for the next genuine pause", () => {
    /** @type {{ dt: number }[]} */
    const frames = [];
    const state = createGameLoopState();
    runGameLoop(state, {
      shouldSkipTiming: () => false,
      onFrame: (ctx) => frames.push({ dt: ctx.dt }),
    });

    state.lastT = 1000;
    tick(1300); // over-gap #1 → resume (dt 0)
    tick(1316); // normal 16ms frame → streak reset
    tick(6316); // +5s pause → must be treated as a fresh resume again
    expect(frames[0].dt).toBe(0);
    expect(frames[1].dt).toBeCloseTo(0.016, 3);
    expect(frames[2].dt).toBe(0);
  });
});

describe("gameLoop hidden-host frame driver", () => {
  /** @type {Map<number, (now: number) => void>} */
  let scheduled;
  let nextRafId;
  let originalRaf;
  let originalCancelRaf;
  let originalMessageChannel;
  let pumpMessages;
  let hidden;

  beforeEach(() => {
    vi.useFakeTimers();
    scheduled = new Map();
    nextRafId = 1;
    originalRaf = globalThis.requestAnimationFrame;
    originalCancelRaf = globalThis.cancelAnimationFrame;
    originalMessageChannel = globalThis.MessageChannel;
    pumpMessages = [];
    globalThis.requestAnimationFrame = (cb) => {
      const id = nextRafId;
      nextRafId += 1;
      scheduled.set(id, cb);
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => {
      scheduled.delete(id);
    };
    globalThis.MessageChannel = class {
      constructor() {
        this.port1 = { onmessage: null, close: vi.fn() };
        this.port2 = {
          postMessage: () => {
            pumpMessages.push(() => this.port1.onmessage?.());
          },
          close: vi.fn(),
        };
      }
    };
    hidden = false;
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancelRaf;
    globalThis.MessageChannel = originalMessageChannel;
  });

  it("cancels rAF before pumping and restores exactly one rAF on visibility", () => {
    const onFrame = vi.fn();
    const driver = runGameLoop(createGameLoopState(), {
      shouldPumpWhileHidden: () => true,
      shouldSkipTiming: () => false,
      onFrame,
    });

    expect(scheduled.size).toBe(1);
    hidden = true;
    driver.refresh();
    expect(scheduled.size).toBe(0);
    expect(driver.isPumping()).toBe(true);

    vi.advanceTimersByTime(17);
    pumpMessages.shift()();
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(driver.getPumpTickCount()).toBe(1);
    expect(scheduled.size).toBe(0);

    hidden = false;
    driver.refresh();
    expect(driver.isPumping()).toBe(false);
    expect(scheduled.size).toBe(1);
  });

  it("stops pumping after hidden authority is lost", () => {
    let isHost = true;
    const driver = runGameLoop(createGameLoopState(), {
      shouldPumpWhileHidden: () => isHost,
      shouldSkipTiming: () => false,
      onFrame: vi.fn(),
    });

    hidden = true;
    driver.refresh();
    vi.advanceTimersByTime(17);
    pumpMessages.shift()();
    expect(driver.isPumping()).toBe(true);

    isHost = false;
    vi.advanceTimersByTime(17);
    pumpMessages.shift()();
    expect(driver.isPumping()).toBe(false);
    expect(scheduled.size).toBe(1);
  });

  it("does not pump while the hidden predicate is false", () => {
    const driver = runGameLoop(createGameLoopState(), {
      shouldPumpWhileHidden: () => false,
      shouldSkipTiming: () => false,
      onFrame: vi.fn(),
    });

    hidden = true;
    driver.refresh();
    expect(driver.isPumping()).toBe(false);
    expect(driver.getPumpTickCount()).toBe(0);
    expect(scheduled.size).toBe(1);
  });

  it("starts pumping when a live phase begins while the tab is already hidden", () => {
    let livePhase = false;
    const driver = runGameLoop(createGameLoopState(), {
      shouldPumpWhileHidden: () => livePhase,
      shouldSkipTiming: () => false,
      onFrame: vi.fn(),
    });

    hidden = true;
    driver.refresh();
    expect(driver.isPumping()).toBe(false);

    livePhase = true;
    driver.refresh();
    expect(driver.isPumping()).toBe(true);
    expect(scheduled.size).toBe(0);
  });

  it("defers pump wakeup with setTimeout instead of spinning postMessage when elapsed < 16.67ms", () => {
    const onFrame = vi.fn();
    const driver = runGameLoop(createGameLoopState(), {
      shouldPumpWhileHidden: () => true,
      shouldSkipTiming: () => false,
      onFrame,
    });

    hidden = true;
    driver.refresh();
    expect(pumpMessages.length).toBe(1);

    // Fire onmessage immediately at t=0 (0ms elapsed < 16.67ms):
    // must NOT post another MessageChannel message synchronously (no busy-spin).
    pumpMessages.shift()();
    expect(onFrame).toHaveBeenCalledTimes(0);
    expect(pumpMessages.length).toBe(0);

    // Before 17ms elapses, no wakeup message has posted yet.
    vi.advanceTimersByTime(16);
    expect(pumpMessages.length).toBe(0);

    // At 17ms, setTimeout fires and posts the next wakeup, which steps once.
    vi.advanceTimersByTime(1);
    expect(pumpMessages.length).toBe(1);
    pumpMessages.shift()();
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(pumpMessages.length).toBe(0);

    // Stopping the pump cancels the pending setTimeout so no orphan message posts.
    hidden = false;
    driver.refresh();
    vi.advanceTimersByTime(100);
    expect(pumpMessages.length).toBe(0);
  });
});

describe("match frame telemetry (FREEZE-TELEMETRY-1)", () => {
  it("tracks the max frame and over-33ms count, ignoring resume frames", () => {
    resetMatchFrameTelemetry();
    recordMatchFrameForTelemetry(50, false);
    recordMatchFrameForTelemetry(10, false);
    recordMatchFrameForTelemetry(999, true); // resume — must not count as a freeze

    expect(getMatchFrameTelemetry()).toEqual({ maxFrameMs: 50, framesOver33: 1 });
  });

  it("resets to zero", () => {
    recordMatchFrameForTelemetry(500, false);
    resetMatchFrameTelemetry();

    expect(getMatchFrameTelemetry()).toEqual({ maxFrameMs: 0, framesOver33: 0 });
  });
});

describe("non-host reconcile trace", () => {
  afterEach(() => {
    delete window.__ccDiagActive;
    resetReconciliationState();
  });

  it.each([false, true])("drops stale inputs once after a host stall and queued updates (missing pose: %s)", (missing) => {
    const hooks = Netcode.__netcodeTestHooks;
    hooks.resetNetState();
    Netcode.resetClientPredictionState();
    resetReconciliationState();
    const p = { x: 0, y: 1, z: 0 };
    const q = { x: 0, y: 0, z: 0, w: 1 };
    const cart = {
      body: { translation: () => p, rotation: () => q },
      prevPosition: { ...p }, prevRotation: { ...q },
    };
    const state = createGameLoopState();
    const replay = vi.fn();
    const frame = () => runPhysicsStep(state, {
      getNetSlots: () => [{ kind: "human" }], getLocalSlotIndex: () => 0, getLocalCart: () => cart,
      isHost: () => false, shouldUseClientPrediction: () => true, getHostMigrationFreezeUntilMs: () => 0,
      updateRemoteCartNetTargets() {}, syncRemoteCartBodiesForPrediction() {},
      getRoundState: () => ({ phase: "running" }), getLatestSnap: Netcode.getLatestSnap,
      prunePendingInputs: Netcode.prunePendingInputs, getPendingInputs: Netcode.getPendingInputs,
      applySnapshotToCartBody: (_, s) => { p.x = s.p[0]; },
      getAllCartsRef: () => [cart], getSimulationCallbacks: () => ({}), runFixedPhysicsStep: replay,
      CONFIG: { fixedTimeStep: 1 / 60, maxSubsteps: 2, net: { prediction: { skipReplayAfterSnapGapMs: 500 } } },
      netcode: Netcode,
    }, { now: performance.now(), dt: .007 });
    const receive = (seq, stamp, omitLocal = false) => {
      hooks.bufferState(stamp, seq, [omitLocal ? null : { p: [seq, 1, 0], ackSeq: 0 }]);
      hooks.noteSnapshotArrivalForTest(stamp);
    };
    try {
      receive(1, 10000);
      frame();
      for (let i = 1; i <= 6; i++) hooks.pushPendingInputForTest(i, i * 16, { throttle: 1 });
      receive(2, 10700, missing);
      if (missing) frame();
      receive(3, 10725);
      expect(Netcode.getLastSnapshotArrivalGapMs()).toBe(25);
      frame();
      expect(p.x).toBe(3);
      expect(replay).not.toHaveBeenCalled();
      expect(Netcode.getPendingInputs()).toHaveLength(0);
      expect(Netcode.getNetFlowStats().reconcileReplaySkips).toBe(1);
      hooks.pushPendingInputForTest(7, 800, { throttle: -1 });
      receive(4, 10750);
      frame();
      frame();
      expect(replay).toHaveBeenCalledTimes(1);
      expect(replay.mock.calls[0][0].localInputOverride.throttle).toBe(-1);
      expect(Netcode.getNetFlowStats().reconcileReplaySkips).toBe(1);
    } finally {
      hooks.resetNetState();
      Netcode.resetClientPredictionState();
    }
  });

  it.each([
    { context: "live hit", smooth: true },
    { context: "diagnostics off", diag: false, smooth: true },
    { context: "two hits 50 ms apart", doubleHit: true, gap: 25, smooth: true },
    { context: "opposite velocity", lv: [18.2, -1.4, -59.9], smooth: false },
    { context: "sideways velocity", lv: [80, 0, 0], smooth: false },
    { context: "insufficient travel", lv: [18.2, -1.4, 40], smooth: false },
    { context: "stale snapshot", gap: 220, smooth: false },
  ])("smooths only a fresh launch supported by replay travel ($context)", ({
    diag = true, doubleHit = false, lv = [18.2, -1.4, 59.9], gap = 31, smooth,
  }) => {
    resetReconciliationState();
    window.__ccDiagActive = diag;
    // Reproduced on Sundial at 50 ms each way. The guest was still going
    // backwards when the authoritative hit arrived with nine inputs pending.
    // At 100 ms each way the double hit moved the cart 6.52 m. Only 4.53 m
    // of that movement was replay, even with the full 12-step budget.
    const start = doubleHit ? { x: .967, y: 2.36, z: -1.567 } : { x: -5, y: 1.8, z: -3.4 };
    const host = doubleHit ? { x: .387, y: 3.094, z: .483 } : { x: -1.5, y: 2, z: 2.8 };
    const corrected = doubleHit ? { x: 1.425, y: 3.154, z: 4.888 } : { x: .7, y: 1.5, z: 10.3 };
    let p = start;
    const cart = {
      body: { translation: () => p, rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) },
      prevPosition: { ...p }, prevRotation: { x: 0, y: 0, z: 0, w: 1 },
    };
    const snap = { seq: 1, carts: [{
      p: [host.x, host.y, host.z], lv: doubleHit ? [-6.585, .995, 24.924] : lv, ackSeq: 1,
    }] };
    const pending = Array.from({ length: doubleHit ? 15 : 9 }, (_, i) => ({ seq: 2 + i, tClient: i * 16, input: {} }));
    const note = vi.fn();
    let elapsed = 0;
    const timing = vi.fn();
    const replay = vi.fn(() => { p = corrected; elapsed += .5; });
    const deps = {
      getNetSlots: () => [{ kind: "human" }], getLocalSlotIndex: () => 0, getLocalCart: () => cart,
      isHost: () => false, shouldUseClientPrediction: () => true, getHostMigrationFreezeUntilMs: () => 0,
      updateRemoteCartNetTargets() {}, syncRemoteCartBodiesForPrediction() {}, prunePendingInputs() {},
      getRoundState: () => ({ phase: "running" }), getLatestSnap: () => snap,
      applySnapshotToCartBody: () => { p = host; },
      getPendingInputs: () => pending, getAllCartsRef: () => [cart], getSimulationCallbacks: () => ({}),
      runFixedPhysicsStep: replay,
      CONFIG: { fixedTimeStep: 1 / 60, maxSubsteps: 2, net: { prediction: { reconcileReplayMaxSteps: 12, maxCorrectionM: 6 } } },
      netcode: { getSnapshotSilenceMs: () => 0, getLastSnapshotArrivalGapMs: () => gap,
        noteReconcileError: note, noteReconcileReplayTiming: timing },
    };
    const state = createGameLoopState();
    const timer = vi.spyOn(performance, "now").mockImplementation(() => elapsed);
    try {
      runPhysicsStep(state, deps, { now: 1000, dt: .007 });
    } finally {
      timer.mockRestore();
    }
    if (diag) {
      expect(timing).toHaveBeenCalledWith(expect.objectContaining({
        replayMs: doubleHit ? 6 : 4.5, replayedInputs: doubleHit ? 12 : 9,
        deferredInputs: doubleHit ? 3 : 0, snapSeq: 1,
      }));
      expect(note.mock.calls[0][2].replayMs).toBe(elapsed);
    } else {
      expect(timing).not.toHaveBeenCalled();
    }
    expect(replay).toHaveBeenCalledTimes(doubleHit ? 12 : 9);
    expect(p).toEqual(corrected);
    expect(note.mock.calls[0][0]).toBeGreaterThan(doubleHit ? 6.5 : 14);
    expect(note.mock.calls[0][1]).toBe(true);
    if (!smooth) {
      expect(cart._reconcileVisOffset).toMatchObject({ x: 0, y: 0, z: 0, catchupLeft: 0 });
      expect(note.mock.calls[0][2].launchCatchupMs).toBeUndefined();
      return;
    }
    expect(p.z + cart._reconcileVisOffset.z).toBeCloseTo(start.z);
    expect(p.x + cart._reconcileVisOffset.x).toBeCloseTo(start.x);
    if (diag) expect(note.mock.calls[0][2].launchCatchupMs).toBeGreaterThan(0);

    // A fresh ordinary snapshot during catch-up must not re-clamp to 6 m.
    snap.seq++;
    runPhysicsStep(state, deps, { now: 1007, dt: .007 });
    expect(p.z + cart._reconcileVisOffset.z).toBeCloseTo(start.z);
    // A long gap still resets the visual and skips prediction.
    timing.mockClear();
    deps.netcode.getLastSnapshotArrivalGapMs = () => 700;
    snap.seq++;
    runPhysicsStep(state, deps, { now: 1014, dt: .001 });
    expect(timing).not.toHaveBeenCalled();
    if (diag) expect(note.mock.calls.at(-1)[2]).toMatchObject({ skipReplay: true, replayMs: 0 });
    expect(cart._reconcileVisOffset.z).toBe(0);
    expect(cart._reconcileVisOffset.catchupLeft).toBe(0);
  });

  it.each([
    { label: "queued updates", seq: 591, gap: 39, smooth: true },
    { label: "single update", seq: 576, gap: 39, smooth: false },
    { label: "new input acknowledgement", seq: 591, gap: 39, ackSeq: 816, smooth: true },
    { label: "reverse travel", seq: 591, gap: 39, velocity: 12.866, smooth: false },
    { label: "mostly sideways travel", seq: 591, gap: 39, lateral: 50, smooth: false },
    { label: "stale updates", seq: 591, gap: 220, smooth: false },
    { label: "new epoch", seq: 591, gap: 39, reset: true, smooth: false },
  ])("uses confirmed host travel down the Sundial ramp ($label)", ({
    seq, gap, reset, smooth, ackSeq = 815, velocity = -12.866, lateral = 0,
  }) => {
    resetReconciliationState();
    window.__ccDiagActive = true;
    let p = { x: 0, y: 3.2, z: 25.8 };
    const cart = {
      body: { translation: () => p, rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) },
      prevPosition: { ...p }, prevRotation: { x: 0, y: 0, z: 0, w: 1 },
    };
    // The host advanced 16 snapshots in 20 ms of guest time with the same
    // input acknowledgement. The cart slowed as it landed on the deck.
    let snap = { seq: 575, carts: [{ p: [0, 3, 25.4], lv: [0, -8, -23], ackSeq: 815 }] };
    const pending = Array.from({ length: 10 }, (_, i) => ({ seq: 816 + i, tClient: i * 16, input: {} }));
    const note = vi.fn();
    const deps = {
      getNetSlots: () => [{ kind: "human" }], getLocalSlotIndex: () => 0, getLocalCart: () => cart,
      isHost: () => false, shouldUseClientPrediction: () => true, getHostMigrationFreezeUntilMs: () => 0,
      updateRemoteCartNetTargets() {}, syncRemoteCartBodiesForPrediction() {}, prunePendingInputs() {},
      getRoundState: () => ({ phase: "running" }), getLatestSnap: () => snap,
      applySnapshotToCartBody: () => { const [x, y, z] = snap.carts[0].p; p = { x, y, z }; },
      getPendingInputs: () => pending, getAllCartsRef: () => [cart], getSimulationCallbacks: () => ({}),
      runFixedPhysicsStep: () => { p = snap.seq === 575 ? { x: 0, y: 1.6, z: 21.9 } : { x: 0, y: .375, z: 10.27 }; },
      CONFIG: { fixedTimeStep: 1 / 60, maxSubsteps: 2, net: { prediction: { maxCorrectionM: 6, reconcileReplayMaxSteps: 12 } } },
      netcode: { getSnapshotSilenceMs: () => 0, getLastSnapshotArrivalGapMs: () => snap.seq === 575 ? 27 : gap, noteReconcileError: note },
    };
    const state = createGameLoopState();
    runPhysicsStep(state, deps, { now: 1000, dt: .007 });
    if (reset) resetReconciliationState();
    p = { x: 0, y: 1.41, z: 21.275 };
    const displayed = p.z + cart._reconcileVisOffset.z;
    snap = { seq, carts: [{ p: [0, .375, 14.48], lv: [lateral, 0, velocity], ackSeq }] };
    runPhysicsStep(state, deps, { now: 1020, dt: .007 });
    expect(p.z).toBe(10.27);
    expect(p.z + cart._reconcileVisOffset.z).toBeCloseTo(smooth ? displayed : p.z);
    expect(Boolean(note.mock.calls[1][2].burstCatchupMs)).toBe(smooth);
  });

  it("separates the pre-snapshot error from replay movement in a large correction", () => {
    resetReconciliationState();
    window.__ccDiagActive = true;
    const position = { x: 0, y: 0, z: 0 };
    const body = {
      translation: () => ({ ...position }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      linvel: () => ({ x: 1, y: 0, z: 0 }),
    };
    const cart = {
      body,
      prevPosition: { x: 0, y: 0, z: 0 },
      prevRotation: { x: 0, y: 0, z: 0, w: 1 },
      hasSpilled: false,
    };
    const noteReconcileError = vi.fn();
    const pending = [2, 3].map((seq) => ({ seq, tClient: seq * 16, input: { throttle: 1 } }));
    const snap = {
      seq: 9,
      carts: [{ p: [10, 0, 0], q: [0, 0, 0, 1], lv: [0, 0, 0], av: [0, 0, 0], ackSeq: 1 }],
    };
    const state = createGameLoopState();
    state.accumulator = 0;

    const deps = {
      getNetSlots: () => [{ kind: "human" }],
      getLocalSlotIndex: () => 0,
      getLocalCart: () => cart,
      isHost: () => false,
      shouldUseClientPrediction: () => true,
      getHostMigrationFreezeUntilMs: () => 0,
      updateRemoteCartNetTargets: () => {},
      syncRemoteCartBodiesForPrediction: () => {},
      getRoundState: () => ({ phase: "running" }),
      getLatestSnap: () => snap,
      prunePendingInputs: () => {},
      applySnapshotToCartBody: () => { position.x = snap.carts[0].p[0]; },
      getPendingInputs: () => pending,
      getAllCartsRef: () => [cart],
      getSimulationCallbacks: () => ({}),
      pauseSpillsForReplay: vi.fn(),
      resumeSpillsAfterReplay: vi.fn(),
      runFixedPhysicsStep: vi.fn(() => { position.x += 1; }),
      CONFIG: { fixedTimeStep: 1 / 60, maxSubsteps: 2, net: { prediction: { reconcileReplayMaxSteps: 12, maxCorrectionM: 6 } } },
      netcode: {
        getSnapshotSilenceMs: () => 0,
        getLastSnapshotArrivalGapMs: () => 25,
        noteReconcileError,
      },
    };
    runPhysicsStep(state, deps, { now: 1000, dt: 0.016 });

    // Both historical inputs share one pause. Cosmetic bodies advance on live steps only.
    expect(deps.pauseSpillsForReplay).toHaveBeenCalledTimes(1);
    expect(deps.resumeSpillsAfterReplay).toHaveBeenCalledTimes(1);
    const steps = deps.runFixedPhysicsStep.mock.invocationCallOrder;
    expect(steps).toHaveLength(2);
    expect(deps.pauseSpillsForReplay.mock.invocationCallOrder[0]).toBeLessThan(steps[0]);
    expect(deps.resumeSpillsAfterReplay.mock.invocationCallOrder[0]).toBeGreaterThan(steps[1]);
    expect(noteReconcileError).toHaveBeenCalledTimes(1);
    const [correctionM, teleported, trace] = noteReconcileError.mock.calls[0];
    expect(correctionM).toBe(12);
    expect(teleported).toBe(true);
    expect(trace).toMatchObject({
      snapSeq: 9,
      ackSeq: 1,
      pendingCount: 2,
      replayedInputs: 2,
      deferredInputs: 0,
      preToHostM: 10,
      postToHostM: 2,
      frameDtMs: 16,
    });

    // Diagnostics must not make a partial body stub (or teardown edge) fatal.
    delete body.linvel;
    snap.seq = 10;
    snap.carts[0].p = [20, 0, 0];
    runPhysicsStep(state, deps, { now: 1016, dt: 0.016 });
    expect(noteReconcileError.mock.calls[1][2]).toMatchObject({ preVelocity: null, postVelocity: null });
  });
});
