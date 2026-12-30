// netcode.js — partyserver + WebRTC networking, interpolation, host/client authority (extracted)

import { ramContactFeedback } from "./effects/ramApproach.js";
import { noteHit, noteSpill } from "./scoring/combatFeedback.js";
import { podiumReplay, receiveReplay } from "./effects/replayTape.js";
import PartySocket from "partysocket";
import { reserveRoom } from "./netcode/matchmaking.js";
import * as THREE from "three";
import * as GameState from "./stores/gameStore.js";
import { FAN_PERIOD_MS } from "./physics/nightShiftFan.js";
import { CART_COLORS, CONFIG, LOCAL_WORKER_PORT, MSG, PALETTE, WORKER_PAGE_HOSTS, WORKER_PUBLIC_HOST } from "./config.js";
import { getEffectiveBoostChargeTimeMs } from "./directives/directiveModifiers.js";
import { loadPlayerCustomization, resolveServerColorPick } from "./carts/customization.js";
import { consumeHopRequest } from "./input.js";
import { clearHostCollisionBatch, drainHostCollisionBatch } from "./hostCollisionBatch.js";
import { settingsStore } from "./stores/settingsStore.js";
import { createLatencyAccumulator, resetLatencyAccumulator, recordLatency, summarizeLatency } from "./netcode/latencyStats.js";
import * as webRTC from "./netcode/p2p.js";
import { getSteamInterface } from "./utils/desktopBridge.js";
import { SteamRoom } from "./netcode/steamRoom";
/** @type {typeof webRTC | SteamRoom["peers"]} */
let P2P = webRTC;
import {
  DECODE_RING_SIZE,
  decodeHostStateSnapshot,
  encodeHostStateSnapshot,
  getDecodeRingHeadGen,
} from "./netcode/binary.js";
import { stampTailEventIds, markPresentationEid } from "./netcode/presentationDedupe.js";
import { rebuildKOEvent } from "./scoring/koEvent.js";
import { shouldCreditLocalSpill } from "./scoring/spillCredit.js";
import { ChallengeTracker } from "./stores/challengeStore.js";
import { UnlockTracker } from "./stores/unlockStore.js";
import { FREE_LEVEL } from "./unlockConfig.js";
import { getCurrentLevelId } from "./levels/levelManager.js";
import { getActiveRulesetId } from "./modes/ruleset.js";
import { getCupMatch, getCupTraits } from "./progression/shiftCups.js";
import { clamp } from "./utils.js";
import { playCartDeath } from "./audioManager.js";
import { recordDiagEvent } from "./utils/diagnostics.js";
import {
  computeLocalHostCapabilityScore,
  shouldShowWeakHostWarning,
} from "./utils/hostCapability.js";
import { probeGpu } from "./utils/gpuCaps.js";
import { getQualityTier } from "./utils/qualityMode.js";
import { STORAGE_KEYS, storageGet, storageSet } from "./utils/storage.js";
import { HOST_MIGRATION_COOLDOWN_MS, PROTOCOL_VERSION } from "../shared/protocol.js";
import { MAX_QUICKPLAY_SHARDS, isQuickplayRoom } from "../shared/roomCodes.js";
import { normalizeUniform } from "../shared/uniform.js";
import { assignNpcBaskets, isGlbBasket } from "../shared/baskets.js";
import {
  setPendingSpillEventId,
  setPendingSpillFillLevel,
  setThemedBasketVisible,
} from "./effects/basketVisuals.js";

import { getRoundClockNowMs } from "./roundClock.js";
import { getPodiumEndLatchState } from "./utils/podiumEndLatch.js";
import {
  hostEndedPodiumRound,
  shouldCreditPodiumFromRoundMsg,
} from "./progression/roundEvents.js";
import { devLog } from "./utils/devLog.js";
import {
  DEFAULT_SOLO,
  normalizeDifficulty,
  resolveRoomDifficulty,
  setActiveAiDifficulty,
} from "./aiDifficulty.js";

/** Same domain as round startedAtMs / server #serverNowMs (see roundClock.js). */
function getMonotonicNow() { return getRoundClockNowMs(); }


/** Scratch quaternions for snapshot-pair slerp interpolation (zero per-frame allocs). */
const _interpFromQ = new THREE.Quaternion();
const _interpToQ = new THREE.Quaternion();
/** Scratch output arrays for lerpVec3Pair/slerpQuatPair — callers must drain before the next call. */
const _lerpVec3Out = [0, 0, 0];
const _slerpQuatOut = [0, 0, 0, 0];
/** Scratch pair result for findSnapshotPair — callers must destructure/consume before the next call. */
const _snapshotPairScratch = { before: null, after: null, beforeIndex: -1 };
/** Scratch cart snapshot (extrapolation/passthrough/interpolation) — avoids a fresh object alloc per cart per frame. */
const _cartSnapScratch = { p: null, q: null, lv: null, av: null, b: undefined, h: undefined, ch: undefined, bc: undefined, c: undefined, s: undefined, lc: undefined };
const _cartSnapPosOut = [0, 0, 0];

/** Copies a cart snapshot's fields into a scratch object (avoids a `{...snap}` alloc). */
function copyCartSnapIntoScratch(scratch, snap) {
  scratch.p = snap.p;
  scratch.q = snap.q;
  scratch.lv = snap.lv;
  scratch.av = snap.av;
  scratch.b = snap.b;
  scratch.h = snap.h;
  scratch.ch = snap.ch;
  scratch.bc = snap.bc;
  scratch.c = snap.c;
  scratch.s = snap.s;
  scratch.lc = snap.lc;
  return scratch;
}

/** Reads a per-slot cart snapshot from array or legacy string-keyed object payloads. */
function getCartSnap(carts, slotIndex) {
  if (!carts) return null;
  if (Array.isArray(carts)) return carts[slotIndex] ?? null;
  return carts[String(slotIndex)] ?? carts[slotIndex] ?? null;
}

/** Clones one cart snapshot (with fresh p/q/lv/av arrays) so binary.js ring wraps cannot alias it. */
function cloneCartSnap(snap) {
  if (!snap || typeof snap !== "object") return null;
  return {
    ...snap,
    p: Array.isArray(snap.p) ? [snap.p[0], snap.p[1], snap.p[2]] : null,
    q: Array.isArray(snap.q) ? [snap.q[0], snap.q[1], snap.q[2], snap.q[3]] : null,
    lv: Array.isArray(snap.lv) ? [snap.lv[0], snap.lv[1], snap.lv[2]] : null,
    av: Array.isArray(snap.av) ? [snap.av[0], snap.av[1], snap.av[2]] : null,
  };
}

/** Clones a per-slot snapshot array or legacy object for safe retention in lastCartsCache. */
function cloneCartsSnapshot(carts) {
  if (!carts || typeof carts !== "object") return null;
  if (Array.isArray(carts)) {
    return carts.map((c) => cloneCartSnap(c));
  }
  /** @type {Record<string, any | null>} */
  const out = {};
  for (const key of Object.keys(carts)) {
    out[key] = cloneCartSnap(carts[key]);
  }
  return out;
}

// === MODULE STATE & REFS ===

let partySocket = null;
let youConnId = null;
let hostId = null;
/** Room actually passed to PartySocket. SEC-DIAG-1 must not re-read the URL. */
let connectedRoom = null;
/**
 * Finite epoch-ms bounds + established-offset outlier window for decoded snapshot stamps.
 * First sample only checks plausible epoch-ms bounds (2001..2286) so >60s host-client
 * clock skew or OS sleep/hibernate never pins hostClock.samples at 0; subsequent samples
 * reject >60s jumps relative to the established hostClock.offsetMs.
 */
const MIN_PLAUSIBLE_THOST_MS = 1_000_000_000_000;
const MAX_PLAUSIBLE_THOST_MS = 10_000_000_000_000;
const MAX_THOST_SKEW_MS = 60_000;
/** @type {"ok" | "reconnecting"} Coarse socket health surfaced to the HUD. */
let connectionState = "ok";
let isHost = false;
/**
 * HOST-CAP-1: local hostScore from the last MSG.join compute (not peer reports).
 * Default 50 = neutral/legacy — never triggers weak-host toast (`score < 50` only).
 * @type {number}
 */
let localHostScore = 50;
/** HOST-CAP-1: weak-host toast already shown this hostship episode (cleared when not host). */
let weakHostWarnedThisHostship = false;

/**
 * Last room-authoritative arena id from hello / MSG.round / host_round we sent.
 * Prefer this over local settings when the host broadcasts so a promoted client
 * does not rewrite the room to their menu preference on rematch.
 * @type {string | null}
 */
let authoritativeRoomLevelId = null;

/**
 * Room-authoritative AI difficulty — mirrors authoritativeRoomLevelId.
 * Starts null; adopted on hello / MSG.round / host adopt. Never cleared on leave.
 * @type {import("./aiDifficulty.js").AiDifficulty | null}
 */
let authoritativeRoomAiDifficulty = null;
let roomRuleset = "classic";
let zoneSeed = 0;

function adoptRoomRules(msg) {
  // A new room starts fresh. Later partial messages preserve the other field.
  const fresh = msg?.type === MSG.hello;
  if (fresh || typeof msg?.rulesetId === "string") {
    roomRuleset = msg.rulesetId === "blueLightSpecial" ? "blueLightSpecial" : "classic";
  }
  if (fresh || msg?.zoneSeed !== undefined) {
    zoneSeed = Number.isSafeInteger(msg.zoneSeed) && msg.zoneSeed > 0 ? msg.zoneSeed : 0;
  }
}

export function getRoomRuleset() {
  return detectGameMode() === "friends" ? roomRuleset : "classic";
}

export function getRoomZoneSeed() {
  return getRoomRuleset() === "blueLightSpecial" ? zoneSeed : 0;
}

export function hostSetRoomRuleset(id) {
  if (!isHost || detectGameMode() !== "friends" || GameState.getRoundState().phase !== "lobby"
    || (id !== "classic" && id !== "blueLightSpecial") || partySocket?.readyState !== 1) return false;
  // Wait for Party's round echo. Never start on a local preference.
  sendHostRound(id);
  return true;
}

let hostSeq = 0;
let inputSeq = 0;
let hostEpoch = 0;

/**
 * Dual clock offsets (NET-CLK-1).
 * - Party offset: local round-clock − Party `serverNowMs` (hello / gameStart / keepalive / round).
 *   Used only to convert Worker lifecycle stamps (startsAtMs) into local round-clock.
 * - Host offset: local round-clock − host `tHost` (P2P snapshots).
 *   Used for snapshot interpolation and HUD remaining vs host-stamped startedAtMs.
 * Never feed both remotes into one EWMA — that is the countdown snap / timer fight bug.
 */
/** @type {{ offsetMs: number, samples: number, bootstrap: number[], resyncDueAtMs: number, resyncSamples: number[] }} */
const partyClock = { offsetMs: 0, samples: 0, bootstrap: [], resyncDueAtMs: 0, resyncSamples: [] };
/** @type {{ offsetMs: number, samples: number, bootstrap: number[], resyncDueAtMs: number, resyncSamples: number[] }} */
const hostClock = { offsetMs: 0, samples: 0, bootstrap: [], resyncDueAtMs: 0, resyncSamples: [] };
const CLOCK_OUTLIER_MS = 500;
/** @type {Array<{ atMs: number, offsetMs: number }>} */
const hostClockRecovery = [];

let lastCartsCache = null;
/**
 * True only when {@link lastCartsCache} came from MSG.hostSpawn / host rematch
 * broadcastHostTransform — not from a mid-round 40Hz snap or hello.
 * NET-1 S1 residual (Run7 third-round edge death): non-host rotate ends with
 * rematchResetWorld (good ring) then reapplyCachedCartsSnapshot(); if the cache
 * is still the previous round's live pose (off-edge / void), reapply stomps the
 * ring seat and the joiner dies at GO. Only reapply spawn-tagged caches.
 */
let lastCartsCacheIsSpawn = false;
/**
 * Latest compact kill-credit / combo snapshot from the host transform tail (NET-MIG-1).
 * Non-hosts cache this every frame; a promoted host restores open hits + combos from it.
 * @type {{ h?: unknown[], s?: number[], c?: unknown[], sds?: number[] } | null}
 */
let lastAttributionCache = null;
let netStateBuffer = [];

let remoteInputsByConnId = new Map();
/** @type {Map<string, Array<{ seq: number, throttle: number, steer: number, nitro: boolean, hop: boolean, t: number }>>} */
let remoteInputQueuesByConnId = new Map();
let remoteNitroLatchedByConnId = new Map();
let hostLastProcessedInputSeq = new Map();
export let pendingInputs = [];

// * Netcode-harness input-path counters (tools/netharness.mjs). Lets the 2-client rig tell
// * "joiner never sampled/sent" from "host never drained/applied". Off (zero-cost) unless the
// * ?nettest harness enables it via setNetTestActive — the increments are guarded by netTestOn.
let netTestOn = false;
const __dbgInputCounters = { drainCalls: 0, drainApplied: 0, sampleCalls: 0, sends: 0, ingest: 0 };
/** @param {boolean} on Enable input-path counters for the netcode harness (?nettest only). */
export function setNetTestActive(on) { netTestOn = Boolean(on); }

/**
 * HOST-SNAP-PUMP-1: host broadcast is frame-driven (see {@link tickHostSendFromFrame}),
 * not setInterval. Chrome clamps setInterval to ~1 Hz in hidden tabs while the
 * MessageChannel pump keeps sim alive — peers starved (cap-280). Truthy while the
 * host send path is armed (fall queue + start guards still use getHostSendTimer()).
 * @type {boolean}
 */
let hostSendLoopArmed = false;
let keepaliveTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let hostPresentRetryTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let hostAwayRetryTimer = null;

/** @type {Map<string, number>} connId → earliest monotonic ms we may re-offer WebRTC. */
let peerReconnectNotBeforeMs = new Map();
/** @type {Map<string, number>} connId → recovery offers since last health-ok (NET-P2P-DIAG-1). */
let peerReconnectAttemptCountByConnId = new Map();

let hostMigrationFreezeUntilMs = 0;
/**
 * Non-host after host_migrated: true until the first post-epoch snapshot is buffered.
 * Cleared only by that snap (or disconnect / becoming host) — NOT by freeze max timeout.
 * Freeze prediction may end earlier (hostMigrationFreezeMaxMs); this flag still blocks
 * lastCartsCache ghost poses and remote collider sync (NET-MIG-3 residual).
 */
let hostMigrationAwaitingFirstSnap = false;
/**
 * Presentation dedupe for unreliable falls[] tails (NET-PRES-1).
 * Primary: `eid` seen-set (`f{seq}.{i}`). Fallback: victim slot → last process time (600ms)
 * when the host omitted eid (legacy / partial deploy).
 */
const recentHostFallByVictim = new Map();
/** @type {Map<string, number>} NET-PRES-1 fall eid → last-seen ms */
const seenFallPresentationEids = new Map();
/** @type {Map<string, number>} NET-PRES-1 collision eid → last-seen ms */
const seenCollisionPresentationEids = new Map();
/** @type {Map<string, number>} NET-PRES-1 / SPILL-DOUBLE-VFX-1 spill eid → last-seen ms */
const seenSpillPresentationEids = new Map();
/** Bounded per-peer queue for host one-shot P2P events (e.g. MSG.spill) fired while a peer's DataChannel is still opening (e.g. post-migration). */
const MAX_PENDING_HOST_P2P_EVENTS_PER_PEER = 16;
const PENDING_HOST_P2P_EVENT_TTL_MS = 10000;
/** @type {Map<string, Array<{ payload: object, queuedAtMs: number }>>} */
const pendingHostP2PEventsByConnId = new Map();
/** @type {Map<number, number>} SPILL-DOUBLE-VFX-1 optimistic local spill slot → performance.now() */
const recentOptimisticSpillBySlot = new Map();
const SPILL_OPTIMISTIC_DEDUPE_MS = 2500;

let skipNextPhysicsStep = false;

let _suppressRetry = false;

/** @type {(() => Array<any> | null) | null} */
let getAllCartsRefFn = null;
let getAxisRef = null;
let isNitroHeldRef = null;
let triggerRamBoostRef = null;
let triggerHopRef = null;
let triggerCartShatterRef = null;
let resetSimTimingRef = null;
/** @type {((cart: any) => void) | null} Entities.doRespawn — local respawn (shatter teardown + visual rebuild + transient reset). */
let doRespawnRef = null;

let netSlots = [];
/** SLOTS-JSON-1: fingerprint of last applied slots (not JSON.stringify). */
let lastSlotsFingerprint = "";
let lastSlotsServerMs = 0;
/**
 * FRIENDS-LOBBY-ORDER-1: server `#joinOrder` (oldest first). Display-only.
 * Hello replaces it. MSG.slots replaces it only when the field is an array.
 * @type {string[]}
 */
let netJoinOrder = [];
/**
 * CONN-TOASTS-1: name → last emitted connection event, for the reconnect-blip
 * cooldown in {@link filterConnectionEvents}. Keyed by name (slots carry no
 * clientId); bounded inside the filter.
 * @type {Map<string, {kind: "joined" | "left", atMs: number}>}
 */
const recentConnectionEvents = new Map();

let pendingHostFallEvents = [];

/**
 * Cheap equality token for MSG.slots payloads — every wire field the client stores
 * (party Slot + solo empty seats). Missing isReady/isPlayReady would early-return
 * and stall auto-ready / lobby arm.
 * @param {unknown} slots
 * @returns {string}
 */
export function slotsFingerprint(slots) {
  if (!Array.isArray(slots)) return "";
  let out = String(slots.length);
  for (let i = 0; i < slots.length; i += 1) {
    const s = slots[i];
    if (!s || typeof s !== "object") {
      out += "|n";
      continue;
    }
    out += `|${s.slotId ?? i}`
      + `:${s.kind ?? ""}`
      + `:${s.connId ?? ""}`
      + `:${s.name ?? ""}`
      + `:${s.color ?? ""}`
      + `:${s.lookHex ?? ""}`
      + `:${s.patternId ?? ""}`
      + `:${s.sunglassesStyle ?? ""}`
      + `:${s.uniform ?? ""}`
      + `:${s.basketId ?? ""}`
      + `:${s.isReady ? 1 : 0}`
      + `:${s.isPlayReady ? 1 : 0}`;
  }
  return out;
}

/**
 * CONN-TOASTS-1: reconnect-blip suppression window (ms) — an opposite-kind
 * event for the same name inside this window reads as one story, not two toasts.
 */
export const CONN_TOAST_COOLDOWN_MS = 5000;

/**
 * CONN-TOASTS-1 — human membership diff over two MSG.slots payloads.
 * Events fire only on connId presence changes; cosmetics, ready state, and
 * NPC swaps produce none. The name is captured from the slot that carried it
 * (the leaving slot's name is the last one other players saw).
 * @param {Array<any> | null | undefined} prevSlots
 * @param {Array<any> | null | undefined} nextSlots
 * @returns {{ joined: Array<{connId: string, name: string}>, left: Array<{connId: string, name: string}> }}
 */
export function diffHumanSlots(prevSlots, nextSlots) {
  const joined = [];
  const left = [];
  const prev = new Map();
  for (const s of prevSlots ?? []) {
    if (s && s.kind === "human" && typeof s.connId === "string") prev.set(s.connId, s.name ?? "");
  }
  const next = new Map();
  for (const s of nextSlots ?? []) {
    if (s && s.kind === "human" && typeof s.connId === "string") next.set(s.connId, s.name ?? "");
  }
  for (const [connId, name] of next) {
    if (!prev.has(connId)) joined.push({ connId, name });
  }
  for (const [connId, name] of prev) {
    if (!next.has(connId)) left.push({ connId, name });
  }
  return { joined, left };
}

/**
 * CONN-TOASTS-1 — presentation policy over a slots diff, kept pure for tests.
 * 1. Self events (youConnId) never toast — the local player already knows.
 * 2. A name present in BOTH sets of one diff (ghost-exorcism seat swap under
 *    one broadcast) nets to zero — the roster never visibly emptied.
 * 3. Opposite-kind events for the same name inside COOLDOWN are suppressed —
 *    join→leave and leave→join blips are one story, not two toasts.
 * Mutates `recent` with the events it actually emits (LRU-capped).
 *
 * @param {{ joined: Array<{connId: string, name: string}>, left: Array<{connId: string, name: string}> }} diff
 * @param {object} opts
 * @param {string | null | undefined} opts.youConnId
 * @param {Map<string, {kind: "joined" | "left", atMs: number}>} opts.recent
 * @param {number} opts.nowMs
 * @param {number} [opts.cooldownMs]
 * @returns {Array<{kind: "joined" | "left", name: string}>} events to present
 */
export function filterConnectionEvents(diff, opts) {
  const { youConnId, recent, nowMs, cooldownMs = CONN_TOAST_COOLDOWN_MS } = opts;
  const nameOf = (e) => e.name || "Player";
  const joinedNames = new Set(diff.joined.map(nameOf));
  const both = new Set(diff.left.filter((e) => joinedNames.has(nameOf(e))).map(nameOf));
  const events = [];
  const emit = (kind, e) => {
    if (e.connId === youConnId || both.has(nameOf(e))) return;
    const prev = recent.get(nameOf(e));
    if (prev && prev.kind !== kind && nowMs - prev.atMs < cooldownMs) return;
    recent.set(nameOf(e), { kind, atMs: nowMs });
    // * Bound the map so a long session of name churn cannot grow it forever.
    if (recent.size > 24) {
      let oldestKey = /** @type {string | null} */ (null);
      let oldestAtMs = Infinity;
      for (const [k, v] of recent) {
        if (v.atMs < oldestAtMs) {
          oldestAtMs = v.atMs;
          oldestKey = k;
        }
      }
      if (oldestKey !== null) recent.delete(oldestKey);
    }
    events.push({ kind, name: nameOf(e) });
  };
  for (const e of diff.joined) emit("joined", e);
  for (const e of diff.left) emit("left", e);
  return events;
}

export function queueHostFallEvent(eventData) {
  // * Only queue what the 40Hz tick can actually drain: an active MP host send loop.
  // * Solo/testdrive never start the loop — without this gate every solo fall would
  // * accumulate all session and flush as phantom KO replays into the first snapshot
  // * of a later hosted room.
  if (!hostSendLoopArmed) return;
  pendingHostFallEvents.push(eventData);
  // * MIG-KO-DROP-1: flush on every queue, not only podium. Mid-round falls used
  // * to wait for the next 40 Hz tick (≤25 ms). A host drop in that window cleared
  // * pendingHostFallEvents and the KO never left the old host. Same payload as
  // * the scheduled tick; force:true also bypasses the running-phase gate so the
  // * winning KO still ships after endRound flips the phase.
  hostSendTick({ force: true });
}

function drainHostFallBatch() {
  const batch = pendingHostFallEvents;
  pendingHostFallEvents = [];
  return batch;
}




/**
 * Ensures NPC slot colors do not clash with human players in the lobby/match.
 * Re-rolls NPC colors from the available palette if a collision occurs.
 * @param {Array<Object>} slots
 * @returns {Array<Object>}
 */
export function declashNpcSlotColors(slots) {
  if (!Array.isArray(slots) || slots.length === 0) return slots;
  const palette = PALETTE;
  const humanPresetColors = new Set();
  const humanLookHexes = new Set();

  for (const s of slots) {
    if (s && s.kind === "human") {
      if (s.color) humanPresetColors.add(s.color);
      if (typeof s.lookHex === "number") humanLookHexes.add(s.lookHex & 0xffffff);
    }
  }

  const availableColors = palette.filter((c) => {
    if (humanPresetColors.has(c)) return false;
    const hex = CART_COLORS[c]?.hex;
    if (hex != null && humanLookHexes.has(hex & 0xffffff)) return false;
    return true;
  });

  let availIdx = 0;
  for (const s of slots) {
    if (s && s.kind === "npc") {
      const npcHex = typeof s.lookHex === "number" ? (s.lookHex & 0xffffff) : (CART_COLORS[s.color]?.hex & 0xffffff);
      const isClashing = humanPresetColors.has(s.color) || (npcHex != null && humanLookHexes.has(npcHex));
      if (isClashing && availableColors.length > 0) {
        s.color = availableColors[availIdx % availableColors.length];
        delete s.lookHex;
        availIdx++;
      }
    }
  }
  return slots;
}


// === CALLBACK REGISTRATION ===
// Registration of external callbacks/functions from main.js
let callbacks = {
  // Game mode
  detectGameMode: () => "quickplay",

  // Palette & NPC names
  getPALETTE: () => [],
  getInitialNpcNames: () => [],

  // Connection lifecycle
  markFirstHelloReceived: (slots) => {},
  getOnGameStartHandler: () => null,
  getOnHostMigratedHandler: () => null,
  onHostDemoted: () => {},
  onCountdownCancelled: () => {},
  onJoinRejected: () => {},
  onOutdatedClient: (_info) => {},
  // CONN-TOASTS-1: presentation of join/leave events (friends lobby + in-match).
  onPlayerConnectionEvents: (events) => {},

  // Menu & HUD
  hideMenuRef: () => {},
  updateCartMaterialsFromSlots: (slots) => {},
  updateHudColorsFromSlots: (slots) => {},
  scheduleNameLabelUpdate: () => {},

  // Mid-round join
  respawnLocalMidRoundJoinRef: () => {},
  getPendingMidRoundJoinRespawnConnId: () => null,
  setPendingMidRoundJoinRespawnConnId: (connId) => {},

  // Audio & VFX
  playCollisionRef: (midpoint, intensity) => {},
  spawnTrashBurstRef: (pos, vel, count) => {},
  triggerLocalRamShakeRef: (intensity) => {},
  triggerLocalHitTakenRef: (_intensity, _isBoosting, _hitFromX, _hitFromZ, _rammerSlot) => {},
  // * Remote NPC charge start (rising `ch` edge from host snapshots) — local loop SFX.
  onRemoteNpcChargeStart: (cart) => {},
  // * Remote-cart boost start (rising edge from host snapshots) — attenuated SFX + pulse.
  onRemoteBoostStart: (cart, options) => {},
  // * Local-cart death teardown on the NON-host fall path (run-5: charge loop kept
  // * repeating after death — host-side scheduleRespawn stops it, this path must too).
  stopChargeSfxForCart: (cart) => {},
  // * MP-FX-1 remote hop-land thud/dust. Bridge supplies `onHopLand`; the adapter renames it.
  onHopLandRef: (cart, intensity) => {},
  // Environment hits also supply the contact direction placeholders and impact type.
  onCartImpactSquashRef: (rammerCart, victimCart, intensity, ...contact) => {},
  playFloorImpactRef: (intensity) => {},
  playEdgeImpactRef: (intensity) => {},
  triggerCartShatterRef: (cart, scene, hex) => {},
  getSceneRef: () => null,

  // Kill feed
  addKillFeedEntry: (actorName, actorColor, verb, targetName, targetColor, comboTier, comboMultiplier, actorSlotIndex, victimSlotIndex) => {},
  // * Presentation-only hook — fired when the LOCAL player's ram sent a victim into
  // * the void (host fires it from gameFlow; non-host from the falls[] replay path).
  // * The optional third arg is the full KO Event (reward breakdown for the score float).
  onLocalKillConfirm: (victimSlotIndex, comboTier, koEvent) => {},
  // * Presentation-only hook — fired once when the LOCAL player is the finalized KO victim.
  onLocalDoomed: (koEvent) => {},
  // * PACE-KO-1: host-confirmed at the shared fall rim; never changes score/death timing.
  onLocalKoConfirm: (victimSlotIndex) => {},
  // * SPILL-RAM-CREDIT-1: local player caused a rival spill (host stamps attackerSlotIndex).
  onLocalSpillCredit: () => {},
  // * Arena light flash — every fall on every peer (club reacts to the KO).
  onArenaKoFlash: (koEvent) => {},
  // * Presentation-only observer hook for the announcer director — fired for EVERY fall
  // * (host fires it from gameFlow; non-host from this falls[] replay path).
  onAnnouncerFall: (fall) => {},
  // * Living Store Spill Bonus presentation (MSG.spillBonus) — feed/float only.
  onSpillBonusPresentation: (_msg) => {},
  /**
   * * Wired implementations may return either a numeric hex (0xff00ff) or a CSS
   * * hex string ("#ff00ff") — the falls[] tail replay (processHostFallEvent) narrows on typeof.
   * @type {(slot: any | null | undefined) => number | string}
   */
  colorHexForSlot: (slot) => 0x888888,

  // Color picker
  getPendingColorKey: () => null,
  getPendingColorChipEl: () => null,
  setPendingColorKey: (key) => {},
  setPendingColorChipEl: (el) => {},
  getLocalColorPicked: () => false,
  setLocalColorPicked: (picked, syncMenuUI) => {},

  // Stats
  recordPodiumStats: (winnerSlotIndex, scores) => {},
  onReturnToLobby: () => {},
  onEnterPodium: () => {},
  // * Room-authoritative level changed mid-session (Quickplay rotation / host arena
  // * switch). main.js rotates the loaded arena in place when in-game.
  onLevelIdChanged: (levelId) => {},
  // * Host optimistic podium rejected by server — tear down results/cam and resume running.
  onPodiumRejected: () => {},

  // Session lifecycle — may return a Promise (cart bootstrap + warm); callers await when present.
  ensureSessionReady: () => /** @type {void | Promise<unknown>} */ (undefined),
  endCinematicCountdown: () => {},
  teleportCartToSpawn: (slotIndex) => {},
  /**
   * Non-host play-entry complete (carts + shader warm). Default true so tests /
   * hosts without the hook still apply countdown. Cap-59: main wires isSessionCartsReady.
   * @returns {boolean}
   */
  isSessionPlayReady: () => true,
  /** @returns {boolean} Non-host game_start waiter is mid carts-ready gate. */
  hasPendingNonHostCountdownApply: () => false,
  /** @returns {boolean} CAM-PT-MP-1: host is inside the opening fly-over pre-roll. */
  hasPendingHostMpHold: () => false,

  // ─── BUNDLE-1 Lever E — formerly static imports of the heavy game graph ───────────
  // * `netcode.js` stays eager (module-scope callback registration + ?room= capture), but
  // * it used to statically import gameLoop / cartShatter / effects.groceryPool /
  // * scoring.koReactors / announcer.announcerManager / directives.directiveEngine /
  // * cargoLoad, which held ~500 kB of gameplay+render code on the eager side of the
  // * gameBoot split. Each is now a key on this table, supplied by `gameBoot` through the
  // * live-reading `buildNetcodeGameBridge` lambdas.
  //
  // * Every default below is a safe no-op ONLY because none is reachable before the boot
  // * latch resolves: all 15 call sites sit behind an open PartySocket, and the only
  // * `initNetcode()` call site is `bootstrapNetcodeFromMenu` inside `enterPlayMode`'s
  // * `onArenaReady` — i.e. behind `startPlay`'s await (re-verified for Lever E; see
  // * docs/planning/bundle-1.md §11 inventory). They are fail-safes, not a live path.
  /** gameLoop.js — drop the cached NPC cart list on a fresh session. */
  clearNpcCartCache: () => {},
  /** gameLoop.js — wipe client-prediction reconciliation history. */
  resetReconciliationState: () => {},
  /** effects/groceryPool.js — hide every cargo bay under a cart. */
  hideCargoBay: (cart) => {},
  /** effects/groceryPool.js — remote spill VFX burst. */
  triggerGrocerySpill: (slotKey, pos, quat, vel, count, cargoBay) => {},
  /**
   * cartShatter.js — is this cart's shatter VFX still playing?
   * Default `false` is inert: the only read is guarded by `cart._shatterState`, which
   * only the deferred cartShatter module ever sets, so the branch is structurally
   * unreachable before boot.
   * @returns {boolean}
   */
  isShatterAnimating: (cart, nowMs) => false,
  /** scoring/koReactors.js — fan a KO event out to kill feed / challenges / FX. */
  dispatchKOEvent: (koEvent, ctx) => {},
  /** announcer/announcerManager.js — Store PA line. */
  announce: (key, opts) => {},
  /** directives/directiveEngine.js — apply a host-sent Living Store directive. */
  applyRemoteDirective: (data) => {},
  /** directives/directiveEngine.js — drop the active directive on host migration. */
  clearDirectiveOnHostMigration: () => {},
  /**
   * directives/directiveEngine.js — active directive for the host snapshot payload.
   * Default `null` is inert: the caller omits `payload.dir` when falsy, which is exactly
   * the "no active directive" wire state.
   * @returns {any | null}
   */
  getZoneWireState: () => null,
  applyZoneWireState: (data) => {},
  getDirectiveWireState: () => null,
  /** cargoLoad.js — spill drive-surge window. */
  armSpillBoost: (cart) => {},
  /** cargoLoad.js — clear life-scoped cargo weight. */
  stripLifeCargo: (cart) => {},
};

