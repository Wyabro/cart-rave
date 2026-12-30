// @vitest-environment happy-dom
// p2p-signaling.test.js — proves the WebRTC signaling handshake is now reachable end-to-end.
// Uses a mock RTCPeerConnection (happy-dom has no WebRTC) to exercise the REAL p2p.js and
// netcode.js code paths: host createOffer -> sdp_offer -> client answer -> ondatachannel ->
// DataChannel open -> binary onmessage -> netcode dispatch -> netStateBuffer.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as P2P from "../../src/netcode/p2p.js";
import { __netcodeTestHooks as hooks } from "../../src/netcode.js";
import { MSG } from "../../shared/protocol.js";
import { CONFIG } from "../../src/config.js";
import { encodeHostStateSnapshot } from "../../src/netcode/binary.js";
import { INPUT_PROTOCOL, decodeInputFrame, encodeInputFrame } from "../../src/netcode/inputFrame.js";
import { MAX_P2P_BINARY_BYTES, MAX_P2P_JSON_CHARS } from "../../src/netcode/p2pLimits.js";

let createdPCs = [];

class MockRTCDataChannel {
  constructor(label, protocol = "") {
    this.label = label;
    this.protocol = protocol;
    this.readyState = "connecting";
    this.binaryType = "blob";
    this.bufferedAmount = 0;
    this.onopen = null;
    this.onclose = null;
    this.onmessage = null;
    this.sent = [];
  }
  send(payload) { this.sent.push(payload); }
  close() { this.readyState = "closed"; if (this.onclose) this.onclose(); }
  _open() { this.readyState = "open"; if (this.onopen) this.onopen(); }
  _receive(data) { if (this.onmessage) this.onmessage({ data }); }
}

class MockRTCPeerConnection {
  constructor(config) {
    this.config = config;
    this.onicecandidate = null;
    this.oniceconnectionstatechange = null;
    this.ondatachannel = null;
    this.localDescription = null;
    this.remoteDescription = null;
    this.iceConnectionState = "new";
    this.signalingState = "stable";
    this.dataChannels = [];
    this.addedIce = [];
    this.closed = false;
    this.restartIceCalls = 0;
    this.statsReport = new Map();
    createdPCs.push(this);
  }
  createDataChannel(label, options) {
    const dc = new MockRTCDataChannel(label, options?.protocol);
    this.dataChannels.push(dc);
    return dc;
  }
  async createOffer() {
    if (this.signalingState === "closed") throw new Error("InvalidStateError: closed");
    return { type: "offer", sdp: "MOCK_OFFER" };
  }
  async createAnswer() {
    if (this.signalingState !== "have-remote-offer") {
      throw new Error(`InvalidStateError: createAnswer in ${this.signalingState}`);
    }
    return { type: "answer", sdp: "MOCK_ANSWER" };
  }
  async setLocalDescription(d) {
    if (this.signalingState === "closed") throw new Error("InvalidStateError: closed");
    if (d.type === "offer") {
      if (this.signalingState !== "stable" && this.signalingState !== "have-local-offer") {
        throw new Error(`InvalidStateError: local offer in ${this.signalingState}`);
      }
      this.signalingState = "have-local-offer";
    } else if (d.type === "answer") {
      if (this.signalingState !== "have-remote-offer") {
        throw new Error(`InvalidStateError: local answer in ${this.signalingState}`);
      }
      this.signalingState = "stable";
    }
    this.localDescription = d;
  }
  async setRemoteDescription(d) {
    if (this.signalingState === "closed") throw new Error("InvalidStateError: closed");
    if (d.type === "offer") {
      if (this.signalingState !== "stable") {
        throw new Error(`InvalidStateError: remote offer in ${this.signalingState}`);
      }
      this.signalingState = "have-remote-offer";
    } else if (d.type === "answer") {
      if (this.signalingState !== "have-local-offer") {
        throw new Error(`InvalidStateError: remote answer in ${this.signalingState}`);
      }
      this.signalingState = "stable";
    }
    this.remoteDescription = d;
  }
  async addIceCandidate(c) { this.addedIce.push(c); }
  setConfiguration(config) { this.config = config; }
  restartIce() { this.restartIceCalls += 1; }
  async getStats() { return this.statsReport; }
  close() {
    this.closed = true;
    this.iceConnectionState = "closed";
    this.signalingState = "closed";
    this.oniceconnectionstatechange?.();
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const cartSnap = () => [{ p: [1, 2, 3], q: [0, 0, 0, 1], lv: [0, 0, 0], av: [0, 0, 0] }];

beforeEach(() => {
  globalThis.RTCPeerConnection = MockRTCPeerConnection;
  createdPCs = [];
  P2P.closeAllConnections();
  hooks.resetNetState();
});

describe("host is the offerer (createOffer is now reachable)", () => {
  it("host initiateP2PConnection creates the DataChannel, generates an offer, and emits sdp_offer", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });

    await P2P.initiateP2PConnection("clientA");

    expect(createdPCs).toHaveLength(1);                       // ✓ RTCPeerConnection created
    expect(createdPCs[0].dataChannels[0].label).toBe("physics");
    expect(createdPCs[0].localDescription).toEqual({ type: "offer", sdp: "MOCK_OFFER" }); // ✓ SDP offer generated
    const offer = sent.find((m) => m.type === MSG.sdpOffer);
    expect(offer).toBeTruthy();
    expect(offer.targetConnId).toBe("clientA");
  });

