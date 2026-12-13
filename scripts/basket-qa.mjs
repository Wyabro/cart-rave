/**
 * BASKET-QA independent browser regression runner. QA-owned; no gameplay imports.
 *
 * Prerequisites: existing dist/, local Wrangler on :8899 for multiplayer commands.
 *   node scripts/basket-qa.mjs selection
 *   node scripts/basket-qa.mjs physics
 *   node scripts/basket-qa.mjs multiplayer
 *   node scripts/basket-qa.mjs room-perf --duration=60000
 *   node scripts/basket-qa.mjs compare --baseline=shots/basket-qa/room-baseline/room-performance.json --candidate=shots/basket-qa/room-candidate/room-performance.json
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { generateRoomCode } from "../shared/roomCodes.js";
import { beginRecorder, drive, endRecorder, waitRunning } from "./port-02b-qa.mjs";
import {
  basketIdsBySlot,
  compareBasketIdsAcrossClients,
  compareBasketPhysics,
  comparePerformance,
  compareShaderStalls,
  summarizeShaderCalls,
  validateKnockoutCollection,
} from "./basketQaOracle.mjs";

const ROOT = resolve(process.cwd());
const WORKER = "http://127.0.0.1:8899";
const WIDTH = 1920;
const HEIGHT = 1080;
const LAUNCH_ARGS = [
  "--enable-gpu", "--ignore-gpu-blocklist", "--use-gl=angle", "--enable-precise-memory-info",
  "--force-device-scale-factor=1", "--mute-audio", "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
  "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling",
];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const equal = arg.indexOf("=");
    if (equal >= 0) out[arg.slice(2, equal)] = arg.slice(equal + 1);
    else out[arg.slice(2)] = true;
  }
  return out;
}

const [command = "help", ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
const OUT = resolve(ROOT, typeof args.out === "string" ? args.out : `shots/basket-qa/${command}`);

function processMemory(token) {
  if (process.platform !== "win32") return { error: "Process-tree memory is only collected on Windows" };
  const script = `
$all = Get-CimInstance Win32_Process
$roots = @($all | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -and $_.CommandLine.Contains('${token}') })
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
} | ConvertTo-Json -Compress`;
  try {
    return JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim());
  } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

function makeChecklist() {
  const checks = [];
  return {
    checks,
    record(name, pass, detail = null) {
      const result = { name, pass: Boolean(pass), detail };
      checks.push(result);
      console.log(`[BASKET-QA] ${result.pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${JSON.stringify(detail)}` : ""}`);
      return result.pass;
    },
  };
}

function seedOnce(seed) {
  try {
    if (localStorage.getItem("basketQaSeeded") !== "1") {
      localStorage.clear();
      for (const [key, value] of Object.entries(seed)) localStorage.setItem(key, value);
      localStorage.setItem("basketQaSeeded", "1");
    }
  } catch { /* about:blank may deny storage */ }
  window.__basketQaContextLosses = [];
  document.addEventListener("webglcontextlost", (event) => {
    window.__basketQaContextLosses.push({ at: performance.now(), message: event.statusMessage || "" });
  }, true);
}

function shaderProbe() {
  const state = window.__basketQaShader = { events: [] };
  const methods = ["compileShader", "linkProgram", "getProgramInfoLog", "getProgramParameter", "getShaderInfoLog"];
  for (const constructorName of ["WebGLRenderingContext", "WebGL2RenderingContext"]) {
    const constructor = window[constructorName];
    if (!constructor?.prototype) continue;
    for (const method of methods) {
      const original = constructor.prototype[method];
      if (typeof original !== "function" || original.__basketQaWrapped) continue;
      function wrapped(...args) {
        const started = performance.now();
        try { return original.apply(this, args); }
        finally {
          const durationMs = performance.now() - started;
          if (durationMs >= 0.5 && state.events.length < 10000) {
            state.events.push({ at: performance.now(), constructorName, method, durationMs });
          }
        }
      }
      Object.defineProperty(wrapped, "__basketQaWrapped", { value: true });
      constructor.prototype[method] = wrapped;
    }
  }
}

