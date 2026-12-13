/** PORT-03B protocol probe against a real local Wrangler worker. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { generateRoomCode } from "../shared/roomCodes.js";
import { MSG, PROTOCOL_VERSION } from "../shared/protocol.js";

const args = process.argv.slice(2);
const outArg = args.find((arg) => arg.startsWith("--out="));
const OUT = resolve(process.cwd(), outArg ? outArg.slice("--out=".length) : "shots/port-03b");
const manifest = JSON.parse(await readFile(resolve(process.cwd(), "release/FROZEN_COMPARISON.json"), "utf8"));
const worker = "http://127.0.0.1:8899";
const checks = [];

function record(name, pass, detail) {
  const result = { name, pass: Boolean(pass), detail };
  checks.push(result);
  console.log(`[PORT-03B-PROTOCOL] ${result.pass ? "PASS" : "FAIL"} ${name} — ${JSON.stringify(detail)}`);
}

async function joinCase(label, version, expectRejection) {
  const room = generateRoomCode();
  const url = `${worker.replace(/^http/, "ws")}/parties/cart-rave-server/${room}`;
  return new Promise((resolvePromise, rejectPromise) => {
    const socket = new WebSocket(url);
    const messages = [];
    const timer = setTimeout(() => {
      socket.terminate();
      rejectPromise(new Error(`${label} timed out; messages=${JSON.stringify(messages)}`));
    }, 10000);
    socket.addEventListener("open", () => {
      const payload = { type: MSG.join, name: "PORT03B", clientId: `cid-${label}-${Date.now()}` };
      if (version !== "omit") payload.v = version;
      socket.send(JSON.stringify(payload));
    });
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      messages.push(message);
      if (!expectRejection && message.type === MSG.hello) socket.close(1000, "current client accepted");
    });
    socket.addEventListener("error", (event) => {
      clearTimeout(timer);
      rejectPromise(new Error(`${label} WebSocket error: ${event.message || "unknown"}`));
    });
    socket.addEventListener("close", (event) => {
      clearTimeout(timer);
      const rejection = messages.find((message) => message.type === MSG.joinRejected);
      const hello = messages.find((message) => message.type === MSG.hello);
      if (expectRejection) {
        resolvePromise({
          pass: rejection?.reason === "outdated_client" && rejection?.minVersion === PROTOCOL_VERSION && rejection?.v === PROTOCOL_VERSION && rejection?.retryRoom === null && event.code === 4009,
          detail: { room, closeCode: event.code, rejection, hello: hello ?? null },
        });
      } else {
        resolvePromise({
          pass: !rejection && hello?.v === PROTOCOL_VERSION && Boolean(hello?.youConnId) && event.code === 1000,
          detail: { room, closeCode: event.code, rejection: rejection ?? null, hello },
        });
      }
    });
  });
}

await mkdir(OUT, { recursive: true });
await writeFile(resolve(OUT, "frozen-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
let fatal = null;
try {
  const response = await fetch(`${worker}/parties/cart-rave-server/preflight`, { signal: AbortSignal.timeout(10000) });
  record("Local Wrangler worker is reachable", response.status < 500, { status: response.status, note: "Any non-5xx HTTP response proves the local route is serving; room join is checked over WebSocket." });
  const lower = await joinCase("lower", PROTOCOL_VERSION - 1, true);
  record("Lower protocol version is rejected as outdated", lower.pass, lower.detail);
  const omitted = await joinCase("omitted", "omit", true);
  record("Omitted protocol version is rejected as outdated", omitted.pass, omitted.detail);
  const current = await joinCase("current", PROTOCOL_VERSION, false);
  record("Current protocol version is accepted", current.pass, current.detail);
} catch (error) {
  fatal = error instanceof Error ? `${error.message}\n${error.stack}` : String(error);
  console.error(`[PORT-03B-PROTOCOL] ${fatal}`);
}
const report = {
  id: "PORT-03B-protocol",
  bundle: manifest.bundle,
  protocolVersion: PROTOCOL_VERSION,
  capturedAt: new Date().toISOString(),
  checks,
  fatal,
  passed: !fatal && checks.length === 4 && checks.every((check) => check.pass),
};
await writeFile(resolve(OUT, "protocol-results.json"), `${JSON.stringify(report, null, 2)}\n`);
if (!report.passed) process.exitCode = 1;
