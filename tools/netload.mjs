/**
 * NET-10K · exercise an isolated local Wrangler room service with real WebSockets.
 * node tools/netload.mjs --port 8899 --players 1000 --rate 100 --hold 30 --churn 10
 * Repeat with 5000, 10000 and 20000. --mode friends creates one room per four.
 * JSON goes to stdout. A missed seat, disconnect or failed recovery fails the run.
 * No TURN requests, WebRTC, gameplay, secrets or remote load targets.
 */
import { randomUUID } from "node:crypto";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { MSG, PROTOCOL_VERSION } from "../shared/protocol.js";
import { PALETTE } from "../shared/palette.js";

const limits = {
  port: [8899, 1024, 65535],
  players: [16, 1, 20000],
  parallel: [24, 1, 256],
  rate: [100, 1, 1000], // player starts per second
  hold: [10, 0, 3600], // seconds after reaching peak
  churn: [10, 0, 100], // percent of seated players to reconnect
  timeout: [10000, 100, 60000], // milliseconds for each HTTP, join or close
};

export function optionsFor(args) {
  const keys = [...Object.keys(limits), "mode"];
  const { values } = parseArgs({ args, options: Object.fromEntries(keys.map(k => [k, { type: "string" }])) });
  const options = { mode: values.mode ?? "quickplay" };
  if (!["quickplay", "friends"].includes(options.mode)) throw new Error("--mode must be quickplay or friends");
  for (const [key, [fallback, min, max]] of Object.entries(limits)) {
    const raw = values[key] ?? String(fallback);
    if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max) {
      throw new Error(`--${key} must be an integer from ${min} to ${max}`);
    }
    options[key] = Number(raw);
  }
  return options;
}

// Keep a stalled runner from turning accumulated timer debt into a large burst.
async function ramp(count, { parallel, rate }, fn) {
  let next = 0, started = 0, release = performance.now();
  async function worker() {
    while (next++ < count) {
      const now = performance.now();
      release = Math.max(release, now);
      const delay = release - now;
      release += 1000 / rate;
      if (delay >= 1) await wait(delay);
      // Index in actual start order, even if the event loop reorders timers.
      await fn(started++);
    }
  }
  await Promise.all(Array.from({ length: Math.min(count, parallel) }, worker));
}

function latency(samples) {
  samples.sort((a, b) => a - b);
  const at = q => samples.length ? Math.round(samples[Math.ceil(q * samples.length) - 1] * 10) / 10 : null;
  return { samples: samples.length, p50: at(.50), p95: at(.95), max: at(1) };
}

// A hello precedes seating. Only the subsequent four-slot roster is proof.
export function localSeat(slots, connId) {
  if (!Array.isArray(slots) || slots.length !== 4) throw new Error("invalid_roster");
  const ids = new Set(), humans = new Set();
  let seat = null;
  for (const slot of slots) {
    if (![0, 1, 2, 3].includes(slot?.slotId) || ids.has(slot.slotId)) throw new Error("invalid_slot");
    ids.add(slot.slotId);
    if (slot.kind === "npc") continue;
    if (slot.kind !== "human" || !slot.connId || humans.has(slot.connId)) throw new Error("invalid_human");
    humans.add(slot.connId);
    if (slot.connId === connId) seat = slot.slotId;
  }
  return seat;
}