/**
 * BUNDLE-1 Lever E — the callback keys that replaced static imports of the deferred game
 * graph. A key present here but missing from `buildNetcodeGameBridge` (or from the
 * `gameBoot` context it reads) is a **silent no-op in a live multiplayer session**, not a
 * crash: a KO reactor that never fires, a remote directive that never applies. Guarded by
 * `tests/netcodeDeferredCallbacks.test.js`.
 * @type {readonly string[]}
 */
export const DEFERRED_GAME_CALLBACK_KEYS = Object.freeze([
  "clearNpcCartCache",
  "resetReconciliationState",
  "hideCargoBay",
  "triggerGrocerySpill",
  "isShatterAnimating",
  "dispatchKOEvent",
  "announce",
  "applyRemoteDirective",
  "clearDirectiveOnHostMigration",
  "getZoneWireState",
  "applyZoneWireState",
  "getDirectiveWireState",
  "armSpillBoost",
  "stripLifeCargo",
]);

/**
 * CB-SEAM-1: literal callbacks key → bridge (`buildNetcodeGameBridge`) key when names differ.
 * Same-name keys are omitted. Composed adapters list extras in
 * {@link GAME_CALLBACK_COMPOSED_BRIDGE_KEYS}.
 * @type {Readonly<Record<string, string>>}
 */
export const GAME_CALLBACK_RENAMES = Object.freeze({
  getPALETTE: "getPalette",
  hideMenuRef: "invokeHideMenu",
  scheduleNameLabelUpdate: "getNameLabelUpdatePending",
  respawnLocalMidRoundJoinRef: "getRespawnLocalMidRoundJoinRef",
  playCollisionRef: "getPlayCollisionRef",
  spawnTrashBurstRef: "getSpawnTrashBurstRef",
  triggerLocalRamShakeRef: "getTriggerLocalRamShake",
  triggerLocalHitTakenRef: "getTriggerLocalHitTaken",
  onHopLandRef: "onHopLand",
  onCartImpactSquashRef: "onCartImpactSquash",
  playFloorImpactRef: "getSfx",
  playEdgeImpactRef: "getSfx",
  triggerCartShatterRef: "getTriggerCartShatterRef",
  addKillFeedEntry: "getHud",
});

/**
 * CB-SEAM-1: composed literal adapters that need more than one bridge key.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const GAME_CALLBACK_COMPOSED_BRIDGE_KEYS = Object.freeze({
  scheduleNameLabelUpdate: Object.freeze([
    "getNameLabelUpdatePending",
    "setNameLabelUpdatePending",
    "getUpdateNameLabelsRef",
  ]),
});

/**
 * Resolve the primary bridge key that backs a netcode `callbacks` literal key.
 * @param {string} literalKey
 * @returns {string}
 */
export function bridgeKeyForLiteral(literalKey) {
  return GAME_CALLBACK_RENAMES[literalKey] ?? literalKey;
}

/**
 * Live key set of the game-callback table (defaults merged with whatever
 * `registerGameCallbacks` supplied). Test seam for CB-SEAM / Lever E parity.
 * @returns {string[]}
 */
export function getGameCallbackKeys() {
  return Object.keys(callbacks);
}

/**
 * Shallow snapshot of the live game-callback table. Test-only seam for CB-SEAM-1
 * adapter delegation tests (`tests/netcode/netcodeDeferredCallbacks.test.js`).
 * @returns {Record<string, any>}
 */
export function getRegisteredGameCallbacksForTest() {
  return { ...callbacks };
}

/**
 * Restore a snapshot returned by {@link getRegisteredGameCallbacksForTest} in test teardown.
 * @param {Record<string, any>} snapshot
 */
export function restoreGameCallbacksForTest(snapshot) {
  callbacks = /** @type {any} */ ({ ...snapshot });
}

function registerCallbacks(cb) {
  callbacks = { ...callbacks, ...cb };
}

/**
 * Cap-59 / cap-61: non-host must not enter local countdown phase until
 * carts + play-shader warm (isSessionPlayReady). Clocks/scores still apply;
 * deferred game_start or a later host_round flips phase once ready.
 * @param {unknown} newPhase
 * @param {boolean} clientIsHost
 * @returns {boolean}
 */
function shouldHoldNonHostCountdownPhase(newPhase, clientIsHost) {
  return (
    !clientIsHost
    && newPhase === "countdown"
    && typeof callbacks.isSessionPlayReady === "function"
    && !callbacks.isSessionPlayReady()
  );
}

/**
 * COUNTDOWN-HOST-STAMP-1: skip a host-domain countdown stamp while the host
 * clock is unlocked. HUD `adjustedNow()` subtracts `hostClock.offsetMs`, which
 * is 0 until the first running snap. Applying host `countdownStartedAtMs` then
 * hangs 3 (~1.8 s timeOrigin skew) and slams 2+1. Keep the gameStart local stamp.
 * Rematch already has samples from the prior running phase. Abort `0` still applies.
 * @param {unknown} ms
 * @param {boolean} [clientIsHost=isHost] Hello must pass helloIsHost — module
 *   isHost is not updated until setAuthorityMode later in that handler.
 */
function applyIncomingCountdownStartedAtMs(ms, clientIsHost) {
  const asHost = typeof clientIsHost === "boolean" ? clientIsHost : isHost;
  if (typeof ms !== "number" || !Number.isFinite(ms)) return;
  if (ms > 0 && !asHost && hostClock.samples === 0) return;
  GameState.setRoundCountdownStartedAtMs(ms);
}

/**
 * FRIENDS-LEVEL-1: true when this hello is arriving for a client who will become
 * the Friends-mode host of this room. hostId/youConnId module vars are not yet
 * assigned at this point in the hello handler (that happens after adopt calls) —
 * read the same fields off the raw message, matching the Cap-61 workaround used
 * a few lines below for helloIsHost.
 * @param {string} mode - result of detectGameMode()
 * @param {unknown} msgHostId
 * @param {unknown} msgYouConnId
 * @returns {boolean}
 */
export function isFriendsHostHello(mode, msgHostId, msgYouConnId) {
  return (
    mode === "friends" &&
    typeof msgHostId === "string" &&
    msgHostId !== "" &&
    msgHostId === msgYouConnId
  );
}

/**
 * Binds main-game hooks into netcode message handlers (slots, collisions, color pick, podium, etc.).
 * Call once during bootstrap before initNetcode(); deps supply live refs to main.js state.
 * @param {any} deps
 */
export function registerGameCallbacks(deps) {
  registerCallbacks({
    detectGameMode: () => deps.detectGameMode(),
    getPALETTE: () => (typeof deps.getPalette === "function" ? deps.getPalette() : deps.palette) ?? [],
    getInitialNpcNames: () => (
      typeof deps.getInitialNpcNames === "function" ? deps.getInitialNpcNames() : deps.initialNpcNames
    ) ?? [],
    markFirstHelloReceived: () => deps.markFirstHelloReceived(),
    getOnGameStartHandler: () => deps.getOnGameStartHandler(),
    getOnHostMigratedHandler: () => deps.getOnHostMigratedHandler?.(),
    onHostDemoted: () => deps.onHostDemoted?.(),
    onCountdownCancelled: () => deps.onCountdownCancelled?.(),
    onJoinRejected: () => deps.onJoinRejected?.(),
    onOutdatedClient: (info) => deps.onOutdatedClient?.(info),
    onPlayerConnectionEvents: (events) => deps.onPlayerConnectionEvents?.(events),
    hideMenuRef: () => deps.invokeHideMenu(),
    updateCartMaterialsFromSlots: (slots) => deps.updateCartMaterialsFromSlots(slots),
    updateHudColorsFromSlots: (slots) => deps.updateHudColorsFromSlots(slots),
    scheduleNameLabelUpdate: () => {
      const pending = deps.getNameLabelUpdatePending();
      if (pending) cancelAnimationFrame(pending);
      deps.setNameLabelUpdatePending(requestAnimationFrame(() => {
        deps.setNameLabelUpdatePending(null);
        const labelRef = typeof deps.getUpdateNameLabelsRef === "function"
          ? deps.getUpdateNameLabelsRef()
          : deps.updateNameLabelsRef;
        if (labelRef?.current) labelRef.current();
      }));
    },
    respawnLocalMidRoundJoinRef: () => {
      const joinRef = typeof deps.getRespawnLocalMidRoundJoinRef === "function"
        ? deps.getRespawnLocalMidRoundJoinRef()
        : deps.respawnLocalMidRoundJoinRef;
      if (joinRef?.current) joinRef.current();
    },
    playCollisionRef: (intensity, opts) => deps.getPlayCollisionRef()?.(intensity, opts),
    playFloorImpactRef: (intensity) => deps.getSfx()?.playFloorImpact?.(intensity),
    playEdgeImpactRef: (intensity) => deps.getSfx()?.playEdgeImpact?.(intensity),
    spawnTrashBurstRef: (mp, intensity, type, opts) => {
      const spawnTrashBurst = deps.getSpawnTrashBurstRef();
      if (spawnTrashBurst) spawnTrashBurst(mp, intensity, type, opts);
    },
    triggerLocalRamShakeRef: (intensity, isBoosting) => {
      deps.getTriggerLocalRamShake?.()?.(intensity, isBoosting);
    },
    triggerLocalHitTakenRef: (intensity, isBoosting, hitFromX, hitFromZ, rammerSlot) => {
      deps.getTriggerLocalHitTaken?.()?.(intensity, isBoosting, hitFromX, hitFromZ, rammerSlot);
    },
    onRemoteNpcChargeStart: (cart) => deps.onRemoteNpcChargeStart?.(cart),
    onRemoteBoostStart: (cart, options) => deps.onRemoteBoostStart?.(cart, options),
    stopChargeSfxForCart: (cart) => deps.stopChargeSfxForCart?.(cart),
    onHopLandRef: (cart, intensity) => deps.onHopLand?.(cart, intensity),
    onCartImpactSquashRef: (rammerCart, victimCart, intensity, ...contact) => {
      deps.onCartImpactSquash?.(rammerCart, victimCart, intensity, ...contact);
    },
    triggerCartShatterRef: (cart, scene, neonHex) => {
      deps.getTriggerCartShatterRef?.()?.(cart, scene, neonHex);
    },
    getSceneRef: () => deps.getSceneRef?.() ?? null,
    addKillFeedEntry: (actorName, actorColor, verb, targetName, targetColor, comboTier, comboMultiplier, actorSlotIndex, victimSlotIndex) => {
      const hud = deps.getHud();
      if (hud && hud.addKillFeedEntry) hud.addKillFeedEntry(actorName, actorColor, verb, targetName, targetColor, comboTier, comboMultiplier, actorSlotIndex, victimSlotIndex);
    },
    onLocalKillConfirm: (victimSlotIndex, comboTier, koEvent) => deps.onLocalKillConfirm?.(victimSlotIndex, comboTier, koEvent),
    onLocalDoomed: (koEvent) => deps.onLocalDoomed?.(koEvent),
    onLocalKoConfirm: (victimSlotIndex) => deps.onLocalKoConfirm?.(victimSlotIndex),
    onLocalSpillCredit: () => deps.onLocalSpillCredit?.(),
    onArenaKoFlash: (koEvent) => deps.onArenaKoFlash?.(koEvent),
    onAnnouncerFall: (fall) => deps.onAnnouncerFall?.(fall),
    onSpillBonusPresentation: (msg) => deps.onSpillBonusPresentation?.(msg),
    colorHexForSlot: (slot) => deps.colorHexForSlot(slot),
    getPendingColorKey: () => deps.getPendingColorKey(),
    getPendingColorChipEl: () => deps.getPendingColorChipEl(),
    setPendingColorKey: (val) => deps.setPendingColorKey(val),
    setPendingColorChipEl: (val) => deps.setPendingColorChipEl(val),
    getLocalColorPicked: () => deps.getLocalColorPicked(),
    setLocalColorPicked: (val) => deps.setLocalColorPicked(val),
    recordPodiumStats: (winner, scores) => deps.recordPodiumStats(winner, scores),
    onReturnToLobby: () => deps.onReturnToLobby?.(),
    onEnterPodium: () => deps.onEnterPodium?.(),
    onLevelIdChanged: (levelId) => deps.onLevelIdChanged?.(levelId),
    onPodiumRejected: () => deps.onPodiumRejected?.(),
    getPendingMidRoundJoinRespawnConnId: () => deps.getPendingMidRoundJoinRespawnConnId(),
    setPendingMidRoundJoinRespawnConnId: (val) => deps.setPendingMidRoundJoinRespawnConnId(val),
    ensureSessionReady: () => deps.ensureSessionReady?.(),
    endCinematicCountdown: () => deps.endCinematicCountdown?.(),
    teleportCartToSpawn: (slotIndex) => deps.teleportCartToSpawn?.(slotIndex),
    // * Cap-63: default false when dep missing so hold engages; tests that need
    // * "always ready" set the hook via setIsSessionPlayReadyForTest / registerCallbacks.
    isSessionPlayReady: () => (
      typeof deps.isSessionPlayReady === "function" ? deps.isSessionPlayReady() : false
    ),
    hasPendingNonHostCountdownApply: () => (
      typeof deps.hasPendingNonHostCountdownApply === "function"
        ? deps.hasPendingNonHostCountdownApply()
        : false
    ),
    hasPendingHostMpHold: () => (
      typeof deps.hasPendingHostMpHold === "function"
        ? deps.hasPendingHostMpHold()
        : false
    ),

    // * BUNDLE-1 Lever E — deferred-graph shims. Same key name on deps and on the table,
    // * so a missing bridge key degrades to the documented default rather than throwing.
    // * `registerGameCallbacks` runs ONCE (gameSession.bootstrapNetcodeEntryFromUrl), so
    // * these must stay live reads through `deps`, never captured values.
    clearNpcCartCache: () => deps.clearNpcCartCache?.(),
    resetReconciliationState: () => deps.resetReconciliationState?.(),
    hideCargoBay: (cart) => deps.hideCargoBay?.(cart),
    triggerGrocerySpill: (slotKey, pos, quat, vel, count, cargoBay) => {
      deps.triggerGrocerySpill?.(slotKey, pos, quat, vel, count, cargoBay);
    },
    isShatterAnimating: (cart, nowMs) => deps.isShatterAnimating?.(cart, nowMs) ?? false,
    dispatchKOEvent: (koEvent, ctx) => deps.dispatchKOEvent?.(koEvent, ctx),
    announce: (key, opts) => deps.announce?.(key, opts),
    applyRemoteDirective: (data) => deps.applyRemoteDirective?.(data),
    clearDirectiveOnHostMigration: () => deps.clearDirectiveOnHostMigration?.(),
    getZoneWireState: () => deps.getZoneWireState?.() ?? null,
    applyZoneWireState: (data) => deps.applyZoneWireState?.(data),
    getDirectiveWireState: () => deps.getDirectiveWireState?.() ?? null,
    armSpillBoost: (cart) => deps.armSpillBoost?.(cart),
    stripLifeCargo: (cart) => deps.stripLifeCargo?.(cart),
  });
}

/**
 * @returns {Array<any> | null}
 */
function getAllCarts() {
  return getAllCartsRefFn?.() ?? null;
}

export function setRefs(refs) {
  if (typeof refs.getAllCartsRef === "function") {
    getAllCartsRefFn = refs.getAllCartsRef;
  } else if (refs.allCartsRef !== undefined) {
    getAllCartsRefFn = () => refs.allCartsRef;
  }
  if (refs.getAxisRef !== undefined) getAxisRef = refs.getAxisRef;
  if (refs.isNitroHeldRef !== undefined) isNitroHeldRef = refs.isNitroHeldRef;
  if (refs.triggerRamBoostRef !== undefined) triggerRamBoostRef = refs.triggerRamBoostRef;
  if (refs.triggerHopRef !== undefined) triggerHopRef = refs.triggerHopRef;
  if (refs.triggerCartShatterRef !== undefined) triggerCartShatterRef = refs.triggerCartShatterRef;
  if (refs.resetSimTimingRef !== undefined) resetSimTimingRef = refs.resetSimTimingRef;
  if (refs.doRespawnRef !== undefined) doRespawnRef = refs.doRespawnRef;
}

export function getYouConnId() { return youConnId; }
export function getIsHost() { return isHost; }

/**
 * Read the latest accepted spectator list for the guest camera without applying host migration state.
 * @param {number} slot
 * @returns {boolean}
 */
export function isRemoteSuddenDeathSpectator(slot) {
  if (isHost || !Number.isInteger(slot) || slot < 0 || slot > 3) return false;
  const spectators = lastAttributionCache?.sds;
  if (!Array.isArray(spectators) || !spectators.includes(slot)) return false;
  const round = GameState.getRoundState();
  return round.phase === "running" && round.isSuddenDeath === true;
}

export function getHostId() { return hostId; }
export function getNetSlots() { return netSlots; }
/** FRIENDS-LOBBY-ORDER-1: connect-order connIds, oldest first. Empty until hello. */
export function getJoinOrder() { return netJoinOrder; }

/**
 * Keep string ids only. First hit wins if the wire repeats an id.
 * @param {unknown} raw
 * @returns {string[]}
 */
function sanitizeJoinOrder(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const id of raw) {
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Hello: missing field → []. Slots: missing field leaves the last good list.
 * @param {unknown} raw
 * @param {{ missing?: "clear" | "keep" }} [opts]
 */
function adoptJoinOrderFromWire(raw, opts = {}) {
  if (Array.isArray(raw)) {
    netJoinOrder = sanitizeJoinOrder(raw);
    return;
  }
  if (opts.missing === "clear") netJoinOrder = [];
}

/**
 * COUNTDOWN-ABORT-1 forensics: whenever a countdown tears down to lobby, record WHY (which
 * code path asserted lobby) plus the per-slot readiness snapshot at that instant. The 07-21
 * paired host+non-host captures proved the countdown thrashes (abort→restart) but not which
 * signal triggers it — this names the branch and shows whether a peer (e.g. a frozen non-host)
 * was un-ready when the abort fired. Inert until ?diag installs the hub.
 * @param {string} reason  which branch fired ("round_msg_lobby" | "pending_apply_lobby" | "countdown_cancel_msg")
 * @param {Record<string, unknown>} [extra]
 */
function recordCountdownAbort(reason, extra = {}) {
  const slotsReady = Array.isArray(netSlots)
    ? netSlots.map((s, i) =>
        s ? { slot: s.slotIndex ?? i, kind: s.kind ?? null, ready: s.isReady ?? null, conn: s.connId ? String(s.connId).slice(0, 6) : null } : null,
      )
    : null;
  recordDiagEvent("round", "countdownAbort", { reason, isHost, slotsReady, ...extra });
}
/** Coarse socket health for the HUD: "ok" | "reconnecting". */
export function getConnectionState() { return connectionState; }
/**
 * Returns the host-side remote input map after draining the jitter buffer.
 * Simulation should call this once per physics substep (gameLoop already does).
 * @returns {Map<string, { throttle: number, steer: number, nitro: boolean, lastAppliedMs?: number }>}
 */
export function getRemoteInputsByConnId() {
  drainRemoteInputJitterBuffers();
  return remoteInputsByConnId;
}

/**
 * Drops host-side remote axes, jitter queues, and nitro latches.
 * Call at every host round start so last-round hold cannot drive the next GO.
 */
export function clearHostRemoteInputs() {
  remoteInputsByConnId.clear();
  remoteInputQueuesByConnId.clear();
  remoteNitroLatchedByConnId.clear();
  hostInputTimingByConnId.clear();
}

// A guest can keep its cart across a rematch, reconnect or host switch. Old
// smoothing would otherwise move the display after the new host takes over.
function resetReconciliationHistory() {
  pendingInputs = [];
  resetSnapshotTiming();
  for (const cart of getAllCarts() ?? []) {
    if (!cart?._reconcileVisOffset) continue;
    cart._reconcileVisOffset = null;
    cart._displayReady = false;
  }
  callbacks.resetReconciliationState();
}

/**
 * Clears client prediction / reconciliation state so a new host epoch or rematch
 * cannot leave the seq gate permanently closed or replay stale inputs.
 */
export function resetClientPredictionState() {
  netStateBuffer = [];
  resetReconciliationHistory();
  resetNetFlowStats();
}

// * ---- Net-flow stats (run-4 observability gap) ----
// * The 07-18 "stuttery mess / rubberbandy" F8 bundles carried ZERO snapshot-cadence or
// * reconcile-error evidence — the net probe was blind to exactly the two signals that
// * diagnose rubberbanding. Cheap always-on counters, surfaced in the "net" probe via
// * getNetFlowStats(); big arrival gaps additionally land in the diag event ring.
// *
// * Run-7 2e: wall-clock noteSnapshotArrival inflated snapGaps* on hitchy non-hosts
// * (cap-16/24: dozens of gaps>100 while host sendGapsOver100 was 1–3). Gaps + silence
// * now prefer host tHost domain so hold/skip-replay track host send, not client rAF.
// * Host-side sendGap* counters remain the ground truth on the host F8.
function isActiveInput(input) {
  return Boolean(
    Math.abs(Number(input?.throttle) || 0) > 0.01
    || Math.abs(Number(input?.steer) || 0) > 0.01
    || input?.nitro
    || input?.hop,
  );
}

const hostInputTimingByConnId = new Map();
let transportStatsSampleStartedMs = -Infinity;
let transportStatsSampleInFlight = false;
let netFlowStatsGeneration = 0;

const netFlowStats = {
  startedMs: 0,
  lastArriveMs: 0,
  // * Last accepted snapshot tHost (host monotonic domain). Gap/silence source of truth.
  lastTHost: 0,
  gapCount: 0,
  gapSumMs: 0,
  gapMaxMs: 0,
  gapsOver100: 0,
  reconcileErrLastM: 0,
  reconcileErrMaxM: 0,
  reconcileTeleports: 0,
  // * F8-only correction samples. A bounded tail lets the next capture distinguish
  // * pre-snapshot divergence from replay-created movement without per-frame logs.
  reconcileTrace: [],
  // * Reconcile CPU-budget pressure. Deferred steps remain in pendingInputs and can
  // * enter a later replay window; these counters do not mean input loss.
  reconcileReplayDeferredSteps: 0,
  reconcileReplayBudgetEvents: 0,
  reconcileReplayTiming: null,
  // * True input-history loss when acknowledgement delay exceeds the bounded history.
  predictionHistoryDrops: 0,
  // * How many reconciles skipped Rapier replay after a long snap gap (run-7 combat).
  reconcileReplaySkips: 0,
  // * NET-LAG-1 input-path proof: local sample → host-applied ack returned in a snapshot.
  // * No wire field is added: pendingInputs already retains the local sample timestamp,
  // * and ackSeq already means "host applied through this input sequence".
  inputAckLatency: createLatencyAccumulator(),
  inputAckActiveLatency: createLatencyAccumulator(),
  inputAckLastSeq: 0,
  inputAckMissingSamples: 0,
  transportRttLatency: createLatencyAccumulator(),
  transportLocalCandidateType: null,
  transportRemoteCandidateType: null,
  transportRelay: null,
  lastGapEventMs: 0,
  // * Most recent inter-arrival gap (ms). Prefer tHost delta; wall fallback without tHost.
  lastArrivalGapMs: 0,
  // * A healthy snapshot can arrive after a host stall before the guest sim runs.
  pendingArrivalGapMs: 0,
  // * Host-only: inter-send gaps of hostSendTick (frame-driven @ hostSendHz). Independent
  // * of client receive path — use these on the host F8 for hitch forensics (2e).
  sendGapCount: 0,
  sendGapSumMs: 0,
  sendGapMaxMs: 0,
  sendGapsOver100: 0,
  sendCount: 0,
  lastSendGapEventMs: 0,
  // * NET-RING-1: authoritative-state ring traffic-quality counters (epoch-scoped).
  // * Ring rejects return BEFORE netStateBuffer.push — these count how much garbage
  // * arrives, NOT a "stateBufferMaxSize − buffer length" margin.
  ringRejectsStaleSource: 0,
  ringRejectsDupSeq: 0,
  ringRejectsOooSeq: 0,
  ringRejectsNonFinite: 0,
  // * RING-ALIAS-1: buffered snapshots flushed because their decode-ring entry was
  // * recycled before consumption. Nonzero = the ring-slack invariant was violated.
  ringAliasFlushes: 0,
};

function resetSnapshotTiming() {
  netFlowStats.lastArriveMs = 0;
  netFlowStats.lastTHost = 0;
  netFlowStats.lastArrivalGapMs = 0;
  netFlowStats.pendingArrivalGapMs = 0;
}

function resetNetFlowStats() {
  netFlowStatsGeneration += 1;
  netFlowStats.startedMs = performance.now();
  resetSnapshotTiming();
  netFlowStats.gapCount = 0;
  netFlowStats.gapSumMs = 0;
  netFlowStats.gapMaxMs = 0;
  netFlowStats.gapsOver100 = 0;
  netFlowStats.reconcileErrLastM = 0;
  netFlowStats.reconcileErrMaxM = 0;
  netFlowStats.reconcileTeleports = 0;
  netFlowStats.reconcileTrace.length = 0;
  netFlowStats.reconcileReplayDeferredSteps = 0;
  netFlowStats.reconcileReplayBudgetEvents = 0;
  netFlowStats.reconcileReplayTiming = null;
  netFlowStats.predictionHistoryDrops = 0;
  netFlowStats.reconcileReplaySkips = 0;
  resetLatencyAccumulator(netFlowStats.inputAckLatency);
  resetLatencyAccumulator(netFlowStats.inputAckActiveLatency);
  netFlowStats.inputAckLastSeq = 0;
  netFlowStats.inputAckMissingSamples = 0;
  resetLatencyAccumulator(netFlowStats.transportRttLatency);
  netFlowStats.transportLocalCandidateType = null;
  netFlowStats.transportRemoteCandidateType = null;
  netFlowStats.transportRelay = null;
  transportStatsSampleStartedMs = -Infinity;
  transportStatsSampleInFlight = false;
  hostInputTimingByConnId.clear();
  netFlowStats.sendGapCount = 0;
  netFlowStats.sendGapSumMs = 0;
  netFlowStats.sendGapMaxMs = 0;
  netFlowStats.sendGapsOver100 = 0;
  netFlowStats.sendCount = 0;
  netFlowStats.lastSendGapEventMs = 0;
  resetNetRingCounters();
}

/** NET-RING-1: zero the authoritative-ring traffic-quality counters (epoch-scoped). */
function resetNetRingCounters() {
  netFlowStats.ringRejectsStaleSource = 0;
  netFlowStats.ringRejectsDupSeq = 0;
  netFlowStats.ringRejectsOooSeq = 0;
  netFlowStats.ringRejectsNonFinite = 0;
  netFlowStats.ringAliasFlushes = 0;
}

/**
 * Host-only: record wall time between successful hostSendTick broadcasts.
 * Call only after the burst-coalesce guard accepts a tick (so skipped coalesced
 * intervals don't look like healthy 12ms micro-gaps).
 * @param {number} nowMs performance.now() at send
 */
function noteHostSendTick(nowMs) {
  netFlowStats.sendCount += 1;
  // * Anchor the flow window on first host send too (host never notes arrivals).
  if (netFlowStats.startedMs === 0) netFlowStats.startedMs = nowMs;
  if (lastHostSendTickMs > 0) {
    const gap = nowMs - lastHostSendTickMs;
    netFlowStats.sendGapCount += 1;
    netFlowStats.sendGapSumMs += gap;
    if (gap > netFlowStats.sendGapMaxMs) netFlowStats.sendGapMaxMs = gap;
    if (gap > 100) netFlowStats.sendGapsOver100 += 1;
    // * >250ms = 10+ missed 40Hz ticks — timestamped for KO/announcer correlation.
    if (gap > 250 && nowMs - netFlowStats.lastSendGapEventMs > 1000) {
      netFlowStats.lastSendGapEventMs = nowMs;
      const phase = GameState.getRoundState?.()?.phase ?? null;
      recordDiagEvent("net", "host_send_gap", {
        gapMs: Math.round(gap),
        phase,
      });
    }
  }
}

/**
 * Record a non-host snapshot arrival for cadence / silence stats.
 * Prefer host `tHost` deltas so client main-thread delay does not look like host silence
 * (run-7 2e cap-24: 47 wall snapGaps>100 vs host sendGapsOver100=3).
 * @param {number} [tHost] Host monotonic stamp from the snapshot (0/omit → wall fallback).
 */
function noteSnapshotArrival(tHost) {
  const nowMs = performance.now();
  // * Direct-join paths reach the first snapshot without a prediction reset — anchor the
  // * stats window on first arrival so flow.windowMs is honest (run-5 bundles showed 0).
  if (netFlowStats.startedMs === 0) netFlowStats.startedMs = nowMs;

  const tHostValid = typeof tHost === "number" && Number.isFinite(tHost) && tHost > 0;
  let gap = 0;
  let haveGap = false;
  if (tHostValid && netFlowStats.lastTHost > 0) {
    gap = tHost - netFlowStats.lastTHost;
    // * Positive only — reorders / host-migration epoch jumps must not inflate max.
    if (gap > 0) haveGap = true;
  } else if (!tHostValid && netFlowStats.lastArriveMs > 0) {
    gap = nowMs - netFlowStats.lastArriveMs;
    haveGap = gap > 0;
  }

  if (haveGap) {
    netFlowStats.lastArrivalGapMs = gap;
    netFlowStats.pendingArrivalGapMs = Math.max(netFlowStats.pendingArrivalGapMs, gap);
    netFlowStats.gapCount += 1;
    netFlowStats.gapSumMs += gap;
    if (gap > netFlowStats.gapMaxMs) netFlowStats.gapMaxMs = gap;
    if (gap > 100) netFlowStats.gapsOver100 += 1;
    // * >250ms is 10+ missed 40Hz sends — worth a timestamped event, rate-limited to 1/s.
    if (gap > 250 && nowMs - netFlowStats.lastGapEventMs > 1000) {
      netFlowStats.lastGapEventMs = nowMs;
      recordDiagEvent("net", "snap_gap", { gapMs: Math.round(gap), via: tHostValid ? "tHost" : "wall" });
    }
  }

  netFlowStats.lastArriveMs = nowMs;
  // * Advance lastTHost only on first stamp or forward progress — reorders must not
  // * rewrite the anchor (otherwise a late older packet poisons the next gap).
  if (tHostValid && (netFlowStats.lastTHost <= 0 || tHost > netFlowStats.lastTHost)) {
    netFlowStats.lastTHost = tHost;
  }
  maybeSampleTransportStats(nowMs);
}

function maybeSampleTransportStats(nowMs) {
  if (isHost || !hostId || transportStatsSampleInFlight) return;
  if (nowMs - transportStatsSampleStartedMs < 1000) return;
  transportStatsSampleStartedMs = nowMs;
  transportStatsSampleInFlight = true;
  const generation = netFlowStatsGeneration;
  void P2P.getPeerTransportStats(hostId)
    .then((stats) => {
      if (!stats || generation !== netFlowStatsGeneration) return;
      recordTransportStats(stats);
    })
    .catch(() => {})
    .finally(() => {
      if (generation === netFlowStatsGeneration) transportStatsSampleInFlight = false;
    });
}

function recordTransportStats(stats) {
  if (!stats || !Number.isFinite(stats.rttMs)) return;
  recordLatency(netFlowStats.transportRttLatency, stats.rttMs);
  netFlowStats.transportLocalCandidateType = stats.localCandidateType ?? null;
  netFlowStats.transportRemoteCandidateType = stats.remoteCandidateType ?? null;
  netFlowStats.transportRelay = typeof stats.relay === "boolean" ? stats.relay : null;
}

/**
 * ms since the last host snapshot in the **host clock domain** (0 if none yet).
 * Non-host prediction holds when this exceeds prediction.holdAfterSnapGapMs so a
 * silent host cannot be fought as a ghost world (run-7 Match A combat retest).
 *
 * Uses `tHost` + hostClock offset rather than wall time since onmessage, so an
 * Intel client that stalls processing does not false-trip the hold while the
 * host keeps sending (2e residual after announcer warm).
 * @returns {number}
 */
export function getSnapshotSilenceMs() {
  if (getIsHost()) return 0;
  if (netFlowStats.lastTHost > 0 && hostClock.samples > 0) {
    const hostNow = getMonotonicNow() - hostClock.offsetMs;
    return Math.max(0, hostNow - netFlowStats.lastTHost);
  }
  // * Pre-clock-lock / missing tHost: wall since last handler (legacy).
  if (!(netFlowStats.lastArriveMs > 0)) return 0;
  return Math.max(0, performance.now() - netFlowStats.lastArriveMs);
}

/** Most recent inter-arrival gap at the last noteSnapshotArrival (ms; host tHost when available). */
export function getLastSnapshotArrivalGapMs() {
  return netFlowStats.lastArrivalGapMs;
}

/** Largest individual send gap since the previous reconcile, never the sum of a guest backlog. */
export function consumeSnapshotArrivalGapMs() {
  const gap = netFlowStats.pendingArrivalGapMs;
  netFlowStats.pendingArrivalGapMs = 0;
  return gap;
}

/**
 * Reconcile-error hook for gameLoop (deps.netcode — gameLoop cannot import netcode, cycle).
 * @param {number} errM Positional error between predicted and host-authoritative pose.
 * @param {boolean} teleported True when the correction exceeded prediction.maxCorrectionM.
 * @param {Record<string, unknown> | null} [trace] F8-only pre/snapshot/post context.
 */
export function noteReconcileError(errM, teleported, trace = null) {
  netFlowStats.reconcileErrLastM = errM;
  if (errM > netFlowStats.reconcileErrMaxM) netFlowStats.reconcileErrMaxM = errM;
  if (teleported) netFlowStats.reconcileTeleports += 1;
  if (trace && errM >= 1) {
    const samples = netFlowStats.reconcileTrace;
    samples.push({ atEpochMs: Date.now(), correctionM: Math.round(errM * 1000) / 1000, teleported, ...trace });
    if (samples.length > 24) samples.shift();
  }
}

/**
 * Count unacked inputs deferred by gameLoop's fixed replay-step budget.
 * @param {number} deferred
 */
export function noteReconcileReplayDeferred(deferred) {
  const n = Number(deferred) || 0;
  if (n <= 0) return;
  netFlowStats.reconcileReplayDeferredSteps += n;
  netFlowStats.reconcileReplayBudgetEvents += 1;
}

/** Keep the cost of small corrections too, without retaining per-snapshot traces.
 * @param {{ snapSeq: number, replayMs: number, replayedInputs: number, deferredInputs: number }} batch
 */
export function noteReconcileReplayTiming({ snapSeq, replayMs, replayedInputs, deferredInputs }) {
  const t = netFlowStats.reconcileReplayTiming ??= {
    samples: 0, steps: 0, maxInputs: 0, totalMs: 0, maxMs: 0, peakSnapSeq: 0, peakInputs: 0, peakDeferredInputs: 0,
  };
  t.samples++;
  t.steps += replayedInputs;
  t.maxInputs = Math.max(t.maxInputs, replayedInputs);
  t.totalMs += replayMs;
  if (t.samples === 1 || replayMs > t.maxMs) {
    t.maxMs = replayMs;
    t.peakSnapSeq = snapSeq;
    t.peakInputs = replayedInputs;
    t.peakDeferredInputs = deferredInputs;
  }
}

/** Count a reconcile that hard-snapped without replaying (overload / long snap gap). */
export function noteReconcileReplaySkip() {
  netFlowStats.reconcileReplaySkips += 1;
}

/**
 * How long the host has been silent beyond a 2.5s grace, in ms (0 = healthy).
 * Non-host only — drives the HUD's "hold the countdown while the host is away"
 * behavior (run-6: a minimized host froze everyone's world while the wall-clock
 * timer kept counting). Grace absorbs ordinary hitches; the excess-over-grace
 * shape means the display never jumps backward when the hold engages.
 * Uses the same host-domain silence as prediction hold (2e).
 * @returns {number}
 */
export function getHostStallMs() {
  if (getIsHost()) return 0;
  const gap = getSnapshotSilenceMs();
  return gap > 2500 ? gap - 2500 : 0;
}

/** Diag "net" probe read: snapshot cadence + reconcile error since the last prediction reset. */
export function getNetFlowStats() {
  const timing = netFlowStats.reconcileReplayTiming;
  return {
    snapGapAvgMs: netFlowStats.gapCount > 0
      ? Math.round((netFlowStats.gapSumMs / netFlowStats.gapCount) * 10) / 10
      : null,
    snapGapMaxMs: Math.round(netFlowStats.gapMaxMs),
    snapGapsOver100: netFlowStats.gapsOver100,
    snapCount: netFlowStats.gapCount,
    // * Host-only send cadence (2e). Non-host F8s leave these at 0.
    sendGapAvgMs: netFlowStats.sendGapCount > 0
      ? Math.round((netFlowStats.sendGapSumMs / netFlowStats.sendGapCount) * 10) / 10
      : null,
    sendGapMaxMs: Math.round(netFlowStats.sendGapMaxMs),
    sendGapsOver100: netFlowStats.sendGapsOver100,
    sendCount: netFlowStats.sendCount,
    reconcileErrLastM: Math.round(netFlowStats.reconcileErrLastM * 1000) / 1000,
    reconcileErrMaxM: Math.round(netFlowStats.reconcileErrMaxM * 1000) / 1000,
    reconcileTeleports: netFlowStats.reconcileTeleports,
    reconcileTrace: netFlowStats.reconcileTrace.slice(),
    // * Compatibility for existing capture readers. Replay budgeting no longer drops
    // * input, so these retired loss counters remain present and stay at zero.
    reconcileReplayDrops: 0,
    reconcileReplayTrimEvents: 0,
    reconcileReplayDeferredSteps: netFlowStats.reconcileReplayDeferredSteps,
    reconcileReplayBudgetEvents: netFlowStats.reconcileReplayBudgetEvents,
    reconcileReplayTiming: timing && {
      samples: timing.samples, steps: timing.steps, maxInputs: timing.maxInputs,
      avgMs: Math.round(timing.totalMs / timing.samples * 1000) / 1000,
      maxMs: timing.maxMs, peakSnapSeq: timing.peakSnapSeq,
      peakInputs: timing.peakInputs, peakDeferredInputs: timing.peakDeferredInputs,
    },
    predictionHistoryDrops: netFlowStats.predictionHistoryDrops,
    reconcileReplaySkips: netFlowStats.reconcileReplaySkips,
    inputAck: {
      ...summarizeLatency(netFlowStats.inputAckLatency),
      active: summarizeLatency(netFlowStats.inputAckActiveLatency),
      lastSeq: netFlowStats.inputAckLastSeq || null,
      missingSamples: netFlowStats.inputAckMissingSamples,
    },
    transport: {
      ...summarizeLatency(netFlowStats.transportRttLatency),
      localCandidateType: netFlowStats.transportLocalCandidateType,
      remoteCandidateType: netFlowStats.transportRemoteCandidateType,
      relay: netFlowStats.transportRelay,
    },
    hostInput: Object.fromEntries(
      [...hostInputTimingByConnId.entries()].map(([connId, timing]) => [connId, {
        queue: summarizeLatency(timing.queue),
        active: summarizeLatency(timing.active),
      }]),
    ),
    windowMs: netFlowStats.startedMs > 0 ? Math.round(performance.now() - netFlowStats.startedMs) : 0,
    // * NET-RING-1: authoritative-ring traffic quality since the last epoch bump.
    ring: {
      ringRejectsStaleSource: netFlowStats.ringRejectsStaleSource,
      ringRejectsDupSeq: netFlowStats.ringRejectsDupSeq,
      ringRejectsOooSeq: netFlowStats.ringRejectsOooSeq,
      ringRejectsNonFinite: netFlowStats.ringRejectsNonFinite,
    },
  };
}
/**
 * Deadline (round-clock ms) until which non-host prediction freezes after host_migrated.
 * While awaiting the first post-migration snapshot, returns the max-wait deadline until
 * that snap arrives **or** hostMigrationFreezeMaxMs elapses — then returns 0 so the
 * gameLoop unfreezes local prediction. Ghost guard (`hostMigrationAwaitingFirstSnap`)
 * stays true past the freeze cap until the first snap (NET-MIG-3).
 */
export function getHostMigrationFreezeUntilMs() {
  if (!hostMigrationAwaitingFirstSnap) return 0;
  const now = getMonotonicNow();
  if (now >= hostMigrationFreezeUntilMs) return 0;
  return hostMigrationFreezeUntilMs;
}

/** True until first post-migration host snap (ghost-collider guard). */
export function isHostMigrationAwaitingFirstSnap() {
  return hostMigrationAwaitingFirstSnap;
}

/**
 * Local human slot index for this client (-1 if unseated / unknown).
 * @returns {number}
 */
function localSlotIndexForYou() {
  if (!youConnId || !Array.isArray(netSlots)) return -1;
  return netSlots.findIndex((s) => s && s.connId === youConnId);
}

/**
 * Enable/disable remote cart Rapier bodies during migration ghost guard.
 * Local cart stays enabled so the player can still drive after freeze cap.
 * @param {boolean} enabled
 */
function setRemoteBodiesEnabledForMigration(enabled) {
  const allCarts = getAllCarts();
  if (!allCarts) return;
  const localIdx = localSlotIndexForYou();
  for (let i = 0; i < allCarts.length; i += 1) {
    if (i === localIdx) continue;
    const cart = allCarts[i];
    if (!cart || (enabled && cart.isSuddenDeathSpectator)) continue;
    try {
      if (cart.body?.setEnabled) cart.body.setEnabled(enabled);
      if (cart.collider?.setEnabled) cart.collider.setEnabled(enabled);
    } catch {
      // * Body may already be disposed mid-teardown.
    }
  }
}

/**
 * End the post-migration first-snap wait (called when a new-host snap buffers).
 */
function clearHostMigrationFirstSnapWait() {
  if (!hostMigrationAwaitingFirstSnap) return;
  hostMigrationAwaitingFirstSnap = false;
  hostMigrationFreezeUntilMs = 0;
  setRemoteBodiesEnabledForMigration(true);
}
/** Host (sim peer) clock offset: local round-clock − host tHost. */
export function getHostClockOffsetMs() { return hostClock.offsetMs; }
/** Party (Worker) clock offset: local round-clock − Party serverNowMs. */
export function getPartyClockOffsetMs() { return partyClock.offsetMs; }
export function getSkipNextPhysicsStep() { return skipNextPhysicsStep; }
export function setSkipNextPhysicsStep(val) { skipNextPhysicsStep = val; }
export function getPartySocket() { return partySocket; }

// * Public integration getters — main.js / gameLoop bridge only need these arm checks.
// * Name kept for call sites; value is boolean (HOST-SNAP-PUMP-1 dropped setInterval).
export function getHostSendTimer() { return hostSendLoopArmed; }

// === CONNECTION & SOCKET ===

// * Local dev vs Worker page host — internal to initNetcode only.
// * On cartclash.lol / workers.dev (same Worker), use location.host for same-origin WS.
// * Unknown hosts fall back to WORKER_PUBLIC_HOST so a stray mirror still reaches signaling.
function partyHostFromWindowLocation() {
  // * Loopback / private-LAN signaling override (`?party=127.0.0.1:8899` or
  // * `?party=192.168.x.x:8899`) so packaged Electron (`app://cart-clash`) can run
  // * local 1-PC or 2-PC LAN verification against wrangler dev without allowing
  // * arbitrary external host redirects.
  try {
    const partyOverride = new URLSearchParams(window.location.search || "").get("party")?.trim() || "";
    if (
      /^(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}):(\d{2,5})$/.test(
        partyOverride,
      )
    ) {
      return partyOverride;
    }
  } catch {
    /* ignore malformed search */
  }
  const hostname = window.location.hostname;
  const isLocal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname);
  if (isLocal) return `${hostname}:${LOCAL_WORKER_PORT}`;
  if (WORKER_PAGE_HOSTS.includes(hostname)) return window.location.host;
  return WORKER_PUBLIC_HOST;
}

