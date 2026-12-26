/**
 * BASKET-QA independent browser regression runner. QA-owned; no gameplay imports.
 *
 * Prerequisites: existing dist/, local Wrangler on :8899 for multiplayer commands.
 *   node scripts/basket-qa.mjs selection
 *   node scripts/basket-qa.mjs physics
 *   node scripts/basket-qa.mjs multiplayer
 *   node scripts/basket-qa.mjs gameplay-cargo
 *   node scripts/basket-qa.mjs room-perf --duration=60000
 *   node scripts/basket-qa.mjs compare --baseline=shots/basket-qa/room-baseline/room-performance.json --candidate=shots/basket-qa/room-candidate/room-performance.json
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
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
  compareSpillEvents,
  splitShaderCalls,
  summarizeShaderCalls,
  validateBasketPreview,
  validateCargoFill,
  validateKnockoutCollection,
} from "./basketQaOracle.mjs";
import {
  ART13_BASKET_LAYOUTS,
  ART17_NIGHT_SHIFT_WRENCH,
  BASKET_QA_COLLECTION_IDS,
  expectedBasketStage,
  performanceBasketId,
} from "./basketArt13Expectations.mjs";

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
const DIST_ROOT = resolve(ROOT, typeof args.dist === "string" ? args.dist : "dist");
const STATIC_MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm",
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
  ".ttf": "font/ttf", ".opus": "audio/ogg; codecs=opus", ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg", ".wav": "audio/wav",
};

async function startFrozenDistServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      const filePath = resolve(DIST_ROOT, `.${pathname}`);
      if (!filePath.startsWith(DIST_ROOT)) { res.writeHead(403); res.end("Forbidden"); return; }
      const data = await readFile(filePath);
      res.writeHead(200, { "Content-Type": STATIC_MIME[extname(filePath).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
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

function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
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

async function launchChrome({ baseUrl, room = null, basketId = "groceries", label = "client", randomSeed = null, viewport = null }) {
  const token = `basket-qa-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const browser = await chromium.launch({ headless: false, channel: "chrome", args: [...LAUNCH_ARGS, `--basket-qa-token=${token}`] });
  const context = await browser.newContext({
    viewport: viewport || { width: WIDTH, height: HEIGHT },
    screen: viewport || { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    isMobile: Boolean(viewport),
    hasTouch: Boolean(viewport),
  });
  const customization = JSON.stringify({ basketId });
  await context.addInitScript(seedOnce, {
    cartRaveUsername: `BQA-${label}`.slice(0, 16), cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
    cartRaveLevel: "classic", cartRaveAiDifficulty: "hard", cartRaveQualityTier: "high",
    cartRaveTierMigration: "2", cartRaveMuted: "true", cartRaveVolume: "0",
    cartRaveCustomization: customization,
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [null, null, null, null] });
  });
  if (Number.isInteger(randomSeed)) await context.addInitScript(seedRandom, randomSeed);
  await context.addInitScript(shaderProbe);
  const page = await context.newPage();
  const errors = { pageErrors: [], consoleErrors: [] };
  page.on("pageerror", (error) => errors.pageErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.consoleErrors.push(message.text()); });
  const target = new URL(baseUrl);
  if (room) target.searchParams.set("room", room);
  target.searchParams.set("level", "classic");
  target.searchParams.set("preset", "high");
  target.searchParams.set("diag", "1");
  target.searchParams.set("nettest", "1");
  target.searchParams.set("perfPump", "1");
  if (room && room !== "solo") target.searchParams.set("party", "127.0.0.1:8899");
  await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__ccDiag?.active && window.__ccTest?.ready, undefined, { timeout: 60000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await cdp.send("Performance.enable").catch(() => {});
  return {
    page, context, browser, cdp, errors, token, label, requestedBasketId: basketId,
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

async function waitMenuControl(client, selector) {
  await client.page.waitForFunction((target) => {
    const element = document.querySelector(target);
    if (!(element instanceof HTMLButtonElement) || element.disabled) return false;
    const style = getComputedStyle(element);
    return element.getClientRects().length > 0 && style.visibility === "visible"
      && style.pointerEvents !== "none" && Number(style.opacity) > 0.95
      && !element.classList.contains("cr-btn--boot-pending");
  }, selector, { timeout: 30000 });
}

async function openCustomize(client) {
  await client.page.waitForFunction(() => window.__cartRaveBootstrapped === true, undefined, { timeout: 30000 });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await waitMenuControl(client, '[data-action="customize"]');
      await client.page.click('[data-action="customize"]');
      await client.page.waitForSelector("#cr-customize-screen", { state: "visible", timeout: 5000 });
      await waitMenuControl(client, '.cr-customize-tab[data-tab="basket"]');
      await client.page.click('.cr-customize-tab[data-tab="basket"]');
      await client.page.waitForSelector('[data-basket][role="radio"]', { state: "visible", timeout: 5000 });
      return;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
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
  const selector = `[data-basket="${basketId}"][role="radio"]`;
  await waitMenuControl(client, selector);
  await client.page.click(selector, { force: true });
  await client.page.waitForFunction((id) => {
    const chip = document.querySelector(`[data-basket="${id}"][role="radio"]`);
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("cartRaveCustomization") || "{}").basketId; } catch { /* handled below */ }
    return chip?.getAttribute("aria-checked") === "true" && saved === id;
  }, basketId, { timeout: 10000 });
}

async function buildSnapshot(client) {
  return client.page.evaluate(() => window.__ccBuild ? {
    sha: window.__ccBuild.sha,
    builtAt: window.__ccBuild.builtAt,
    bundle: window.__ccBuild.bundle,
    runtime: window.__ccBuild.runtime,
  } : null);
}

async function basketSnapshot(client) {
  return client.page.evaluate(() => window.__ccDiag?.snapshot?.("baskets") ?? null);
}

async function shaderSnapshot(client) {
  const events = await client.page.evaluate(() => window.__basketQaShader?.events ?? []);
  return summarizeShaderCalls(events);
}

async function shaderMeasurement(client, gameplayStartedAtMs) {
  const events = await client.page.evaluate(() => window.__basketQaShader?.events ?? []);
  return {
    summary: summarizeShaderCalls(events),
    phases: splitShaderCalls(events, gameplayStartedAtMs),
    events,
  };
}

async function networkSnapshot(client) {
  return client.page.evaluate(() => ({
    state: window.__ccTest?.getState?.() ?? null,
    net: window.__ccDiag?.snapshot?.("net") ?? null,
  }));
}

// BASKET-QA-04 browser-only test seam. The frozen production bundle has no cargo
// mutation control, so CDP finds the existing dev-control dependency object and
// exposes its live getAllCarts getter. No game module or bundle is changed.
async function installCartInspection(client) {
  const evaluation = await client.cdp.send("Runtime.evaluate", { expression: "window.__ccDiag.control.setLocalCartXZ" });
  if (!evaluation.result?.objectId) throw new Error(`${client.label}: dev-control function unavailable`);
  const functionProps = await client.cdp.send("Runtime.getProperties", { objectId: evaluation.result.objectId });
  const scopes = functionProps.internalProperties?.find((property) => property.name === "[[Scopes]]")?.value;
  if (!scopes?.objectId) throw new Error(`${client.label}: dev-control scopes unavailable`);
  const scopeProps = await client.cdp.send("Runtime.getProperties", { objectId: scopes.objectId });
  for (const scope of scopeProps.result || []) {
    if (!scope.value?.objectId || !/^\d+$/.test(scope.name) || scope.value.description === "Global") continue;
    const variables = await client.cdp.send("Runtime.getProperties", { objectId: scope.value.objectId, ownProperties: true });
    for (const variable of variables.result || []) {
      if (!variable.value?.objectId) continue;
      const candidate = await client.cdp.send("Runtime.getProperties", { objectId: variable.value.objectId, ownProperties: true }).catch(() => null);
      if (!candidate?.result?.some((property) => property.name === "getAllCarts")) continue;
      const installed = await client.cdp.send("Runtime.callFunctionOn", {
        objectId: variable.value.objectId,
        functionDeclaration: "function(){ window.__basketQaCartDeps = this; return this.getAllCarts()?.length ?? 0; }",
        returnByValue: true,
      });
      if (installed.result?.value === 4) return;
    }
  }
  throw new Error(`${client.label}: unable to expose frozen cart inspection getter`);
}

async function cargoSnapshot(client) {
  return client.page.evaluate(() => {
    const carts = window.__basketQaCartDeps?.getAllCarts?.() || [];
    return {
      capturedAtMs: performance.now(),
      carts: carts.map((cart) => {
        if (!cart) return null;
        const state = cart.mesh?.userData?.themedBasketState;
        const themedRoot = state?.root ?? null;
        const itemRoot = themedRoot?.children?.length === 1 && themedRoot.children[0]?.children?.length > 0 ? themedRoot.children[0] : themedRoot;
        const visibleItemIds = itemRoot?.children?.filter((item) => item.visible).map((item) => item.name) ?? [];
        const decorative = Object.entries(state || {}).filter(([key, value]) => /base|decor|support|foundation/i.test(key) && value?.isObject3D);
        const knownDecorative = new Set(decorative.map(([, node]) => node));
        for (const node of state?.wrapper?.children || []) {
          if (node !== state?.root && !knownDecorative.has(node)) decorative.push([`wrapper:${node.name || decorative.length}`, node]);
        }
        const themedBaseVisible = decorative.length > 0 ? decorative.every(([, node]) => node.visible) : null;
        const groceryVisibleCount = cart.cargoBay?.userData?.cargoFillCount ?? 0;
        return {
          slot: cart.slotIndex,
          basketId: cart.cartBasketId ?? "groceries",
          lifeCargoPoints: cart.lifeCargoPoints,
          hasSpilled: Boolean(cart.hasSpilled),
          bayVisible: cart.cargoBay?.visible ?? null,
          groceryVisibleCount,
          groceryInstanceCounts: cart.cargoBay?.userData?.cargoImSlots?.map((slot) => ({ name: slot.im?.name || "", count: slot.im?.count ?? 0 })) ?? [],
          themedAppliedFillLevel: state?.appliedFillLevel ?? null,
          themedVisible: state?.wrapper?.visible ?? null,
          themedOffsetY: themedRoot?.position?.y ?? null,
          themedBaseVisible,
          themedBaseNodes: decorative.map(([key, node]) => ({ key, name: node.name || "", visible: node.visible })),
          visibleItemIds,
        };
      }),
    };
  });
}

// BASKET-QA-07 browser-only preview seam. Import the frozen build's actual
// CartPreview chunk, then use CDP's heap query to expose the existing instance.
// Minified local names and closure layout do not matter; no gameplay is changed.
async function installPreviewInspection(client) {
  const chunk = (await readdir(resolve(DIST_ROOT, "assets"))).find((name) => /^cartPreview-[^/]+\.js$/.test(name));
  if (!chunk) throw new Error(`${client.label}: frozen CartPreview chunk not found`);
  const evaluation = await client.cdp.send("Runtime.evaluate", {
    expression: `import(${JSON.stringify(`/assets/${chunk}`)}).then((module) => module.CartPreview.prototype)`,
    awaitPromise: true,
  });
  if (!evaluation.result?.objectId) throw new Error(`${client.label}: CartPreview prototype unavailable`);
  const queried = await client.cdp.send("Runtime.queryObjects", { prototypeObjectId: evaluation.result.objectId });
  if (!queried.objects?.objectId) throw new Error(`${client.label}: CartPreview instances unavailable`);
  const installed = await client.cdp.send("Runtime.callFunctionOn", {
    objectId: queried.objects.objectId,
    functionDeclaration: `function() {
      const preview = this.find((candidate) => candidate?.cartGroup && "_basketId" in candidate);
      if (!preview) return false;
      window.__basketQaPreview = preview;
      return true;
    }`,
    returnByValue: true,
  });
  if (installed.result?.value !== true) throw new Error(`${client.label}: unable to expose the live Customize preview`);
}

