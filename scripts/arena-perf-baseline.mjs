/**
 * arena-perf-baseline.mjs — Repeatable six-arena performance baseline for ARENA-PERF-01.
 *
 * Serves a frozen Vite build (default: `.diag-captures/five/fog-build`) read-only over local HTTP,
 * runs a matched busy 4-cart Solo match (3 hard NPCs + deterministic drive/steer/hop workload)
 * across Cart Rave, Storerooms, Sundial Station, Night Shift, Red Rock Rim and Last Checkout
 * at both High and Low presets, and records frame times, draw calls, triangles, CPU/render breakdown,
 * memory, startup markers, long animation frames, and errors.
 *
 * Usage:
 *   node scripts/arena-perf-baseline.mjs
 *   node scripts/arena-perf-baseline.mjs --dist .diag-captures/five/fog-build --out shots/arena-perf-01/baseline.json
 *   node scripts/arena-perf-baseline.mjs --dist dist --arenas classicRecord --presets high --duration 15000
 *   Add --idle-cpu 25 to wait for two quiet seconds before each launch.
 */

import http from "node:http";
import { cpus } from "node:os";
import { createHash } from "node:crypto";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, extname, join, dirname, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const ALL_ARENAS = [
  { id: "classicRecord", name: "Cart Rave" },
  { id: "backrooms", name: "Storerooms" },
  { id: "zanzibar", name: "Sundial Station" },
  { id: "rooftop", name: "Night Shift" },
  { id: "slickrockDivide", name: "Red Rock Rim" },
  { id: "lastCheckout", name: "Last Checkout" },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".opus": "audio/ogg; codecs=opus",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

const LAUNCH_ARGS = [
  "--enable-gpu",
  "--ignore-gpu-blocklist",
  "--use-gl=angle",
  "--enable-precise-memory-info",
  "--force-device-scale-factor=1",
  "--mute-audio",
  "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling",
];

function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) {
      out[a.slice(2, eq)] = a.slice(eq + 1);
      continue;
    }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i += 1;
    } else {
      out[key] = true;
    }
  }
  return out;
}

async function sha256(filePath) {
  return createHash("sha256").update(await readFile(filePath)).digest("hex");
}

