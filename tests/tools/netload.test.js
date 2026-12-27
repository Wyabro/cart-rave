import { afterEach, describe, expect, it, vi } from "vitest";
import { MSG, PROTOCOL_VERSION } from "../../shared/protocol.js";
import { localSeat, optionsFor, runLoad } from "../../tools/netload.mjs";

function roster(conn, seat = 0) {
  return [0, 1, 2, 3].map(slotId => slotId === seat
    ? { slotId, kind: "human", connId: conn }
    : { slotId, kind: "npc", connId: null });
}

// Deterministic test double. No network, native modules, or actual player data.
function harness({ reject = false, reply = true, sameSeat = false, duplicateCode = false } = {}) {
  const joins = [], urls = [];
  let reservations = 0;
  const request = vi.fn(async url => {
    const index = reservations++;
    const room = url.endsWith("friends") ? "KALE" + (duplicateCode ? 4444 : 4444 + index) : "quickplayNA00001";
    return Response.json({ room, ticket: "test+ticket/" });
  });
  class Socket extends EventTarget {
    static OPEN = 1;
    static CLOSING = 2;
    readyState = 1;
    constructor(url) {
      super();
      urls.push(url);
      queueMicrotask(() => this.dispatchEvent(new Event("open")));
    }
    close() {
      this.readyState = 3;
      queueMicrotask(() => this.dispatchEvent(new Event("close")));
    }
    emit(type, fields) {
      const data = JSON.stringify({ v: PROTOCOL_VERSION, type, ...fields });
      this.dispatchEvent(new MessageEvent("message", { data }));
    }
    send(data) {
      const message = JSON.parse(data);
      if (message.type === MSG.join) {
        this.conn = urls.at(-1).searchParams.get("_pk");
        this.seat = sameSeat ? 0 : Number(message.name.slice(4)) % 4;
        joins.push(message);
        this.emit(MSG.hello, { youConnId: this.conn });
        this.emit(MSG.slots, { slots: roster(null, -1) });
        if (reject) return queueMicrotask(() => this.emit(MSG.joinRejected));
        if (!message.sessionToken) this.emit(MSG.sessionToken, { sessionToken: "session-" + message.clientId });
      }
      if (message.type === MSG.colorPick && !reject) this.emit(MSG.slots, { slots: roster(this.conn, this.seat) });
      if (message.type === MSG.keepalive && reply) this.emit(MSG.keepalive, { tClient: message.tClient });
    }
  }
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("WebSocket", Socket);
  return { request, urls, joins };
}

const small = ["--players", "4", "--hold", "0", "--churn", "50", "--timeout", "200"];
afterEach(() => vi.unstubAllGlobals());

describe("NET-10K local lobby load harness", () => {
  it("accepts the planned ramps and rejects alternate targets or out-of-range settings", () => {
    for (const n of [1000, 5000, 10000, 20000]) {
      expect(optionsFor([`--players=${n}`])).toMatchObject({ players: n, rate: 100 });
    }
    for (const arg of ["--host=localhost", "--port=8899@host", "--port=65536", "--mode=../../api", "--rate=0", "--players=20001", "--churn=101"]) {
      expect(() => optionsFor([arg])).toThrow();
    }
  });

  it("requires exactly four unique slots with distinct humans", () => {
    expect(localSeat(roster("player", 3), "player")).toBe(3);
    expect(localSeat(roster("player", 3), "other")).toBeNull();
    expect(() => localSeat([], "player")).toThrow("invalid_roster");
    const slots = roster("player");
    slots[1] = { ...slots[0] };
    expect(() => localSeat(slots, "player")).toThrow("invalid_slot");
    slots[1].slotId = 1;
    expect(() => localSeat(slots, "player")).toThrow("invalid_human");
  });

  it("seats players, validates replies and rejoins with the original identity and session", async () => {
    const { request, urls, joins } = harness();
    const result = await runLoad(small);
    expect(result).toMatchObject({
      peak: 4, passed: true, roomsByPlayers: { 4: 1 }, keepaliveReplies: 6, finalSeats: 4,
      joinMs: { samples: 4 }, reconnectMs: { samples: 2 }, failures: {},
    });
    expect(request).toHaveBeenCalledTimes(4);
    expect(request).toHaveBeenCalledWith("http://127.0.0.1:8899/api/match/quickplay", expect.objectContaining({ method: "POST", redirect: "error" }));
    expect(urls.every(url => url.origin === "ws://127.0.0.1:8899")).toBe(true);
    expect(urls[0].searchParams.get("ticket")).toBe("test+ticket/");
    expect(urls[4].searchParams.has("ticket")).toBe(false);
    expect(joins[4]).toMatchObject({ clientId: joins[0].clientId, sessionToken: "session-" + joins[0].clientId });
    expect(JSON.stringify(result)).not.toContain(joins[0].clientId);
  });

  it("uses a creator ticket once and seats the remaining Friends clients by code", async () => {
    const { request, urls } = harness();
    const result = await runLoad([...small, "--mode", "friends"]);
    expect(result.passed).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    expect(urls.filter(url => url.searchParams.has("ticket"))).toHaveLength(1);
    expect(urls.every(url => url.pathname === "/parties/cart-rave-server/KALE4444")).toBe(true);
  });

  it("fails duplicate Friends registrations", async () => {
    harness({ duplicateCode: true });
    const result = await runLoad(["--players=5", "--hold=0", "--mode=friends"]);
    expect(result).toMatchObject({ passed: false, failures: { duplicate_friends_code: 1 } });
  });

  it.each([
    [{ reject: true }, "join_rejected", 0, 4],
    [{ sameSeat: true }, "duplicate_seat", 1, 3],
    [{ reply: false }, "seat_timeout", 0, 4],
  ])("does not treat a hello as a working seat on %s", async (options, failure, peak, count) => {
    harness(options);
    const result = await runLoad(small);
    expect(result).toMatchObject({ passed: false, peak, failures: { [failure]: count } });
  });

  it("classifies rate limits, blocked redirects and malformed assignments without opening sockets", async () => {
    const { request, urls } = harness();
    request.mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new Error("redirect"))
      .mockResolvedValueOnce(Response.json({ room: "unsafe/path", ticket: "not-a-secret" }))
      .mockResolvedValueOnce(Response.json({ room: "KALE7" }));
    const result = await runLoad(small);
    expect(result).toMatchObject({ passed: false, failures: { match_http_429: 1, match_unreachable: 1, invalid_reservation: 2 } });
    expect(urls).toHaveLength(0);
  });
});