async function previewSnapshot(client) {
  return client.page.evaluate(() => {
    const preview = window.__basketQaPreview;
    const cart = preview?.cartGroup;
    const state = cart?.userData?.themedBasketState;
    const themedRoot = state?.root ?? null;
    const itemRoot = themedRoot?.children?.length === 1 && themedRoot.children[0]?.children?.length > 0 ? themedRoot.children[0] : themedRoot;
    const decorative = Object.entries(state || {}).filter(([key, value]) => /base|decor|support|foundation/i.test(key) && value?.isObject3D);
    const knownDecorative = new Set(decorative.map(([, node]) => node));
    for (const node of state?.wrapper?.children || []) {
      if (node !== state?.root && !knownDecorative.has(node)) decorative.push([`wrapper:${node.name || decorative.length}`, node]);
    }
    let wrapperCount = 0;
    cart?.traverse?.((node) => { if (node.name === "themedBasket") wrapperCount += 1; });
    const wrench = themedRoot?.getObjectByName?.("wrench_1");
    const wrenchLocal = wrench ? {
      mesh: wrench.name,
      position: wrench.position.toArray(),
      quaternion: wrench.quaternion.toArray(),
      scale: wrench.scale.toArray(),
    } : null;
    return {
      basketId: state?.basketId ?? preview?._basketId ?? null,
      visibleItemIds: itemRoot?.children?.filter((item) => item.visible).map((item) => item.name) ?? [],
      renderedItemCount: itemRoot?.children?.filter((item) => item.visible).length ?? 0,
      themedAppliedFillLevel: state?.appliedFillLevel ?? null,
      themedVisible: state?.wrapper?.visible ?? false,
      themedOffsetY: themedRoot?.position?.y ?? null,
      themedBaseVisible: decorative.length > 0 ? decorative.every(([, node]) => node.visible) : null,
      themedBaseNodes: decorative.map(([key, node]) => ({ key, name: node.name || "", visible: node.visible })),
      wrapperCount,
      wrenchLocal,
    };
  });
}

async function prepareCargoStage(host, slot, points) {
  const result = await host.page.evaluate(({ slotIndex, lifePoints }) => {
    const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex];
    if (!cart) return { ok: false, reason: "missing-cart" };
    cart.lifeCargoPoints = lifePoints;
    cart.hasSpilled = false;
    return { ok: true, slot: cart.slotIndex, basketId: cart.cartBasketId, lifeCargoPoints: cart.lifeCargoPoints };
  }, { slotIndex: slot, lifePoints: points });
  if (!result.ok) throw new Error(`${host.label}: unable to prepare cargo stage: ${JSON.stringify(result)}`);
  return result;
}

async function enterSolo(client) {
  await client.page.waitForFunction(() => window.__cartRaveBootstrapped === true, undefined, { timeout: 30000 });
  await waitMenuControl(client, '[data-cmd="solo-page"]');
  await client.page.click('[data-cmd="solo-page"]');
  await waitMenuControl(client, '[data-action="solo"]');
  await client.page.click('[data-action="solo"]');
}

async function captureDriving(client, name) {
  await enterSolo(client);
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
    const connected = new Event("gamepadconnected");
    Object.defineProperty(connected, "gamepad", { value: pad });
    window.dispatchEvent(connected);
  });
}

async function pressGamepad(client, button) {
  const afterTwoFrames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await client.page.evaluate((index) => {
    const pad = window.__basketQaPad;
    pad.buttons[index] = { pressed: true, touched: true, value: 1 };
    pad.timestamp += 1;
  }, button);
  await client.page.evaluate(afterTwoFrames);
  await client.page.evaluate((index) => {
    const pad = window.__basketQaPad;
    pad.buttons[index] = { pressed: false, touched: false, value: 0 };
    pad.timestamp += 1;
  }, button);
  await client.page.evaluate(afterTwoFrames);
}

