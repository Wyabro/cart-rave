import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { WORKER_PUBLIC_HOST } from "../src/config.js";
import { postReport } from "../src/utils/postReport.js";

const require = createRequire(import.meta.url);
const { createReports, serverFor } = require("../electron/reports.cjs");
const { createKeepAwake, AWAKE_MS } = require("../electron/keepAwake.cjs");

const post = (body, pathname = "/api/log-error", headers = {}) =>
  new Request(`https://game.test${pathname}`, { method: "POST", body, headers });

describe("desktop reports", () => {
  it("sends packaged builds to the game server and test runs nowhere else", () => {
    expect(serverFor({ packaged: true })).toBe(`https://${WORKER_PUBLIC_HOST}`);
    expect(serverFor({ packaged: false })).toBe(null);
    expect(serverFor({ packaged: true, party: "127.0.0.1:8899" })).toBe("http://127.0.0.1:8899");
    expect(serverFor({ packaged: true, party: "evil.example:443" })).toBe(`https://${WORKER_PUBLIC_HOST}`);
  });

  it("passes a report on with redirect error + timeout signal and returns the server's answer", async () => {
    const fetch = vi.fn(async () => ({ status: 429 }));
    const reports = createReports({ server: "http://localhost:1234", fetch });
    expect(reports.handles("/api/log-error")).toBe(true);
    expect(reports.handles("/api/analytics")).toBe(true);
    expect(reports.handles("/api/errors")).toBe(false);
    expect((await reports.forward("/api/log-error", post("{\"a\":1}"))).status).toBe(429);
    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:1234/api/log-error",
      expect.objectContaining({
        body: "{\"a\":1}",
        credentials: "omit",
        redirect: "error",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("enforces per-endpoint byte caps before buffering and survives being offline", async () => {
    const fetch = vi.fn(async () => { throw new Error("offline"); });
    const reports = createReports({ server: "http://localhost:1234", fetch });
    expect((await reports.forward("/api/log-error", post("x".repeat(100_001)))).status).toBe(413);
    expect((await reports.forward("/api/analytics", post("x".repeat(64_001), "/api/analytics"))).status).toBe(413);
    expect((await reports.forward(
      "/api/analytics",
      post("{}", "/api/analytics", { "content-length": "64001" }),
    )).status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
    expect((await reports.forward("/api/analytics", post("x".repeat(64_000), "/api/analytics"))).status).toBe(503);
    expect((await reports.forward("/api/log-error", post("{}"))).status).toBe(503);
  });

  it("enforces forward concurrency and per-minute rate limits", async () => {
    /** @type {Array<(res: { status: number }) => void>} */
    const resolvers = [];
    const fetch = vi.fn(() => new Promise((resolve) => { resolvers.push(resolve); }));
    const reports = createReports({ server: "http://localhost:1234", fetch });

    const pending = Array.from({ length: 4 }, () => reports.forward("/api/analytics", post("{}", "/api/analytics")));
    const fifth = await reports.forward("/api/analytics", post("{}", "/api/analytics"));
    expect(fifth.status).toBe(429);

    await vi.waitFor(() => expect(resolvers).toHaveLength(4));
    for (const resolve of resolvers) resolve({ status: 204 });
    expect((await Promise.all(pending)).map(r => r.status)).toEqual([204, 204, 204, 204]);

    const fastFetch = vi.fn(async () => ({ status: 204 }));
    const rateLimited = createReports({ server: "http://localhost:1234", fetch: fastFetch });
    for (let i = 0; i < 30; i += 1) {
      expect((await rateLimited.forward("/api/analytics", post("{}", "/api/analytics"))).status).toBe(204);
    }
    expect((await rateLimited.forward("/api/analytics", post("{}", "/api/analytics"))).status).toBe(429);
  });

  it("flushes in-flight posts and bounds waiting by timeoutMs", async () => {
    let finishFirst;
    const fetch = vi.fn(() => new Promise((resolve) => { finishFirst = () => resolve({ status: 204 }); }));
    const reports = createReports({ server: "http://localhost:1234", fetch });

    let settled = false;
    const crashPromise = reports.crash("page", { reason: "crashed", exitCode: 1 });
    const flushDone = reports.flush(500).then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);

    finishFirst();
    await flushDone;
    expect(settled).toBe(true);
    expect(await crashPromise).toBe(204);

    // A hung post does not block flush past timeoutMs.
    const hungReports = createReports({ server: "http://localhost:1234", fetch: () => new Promise(() => {}) });
    hungReports.crash("page", { reason: "crashed", exitCode: 1 });
    const started = Date.now();
    await hungReports.flush(30);
    expect(Date.now() - started).toBeLessThan(300);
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

  it("flushes desktop reports on will-quit and guards all Electron IPC handlers", () => {
    const mainSrc = readFileSync("electron/main.cjs", "utf8");
    const beforeQuit = mainSrc.slice(mainSrc.indexOf('app.on("before-quit"'), mainSrc.indexOf('app.on("will-quit"'));
    const willQuit = mainSrc.slice(mainSrc.indexOf('app.on("will-quit"'), mainSrc.indexOf('app.on("window-all-closed"'));
    expect(beforeQuit).toContain("quitting = true");
    expect(beforeQuit).toContain("keepAwake.stop()");
    expect(beforeQuit).not.toContain("reports.flush");
    expect(willQuit).toContain("reports.flush(1500)");

    // Every ipcMain.handle call lives inside handleTrusted (which enforces isTrustedAppFrame).
    const handleMatches = [...mainSrc.matchAll(/ipcMain\.handle\(/g)];
    expect(handleMatches).toHaveLength(1);
    const onBlock = mainSrc.slice(mainSrc.indexOf("function registerIpcHandlers()"), mainSrc.indexOf("const gotSingleInstanceLock"));
    const onMatches = [...onBlock.matchAll(/ipcMain\.on\("([^"]+)"[\s\S]*?\n  \}\);/g)];
    expect(onMatches.length).toBeGreaterThanOrEqual(3);
    for (const match of onMatches) {
      expect(match[0], match[1]).toContain("isTrustedAppFrame(event)");
    }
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

  it("releases immediately on stop() and stays idempotent", () => {
    const blocker = { start: vi.fn(() => 7), stop: vi.fn() };
    const awake = createKeepAwake(blocker);
    awake.stop();
    expect(blocker.stop).not.toHaveBeenCalled();
    awake.ping();
    awake.stop();
    awake.stop();
    expect(blocker.stop).toHaveBeenCalledTimes(1);
    expect(blocker.stop).toHaveBeenCalledWith(7);
    vi.advanceTimersByTime(AWAKE_MS * 2);
    expect(blocker.stop).toHaveBeenCalledTimes(1);
  });
});
