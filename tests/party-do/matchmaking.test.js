import { PROTOCOL_VERSION } from "../../shared/protocol.js";
import { describe, expect, it } from "vitest";
import { cartRaveStub, requestPath, directoryCount } from "./beaconClient.js";
import { connectAndSeat, openPartyClient } from "./wsClient.js";
import { isQuickplayRoom, quickplayRegion } from "../../shared/roomCodes.js";

async function reserve(kind) {
  const response = await requestPath("/api/match/" + kind, { method: "POST" });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return response.json();
}

describe("regional assignments", () => {
  it("serializes room holds even before its first socket", async () => {
    const stub = cartRaveStub("quickplayNAzzz99");
    const holds = await Promise.all(Array.from({ length: 5 }, () => stub.reserveSeat(false)));
    expect(holds.filter(Boolean)).toHaveLength(4);
    expect(new Set(holds).size).toBe(5);
  });

  it("reserves four seats per room under a simultaneous join burst", async () => {
    const entries = await Promise.all(Array.from({ length: 12 }, () => reserve("quickplay")));
    expect(new Set(entries.map(e => e.room)).size).toBe(3);
    expect(new Set(entries.map(e => e.ticket)).size).toBe(12);
    const clients = [];
    try {
      for (const { room, ticket } of entries) {
        expect(isQuickplayRoom(room)).toBe(true);
        expect(quickplayRegion(room)).toBeTruthy();
        clients.push((await connectAndSeat(room, { ticket })).client);
      }
      for (const room of new Set(entries.map(e => e.room))) {
        expect(await cartRaveStub(room).playingCount()).toBe(4);
      }
      await expect.poll(() => directoryCount(quickplayRegion(entries[0].room))).toBe(12);
      clients[0].close();
      await clients[0].awaitClose();
      await expect.poll(() => directoryCount(quickplayRegion(entries[0].room))).toBe(11);
      const next = await reserve("quickplay");
      expect(next.room).toBe(entries[0].room);
    } finally {
      clients.forEach(client => client.close());
    }
  });

  it("reserves Friends creation exclusively, then accepts a guest and refuses duplicate creation", async () => {
    const { room, ticket } = await reserve("friends");
    expect(room).toMatch(/^[A-Z]{4}[2-9]{4}$/);
    const stub = cartRaveStub(room);
    expect(await stub.reserveSeat(true)).toBeNull();
    const early = await openPartyClient(room);
    expect(await early.awaitClose()).toBe(4004);
    const host = await connectAndSeat(room, { ticket });
    try {
      expect(await stub.reserveSeat(true)).toBeNull();
      const replay = await openPartyClient(room, { ticket });
      expect(await replay.awaitClose()).toBe(4004);
      const guest = await connectAndSeat(room);
      expect(await stub.playingCount()).toBe(2);
      guest.client.close();
    } finally { host.client.close(); }
  });

  it("protects a dropped player's place during fresh joins without delaying a normal departure", async () => {
    const room = "quickplayEUcc221";
    const stub = cartRaveStub(room);
    const players = [];
    try {
      for (let i = 0; i < 4; i++) players.push(await connectAndSeat(room, { clientId: "user-" + i }));
      const guest = players[1].client;
      const { sessionToken } = await guest.awaitType("session_token");
      guest.close(4001, "unexpected disconnect");
      await guest.awaitClose();
      await expect.poll(() => stub.playingCount()).toBe(3);
      expect(await stub.reserveSeat(false)).toBeNull();
      const stranger = await openPartyClient(room);
      await stranger.awaitType("hello");
      stranger.sendJson({ type: "join", v: PROTOCOL_VERSION, clientId: "user-1", sessionToken: "wrong" });
      stranger.sendJson({ type: "color_pick", color: "blue" });
      expect(await stranger.awaitClose()).toBe(4004);
      const back = await connectAndSeat(room, { clientId: "user-1", sessionToken });
      players.push(back);
      expect(await stub.playingCount()).toBe(4);
      back.client.close();
      await back.client.awaitClose();
      await expect.poll(() => stub.playingCount()).toBe(3);
      expect(await stub.reserveSeat(false)).toBeTruthy();
    } finally { players.forEach(p => p.client.close()); }
  });

  it("keeps creation POST-only and directory RPC private", async () => {
    expect((await requestPath("/api/match/quickplay")).status).toBe(405);
    const response = await requestPath("/parties/match-directory/NA/reserve");
    expect(response.status).not.toBe(200);
  });
});