async function runSelection(baseUrl) {
  const client = await launchChrome({ baseUrl, label: "selection" });
  const { checks, record } = makeChecklist();
  const evidence = {};
  try {
    evidence.entryUrl = client.page.url();
    record("Selection starts at the normal menu without a room override", !new URL(evidence.entryUrl).searchParams.has("room") && await client.page.locator('[data-action="customize"]').isVisible(), evidence.entryUrl);
    await openCustomize(client);
    const ids = await client.page.locator('[data-basket][role="radio"]').evaluateAll((nodes) => nodes.map((node) => node.dataset.basket));
    evidence.collections = ids;
    record("BASKET tab exposes exactly eight approved collections", ids.length === BASKET_QA_COLLECTION_IDS.length && [...ids].sort().every((id, index) => id === [...BASKET_QA_COLLECTION_IDS].sort()[index]), ids);
    for (const basketId of BASKET_QA_COLLECTION_IDS) {
      await selectBasket(client, basketId);
      record(`Pointer selection updates checked state and saved basketId: ${basketId}`, await savedBasket(client) === basketId);
    }

    await selectBasket(client, "rave-crew");
    await readyAfterReload(client);
    await openCustomize(client);
    const persisted = await client.page.locator('[data-basket="rave-crew"]').getAttribute("aria-checked");
    record("Selection survives a full reload and remains checked", persisted === "true" && await savedBasket(client) === "rave-crew");

    const keyboardExpected = ids[(ids.indexOf("rave-crew") - 1 + ids.length) % ids.length];
    await client.page.locator('[data-basket="rave-crew"]').focus();
    await client.page.keyboard.press("ArrowLeft");
    await client.page.keyboard.press("Enter");
    await sleep(250);
    evidence.keyboard = { expected: keyboardExpected, saved: await savedBasket(client), focused: await client.page.evaluate(() => document.activeElement?.dataset?.basket || null) };
    record("Arrow-key navigation and Enter change the basket", evidence.keyboard.saved === keyboardExpected, evidence.keyboard);
    if (!await client.page.evaluate(() => document.getElementById("cr-customize-screen")?.style.display === "flex")) {
      await openCustomize(client);
    }

    await installGamepad(client);
    const gamepadStartId = await savedBasket(client);
    const gamepadExpected = ids[(ids.indexOf(gamepadStartId) + 1) % ids.length];
    await client.page.locator(`[data-basket="${gamepadStartId}"]`).focus();
    const controllerStart = {
      saved: gamepadStartId,
      checked: await client.page.locator(`[data-basket="${gamepadStartId}"]`).getAttribute("aria-checked"),
      visible: await client.page.locator(`[data-basket="${gamepadStartId}"]`).isVisible(),
    };
    record("Controller test starts on the visible checked basket before navigation", controllerStart.saved === gamepadStartId && controllerStart.checked === "true" && controllerStart.visible, controllerStart);
    await client.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await pressGamepad(client, 15); // standard d-pad right
    evidence.gamepadAfterDpad = await client.page.evaluate(() => ({
      focused: document.activeElement?.dataset?.basket || document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName || null,
    }));
    await pressGamepad(client, 0); // standard A
    evidence.gamepad = await client.page.evaluate(() => ({
      saved: JSON.parse(localStorage.getItem("cartRaveCustomization") || "{}").basketId || "groceries",
      focused: document.activeElement?.dataset?.basket || document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName || null,
      customizeOpen: document.getElementById("cr-customize-screen")?.style.display === "flex",
    }));
    evidence.gamepad.expected = gamepadExpected;
    record("Controller d-pad and A change the basket", evidence.gamepad.saved === gamepadExpected, evidence.gamepad);
    if (evidence.gamepad.saved !== "rave-crew") {
      if (!evidence.gamepad.customizeOpen) await openCustomize(client);
      await selectBasket(client, "rave-crew");
    }

    await readyAfterReload(client);
    await captureDriving(client, "rave-crew-driving.png");
    await readyAfterReload(client);
    await openCustomize(client);
    await selectBasket(client, "groceries");
    await readyAfterReload(client);
    await captureDriving(client, "groceries-driving.png");
    evidence.shader = await shaderSnapshot(client);
    evidence.build = await buildSnapshot(client);
    record("No uncaught errors during selection and driving captures", client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { checks, evidence, errors: client.errors };
  } catch (error) {
    record("Selection and driving-capture flow completed", false, error instanceof Error ? error.message : String(error));
    return { checks, evidence, errors: client.errors, fatal: error instanceof Error ? error.stack : String(error) };
  } finally { await client.close(); }
}

async function runCollectionPreviews(baseUrl) {
  const client = await launchChrome({ baseUrl, label: "collection-previews" });
  const { checks, record } = makeChecklist();
  const evidence = { previews: {}, expectedSource: "Independent ART-13 stage membership; full fill in the live Customize preview" };
  try {
    await openCustomize(client);
    await client.page.waitForSelector("#cr-customize-cart-holder canvas", { state: "visible", timeout: 30000 });
    await installPreviewInspection(client);
    for (const basketId of BASKET_QA_COLLECTION_IDS) {
      await selectBasket(client, basketId);
      const deadline = Date.now() + 15000;
      let snapshot = null;
      let validation = null;
      while (Date.now() < deadline) {
        snapshot = await previewSnapshot(client);
        validation = validateBasketPreview(snapshot, basketId);
        if (validation.passed) break;
        await sleep(100);
      }
      evidence.previews[basketId] = { snapshot, validation };
      record(`${basketId}: Customize preview matches the approved full layout`, validation?.passed === true, validation?.errors ?? ["Missing preview validation"]);
      if (basketId === "night-shift") {
        const matches = snapshot?.wrenchLocal && ["mesh", "position", "quaternion", "scale"].every((key) => JSON.stringify(snapshot.wrenchLocal[key]) === JSON.stringify(ART17_NIGHT_SHIFT_WRENCH[key]));
        record("Night Shift: live full preview applies only the approved ART-17 wrench transform", matches === true, snapshot?.wrenchLocal ?? null);
      }
      await client.page.screenshot({ path: resolve(OUT, `${basketId}-preview.png`), fullPage: false });
    }
    evidence.build = await buildSnapshot(client);
    record("All eight preview selections complete without uncaught page errors", client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { checks, evidence, errors: client.errors };
  } catch (error) {
    record("Eight-collection live preview matrix completed", false, error instanceof Error ? error.message : String(error));
    return { checks, evidence, errors: client.errors, fatal: error instanceof Error ? error.stack : String(error) };
  } finally { await client.close(); }
}

async function runPhoneControls(baseUrl) {
  const { checks, record } = makeChecklist();
  const evidence = { viewports: {}, emulation: "Chrome mobile viewport, touch and standard-gamepad emulation; not a physical-phone result" };
  const sizes = [[320, 568], [360, 640], [375, 667], [360, 600], [390, 844], [844, 390]];
  const selectedSize = typeof args.size === "string" ? args.size : null;
  for (const [width, height] of sizes) {
    if (selectedSize && selectedSize !== `${width}x${height}`) continue;
    const label = `${width}x${height}`;
    const client = await launchChrome({ baseUrl, label: `phone-${label}`, viewport: { width, height } });
    const result = { layout: null, controller: null };
    evidence.viewports[label] = result;
    try {
      await openCustomize(client);
      const chipIds = await client.page.locator('[data-basket][role="radio"]').evaluateAll((nodes) => nodes.map((node) => node.dataset.basket));
      record(`${label}: all eight basket controls are present`, chipIds.length === 8 && BASKET_QA_COLLECTION_IDS.every((id) => chipIds.includes(id)), chipIds);
      const panel = client.page.locator(".cr-customize-panel .cr-screen-panel");
      await panel.evaluate((node) => { node.scrollTop = node.scrollHeight; });
      const lastChip = client.page.locator('[data-basket="jackpot"][role="radio"]');
      await lastChip.scrollIntoViewIfNeeded();
      const scroll = await client.page.evaluate(() => {
        const list = document.querySelector(".cr-customize-panel .cr-screen-panel");
        const last = document.querySelector('[data-basket="jackpot"][role="radio"]');
        const holder = document.getElementById("cr-customize-cart-holder");
        const kicker = document.querySelector(".cr-customize-panel .cr-screen-kicker");
        const title = document.querySelector(".cr-customize-panel .cr-screen-title");
        const actions = document.querySelector(".cr-customize-panel .cr-screen-actions");
        const listRect = list.getBoundingClientRect();
        const lastRect = last.getBoundingClientRect();
        const actionRect = actions.getBoundingClientRect();
        return {
          scrollTop: list.scrollTop, maxScroll: list.scrollHeight - list.clientHeight,
          lastVisible: lastRect.top >= listRect.top - 1 && lastRect.bottom <= listRect.bottom + 1,
          holderHeight: holder.getBoundingClientRect().height,
          kickerDisplay: getComputedStyle(kicker).display,
          titleFontSize: getComputedStyle(title).fontSize,
          panelOverflowY: getComputedStyle(list).overflowY,
          actionsVisible: actionRect.top >= 0 && actionRect.bottom <= innerHeight && actionRect.left >= 0 && actionRect.right <= innerWidth,
          horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      result.layout = scroll;
      record(`${label}: list scrolls to the final basket without horizontal overflow`, scroll.maxScroll < 1 || (scroll.scrollTop > 0 && scroll.lastVisible), scroll);
      record(`${label}: Back and Done remain within the viewport`, scroll.actionsVisible && !scroll.horizontalOverflow, scroll);
      if (height <= 700 && width <= 768 && width < height) {
        record(`${label}: compact ART-17 CSS preserves the 120px preview and scrolling panel`, scroll.holderHeight >= 119 && scroll.kickerDisplay === "none" && scroll.titleFontSize === "32px" && scroll.panelOverflowY === "auto", scroll);
      }
      await client.page.tap('[data-basket="night-shift"][role="radio"]');
      await client.page.waitForFunction(() => JSON.parse(localStorage.getItem("cartRaveCustomization") || "{}").basketId === "night-shift");
      record(`${label}: touch selects Night Shift`, await savedBasket(client) === "night-shift");
      await client.page.screenshot({ path: resolve(OUT, `${label}-night-shift.png`) });

      await client.page.tap("#cr-customize-back");
      await client.page.waitForSelector("#cr-customize-screen", { state: "hidden" });
      record(`${label}: Back closes Customize`, true);
      await openCustomize(client);
      await installGamepad(client);
      await client.page.locator('[data-basket="night-shift"][role="radio"]').focus();
      const before = await savedBasket(client);
      const expected = chipIds[(chipIds.indexOf(before) + 1) % chipIds.length];
      await pressGamepad(client, 15);
      await pressGamepad(client, 0);
      result.controller = { before, expected, after: await savedBasket(client) };
      record(`${label}: controller d-pad and A select the adjacent basket`, result.controller.after === expected, result.controller);
      if (await client.page.locator("#cr-customize-screen").isHidden()) await openCustomize(client);
      await selectBasket(client, "night-shift");
      await client.page.tap("#cr-customize-done");
      await client.page.waitForSelector("#cr-customize-screen", { state: "hidden" });
      record(`${label}: Done closes Customize and retains Night Shift`, await savedBasket(client) === "night-shift");
      record(`${label}: no uncaught page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    } catch (error) {
      record(`${label}: mobile control flow completed`, false, error instanceof Error ? error.message : String(error));
    } finally { await client.close(); }
  }
  return { checks, evidence };
}

async function runPhysics(baseUrl) {
  const { checks, record } = makeChecklist();
  const snapshots = { stocked: {}, stripped: {} };
  const builds = {};
  const screenshots = [];
  try {
    for (const basketId of BASKET_QA_COLLECTION_IDS) {
      const client = await launchChrome({ baseUrl, basketId, label: `physics-${basketId}`, randomSeed: 0xBA5E7 });
      try {
        await enterSolo(client);
        await waitRunning(client.page, "classicRecord", OUT);
        const stocked = await basketSnapshot(client);
        if (!stocked?.carts?.length) throw new Error(`Missing baskets diagnostics for ${basketId}; see docs/planning/basket-qa.md`);
        snapshots.stocked[basketId] = stocked;
        builds[basketId] = await buildSnapshot(client);
        record(`${basketId} exposes four stocked cart physics signatures`, stocked.carts.length === 4 && stocked.carts.every((cart) => cart.physics), stocked.carts.map((cart) => ({ slot: cart.slot, basketId: cart.basketId, mass: cart.physics?.body?.mass ?? null })));

        const previousIds = new Set((stocked.spills || []).map((event) => event.eventId));
        for (let slot = 0; slot < 4; slot += 1) {
          const result = await client.page.evaluate((slotIndex) => window.__ccDiag?.control?.forceBasketSpill?.(slotIndex), slot);
          if (result?.ok !== true) throw new Error(`Unable to strip ${basketId} slot ${slot}: ${JSON.stringify(result)}`);
        }
        await client.page.waitForFunction((beforeIds) => {
          const spills = window.__ccDiag?.snapshot?.("baskets")?.spills || [];
          const fresh = spills.filter((event) => !beforeIds.includes(event.eventId));
          return new Set(fresh.map((event) => event.slot)).size === 4;
        }, [...previousIds], { timeout: 10000 });
        await sleep(150); // allow the normal per-frame cargo mass reconciliation to run
        const stripped = await basketSnapshot(client);
        snapshots.stripped[basketId] = stripped;
        record(`${basketId} exposes four stripped cart physics signatures`, stripped.carts.length === 4 && stripped.carts.every((cart) => cart.physics), stripped.carts.map((cart) => ({ slot: cart.slot, basketId: cart.basketId, mass: cart.physics?.body?.mass ?? null })));

        const shot = `${basketId}-physics-stripped.png`;
        await client.page.screenshot({ path: resolve(OUT, shot), fullPage: false });
        screenshots.push(shot);
        record(`${basketId} has no page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
      } finally { await client.close(); }
    }
    const comparisons = {};
    for (const stage of ["stocked", "stripped"]) {
      comparisons[stage] = compareBasketPhysics(snapshots[stage]);
      record(`Rigid-body and collider physics match at ${stage} cargo load`, comparisons[stage].passed, comparisons[stage].differences);
    }
    return {
      checks,
      evidence: {
        snapshots,
        builds,
        comparisons,
        cargoLoads: {
          stocked: "Round-entry life, before driving or spills (production baseline cargo).",
          stripped: "Every cart stripped through the production forceBasketSpill/onSpill path; four fresh slot events required before sampling.",
        },
        screenshots,
      },
    };
  } catch (error) {
    record("Matched-cargo physics matrix completed", false, error instanceof Error ? error.message : String(error));
    return { checks, evidence: { snapshots, builds, screenshots }, fatal: error instanceof Error ? error.stack : String(error) };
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

async function waitForBasketCarts(client, count = 4) {
  const deadline = Date.now() + 30000;
  let snapshot = null;
  while (Date.now() < deadline) {
    snapshot = await basketSnapshot(client);
    if (snapshot?.carts?.length === count) return snapshot;
    await sleep(200);
  }
  throw new Error(`${client.label} basket cart initialization timed out: ${JSON.stringify(snapshot)}`);
}

async function forceAndVerifySpill(host, clients, slot, expectedBasketId, record, label) {
  const before = await basketSnapshot(host);
  const previousIds = new Set((before?.spills || []).map((event) => event.eventId));
  const triggeredAt = new Date().toISOString();
  const result = await host.page.evaluate((slotIndex) => window.__ccDiag?.control?.forceBasketSpill?.(slotIndex), slot);
  if (!record(`${label}: host-gated spill control succeeds`, result?.ok === true, result)) {
    return { triggeredAt, control: result, event: null, deliveries: [] };
  }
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
  const deliveries = [];
  for (const client of clients.filter((item) => item !== host)) {
    const remote = await waitForSpill(client, event?.eventId);
    const remoteValidation = validateKnockoutCollection(remote, expectedBasketId);
    deliveries.push({ client: client.label, event: remote, validation: remoteValidation, networkAfter: await networkSnapshot(client) });
    record(`${label}: ${client.label} receives the same knockout collection`, remoteValidation.passed && remote?.eventId === event?.eventId, { eventId: remote?.eventId, errors: remoteValidation.errors });
  }
  return { triggeredAt, control: result, event, validation, hostNetworkAfter: await networkSnapshot(host), deliveries };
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
  const scenario = args.scenario === "reconnected" ? "reconnected" : "immediate";
  if (!["immediate", "reconnected"].includes(String(args.scenario || "immediate"))) throw new Error(`Unknown migration scenario ${args.scenario}`);
  const evidence = { room, scenario, states: {}, sync: {}, spills: {} };
  try {
    host = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "host" }); clients.push(host);
    guest = await launchChrome({ baseUrl, room, basketId: "groceries", label: "guest" }); clients.push(guest);
    const hostLobby = await readyLobby(host);
    const guestLobby = await readyLobby(guest);
    evidence.states.hostLobby = hostLobby;
    evidence.states.guestLobby = guestLobby;
    evidence.build = await buildSnapshot(host);
    record("Host and guest occupy distinct human slots", hostLobby.youConnId !== guestLobby.youConnId && guestLobby.hostId === hostLobby.youConnId);
    await host.page.click(".hud-lobby-btn--ready");
    await guest.page.click(".hud-lobby-btn--ready");
    await waitState(host, (state) => state.phase === "running", 30000, "running");
    await waitState(guest, (state) => state.phase === "running", 30000, "running");
    evidence.sync.initial = await verifySynchronized([host, guest], record, "Initial round");

    late = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "late" }); clients.push(late);
    await enterFriends(late);
    await waitState(late, (state) => state.localSlotIndex >= 0 && (state.phase === "running" || state.phase === "countdown"), 40000, "late join");
    await waitState(late, (state) => state.phase === "running", 30000, "late join running");
    await waitForBasketCarts(late);
    evidence.sync.lateJoin = await verifySynchronized(clients, record, "Late join");

    const hostState = await host.page.evaluate(() => window.__ccTest.getState());
    const guestState = await guest.page.evaluate(() => window.__ccTest.getState());
    evidence.spills.hostRaveCrew = await forceAndVerifySpill(host, clients, hostState.localSlotIndex, "rave-crew", record, "Host Rave Crew");
    evidence.spills.guestGroceries = await forceAndVerifySpill(host, clients, guestState.localSlotIndex, "groceries", record, "Guest Groceries");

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

    evidence.migration = { scenario, hostClosedAt: new Date().toISOString() };
    await host.close(); clients.splice(clients.indexOf(host), 1); host = null;
    await waitState(guest, (state) => state.isHost && state.hostId === state.youConnId, 30000, "host migration");
    evidence.migration.transferredAt = new Date().toISOString();
    let migrated = await guest.page.evaluate(() => window.__ccTest.getState());
    evidence.migration.hostStateAtTransfer = migrated;

    if (scenario === "immediate") {
      // Deliberately no channel/cart readiness wait: this is the failing seam from BASKET-QA-02.
      evidence.spills.migratedHost = await forceAndVerifySpill(guest, clients, migrated.localSlotIndex, "groceries", record, "Immediate migrated host Groceries");
      evidence.sync.migration = await verifySynchronized(clients, record, "Immediate host migration");
    } else {
      evidence.sync.migration = await verifySynchronized(clients, record, "Host migration before peer reconnect");
      await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "running", 30000, `${client.label} migration running`)));
      await Promise.all(clients.map((client) => waitForBasketCarts(client)));
      evidence.reconnection = { before: await networkSnapshot(late), reloadStartedAt: new Date().toISOString() };
      await readyAfterReload(late);
      await enterFriends(late);
      await waitState(late, (state) => state.localSlotIndex >= 0 && state.phase === "running" && state.latestSnapSeq != null, 40000, "reconnected late join");
      await waitForBasketCarts(late);
      const first = await networkSnapshot(late);
      await sleep(400);
      const second = await networkSnapshot(late);
      evidence.reconnection.first = first;
      evidence.reconnection.second = second;
      evidence.reconnection.connectedAt = new Date().toISOString();
      record("Late peer reconnects and receives advancing host snapshots", second.state?.latestSnapSeq > first.state?.latestSnapSeq && second.net?.connectionState === "ok", { firstSeq: first.state?.latestSnapSeq, secondSeq: second.state?.latestSnapSeq, connectionState: second.net?.connectionState });
      evidence.sync.reconnected = await verifySynchronized(clients, record, "Reconnected late peer");
      migrated = await guest.page.evaluate(() => window.__ccTest.getState());
      evidence.spills.migratedHost = await forceAndVerifySpill(guest, clients, migrated.localSlotIndex, "groceries", record, "Reconnected migrated host Groceries");
    }
    for (const client of clients) record(`${client.label} has no uncaught page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { checks, evidence };
  } finally {
    for (const client of clients) await client.close();
  }
}

async function forceAndVerifyStageSpill(host, clients, slot, expectedBasketId, points, record, label) {
  const before = {};
  for (const client of clients) {
    const snapshot = await basketSnapshot(client);
    before[client.label] = new Set((snapshot?.spills || []).map((event) => event.eventId));
  }
  const control = await host.page.evaluate((slotIndex) => window.__ccDiag?.control?.forceBasketSpill?.(slotIndex), slot);
  record(`${label}: host-gated spill control succeeds`, control?.ok === true, control);
  if (control?.ok !== true) return { control, event: null, deliveries: [] };

  const freshEvent = async (client) => {
    const snapshot = await basketSnapshot(client);
    return (snapshot?.spills || []).find((event) => event.slot === slot && !before[client.label].has(event.eventId)) || null;
  };
  if (points === 0) {
    await sleep(750);
    const deliveries = [];
    for (const client of clients) {
      const event = await freshEvent(client);
      deliveries.push({ client: client.label, event });
      record(`${label}: ${client.label} emits no items or phantom event when stripped`, !event || (Array.isArray(event.items) && event.items.length === 0), event);
    }
    return { control, event: null, deliveries };
  }

  const deadline = Date.now() + 15000;
  let event = null;
  while (Date.now() < deadline && !event) {
    event = await freshEvent(host);
    if (!event) await sleep(200);
  }
  const hostComparison = compareSpillEvents(event, event, { basketId: expectedBasketId, points });
  record(`${label}: host emits the expected loaded collection`, hostComparison.passed, hostComparison.errors);
  const deliveries = [];
  for (const client of clients.filter((item) => item !== host)) {
    let remote = null;
    const remoteDeadline = Date.now() + 15000;
    while (Date.now() < remoteDeadline && !remote) {
      const candidate = await freshEvent(client);
      if (candidate?.eventId === event?.eventId) remote = candidate;
      if (!remote) await sleep(200);
    }
    const comparison = compareSpillEvents(event, remote, { basketId: expectedBasketId, points });
    deliveries.push({ client: client.label, event: remote, comparison });
    record(`${label}: ${client.label} receives identical event and item IDs`, comparison.passed, comparison.errors);
  }
  return { control, event, hostComparison, deliveries };
}

async function verifySpillStrippedOnClients(clients, slot, basketId, record, label) {
  const expected = ART13_BASKET_LAYOUTS[basketId];
  const snapshots = {};
  for (const client of clients) {
    const deadline = Date.now() + 15000;
    let snapshot = null;
    let errors = [];
    while (Date.now() < deadline) {
      snapshot = await cargoSnapshot(client);
      const cart = snapshot.carts.find((item) => item?.slot === slot);
      errors = [];
      if (!cart) errors.push("Missing cart after spill");
      else {
        if (cart.lifeCargoPoints !== 0) errors.push(`Post-spill lifeCargoPoints ${cart.lifeCargoPoints} does not match 0`);
        if (!cart.hasSpilled) errors.push("Post-spill cart is not marked hasSpilled");
        if (expected.kind === "groceries") {
          if (cart.bayVisible !== false || cart.groceryVisibleCount !== 0) errors.push("Groceries bay or items remain visible after spill");
        } else {
          if (cart.themedVisible !== false) errors.push("Mounted themed basket remains visible after spill");
          const fullStage = expected.stages[3];
          if (fullStage.showBase !== null && cart.themedBaseVisible !== false) errors.push("Decorative base remains visible after spill");
        }
      }
      if (errors.length === 0) break;
      await sleep(100);
    }
    snapshots[client.label] = snapshot;
    record(`${label}: ${client.label} hides mounted and decorative cargo after spill`, errors.length === 0, errors);
  }
  return snapshots;
}

async function verifyCargoOnClients(clients, slot, basketId, points, record, label) {
  const snapshots = {};
  for (const client of clients) {
    const deadline = Date.now() + 15000;
    let snapshot = null;
    let validation = null;
    while (Date.now() < deadline) {
      snapshot = await cargoSnapshot(client);
      const cart = snapshot.carts.find((item) => item?.slot === slot);
      validation = validateCargoFill(cart, basketId, points);
      if (validation.passed) break;
      await sleep(200);
    }
    snapshots[client.label] = snapshot;
    record(`${label}: ${client.label} shows the synchronized fill stage`, validation?.passed === true, validation?.errors ?? ["Missing validation"]);
  }
  return snapshots;
}

async function poseCartForGameplay(host, slot, pose) {
  const result = await host.page.evaluate(({ slotIndex, nextPose }) => {
    const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex];
    if (!cart?.body) return { ok: false, reason: "missing-cart-body" };
    cart.body.setTranslation({ x: nextPose.x, y: nextPose.y, z: nextPose.z }, true);
    cart.body.setLinvel(nextPose.velocity || { x: 0, y: 0, z: 0 }, true);
    cart.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    return { ok: true, slot: cart.slotIndex, position: cart.body.translation(), velocity: cart.body.linvel() };
  }, { slotIndex: slot, nextPose: pose });
  if (!result.ok) throw new Error(`Unable to arrange gameplay cart ${slot}: ${JSON.stringify(result)}`);
  return result;
}

async function gameplayCartState(client, slot) {
  return client.page.evaluate((slotIndex) => {
    const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex];
    if (!cart?.body) return null;
    return {
      slot: cart.slotIndex,
      lifeCargoPoints: cart.lifeCargoPoints,
      hasSpilled: Boolean(cart.hasSpilled),
      respawnAtMs: cart.respawnAtMs,
      lastRammedAtMs: cart.lastRammedAtMs || 0,
      position: cart.body.translation(),
      velocity: cart.body.linvel(),
    };
  }, slot);
}

async function setNpcParkedForGameplay(host, slot, parked) {
  await host.page.evaluate(({ slotIndex, shouldPark }) => {
    if (window.__basketQaNpcPark) {
      clearInterval(window.__basketQaNpcPark);
      window.__basketQaNpcPark = null;
    }
    if (!shouldPark) return;
    const park = () => {
      const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex];
      if (!cart?.body) return;
      cart.body.setTranslation({ x: 12, y: 1.2, z: 12 }, true);
      cart.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      cart.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    };
    park();
    window.__basketQaNpcPark = setInterval(park, 50);
  }, { slotIndex: slot, shouldPark: parked });
}

async function captureGameplayCargoStage(clients, slot, basketId, points, record, label, allowSpilled = false) {
  const entries = await Promise.all(clients.map(async (client) => {
    const deadline = Date.now() + 15000;
    let snapshot = null;
    let validation = null;
    while (Date.now() < deadline) {
      snapshot = await cargoSnapshot(client);
      const cart = snapshot.carts.find((item) => item?.slot === slot);
      const result = validateCargoFill(cart, basketId, points);
      const errors = allowSpilled && points === 0
        ? result.errors.filter((error) => error !== "Cart remains hasSpilled during a fresh stage")
        : result.errors;
      validation = { ...result, errors, passed: errors.length === 0 };
      if (validation.passed) break;
      await sleep(100);
    }
    return { client, snapshot, validation };
  }));
  const snapshots = {};
  for (const { client, snapshot, validation } of entries) {
    snapshots[client.label] = snapshot;
    record(`${label}: ${client.label} matches gameplay cargo ${points}`, validation?.passed === true, validation?.errors ?? ["Missing validation"]);
  }
  return snapshots;
}

async function awardGuestCargoByGameplay(host, guestSlot, npcSlot) {
  const before = await gameplayCartState(host, guestSlot);
  const victimBefore = await gameplayCartState(host, npcSlot);
  const roundBefore = await host.page.evaluate(() => window.__basketQaCartDeps?.getRoundState?.() ?? null);
  const spillsBefore = (await basketSnapshot(host))?.spills?.map((event) => event.eventId) ?? [];
  const arrangement = [];
  arrangement.push(await poseCartForGameplay(host, guestSlot, { x: 20, y: 1.2, z: 0, velocity: { x: 18, y: 0, z: 0 } }));
  arrangement.push(await poseCartForGameplay(host, npcSlot, { x: 23, y: 1.2, z: 0 }));

  let collision = null;
  const collisionDeadline = Date.now() + 4000;
  while (Date.now() < collisionDeadline) {
    collision = await gameplayCartState(host, npcSlot);
    if (collision?.lastRammedAtMs > (victimBefore?.lastRammedAtMs || 0)) break;
    await sleep(50);
  }
  if (!collision || collision.lastRammedAtMs <= (victimBefore?.lastRammedAtMs || 0)) {
    throw new Error(`Real guest/NPC collision was not registered: ${JSON.stringify({ before, victimBefore, collision, arrangement })}`);
  }

  // The ram above establishes production hit attribution. These poses only make
  // the resulting NPC fall deterministic; gameFlow still builds the KO, awards
  // the score and grants life cargo. QA never writes cargo points or scores.
  arrangement.push(await poseCartForGameplay(host, guestSlot, { x: before.position.x, y: before.position.y, z: before.position.z }));
  arrangement.push(await poseCartForGameplay(host, npcSlot, { x: 29, y: -1, z: 0, velocity: { x: 4, y: -2, z: 0 } }));
  let after = null;
  const awardDeadline = Date.now() + 10000;
  while (Date.now() < awardDeadline) {
    after = await gameplayCartState(host, guestSlot);
    if (after?.lifeCargoPoints > before?.lifeCargoPoints) break;
    await sleep(100);
  }
  if (!after || !(after.lifeCargoPoints > before?.lifeCargoPoints)) {
    throw new Error(`Gameplay fall did not award guest cargo: ${JSON.stringify({ before, collision, after })}`);
  }
  const roundAfter = await host.page.evaluate(() => window.__basketQaCartDeps?.getRoundState?.() ?? null);
  const spill = (await basketSnapshot(host))?.spills?.find((event) => event.slot === npcSlot && !spillsBefore.includes(event.eventId)) ?? null;
  return { before, victimBefore, collision, after, roundBefore, roundAfter, spill, arrangement };
}

async function runGameplayCargo(baseUrl) {
  const response = await fetch(`${WORKER}/parties/main/preflight`, { signal: AbortSignal.timeout(10000) });
  if (response.status >= 500) throw new Error(`Worker preflight HTTP ${response.status}`);
  const { checks, record } = makeChecklist();
  const room = generateRoomCode();
  const clients = [];
  const evidence = {
    room,
    instrumentation: "CDP exposes the existing getAllCarts getter. QA writes only rigid-body poses/velocities to arrange a real guest ram and subsequent falls. Production collision attribution, gameFlow KO scoring/cargo grants, onSpill stripping and respawn own every cargo transition; QA never writes lifeCargoPoints, hasSpilled or scores.",
    builds: {}, states: {}, stages: {}, awards: [],
  };
  try {
    const host = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "host" }); clients.push(host);
    const owner = await launchChrome({ baseUrl, room, basketId: "groceries", label: "owner" }); clients.push(owner);
    const observer = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "observer" }); clients.push(observer);
    const lobbies = [];
    for (const client of clients) {
      lobbies.push(await readyLobby(client));
      evidence.builds[client.label] = await buildSnapshot(client);
    }
    const humanSlots = lobbies.map((state) => state.localSlotIndex);
    const npcSlot = [0, 1, 2, 3].find((slot) => !humanSlots.includes(slot));
    evidence.states.lobbies = lobbies;
    evidence.states.guestSlot = lobbies[1].localSlotIndex;
    evidence.states.npcSlot = npcSlot;
    record("Host, owning guest and observer occupy three distinct human slots", new Set(humanSlots).size === 3 && npcSlot != null, { humanSlots, npcSlot });
    for (const client of clients) await client.page.click(".hud-lobby-btn--ready");
    await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "running", 40000, "gameplay cargo running")));
    await Promise.all(clients.map((client) => installCartInspection(client)));
    const guestSlot = evidence.states.guestSlot;

    evidence.stages.baseline = await captureGameplayCargoStage(clients, guestSlot, "groceries", 3, record, "Round-entry baseline");
    for (let index = 0; index < 2; index += 1) {
      if (index > 0) {
        await host.page.waitForFunction((slot) => {
          const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slot];
          return cart?.respawnAtMs == null && cart?.body?.translation().y > 0;
        }, npcSlot, { timeout: 12000 });
      }
      await setNpcParkedForGameplay(host, npcSlot, false);
      const award = await awardGuestCargoByGameplay(host, guestSlot, npcSlot);
      await setNpcParkedForGameplay(host, npcSlot, true);
      evidence.awards.push(award);
      record(`Gameplay award ${index + 1}: real guest ram registers on the NPC`, award.collision.lastRammedAtMs > award.victimBefore.lastRammedAtMs, { before: award.victimBefore.lastRammedAtMs, after: award.collision.lastRammedAtMs });
      const scoreBefore = Number(award.roundBefore?.scores?.[guestSlot] || 0);
      const scoreAfter = Number(award.roundAfter?.scores?.[guestSlot] || 0);
      record(`Gameplay award ${index + 1}: production fall scoring increases guest score and cargo`, scoreAfter > scoreBefore && award.after.lifeCargoPoints > award.before.lifeCargoPoints && award.spill?.slot === npcSlot, { scoreBefore, scoreAfter, cargoBefore: award.before.lifeCargoPoints, cargoAfter: award.after.lifeCargoPoints, spillEventId: award.spill?.eventId ?? null });
      evidence.stages[`award${index + 1}`] = await captureGameplayCargoStage(clients, guestSlot, "groceries", award.after.lifeCargoPoints, record, `After gameplay award ${index + 1}`);
    }

    const cargoBeforeLoss = await gameplayCartState(host, guestSlot);
    if (!(cargoBeforeLoss?.lifeCargoPoints > 0)) throw new Error(`Guest has no loaded cargo before the loss stage: ${JSON.stringify(cargoBeforeLoss)}`);
    evidence.loss = { before: cargoBeforeLoss, arrangement: await poseCartForGameplay(host, guestSlot, { x: 29, y: -1, z: 0, velocity: { x: 4, y: -2, z: 0 } }) };
    await host.page.waitForFunction((slot) => window.__basketQaCartDeps?.getAllCarts?.()?.[slot]?.lifeCargoPoints === 0, guestSlot, { timeout: 10000 });
    evidence.loss.after = await gameplayCartState(host, guestSlot);
    record("Guest's real gameplay fall strips cargo through production onSpill", cargoBeforeLoss.lifeCargoPoints > 0 && evidence.loss.after.hasSpilled, { before: cargoBeforeLoss.lifeCargoPoints, after: evidence.loss.after.lifeCargoPoints, hasSpilled: evidence.loss.after.hasSpilled });
    evidence.stages.stripped = await captureGameplayCargoStage(clients, guestSlot, "groceries", 0, record, "After gameplay spill loss", true);
    evidence.stages.respawn = await captureGameplayCargoStage(clients, guestSlot, "groceries", 3, record, "After gameplay respawn");

    for (const client of clients) record(`${client.label} has no uncaught page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { checks, evidence };
  } catch (error) {
    record("Gameplay-driven guest cargo progression completed", false, error instanceof Error ? error.message : String(error));
    return { checks, evidence, fatal: error instanceof Error ? error.stack : String(error) };
  } finally { for (const client of clients) await client.close(); }
}

async function runFillMatrix(baseUrl) {
  const response = await fetch(`${WORKER}/parties/main/preflight`, { signal: AbortSignal.timeout(10000) });
  if (response.status >= 500) throw new Error(`Worker preflight HTTP ${response.status}`);
  const { checks, record } = makeChecklist();
  const room = generateRoomCode();
  const clients = [];
  let host = null;
  let guest = null;
  let late = null;
  const evidence = {
    room,
    instrumentation: "CDP exposes only the existing frozen dev-control getAllCarts getter; QA sets host lifeCargoPoints/hasSpilled for stage setup, then uses production snapshots and forceBasketSpill for verification.",
    stages: { 0: "stripped", 3: "one-third / baseline", 5: "two-thirds", 8: "full" },
    states: {}, lateJoin: {}, stages: {}, migration: {}, builds: {},
  };
  try {
    host = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "host-rave" }); clients.push(host);
    guest = await launchChrome({ baseUrl, room, basketId: "groceries", label: "guest-groceries" }); clients.push(guest);
    const hostLobby = await readyLobby(host);
    const guestLobby = await readyLobby(guest);
    evidence.states.hostLobby = hostLobby;
    evidence.states.guestLobby = guestLobby;
    evidence.builds.host = await buildSnapshot(host);
    evidence.builds.guest = await buildSnapshot(guest);
    record("Initial host is Rave Crew and guest is Groceries in distinct slots", hostLobby.youConnId !== guestLobby.youConnId && guestLobby.hostId === hostLobby.youConnId);
    for (const client of [host, guest]) await client.page.click(".hud-lobby-btn--ready");
    await Promise.all([host, guest].map((client) => waitState(client, (state) => state.phase === "running", 40000, "initial running")));
    for (const client of [host, guest]) await installCartInspection(client);
    const hostSlot = (await host.page.evaluate(() => window.__ccTest.getState())).localSlotIndex;
    const guestSlot = (await guest.page.evaluate(() => window.__ccTest.getState())).localSlotIndex;
    evidence.states.hostSlot = hostSlot;
    evidence.states.guestSlot = guestSlot;

    await prepareCargoStage(host, hostSlot, 5);
    await prepareCargoStage(host, guestSlot, 8);
    evidence.lateJoin.before = await verifyCargoOnClients([host, guest], hostSlot, "rave-crew", 5, record, "Before late join host Rave Crew 5");
    evidence.lateJoin.guestBefore = await verifyCargoOnClients([host, guest], guestSlot, "groceries", 8, record, "Before late join guest Groceries 8");

    late = await launchChrome({ baseUrl, room, basketId: "rave-crew", label: "late-rave" }); clients.push(late);
    await enterFriends(late);
    await waitState(late, (state) => state.localSlotIndex >= 0 && state.phase === "running" && state.latestSnapSeq != null, 40000, "late join running");
    await waitForBasketCarts(late);
    await installCartInspection(late);
    const lateSlotIndex = await late.page.evaluate(() => window.__ccTest.getState().localSlotIndex);
    evidence.states.lateSlot = lateSlotIndex;
    evidence.builds.late = await buildSnapshot(late);
    evidence.sync = await verifySynchronized(clients, record, "Late join");
    evidence.lateJoin.hostAfter = await verifyCargoOnClients(clients, hostSlot, "rave-crew", 5, record, "Late join host Rave Crew 5");
    evidence.lateJoin.guestAfter = await verifyCargoOnClients(clients, guestSlot, "groceries", 8, record, "Late join guest Groceries 8");

    for (const target of [
      { name: "host-rave", slot: hostSlot, basketId: "rave-crew" },
      { name: "guest-groceries", slot: guestSlot, basketId: "groceries" },
    ]) {
      evidence.stages[target.name] = {};
      for (const points of [0, 3, 5, 8]) {
        const label = `${target.name} cargo ${points}`;
        evidence.stages[target.name][points] = { setup: await prepareCargoStage(host, target.slot, points) };
        evidence.stages[target.name][points].fill = await verifyCargoOnClients(clients, target.slot, target.basketId, points, record, label);
        evidence.stages[target.name][points].spill = await forceAndVerifyStageSpill(host, clients, target.slot, target.basketId, points, record, label);
      }
    }

    await host.page.evaluate((slot) => {
      const scores = { 0: 0, 1: 0, 2: 0, 3: 0 }; scores[slot] = 60;
      window.__ccDiag.control.setScores(scores);
      window.__ccDiag.control.rewindRoundClock(1200);
    }, hostSlot);
    await host.page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "podium", undefined, { timeout: 20000 });
    await host.page.waitForFunction(() => document.getElementById("results-overlay")?.style.display === "flex", undefined, { timeout: 15000 });
    await host.page.click("#results-overlay .cc-btn--primary");
    await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "countdown" || state.phase === "running", 25000, "rematch")));
    await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "running", 30000, "rematch running")));
    evidence.rematch = await verifySynchronized(clients, record, "Rematch before migration");

    evidence.migration.hostErrorsBeforeClose = host.errors;
    evidence.migration.hostClosedAt = new Date().toISOString();
    await host.close(); clients.splice(clients.indexOf(host), 1); host = null;
    await waitState(guest, (state) => state.isHost && state.hostId === state.youConnId, 30000, "host migration");
    await waitState(late, (state) => state.phase === "running" && state.latestSnapSeq != null, 30000, "late after migration");
    await Promise.all([guest, late].map((client) => waitForBasketCarts(client)));
    evidence.migration.transferredAt = new Date().toISOString();
    evidence.migration.sync = await verifySynchronized([guest, late], record, "Migrated Groceries host");
    evidence.migration.stages = {};
    for (const target of [
      { name: "migrated-groceries", slot: guestSlot, basketId: "groceries" },
      { name: "late-rave", slot: lateSlotIndex, basketId: "rave-crew" },
    ]) {
      evidence.migration.stages[target.name] = {};
      for (const points of [0, 3, 5, 8]) {
        const label = `${target.name} cargo ${points}`;
        evidence.migration.stages[target.name][points] = { setup: await prepareCargoStage(guest, target.slot, points) };
        evidence.migration.stages[target.name][points].fill = await verifyCargoOnClients([guest, late], target.slot, target.basketId, points, record, label);
        evidence.migration.stages[target.name][points].spill = await forceAndVerifyStageSpill(guest, [guest, late], target.slot, target.basketId, points, record, label);
      }
    }
    for (const client of clients) record(`${client.label} has no uncaught page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { checks, evidence };
  } catch (error) {
    record("Progressive multiplayer fill matrix completed", false, error instanceof Error ? error.message : String(error));
    return { checks, evidence, fatal: error instanceof Error ? error.stack : String(error) };
  } finally { for (const client of clients) await client.close(); }
}

async function runCollectionScenario(baseUrl, basketId, record) {
  const room = generateRoomCode();
  const clients = [];
  const evidence = {
    room,
    basketId,
    expected: ART13_BASKET_LAYOUTS[basketId],
    instrumentation: "Existing CDP dev-control seam; QA sets host cargo stages only, then validates live mounted IDs and production host-gated spills on every client.",
    builds: {}, states: {}, lateJoin: {}, stages: {}, migration: {},
  };
  let host = null;
  let guest = null;
  let late = null;
  try {
    host = await launchChrome({ baseUrl, room, basketId, label: `${basketId}-host` }); clients.push(host);
    guest = await launchChrome({ baseUrl, room, basketId, label: `${basketId}-guest` }); clients.push(guest);
    const hostLobby = await readyLobby(host);
    const guestLobby = await readyLobby(guest);
    evidence.states.hostLobby = hostLobby;
    evidence.states.guestLobby = guestLobby;
    evidence.builds.host = await buildSnapshot(host);
    evidence.builds.guest = await buildSnapshot(guest);
    record(`${basketId}: host and guest occupy distinct slots with the requested collection`, hostLobby.youConnId !== guestLobby.youConnId && guestLobby.hostId === hostLobby.youConnId, { hostSlot: hostLobby.localSlotIndex, guestSlot: guestLobby.localSlotIndex });
    for (const client of [host, guest]) await client.page.click(".hud-lobby-btn--ready");
    await Promise.all([host, guest].map((client) => waitState(client, (state) => state.phase === "running", 40000, `${basketId} initial running`)));
    for (const client of [host, guest]) await installCartInspection(client);
    const hostSlot = hostLobby.localSlotIndex;
    const guestSlot = guestLobby.localSlotIndex;
    evidence.states.hostSlot = hostSlot;
    evidence.states.guestSlot = guestSlot;
    evidence.syncInitial = await verifySynchronized([host, guest], record, `${basketId} initial round`);

    await prepareCargoStage(host, hostSlot, 5);
    await prepareCargoStage(host, guestSlot, 8);
    evidence.lateJoin.hostBefore = await verifyCargoOnClients([host, guest], hostSlot, basketId, 5, record, `${basketId} before late join host cargo 5`);
    evidence.lateJoin.guestBefore = await verifyCargoOnClients([host, guest], guestSlot, basketId, 8, record, `${basketId} before late join guest cargo 8`);

    late = await launchChrome({ baseUrl, room, basketId, label: `${basketId}-late` }); clients.push(late);
    await enterFriends(late);
    await waitState(late, (state) => state.localSlotIndex >= 0 && state.phase === "running" && state.latestSnapSeq != null, 40000, `${basketId} late join`);
    await waitForBasketCarts(late);
    await installCartInspection(late);
    const lateSlot = await late.page.evaluate(() => window.__ccTest.getState().localSlotIndex);
    evidence.states.lateSlot = lateSlot;
    evidence.builds.late = await buildSnapshot(late);
    evidence.lateJoin.sync = await verifySynchronized(clients, record, `${basketId} late join`);
    evidence.lateJoin.hostAfter = await verifyCargoOnClients(clients, hostSlot, basketId, 5, record, `${basketId} late join host cargo 5`);
    evidence.lateJoin.guestAfter = await verifyCargoOnClients(clients, guestSlot, basketId, 8, record, `${basketId} late join guest cargo 8`);

    for (const target of [
      { name: "host", slot: hostSlot },
      { name: "guest", slot: guestSlot },
    ]) {
      evidence.stages[target.name] = {};
      for (const points of [0, 3, 5, 8]) {
        const label = `${basketId} ${target.name} cargo ${points}`;
        const stage = { setup: await prepareCargoStage(host, target.slot, points) };
        stage.fill = await verifyCargoOnClients(clients, target.slot, basketId, points, record, label);
        stage.spill = await forceAndVerifyStageSpill(host, clients, target.slot, basketId, points, record, label);
        if (points > 0) stage.afterSpill = await verifySpillStrippedOnClients(clients, target.slot, basketId, record, label);
        evidence.stages[target.name][points] = stage;
      }
    }

    evidence.migration.hostErrorsBeforeClose = host.errors;
    record(`${basketId}: original host has no uncaught page errors`, host.errors.pageErrors.length === 0, host.errors.pageErrors);
    evidence.migration.hostClosedAt = new Date().toISOString();
    await host.close();
    clients.splice(clients.indexOf(host), 1);
    host = null;
    await waitState(guest, (state) => state.isHost && state.hostId === state.youConnId, 30000, `${basketId} host migration`);
    await waitState(late, (state) => state.phase === "running" && state.latestSnapSeq != null, 30000, `${basketId} late client after migration`);
    await Promise.all([guest, late].map((client) => waitForBasketCarts(client)));
    const first = await networkSnapshot(late);
    await waitState(late, (state) => state.latestSnapSeq > first.state?.latestSnapSeq, 10000, `${basketId} advancing migrated snapshots`);
    const second = await networkSnapshot(late);
    evidence.migration.lateSnapshots = { first, second };
    record(`${basketId}: late peer receives advancing snapshots after migration`, second.state?.latestSnapSeq > first.state?.latestSnapSeq && second.net?.connectionState === "ok", { firstSeq: first.state?.latestSnapSeq, secondSeq: second.state?.latestSnapSeq, connectionState: second.net?.connectionState });
    evidence.migration.transferredAt = new Date().toISOString();
    evidence.migration.sync = await verifySynchronized([guest, late], record, `${basketId} migrated host`);
    evidence.migration.stages = {};
    for (const target of [
      { name: "migrated-host", slot: guestSlot },
      { name: "late-client", slot: lateSlot },
    ]) {
      evidence.migration.stages[target.name] = {};
      for (const points of [0, 3, 5, 8]) {
        const label = `${basketId} ${target.name} cargo ${points}`;
        const stage = { setup: await prepareCargoStage(guest, target.slot, points) };
        stage.fill = await verifyCargoOnClients([guest, late], target.slot, basketId, points, record, label);
        stage.spill = await forceAndVerifyStageSpill(guest, [guest, late], target.slot, basketId, points, record, label);
        if (points > 0) stage.afterSpill = await verifySpillStrippedOnClients([guest, late], target.slot, basketId, record, label);
        evidence.migration.stages[target.name][points] = stage;
      }
    }
    for (const client of clients) record(`${basketId}: ${client.label} has no uncaught page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return { evidence };
  } catch (error) {
    record(`${basketId}: complete host/guest/late/migration matrix completed`, false, error instanceof Error ? error.message : String(error));
    return { evidence, fatal: error instanceof Error ? error.stack : String(error) };
  } finally {
    if (host) await host.close().catch(() => {});
    for (const client of clients) await client.close();
  }
}

