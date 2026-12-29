// Run after npm run desktop:pack. Checks that errors, stats and crashes leave the desktop app.
// Reports go to a server in this script. Pass --source to run the unpacked electron/ and dist/ folders.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { _electron } from "playwright";
import { checkDesktopPage, desktopBuild } from "./desktop-build.mjs";

const manifest = desktopBuild({ options: { source: { type: "boolean" } } });
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-reports-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const received = [];
const server = createServer((request, response) => {
  let body = "";
  request.on("data", chunk => { body += chunk; });
  request.on("end", () => {
    if (request.method === "POST") received.push({ path: request.url, body });
    response.writeHead(204).end();
  });
});

async function arrives(label, test) {
  for (let i = 0; i < 100; i += 1) {
    const hit = received.find(test);
    if (hit) return hit;
    await new Promise(done => setTimeout(done, 100));
  }
  throw new Error(label + " never arrived");
}

let app = null;
try {
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  app = await _electron.launch({
    ...(manifest ? { executablePath: resolve(manifest.artifacts.executable) } : {}),
    args: [...(manifest ? [] : [".", "--no-sandbox"]), "--user-data-dir=" + profile, "--mute-audio", "--preset=low",
      "--party=127.0.0.1:" + server.address().port],
    env,
  });
  const page = await app.firstWindow();
  const outside = [];
  page.on("request", request => { if (/glitch\.fun|cloudflareinsights/.test(request.url())) outside.push(request.url()); });
  await page.waitForFunction(() => window.__cartRaveBootstrapped, null, { timeout: 90000 });
  if (manifest) await checkDesktopPage(page, manifest);
  assert.equal(await page.locator('script[src*="glitch.fun"], script[src*="cloudflareinsights"]').count(), 0);
  assert.equal(await app.evaluate(({ app: a }) => a.commandLine.hasSwitch("force_high_performance_gpu")), true);

  await page.evaluate(() => { setTimeout(() => { throw new Error("desktop report check"); }, 0); });
  await arrives("The error report", r => r.path === "/api/log-error" && r.body.includes("desktop report check"));

  await app.evaluate(({ powerSaveBlocker }) => {
    const start = powerSaveBlocker.start.bind(powerSaveBlocker);
    powerSaveBlocker.start = type => { globalThis.awake = type; return start(type); };
  });
  await page.evaluate(() => window.__cartClashDesktop.keepAwake());
  await page.waitForTimeout(500);
  assert.equal(await app.evaluate(() => globalThis.awake), "prevent-display-sleep");

  // Leaving the page sends the queued stats. The privacy page is also where players turn them off.
  await page.evaluate(() => { location.href = "/privacy/"; });
  await page.waitForSelector("#analytics-toggle:not([disabled])", { timeout: 30000 });
  const stats = await arrives("The stats", r => r.path === "/api/analytics" && r.body.includes("session_start"));
  const start = JSON.parse(stats.body).events.find(e => e.name === "session_start");
  assert.equal(start.runtime, "desktop");
  assert.equal(start.samplePercent, 100); // Local test receivers get a complete session.
  for (const key of ["referrerHost", "pageHost", "dpr", "touch", "site", "shard"]) {
    assert.equal(Object.hasOwn(start, key), false, "Unexpected browser field " + key);
  }
  assert.deepEqual(outside, []);

  const win = await app.browserWindow(page);
  await win.evaluate(w => { w.webContents.forcefullyCrashRenderer(); });
  const crash = await arrives("The crash report", r => r.body.includes("Desktop page crash"));
  console.log("Desktop reports passed.", manifest?.bundle ?? "source", JSON.parse(crash.body).message);
} finally {
  if (app) await app.close();
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
}
const quitReports = received.filter(r => r.body.includes("Desktop ")).length;
assert.equal(quitReports, 1, "Closing the game must not look like a crash");
