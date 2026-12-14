// @vitest-environment happy-dom
// spillDedupe.test.js — SPILL-DOUBLE-VFX-1 optimistic spill deduplication and wire eid dedupe.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __netcodeTestHooks as hooks,
  applySnapshotToCartBody,
  noteOptimisticSpill,
  clearOptimisticSpillForSlot,
  getHostSeq,
  registerGameCallbacks,
  sendP2PEvent,
  setRefs,
} from "../../src/netcode.js";
import * as P2P from "../../src/netcode/p2p.js";
import { MSG } from "../../shared/protocol.js";

describe("SPILL-DOUBLE-VFX-1 — optimistic spill deduplication and wire eid dedupe", () => {
  let triggerGrocerySpillMock;
  let hideCargoBayMock;
  let stripLifeCargoMock;
  let armSpillBoostMock;
  let onLocalSpillCreditMock;
  let mockCarts;

  beforeEach(() => {
    hooks.resetNetState();
    triggerGrocerySpillMock = vi.fn();
    hideCargoBayMock = vi.fn();
    stripLifeCargoMock = vi.fn();
    armSpillBoostMock = vi.fn();
    onLocalSpillCreditMock = vi.fn();

    registerGameCallbacks({
      triggerGrocerySpill: triggerGrocerySpillMock,
      hideCargoBay: hideCargoBayMock,
      stripLifeCargo: stripLifeCargoMock,
      armSpillBoost: armSpillBoostMock,
      onLocalSpillCredit: onLocalSpillCreditMock,
    });

    mockCarts = [
      { slotIndex: 0, hasSpilled: false, cargoBay: {} },
      { slotIndex: 1, hasSpilled: false, cargoBay: {} },
    ];
    setRefs({
      allCartsRef: mockCarts,
    });
    hooks.setHostStateForTest({
      isHost: false,
      youConnId: "human-0",
      netSlots: [
        { slotId: 0, kind: "human", connId: "human-0" },
        { slotId: 1, kind: "human", connId: "human-1" },
      ],
    });
  });

  afterEach(() => {
    hooks.resetNetState();
    vi.restoreAllMocks();
  });

  it("getHostSeq returns the current host sequence", () => {
    expect(typeof getHostSeq()).toBe("number");
  });

  it("skips triggerGrocerySpill when local cart has already optimistically spilled", () => {
    const localSlot = 0;
    // Simulate non-host identity
    hooks.setAuthorityModeForTest(false);

    // 1. Local client predicts tip-over and notes optimistic spill
    noteOptimisticSpill(localSlot);

    // 2. Host MSG.spill confirmation arrives ~1 RTT later
    hooks.dispatchP2P({
      type: MSG.spill,
      eid: "s10.0",
      slotId: localSlot,
      pos: { x: 0, y: 0, z: 0 },
      quat: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 0, y: 0, z: 0 },
      count: 6,
      attackerSlotIndex: 1,
    }, "hostConn");

    // State cleanup still runs
    expect(mockCarts[0].hasSpilled).toBe(true);
    expect(hideCargoBayMock).toHaveBeenCalled();
    expect(stripLifeCargoMock).toHaveBeenCalled();
    expect(armSpillBoostMock).toHaveBeenCalled();

    // But duplicate grocery physics / particles / sfx are suppressed
    expect(triggerGrocerySpillMock).not.toHaveBeenCalled();
  });

  it("fires triggerGrocerySpill for remote carts that were not optimistically predicted", () => {
    const remoteSlot = 1;
    hooks.setAuthorityModeForTest(false);

    // Host MSG.spill arrives for remote cart
    hooks.dispatchP2P({
      type: MSG.spill,
      eid: "s10.1",
      slotId: remoteSlot,
      pos: { x: 1, y: 0, z: 1 },
      quat: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 0, y: 0, z: 0 },
      count: 6,
      attackerSlotIndex: 0,
    }, "hostConn");

    expect(mockCarts[1].hasSpilled).toBe(true);
    expect(triggerGrocerySpillMock).toHaveBeenCalledTimes(1);
    expect(triggerGrocerySpillMock).toHaveBeenCalledWith(
      "1",
      { x: 1, y: 0, z: 1 },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: 0, y: 0, z: 0 },
      6,
      mockCarts[1].cargoBay,
    );
  });

  it("fires triggerGrocerySpill when local cart was not optimistically predicted (e.g. sudden fall)", () => {
    const localSlot = 0;
    hooks.setAuthorityModeForTest(false);

    // No noteOptimisticSpill called prior to wire arrival
    hooks.dispatchP2P({
      type: MSG.spill,
      eid: "s11.0",
      slotId: localSlot,
      pos: { x: 0, y: 0.5, z: 0 },
      quat: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 0, y: 0, z: 0 },
      count: 6,
      attackerSlotIndex: 1,
    }, "hostConn");

    expect(mockCarts[0].hasSpilled).toBe(true);
    expect(triggerGrocerySpillMock).toHaveBeenCalledTimes(1);
  });

  it("drops duplicate MSG.spill packets with the same eid", () => {
    const remoteSlot = 1;
    hooks.setAuthorityModeForTest(false);

    const payload = {
      type: MSG.spill,
      eid: "s12.1",
      slotId: remoteSlot,
      pos: { x: 2, y: 0, z: 2 },
      quat: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 0, y: 0, z: 0 },
      count: 6,
    };

    // First arrival
    hooks.dispatchP2P(payload, "hostConn");
    expect(triggerGrocerySpillMock).toHaveBeenCalledTimes(1);

    // Duplicate packet arrival on unreliable DataChannel
    hooks.dispatchP2P(payload, "hostConn");
    expect(triggerGrocerySpillMock).toHaveBeenCalledTimes(1);
  });

  it("clearing optimistic spill marker allows subsequent spills (e.g. after respawn)", () => {
    const localSlot = 0;
    hooks.setAuthorityModeForTest(false);

    // 1. Note optimistic spill on life 1
    noteOptimisticSpill(localSlot);

    // 2. Cart respawns before wire arrives
    clearOptimisticSpillForSlot(localSlot);

    // 3. Next spill arrives without optimistic marker
    hooks.dispatchP2P({
      type: MSG.spill,
      eid: "s20.0",
      slotId: localSlot,
      pos: { x: 0, y: 0, z: 0 },
      quat: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 0, y: 0, z: 0 },
      count: 6,
    }, "hostConn");

    expect(triggerGrocerySpillMock).toHaveBeenCalledTimes(1);
  });

  it("queues host MSG.spill while peer DataChannel is not open and flushes on peer open", () => {
    hooks.setHostStateForTest({
      isHost: true,
      youConnId: "guest-new-host",
      netSlots: [
        { slotId: 0, kind: "human", connId: "guest-new-host" },
        { slotId: 1, kind: "human", connId: "late-peer" },
        { slotId: 2, kind: "npc", connId: null },
      ],
    });

    const delivered = [];
    let peerOpen = false;
    const sendSpy = vi.spyOn(P2P, "sendEventToPeer").mockImplementation((connId, data) => {
      if (!peerOpen) return false;
      delivered.push({ connId, data });
      return true;
    });

    const spillPayload = {
      type: MSG.spill,
      eid: "s12.0.1",
      slotId: 0,
      pos: { x: 0, y: 1, z: 0 },
      quat: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 1, y: 0, z: 0 },
      count: 6,
    };

    // Immediate post-migration spill before peer DataChannel opens -> queued
    sendP2PEvent(spillPayload);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(delivered).toHaveLength(0);

    // Peer DataChannel opens -> queued spill flushes cleanly
    peerOpen = true;
    hooks.flushPendingHostP2PEventsForTest("late-peer");
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toEqual({ connId: "late-peer", data: spillPayload });

    // Flushing again does not re-send already-delivered events
    hooks.flushPendingHostP2PEventsForTest("late-peer");
    expect(delivered).toHaveLength(1);

    // Subsequent spill while already open delivers immediately
    const secondSpill = { ...spillPayload, eid: "s45.0.2" };
    sendP2PEvent(secondSpill);
    expect(delivered).toHaveLength(2);
    expect(delivered[1].data.eid).toBe("s45.0.2");
  });

  it("BASKET-SYNC-01: applySnapshotToCartBody syncs host lifeCargoPoints/hasSpilled onto owning non-host cart", () => {
    const body = {
      setTranslation: vi.fn(),
      setRotation: vi.fn(),
      setLinvel: vi.fn(),
      setAngvel: vi.fn(),
    };
    const localCart = {
      slotIndex: 0,
      body,
      lifeCargoPoints: 3,
      cargoFullness01: 3 / 8,
      hasSpilled: false,
    };

    applySnapshotToCartBody(localCart, {
      p: [1, 2, 3],
      q: [0, 0, 0, 1],
      lv: [0, 0, 0],
      av: [0, 0, 0],
      lc: 8,
      s: false,
    });
    expect(localCart.lifeCargoPoints).toBe(8);
    expect(localCart.cargoFullness01).toBe(1);
    expect(localCart.hasSpilled).toBe(false);

    applySnapshotToCartBody(localCart, {
      p: [1, 2, 3],
      q: [0, 0, 0, 1],
      lv: [0, 0, 0],
      av: [0, 0, 0],
      lc: 0,
      s: true,
    });
    expect(localCart.lifeCargoPoints).toBe(0);
    expect(localCart.cargoFullness01).toBe(0);
    expect(localCart.hasSpilled).toBe(true);
  });

  it("BASKET-SYNC-01: remote MSG.spill with count 0 or fillLevel 0 emits no phantom spill", () => {
    hooks.setAuthorityModeForTest(false);
    hooks.dispatchP2P({
      type: MSG.spill,
      eid: "s103.0.1",
      slotId: 0,
      pos: { x: 0, y: 0.5, z: 0 },
      quat: { x: 0, y: 0, z: 0, w: 1 },
      vel: { x: 0, y: 0, z: 0 },
      count: 0,
      fillLevel: 0,
    }, "hostConn");

    expect(triggerGrocerySpillMock).not.toHaveBeenCalled();
    expect(hideCargoBayMock).toHaveBeenCalledTimes(1);
    expect(stripLifeCargoMock).toHaveBeenCalledTimes(1);
  });
});