  it("non-host initiateP2PConnection stays a no-op (only the host offers)", async () => {
    const sent = [];
    P2P.initP2P({ host: false, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("hostA");
    expect(createdPCs).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("host relays ICE candidates for the peer connection", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    const cand = { candidate: "candidate:1 1 udp 1 1.2.3.4 1234 typ host", sdpMid: "0", sdpMLineIndex: 0 };
    createdPCs[0].onicecandidate({ candidate: cand });
    const ice = sent.find((m) => m.type === MSG.iceCandidate);
    expect(ice).toBeTruthy();
    expect(ice.targetConnId).toBe("clientA");
    expect(ice.candidate).toEqual(cand);
  });

  it("host applies the peer's sdp_answer", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    await P2P.handleSignalingMessage({ type: MSG.sdpAnswer, fromConnId: "clientA", sdp: { type: "answer", sdp: "A" } });
    expect(createdPCs[0].remoteDescription).toEqual({ type: "answer", sdp: "A" }); // ✓ SDP answer received
  });
});

describe("guest input format negotiation", () => {
  const sample = (seq) => ({
    type: MSG.clientInput, seq, tClient: 123456.7891011,
    input: { steer: -1 / 3, throttle: 0.875, hop: true, nitro: false },
  });

  it("uses each new host's protocol for both queued and live input after migration", async () => {
    for (const [hostId, protocol] of [["A", INPUT_PROTOCOL], ["B", ""], ["C", "unknown"], ["D", INPUT_PROTOCOL]]) {
      P2P.closeAllConnections();
      P2P.initP2P({ host: false, hostId, sendSignal: () => {} });
      await P2P.handleSignalingMessage({ type: MSG.sdpOffer, fromConnId: hostId, sdp: { type: "offer", sdp: "O" } });
      const dc = new MockRTCDataChannel("physics", protocol);
      createdPCs.at(-1).ondatachannel({ channel: dc });
      P2P.sendToPeer(hostId, sample(1));
      P2P.sendToPeer(hostId, sample(2));
      dc._open();
      P2P.sendToPeer(hostId, sample(3));
      P2P.sendToPeer(hostId, sample(0x100000000));
      expect(dc.sent).toHaveLength(3);
      for (const [i, seq] of [[0, 2], [1, 3]]) {
        if (protocol === INPUT_PROTOCOL) expect(decodeInputFrame(dc.sent[i])).toStrictEqual(sample(seq));
        else expect(dc.sent[i]).toBe(JSON.stringify(sample(seq)));
      }
      expect(dc.sent[2]).toBe(JSON.stringify(sample(0x100000000)));
    }
  });

  it("accepts legacy JSON and new binary inputs on the host, rejecting malformed frames and snapshots", async () => {
    const onInput = vi.fn(), onState = vi.fn();
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput, onState });
    await P2P.initiateP2PConnection("guest");
    const dc = createdPCs[0].dataChannels[0];
    expect(dc.protocol).toBe(INPUT_PROTOCOL);
    dc._open();
    dc._receive(JSON.stringify(sample(1)));
    dc._receive(encodeInputFrame(sample(2)));
    const padded = new Uint8Array(36);
    padded.set(new Uint8Array(encodeInputFrame(sample(3))), 2);
    dc._receive(padded.subarray(2, 34));
    dc._receive(new Blob([encodeInputFrame(sample(4))]));
    dc._receive(new ArrayBuffer(32));
    dc._receive(encodeHostStateSnapshot({ seq: 5, tHost: 1234, carts: cartSnap() }));
    await flush();
    expect(onInput.mock.calls).toEqual([1, 2, 3, 4].map((seq) => [sample(seq).input, "guest", seq]));
    expect(onState).not.toHaveBeenCalled();
  });

  it("discards an input Blob if the channel changed before conversion finished", async () => {
    const onInput = vi.fn(), onState = vi.fn();
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput, onState });
    await P2P.initiateP2PConnection("guest");
    const dc = createdPCs[0].dataChannels[0];
    dc._open();
    dc._receive(new Blob([encodeInputFrame(sample(1))]));
    P2P.closeAllConnections();
    P2P.initP2P({ host: false, hostId: "guest", sendSignal: () => {}, onInput, onState });
    await flush();
    expect(onInput).not.toHaveBeenCalled();
    expect(onState).not.toHaveBeenCalled();
  });
});

describe("selected WebRTC transport stats", () => {
  it("reports RTT and relay use from the transport-selected candidate pair", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    createdPCs[0].statsReport = new Map([
      ["transport", { id: "transport", type: "transport", selectedCandidatePairId: "pair" }],
      ["pair", {
        id: "pair", type: "candidate-pair", state: "succeeded", currentRoundTripTime: 0.052,
        localCandidateId: "local", remoteCandidateId: "remote",
      }],
      ["local", { id: "local", type: "local-candidate", candidateType: "host" }],
      ["remote", { id: "remote", type: "remote-candidate", candidateType: "relay" }],
    ]);

    await expect(P2P.getPeerTransportStats("clientA")).resolves.toEqual({
      rttMs: 52,
      localCandidateType: "host",
      remoteCandidateType: "relay",
      relay: true,
    });
  });

  it("falls back to a nominated successful pair and rejects missing RTT", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    createdPCs[0].statsReport = new Map([
      ["pair", {
        id: "pair", type: "candidate-pair", state: "succeeded", nominated: true,
        currentRoundTripTime: 0.031, localCandidateId: "local", remoteCandidateId: "remote",
      }],
      ["local", { id: "local", candidateType: "srflx" }],
      ["remote", { id: "remote", candidateType: "host" }],
    ]);
    await expect(P2P.getPeerTransportStats("clientA")).resolves.toMatchObject({
      rttMs: 31,
      relay: false,
    });

    createdPCs[0].statsReport = new Map([
      ["pair", { id: "pair", type: "candidate-pair", state: "succeeded", nominated: true }],
    ]);
    await expect(P2P.getPeerTransportStats("clientA")).resolves.toBeNull();
    await expect(P2P.getPeerTransportStats("missing")).resolves.toBeNull();
  });
});