async function runCollectionMatrix(baseUrl) {
  const response = await fetch(`${WORKER}/parties/main/preflight`, { signal: AbortSignal.timeout(10000) });
  if (response.status >= 500) throw new Error(`Worker preflight HTTP ${response.status}`);
  const selected = typeof args.collection === "string" ? [args.collection] : [...BASKET_QA_COLLECTION_IDS];
  if (selected.length === 0 || selected.some((id) => !BASKET_QA_COLLECTION_IDS.includes(id))) throw new Error(`Unknown or empty collection selection ${selected.join(",")}`);
  const { checks, record } = makeChecklist();
  const evidence = {
    expectedSource: "scripts/basketArt13Expectations.mjs, independently transcribed from approved ART-13 JSON; no gameplay imports",
    collections: selected,
    scenarios: {},
  };
  for (const basketId of selected) {
    const result = await runCollectionScenario(baseUrl, basketId, record);
    evidence.scenarios[basketId] = result.evidence;
    if (result.fatal) evidence.scenarios[basketId].fatal = result.fatal;
  }
  return { checks, evidence };
}

async function installDebrisInspection(client) {
  await installCartInspection(client);
  const installed = await client.page.evaluate(() => {
    const cart = window.__basketQaCartDeps?.getAllCarts?.()?.find(Boolean);
    let scene = cart?.mesh?.parent ?? null;
    while (scene?.parent) scene = scene.parent;
    if (!scene?.isScene) return false;
    window.__basketQaScene = scene;
    return true;
  });
  if (!installed) throw new Error(`${client.label}: unable to expose the existing arena scene`);
}

