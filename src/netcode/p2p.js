import { MSG } from "../../shared/protocol.js";
import { INPUT_PROTOCOL, encodeInputFrame, decodeInputFrame } from "./inputFrame.js";
import { isP2PBinaryWithinLimit, isP2PJsonWithinLimit } from "./p2pLimits.js";
import { devLog } from "../utils/devLog.js";

/** Grace period before treating ICE "disconnected" as a hard failure (ms). */
const ICE_DISCONNECT_GRACE_MS = 5000;

let isHost = false;
/** Seated host conn id — inbound offers from anyone else are dropped. */
let p2pHostId = null;
const MAX_PENDING_ICE_PER_PEER = 64;
const MAX_PENDING_ICE_PEERS = 8;
/** Backpressure ceiling (bytes) above which unreliable 40Hz/60Hz sends drop rather than bloat SCTP. */
const MAX_P2P_BUFFERED_AMOUNT = 65536;
const peerConnections = new Map();
const dataChannels = new Map();
/** @type {Map<string, RTCIceCandidateInit[]>} ICE candidates that arrived before setRemoteDescription. */
const pendingIceCandidates = new Map();
/**
 * Per-peer promise chain so offer/answer/ICE handlers never interleave on the same
 * RTCPeerConnection (WS delivers them fire-and-forget without awaiting).
 * @type {Map<string, Promise<void>>}
 */
const signalingChains = new Map();
/**
 * Pending ICE "disconnected" → teardown timers. Cleared on recovery or peer cleanup.
 * @type {Map<string, ReturnType<typeof setTimeout>>}
 */
const iceDisconnectGraceTimers = new Map();
/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const relayRenewalTimers = new Map();
const DIRECT_CANDIDATE_TYPES = new Set(["host", "srflx", "prflx"]);
/** @type {Map<string, number>} connId → Date.now() when the RTCPeerConnection was created. */
const peerCreatedAtMs = new Map();
const STUN_FALLBACK = [{ urls: "stun:stun.l.google.com:19302" }];
/** @type {RTCIceServer[]} */
let iceServers = STUN_FALLBACK;
/** @type {ReturnType<typeof setTimeout> | null} */
let turnRefreshTimer = null;
let turnRetryDelayMs = 5000;
let relayOnly = false;
let signalingSend = null;
let onInputCallback = null;
let onStateCallback = null;
let onPeerOpenCallback = null;

/**
 * Last-wins buffer for client→host input while the host DataChannel is not open.
 * Contract: only MSG.clientInput (from netcode.js) uses {@link sendToPeer}. Lobby
 * control (color pick, ready, host away/present) rides the PartyKit WebSocket and
 * must never enter this buffer — intermediate frames would be overwritten.
 * @type {object | ArrayBuffer | null}
 */
let pendingInputPayload = null;
/** @type {string | null} */
let pendingInputTarget = null;

/**
 * Gates offer/answer PC creation until TURN credentials arrive (or timeout).
 * Prevents building RTCPeerConnections with STUN-only config when TURN is on the way.
 * @type {Promise<void>}
 */
let iceServersReady = Promise.resolve();
/** @type {(() => void) | null} */
let iceServersReadyResolve = null;
/** True once setTurnServers ran or the wait timed out for this wait cycle. */
let iceServersReadySettled = true;
/** @type {ReturnType<typeof setTimeout> | null} Active wait-timeout; cleared on settle / re-entry. */
let iceServersReadyTimeout = null;
/**
 * Bumped only in {@link closeAllConnections}. In-flight initiate / answerer awaits
 * capture the value and abort when it changes so a demoted host cannot finish an offer
 * after tear-down (HOST-TAB-1 second-migrate freeze).
 * @type {number}
 */
let sessionGeneration = 0;

/**
 * Initialize P2P settings.
 * @param {object} params
 * @param {string} [params.localId]
 * @param {boolean} params.host
 * @param {string | null} [params.hostId]
 * @param {function} params.sendSignal
 * @param {function} params.onInput
 * @param {function} params.onState
 * @param {function | null} [params.onPeerOpen]
 */
export function initP2P({ localId, host, hostId = null, sendSignal, onInput, onState, onPeerOpen = null }) {
  isHost = host;
  // Test both endpoints with ?relayOnly=1. Never pass this setting to invitees.
  relayOnly = new URLSearchParams(globalThis.location?.search).get("relayOnly") === "1";
  p2pHostId = typeof hostId === "string" && hostId ? hostId : null;
  signalingSend = sendSignal;
  onInputCallback = onInput;
  onStateCallback = onState;
  onPeerOpenCallback = typeof onPeerOpen === "function" ? onPeerOpen : null;
}

