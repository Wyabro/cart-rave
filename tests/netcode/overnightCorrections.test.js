// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createGameLoopState, resetReconciliationState, runPhysicsStep } from "../../src/gameLoop.js";
import { prepareLocalCartDisplayPose } from "../../src/frameVisuals.js";

// December 29 Sundial traces. Replay the recorded positions at the game loop
// boundary. This checks the real display path without guessing missing inputs.
const cases = [
  { id: 135, before: [3.054, 1.863, -.139], host: [.757, 1.717, .431],
    after: [.079, 1.863, 5.131], lv: [-4.842, 1.172, 9.231], pending: 14 },
  { id: 139, before: [-5.871, 1.416, 15.369], host: [-3.088, 1.17, 17.333],
    after: [-1.577, 1.408, 19.693], lv: [45.353, 7.601, 80.029], pending: 2 },
  { id: 168, before: [-.779, 1.209, -8.903], host: [.908, 1.45, -3.934],
    after: [3.649, 1.385, -3.971], lv: [-5.15, 1.957, -14.104], pending: 15 },
];

afterEach(() => {
  vi.unstubAllGlobals();
  resetReconciliationState();
});

function correct({ before, host, after, lv, pending }, { gap = 29, stride = 1, diag = true } = {}) {
  resetReconciliationState();
  vi.stubGlobal("__ccDiagActive", diag);
  const pos = ([x, y, z]) => ({ x, y, z });
  let p = pos(before);
  const rotation = { x: 0, y: 0, z: 0, w: 1 };
  const cart = {
    body: { translation: () => p, rotation: () => rotation },
    prevPosition: { ...p }, prevRotation: { ...rotation },
  };
  const state = createGameLoopState();
  const note = vi.fn();
  const inputs = Array.from({ length: pending }, (_, i) => ({ seq: i + 2, input: {} }));
  const replay = vi.fn(() => { p = pos(after); });
  const snap = { seq: 1, carts: [{ p: before, lv: [0, 0, 0], ackSeq: 1 }] };
  const deps = {
    isHost: () => false, getNetSlots: () => [{ kind: "human" }], getLocalSlotIndex: () => 0,
    getLocalCart: () => cart, getAllCartsRef: () => [cart], getSimulationCallbacks: () => ({}),
    shouldUseClientPrediction: () => true, getHostMigrationFreezeUntilMs: () => 0,
    updateRemoteCartNetTargets() {}, syncRemoteCartBodiesForPrediction() {}, prunePendingInputs() {},
    getRoundState: () => ({ phase: "running" }), getLatestSnap: () => snap,
    getPendingInputs: () => snap.seq === 1 ? [] : inputs,
    applySnapshotToCartBody: () => { p = pos(snap.carts[0].p); },
    runFixedPhysicsStep: replay,
    CONFIG: { fixedTimeStep: 1 / 60, maxSubsteps: 2, net: { prediction: { reconcileReplayMaxSteps: 12, maxCorrectionM: 6 } } },
    netcode: { getSnapshotSilenceMs: () => 0, getLastSnapshotArrivalGapMs: () => gap, noteReconcileError: note },
  };
  if (stride) runPhysicsStep(state, deps, { now: 1000, dt: .005 });
  snap.seq = 1 + (stride || 1);
  snap.carts[0] = { p: host, lv, ackSeq: 1 };
  runPhysicsStep(state, deps, { now: 1030, dt: .005 });
  expect(replay).toHaveBeenCalledTimes(Math.min(pending, 12));
  expect(p).toEqual(pos(after));
  expect(note.mock.calls.at(-1)[1]).toBe(true);
  return { cart, trace: note.mock.calls.at(-1)[2], state, deps };
}

it("discards the guest catch-up timer and pose on host promotion", () => {
  const { cart, state, deps } = correct(cases[0]);
  expect(cart._reconcileVisOffset.catchupLeft).toBeGreaterThan(0);
  deps.isHost = () => true;
  runPhysicsStep(state, deps, { now: 1040, dt: .005 });
  expect(cart._reconcileVisOffset).toMatchObject({ x: 0, y: 0, z: 0, yaw: 0, catchupLeft: 0, hostX: null });
});

const displayCases = [...cases.map(row => ({ ...row, diag: true })), { ...cases[1], diag: false }];
it.each(displayCases)("keeps guest motion continuous in case $id (diag $diag)", (row) => {
  for (const hz of [60, 120]) {
    const { cart, trace } = correct(row, { diag: row.diag });
    if (row.diag) expect(trace.replayCatchupMs).toBe(150);
    let prev = row.before;
    for (let frame = 0; frame <= hz * .15 + 1; frame++) {
      prepareLocalCartDisplayPose(cart, 1, 0, 1 / hz, {});
      const displayed = cart._displayPos.toArray();
      const step = Math.hypot(...displayed.map((v, i) => v - prev[i]));
      expect(step).toBeLessThan(frame === 0 ? .001 : 1);
      prev = displayed;
    }
    expect(Math.hypot(...prev.map((v, i) => v - row.after[i]))).toBeLessThan(.001);
  }
});

it.each([
  { label: "stale", gap: 200 },
  { label: "first snapshot", stride: 0 },
  { label: "missed update", stride: 2 },
  { label: "large pre-replay drift", before: [8, 2, -2] },
  { label: "large post-replay drift", after: [0, 2, 9] },
])("still resets the display for $label", (options) => {
  const { cart, trace } = correct({ ...cases[0], ...options }, options);
  expect(cart._reconcileVisOffset).toMatchObject({ x: 0, y: 0, z: 0, catchupLeft: 0 });
  expect(trace.replayCatchupMs).toBeUndefined();
});