async function launchChrome({ baseUrl, room = "solo", basketId = "groceries", label = "client" }) {
  const token = `basket-qa-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const browser = await chromium.launch({ headless: false, channel: "chrome", args: [...LAUNCH_ARGS, `--basket-qa-token=${token}`] });
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, screen: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  const customization = JSON.stringify({ basketId });
  await context.addInitScript(seedOnce, {
    cartRaveUsername: `BQA-${label}`.slice(0, 16), cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
    cartRaveLevel: "classic", cartRaveAiDifficulty: "hard", cartRaveQualityTier: "high",
    cartRaveTierMigration: "2", cartRaveMuted: "true", cartRaveVolume: "0",
    cartRaveCustomization: customization,
  });
  await context.addInitScript(shaderProbe);
  const page = await context.newPage();
  const errors = { pageErrors: [], consoleErrors: [] };
  page.on("pageerror", (error) => errors.pageErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.consoleErrors.push(message.text()); });
  const target = new URL(baseUrl);
  target.searchParams.set("room", room);
  target.searchParams.set("level", "classic");
  target.searchParams.set("preset", "high");
  target.searchParams.set("diag", "1");
  target.searchParams.set("nettest", "1");
  target.searchParams.set("perfPump", "1");
  if (room !== "solo") target.searchParams.set("party", "127.0.0.1:8899");
  await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__ccDiag?.active && window.__ccTest?.ready, undefined, { timeout: 60000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await cdp.send("Performance.enable").catch(() => {});
  return {
    page, context, browser, cdp, errors, token, label,
    async close() { await browser.close().catch(() => {}); },
  };
}

async function readyAfterReload(client) {
  await client.page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await client.page.waitForFunction(() => window.__ccDiag?.active && window.__ccTest?.ready, undefined, { timeout: 60000 });
}

async function enterFriends(client) {
  await client.page.evaluate(() => window.dispatchEvent(new CustomEvent("cartrave:menu", { detail: { action: "joinroom" } })));
}

async function waitState(client, predicate, timeout = 30000, label = "state") {
  const deadline = Date.now() + timeout;
  let state = null;
  while (Date.now() < deadline) {
    state = await client.page.evaluate(() => window.__ccTest?.getState?.() ?? null);
    if (state && predicate(state)) return state;
    await sleep(200);
  }
  throw new Error(`${client.label} ${label} timed out: ${JSON.stringify(state)}`);
}

async function returnToMenu(client) {
  const result = await client.page.evaluate(() => window.__ccDiag?.control?.returnToMenu?.("basket-qa"));
  if (result && result.ok === false) throw new Error(JSON.stringify(result));
  await client.page.waitForFunction(() => window.__cartRaveBootstrapped === true, undefined, { timeout: 30000 });
}

async function openCustomize(client) {
  await client.page.evaluate(() => window.dispatchEvent(new CustomEvent("cartrave:menu", { detail: { action: "customize" } })));
  await client.page.waitForSelector("#cr-customize-screen", { state: "visible", timeout: 15000 });
  await client.page.click('.cr-customize-tab[data-tab="basket"]');
  await client.page.waitForSelector('[data-basket][role="radio"]', { state: "visible", timeout: 15000 });
}

async function savedBasket(client) {
  return client.page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem("cartRaveCustomization") || "{}").basketId || "groceries"; }
    catch { return null; }
  });
}

async function setSavedBasket(client, basketId) {
  await client.page.evaluate((id) => {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("cartRaveCustomization") || "{}"); } catch { /* replace malformed QA seed */ }
    localStorage.setItem("cartRaveCustomization", JSON.stringify({ ...saved, basketId: id }));
  }, basketId);
}

async function selectBasket(client, basketId) {
  await client.page.click(`[data-basket="${basketId}"][role="radio"]`);
  await client.page.waitForFunction((id) => {
    const chip = document.querySelector(`[data-basket="${id}"][role="radio"]`);
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("cartRaveCustomization") || "{}").basketId; } catch { /* handled below */ }
    return chip?.getAttribute("aria-checked") === "true" && saved === id;
  }, basketId, { timeout: 10000 });
}

async function basketSnapshot(client) {
  return client.page.evaluate(() => window.__ccDiag?.snapshot?.("baskets") ?? null);
}

async function shaderSnapshot(client) {
  const events = await client.page.evaluate(() => window.__basketQaShader?.events ?? []);
  return summarizeShaderCalls(events);
}

async function captureDriving(client, name) {
  await waitRunning(client.page, "classicRecord", OUT);
  await sleep(1000);
  await client.page.screenshot({ path: resolve(OUT, name), fullPage: false });
}

async function installGamepad(client) {
  await client.page.evaluate(() => {
    const pad = {
      id: "BASKET-QA virtual standard pad", index: 0, connected: true, mapping: "standard", timestamp: 1,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad, null, null, null] });
    window.__basketQaPad = pad;
  });
}

async function pressGamepad(client, button) {
  await client.page.evaluate((index) => {
    const pad = window.__basketQaPad;
    pad.buttons[index] = { pressed: true, touched: true, value: 1 };
    pad.timestamp += 1;
  }, button);
  await sleep(140);
  await client.page.evaluate((index) => {
    const pad = window.__basketQaPad;
    pad.buttons[index] = { pressed: false, touched: false, value: 0 };
    pad.timestamp += 1;
  }, button);
  await sleep(140);
}

async function runSelection(baseUrl) {
  const client = await launchChrome({ baseUrl, label: "selection" });
  const { checks, record } = makeChecklist();
  const evidence = {};
  try {
    await returnToMenu(client);
    await openCustomize(client);
    const ids = await client.page.locator('[data-basket][role="radio"]').evaluateAll((nodes) => nodes.map((node) => node.dataset.basket));
    evidence.collections = ids;
    record("BASKET tab exposes Groceries and Rave Crew", ["groceries", "rave-crew"].every((id) => ids.includes(id)), ids);
    await selectBasket(client, "rave-crew");
    record("Pointer selection updates checked state and saved basketId", await savedBasket(client) === "rave-crew");

    await readyAfterReload(client);
    await returnToMenu(client);
    await openCustomize(client);
    const persisted = await client.page.locator('[data-basket="rave-crew"]').getAttribute("aria-checked");
    record("Selection survives a full reload and remains checked", persisted === "true" && await savedBasket(client) === "rave-crew");

    await client.page.locator('[data-basket="rave-crew"]').focus();
    await client.page.keyboard.press("ArrowRight");
    await client.page.keyboard.press("Enter");
    await sleep(250);
    evidence.keyboard = { saved: await savedBasket(client), focused: await client.page.evaluate(() => document.activeElement?.dataset?.basket || null) };
    record("Arrow-key navigation and Enter change the basket", evidence.keyboard.saved === "groceries", evidence.keyboard);

    await installGamepad(client);
    await client.page.locator('[data-basket="groceries"]').focus();
    await pressGamepad(client, 15); // standard d-pad right
    await pressGamepad(client, 0); // standard A
    evidence.gamepad = { saved: await savedBasket(client), focused: await client.page.evaluate(() => document.activeElement?.dataset?.basket || null) };
    record("Controller d-pad and A change the basket", evidence.gamepad.saved === "rave-crew", evidence.gamepad);

    await readyAfterReload(client);
    await captureDriving(client, "rave-crew-driving.png");
    await returnToMenu(client);
    await openCustomize(client);
    await selectBasket(client, "groceries");
    await readyAfterReload(client);
    await captureDriving(client, "groceries-driving.png");
    evidence.shader = await shaderSnapshot(client);
    record("No uncaught errors during selection and driving captures", client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { checks, evidence, errors: client.errors };
  } finally { await client.close(); }
}

async function runPhysics(baseUrl) {
  const { checks, record } = makeChecklist();
  const snapshots = {};
  const screenshots = [];
  try {
    for (const basketId of ["groceries", "rave-crew"]) {
      const client = await launchChrome({ baseUrl, basketId, label: `physics-${basketId}` });
      try {
        await waitRunning(client.page, "classicRecord", OUT);
        await drive(client.page, 3000);
        const snapshot = await basketSnapshot(client);
        if (!snapshot?.carts?.length) throw new Error(`Missing baskets diagnostics for ${basketId}; see docs/planning/basket-qa.md`);
        snapshots[basketId] = snapshot;
        record(`${basketId} exposes four cart physics signatures`, snapshot.carts.length === 4 && snapshot.carts.every((cart) => cart.physics), snapshot.carts.map((cart) => ({ slot: cart.slot, basketId: cart.basketId, hasPhysics: Boolean(cart.physics) })));
        const shot = `${basketId}-physics-driving.png`;
        await client.page.screenshot({ path: resolve(OUT, shot), fullPage: false });
        screenshots.push(shot);
        record(`${basketId} has no page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
      } finally { await client.close(); }
    }
    const comparison = compareBasketPhysics(snapshots);
    record("Rigid-body and collider physics are identical across selections", comparison.passed, comparison.differences);
    return { checks, evidence: { snapshots, comparison, screenshots } };
  } catch (error) {
    record("Physics matrix completed", false, error instanceof Error ? error.message : String(error));
    return { checks, evidence: { snapshots, screenshots }, fatal: error instanceof Error ? error.stack : String(error) };
  }
}