/** @param {number} gen */
function hostSessionStillValid(gen) {
  return isHost && gen === sessionGeneration;
}

/** @param {number} gen */
function answererSessionStillValid(gen) {
  return !isHost && gen === sessionGeneration;
}

/** Clear the wait timer and resolve any in-flight iceServersReady waiter. */
function settleIceServersWait() {
  if (iceServersReadyTimeout != null) {
    clearTimeout(iceServersReadyTimeout);
    iceServersReadyTimeout = null;
  }
  if (!iceServersReadySettled) {
    iceServersReadySettled = true;
    const resolve = iceServersReadyResolve;
    iceServersReadyResolve = null;
    resolve?.();
  }
}

/**
 * Begin waiting for TURN credentials before creating peer connections.
 * Call immediately before requesting credentials from the server.
 * Safe to call again while a wait is open: prior waiters are released, then a
 * fresh window starts (rapid rejoin / double requestTurnCredentials must not hang).
 * @param {number} [timeoutMs=2500]
 */
export function beginIceServersWait(timeoutMs = 2500) {
  // * Re-entry must not orphan holders of the previous iceServersReady promise —
  // * overwriting iceServersReadyResolve left them pending forever after setTurnServers
  // * or the first timer settled the wrong generation.
  settleIceServersWait();
  iceServersReadySettled = false;
  iceServersReady = new Promise((resolve) => {
    iceServersReadyResolve = resolve;
    const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 2500;
    iceServersReadyTimeout = setTimeout(() => {
      iceServersReadyTimeout = null;
      if (!iceServersReadySettled) setTurnServers([], 5000);
    }, ms);
  });
}

/**
 * Wait until TURN credentials are applied (or the wait timed out / never started).
 * @returns {Promise<void>}
 */
export function waitForIceServers() {
  return iceServersReady;
}

/** @returns {RTCConfiguration} */
function iceConfiguration() {
  return relayOnly ? { iceServers, iceTransportPolicy: "relay" } : { iceServers };
}

/** @param {number} refreshInMs @param {boolean} available */
function scheduleTurnRefresh(refreshInMs, available) {
  clearTimeout(turnRefreshTimer);
  turnRefreshTimer = null;
  if (available) turnRetryDelayMs = 5000;
  // A room without relay bindings explicitly sends zero. Don't poll it.
  if (!Number.isFinite(refreshInMs) || refreshInMs <= 0) return;
  // Give guests a head start updating their configuration before a relay restart.
  let delay = Math.max(1000, refreshInMs) + (isHost ? 2000 : 0);
  if (!available) {
    delay = Math.max(delay, turnRetryDelayMs) + Math.random() * 2000;
    turnRetryDelayMs = Math.min(turnRetryDelayMs * 2, 60_000);
  }
  turnRefreshTimer = setTimeout(() => {
    turnRefreshTimer = null;
    beginIceServersWait();
    try {
      signalingSend?.({ type: MSG.requestTurnCredentials });
    } catch {
      setTurnServers([], 5000);
    }
  }, delay);
}

/** @param {string} connId */
function cancelRelayRenewal(connId) {
  clearTimeout(relayRenewalTimers.get(connId));
  relayRenewalTimers.delete(connId);
}

// An existing relay allocation can expire even after setConfiguration. Ask
// both sides to gather fresh candidates in-place, keeping the DataChannel.
// Leave headroom within the server's 60s renewal window for the last handshake.
/** @param {string} connId @param {RTCPeerConnection} pc */
function renewRelay(connId, pc) {
  const gen = sessionGeneration;
  const lease = iceServers;
  const current = () => hostSessionStillValid(gen) && peerConnections.get(connId) === pc && lease === iceServers;
  const deadline = Date.now() + 45_000;
  let delay = 1000;
  let configured = false;
  let localOfferSet = false;
  function retry() {
    if (!current()) return;
    if (Date.now() + delay >= deadline) {
      console.warn("[p2p] Relay restart retries exhausted, retaining current connection");
      return;
    }
    relayRenewalTimers.set(connId, setTimeout(attempt, delay));
    delay = Math.min(delay * 2, 8000);
  }
  async function attempt() {
    if (!current()) return;
    relayRenewalTimers.delete(connId);
    if (Date.now() >= deadline) return;
    try {
      if (!configured) {
        pc.setConfiguration(iceConfiguration());
        configured = true;
      }
      if (!localOfferSet) {
        if (pc.signalingState !== "stable") return retry();
        // The RTT sample can be missing even when both candidate types are known.
        // Only skip a proven direct connection. Empty or failed stats still renew.
        const pair = relayOnly ? null : await selectedPair(pc).catch(() => null);
        if (!current() || (pair && DIRECT_CANDIDATE_TYPES.has(pair.localCandidateType)
          && DIRECT_CANDIDATE_TYPES.has(pair.remoteCandidateType))) return;
        if (pc.signalingState !== "stable") return retry();
        const offer = await pc.createOffer({ iceRestart: true });
        if (!current()) return;
        await pc.setLocalDescription(offer);
        localOfferSet = true;
      }
      // A failed send leaves a pending local offer. Retry that exact offer.
      if (!current() || pc.signalingState !== "have-local-offer") return;
      const sent = await signalingSend?.({ type: MSG.sdpOffer, targetConnId: connId, iceRestart: true, sdp: pc.localDescription });
      if (sent === false) retry();
    } catch {
      retry();
    }
  }
  void attempt();
}

