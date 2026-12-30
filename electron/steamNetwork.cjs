"use strict";

const { pack, unpack } = require("./steamWire.cjs");

const LIMIT = 4;
const TIMEOUT_MS = 15_000;
const REJOIN_MS = 30_000;
const HOST_SILENCE_MS = 18_000; // More than three missed five-second keepalive replies.
const RESERVATION_MS = 30_000;
const validEpoch = n => Number.isInteger(n) && n > 0 && n <= 0xffffffff;

// Steam IDs cannot survive a round trip through a JS number. Never convert a
// renderer-provided number back into an apparently authenticated string.
function validId(id) {
  return typeof id === "string" && /^[1-9]\d{0,19}$/.test(id) && BigInt(id) <= 0xffffffffffffffffn;
}

// Only electron/ and dist/ are packaged. Match shared/roomCodes.js.
function roomKind(room) {
  if (typeof room !== "string") return null;
  if (/^quickplay(?:NA|SA|EU|AF|AS|OC)[a-z0-9]{5}$/.test(room)) return "quickplay";
  if (/^[A-Z0-9]{2,16}$/.test(room) && !/^(SOLO|TESTDRIVE|QUICKPLAY)/.test(room)) return "friends";
  return null;
}

function validMembers(members, localId) {
  return Array.isArray(members) && members.length > 0 && members.length <= LIMIT &&
    members.includes(localId) && new Set(members).size === members.length &&
    Array.from(members).every(validId);
}

function release(session) {
  try { session?.leave(); } catch { /* Native teardown must not block local cleanup. */ }
}

/**
 * Main process only. The injected provider supplies an authenticated localId.
 * find(filters) returns lobby descriptors in matchmaking order. join(lobbyId,
 * notify) returns null for a lost last-seat race. create(filters, notify) and
 * successful joins return a fresh session with descriptor, members, epoch,
 * synchronous send(packet) and leave(). Each handle owns its callbacks.
 *
 * The provider must derive packet.from from the authenticated connection and
 * enforce lobby membership before accepting peers. It supplies oldest-first
 * member IDs and one shared increasing epoch on every membership change.
 * Send {to, bytes, reliable}. Receive {type:"packet", lobbyId, from, bytes}.
 * Packet epochs travel with the bytes. Never stamp received data with today's
 * epoch or infer join order from the local order of Steam callbacks.
 * Report "disconnected" for retryable local loss and "closed" for a kick or
 * permanent closure. A dropped remote peer must update the roster instead.
 */