async function readyLobby(client) {
  await enterFriends(client);
  return waitState(client, (state) => state.phase === "lobby" && state.mode === "friends" && state.localSlotIndex >= 0, 40000, "Friends lobby");
}

async function verifySynchronized(clients, record, label) {
  const snapshots = {};
  for (const client of clients) snapshots[client.label] = await basketSnapshot(client);
  const comparison = compareBasketIdsAcrossClients(snapshots);
  record(`${label}: basket selections agree on every client`, comparison.passed, comparison.differences);
  return { snapshots, comparison };
}

async function forceAndVerifySpill(host, clients, slot, expectedBasketId, record, label) {
  const before = await basketSnapshot(host);
  const previousIds = new Set((before?.spills || []).map((event) => event.eventId));
  const result = await host.page.evaluate((slotIndex) => window.__ccDiag?.control?.forceBasketSpill?.(slotIndex), slot);
  if (!record(`${label}: host-gated spill control succeeds`, result?.ok === true, result)) return;
  const deadline = Date.now() + 15000;
  let hostSnapshot = null;
  while (Date.now() < deadline) {
    hostSnapshot = await basketSnapshot(host);
    const found = (hostSnapshot?.spills || []).find((event) => event.slot === slot && !previousIds.has(event.eventId));
    if (found) break;
    await sleep(200);
  }
  const event = (hostSnapshot?.spills || []).find((item) => item.slot === slot && !previousIds.has(item.eventId));
  const validation = validateKnockoutCollection(event, expectedBasketId);
  record(`${label}: knockout emits only the selected collection`, validation.passed, { eventId: event?.eventId, errors: validation.errors, items: event?.items });
  for (const client of clients.filter((item) => item !== host)) {
    const remote = await waitForSpill(client, event?.eventId);
    const remoteValidation = validateKnockoutCollection(remote, expectedBasketId);
    record(`${label}: ${client.label} receives the same knockout collection`, remoteValidation.passed && remote?.eventId === event?.eventId, { eventId: remote?.eventId, errors: remoteValidation.errors });
  }
}