describe("DEEPSEC-1 signaling ACL + ICE cap", () => {
  it("non-host drops an sdp_offer that is not from the seated host", async () => {
    const sent = [];
    P2P.initP2P({
      host: false,
      hostId: "hostA",
      sendSignal: (m) => sent.push(m),
      onInput: () => {},
      onState: () => {},
    });
    await P2P.handleSignalingMessage({
      type: MSG.sdpOffer,
      fromConnId: "stranger",
      sdp: { type: "offer", sdp: "O" },
    });
    expect(createdPCs).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("caps pending ICE per peer at 64", async () => {
    P2P.initP2P({
      host: false,
      hostId: "hostA",
      sendSignal: () => {},
      onInput: () => {},
      onState: () => {},
    });
    const cand = { candidate: "candidate:1 1 udp 1 1.2.3.4 1234 typ host", sdpMid: "0" };
    for (let i = 0; i < 80; i += 1) {
      await P2P.handleSignalingMessage({
        type: MSG.iceCandidate,
        fromConnId: "hostA",
        candidate: cand,
      });
    }
    expect(P2P.getPendingIceCountForTest("hostA")).toBe(64);
  });
});

describe("non-host answers and opens the channel", () => {
  it("client answers an offer and forwards snapshots by identity or within the received view bounds", async () => {
    const states = [];
    const sent = [];
    // Route the received binary through the REAL netcode dispatch into netStateBuffer.
    hooks.setHostIdForTest("hostA");
    P2P.initP2P({
      host: false,
      sendSignal: (m) => sent.push(m),
      onInput: () => {},
      onState: (data, connId) => { states.push({ data, connId }); hooks.dispatchP2P(data, connId); },
    });

    await P2P.handleSignalingMessage({ type: MSG.sdpOffer, fromConnId: "hostA", sdp: { type: "offer", sdp: "O" } });

    const answer = sent.find((m) => m.type === MSG.sdpAnswer);
    expect(answer).toBeTruthy();
    expect(answer.targetConnId).toBe("hostA");
    const pc = createdPCs[createdPCs.length - 1];
    expect(pc.remoteDescription).toEqual({ type: "offer", sdp: "O" });
    expect(typeof pc.ondatachannel).toBe("function");

    // Host's "physics" channel arrives, opens, and delivers a binary snapshot.
    const dc = new MockRTCDataChannel("physics");
    pc.ondatachannel({ channel: dc });
    dc._open();                                              // ✓ DataChannel open
    expect(dc.readyState).toBe("open");
    expect(dc.binaryType).toBe("arraybuffer");

    const buf = encodeHostStateSnapshot({ seq: 1, tHost: 1000, carts: cartSnap() });
    dc._receive(buf);                                        // ✓ binary snapshot flows

    expect(states).toHaveLength(1);
    expect(states[0].connId).toBe("hostA");
    expect(states[0].data).toBe(buf);                         // NET-PERF-3: no per-frame copy
    expect(hooks.getBufferLength()).toBe(1);                 // ✓ netStateBuffer fills

    // Some runtimes deliver a view despite binaryType. Exclude both padding regions.
    const next = encodeHostStateSnapshot({ seq: 2, tHost: 1025, carts: cartSnap() });
    const padded = new Uint8Array(next.byteLength + 7).fill(0xff);
    padded.set(new Uint8Array(next), 3);
    dc._receive(padded.subarray(3, 3 + next.byteLength));

    expect(states).toHaveLength(2);
    expect(states[1].data).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(states[1].data)).toEqual(new Uint8Array(next));
    expect(hooks.getBufferLength()).toBe(2);
  });

  it("drops oversized DataChannel frames before they reach onState/JSON.parse", async () => {
    const states = [];
    hooks.setHostIdForTest("hostA");
    P2P.initP2P({
      host: false,
      sendSignal: () => {},
      onInput: () => {},
      onState: (data, connId) => { states.push({ data, connId }); },
    });
    await P2P.handleSignalingMessage({ type: MSG.sdpOffer, fromConnId: "hostA", sdp: { type: "offer", sdp: "O" } });
    const pc = createdPCs[createdPCs.length - 1];
    const dc = new MockRTCDataChannel("physics");
    pc.ondatachannel({ channel: dc });
    dc._open();

    dc._receive(encodeHostStateSnapshot({ seq: 1, tHost: 1000, carts: cartSnap() })); // within limit — flows
    dc._receive(new ArrayBuffer(MAX_P2P_BINARY_BYTES + 1));                            // over — dropped
    dc._receive("x".repeat(MAX_P2P_JSON_CHARS + 1));                                   // over — dropped pre-parse

    expect(states).toHaveLength(1); // only the legitimate frame reached onState
    expect(states[0].data).toBeInstanceOf(ArrayBuffer);
  });
});

describe("TURN credentials applied to live peer connections", () => {
  const turn = [{ urls: "turn:turn.example:3478", username: "user", credential: "secret" }];
  const start = (host = true) => {
    const sent = [];
    P2P.initP2P({ host, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    return sent;
  };
  afterEach(() => {
    P2P.closeAllConnections();
    vi.useRealTimers();
    window.history.replaceState({}, "", "/");
  });

  it("refreshes before expiration, retries timed-out renewals, clears stale relay state and cancels on teardown", async () => {
    vi.useFakeTimers();
    const sent = start(false);
    P2P.setTurnServers(turn, 60_000);
    vi.advanceTimersByTime(59_999);
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([{ type: MSG.requestTurnCredentials }]);
    vi.advanceTimersByTime(2500);
    await P2P.handleSignalingMessage({ type: MSG.sdpOffer, fromConnId: "host", sdp: { type: "offer", sdp: "A" } });
    expect(createdPCs[0].config.iceServers[0].urls).toMatch(/^stun:/);
    vi.advanceTimersByTime(7100);
    expect(sent.filter(m => m.type === MSG.requestTurnCredentials)).toHaveLength(2);
    P2P.setTurnServers(turn, 60_000);
    expect(createdPCs[0].config.iceServers).toEqual(turn);
    P2P.closeAllConnections();
    vi.advanceTimersByTime(80_000);
    expect(sent.filter(m => m.type === MSG.requestTurnCredentials)).toHaveLength(2);
    start();
    await P2P.initiateP2PConnection("other");
    expect(createdPCs[1].config.iceServers[0].urls).toMatch(/^stun:/);
  });

  it("enforces relay-only QA through reconfiguration and starts an in-place ICE restart for a live relay", async () => {
    window.history.replaceState({}, "", "/?relayOnly=1");
    const sent = start();
    P2P.setTurnServers(turn);
    await P2P.initiateP2PConnection("guest");
    const pc = createdPCs[0];
    expect(pc.config.iceTransportPolicy).toBe("relay");
    await P2P.handleSignalingMessage({ type: MSG.sdpAnswer, fromConnId: "guest", sdp: { type: "answer", sdp: "A" } });
    pc.dataChannels[0]._open();
    const createOffer = vi.spyOn(pc, "createOffer");
    P2P.setTurnServers([{ ...turn[0], credential: "renewed" }]);
    await flush();
    expect(pc.config.iceTransportPolicy).toBe("relay");
    expect(createOffer).toHaveBeenCalledWith({ iceRestart: true });
    expect(sent.at(-1)).toMatchObject({ type: MSG.sdpOffer, iceRestart: true, targetConnId: "guest" });
    expect(pc.closed).toBe(false);
    expect(createdPCs).toHaveLength(1);
  });

  async function liveHost() {
    const sent = start();
    await P2P.initiateP2PConnection("guest");
    const pc = createdPCs[0];
    await P2P.handleSignalingMessage({ type: MSG.sdpAnswer, fromConnId: "guest", sdp: { type: "answer", sdp: "A" } });
    pc.dataChannels[0]._open();
    return { pc, sent };
  }

  it.each([
    ["relay", "host", 0.05, true],
    ["host", "host", 0.05, false],
    ["host", "relay", undefined, true],
    ["host", "srflx", undefined, false],
    ["host", undefined, 0.05, true],
    ["host", "unknown", 0.05, true],
  ])("checks both candidate types (%s, %s) independently of RTT %s", async (local, remote, rtt, restart) => {
    const { pc, sent } = await liveHost();
    pc.statsReport = new Map([
      ["pair", { type: "candidate-pair", state: "succeeded", nominated: true, currentRoundTripTime: rtt, localCandidateId: "here", remoteCandidateId: "there" }],
      ["here", { candidateType: local }],
      ["there", { candidateType: remote }],
    ]);
    P2P.setTurnServers(turn);
    await flush();
    expect(sent.some(m => m.iceRestart)).toBe(restart);
    if (rtt == null) expect(await P2P.getPeerTransportStats("guest")).toBeNull();
  });

  it("renews an unknown route once when stats throw and the credential arrives twice", async () => {
    const { pc, sent } = await liveHost();
    vi.spyOn(pc, "getStats").mockRejectedValue(new Error("unavailable"));
    const offers = vi.spyOn(pc, "createOffer");
    P2P.setTurnServers(turn);
    P2P.setTurnServers([{ ...turn[0] }]);
    await flush();
    expect(offers).toHaveBeenCalledTimes(1);
    expect(sent.filter(m => m.iceRestart)).toHaveLength(1);
  });

  it("waits for stable signaling and retries a failed offer without closing the channel", async () => {
    vi.useFakeTimers();
    const { pc, sent } = await liveHost();
    pc.signalingState = "have-local-offer";
    const offers = vi.spyOn(pc, "createOffer").mockRejectedValueOnce(new Error("busy"));
    P2P.setTurnServers(turn);
    await vi.advanceTimersByTimeAsync(500);
    expect(offers).not.toHaveBeenCalled();
    pc.signalingState = "stable";
    await vi.advanceTimersByTimeAsync(3000);
    expect(offers).toHaveBeenCalledTimes(2);
    expect(sent.filter(m => m.iceRestart)).toHaveLength(1);
    expect(pc.closed).toBe(false);
  });

  it("resends the existing offer after a signaling error", async () => {
    vi.useFakeTimers();
    const { pc } = await liveHost();
    const sendSignal = vi.fn().mockRejectedValueOnce(new Error("busy"));
    P2P.initP2P({ host: true, sendSignal, onInput: () => {}, onState: () => {} });
    const offers = vi.spyOn(pc, "createOffer");
    P2P.setTurnServers(turn);
    await vi.advanceTimersByTimeAsync(1200);
    expect(offers).toHaveBeenCalledTimes(1);
    expect(sendSignal).toHaveBeenCalledTimes(2);
    expect(sendSignal.mock.calls[0]).toEqual(sendSignal.mock.calls[1]);
  });

  it("retries relay offer when sendSignal returns false because the signaling socket is not open (N4)", async () => {
    vi.useFakeTimers();
    const { pc } = await liveHost();
    const sendSignal = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    P2P.initP2P({ host: true, sendSignal, onInput: () => {}, onState: () => {} });
    const offers = vi.spyOn(pc, "createOffer");
    P2P.setTurnServers(turn);
    await vi.advanceTimersByTimeAsync(1200);
    expect(offers).toHaveBeenCalledTimes(1);
    expect(sendSignal).toHaveBeenCalledTimes(2);
    expect(sendSignal.mock.calls[0]).toEqual(sendSignal.mock.calls[1]);
  });

  it("retries rejected relay configuration before sending an offer", async () => {
    vi.useFakeTimers();
    const { pc, sent } = await liveHost();
    const configure = vi.spyOn(pc, "setConfiguration").mockImplementationOnce(() => { throw new Error("busy"); });
    P2P.setTurnServers(turn);
    expect(sent.some(m => m.iceRestart)).toBe(false);
    await vi.advanceTimersByTimeAsync(1200);
    expect(configure).toHaveBeenCalledTimes(2);
    expect(sent.filter(m => m.iceRestart)).toHaveLength(1);
  });

  it("stops restarting before the safety window closes", async () => {
    vi.useFakeTimers();
    const { pc } = await liveHost();
    const offers = vi.spyOn(pc, "createOffer").mockRejectedValue(new Error("busy"));
    P2P.setTurnServers(turn);
    await vi.advanceTimersByTimeAsync(50_000);
    expect(offers.mock.calls.length).toBeGreaterThan(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(pc.closed).toBe(false);
  });

  it.each(["migration", "peer removal", "lost credentials"])("cancels a retry after %s", async reason => {
    vi.useFakeTimers();
    const { pc, sent } = await liveHost();
    const offers = vi.spyOn(pc, "createOffer").mockRejectedValueOnce(new Error("busy"));
    P2P.setTurnServers(turn);
    await vi.advanceTimersByTimeAsync(10);
    if (reason === "migration") P2P.closeAllConnections();
    if (reason === "peer removal") P2P.prunePeers([]);
    if (reason === "lost credentials") P2P.setTurnServers([]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(offers).toHaveBeenCalledTimes(1);
    expect(sent.some(m => m.iceRestart)).toBe(false);
  });

  it("keeps the answerer's connected peer across a host-requested ICE restart", async () => {
    const sent = start(false);
    const offer = { type: MSG.sdpOffer, fromConnId: "host", sdp: { type: "offer", sdp: "A" } };
    await P2P.handleSignalingMessage(offer);
    await P2P.handleSignalingMessage({ ...offer, iceRestart: true });
    expect(sent.filter(m => m.type === MSG.sdpAnswer)).toHaveLength(2);
    expect(createdPCs).toHaveLength(1);
    expect(createdPCs[0].closed).toBe(false);
  });

  it("clears the relay on credential failure and does not poll without bindings", async () => {
    vi.useFakeTimers();
    const sent = start();
    P2P.setTurnServers(turn, 60_000);
    await P2P.initiateP2PConnection("guest");
    P2P.setTurnServers([], 0);
    expect(createdPCs[0].config.iceServers[0].urls).toMatch(/^stun:/);
    vi.advanceTimersByTime(100_000);
    expect(sent.some(m => m.type === MSG.requestTurnCredentials)).toBe(false);
  });

  it("setTurnServers updates iceServers on already-created PCs", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    expect(createdPCs).toHaveLength(1);
    const turn = [{ urls: "turn:turn.example:3478", username: "u", credential: "p" }];
    P2P.setTurnServers(turn);
    expect(createdPCs[0].config.iceServers).toEqual(turn);
  });

  it("beginIceServersWait gates initiate until setTurnServers or timeout", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    P2P.beginIceServersWait(50);
    let opened = false;
    const p = P2P.initiateP2PConnection("clientB").then(() => { opened = true; });
    await flush();
    expect(opened).toBe(false);
    P2P.setTurnServers([{ urls: "stun:stun.example" }]);
    await p;
    expect(opened).toBe(true);
    expect(createdPCs).toHaveLength(1);
  });

  it("re-entrant beginIceServersWait releases prior waiters and still settles the new wait", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    P2P.beginIceServersWait(5000);
    const p1 = P2P.waitForIceServers();
    P2P.beginIceServersWait(5000);
    const p2 = P2P.waitForIceServers();

    // * Prior wait must not hang forever when the second wait is the one that settles.
    let p1Done = false;
    void p1.then(() => { p1Done = true; });
    await flush();
    expect(p1Done).toBe(true);

    P2P.setTurnServers([{ urls: "stun:stun.example" }]);
    await Promise.race([
      Promise.all([p1, p2]),
      new Promise((_, reject) => setTimeout(() => reject(new Error("ice wait hung")), 200)),
    ]);
  });
});

describe("netcode fix: host opens offers to every non-self human peer", () => {
  it("ensureHostPeerConnections offers to each human peer and skips self + NPCs", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({
      isHost: true,
      youConnId: "H",
      netSlots: [
        { kind: "human", connId: "H" },     // self — skip
        { kind: "human", connId: "C1" },    // peer — offer
        { kind: "npc", connId: null },      // npc — skip
        { kind: "human", connId: "C2" },    // peer — offer
      ],
    });

    hooks.ensureHostPeerConnections();
    await flush();

    const offeredTo = sent.filter((m) => m.type === MSG.sdpOffer).map((m) => m.targetConnId).sort();
    expect(offeredTo).toEqual(["C1", "C2"]);
    expect(createdPCs).toHaveLength(2);
  });

  it("is idempotent — a repeat slots update does not re-offer an existing peer", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({
      isHost: true,
      youConnId: "H",
      netSlots: [{ kind: "human", connId: "H" }, { kind: "human", connId: "C1" }],
    });

    hooks.ensureHostPeerConnections();
    await flush();
    hooks.ensureHostPeerConnections();
    await flush();

    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(1);
    expect(createdPCs).toHaveLength(1);
  });

  it("non-host never offers (guard holds even if called directly)", async () => {
    const sent = [];
    P2P.initP2P({ host: false, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({
      isHost: false,
      youConnId: "C1",
      netSlots: [{ kind: "human", connId: "H" }, { kind: "human", connId: "C1" }],
    });
    hooks.ensureHostPeerConnections();
    await flush();
    expect(sent).toHaveLength(0);
    expect(createdPCs).toHaveLength(0);
  });
});

describe("ICE candidate buffering (race before remote description)", () => {
  const iceInit = (label) => ({
    candidate: `candidate:1 1 udp 1 1.2.3.4 1234 typ host ${label}`,
    sdpMid: "0",
    sdpMLineIndex: 0,
  });

  it("buffers ICE that arrives before the offer, then flushes on setRemoteDescription", async () => {
    P2P.initP2P({ host: false, sendSignal: () => {}, onInput: () => {}, onState: () => {} });

    // ICE races ahead of SDP — no PC yet; must not be dropped.
    await P2P.handleSignalingMessage({
      type: MSG.iceCandidate,
      fromConnId: "hostA",
      candidate: iceInit("early-1"),
    });
    expect(createdPCs).toHaveLength(0);

    await P2P.handleSignalingMessage({
      type: MSG.sdpOffer,
      fromConnId: "hostA",
      sdp: { type: "offer", sdp: "O" },
    });
    const pc = createdPCs[0];
    expect(pc.remoteDescription).toEqual({ type: "offer", sdp: "O" });
    expect(pc.addedIce).toHaveLength(1);
    expect(pc.addedIce[0].candidate).toContain("early-1");
  });

  it("buffers ICE that arrives after PC creation but before remote description is ready", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    const pc = createdPCs[0];

    // Offer is local-only so far; remote description not set yet.
    await P2P.handleSignalingMessage({
      type: MSG.iceCandidate,
      fromConnId: "clientA",
      candidate: iceInit("mid-race"),
    });
    expect(pc.addedIce).toHaveLength(0);

    await P2P.handleSignalingMessage({
      type: MSG.sdpAnswer,
      fromConnId: "clientA",
      sdp: { type: "answer", sdp: "A" },
    });
    expect(pc.addedIce).toHaveLength(1);
    expect(pc.addedIce[0].candidate).toContain("mid-race");
  });
});

describe("ICE disconnect grace (transient vs terminal)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not tear down immediately on iceConnectionState disconnected", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    const pc = createdPCs[0];
    expect(P2P.hasPeerConnection("clientA")).toBe(true);

    pc.iceConnectionState = "disconnected";
    pc.oniceconnectionstatechange();

    expect(P2P.hasPeerConnection("clientA")).toBe(true);
    expect(pc.closed).toBe(false);
  });

  it("tears down if disconnected persists past the grace window", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    const pc = createdPCs[0];

    pc.iceConnectionState = "disconnected";
    pc.oniceconnectionstatechange();
    vi.advanceTimersByTime(P2P.getIceDisconnectGraceMs());

    expect(P2P.hasPeerConnection("clientA")).toBe(false);
    expect(pc.closed).toBe(true);
  });

  it("cancels grace teardown if ICE recovers to connected", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    const pc = createdPCs[0];

    pc.iceConnectionState = "disconnected";
    pc.oniceconnectionstatechange();
    pc.iceConnectionState = "connected";
    pc.oniceconnectionstatechange();
    vi.advanceTimersByTime(P2P.getIceDisconnectGraceMs());

    expect(P2P.hasPeerConnection("clientA")).toBe(true);
    expect(pc.closed).toBe(false);
  });

  it("tears down immediately on iceConnectionState failed", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("clientA");
    const pc = createdPCs[0];

    pc.iceConnectionState = "failed";
    pc.oniceconnectionstatechange();

    expect(P2P.hasPeerConnection("clientA")).toBe(false);
    expect(pc.closed).toBe(true);
  });
});

