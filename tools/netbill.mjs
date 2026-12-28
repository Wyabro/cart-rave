#!/usr/bin/env node
// Offline sensitivity model. Run node tools/netbill.mjs [--active 0.05 --relay 0.2 --json].
// Cloudflare Workers Paid (USD, Dec 2026), with unused account allowances.
// https://developers.cloudflare.com/durable-objects/platform/pricing/
// https://developers.cloudflare.com/workers/platform/pricing/
// https://developers.cloudflare.com/observability/pricing/
// https://developers.cloudflare.com/realtime/sfu/platform/pricing/
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { encodeInputFrame } from "../src/netcode/inputFrame.js";
import { DESKTOP_SESSION_SAMPLE_PERCENT } from "../src/analytics/sampling.js";
import { MSG } from "../shared/protocol.js";
import { encodeHostStateSnapshot } from "../src/netcode/binary.js";

const month = 30 * 86400;
const defaults = {
  desktopSample: DESKTOP_SESSION_SAMPLE_PERCENT / 100, players: 20000, seats: 4, sessionMinutes: 30, active: 0.03, relay: 0.10, overhead: 0.4,
  roomWrites: 1, compactShare: 1, invocationSample: 0, logBytes: 1000, customLogsPerCall: 0.001,
};
const assumptions = [
  "Default uses always-connected rooms. Hibernation is a separate experiment.",
  "The desktop sample covers complete sessions. Browser and legacy rows keep all routine events.",
  "Steam target moves all multiplayer to Steam. The Cloudflare estimate excludes Steam costs, errors and manual captures.",
  "30 days of steady Quickplay. One host per room. One reservation, upgrade and exit per session.",
  "Each 180 s cycle includes two events per sampled player across one or two batches, including session events.",
  "Guests receive four-cart snapshots at 40 Hz and send inputs at 60 Hz continuously. Legacy peers use the sampled JSON format.",
  "Relay is the fraction of guest traffic via TURN. Compact share is the fraction on compatible hosts and guests.",
  "Overhead is based on the original payload and held fixed for both builds since packet counts do not change.",
  "With hibernation, Active is the fraction of room wall time billed. Room writes budget one fallback write per room per cycle. Normal room state stays in socket attachments.",
  "Invocation logs assume one per call and, with hibernation, per inbound message before sampling.",
  "Before logs every invocation. Custom logs remain billable. Assumes seven-day retention and 2 ms CPU per HTTP request.",
  "Excludes idle menu traffic, exceptional spikes, auxiliary object duration, taxes and storage above 5 GB.",
  "Fractions, session length, CPU, checkpoint counts and log volumes are estimates. Replace with live metrics.",
];
const snapshotBytes = encodeHostStateSnapshot({ carts: Array.from({ length: 4 }, () => ({})) }).byteLength;
const sample = {
  type: MSG.clientInput, seq: 6955, tClient: 120050.3500000143,
  input: { throttle: 1, steer: -0.12312624, nitro: false, hop: false },
};
const jsonBytes = Buffer.byteLength(JSON.stringify(sample));
const compactBytes = encodeInputFrame(sample).byteLength;
const excess = (used, included) => Math.max(0, used - included);
// Durable Objects round overages up to whole billing units.
const units = (used, included) => Math.ceil(excess(used, included) / 1e6);

