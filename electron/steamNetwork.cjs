"use strict";

const { isUint8Array } = require("node:util").types;

const LIMIT = 4;
const TIMEOUT_MS = 15_000;
const RESERVATION_MS = 30_000;
const MAX_BYTES = 64 * 1024;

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

function validPacket(lane, payload) {
  if (!isUint8Array(payload) || !payload.byteLength || payload.byteLength > MAX_BYTES) return false;
  if (lane === "input") return payload.byteLength === 32;
  return lane === "state" || lane === "event" || lane === "control";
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
 * Packet epochs travel with the bytes. Never stamp received data with today's
 * epoch or infer join order from the local order of Steam callbacks.
 */
function createSteamNetwork({ provider, emit, build, protocol } = {}) {
  if (!provider) return null;
  const { localId } = provider;
  if (!validId(localId) || !Number.isSafeInteger(protocol) || protocol < 1 ||
      typeof build !== "string" || !build.trim() || typeof emit !== "function") {
    throw new Error("Invalid Steam networking configuration");
  }
  let active = null;

  function leave() {
    const old = active;
    active = null;
    if (!old) return;
    clearTimeout(old.timer);
    old.cancel?.(new Error("Steam lobby request cancelled"));
    release(old.session);
  }

  function receive(op, event) {
    if (active !== op || !op.session || event?.lobbyId !== op.lobbyId) return;
    const { lobbyId, epoch, members } = op;
    if (event.type === "packet") {
      const { from, lane, payload } = event;
      if (!op.open || event.epoch !== epoch || from === localId ||
          !members.includes(from) || !validPacket(lane, payload)) return;
      emit({ type: "packet", lobbyId, epoch, from, lane, payload: new Uint8Array(payload) });
      return;
    }
    if (event.type === "members") {
      if (!Number.isSafeInteger(event.epoch) || event.epoch <= epoch) return;
      if (validMembers(event.members, localId)) {
        op.epoch = event.epoch;
        op.members = event.members.slice();
        if (op.open) emit({ type: "members", lobbyId, epoch: op.epoch, members: op.members.slice() });
        return;
      }
      // Revocation or an invalid authoritative roster must stop all peer traffic.
    } else if (event.type !== "closed") return;
    leave();
    if (op.open) emit({ type: "closed", lobbyId });
  }

  async function connect(op, kind, room) {
    const filters = { kind, build, protocol, limit: LIMIT, ...(room ? { room } : {}) };
    const matches = entry => validId(entry?.lobbyId) && entry.kind === kind &&
      entry.build === build && entry.protocol === protocol && roomKind(entry.room) === kind &&
      (!room || entry.room === room);
    const choices = [];
    if (room || kind === "quickplay") {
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
        if (pending?.type === "closed") return;
        if (event?.type === "closed" || (event?.type === "members" &&
            Number.isSafeInteger(event.epoch) && event.epoch > (pending?.epoch ?? 0))) {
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
      if (!session) continue;
      op.session = session;
      if (!matches(session) || (choice && (choice.lobbyId !== session.lobbyId || choice.room !== session.room)) ||
          !validMembers(session.members, localId) || !Number.isSafeInteger(session.epoch) || session.epoch < 1 ||
          typeof session.send !== "function" || typeof session.leave !== "function") {
        throw new Error("Invalid Steam lobby");
      }
      op.lobbyId = session.lobbyId;
      op.room = session.room;
      op.epoch = session.epoch;
      op.members = session.members.slice();
      if (pending) receive(op, pending);
      return;
    }
    throw new Error("Steam room unavailable");
  }

  async function acquire(kind, room) {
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
      const op = active?.room === room ? active : await acquire(kind, room);
      if (active !== op) throw new Error("Steam lobby changed");
      clearTimeout(op.timer);
      op.open = true;
      return { localId, lobbyId: op.lobbyId, epoch: op.epoch, members: op.members.slice() };
    },
    send(to, lane, payload, epoch, lobbyId) {
      const op = active;
      if (!op?.open || epoch !== op.epoch || (lobbyId !== undefined && lobbyId !== op.lobbyId) ||
          to === localId || !op.members.includes(to) || !validPacket(lane, payload)) return false;
      try {
        return op.session.send({ to, lane, payload: new Uint8Array(payload), epoch,
          reliable: lane === "control" || lane === "event" }) === true;
      } catch {
        return false;
      }
    },
    leave,
  };
}

module.exports = { createSteamNetwork };
