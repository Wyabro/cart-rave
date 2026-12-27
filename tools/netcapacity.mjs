#!/usr/bin/env node
// node tools/netcapacity.mjs (Node 26). No network, clock sleeps or credentials.
// Each region gets a separate in-memory SQLite database. Only the SQL cursor
// interface is adapted. Room selection and occupancy use the production class.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { HOLD_MS, RoomDirectory } from "../party/matchDirectory.ts";
import { encodeHostStateSnapshot, decodeHostStateSnapshot } from "../src/netcode/binary.js";
import { isQuickplayRoom, MATCH_REGIONS, quickplayRegion } from "../shared/roomCodes.js";

const sizes = [1_000, 5_000, 10_000, 20_000];
const seats = 4;

function makeRegion(region) {
  const db = new DatabaseSync(":memory:");
  const directory = new RoomDirectory({
    exec(query, ...bindings) {
      const rows = db.prepare(query).all(...bindings);
      return { toArray: () => rows };
    },
  });
  return { region, db, directory, rooms: new Map() };
}

function databaseBytes({ db }) {
  return db.prepare("PRAGMA page_count").get().page_count *
    db.prepare("PRAGMA page_size").get().page_size;
}

function exercise(players, regionNames) {
  const pools = regionNames.map(makeRegion);
  const started = performance.now();
  let now = 1_800_000_000_000;
  const timings = [];
  const count = () => pools.reduce((n, p) => n + p.directory.count(now), 0);

  function reserve({ region, directory, rooms }) {
    const start = performance.now();
    const room = directory.reserve(region, now);
    timings.push(performance.now() - start);
    assert.ok(isQuickplayRoom(room) && quickplayRegion(room) === region, room);
    const occupancy = (rooms.get(room) ?? 0) + 1;
    assert.ok(occupancy <= seats, `Overbooked ${room} at ${now}`);
    rooms.set(room, occupancy);
  }

  function reportAll(occupancy) {
    for (const { directory, rooms } of pools) {
      for (const room of rooms.keys()) {
        rooms.set(room, occupancy);
        directory.report(room, occupancy, occupancy, now);
      }
    }
  }

  try {
    // All arrivals precede the first seat report. Every region receives a
    // multiple of four so the packing assertion has no partial-room exception.
    for (let i = 0; i < players; i++) reserve(pools[Math.floor(i / seats) % pools.length]);
    const burstMs = performance.now() - started;
    const roomCount = pools.reduce((n, p) => n + p.rooms.size, 0);
    assert.equal(roomCount, players / seats, "Burst opened unnecessary rooms");
    assert.equal(count(), 0, "Reservations appeared as playing humans");
    now += 1_000;
    reportAll(seats);
    assert.equal(count(), players);
    const sqliteBytes = pools.reduce((n, p) => n + databaseBytes(p), 0);

    // One departure per room. Every replacement must reuse an actual vacancy.
    now += 1_000;
    reportAll(seats - 1);
    assert.equal(count(), players - roomCount);
    for (const pool of pools) {
      const vacancies = pool.rooms.size;
      for (let i = 0; i < vacancies; i++) reserve(pool);
      assert.equal(pool.rooms.size, vacancies, "Churn stranded open seats");
    }
    reportAll(seats);
    assert.equal(count(), players);

    // A second surge never reaches the room socket. Held seats must expire
    // without erasing the three players still sending heartbeats.
    now += 1_000;
    reportAll(seats - 1);
    for (const { directory, region, rooms } of pools) {
      const available = new Set(rooms.keys());
      for (let i = 0; i < rooms.size; i++) {
        assert.ok(available.delete(directory.reserve(region, now)), "Duplicate or lost vacancy");
      }
      assert.ok(!rooms.has(directory.reserve(region, now + HOLD_MS - 1)), "Hold expired early");
      // The allocator batches expiry work on a one-second interval.
      for (let i = 0; i < rooms.size; i++) {
        const id = directory.reserve(region, now + HOLD_MS + 1_000);
        assert.ok(rooms.has(id) && !available.has(id), "Expired hold did not reopen a seat");
        available.add(id);
      }
    }
    now += HOLD_MS + 1_000;
    assert.equal(count(), players - roomCount);
    reportAll(seats);
    now += 119_999;
    assert.equal(count(), players, "Heartbeat expired early");
    // Keep one room alive per region as all other rooms disappear silently.
    for (const { directory, rooms } of pools) {
      directory.report(rooms.keys().next().value, seats, seats, now);
    }
    now += 2;
    assert.equal(count(), seats * pools.length, "Stale players remained visible");
    reportAll(0);
    assert.equal(count(), 0, "Empty rooms still counted");

    timings.sort((a, b) => a - b);
    return {
      players, regions: pools.length, roomCount, refilledSeats: roomCount,
      recoveredHolds: roomCount, sqliteBytesAtCapacity: sqliteBytes,
      burstMs: Math.round(burstMs),
      reserveP95Us: Math.round(timings[Math.ceil(timings.length * 0.95) - 1] * 1_000),
      elapsedMs: Math.round(performance.now() - started),
    };
  } finally {
    for (const { db } of pools) db.close();
  }
}

// config.js imports browser-only GPU settings. Read just the configured rate.
const config = readFileSync(new URL("../src/config.js", import.meta.url), "utf8");
const hostHz = Number(config.match(/^\s*hostSendHz:\s*([\d.]+),/m)?.[1]);
assert.ok(hostHz > 0, "Check the configured hostSendHz");
const packet = encodeHostStateSnapshot({ carts: Array.from({ length: seats }, () => ({})) });
assert.equal(decodeHostStateSnapshot(packet).carts.length, seats);
const hostBytesPerSecond = packet.byteLength * hostHz * (seats - 1);
const stages = sizes.flatMap(n => [exercise(n, ["NA"]), exercise(n, MATCH_REGIONS)]);
console.log(JSON.stringify({
  scope: "Offline SQLite, sequential calls at a simulated burst timestamp. No network or Worker performance measurement.",
  node: process.version,
  processPeakRssKiB: process.resourceUsage().maxRSS,
  stages,
  baseSnapshotEstimate: {
    excludes: "Guest input, event tails, extra sends, network overhead and relay charges",
    packetBytes: packet.byteLength, hostHz, guestsPerRoom: seats - 1, hostBytesPerSecond,
    aggregate: sizes.map(players => ({ players, bytesPerSecond: hostBytesPerSecond * players / seats })),
  },
}, null, 2));