async function waitForSpill(client, eventId) {
  if (!eventId) return null;
  const deadline = Date.now() + 15000;
  let event = null;
  while (Date.now() < deadline) {
    const snapshot = await basketSnapshot(client);
    event = (snapshot?.spills || []).find((item) => item.eventId === eventId) || null;
    if (event) return event;
    await sleep(200);
  }
  return null;
}

async function runMultiplayer(baseUrl) {
  const response = await fetch(`${WORKER}/parties/main/preflight`, { signal: AbortSignal.timeout(10000) });
  if (response.status >= 500) throw new Error(`Worker preflight HTTP ${response.status}`);
  const { checks, record } = makeChecklist();
  const room = generateRoomCode();
  const clients = [];
  let host = null;
  let guest = null;
  let late = null;
  const evidence = { room, states: {}, sync: {} };
  try {
    host = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "host" }); clients.push(host);
    guest = await launchChrome({ baseUrl, room, basketId: "groceries", label: "guest" }); clients.push(guest);
    const hostLobby = await readyLobby(host);
    const guestLobby = await readyLobby(guest);
    evidence.states.hostLobby = hostLobby;
    evidence.states.guestLobby = guestLobby;
    record("Host and guest occupy distinct human slots", hostLobby.youConnId !== guestLobby.youConnId && guestLobby.hostId === hostLobby.youConnId);
    await host.page.click(".hud-lobby-btn--ready");
    await guest.page.click(".hud-lobby-btn--ready");
    await waitState(host, (state) => state.phase === "running", 30000, "running");
    await waitState(guest, (state) => state.phase === "running", 30000, "running");
    evidence.sync.initial = await verifySynchronized([host, guest], record, "Initial round");

    late = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "late" }); clients.push(late);
    await enterFriends(late);
    await waitState(late, (state) => state.localSlotIndex >= 0 && (state.phase === "running" || state.phase === "countdown"), 40000, "late join");
    evidence.sync.lateJoin = await verifySynchronized(clients, record, "Late join");

    const hostState = await host.page.evaluate(() => window.__ccTest.getState());
    const guestState = await guest.page.evaluate(() => window.__ccTest.getState());
    await forceAndVerifySpill(host, clients, hostState.localSlotIndex, "rave-crew", record, "Host Rave Crew");
    await forceAndVerifySpill(host, clients, guestState.localSlotIndex, "groceries", record, "Guest Groceries");

    await host.page.evaluate((slot) => {
      const scores = { 0: 0, 1: 0, 2: 0, 3: 0 }; scores[slot] = 60;
      window.__ccDiag.control.setScores(scores);
      window.__ccDiag.control.rewindRoundClock(1200);
    }, hostState.localSlotIndex);
    await host.page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "podium", undefined, { timeout: 20000 });
    await host.page.waitForFunction(() => document.getElementById("results-overlay")?.style.display === "flex", undefined, { timeout: 15000 });
    await host.page.click("#results-overlay .cc-btn--primary");
    await waitState(host, (state) => state.phase === "countdown" || state.phase === "running", 25000, "rematch");
    await waitState(guest, (state) => state.phase === "countdown" || state.phase === "running", 25000, "rematch");
    await waitState(late, (state) => state.phase === "countdown" || state.phase === "running", 25000, "rematch");
    evidence.sync.rematch = await verifySynchronized(clients, record, "Rematch");
    await waitState(guest, (state) => state.phase === "running", 30000, "rematch running");

    await host.close(); clients.splice(clients.indexOf(host), 1); host = null;
    await waitState(guest, (state) => state.isHost && state.hostId === state.youConnId, 30000, "host migration");
    evidence.sync.migration = await verifySynchronized(clients, record, "Host migration");
    const migrated = await guest.page.evaluate(() => window.__ccTest.getState());
    await forceAndVerifySpill(guest, clients, migrated.localSlotIndex, "groceries", record, "Migrated host Groceries");
    for (const client of clients) record(`${client.label} has no uncaught page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { checks, evidence };
  } finally {
    for (const client of clients) await client.close();
  }
}

function summarizeFrames(samples) {
  const values = samples.map((sample) => sample.dt);
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const slow = sorted.slice(-Math.max(1, Math.ceil(sorted.length * 0.01)));
  const slowAverage = slow.reduce((sum, value) => sum + value, 0) / slow.length;
  return {
    frames: values.length, avgFps: 1000 / average, medianMs: pct(0.5), p95Ms: pct(0.95), p99Ms: pct(0.99),
    onePercentLowFps: 1000 / slowAverage, maxHitchMs: sorted.at(-1),
    over33_3ms: values.filter((value) => value > 33.3).length,
    over50ms: values.filter((value) => value > 50).length,
    over100ms: values.filter((value) => value > 100).length,
    over250ms: values.filter((value) => value > 250).length,
  };
}

async function runRoomPerformance(baseUrl, durationMs) {
  const response = await fetch(`${WORKER}/parties/main/preflight`, { signal: AbortSignal.timeout(10000) });
  if (response.status >= 500) throw new Error(`Worker preflight HTTP ${response.status}`);
  const room = generateRoomCode();
  const clients = [];
  const reports = [];
  const { checks, record } = makeChecklist();
  try {
    for (let index = 0; index < 4; index += 1) {
      const basketId = args.mixed === true || args.mixed === "1" ? (index % 2 ? "rave-crew" : "groceries") : "groceries";
      const client = await launchChrome({ baseUrl, room, basketId, label: `p${index}` });
      clients.push(client);
      await readyLobby(client);
    }
    const lobbyStates = await Promise.all(clients.map((client) => client.page.evaluate(() => window.__ccTest.getState())));
    record("Four human clients join one Friends room", new Set(lobbyStates.map((state) => state.youConnId)).size === 4 && lobbyStates.every((state) => state.carts.length === 4));
    for (const client of clients) await client.page.click(".hud-lobby-btn--ready");
    await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "running", 40000, "four-player running")));
    await sleep(1000);
    await Promise.all(clients.map((client) => beginRecorder(client.page)));
    const startedAt = new Date().toISOString();
    await Promise.all(clients.map((client) => drive(client.page, durationMs)));
    for (const client of clients) {
      const captured = await endRecorder(client.page);
      const metrics = await client.cdp.send("Performance.getMetrics").catch(() => ({ metrics: [] }));
      const cdp = Object.fromEntries((metrics.metrics || []).map((metric) => [metric.name, metric.value]));
      const report = {
        id: `BASKET-QA-four-player-${client.label}`, runtime: client.label, capturedAt: startedAt,
        targetDurationMs: durationMs, build: captured.build, scenario: { mode: "friends", humans: 4, level: "classicRecord", qualityTier: "high" },
        frameTimes: summarizeFrames(captured.samples), longTasks: captured.longTasks,
        memory: { ...captured.memory, cdpJSHeapUsedMB: cdp.JSHeapUsedSize ? cdp.JSHeapUsedSize / 1048576 : null, cdpNodes: cdp.Nodes ?? null, processTreeAfter: processMemory(client.token) },
        gpu: captured.gpu, resolution: captured.resolution, contextLosses: captured.contextLosses,
        shader: await shaderSnapshot(client), errors: client.errors,
      };
      reports.push(report);
      await client.page.screenshot({ path: resolve(OUT, `${client.label}-driving.png`), fullPage: false });
      record(`${client.label}: four-player round stayed healthy`, captured.net?.phase === "running" && captured.net?.carts?.length === 4 && captured.contextLosses.length === 0 && client.errors.pageErrors.length === 0, { phase: captured.net?.phase, carts: captured.net?.carts?.length, pageErrors: client.errors.pageErrors });
    }
    return { checks, reports, evidence: { room, topology: "Four isolated Chrome processes, local Wrangler signaling, host-authoritative WebRTC DataChannels" } };
  } finally { for (const client of clients) await client.close(); }
}

async function writeReport(id, result) {
  const report = {
    id, command, capturedAt: new Date().toISOString(), ...result,
    passed: !result.fatal && result.checks.length > 0 && result.checks.every((check) => check.pass),
  };
  await writeFile(resolve(OUT, command === "room-perf" ? "room-performance.json" : `${command}-results.json`), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[BASKET-QA] ${report.passed ? "PASS" : "FAIL"} report ${OUT}`);
  if (!report.passed) process.exitCode = 1;
}

