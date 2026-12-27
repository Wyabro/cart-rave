// turnCache.test.js — pure per-room TURN credential cache rule (TURN-CACHE-1).
// Covers isTurnCacheFresh extracted from CartRaveServer's requestTurnCredentials
// handler: reuse across the token's validity window, and the safety skew that
// refuses to hand out a credential about to expire mid-ICE.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RoomTurnCredentials,
  TURN_CACHE_SAFETY_MS,
  TURN_FAIL_RETRY_MS,
  TURN_TOKEN_TTL_MS,
  extractCacheableServers,
  isTurnCacheFresh,
} from "../../party/turnCache.ts";

describe("isTurnCacheFresh", () => {
  it("mints when no cache exists yet", () => {
    expect(isTurnCacheFresh(undefined, 1000)).toBe(false);
  });

  it("serves a freshly minted token", () => {
    const cache = { servers: [{ urls: "turn:example" }], expiresAtMs: 1000 + TURN_TOKEN_TTL_MS };
    expect(isTurnCacheFresh(cache, 1000)).toBe(true);
  });

  it("reuses the token across its validity window", () => {
    const cache = { servers: [{ urls: "turn:example" }], expiresAtMs: 1000 + TURN_TOKEN_TTL_MS };
    const lastUsableMs = 1000 + TURN_TOKEN_TTL_MS - TURN_CACHE_SAFETY_MS - 1;
    expect(isTurnCacheFresh(cache, lastUsableMs)).toBe(true);
  });

  it("refuses a token inside the final safety-skew minute", () => {
    const cache = { servers: [{ urls: "turn:example" }], expiresAtMs: 1000 + TURN_TOKEN_TTL_MS };
    const skewStartMs = 1000 + TURN_TOKEN_TTL_MS - TURN_CACHE_SAFETY_MS;
    expect(isTurnCacheFresh(cache, skewStartMs)).toBe(false);
    expect(isTurnCacheFresh(cache, skewStartMs + 30_000)).toBe(false);
  });

  it("refuses an expired token", () => {
    const cache = { servers: [{ urls: "turn:example" }], expiresAtMs: 5000 };
    expect(isTurnCacheFresh(cache, 5000)).toBe(false);
    expect(isTurnCacheFresh(cache, 10_000)).toBe(false);
  });
});

const iceServers = [
  { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:443"] },
  { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "user", credential: "pass" },
];

describe("extractCacheableServers", () => {
  it("returns the server list from a valid mint", () => {
    expect(extractCacheableServers(true, { iceServers })).toEqual(iceServers);
  });

  it("throws on a non-ok HTTP status so nothing is cached", () => {
    expect(() => extractCacheableServers(false, { iceServers })).toThrow();
    expect(() => extractCacheableServers(false, null)).toThrow();
  });

  it("throws on a 200 error envelope without a servers field", () => {
    expect(() => extractCacheableServers(true, { success: false, errors: ["boom"] })).toThrow();
    expect(() => extractCacheableServers(true, null)).toThrow();
  });

  it("rejects the old schema, malformed lists and unauthenticated relays", () => {
    expect(() => extractCacheableServers(true, { servers: iceServers })).toThrow();
    for (const entries of [
      "nope", {}, [], [null], [iceServers[0]], [{ urls: "turn:turn.cloudflare.com" }],
      [iceServers[1], { urls: [] }], [iceServers[1], { urls: ["https://example.com"] }],
    ]) {
      expect(() => extractCacheableServers(true, { iceServers: entries })).toThrow();
    }
  });
});

describe("room-scoped Cloudflare TURN issuance", () => {
  const env = { TURN_KEY_ID: "room-key", TURN_KEY_API_TOKEN: "server-only" };
  const good = () => Response.json({ iceServers }, { status: 201 });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("falls back immediately when bindings are absent and never uses account tokens", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const room = new RoomTurnCredentials();
    expect(await room.get({ CF_API_TOKEN: "old" })).toEqual({ servers: [], refreshInMs: 0 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shares one mint across a burst, returns relative renewal times and refreshes before expiry", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(good);
    vi.stubGlobal("fetch", fetch);
    const room = new RoomTurnCredentials();
    const replies = await Promise.all(Array.from({ length: 30 }, () => room.get(env)));
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/room-key/credentials/generate-ice-servers");
    expect(request.method).toBe("POST");
    expect(request.headers.Authorization).toBe("Bearer server-only");
    expect(JSON.parse(request.body)).toEqual({ ttl: 7200 });
    const refreshInMs = TURN_TOKEN_TTL_MS - TURN_CACHE_SAFETY_MS;
    expect(replies.every((r) => r.refreshInMs === refreshInMs)).toBe(true);
    expect(replies[0]).toEqual({ servers: iceServers, refreshInMs });
    vi.advanceTimersByTime(15_000);
    expect((await room.get(env)).refreshInMs).toBe(refreshInMs - 15_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(refreshInMs - 15_000);
    await room.get(env);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("backs off after a failed renewal without serving stale credentials or logging secrets", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(good).mockImplementationOnce(good).mockRejectedValueOnce(new Error(env.TURN_KEY_API_TOKEN));
    vi.stubGlobal("fetch", fetch);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const room = new RoomTurnCredentials();
    const first = await room.get(env);
    vi.advanceTimersByTime(first.refreshInMs);
    expect(await room.get(env)).toEqual({ servers: [], refreshInMs: TURN_FAIL_RETRY_MS });
    expect((await room.get(env)).servers).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls)).not.toContain(env.TURN_KEY_API_TOKEN);
    vi.advanceTimersByTime(TURN_FAIL_RETRY_MS);
    expect((await room.get(env)).servers).toEqual(iceServers);
  });

  it("keeps Cloudflare's lookup cookie server-side and scoped to its key", async () => {
    const fetch = vi.fn(good).mockImplementationOnce(() => Response.json({ iceServers }, {
      status: 201, headers: { "set-cookie": "lookup=private; Path=/; Secure" },
    }));
    vi.stubGlobal("fetch", fetch);
    const key = { ...env, TURN_KEY_ID: "cookie-key" };
    const reply = await new RoomTurnCredentials().get(key);
    expect(JSON.stringify(reply)).not.toContain("private");
    await new RoomTurnCredentials().get(key);
    await new RoomTurnCredentials().get(env);
    expect(fetch.mock.calls[1][1].headers.Cookie).toBe("lookup=private");
    expect(fetch.mock.calls[2][1].headers.Cookie).toBeUndefined();
  });

  it("aborts stalled requests before the 2.5s peer startup timeout", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn((_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(new Error("timeout")));
    }));
    vi.stubGlobal("fetch", fetch);
    const pending = new RoomTurnCredentials().get(env);
    await vi.advanceTimersByTimeAsync(2400);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect((await pending).servers).toEqual([]);
  });
});