async function debrisSnapshot(client, slot) {
  return client.page.evaluate((slotIndex) => {
    const scene = window.__basketQaScene;
    const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex];
    if (!scene || !cart) return null;
    scene.updateMatrixWorld(true);
    const visibleThroughAncestors = (node) => {
      for (let current = node; current; current = current.parent) if (!current.visible) return false;
      return true;
    };
    const worldScale = (node) => {
      const e = node.matrixWorld.elements;
      return [Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])];
    };
    const materialVisible = (material) => (Array.isArray(material) ? material : [material])
      .every((item) => item && item.visible !== false && (item.opacity == null || item.opacity > 0.001));
    const drawEligible = (mesh) => Boolean(
      mesh?.isMesh && mesh.geometry && visibleThroughAncestors(mesh)
      && Number.isFinite(mesh.matrixWorld.elements[13]) && mesh.matrixWorld.elements[13] > -100
      && worldScale(mesh).every((value) => value > 0.0001)
      && (!mesh.isInstancedMesh || mesh.count > 0) && materialVisible(mesh.material),
    );
    const matrix = (node) => Array.from(node.matrixWorld.elements);
    const cargoImSlots = cart.cargoBay?.userData?.cargoImSlots ?? [];
    const cargoMeshes = new Set(cargoImSlots.map((entry) => entry.im));
    const supportMeshes = new Set();
    cart.cargoBay?.userData?.cargoSupport?.traverse?.((node) => { if (node.isMesh) supportMeshes.add(node); });
    const shatterParts = (cart._shatterState?.parts ?? []).map((part, index) => {
      const mesh = part.mesh;
      const origin = supportMeshes.has(mesh) || mesh.userData?.isCargoSupport ? "cargoSupport"
        : cargoMeshes.has(mesh) ? "cargo"
          : mesh.userData?.isThemedBasket ? "themed" : "cart";
      return {
        index, name: mesh.name || "", origin, instanced: Boolean(mesh.isInstancedMesh),
        instanceCount: mesh.isInstancedMesh ? mesh.count : null,
        visible: mesh.visible, effectiveVisible: visibleThroughAncestors(mesh),
        worldScale: worldScale(mesh), drawEligible: drawEligible(mesh),
        position: mesh.position.toArray(), quaternion: mesh.quaternion.toArray(),
        velocity: part.vel?.toArray?.() ?? null,
      };
    });

    let spill = null;
    const basketId = cart.cartBasketId ?? "groceries";
    if (basketId === "groceries") {
      const meshes = [];
      scene.traverse((mesh) => {
        if (!mesh.isInstancedMesh || !(mesh.userData?.activeSlots > 0)) return;
        const instances = [];
        const data = mesh.instanceMatrix?.array ?? [];
        for (let index = 0; index < mesh.count; index += 1) {
          const offset = index * 16;
          const e = Array.from(data.slice(offset, offset + 16));
          const scale = [Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])];
          if (scale.every((value) => value > 0.0001) && e[13] > -100) instances.push({ index, matrix: e, scale });
        }
        meshes.push({
          name: mesh.name || mesh.material?.name || "grocery-pool",
          activeSlots: mesh.userData.activeSlots, drawEligible: drawEligible(mesh), instances,
        });
      });
      spill = {
        kind: "groceries", activeSlots: meshes.reduce((sum, mesh) => sum + mesh.activeSlots, 0),
        visibleInstances: meshes.reduce((sum, mesh) => sum + mesh.instances.length, 0), meshes,
      };
    } else {
      const wrapper = scene.getObjectByName(`themedBasketSpill_${slotIndex}`);
      const root = wrapper?.children?.[0] ?? null;
      const itemRoot = root?.children?.length === 1 && root.children[0]?.children?.length > 0 ? root.children[0] : root;
      const physicalItems = [];
      scene.traverse((node) => {
        if (node.userData?.isThemedBasketSpillItem && String(node.userData.cartId) === String(slotIndex)
          && node.userData.basketId === basketId) physicalItems.push(node);
      });
      const visibleItems = physicalItems.length > 0
        ? physicalItems.filter((item) => item.visible)
        : itemRoot?.children?.filter((item) => item.visible) ?? [];
      const nodes = [];
      for (const item of visibleItems) {
        item.traverse((mesh) => {
          if (!mesh.isMesh) return;
          nodes.push({
            item: item.name || "", mesh: mesh.name || "", matrix: matrix(mesh),
            effectiveVisible: visibleThroughAncestors(mesh), worldScale: worldScale(mesh), drawEligible: drawEligible(mesh),
          });
        });
      }
      spill = {
        kind: "themed", present: physicalItems.length > 0 ? physicalItems.some((item) => item.parent === scene) : Boolean(wrapper?.parent === scene),
        groups: physicalItems.map((item) => ({ name: item.name || "", cartId: item.userData.cartId, cartIdType: typeof item.userData.cartId })),
        visibleItemIds: visibleItems.map((item) => item.name || ""), nodes,
        drawEligibleMeshes: nodes.filter((node) => node.drawEligible).length,
        drawEligibleItemIds: [...new Set(nodes.filter((node) => node.drawEligible).map((node) => node.item))],
      };
    }
    return {
      at: performance.now(), slot: slotIndex, basketId,
      cart: {
        lifeCargoPoints: cart.lifeCargoPoints, hasSpilled: Boolean(cart.hasSpilled),
        isShattering: Boolean(cart.isShattering), respawnAtMs: cart.respawnAtMs ?? null,
        lastRammedAtMs: cart.lastRammedAtMs ?? 0,
      },
      shatter: { present: Boolean(cart._shatterState), parts: shatterParts }, spill,
    };
  }, slot);
}