async function runCompare() {
  const baselinePath = resolve(ROOT, String(args.baseline || ""));
  const candidatePath = resolve(ROOT, String(args.candidate || ""));
  const readReports = async (path) => {
    const data = JSON.parse(await readFile(path, "utf8"));
    return Array.isArray(data) ? data : data.reports || data;
  };
  const baseline = await readReports(baselinePath);
  const candidate = await readReports(candidatePath);
  const comparison = comparePerformance(baseline, candidate);
  const shader = compareShaderStalls(baseline, candidate);
  const report = { id: "BASKET-QA-performance-comparison", capturedAt: new Date().toISOString(), baselinePath, candidatePath, ...comparison, shader, passed: comparison.passed && shader.passed };
  await writeFile(resolve(OUT, "performance-comparison.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exitCode = 1;
}

async function main() {
  if (command === "help" || args.help === true) {
    console.log("Commands: selection, physics, multiplayer, room-perf, compare");
    return;
  }
  await mkdir(OUT, { recursive: true });
  if (command === "compare") {
    if (!args.baseline || !args.candidate) throw new Error("compare requires --baseline= and --candidate=");
    await runCompare();
    return;
  }
  if (!existsSync(resolve(ROOT, "dist/index.html"))) throw new Error("dist/index.html missing; use an existing build, do not rebuild during BASKET-QA");
  const { startDistServer } = await import("./port-02b-qa.mjs");
  const { server, baseUrl } = await startDistServer();
  try {
    if (command === "selection") await writeReport("BASKET-QA-selection", await runSelection(baseUrl));
    else if (command === "physics") await writeReport("BASKET-QA-physics", await runPhysics(baseUrl));
    else if (command === "multiplayer") await writeReport("BASKET-QA-multiplayer", await runMultiplayer(baseUrl));
    else if (command === "room-perf") await writeReport("BASKET-QA-four-player-performance", await runRoomPerformance(baseUrl, Number(args.duration || 60000)));
    else throw new Error(`Unknown command ${command}`);
  } finally { server.close(); }
}

main().catch((error) => {
  console.error(`[BASKET-QA] FAILED`, error);
  process.exitCode = 2;
});
