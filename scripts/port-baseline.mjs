/**
 * port-baseline.mjs — Repeatable busy Cart Rave Chrome baseline capture for PORT-01 / PORT-02.
 *
 * Serves the production Vite build (`dist/`) on a local loopback port, launches real Chrome
 * with hardware GPU flags, enters a live 4-cart Solo match on Cart Rave (hard NPCs), drives
 * a deterministic 15 s input sequence, records GPU / resolution / memory / frame-time stats,
 * and saves driving-camera screenshots for ART-01 and PORT-02 comparisons.
 *
 * Usage:
 *   node scripts/port-baseline.mjs
 *   node scripts/port-baseline.mjs --out shots/port-01 --w 1920 --h 1080 --preset high --duration 15000
 *   node scripts/port-baseline.mjs --headed
 */

import http from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, extname, join } from "node:path";
import { execSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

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

function gitSha() {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/**
 * Serve dist/ over local HTTP so production bundle loads identically to browser hosting.
 * @param {string} distDir
 * @returns {Promise<{ server: http.Server, url: string }>}
 */
function startDistServer(distDir) {
  return new Promise((resolvePromise, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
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
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  const sum = samples.reduce((a, b) => a + b, 0);
  const avgMs = sum / samples.length;
  const p99Ms = pct(0.99);
  // 1% low FPS = average of the slowest 1% of frames (at least 1 frame)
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
    p99Ms: Number(p99Ms.toFixed(2)),
    onePercentLowFps: Number((1000 / slowAvgMs).toFixed(1)),
    minMs: Number(sorted[0].toFixed(2)),
    maxHitchMs: Number(sorted[sorted.length - 1].toFixed(2)),
    over16_7ms: samples.filter((ms) => ms > 16.7).length,
    over33_3ms: samples.filter((ms) => ms > 33.3).length,
  };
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distDir = resolve(process.cwd(), "dist");
  if (!existsSync(join(distDir, "index.html"))) {
    console.error("[port-baseline] dist/index.html missing — run `npm run build` first.");
    process.exit(2);
  }

  const outDir = resolve(process.cwd(), typeof args.out === "string" ? args.out : "shots/port-01");
  const width = Number(typeof args.w === "string" ? args.w : 1920);
  const height = Number(typeof args.h === "string" ? args.h : 1080);
  const dpr = Number(typeof args.dpr === "string" ? args.dpr : 1);
  const preset = typeof args.preset === "string" ? args.preset : "high";
  const durationMs = Number(typeof args.duration === "string" ? args.duration : 15000);
  const headed = args.headed === true;

  await mkdir(outDir, { recursive: true });

  const { server, url: baseUrl } = await startDistServer(distDir);
  const { chromium } = await import("playwright");

  const launchArgs = [
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--enable-precise-memory-info",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling",
  ];

  let browser;
  let browserChannel = "chrome";
  try {
    browser = await chromium.launch({
      headless: !headed,
      channel: "chrome",
      args: launchArgs,
    });
  } catch (err) {
    console.warn("[port-baseline] Chrome channel unavailable, falling back to bundled Chromium:", err instanceof Error ? err.message : err);
    browserChannel = "chromium";
    browser = await chromium.launch({
      headless: !headed,
      args: launchArgs,
    });
  }

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: dpr,
    });

    await context.addInitScript(
      (seed) => {
        try {
          for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
        } catch {
          /* ignore */
        }
      },
      {
        cartRaveUsername: "PortBaseline",
        cartRaveHowToSeen: "1",
        cartRaveBootSeen: "1",
        cartRaveLevel: "classic",
        cartRaveAiDifficulty: "hard",
        cartRaveQualityTier: preset,
        cartRaveTierMigration: "2",
      },
    );

    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await cdp.send("Performance.enable").catch(() => {});

    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });

    const targetUrl = new URL(baseUrl);
    targetUrl.searchParams.set("room", "solo");
    targetUrl.searchParams.set("level", "classic");
    targetUrl.searchParams.set("preset", preset);
    targetUrl.searchParams.set("diag", "1");

    console.log(`[port-baseline] launching ${browserChannel} (${width}x${height} @ dpr ${dpr}, preset=${preset})`);
    await page.goto(targetUrl.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });

    // Wait for solo round on Cart Rave to enter RUNNING phase (countdown done, 4 carts live).
    await page.waitForFunction(
      () => {
        const d = /** @type {any} */ (window).__ccDiag;
        return Boolean(d?.active && d.snapshot?.("round")?.phase === "running");
      },
      undefined,
      { timeout: 60000 },
    );

    // Let 0.8s of live play settle so shaders/textures are hot and carts are upright on the vinyl.
    await sleep(800);

    // Capture a clean upright driving-camera frame on the Cart Rave floor BEFORE frame timing
    // starts (zero impact on frame-time stats; gives ART-01 crisp proportions & lighting).
    const screenshots = [];
    await page.evaluate(() => {
      const hud = document.getElementById("hud");
      if (hud) hud.style.visibility = "hidden";
    });
    await sleep(100);
    await page.screenshot({ path: join(outDir, "cart-rave-clean-driving.png"), fullPage: false });
    screenshots.push("cart-rave-clean-driving.png");
    await page.evaluate(() => {
      const hud = document.getElementById("hud");
      if (hud) hud.style.visibility = "";
    });
    await sleep(400);

    // Start in-page frame-time + heap memory recorder.
    await page.evaluate(() => {
      const mem = /** @type {any} */ (performance).memory;
      const state = {
        active: true,
        frames: /** @type {number[]} */ ([]),
        last: performance.now(),
        startHeapMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
        peakHeapMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
        totalHeapMB: mem ? Number((mem.totalJSHeapSize / 1048576).toFixed(2)) : null,
        heapLimitMB: mem ? Number((mem.jsHeapSizeLimit / 1048576).toFixed(2)) : null,
      };
      /** @type {any} */ (window).__portBaseline = state;
      function tick(now) {
        if (!state.active) return;
        const dt = now - state.last;
        state.last = now;
        if (dt > 0 && dt < 5000) state.frames.push(dt);
        if (mem) {
          const used = mem.usedJSHeapSize / 1048576;
          if (state.peakHeapMB === null || used > state.peakHeapMB) {
            state.peakHeapMB = Number(used.toFixed(2));
          }
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });

    // Deterministic busy driving choreography around the Cart Rave vinyl ring (steer off
    // spawn line so the player orbits the dancefloor and clashes with the 3 hard NPCs).
    // IMPORTANT: Take ZERO screenshots during the frame-time measurement window so
    // Playwright compositor readbacks never contaminate p99 / 1% low / maxHitchMs.
    const startMs = Date.now();
    const phases = [
      { keys: ["KeyW", "KeyD"], ms: 1600 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
      { keys: ["KeyW", "KeyA"], ms: 1100 },
      { keys: ["KeyW", "KeyD"], ms: 1700 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
      { keys: ["KeyW", "KeyA"], ms: 1200 },
      { keys: ["KeyW", "KeyD"], ms: 1700 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
      { keys: ["KeyW", "KeyA"], ms: 1200 },
      { keys: ["KeyW", "KeyD"], ms: 1700 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
    ];

    for (const step of phases) {
      if (Date.now() - startMs >= durationMs) break;
      for (const k of step.keys) await holdKey(page, k);
      const remaining = Math.max(200, Math.min(step.ms, durationMs - (Date.now() - startMs)));
      await sleep(remaining);
      for (const k of step.keys) await releaseKey(page, k);
    }

    // Stop frame recorder BEFORE taking screenshots so readback stalls don't skew metrics.
    const captured = await page.evaluate(() => {
      const state = /** @type {any} */ (window).__portBaseline;
      if (state) state.active = false;
      const mem = /** @type {any} */ (performance).memory;

      // Probe GPU from existing WebGL canvas or fresh context.
      let gpuRenderer = "unknown";
      let gpuVendor = "unknown";
      let webglVersion = "unknown";
      try {
        const c = document.createElement("canvas");
        const gl = c.getContext("webgl2") || c.getContext("webgl");
        if (gl) {
          webglVersion = gl.getParameter(gl.VERSION) || "webgl";
          const ext = gl.getExtension("WEBGL_debug_renderer_info");
          if (ext) {
            gpuRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
            gpuVendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL));
          } else {
            gpuRenderer = String(gl.getParameter(gl.RENDERER));
            gpuVendor = String(gl.getParameter(gl.VENDOR));
          }
        }
      } catch {
        /* ignore */
      }

      const mainCanvas = document.querySelector("canvas");
      const diagRound = /** @type {any} */ (window).__ccDiag?.snapshot?.("round") ?? null;
      const build = /** @type {any} */ (window).__ccBuild ?? null;

      return {
        frames: state?.frames ?? [],
        memory: {
          startHeapMB: state?.startHeapMB ?? null,
          peakHeapMB: state?.peakHeapMB ?? null,
          endHeapMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
          totalHeapMB: mem ? Number((mem.totalJSHeapSize / 1048576).toFixed(2)) : null,
          heapLimitMB: mem ? Number((mem.jsHeapSizeLimit / 1048576).toFixed(2)) : null,
        },
        gpu: { vendor: gpuVendor, renderer: gpuRenderer, webglVersion },
        resolution: {
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          devicePixelRatio: window.devicePixelRatio,
          canvasWidth: mainCanvas?.width ?? null,
          canvasHeight: mainCanvas?.height ?? null,
        },
        build,
        round: diagRound,
        userAgent: navigator.userAgent,
      };
    });

    // Capture driving-camera action frames AFTER frame timing finishes.
    for (let i = 1; i <= 3; i += 1) {
      await holdKey(page, "KeyW");
      await holdKey(page, "KeyD");
      await sleep(750);
      const name = `cart-rave-action-0${i}.png`;
      await page.screenshot({ path: join(outDir, name), fullPage: false });
      screenshots.push(name);
      await releaseKey(page, "KeyW");
      await releaseKey(page, "KeyD");
    }

    const cdpMetrics = await cdp.send("Performance.getMetrics").catch(() => ({ metrics: [] }));
    const cdpMap = Object.fromEntries((cdpMetrics.metrics || []).map((m) => [m.name, m.value]));

    const frameStats = summarizeFrameTimes(captured.frames);
    const report = {
      id: "PORT-01-chrome-baseline",
      capturedAt: new Date().toISOString(),
      gitSha: gitSha(),
      build: captured.build,
      environment: {
        platform: process.platform,
        arch: process.arch,
        browserChannel,
        headed,
        userAgent: captured.userAgent,
      },
      scenario: {
        mode: "solo",
        level: "classic",
        aiDifficulty: "hard",
        qualityTier: preset,
        targetDurationMs: durationMs,
      },
      gpu: captured.gpu,
      resolution: captured.resolution,
      memory: {
        ...captured.memory,
        cdpJSHeapUsedMB: cdpMap.JSHeapUsedSize ? Number((cdpMap.JSHeapUsedSize / 1048576).toFixed(2)) : null,
        cdpJSHeapTotalMB: cdpMap.JSHeapTotalSize ? Number((cdpMap.JSHeapTotalSize / 1048576).toFixed(2)) : null,
        cdpNodes: cdpMap.Nodes ?? null,
      },
      frameTimes: frameStats,
      roundSnapshot: captured.round,
      screenshots,
      errors: {
        pageErrors,
        consoleErrors,
      },
    };

    const reportPath = join(outDir, "chrome-baseline.json");
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

    console.log("\n=== PORT-01 Chrome Baseline Summary ===");
    console.log(`  Revision / Build : ${report.gitSha} (bundle=${report.build?.bundle ?? "n/a"})`);
    console.log(`  GPU              : ${report.gpu.renderer}`);
    console.log(
      `  Resolution       : ${report.resolution.viewportWidth}x${report.resolution.viewportHeight} @ dpr ${report.resolution.devicePixelRatio} (canvas ${report.resolution.canvasWidth}x${report.resolution.canvasHeight})`,
    );
    console.log(
      `  Memory (JS Heap) : start=${report.memory.startHeapMB}MB peak=${report.memory.peakHeapMB}MB end=${report.memory.endHeapMB}MB`,
    );
    if (frameStats) {
      console.log(
        `  Frame Times      : ${frameStats.frames} frames | avg=${frameStats.avgMs}ms (${frameStats.avgFps} fps) | med=${frameStats.medianMs}ms | p95=${frameStats.p95Ms}ms | p99=${frameStats.p99Ms}ms | 1% low=${frameStats.onePercentLowFps} fps | max=${frameStats.maxHitchMs}ms`,
      );
    }
    console.log(`  Errors           : pageErrors=${pageErrors.length}, consoleErrors=${consoleErrors.length}`);
    console.log(`  Report           : ${reportPath}`);
    console.log(`  Screenshots      : ${screenshots.map((s) => join(outDir, s)).join(", ")}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("[port-baseline] FAILED:", err);
  process.exit(1);
});