/**
 * Apply a room lease or clear stale credentials on fallback.
 * @param {RTCIceServer[]} servers
 * @param {number} [refreshInMs]
 */
export function setTurnServers(servers, refreshInMs = 0) {
  const available = Array.isArray(servers) && servers.length > 0;
  scheduleTurnRefresh(refreshInMs, available);
  settleIceServersWait();
  // Duplicate replies can race a timeout retry. Keep the in-flight restart.
  const relay = available && servers.find(s => s.credential);
  if (relay && iceServers.some(s => s.username === relay.username && s.credential === relay.credential)) return;
  iceServers = available ? servers : STUN_FALLBACK;
  for (const [connId, pc] of peerConnections.entries()) {
    cancelRelayRenewal(connId);
    if (available && isHost && pc.remoteDescription && dataChannels.get(connId)?.readyState === "open") {
      renewRelay(connId, pc);
      continue;
    }
    try {
      pc.setConfiguration(iceConfiguration());
    } catch {
      console.warn("[p2p] setConfiguration failed");
      continue;
    }
    if (!available || !isHost || !pc.remoteDescription) continue;
    if (pc.iceConnectionState !== "connected" && pc.iceConnectionState !== "completed") {
      // Late TURN after an initial STUN-only negotiation with no data channel.
      cleanupPeer(connId);
      void initiateP2PConnection(connId).catch((e) => {
        console.warn("[p2p] Late-TURN re-offer failed", e);
      });
    }
  }
}

/**
 * Create a new RTCPeerConnection.
 * @param {string} connId
 * @returns {RTCPeerConnection}
 */
function createPeerConnection(connId) {
  const pc = new RTCPeerConnection(iceConfiguration());
  peerConnections.set(connId, pc);
  peerCreatedAtMs.set(connId, Date.now());

  pc.onicecandidate = (event) => {
    if (peerConnections.get(connId) !== pc) return;
    if (event.candidate && signalingSend) {
      // * Prefer plain JSON init — RTCIceCandidate does not always stringify cleanly
      // * across the PartyKit hop without toJSON().
      const cand = typeof event.candidate.toJSON === "function"
        ? event.candidate.toJSON()
        : event.candidate;
      signalingSend({
        type: MSG.iceCandidate,
        targetConnId: connId,
        candidate: cand
      });
    }
  };

  pc.oniceconnectionstatechange = () => {
    if (peerConnections.get(connId) !== pc) return;
    const state = pc.iceConnectionState;
    devLog(`[p2p] Peer ${connId} state: ${state}`);
    // * "failed" / "closed" are terminal. "disconnected" is often transient
    // * (packet loss, network switch) — WebRTC can self-heal, so only tear
    // * down if it stays disconnected past the grace window.
    if (state === "failed" || state === "closed") {
      cleanupPeer(connId);
      return;
    }
    if (state === "disconnected") {
      scheduleIceDisconnectCleanup(connId, pc);
      return;
    }
    // * connected / completed / checking / new — ICE recovered or still negotiating.
    clearIceDisconnectGrace(connId);
  };

  return pc;
}

/**
 * @param {string} connId
 */
function clearIceDisconnectGrace(connId) {
  const timer = iceDisconnectGraceTimers.get(connId);
  if (timer != null) {
    clearTimeout(timer);
    iceDisconnectGraceTimers.delete(connId);
  }
}

/**
 * Arm a one-shot grace teardown if ICE stays in "disconnected".
 * @param {string} connId
 * @param {RTCPeerConnection} pc
 */
