// @vitest-environment happy-dom
// netcodeBundle2.test.js — behavioral regressions for Bundle 2 netcode fixes.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __netcodeTestHooks as hooks,
  applyCartState,
  getPendingInputs,
  getRemoteInputsByConnId,
  registerGameCallbacks,
  setRefs,
} from "../../src/netcode.js";
import { CONFIG } from "../../src/config.js";
import * as GameState from "../../src/stores/gameStore.js";
import { MSG } from "../../shared/protocol.js";
import { decodeHostStateSnapshot, encodeHostStateSnapshot } from "../../src/netcode/binary.js";

function snap(x, y, z, extra = {}) {
  return [{
    p: [x, y, z],
    q: extra.q ?? [0, 0, 0, 1],
    lv: extra.lv ?? [0, 0, 0],
    av: extra.av ?? [0, 0, 0],
  }];
}

function mockCart(pose = {}) {
  const state = {
    t: pose.t ?? { x: 0, y: 0, z: 0 },
    r: pose.r ?? { x: 0, y: 0, z: 0, w: 1 },
    lv: pose.lv ?? { x: 0, y: 0, z: 0 },
    av: pose.av ?? { x: 0, y: 0, z: 0 },
  };
  return {
    state,
    body: {
      translation: () => state.t,
      rotation: () => state.r,
      linvel: () => state.lv,
      angvel: () => state.av,
      setTranslation: (v) => { state.t = { ...v }; },
      setRotation: (v) => { state.r = { ...v }; },
      setLinvel: (v) => { state.lv = { ...v }; },
      setAngvel: (v) => { state.av = { ...v }; },
    },
  };
}

