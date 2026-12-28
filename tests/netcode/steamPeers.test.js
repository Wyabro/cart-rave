import { describe, expect, it, vi } from "vitest";
import { MSG } from "../../shared/protocol.js";
import { createSteamPeers } from "../../src/netcode/steamPeers.js";
import { decodeHostStateSnapshot, encodeHostStateSnapshot } from "../../src/netcode/binary.js";
import { encodeInputFrame } from "../../src/netcode/inputFrame.js";
import { MAX_P2P_BINARY_BYTES } from "../../src/netcode/p2pLimits.js";

const ids = ["76561198000000001", "76561198000000002", "76561198000000003", "76561198000000004"];
const [a, b, c, d] = ids;
const sample = seq => ({
  type: MSG.clientInput, seq, tClient: 1601.5,
  input: { throttle: 1 / 3, steer: -0.74, hop: seq === 1, nitro: true },
});
const input = new Uint8Array(encodeInputFrame(sample(1)));
const state = encodeHostStateSnapshot({ seq: 10, tHost: 1700000000001, carts: [{ p: [1, 2, 3] }, {}, {}, {}] });
const wire = data => new TextEncoder().encode(JSON.stringify(data));

function endpoint(localId, hostId = a) {
  const send = vi.fn(() => true);
  const peer = createSteamPeers(send);
  const callbacks = { onInput: vi.fn(), onState: vi.fn(), onPeerOpen: vi.fn() };
  const init = host => peer.initP2P({ localId, hostId: host, host: localId === host, ...callbacks });
  peer.setMembers(ids);
  init(hostId);
  return { peer, init, send, ...callbacks };
}