function createSteamNetwork({ provider, emit, build, protocol } = {}) {
  if (!provider) return null;
  const { localId } = provider;
  if (!validId(localId) || !Number.isSafeInteger(protocol) || protocol < 1 || protocol > 65535 ||
      typeof build !== "string" || !build.trim() || typeof emit !== "function") {
    throw new Error("Invalid Steam networking configuration");
  }
  let active = null;
  let recovery = null;
  let sleeping = false;

  function cancelRecovery() {
    clearTimeout(recovery?.retry);
    clearTimeout(recovery?.deadline);
    recovery = null;
  }

  function leave() {
    cancelRecovery();
    dropHandle();
  }

  function dropHandle() {
    const old = active;
    active = null;
    if (!old) return;
    clearTimeout(old.timer);
    clearInterval(old.watch);
    old.cancel?.(new Error("Steam lobby request cancelled"));
    release(old.session);
  }

  function activate(op) {
    op.open = true;
    op.lastHost = performance.now();
    op.watch = setInterval(() => {
      if (active === op && op.members[0] !== localId &&
          performance.now() - op.lastHost >= HOST_SILENCE_MS) recover(op);
    }, 3000);
    op.watch.unref?.();
  }

  function failRecovery(target) {
    if (recovery !== target) return;
    leave();
    emit({ type: "closed", lobbyId: target.lobbyId });
  }

  // A transport interruption may only reopen this authenticated lobby. Never
  // rediscover by room code, create a replacement match or reuse the old host.
  async function attempt(target) {
    if (recovery !== target || sleeping) return;
    const op = {};
    active = op;
    try {
      await connect(op, roomKind(target.room), target.room, target);
    } catch {
      if (active !== op) return;
      const invalid = !!op.session;
      dropHandle();
      if (invalid) return failRecovery(target);
      target.delay = Math.min(4000, target.delay * 2);
      target.retry = setTimeout(() => attempt(target), target.delay);
      return;
    }
    if (active !== op || recovery !== target) return;
    if (op.epoch <= target.epoch || op.members[0] === localId) return failRecovery(target);
    // If the new handle immediately loses its connection, the original
    // deadline still applies. A flapping link must not trap the HUD forever.
    op.rejoinUntil = target.until;
    cancelRecovery();
    activate(op);
    emit({ type: "rejoined", lobbyId: op.lobbyId, epoch: op.epoch, members: op.members.slice() });
  }

  function schedule(target, delay) {
    const now = performance.now();
    target.until ??= now + REJOIN_MS;
    if (now >= target.until) return failRecovery(target);
    target.deadline = setTimeout(() => failRecovery(target), target.until - now);
    target.retry = setTimeout(() => attempt(target), delay);
  }

  function recover(op) {
    const { lobbyId, room, epoch } = op;
    const target = recovery = { lobbyId, room, epoch, delay: 500,
      until: sleeping ? undefined : op.rejoinUntil };
    dropHandle();
    emit({ type: "recovering", lobbyId, epoch });
    if (!sleeping && recovery === target) schedule(target, 500);
  }

  function receive(op, event) {
    if (active !== op || !op.session || event?.lobbyId !== op.lobbyId) return;
    const { lobbyId, epoch, members } = op;
    if (event.type === "packet") {
      const { from, bytes } = event;
      if (!op.open || from === localId || !members.includes(from)) return;
      const packet = unpack(bytes, lobbyId, protocol, epoch);
      if (packet && from === members[0]) {
        op.lastHost = performance.now();
        if (packet.lane === "control") op.rejoinUntil = undefined;
      }
      if (packet) emit({ type: "packet", lobbyId, epoch, from, ...packet });
      return;
    }
    if (event.type === "members") {
      if (!validEpoch(event.epoch) || event.epoch <= epoch) return;
      if (validMembers(event.members, localId)) {
        if (event.members[0] !== members[0]) {
          op.lastHost = performance.now();
          if (event.members[0] === localId) op.rejoinUntil = undefined;
        }
        op.epoch = event.epoch;
        op.members = event.members.slice();
        if (op.open) emit({ type: "members", lobbyId, epoch: op.epoch, members: op.members.slice() });
        return;
      }
      // Revocation or an invalid authoritative roster must stop all peer traffic.
    } else if (event.type === "disconnected" && op.open) {
      return recover(op);
    } else if (event.type !== "closed" && event.type !== "disconnected") return;
    if (recovery) return failRecovery(recovery);
    leave();
    if (op.open) emit({ type: "closed", lobbyId });
  }

  async function connect(op, kind, room, target = null) {
    const filters = { kind, build, protocol, limit: LIMIT, ...(room ? { room } : {}) };
    const matches = entry => validId(entry?.lobbyId) && entry.kind === kind &&
      entry.build === build && entry.protocol === protocol && roomKind(entry.room) === kind &&
      (!room || entry.room === room);
    const choices = [];
    if (target) choices.push(target);
    else if (room || kind === "quickplay") {
      const results = await provider.find(filters);
      if (active !== op) return;
      for (const entry of results) {
        if (matches(entry) && !choices.some(c => c.lobbyId === entry.lobbyId)) choices.push(entry);
        if (choices.length === 8) break;
      }
    }
    // An exact invitation must never create or guess between multiple lobbies.
    if (room && choices.length !== 1) throw new Error("Steam room unavailable or ambiguous");
    if (!room) choices.push(null);
    for (const choice of choices) {
      // One native callback pump can finish the join and change membership
      // before the JS promise resumes. Retain only the newest roster or loss.
      let pending;
      const notify = event => {
        if (active !== op || op.notify !== notify) return;
        if (op.session) return receive(op, event);
        if (pending?.type === "closed" || pending?.type === "disconnected") return;
        if (event?.type === "closed" || event?.type === "disconnected" || (event?.type === "members" &&
            validEpoch(event.epoch) && event.epoch > (pending?.epoch ?? 0))) {
          pending = event;
        }
      };
      op.notify = notify;
      const session = choice
        ? await provider.join(choice.lobbyId, notify)
        : await provider.create(filters, notify);
      if (active !== op) {
        release(session);
        return;
      }
      if (!session) {
        if (target && pending?.type === "closed" && pending.lobbyId === target.lobbyId) return failRecovery(target);
        continue;
      }
      op.session = session;
      if (!matches(session) || (choice && (choice.lobbyId !== session.lobbyId || choice.room !== session.room)) ||
          !validMembers(session.members, localId) || !validEpoch(session.epoch) ||
          typeof session.send !== "function" || typeof session.leave !== "function") {
        throw new Error("Invalid Steam lobby");
      }
      op.lobbyId = session.lobbyId;
      op.room = session.room;
      op.epoch = session.epoch;
      op.members = session.members.slice();
      if (target && pending?.type === "disconnected" && pending.lobbyId === op.lobbyId) {
        op.session = null;
        op.notify = null;
        release(session);
        throw new Error("Steam disconnected during rejoin");
      }
      if (pending) receive(op, pending);
      return;
    }
    throw new Error("Steam room unavailable");
  }

  async function acquire(kind, room) {
    if (sleeping) throw new Error("Steam suspended");
    leave();
    const op = {};
    active = op;
    const cancelled = new Promise((_, reject) => {
      op.cancel = reject;
      op.timer = setTimeout(() => reject(new Error("Steam lobby timed out")), TIMEOUT_MS);
    });
    try {
      await Promise.race([connect(op, kind, room), cancelled]);
      if (active !== op) throw new Error("Steam lobby changed");
      return op;
    } catch (error) {
      if (active === op) leave();
      throw error;
    } finally {
      clearTimeout(op.timer);
      op.cancel = null;
    }
  }

  return {
    suspend() {
      if (sleeping) return;
      sleeping = true;
      if (active?.open) return recover(active);
      if (recovery) {
        recovery.until = undefined;
        clearTimeout(recovery.retry);
        clearTimeout(recovery.deadline);
      }
      dropHandle();
    },
    resume() {
      if (!sleeping) return;
      sleeping = false;
      if (recovery) schedule(recovery, 0);
    },
    async reserve(kind) {
      if (kind !== "friends" && kind !== "quickplay") throw new Error("Invalid Steam lobby type");
      const op = await acquire(kind);
      if (active !== op) throw new Error("Steam lobby changed");
      op.timer = setTimeout(() => { if (active === op) leave(); }, RESERVATION_MS);
      op.timer.unref?.();
      return { room: op.room, ticket: "" };
    },
    async open(room) {
      const kind = roomKind(room);
      if (!kind) throw new Error("Invalid Steam room");
      const op = !recovery && active?.room === room ? active : await acquire(kind, room);
      if (active !== op) throw new Error("Steam lobby changed");
      clearTimeout(op.timer);
      if (!op.open) activate(op);
      return { localId, lobbyId: op.lobbyId, epoch: op.epoch, members: op.members.slice() };
    },
    send(to, lane, payload, epoch, lobbyId) {
      const op = active;
      if (!op?.open || epoch !== op.epoch || (lobbyId !== undefined && lobbyId !== op.lobbyId) ||
          to === localId || !op.members.includes(to)) return false;
      const bytes = pack(op.lobbyId, protocol, epoch, lane, payload);
      if (!bytes) return false;
      try {
        if (op.session.send({ to, bytes,
          reliable: lane === "control" || lane === "event" }) === true) return true;
      } catch { /* Treat native queue failure like a rejected send. */ }
      // Only a guest losing its reliable link to the host should enter recovery.
      // One unresponsive guest must never tear down the host's active session.
      if (active === op && op.epoch === epoch && (lane === "control" || lane === "event") && op.members[0] !== localId) {
        recover(op);
      }
      return false;
    },
    leave,
  };
}

module.exports = { createSteamNetwork };
