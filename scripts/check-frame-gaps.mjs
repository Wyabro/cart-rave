// node scripts/check-frame-gaps.mjs [--full] [--friends] [--arena=zanzibar] [--tier=high] [--keep-build]
// Default: first 3 seconds. --full: a complete Solo Classic round and Play Again.
// --friends: two local clients. Default arena is Cart Rave. Play Again rotates to the next arena.
// Exit 1 on gaps above 100 ms or wrong grocery counts. Output is local under .diag-captures/frame-gaps-*.
// CC_TRACE_LONG=1 records Chrome long animation frames and script timings in each round.
// Use a fresh browser per pair. Keep all probes out of normal Vite builds.
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";
import { withReviewBuild } from "./review-build.mjs";
import { MULTIPLAYER_LEVEL_IDS, nextQuickplayArenaId } from "../shared/arenaPool.js";
import { startFriends } from "./frame-gap-friends.mjs";

const args = process.argv.slice(2);
if (args.some(arg => arg !== "--full" && arg !== "--friends" && arg !== "--keep-build" && !/^--(arena|tier)=\w+$/.test(arg))) {
  throw Error("Expected --full, --friends, --keep-build, --arena=<level ID> or --tier=high|ultra");
}
const full = args.includes("--full");
const friends = args.includes("--friends");
const traceMid = process.env.CC_TRACE_MID === "1";
if (traceMid && !full) throw Error("CC_TRACE_MID requires --full");
function select(key, choices, defaults = choices) {
  const option = args.find(arg => arg.startsWith("--" + key + "="));
  if (!option) return defaults;
  const value = option.split("=")[1];
  if (!choices.includes(value)) throw Error("Unknown " + key + " " + value);
  return [value];
}
const levels = select("arena", ["classicRecord", "rooftop", "backrooms", "slickrockDivide", "zanzibar", "lastCheckout"],
  friends ? ["classicRecord"] : undefined);
const tiers = select("tier", ["ultra", "high"]);
await mkdir(".diag-captures", { recursive: true });
const dir = await mkdtemp(".diag-captures/frame-gaps-");
console.log("Evidence", dir);
const buildOptions = {
  keep: args.includes("--keep-build"),
  plugins: [{
    name: "frame-gap-observer", enforce: "pre",
    transform(source, id) {
      if (!id.endsWith("/src/frameVisuals.js")) return;
      const anchor = "updateKoHitmarkers(now, dt, deps.scene, allCarts);";
      if (!source.includes(anchor)) throw Error("Review the frame observation point");
      return 'import {getQualityTier as observedTier} from "./utils/qualityMode.js";\n' +
        'import {getCurrentLevelId as observedArena} from "./levels/levelManager.js";\n' +
        source.replace(anchor, "window.observeFrame(roundState.phase, allCarts, deps.composer.renderer ?? deps.composer.pipeline.renderer, observedTier, observedArena, localSlotIndexThisFrame); " + anchor);
    },
  }],
};

// Runs in the page. Timestamp one point per running frame. Never pause the game
// for a screenshot, a synchronous GPU read or a transfer of per-frame data.
function observe({ level, tier, traceLong, role }) {
  Object.assign(localStorage, {
    cartRaveUsername: "MatchTest", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
    cartRaveDevUnlocks: "all", cartRaveLevel: level, cartRaveAiDifficulty: "hard",
    cartRaveQualityTier: tier, cartRaveTierMigration: "2", cartRaveMuted: "true",
  });
  if (role) {
    localStorage.cartRaveUsername = role === "host" ? "FrameHost" : "FrameGuest";
    localStorage.cartRaveCustomization = JSON.stringify({ basketId: "groceries" });
  }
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
  window.observeFrame = (phase, carts, renderer, quality, arena, slot) => {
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
      if (role) current.groceries = [];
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
      // The guest rebuilds the cart when the local shatter ends. Only the host schedules a respawn.
      if (role === "guest" ? carts[i]?._shatterState : carts[i]?.respawnAtMs != null) mask |= 1 << i;
    }
    if (mask !== previousMask) current.events.push([t, mask]);
    if (role && slot >= 0 && (previousMask & ~mask & (1 << slot))) {
      // Count visible, stocked bays attached to this cart only on its first frame back.
      let bays = 0;
      carts[slot]?.mesh?.traverseVisible(node => {
        if (node.name === "cargoBay" && node.children.some(c => c.isInstancedMesh && c.visible && c.count > 0)) bays++;
      });
      current.groceries.push([t, bays]);
    }
    previousMask = mask;
    drive(cycle[Math.floor(t / 1300) % cycle.length]);
  };
}