function scheduleIceDisconnectCleanup(connId, pc) {
  clearIceDisconnectGrace(connId);
  const timer = setTimeout(() => {
    iceDisconnectGraceTimers.delete(connId);
    const current = peerConnections.get(connId);
    // * Only tear down if this is still the same PC and still disconnected.
    if (current === pc && current.iceConnectionState === "disconnected") {
      console.warn(`[p2p] ICE disconnect grace expired for peer ${connId}; tearing down`);
      cleanupPeer(connId);
    }
  }, ICE_DISCONNECT_GRACE_MS);
  iceDisconnectGraceTimers.set(connId, timer);
}

/**
 * Cleans up a peer connection.
 * @param {string} connId
 * @param {{ keepSignalingChain?: boolean }} [opts]
 */
function cleanupPeer(connId, { keepSignalingChain = false } = {}) {
  clearIceDisconnectGrace(connId);
  cancelRelayRenewal(connId);
  peerCreatedAtMs.delete(connId);
  const pc = peerConnections.get(connId);
  if (pc) {
    peerConnections.delete(connId);
    pc.onicecandidate = null;
    pc.oniceconnectionstatechange = null;
    pc.ondatachannel = null;
    try { pc.close(); } catch (e) {}
  }
  dataChannels.delete(connId);
  pendingIceCandidates.delete(connId);
  if (!keepSignalingChain) {
    signalingChains.delete(connId);
  }
}

/**
 * Force-remove a peer so the host can re-offer (mid-match recovery).
 * @param {string} connId
 */
export function forceClosePeer(connId) {
  cleanupPeer(connId);
}

/**
 * @typedef {"ok" | "missing" | "dead" | "disconnected" | "channel_down" | "negotiating"} PeerHealthReason
 */

/**
 * Snapshot of whether a peer can currently carry gameplay traffic.
 * @param {string} connId
 * @returns {{ ok: boolean, reason: PeerHealthReason, ice: string | null, ageMs: number }}
 */
export function getPeerHealth(connId) {
  const pc = peerConnections.get(connId);
  if (!pc) {
    return { ok: false, reason: "missing", ice: null, ageMs: 0 };
  }
  const ice = pc.iceConnectionState;
  const createdAt = peerCreatedAtMs.get(connId);
  const ageMs = createdAt != null ? Math.max(0, Date.now() - createdAt) : 0;
  const dc = dataChannels.get(connId);

  if (ice === "failed" || ice === "closed") {
    return { ok: false, reason: "dead", ice, ageMs };
  }
  if (dc && dc.readyState === "open") {
    return { ok: true, reason: "ok", ice, ageMs };
  }
  // * Transient ICE loss — grace timer may still recover; do not re-offer yet.
  if (ice === "disconnected") {
    return { ok: false, reason: "disconnected", ice, ageMs };
  }
  // * ICE looks fine but the DataChannel died or never bound.
  if (
    (ice === "connected" || ice === "completed") &&
    (!dc || dc.readyState === "closed" || dc.readyState === "closing")
  ) {
    return { ok: false, reason: "channel_down", ice, ageMs };
  }
  return { ok: false, reason: "negotiating", ice, ageMs };
}

/**
 * Normalize a wire ICE payload into an RTCIceCandidateInit.
 * @param {any} candidate
 * @returns {RTCIceCandidateInit | null}
 */
function normalizeIceCandidate(candidate) {
  if (!candidate) return null;
  // * Already an init dict (or RTCIceCandidate with enumerable fields).
  if (typeof candidate === "object") {
    if (typeof candidate.candidate === "string" || candidate.candidate === "") {
      return {
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid ?? undefined,
        sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
        usernameFragment: candidate.usernameFragment ?? undefined,
      };
    }
  }
  return null;
}

/**
 * Queue an ICE candidate until the remote description is set for this peer.
 * @param {string} connId
 * @param {any} candidate
 */
function bufferIceCandidate(connId, candidate) {
  const init = normalizeIceCandidate(candidate);
  if (!init) return;
  let queue = pendingIceCandidates.get(connId);
  if (!queue) {
    if (pendingIceCandidates.size >= MAX_PENDING_ICE_PEERS) return;
    queue = [];
    pendingIceCandidates.set(connId, queue);
  }
  if (queue.length >= MAX_PENDING_ICE_PER_PEER) return;
  queue.push(init);
}

/**
 * Queue or apply a single ICE candidate for a peer.
 * Uses `pc.remoteDescription` (not a side flag) so we never addIceCandidate too early.
 * @param {RTCPeerConnection} pc
 * @param {string} connId
 * @param {any} candidate
 */