describe("host P2P maintain / mid-match reconnect", () => {
  const hostSlots = (peers) => [
    { kind: "human", connId: "H" },
    ...peers.map((connId) => ({ kind: "human", connId })),
    { kind: "npc", connId: null },
  ];

  beforeEach(() => {
    hooks.clearPeerReconnectCooldowns();
  });

  it("offers to a human peer with no existing PC", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });

    hooks.maintainHostPeerConnections();
    await flush();

    expect(sent.filter((m) => m.type === MSG.sdpOffer).map((m) => m.targetConnId)).toEqual(["C1"]);
    expect(P2P.hasPeerConnection("C1")).toBe(true);
  });

  it("does not re-offer while a healthy DataChannel is open", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });
    await P2P.initiateP2PConnection("C1");
    const pc = createdPCs[0];
    pc.iceConnectionState = "connected";
    pc.dataChannels[0]._open();
    sent.length = 0;

    hooks.maintainHostPeerConnections();
    await flush();

    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(0);
    expect(createdPCs).toHaveLength(1);
  });

  it("re-offers after ICE failed cleaned up the peer", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });
    await P2P.initiateP2PConnection("C1");
    const pc = createdPCs[0];
    pc.iceConnectionState = "failed";
    pc.oniceconnectionstatechange();
    expect(P2P.hasPeerConnection("C1")).toBe(false);
    sent.length = 0;

    hooks.maintainHostPeerConnections();
    await flush();

    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(1);
    expect(P2P.hasPeerConnection("C1")).toBe(true);
  });

  it("re-offers when ICE is up but the DataChannel is closed", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });
    await P2P.initiateP2PConnection("C1");
    const pc = createdPCs[0];
    pc.iceConnectionState = "connected";
    const dc = pc.dataChannels[0];
    dc._open();
    dc.readyState = "closed";
    sent.length = 0;

    hooks.maintainHostPeerConnections();
    await flush();

    expect(pc.closed).toBe(true);
    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(1);
    expect(P2P.hasPeerConnection("C1")).toBe(true);
  });

  it("does not re-offer during ICE disconnected grace", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });
    await P2P.initiateP2PConnection("C1");
    const pc = createdPCs[0];
    pc.iceConnectionState = "disconnected";
    // * Do not fire teardown; grace path leaves the PC tracked.
    sent.length = 0;

    hooks.maintainHostPeerConnections();
    await flush();

    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(0);
    expect(P2P.hasPeerConnection("C1")).toBe(true);
  });

  it("rate-limits reconnect offers per peer", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });

    hooks.maintainHostPeerConnections();
    await flush();
    hooks.maintainHostPeerConnections();
    await flush();

    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(1);
  });

  it("force-reoffers a stuck negotiation after the connecting timeout", async () => {
    let nowMs = 1_000_000;
    const dateNowSpy = vi.spyOn(Date, "now").mockImplementation(() => nowMs);
    try {
      const sent = [];
      P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
      hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });
      await P2P.initiateP2PConnection("C1");
      // * PC exists, DC still connecting — within timeout maintain must not thrash.
      sent.length = 0;
      hooks.maintainHostPeerConnections();
      await flush();
      expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(0);

      const timeoutMs = CONFIG.net.p2pConnectingTimeoutMs ?? 10000;
      nowMs += timeoutMs + 1;
      // * Cooldown from a prior maintain must not block the stale-negotiation path.
      hooks.clearPeerReconnectCooldowns();
      hooks.maintainHostPeerConnections();
      await flush();

      expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(1);
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it("non-host maintain is a no-op", async () => {
    const sent = [];
    P2P.initP2P({ host: false, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: false, youConnId: "C1", netSlots: hostSlots(["C1"]) });
    hooks.maintainHostPeerConnections();
    await flush();
    expect(sent).toHaveLength(0);
    expect(createdPCs).toHaveLength(0);
  });
});

