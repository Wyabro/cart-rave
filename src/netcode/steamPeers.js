import { MSG } from "../../shared/protocol.js";
import { decodeInputFrame, encodeInputFrame } from "./inputFrame.js";
import { isP2PBinaryWithinLimit, isP2PJsonWithinLimit } from "./p2pLimits.js";

const hostEvents = new Set([MSG.spill, MSG.koConfirm, MSG.directive, MSG.spillBonus]);
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function encodeEvent(data) {
  try {
    if (!hostEvents.has(data?.type)) return null;
    const text = JSON.stringify(data);
    if (!isP2PJsonWithinLimit(text.length)) return null;
    const bytes = encoder.encode(text);
    return isP2PBinaryWithinLimit(bytes.byteLength) ? bytes : null;
  } catch {
    return null;
  }
}

// A received view may only cover part of an IPC buffer. Reuse full frames.
function frameBuffer(bytes) {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) return bytes.buffer;
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/**
 * The lobby authenticates IDs and drops old epochs before dispatch. Only the
 * host opens links to seated guests. No direct guest-to-guest gameplay.
 * @param {(toId: string, lane: "input"|"state"|"event", bytes: Uint8Array) => boolean} send
 */
export function createSteamPeers(send) {
  let members = new Set();
  const peers = new Set();
  const blockedEvents = new Set();
  let session = null;

  function forceClosePeer(id) {
    peers.delete(id);
    blockedEvents.delete(id);
  }

  function prunePeers(live) {
    for (const id of peers) if (!live.has(id)) forceClosePeer(id);
  }

  function closeAllConnections() {
    session = null;
    peers.clear();
    blockedEvents.clear();
  }

  function setMembers(ids) {
    const valid = Array.isArray(ids) && ids.length <= 4 &&
      ids.every(id => typeof id === "string" && id.length > 0) && new Set(ids).size === ids.length;
    members = valid ? new Set(ids) : new Set();
    if (session && !members.has(session.localId)) closeAllConnections();
    prunePeers(members);
  }

  function initP2P(options) {
    closeAllConnections();
    if (!members.has(options.localId) || !members.has(options.hostId) ||
        options.host !== (options.localId === options.hostId)) return;
    session = options;
    if (!session.host) peers.add(session.hostId);
  }

  async function initiateP2PConnection(id) {
    if (!session?.host || id === session.localId || !members.has(id) || peers.has(id)) return;
    peers.add(id);
    session.onPeerOpen?.(id);
  }

  function transmit(id, lane, bytes) {
    try {
      return send(id, lane, bytes) === true;
    } catch {
      // The connection can close between the roster update and a send.
      return false;
    }
  }

  function sendToPeer(id, data) {
    if (!session || session.host || id !== session.hostId || !peers.has(id)) return false;
    const frame = encodeInputFrame(data);
    return !!frame && transmit(id, "input", new Uint8Array(frame));
  }

  function sendEventToPeer(id, data) {
    if (!session?.host || !peers.has(id) || blockedEvents.has(id)) return false;
    const bytes = encodeEvent(data);
    if (!bytes) return false;
    if (transmit(id, "event", bytes)) return true;
    // Netcode owns the bounded, expiring event queue. Preserve event order
    // across a failed send and retry that queue when traffic resumes.
    blockedEvents.add(id);
    return false;
  }

  function sendToAll(data) {
    if (!session?.host) return;
    if (!(data instanceof ArrayBuffer)) {
      for (const id of peers) sendEventToPeer(id, data);
      return;
    }
    if (!data.byteLength || !isP2PBinaryWithinLimit(data.byteLength)) return;
    const bytes = new Uint8Array(data);
    for (const id of peers) {
      if (transmit(id, "state", bytes) && blockedEvents.delete(id)) session.onPeerOpen?.(id);
    }
  }

  function receive(fromId, lane, bytes) {
    if (!session || !peers.has(fromId) || !(bytes instanceof Uint8Array) ||
        !bytes.byteLength || !isP2PBinaryWithinLimit(bytes.byteLength)) return false;
    if (session.host) {
      if (lane !== "input") return false;
      const frame = decodeInputFrame(frameBuffer(bytes));
      if (!frame) return false;
      // Keep late button edges. The game's jitter queue sorts, deduplicates
      // and acknowledges each sequence only after applying the input.
      session.onInput(frame.input, fromId, frame.seq);
      return true;
    }
    if (fromId !== session.hostId) return false;
    if (lane === "state") {
      // Reject wrong-lane data before dispatching to decodeHostStateSnapshot.
      if (bytes.byteLength < 16 || bytes[0] !== 0 || bytes[1] > 4) return false;
      session.onState(frameBuffer(bytes), fromId);
      return true;
    }
    if (lane !== "event") return false;
    let event;
    try {
      event = JSON.parse(decoder.decode(bytes));
    } catch {
      return false;
    }
    if (!hostEvents.has(event?.type)) return false;
    session.onState(event, fromId);
    return true;
  }

  return {
    setMembers, initP2P, initiateP2PConnection, closeAllConnections, prunePeers, forceClosePeer,
    sendToPeer, sendToAll, sendEventToPeer, receive,
    getPeerHealth(id) {
      const ok = peers.has(id);
      return { ok, reason: ok ? "ok" : "missing", ageMs: 0, ice: null };
    },
    // Native link statistics are unavailable until the provider exposes them.
    async getPeerTransportStats() { return null; },
    // Compatibility with the browser transport setup. No ICE / TURN on Steam.
    beginIceServersWait() {},
    async waitForIceServers() {},
    setTurnServers() {},
    async handleSignalingMessage() {},
  };
}
