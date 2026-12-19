// node scripts/check-frame-gaps.mjs [--full] [--arena=zanzibar] [--tier=high]
// Default: first 3 seconds. --full: a complete Solo Classic round and Play Again.
// Exit 1 on gaps above 100 ms. Output is local under .diag-captures/frame-gaps-*.
// CC_TRACE_LONG=1 records Chrome long animation frames and script timings in each round.
// Use a fresh browser per pair. Keep all probes out of normal Vite builds.
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { build, preview } from "vite";

const args = process.argv.slice(2);
if (args.some(arg => arg !== "--full" && !/^--(arena|tier)=\w+$/.test(arg))) {
  throw Error("Expected --full, --arena=<level ID> or --tier=high|ultra");
}
const full = args.includes("--full");
function select(key, choices) {
  const option = args.find(arg => arg.startsWith("--" + key + "="));
  if (!option) return choices;
  const value = option.split("=")[1];
  if (!choices.includes(value)) throw Error("Unknown " + key + " " + value);
  return [value];
}
const levels = select("arena", ["classicRecord", "rooftop", "backrooms", "slickrockDivide", "zanzibar"]);
const tiers = select("tier", ["ultra", "high"]);
await mkdir(".diag-captures", { recursive: true });
const dir = await mkdtemp(".diag-captures/frame-gaps-");
console.log("Evidence", dir);
const config = { outDir: dir + "/build" };
await build({
  build: config,
  logLevel: "error",
  plugins: [{
    name: "frame-gap-observer", enforce: "pre",
    transform(source, id) {
      if (!id.endsWith("/src/frameVisuals.js")) return;
      const anchor = "updateKoHitmarkers(now, dt, deps.scene, allCarts);";
      if (!source.includes(anchor)) throw Error("Review the frame observation point");
      return 'import {getQualityTier as observedTier} from "./utils/qualityMode.js";\n' +
        'import {getCurrentLevelId as observedArena} from "./levels/levelManager.js";\n' +
        source.replace(anchor, "window.observeFrame(roundState.phase, allCarts, deps.composer.renderer ?? deps.composer.pipeline.renderer, observedTier, observedArena); " + anchor);
    },
  }],
});

// Runs in the page. Timestamp one point per running frame. Never pause the game
// for a screenshot, a synchronous GPU read or a transfer of per-frame data.
function observe({ level, tier, traceLong }) {
  Object.assign(localStorage, {
    cartRaveUsername: "MatchTest", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
    cartRaveDevUnlocks: "all", cartRaveLevel: level, cartRaveAiDifficulty: "hard",
    cartRaveQualityTier: tier, cartRaveTierMigration: "2", cartRaveMuted: "true",
  });
  const cycle = ["W", "WD", "WD ", "WA", "WD", "WA ", "WA", "WD"]
    .map(keys => Array.from(keys, k => k === " " ? "Space" : "Key" + k));
  let held = [];
  function drive(keys) {
    if (keys === held) return;
    for (const code of held) if (!keys.includes(code)) dispatchEvent(new KeyboardEvent("keyup", { code }));
    for (const code of keys) if (!held.includes(code)) dispatchEvent(new KeyboardEvent("keydown", { code }));
    held = keys;
  }
  window.rounds = [];
  let current;
  let previousMask = 0;
  // These are request times, not GPU durations. Do not wait on the GPU.
  if (tier === "ultra" && window.GPUDevice) {
    for (const key of ["createRenderPipeline", "createRenderPipelineAsync"]) {
      const create = GPUDevice.prototype[key];
      if (!create) continue;
      GPUDevice.prototype[key] = function (descriptor) {
        if (current) current.pipelines.push([performance.now() - current.start, descriptor.label]);
        return create.call(this, descriptor);
      };
    }
  }
  if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
    new PerformanceObserver(list => {
      for (const task of list.getEntries()) {
        const r = window.rounds.at(-1);
        if (r && task.startTime >= r.start && (!r.end || task.startTime < r.end)) {
          r.tasks.push([task.startTime - r.start, task.duration]);
        }
      }
    }).observe({ type: "longtask" });
  }
  const trace = !traceLong ? "off" :
    PerformanceObserver.supportedEntryTypes.includes("long-animation-frame") ? "on" : "unsupported";
  if (trace === "on") {
    new PerformanceObserver(list => {
      for (const frame of list.getEntries()) {
        // Include a frame already in progress at the first sample. Its start can be negative.
        const r = window.rounds.findLast(round =>
          frame.startTime + frame.duration > round.start && (!round.end || frame.startTime < round.end));
        if (!r) continue;
        r.longFrames.push({
          startMs: frame.startTime - r.start, durationMs: frame.duration, blockingMs: frame.blockingDuration,
          renderStartMs: frame.renderStart ? frame.renderStart - r.start : null,
          styleAndLayoutStartMs: frame.styleAndLayoutStart ? frame.styleAndLayoutStart - r.start : null,
          scripts: frame.scripts.map(script => ({
            startMs: script.startTime - r.start, durationMs: script.duration,
            forcedStyleAndLayoutMs: script.forcedStyleAndLayoutDuration, invoker: script.invoker,
            sourceURL: script.sourceURL, sourceFunctionName: script.sourceFunctionName,
            sourceCharPosition: script.sourceCharPosition,
          })),
        });
      }
    }).observe({ type: "long-animation-frame" });
  }
  window.observeFrame = (phase, carts, renderer, quality, arena) => {
    if (phase !== "running") {
      if (phase === "podium" && current) {
        current.end = performance.now();
        current = null;
        drive([]);
      }
      return;
    }
    const now = performance.now();
    if (!current) {
      current = { start: now, frames: [], samples: [], events: [], tasks: [], pipelines: [], level: arena(),
        backend: renderer.backend?.device ? "webgpu" : "webgl", traceLong: trace };
      if (trace === "on") current.longFrames = [];
      window.rounds.push(current);
      previousMask = 0;
    }
    const t = now - current.start;
    if (current.frames.length % 120 === 0) {
      const { width, height } = renderer.domElement;
      current.samples.push([t, carts.filter(c => c?.body).length, quality(), width, height,
        renderer.info.memory.geometries, renderer.info.memory.textures, performance.memory?.usedJSHeapSize]);
    }
    current.frames.push(t);
    let mask = 0;
    for (let i = 0; i < carts.length; i++) {
      if (carts[i]?.respawnAtMs != null) mask |= 1 << i;
    }
    if (mask !== previousMask) current.events.push([t, mask]);
    previousMask = mask;
    drive(cycle[Math.floor(t / 1300) % cycle.length]);
  };
}