async function enqueueOrAddIceCandidate(pc, connId, candidate) {
  const init = normalizeIceCandidate(candidate);
  if (!init) return;

  // * Browsers throw InvalidStateError if remote description is not set yet.
  if (!pc.remoteDescription) {
    let queue = pendingIceCandidates.get(connId);
    if (!queue) {
      if (pendingIceCandidates.size >= MAX_PENDING_ICE_PEERS) return;
      queue = [];
      pendingIceCandidates.set(connId, queue);
    }
    if (queue.length >= MAX_PENDING_ICE_PER_PEER) return;
    queue.push(init);
    return;
  }

  try {
    const ice = typeof RTCIceCandidate === "function" ? new RTCIceCandidate(init) : init;
    await pc.addIceCandidate(ice);
  } catch (e) {
    console.error("[p2p] Error adding ICE candidate", e);
  }
}

/**
 * Apply any ICE candidates that were buffered while remote description was pending.
 * @param {RTCPeerConnection} pc
 * @param {string} connId
 */
async function flushPendingIceCandidates(pc, connId) {
  const queue = pendingIceCandidates.get(connId);
  if (!queue || queue.length === 0) return;
  pendingIceCandidates.delete(connId);
  if (!pc.remoteDescription) return;
  for (const init of queue) {
    try {
      const ice = typeof RTCIceCandidate === "function" ? new RTCIceCandidate(init) : init;
      await pc.addIceCandidate(ice);
    } catch (e) {
      console.error("[p2p] Error flushing ICE candidate", e);
    }
  }
}

/**
 * Initiates a WebRTC connection (Host-side).
 * Waits for TURN credentials (or timeout) so the offer is not built STUN-only by accident.
 * @param {string} connId
 */
export async function initiateP2PConnection(connId) {
  if (!isHost) return;
  if (peerConnections.has(connId)) return;

  const gen = sessionGeneration;
  await waitForIceServers();
  // * Demotion / closeAll may have landed while we waited — do not offer as a non-host.
  if (!hostSessionStillValid(gen)) return;
  // * Another concurrent initiate may have won the race while we waited.
  if (peerConnections.has(connId)) return;

  const pc = createPeerConnection(connId);
  try {
    const dc = pc.createDataChannel("physics", { ordered: false, maxRetransmits: 0, protocol: INPUT_PROTOCOL });
    setupDataChannel(dc, connId);

    const offer = await pc.createOffer();
    if (!hostSessionStillValid(gen) || peerConnections.get(connId) !== pc) {
      if (peerConnections.get(connId) === pc) cleanupPeer(connId);
      else { try { pc.close(); } catch {} }
      return;
    }
    await pc.setLocalDescription(offer);
    if (!hostSessionStillValid(gen) || peerConnections.get(connId) !== pc) {
      if (peerConnections.get(connId) === pc) cleanupPeer(connId);
      else { try { pc.close(); } catch {} }
      return;
    }

    if (signalingSend) {
      signalingSend({
        type: MSG.sdpOffer,
        targetConnId: connId,
        sdp: pc.localDescription
      });
    }
  } catch (e) {
    if (peerConnections.get(connId) === pc) {
      cleanupPeer(connId);
    } else {
      try { pc.close(); } catch {}
    }
    throw e;
  }
}

function isValidSdp(sdp, expectedType) {
  return Boolean(
    sdp
    && typeof sdp === "object"
    && sdp.type === expectedType
    && typeof sdp.sdp === "string"
    && sdp.sdp.length > 0,
  );
}

/**
 * Core signaling handler (must run one-at-a-time per fromConnId).
 * @param {any} msg
 */
