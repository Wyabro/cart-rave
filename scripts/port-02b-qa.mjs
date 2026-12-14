/**
 * PORT-02B read-only runtime QA. Serves the existing production dist/ for Chrome
 * and drives the existing packaged CartClash.exe for Electron. No game source or
 * package contents are changed.
 *
 * node scripts/port-02b-qa.mjs perf --trials=3 --duration=60000
 * node scripts/port-02b-qa.mjs arenas
 */
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium, _electron } from "playwright";

const ROOT = resolve(process.cwd());
const DIST = resolve(ROOT, process.env.CART_QA_DIST || "dist");
const MANIFEST_PATH = resolve(ROOT, process.env.CART_QA_MANIFEST || "release/FROZEN_COMPARISON.json");
export const FROZEN_MANIFEST = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const EXE = resolve(ROOT, FROZEN_MANIFEST.artifacts.executable);
export const EXPECTED_BUNDLE = FROZEN_MANIFEST.bundle;
const WIDTH = 1920;
const HEIGHT = 1080;
const ARENAS = ["classicRecord", "backrooms", "zanzibar", "rooftop", "slickrockDivide", "testArena"];
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".wasm": "application/wasm",
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2",
  ".woff": "font/woff", ".ttf": "font/ttf", ".opus": "audio/ogg; codecs=opus",
  ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav",
};
const LAUNCH_ARGS = [
  "--enable-gpu", "--ignore-gpu-blocklist", "--use-gl=angle", "--enable-precise-memory-info",
  "--force-device-scale-factor=1", "--mute-audio",
  "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling",
];
const PHASES = [
  { keys: ["KeyW", "KeyD"], ms: 1600 },
  { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
  { keys: ["KeyW", "KeyA"], ms: 1100 },
  { keys: ["KeyW", "KeyD"], ms: 1700 },
  { keys: ["KeyW", "KeyD", "Space"], ms: 1200 },
  { keys: ["KeyW", "KeyA"], ms: 1200 },
];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq >= 0) out[a.slice(2, eq)] = a.slice(eq + 1);
    else {
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) { out[a.slice(2)] = next; i += 1; }
      else out[a.slice(2)] = true;
    }
  }
  return out;
}

export async function startDistServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === "/" || pathname === "") pathname = "/index.html";
      const filePath = resolve(DIST, `.${pathname}`);
      if (!filePath.startsWith(DIST)) { res.writeHead(403); res.end("Forbidden"); return; }
      const data = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": MIME[extname(filePath).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(data);
    } catch { res.writeHead(404); res.end("Not found"); }
  });
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolvePromise);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No static server address");
  return { server, baseUrl: `http://127.0.0.1:${address.port}/` };
}

function seedScript(seed) {
  try {
    localStorage.clear();
    sessionStorage.clear();
    for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value);
  } catch { /* fresh automation profile may deny storage before origin boot */ }
  window.__port02bContextLosses = [];
  document.addEventListener("webglcontextlost", (event) => {
    window.__port02bContextLosses.push({ at: performance.now(), message: event.statusMessage || "" });
  }, true);
}

function seed(level, username) {
  return {
    cartRaveUsername: username,
    cartRaveHowToSeen: "1",
    cartRaveBootSeen: "1",
    cartRaveLevel: level,
    cartRaveAiDifficulty: "hard",
    cartRaveQualityTier: "high",
    cartRaveTierMigration: "2",
    cartRaveMuted: "true",
    cartRaveVolume: "0",
  };
}