describe("Steam gameplay peer transport", () => {
  it("preserves jitter buffer sequences and button edges over compact input", async () => {
    const host = endpoint(a), guest = endpoint(b);
    await host.peer.initiateP2PConnection(b);
    guest.send.mockImplementation((to, lane, data) => host.peer.receive(b, lane, data));
    for (const seq of [2, 1]) {
      expect(guest.peer.sendToPeer(a, sample(seq))).toBe(true);
      expect(guest.send).toHaveBeenLastCalledWith(a, "input", expect.any(Uint8Array));
      expect(guest.send.mock.calls.at(-1)[2].byteLength).toBe(32);
      expect(host.onInput).toHaveBeenLastCalledWith(sample(seq).input, b, seq);
    }
    expect(guest.peer.sendToPeer(a, sample(0))).toBe(false);
    expect(guest.peer.sendToPeer(c, sample(3))).toBe(false);
    expect(host.peer.sendToPeer(b, sample(3))).toBe(false);
    expect(guest.send).toHaveBeenCalledTimes(2);
  });

  it("sends the original snapshots to the three seats and isolates a failed send", async () => {
    const host = endpoint(a), guest = endpoint(d);
    for (const id of [...ids, b, "unknown"]) await host.peer.initiateP2PConnection(id);
    expect(host.onPeerOpen.mock.calls).toEqual([[b], [c], [d]]);
    host.send.mockImplementation((id, lane, bytes) => {
      if (id === b) throw new Error("link closed");
      if (id === c) return false;
      const ipc = new Uint8Array(bytes.length + 4);
      ipc.set(bytes, 2);
      return guest.peer.receive(a, lane, ipc.subarray(2, -2));
    });
    host.peer.sendToAll(state);
    expect(host.send.mock.calls.map(([id, lane, bytes]) => [id, lane, bytes.byteLength]))
      .toEqual([[b, "state", 224], [c, "state", 224], [d, "state", 224]]);
    expect(guest.onState).toHaveBeenCalledWith(state, a);
    expect(decodeHostStateSnapshot(guest.onState.mock.calls[0][0])).toMatchObject({
      seq: 10, tHost: 1700000000001, carts: [{ p: [1, 2, 3] }, {}, {}, {}],
    });
  });

  it("uses only the reliable event lane for host one-shots", async () => {
    const host = endpoint(a), guest = endpoint(b);
    await host.peer.initiateP2PConnection(b);
    host.send.mockImplementation((id, lane, bytes) => guest.peer.receive(a, lane, bytes));
    for (const type of [MSG.koConfirm, MSG.directive, MSG.spill, MSG.spillBonus]) {
      const data = { type, eid: "e1" };
      expect(host.peer.sendEventToPeer(b, data)).toBe(true);
      expect(host.send).toHaveBeenLastCalledWith(b, "event", wire(data));
      expect(guest.onState).toHaveBeenLastCalledWith(data, a);
    }
    expect(host.peer.sendEventToPeer(b, { type: MSG.hostRound })).toBe(false);
    expect(guest.peer.sendEventToPeer(a, { type: MSG.spill })).toBe(false);
    guest.peer.sendToAll(state);
    expect(guest.send).not.toHaveBeenCalled();
  });

  it("signals the existing bounded event queue to retry once a blocked peer recovers", async () => {
    const host = endpoint(a);
    await host.peer.initiateP2PConnection(b);
    host.send.mockReturnValueOnce(false);
    expect(host.peer.sendEventToPeer(b, { type: MSG.directive })).toBe(false);
    expect(host.peer.sendEventToPeer(b, { type: MSG.spill })).toBe(false);
    expect(host.send).toHaveBeenCalledTimes(1);
    host.peer.sendToAll(state);
    host.peer.sendToAll(state);
    expect(host.onPeerOpen.mock.calls).toEqual([[b], [b]]);
    expect(host.peer.sendEventToPeer(b, { type: MSG.spill })).toBe(true);
  });

  it("rejects wrong roles, unknown peers, malformed packets and oversized data", async () => {
    const host = endpoint(a), guest = endpoint(b);
    await host.peer.initiateP2PConnection(b);
    const big = new Uint8Array(MAX_P2P_BINARY_BYTES + 1);
    expect(host.peer.receive(c, "input", input)).toBe(false);
    expect(host.peer.receive(b, "input", input.subarray(1))).toBe(false);
    expect(host.peer.receive(b, "event", wire({ type: MSG.spill }))).toBe(false);
    expect(host.peer.receive(b, "state", new Uint8Array(state))).toBe(false);
    expect(host.onInput).not.toHaveBeenCalled();
    expect(host.onState).not.toHaveBeenCalled();
    expect(guest.peer.receive(c, "state", new Uint8Array(state))).toBe(false);
    expect(guest.peer.receive(a, "input", input)).toBe(false);
    expect(guest.peer.receive(a, "state", input)).toBe(false);
    expect(guest.peer.receive(a, "state", big)).toBe(false);
    for (const data of [null, big, input, wire({ type: MSG.gameStart }), wire(null), wire([]), new Uint8Array([255])]) {
      expect(guest.peer.receive(a, "event", data)).toBe(false);
    }
    expect(guest.onState).not.toHaveBeenCalled();
    host.peer.sendToAll(big.buffer);
    expect(host.peer.sendEventToPeer(b, { type: MSG.spill, id: "界".repeat(6000) })).toBe(false);
    expect(host.send).not.toHaveBeenCalled();
  });

  it("closes departed seats and permits a new input stream after a rejoin", async () => {
    const host = endpoint(a);
    await host.peer.initiateP2PConnection(b);
    expect(host.peer.receive(b, "input", input)).toBe(true);
    host.peer.prunePeers(new Set([a, c]));
    expect(host.peer.getPeerHealth(b).ok).toBe(false);
    host.peer.setMembers([a, c]);
    await host.peer.initiateP2PConnection(b);
    expect(host.peer.receive(b, "input", input)).toBe(false);
    host.peer.setMembers([a, c, b]);
    await host.peer.initiateP2PConnection(b);
    expect(host.peer.getPeerHealth(b).ok).toBe(true);
    expect(host.peer.receive(b, "input", input)).toBe(true);
    host.peer.setMembers([b, c]);
    expect(host.peer.receive(b, "input", input)).toBe(false);
  });

  it("drops old-host traffic on migration and during shutdown", async () => {
    const guest = endpoint(c);
    guest.peer.closeAllConnections();
    expect(guest.peer.receive(a, "state", new Uint8Array(state))).toBe(false);
    guest.init(b);
    expect(guest.peer.receive(a, "state", new Uint8Array(state))).toBe(false);
    expect(guest.peer.receive(b, "state", new Uint8Array(state))).toBe(true);
    guest.init(c);
    await guest.peer.initiateP2PConnection(a);
    expect(guest.peer.receive(a, "state", new Uint8Array(state))).toBe(false);
    expect(guest.peer.receive(a, "input", input)).toBe(true);
  });

  it("requires a valid authenticated roster and consistent role", async () => {
    const guest = endpoint(b);
    guest.peer.initP2P({ localId: b, hostId: a, host: true });
    await guest.peer.initiateP2PConnection(a);
    expect(guest.peer.getPeerHealth(a).ok).toBe(false);
    for (const ids of [[a], [b], [a, b, b], [a, b, c, d, "extra"], [1, b], null]) {
      guest.peer.setMembers(ids);
      guest.init(a);
      expect(guest.peer.sendToPeer(a, sample(1))).toBe(false);
    }
  });
});