/** @param {"friends"|"quickplay"} kind */
export function reserveMultiplayerRoom(kind) {
  const steam = getSteamInterface().network;
  return steam ? steam.reserve(kind) : reserveRoom(partyHostFromWindowLocation(), kind);
}

/** Shards walked during legacy Quickplay fallback. Reset when a hop chain starts. */
let quickplayHopCount = 0;

/**
 * QUICKPLAY-SHARD-1 — the overflow hop. A full public shard tells us where to go next; we
 * re-dial there rather than dead-ending the player at the menu.
 *
 * Two races have to be beaten, and BOTH are live on a reject:
 *  1. the caller's `onJoinRejected()` would return to the menu with a toast — so this returns
 *     true and the caller skips it;
 *  2. the socket then closes 4004, and because `hello` HAS already arrived by then (the server
 *     accepts the socket and only refuses at `join`), the close handler falls to its
 *     `scheduleNetcodeRetry()` branch and would re-dial THE SAME FULL ROOM underneath us.
 * `disconnectPartySession()` closes the door on (2): it sets the module's retry-suppression flag,
 * which both the close and error handlers check before doing anything, and it self-documents as
 * safe "before a new room join". `initNetcode` clears the flag again on the way in.
 *
 * The URL rewrite is load-bearing, not cosmetic: `detectGameMode()` reads the URL and nothing
 * else, and `initNetcode`'s override only moves the socket. Skip the rewrite and the player is
 * on shard 3 while every mode decision, refresh, and auto-rejoin still believes it is shard 1.
 *
 * @param {unknown} retryRoom Server-supplied next shard, or null/absent for "no hop".
 * @returns {boolean} True when a hop was started and the caller must not fall through.
 */
function tryHopToOverflowShard(retryRoom) {
  if (typeof window === "undefined") return false;
  // * Trust but verify: only ever hop to a well-formed public shard. A malformed or hostile
  // * value must degrade to the normal "room full" path, never redirect the player somewhere odd.
  if (!isQuickplayRoom(retryRoom) || !/^[A-Za-z0-9]{2,16}$/.test(retryRoom)) return false;
  // * Only hop out of a quickplay room. A friends room should never be told to go public.
  if (!isQuickplayRoom(resolvedPartyRoomFromUrl())) return false;
  if (quickplayHopCount >= MAX_QUICKPLAY_SHARDS) return false;

  quickplayHopCount += 1;
  devLog("[netcode] Quickplay shard full — hopping", { retryRoom, hops: quickplayHopCount });
  try {
    disconnectPartySession();
    const url = new URL(window.location.href);
    url.searchParams.set("room", retryRoom);
    window.history.replaceState({}, "", url);
    initNetcode(retryRoom, quickplayHopCount);
  } catch (err) {
    devLog("[netcode] Shard hop failed", err);
    return false;
  }
  return true;
}

/** Legacy Quickplay fallback depth for connection diagnostics. */
export function getQuickplayHopCount() {
  return quickplayHopCount;
}

export function resolvedPartyRoomFromUrl() {
  if (typeof window === "undefined") return "quickplay";
  const params = new URLSearchParams(window.location.search || "");
  const raw = (params.get("room") || "").trim();
  return /^[A-Za-z0-9]{2,16}$/.test(raw) ? raw : "quickplay";
}

/** @returns {"quickplay" | "solo" | "testdrive" | "friends"} */
export function detectGameMode() {
  const room = connectedRoom || resolvedPartyRoomFromUrl();
  if (room.toLowerCase().startsWith("testdrive")) return "testdrive";
  if (room.toLowerCase().startsWith("solo")) return "solo";
  // * QUICKPLAY-SHARD-1: every public shard is quickplay, not just shard 1. This one line is
  // * load-bearing for ten downstream behaviours — an exact match here would classify a shard as
  // * `friends`, which stops client auto-ready (while the server also stops auto-seating ready,
  // * so the lobby deadlocks), kills arena rotation, shows the private CHECKOUT LINE lobby and
  // * its invite link in public matchmaking, drops AI difficulty to the player's Solo setting,
  // * doubles the podium wait, breaks refresh auto-rejoin — and disarms SEC-DIAG-1's gate, which
  // * keys on this returning "quickplay" and would hand `setScores` back to any ?diag=1 host.
  if (isQuickplayRoom(room)) return "quickplay";
  return "friends";
}

// === HOST / CLIENT AUTHORITY ===

/**
 * Returns whether the local client should run client-side prediction for its cart.
 * Prediction applies only to multiplayer non-host clients; solo and host simulate locally.
 *
 * @returns {boolean} True when connected as a non-host client in a multiplayer room.
 */
export function shouldUseClientPrediction() {
  if (isHost) return false;
  if (!partySocket) return false;
  return callbacks.detectGameMode() !== "solo" && callbacks.detectGameMode() !== "testdrive";
}

// === INTERPOLATION & REMOTE CARTS ===

/** Host-clock time used for interpolating authoritative snapshots on non-host clients. */
function getInterpTargetServerNowMs() {
  return getMonotonicNow() - hostClock.offsetMs - CONFIG.net.interpBufferMs;
}

function pruneNetStateBufferForEpoch() {
  for (let i = netStateBuffer.length - 1; i >= 0; i -= 1) {
    const e = netStateBuffer[i];
    if (!e || e.epoch !== hostEpoch) netStateBuffer.splice(i, 1);
  }
}

/** Drops buffer entries older than the consumed `before` snapshot (keeps `before` itself). */
function pruneConsumedSnapshots(beforeIndex) {
  if (beforeIndex > 0) netStateBuffer.splice(0, beforeIndex);
}

/**
 * RING-ALIAS-1: flush buffered snapshots whose decode-ring entry has been recycled.
 * binary.js recycles its 96-entry ring in arrival order; slack over the 64-entry buffer
 * cap assumes every non-retained decode is rare. A reject storm (dup/ooo seq, stale
 * source — each burns a ring slot without buffering) can wrap the ring onto live
 * entries. Gens are monotonic along the buffer, so a front walk suffices.
 */
function pruneAliasedDecodedSnapshots() {
  const headGen = getDecodeRingHeadGen();
  let flushed = 0;
  // Reliable spawns own their carts. Skip them while checking the binary entries.
  for (let i = 0; i < netStateBuffer.length;) {
    const gen = netStateBuffer[i].decodeGen;
    if (!Number.isFinite(gen)) {
      i += 1;
      continue;
    }
    if (headGen - gen < DECODE_RING_SIZE) break;
    netStateBuffer.splice(i, 1);
    flushed += 1;
  }
  if (flushed > 0) netFlowStats.ringAliasFlushes += flushed;
}

function findSnapshotPair(targetServerNowMs) {
  pruneAliasedDecodedSnapshots();
  let afterIndex = -1;
  for (let i = 0; i < netStateBuffer.length; i += 1) {
    const e = netStateBuffer[i];
    if (e.serverNowMs > targetServerNowMs) {
      afterIndex = i;
      break;
    }
  }
  const beforeIndex = afterIndex > 0 ? afterIndex - 1 : (afterIndex === 0 ? -1 : netStateBuffer.length - 1);
  // * Shared scratch — every call site destructures before/after synchronously and never
  // * holds two live results at once, so reuse is safe (see netcode.js audit notes).
  _snapshotPairScratch.before = beforeIndex >= 0 ? netStateBuffer[beforeIndex] : null;
  _snapshotPairScratch.after = afterIndex >= 0 ? netStateBuffer[afterIndex] : null;
  _snapshotPairScratch.beforeIndex = beforeIndex;
  return _snapshotPairScratch;
}

/**
 * Shape + finiteness guard for snapshot vectors before they reach Rapier bodies.
 * A single NaN/Infinity component would poison the body permanently (ghost cart,
 * phantom collisions), so every snapshot body write must pass through these.
 *
 * @param {unknown} v Candidate vector array.
 * @param {number} len Expected component count (3 for vec3, 4 for quat).
 * @returns {boolean} True when `v` is an array of exactly `len` finite numbers.
 */
function isFiniteTuple(v, len) {
  if (!Array.isArray(v) || v.length !== len) return false;
  for (let i = 0; i < len; i += 1) {
    if (!Number.isFinite(v[i])) return false;
  }
  return true;
}

/** @param {unknown} v Candidate [x, y, z]. */
export function isFiniteVec3(v) {
  return isFiniteTuple(v, 3);
}

/** @param {unknown} q Candidate [x, y, z, w] quaternion. */
export function isFiniteQuat(q) {
  if (!isFiniteTuple(q, 4)) return false;
  const arr = /** @type {number[]} */ (q);
  return arr[0] * arr[0] + arr[1] * arr[1] + arr[2] * arr[2] + arr[3] * arr[3] >= 1e-6;
}

export function applySnapshotToCartBody(cart, snap) {
  if (!cart?.body || !snap) return;
  const { p, q, lv, av } = snap;
  if (isFiniteVec3(p)) {
    cart.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
  }
  if (isFiniteQuat(q)) {
    cart.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true);
  }
  if (isFiniteVec3(lv)) {
    cart.body.setLinvel({ x: lv[0], y: lv[1], z: lv[2] }, true);
  }
  if (isFiniteVec3(av)) {
    cart.body.setAngvel({ x: av[0], y: av[1], z: av[2] }, true);
  }
  cart.pendingRam = null;
  cart.centerRecovery = null;
  cart.raveRecoverySteps = 0;

  // * Local-cart boost authority (NH-BOOST consistency). Transforms-only snap left
  // * isChargingBoost / ramBoostActiveUntilMs as pure client prediction, so host fire
  // * time and client fire time diverged (bar/SFX/trails "sometimes" only).
  const nowBoostMs = performance.now();
  if (snap.b) {
    // * Rising-edge host convert (BOOST-SFX-NONHOST-1): local onBoostRelease never
    // * ran, so the whoosh would stay silent. Play it once via the existing remote
    // * boost callback. Later keep-alives and an already-released charge stay quiet.
    const convertingCharge = Boolean(cart.isChargingBoost) && !cart._localHostBoostLatched;
    const charge = CONFIG.cart?.ramBoost?.boostCharge;
    // A host conversion can precede local release. Estimate the missing
    // duration from the live meter before the snapshot clears it.
    let estimated = convertingCharge && cart.humanDriver && charge && Number.isFinite(cart.boostChargeStartedAtMs)
      ? clamp((nowBoostMs - cart.boostChargeStartedAtMs) / getEffectiveBoostChargeTimeMs(charge.boostChargeTimeMs),
        charge.boostMinMultiplier, charge.boostMaxMultiplier) : 1;
    // The packet carries the trail class, not the precise charge. A delayed
    // confirmation can arrive after the predicted duration has been cleared.
    if (snap.bc === false && estimated >= .85) {
      const previous = cart.boostChargeMultiplier;
      estimated = !convertingCharge && previous > 0 && previous < .85
        ? previous : charge.boostMinMultiplier;
    } else if (snap.bc === true && estimated < .85) {
      estimated = charge.boostMaxMultiplier;
    }
    if (cart.isChargingBoost) {
      callbacks.stopChargeSfxForCart?.(cart);
      cart.isChargingBoost = false;
      cart.boostChargeStartedAtMs = 0;
    }
    const rb = CONFIG.cart?.ramBoost;
    const keepAliveMs = 280;
    const fullWindowMs = Math.max(
      400,
      (Number(rb?.durationSec) || 1.7) * 1.5 * 1000,
    );
    const prevBoostUntil = Number(cart.ramBoostActiveUntilMs) || 0;
    if (!cart._localHostBoostLatched) {
      // Keep the predicted meter independent of propulsion and host keep-alives.
      const predicted = prevBoostUntil > nowBoostMs && cart.ramBoostDurationMs > 0;
      cart.boostHudDurationMs = predicted ? cart.ramBoostDurationMs : fullWindowMs * estimated;
      // A late acknowledgement must not refill a meter that already drained.
      const expired = !convertingCharge && prevBoostUntil > 0 && prevBoostUntil <= nowBoostMs;
      cart.boostHudUntilMs = predicted || expired ? prevBoostUntil : nowBoostMs + cart.boostHudDurationMs;
      cart._localHostBoostLatched = true;
      cart.ramBoostActiveUntilMs = Math.max(
        prevBoostUntil,
        nowBoostMs + fullWindowMs,
      );
      // Keep the local strength while its predicted window is still active.
      if (!predicted || convertingCharge) {
        cart.boostChargeMultiplier = estimated;
        cart.nitroStreakCharged = estimated >= 0.85;
        cart.lastRamBoostTimeMs = nowBoostMs;
      }
      if (convertingCharge) {
        callbacks.onRemoteBoostStart?.(cart, { charged: cart.nitroStreakCharged });
      }
    } else {
      cart.ramBoostActiveUntilMs = Math.max(
        prevBoostUntil,
        nowBoostMs + keepAliveMs,
      );
    }
    if (cart._boostContactUntil > nowBoostMs && cart._boostContactUntil === prevBoostUntil) {
      cart._boostContactUntil = cart.ramBoostActiveUntilMs;
    }
    cart.isRamBoosting = true;
    cart.isBoosting = true;
    cart._localHostBoostUntilMs = cart.ramBoostActiveUntilMs;
  } else {
    // End only the window installed by the last host boost. Local prediction
    // can start a newer burst before an old host end packet arrives.
    if (cart._localHostBoostLatched
      && cart.ramBoostActiveUntilMs === cart._localHostBoostUntilMs) {
      cart._hostBoostEnded = true;
      cart.ramBoostActiveUntilMs = 0;
      cart.boostHudUntilMs = cart.boostHudDurationMs = 0;
    }
    cart._localHostBoostLatched = false;
    cart._localHostBoostUntilMs = 0;
    cart.isRamBoosting = false;
    cart.isBoosting = false;
  }

  // * Life-scoped cargo authority (BASKET-SYNC-01): mirror applyCartState so the
  // * owning non-host's mounted basket fill + mass curve stay synced with host truth
  // * without disturbing predicted pose/velocity replay.
  if (typeof snap.s === "boolean") {
    cart.hasSpilled = snap.s;
  }
  if (typeof snap.lc === "number" && Number.isFinite(snap.lc)) {
    const full = Math.max(1, CONFIG.cargo?.fullScore ?? 8);
    cart.lifeCargoPoints = Math.max(0, Math.min(full, snap.lc | 0));
    cart.cargoFullness01 = cart.lifeCargoPoints / full;
  }
}

/**
 * Lerps two vec3 snapshot arrays at alpha. Returns null unless BOTH are length-3 arrays,
 * so each caller keeps its own single-endpoint fallback rule.
 */
function lerpVec3Pair(b, a, alpha) {
  if (Array.isArray(b) && b.length === 3 && Array.isArray(a) && a.length === 3) {
    // * Shared scratch — callers drain the array (copy into a Vector3/plain snapshot) before
    // * the next lerpVec3Pair call, so reuse across carts/frames is safe.
    _lerpVec3Out[0] = b[0] + (a[0] - b[0]) * alpha;
    _lerpVec3Out[1] = b[1] + (a[1] - b[1]) * alpha;
    _lerpVec3Out[2] = b[2] + (a[2] - b[2]) * alpha;
    return _lerpVec3Out;
  }
  return null;
}

/**
 * Slerps two quaternion snapshot arrays at alpha via the module scratch quaternions.
 * Returns null unless BOTH are length-4 arrays (callers own the single-endpoint fallback).
 */
function slerpQuatPair(b, a, alpha) {
  if (isFiniteQuat(b) && isFiniteQuat(a)) {
    _interpFromQ.set(b[0], b[1], b[2], b[3]);
    _interpToQ.set(a[0], a[1], a[2], a[3]);
    _interpFromQ.slerp(_interpToQ, alpha);
    // * Shared scratch — callers drain the array before the next slerpQuatPair call.
    _slerpQuatOut[0] = _interpFromQ.x;
    _slerpQuatOut[1] = _interpFromQ.y;
    _slerpQuatOut[2] = _interpFromQ.z;
    _slerpQuatOut[3] = _interpFromQ.w;
    return _slerpQuatOut;
  }
  return null;
}

function sampleCartSnapshotFromPair(before, after, alpha, slotIndex) {
  const b = getCartSnap(before?.carts, slotIndex);
  const a = getCartSnap(after?.carts, slotIndex);
  if (!b && !a) return null;
  if (b && a) {
    const out = { p: null, q: null, lv: null, av: null };
    out.p = lerpVec3Pair(b.p, a.p, alpha)
      ?? (Array.isArray(b.p) && b.p.length === 3 ? [b.p[0], b.p[1], b.p[2]] : null);
    out.q = slerpQuatPair(b.q, a.q, alpha)
      ?? (Array.isArray(b.q) && b.q.length === 4 ? [b.q[0], b.q[1], b.q[2], b.q[3]] : null);
    if (Array.isArray(a.lv) && a.lv.length === 3) out.lv = [a.lv[0], a.lv[1], a.lv[2]];
    if (Array.isArray(a.av) && a.av.length === 3) out.av = [a.av[0], a.av[1], a.av[2]];
    return out;
  }
  const snap = b || a;
  return {
    p: Array.isArray(snap.p) ? [snap.p[0], snap.p[1], snap.p[2]] : null,
    q: Array.isArray(snap.q) ? [snap.q[0], snap.q[1], snap.q[2], snap.q[3]] : null,
    lv: Array.isArray(snap.lv) ? [snap.lv[0], snap.lv[1], snap.lv[2]] : null,
    av: Array.isArray(snap.av) ? [snap.av[0], snap.av[1], snap.av[2]] : null,
  };
}

/**
 * Samples host-authoritative cart state from the snapshot buffer for a slot index.
 *
 * @param {number} slotIndex
 * @param {number} [customTargetServerNowMs]
 * @returns {any|null}
 */
export function sampleAuthoritativeCartState(slotIndex, customTargetServerNowMs) {
  const targetServerNowMs = customTargetServerNowMs ?? getInterpTargetServerNowMs();
  const { before, after } = findSnapshotPair(targetServerNowMs);

  if (before && after) {
    const denom = (after.serverNowMs - before.serverNowMs) || 1;
    const alpha = clamp((targetServerNowMs - before.serverNowMs) / denom, 0, 1);
    return sampleCartSnapshotFromPair(before, after, alpha, slotIndex);
  }

  if (before && before.carts) {
    const b = getCartSnap(before.carts, slotIndex);
    if (!b) return null;
    const bp = b.p;
    const blv = b.lv;
    const extrapMs = targetServerNowMs - before.serverNowMs;
    const extrapS = Math.min(extrapMs, CONFIG.net.extrapolationCapMs) / 1000;

    // * Shared extrapolation scratch — caller (gameLoop) drains fields into the local cart's
    // * body synchronously before the next sampleAuthoritativeCartState/updateRemoteCartNetTargets call.
    copyCartSnapIntoScratch(_cartSnapScratch, b);
    if (Array.isArray(bp) && bp.length === 3 && Array.isArray(blv) && blv.length === 3) {
      _cartSnapPosOut[0] = bp[0] + blv[0] * extrapS;
      _cartSnapPosOut[1] = bp[1] + blv[1] * extrapS;
      _cartSnapPosOut[2] = bp[2] + blv[2] * extrapS;
      _cartSnapScratch.p = _cartSnapPosOut;
    }
    return _cartSnapScratch;
  }

  if (after && after.carts) {
    const a = getCartSnap(after.carts, slotIndex);
    return a ? copyCartSnapIntoScratch(_cartSnapScratch, a) : null;
  }

  // * NET-MIG-3: never feed pre-migration lastCartsCache poses while waiting for the
  // * new host's first snap — those become collidable ghost targets after freeze max.
  if (hostMigrationAwaitingFirstSnap) return null;

  if (lastCartsCache && lastCartsCache[slotIndex]) {
    return copyCartSnapIntoScratch(_cartSnapScratch, lastCartsCache[slotIndex]);
  }

  return null;
}

