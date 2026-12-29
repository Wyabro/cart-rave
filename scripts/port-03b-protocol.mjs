/** PORT-03B protocol probe against a local Wrangler worker. Pass [manifest] [--out directory]. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { generateRoomCode } from "../shared/roomCodes.js";
import { MSG, PROTOCOL_VERSION } from "../shared/protocol.js";
import { desktopBuild } from "./desktop-build.mjs";

const worker = "http://127.0.0.1:8899";

function joinCase(label, version, expectRejection) {
  const url = `${worker.replace(/^http/, "ws")}/parties/cart-rave-server/${generateRoomCode()}`;
  return new Promise((resolvePromise, rejectPromise) => {
    const socket = new WebSocket(url);
    let hello = false, rejected = false, outdated = false, acknowledged = false;
    const timer = setTimeout(() => fail("timed out"), 10000);
    function fail(reason) {
      clearTimeout(timer);
      rejectPromise(new Error(`${label} ${reason}`));
      if (socket.readyState < WebSocket.CLOSING) socket.close();
    }
    socket.addEventListener("open", () => {
      const payload = { type: MSG.join, name: "PORT03B", clientId: crypto.randomUUID() };
      if (version !== undefined) payload.v = version;
      socket.send(JSON.stringify(payload));
    });
    socket.addEventListener("message", (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch { return fail("received invalid JSON"); }
      // The Worker sends hello before it validates join. A fresh client gets its
      // session token only after acceptance. Never keep or log the token itself.
      if (message?.type === MSG.hello) {
        hello = message.v === PROTOCOL_VERSION && Boolean(message.youConnId);
      }
      if (message?.type === MSG.joinRejected) {
        rejected = true;
        outdated = message.reason === "outdated_client" && message.minVersion === PROTOCOL_VERSION
          && message.v === PROTOCOL_VERSION && message.retryRoom === null;
      }
      if (message?.type === MSG.sessionToken) {
        acknowledged = message.v === PROTOCOL_VERSION && typeof message.sessionToken === "string" && message.sessionToken.length > 0;
        socket.close(1000, "join response received");
      }
    });
    socket.addEventListener("error", () => fail("WebSocket error"));
    socket.addEventListener("close", (event) => {
      clearTimeout(timer);
      const pass = expectRejection
        ? outdated && !acknowledged && event.code === 4009
        : hello && acknowledged && !rejected && event.code === 1000;
      resolvePromise({ pass, detail: { closeCode: event.code, hello, rejected, outdated, acknowledged } });
    });
  });
}

export async function runProtocol(args) {
  const { positionals, values } = parseArgs({
    args, allowPositionals: true, options: { out: { type: "string", default: "shots/port-03b" } },
  });
  const manifest = desktopBuild({ args: positionals });
  const info = JSON.parse(await readFile(resolve(manifest.artifacts.portableDir, "BUILD_INFO.json"), "utf8"));
  assert.equal(info.protocol, PROTOCOL_VERSION, "Windows package protocol differs from this checkout");
  const out = resolve(values.out);
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, "frozen-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const checks = [];
  let fatal = null;
  try {
    const response = await fetch(`${worker}/parties/cart-rave-server/preflight`, {
      signal: AbortSignal.timeout(10000), redirect: "error",
    });
    checks.push({ name: "Local Wrangler worker is reachable", pass: response.status < 500, detail: { status: response.status } });
    checks.push({ name: "Lower protocol version is rejected as outdated", ...await joinCase("lower", PROTOCOL_VERSION - 1, true) });
    checks.push({ name: "Omitted protocol version is rejected as outdated", ...await joinCase("omitted", undefined, true) });
    checks.push({ name: "Current protocol version is accepted", ...await joinCase("current", PROTOCOL_VERSION, false) });
  } catch (error) {
    fatal = error.message;
  }
  const report = {
    id: "PORT-03B-protocol",
    gitSha: manifest.gitSha,
    bundle: manifest.bundle,
    protocolVersion: PROTOCOL_VERSION,
    capturedAt: new Date().toISOString(),
    checks,
    fatal,
    passed: !fatal && checks.length === 4 && checks.every((check) => check.pass),
  };
  await writeFile(resolve(out, "protocol-results.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await runProtocol(process.argv.slice(2));
  for (const { name, pass, detail } of report.checks) {
    console.log(`[PORT-03B-PROTOCOL] ${pass ? "PASS" : "FAIL"} ${name} — ${JSON.stringify(detail)}`);
  }
  if (report.fatal) console.error(`[PORT-03B-PROTOCOL] ${report.fatal}`);
  if (!report.passed) process.exitCode = 1;
}