function debrisMotion(before, after) {
  if (!before || !after) return { moved: false, reason: "missing-snapshot" };
  const beforeShatter = before.shatter.parts.map((part) => [...part.position, ...part.quaternion]);
  const afterShatter = after.shatter.parts.map((part) => [...part.position, ...part.quaternion]);
  const shatterMoved = JSON.stringify(beforeShatter) !== JSON.stringify(afterShatter);
  if (before.spill?.kind === "groceries") {
    const signature = (snapshot) => snapshot.spill.meshes.flatMap((mesh) => mesh.instances.map((item) => item.matrix));
    const spillMoved = JSON.stringify(signature(before)) !== JSON.stringify(signature(after));
    return { moved: spillMoved || shatterMoved, spillMoved, shatterMoved };
  }
  const signature = (snapshot) => snapshot.spill?.nodes?.map((node) => node.matrix) ?? [];
  const spillMoved = JSON.stringify(signature(before)) !== JSON.stringify(signature(after));
  return { moved: spillMoved || shatterMoved, spillMoved, shatterMoved };
}

function validateVisibleDebris(snapshot, basketId, points, phase) {
  const errors = [];
  if (!snapshot) return { passed: false, errors: ["Missing debris snapshot"] };
  const expected = expectedBasketStage(basketId, points);
  const needsDetachedSpill = points > 0 && phase !== "stripped-fall"
    && !((phase === "loaded-fall") && snapshot.cart.lifeCargoPoints === 3 && !snapshot.cart.hasSpilled && !snapshot.shatter.present);
  if (phase === "ram" || phase === "tip") {
    if (snapshot.shatter.present) errors.push("Nonlethal hit unexpectedly started cart shatter");
  } else if (!snapshot.shatter.present && !(snapshot.cart.lifeCargoPoints === 3 && !snapshot.cart.hasSpilled)) errors.push("Real fall did not start cart shatter");
  const unexpected = snapshot.shatter.parts.filter((part) => part.origin !== "cart" && part.drawEligible);
  if (unexpected.length > 0) errors.push(`${unexpected.length} mounted/hidden basket meshes became independent visible shatter parts`);
  if (needsDetachedSpill && expectedBasketStage(basketId, points).count > 0) {
    if (basketId === "groceries") {
      const level = expected.level;
      const expectedSpill = [0, 6, 9, 12][level];
      if (snapshot.spill.activeSlots !== expectedSpill || snapshot.spill.visibleInstances !== expectedSpill) {
        errors.push(`Grocery pool shows ${snapshot.spill.visibleInstances}/${snapshot.spill.activeSlots} visible/active instances; expected ${expectedSpill}`);
      }
      if (!snapshot.spill.meshes.some((mesh) => mesh.drawEligible && mesh.instances.length > 0)) errors.push("No draw-eligible grocery spill mesh");
    } else {
      if (!snapshot.spill?.present) errors.push("Detached themed spill is absent from the arena scene");
      if (JSON.stringify(snapshot.spill?.visibleItemIds) !== JSON.stringify(expected.items)) {
        errors.push(`Visible detached items ${JSON.stringify(snapshot.spill?.visibleItemIds)} do not match stage ${JSON.stringify(expected.items)}`);
      }
      if (!(snapshot.spill?.drawEligibleMeshes > 0)) errors.push("No visible nonzero-scale draw-eligible themed debris mesh");
      const missingVisibleItems = expected.items.filter((item) => !snapshot.spill?.drawEligibleItemIds?.includes(item));
      if (missingVisibleItems.length > 0) errors.push(`Loaded items with no draw-eligible mesh: ${missingVisibleItems.join(", ")}`);
    }
  }
  return { passed: errors.length === 0, errors, unexpectedBasketParts: unexpected };
}