async function handleSignalingMessageInner(msg) {
  const fromConnId = msg.fromConnId;
  if (!fromConnId) return;

  // * Host is always the offerer — inbound offers are illegitimate (stale demoted host).
  // * Non-hosts only ever negotiate with the seated host (p2pHostId).
  if (msg.type === MSG.sdpOffer && isHost) return;
  if (!isHost && p2pHostId && fromConnId !== p2pHostId) return;

  let pc = peerConnections.get(fromConnId);

  if (msg.type === MSG.sdpOffer) {
    if (!isValidSdp(msg.sdp, "offer")) return;
    // * Mid-match host re-offer: tear down any stale PC on the non-host cleanly
    // * without deleting the active signaling chain, then build a fresh PC.
    if (pc && !(msg.iceRestart === true && pc.signalingState === "stable")) {
      cleanupPeer(fromConnId, { keepSignalingChain: true });
      pc = undefined;
    }
    // * Answerer also needs TURN before PC construction (symmetric NAT on both ends).
    const gen = sessionGeneration;
    await waitForIceServers();
    if (!answererSessionStillValid(gen)) return;
    pc = peerConnections.get(fromConnId);
    if (!pc) {
      pc = createPeerConnection(fromConnId);
      pc.ondatachannel = (event) => {
        if (peerConnections.get(fromConnId) !== pc) return;
        setupDataChannel(event.channel, fromConnId);
      };
    }

    await pc.setRemoteDescription(msg.sdp);
    if (!answererSessionStillValid(gen) || peerConnections.get(fromConnId) !== pc) return;
    await flushPendingIceCandidates(pc, fromConnId);
    if (!answererSessionStillValid(gen) || peerConnections.get(fromConnId) !== pc) return;
    const answer = await pc.createAnswer();
    if (!answererSessionStillValid(gen) || peerConnections.get(fromConnId) !== pc) return;
    await pc.setLocalDescription(answer);
    if (!answererSessionStillValid(gen) || peerConnections.get(fromConnId) !== pc) return;
    if (signalingSend) {
      signalingSend({
        type: MSG.sdpAnswer,
        targetConnId: fromConnId,
        sdp: pc.localDescription
      });
    }
    return;
  }

  if (!pc) {
    if (msg.type === MSG.iceCandidate) {
      // * ICE can race ahead of the offer; buffer until we have a PC + remote description.
      bufferIceCandidate(fromConnId, msg.candidate);
    }
    return;
  }

  if (msg.type === MSG.sdpAnswer) {
    if (!isHost || pc.signalingState !== "have-local-offer" || !isValidSdp(msg.sdp, "answer")) return;
    const gen = sessionGeneration;
    await pc.setRemoteDescription(msg.sdp);
    if (gen !== sessionGeneration || peerConnections.get(fromConnId) !== pc) return;
    await flushPendingIceCandidates(pc, fromConnId);
  } else if (msg.type === MSG.iceCandidate) {
    await enqueueOrAddIceCandidate(pc, fromConnId, msg.candidate);
  }
}

/**
 * Handles WebRTC signaling messages from the WebSocket connection.
 * Serialized per remote peer so offer/answer/ICE never race on one PC.
 * @param {any} msg
 */
export async function handleSignalingMessage(msg) {
  const fromConnId = msg.fromConnId;
  if (!fromConnId) return;

  const gen = sessionGeneration;
  const prev = signalingChains.get(fromConnId) || Promise.resolve();
  const next = prev
    .then(() => handleSignalingMessageInner(msg))
    .catch((e) => {
      console.error("[p2p] Signaling handler error", e);
      // * Clean up the wedged peer so host maintain/re-offer isn't permanently stuck.
      if (gen === sessionGeneration) {
        cleanupPeer(fromConnId, { keepSignalingChain: true });
      }
    })
    .finally(() => {
      if (signalingChains.get(fromConnId) === next) {
        signalingChains.delete(fromConnId);
      }
    });
  signalingChains.set(fromConnId, next);
  await next;
}

/**
 * Coerce DataChannel binary payloads to ArrayBuffer.
 * Some environments deliver Uint8Array/Blob even when binaryType is set.
 * @param {any} data
 * @returns {ArrayBuffer | null}
 */
function coerceToArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    const view = /** @type {ArrayBufferView} */ (data);
    // * slice() re-types as ArrayBufferLike; DataChannel payloads are never SharedArrayBuffer.
    return /** @type {ArrayBuffer} */ (view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
  }
  return null;
}

/**
 * Choose at send time, including queued frames after migration to a different host.
 * @param {RTCDataChannel} dc
 * @param {object | ArrayBuffer} data
 */
function sendInput(dc, data) {
  const frame = data instanceof ArrayBuffer ? data :
    dc.protocol === INPUT_PROTOCOL ? encodeInputFrame(data) : null;
  if (frame) dc.send(frame);
  else dc.send(JSON.stringify(data));
}

/**
 * Setup data channel event listeners.
 * @param {RTCDataChannel} dc
 * @param {string} connId
 */