/** Writes interpolated snapshot fields directly onto cart net targets (shared pair lerp/slerp). */
function writeInterpolatedRemoteTargets(cart, b, a, alpha) {
  const p = lerpVec3Pair(b.p, a.p, alpha) ?? a.p ?? b.p;
  const q = slerpQuatPair(b.q, a.q, alpha) ?? a.q ?? b.q;

  // * Shared cart-snap scratch — applyCartState drains it into cart._netTarget* synchronously
  // * before the loop in updateRemoteCartNetTargets moves to the next remote cart.
  _cartSnapScratch.p = p;
  _cartSnapScratch.q = q;
  _cartSnapScratch.lv = a.lv ?? b.lv;
  _cartSnapScratch.av = a.av ?? b.av;
  _cartSnapScratch.b = a.b ?? b.b;
  _cartSnapScratch.h = a.h ?? b.h;
  _cartSnapScratch.ch = a.ch ?? b.ch;
  _cartSnapScratch.bc = a.bc ?? b.bc;
  _cartSnapScratch.c = a.c ?? b.c;
  _cartSnapScratch.s = a.s ?? b.s;
  _cartSnapScratch.lc = a.lc ?? b.lc;

  applyCartState(cart, _cartSnapScratch, { interpolate: true });
}

/**
 * Applies authoritative cart snapshot state (transforms, velocities, VFX flags).
 * Shared by both interpolated updates (updateRemoteCartNetTargets) and direct snaps (applyCartsSnapshotToBodies).
 *
 * @param {any} cart Target cart entity.
 * @param {any} snap Cart transform snapshot payload from host.
 * @param {{ interpolate?: boolean }} [options] Options object; `interpolate: true` updates target vectors, `false` snaps Rapier body.
 */
export function applyCartState(cart, snap, options = {}) {
  if (!cart || !snap) return;
  const { interpolate = true } = options;

  const { p, q, lv, av } = snap;

  if (interpolate) {
    if (isFiniteVec3(p) && cart._netTargetPos) {
      cart._netTargetPos.set(p[0], p[1], p[2]);
    }
    if (isFiniteQuat(q) && cart._netTargetQuat) {
      cart._netTargetQuat.set(q[0], q[1], q[2], q[3]);
    }
  } else {
    if (cart.body) {
      if (isFiniteVec3(p)) {
        cart.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
      }
      if (isFiniteQuat(q)) {
        cart.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true);
      }
      if (isFiniteVec3(lv)) {
        cart.body.setLinvel({ x: lv[0], y: lv[1], z: lv[2] }, true);
      }
    }
    // * Keep interpolation targets in lockstep with direct body snaps.
    if (isFiniteVec3(p) && cart._netTargetPos) {
      cart._netTargetPos.set(p[0], p[1], p[2]);
    }
    if (isFiniteQuat(q) && cart._netTargetQuat) {
      cart._netTargetQuat.set(q[0], q[1], q[2], q[3]);
    }
  }

  if (isFiniteVec3(lv) && cart._lastNetLinvel) {
    cart._lastNetLinvel.x = lv[0];
    cart._lastNetLinvel.y = lv[1];
    cart._lastNetLinvel.z = lv[2];
  }
  if (isFiniteVec3(av)) {
    // * Cache for remote visual present (frameVisuals) — mirrors _lastNetLinvel.
    if (cart._lastNetAngvel) {
      cart._lastNetAngvel.x = av[0];
      cart._lastNetAngvel.y = av[1];
      cart._lastNetAngvel.z = av[2];
    }
    if (cart.body && !interpolate) {
      cart.body.setAngvel({ x: av[0], y: av[1], z: av[2] }, true);
    }
  }

  const nowBoostMs = performance.now();
  if (snap.b) {
    // * Keep trails alive across 40Hz snaps (and brief drops). Rising edge also latches
    // * a full charge-boost window so a single true bit isn't a 150ms flash (NH-BOOST).
    const keepAliveMs = 280;
    cart.ramBoostActiveUntilMs = Math.max(
      Number(cart.ramBoostActiveUntilMs) || 0,
      nowBoostMs + keepAliveMs,
    );
  }
  // * Rising-edge boost FX for remote carts (non-host clients only reach this path).
  // * Guarded to running phase so migration/hello snapshot replays stay silent, and to
  // * non-local slots so a stale self-snapshot can't double the owner's own boost FX.
  if (snap.b && !cart._prevRemoteBoosting
    && GameState.getRoundState().phase === "running"
    && cart.slotIndex !== strictSlotIndexForConn(youConnId)) {
    const rb = CONFIG.cart?.ramBoost;
    const boostWindowMs = Math.max(
      400,
      (Number(rb?.durationSec) || 1.7) * 1.5 * 1000,
    );
    cart.ramBoostActiveUntilMs = Math.max(
      Number(cart.ramBoostActiveUntilMs) || 0,
      nowBoostMs + boostWindowMs,
    );
    callbacks.onRemoteBoostStart(cart, { charged: Boolean(snap.bc) });
  }
  cart.isRamBoosting = snap.b;
  cart.isBoosting = snap.b;
  cart._prevRemoteBoosting = Boolean(snap.b);

  if (typeof snap.ch === "boolean") {
    const wasCharging = Boolean(cart.isChargingBoost);
    const isRemoteNpc = !isHost
      && cart.slotIndex !== strictSlotIndexForConn(youConnId)
      && netSlots?.[cart.slotIndex]?.kind === "npc";
    cart.isChargingBoost = snap.ch;
    if (snap.ch && !cart.boostChargeStartedAtMs) {
      cart.boostChargeStartedAtMs = nowBoostMs;
    }
    if (snap.ch && !wasCharging && isRemoteNpc && GameState.getRoundState().phase === "running") {
      callbacks.onRemoteNpcChargeStart(cart);
    } else if (!snap.ch) {
      if (wasCharging && isRemoteNpc) {
        callbacks.stopChargeSfxForCart(cart);
      } else {
        cart.boostChargeStartedAtMs = 0;
      }
    }
  }
  if (typeof snap.bc === "boolean") {
    cart.nitroStreakCharged = snap.bc;
    cart.boostChargeMultiplier = snap.bc ? 1 : 0;
  }

  if (snap.h && !cart._prevRemoteHopping) {
    // Snapshot velocity already contains the hop. Present it without a second impulse.
    if (triggerHopRef) triggerHopRef(cart, performance.now(), { presentationOnly: true });
    cart.takeoffPy = Array.isArray(snap.p) ? snap.p[1] : 0;
  }
  cart._prevRemoteHopping = Boolean(snap.h);

  if (cart.hopAwaitingLand && !isHost && cart.slotIndex !== strictSlotIndexForConn(youConnId)) {
    const vy = Array.isArray(snap.lv) ? snap.lv[1] : 0;
    const py = Array.isArray(snap.p) ? snap.p[1] : 0;
    const airborneVy = CONFIG.cart?.hop?.airborneVy ?? 1.15;
    const landingMaxMs = CONFIG.cart?.hop?.landingMaxMs ?? 900;
    const timeSinceHop = nowBoostMs - (cart.lastHopAtMs || 0);

    if (vy > airborneVy) {
      cart.hopAirborne = true;
    }
    if (
      cart.hopAirborne
      && vy < 0
      && Number.isFinite(cart.takeoffPy)
      && py <= cart.takeoffPy + 0.1
    ) {
      const intensity = Math.min(1, Math.max(0.22, (-vy) / 10));
      callbacks.onHopLandRef?.(cart, intensity);
      cart.hopAwaitingLand = false;
      cart.hopAirborne = false;
      cart.takeoffPy = undefined;
    } else if (timeSinceHop > landingMaxMs) {
      cart.hopAwaitingLand = false;
      cart.hopAirborne = false;
      cart.takeoffPy = undefined;
    }
  }

  if (typeof snap.s === "boolean") {
    cart.hasSpilled = snap.s;
    // * Host-authoritative spill flag: if the cart has spilled, basket cargo must go.
    if (snap.s) {
      callbacks.hideCargoBay(cart);
      setThemedBasketVisible(cart, false);
    } else if (isGlbBasket(cart.cartBasketId)) {
      if (cart.cargoBay) cart.cargoBay.visible = false;
      setThemedBasketVisible(cart, typeof snap.c === "boolean" ? snap.c : true);
    } else if (cart.cargoBay) {
      // * Respect snap.c when provided so snap.c === false && snap.s === false stays hidden.
      cart.cargoBay.visible = typeof snap.c === "boolean" ? snap.c : true;
    }
    // * Respawn teardown: the host says the cart is alive again and the death VFX has
    // * run its course — run the same local respawn as the host (cleanupShatter +
    // * visual rebuild + transient reset). While the animation is still playing, an
    // * s:false snapshot is stale pre-death state (the falls[] tail replay applies
    // * immediately while transforms drain through the interp buffer); the shatter's own lifetime,
    // * not this network flag, decides when the VFX ends.
    if (!snap.s && cart._shatterState && !callbacks.isShatterAnimating(cart, performance.now())) {
      doRespawnRef?.(cart);
    }
  } else if (typeof snap.c === "boolean" && !cart.hasSpilled) {
    // Only update visibility if the cart has NOT spilled locally.
    // Once spilled, the local VFX manages visibility until respawn.
    if (isGlbBasket(cart.cartBasketId)) {
      if (cart.cargoBay) cart.cargoBay.visible = false;
      setThemedBasketVisible(cart, snap.c);
    } else if (cart.cargoBay) {
      cart.cargoBay.visible = snap.c;
    }
  }

  // * Life-scoped cargo weight (CARGO-WT-1) — host padding byte; drives bay/handling.
  if (typeof snap.lc === "number" && Number.isFinite(snap.lc)) {
    const full = Math.max(1, CONFIG.cargo?.fullScore ?? 8);
    cart.lifeCargoPoints = Math.max(0, Math.min(full, snap.lc | 0));
    cart.cargoFullness01 = cart.lifeCargoPoints / full;
  }
}

/**
 * Updates `_netTargetPos` / `_netTargetQuat` for remote carts from the authoritative state buffer.
 * The local player's cart is skipped — client-side prediction drives that body instead.
 *
 * @param {number} localSlotIndex Slot index of the local human player (-1 when unknown).
 */
export function updateRemoteCartNetTargets(localSlotIndex) {
  const allCarts = getAllCarts();
  if (!allCarts) return;
  const targetServerNowMs = getInterpTargetServerNowMs();
  pruneNetStateBufferForEpoch();
  const { before, after, beforeIndex } = findSnapshotPair(targetServerNowMs);

  if (before && after && before.carts && after.carts) {
    const denom = (after.serverNowMs - before.serverNowMs) || 1;
    const alpha = clamp((targetServerNowMs - before.serverNowMs) / denom, 0, 1);
    for (let slotIndex = 0; slotIndex < allCarts.length; slotIndex += 1) {
      if (slotIndex === localSlotIndex) continue;
      const cart = allCarts[slotIndex];
      if (!cart) continue;
      const b = getCartSnap(before.carts, slotIndex);
      const a = getCartSnap(after.carts, slotIndex);
      if (b && a) {
        writeInterpolatedRemoteTargets(cart, b, a, alpha);
      } else {
        const snap = b || a;
        if (snap) applyCartState(cart, snap, { interpolate: true });
      }
    }
    pruneConsumedSnapshots(beforeIndex);
    return;
  }

  if (before && before.carts) {
    const extrapMs = targetServerNowMs - before.serverNowMs;
    const extrapS = Math.min(extrapMs, CONFIG.net.extrapolationCapMs) / 1000;
    for (let slotIndex = 0; slotIndex < allCarts.length; slotIndex += 1) {
      if (slotIndex === localSlotIndex) continue;
      const b = getCartSnap(before.carts, slotIndex);
      if (!b) continue;
      const bp = b.p;
      const blv = b.lv;
      const cart = allCarts[slotIndex];
      if (!cart) continue;

      // * Shared extrapolation scratch — applyCartState drains it into the cart's net targets
      // * synchronously before the loop moves to the next remote cart.
      copyCartSnapIntoScratch(_cartSnapScratch, b);
      if (Array.isArray(bp) && bp.length === 3 && Array.isArray(blv) && blv.length === 3) {
        _cartSnapPosOut[0] = bp[0] + blv[0] * extrapS;
        _cartSnapPosOut[1] = bp[1] + blv[1] * extrapS;
        _cartSnapPosOut[2] = bp[2] + blv[2] * extrapS;
        _cartSnapScratch.p = _cartSnapPosOut;
      }
      applyCartState(cart, _cartSnapScratch, { interpolate: true });
    }
    pruneConsumedSnapshots(beforeIndex);
    return;
  }

  // * NET-MIG-3: empty buffer after promote must not paint remotes from lastCartsCache.
  if (hostMigrationAwaitingFirstSnap) return;

  const carts = (after && after.carts) || lastCartsCache;
  if (!carts) return;
  for (let slotIndex = 0; slotIndex < allCarts.length; slotIndex += 1) {
    if (slotIndex === localSlotIndex) continue;
    const snap = getCartSnap(carts, slotIndex);
    if (!snap) continue;
    const cart = allCarts[slotIndex];
    if (!cart) continue;
    applyCartState(cart, snap, { interpolate: true });
  }
}

/**
 * Rewinds remote physics to the same host tick as the local cart before replay.
 * Delayed render targets never drive these bodies. Between snapshots, the whole
 * prediction world advances together instead of repeating stale contacts.
 *
 * @param {number} localSlotIndex Slot index of the local human player (skipped).
 * @param {any} snapshot Replay origin. Does not change delayed render targets.
 */
export function syncRemoteCartBodiesForPrediction(localSlotIndex, snapshot) {
  // * NET-MIG-3: remotes stay collider-disabled until first post-epoch snap; do not
  // * re-arm them by snapping bodies to stale _netTarget* / lastCartsCache poses.
  if (hostMigrationAwaitingFirstSnap) return;
  const allCarts = getAllCarts();
  if (!allCarts) return;
  for (let slotIndex = 0; slotIndex < allCarts.length; slotIndex += 1) {
    if (slotIndex === localSlotIndex) continue;
    const cart = allCarts[slotIndex];
    if (!cart?.body) continue;
    const snap = getCartSnap(snapshot?.carts, slotIndex);
    if (!snap) continue;
    if (isFiniteVec3(snap.p)) cart.body.setTranslation({ x: snap.p[0], y: snap.p[1], z: snap.p[2] }, true);
    if (isFiniteQuat(snap.q)) cart.body.setRotation({ x: snap.q[0], y: snap.q[1], z: snap.q[2], w: snap.q[3] }, true);
    if (isFiniteVec3(snap.lv)) cart.body.setLinvel({ x: snap.lv[0], y: snap.lv[1], z: snap.lv[2] }, true);
    if (isFiniteVec3(snap.av)) cart.body.setAngvel({ x: snap.av[0], y: snap.av[1], z: snap.av[2] }, true);
    // A predicted impulse belongs to the discarded future, not this host pose.
    cart.pendingRam = null;
    cart.centerRecovery = null;
    cart.raveRecoverySteps = 0;
  }
}

// === RECONCILIATION ===
// * Client-side reconciliation now lives inline in gameLoop.js (rewind-and-replay against the
// * latest binary host snapshot). netcode exposes the snapshot buffer helpers it consumes.

/**
 * Hard-applies each host-authoritative cart snapshot to its Rapier body (no interpolation).
 * Used on host promotion to seed bodies from the last cached snapshot.
 *
 * @param {Array<any>|Record<string, any>} carts Per-slot transform snapshot.
 */
function applyCartsSnapshotToBodies(carts) {
  const allCarts = getAllCarts();
  if (!allCarts) return;
  for (let i = 0; i < allCarts.length; i++) {
    const cart = allCarts[i];
    const snap = getCartSnap(carts, i);
    if (!cart || !snap) continue;
    applyCartState(cart, snap, { interpolate: false });
  }
}

/**
 * Re-applies the last hello/host carts snapshot once bodies exist (NET-2 + NET-1 S1).
 * Hello may arrive before cart bootstrap; apply is a no-op until bodies exist.
 * Quickplay rematch: non-host also calls this after arena rotation so host_spawn
 * poses that landed mid-collider-rebuild are restored before GO.
 * Only spawn-tagged caches (see lastCartsCacheIsSpawn) — never a stale live snap.
 */
export function reapplyCachedCartsSnapshot() {
  if (lastCartsCache && lastCartsCacheIsSpawn) applyCartsSnapshotToBodies(lastCartsCache);
}

/**
 * Bound by the socket closure so module-level callers can re-signal play-ready.
 * @type {(() => void) | null}
 */
let _sendClientPlayReadyRef = null;

/**
 * WARM-IGPU-1 Lever A: re-signal `MSG.clientPlayReady` the moment a gate-blocking warm
 * finishes (arena rotation). Without this the client would only re-signal on the next
 * inbound message, and a quiet lobby would sit until the server's 12s
 * PLAY_READY_TIMEOUT_MS ceiling armed anyway — trading a countdown stall for a lobby one.
 * No-op before the socket exists and in solo/testdrive (see sendClientPlayReady).
 */
export function signalPlayReadyNow() {
  _sendClientPlayReadyRef?.();
}

/**
 * Appends a host-authoritative cart snapshot to the client-side interpolation buffer.
 * Drops oldest entries when the buffer exceeds `CONFIG.net.stateBufferMaxSize`.
 *
 * @param {number} serverNowMs HOST-domain timestamp (snapshot tHost / hostSpawn tHost —
 *   NET-CLK-1; the Party/Worker clock never feeds this buffer despite the legacy name).
 * @param {number} seq Monotonic sequence number from the host.
 * @param {Array<any>|Record<string, any>} carts Per-slot transform snapshot (array preferred).
 * @param {number} epoch Host epoch (increments on host migration).
 * @param {number} [decodeGen] Decode-ring generation (binary path only; JSON snaps omit it).
 */
function bufferAuthoritativeState(serverNowMs, seq, carts, epoch, decodeGen) {
  // * Host snapshots now travel over unordered/unreliable WebRTC while MSG.hostMigrated
  // * travels over the WebSocket — there is no cross-transport ordering guarantee. A
  // * stale pre-migration snapshot is instead rejected at the source in handleP2PMessage
  // * (fromConnId !== hostId), so it never reaches this append. The stored epoch backs
  // * pruneNetStateBufferForEpoch for locally-driven epoch bumps (disconnect/reconnect).
  if (!Number.isFinite(serverNowMs) || !Number.isFinite(seq)) {
    netFlowStats.ringRejectsNonFinite += 1;
    return false;
  }
  if (!carts || typeof carts !== "object") return false;

  const last = netStateBuffer[netStateBuffer.length - 1];
  if (last && seq <= last.seq) {
    if (seq === last.seq) netFlowStats.ringRejectsDupSeq += 1;
    else netFlowStats.ringRejectsOooSeq += 1;
    return false;
  }

  netStateBuffer.push({ serverNowMs, seq, carts, epoch, decodeGen });
  while (netStateBuffer.length > CONFIG.net.stateBufferMaxSize) netStateBuffer.shift();
  // * NET-MIG-3: first accepted post-migration snapshot ends freeze + re-enables remotes.
  clearHostMigrationFirstSnapWait();
  return true;
}

// --- Host / client send loops ---

/**
 * Replays one host collision FX event on non-host clients.
 *
 * @param {any} msg Collision payload (single or batched entry).
 * @param {any} callbacks Injected FX helpers from main.
 * @returns {void}
 */
/** @type {Map<string, number>} NET-PRES-1 collision FX pair dedupe (performance.now). */
const recentHostCollisionFxByPair = new Map();
const COLLISION_FX_DEDUPE_MS = 250;

/**
 * Collision FX pair key shared by host-tail replay and NH-HIT optimistic local rams.
 * @param {number} slotA
 * @param {number} slotB
 * @param {number | string} [rammerSlot]
 */
function collisionFxPairKey(slotA, slotB, rammerSlot = "") {
  return `${Math.min(slotA, slotB)}:${Math.max(slotA, slotB)}:${rammerSlot ?? ""}`;
}

/**
 * NH-HIT: mark a pair as already presented (optimistic local ram FX) so the host
 * collisions[] tail does not double-fire SFX/particles within the dedupe window.
 * @param {number} slotA
 * @param {number} slotB
 * @param {number} [rammerSlot]
 */
export function noteOptimisticCollisionFx(slotA, slotB, rammerSlot) {
  if (!Number.isFinite(slotA) || !Number.isFinite(slotB)) return;
  const nowFx = performance.now();
  const pairKey = collisionFxPairKey(slotA, slotB, Number.isFinite(rammerSlot) ? rammerSlot : slotA);
  recentHostCollisionFxByPair.set(pairKey, nowFx);
  if (recentHostCollisionFxByPair.size > 32) {
    for (const [k, t] of recentHostCollisionFxByPair) {
      if (nowFx - t > 1000) recentHostCollisionFxByPair.delete(k);
    }
  }
}

/**
 * Records an optimistic local spill presentation timestamp for a slot (SPILL-DOUBLE-VFX-1).
 * @param {number} slotIndex
 */
export function noteOptimisticSpill(slotIndex) {
  if (typeof slotIndex !== "number" || !Number.isInteger(slotIndex)) return;
  recentOptimisticSpillBySlot.set(slotIndex, performance.now());
  if (recentOptimisticSpillBySlot.size > 8) {
    const now = performance.now();
    for (const [k, t] of recentOptimisticSpillBySlot) {
      if (now - t > SPILL_OPTIMISTIC_DEDUPE_MS) recentOptimisticSpillBySlot.delete(k);
    }
  }
}

/**
 * Clears an optimistic spill marker on cart respawn / reset (SPILL-DOUBLE-VFX-1).
 * @param {number} slotIndex
 */
export function clearOptimisticSpillForSlot(slotIndex) {
  if (typeof slotIndex !== "number" || !Number.isInteger(slotIndex)) return;
  recentOptimisticSpillBySlot.delete(slotIndex);
}

/**
 * Returns current hostSeq for stamping event presentation IDs (SPILL-DOUBLE-VFX-1).
 * @returns {number}
 */
export function getHostSeq() {
  return hostSeq;
}

function replayHostCollisionFx(msg, callbacks) {
  if (!msg || typeof msg !== "object") return;
  const intensity = Number.isFinite(msg.intensity) ? msg.intensity : 0;
  const mp = msg.midpoint;
  const slotB = Number.isFinite(msg.slotB) ? msg.slotB : 0;
  if (!mp || !Number.isFinite(mp.x) || !Number.isFinite(mp.y) || !Number.isFinite(mp.z)) return;

  // * NET-PRES-1: collisions[] ride unordered DC and always replay even when seq rejects
  // * the pose buffer. Prefer eid (`c{seq}.{i}`); pair-key still covers NH-HIT optimistic
  // * local rams (no shared eid) and hosts that omit eid.
  const nowFx = performance.now();
  if (markPresentationEid(seenCollisionPresentationEids, msg.eid, nowFx)) return;
  const slotA = Number.isFinite(msg.slotA) ? msg.slotA : -1;
  const rammerSlot = Number.isFinite(msg.rammerSlot) ? msg.rammerSlot : undefined;
  const carts = getAllCarts();
  if (!msg.presentationOnly && rammerSlot >= 0 && rammerSlot === strictSlotIndexForConn(youConnId) && Number.isInteger(msg.slotB)
      && GameState.getRoundState().phase === "running") {
    const rammerCart = carts?.[rammerSlot];
    // On head-on clashes, msg.isBoosting is clashBoosted (either cart boosting)
    // for impact FX; keep local HUD credit tied to whether this guest was boosting.
    const rammerBoosting = msg.clash
      ? Boolean(
        msg.isBoosting && (
          rammerCart?.isRamBoosting
          || (Number(rammerCart?.ramBoostActiveUntilMs) || 0) > nowFx
          || (Number(rammerCart?._boostContactUntil) || 0) > nowFx
        ),
      )
      : Boolean(msg.isBoosting);
    noteHit(slotB, rammerBoosting, nowFx, intensity);
  }
  const pairKey = collisionFxPairKey(
    slotA,
    slotB,
    rammerSlot ?? "",
  );
  const prevFx = recentHostCollisionFxByPair.get(pairKey);
  if (prevFx != null && nowFx - prevFx < COLLISION_FX_DEDUPE_MS) return;
  recentHostCollisionFxByPair.set(pairKey, nowFx);
  if (recentHostCollisionFxByPair.size > 32) {
    for (const [k, t] of recentHostCollisionFxByPair) {
      if (nowFx - t > 1000) recentHostCollisionFxByPair.delete(k);
    }
  }

  if (slotB === -1) {
    callbacks.playFloorImpactRef(intensity);
    if (GameState.getRoundState().phase === "running") {
      callbacks.spawnTrashBurstRef(mp, intensity, "floor");
      const floorCart = Number.isFinite(msg.slotA) ? carts?.[msg.slotA] : null;
      if (floorCart) callbacks.onCartImpactSquashRef(null, floorCart, intensity, 0, 0, "floor");
    }
    return;
  }
  if (slotB === -2 || slotB === -3) {
    callbacks.playEdgeImpactRef(intensity);
    if (GameState.getRoundState().phase === "running") {
      callbacks.spawnTrashBurstRef(mp, intensity, "edge");
      const edgeCart = Number.isFinite(msg.slotA) ? carts?.[msg.slotA] : null;
      if (edgeCart) callbacks.onCartImpactSquashRef(null, edgeCart, intensity, 0, 0, "edge");
    }
    return;
  }

  const isBoosting = Boolean(msg.isBoosting);
  const crashOptions = { isBoosting };
  callbacks.playCollisionRef(intensity, crashOptions);
  if (GameState.getRoundState().phase === "running") {
    // * slotB is always the victim slot (simulation queues slotA=rammer, slotB=victim).
    const rammerCart = rammerSlot != null ? carts?.[rammerSlot] : null;
    const victimCart = carts?.[slotB] ?? null;
    const rp = rammerCart?.mesh?.position;
    const vp = victimCart?.mesh?.position;
    if (rp && vp) crashOptions.angle = Math.atan2(vp.z - rp.z, vp.x - rp.x);
    ramContactFeedback(rammerCart, victimCart, intensity, carts?.[strictSlotIndexForConn(youConnId)], nowFx, msg.clash === true);
    callbacks.spawnTrashBurstRef(mp, intensity, "cart", crashOptions);
    if (rammerCart || victimCart) callbacks.onCartImpactSquashRef(rammerCart, victimCart, intensity);
  }
  const localSlot = strictSlotIndexForConn(youConnId);
  if (rammerSlot != null && rammerSlot === localSlot) {
    callbacks.triggerLocalRamShakeRef(intensity, isBoosting);
  } else if (localSlot >= 0 && slotB === localSlot) {
    // * Hit-from direction for the directional vignette — attacker relative to local cart.
    let hitFromX = 0;
    let hitFromZ = 0;
    const rammerCart = rammerSlot != null ? carts?.[rammerSlot] : null;
    const victimCart = carts?.[slotB];
    if (rammerCart?.body && victimCart?.body) {
      const rp = rammerCart.body.translation();
      const vp = victimCart.body.translation();
      hitFromX = rp.x - vp.x;
      hitFromZ = rp.z - vp.z;
    }
    callbacks.triggerLocalHitTakenRef(intensity, isBoosting, hitFromX, hitFromZ, rammerSlot);
  }
}

/**
 * @param {any} msg Fall wire record
 * @param {any[] | null | undefined} [cartsSnap] Same-snapshot cart poses (optional).
 *   When present, the victim body is hard-snapped to host death pose BEFORE shatter so the
 *   pop is not at the non-host's predicted "where I was still driving" pose (run-7 combat).
 */