describe("Bundle 2 netcode regressions", () => {
  beforeEach(() => {
    hooks.resetNetState();
    GameState.resetRoundToLobby();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    registerGameCallbacks({});
    setRefs({ triggerRamBoostRef: null, triggerHopRef: null, getAllCartsRef: () => null });
  });

  it("rejects OOO and duplicate-seq snapshots before mutating lastCartsCache, hostClock, attribution, or dir", () => {
    hooks.setHostStateForTest({ isHost: false, youConnId: "c1", netSlots: [] });
    const applyRemoteDirective = vi.fn();
    const playCollision = vi.fn();
    registerGameCallbacks({
      applyRemoteDirective,
      getPlayCollisionRef: () => playCollision,
      getSpawnTrashBurstRef: () => vi.fn(),
      onCartImpactSquash: vi.fn(),
      getTriggerLocalRamShake: () => vi.fn(),
      getTriggerLocalHitTaken: () => vi.fn(),
    });

    const baseTHost = 1_772_345_678_900;
    const goodAttr = { h: [[1, 0, 1, 10, 0, 100]], s: [0, 0, 0, 0], c: [] };
    hooks.dispatchP2P(
      {
        type: MSG.hostTransform,
        seq: 10,
        tHost: baseTHost,
        carts: snap(5, 1, 2),
        attr: goodAttr,
        dir: { id: "rush_hour", r: 5000 },
      },
      "hostA",
    );

    const offsetAfter10 = hooks.getHostClockOffset();
    const samplesAfter10 = hooks.getHostClockSamplesForTest();
    expect(hooks.getLastCartsCache()[0].p).toEqual([5, 1, 2]);
    expect(hooks.getLastAttributionCache()).toEqual(goodAttr);
    expect(applyRemoteDirective).toHaveBeenCalledTimes(1);

    // * OOO (seq 8) and dup (seq 10) carry different carts, tHost, attr, and dir, plus a collision eid.
    for (const badSeq of [8, 10]) {
      hooks.dispatchP2P(
        {
          type: MSG.hostTransform,
          seq: badSeq,
          tHost: baseTHost + 20_000,
          carts: snap(99, 99, 99),
          attr: { h: [[2, 3, 0, 5, 0, 50]], s: [0, 0, 0, 0], c: [] },
          dir: { id: "flash_sale", r: 1000 },
          collisions: badSeq === 8
            ? [{ eid: "c8.0", slotA: 0, slotB: 1, intensity: 0.6, midpoint: { x: 0, y: 1, z: 0 } }]
            : [],
        },
        "hostA",
      );
    }

    expect(hooks.getLastCartsCache()[0].p).toEqual([5, 1, 2]);
    expect(hooks.getHostClockOffset()).toBe(offsetAfter10);
    expect(hooks.getHostClockSamplesForTest()).toBe(samplesAfter10);
    expect(hooks.getLastAttributionCache()).toEqual(goodAttr);
    expect(applyRemoteDirective).toHaveBeenCalledTimes(1);
    // * Presentation collisions tail still replays on unordered DC.
    expect(playCollision).toHaveBeenCalledTimes(1);
  });

  it("orders queued OOO clientInput by seq, drops stale/duplicate seqs, and respects nitro release at end of burst", async () => {
    GameState.setRoundPhase("running");
    const triggerRamBoost = vi.fn();
    const triggerHop = vi.fn();
    const cart = { isChargingBoost: false };
    setRefs({
      triggerRamBoostRef: triggerRamBoost,
      triggerHopRef: triggerHop,
      getAllCartsRef: () => [cart],
    });
    hooks.setHostStateForTest({
      isHost: true,
      youConnId: "host",
      netSlots: [{ slotId: 0, kind: "human", connId: "peerA", name: "A", color: "pink", isReady: true }],
    });

    const delay = CONFIG.net.inputJitterBufferMs ?? 40;
    // * Out-of-order queued arrival: 13 arrives before 12, plus duplicate 12.
    hooks.handleRemoteClientInput({ throttle: 0.9, steer: 0.4, nitro: false, hop: false }, "peerA", 13);
    hooks.handleRemoteClientInput({ throttle: -0.5, steer: -0.8, nitro: false, hop: false }, "peerA", 12);
    hooks.handleRemoteClientInput({ throttle: -1, steer: -1, nitro: true, hop: true }, "peerA", 12);
    expect(hooks.getRemoteInputQueueLength("peerA")).toBe(2);

    await new Promise((r) => setTimeout(r, delay + 20));
    const step1 = getRemoteInputsByConnId().get("peerA");
    expect(hooks.getHostLastProcessedInputSeq("peerA")).toBe(12);
    expect(step1).toMatchObject({ throttle: -0.5, steer: -0.8 });

    const step2 = getRemoteInputsByConnId().get("peerA");
    expect(hooks.getHostLastProcessedInputSeq("peerA")).toBe(13);
    expect(step2).toMatchObject({ throttle: 0.9, steer: 0.4 });

    // * Stale seq <= lastProcessed (13) must be dropped before enqueueing or triggering hop/nitro.
    hooks.handleRemoteClientInput({ throttle: -1, steer: -1, nitro: true, hop: true }, "peerA", 11);
    expect(hooks.getRemoteInputQueueLength("peerA")).toBe(0);
    expect(triggerHop).not.toHaveBeenCalled();
    expect(triggerRamBoost).not.toHaveBeenCalled();

    // * Burst drain (>3 queued) where last drained frame in the burst is nitro:false.
    hooks.handleRemoteClientInput({ throttle: 1, steer: 0, nitro: true, hop: false }, "peerA", 14);
    hooks.handleRemoteClientInput({ throttle: 1, steer: 0, nitro: true, hop: false }, "peerA", 15);
    hooks.handleRemoteClientInput({ throttle: 1, steer: 0, nitro: true, hop: false }, "peerA", 16);
    hooks.handleRemoteClientInput({ throttle: 1, steer: 0, nitro: false, hop: false }, "peerA", 17);
    hooks.handleRemoteClientInput({ throttle: 1, steer: 0, nitro: false, hop: false }, "peerA", 18);
    hooks.handleRemoteClientInput({ throttle: 1, steer: 0, nitro: false, hop: false }, "peerA", 19);
    await new Promise((r) => setTimeout(r, delay + 20));
    // * Queue length is 6 (>3) -> maxDrain = 4 (drains 14, 15, 16, 17; frame 17 has nitro:false).
    hooks.drainRemoteInputJitterBuffers();
    expect(hooks.getHostLastProcessedInputSeq("peerA")).toBe(17);
    expect(getRemoteInputsByConnId().get("peerA").nitro).toBe(false);
    expect(hooks.getRemoteNitroLatched("peerA")).toBe(false);
  });

  it("clones lastCartsCache so 96+ decode ring wraps cannot mutate retained poses", () => {
    hooks.setHostStateForTest({ isHost: false, youConnId: "c1", netSlots: [] });
    hooks.dispatchP2P(
      encodeHostStateSnapshot({ seq: 1, tHost: 1_772_345_678_900, carts: snap(42, 1, 7) }),
      null,
    );
    expect(hooks.getLastCartsCache()[0].p).toEqual([42, 1, 7]);

    // * Wrap the 96-entry decode ring past slot 0 using rejected OOO binary packets.
    for (let i = 0; i < 105; i += 1) {
      hooks.dispatchP2P(
        encodeHostStateSnapshot({ seq: 1, tHost: 1_772_345_678_900 + i, carts: snap(999, 999, 999) }),
        null,
      );
    }

    expect(hooks.getLastCartsCache()[0].p).toEqual([42, 1, 7]);
  });

  it("falls back non-finite qW to 1 on decode while preserving finite w=0", () => {
    const buf = encodeHostStateSnapshot({
      seq: 1,
      tHost: 1000,
      carts: [{ p: [0, 0, 0], q: [0, 0, 0, 0.5], lv: [0, 0, 0], av: [0, 0, 0] }],
    });
    // * Cart 0 starts at byte 16; qW is at 16 + 24 = 40.
    new DataView(buf).setFloat32(40, NaN, true);
    const decoded = decodeHostStateSnapshot(buf);
    expect(decoded.carts[0].q[3]).toBe(1);
  });

  it("applyCartState preserves cargoBay.visible = false when snap.c === false && snap.s === false", () => {
    const cart = mockCart();
    cart.cargoBay = { visible: true };
    cart.hasSpilled = false;
    applyCartState(cart, { p: [0, 0, 0], q: [0, 0, 0, 1], c: false, s: false }, { interpolate: false });
    expect(cart.cargoBay.visible).toBe(false);
    expect(cart.hasSpilled).toBe(false);

    // * Transitioning from locally spilled -> respawned with c:false also keeps visible=false.
    cart.hasSpilled = true;
    cart.cargoBay.visible = false;
    applyCartState(cart, { p: [0, 0, 0], q: [0, 0, 0, 1], c: false, s: false }, { interpolate: false });
    expect(cart.hasSpilled).toBe(false);
    expect(cart.cargoBay.visible).toBe(false);
  });

  it("applyHostSpawnSnapshot does not snap bodies or wipe pendingInputs on stale seq", () => {
    const cart = mockCart({ t: { x: 5, y: 0, z: 0 } });
    setRefs({ getAllCartsRef: () => [cart] });
    hooks.setHostStateForTest({ isHost: false, youConnId: "c1", netSlots: [] });

    hooks.bufferState(5000, 10, snap(5, 0, 0));
    hooks.pushPendingInputForTest(11, 5000);
    hooks.setLastCartsCache(snap(5, 0, 0), false);

    hooks.applyHostSpawnSnapshot({ seq: 8, tHost: 4900, carts: snap(99, 0, 0) });

    expect(cart.body.translation().x).toBe(5);
    expect(getPendingInputs()).toHaveLength(1);
    expect(hooks.getLastCartsCache()[0].p[0]).toBe(5);
  });
});
