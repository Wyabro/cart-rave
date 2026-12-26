import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { WORKER_PUBLIC_HOST } from "../src/config.js";
import { postReport } from "../src/utils/postReport.js";

const require = createRequire(import.meta.url);
const { createReports, serverFor } = require("../electron/reports.cjs");
const { createKeepAwake, AWAKE_MS } = require("../electron/keepAwake.cjs");

const post = body => new Request("https://game.test/api/log-error", { method: "POST", body });

describe("desktop reports", () => {
  it("sends packaged builds to the game server and test runs nowhere else", () => {
    expect(serverFor({ packaged: true })).toBe(`https://${WORKER_PUBLIC_HOST}`);
    expect(serverFor({ packaged: false })).toBe(null);
    expect(serverFor({ packaged: true, party: "127.0.0.1:8899" })).toBe("http://127.0.0.1:8899");
    expect(serverFor({ packaged: true, party: "evil.example:443" })).toBe(`https://${WORKER_PUBLIC_HOST}`);
  });

  it("passes a report on and returns the server's answer", async () => {
    const fetch = vi.fn(async () => ({ status: 429 }));
    const reports = createReports({ server: "http://localhost:1234", fetch });
    expect(reports.handles("/api/log-error")).toBe(true);
    expect(reports.handles("/api/errors")).toBe(false);
    expect((await reports.forward("/api/log-error", post("{\"a\":1}"))).status).toBe(429);
    expect(fetch).toHaveBeenCalledWith("http://localhost:1234/api/log-error", expect.objectContaining({ body: "{\"a\":1}" }));
  });

  it("refuses oversized reports and survives being offline", async () => {
    const fetch = vi.fn(async () => { throw new Error("offline"); });
    const reports = createReports({ server: "http://localhost:1234", fetch });
    expect((await reports.forward("/api/log-error", post("x".repeat(100_001)))).status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
    expect((await reports.forward("/api/log-error", post("{}"))).status).toBe(503);
  });

  it("reports crashes, skips clean exits and stops after five", async () => {
    const fetch = vi.fn(async () => ({ status: 204 }));
    const reports = createReports({ server: "http://localhost:1234", fetch, build: { sha: "abc" } });
    reports.crash("GPU", { reason: "clean-exit", exitCode: 0 });
    expect(fetch).not.toHaveBeenCalled();
    for (let i = 0; i < 8; i += 1) await reports.crash("GPU", { reason: "crashed", exitCode: 5 });
    expect(fetch).toHaveBeenCalledTimes(5);
    const sent = JSON.parse(fetch.mock.calls[0][1].body);
    expect(sent.message).toBe("Desktop GPU crash: crashed (exit code 5)");
    expect(sent.context.build.sha).toBe("abc");
  });
});

describe("postReport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("falls back to fetch when sendBeacon throws, as it does on app://", () => {
    const fetch = vi.fn(async () => ({}));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", { sendBeacon: () => { throw new TypeError("HTTP(S) only"); } });
    postReport("/api/log-error", "{}");
    expect(fetch).toHaveBeenCalledWith("/api/log-error", expect.objectContaining({ method: "POST", body: "{}" }));
  });

  it("does not send twice when sendBeacon works", () => {
    const fetch = vi.fn(async () => ({}));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", { sendBeacon: () => true });
    postReport("/api/log-error", "{}");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("keep awake", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("holds one block and releases it two minutes after the last input", () => {
    const blocker = { start: vi.fn(() => 0), stop: vi.fn() };
    const awake = createKeepAwake(blocker);
    awake.ping();
    vi.advanceTimersByTime(AWAKE_MS - 1);
    awake.ping();
    vi.advanceTimersByTime(AWAKE_MS - 1);
    expect(blocker.start).toHaveBeenCalledTimes(1);
    expect(blocker.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(blocker.stop).toHaveBeenCalledWith(0);
  });
});