async function captureVisibleDebris(clients, slot, basketId, points, phase, record, label) {
  const snapshots = { early: {}, middle: {}, late: {} };
  await Promise.all(clients.map(async (client) => {
    snapshots.early[client.label] = await debrisSnapshot(client, slot);
  }));
  await sleep(300);
  for (const client of clients) snapshots.middle[client.label] = await debrisSnapshot(client, slot);
  await sleep(phase === "ram" || phase === "tip" ? 1050 : 150);
  for (const client of clients) snapshots.late[client.label] = await debrisSnapshot(client, slot);
  await Promise.all(clients.map((client) => client.page.screenshot({ path: resolve(OUT, `${label}-${client.label}-late.png`), fullPage: false })));
  for (const client of clients) {
    for (const timing of ["early", "middle", "late"]) {
      const validation = validateVisibleDebris(snapshots[timing][client.label], basketId, points, phase);
      record(`${label}: ${client.label} ${timing} actual visible debris`, validation.passed, validation.errors.length ? validation.errors : {
        basketShatterParts: snapshots[timing][client.label]?.shatter.parts.filter((part) => part.origin !== "cart"),
        shatterParts: snapshots[timing][client.label]?.shatter.parts.length,
        visibleItemIds: snapshots[timing][client.label]?.spill?.visibleItemIds,
        drawEligibleItemIds: snapshots[timing][client.label]?.spill?.drawEligibleItemIds,
        visibleInstances: snapshots[timing][client.label]?.spill?.visibleInstances,
      });
    }
    const motion = debrisMotion(snapshots.early[client.label], snapshots.middle[client.label]);
    const expectsSpillMotion = points > 0 && phase !== "stripped-fall" && expectedBasketStage(basketId, points).count > 0;
    record(`${label}: ${client.label} rendered debris transforms advance in motion`, expectsSpillMotion ? motion.spillMoved : motion.moved, { ...motion, expectsSpillMotion });
  }
  return snapshots;
}

async function parkDebrisCarts(host, excludedSlots) {
  await host.page.evaluate((excluded) => {
    if (window.__basketQaDebrisPark) clearInterval(window.__basketQaDebrisPark);
    const park = () => {
      const carts = window.__basketQaCartDeps?.getAllCarts?.() ?? [];
      for (let slot = 0; slot < carts.length; slot += 1) {
        if (excluded.includes(slot)) continue;
        const body = carts[slot]?.body;
        if (!body) continue;
        body.setTranslation({ x: 10 + slot * 2, y: 1.2, z: 12 }, true);
        body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    };
    park();
    window.__basketQaDebrisPark = setInterval(park, 50);
  }, excludedSlots);
}

async function arrangeRealRam(host, targetSlot, attackerSlot) {
  await parkDebrisCarts(host, [targetSlot, attackerSlot]);
  await host.page.evaluate(({ targetSlot, attackerSlot }) => {
    const carts = window.__basketQaCartDeps?.getAllCarts?.() ?? [];
    const attacker = carts[attackerSlot]?.body;
    const target = carts[targetSlot]?.body;
    attacker?.setTranslation({ x: 0, y: 1.2, z: 0 }, true);
    attacker?.setLinvel({ x: 20, y: 0, z: 0 }, true);
    attacker?.setAngvel({ x: 0, y: 0, z: 0 }, true);
    target?.setTranslation({ x: 3, y: 1.2, z: 0 }, true);
    target?.setLinvel({ x: 0, y: 0, z: 0 }, true);
    target?.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }, { targetSlot, attackerSlot });
}

async function arrangeRealTip(host, targetSlot) {
  await parkDebrisCarts(host, [targetSlot]);
  await host.page.evaluate((slot) => {
    const body = window.__basketQaCartDeps?.getAllCarts?.()?.[slot]?.body;
    if (!body) return;
    body.setTranslation({ x: 0, y: 1.1, z: 0 }, true);
    body.setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }, targetSlot);
}

async function arrangeRealFall(host, targetSlot) {
  await parkDebrisCarts(host, [targetSlot]);
  return poseCartForGameplay(host, targetSlot, { x: 29, y: -1, z: 0, velocity: { x: 4, y: -2, z: 0 } });
}

async function waitFreshDebrisSpill(client, slot, beforeIds, timeout = 12000) {
  const deadline = Date.now() + timeout;
  let event = null;
  while (Date.now() < deadline) {
    const snapshot = await basketSnapshot(client);
    event = (snapshot?.spills ?? []).find((item) => item.slot === slot && !beforeIds.has(item.eventId)) ?? null;
    if (event) return event;
    await sleep(25);
  }
  return null;
}

async function waitDebrisShatter(client, slot) {
  await client.page.waitForFunction((slotIndex) => Boolean(window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex]?._shatterState), slot, { timeout: 15000 });
}

async function waitDebrisRespawn(clients, slot) {
  for (const client of clients) {
    await client.page.waitForFunction((slotIndex) => {
      const cart = window.__basketQaCartDeps?.getAllCarts?.()?.[slotIndex];
      return cart && cart.respawnAtMs == null && !cart.isShattering && !cart._shatterState
        && !cart.hasSpilled && cart.lifeCargoPoints === 3;
    }, slot, { timeout: 20000 });
  }
  await sleep(1700);
  for (const client of clients) {
    await client.page.waitForFunction(() => {
      const scene = window.__basketQaScene;
      let active = 0;
      scene?.traverse?.((mesh) => { active += mesh.userData?.activeSlots ?? 0; });
      return active === 0;
    }, undefined, { timeout: 12000 });
  }
}

async function waitDebrisPoolsEmpty(clients) {
  for (const client of clients) {
    await client.page.waitForFunction(() => {
      const scene = window.__basketQaScene;
      let active = 0;
      scene?.traverse?.((mesh) => { active += mesh.userData?.activeSlots ?? 0; });
      return active === 0;
    }, undefined, { timeout: 12000 });
  }
}

async function runDebrisTarget(host, clients, targetSlot, basketId, record, evidence) {
  const npcSlot = [0, 1, 2, 3].find((slot) => slot !== targetSlot && !clients.some((client) => client.localSlot === slot));
  if (npcSlot == null) throw new Error("No NPC attacker available for real ram");
  const targetLabel = clients.find((client) => client.localSlot === targetSlot)?.label ?? `slot-${targetSlot}`;
  for (const phase of ["ram", "tip"]) {
    const points = phase === "ram" ? 3 : 5;
    const label = `${basketId}-${targetLabel}-${phase}`;
    await waitDebrisPoolsEmpty(clients);
    await prepareCargoStage(host, targetSlot, points);
    await verifyCargoOnClients(clients, targetSlot, basketId, points, record, `${label} setup`);
    const before = {};
    for (const client of clients) before[client.label] = new Set(((await basketSnapshot(client))?.spills ?? []).map((event) => event.eventId));
    let deliveries = {};
    let ramAttempts = 0;
    if (phase === "ram") {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        ramAttempts = attempt;
        await arrangeRealRam(host, targetSlot, npcSlot);
        const results = await Promise.all(clients.map((client) => waitFreshDebrisSpill(client, targetSlot, before[client.label], 5000)));
        deliveries = Object.fromEntries(clients.map((client, index) => [client.label, results[index]]));
        if (Object.values(deliveries).every(Boolean)) break;
        await prepareCargoStage(host, targetSlot, points);
      }
    } else {
      await arrangeRealTip(host, targetSlot);
      const results = await Promise.all(clients.map((client) => waitFreshDebrisSpill(client, targetSlot, before[client.label])));
      deliveries = Object.fromEntries(clients.map((client, index) => [client.label, results[index]]));
    }
    record(`${label}: real ${phase === "ram" ? "physics ram impulse" : "500 ms tip-over"} spills on host and guest`, Object.values(deliveries).every(Boolean), Object.fromEntries(Object.entries(deliveries).map(([key, event]) => [key, event?.eventId ?? null])));
    if (!Object.values(deliveries).every(Boolean)) throw new Error(`${label}: missing real production spill`);
    await parkDebrisCarts(host, [targetSlot]);
    evidence[phase] = { deliveries, ramAttempts, snapshots: await captureVisibleDebris(clients, targetSlot, basketId, points, phase, record, label) };
    if (phase === "ram") {
      await arrangeRealFall(host, targetSlot);
      for (const client of clients) await waitDebrisShatter(client, targetSlot);
      evidence.strippedFall = { snapshots: await captureVisibleDebris(clients, targetSlot, basketId, 0, "stripped-fall", record, `${basketId}-${targetLabel}-stripped-fall`) };
      await waitDebrisRespawn(clients, targetSlot);
      record(`${basketId}-${targetLabel}: stripped real fall respawns cleanly`, true);
    } else {
      await arrangeRealFall(host, targetSlot);
      for (const client of clients) await waitDebrisShatter(client, targetSlot);
      await waitDebrisRespawn(clients, targetSlot);
    }
  }
  await waitDebrisPoolsEmpty(clients);
  await prepareCargoStage(host, targetSlot, 8);
  await verifyCargoOnClients(clients, targetSlot, basketId, 8, record, `${basketId}-${targetLabel}-loaded-fall setup`);
  await arrangeRealFall(host, targetSlot);
  for (const client of clients) await waitDebrisShatter(client, targetSlot);
  evidence.loadedFall = { snapshots: await captureVisibleDebris(clients, targetSlot, basketId, 8, "loaded-fall", record, `${basketId}-${targetLabel}-loaded-fall`) };
  await waitDebrisRespawn(clients, targetSlot);
  const respawnSnapshots = {};
  for (const client of clients) respawnSnapshots[client.label] = await debrisSnapshot(client, targetSlot);
  record(`${basketId}-${targetLabel}: respawn leaves no shatter or detached themed debris`, Object.values(respawnSnapshots).every((snapshot) => !snapshot.shatter.present && (basketId === "groceries" || !snapshot.spill.present)), respawnSnapshots);
  evidence.respawn = respawnSnapshots;
}