export async function launchRuntime(runtime, { baseUrl, level = "classicRecord", room = "solo", label = "perf", extraParams = {} } = {}) {
  const token = `port02b-${runtime}-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const target = new URL(runtime === "chrome" ? baseUrl : "app://cart-clash/index.html");
  target.searchParams.set("room", room);
  target.searchParams.set("level", level);
  target.searchParams.set("preset", "high");
  target.searchParams.set("diag", "1");
  target.searchParams.set("nettest", "1");
  for (const [key, value] of Object.entries(extraParams)) target.searchParams.set(key, String(value));
  let browser = null;
  let electronApp = null;
  let context;
  let page;
  const errors = { pageErrors: [], consoleErrors: [] };
  if (runtime === "chrome") {
    browser = await chromium.launch({
      headless: false,
      channel: "chrome",
      args: [...LAUNCH_ARGS, "--window-position=0,0", `--port02b-token=${token}`],
    });
    context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT }, screen: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1,
    });
    await context.addInitScript(seedScript, seed(level, `PORT02B-${runtime}`));
    page = await context.newPage();
  } else if (runtime === "electron") {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const profile = resolve(ROOT, "tmp/port-02b/profiles", token);
    // Seed a dedicated profile in a separate menu launch. The measured launch then
    // enters Solo directly, avoiding a reload/double-navigation race in the shell.
    const prep = await _electron.launch({
      executablePath: EXE, cwd: ROOT, env, timeout: 60000,
      args: [...LAUNCH_ARGS, `--user-data-dir=${profile}`, `--port02b-token=${token}-prep`],
    });
    const prepPage = await prep.firstWindow();
    await prepPage.waitForFunction(() => window.__cartRaveBootstrapped === true, undefined, { timeout: 60000 });
    await prepPage.evaluate((values) => {
      localStorage.clear();
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    }, seed(level, `PORT02B-${runtime}`));
    await prep.close();
    electronApp = await _electron.launch({
      executablePath: EXE, cwd: ROOT, env, timeout: 60000,
      args: [...LAUNCH_ARGS, `--user-data-dir=${profile}`, `--url=${target.toString()}`, `--port02b-token=${token}`],
    });
    page = await electronApp.firstWindow();
    context = page.context();
    await electronApp.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setContentSize(1920, 1080);
      win.setPosition(0, 0);
      win.show();
      win.focus();
    });
  } else throw new Error(`Unknown runtime ${runtime}`);

  page.on("pageerror", (error) => errors.pageErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.consoleErrors.push(message.text()); });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await cdp.send("Performance.enable").catch(() => {});
  if (runtime === "chrome") await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.bringToFront().catch(() => {});
  await page.waitForFunction(() => window.__ccDiag?.active && window.__ccTest?.ready, undefined, { timeout: 60000 });

  return {
    runtime, token, page, context, cdp, errors, electronApp, browser,
    async close() {
      if (electronApp) await electronApp.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    },
  };
}

export async function waitRunning(page, level, outDir = resolve(ROOT, "shots/port-02b")) {
  try {
    await page.waitForFunction((expected) => {
      const round = window.__ccDiag?.snapshot?.("round");
      return round?.phase === "running" && round?.levelId === expected;
    }, level, { timeout: 60000 });
  } catch (error) {
    const state = await page.evaluate(() => ({
      url: location.href,
      round: window.__ccDiag?.snapshot?.("round") ?? null,
      net: window.__ccTest?.getState?.() ?? null,
      build: window.__ccBuild ?? null,
    })).catch(() => null);
    console.error(`[PORT-02B] waitRunning(${level}) last state: ${JSON.stringify(state)}`);
    const failureShot = resolve(outDir, `wait-failure-${level}-${Date.now()}.png`);
    await mkdir(resolve(failureShot, ".."), { recursive: true });
    await page.screenshot({ path: failureShot, fullPage: false }).catch(() => {});
    throw error;
  }
}

export async function holdKey(page, code) {
  await page.evaluate((key) => window.dispatchEvent(new KeyboardEvent("keydown", { code: key, bubbles: true })), code);
}
export async function releaseKey(page, code) {
  await page.evaluate((key) => window.dispatchEvent(new KeyboardEvent("keyup", { code: key, bubbles: true })), code);
}

function processMemory(token, runtime) {
  const processName = runtime === "chrome" ? "chrome.exe" : "CartClash.exe";
  const script = `
$all = Get-CimInstance Win32_Process
$roots = @($all | Where-Object { $_.Name -eq '${processName}' -and $_.CommandLine -and $_.CommandLine.Contains('${token}') })
$ids = @($roots | ForEach-Object { $_.ProcessId })
for ($i = 0; $i -lt 8; $i++) {
  $children = @($all | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | ForEach-Object { $_.ProcessId })
  if ($children.Count -eq 0) { break }
  $ids += $children
}
$members = @($all | Where-Object { $_.ProcessId -in $ids })
[ordered]@{
  rootProcesses = $roots.Count
  processCount = $members.Count
  workingSetMB = [math]::Round((($members | Measure-Object WorkingSetSize -Sum).Sum / 1MB), 2)
  privateMB = [math]::Round((($members | Measure-Object PrivatePageCount -Sum).Sum / 1MB), 2)
  processes = @($members | Select-Object ProcessId,ParentProcessId,Name)
} | ConvertTo-Json -Depth 4 -Compress`;
  try {
    const text = execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim();
    return JSON.parse(text);
  } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

function summarize(samples) {
  const values = samples.map((sample) => sample.dt);
  const sorted = values.slice().sort((a, b) => a - b);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  const sum = values.reduce((a, b) => a + b, 0);
  const slowCount = Math.max(1, Math.ceil(sorted.length * 0.01));
  const slow = sorted.slice(-slowCount);
  const slowMean = slow.reduce((a, b) => a + b, 0) / slow.length;
  return {
    frames: values.length, totalMs: Number(sum.toFixed(1)), avgMs: Number((sum / values.length).toFixed(3)),
    avgFps: Number((1000 / (sum / values.length)).toFixed(2)), medianMs: Number(pct(0.5).toFixed(3)),
    p95Ms: Number(pct(0.95).toFixed(3)), p99Ms: Number(pct(0.99).toFixed(3)),
    onePercentLowFps: Number((1000 / slowMean).toFixed(2)), minMs: Number(sorted[0].toFixed(3)),
    maxHitchMs: Number(sorted.at(-1).toFixed(3)),
    over16_7ms: values.filter((v) => v > 16.7).length,
    over33_3ms: values.filter((v) => v > 33.3).length,
    over50ms: values.filter((v) => v > 50).length,
    over100ms: values.filter((v) => v > 100).length,
    over250ms: values.filter((v) => v > 250).length,
    spikes: samples.filter((s) => s.dt > 33.3).sort((a, b) => b.dt - a.dt).slice(0, 30),
  };
}

export async function beginRecorder(page) {
  await page.evaluate(() => {
    const memory = performance.memory;
    const state = {
      active: true, startedAt: performance.now(), last: performance.now(), frames: [], longTasks: [],
      startHeapMB: memory ? memory.usedJSHeapSize / 1048576 : null,
      peakHeapMB: memory ? memory.usedJSHeapSize / 1048576 : null,
    };
    window.__port02b = state;
    const tick = (now) => {
      if (!state.active) return;
      const dt = now - state.last;
      state.last = now;
      const heapMB = memory ? memory.usedJSHeapSize / 1048576 : null;
      if (dt > 0 && dt < 5000) state.frames.push({ t: now - state.startedAt, dt, heapMB });
      if (heapMB !== null) state.peakHeapMB = Math.max(state.peakHeapMB, heapMB);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    try {
      state.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          state.longTasks.push({
            t: entry.startTime - state.startedAt, duration: entry.duration, name: entry.name,
            attribution: entry.attribution?.map((a) => ({ name: a.name, containerType: a.containerType, containerName: a.containerName, containerSrc: a.containerSrc })) ?? [],
          });
        }
      });
      state.observer.observe({ type: "longtask", buffered: false });
    } catch { state.longTaskError = "PerformanceObserver longtask unavailable"; }
  });
}

export async function drive(page, durationMs) {
  const started = Date.now();
  let phase = 0;
  while (Date.now() - started < durationMs) {
    const step = PHASES[phase % PHASES.length];
    phase += 1;
    for (const key of step.keys) await holdKey(page, key);
    await sleep(Math.min(step.ms, Math.max(1, durationMs - (Date.now() - started))));
    for (const key of step.keys) await releaseKey(page, key);
  }
}

export async function endRecorder(page) {
  return page.evaluate(() => {
    const state = window.__port02b;
    state.active = false;
    state.observer?.disconnect();
    const memory = performance.memory;
    const canvas = document.querySelector("canvas");
    let gpu = { vendor: "unknown", renderer: "unknown", webglVersion: "unknown" };
    try {
      const probe = document.createElement("canvas");
      const gl = probe.getContext("webgl2") || probe.getContext("webgl");
      if (gl) {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        gpu = {
          vendor: String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
          renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
          webglVersion: String(gl.getParameter(gl.VERSION)),
        };
      }
    } catch { /* retain unknown */ }
    return {
      samples: state.frames,
      longTasks: state.longTasks,
      longTaskError: state.longTaskError || null,
      memory: {
        startHeapMB: state.startHeapMB, peakHeapMB: state.peakHeapMB,
        endHeapMB: memory ? memory.usedJSHeapSize / 1048576 : null,
        totalHeapMB: memory ? memory.totalJSHeapSize / 1048576 : null,
        heapLimitMB: memory ? memory.jsHeapSizeLimit / 1048576 : null,
      },
      gpu,
      resolution: {
        viewportWidth: innerWidth, viewportHeight: innerHeight, devicePixelRatio,
        canvasWidth: canvas?.width ?? null, canvasHeight: canvas?.height ?? null,
      },
      build: window.__ccBuild ? { sha: window.__ccBuild.sha, builtAt: window.__ccBuild.builtAt, bundle: window.__ccBuild.bundle, runtime: window.__ccBuild.runtime } : null,
      round: window.__ccDiag?.snapshot?.("round") ?? null,
      net: window.__ccTest?.getState?.() ?? null,
      contextLosses: window.__port02bContextLosses ?? [],
      resources: performance.getEntriesByType("resource").map((entry) => ({ name: entry.name, startTime: entry.startTime, duration: entry.duration, initiatorType: entry.initiatorType })),
      userAgent: navigator.userAgent,
      hardwareConcurrency: navigator.hardwareConcurrency,
      visibilityState: document.visibilityState,
      hasFocus: document.hasFocus(),
    };
  });
}

async function perfTrial(runtime, trial, durationMs, outDir, baseUrl) {
  const label = `trial-${trial}`;
  console.log(`[PORT-02B] ${runtime} ${label}: ${durationMs}ms`);
  const client = await launchRuntime(runtime, { baseUrl, label });
  try {
    await waitRunning(client.page, "classicRecord", outDir);
    await sleep(800);
    const memoryBefore = processMemory(client.token, runtime);
    await beginRecorder(client.page);
    const wallStarted = new Date().toISOString();
    await drive(client.page, durationMs);
    const captured = await endRecorder(client.page);
    const memoryAfter = processMemory(client.token, runtime);
    const cdpMetrics = await client.cdp.send("Performance.getMetrics").catch(() => ({ metrics: [] }));
    const cdp = Object.fromEntries((cdpMetrics.metrics || []).map((metric) => [metric.name, metric.value]));
    const report = {
      id: `PORT-02B-${runtime}-${trial}`,
      capturedAt: wallStarted,
      runtime,
      trial,
      targetDurationMs: durationMs,
      build: captured.build,
      scenario: { mode: "solo", level: "classicRecord", aiDifficulty: "hard", qualityTier: "high", warmupMs: 800 },
      userAgent: captured.userAgent,
      hardwareConcurrency: captured.hardwareConcurrency,
      visibilityState: captured.visibilityState,
      hasFocus: captured.hasFocus,
      gpu: captured.gpu,
      resolution: captured.resolution,
      frameTimes: summarize(captured.samples),
      longTasks: captured.longTasks,
      longTaskError: captured.longTaskError,
      memory: {
        ...captured.memory,
        cdpJSHeapUsedMB: cdp.JSHeapUsedSize ? cdp.JSHeapUsedSize / 1048576 : null,
        processTreeBefore: memoryBefore,
        processTreeAfter: memoryAfter,
      },
      round: captured.round,
      contextLosses: captured.contextLosses,
      errors: client.errors,
    };
    await writeFile(join(outDir, `${runtime}-trial-${trial}.json`), `${JSON.stringify(report, null, 2)}\n`);
    await writeFile(join(outDir, `${runtime}-trial-${trial}.raw.json`), `${JSON.stringify({ id: report.id, samples: captured.samples, resources: captured.resources })}\n`);
    console.log(`[PORT-02B] ${runtime} ${trial}: ${report.frameTimes.avgFps} fps, 1% low ${report.frameTimes.onePercentLowFps}, max ${report.frameTimes.maxHitchMs}ms, heap peak ${report.memory.peakHeapMB?.toFixed(1)}MB`);
    if (report.build?.bundle !== EXPECTED_BUNDLE) throw new Error(`Bundle mismatch: ${report.build?.bundle}`);
    if (captured.resolution.canvasWidth !== WIDTH || captured.resolution.canvasHeight !== HEIGHT) throw new Error(`Canvas mismatch: ${JSON.stringify(captured.resolution)}`);
    if (!/RTX 4090/i.test(report.gpu.renderer)) throw new Error(`GPU mismatch: ${report.gpu.renderer}`);
    return report;
  } finally { await client.close(); }
}

async function arenaTrial(runtime, level, outDir, baseUrl, attempt) {
  console.log(`[PORT-02B] arena ${runtime}/${level} attempt ${attempt}`);
  const client = await launchRuntime(runtime, { baseUrl, level, label: `arena-${level}-attempt-${attempt}` });
  try {
    await waitRunning(client.page, level, outDir);
    await sleep(1000);
    const before = await client.page.evaluate(() => window.__ccTest.getState());
    await drive(client.page, 5000);
    const after = await client.page.evaluate(() => ({
      state: window.__ccTest.getState(), round: window.__ccDiag.snapshot("round"),
      build: window.__ccBuild, contextLosses: window.__port02bContextLosses || [],
    }));
    const screenshot = `${runtime}-${level}-attempt-${attempt}.png`;
    await client.page.screenshot({ path: join(outDir, screenshot), fullPage: false });
    const selfBefore = before.carts.find((cart) => cart.slot === before.localSlotIndex);
    const selfAfter = after.state.carts.find((cart) => cart.slot === after.state.localSlotIndex);
    const displacement = selfBefore && selfAfter ? Math.hypot(selfAfter.x - selfBefore.x, selfAfter.z - selfBefore.z) : 0;
    const result = {
      runtime, level, attempt, passed: after.build?.bundle === EXPECTED_BUNDLE && after.round?.phase === "running" && after.round?.levelId === level && after.state.carts.length === 4 && after.contextLosses.length === 0 && client.errors.pageErrors.length === 0,
      build: after.build, round: after.round, cartCount: after.state.carts.length,
      displacementM: displacement, contextLosses: after.contextLosses, errors: client.errors, screenshot,
    };
    await writeFile(join(outDir, `${runtime}-${level}-attempt-${attempt}.json`), `${JSON.stringify(result, null, 2)}\n`);
    console.log(`[PORT-02B] ${runtime}/${level} attempt ${attempt}: ${result.passed ? "PASS" : "FAIL"}, carts=${result.cartCount}, errors=${client.errors.pageErrors.length}`);
    return result;
  } catch (error) {
    const result = { runtime, level, attempt, passed: false, error: error instanceof Error ? error.message : String(error), errors: client.errors };
    await writeFile(join(outDir, `${runtime}-${level}-attempt-${attempt}.json`), `${JSON.stringify(result, null, 2)}\n`);
    console.error(`[PORT-02B] ${runtime}/${level} attempt ${attempt}: ERROR ${result.error}`);
    return result;
  } finally { await client.close(); }
}

async function main() {
  const [command = "perf", ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  if (!existsSync(join(DIST, "index.html")) || !existsSync(EXE)) throw new Error("Existing dist/ or packaged CartClash.exe is missing");
  const outDir = resolve(ROOT, typeof args.out === "string" ? args.out : "shots/port-03b");
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "frozen-manifest.json"), `${JSON.stringify(FROZEN_MANIFEST, null, 2)}\n`);
  const { server, baseUrl } = await startDistServer();
  try {
    if (command === "perf") {
      const trials = Number(args.trials ?? 3);
      const durationMs = Number(args.duration ?? 60000);
      const reports = [];
      for (let trial = 1; trial <= trials; trial += 1) {
        for (const runtime of ["chrome", "electron"]) {
          reports.push(await perfTrial(runtime, trial, durationMs, outDir, baseUrl));
        }
      }
      await writeFile(join(outDir, "performance-trials.json"), `${JSON.stringify(reports, null, 2)}\n`);
    } else if (command === "arenas") {
      const retries = Number(args.retries ?? 1);
      const results = [];
      const attempts = [];
      for (const runtime of ["chrome", "electron"]) {
        for (const level of ARENAS) {
          let result;
          for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
            result = await arenaTrial(runtime, level, outDir, baseUrl, attempt);
            attempts.push(result);
            if (result.passed) break;
            if (attempt <= retries) console.log(`[PORT-02B] retrying ${runtime}/${level}`);
          }
          results.push({ ...result, attempts: attempts.filter((row) => row.runtime === runtime && row.level === level).length });
        }
      }
      await writeFile(join(outDir, "arena-attempts.json"), `${JSON.stringify(attempts, null, 2)}\n`);
      await writeFile(join(outDir, "arena-results.json"), `${JSON.stringify(results, null, 2)}\n`);
      if (results.some((result) => !result.passed)) process.exitCode = 1;
    } else throw new Error(`Unknown command ${command}`);
  } finally { server.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error("[PORT-02B] FAILED", error);
    process.exitCode = 2;
  });
}
