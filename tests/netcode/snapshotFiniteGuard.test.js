// @vitest-environment happy-dom
// Snapshot finite guard: NaN/Infinity in snapshot poses must never reach Rapier
// bodies (applySnapshotToCartBody / applyCartState) — one poisoned component
// would ghost the cart permanently.
import { describe, expect, it, vi } from "vitest";
import {
  applySnapshotToCartBody,
  applyCartState,
  isFiniteVec3,
  isFiniteQuat,
  registerGameCallbacks,
  __netcodeTestHooks as hooks,
} from "../../src/netcode.js";
import {
  queueHostCollisionEvent,
  drainHostCollisionBatch,
  clearHostCollisionBatch,
} from "../../src/hostCollisionBatch.js";
import { MSG } from "../../shared/protocol.js";

function mockBody() {
  const calls = { translation: null, rotation: null, linvel: null, angvel: null };
  return {
    calls,
    setTranslation(v) { calls.translation = v; },
    setRotation(v) { calls.rotation = v; },
    setLinvel(v) { calls.linvel = v; },
    setAngvel(v) { calls.angvel = v; },
  };
}

const GOOD_P = [1, 2, 3];
const GOOD_Q = [0, 0, 0, 1];
const GOOD_LV = [0.5, 0, -0.5];
const GOOD_AV = [0, 0.25, 0];

describe("isFiniteVec3 / isFiniteQuat", () => {
  it("accepts finite tuples of the right length", () => {
    expect(isFiniteVec3([1, 2, 3])).toBe(true);
    expect(isFiniteQuat([0, 0, 0, 1])).toBe(true);
  });
  it("rejects wrong shape and non-finite components", () => {
    expect(isFiniteVec3([1, 2])).toBe(false);
    expect(isFiniteVec3([1, 2, 3, 4])).toBe(false);
    expect(isFiniteVec3("nope")).toBe(false);
    expect(isFiniteVec3([NaN, 2, 3])).toBe(false);
    expect(isFiniteQuat([0, Infinity, 0, 1])).toBe(false);
  });
  it("rejects zero and near-zero quaternions", () => {
    expect(isFiniteQuat([0, 0, 0, 0])).toBe(false);
    expect(isFiniteQuat([1e-4, 0, 0, 0])).toBe(false);
    expect(isFiniteQuat([0, 0, 0, 1e-2])).toBe(true);
  });
});

describe("applySnapshotToCartBody finite guard", () => {
  it("applies a fully valid snapshot", () => {
    const body = mockBody();
    applySnapshotToCartBody({ body }, { p: GOOD_P, q: GOOD_Q, lv: GOOD_LV, av: GOOD_AV });
    expect(body.calls.translation).toEqual({ x: 1, y: 2, z: 3 });
    expect(body.calls.rotation).toEqual({ x: 0, y: 0, z: 0, w: 1 });
    expect(body.calls.linvel).toEqual({ x: 0.5, y: 0, z: -0.5 });
    expect(body.calls.angvel).toEqual({ x: 0, y: 0.25, z: 0 });
  });

  it("rejects NaN pose without touching the body", () => {
    const body = mockBody();
    applySnapshotToCartBody({ body }, { p: [NaN, 2, 3], q: GOOD_Q, lv: GOOD_LV, av: GOOD_AV });
    expect(body.calls.translation).toBeNull();
    expect(body.calls.rotation).toEqual({ x: 0, y: 0, z: 0, w: 1 });
  });

  it("rejects Infinity quaternion and velocities without touching the body", () => {
    const body = mockBody();
    applySnapshotToCartBody(
      { body },
      { p: GOOD_P, q: [Infinity, 0, 0, 1], lv: [NaN, 0, 0], av: [0, 0, Infinity] },
    );
    expect(body.calls.translation).toEqual({ x: 1, y: 2, z: 3 });
    expect(body.calls.rotation).toBeNull();
    expect(body.calls.linvel).toBeNull();
    expect(body.calls.angvel).toBeNull();
  });

  it("keeps last good pose when a later snapshot turns hostile", () => {
    const body = mockBody();
    const cart = { body };
    applySnapshotToCartBody(cart, { p: GOOD_P, q: GOOD_Q, lv: GOOD_LV, av: GOOD_AV });
    applySnapshotToCartBody(cart, { p: [NaN, NaN, NaN], q: GOOD_Q, lv: GOOD_LV, av: GOOD_AV });
    expect(body.calls.translation).toEqual({ x: 1, y: 2, z: 3 });
  });
});

