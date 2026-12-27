import { afterEach, describe, expect, it, vi } from "vitest";
import { MATCH_REGIONS, isQuickplayRoom, nextQuickplayShard, normalizeRoomCode, quickplayRegion } from "../../shared/roomCodes.js";
import { SeatHolds, assignRoom } from "../../party/matchmaking.ts";
import { HOLD_MS } from "../../party/matchDirectory.ts";
import { reserveRoom } from "../../src/netcode/matchmaking.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("room leases", () => {
  it("persists a pending lease, consumes it once and frees expired seats", () => {
    const data = new Map();
    const storage = {
      get: key => structuredClone(data.get(key)),
      put: (key, val) => data.set(key, structuredClone(val)),
      delete: key => data.delete(key),
    };
    const first = new SeatHolds(storage);
    const a = first.reserve(0, 2, false);
    const b = first.reserve(100, 2, false);
    expect(first.reserve(101, 2, false)).toBeNull();
    const reloaded = new SeatHolds(storage);
    expect(reloaded.count(HOLD_MS - 1)).toBe(2);
    expect(reloaded.claim(HOLD_MS, a)).toBe(false);
    expect(reloaded.claim(HOLD_MS, "constructor")).toBe(false);
    expect(reloaded.claim(HOLD_MS, b)).toBe(true);
    expect(reloaded.claim(HOLD_MS, b)).toBe(false);
    expect(data.size).toBe(0);
    expect(reloaded.reserve(HOLD_MS, 1, true)).toBeNull();
  });

  it("retries a busy Friends code and returns only the confirmed ticket", async () => {
    const rooms = [];
    const ns = {
      idFromName: room => room,
      get: room => ({ reserveSeat: async exclusive => {
        expect(exclusive).toBe(true);
        rooms.push(room);
        return rooms.length === 1 ? null : "confirmed";
      } }),
    };
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValue(0.9);
    const res = await assignRoom(new Request("https://example.com"), { CartRaveServer: ns }, true);
    expect(res.status).toBe(405);
    const ok = await assignRoom(new Request("https://example.com", { method: "POST" }), { CartRaveServer: ns }, true);
    expect(await ok.json()).toEqual({ room: rooms[1], ticket: "confirmed" });
    expect(rooms[1]).not.toBe(rooms[0]);
  });

  it("bounds retries and never hands out an unconfirmed room", async () => {
    const reserveSeat = vi.fn().mockResolvedValue(null);
    const ns = { idFromName: room => room, get: () => ({ reserveSeat }) };
    const res = await assignRoom(new Request("https://example.com", { method: "POST" }), { CartRaveServer: ns }, true);
    expect(res.status).toBe(503);
    expect(reserveSeat).toHaveBeenCalledTimes(4);
  });
});

describe("fresh matchmaking", () => {
  it.each(MATCH_REGIONS)("keeps %s public, URL-safe and separate from numbered rooms", region => {
    const room = "quickplay" + region + "k951z";
    expect(room).toHaveLength(16);
    expect(isQuickplayRoom(room)).toBe(true);
    expect(quickplayRegion(room)).toBe(region);
    expect(normalizeRoomCode(room)).toBeNull();
    expect(nextQuickplayShard(room)).toBeNull();
    expect(isQuickplayRoom(room + "0")).toBe(false);
  });

  it("uses the trusted edge location and falls back when outside the pool", async () => {
    const reserve = vi.fn().mockResolvedValue("ok");
    const env = {
      CartRaveServer: { idFromName: r => r, get: () => ({ reserveSeat: reserve }) },
      MATCH_DIRECTORY: { idFromName: r => r, get: region => ({
        fetch: () => new Response("quickplay" + region + "abc12"),
      }) },
    };
    for (const [continent, expected] of [["EU","EU"],["AS","AS"],["XX","NA"]]) {
      const request = Object.assign(new Request("https://example.com", { method: "POST" }), { cf: { continent } });
      const response = await assignRoom(request, env, false);
      expect((await response.json()).room).toBe("quickplay" + expected + "abc12");
    }
  });

  it("retries temporary failures, uses the configured worker and rejects mixed modes", async () => {
    vi.useFakeTimers();
    const deadline = vi.spyOn(AbortSignal, "timeout");
    const entry = { room: "quickplayEUzz99z", ticket: crypto.randomUUID() };
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementation(async () => Response.json(entry));
    vi.stubGlobal("fetch", fetch);
    const result = reserveRoom("example.org", "quickplay");
    await vi.runAllTimersAsync();
    expect(await result).toEqual(entry);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(deadline).toHaveBeenCalledWith(10_000);
    expect(fetch.mock.calls[0][1].signal).toBe(fetch.mock.calls[1][1].signal);
    expect(fetch).toHaveBeenCalledWith("https://example.org/api/match/quickplay", expect.objectContaining({ method: "POST" }));
    await expect(reserveRoom("192.168.1.7:8899", "friends")).rejects.toThrow("Invalid reservation");
    expect(fetch.mock.lastCall[0]).toBe("http://192.168.1.7:8899/api/match/friends");
  });
});
