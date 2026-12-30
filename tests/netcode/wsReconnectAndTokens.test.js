// @vitest-environment happy-dom
// wsReconnectAndTokens.test.js — WS auto-reconnect cleanup, per-room session tokens,
// rematch attribution clearing, and disconnect body re-enabling.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const socketInstances = [];

vi.mock("partysocket", () => {
  class MockPartySocket {
    constructor(opts) {
      this.opts = opts;
      this.readyState = 1; // WebSocket.OPEN
      this.sent = [];
      this.listeners = new Map();
      this.closed = false;
      socketInstances.push(this);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    send(data) {
      this.sent.push(JSON.parse(data));
    }
    close() {
      this.closed = true;
      this.readyState = 3;
    }
    _emit(type, ev = {}) {
      for (const fn of this.listeners.get(type) || []) fn(ev);
    }
    _emitMessage(msg) {
      this._emit("message", { data: JSON.stringify(msg) });
    }
  }
  return { default: MockPartySocket };
});

import * as P2P from "../../src/netcode/p2p.js";
import {
  __netcodeTestHooks as hooks,
  disconnectPartySession,
  getConnectionState,
  getYouConnId,
  initNetcode,
  getQuickplayHopCount,
  registerGameCallbacks,
  setRefs,
} from "../../src/netcode.js";
import * as GameState from "../../src/stores/gameStore.js";
import {
  clearDirectiveOnHostMigration, forceDirectiveForTest, getActiveDirective, initDirectiveEngine,
} from "../../src/directives/directiveEngine.js";
import { MSG } from "../../shared/protocol.js";

class MockRTCDataChannel {
  constructor(label) {
    this.label = label;
    this.readyState = "connecting";
    this.binaryType = "blob";
    this.onopen = this.onclose = this.onmessage = null;
  }
  send() {}
  close() { this.readyState = "closed"; }
}

class MockRTCPeerConnection {
  constructor(config) {
    this.config = config;
    this.onicecandidate = this.oniceconnectionstatechange = this.ondatachannel = null;
    this.localDescription = this.remoteDescription = null;
    this.iceConnectionState = "new";
    this.closed = false;
  }
  createDataChannel(label) { return new MockRTCDataChannel(label); }
  async createOffer() { return { type: "offer", sdp: "MOCK" }; }
  async createAnswer() { return { type: "answer", sdp: "MOCK" }; }
  async setLocalDescription(d) { this.localDescription = d; }
  async setRemoteDescription(d) { this.remoteDescription = d; }
  async addIceCandidate() {}
  setConfiguration(c) { this.config = c; }
  restartIce() {}
  close() { this.closed = true; this.iceConnectionState = "closed"; }
}

function wireCallbacks(mode = "quickplay") {
  registerGameCallbacks({
    clearDirectiveOnHostMigration,
    detectGameMode: () => mode,
    getPalette: () => ["pink", "blue", "green", "yellow"],
    getInitialNpcNames: () => ["B0", "B1", "B2", "B3"],
    markFirstHelloReceived: () => {},
    getOnGameStartHandler: () => null,
    getOnHostMigratedHandler: () => null,
    invokeHideMenu: () => {},
    updateCartMaterialsFromSlots: () => {},
    updateHudColorsFromSlots: () => {},
    getNameLabelUpdatePending: () => false,
    setNameLabelUpdatePending: () => {},
    scheduleNameLabelUpdateAction: () => {},
    setLocalColorPicked: () => {},
    getLocalColorPicked: () => false,
    ensureSessionReady: () => Promise.resolve(),
    resetReconciliationState: () => {},
    isSessionPlayReady: () => true,
    onReturnToLobby: () => {},
    onEnterPodium: () => {},
    setPendingMidRoundJoinRespawnConnId: () => {},
  });
}

describe("WS reconnect cleanup, per-room tokens, and migration teardown", () => {
  beforeEach(() => {
    globalThis.RTCPeerConnection = MockRTCPeerConnection;
    socketInstances.length = 0;
    localStorage.clear();
    P2P.closeAllConnections();
    hooks.resetNetState();
    GameState.resetRoundToLobby();
    wireCallbacks("quickplay");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    disconnectPartySession();
    P2P.closeAllConnections();
    registerGameCallbacks({});
    setRefs({ getAllCartsRef: () => null });
  });

  it("drops active modifiers on host migration and on Steam recovery without migration", async () => {
    initDirectiveEngine({ announce: vi.fn() });
    GameState.setRoundPhase("running");
    initNetcode("quickplay");
    expect(forceDirectiveForTest("flash_sale")).toBe(true);
    socketInstances.at(-1)._emitMessage({ type: MSG.hostMigrated, hostId: "next" });
    expect(getActiveDirective()).toBeNull();
    disconnectPartySession();

    let emit;
    const network = {
      onEvent(listener) { emit = listener; return () => {}; },
      open: async () => ({ localId: "me", lobbyId: "lobby", epoch: 1, members: ["host", "me"] }),
      send: async () => true,
      leave: async () => {},
    };
    vi.stubGlobal("__cartClashDesktop", { runtime: "electron", getInfo: vi.fn(), steam: { network } });
    initNetcode("KALE2345");
    await Promise.resolve();
    expect(forceDirectiveForTest("rush_hour")).toBe(true);
    emit({ type: "recovering", lobbyId: "lobby", epoch: 1 });
    expect(getConnectionState()).toBe("reconnecting");
    expect(getActiveDirective()).toBeNull();
  });

  it("still sends MSG.join when persistent storage reads and writes are denied", () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new DOMException("Storage denied", "SecurityError");
      },
      setItem() {
        throw new DOMException("Storage denied", "SecurityError");
      },
    });

    expect(() => initNetcode("quickplay")).not.toThrow();
    const ws = socketInstances[socketInstances.length - 1];
    expect(() => ws._emit("open")).not.toThrow();
    const join = ws.sent.find((m) => m.type === MSG.join);
    expect(join).toMatchObject({ type: MSG.join, sessionToken: "" });
    expect(join.clientId).toEqual(expect.any(String));
    expect(join.clientId.length).toBeGreaterThan(0);
    expect(join.name).toMatch(/^PLAYER\d{4}$/);
  });

  it("counts overflow hops within one search only", () => {
    const original = window.location.href;
    try {
      window.history.replaceState({}, "", "?room=quickplay");
      initNetcode("quickplay");
      for (const retryRoom of ["quickplay2","quickplay3"]) {
        socketInstances.at(-1)._emitMessage({ type:MSG.joinRejected, retryRoom });
      }
      expect(getQuickplayHopCount()).toBe(2);
      disconnectPartySession();
      initNetcode("quickplay");
      expect(getQuickplayHopCount()).toBe(0);
    } finally { window.history.replaceState({}, "", original); }
  });

  it("keys cartRaveSessionToken per room so hopping quickplay -> quickplay2 preserves Room 1 token", () => {
    initNetcode("quickplay");
    const ws1 = socketInstances[socketInstances.length - 1];
    ws1._emit("open");
    const join1 = ws1.sent.find((m) => m.type === MSG.join);
    expect(join1.sessionToken).toBe("");
    ws1._emitMessage({ type: MSG.sessionToken, sessionToken: "tok-room1" });
    expect(localStorage.getItem("cartRaveSessionToken:quickplay")).toBe("tok-room1");

    // * Hop to shard 2: must not send Room 1's token or overwrite it.
    initNetcode("quickplay2");
    const ws2 = socketInstances[socketInstances.length - 1];
    ws2._emit("open");
    const join2 = ws2.sent.find((m) => m.type === MSG.join);
    expect(join2.sessionToken).toBe("");
    ws2._emitMessage({ type: MSG.sessionToken, sessionToken: "tok-room2" });
    expect(localStorage.getItem("cartRaveSessionToken:quickplay2")).toBe("tok-room2");
    expect(localStorage.getItem("cartRaveSessionToken:quickplay")).toBe("tok-room1");

    // * Hopping back to Room 1 sends Room 1's preserved token.
    initNetcode("quickplay");
    const ws3 = socketInstances[socketInstances.length - 1];
    ws3._emit("open");
    const join3 = ws3.sent.find((m) => m.type === MSG.join);
    expect(join3.sessionToken).toBe("tok-room1");
  });

  it("falls back to legacy cartRaveSessionToken when per-room key is absent", () => {
    localStorage.setItem("cartRaveSessionToken", "legacy-tok");
    initNetcode("quickplay");
    const ws = socketInstances[socketInstances.length - 1];
    ws._emit("open");
    const join = ws.sent.find((m) => m.type === MSG.join);
    expect(join.sessionToken).toBe("legacy-tok");
  });

  it("ignores delayed events from a replaced socket", () => {
    initNetcode("quickplay");
    const old = socketInstances.at(-1);
    old._emit("open");
    old._emitMessage({ type: MSG.hello, youConnId: "old", hostId: "old", slots: [] });
    hooks.setHostStateForTest({ isHost: true, youConnId: "old", netSlots: [
      { kind: "human", connId: "old" }, { kind: "human", connId: "peer" },
    ] });
    GameState.setRoundPhase("running");
    vi.spyOn(performance, "now").mockReturnValueOnce(performance.now() - 100);
    hooks.handleRemoteClientInput({ throttle: 1, steer: 0, nitro: false }, "peer", 1);
    hooks.drainRemoteInputJitterBuffers();
    expect(hooks.getHostInputTimingForTest("peer")).not.toBeNull();
    initNetcode("quickplay2");
    expect(hooks.getHostInputTimingForTest("peer")).toBeNull();
    const current = socketInstances.at(-1);
    current._emit("open");
    current._emitMessage({ type: MSG.hello, youConnId: "new", hostId: "new", slots: [] });
    old._emit("close");
    old._emit("error");
    old._emitMessage({ type: MSG.hello, youConnId: "old", hostId: "old", slots: [] });
    expect(getConnectionState()).toBe("ok");
    expect(getYouConnId()).toBe("new");
  });

  it("tears down old P2P connections and resets netcode state on WS auto-reconnect MSG.hello", async () => {
    initNetcode("quickplay");
    const ws = socketInstances[socketInstances.length - 1];
    ws._emit("open");
    ws._emitMessage({
      type: MSG.hello,
      youConnId: "c1",
      hostId: "h1",
      slots: [
        { slotId: 0, kind: "human", connId: "h1", name: "H", color: "pink" },
        { slotId: 1, kind: "human", connId: "c1", name: "C", color: "blue" },
      ],
      round: { phase: "running", startedAtMs: 1000, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });
    expect(getYouConnId()).toBe("c1");
    ws._emitMessage({ type: MSG.turnCredentials, servers: [{ urls: "stun:stun.example" }] });

    // * Seed active P2P PC, snapshot buffer, slots stamp, and attribution cache before drop.
    await P2P.handleSignalingMessage({
      type: MSG.sdpOffer,
      fromConnId: "h1",
      sdp: { type: "offer", sdp: "O1" },
    });
    expect(P2P.hasPeerConnection("h1")).toBe(true);
    hooks.dispatchP2P(
      {
        type: MSG.hostTransform,
        seq: 50,
        tHost: 1_772_345_678_900,
        carts: [{ p: [1, 2, 3], q: [0, 0, 0, 1], lv: [0, 0, 0], av: [0, 0, 0] }],
        attr: { h: [[1, 0, 1, 10, 0, 100]], s: [0, 0, 0, 0], c: [] },
      },
      "h1",
    );
    ws._emitMessage({
      type: MSG.slots,
      serverNowMs: 99_999,
      slots: [
        { slotId: 0, kind: "human", connId: "h1", name: "H", color: "pink" },
        { slotId: 1, kind: "human", connId: "c1", name: "C", color: "blue" },
      ],
    });
    expect(hooks.getBufferLength()).toBe(1);
    const epochBefore = hooks.getHostEpoch();

    // * WS drops -> PartySocket auto-reconnects and emits open -> new MSG.hello arrives.
    ws._emit("close", { code: 1006, reason: "drop" });
    expect(getConnectionState()).toBe("reconnecting");
    ws._emit("open");
    expect(getConnectionState()).toBe("ok");

    ws._emitMessage({
      type: MSG.hello,
      youConnId: "c2",
      hostId: "h2",
      slots: [
        { slotId: 0, kind: "human", connId: "h2", name: "H2", color: "pink" },
        { slotId: 1, kind: "human", connId: "c2", name: "C2", color: "green" },
      ],
      round: { phase: "lobby", startedAtMs: 0, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });

    expect(getYouConnId()).toBe("c2");
    expect(P2P.hasPeerConnection("h1")).toBe(false);
    expect(hooks.getBufferLength()).toBe(0);
    expect(hooks.getHostEpoch()).toBe(epochBefore + 1);
    expect(hooks.getLastAttributionCache()).toBeNull();

    // * MSG.slots with a lower serverNowMs must be accepted because lastSlotsServerMs reset to 0.
    ws._emitMessage({
      type: MSG.slots,
      serverNowMs: 500,
      slots: [
        { slotId: 0, kind: "human", connId: "h2", name: "H2", color: "pink" },
        { slotId: 1, kind: "human", connId: "c2", name: "C2", color: "yellow" },
      ],
    });
    expect(hooks.getLastAttributionCache()).toBeNull();
  });

  it("clears lastAttributionCache on MSG.round podium -> lobby rematch transition", () => {
    initNetcode("quickplay");
    const ws = socketInstances[socketInstances.length - 1];
    ws._emit("open");
    ws._emitMessage({
      type: MSG.hello,
      youConnId: "c1",
      hostId: "h1",
      slots: [
        { slotId: 0, kind: "human", connId: "h1", name: "H", color: "pink" },
        { slotId: 1, kind: "human", connId: "c1", name: "C", color: "blue" },
      ],
      round: { phase: "running", startedAtMs: 1000, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });

    hooks.dispatchP2P(
      {
        type: MSG.hostTransform,
        seq: 1,
        tHost: 1_772_345_678_900,
        carts: [{ p: [0, 0, 0], q: [0, 0, 0, 1], lv: [0, 0, 0], av: [0, 0, 0] }],
        attr: { h: [[1, 0, 1, 10, 0, 100]], s: [0, 0, 0, 0], c: [] },
      },
      "h1",
    );
    expect(hooks.getLastAttributionCache()).not.toBeNull();

    ws._emitMessage({
      type: MSG.round,
      round: { phase: "podium", startedAtMs: 1000, winnerSlotIndex: 0, scores: { 0: 1, 1: 0, 2: 0, 3: 0 } },
    });
    ws._emitMessage({
      type: MSG.round,
      round: { phase: "lobby", startedAtMs: 0, scores: { 0: 0, 1: 0, 2: 0, 3: 0 } },
    });

    expect(hooks.getLastAttributionCache()).toBeNull();
  });

  it("disconnectPartySession re-enables remote bodies when clearing hostMigrationAwaitingFirstSnap", () => {
    const remoteBody = { setEnabled: vi.fn() };
    const remoteCollider = { setEnabled: vi.fn() };
    const localBody = { setEnabled: vi.fn() };
    setRefs({
      getAllCartsRef: () => [
        { body: remoteBody, collider: remoteCollider },
        { body: localBody, collider: { setEnabled: vi.fn() } },
      ],
    });
    hooks.setHostStateForTest({
      isHost: false,
      youConnId: "me",
      netSlots: [
        { kind: "human", connId: "newHost" },
        { kind: "human", connId: "me" },
      ],
    });
    hooks.setHostIdForTest("oldHost");
    hooks.applyHostMigration({ hostId: "newHost" });
    expect(remoteBody.setEnabled).toHaveBeenCalledWith(false);
    expect(remoteCollider.setEnabled).toHaveBeenCalledWith(false);

    remoteBody.setEnabled.mockClear();
    remoteCollider.setEnabled.mockClear();
    disconnectPartySession();

    expect(remoteBody.setEnabled).toHaveBeenCalledWith(true);
    expect(remoteCollider.setEnabled).toHaveBeenCalledWith(true);
  });
});