describe("applyCartState direct-snap finite guard", () => {
  it("snaps interpolation targets only from finite poses", () => {
    const cart = {
      body: mockBody(),
      _netTargetPos: { set(...xyz) { this.v = xyz; } },
      _netTargetQuat: { set(...xyzw) { this.q = xyzw; } },
      _lastNetLinvel: {},
      _lastNetAngvel: {},
    };
    applyCartState(cart, { p: [NaN, 0, 0], q: GOOD_Q, lv: GOOD_LV, av: GOOD_AV }, { interpolate: false });
    expect(cart.body.calls.translation).toBeNull();
    expect(cart._netTargetPos.v).toBeUndefined();
    expect(cart._netTargetQuat.q).toEqual([0, 0, 0, 1]);
    expect(cart._lastNetLinvel).toEqual({ x: 0.5, y: 0, z: -0.5 });
  });

  it("rejects zero quaternion in applySnapshotToCartBody and applyCartState", () => {
    const body = mockBody();
    applySnapshotToCartBody({ body }, { p: GOOD_P, q: [0, 0, 0, 0], lv: GOOD_LV, av: GOOD_AV });
    expect(body.calls.rotation).toBeNull();

    const cart = {
      body: mockBody(),
      _netTargetPos: { set() {} },
      _netTargetQuat: { set(...xyzw) { this.q = xyzw; } },
    };
    applyCartState(cart, { p: GOOD_P, q: [0, 0, 0, 0] }, { interpolate: false });
    expect(cart.body.calls.rotation).toBeNull();
    expect(cart._netTargetQuat.q).toBeUndefined();
  });
});

describe("hostCollisionBatch and replayHostCollisionFx NaN guards", () => {
  it("sanitizes NaN intensity/rammerSlot/midpoint in queueHostCollisionEvent and drops NaN slots", () => {
    clearHostCollisionBatch();
    queueHostCollisionEvent({
      slotA: 0,
      slotB: 1,
      intensity: 0.75,
      midpoint: { x: 1, y: 2, z: 3 },
      rammerSlot: 0,
    });
    // * NaN intensity coerces to 0 so it must not overwrite the 0.75 event.
    queueHostCollisionEvent({
      slotA: 0,
      slotB: 1,
      intensity: NaN,
      midpoint: { x: 9, y: NaN, z: 9 },
      rammerSlot: NaN,
    });
    // * Non-finite slots are dropped completely.
    queueHostCollisionEvent({
      slotA: NaN,
      slotB: 2,
      intensity: 1,
    });

    const batch = drainHostCollisionBatch();
    expect(batch).toHaveLength(1);
    expect(batch[0].intensity).toBe(0.75);
    expect(batch[0].rammerSlot).toBe(0);
    expect(batch[0].midpoint).toEqual({ x: 1, y: 2, z: 3 });

    // * Standalone NaN intensity event stores finite 0 and null midpoint when y is NaN.
    queueHostCollisionEvent({
      slotA: 2,
      slotB: 3,
      intensity: NaN,
      rammerSlot: Infinity,
      midpoint: { x: 1, y: NaN, z: 3 },
    });
    const batch2 = drainHostCollisionBatch();
    expect(batch2).toHaveLength(1);
    expect(batch2[0].intensity).toBe(0);
    expect(batch2[0].rammerSlot).toBeUndefined();
    expect(batch2[0].midpoint).toBeNull();
  });

  it("sanitizes NaN intensity and drops NaN midpoint.y in replayHostCollisionFx", () => {
    hooks.resetNetState();
    hooks.setHostStateForTest({ isHost: false, youConnId: "c1", netSlots: [] });
    const playCollision = vi.fn();
    registerGameCallbacks({
      getPlayCollisionRef: () => playCollision,
      getSpawnTrashBurstRef: () => vi.fn(),
      onCartImpactSquash: vi.fn(),
      getTriggerLocalRamShake: () => vi.fn(),
      getTriggerLocalHitTaken: () => vi.fn(),
    });

    try {
      // * NaN midpoint.y must be dropped before playCollision.
      hooks.dispatchP2P({
        type: MSG.hostTransform,
        seq: 1,
        tHost: 1000,
        carts: [{ p: [0, 0, 0], q: [0, 0, 0, 1], lv: [0, 0, 0], av: [0, 0, 0] }],
        collisions: [
          { eid: "c1.0", slotA: 0, slotB: 1, intensity: 0.9, midpoint: { x: 1, y: NaN, z: 3 } },
          { eid: "c1.1", slotA: 0, slotB: 1, intensity: NaN, midpoint: { x: 1, y: 2, z: 3 } },
        ],
      }, null);

      expect(playCollision).toHaveBeenCalledTimes(1);
      expect(playCollision).toHaveBeenCalledWith(0, { isBoosting: false });
    } finally {
      registerGameCallbacks({});
    }
  });
});