async function client(browser, level, tier, role) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on("pageerror", error => { if (errors.length < 5) errors.push(error.message); });
  page.on("console", message => {
    if (errors.length < 5 && /validation error|invalid pipeline|device lost|context lost|shader error/i.test(message.text())) {
      errors.push(message.text().slice(0, 250));
    }
  });
  await page.route("https://**/*", route => route.fulfill({ status: 204 }));
  await page.addInitScript(observe, { level, tier, role, traceLong: process.env.CC_TRACE_LONG === "1" });
  return { page, errors, role };
}

async function run(level, tier, server) {
  const browser = await chromium.launch({ channel: "chrome", headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] });
  let session;
  try {
    // Query Chrome once before loading the game. This is the browser renderer, not a GPU timer.
    const cdp = await browser.newBrowserCDPSession();
    const info = await cdp.send("SystemInfo.getInfo").catch(() => null);
    const gpu = info?.gpu.auxAttributes?.glRenderer || info?.gpu.devices[0]?.deviceString || null;
    await cdp.detach();
    const backend = tier === "ultra" ? "webgpu" : "webgl";
    const url = new URL(server.resolvedUrls.local[0]);
    url.search = new URLSearchParams({ level, preset: tier, renderer: backend, diag: "1", analytics: "off" });
    const clients = [await client(browser, level, tier, friends ? "host" : undefined)];
    const host = clients[0].page;
    if (friends) {
      const guest = await client(browser, level, tier, "guest");
      clients.push(guest);
      session = await startFriends({ host, guest: guest.page, url });
    } else {
      url.searchParams.set("room", "solo");
      await host.goto(url.href, { waitUntil: "domcontentloaded" });
    }
    for (let index = 0; index < (full ? 2 : 1); index++) {
      const expected = friends && index === 1 ? nextQuickplayArenaId(level, MULTIPLAYER_LEVEL_IDS) : level;
      await Promise.all(clients.map(({ page }) =>
        page.waitForFunction(i => window.rounds[i]?.frames.length, index, { polling: 500, timeout: 120000 })));
      await session?.beginRound();
      if (traceMid) {
        const waitUntil = ms => host.waitForFunction(
          ([i, target]) => window.rounds[i].frames.at(-1) >= target,
          [index, ms], { polling: 250, timeout: 90000 });
        await waitUntil(55000);
        await browser.startTracing(host, {
          path: dir + "/" + [expected, tier, index + 1].join("-") + ".trace.json",
          categories: ["blink.user_timing", "devtools.timeline", "gpu", "viz", "toplevel"],
        });
        await host.evaluate(i => {
          const now = performance.now();
          performance.mark("running-" + (now - window.rounds[i].start), { startTime: now });
        }, index);
        await waitUntil(65000);
        await browser.stopTracing();
      }
      await Promise.all(clients.map(({ page }) => page.waitForFunction(({ index, full }) => {
        const r = window.rounds[index];
        return full ? r.end : r.frames.at(-1) >= 3000;
      }, { index, full }, { polling: 500, timeout: full ? 240000 : 15000 })));
      const peers = await session?.endRound();
      const invalid = [];
      for (const { page, errors, role } of clients) {
        const r = await page.evaluate(i => window.rounds[i], index);
        if (role) r.friends = peers[role];
        const stalls = [];
        let peak = 0;
        for (let i = 1; i < r.frames.length; i++) {
          const gap = r.frames[i] - r.frames[i - 1];
          if (gap > 100) stalls.push([r.frames[i - 1], gap]);
          peak = Math.max(peak, gap);
        }
        const id = [level, tier, index + 1].join("-");
        const name = role ? "friends-" + id + "-" + role : id;
        await writeFile(dir + "/" + name + ".json", JSON.stringify({ ...r, gpu, stalls, errors }));
        console.log(name, r.backend, "peak ms", peak.toFixed(1), "gaps over 100 ms", stalls.length);
        const badBays = r.groceries?.filter(([, bays]) => bays !== 1);
        if (role) console.log(name, r.level, "local returns", r.groceries.length, "bad grocery counts", badBays.length);
        if (errors.length || r.level !== expected || r.backend !== backend || !r.samples.length ||
            r.samples.some(([, count, actual, w, h]) => count !== 4 || actual !== tier || w !== 1920 || h !== 1080)) {
          invalid.push([name, r.level, r.backend, r.samples[0], errors]);
        }
        if (stalls.length || badBays?.length) process.exitCode = 1;
      }
      if (invalid.length) throw Error("Invalid run " + JSON.stringify(invalid));
      if (full && index === 0) {
        await host.locator("button.results-btn.cc-btn--primary").filter({ hasText: /play again/i }).click({ timeout: 22000 });
      }
    }
  } finally {
    try { await session?.close(); } finally { await browser.close(); }
  }
}
await withReviewBuild(dir, async outDir => {
  const server = await preview({ build: { outDir }, preview: { host: "127.0.0.1", port: 5366, strictPort: true } });
  try {
    for (const level of levels) for (const tier of tiers) await run(level, tier, server);
  } finally {
    await server.close();
  }
}, buildOptions);