async function runDebrisCollection(baseUrl, basketId, record) {
  const response = await fetch(`${WORKER}/parties/main/preflight`, { signal: AbortSignal.timeout(10000) });
  if (response.status >= 500) throw new Error(`Worker preflight HTTP ${response.status}`);
  const room = generateRoomCode();
  const host = await launchChrome({ baseUrl, room, basketId, label: `${basketId}-host` });
  const guest = await launchChrome({ baseUrl, room, basketId, label: `${basketId}-guest` });
  const clients = [host, guest];
  const evidence = { room, basketId, builds: {}, targets: {}, rematch: null };
  try {
    for (const client of clients) {
      const lobby = await readyLobby(client);
      client.localSlot = lobby.localSlotIndex;
      evidence.builds[client.label] = await buildSnapshot(client);
    }
    for (const client of clients) await client.page.click(".hud-lobby-btn--ready");
    await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "running", 40000, `${basketId} debris running`)));
    for (const client of clients) await installDebrisInspection(client);
    for (const client of clients) {
      evidence.targets[client.label] = {};
      await runDebrisTarget(host, clients, client.localSlot, basketId, record, evidence.targets[client.label]);
    }
    await host.page.evaluate((slot) => {
      const scores = { 0: 0, 1: 0, 2: 0, 3: 0 }; scores[slot] = 60;
      window.__ccDiag.control.setScores(scores);
      window.__ccDiag.control.rewindRoundClock(1200);
    }, host.localSlot);
    await host.page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "podium", undefined, { timeout: 20000 });
    await host.page.waitForFunction(() => document.getElementById("results-overlay")?.style.display === "flex", undefined, { timeout: 15000 });
    await host.page.click("#results-overlay .cc-btn--primary");
    await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "running", 40000, `${basketId} debris rematch`)));
    const rematch = {};
    for (const client of clients) rematch[client.label] = await debrisSnapshot(client, client.localSlot);
    evidence.rematch = rematch;
    record(`${basketId}: rematch restores the same basket with clean debris state`, Object.values(rematch).every((snapshot) => snapshot.basketId === basketId && !snapshot.shatter.present && !snapshot.cart.hasSpilled && (basketId === "groceries" || !snapshot.spill.present)), rematch);
    for (const client of clients) record(`${basketId}: ${client.label} has no uncaught page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    return evidence;
  } finally {
    await host.page.evaluate(() => { if (window.__basketQaDebrisPark) clearInterval(window.__basketQaDebrisPark); }).catch(() => {});
    for (const client of clients) await client.close();
  }
}

async function runDebrisMatrix(baseUrl) {
  const selected = typeof args.collection === "string" ? [args.collection] : [...BASKET_QA_COLLECTION_IDS];
  if (selected.length === 0 || selected.some((id) => !BASKET_QA_COLLECTION_IDS.includes(id))) throw new Error(`Unknown debris collection ${selected.join(",")}`);
  const { checks, record } = makeChecklist();
  const evidence = {
    instrumentation: "Frozen build selected by --dist only. CDP exposes existing carts and scene. QA arranges rigid-body poses/velocities; production ram/tip/fall, spill, shatter and respawn own every event. Checks inspect scene membership, ancestor visibility, world scale, instance matrices, material visibility, draw eligibility, stage membership and transform motion in addition to event IDs.",
    collections: {},
  };
  for (const basketId of selected) {
    try {
      evidence.collections[basketId] = await runDebrisCollection(baseUrl, basketId, record);
    } catch (error) {
      const fatal = error instanceof Error ? error.stack : String(error);
      evidence.collections[basketId] = { basketId, fatal };
      record(`${basketId}: visible-debris scenario completed without harness failure`, false, fatal);
    }
  }
  return { checks, evidence };
}

async function runRefillMatrix(baseUrl) {
  const selected = typeof args.collection === "string" ? [args.collection] : [...BASKET_QA_COLLECTION_IDS];
  if (selected.length === 0 || selected.some((id) => !BASKET_QA_COLLECTION_IDS.includes(id))) throw new Error(`Unknown refill collection ${selected.join(", ")}`);
  const { checks, record } = makeChecklist();
  const evidence = {
    instrumentation: "Frozen solo build. Production forceBasketSpill strips the local cart; a real fall and production respawn refill it; a second production spill must emit the same collection and exact baseline stage.",
    collections: {},
  };
  for (const basketId of selected) {
    const client = await launchChrome({ baseUrl, basketId, label: `refill-${basketId}` });
    const result = { basketId, initialSpill: null, respawn: null, secondSpill: null, build: null };
    evidence.collections[basketId] = result;
    try {
      await enterSolo(client);
      await waitRunning(client.page, "classicRecord", OUT);
      await installDebrisInspection(client);
      const slot = await client.page.evaluate(() => window.__ccTest.getState().localSlotIndex);
      result.build = await buildSnapshot(client);
      result.initialSpill = await forceAndVerifyStageSpill(client, [client], slot, basketId, 3, record, `${basketId} initial loaded spill`);
      await arrangeRealFall(client, slot);
      await waitDebrisShatter(client, slot);
      await waitDebrisRespawn([client], slot);
      result.respawn = await verifyCargoOnClients([client], slot, basketId, 3, record, `${basketId} production respawn refill`);
      result.secondSpill = await forceAndVerifyStageSpill(client, [client], slot, basketId, 3, record, `${basketId} second spill after refill`);
      if (args["capture-series"] === true) {
        for (const delay of [0, 100, 200, 300]) {
          if (delay > 0) await sleep(delay);
          await client.page.screenshot({ path: resolve(OUT, `${basketId}-second-spill-driving-${delay === 0 ? "early" : `plus-${delay}`}.png`), fullPage: false });
        }
      } else {
        await sleep(300);
        await client.page.screenshot({ path: resolve(OUT, `${basketId}-second-spill-driving.png`), fullPage: false });
      }
      record(`${basketId}: refill and repeated spill complete without page errors`, client.errors.pageErrors.length === 0, client.errors.pageErrors);
    } catch (error) {
      result.fatal = error instanceof Error ? error.stack : String(error);
      record(`${basketId}: production refill and repeated spill completed`, false, result.fatal);
    } finally {
      await client.page.evaluate(() => { if (window.__basketQaDebrisPark) clearInterval(window.__basketQaDebrisPark); }).catch(() => {});
      await client.close();
    }
  }
  return { checks, evidence };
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
  const trial = Number(args.trial || 1);
  if (!Number.isInteger(trial) || trial < 1) throw new Error(`Invalid trial ${args.trial}`);
  const basketMode = String(args["basket-mode"] || (args.mixed === true || args.mixed === "1" ? "mixed" : "groceries"));
  if (!["mixed", "mixed-all", ...BASKET_QA_COLLECTION_IDS].includes(basketMode)) throw new Error(`Unknown basket mode ${basketMode}`);
  const rotation = Number(args.rotation || 0);
  const rotations = [[0, 1, 2, 3], [3, 2, 1, 0], [1, 0, 3, 2], [2, 3, 0, 1]];
  const launchOrder = args["launch-order"] === "reverse" ? [3, 2, 1, 0]
    : args["launch-order"] === "forward" ? [0, 1, 2, 3]
      : rotations[((rotation % rotations.length) + rotations.length) % rotations.length];
  const requestedBasketForIndex = (index) => performanceBasketId(basketMode, index, trial);
  const clients = [];
  const reports = [];
  const { checks, record } = makeChecklist();
  try {
    for (const index of launchOrder) {
      const basketId = requestedBasketForIndex(index);
      const client = await launchChrome({ baseUrl, room, basketId, label: `p${index}` });
      clients.push(client);
      await readyLobby(client);
    }
    await Promise.all(clients.map((client) => waitState(client, (state) => state.carts?.length === 4, 30000, `${client.label} four-player lobby sync`)));
    const lobbyStates = await Promise.all(clients.map((client) => client.page.evaluate(() => window.__ccTest.getState())));
    record("Four human clients join one Friends room", new Set(lobbyStates.map((state) => state.youConnId)).size === 4 && lobbyStates.every((state) => state.carts.length === 4));
    const hostIndex = lobbyStates.findIndex((state) => state.isHost);
    record("Requested launch order rotates the actual host", hostIndex === 0 && clients[0].label === `p${launchOrder[0]}`, { launchOrder: launchOrder.map((index) => `p${index}`), actualHost: clients[hostIndex]?.label ?? null });
    for (const client of clients) await client.page.click(".hud-lobby-btn--ready");
    await Promise.all(clients.map((client) => waitState(client, (state) => state.phase === "running", 40000, "four-player running")));
    await sleep(1000);
    const initialBaskets = {};
    const gameplayStartedAtMs = {};
    for (const client of clients) initialBaskets[client.label] = await basketSnapshot(client);
    for (const client of clients) {
      const localSlot = await client.page.evaluate(() => window.__ccTest.getState().localSlotIndex);
      const actualIds = basketIdsBySlot(initialBaskets[client.label]);
      record(`${client.label}: equipped basket matches the requested mode`, actualIds[localSlot] === client.requestedBasketId, { localSlot, expected: client.requestedBasketId, actual: actualIds[localSlot] });
    }
    await Promise.all(clients.map((client) => beginRecorder(client.page)));
    for (const client of clients) {
      gameplayStartedAtMs[client.label] = await client.page.evaluate(() => window.__port02b?.startedAt ?? performance.now());
    }
    const startedAt = new Date().toISOString();
    await Promise.all(clients.map((client) => drive(client.page, durationMs)));
    for (const client of clients) {
      const captured = await endRecorder(client.page);
      const metrics = await client.cdp.send("Performance.getMetrics").catch(() => ({ metrics: [] }));
      const cdp = Object.fromEntries((metrics.metrics || []).map((metric) => [metric.name, metric.value]));
      const shader = await shaderMeasurement(client, gameplayStartedAtMs[client.label]);
      const finalBaskets = await basketSnapshot(client);
      const report = {
        id: `BASKET-QA-04-four-player-trial-${trial}-${client.label}`,
        runtime: client.label,
        trial,
        capturedAt: startedAt,
        targetDurationMs: durationMs,
        build: captured.build,
        scenario: {
          mode: "friends", humans: 4, level: "classicRecord", qualityTier: "high",
          requestedBasketMode: basketMode,
          launchOrder: launchOrder.map((index) => `p${index}`),
          actualHost: clients[hostIndex]?.label ?? null,
          requestedBasketId: client.requestedBasketId,
          configuredBasketId: await savedBasket(client),
        },
        baskets: {
          probeAvailable: Boolean(initialBaskets[client.label] || finalBaskets),
          initial: initialBaskets[client.label],
          final: finalBaskets,
        },
        frameTimes: summarizeFrames(captured.samples), longTasks: captured.longTasks,
        memory: { ...captured.memory, cdpJSHeapUsedMB: cdp.JSHeapUsedSize ? cdp.JSHeapUsedSize / 1048576 : null, cdpNodes: cdp.Nodes ?? null, processTreeAfter: processMemory(client.token) },
        gpu: captured.gpu, resolution: captured.resolution, contextLosses: captured.contextLosses,
        shader: shader.summary,
        shaderPhases: shader.phases,
        errors: client.errors,
      };
      reports.push(report);
      await writeFile(resolve(OUT, `${client.label}-frames.json`), `${JSON.stringify({ id: report.id, build: report.build, gameplayStartedAtMs: gameplayStartedAtMs[client.label], samples: captured.samples }, null, 2)}\n`);
      await writeFile(resolve(OUT, `${client.label}-shader-events.json`), `${JSON.stringify({ id: report.id, build: report.build, gameplayStartedAtMs: gameplayStartedAtMs[client.label], events: shader.events }, null, 2)}\n`);
      await client.page.screenshot({ path: resolve(OUT, `${client.label}-driving.png`), fullPage: false });
      record(`${client.label}: four-player round stayed healthy`, captured.net?.phase === "running" && captured.net?.carts?.length === 4 && captured.contextLosses.length === 0 && client.errors.pageErrors.length === 0, { phase: captured.net?.phase, carts: captured.net?.carts?.length, pageErrors: client.errors.pageErrors });
    }
    return {
      checks,
      reports,
      evidence: {
        room,
        trial,
        requestedBasketMode: basketMode,
        launchOrder: launchOrder.map((index) => `p${index}`),
        actualHost: clients[hostIndex]?.label ?? null,
        rotation,
        shaderPhaseBoundary: "Per-client beginRecorder performance.now(); earlier calls are startup/warmup, later calls are measured gameplay.",
        topology: "Four isolated Chrome processes, local Wrangler signaling, host-authoritative WebRTC DataChannels",
      },
    };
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
    console.log("Commands: selection, collection-previews, phone-controls, physics, multiplayer, gameplay-cargo, fill-matrix, collection-matrix, debris, refills, room-perf, compare");
    return;
  }
  await mkdir(OUT, { recursive: true });
  if (command === "compare") {
    if (!args.baseline || !args.candidate) throw new Error("compare requires --baseline= and --candidate=");
    await runCompare();
    return;
  }
  if (!existsSync(resolve(DIST_ROOT, "index.html"))) throw new Error(`${DIST_ROOT}/index.html missing; use an existing build, do not rebuild during BASKET-QA`);
  const { server, baseUrl } = await startFrozenDistServer();
  try {
    if (command === "selection") await writeReport("BASKET-QA-07-selection", await runSelection(baseUrl));
    else if (command === "collection-previews") await writeReport("BASKET-QA-07-collection-previews", await runCollectionPreviews(baseUrl));
    else if (command === "phone-controls") await writeReport("BASKET-QA-08-phone-controls", await runPhoneControls(baseUrl));
    else if (command === "physics") await writeReport("BASKET-QA-07-physics", await runPhysics(baseUrl));
    else if (command === "multiplayer") await writeReport("BASKET-QA-multiplayer", await runMultiplayer(baseUrl));
    else if (command === "gameplay-cargo") await writeReport("BASKET-QA-05-gameplay-cargo", await runGameplayCargo(baseUrl));
    else if (command === "fill-matrix") await writeReport("BASKET-QA-04-fill-matrix", await runFillMatrix(baseUrl));
    else if (command === "collection-matrix") await writeReport("BASKET-QA-07-eight-collections", await runCollectionMatrix(baseUrl));
    else if (command === "debris") await writeReport("BASKET-QA-09-visible-debris", await runDebrisMatrix(baseUrl));
    else if (command === "refills") await writeReport("BASKET-QA-13-production-refills", await runRefillMatrix(baseUrl));
    else if (command === "room-perf") await writeReport("BASKET-QA-four-player-performance", await runRoomPerformance(baseUrl, Number(args.duration || 60000)));
    else throw new Error(`Unknown command ${command}`);
  } finally { server.close(); }
}

main().catch((error) => {
  console.error(`[BASKET-QA] FAILED`, error);
  process.exitCode = 2;
});