function setupDataChannel(dc, connId) {
  dataChannels.set(connId, dc);
  dc.binaryType = "arraybuffer"; // Force binary for performance
  
  dc.onopen = () => {
    if (dataChannels.get(connId) !== dc) return;
    devLog(`[p2p] DataChannel open with ${connId}`);
    // Flush buffered input immediately to prevent input drop during migration
    if (pendingInputPayload && pendingInputTarget === connId) {
      try {
        sendInput(dc, pendingInputPayload);
      } catch (e) {
        console.error('[p2p] Failed to flush pending input', e);
      }
      pendingInputPayload = null;
      pendingInputTarget = null;
    }
    if (isHost && onPeerOpenCallback) {
      try {
        onPeerOpenCallback(connId);
      } catch (e) {
        console.error("[p2p] onPeerOpen callback failed", e);
      }
    }
  };

  dc.onclose = () => devLog(`[p2p] DataChannel closed with ${connId}`);
  
  /** @param {ArrayBuffer} binary */
  function receiveBinary(binary) {
    // Blob conversion may finish after a host migration or channel replacement.
    if (dataChannels.get(connId) !== dc) return;
    if (!isP2PBinaryWithinLimit(binary.byteLength)) {
      console.warn("[p2p] Oversized binary frame dropped:", binary.byteLength);
      return;
    }
    if (!isHost) {
      onStateCallback?.(binary, connId);
    } else if (dc.protocol === INPUT_PROTOCOL && onInputCallback) {
      const frame = decodeInputFrame(binary);
      if (frame) onInputCallback(frame.input, connId, frame.seq);
    }
  }

  dc.onmessage = (event) => {
    if (dataChannels.get(connId) !== dc) return;
    try {
      const binary = coerceToArrayBuffer(event.data);
      if (binary) {
        receiveBinary(binary);
        return;
      }

      // * Blob fallback (binaryType not honored): async path keeps the channel alive.
      if (typeof Blob !== "undefined" && event.data instanceof Blob) {
        if (!isP2PBinaryWithinLimit(event.data.size)) return;
        event.data.arrayBuffer().then(receiveBinary).catch((e) => console.error("[p2p] Blob→ArrayBuffer failed", e));
        return;
      }

      if (typeof event.data !== "string") return;

      // * Cheap length gate before JSON.parse; oversized control/input frames are dropped.
      if (!isP2PJsonWithinLimit(event.data.length)) {
        console.warn("[p2p] Oversized JSON frame dropped:", event.data.length);
        return;
      }

      const data = JSON.parse(event.data);
      if (!data || typeof data !== "object" || Array.isArray(data)) return;
      if (isHost) {
        // * Host only consumes client input; everything else is host-authored.
        if (data.type === MSG.clientInput && onInputCallback) {
          onInputCallback(data.input, connId, data.seq);
        }
      } else if (onStateCallback) {
        // * Forward every host-authored JSON event (hostTransform, spill, …) to the
        // * netcode dispatcher, which routes by data.type. Filtering here previously
        // * dropped MSG.spill; the dispatcher is the single point that decides handling.
        onStateCallback(data, connId);
      }
    } catch (e) {
      console.error('[p2p] DataChannel parse error', e);
    }
  };
}

/**
 * Sends data to a specific peer (non-host → host client input only).
 * Last-wins when the channel is closed: only the newest frame is kept.
 * Do not send readiness / customization / host-afk here — use the WS path.
 * @param {string} targetConnId
 * @param {object | ArrayBuffer} data
 */
export function sendToPeer(targetConnId, data) {
  // * DEV contract check: this path is last-wins input. A control message would
  // * silently lose intermediate payloads under the single-slot buffer below.
  if (import.meta.env?.DEV && data && !(data instanceof ArrayBuffer)) {
    const t = /** @type {{ type?: unknown }} */ (data).type;
    if (t !== MSG.clientInput) {
      console.warn("[p2p] sendToPeer is input-only; unexpected type:", t);
    }
  }
  const dc = dataChannels.get(targetConnId);
  if (dc && dc.readyState === "open") {
    if (typeof dc.bufferedAmount === "number" && dc.bufferedAmount > MAX_P2P_BUFFERED_AMOUNT) {
      pendingInputPayload = null;
      pendingInputTarget = null;
      return;
    }
    try {
      sendInput(dc, data);
      pendingInputPayload = null;
      pendingInputTarget = null;
      return;
    } catch (e) {
      // Channel died between the readyState check and send — fall through to buffering.
    }
  }
  // * Buffer the latest input frame only. Older unsent frames are intentionally dropped.
  pendingInputPayload = data;
  pendingInputTarget = targetConnId;
}

/**
 * Sends a single host->peer event payload if that peer's DataChannel is currently open.
 * Does not touch `pendingInputPayload` (which is reserved for client->host input).
 * @param {string} targetConnId
 * @param {object | ArrayBuffer | string} data
 * @returns {boolean} True if sent immediately, false if channel is unavailable/backpressured.
 */