function processHostFallEvent(msg, cartsSnap) {
  if (isHost) return;
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
  const victim = typeof msg.slotId === "number" ? msg.slotId : msg.victimSlotIndex;
  if (!Number.isInteger(victim) || victim < 0 || victim >= 4) return;
  // * NET-PRES-1: falls ride unreliable unordered DC. Prefer stamped eid (`f{seq}.{i}`) so
  // * late/reordered copies of the same KO do not re-fan reactors. Legacy hosts without eid
  // * keep the 600ms per-victim window (victim cannot legitimately fall twice inside respawn).
  const now = performance.now();
  if (typeof msg.eid === "string" && msg.eid.length > 0) {
    if (markPresentationEid(seenFallPresentationEids, msg.eid, now)) return;
  } else {
    const victimKey = typeof msg.slotId === "number"
      ? msg.slotId
      : (typeof msg.victimSlotIndex === "number" ? msg.victimSlotIndex : null);
    if (victimKey != null) {
      const prev = recentHostFallByVictim.get(victimKey);
      if (prev != null && now - prev < 600) return;
      recentHostFallByVictim.set(victimKey, now);
      if (recentHostFallByVictim.size > 16) {
        for (const [k, t] of recentHostFallByVictim) {
          if (now - t > 2000) recentHostFallByVictim.delete(k);
        }
      }
    }
  }

  const toCssHex = (n) => typeof n === "number" ? '#' + n.toString(16).padStart(6, '0') : (n ?? null);

  // * Non-hosts don't run buildKOEvent — rebuild the KO Event from the wire fall record and run
  // * the SAME reactors the host runs in gameFlow (kill feed, announcer, local kill-confirm, local
  // * challenges). Victim classification is recomputed from this client's own slots/carts.
  const koEvent = rebuildKOEvent(msg, { getNetSlots: () => netSlots, getAllCarts });
  const localSlotIdx = strictSlotIndexForConn(youConnId);

  // * Client-side combo UI pulse for the local attacker (the host sets this inside buildKOEvent;
  // * non-hosts mirror it here from the wire combo tier). Kept out of the reactors — it's a
  // * client-only store poke, not part of the shared fan-out.
  if (koEvent.isKill && koEvent.attackerSlotIndex === localSlotIdx && msg.comboTier != null) {
    GameState.setLocalCombo(msg.comboTier, performance.now() + 5000);
  }

  // * challengeReactor now records the LOCAL player's own kills on non-hosts too (each device
  // * counts only kills where attacker === its local slot, so no double-counting with the host).
  callbacks.dispatchKOEvent(koEvent, {
    netSlots,
    localSlotIndex: localSlotIdx,
    hud: { addKillFeedEntry: callbacks.addKillFeedEntry, colorHexToCss: toCssHex },
    colorHexForSlot: callbacks.colorHexForSlot,
    onAnnouncerFall: callbacks.onAnnouncerFall,
    onLocalKillConfirm: callbacks.onLocalKillConfirm,
    onLocalDoomed: callbacks.onLocalDoomed,
    onArenaKoFlash: callbacks.onArenaKoFlash,
    recordChallenge: ChallengeTracker.record,
    getLevelId: () => getCurrentLevelId(),
    recordKillOnLevel: UnlockTracker.recordKillOnLevel,
  });

  // * Replay the shatter + explosion VFX on non-host clients so everyone sees the same death pop.
  // * The host triggers it locally in gameFlow.js; kept out of the reactors (client-only VFX).
  const slotIdx = typeof msg.slotId === "number" ? msg.slotId : null;
  if (slotIdx != null) {
    const carts = getAllCarts();
    const victimCart = carts?.[slotIdx];
    // * Snap victim to the host pose that rode this same snapshot before detaching mesh
    // * parts — otherwise local prediction keeps driving past the true death point and the
    // * shatter plays "on the arena where I still was" (Intel Match A combat retest).
    const deathSnap = cartsSnap?.[slotIdx];
    if (victimCart?.body && deathSnap && Array.isArray(deathSnap.p) && deathSnap.p.length === 3) {
      applySnapshotToCartBody(victimCart, deathSnap);
    }
    if (victimCart?.mesh) {
      const scene = callbacks.getSceneRef?.();
      if (scene) {
        const shatterFn = triggerCartShatterRef || callbacks.triggerCartShatterRef;
        const targetColorHex = callbacks.colorHexForSlot(netSlots[slotIdx]);
        let numericHex = 0xffffff;
        if (typeof targetColorHex === "number" && !Number.isNaN(targetColorHex)) {
          numericHex = targetColorHex & 0xffffff;
        } else if (typeof targetColorHex === "string") {
          const parsed = parseInt(targetColorHex.replace(/^#/, ""), 16);
          if (!Number.isNaN(parsed)) numericHex = parsed & 0xffffff;
        }
        shatterFn?.(victimCart, scene, numericHex);
      }
    }
  }

  // * The death sting lives in the host-only scheduleRespawn path (main.js), gated to the
  // * host's own cart — so a non-host's own death was silent (run-4 playtest). Mirror the
  // * same own-cart-only rule here off the wire fall record. Run-5: also mirror the charge
  // * teardown — dying with nitro held never fires onBoostRelease, so the chargeUp loop
  // * kept repeating until the round-boundary sweep.
  if (slotIdx != null && slotIdx === localSlotIdx) {
    callbacks.stopChargeSfxForCart(getAllCarts()?.[slotIdx] ?? null);
    playCartDeath();
  }
}

/** Last hostSendTick wall time — the frame rate-limit guard reads this. */
let lastHostSendTickMs = 0;

/**
 * SNAP-SPARSE-1: host snapshots are positional — `carts[i]` maps to slot i, and a
 * vacant slot (a hole) is encoded as a zeroed cart at the origin on every remote
 * (binary.js reads `carts[i] || {}` and `numCarts` counts the sparse length).
 * Track consecutive vacant ticks per (phase, slot) and warn once per phase so a
 * hole is observable in logs / F8 without spamming at 40 Hz. The protocol-level
 * fix (a present-bitmask) is deliberately out of scope — this guard exists to
 * catch a hole when it happens, not to mask it.
 */
const sparseCartHoleConsecutiveTicks = new Map(); // `${phase}:${slot}` -> consecutive vacant ticks
const sparseCartHoleWarned = new Set(); // `${phase}:${slot}` warned once this phase

function stopHostSendLoop() {
  hostSendLoopArmed = false;
  lastHostSendTickMs = 0;
  clearHostCollisionBatch();
  pendingHostFallEvents = [];
  pendingHostP2PEventsByConnId.clear();
}

function stopKeepaliveLoop() {
  if (keepaliveTimer) clearInterval(keepaliveTimer);
  keepaliveTimer = null;
}

function clearHostPresentRetry() {
  if (hostPresentRetryTimer == null) return;
  clearTimeout(hostPresentRetryTimer);
  hostPresentRetryTimer = null;
}

function clearHostAwayRetry() {
  if (hostAwayRetryTimer == null) return;
  clearTimeout(hostAwayRetryTimer);
  hostAwayRetryTimer = null;
}

/**
 * Closes the PartyKit socket and clears authoritative networking state.
 * Safe to call when returning to the menu in-tab or before a new room join.
 */
export function disconnectPartySession() {
  authoritativeRoomLevelId = null;
  _suppressRetry = true;
  stopHostSendLoop();
  stopKeepaliveLoop();
  clearHostPresentRetry();
  clearHostAwayRetry();
  clearHostCollisionBatch();
  // * Re-enable remote bodies if quitting mid-migration ghost guard before clearing youConnId.
  clearHostMigrationFirstSnapWait();
  hostMigrationFreezeUntilMs = 0;
  // * Tear down WebRTC peers/DataChannels so menu return does not leak old
  // * onmessage/ICE handlers or keep background peer objects alive.
  P2P.closeAllConnections();
  peerReconnectNotBeforeMs.clear();
  peerReconnectAttemptCountByConnId.clear();

  if (partySocket) {
    try { partySocket.close(); } catch {}
    partySocket = null;
  }

  P2P = webRTC;
  connectedRoom = null;
  youConnId = null;
  hostId = null;
  isHost = false;
  // * Only the connect/reconnect paths ever assign this, so a session torn down while
  // * reconnecting left getConnectionState() reporting "reconnecting" at the main menu
  // * with no socket open — the conn pill and the lobby link line both read it (cap-220/221).
  connectionState = "ok";
  localHostScore = 50;
  weakHostWarnedThisHostship = false;
  hostSeq = 0;
  inputSeq = 0;
  hostEpoch += 1;
  // * NET-RING-1: epoch-scoped ring counters restart on a full session reset.
  resetNetRingCounters();
  resetClockState(partyClock);
  resetClockState(hostClock);
  recentHostFallByVictim.clear();
  recentHostCollisionFxByPair.clear();
  seenFallPresentationEids.clear();
  seenCollisionPresentationEids.clear();
  seenSpillPresentationEids.clear();
  recentOptimisticSpillBySlot.clear();
  skipNextPhysicsStep = false;

  netSlots = [];
  netJoinOrder = [];
  lastSlotsFingerprint = "";
  lastSlotsServerMs = 0;
  netStateBuffer = [];
  lastCartsCache = null;
  lastCartsCacheIsSpawn = false;
  lastAttributionCache = null;
  remoteInputsByConnId = new Map();
  remoteInputQueuesByConnId = new Map();
  remoteNitroLatchedByConnId = new Map();
  hostLastProcessedInputSeq = new Map();
  hostInputTimingByConnId.clear();
  resetReconciliationHistory();
}

/**
 * Clears host/client send loops and authoritative snapshot state before a new socket session.
 * Called when replacing an existing PartyKit connection in {@link initNetcode} or on WS auto-reconnect hello.
 */
function resetNetcodeReconnectState() {
  stopHostSendLoop();
  clearHostPresentRetry();
  clearHostAwayRetry();
  clearHostCollisionBatch();
  clearHostMigrationFirstSnapWait();
  hostMigrationFreezeUntilMs = 0;
  peerReconnectNotBeforeMs.clear();
  peerReconnectAttemptCountByConnId.clear();
  netStateBuffer = [];
  hostEpoch += 1;
  resetClockState(hostClock);
  // * NET-RING-1: reconnect starts a fresh epoch — ring counters restart too.
  resetNetRingCounters();
  lastCartsCache = null;
  lastCartsCacheIsSpawn = false;
  lastSlotsServerMs = 0;
  lastSlotsFingerprint = "";
  lastAttributionCache = null;
  recentHostFallByVictim.clear();
  recentHostCollisionFxByPair.clear();
  seenFallPresentationEids.clear();
  seenCollisionPresentationEids.clear();
  seenSpillPresentationEids.clear();
  recentOptimisticSpillBySlot.clear();
  remoteInputsByConnId.clear();
  remoteInputQueuesByConnId.clear();
  remoteNitroLatchedByConnId.clear();
  hostLastProcessedInputSeq.clear();
  hostInputTimingByConnId.clear();
  resetReconciliationHistory();
}

/**
 * Assembles host-authoritative cart state into the 40Hz wire snapshot format.
 *
 * @param {any} c Cart entity.
 * @returns {any|null}
 */
export function serializeCartToWire(c) {
  if (!c?.body) return null;
  const round3 = (v) => Math.round(v * 1000) / 1000;
  const t = c.body.translation();
  const r = c.body.rotation();
  const lv = c.body.linvel();
  const av = c.body.angvel();
  // * Host never latches isRamBoosting/isBoosting — those flags are only set on non-hosts
  // * when applying snap.b. Authoritative nitro window is ramBoostActiveUntilMs (charge
  // * release + instant NPC boost). Without it, b is always false on the wire → non-hosts
  // * never get remote trails / onRemoteBoostStart (NH-BOOST / MP-FX-1).
  const nowMs = performance.now();
  const isBoosting = Boolean(
    c.isRamBoosting
    || c._isBoosting
    || c.isBoosting
    || (Number(c.ramBoostActiveUntilMs) > 0 && nowMs <= c.ramBoostActiveUntilMs),
  );
  // * Hop has no persistent flag — derive from trigger-time freshness (triggerHop stamps
  // * lastHopAtMs) so snapshots can't miss the rising edge; same window trick as snap.b.
  const isHopping = nowMs - (c.lastHopAtMs || 0) < 150;

  return {
    p: [round3(t.x), round3(t.y), round3(t.z)],
    q: [round3(r.x), round3(r.y), round3(r.z), round3(r.w)],
    lv: [round3(lv.x), round3(lv.y), round3(lv.z)],
    av: [round3(av.x), round3(av.y), round3(av.z)],
    b: isBoosting,
    h: isHopping,
    ch: Boolean(c.isChargingBoost),
    // * Carries the release mode while `b` is true; charge state is false by then.
    bc: Boolean(c.nitroStreakCharged),
    c: isGlbBasket(c.cartBasketId)
      ? Boolean(c.mesh?.userData?.themedBasketState?.wrapper?.visible ?? !c.hasSpilled)
      : (c.cargoBay ? Boolean(c.cargoBay.visible) : true),
    s: Boolean(c.hasSpilled),
    lc: Math.max(0, Math.min(255, Number(c.lifeCargoPoints) || 0)) | 0,
  };
}

/**
 * One 40Hz host snapshot: serialize carts, drain collision/fall batches, encode,
 * broadcast. `force` skips the running-phase gate and the 25 ms rate floor so a
 * queued fall ships in the same call (see queueHostFallEvent). Everything else
 * is identical to a scheduled tick.
 * @param {{ force?: boolean }} [opts]
 */
function hostSendTick(opts = {}) {
  const allCarts = getAllCarts();
  if (!partySocket || !isHost || !allCarts) return;
  if (!opts.force && GameState.getRoundState().phase !== "running") {
    // * Falls queued outside a running round with no flush (e.g. mid-podium after
    // * the forced round-end tick already ran) must not sit here — they would
    // * replay as phantom KOs on every non-host at the start of the NEXT round
    // * (kill feed, shatter, duplicate challenge/unlock credit).
    if (pendingHostFallEvents.length > 0) pendingHostFallEvents = [];
    // * 2e: don't let lobby/countdown silence count as one giant host_send_gap when
    // * the first running tick fires — reset the inter-send anchor.
    lastHostSendTickMs = 0;
    return;
  }

  // * Rate limit at hostSendHz (40 → 25ms). Frame path (rAF or hidden MessageChannel pump)
  // * can fire every ~8–16ms; without a full-period floor we overshoot the wire rate.
  // * Also absorbs post-hitch burst recovery (was half-period for setInterval coalesce).
  // * force:true KO flush bypasses.
  const sendNowMs = performance.now();
  const minGapMs = 1000 / CONFIG.net.hostSendHz;
  if (!opts.force && lastHostSendTickMs > 0 && sendNowMs - lastHostSendTickMs < minGapMs) return;
  // * 2e: record inter-send gap BEFORE stamping lastHostSendTickMs (uses prior stamp).
  noteHostSendTick(sendNowMs);
  lastHostSendTickMs = sendNowMs;

  hostSeq += 1;
  const carts = [];

  const sendPhase = GameState.getRoundState().phase;
  for (let i = 0; i < allCarts.length; i++) {
    const c = allCarts[i];
    if (c) {
      sparseCartHoleConsecutiveTicks.delete(`${sendPhase}:${i}`);
      const serialized = serializeCartToWire(c);
      if (serialized) {
        const slot = netSlots[i];
        const connId = slot?.connId;
        serialized.ackSeq = connId ? (hostLastProcessedInputSeq.get(connId) || 0) : 0;
        carts[i] = serialized;
      }
    } else {
      // * SNAP-SPARSE-1: a hole in the carts array reaches the binary encoder as a
      // * zeroed cart at the origin. Warn once per (phase, slot) and keep a
      // * consecutive-tick count so the future bitmask card gets duration evidence.
      const holeKey = `${sendPhase}:${i}`;
      const ticks = (sparseCartHoleConsecutiveTicks.get(holeKey) || 0) + 1;
      sparseCartHoleConsecutiveTicks.set(holeKey, ticks);
      if (!sparseCartHoleWarned.has(holeKey)) {
        sparseCartHoleWarned.add(holeKey);
        console.warn(
          `[netcode] SNAP-SPARSE-1: slot ${i} vacant during "${sendPhase}" — remotes see a phantom cart at the origin (${ticks} consecutive tick${ticks === 1 ? "" : "s"})`,
        );
        recordDiagEvent("net", "sparse_cart_hole", {
          slotIndex: i,
          phase: sendPhase,
          consecutiveTicks: ticks,
          totalCarts: allCarts.length,
        });
      }
    }
  }

  lastCartsCache = carts;
  lastCartsCacheIsSpawn = false;
  const collisions = drainHostCollisionBatch();
  const falls = drainHostFallBatch();
  // * NET-PRES-1: stamp (seq, i) eids so non-hosts can dedupe late/reordered tails.
  stampTailEventIds(hostSeq, falls, collisions);
  // * tHost drives hostClock only (NET-CLK-1) — never the Party offset EWMA.
  // * (No levelId here: the binary snapshot encoder never carried it — level truth
  // * travels via host_round / hello / round, the quickplay-rotation design.)
  const tHost = getMonotonicNow();
  const payload = {
    type: MSG.hostTransform,
    seq: hostSeq,
    // * Host monotonic clock stamp; non-host clients use it to drive snapshot
    // * interpolation and estimate the host<->client clock offset (NET-CLK-1).
    tHost,
    carts,
  };
  if (collisions.length > 0) {
    payload.collisions = collisions;
  }
  if (falls.length > 0) {
    payload.falls = falls;
  }
  // * Active Living Store directive rides every snapshot — self-heal for a lost
  // * one-shot MSG.directive and the catch-up path for mid-window joiners.
  const zone = callbacks.getZoneWireState();
  if (zone) payload.zone = zone;
  const dir = callbacks.getDirectiveWireState();
  if (dir) {
    payload.dir = dir;
  }
  // * Open kill credit + combos for host migration (NET-MIG-1) — ages vs tHost.
  const attr = buildAttributionWire(tHost);
  if (attr) {
    payload.attr = attr;
  }
  const binaryPayload = encodeHostStateSnapshot(payload);
  P2P.sendToAll(binaryPayload);
}

/**
 * Arm host snapshot broadcast. Actual ticks come from {@link tickHostSendFromFrame}
 * on each sim frame (HOST-SNAP-PUMP-1) — not setInterval (Chrome hides → ~1 Hz).
 */
export function startHostSendLoop() {
  stopHostSendLoop();
  if (!partySocket || !isHost || !getAllCarts()) return;
  hostSendLoopArmed = true;
}

/**
 * HOST-SNAP-PUMP-1: one opportunity to broadcast host state from the game loop.
 * No-op when disarmed (solo / non-host). Safe under both rAF and the hidden-host pump.
 */
export function tickHostSendFromFrame() {
  if (!hostSendLoopArmed) return;
  hostSendTick();
}

/** Diag probe: false means sampleLocalInputForTick is a no-op (the 07-17 spawn freeze). */
export function isInputAxisWired() {
  return Boolean(getAxisRef);
}

export function sampleLocalInputForTick() {
  if (!partySocket || isHost || !getAxisRef) return null;
  if (netTestOn) __dbgInputCounters.sampleCalls += 1;

  const axis = getAxisRef();
  const forward = Number.isFinite(axis.forward) ? axis.forward : 0;
  const turn = Number.isFinite(axis.turn) ? axis.turn : 0;
  // * Prefer getAxis().boostHeld (keyboard + touch + gamepad). Fall back to isNitroHeldRef
  // * only if axis lacks boostHeld (legacy test stubs).
  const nitroHeld = typeof axis.boostHeld === "boolean"
    ? axis.boostHeld
    : (isNitroHeldRef ? isNitroHeldRef() : false);
  const hopRequested = consumeHopRequest();

  inputSeq += 1;

  const inputFrame = {
    throttle: forward,
    steer: turn,
    nitro: nitroHeld,
    hop: hopRequested,
  };

  const nowMs = performance.now();
  pendingInputs.push({
    seq: inputSeq,
    input: inputFrame,
    tClient: nowMs,
  });
  capPendingInputHistory();

  if (hostId) {
    if (netTestOn) __dbgInputCounters.sends += 1;
    P2P.sendToPeer(hostId, {
      type: MSG.clientInput,
      seq: inputSeq,
      tClient: nowMs,
      input: inputFrame,
    });
  }

  return inputFrame;
}

function startKeepaliveLoop() {
  stopKeepaliveLoop();
  if (!partySocket) return;

  keepaliveTimer = setInterval(() => {
    if (partySocket) {
      partySocket.send(JSON.stringify({ type: MSG.keepalive, tClient: getMonotonicNow() }));
    }
    // * Mid-match WebRTC recovery: slots only re-offer on join/migration; ICE/DC
    // * death otherwise leaves humans frozen despite a live PartyKit socket.
    maintainHostPeerConnections();
  }, CONFIG.net.keepaliveIntervalMs);
}

/**
 * Switches between host and client networking roles.
 * Starts/stops the host send loop, clears buffers on host promotion, and applies cached
 * snapshots. Non-host input is sampled inline by the physics loop (sampleLocalInputForTick),
 * so there is no separate client send loop to manage here.
 *
 * @param {boolean} nextIsHost True when this client becomes (or remains) the room host.
 */
export function setAuthorityMode(nextIsHost) {
  const wasHost = isHost;
  const becomingHost = nextIsHost && !isHost;
  isHost = Boolean(nextIsHost);
  if (wasHost !== isHost) {
    for (const cart of getAllCarts() || []) {
      if (!cart) continue;
      if (!isHost) cart.fanLaunchHit = null;
      cart.pendingRam = null;
      cart.centerRecovery = null;
      cart.raveRecoverySteps = 0;
    }
  }
  if (!isHost) {
    // * Fresh hostship episode can re-warn if we become host again later.
    weakHostWarnedThisHostship = false;
  }

  if (becomingHost) {
    consumeHopRequest();
    netStateBuffer = [];
    hostSeq = 0;
    inputSeq = 0;
    remoteInputsByConnId.clear();
    remoteInputQueuesByConnId.clear();
    remoteNitroLatchedByConnId.clear();
    hostLastProcessedInputSeq.clear();
    hostInputTimingByConnId.clear();
    resetReconciliationHistory();

    if (lastCartsCache) applyCartsSnapshotToBodies(lastCartsCache);
    resetSimTimingRef?.current?.();
    skipNextPhysicsStep = true;

    for (const cart of getAllCarts() || []) {
      if (!cart) continue;
      cart.body?.wakeUp?.();
      // * CAM-1: non-host display pose must not survive host promote — main.js used to
      // * keep following a frozen `_displayPos` while the body drove on (cart moves,
      // * camera stuck). frameVisuals only refreshes display for non-host local.
      cart._displayReady = false;
    }
    startHostSendLoop();
    maybeWarnWeakHost();
    return;
  }

  if (isHost) {
    if (!hostSendLoopArmed) startHostSendLoop();
    // * Remain-host path (hello re-entry): toast at most once per hostship.
    maybeWarnWeakHost();
  } else {
    stopHostSendLoop();
  }
}

/**
 * HOST-CAP-1: one toast when local is host and join-time score is clearly weak.
 * Pure gate in hostCapability.js; presentation-only (never throws into net path).
 */
function maybeWarnWeakHost() {
  if (!shouldShowWeakHostWarning({
    isHost,
    hostScore: localHostScore,
    alreadyWarned: weakHostWarnedThisHostship,
  })) {
    return;
  }
  weakHostWarnedThisHostship = true;
  try {
    const toast = typeof window !== "undefined" ? window.CartRave?.showToast : null;
    if (typeof toast === "function") {
      toast("You're hosting — a stronger machine makes multiplayer smoother.", 4500);
    }
  } catch {
    // * Presentation-only.
  }
}

export function strictSlotIndexForConn(connId) {
  if (!connId) return -1;
  return netSlots.findIndex((s) => s && s.connId === connId);
}

/**
 * Host-only: opens a WebRTC offer to every other human peer we aren't yet connected to.
 *
 * The P2P design makes the host the offerer ("Host creates a DataChannel per non-host peer" —
 * docs/ROADMAP.md); `initiateP2PConnection` is host-gated and the non-host answers via
 * `handleSignalingMessage`. Previously the only callers were on the non-host side, where the
 * host guard made them no-ops, so no offer was ever created and the DataChannel never opened.
 *
 * The server rebroadcasts MSG.slots on every join and on host departure, so calling this from
 * the slots handler establishes connections to new peers and, after migration, from the new
 * host to all surviving peers. `initiateP2PConnection` is idempotent (skips existing peers),
 * so repeated calls are safe. Non-hosts return early.
 *
 * Offers wait on {@link P2P.waitForIceServers} so TURN credentials can land first.
 */
function ensureHostPeerConnections() {
  if (!isHost || !youConnId) return;
  for (const slot of netSlots) {
    if (slot && slot.kind === "human" && slot.connId && slot.connId !== youConnId) {
      P2P.initiateP2PConnection(slot.connId).catch((e) => {
        console.warn("[netcode] P2P offer failed (will retry via maintain loop)", e);
      });
    }
  }
}

/**
 * Host-only: re-offer WebRTC to human peers whose DataChannel/ICE is dead or missing.
 *
 * Unlike {@link ensureHostPeerConnections}, this tears down half-dead peers first so
 * `initiateP2PConnection` is not stuck behind a zombie PC entry. Rate-limited per peer.
 * Skips ICE "disconnected" (grace recovery) and short-lived negotiations.
 */
function maintainHostPeerConnections() {
  if (!isHost || !youConnId) return;

  const now = getMonotonicNow();
  const cooldownMs = CONFIG.net.p2pReconnectCooldownMs ?? 3000;
  const connectingTimeoutMs = CONFIG.net.p2pConnectingTimeoutMs ?? 10000;

  for (const slot of netSlots) {
    if (!slot || slot.kind !== "human" || !slot.connId || slot.connId === youConnId) continue;
    const connId = slot.connId;
    const health = P2P.getPeerHealth(connId);

    if (health.ok) {
      peerReconnectNotBeforeMs.delete(connId);
      peerReconnectAttemptCountByConnId.delete(connId);
      continue;
    }
    // * Let ICE self-heal during the disconnect grace window.
    if (health.reason === "disconnected") continue;
    // * Fresh offers still negotiating — do not thrash.
    if (health.reason === "negotiating" && health.ageMs < connectingTimeoutMs) continue;

    const notBefore = peerReconnectNotBeforeMs.get(connId) ?? 0;
    if (now < notBefore) continue;

    peerReconnectNotBeforeMs.set(connId, now + cooldownMs);
    const attempt = (peerReconnectAttemptCountByConnId.get(connId) ?? 0) + 1;
    peerReconnectAttemptCountByConnId.set(connId, attempt);
    if (health.reason !== "missing") {
      P2P.forceClosePeer(connId);
    }
    devLog(`[netcode] WebRTC recovery reconnect to peer ${connId} (${health.reason})`);
    // * NET-P2P-DIAG-1: recovery must be visible in ?diag captures — a host
    // * thrashing re-offers against one wedged peer previously left an F8 bundle
    // * with no net trace. Event rate is bounded by the per-peer cooldown above.
    recordDiagEvent("net", "p2p_reconnect_attempt", {
      connId,
      reason: health.reason,
      ageMs: health.ageMs,
      attempt,
    });
    P2P.initiateP2PConnection(connId).catch((e) => {
      console.warn("[netcode] P2P recovery offer failed (cooldown retry pending)", e);
      recordDiagEvent("net", "p2p_reconnect_offer_failed", {
        connId,
        reason: health.reason,
        ageMs: health.ageMs,
        attempt,
        err: String(e && e.message ? e.message : e).slice(0, 300),
      });
    });
  }
}

/**
 * Request Cloudflare TURN credentials, then open host peer connections once ICE is ready.
 * Safe to call multiple times; each call starts a fresh wait window.
 */
function requestTurnCredentialsAndOpenPeers() {
  if (P2P !== webRTC) {
    const session = partySocket;
    queueMicrotask(() => { if (session === partySocket) ensureHostPeerConnections(); });
    return;
  }
  const timeoutMs = CONFIG.net.turnCredentialsTimeoutMs ?? 2500;
  P2P.beginIceServersWait(timeoutMs);
  if (partySocket && partySocket.readyState === WebSocket.OPEN) {
    try {
      partySocket.send(JSON.stringify({ type: MSG.requestTurnCredentials }));
    } catch (e) {
      console.warn("[netcode] requestTurnCredentials failed", e);
    }
  }
  // * Host opens offers after wait; non-host only answers inbound offers (also wait-gated).
  void P2P.waitForIceServers().then(() => {
    if (isHost) ensureHostPeerConnections();
  });
}

function isPlausibleTHost(tHost) {
  if (
    typeof tHost !== "number"
    || !Number.isFinite(tHost)
    || tHost < MIN_PLAUSIBLE_THOST_MS
    || tHost > MAX_PLAUSIBLE_THOST_MS
  ) {
    return false;
  }
  if (hostClock.samples > 0) {
    const expectedTHost = getMonotonicNow() - hostClock.offsetMs;
    return Math.abs(tHost - expectedTHost) <= MAX_THOST_SKEW_MS;
  }
  return true;
}

function applyHostMigration(msg) {
  // * Capture before reassignment — bare host_migrated (no reason) on a real A→B
  // * handoff is still a disconnect: FIX-MIG-PT-1 FAIL when a warm DO was still on
  // * pre-reason code, migration worked, toast gate skipped.
  const previousHostId = hostId;
  hostId = typeof msg.hostId === "string" ? msg.hostId : null;
  const nextIsHost = Boolean(hostId && youConnId && hostId === youConnId);
  clearHostPresentRetry();
  clearHostAwayRetry();
  // * DEMOTE-COUNTDOWN-1: the demoted old host must not keep an armed countdown
  // * timer — a stale tick would locally flip it to running ~a clock-skew early.
  // * roundLifecycle clears its timer through this callback.
  if (previousHostId && previousHostId === youConnId && !nextIsHost) {
    callbacks.onHostDemoted?.();
  }

  P2P.closeAllConnections();
  peerReconnectNotBeforeMs.clear();
  peerReconnectAttemptCountByConnId.clear();
  if (youConnId) {
    P2P.initP2P({
      localId: youConnId,
      host: nextIsHost,
      hostId,
      sendSignal: (m) => {
        if (partySocket && partySocket.readyState === WebSocket.OPEN) {
          partySocket.send(JSON.stringify(m));
        }
      },
      onInput: handleRemoteClientInput,
      onState: handleP2PMessage,
      onPeerOpen: flushPendingHostP2PEvents,
    });
    // * New host starts hostSeq at 0 — every client must clear the reconcile gate
    // * and pending prediction inputs or seq > lastReconciledSnapSeq never fires.
    requestTurnCredentialsAndOpenPeers();
  }

  // * Restore open kill credit / combos from the last host snapshot tail (NET-MIG-1).
  // * Poses alone leave lastHitBy empty → post-promote falls mis-credit as self.
  if (nextIsHost && lastAttributionCache) {
    applyAttributionSnapshot(lastAttributionCache);
  }
  lastAttributionCache = null;
  clearHostCollisionBatch();
  pendingHostFallEvents = [];
  pendingHostP2PEventsByConnId.clear();
  remoteInputsByConnId.clear();
  remoteInputQueuesByConnId.clear();
  remoteNitroLatchedByConnId.clear();
  hostLastProcessedInputSeq.clear();
  hostInputTimingByConnId.clear();
  pendingInputs = [];
  inputSeq = 0;
  resetClientPredictionState();
  setAuthorityMode(nextIsHost);
  // * Living Store modifiers end with the old host on every peer.
  // * New host re-derives schedule slots from round-elapsed; clients must not keep
  // * Rush Hour / Flash Sale overrides against base-rules host physics.
  callbacks.clearDirectiveOnHostMigration();
  // * NET-MIG-3: freeze non-host prediction until first post-epoch snap (or freezeMaxMs).
  // * Past the freeze cap, keep awaitingFirstSnap so lastCartsCache / remote colliders
  // * cannot ghost-bounce until the new host's DC actually delivers a snap.
  if (!nextIsHost) {
    const maxMs = CONFIG.net.hostMigrationFreezeMaxMs
      ?? Math.max(CONFIG.net.hostMigrationFreezeMs ?? 300, 2000);
    hostMigrationFreezeUntilMs = getMonotonicNow() + maxMs;
    hostMigrationAwaitingFirstSnap = true;
    setRemoteBodiesEnabledForMigration(false);
  } else {
    hostMigrationFreezeUntilMs = 0;
    hostMigrationAwaitingFirstSnap = false;
    setRemoteBodiesEnabledForMigration(true);
  }
  hostEpoch += 1;
  resetClockState(hostClock);
  // * NET-RING-1: host migration bumps the epoch — ring counters restart too.
  resetNetRingCounters();
  netStateBuffer = [];
  recentHostFallByVictim.clear();
  recentHostCollisionFxByPair.clear();
  // * New host resets hostSeq — clear eid sets so f1.0 / s1.0 from the new host is not a false dup.
  seenFallPresentationEids.clear();
  seenCollisionPresentationEids.clear();
  seenSpillPresentationEids.clear();
  recentOptimisticSpillBySlot.clear();
  // * Host migration is no longer silent — every client gets the PA callout
  // * and the HUD host glyph moves to the new host's chip on the next frame.
  const newHostSlot = Array.isArray(netSlots)
    ? netSlots.find((s) => s && s.connId === hostId)
    : null;
  if (newHostSlot?.name) {
    callbacks.announce("new_host", { name: newHostSlot.name });
  }
  // * Reasoned migrations explain why the host glyph moved (AFK/return/quality) or
  // * that the prior host left (FIX-MIG disconnect: close/reap/ghost/snapshot).
  // * Bare first-host / null-host stay toast-silent. Bare A→B handoff is treated as
  // * host_disconnect so a warm DO still on pre-reason code cannot hide a real leave.
  // * Weak-host toast (HOST-CAP-1) stays separate: join-time score, once per hostship.
  const bareDisconnectHandoff =
    (msg?.reason == null || msg?.reason === "")
    && typeof previousHostId === "string"
    && previousHostId.length > 0
    && typeof hostId === "string"
    && hostId.length > 0
    && previousHostId !== hostId;
  const migrateReason =
    msg?.reason === "host_quality"
    || msg?.reason === "host_afk"
    || msg?.reason === "host_return"
    || msg?.reason === "host_disconnect"
      ? msg.reason
      : bareDisconnectHandoff
        ? "host_disconnect"
        : null;
  if (
    migrateReason === "host_quality"
    || migrateReason === "host_afk"
    || migrateReason === "host_return"
    || migrateReason === "host_disconnect"
  ) {
    try {
      const toast = typeof window !== "undefined" ? window.CartRave?.showToast : null;
      if (typeof toast === "function") {
        if (migrateReason === "host_afk" && nextIsHost) {
          toast("You're hosting — previous host stepped away.", 4500);
        } else if (migrateReason === "host_afk" && newHostSlot?.name) {
          toast(`Host stepped away — ${newHostSlot.name} is hosting.`, 4500);
        } else if (migrateReason === "host_afk") {
          toast("Host stepped away — a new player is hosting.", 4500);
        } else if (migrateReason === "host_disconnect" && nextIsHost) {
          toast("You're hosting — previous host left.", 4500);
        } else if (migrateReason === "host_disconnect" && newHostSlot?.name) {
          toast(`Host left — ${newHostSlot.name} is hosting.`, 4500);
        } else if (migrateReason === "host_disconnect") {
          toast("Host left — a new player is hosting.", 4500);
        } else if (nextIsHost) {
          toast("You're hosting — stronger machine for smoother multiplayer.", 4500);
        } else if (newHostSlot?.name) {
          toast(`Host moved to ${newHostSlot.name} for smoother multiplayer.`, 4500);
        } else {
          toast("Host reassigned for smoother multiplayer.", 4500);
        }
      }
    } catch {
      // * Presentation-only.
    }
  }
  if (nextIsHost) {
    const hostMigratedHandler = callbacks.getOnHostMigratedHandler?.();
    if (hostMigratedHandler) hostMigratedHandler();
  }
}

/**
 * Sends multiplayer color pick with the player's cosmetic neon hex.
 * @param {string} color Preset palette id for slot assignment.
 */
export function sendColorPick(color) {
  if (!partySocket || partySocket.readyState !== WebSocket.OPEN) return;
  const { hex: lookHex, pattern: patternId, sunglassesStyle, basketId, uniform } = loadPlayerCustomization();
  partySocket.send(JSON.stringify({ type: MSG.colorPick, color, lookHex, patternId, sunglassesStyle, basketId, uniform }));
}

/**
 * Reports that the current multiplayer host stayed hidden past the AFK threshold
 * and retries once after the shared migration cooldown so a hide inside cooldown
 * cannot leave a starved hidden host in charge (HOST-PRESENT-ORDER-1).
 *
 * @param {{ retry?: boolean }} [options]
 */
export function sendHostAway({ retry = true } = {}) {
  if (!partySocket || partySocket.readyState !== WebSocket.OPEN || !isHost) return;
  clearHostPresentRetry();
  partySocket.send(JSON.stringify({ type: MSG.hostAway }));
  if (!retry) return;

  clearHostAwayRetry();
  hostAwayRetryTimer = setTimeout(() => {
    hostAwayRetryTimer = null;
    const phase = GameState.getRoundState().phase;
    if (!document.hidden || !isHost || (phase !== "countdown" && phase !== "running")) return;
    sendHostAway({ retry: false });
  }, HOST_MIGRATION_COOLDOWN_MS);
}

/**
 * Reports a live human returning to the foreground and retries once after the shared
 * migration cooldown so an early return cannot be discarded permanently.
 *
 * @param {{ retry?: boolean }} [options]
 */
export function sendHostPresent({ retry = true } = {}) {
  clearHostAwayRetry();
  if (!partySocket || partySocket.readyState !== WebSocket.OPEN || !youConnId) return;
  const isLiveHuman = Array.isArray(netSlots) && netSlots.some(
    (slot) => slot?.kind === "human" && slot.connId === youConnId,
  );
  if (!isLiveHuman) return;
  partySocket.send(JSON.stringify({ type: MSG.hostPresent }));
  if (!retry) return;

  clearHostPresentRetry();
  hostPresentRetryTimer = setTimeout(() => {
    hostPresentRetryTimer = null;
    const phase = GameState.getRoundState().phase;
    if (document.hidden || (phase !== "countdown" && phase !== "running")) return;
    sendHostPresent({ retry: false });
  }, HOST_MIGRATION_COOLDOWN_MS);
}

/** Pushes updated cosmetics to the server (Customize menu mid-session). */
export function syncCartLookToServer() {
  if (!partySocket || partySocket.readyState !== WebSocket.OPEN) return;
  const { hex: lookHex, pattern: patternId, sunglassesStyle, basketId, uniform } = loadPlayerCustomization();
  partySocket.send(JSON.stringify({ type: MSG.cartLook, lookHex, patternId, sunglassesStyle, basketId, uniform }));
}

/** Solo / offline path: patch cosmetics on the local human slot in netSlots. */
export function syncLocalSlotLookHex() {
  if (!youConnId) return;
  const { hex: lookHex, pattern: patternId, sunglassesStyle, basketId, uniform } = loadPlayerCustomization();
  const idx = strictSlotIndexForConn(youConnId);
  if (idx < 0 || !netSlots[idx]) return;
  netSlots[idx].lookHex = lookHex;
  netSlots[idx].patternId = patternId;
  netSlots[idx].sunglassesStyle = sunglassesStyle;
  netSlots[idx].basketId = basketId;
  netSlots[idx].uniform = uniform;
}

/**
 * Whether a socket close/error after a successful hello should flip the connection pill to
 * "reconnecting". `false` when a caller already suppressed retry (e.g. a deliberate
 * disconnectPartySession() quit-to-menu) — otherwise the close event that follows re-flips the
 * state cap-220/221's fix had just set back to "ok" (CONNSTATE-REFLIP-1).
 * @param {{ suppressRetry: boolean, helloReceived: boolean }} args
 * @returns {boolean}
 */
export function shouldMarkReconnecting({ suppressRetry, helloReceived }) {
  return helloReceived && !suppressRetry;
}

/**
 * Initializes PartyKit networking for the current game mode.
 * Solo mode skips the socket and seeds local slots; multiplayer opens a WebSocket and wires handlers.
 *
 * @param {string} [roomOverride] Optional room code override (alphanumeric, 2–16 chars).
 */
export function initNetcode(roomOverride, hops = 0, ticket = "") {
  quickplayHopCount = hops;
  if (typeof window === "undefined") return;
  _suppressRetry = false;
  callbacks.setLocalColorPicked(false);
  resetClockState(partyClock);
  resetClockState(hostClock);
  lastAttributionCache = null;
  let clientId = storageGet(STORAGE_KEYS.clientId);
  if (!clientId) {
    try {
      clientId = crypto.randomUUID();
    } catch {
      clientId = `cr-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    }
    storageSet(STORAGE_KEYS.clientId, clientId);
  }
  const modeAtConnect = callbacks.detectGameMode();
  if (partySocket) {
    stopKeepaliveLoop();
    const previous = partySocket;
    partySocket = null;
    previous.close();
    P2P.closeAllConnections();
    clearHostMigrationFirstSnapWait();
    resetNetcodeReconnectState();
  }

  if (modeAtConnect === "solo" || modeAtConnect === "testdrive") {
    youConnId = modeAtConnect === "testdrive" ? "local-testdrive-player" : "local-solo-player";
    hostId = youConnId;
    setAuthorityMode(true);
    // Local rooms get no hello to replace the previous room's difficulty.
    adoptRoomAiDifficultyAsHost(modeAtConnect);

    let savedUsername = (storageGet(STORAGE_KEYS.username) || "").trim();
    if (!savedUsername) {
      savedUsername = "PLAYER" + Math.floor(Math.random() * 9000 + 1000);
      storageSet(STORAGE_KEYS.username, savedUsername);
    }
    const colorToSend = resolveServerColorPick();
    const { hex: lookHex, pattern: patternId, sunglassesStyle, basketId, uniform } = loadPlayerCustomization();

    const boss = modeAtConnect === "solo" ? getCupMatch()?.boss : undefined;
    if (modeAtConnect === "testdrive" || boss) {
      netSlots = declashNpcSlotColors([
        { slotId: 0, kind: "human", connId: youConnId, name: savedUsername, color: colorToSend, lookHex, patternId, sunglassesStyle, basketId, uniform },
        boss ? { slotId: 1, kind: "npc", connId: null, name: boss === "earl" ? "Earl" : "Gary", color: boss === "earl" ? "blue" : "green" }
          : { slotId: 1, kind: "empty", connId: null, name: "", color: "blue" },
        { slotId: 2, kind: "empty", connId: null, name: "", color: "green" },
        { slotId: 3, kind: "empty", connId: null, name: "", color: "yellow" },
      ]);
      if (boss === "earl") Object.assign(netSlots[1], { cupPaint: 0x1d3a78, cupStyle: "silverMirror", cupPattern: "stripes", basketId: "groceries" });
      else if (boss) Object.assign(netSlots[1], { cupPaint: CART_COLORS.green.hex, cupStyle: "goldMirror", cupPattern: "classic", basketId: "groceries" });
    } else {
      const cup = getCupMatch();
      const npcNames = cup ? ["", "Karen", "Kevin", cup.chapter === 2 ? "Greg" : "Wayne"] : callbacks.getInitialNpcNames();
      // * Shuffled NPC colors per session (mirrors the server-side slot shuffle) —
      // * declashNpcSlotColors still resolves any clash with the human's pick.
      const npcColors = cup ? ["pink", "blue", "neonOrange"] : ["blue", "green", "yellow"];
      if (cup) {
        // Keep each rival's label stable, even after Kevin copies the player's paint.
        const reserved = id => id === colorToSend || CART_COLORS[id].hex === lookHex;
        const spare = PALETTE.filter(id => !npcColors.includes(id) && !reserved(id));
        npcColors.forEach((id, i) => { if (reserved(id)) npcColors[i] = spare.shift(); });
      } else {
        for (let i = npcColors.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [npcColors[i], npcColors[j]] = [npcColors[j], npcColors[i]];
        }
      }
      netSlots = declashNpcSlotColors([
        { slotId: 0, kind: "human", connId: youConnId, name: savedUsername, color: colorToSend, lookHex, patternId, sunglassesStyle, basketId, uniform },
        { slotId: 1, kind: "npc", connId: null, name: npcNames[1], color: npcColors[0] },
        { slotId: 2, kind: "npc", connId: null, name: npcNames[2], color: npcColors[1] },
        { slotId: 3, kind: "npc", connId: null, name: npcNames[3], color: npcColors[2] },
      ]);
      if (cup) {
        // Local roster only. Kevin copies the frame, never the player's HUD identity.
        const { imitation } = getCupTraits();
        // Burgundy enamel is character paint. The HUD stays on the shared neon palette.
        Object.assign(netSlots[1], { cupPaint: 0xb53151, cupStyle: "goldMirror", cupPattern: "diamond", basketId: "groceries" });
        Object.assign(netSlots[2], {
          cupPaint: imitation >= 1 ? lookHex : null,
          cupPattern: imitation >= 2 ? patternId : "checker",
          cupStyle: imitation >= 3 ? sunglassesStyle : "blueMirror",
          basketId: imitation >= 4 ? basketId : "rave-crew",
        });
        if (cup.chapter === 2) Object.assign(netSlots[3], { cupPaint: 0x2c3340, cupStyle: "goldMirror", cupPattern: "classic", basketId: "groceries" });
        else Object.assign(netSlots[3], { cupStyle: "silverMirror", cupPattern: "stripes", basketId: "clean-up" });
      } else {
        assignNpcBaskets(netSlots);
      }
    }

    callbacks.markFirstHelloReceived();
    const readyPromise = callbacks.ensureSessionReady();
    const safeReady = /** @type {Promise<unknown>} */ ((/** @type {any} */ (readyPromise)) instanceof Promise ? readyPromise : Promise.resolve());

    safeReady.then(() => {
      const startHandler = callbacks.getOnGameStartHandler();
      if (startHandler) {
        startHandler({ type: MSG.gameStart });
      }
    }).catch(() => {
      // * Fire game start even if cart bootstrap fails — prevents softlock.
      const startHandler = callbacks.getOnGameStartHandler();
      if (startHandler) {
        startHandler({ type: MSG.gameStart });
      }
    });
    return;
  }

  // * Quickplay/solo ready reconcile (replaces the old one-shot auto-ready). A
  // * mid-session reconnect re-seats this client isReady=false AFTER the server's
  // * playAgain auto-ready pass, and these modes have no manual READY button — the
  // * room's #checkAllReady then waits forever (07-20 mpIntegration 48s lobby stall).
  // * Re-run from every hello/slots/round while in lobby so readiness converges.
  // * MUST send the idempotent SET form (`ready: true`), never a bare toggle: a
  // * toggle crossing playAgain's server-side ready-all flips the sender back to
  // * unready and re-creates the stall deterministically (07-20 v1 regression).
  let lastAutoReadySendAtMs = 0;
  const maybeAutoReadyLobby = () => {
    const mode = callbacks.detectGameMode();
    if (mode !== "quickplay" && mode !== "solo") return;
    if (!partySocket || partySocket.readyState !== WebSocket.OPEN) return;
    if (GameState.getRoundState().phase !== "lobby") return;
    const mySlot = Array.isArray(netSlots)
      ? netSlots.find((s) => s && s.connId === youConnId)
      : null;
    if (!mySlot || mySlot.kind !== "human" || mySlot.isReady) return;
    const now = getMonotonicNow();
    if (now - lastAutoReadySendAtMs < 1200) return;
    lastAutoReadySendAtMs = now;
    partySocket.send(JSON.stringify({ type: MSG.readyToggle, ready: true }));
  };

  // * COUNTDOWN-ARM-1: tell the DO carts+warm are done so continuous mode can mint
  // * startsAtMs. Server handler is idempotent; rematch lobby may re-send.
  let lastPlayReadySendAtMs = 0;
  const sendClientPlayReady = () => {
    if (!partySocket || partySocket.readyState !== WebSocket.OPEN) return;
    const mode = callbacks.detectGameMode();
    if (mode === "solo" || mode === "testdrive") return;
    const now = getMonotonicNow();
    if (now - lastPlayReadySendAtMs < 1200) return;
    lastPlayReadySendAtMs = now;
    partySocket.send(JSON.stringify({ type: MSG.clientPlayReady }));
  };
  // * Expose to module scope for signalPlayReadyNow() (WARM-IGPU-1 Lever A).
  _sendClientPlayReadyRef = sendClientPlayReady;

  /** Rematch / lobby heartbeat: re-signal playReady when session carts are already warm. */
  const maybeSendPlayReadyLobby = () => {
    if (GameState.getRoundState().phase !== "lobby") return;
    if (typeof callbacks.isSessionPlayReady === "function" && !callbacks.isSessionPlayReady()) {
      return;
    }
    sendClientPlayReady();
  };

  let resolvedRoom = resolvedPartyRoomFromUrl();
  if (roomOverride != null && String(roomOverride).trim() !== "") {
    const r = String(roomOverride).trim();
    if (/^[A-Za-z0-9]{2,16}$/.test(r)) resolvedRoom = r;
  }
  connectedRoom = resolvedRoom;
  // * CLIENT-ID-AUTH-1: per-room + per-clientId secret minted by the room server on first join.
  // * Keyed per room so hopping quickplay -> quickplay2 does not overwrite Room 1's token.
  const sessionTokenKey = `cartRaveSessionToken:${resolvedRoom}`;
  let sessionToken = storageGet(sessionTokenKey)
    || storageGet("cartRaveSessionToken")
    || "";
  const steam = getSteamInterface().network;
  const steamRoom = steam ? new SteamRoom(steam, resolvedRoom) : null;
  P2P = steamRoom?.peers ?? webRTC;
  partySocket = steamRoom ?? new PartySocket({
    host: partyHostFromWindowLocation(),
    party: "cart-rave-server",
    room: resolvedRoom,
    // A reconnect proves ownership with the existing session token instead.
    ...(ticket ? { query: () => ticket ? { ticket } : {} } : {}),
  });

  const sessionSocket = partySocket;
  let didSendJoin = false;
  let helloReceivedThisSession = false;

  steamRoom?.addEventListener("recovering", () => {
    if (partySocket !== sessionSocket || _suppressRetry) return;
    connectionState = "reconnecting";
    stopKeepaliveLoop();
    const wasHost = isHost;
    setAuthorityMode(false);
    if (wasHost) callbacks.onHostDemoted?.();
    hostId = null;
    // Steam may rejoin the same host without a hostMigrated event. Drop the
    // old window now and let the first live snapshot restore any time left.
    callbacks.clearDirectiveOnHostMigration();
    resetClockState(partyClock);
    resetNetcodeReconnectState();
    pendingHostP2PEventsByConnId.clear();
    pendingHostFallEvents = [];
  });

  sessionSocket.addEventListener("close", (ev) => {
    if (partySocket !== sessionSocket) return;
    devLog("[netcode] Socket closed", {
      didSendJoin,
      helloReceivedThisSession,
      code: ev?.code,
      reason: ev?.reason,
    });
    if (shouldMarkReconnecting({ suppressRetry: _suppressRetry, helloReceived: helloReceivedThisSession })) {
      devLog("[netcode] Socket closed after successful hello (PartySocket auto-reconnecting)");
      connectionState = "reconnecting";
    }
    if (_suppressRetry) return;
    if (didSendJoin && !helloReceivedThisSession) {
      try { callbacks.onJoinRejected(); } catch {}
    }
  });

  sessionSocket.addEventListener("error", () => {
    if (partySocket !== sessionSocket) return;
    devLog("[netcode] Socket error", {
      didSendJoin,
      helloReceivedThisSession,
    });
    if (shouldMarkReconnecting({ suppressRetry: _suppressRetry, helloReceived: helloReceivedThisSession })) {
      devLog("[netcode] Socket error after successful hello (PartySocket auto-reconnecting)");
      connectionState = "reconnecting";
    }
    if (_suppressRetry) return;
    if (didSendJoin && !helloReceivedThisSession) {
      try { callbacks.onJoinRejected(); } catch {}
    }
  });

  sessionSocket.addEventListener("open", () => {
    if (partySocket !== sessionSocket) return;
    ticket = "";
    if (!steamRoom) connectionState = "ok";
    let savedUsername = (storageGet(STORAGE_KEYS.username) || "").trim();
    if (!savedUsername) {
      savedUsername = "PLAYER" + Math.floor(Math.random() * 9000 + 1000);
      storageSet(STORAGE_KEYS.username, savedUsername);
    }
    // * NH-HIT lever 3 / HOST-ROLE-1: report host capability so lobby can rebalance
    // * toward a clearly stronger peer (not a hard ban on weak hosts).
    // * HOST-CAP-1: same join-time score drives the local weak-host toast latch.
    let hostScore = 50;
    try {
      hostScore = computeLocalHostCapabilityScore({
        probeGpu,
        getQualityTier,
      });
    } catch {
      hostScore = 50;
    }
    localHostScore = hostScore;
    weakHostWarnedThisHostship = false;
    devLog("[netcode] Sending MSG.join", { name: savedUsername, clientId, hostScore, v: PROTOCOL_VERSION });
    partySocket?.send(JSON.stringify({ type: MSG.join, v: PROTOCOL_VERSION, name: savedUsername, clientId, sessionToken, hostScore }));
    didSendJoin = true;
    sendColorPick(resolveServerColorPick());
    startKeepaliveLoop();
  });

  // === MESSAGE HANDLING ===
  sessionSocket.addEventListener("message", (ev) => {
    if (partySocket !== sessionSocket) return;
    let msg = null;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    const type = msg.type;

    // * Party clock samples from any control-plane stamp (NET-CLK-1) — never from host tHost.
    maybeSamplePartyClock(msg);

    if (type === MSG.keepalive) {
      // * Server keepalive ack only carries party time for offset; no other work.
      return;
    }

    if (type === MSG.sessionToken) {
      // * CLIENT-ID-AUTH-1: persist the minted proof-of-ownership secret per room so the next
      // * join from this browser can claim its clientId (and exorcise its own ghost).
      if (typeof msg.sessionToken === "string" && msg.sessionToken) {
        sessionToken = msg.sessionToken;
        storageSet(sessionTokenKey, sessionToken);
      }
      return;
    }

    if (type === MSG.turnCredentials) {
      P2P.setTurnServers(msg.servers, msg.refreshInMs);
      return;
    }

    if (type === MSG.hostSpawn) {
      // * Reliable spawn/rematch poses over PartyKit (complements unreliable WebRTC).
      applyHostSpawnSnapshot(msg);
      return;
    }
    if (type === MSG.sdpOffer || type === MSG.sdpAnswer || type === MSG.iceCandidate) {
      P2P.handleSignalingMessage(msg);
      return;
    }

    const isServerVersionNewer =
      typeof msg.v === "number" && Number.isFinite(msg.v) && msg.v > PROTOCOL_VERSION;

    if (type === MSG.joinRejected) {
      if (msg?.reason === "outdated_client" || isServerVersionNewer) {
        _suppressRetry = true;
        const serverVersion =
          typeof msg?.minVersion === "number"
            ? msg.minVersion
            : (typeof msg?.v === "number" ? msg.v : null);
        try { partySocket?.close(4009, "Client outdated"); } catch {}
        try {
          callbacks.onOutdatedClient({
            clientVersion: PROTOCOL_VERSION,
            serverVersion,
            reason: "outdated_client",
          });
        } catch {}
        return;
      }
      // * QUICKPLAY-SHARD-1. A full PUBLIC shard names the next one in `retryRoom`, and we hop
      // * instead of bouncing to the menu. Absent/null — friends rooms, harness rooms, an old
      // * server, or a chain that hit the cap — falls through to the original behaviour.
      if (tryHopToOverflowShard(msg?.retryRoom)) return;
      try { callbacks.onJoinRejected(); } catch {}
      return;
    }

    if (type === MSG.hello) {
      if (isServerVersionNewer) {
        _suppressRetry = true;
        try { partySocket?.close(4009, "Client outdated"); } catch {}
        try {
          callbacks.onOutdatedClient({
            clientVersion: PROTOCOL_VERSION,
            serverVersion: msg.v,
            reason: "outdated_client",
          });
        } catch {}
        return;
      }
      const wasHost = isHost;
      const isReconnectHello = helloReceivedThisSession || youConnId !== null;
      if (isReconnectHello) {
        P2P.closeAllConnections();
        resetNetcodeReconnectState();
      } else {
        P2P.closeAllConnections();
      }
      devLog("[netcode] Received MSG.hello", {
        youConnId: msg.youConnId,
        hostId: msg.hostId,
        levelId: msg.levelId,
        slotCount: msg.slots?.length,
        roundPhase: msg.round?.phase,
      });
      const helloIsFriendsHost = isFriendsHostHello(detectGameMode(), msg.hostId, msg.youConnId);
      if (typeof msg.levelId === "string" && msg.levelId.trim() !== "") {
        recordDiagEvent("arena", "room_level_received", {
          source: "hello",
          incoming: msg.levelId.trim(),
          stored: settingsStore.getState().selectedLevelId,
          loaded: getCurrentLevelId(),
          friendsHostSkip: helloIsFriendsHost,
        });
      }
      if (!helloIsFriendsHost && typeof msg.levelId === "string" && msg.levelId.trim() !== "") {
        // * Room level is server truth — adopt into settingsStore (not only raw
        // * localStorage) so a later host promote does not rematch on the wrong arena.
        // * FRIENDS-LEVEL-1: skipped for the Friends host — their menu pick must win
        // * the room instead of the hello-stamped default; see
        // * adoptFriendsHostLevelFromStore() below, called after setAuthorityMode.
        adoptAuthoritativeRoomLevel(msg.levelId, { notify: true, source: "hello" });
      }
      if (msg.aiDifficulty != null) {
        adoptAuthoritativeRoomAiDifficulty(msg.aiDifficulty);
      }
      adoptRoomRules(msg);
      connectionState = "ok";
      helloReceivedThisSession = true;
      youConnId = typeof msg.youConnId === "string" ? msg.youConnId : null;
      hostId = typeof msg.hostId === "string" ? msg.hostId : null;

      if (youConnId) {
        P2P.initP2P({
          localId: youConnId,
          host: Boolean(hostId && youConnId && hostId === youConnId),
          hostId,
          sendSignal: (m) => {
            if (partySocket && partySocket.readyState === WebSocket.OPEN) {
              partySocket.send(JSON.stringify(m));
              return true;
            }
            return false;
          },
          onInput: handleRemoteClientInput,
          onState: handleP2PMessage,
          onPeerOpen: flushPendingHostP2PEvents,
        });
        // * Gate WebRTC PC creation on TURN credentials (or timeout) so offers/answers
        // * are not built STUN-only while credentials are still in flight.
        requestTurnCredentialsAndOpenPeers();
      }

      if (Array.isArray(msg.slots)) netSlots = msg.slots;
      adoptJoinOrderFromWire(msg.joinOrder, { missing: "clear" });
      if (msg.round && typeof msg.round === "object") {
        const state = GameState.getRoundState();
        // * Cap-61: hello used to stamp countdown before carts-ready (hold only lived
        // * on MSG.round). isHost is not updated until setAuthorityMode below — use
        // * the same hostId/youConnId pair we just adopted.
        const helloIsHost = Boolean(hostId && youConnId && hostId === youConnId);
        const helloPhase = msg.round.phase ?? state.phase;
        receiveReplay(msg.round);
        if (!shouldHoldNonHostCountdownPhase(helloPhase, helloIsHost)) {
          GameState.setRoundPhase(helloPhase);
        }
        GameState.setRoundStartedAtMs(msg.round.startedAtMs ?? state.startedAtMs);
        applyIncomingCountdownStartedAtMs(msg.round.countdownStartedAtMs, helloIsHost);
        GameState.setRoundWinnerSlotIndex(msg.round.winnerSlotIndex ?? state.winnerSlotIndex);
        if (msg.round.scores && typeof msg.round.scores === "object") {
          GameState.setRoundScores(msg.round.scores);
        }
        if (msg.round.endReason === "timer" || msg.round.endReason === "lastStanding" || msg.round.endReason == null) {
          GameState.setRoundEndReason(msg.round.endReason ?? null);
        }
        // * Parity with MSG.round — mid-round join during SD must latch the flag on
        // * hello (next host_round may lag). Host-authoritative sim is unaffected;
        // * HUD / SD presentation / promote inference read this client flag.
        if (typeof msg.round.isSuddenDeath === "boolean") {
          GameState.setSuddenDeath(msg.round.isSuddenDeath);
        }
      }
      if (GameState.getRoundState().phase === "running" && youConnId) {
        callbacks.setPendingMidRoundJoinRespawnConnId(youConnId);
      }
      callbacks.markFirstHelloReceived();
      if (msg.carts && typeof msg.carts === "object") {
        lastCartsCache = cloneCartsSnapshot(msg.carts);
        // * Hello carts are seat/spawn poses for cold join — tag so reapply after
        // * bootstrap still restores them (NET-2). Live 40Hz snaps clear the tag.
        lastCartsCacheIsSpawn = true;
        // * Bodies may not exist yet (NET-2 cold join) — reapply after cart bootstrap.
        applyCartsSnapshotToBodies(msg.carts);
      }

      const nextHelloIsHost = Boolean(hostId && youConnId && hostId === youConnId);
      setAuthorityMode(nextHelloIsHost);
      if (wasHost && !nextHelloIsHost) {
        callbacks.onHostDemoted?.();
      }
      // * FRIENDS-LEVEL-1: stamp the level latch from the host's store pick BEFORE the
      // * difficulty call below, so the single sendHostRound() it fires carries both.
      adoptFriendsHostLevelFromStore();
      // * DIFF-FRIENDS-1: hello already adopted Party's aiDifficulty (default "easy").
      // * Friends host preference lives in settingsStore — overwrite latch + push hostRound
      // * so bots and joiners track the host pick, not the server field default.
      adoptFriendsHostAiDifficultyFromStore();
      // * Host peer offers are opened from requestTurnCredentialsAndOpenPeers (TURN-gated).

      // * Enter game only after server hello — menu stays up while connecting.
      // * Await cart bootstrap before hideMenu so mid-round joiners don't drive a
      // * weld-at-spawn cart while shaders/Rapier are still compiling (NET-2 residual).
      const colorToSend = resolveServerColorPick();
      if (partySocket && partySocket.readyState === WebSocket.OPEN) {
        sendColorPick(colorToSend);
        if (GameState.getRoundState().phase === "running" && youConnId) {
          callbacks.setPendingMidRoundJoinRespawnConnId(youConnId);
        }
      }

      const finishHelloEnter = () => {
        reapplyCachedCartsSnapshot();
        callbacks.hideMenuRef();
        // * Cap-104/105: use live netSlots, not the hello snapshot. color_pick /
        // * cart_look rebroadcasts land during ensureSessionReady (often 1s+ of
        // * shader compile); materials applied from msg.slots stomped correct
        // * looks. frameVisuals re-tints base color every frame → "color fixes"
        // * while pattern uniforms stay stale ("pattern stuck" / blue valleys).
        // * Host is less exposed (hello already has own lookHex; shorter warm).
        const liveSlots = Array.isArray(netSlots) ? netSlots : msg.slots;
        callbacks.updateCartMaterialsFromSlots(liveSlots);
        callbacks.updateHudColorsFromSlots(liveSlots);
        callbacks.scheduleNameLabelUpdate();

        setTimeout(maybeAutoReadyLobby, 400);
        setTimeout(maybeSendPlayReadyLobby, 400);
      };

      /** @type {unknown} */
      let readyResult;
      try {
        readyResult = callbacks.ensureSessionReady();
      } catch {
        readyResult = null;
      }
      const safeReady = readyResult != null && typeof (/** @type {{ then?: unknown }} */ (readyResult)).then === "function"
        ? /** @type {Promise<unknown>} */ (readyResult)
        : Promise.resolve();
      void safeReady.then(() => {
        finishHelloEnter();
        sendClientPlayReady();
      }).catch(() => {
        // * Never softlock the join — enter even if cart warm fails.
        finishHelloEnter();
        // * Still signal so continuous lobby cannot wait the full 12s ceiling.
        sendClientPlayReady();
      });
      return;
    }

    if (type === MSG.hostMigrated) {
      if (steamRoom) {
        lastSlotsServerMs = 0;
        resetClockState(partyClock);
      }
      applyHostMigration(msg);
      return;
    }

    if (type === MSG.slots) {
      const serverMs = typeof msg.serverNowMs === "number" ? msg.serverNowMs : 0;
      if (serverMs < lastSlotsServerMs) return;
      // * FRIENDS-LOBBY-ORDER-1: apply joinOrder before the fingerprint early-return.
      // * onConnect can broadcast seats that did not change; same-ms + same fp
      // * must not drop a connect-order update. Missing field keeps the last list.
      adoptJoinOrderFromWire(msg.joinOrder);
      // * Server owns slot colors: it guarantees every slot holds a distinct preset
      // * color (displacing NPCs on human color-pick), so clients accept slots verbatim
      // * instead of re-deriving colors locally. This matches the MSG.hello path and
      // * keeps a single authority for slot state. (declashNpcSlotColors is retained only
      // * for solo/testdrive, where the client itself is the slot authority.)
      const merged = msg.slots;
      const incomingFp = slotsFingerprint(merged);
      if (serverMs === lastSlotsServerMs && incomingFp === lastSlotsFingerprint) return;
      lastSlotsServerMs = serverMs;
      lastSlotsFingerprint = incomingFp;
      if (Array.isArray(merged)) {
        const newColors = merged.map((s) => (s?.color || ""));
        const oldColors = netSlots.map((s) => (s?.color || ""));
        const colorsChanged = newColors.some((c, i) => c !== oldColors[i]);
        // * NET-LOOK-ACC-1: patternId is diffed because it's a live shader-mask swap
        // * (updateCartMaterialsFromSlots re-applies it visibly). sunglassesStyle is diffed
        // * too, even though the glasses themselves don't rebuild live (style is baked into
        // * the cloned GLTF materials) — this only needs to trip updateCartMaterialsFromSlots
        // * so it refreshes cart.cartSunglassesStyle, the field the next KO respawn reads.
        // * Without it, a glasses-only change (no color/pattern/kind/name change alongside it)
        // * would never run that function and the cache would stay stale forever, not just
        // * until the next respawn.
        const looksChanged = merged.some((s, i) => {
          const old = netSlots[i];
          return (old?.lookHex ?? null) !== (s?.lookHex ?? null)
            || (old?.patternId ?? null) !== (s?.patternId ?? null)
            || (old?.sunglassesStyle ?? null) !== (s?.sunglassesStyle ?? null)
            || (old?.basketId ?? null) !== (s?.basketId ?? null)
            || normalizeUniform(old?.uniform) !== normalizeUniform(s?.uniform);
        });

        const kindsChanged = merged.some(
          (s, i) => (s?.kind ?? "") !== (netSlots[i]?.kind ?? ""),
        );
        const namesChanged = merged.some(
          (s, i) => (s?.name ?? "") !== (netSlots[i]?.name ?? ""),
        );

        if (isHost && Array.isArray(netSlots) && netSlots.length > 0) {
          /** @type {number[]} */
          const seatedFromNpc = [];
          for (let i = 0; i < merged.length; i += 1) {
            const wasNpc = netSlots[i]?.kind === "npc";
            const isHumanNow = merged[i]?.kind === "human";
            if (wasNpc && isHumanNow) {
              callbacks.teleportCartToSpawn?.(i);
              seatedFromNpc.push(i);
            }
          }
          // * NET-1 residual: joiner must not inherit the replaced NPC's slot score.
          // * Server zeros on assign + broadcasts round; host also zeros so the next
          // * host_round doesn't re-inflate (monotonic clamp vs prev=0 allows increase).
          const phase = GameState.getRoundState().phase;
          if (
            seatedFromNpc.length > 0
            && (phase === "running" || phase === "countdown")
          ) {
            const scores = GameState.getRoundScores();
            // The Steam host's local roster restores the returning account's
            // pre-disconnect score. A new player always starts at zero.
            for (const i of seatedFromNpc) scores[i] = steamRoom ? (msg.round?.scores?.[i] ?? 0) : 0;
            GameState.setRoundScores(scores);
            sendHostRound();
          }
        }

        const prevHadSlot = Boolean(
          youConnId && netSlots.some((s) => s && s.connId === youConnId),
        );

        // * CONN-TOASTS-1: capture the pre-replace roster for the join/leave diff
        // * (the emit below must compare against what the roster was, not itself).
        const prevSlotsForDiff = netSlots;
        netSlots = merged;

        const nowHasSlot = Boolean(
          youConnId && netSlots.some((s) => s && s.connId === youConnId),
        );
        if (!prevHadSlot && nowHasSlot) {
          setAuthorityMode(Boolean(hostId && youConnId && hostId === youConnId));
          void Promise.resolve(callbacks.ensureSessionReady?.())
            .catch((err) => {
              console.error("[netcode] ensureSessionReady failed during slot sync:", err);
            });
        }

        // * CONN-TOASTS-1: join/leave toasts — friends only, and only after hello
        // * (pre-hello broadcasts, e.g. a reap pass inside onConnect, would diff
        // * against an empty baseline and burst "X joined" on a fresh joiner).
        // * Presentation-only; never throws into the net path.
        if (helloReceivedThisSession && callbacks.detectGameMode?.() === "friends") {
          try {
            const connDiff = diffHumanSlots(prevSlotsForDiff, netSlots);
            const connEvents = filterConnectionEvents(connDiff, {
              youConnId,
              recent: recentConnectionEvents,
              nowMs: getMonotonicNow(),
            });
            if (connEvents.length > 0) callbacks.onPlayerConnectionEvents?.(connEvents);
          } catch {
            // * Presentation-only.
          }
        }

        // * Host is the WebRTC offerer: open a DataChannel to every (new) human peer.
        // * Runs on join and post-migration (server rebroadcasts slots for both); no-op for non-hosts.
        ensureHostPeerConnections();

        if (kindsChanged) {
          callbacks.clearNpcCartCache();
        }

        const liveConnIds = new Set(
          netSlots
            .map((s) => (s && typeof s.connId === "string" ? s.connId : null))
            .filter(Boolean),
        );
        for (const id of remoteInputsByConnId.keys()) {
          if (!liveConnIds.has(id)) remoteInputsByConnId.delete(id);
        }
        for (const id of remoteNitroLatchedByConnId.keys()) {
          if (!liveConnIds.has(id)) remoteNitroLatchedByConnId.delete(id);
        }
        for (const id of remoteInputQueuesByConnId.keys()) {
          if (!liveConnIds.has(id)) remoteInputQueuesByConnId.delete(id);
        }
        for (const id of hostLastProcessedInputSeq.keys()) {
          if (!liveConnIds.has(id)) hostLastProcessedInputSeq.delete(id);
        }
        for (const id of hostInputTimingByConnId.keys()) {
          if (!liveConnIds.has(id)) hostInputTimingByConnId.delete(id);
        }
        for (const id of peerReconnectNotBeforeMs.keys()) {
          if (!liveConnIds.has(id)) peerReconnectNotBeforeMs.delete(id);
        }
        for (const id of peerReconnectAttemptCountByConnId.keys()) {
          if (!liveConnIds.has(id)) peerReconnectAttemptCountByConnId.delete(id);
        }
        for (const id of pendingHostP2PEventsByConnId.keys()) {
          if (!liveConnIds.has(id)) pendingHostP2PEventsByConnId.delete(id);
        }
        // * Terminate WebRTC peer connections that are no longer in live slots
        P2P.prunePeers(liveConnIds);

        if (callbacks.getLocalColorPicked() && youConnId) {
          const mySlot = merged.find((s) => s && s.connId === youConnId) || null;
          if (mySlot && typeof mySlot.color === "string") {
            const pendingColorKey = callbacks.getPendingColorKey();
            const isConfirmed = pendingColorKey && mySlot.color === pendingColorKey;
            const isRejected = pendingColorKey && mySlot.color !== pendingColorKey;
            if (isConfirmed || isRejected) {
              const pendingColorChipEl = callbacks.getPendingColorChipEl();
              pendingColorChipEl?.classList.remove("color-pending");
              callbacks.setPendingColorChipEl(null);
              callbacks.setPendingColorKey(null);
              callbacks.setLocalColorPicked(false);
            }
          }
        }
        
        if (colorsChanged || looksChanged || kindsChanged || namesChanged) {
          callbacks.updateCartMaterialsFromSlots(merged);
        }
        if (colorsChanged || looksChanged || kindsChanged) {
          callbacks.updateHudColorsFromSlots(merged);
        }
        callbacks.scheduleNameLabelUpdate();
        callbacks.respawnLocalMidRoundJoinRef();
        maybeAutoReadyLobby();
        maybeSendPlayReadyLobby();
      }
      return;
    }



    if (type === MSG.round) {
      const r = msg.round;
      if (r && typeof r === "object") {
        const prevPhase = GameState.getRoundState().phase;
        const newPhase = r.phase;
        receiveReplay(r);
        // * Server rejected an optimistic host_round (or otherwise reasserted truth).
        // * Host may already be on podium while the room is still running — roll back.
        if (msg.rejected === true || (prevPhase === "podium" && newPhase === "running")) {
          callbacks.onPodiumRejected?.();
        }
        if (typeof newPhase === "string" && prevPhase === "countdown" && newPhase === "lobby") {
          recordCountdownAbort("round_msg_lobby", { prevPhase, newPhase, rejected: msg.rejected === true });
          callbacks.onCountdownCancelled?.();
          GameState.setRoundCountdownStartedAtMs(0);
          GameState.setRoundStartedAtMs(0);
        }
        // * Cap-59 hold: local phase stayed lobby while room counted then aborted.
        // * Still invalidate the deferred game_start waiter so we don't re-apply a dead arm.
        if (
          !isHost
          && typeof newPhase === "string"
          && newPhase === "lobby"
          && prevPhase === "lobby"
          && callbacks.hasPendingNonHostCountdownApply?.()
        ) {
          recordCountdownAbort("pending_apply_lobby", { prevPhase, newPhase });
          callbacks.onCountdownCancelled?.();
          GameState.setRoundCountdownStartedAtMs(0);
          GameState.setRoundStartedAtMs(0);
        }
        if (typeof newPhase === "string" && prevPhase === "podium" && newPhase === "lobby") {
          GameState.setRoundScores({ 0: 0, 1: 0, 2: 0, 3: 0 });
          GameState.setRoundStartedAtMs(0);
          GameState.setRoundCountdownStartedAtMs(0);
          GameState.setRoundWinnerSlotIndex(null);
          GameState.setRoundEndReason(null);
          lastAttributionCache = null;
          // * Rematch/lobby return: drop stale prediction so the next round reconciles cleanly.
          resetClientPredictionState();
          callbacks.onReturnToLobby?.();
        }
        if (typeof newPhase === "string" && prevPhase === "running" && newPhase === "podium") {
          // * Apply winner/scores before onEnterPodium so clients can aim the
          // * victory camera at the correct cart (state write below is idempotent).
          if (r.winnerSlotIndex !== undefined) {
            const w = r.winnerSlotIndex;
            GameState.setRoundWinnerSlotIndex(
              w === "draw" ? "draw" : Number.isFinite(w) ? w : null,
            );
          }
          if (r.scores && typeof r.scores === "object") GameState.setRoundScores(r.scores);
          if (r.endReason === "timer" || r.endReason === "lastStanding" || r.endReason == null) {
            GameState.setRoundEndReason(r.endReason ?? null);
          }
          callbacks.onEnterPodium?.();
          callbacks.setPendingMidRoundJoinRespawnConnId(null);
        }
        // * PODIUM-DOUBLE-CREDIT-1: host endRound already flipped local phase to
        // * podium before sendHostRound, so the accepted echo is podium→podium.
        // * Guests still require running→podium. Do NOT early-return the handler
        // * when unvalidated — that skipped phase clocks/apply (NH-STATS).
        if (shouldCreditPodiumFromRoundMsg({
          isHost,
          prevPhase,
          newPhase,
          validated: r.validated === true,
          hostEndedThisRound: hostEndedPodiumRound(getPodiumEndLatchState(), r.startedAtMs),
        })) {
          const w = r.winnerSlotIndex;
          const winnerSlotIndex =
            w === "draw" ? "draw" : Number.isFinite(w) ? w : 0;
          const src = r.scores && typeof r.scores === "object" ? r.scores : GameState.getRoundState().scores;
          callbacks.recordPodiumStats(winnerSlotIndex, src);
        }
        // * Non-host clients receive MSG.round to learn the countdown→running transition.
        // * The host calls endCinematicCountdown() directly in startRunningAt() (main.js),
        // * so this guard is the mirror for all other clients to exit cinematic camera mode.
        if (typeof newPhase === "string" && prevPhase === "countdown" && newPhase === "running") {
          callbacks.endCinematicCountdown?.();
        }
        // * Server now broadcasts levelId on every MSG.round. Clients latch it so
        // * rematch / host promote keep the room arena (not each player's menu pick).
        if (typeof msg.levelId === "string" && msg.levelId.trim() !== "") {
          recordDiagEvent("arena", "room_level_received", {
            source: "round",
            incoming: msg.levelId.trim(),
            stored: settingsStore.getState().selectedLevelId,
            loaded: getCurrentLevelId(),
          });
          adoptAuthoritativeRoomLevel(msg.levelId, { notify: true, source: "round" });
        }
        adoptRoomRules(msg);
        if (msg.aiDifficulty != null) {
          adoptAuthoritativeRoomAiDifficulty(msg.aiDifficulty);
        }
        const state = GameState.getRoundState();
        // * Cap-59: non-host host_round(countdown) during play-entry applied phase
        // * mid-shader and the HUD/announcer ran behind a multi-10s longframe.
        // * Adopt clocks/scores so the deferred game_start apply stays in sync, but
        // * keep local phase off countdown until isSessionPlayReady (carts-ready).
        // * Cap-61: same gate on MSG.hello (see shouldHoldNonHostCountdownPhase).
        if (!shouldHoldNonHostCountdownPhase(newPhase, isHost)) {
          GameState.setRoundPhase(r.phase ?? state.phase);
        }
        GameState.setRoundStartedAtMs(r.startedAtMs ?? state.startedAtMs);
        applyIncomingCountdownStartedAtMs(r.countdownStartedAtMs, isHost);
        GameState.setRoundWinnerSlotIndex(r.winnerSlotIndex ?? null);
        if (r.endReason === "timer" || r.endReason === "lastStanding" || r.endReason == null) {
          GameState.setRoundEndReason(r.endReason ?? null);
        }
        if (r.scores && typeof r.scores === "object") GameState.setRoundScores(r.scores);
        if (typeof r.isSuddenDeath === "boolean") GameState.setSuddenDeath(r.isSuddenDeath);
        maybeAutoReadyLobby();
        maybeSendPlayReadyLobby();
      }
      return;
    }

    if (type === MSG.countdownCancel) {
      const cancelPrevPhase = GameState.getRoundState().phase;
      // * CAM-PT-MP-1: during the opening fly-over pre-roll the local phase is still
      // * lobby (digits have not started), so a phase === "countdown" test alone made
      // * the cancel a no-op and the pending hold timeout went on to start a countdown
      // * after the room had already aborted. Route on the pre-roll flags too.
      if (
        cancelPrevPhase === "countdown"
        || callbacks.hasPendingNonHostCountdownApply?.()
        || callbacks.hasPendingHostMpHold?.()
      ) {
        recordCountdownAbort("countdown_cancel_msg", { prevPhase: cancelPrevPhase });
        callbacks.onCountdownCancelled?.();
        if (cancelPrevPhase === "countdown") GameState.setRoundPhase("lobby");
        GameState.setRoundCountdownStartedAtMs(0);
        GameState.setRoundStartedAtMs(0);
      }
      maybeAutoReadyLobby();
      maybeSendPlayReadyLobby();
      return;
    }



    if (type === MSG.gameStart) {
      adoptRoomRules(msg);
      const startHandler = callbacks.getOnGameStartHandler();
      if (startHandler) startHandler(msg);
      return;
    }
  });
}

/**
 * One-shot host transform broadcast outside the 40Hz loop.
 * Used by the rematch reset (entities.js) to push spawn poses to clients immediately,
 * before the running-phase send loop resumes. Skips collision/fall draining on purpose.
 *
 * Sends both:
 * - Unreliable WebRTC binary (low latency when the channel is healthy)
 * - Reliable PartyKit MSG.hostSpawn (survives a lost DataChannel packet during countdown)
 */
export function broadcastHostTransform(carts) {
  if (!partySocket || !isHost) return;
  hostSeq += 1;
  lastCartsCache = cloneCartsSnapshot(carts);
  lastCartsCacheIsSpawn = true;
  lastAttributionCache = null;
  const tHost = getMonotonicNow();
  const payload = {
    seq: hostSeq,
    tHost,
    carts,
  };
  P2P.sendToAll(encodeHostStateSnapshot(payload));

  // * Reliable control-plane copy so clients never spend the whole countdown at old poses.
  if (partySocket.readyState === WebSocket.OPEN) {
    try {
      partySocket.send(JSON.stringify({
        type: MSG.hostSpawn,
        seq: hostSeq,
        tHost,
        carts,
      }));
    } catch (e) {
      console.warn("[netcode] hostSpawn send failed", e);
    }
  }

  // * Host also resets its own reconcile gate so a later demote→promote mid-session is clean.
  resetReconciliationHistory();
  hostLastProcessedInputSeq.clear();
}

/**
 * Applies a reliable host spawn snapshot (MSG.hostSpawn) into bodies + the interp buffer.
 * @param {{ seq?: number, tHost?: number, carts?: unknown, serverNowMs?: number }} msg
 */
function applyHostSpawnSnapshot(msg) {
  const carts = msg?.carts;
  if (!carts || typeof carts !== "object") return;

  const seq = typeof msg.seq === "number" && Number.isFinite(msg.seq) ? msg.seq : 0;
  const tHost = typeof msg.tHost === "number" && Number.isFinite(msg.tHost) ? msg.tHost : getMonotonicNow();

  // * Rematch/spawn is a hard pose reset — clear prediction so clients don't replay
  // * pre-rematch inputs on top of spawn. Gate on bufferAuthoritativeState first so
  // * a stale/duplicate seq never hard-snaps bodies or wipes pendingInputs.
  if (!isHost) {
    // * Buffer in the host tHost domain — the same domain as the live 40Hz entries and
    // * getInterpTargetServerNowMs(). msg.serverNowMs is Party (Worker) time; mixing
    // * domains mispairs findSnapshotPair at GO/rematch (NET-BUF-1). The server relays
    // * tHost: 0 for a malformed host message, so fall back to a local→host estimate.
    const bufferAtMs = tHost > 0 ? tHost : getMonotonicNow() - hostClock.offsetMs;
    const latest = netStateBuffer.at(-1);
    // The binary copy can arrive first. Upgrade that exact frame once. The
    // reliable carts own their storage and no longer refer to the decode ring.
    if (latest?.seq === seq && latest.epoch === hostEpoch && Number.isFinite(latest.decodeGen)) {
      latest.carts = carts;
      latest.decodeGen = undefined;
    } else if (!bufferAuthoritativeState(bufferAtMs, seq, carts, hostEpoch)) {
      return;
    }
    resetReconciliationHistory();
    applyCartsSnapshotToBodies(carts);
  }
  lastCartsCache = cloneCartsSnapshot(carts);
  lastCartsCacheIsSpawn = true;
  lastAttributionCache = null;
}

/**
 * Apply a room-authoritative level id (from server hello/round or our own host_round).
 * Updates the latch used by {@link sendHostRound} and keeps settings/localStorage aligned.
 * @param {string | null | undefined} levelId
 * @param {{ notify?: boolean, source?: string }} [opts] When notify, fire onLevelIdChanged if the store changed.
 */
function adoptAuthoritativeRoomLevel(levelId, opts = {}) {
  const incoming = typeof levelId === "string" ? levelId.trim() : "";
  if (!incoming) return;
  authoritativeRoomLevelId = incoming;
  const stored = settingsStore.getState().selectedLevelId;
  const storeChanged = incoming !== stored;
  const shouldNotify = storeChanged && opts.notify !== false;
  if (storeChanged) {
    settingsStore.getState().setSelectedLevelId(incoming);
    if (shouldNotify) {
      callbacks.onLevelIdChanged?.(incoming);
    }
  }
  recordDiagEvent("arena", "room_level_latched", {
    source: opts.source ?? "unknown",
    incoming,
    storedBefore: stored,
    storedAfter: settingsStore.getState().selectedLevelId,
    loaded: getCurrentLevelId(),
    storeChanged,
    notified: shouldNotify,
  });
}

/**
 * Adopt room AI difficulty into the latch + active brain difficulty.
 * Does not write settingsStore (Quickplay medium must not overwrite Solo preference).
 * @param {unknown} difficulty
 */
function adoptAuthoritativeRoomAiDifficulty(difficulty) {
  const raw = typeof difficulty === "string" ? difficulty.trim().toLowerCase() : "";
  if (raw !== "easy" && raw !== "medium" && raw !== "hard") return;
  authoritativeRoomAiDifficulty = raw;
  setActiveAiDifficulty(raw);
}

/**
 * Host-side room level change (Quickplay arena rotation). Updates the authoritative
 * latch + settings store WITHOUT firing onLevelIdChanged — the caller performs its own
 * arena swap. The next sendHostRound broadcasts the new id; the server latches and
 * rebroadcasts it, and non-host clients rotate via their onLevelIdChanged.
 * @param {string} levelId
 */
export function adoptRoomLevelAsHost(levelId) {
  if (!isHost) return;
  adoptAuthoritativeRoomLevel(levelId, { notify: false });
}

/**
 * Host adopts room AI difficulty at enter / rematch (mirrors adoptRoomLevelAsHost).
 * Quickplay resolves to medium without touching the persisted Solo preference.
 * @param {"solo" | "friends" | "quickplay" | "testdrive" | string} mode
 */
export function adoptRoomAiDifficultyAsHost(mode) {
  const stored = settingsStore.getState().aiDifficulty;
  let resolved = resolveRoomDifficulty(mode === "testdrive" ? "solo" : mode, stored);
  // A direct local Night Shift or Checkout Rush link can select a challenge for this run.
  // Solo launched from the menu has a unique room id and uses the saved pick.
  if (mode === "solo" && typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const level = getCurrentLevelId();
    const localRoof = level === "rooftop" && params.get("level") === level
      && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
    if (params.get("room") === "solo" && (localRoof || getActiveRulesetId(mode, level) === "checkoutRush")) {
      resolved = normalizeDifficulty(params.get("difficulty"), resolved);
    }
  }
  const cup = mode === "solo" && getCupMatch();
  if (cup) resolved = normalizeDifficulty(cup.difficulty, resolved);
  authoritativeRoomAiDifficulty = resolved;
  setActiveAiDifficulty(resolved);
}

/**
 * First-time host latch only — does not overwrite an existing room latch (hello / rematch).
 * Friends host enter uses {@link adoptFriendsHostAiDifficultyFromStore} instead: hello stamps
 * the server default ("easy") first, so a no-op here would leave store picks dead forever.
 * @param {"solo" | "friends" | "quickplay" | "testdrive" | string} mode
 */
export function ensureHostAiDifficultyLatched(mode) {
  if (authoritativeRoomAiDifficulty != null) return;
  adoptRoomAiDifficultyAsHost(mode);
}

/**
 * FRIENDS-LEVEL-1: Friends host overwrites hello-stamped room level with the host's
 * store pick (the arena the host chose on the main menu before creating the room).
 *
 * Party defaults #currentLevelId to "classicRecord". MSG.hello would normally adopt
 * that into the client latch + settingsStore before any host logic runs — the hello
 * handler now skips that adopt for the Friends host (isFriendsHostHello), so this
 * function is the only place the room latch gets stamped for them.
 *
 * Depends on the adjacent adoptFriendsHostAiDifficultyFromStore() call firing the
 * sendHostRound() that actually broadcasts this latch — if that function's guards
 * ever tighten, this latch would silently never send. Call this one first so both
 * land in the same hostRound message.
 *
 * Safe when the host has no saved pick: adoptRoomLevelAsHost("") no-ops (empty
 * string), and sendHostRound's fallback is FREE_LEVEL ("zanzibar"), which is also
 * the menu's own DEFAULT_LEVEL — i.e. the arena already loaded, so nothing rotates.
 *
 * No-ops when not host or not Friends. Does not touch Quickplay (server-random pick
 * must still win there).
 * @returns {boolean} True when adopt ran.
 */
export function adoptFriendsHostLevelFromStore() {
  if (!isHost) return false;
  if (detectGameMode() !== "friends") return false;
  adoptRoomLevelAsHost(settingsStore.getState().selectedLevelId);
  return true;
}

/**
 * DIFF-FRIENDS-1: Friends host overwrites hello-stamped room AI with the host's store pick.
 *
 * Party defaults `#currentAiDifficulty` to "easy". MSG.hello adopts that into the client
 * latch before any host brain runs; {@link ensureHostAiDifficultyLatched} then no-ops.
 * Call this once the local client is Friends host (after setAuthorityMode on hello) so
 * store → latch → hostRound and the server leaves Easy.
 *
 * No-ops when not host or not Friends. Does not touch Quickplay (Medium fixed).
 * @returns {boolean} True when adopt + send ran.
 */
export function adoptFriendsHostAiDifficultyFromStore() {
  if (!isHost) return false;
  if (detectGameMode() !== "friends") return false;
  adoptRoomAiDifficultyAsHost("friends");
  sendHostRound();
  return true;
}

/**
 * DIFF-FRIENDS-1: host changes room AI difficulty mid-lobby (or any Friends host session).
 * Writes the host preference, stamps the room latch, and broadcasts via hostRound so
 * Party + joiners adopt. Guests no-op (return false).
 * @param {unknown} difficulty
 * @returns {boolean}
 */
export function hostSetRoomAiDifficulty(difficulty) {
  if (!isHost) return false;
  const next = normalizeDifficulty(difficulty, DEFAULT_SOLO);
  settingsStore.getState().setAiDifficulty(next);
  // * Friends store path is identity via resolveRoomDifficulty; call it so a future
  // * mode gate stays in one place. Quickplay host should not land here from UI.
  const mode = detectGameMode();
  const resolved = resolveRoomDifficulty(mode === "testdrive" ? "solo" : mode, next);
  authoritativeRoomAiDifficulty = resolved;
  setActiveAiDifficulty(resolved);
  sendHostRound();
  return true;
}

/** @returns {import("./aiDifficulty.js").AiDifficulty} */
export function getActiveRoomAiDifficulty() {
  return (
    authoritativeRoomAiDifficulty
    || normalizeDifficulty(settingsStore.getState().aiDifficulty, DEFAULT_SOLO)
  );
}

/** Room-authoritative arena id from hello/round. Null before the first hello. */
export function getAuthoritativeRoomLevelId() {
  return authoritativeRoomLevelId;
}

export function sendHostRound(rulesetId = undefined) {
  if (!partySocket || !isHost) return;
  const state = GameState.getRoundState();
  if (state.phase === "lobby" || state.phase === "countdown") {
    pendingHostP2PEventsByConnId.clear();
  }
  // * Prefer room latch over menu preference so host migration rematch keeps the
  // * arena everyone was playing (new host's localStorage may differ).
  const currentLevelId =
    authoritativeRoomLevelId
    || settingsStore.getState().selectedLevelId
    || FREE_LEVEL;
  authoritativeRoomLevelId = currentLevelId;
  const currentAiDifficulty =
    authoritativeRoomAiDifficulty
    || normalizeDifficulty(settingsStore.getState().aiDifficulty, DEFAULT_SOLO);
  authoritativeRoomAiDifficulty = currentAiDifficulty;
  setActiveAiDifficulty(currentAiDifficulty);
  partySocket.send(JSON.stringify({
    type: MSG.hostRound,
    levelId: currentLevelId,
    aiDifficulty: currentAiDifficulty,
    ...(typeof rulesetId === "string" ? { rulesetId } : {}),
    round: {
      phase: state.phase,
      ...(state.phase === "podium" && podiumReplay() ? { replay: podiumReplay() } : {}),
      startedAtMs: state.startedAtMs,
      countdownStartedAtMs: state.countdownStartedAtMs,
      winnerSlotIndex: state.winnerSlotIndex,
      endReason: state.endReason ?? null,
      scores: state.scores,
      isSuddenDeath: state.isSuddenDeath ?? false,
    },
  }));
}

export function sendPlayAgain() {
  if (partySocket && partySocket.readyState === 1) {
    partySocket.send(JSON.stringify({ type: MSG.playAgain }));
  }
}

function queuePendingHostP2PEvent(connId, payload, nowMs) {
  let queue = pendingHostP2PEventsByConnId.get(connId);
  if (!queue) {
    queue = [];
    pendingHostP2PEventsByConnId.set(connId, queue);
  }
  // Evict expired events first so a quiet reconnect never overflows on stale entries.
  while (queue.length > 0 && nowMs - queue[0].queuedAtMs > PENDING_HOST_P2P_EVENT_TTL_MS) {
    queue.shift();
  }
  while (queue.length >= MAX_PENDING_HOST_P2P_EVENTS_PER_PEER) {
    queue.shift();
  }
  queue.push({ payload, queuedAtMs: nowMs });
}

function flushPendingHostP2PEvents(connId) {
  if (!isHost || !connId) return;
  const queue = pendingHostP2PEventsByConnId.get(connId);
  if (!queue || queue.length === 0) return;
  pendingHostP2PEventsByConnId.delete(connId);
  const nowMs = getMonotonicNow();
  for (let i = 0; i < queue.length; i += 1) {
    const entry = queue[i];
    if (nowMs - entry.queuedAtMs > PENDING_HOST_P2P_EVENT_TTL_MS) continue;
    if (!P2P.sendEventToPeer(connId, entry.payload)) {
      // Channel closed mid-flush — re-queue remaining unexpired events.
      const remaining = queue
        .slice(i)
        .filter((item) => nowMs - item.queuedAtMs <= PENDING_HOST_P2P_EVENT_TTL_MS);
      if (remaining.length > 0) {
        pendingHostP2PEventsByConnId.set(connId, remaining);
      }
      return;
    }
  }
}

export function sendP2PEvent(payload) {
  if (!isHost) {
    P2P.sendToAll(payload);
    return;
  }
  const remoteHumanIds = [];
  for (const slot of netSlots) {
    if (slot && slot.kind === "human" && slot.connId && slot.connId !== youConnId) {
      remoteHumanIds.push(slot.connId);
    }
  }
  if (remoteHumanIds.length === 0) {
    P2P.sendToAll(payload);
    return;
  }
  const nowMs = getMonotonicNow();
  for (const connId of remoteHumanIds) {
    if (!P2P.sendEventToPeer(connId, payload)) {
      queuePendingHostP2PEvent(connId, payload, nowMs);
    }
  }
}

/**
 * @param {{ offsetMs: number, samples: number, bootstrap: number[], resyncDueAtMs: number, resyncSamples: number[] }} clock
 */
function resetClockState(clock) {
  if (clock === hostClock) hostClockRecovery.length = 0;
  clock.offsetMs = 0;
  clock.samples = 0;
  clock.bootstrap = [];
  clock.resyncDueAtMs = 0;
  clock.resyncSamples = [];
}

/**
 * EWMA / 3-sample median clock offset estimator (shared by Party and host clocks).
 * @param {{ offsetMs: number, samples: number, bootstrap: number[], resyncDueAtMs: number, resyncSamples: number[] }} clock
 * @param {number} remoteNowMs Absolute ms from the remote domain
 * @param {number} [nowMs=getMonotonicNow()] Local round-clock now
 */
function updateClockOffset(clock, remoteNowMs, nowMs = getMonotonicNow()) {
  if (typeof remoteNowMs !== "number" || !Number.isFinite(remoteNowMs)) return;
  const sample = nowMs - remoteNowMs;
  if (clock.samples < 3) {
    // * Collect the first 3 samples and use their median as the baseline.
    // * A single bad first sample would otherwise poison the EWMA forever.
    // * Provisional offset on sample 1 so gameStart conversion works before median latches.
    clock.bootstrap.push(sample);
    clock.samples += 1;
    if (clock.samples === 1) clock.offsetMs = sample;
    if (clock.samples === 3) {
      const sorted = [...clock.bootstrap].sort((a, b) => a - b);
      clock.offsetMs = sorted[1]; // median of 3
      clock.bootstrap = [];
      clock.resyncDueAtMs = nowMs + CONFIG.net.clockResyncIntervalMs;
    }
  } else if (clock.resyncDueAtMs > 0 && nowMs >= clock.resyncDueAtMs) {
    // * Periodic re-bootstrap: the EWMA below rejects >500ms outliers, so a slowly
    // * drifting client clock can pull the offset unbounded over a long session.
    // * Every resync interval, take a fresh 3-sample median and blend it 20% into
    // * the running estimate — enough to arrest drift without a visible timer jump.
    clock.resyncSamples.push(sample);
    if (clock.resyncSamples.length >= 3) {
      const sorted = [...clock.resyncSamples].sort((a, b) => a - b);
      clock.offsetMs = clock.offsetMs * 0.8 + sorted[1] * 0.2;
      clock.resyncSamples = [];
      clock.resyncDueAtMs = nowMs + CONFIG.net.clockResyncIntervalMs;
    }
  } else {
    const isClockOutlier = Math.abs(sample - clock.offsetMs) > CLOCK_OUTLIER_MS;
    if (!isClockOutlier) {
      clock.offsetMs += (sample - clock.offsetMs) * 0.1;
    }
  }
}

function updatePartyClockOffset(serverNowMs, nowMs = getMonotonicNow()) {
  updateClockOffset(partyClock, serverNowMs, nowMs);
}

function updateHostClockOffset(tHost, nowMs = getMonotonicNow()) {
  // A cold join can deliver the first three host snapshots seconds late in
  // one frame. The normal outlier filter then rejects every fresh packet.
  // Queuing only adds delay, so only a sustained LOWER offset can repair it.
  const offsetMs = nowMs - tHost;
  if (hostClock.samples >= 3 && hostClock.offsetMs - offsetMs > CLOCK_OUTLIER_MS) {
    // A burst is one observation. Keep its freshest stamp, and require
    // three separate receive windows before replacing the initial median.
    const last = hostClockRecovery.at(-1);
    if (last && nowMs - last.atMs < 1000 / CONFIG.net.hostSendHz) {
      last.offsetMs = Math.min(last.offsetMs, offsetMs);
      return;
    }
    hostClockRecovery.push({ atMs: nowMs, offsetMs });
    if (hostClockRecovery.length < 3) return;
    const offsets = hostClockRecovery.map(s => s.offsetMs).sort((a, b) => a - b);
    if (offsets[2] - offsets[0] > CLOCK_OUTLIER_MS) {
      hostClockRecovery.shift();
      return;
    }
    hostClock.offsetMs = offsets[1];
    hostClock.resyncSamples.length = 0;
    hostClock.resyncDueAtMs = nowMs + CONFIG.net.clockResyncIntervalMs;
    hostClockRecovery.length = 0;
    return;
  }
  hostClockRecovery.length = 0;
  updateClockOffset(hostClock, tHost, nowMs);
}

/**
 * Sample Party serverNowMs from any WS control-plane message that carries it.
 * @param {unknown} msg
 */
function maybeSamplePartyClock(msg) {
  if (!msg || typeof msg !== "object") return;
  const serverNowMs = /** @type {{ serverNowMs?: unknown }} */ (msg).serverNowMs;
  if (typeof serverNowMs === "number" && Number.isFinite(serverNowMs)) {
    updatePartyClockOffset(serverNowMs);
  }
}

/**
 * Compact kill-credit / combo tail for host migration (NET-MIG-1).
 * Ages are relative to host tHost so a new host can re-anchor to local now.
 * `sds` names parked Sudden-Death spectator slots (SD-SPECTATOR-WIRE-1) so a
 * promoted host restores the host-local flag instead of inferring it from
 * scores/poses. It rides the JSON tail — no binary format change.
 * @param {number} tHost
 * @returns {{ h: number[][], s: number[], c: number[][], sds?: number[] } | null}
 */
function buildAttributionWire(tHost) {
  const hitWindowMs = CONFIG.scoring?.hitWindowMs ?? 3000;
  const hits = GameState.getLastHitBy();
  const allCarts = getAllCarts();
  /** @type {number[][]} */
  const h = [];
  if (hits && typeof hits.forEach === "function") {
    hits.forEach((hit, victimSlot) => {
      if (!hit) return;
      const ageMs = tHost - (hit.timestamp || 0);
      // A Night Shift flight can outlast normal credit. Only carry the exact
      // launch hit while the host still holds it. A newer hit wins immediately.
      const inFlight = allCarts?.[victimSlot]?.fanLaunchHit === hit;
      if (!(ageMs >= 0) || ageMs > (inFlight ? FAN_PERIOD_MS : hitWindowMs)) return;
      const row = [
        Number(victimSlot) | 0,
        Number(hit.attackerSlotIndex) | 0,
        hit.wasCritical ? 1 : 0,
        Math.round((Number(hit.impactSpeed) || 0) * 10) / 10,
        hit.fromPodium ? 1 : 0,
        Math.round(ageMs),
      ];
      if (inFlight) row.push(1);
      h.push(row);
    });
  }

  const scoreAt = GameState.getLastScoringHitAt?.() ?? {};
  /** @type {number[]} */
  const s = [0, 1, 2, 3].map((i) => {
    const ts = Number(scoreAt[i]) || 0;
    if (!(ts > 0)) return 0;
    return Math.max(0, Math.round(tHost - ts));
  });

  /** @type {number[][]} */
  const c = [];
  const nowPerf = performance.now();
  /** @type {number[]} */
  const sds = [];
  if (allCarts) {
    for (let i = 0; i < allCarts.length; i += 1) {
      const cart = allCarts[i];
      const tier = cart?.comboTier | 0;
      if (tier <= 0) continue;
      const remainMs = Math.max(0, Math.round((cart.comboExpiryMs || 0) - nowPerf));
      if (remainMs <= 0) continue;
      c.push([i, tier, remainMs]);
    }
    // * SD-SPECTATOR-WIRE-1: the host-local spectator flag must survive migration,
    // * so the promoted host's copy of a parked cart does not re-fire as a fresh
    // * "SUDDEN DEATH" fall the moment its body is re-enabled.
    for (let i = 0; i < allCarts.length; i += 1) {
      if (allCarts[i]?.isSuddenDeathSpectator) sds.push(i);
    }
  }

  // * Keep the tail alive on spectator-only ticks — sds is the only thing the
  // * promoted host needs even when every hit window / combo has closed.
  if (h.length === 0 && c.length === 0 && s.every((v) => v === 0) && sds.length === 0) return null;
  const wire = { h, s, c };
  if (sds.length > 0) wire.sds = sds;
  return wire;
}

/**
 * Restore open hits / scoring stamps / combos after host promotion.
 * @param {{ h?: unknown[], s?: unknown[], c?: unknown[], sds?: unknown[] } | null} attr
 */
function applyAttributionSnapshot(attr) {
  if (!attr || typeof attr !== "object") return;
  const now = getMonotonicNow();
  const hitWindowMs = CONFIG.scoring?.hitWindowMs ?? 3000;

  if (Array.isArray(attr.h)) {
    const map = new Map();
    const carts = getAllCarts();
    for (const row of attr.h) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const victim = Number(row[0]);
      const attacker = Number(row[1]);
      const ageMs = Number(row[5]);
      if (!Number.isFinite(victim) || victim < 0 || victim > 3) continue;
      if (!Number.isFinite(attacker) || attacker < 0 || attacker > 3) continue;
      const cart = row[6] === 1 ? carts?.[victim] : null;
      if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > (cart ? FAN_PERIOD_MS : hitWindowMs)) continue;
      const hit = {
        attackerSlotIndex: attacker | 0,
        wasCritical: Boolean(row[2]),
        impactSpeed: Number(row[3]) || 0,
        fromPodium: Boolean(row[4]),
        timestamp: now - ageMs,
      };
      map.set(victim | 0, hit);
      // The landing check compares by identity before renewing an off-roof hit.
      if (cart) cart.fanLaunchHit = hit;
    }
    GameState.replaceLastHitBy(map);
  }

  if (Array.isArray(attr.s) && attr.s.length >= 4) {
    /** @type {Record<number, number>} */
    const hits = { 0: 0, 1: 0, 2: 0, 3: 0 };
    for (let i = 0; i < 4; i += 1) {
      const age = Number(attr.s[i]) || 0;
      hits[i] = age > 0 ? now - age : 0;
    }
    GameState.setLastScoringHitAt(hits);
  }

  if (Array.isArray(attr.c)) {
    const allCarts = getAllCarts();
    const nowPerf = performance.now();
    const maxTier = CONFIG.combo?.maxTier ?? 3;
    for (const row of attr.c) {
      if (!Array.isArray(row) || row.length < 3) continue;
      const slot = Number(row[0]) | 0;
      const tier = Math.min(maxTier, Math.max(0, Number(row[1]) | 0));
      const remainMs = Math.max(0, Number(row[2]) || 0);
      const cart = allCarts?.[slot];
      if (!cart || tier <= 0 || remainMs <= 0) continue;
      cart.comboTier = tier;
      cart.comboExpiryMs = nowPerf + remainMs;
      const localIdx = youConnId ? strictSlotIndexForConn(youConnId) : -1;
      if (slot === localIdx) {
        GameState.setLocalCombo(tier, cart.comboExpiryMs);
      }
    }
  }

  // * SD-SPECTATOR-WIRE-1: the host's migration tail names which carts are parked
  // * Sudden Death spectators. Mark them so the fall-loop guard treats them as
  // * inert after promotion — without this a re-enabled remote body re-fires as a
  // * phantom fall (feed row, shatter replay, announcer callout) on the next frame.
  if (Array.isArray(attr.sds)) {
    const allCarts = getAllCarts();
    for (const slot of attr.sds) {
      const idx = Number(slot) | 0;
      if (!Number.isFinite(Number(slot)) || idx < 0 || idx > 3) continue;
      const cart = allCarts?.[idx];
      if (cart) cart.isSuddenDeathSpectator = true;
    }
  }
}

// === TEST HOOKS ===

/**
 * Internal seams for unit tests only — never imported by game code.
 * Exposes the private interpolation buffer so buffer/interp/reconcile math is testable
 * without a live socket. Kept minimal on purpose; do not reach for this in gameplay code.
 */
export const __netcodeTestHooks = {
  bufferState: (serverNowMs, seq, carts) => bufferAuthoritativeState(serverNowMs, seq, carts, hostEpoch),
  resetNetState: () => {
    clearHostPresentRetry();
    clearHostAwayRetry();
    stopHostSendLoop();
    partySocket = null;
    connectedRoom = null;
    netStateBuffer = [];
    lastCartsCache = null;
    lastCartsCacheIsSpawn = false;
    lastAttributionCache = null;
    isHost = false;
    hostId = null;
    youConnId = null;
    authoritativeRoomLevelId = null;
    localHostScore = 50;
    weakHostWarnedThisHostship = false;
    netSlots = [];
    netJoinOrder = [];
    lastSlotsFingerprint = "";
    lastSlotsServerMs = 0;
    recentConnectionEvents.clear();
    peerReconnectNotBeforeMs.clear();
    peerReconnectAttemptCountByConnId.clear();
    resetClockState(partyClock);
    resetClockState(hostClock);
    hostLastProcessedInputSeq = new Map();
    remoteInputQueuesByConnId = new Map();
    remoteInputsByConnId = new Map();
    remoteNitroLatchedByConnId = new Map();
    hostInputTimingByConnId.clear();
    pendingInputs = [];
    resetSnapshotTiming();
    inputSeq = 0;
    recentHostFallByVictim.clear();
    recentHostCollisionFxByPair.clear();
    seenFallPresentationEids.clear();
    seenCollisionPresentationEids.clear();
    seenSpillPresentationEids.clear();
    recentOptimisticSpillBySlot.clear();
    getAllCartsRefFn = null;
    sparseCartHoleConsecutiveTicks.clear();
    sparseCartHoleWarned.clear();
  },
  /** SNAP-SPARSE-1: targeted reset so a suite can drive holes without cross-case leakage. */
  resetSparseHoleStateForTest: () => {
    sparseCartHoleConsecutiveTicks.clear();
    sparseCartHoleWarned.clear();
  },
  flushPendingHostP2PEventsForTest: (connId) => flushPendingHostP2PEvents(connId),
  setPartySocketForTest: (socket) => { partySocket = socket; },
  /** HOST-SNAP-PUMP-1: arm/disarm + frame tick without a live game loop. */
  setGetAllCartsForTest: (fn) => {
    getAllCartsRefFn = typeof fn === "function" ? fn : null;
  },
  startHostSendLoopForTest: () => startHostSendLoop(),
  stopHostSendLoopForTest: () => stopHostSendLoop(),
  tickHostSendFromFrameForTest: () => tickHostSendFromFrame(),
  /** SNAP-SPARSE-1: direct hostSendTick (opts pass through) for force-flush coverage. */
  hostSendTickForTest: (opts) => hostSendTick(opts),
  isHostSendLoopArmedForTest: () => hostSendLoopArmed,
  /** HOST-CAP-1 seams: join-time score + weak-host toast latch. */
  setLocalHostScoreForTest: (score) => {
    localHostScore = typeof score === "number" && Number.isFinite(score) ? score : 50;
  },
  getWeakHostWarnedForTest: () => weakHostWarnedThisHostship,
  maybeWarnWeakHostForTest: () => maybeWarnWeakHost(),
  setAuthorityModeForTest: (nextIsHost) => setAuthorityMode(nextIsHost),
  getBufferLength: () => netStateBuffer.length,
  /** RING-ALIAS-1: read-only buffer view so tests can assert entry contents/aliasing. */
  getBufferEntriesForTest: () => netStateBuffer,
  findSnapshotPair: (t) => findSnapshotPair(t),
  pruneConsumedSnapshots: (beforeIndex) => pruneConsumedSnapshots(beforeIndex),
  updateServerClockOffset: (serverNowMs, nowMs) => updateHostClockOffset(serverNowMs, nowMs),
  updatePartyClockOffset: (serverNowMs, nowMs) => updatePartyClockOffset(serverNowMs, nowMs),
  getServerClockOffset: () => hostClock.offsetMs,
  getHostClockOffset: () => hostClock.offsetMs,
  getPartyClockOffset: () => partyClock.offsetMs,
  getClockResyncDueAtMs: () => hostClock.resyncDueAtMs,
  getLastAttributionCache: () => lastAttributionCache,
  setLastAttributionCache: (attr) => { lastAttributionCache = attr; },
  applyAttributionSnapshot: (attr) => applyAttributionSnapshot(attr),
  buildAttributionWire: (tHost) => buildAttributionWire(tHost),
  // * Drives the exact function wired as P2P onState — proves raw binary/JSON
  // * frames flow through decode → dispatch → buffer without a live DataChannel.
  dispatchP2P: (data, fromConnId) => handleP2PMessage(data, fromConnId),
  // * Drives the exact host-migration branch of the WS dispatcher (see applyHostMigration).
  applyHostMigration: (msg) => applyHostMigration(msg),
  getHostEpoch: () => hostEpoch,
  setHostIdForTest: (id) => { hostId = id; },
  setConnectedRoomForTest: (room) => { connectedRoom = room; },
  getConnectedRoomForTest: () => connectedRoom,
  isPlausibleTHostForTest: (t) => isPlausibleTHost(t),
  // * Signaling-flow validation: set host authority state, then call the exact helper
  // * the slots handler uses so tests can assert the host opens offers to the right peers.
  setHostStateForTest: ({ isHost: h, youConnId: y, netSlots: s }) => {
    if (h !== undefined) isHost = h;
    if (y !== undefined) youConnId = y;
    if (s !== undefined) netSlots = s;
  },
  /** FRIENDS-LOBBY-ORDER-1: HUD tests set connect order without a live socket. */
  setJoinOrderForTest: (ids) => {
    netJoinOrder = sanitizeJoinOrder(ids);
  },
  adoptJoinOrderFromWireForTest: (raw, opts) => adoptJoinOrderFromWire(raw, opts),
  /** DIFF-FRIENDS-1: stamp / read room AI latch without a live hello. */
  setAuthoritativeRoomAiDifficultyForTest: (d) => {
    if (d == null) {
      authoritativeRoomAiDifficulty = null;
      return;
    }
    adoptAuthoritativeRoomAiDifficulty(d);
  },
  getAuthoritativeRoomAiDifficultyForTest: () => authoritativeRoomAiDifficulty,
  /** FRIENDS-LEVEL-1: stamp / read room level latch directly, without going through
   * adoptAuthoritativeRoomLevel (which also writes settingsStore) — tests need to
   * pre-stamp a latch value that DIFFERS from the store to prove the store wins. */
  setAuthoritativeRoomLevelForTest: (id) => {
    authoritativeRoomLevelId = id == null ? null : id;
  },
  getAuthoritativeRoomLevelForTest: () => getAuthoritativeRoomLevelId(),
  isFriendsHostHello: (mode, msgHostId, msgYouConnId) => isFriendsHostHello(mode, msgHostId, msgYouConnId),
  /** Cap-61 unit seam: countdown hold predicate (hello + MSG.round). */
  shouldHoldNonHostCountdownPhase: (newPhase, clientIsHost) =>
    shouldHoldNonHostCountdownPhase(newPhase, clientIsHost),
  /** COUNTDOWN-HOST-STAMP-1: skip host countdown stamp while host clock is unlocked. */
  applyIncomingCountdownStartedAtMs: (ms, clientIsHost) =>
    applyIncomingCountdownStartedAtMs(ms, clientIsHost),
  getHostClockSamplesForTest: () => hostClock.samples,
  setIsSessionPlayReadyForTest: (fn) => {
    registerCallbacks({ isSessionPlayReady: typeof fn === "function" ? fn : () => true });
  },
  ensureHostPeerConnections: () => ensureHostPeerConnections(),
  maintainHostPeerConnections: () => maintainHostPeerConnections(),
  clearPeerReconnectCooldowns: () => peerReconnectNotBeforeMs.clear(),
  // * Input jitter / ackSeq contract (host path).
  handleRemoteClientInput: (input, fromConnId, seq) => handleRemoteClientInput(input, fromConnId, seq),
  drainRemoteInputJitterBuffers: () => drainRemoteInputJitterBuffers(),
  getHostLastProcessedInputSeq: (connId) => hostLastProcessedInputSeq.get(connId) || 0,
  getRemoteInputQueueLength: (connId) => remoteInputQueuesByConnId.get(connId)?.length ?? 0,
  getHostInputTimingForTest: (connId) => {
    const timing = hostInputTimingByConnId.get(connId);
    return timing ? {
      queue: summarizeLatency(timing.queue),
      active: summarizeLatency(timing.active),
    } : null;
  },
  getRemoteNitroLatched: (connId) => remoteNitroLatchedByConnId.get(connId),
  getInputCounters: () => ({ ...__dbgInputCounters }),
  /** Push synthetic pending prediction frames (non-host history). */
  /** 2e: host-domain snap gap / silence unit tests. */
  noteSnapshotArrivalForTest: (tHost) => noteSnapshotArrival(tHost),
  resetNetFlowStatsForTest: () => resetNetFlowStats(),
  recordTransportStatsForTest: (stats) => recordTransportStats(stats),
  pushPendingInputForTest: (seq, tClient = performance.now(), input = {}) => {
    pendingInputs.push({
      seq,
      input: { throttle: 0, steer: 0, nitro: false, hop: false, ...input },
      tClient,
    });
    capPendingInputHistory();
  },
  /** Cap helper used by sampleLocalInputForTick — tests can re-apply after bulk push. */
  capPendingInputsForTest: () => capPendingInputHistory(),
  // * NET-1 rematch spawn reapply (host_spawn mid-arena-swap).
  applyHostSpawnSnapshot: (msg) => applyHostSpawnSnapshot(msg),
  setLastCartsCache: (carts, isSpawn = false) => {
    lastCartsCache = carts;
    lastCartsCacheIsSpawn = Boolean(isSpawn) && carts != null;
  },
  getLastCartsCache: () => lastCartsCache,
  getLastCartsCacheIsSpawn: () => lastCartsCacheIsSpawn,
};

/**
 * Host receives remote client input over the unreliable DataChannel.
 * Frames are queued and applied after a short jitter delay so variable packet
 * timing does not stutter remote carts.
 *
 * **ackSeq contract:** `hostLastProcessedInputSeq` advances only when a frame is
 * *applied* in {@link drainRemoteInputJitterBuffers}, not on wire receive. Snapshots
 * advertise that seq so non-hosts prune `pendingInputs` only after the host has
 * actually simulated the input (avoids ~jitterBufferMs systematic mis-acks).
 *
 * @param {any} input
 * @param {string} fromConnId
 * @param {number} [seq]
 */
function handleRemoteClientInput(input, fromConnId, seq) {
  if (!isHost) return;
  if (!fromConnId || !input || typeof input !== "object") return;
  // * INPUT-SEAT-1: defense-in-depth — only seated humans enqueue. Boost/hop already
  // * gate slotIndex >= 0 on drain; orphan maps prune on MSG.slots. Reject early so
  // * unknown/npc/empty peers cannot grow the jitter queue.
  const seatIdx = strictSlotIndexForConn(fromConnId);
  if (seatIdx < 0 || netSlots[seatIdx]?.kind !== "human") return;
  if (netTestOn) __dbgInputCounters.ingest += 1;

  const throttle = Math.max(-1, Math.min(1, Number.isFinite(input.throttle) ? input.throttle : 0));
  const steer = Math.max(-1, Math.min(1, Number.isFinite(input.steer) ? input.steer : 0));
  const nitro = Boolean(input.nitro);
  const hop = Boolean(input.hop);
  if (!Number.isSafeInteger(seq) || seq <= 0) return;
  const seqNum = seq;
  if (seqNum <= (hostLastProcessedInputSeq.get(fromConnId) || 0)) return;

  let queue = remoteInputQueuesByConnId.get(fromConnId);
  if (!queue) {
    queue = [];
    remoteInputQueuesByConnId.set(fromConnId, queue);
  }
  // The DataChannel is unordered. Keep unacknowledged frames in sequence order
  // so earlier action edges survive the jitter window without replacing newer axes.
  const insertAt = queue.findIndex((frame) => frame.seq >= seqNum);
  if (insertAt >= 0 && queue[insertAt].seq === seqNum) return;
  queue.splice(insertAt < 0 ? queue.length : insertAt, 0, {
    seq: seqNum,
    throttle,
    steer,
    nitro,
    hop,
    t: performance.now(),
  });
  const maxQ = CONFIG.net.inputJitterQueueMax ?? 24;
  while (queue.length > maxQ) queue.shift();
}

/**
 * Applies remote input frames whose age exceeds the jitter buffer delay.
 * Nitro/hop edges fire when each frame is applied (not on wire arrival), so a
 * burst of frames in one drain does not drop intermediate hops.
 * Advances per-peer ackSeq only for applied frames (see handleRemoteClientInput).
 */
function drainRemoteInputJitterBuffers() {
  if (!isHost) return;
  if (netTestOn) __dbgInputCounters.drainCalls += 1;
  // * INPUT-LOCK-1: lobby/countdown/podium must not start remote charges or hops,
  // * and must not refresh the applied map. Drop ready-or-not frames so a
  // * leftover nitro:true cannot fire on the first running drain.
  if (GameState.getRoundState().phase !== "running") {
    for (const queue of remoteInputQueuesByConnId.values()) {
      if (queue) queue.length = 0;
    }
    return;
  }
  const now = performance.now();
  const delay = CONFIG.net.inputJitterBufferMs ?? 40;
  const allCarts = getAllCarts();

  for (const [connId, queue] of remoteInputQueuesByConnId) {
    if (!queue || queue.length === 0) continue;

    // * Drain every frame past the jitter delay in one pass (catch-up after hitch/burst).
    // * Continuous axes take the last sample; held nitro uses the latest drained frame so
    // * releasing boost at the end of a burst triggers release immediately.
    // * Rising-edge + hop still fire per frame.
    let lastThrottle = 0;
    let lastSteer = 0;
    let nitroLast = false;
    let appliedAny = false;
    while (queue.length > 0 && queue[0].t <= now - delay) {
      const applied = queue.shift();
      if (netTestOn) __dbgInputCounters.drainApplied += 1;
      appliedAny = true;

      let timing = hostInputTimingByConnId.get(connId);
      if (!timing) {
        timing = { queue: createLatencyAccumulator(), active: createLatencyAccumulator() };
        hostInputTimingByConnId.set(connId, timing);
      }
      const queueAgeMs = now - applied.t;
      recordLatency(timing.queue, queueAgeMs);
      if (isActiveInput(applied)) recordLatency(timing.active, queueAgeMs);

      if (applied.seq > 0) {
        const existingSeq = hostLastProcessedInputSeq.get(connId) || 0;
        hostLastProcessedInputSeq.set(connId, Math.max(existingSeq, applied.seq));
      }

      lastThrottle = applied.throttle;
      lastSteer = applied.steer;
      nitroLast = Boolean(applied.nitro);

      const was = remoteNitroLatchedByConnId.get(connId) || false;
      if (!was && applied.nitro && allCarts && triggerRamBoostRef) {
        const slotIndex = strictSlotIndexForConn(connId);
        if (slotIndex >= 0) {
          const cart = allCarts[slotIndex];
          if (cart) triggerRamBoostRef(cart, now);
        }
      }
      remoteNitroLatchedByConnId.set(connId, Boolean(applied.nitro));

      if (applied.hop && allCarts && triggerHopRef) {
        const slotIndex = strictSlotIndexForConn(connId);
        if (slotIndex >= 0) {
          const cart = allCarts[slotIndex];
          if (cart) triggerHopRef(cart, now);
        }
      }
    }
    if (appliedAny) {
      // * Use the latest frame's held nitro state so releasing boost at the end of a burst
      // * triggers release immediately instead of staying latched true.
      remoteInputsByConnId.set(connId, {
        throttle: lastThrottle,
        steer: lastSteer,
        nitro: nitroLast,
        lastAppliedMs: now,
      });
      remoteNitroLatchedByConnId.set(connId, nitroLast);
    }
    // * No ready frames yet — keep last applied continuous input (map already holds it)
    // * unless the apply-silence sweep below zeros it.
  }

  // * REMOTE-INPUT-STALE-1: a hidden/dead peer stops sending; empty-queue persistence
  // * would otherwise drive the last throttle/steer/nitro forever. Zero in place so
  // * applyArcadeControls still runs (release edge / coast). Do not touch the nitro
  // * latch — clearing it re-arms the drain rising edge and double-boosts on return.
  // * Do not touch hostLastProcessedInputSeq — ackSeq advances only on applied frames.
  // * Skip conns that still have queued frames (late packet sitting in the jitter delay).
  const staleMs = CONFIG.net.remoteInputStaleMs ?? 300;
  for (const [connId, entry] of remoteInputsByConnId) {
    if (!entry) continue;
    const pending = remoteInputQueuesByConnId.get(connId);
    if (pending && pending.length > 0) continue;
    const appliedAt = entry.lastAppliedMs;
    if (Number.isFinite(appliedAt) && now - appliedAt <= staleMs) continue;
    remoteInputsByConnId.set(connId, {
      throttle: 0,
      steer: 0,
      nitro: false,
      lastAppliedMs: now,
    });
  }
}

function handleP2PMessage(data, fromConnId) {
  // * Only the current host is authoritative for snapshots/events. WebRTC is
  // * unordered/unreliable and the WS host_migrated arrives on a separate transport,
  // * so a pre-migration packet can still fire on the event loop after we've bumped
  // * the epoch and cleared the buffer. Reject by source connId — the stale old-host
  // * channel no longer matches hostId — so it can't poison the freshly-cleared buffer.
  if (fromConnId && hostId && fromConnId !== hostId) {
    netFlowStats.ringRejectsStaleSource += 1;
    return;
  }
  if (data instanceof ArrayBuffer) {
    const decoded = decodeHostStateSnapshot(data);
    if (decoded) {
      handleRemoteP2PMessage(decoded);
    }
  } else {
    handleRemoteP2PMessage(data);
  }
}

function handleRemoteP2PMessage(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  if (data.type === MSG.hostTransform) {
    handleRemoteHostState(data);
  } else if (data.type === MSG.spill) {
    handleRemoteSpill(data);
  } else if (data.type === MSG.koConfirm) {
    const localSlotIdx = strictSlotIndexForConn(youConnId);
    if (
      Number.isInteger(data.victimSlotIndex)
      && Number.isInteger(data.attackerSlotIndex)
      && data.attackerSlotIndex === localSlotIdx
    ) {
      callbacks.onLocalKoConfirm(data.victimSlotIndex);
    }
  } else if (data.type === MSG.directive) {
    // * Living Store directive start — apply the same modifiers locally.
    callbacks.applyRemoteDirective(data);
  } else if (data.type === MSG.spillBonus) {
    // * Presentation only — host already scored; local host uses onSpillBonusAward.
    callbacks.onSpillBonusPresentation?.(data);
  }
}

function handleRemoteSpill(msg) {
  const carts = getAllCarts();
  const idx = Number(msg.slotId);
  if (!Number.isInteger(idx) || idx < 0 || !carts || idx >= carts.length) return;
  const cart = carts[idx];

  // * SPILL-DOUBLE-VFX-1 / NET-PRES-1: drop duplicate wire spill packets by eid.
  const nowFx = performance.now();
  if (typeof msg.eid === "string" && msg.eid.length > 0) {
    if (markPresentationEid(seenSpillPresentationEids, msg.eid, nowFx)) return;
  }

  // * Capture pre-strip fill level for themed basket knockouts (prefer host-stamped wire value).
  let wireFillLevel = null;
  if (typeof msg.fillLevel === "number" && Number.isFinite(msg.fillLevel)) {
    wireFillLevel = Math.max(0, Math.min(3, Math.floor(msg.fillLevel)));
  } else if (cart && typeof cart.lifeCargoPoints === "number" && Number.isFinite(cart.lifeCargoPoints)) {
    const full = Math.max(1, CONFIG.cargo?.fullScore ?? 8);
    const life = Math.max(0, Math.min(full, cart.lifeCargoPoints));
    wireFillLevel = life <= 0 ? 0 : (life >= full ? 3 : (life / full < 0.5 ? 1 : 2));
  }

  // * Do NOT early return if cart.hasSpilled is true.
  // * The host sends this exactly once. If snap.s arrived first, we still need the VFX.
  // * We only set hasSpilled if it wasn't already, to avoid stepping on respawn logic.
  if (cart && !cart.hasSpilled) cart.hasSpilled = true;
  // * Always despawn basket cargo on the wire spill (hide every bay under the cart).
  if (cart) callbacks.hideCargoBay(cart);
  // * Life-scoped strip + spill announce window (drive surge is the stripped curve).
  callbacks.stripLifeCargo(cart);
  callbacks.armSpillBoost(cart);

  const localSlot = strictSlotIndexForConn(youConnId);
  const isLocalVictim = idx === localSlot;
  const optimisticTime = isLocalVictim ? recentOptimisticSpillBySlot.get(idx) : null;
  const alreadyOptimisticallySpilled = optimisticTime != null && (nowFx - optimisticTime < SPILL_OPTIMISTIC_DEDUPE_MS);

  const wireCount = typeof msg.count === "number" && Number.isFinite(msg.count)
    ? Math.max(0, Math.floor(msg.count))
    : 6;

  if (alreadyOptimisticallySpilled) {
    // * SPILL-DOUBLE-VFX-1: local prediction already fired GroceryPool.triggerSpill ~1 RTT
    // * ago. Consume the optimistic token and skip re-triggering grocery physics/VFX/SFX.
    recentOptimisticSpillBySlot.delete(idx);
  } else if (wireCount > 0 && wireFillLevel !== 0) {
    setPendingSpillEventId(typeof msg.eid === "string" && msg.eid.length > 0 ? msg.eid : null);
    setPendingSpillFillLevel(wireFillLevel);
    callbacks.triggerGrocerySpill(
      String(idx),
      msg.pos,
      msg.quat,
      msg.vel,
      wireCount,
      cart?.cargoBay ?? null,
    );
    setPendingSpillEventId(null);
    setPendingSpillFillLevel(null);
  }

  if (shouldCreditLocalSpill(msg.attackerSlotIndex, localSlot)) {
    noteSpill(idx);
    callbacks.onLocalSpillCredit?.();
  }
}

function handleRemoteHostState(state) {
  if (isHost) return;
  // * Guard tHost to finite epoch bounds + established offset window. A malformed
  // * binary header decodes Float64 to 0 (getSafeFloat64), which must not feed a
  // * garbage offset sample.
  const tHostValid = isPlausibleTHost(state.tHost);
  const hostTime = tHostValid ? state.tHost : getMonotonicNow() - hostClock.offsetMs;
  const seq = typeof state.seq === "number" ? state.seq : -1;
  // * Gate on bufferAuthoritativeState BEFORE mutating caches/clock/attribution/dir so
  // * OOO or duplicate-seq snapshots cannot overwrite newer client state.
  const accepted = bufferAuthoritativeState(hostTime, seq, state.carts, hostEpoch, state.decodeGen);
  if (accepted) {
    if (state.carts && typeof state.carts === "object") {
      lastCartsCache = cloneCartsSnapshot(state.carts);
      lastCartsCacheIsSpawn = false;
    }
    if (tHostValid) {
      updateHostClockOffset(hostTime);
    }
    // * Pass tHost so gap/silence stats are host-domain (2e non-host arrival honesty).
    noteSnapshotArrival(tHostValid ? hostTime : 0);
    // * Kill-credit / combo ages for host promotion (NET-MIG-1). Mirror host truth
    // * every snapshot: the host omits `attr` once all hit windows/combos close, so
    // * absent means EMPTY — holding the last non-empty value would resurrect
    // * minutes-old kill credit on promote (applyAttributionSnapshot re-anchors the
    // * cached ages to promote-time now).
    lastAttributionCache = (state.attr && typeof state.attr === "object") ? state.attr : null;
    // * Directive self-heal: if the host has an active window this client doesn't
    // * (lost one-shot, mid-window join), apply it with the remaining duration.
    // * applyRemoteDirective no-ops when the same directive is already active.
    if (state.zone) callbacks.applyZoneWireState(state.zone);
    if (state.dir && state.dir.id) {
      callbacks.applyRemoteDirective({ id: state.dir.id, durationMs: state.dir.r });
    }
  }
  // * NET-PRES-1: collisions[] and falls[] ride unordered DC and replay (eid-deduped)
  // * even when seq rejects the pose buffer.
  if (Array.isArray(state.collisions)) {
    for (const ev of state.collisions) {
      replayHostCollisionFx(ev, callbacks);
    }
  }
  if (Array.isArray(state.falls)) {
    for (const ev of state.falls) {
      processHostFallEvent(ev, state.carts);
    }
  }
}

export function getPendingInputs() {
  return pendingInputs;
}

/**
 * Bound retained prediction history without changing the separate Rapier replay budget.
 * Dropping here means the host acknowledgement exceeded the supported history window,
 * so count it as true input-history loss for F8 evidence.
 * @returns {number}
 */
function capPendingInputHistory() {
  const configuredMax = Math.floor(Number(CONFIG.net.predictionPendingInputsMax) || 0);
  const pendingMax = Math.max(1, configuredMax || 120);
  let dropped = 0;
  while (pendingInputs.length > pendingMax) {
    pendingInputs.shift();
    dropped += 1;
  }
  netFlowStats.predictionHistoryDrops += dropped;
  return dropped;
}

export function prunePendingInputs(ackSeq, { recordAck = true } = {}) {
  const ack = Number(ackSeq);
  if (
    recordAck
    && Number.isFinite(ack)
    && ack > netFlowStats.inputAckLastSeq
  ) {
    let newestAcked = null;
    let newestActiveAcked = null;
    for (let index = pendingInputs.length - 1; index >= 0; index -= 1) {
      const candidate = pendingInputs[index];
      if (candidate.seq <= ack && candidate.seq > netFlowStats.inputAckLastSeq) {
        if (!newestAcked) newestAcked = candidate;
        if (isActiveInput(candidate.input)) {
          newestActiveAcked = candidate;
          break;
        }
      }
    }
    if (newestAcked?.tClient != null && Number.isFinite(newestAcked.tClient)) {
      const ageMs = Math.max(0, performance.now() - newestAcked.tClient);
      recordLatency(netFlowStats.inputAckLatency, ageMs);
    } else {
      // * Ack advanced beyond the retained prediction window. Record the evidence gap
      // * instead of reporting a falsely healthy latency sample.
      netFlowStats.inputAckMissingSamples += 1;
    }
    if (newestActiveAcked?.tClient != null && Number.isFinite(newestActiveAcked.tClient)) {
      recordLatency(
        netFlowStats.inputAckActiveLatency,
        Math.max(0, performance.now() - newestActiveAcked.tClient),
      );
    }
    netFlowStats.inputAckLastSeq = ack;
  }
  pendingInputs = pendingInputs.filter(item => item.seq > ackSeq);
}

export function getLatestSnap() {
  pruneAliasedDecodedSnapshots();
  return netStateBuffer.length > 0 ? netStateBuffer[netStateBuffer.length - 1] : null;
}