async function inspectBuild(distDir) {
  const html = await readFile(join(distDir, "index.html"), "utf8");
  const indexMatch = html.match(/assets\/index-([^"']+\.js)/);
  if (!indexMatch) throw new Error(`Could not find index bundle in ${distDir}/index.html`);
  const indexRel = indexMatch[0];
  const assetFiles = await readdir(join(distDir, "assets"));
  /** @type {Record<string, { file: string, sha256: string }>} */
  const chunks = {};
  for (const prefix of ["classicRecord", "backroomsSupermarket", "zanzibarPlatform", "rooftop", "slickrockDivide", "lastCheckout"]) {
    const found = assetFiles.find((f) => f.startsWith(`${prefix}-`) && f.endsWith(".js"));
    if (found) {
      chunks[prefix] = { file: `assets/${found}`, sha256: await sha256(join(distDir, "assets", found)) };
    }
  }
  return {
    dist: relative(process.cwd(), distDir),
    index: indexRel,
    indexSha256: await sha256(join(distDir, indexRel)),
    chunks,
  };
}

function startDistServer(distDir) {
  return new Promise((resolvePromise, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
        // This offline server has no lobby. Model the empty response instead
        // of generating a spurious console error on every launch.
        if (reqUrl.pathname === "/api/playing") {
          res.writeHead(200, { "Content-Type": MIME[".json"] });
          res.end(JSON.stringify({ n: 0 }));
          return;
        }
        let pathname = decodeURIComponent(reqUrl.pathname);
        if (pathname === "/" || pathname === "") pathname = "/index.html";
        const filePath = resolve(distDir, `.${pathname}`);
        if (!filePath.startsWith(distDir)) {
          res.writeHead(403);
          res.end("Forbidden");
          return;
        }
        const data = await readFile(filePath);
        const type = MIME[extname(filePath).toLowerCase()] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Failed to bind static server"));
        return;
      }
      resolvePromise({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function summarizeFrameTimes(samples) {
  if (!samples.length) return null;
  const sorted = samples.slice().sort((a, b) => a - b);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  const sum = samples.reduce((a, b) => a + b, 0);
  const avgMs = sum / samples.length;
  const slowCount = Math.max(1, Math.ceil(sorted.length * 0.01));
  const slowSlice = sorted.slice(sorted.length - slowCount);
  const slowAvgMs = slowSlice.reduce((a, b) => a + b, 0) / slowSlice.length;
  return {
    frames: samples.length,
    totalMs: Number(sum.toFixed(1)),
    avgMs: Number(avgMs.toFixed(2)),
    avgFps: Number((1000 / avgMs).toFixed(1)),
    medianMs: Number(pct(0.5).toFixed(2)),
    p95Ms: Number(pct(0.95).toFixed(2)),
    p99Ms: Number(pct(0.99).toFixed(2)),
    onePercentLowFps: Number((1000 / slowAvgMs).toFixed(1)),
    minMs: Number(sorted[0].toFixed(2)),
    maxHitchMs: Number(sorted[sorted.length - 1].toFixed(2)),
    over16_7ms: samples.filter((ms) => ms > 16.7).length,
    over33_3ms: samples.filter((ms) => ms > 33.3).length,
    over50ms: samples.filter((ms) => ms > 50).length,
    over66_7ms: samples.filter((ms) => ms > 66.7).length,
  };
}

// Sample on the Node side, outside the page's animation callbacks. Windows
// already includes interrupt time in sys. Never discard a slow frame.
function readCpu() {
  const cores = cpus();
  let idle = 0, total = 0;
  for (const { times } of cores) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle;
  }
  return { idle, total, count: cores.length };
}

function busyPercent(before, after) {
  const elapsed = after.total - before.total;
  if (!before.count || before.count !== after.count || elapsed <= 0) return null;
  const idle = after.idle - before.idle;
  if (idle < 0 || idle > elapsed) return null;
  return Math.round(1000 * (1 - idle / elapsed)) / 10;
}

async function waitForIdle(limit) {
  if (limit === undefined) return null;
  if (typeof limit !== "string" || !(Number(limit) > 0 && Number(limit) <= 100)) {
    throw new Error("--idle-cpu requires a percentage in (0, 100]");
  }
  const start = Date.now();
  let before = readCpu();
  const quiet = [];
  while (Date.now() - start < 120000) {
    await sleep(1000);
    const after = readCpu();
    const busy = busyPercent(before, after);
    if (busy === null) throw new Error("Host CPU counters unavailable");
    if (busy <= Number(limit)) quiet.push(busy);
    else quiet.length = 0;
    if (quiet.length === 2) return { limit: Number(limit), waitedMs: Date.now() - start, busyPct: quiet };
    before = after;
  }
  throw new Error(`Host CPU did not settle at or below ${limit}% within two minutes`);
}

async function holdKey(page, code) {
  await page.evaluate((c) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: c, bubbles: true }));
  }, code);
}

async function releaseKey(page, code) {
  await page.evaluate((c) => {
    window.dispatchEvent(new KeyboardEvent("keyup", { code: c, bubbles: true }));
  }, code);
}

async function runSingle(chromium, baseUrl, arena, preset, durationMs, headed) {
  const browser = await chromium.launch({
    headless: !headed,
    channel: "chrome",
    args: LAUNCH_ARGS,
  });

  const pageErrors = [];
  const consoleErrors = [];
  const asset404s = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      screen: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });

    await context.addInitScript(
      (seed) => {
        try {
          localStorage.clear();
          for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
        } catch {
          /* ignore */
        }
        window.__arenaPerfContextLosses = [];
        // Browser frame duration includes time outside the game's JS callbacks.
        window.__arenaLongFrames = [];
        if (PerformanceObserver.supportedEntryTypes.includes("long-animation-frame")) {
          new PerformanceObserver((list) => {
            for (const frame of list.getEntries()) {
              window.__arenaLongFrames.push({
                startMs: frame.startTime,
                durationMs: frame.duration,
                renderStartMs: frame.renderStart,
                styleAndLayoutStartMs: frame.styleAndLayoutStart,
                blockingMs: frame.blockingDuration,
                scriptDurationsMs: frame.scripts.map((script) => script.duration),
              });
            }
          }).observe({ type: "long-animation-frame" });
        }
        document.addEventListener(
          "webglcontextlost",
          (e) => window.__arenaPerfContextLosses.push({ at: performance.now(), msg: e.statusMessage || "" }),
          true,
        );
      },
      {
        cartRaveUsername: "ArenaPerf",
        cartRaveHowToSeen: "1",
        cartRaveBootSeen: "1",
        cartRaveLevel: arena.id,
        cartRaveDevUnlocks: "all",
        cartRaveAiDifficulty: "hard",
        cartRaveQualityTier: preset,
        cartRaveTierMigration: "2",
        cartRaveMuted: "true",
        cartRaveVolume: "0",
      },
    );

    const page = await context.newPage();
    // Skip the local-only Eruda developer console during performance runs.
    await page.route(/^https:\/\/(unpkg\.com\/eruda|cdn\.jsdelivr\.net\/npm\/eruda)/,
      route => route.fulfill({ status: 204 }));
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});

    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("response", (res) => {
      if (res.status() === 404 && new URL(res.url()).pathname.startsWith("/assets/")) {
        asset404s.push(res.url());
      }
    });

    const targetUrl = new URL(baseUrl);
    targetUrl.searchParams.set("room", "solo");
    targetUrl.searchParams.set("level", arena.id);
    targetUrl.searchParams.set("preset", preset);
    targetUrl.searchParams.set("diag", "1");
    targetUrl.searchParams.set("analytics", "off");
    targetUrl.searchParams.set("perfPump", "1");

    await page.goto(targetUrl.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForFunction(
      () => {
        const d = /** @type {any} */ (window).__ccDiag;
        if (!d?.active || d.snapshot?.("round")?.phase !== "running") {
          window.__arenaPreviousPollMs = performance.now();
          return false;
        }
        // Start on the first observed running frame. Keep the original drive
        // window separate so old steady-state captures stay comparable.
        const entry = window.__arenaEntry = { startMs: performance.now(), frames: [] };
        let last = entry.startMs;
        requestAnimationFrame(function tick() {
          const now = performance.now();
          entry.frames.push(now - last);
          last = now;
          if (now - entry.startMs < 1200) requestAnimationFrame(tick);
        });
        return true;
      },
      undefined,
      { timeout: 60000 },
    );

    const startup = await page.evaluate(() => {
      const runningMs = window.__arenaEntry.startMs;
      const timeline = window.__ccDiag.snapshot("boot")?.timeline ?? [];
      const elapsed = (name) => {
        const marker = timeline.findLast((entry) => entry.name === name);
        return marker ? runningMs - marker.tMs : null;
      };
      return {
        runningMs,
        transitionGapMs: window.__arenaPreviousPollMs == null ? null : runningMs - window.__arenaPreviousPollMs,
        playToRunningMs: elapsed("play-entry"),
        readyToRunningMs: elapsed("carts-ready"),
        timeline,
      };
    });
    const loadedLevel = await page.evaluate(() => window.__ccDiag.snapshot("round")?.levelId ?? null);
    if (loadedLevel !== arena.id) {
      throw new Error(`Expected level ${arena.id}, got ${loadedLevel}`);
    }

    // Settle post-countdown so warmup/first-frame noise is excluded from steady-state timing.
    await sleep(1200);

    // Start RAF frame-delta + heap memory recorder.
    await page.evaluate(() => {
      const mem = /** @type {any} */ (performance).memory;
      const state = {
        active: true,
        frames: /** @type {number[]} */ ([]),
        hitches: [],
        startMs: performance.now(),
        firstRafMs: null,
        firstCallbackDelayMs: null,
        last: null,
        startHeapMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
        peakHeapMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
      };
      /** @type {any} */ (window).__arenaPerfRec = state;
      function tick(now) {
        if (!state.active) return;
        const dt = state.last === null ? 0 : now - state.last;
        if (dt > 50) state.hitches.push({ startMs: state.last, durationMs: dt });
        state.last = now;
        if (dt > 0) state.frames.push(dt);
        if (mem) {
          const used = mem.usedJSHeapSize / 1048576;
          if (state.peakHeapMB === null || used > state.peakHeapMB) {
            state.peakHeapMB = Number(used.toFixed(2));
          }
        }
        requestAnimationFrame(tick);
      }
      // A blocked first frame can consume most of the drive on Ultra. Start
      // the input clock only after the recorder has a frame timestamp.
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("No animation frame within 60 s")), 60000);
        requestAnimationFrame((now) => {
          clearTimeout(timer);
          state.firstRafMs = now;
          state.firstCallbackDelayMs = performance.now() - state.startMs;
          tick(now);
          resolve(true);
        });
      });
    });

    // Repeat steering and hop inputs. Bot paths and impacts can vary.
    const phases = [
      { keys: ["KeyW", "KeyD"], ms: 1600 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
      { keys: ["KeyW", "KeyA"], ms: 1200 },
      { keys: ["KeyW", "KeyD"], ms: 1600 },
      { keys: ["KeyW", "KeyA", "Space"], ms: 1200 },
      { keys: ["KeyW", "KeyD"], ms: 1600 },
      { keys: ["KeyW", "KeyA"], ms: 1200 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
      { keys: ["KeyW", "KeyA"], ms: 1600 },
      { keys: ["KeyW", "KeyD"], ms: 1600 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
      { keys: ["KeyW", "KeyA"], ms: 1200 },
    ];
    const startMs = Date.now();
    const hostCpu = [];
    let previousCpu = readCpu();
    let phaseIdx = 0;
    while (Date.now() - startMs < durationMs) {
      const step = phases[phaseIdx % phases.length];
      phaseIdx += 1;
      for (const k of step.keys) await holdKey(page, k);
      const remaining = Math.max(200, Math.min(step.ms, durationMs - (Date.now() - startMs)));
      await sleep(remaining);
      for (const k of step.keys) await releaseKey(page, k);
      const currentCpu = readCpu();
      hostCpu.push({ driveMs: Date.now() - startMs, busyPct: busyPercent(previousCpu, currentCpu) });
      previousCpu = currentCpu;
    }

    const captured = await page.evaluate(() => {
      const rec = /** @type {any} */ (window).__arenaPerfRec;
      if (rec) rec.active = false;
      const mem = /** @type {any} */ (performance).memory;
      const diag = /** @type {any} */ (window).__ccDiag;
      const perf = diag?.snapshot?.("perf") ?? null;
      const resources = diag?.snapshot?.("resources") ?? null;
      const runtime = diag?.snapshot?.("runtime") ?? null;
      const round = diag?.snapshot?.("round") ?? null;
      const build = /** @type {any} */ (window).__ccBuild ?? null;
      const mainCanvas = document.querySelector("canvas#game");
      // The game already owns this canvas. Only the bound context can be returned.
      const backend = mainCanvas?.getContext("webgl2") ? "webgl2"
        : mainCanvas?.getContext("webgpu") ? "webgpu" : null;
      return {
        botCount: diag?.snapshot?.("ai")?.count ?? null,
        sample: {
          startMs: rec?.startMs,
          firstRafMs: rec?.firstRafMs,
          firstCallbackDelayMs: rec?.firstCallbackDelayMs,
          lastRafMs: rec?.last,
          hitches: rec?.hitches,
        },
        longAnimationFrames: window.__arenaLongFrames,
        entryFrames: window.__arenaEntry.frames,
        frames: rec?.frames ?? [],
        memory: {
          startHeapMB: rec?.startHeapMB ?? null,
          peakHeapMB: rec?.peakHeapMB ?? null,
          endHeapMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
        },
        loopRound: perf?.loopRound ?? null,
        longTasks: perf?.longTasks ?? null,
        resources,
        runtime,
        round,
        build,
        canvas: { backend, width: mainCanvas?.width ?? null, height: mainCanvas?.height ?? null },
        contextLosses: /** @type {any} */ (window).__arenaPerfContextLosses ?? [],
      };
    });

    const summary = summarizeFrameTimes(captured.frames);
    return {
      arena: arena.id,
      arenaName: arena.name,
      preset,
      durationMs,
      frameSummary: summary,
      entrySummary: summarizeFrameTimes(captured.entryFrames),
      startup,
      botCount: captured.botCount,
      sample: captured.sample,
      hostCpu,
      longAnimationFrames: captured.longAnimationFrames,
      loopRound: captured.loopRound,
      memory: captured.memory,
      resources: captured.resources,
      runtime: captured.runtime,
      canvas: captured.canvas,
      longTasks: captured.longTasks,
      errors: {
        pageErrors,
        consoleErrors: consoleErrors.filter((e) => !/ERR_CONNECTION_REFUSED|\/api\/playing|analytics/i.test(e)),
        asset404s,
        contextLosses: captured.contextLosses,
      },
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distDir = resolve(process.cwd(), typeof args.dist === "string" ? args.dist : ".diag-captures/five/fog-build");
  if (!existsSync(join(distDir, "index.html"))) {
    console.error(`[arena-perf] Missing ${distDir}/index.html`);
    process.exit(2);
  }
  const outPath = resolve(
    process.cwd(),
    typeof args.out === "string" ? args.out : "shots/arena-perf-01/baseline.json",
  );
  const durationMs = Number(typeof args.duration === "string" ? args.duration : 15000);
  const headed = args.headed === true;
  const presets = (typeof args.presets === "string" ? args.presets : "high,low")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const arenaFilter = typeof args.arenas === "string"
    ? new Set(args.arenas.split(",").map((s) => s.trim()).filter(Boolean))
    : null;
  const arenas = arenaFilter ? ALL_ARENAS.filter((a) => arenaFilter.has(a.id)) : ALL_ARENAS;
  if (arenaFilter && arenas.length !== arenaFilter.size) {
    throw new Error("Unknown arena in --arenas=" + args.arenas);
  }

  await mkdir(dirname(outPath), { recursive: true });
  const buildBefore = await inspectBuild(distDir);
  const { server, url: baseUrl } = await startDistServer(distDir);
  const { chromium } = await import("playwright");

  const runs = [];
  try {
    console.log(`[arena-perf] build=${buildBefore.dist} (${buildBefore.index}) duration=${durationMs}ms presets=${presets.join(",")}`);
    for (const preset of presets) {
      for (const arena of arenas) {
        const idleCheck = await waitForIdle(args["idle-cpu"]);
        const res = await runSingle(chromium, baseUrl, arena, preset, durationMs, headed);
        runs.push({ ...res, idleCheck });
        const f = res.frameSummary;
        const lr = res.loopRound;
        const busy = res.hostCpu.map((s) => s.busyPct).filter(Number.isFinite);
        console.log(
          `[arena-perf] ${preset.padEnd(4)} ${arena.id.padEnd(16)} `
          + `avg=${f?.avgMs}ms (${f?.avgFps}fps) p95=${f?.p95Ms} p99=${f?.p99Ms} 1%low=${f?.onePercentLowFps}fps max=${f?.maxHitchMs}ms `
          + `calls=${lr?.callsMean ?? "?"}/${lr?.callsMax ?? "?"} tris=${lr?.trianglesMean ?? "?"}/${lr?.trianglesMax ?? "?"} `
          + `sim=${lr?.simMeanMs ?? "?"}ms vis=${lr?.visMeanMs ?? "?"}ms ren=${lr?.visRenderMeanMs ?? "?"}ms `
          + `entryMax=${res.entrySummary?.maxHitchMs}ms `
          + `hostCpuPeak=${busy.length ? Math.max(...busy) + "%" : "unknown"} `
          + `heap=${res.memory.peakHeapMB}MB errs=${res.errors.pageErrors.length}/${res.errors.asset404s.length}`,
        );
      }
    }
  } finally {
    server.close();
  }

  const buildAfter = await inspectBuild(distDir);
  const report = {
    id: "ARENA-PERF-01",
    capturedAt: new Date().toISOString(),
    durationMs,
    headed,
    build: buildBefore,
    frozenBuildUnchanged: JSON.stringify(buildBefore) === JSON.stringify(buildAfter),
    runs,
  };
  await writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`[arena-perf] wrote ${relative(process.cwd(), outPath)} (unchanged=${report.frozenBuildUnchanged})`);
}

main().catch((err) => {
  console.error("[arena-perf] FAILED:", err);
  process.exit(1);
});
