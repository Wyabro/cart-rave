/**
 * m4-webgpu-parity.mjs — Live Chrome WebGL vs. WebGPU parity & perf check on Cart Rave (M4 GFX-04).
 *
 * Serves `dist/` read-only over local HTTP, runs matched High-preset 1920x1080 Cart Rave
 * passes for `?renderer=webgl` and `?renderer=webgpu`, captures driving-camera + overview
 * screenshots, records any console/page/WebGPU errors, and times a 10 s busy 4-cart Solo run.
 *
 * Usage:
 *   node scripts/m4-webgpu-parity.mjs
 */

import http from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, extname, join } from "node:path";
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
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".opus": "audio/ogg; codecs=opus",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

const LAUNCH_ARGS = [
  "--enable-gpu",
  "--ignore-gpu-blocklist",
  "--enable-unsafe-webgpu",
  "--use-gl=angle",
  "--enable-precise-memory-info",
  "--force-device-scale-factor=1",
  "--mute-audio",
  "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling",
];

function startDistServer(distDir) {
  return new Promise((resolvePromise, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
        let filePath = join(distDir, urlPath === "/" ? "index.html" : urlPath);
        if (!existsSync(filePath)) filePath = join(distDir, "index.html");
        const data = await readFile(filePath);
        res.writeHead(200, { "Content-Type": MIME[extname(filePath).toLowerCase()] || "application/octet-stream" });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolvePromise({ server, baseUrl: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function summarizeFrames(samples) {
  if (!samples.length) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = samples.reduce((a, b) => a + b, 0);
  const avgMs = sum / samples.length;
  const p = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const top1 = sorted.slice(Math.max(0, Math.floor(sorted.length * 0.99)));
  const low1Avg = top1.reduce((a, b) => a + b, 0) / top1.length;
  return {
    count: samples.length,
    avgMs: Number(avgMs.toFixed(2)),
    avgFps: Number((1000 / avgMs).toFixed(1)),
    p50Ms: Number(p(0.5).toFixed(2)),
    p95Ms: Number(p(0.95).toFixed(2)),
    p99Ms: Number(p(0.99).toFixed(2)),
    onePctLowFps: Number((1000 / low1Avg).toFixed(1)),
    maxHitchMs: Number(sorted[sorted.length - 1].toFixed(2)),
    over16_7ms: samples.filter((ms) => ms > 16.7).length,
  };
}

async function runBackend(chromium, baseUrl, backend, outDir) {
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    args: LAUNCH_ARGS,
  });

  const pageErrors = [];
  const consoleErrors = [];
  const consoleWarnings = [];
  const asset404s = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      screen: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });

    await context.addInitScript(() => {
      try {
        localStorage.clear();
        const seed = {
          cartRaveUsername: "ParityBot",
          cartRaveHowToSeen: "1",
          cartRaveBootSeen: "1",
          cartRaveLevel: "classicRecord",
          cartRaveDevUnlocks: "all",
          cartRaveAiDifficulty: "hard",
          cartRaveQualityTier: "high",
          cartRaveTierMigration: "2",
          cartRaveMuted: "true",
          cartRaveVolume: "0",
        };
        for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
      } catch {
        /* ignore */
      }
    });

    const page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
      else if (m.type() === "warning") consoleWarnings.push(m.text());
    });
    page.on("response", (res) => {
      if (res.status() === 404 && new URL(res.url()).pathname.startsWith("/assets/")) {
        asset404s.push(res.url());
      }
    });

    const targetUrl = new URL(baseUrl);
    targetUrl.searchParams.set("room", "solo");
    targetUrl.searchParams.set("level", "classicRecord");
    targetUrl.searchParams.set("preset", "high");
    targetUrl.searchParams.set("renderer", backend);
    targetUrl.searchParams.set("diag", "1");
    targetUrl.searchParams.set("perfPump", "1");

    await page.goto(targetUrl.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForFunction(
      () => Boolean(window.__ccDiag?.active && window.__ccDiag.snapshot?.("round")?.phase === "running"),
      undefined,
      { timeout: 60000 },
    );

    await sleep(1500);

    // 1. Capture driving-camera parity shot BEFORE timing window.
    await page.screenshot({ path: join(outDir, `cart-rave-${backend}-drive.png`) });

    // 2. Inspect GPU / fallback state.
    const gpuProbe = await page.evaluate(async () => {
      const hasNavGpu = "gpu" in navigator && Boolean(navigator.gpu);
      let adapterInfo = null;
      if (hasNavGpu) {
        try {
          const adapter = await navigator.gpu.requestAdapter();
          adapterInfo = adapter?.info ? {
            vendor: adapter.info.vendor,
            architecture: adapter.info.architecture,
            device: adapter.info.device,
            description: adapter.info.description,
          } : Boolean(adapter);
        } catch (err) {
          adapterInfo = String(err);
        }
      }
      const perf = window.__ccDiag?.snapshot?.("perf") ?? null;
      return { hasNavGpu, adapterInfo, perf };
    });

    // 3. Time 10 s busy 4-cart Solo driving (zero screenshots during timing window).
    await page.evaluate(() => {
      const mem = performance.memory;
      const state = {
        active: true,
        frames: [],
        last: performance.now(),
        peakHeapMB: mem ? Number((mem.usedJSHeapSize / 1048576).toFixed(2)) : null,
      };
      window.__parityRec = state;
      function tick(now) {
        if (!state.active) return;
        const dt = now - state.last;
        state.last = now;
        if (dt > 0 && dt < 5000) state.frames.push(dt);
        if (mem) {
          const used = mem.usedJSHeapSize / 1048576;
          if (state.peakHeapMB === null || used > state.peakHeapMB) state.peakHeapMB = Number(used.toFixed(2));
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });

    const phases = [
      { keys: ["KeyW", "KeyD"], ms: 1800 },
      { keys: ["KeyW", "KeyD", "Space"], ms: 1400 },
      { keys: ["KeyW", "KeyA"], ms: 1800 },
      { keys: ["KeyW", "KeyA", "Space"], ms: 1400 },
      { keys: ["KeyW", "KeyD"], ms: 1800 },
      { keys: ["KeyW", "Space"], ms: 1800 },
    ];
    for (const ph of phases) {
      for (const k of ph.keys) {
        await page.evaluate((c) => window.dispatchEvent(new KeyboardEvent("keydown", { code: c, bubbles: true })), k);
      }
      await sleep(ph.ms);
      for (const k of ph.keys) {
        await page.evaluate((c) => window.dispatchEvent(new KeyboardEvent("keyup", { code: c, bubbles: true })), k);
      }
    }

    const rec = await page.evaluate(() => {
      const s = window.__parityRec;
      s.active = false;
      return { frames: s.frames, peakHeapMB: s.peakHeapMB };
    });

    // 4. Capture post-action driving shot.
    await page.screenshot({ path: join(outDir, `cart-rave-${backend}-action.png`) });

    const fellBackToWebGl = consoleWarnings.some((w) => w.includes("falling back to WebGLRenderer"));

    return {
      requested: backend,
      actualBackend: backend === "webgpu" && !fellBackToWebGl ? "webgpu" : "webgl",
      fellBackToWebGl,
      gpuProbe,
      frames: summarizeFrames(rec.frames),
      peakHeapMB: rec.peakHeapMB,
      pageErrors,
      consoleErrors: consoleErrors.slice(0, 20),
      consoleWarnings: consoleWarnings.filter((w) => /webgpu|wgsl|tsl|shader|fallback/i.test(w)).slice(0, 20),
      asset404s,
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  const { chromium } = await import("playwright");
  const distDir = resolve("dist");
  const outDir = resolve("shots/m4-gfx-04");
  await mkdir(outDir, { recursive: true });

  const { server, baseUrl } = await startDistServer(distDir);
  try {
    const webgl = await runBackend(chromium, baseUrl, "webgl", outDir);
    const webgpu = await runBackend(chromium, baseUrl, "webgpu", outDir);
    const report = { capturedAt: new Date().toISOString(), webgl, webgpu };
    await writeFile(join(outDir, "results.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