const server = await preview({ build: config, preview: { host: "127.0.0.1", port: 5366, strictPort: true } });
async function run(level, tier) {
  const browser = await chromium.launch({ channel: "chrome", headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", error => { if (errors.length < 5) errors.push(error.message); });
    page.on("console", message => {
      if (errors.length < 5 && /validation error|invalid pipeline|device lost|context lost|shader error/i.test(message.text())) {
        errors.push(message.text().slice(0, 250));
      }
    });
    // Query Chrome once before loading the game. This is the browser renderer, not a GPU timer.
    const cdp = await browser.newBrowserCDPSession();
    const info = await cdp.send("SystemInfo.getInfo").catch(() => null);
    const gpu = info?.gpu.auxAttributes?.glRenderer || info?.gpu.devices[0]?.deviceString || null;
    await cdp.detach();
    await page.route("https://**/*", route => route.fulfill({ status: 204 }));
    await page.addInitScript(observe, { level, tier, traceLong: process.env.CC_TRACE_LONG === "1" });
    const backend = tier === "ultra" ? "webgpu" : "webgl";
    const url = new URL(server.resolvedUrls.local[0]);
    url.search = new URLSearchParams({ room: "solo", level, preset: tier, renderer: backend, diag: "1", analytics: "off" });
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    for (let index = 0; index < (full ? 2 : 1); index++) {
      await page.waitForFunction(i => window.rounds[i]?.frames.length, index, { polling: 500, timeout: 120000 });
      await page.waitForFunction(({ index, full }) => {
        const r = window.rounds[index];
        return full ? r.end : r.frames.at(-1) >= 3000;
      }, { index, full }, { polling: 500, timeout: full ? 240000 : 15000 });
      const r = await page.evaluate(i => window.rounds[i], index);
      const gaps = r.frames.slice(1).map((t, i) => t - r.frames[i]);
      const stalls = [];
      let peak = 0;
      for (const [i, gap] of gaps.entries()) {
        if (gap > 100) stalls.push([r.frames[i], gap]);
        peak = Math.max(peak, gap);
      }
      const name = [level, tier, index + 1].join("-");
      await writeFile(dir + "/" + name + ".json", JSON.stringify({ ...r, gpu, stalls, errors }));
      console.log(name, r.backend, "peak ms", peak.toFixed(1), "gaps over 100 ms", stalls.length);
      if (errors.length || r.level !== level || r.backend !== backend || !r.samples.length ||
          r.samples.some(([, count, actual, w, h]) => count !== 4 || actual !== tier || w !== 1920 || h !== 1080)) {
        throw Error("Invalid run " + name + " " + JSON.stringify([r.samples[0], errors]));
      }
      if (stalls.length) process.exitCode = 1;
      if (full && index === 0) {
        await page.locator("button.results-btn.cc-btn--primary").filter({ hasText: /play again/i }).click({ timeout: 22000 });
      }
    }
  } finally {
    await browser.close();
  }
}
try {
  for (const level of levels) for (const tier of tiers) await run(level, tier);
} finally {
  server.httpServer.close();
}
