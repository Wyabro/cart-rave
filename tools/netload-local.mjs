/**
 * Launch a loopback-only copy of the room Worker. Use the runtime bundled
 * with Wrangler, without its dev proxy, separate port or persistent state.
 * No assets, remote bindings, environment secrets or live TURN provider.
 */
import { createRequire } from "node:module";
import { freemem } from "node:os";
import { optionsFor, runLoad } from "./netload.mjs";

const args = process.argv.slice(2);
optionsFor(args);
if (args.some(x => x === "--port" || x.startsWith("--port="))) {
  throw new Error("The embedded Worker picks a free port. Use net:load for an existing service.");
}

const require = createRequire(import.meta.resolve("wrangler"));
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");
const { build } = require("esbuild");
const { outputFiles } = await build({
  entryPoints: ["party/index.ts"], format: "esm", write: false, bundle: true,
  platform: "neutral", mainFields: ["module", "main"], conditions: ["workerd", "worker", "browser"],
  external: ["cloudflare:*", "node:*"],
});
const worker = new Miniflare(convertV4MiniflareOptions({
  host: "127.0.0.1", port: 0, cf: false, durableObjectsPersist: false,
  workers: [{
    name: "cart-clash-local", compatibilityDate: "2026-06-30", compatibilityFlags: ["nodejs_compat"],
    modules: true, script: outputFiles[0].text,
    durableObjects: {
      CartRaveServer: { className: "CartRaveServer", useSQLite: true },
      MATCH_DIRECTORY: { className: "MatchDirectory", useSQLite: true },
    },
  }],
}));

const started = Date.now();
const progress = setInterval(() => {
  const seconds = Math.round((Date.now() - started) / 1000);
  const sockets = process.getActiveResourcesInfo().filter(x => x === "TCPSocketWrap").length;
  console.error(`${seconds}s, ${sockets} TCP handles, ${Math.round(freemem() / 1048576)} MiB free`);
}, 15000);
try {
  const { port } = await worker.ready;
  const result = await runLoad([...args, "--port", String(port)]);
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) process.exitCode = 1;
} finally {
  clearInterval(progress);
  await worker.dispose();
}
