"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Error reports and gameplay stats. The page posts them to its own address, app://cart-clash,
 * which has no server behind it. This passes them on to the game server from the main process.
 */

const PUBLIC_SERVER = "https://cart-rave.wyabro.workers.dev"; // WORKER_PUBLIC_HOST in src/config.js
const ENDPOINT_MAX_BYTES = {
  "/api/analytics": 64_000,
  "/api/log-error": 100_000,
};
const FETCH_TIMEOUT_MS = 10_000;
const MAX_FORWARD_PER_MIN = 30;
const RATE_WINDOW_MS = 60_000;
const MAX_FORWARD_CONCURRENCY = 4;
const MAX_CRASH_REPORTS = 5;
/** Loopback and home network addresses, the same rule as `?party=` in src/netcode.js. */
const LOCAL_SERVER = /^(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}):\d{2,5}$/;

/** A test server gets its own reports. Unpackaged runs send nothing to the public server. */
function serverFor({ party, packaged }) {
  if (typeof party === "string" && LOCAL_SERVER.test(party.trim())) return `http://${party.trim()}`;
  return packaged ? PUBLIC_SERVER : null;
}

/** @param {Request} request @param {number} maxBytes @returns {Promise<string | null>} */
async function readBodyLimited(request, maxBytes) {
  if (!request.body || typeof request.body.getReader !== "function") {
    const text = await request.text();
    return Buffer.byteLength(text) > maxBytes ? null : text;
  }
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

/**
 * @param {{ server: string | null, fetch: (url: string, init: object) => Promise<{ status: number }>,
 *   build?: object | null }} options
 */
function createReports({ server, fetch, build = null }) {
  let crashes = 0;
  /** @type {Set<Promise<number>>} */
  const inFlight = new Set();
  /** @type {number[]} */
  const forwardTimestamps = [];
  let activeForwards = 0;

  function post(pathname, body) {
    if (!server) return Promise.resolve(204);
    const pending = (async () => {
      try {
        const response = await fetch(server + pathname, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          credentials: "omit",
          redirect: "error",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        return response.status;
      } catch {
        return 503; // Offline. Reports never interrupt the game.
      }
    })();
    inFlight.add(pending);
    const done = () => { inFlight.delete(pending); };
    pending.then(done, done);
    return pending;
  }

  return {
    /** @param {string} pathname */
    handles: (pathname) => Object.hasOwn(ENDPOINT_MAX_BYTES, pathname),
    /** @param {string} pathname @param {Request} request */
    async forward(pathname, request) {
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const limit = Object.hasOwn(ENDPOINT_MAX_BYTES, pathname) ? ENDPOINT_MAX_BYTES[pathname] : 0;
      if (!limit) return new Response(null, { status: 404 });

      const now = Date.now();
      while (forwardTimestamps.length > 0 && now - forwardTimestamps[0] >= RATE_WINDOW_MS) {
        forwardTimestamps.shift();
      }
      if (forwardTimestamps.length >= MAX_FORWARD_PER_MIN || activeForwards >= MAX_FORWARD_CONCURRENCY) {
        return new Response(null, { status: 429 });
      }

      const contentLength = Number(request.headers?.get("content-length"));
      if (Number.isFinite(contentLength) && contentLength > limit) {
        return new Response(null, { status: 413 });
      }

      activeForwards += 1;
      forwardTimestamps.push(now);
      try {
        const body = await readBodyLimited(request, limit);
        if (body === null) return new Response(null, { status: 413 });
        return new Response(null, { status: await post(pathname, body) });
      } finally {
        activeForwards -= 1;
      }
    },
    /** The page can't report its own crash, so the main process does. */
    crash(kind, details) {
      if (details.reason === "clean-exit" || crashes >= MAX_CRASH_REPORTS) return null;
      crashes += 1;
      return post("/api/log-error", JSON.stringify({
        message: `Desktop ${kind} crash: ${details.reason} (exit code ${details.exitCode})`,
        stack: null,
        context: { context: "desktopCrash", kind, reason: details.reason, exitCode: details.exitCode, build },
        timestamp: Date.now(),
        userAgent: `Electron/${process.versions.electron} ${process.platform} ${process.arch}`,
        url: "app://cart-clash/",
      }));
    },
    /** Wait for in-flight report posts before quitting, bounded by timeoutMs. */
    async flush(timeoutMs = 1500) {
      if (inFlight.size === 0) return;
      let timer = null;
      try {
        await Promise.race([
          Promise.allSettled([...inFlight]),
          new Promise((resolve) => {
            timer = setTimeout(resolve, timeoutMs);
            timer.unref?.();
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** The packager writes this next to CartClash.exe. */
function readBuild(folder) {
  try {
    const { version, gitSha, bundle } = JSON.parse(fs.readFileSync(path.join(folder, "BUILD_INFO.json"), "utf8"));
    return { version, sha: gitSha, bundle };
  } catch {
    return null;
  }
}

module.exports = { createReports, readBuild, serverFor };