export function monthlyBill(overrides = {}, { legacy = false, batches = 1, hibernate = false, steam = false, desktop = steam } = {}) {
  const opts = { ...defaults, ...overrides };
  for (const [key, value] of Object.entries(opts)) {
    if (!Object.hasOwn(defaults, key) || !Number.isFinite(value) || value < 0) throw Error("Invalid " + key);
  }
  const { players, seats, sessionMinutes, relay, overhead, roomWrites, logBytes, customLogsPerCall } = opts;
  if (!Number.isSafeInteger(players) || !players || !sessionMinutes || seats < 1 || seats > 4 || opts.active > 1 ||
      relay > 1 || opts.desktopSample > 1 || opts.compactShare > 1 || opts.invocationSample > 1 || ![1, 2].includes(batches)) throw Error("Invalid scenario");
  const cloudPlayers = steam ? 0 : players;
  const rooms = Math.ceil(cloudPlayers / seats);
  const sessions = players * month / (sessionMinutes * 60);
  const joins = steam ? 0 : sessions;
  const cycles = month / 180;
  const reports = rooms * month / 45;
  // Sampling is independent of joins, simulation traffic and TURN.
  const sample = desktop && !legacy ? opts.desktopSample : 1;
  const sampledSessions = sessions * sample;
  const events = players * cycles * 2 * sample;
  const uploads = players * cycles * batches * sample;
  // Measured SQLite counters after the 20,000-event history fills. The old
  // session_start lookup also scans that history once per session.
  const analyticsReads = legacy ? uploads * 40000 + events * 4 + sessions * 20000 : events * 5 + sampledSessions;
  const analyticsWrites = legacy ? events * 3 : events + sampledSessions;
  const vacancies = seats < 4 ? rooms : Number(cloudPlayers % 4 !== 0);
  const renewalWrites = reports * (legacy ? 3 : 2) + vacancies * month / 45 * (legacy ? 1 : 2);
  const checkpoints = hibernate ? rooms * cycles * roomWrites : 0;
  // Approximate churn: ticket creation + claim, reservation, departure and arrival reports.
  const writes = analyticsWrites + renewalWrites + checkpoints + joins * 11;
  // 5 s keepalives plus assumed signaling and round messages. Budget one read per wake.
  const messages = cloudPlayers * month / 5 + joins * 12 + rooms * cycles * 4;
  const reads = analyticsReads + reports + joins * 10 + (hibernate ? messages : 0);
  const http = joins * 2 + uploads;
  const calls = joins * 5 + uploads + reports; // reserve in 2 objects, upgrade, 2 reports
  const logsGB = (http + calls + (hibernate ? messages : 0)) * logBytes / 1e9 *
    ((legacy ? 1 : opts.invocationSample) + customLogsPerCall);
  const active = hibernate ? opts.active : 1;
  const compactShare = legacy ? 0 : opts.compactShare;
  const inputBytes = jsonBytes * (1 - compactShare) + compactBytes * compactShare;
  const extraPerSecond = (snapshotBytes * 40 + jsonBytes * 60) * overhead;
  const turnGB = (cloudPlayers - rooms) * month * (snapshotBytes * 40 + inputBytes * 60 + extraPerSecond) * relay / 1e9;
  const usd = {
    duration: units(rooms * month * active * 0.128, 400000) * 12.50,
    requests: units(calls + messages / 20, 1e6) * 0.15,
    reads: units(reads, 25e9) * 0.001,
    writes: units(writes, 50e6),
    workers: 5 + excess(http, 10e6) / 1e6 * 0.30 + excess(http * 2, 30e6) / 1e6 * 0.02,
    logs: excess(logsGB, 50) * 0.25 + excess(logsGB * 7 / 30, 10) * 0.10,
    turn: excess(turnGB, 1000) * 0.05,
  };
  const total = Math.round(Object.values(usd).reduce((sum, n) => sum + n, 0));
  return { rooms, active, sample, inputBytes, turnGB, logsGB, analyticsReads, analyticsWrites, renewalWrites, checkpoints, usd, total };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = Object.fromEntries(Object.keys(defaults).map(k => [k, { type: "string" }]));
  const { values: { json, ...args } } = parseArgs({ options: { ...options, json: { type: "boolean" } } });
  const inputs = { ...defaults };
  for (const [k, v] of Object.entries(args)) inputs[k] = v.trim() ? Number(v) : NaN;
  const scenarios = [
    ["Before", "legacy"], ["Desktop WebRTC", "desktop"], ["WebRTC browser", "web"],
    ["Browser 5k", "web", { players: 5000 }], ["Browser 3 per room", "web", { seats: 3 }],
    ["Browser 25% relay", "web", { relay: 0.25 }], ["Browser direct", "web", { relay: 0 }],
    ["Browser legacy input", "web", { compactShare: 0 }],
    ["Steam target", "steam"], ["Steam all events", "steam", { desktopSample: 1 }], ["Steam target 5k", "steam", { players: 5000 }],
    ["Hibernation", "sleep"], ["Sleep 25% relay", "sleep", { relay: 0.25 }],
    ["Sleep 10% active", "sleep", { active: 0.1 }], ["Sleep 8 writes", "sleep", { roomWrites: 8 }],
    ["Sleep log every call", "sleep", { invocationSample: 1 }],
  ].map(([scenario, mode, params = {}]) => {
    const plan = { legacy: mode === "legacy", hibernate: mode === "sleep", steam: mode === "steam", desktop: mode === "desktop" || mode === "steam" };
    return {
      scenario,
      oneBatch: monthlyBill({ ...inputs, ...params }, plan),
      twoBatches: monthlyBill({ ...inputs, ...params }, { ...plan, batches: 2 }),
    };
  });
  if (json) console.log(JSON.stringify({ assumptions, inputs, jsonBytes, compactBytes, snapshotBytes, scenarios }, null, 2));
  else {
    console.log("Estimated USD per month. Rooms count Cloudflare objects. Steam and sleep are projections.");
    console.table(scenarios.map(({ scenario, oneBatch, twoBatches }) => ({
      scenario, rooms: oneBatch.rooms, "1 batch": oneBatch.total, "2 batches": twoBatches.total,
    })));
    console.log("Desktop WebRTC, one batch. Rounded USD by service", Object.fromEntries(
      Object.entries(scenarios[1].oneBatch.usd).map(([k, n]) => [k, Math.round(n)])));
    console.log({ ...inputs, jsonBytes, compactBytes, snapshotBytes });
    console.log(assumptions.join("\n"));
  }
}
