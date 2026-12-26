"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Error reports and gameplay stats. The page posts them to its own address, app://cart-clash,
 * which has no server behind it. This passes them on to the game server from the main process.
 */

const PUBLIC_SERVER = "https://cart-rave.wyabro.workers.dev"; // WORKER_PUBLIC_HOST in src/config.js
const PATHS = new Set(["/api/log-error", "/api/analytics"]);
const MAX_BYTES = 100_000;
const MAX_CRASH_REPORTS = 5;
/** Loopback and home network addresses, the same rule as `?party=` in src/netcode.js. */
const LOCAL_SERVER = /^(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}):\d{2,5}$/;

/** A test server gets its own reports. Unpackaged runs send nothing to the public server. */
function serverFor({ party, packaged }) {
  if (typeof party === "string" && LOCAL_SERVER.test(party.trim())) return `http://${party.trim()}`;
  return packaged ? PUBLIC_SERVER : null;
}

/**
 * @param {{ server: string | null, fetch: (url: string, init: object) => Promise<{ status: number }>,
 *   build?: object | null }} options
 */
function createReports({ server, fetch, build = null }) {
  let crashes = 0;

  async function post(pathname, body) {
    if (!server) return 204;
    try {
      const response = await fetch(server + pathname, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        credentials: "omit",
      });
      return response.status;
    } catch {
      return 503; // Offline. Reports never interrupt the game.
    }
  }

  return {
    /** @param {string} pathname */
    handles: (pathname) => PATHS.has(pathname),
    /** @param {string} pathname @param {Request} request */
    async forward(pathname, request) {
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const body = await request.text();
      if (Buffer.byteLength(body) > MAX_BYTES) return new Response(null, { status: 413 });
      return new Response(null, { status: await post(pathname, body) });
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