export function sendEventToPeer(targetConnId, data) {
  const dc = dataChannels.get(targetConnId);
  if (!dc || dc.readyState !== "open") return false;
  if (typeof dc.bufferedAmount === "number" && dc.bufferedAmount > MAX_P2P_BUFFERED_AMOUNT) {
    return false;
  }
  const payload = data instanceof ArrayBuffer ? data : (typeof data === "string" ? data : JSON.stringify(data));
  try {
    dc.send(payload);
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Sends data to all connected peers (used by Host to broadcast state).
 * @param {object} data
 */
export function sendToAll(data) {
  const payload = data instanceof ArrayBuffer ? data : (typeof data === "string" ? data : JSON.stringify(data));
  for (const dc of dataChannels.values()) {
    if (dc.readyState === "open") {
      if (typeof dc.bufferedAmount === "number" && dc.bufferedAmount > MAX_P2P_BUFFERED_AMOUNT) {
        continue;
      }
      try {
        dc.send(payload);
      } catch (e) {
        // A channel can close between the readyState check and send — keep serving the rest.
      }
    }
  }
}

/**
 * Closes all peer connections and data channels.
 */
export function closeAllConnections() {
  // * Invalidate in-flight initiate / answerer awaits before settling ICE wait.
  sessionGeneration += 1;
  for (const timer of iceDisconnectGraceTimers.values()) {
    clearTimeout(timer);
  }
  iceDisconnectGraceTimers.clear();
  for (const timer of relayRenewalTimers.values()) clearTimeout(timer);
  relayRenewalTimers.clear();
  peerCreatedAtMs.clear();
  for (const pc of peerConnections.values()) {
    try { pc.close(); } catch (e) {}
  }
  peerConnections.clear();
  dataChannels.clear();
  pendingIceCandidates.clear();
  signalingChains.clear();
  p2pHostId = null;
  pendingInputPayload = null;
  pendingInputTarget = null;
  // Never carry a room's credential or renewal timer across a reconnect.
  clearTimeout(turnRefreshTimer);
  turnRefreshTimer = null;
  turnRetryDelayMs = 5000;
  iceServers = STUN_FALLBACK;
  settleIceServersWait();
  iceServersReady = Promise.resolve();
}

/**
 * Close any peer connections not present in the live connection set.
 * @param {string[] | Set<string>} liveConnIds
 */
export function prunePeers(liveConnIds) {
  const live = new Set(liveConnIds);
  for (const connId of [...peerConnections.keys()]) {
    if (!live.has(connId)) {
      devLog(`[p2p] Pruning peer connection to ${connId} (not in live slots)`);
      cleanupPeer(connId);
    }
  }
  for (const connId of [...pendingIceCandidates.keys()]) {
    if (!live.has(connId)) {
      pendingIceCandidates.delete(connId);
    }
  }
}

/** @returns {number} Grace period used for ICE "disconnected" before teardown (ms). */
export function getPendingIceCountForTest(connId) {
  return pendingIceCandidates.get(connId)?.length ?? 0;
}

export function getIceDisconnectGraceMs() {
  return ICE_DISCONNECT_GRACE_MS;
}

/**
 * Test/debug: whether a peer PC is currently tracked.
 * @param {string} connId
 * @returns {boolean}
 */
export function hasPeerConnection(connId) {
  return peerConnections.has(connId);
}

/**
 * Read the selected ICE candidate pair without adding a game protocol message.
 * `currentRoundTripTime` is seconds in the WebRTC stats API; expose milliseconds.
 * @param {string} connId
 * @returns {Promise<{ rttMs: number, localCandidateType: string | null, remoteCandidateType: string | null, relay: boolean } | null>}
 */
export async function getPeerTransportStats(connId) {
  const pc = peerConnections.get(connId);
  const selected = await selectedPair(pc);
  if (!selected || !Number.isFinite(selected.rttSeconds)) return null;
  const { rttSeconds, ...types } = selected;
  return { rttMs: Math.max(0, rttSeconds * 1000), ...types };
}

/** @param {RTCPeerConnection} pc */
async function selectedPair(pc) {
  if (!pc || typeof pc.getStats !== "function") return null;
  const report = await pc.getStats();
  let pair = null;
  for (const stat of report.values()) {
    if (stat?.type === "transport" && stat.selectedCandidatePairId) {
      pair = report.get(stat.selectedCandidatePairId) ?? null;
      break;
    }
  }
  if (!pair) {
    for (const stat of report.values()) {
      if (
        stat?.type === "candidate-pair"
        && stat.state === "succeeded"
        && (stat.selected === true || stat.nominated === true)
      ) {
        pair = stat;
        break;
      }
    }
  }
  if (!pair) return null;

  const local = pair.localCandidateId ? report.get(pair.localCandidateId) : null;
  const remote = pair.remoteCandidateId ? report.get(pair.remoteCandidateId) : null;
  const localCandidateType = typeof local?.candidateType === "string" ? local.candidateType : null;
  const remoteCandidateType = typeof remote?.candidateType === "string" ? remote.candidateType : null;
  return {
    rttSeconds: pair.currentRoundTripTime,
    localCandidateType,
    remoteCandidateType,
    relay: localCandidateType === "relay" || remoteCandidateType === "relay",
  };
}