export async function runLoad(args) {
  const config = optionsFor(args);
  if (process.env.NODE_USE_ENV_PROXY === "1" || process.execArgv.includes("--use-env-proxy") ||
      /(?:^|\s)--use-env-proxy(?:\s|$)/.test(process.env.NODE_OPTIONS ?? "")) {
    throw new Error("Disable environment proxy routing for this loopback-only test");
  }
  const { port, players, hold, churn, mode, timeout } = config;
  const start = performance.now();
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const claims = new Set(), active = new Set(), failures = {};
  const joinMs = [], matchMs = [], reconnectMs = [];
  let peak = 0, acks = 0, failureCount = 0;
  function fail(code) {
    failures[code] = (failures[code] ?? 0) + 1;
    failureCount++;
  }

  async function reserve() {
    const before = performance.now();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/match/${mode}`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) {
        await res.body?.cancel();
        fail(`match_http_${res.status}`);
        return null;
      }
      const { room, ticket } = await res.json();
      if (typeof room !== "string" || !/^[a-zA-Z0-9]{2,16}$/.test(room) ||
          typeof ticket !== "string" || !ticket || ticket.length > 512) {
        fail("invalid_reservation");
        return null;
      }
      matchMs.push(performance.now() - before);
      return { room, ticket };
    } catch (err) {
      fail(err.name === "TimeoutError" ? "match_timeout" : "match_unreachable");
      return null;
    }
  }

  function connect(player, ticket, before, samples) {
    return new Promise(resolve => {
      const url = new URL(`ws://127.0.0.1:${port}/parties/cart-rave-server/${player.room}`);
      url.searchParams.set("_pk", randomUUID());
      if (ticket) url.searchParams.set("ticket", ticket);
      const socket = new WebSocket(url);
      let connId, claim, pulse, lastAck = 0, stopped = false;
      const deadline = setTimeout(() => stop("seat_timeout"), timeout);
      const closed = new Promise(done => socket.addEventListener("close", event => {
        if (!stopped) stop(`socket_closed_${event.code}`);
        done();
      }, { once: true }));

      function stop(error) {
        if (stopped) return closed;
        stopped = true;
        clearTimeout(deadline);
        clearInterval(pulse);
        if (claim) claims.delete(claim);
        active.delete(player);
        if (error) fail(error);
        if (socket.readyState < WebSocket.CLOSING) socket.close(1000, "load session complete");
        resolve(false);
        return closed;
      }
      function send(type, fields) {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ v: PROTOCOL_VERSION, type, ...fields }));
      }
      player.close = () => stop();
      socket.addEventListener("error", event => {
        const code = event.error?.cause?.code ?? event.error?.code;
        stop(["EMFILE", "ENFILE", "EADDRINUSE", "EADDRNOTAVAIL", "ENOBUFS"].includes(code) ? code : "socket_error");
      });
      socket.addEventListener("open", () => {
        if (stopped) return;
        send(MSG.join, { name: player.name, clientId: player.id, sessionToken: player.token, hostScore: 50 });
        send(MSG.colorPick, { color: PALETTE[0] });
        send(MSG.keepalive, { tClient: performance.now() });
        pulse = setInterval(() => {
          if (lastAck && performance.now() - lastAck > 15000) return stop("keepalive_timeout");
          send(MSG.keepalive, { tClient: performance.now() });
        }, 5000);
      });
      socket.addEventListener("message", event => {
        if (stopped) return;
        let msg;
        try { msg = JSON.parse(event.data); } catch { return stop("invalid_json"); }
        if (msg?.type === MSG.joinRejected) return stop("join_rejected");
        if (msg?.type === MSG.hello) {
          if (msg.v !== PROTOCOL_VERSION || !msg.youConnId) return stop("invalid_hello");
          connId = msg.youConnId;
        }
        if (msg?.type === MSG.sessionToken) player.token = msg.sessionToken;
        if (msg?.type === MSG.slots && connId) {
          let seat;
          try { seat = localSeat(msg.slots, connId); } catch (err) { return stop(err.message); }
          if (claim && claim !== `${player.room}/${seat}`) return stop("lost_seat");
          if (!claim && seat !== null) {
            const key = `${player.room}/${seat}`;
            if (claims.has(key)) return stop("duplicate_seat");
            claims.add(key);
            claim = key;
          }
        }
        if (msg?.type === MSG.keepalive && Number.isFinite(msg.tClient)) {
          lastAck = performance.now();
          acks++;
        }
        if (claim && lastAck && player.token && !active.has(player)) {
          clearTimeout(deadline);
          active.add(player);
          peak = Math.max(peak, active.size);
          samples.push(performance.now() - before);
          resolve(true);
        }
      });
    });
  }

  // Friends creators must seat before their three code-only guests. Share the
  // creator promise so every connection (including guests) uses the same ramp.
  const groups = new Map(), friendRooms = new Set();
  async function join(index) {
    const before = performance.now();
    const player = { id: randomUUID(), name: `Load${index}`, token: "" };
    const group = Math.floor(index / 4);
    if (mode === "friends" && index % 4) {
      player.room = await groups.get(group);
      if (!player.room) return fail("creator_failed");
      return connect(player, null, before, joinMs);
    }
    const match = await reserve();
    if (!match) return null;
    player.room = match.room;
    if (mode === "friends") {
      if (friendRooms.has(match.room)) return fail("duplicate_friends_code");
      friendRooms.add(match.room);
    }
    return await connect(player, match.ticket, before, joinMs) ? player.room : null;
  }

  function closeWithTimeout(player) {
    let timer;
    const missed = new Promise(resolve => {
      timer = setTimeout(() => { fail("close_timeout"); resolve(false); }, timeout);
    });
    return Promise.race([player.close().then(() => true), missed]).finally(() => clearTimeout(timer));
  }

  try {
    await ramp(players, config, index => {
      const joined = join(index);
      if (mode === "friends" && index % 4 === 0) groups.set(index / 4, joined);
      return joined;
    });
    const rampMs = Math.round(performance.now() - start);
    const afterRamp = active.size;
    await wait(hold * 1000);
    const seated = [...active];
    const attempts = Math.round(seated.length * churn / 100);
    await ramp(attempts, config, async index => {
      const player = seated[Math.floor(index * seated.length / attempts)];
      if (!active.has(player)) return fail("lost_before_reconnect");
      const before = performance.now();
      if (await closeWithTimeout(player)) await connect(player, null, before, reconnectMs);
    });

    const finalSeats = active.size;
    const occupancy = new Map();
    for (const { room } of active) occupancy.set(room, (occupancy.get(room) ?? 0) + 1);
    const roomsByPlayers = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const size of occupancy.values()) roomsByPlayers[size]++;
    const rssMiB = Math.round(process.memoryUsage().rss / 1048576);
    const durationMs = Math.round(performance.now() - start);
    const sockets = [...active];
    // A 20k simultaneous disconnect can exhaust the runner's close timeout
    // independently of the measured churn. Drain the remaining clients in batches.
    for (let i = 0; i < sockets.length; i += 48) {
      await Promise.all(sockets.slice(i, i + 48).map(closeWithTimeout));
    }
    return {
      scope: "loopback lobby WebSockets only", config, protocol: PROTOCOL_VERSION,
      passed: !failureCount && afterRamp === players && finalSeats === players && reconnectMs.length === attempts,
      peak, afterRamp, afterHold: seated.length, finalSeats, roomsByPlayers, reconnectAttempts: attempts, keepaliveReplies: acks,
      matchMs: latency(matchMs), joinMs: latency(joinMs), reconnectMs: latency(reconnectMs),
      failureCount, failures, rampMs, durationMs,
      runner: { node: process.version, platform: process.platform, rssMiB,
        maxLoopDelayMs: Math.round(loop.max / 1e6),
        warning: players + attempts >= 16000 ? "Check local ephemeral port and open socket limits before interpreting failures" : null },
    };
  } finally {
    loop.disable();
    for (const player of active) player.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report = await runLoad(process.argv.slice(2));
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 1;
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