describe("HOST-TAB-1e: demoted / stale-offer guards (session generation)", () => {
  const hostSlots = (peers) => [
    { kind: "human", connId: "H" },
    ...peers.map((connId) => ({ kind: "human", connId })),
    { kind: "npc", connId: null },
  ];

  it("demoted mid-await initiate emits no offer and leaves no PC", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    P2P.beginIceServersWait(5000);
    const pending = P2P.initiateP2PConnection("clientA");
    await flush();
    expect(createdPCs).toHaveLength(0);

    P2P.closeAllConnections();
    P2P.initP2P({ host: false, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    await pending;

    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(0);
    expect(P2P.hasPeerConnection("clientA")).toBe(false);
  });

  it("demoted after createOffer sends no offer", async () => {
    let resolveOffer;
    const originalCreateOffer = MockRTCPeerConnection.prototype.createOffer;
    MockRTCPeerConnection.prototype.createOffer = function createOfferHang() {
      return new Promise((resolve) => {
        resolveOffer = () => resolve({ type: "offer", sdp: "MOCK_OFFER" });
      });
    };
    try {
      const sent = [];
      P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
      const pending = P2P.initiateP2PConnection("clientA");
      await flush();
      expect(createdPCs).toHaveLength(1);

      P2P.closeAllConnections();
      P2P.initP2P({ host: false, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
      resolveOffer();
      await pending;

      expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(0);
      expect(P2P.hasPeerConnection("clientA")).toBe(false);
    } finally {
      MockRTCPeerConnection.prototype.createOffer = originalCreateOffer;
    }
  });

  it("host ignores inbound sdpOffer and creates no PC", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    await P2P.handleSignalingMessage({
      type: MSG.sdpOffer,
      fromConnId: "stalePeer",
      sdp: { type: "offer", sdp: "STALE" },
    });
    expect(createdPCs).toHaveLength(0);
    expect(P2P.hasPeerConnection("stalePeer")).toBe(false);
    expect(sent.filter((m) => m.type === MSG.sdpAnswer)).toHaveLength(0);
  });

  it("closeAll invalidates in-flight answerer ICE wait", async () => {
    const sent = [];
    P2P.initP2P({ host: false, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    P2P.beginIceServersWait(5000);
    const pending = P2P.handleSignalingMessage({
      type: MSG.sdpOffer,
      fromConnId: "hostA",
      sdp: { type: "offer", sdp: "O" },
    });
    await flush();

    P2P.closeAllConnections();
    P2P.initP2P({ host: false, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    await pending;

    expect(sent.filter((m) => m.type === MSG.sdpAnswer)).toHaveLength(0);
    expect(P2P.hasPeerConnection("hostA")).toBe(false);
  });

  it("ensureHostPeerConnections during negotiation sends zero offers and closes nothing", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    hooks.setHostStateForTest({ isHost: true, youConnId: "H", netSlots: hostSlots(["C1"]) });
    await P2P.initiateP2PConnection("C1");
    const pc = createdPCs[0];
    sent.length = 0;

    hooks.ensureHostPeerConnections();
    await flush();

    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(0);
    expect(P2P.hasPeerConnection("C1")).toBe(true);
    expect(pc.closed).toBe(false);
  });
});

describe("P2P Bundle 2 robustness fixes", () => {
  it("non-host tears down stale PC on mid-match host re-offer under strict signalingState", async () => {
    const sent = [];
    const states = [];
    hooks.setHostIdForTest("hostA");
    P2P.initP2P({
      host: false,
      hostId: "hostA",
      sendSignal: (m) => sent.push(m),
      onInput: () => {},
      onState: (data, connId) => { states.push({ data, connId }); },
    });

    // * First handshake completes and opens DC.
    await P2P.handleSignalingMessage({
      type: MSG.sdpOffer,
      fromConnId: "hostA",
      sdp: { type: "offer", sdp: "OFFER_1" },
    });
    const pc1 = createdPCs[0];
    const dc1 = new MockRTCDataChannel("physics");
    pc1.ondatachannel({ channel: dc1 });
    dc1._open();
    // * Simulate stuck/mid-negotiation state on pc1 before re-offer:
    // * even if pc1 is in "have-remote-offer", re-offer must replace pc1 cleanly.
    pc1.signalingState = "have-remote-offer";
    sent.length = 0;

    // * Host forces a re-offer mid-match + follows immediately with ICE.
    const pOffer = P2P.handleSignalingMessage({
      type: MSG.sdpOffer,
      fromConnId: "hostA",
      sdp: { type: "offer", sdp: "OFFER_2" },
    });
    const pIce = P2P.handleSignalingMessage({
      type: MSG.iceCandidate,
      fromConnId: "hostA",
      candidate: { candidate: "candidate:1 1 udp 1 1.2.3.4 9999 typ host", sdpMid: "0" },
    });
    await Promise.all([pOffer, pIce]);

    expect(pc1.closed).toBe(true);
    expect(createdPCs).toHaveLength(2);
    const pc2 = createdPCs[1];
    expect(pc2.closed).toBe(false);
    expect(pc2.remoteDescription).toEqual({ type: "offer", sdp: "OFFER_2" });
    expect(pc2.addedIce).toHaveLength(1);
    expect(sent.filter((m) => m.type === MSG.sdpAnswer)).toHaveLength(1);

    // * Old DC is ignored; new DC delivers states.
    dc1._receive(JSON.stringify({ type: MSG.spill, slotId: 0 }));
    expect(states).toHaveLength(0);
    const dc2 = new MockRTCDataChannel("physics");
    pc2.ondatachannel({ channel: dc2 });
    dc2._open();
    dc2._receive(JSON.stringify({ type: MSG.spill, slotId: 1 }));
    expect(states).toHaveLength(1);
  });

  it("initiateP2PConnection cleans up zombie PC when createOffer or setLocalDescription fails", async () => {
    const origSetLocal = MockRTCPeerConnection.prototype.setLocalDescription;
    MockRTCPeerConnection.prototype.setLocalDescription = async function failSetLocal() {
      throw new Error("SDP failed");
    };
    try {
      P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
      await expect(P2P.initiateP2PConnection("clientZ")).rejects.toThrow("SDP failed");
      expect(P2P.hasPeerConnection("clientZ")).toBe(false);
      expect(createdPCs[0].closed).toBe(true);
    } finally {
      MockRTCPeerConnection.prototype.setLocalDescription = origSetLocal;
    }

    // * Subsequent retry succeeds cleanly now that no zombie PC blocks the slot.
    await P2P.initiateP2PConnection("clientZ");
    expect(P2P.hasPeerConnection("clientZ")).toBe(true);
  });

  it("handleSignalingMessage cleans up wedged peer on signaling failure so retries work", async () => {
    const sent = [];
    P2P.initP2P({ host: false, hostId: "hostA", sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    const origSetRemote = MockRTCPeerConnection.prototype.setRemoteDescription;
    MockRTCPeerConnection.prototype.setRemoteDescription = async function failOnce() {
      MockRTCPeerConnection.prototype.setRemoteDescription = origSetRemote;
      throw new Error("bad sdp");
    };
    try {
      await P2P.handleSignalingMessage({
        type: MSG.sdpOffer,
        fromConnId: "hostA",
        sdp: { type: "offer", sdp: "BAD" },
      });
      expect(P2P.hasPeerConnection("hostA")).toBe(false);
      expect(createdPCs[0].closed).toBe(true);

      await P2P.handleSignalingMessage({
        type: MSG.sdpOffer,
        fromConnId: "hostA",
        sdp: { type: "offer", sdp: "GOOD" },
      });
      expect(P2P.hasPeerConnection("hostA")).toBe(true);
      expect(sent.filter((m) => m.type === MSG.sdpAnswer)).toHaveLength(1);
    } finally {
      MockRTCPeerConnection.prototype.setRemoteDescription = origSetRemote;
    }
  });

  it("drops unreliable sends when dc.bufferedAmount exceeds 64KiB ceiling", async () => {
    P2P.initP2P({ host: true, sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("c1");
    await P2P.initiateP2PConnection("c2");
    const dc1 = createdPCs[0].dataChannels[0];
    const dc2 = createdPCs[1].dataChannels[0];
    dc1._open();
    dc2._open();

    dc1.bufferedAmount = 100_000;
    dc2.bufferedAmount = 1024;
    P2P.sendToAll({ type: "ping" });
    expect(dc1.sent).toHaveLength(0);
    expect(dc2.sent).toHaveLength(1);

    dc2.bufferedAmount = 80_000;
    P2P.sendToPeer("c2", { type: MSG.clientInput, seq: 1, input: {} });
    expect(dc2.sent).toHaveLength(1); // dropped due to backpressure
  });

  it("prunes pendingIceCandidates in prunePeers and drops non-host ICE from non-host strangers", async () => {
    P2P.initP2P({ host: false, hostId: "hostA", sendSignal: () => {}, onInput: () => {}, onState: () => {} });
    const cand = { candidate: "candidate:1 1 udp 1 1.2.3.4 1234 typ host", sdpMid: "0" };

    // * Stranger ICE dropped by non-host ACL.
    await P2P.handleSignalingMessage({ type: MSG.iceCandidate, fromConnId: "stranger", candidate: cand });
    expect(P2P.getPendingIceCountForTest("stranger")).toBe(0);

    // * Host ICE buffered, then pruned if hostA leaves live slots.
    await P2P.handleSignalingMessage({ type: MSG.iceCandidate, fromConnId: "hostA", candidate: cand });
    expect(P2P.getPendingIceCountForTest("hostA")).toBe(1);
    P2P.prunePeers(["otherConn"]);
    expect(P2P.getPendingIceCountForTest("hostA")).toBe(0);
  });

  it("late setTurnServers triggers host re-offer when negotiation completed without open DC", async () => {
    const sent = [];
    P2P.initP2P({ host: true, sendSignal: (m) => sent.push(m), onInput: () => {}, onState: () => {} });
    await P2P.initiateP2PConnection("c1");
    await P2P.handleSignalingMessage({
      type: MSG.sdpAnswer,
      fromConnId: "c1",
      sdp: { type: "answer", sdp: "A" },
    });
    const pc1 = createdPCs[0];
    expect(pc1.dataChannels[0].readyState).toBe("connecting");
    sent.length = 0;

    P2P.setTurnServers([{ urls: "turn:turn.example:3478", username: "u", credential: "p" }]);
    await flush();

    expect(pc1.closed).toBe(true);
    expect(pc1.restartIceCalls).toBe(0);
    expect(createdPCs).toHaveLength(2);
    expect(sent.filter((m) => m.type === MSG.sdpOffer)).toHaveLength(1);
  });

  it("sendEventToPeer returns false until DC opens and fires onPeerOpen on host", async () => {
    const opened = [];
    P2P.initP2P({
      host: true,
      sendSignal: () => {},
      onInput: () => {},
      onState: () => {},
      onPeerOpen: (connId) => opened.push(connId),
    });

    // Before PC exists
    expect(P2P.sendEventToPeer("late1", { type: MSG.spill, eid: "s12.0.1" })).toBe(false);

    await P2P.initiateP2PConnection("late1");
    const dc = createdPCs[0].dataChannels[0];
    expect(dc.readyState).toBe("connecting");
    expect(P2P.sendEventToPeer("late1", { type: MSG.spill, eid: "s12.0.1" })).toBe(false);
    expect(opened).toEqual([]);

    // Opening the DataChannel notifies host and allows immediate delivery
    dc._open();
    expect(opened).toEqual(["late1"]);
    expect(P2P.sendEventToPeer("late1", { type: MSG.spill, eid: "s12.0.1" })).toBe(true);
    expect(dc.sent).toHaveLength(1);
    expect(JSON.parse(dc.sent[0])).toEqual({ type: MSG.spill, eid: "s12.0.1" });
  });
});
