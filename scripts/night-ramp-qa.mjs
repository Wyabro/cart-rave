/**
 * NIGHT-RAMP-QA independent frozen-build browser checks.
 * Serves the assigned build read-only; no gameplay imports or rebuilds.
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { extname, resolve, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { generateRoomCode } from "../shared/roomCodes.js";

const ROOT = resolve(process.cwd());
const DIST = resolve(ROOT, ".diag-captures/ramp14/final-build");
const OUT = resolve(ROOT, "shots/night-ramp-qa");
const WORKER = "http://127.0.0.1:8899";
const HEADLESS = process.argv.includes("--headless");
const PROBE_ONLY = process.argv.includes("--probe");
const DRIVE_PROBE = process.argv.includes("--drive-probe");
const VISUAL_ONLY = process.argv.includes("--visual");
const PRESET = process.argv.find((arg) => arg.startsWith("--preset="))?.slice("--preset=".length) || "high";
const ROUTE_FILTER = process.argv.find((arg) => arg.startsWith("--route="))?.slice("--route=".length) || null;
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm",
  ".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".opus": "audio/ogg; codecs=opus", ".mp3": "audio/mpeg", ".wav": "audio/wav",
};
const LAUNCH_ARGS = [
  "--enable-gpu", "--ignore-gpu-blocklist", "--use-gl=angle", "--enable-precise-memory-info",
  "--force-device-scale-factor=1", "--mute-audio", "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
  "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling",
];

async function hashFile(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

async function buildIdentity() {
  const html = await readFile(resolve(DIST, "index.html"), "utf8");
  const index = html.match(/assets\/index-([^/]+\.js)/)?.[0];
  const rooftop = (await readdir(resolve(DIST, "assets"))).find((name) => /^rooftop-.*\.js$/.test(name));
  if (!index || !rooftop) throw new Error("Assigned index/rooftop bundles not found");
  return {
    root: relative(ROOT, DIST), index, rooftop: `assets/${rooftop}`,
    htmlSha256: await hashFile(resolve(DIST, "index.html")),
    indexSha256: await hashFile(resolve(DIST, index)),
    rooftopSha256: await hashFile(resolve(DIST, "assets", rooftop)),
  };
}

async function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      const path = resolve(DIST, `.${pathname}`);
      if (!path.startsWith(DIST)) { res.writeHead(403); res.end("Forbidden"); return; }
      const data = await readFile(path);
      res.writeHead(200, { "Content-Type": MIME[extname(path).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
      res.end(data);
    } catch { res.writeHead(404); res.end("Not found"); }
  });
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolvePromise);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Static server did not bind");
  return { server, baseUrl: `http://127.0.0.1:${address.port}/` };
}

async function launchClient(baseUrl, room, label, preset = "high") {
  const browser = await chromium.launch({ headless: HEADLESS, channel: "chrome", args: LAUNCH_ARGS });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, screen: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await context.addInitScript(({ quality, label }) => {
    localStorage.clear();
    localStorage.setItem("cartRaveUsername", `NRQA-${label}`.slice(0, 16));
    localStorage.setItem("cartRaveHowToSeen", "1");
    localStorage.setItem("cartRaveBootSeen", "1");
    localStorage.setItem("cartRaveLevel", "rooftop");
    localStorage.setItem("cartRaveDevUnlocks", "all");
    localStorage.setItem("cartRaveAiDifficulty", "hard");
    localStorage.setItem("cartRaveQualityTier", quality);
    localStorage.setItem("cartRaveTierMigration", "2");
    localStorage.setItem("cartRaveMuted", "true");
    localStorage.setItem("cartRaveVolume", "0");
    window.__nrqaContextLosses = [];
    document.addEventListener("webglcontextlost", (event) => window.__nrqaContextLosses.push({ at: performance.now(), message: event.statusMessage || "" }), true);
  }, { quality: preset, label });
  const page = await context.newPage();
  const errors = { pageErrors: [], consoleErrors: [], asset404s: [] };
  page.on("pageerror", (error) => errors.pageErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.consoleErrors.push(message.text()); });
  page.on("response", (response) => { if (response.status() === 404 && new URL(response.url()).pathname.startsWith("/assets/")) errors.asset404s.push(response.url()); });
  const url = new URL(baseUrl);
  url.searchParams.set("room", room);
  url.searchParams.set("level", "rooftop");
  url.searchParams.set("preset", preset);
  url.searchParams.set("diag", "1");
  url.searchParams.set("nettest", "1");
  url.searchParams.set("perfPump", "1");
  url.searchParams.set("party", "127.0.0.1:8899");
  await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__ccDiag?.active && window.__ccTest?.ready, undefined, { timeout: 60000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  return { browser, context, page, cdp, label, errors, async close() { await browser.close().catch(() => {}); } };
}

async function waitState(client, predicate, timeout = 40000, label = "state") {
  const deadline = Date.now() + timeout;
  let state = null;
  while (Date.now() < deadline) {
    state = await client.page.evaluate(() => window.__ccTest?.getState?.() ?? null);
    if (state && predicate(state)) return state;
    await sleep(150);
  }
  throw new Error(`${client.label} ${label} timed out: ${JSON.stringify(state)}`);
}

async function selectNightShift(client) {
  await client.page.locator('.cr-level-btn[data-level="rooftop"]').evaluate((button) => button.click());
  await client.page.waitForFunction(() => (
    document.querySelector('.cr-level-btn[data-level="rooftop"]')?.getAttribute('aria-pressed') === 'true'
    && localStorage.getItem('cartRaveLevel') === 'rooftop'
  ), undefined, { timeout: 10000 }).catch(async (error) => {
    const state = await client.page.evaluate(() => ({
      storedLevel: localStorage.getItem('cartRaveLevel'), devUnlocks: localStorage.getItem('cartRaveDevUnlocks'),
      button: document.querySelector('.cr-level-btn[data-level="rooftop"]')?.outerHTML,
    }));
    throw new Error(`Night Shift selection failed: ${JSON.stringify(state)}; ${error.message}`);
  });
}

async function enterFriends(client) {
  await client.page.evaluate(() => window.dispatchEvent(new CustomEvent("cartrave:menu", { detail: { action: "joinroom" } })));
}

async function assertNightShift(client) {
  const round = await client.page.evaluate(() => window.__ccDiag.snapshot('round'));
  if (round?.levelId !== 'rooftop') throw new Error(`${client.label}: expected rooftop, got ${JSON.stringify(round)}`);
  return round;
}

// Browser-only inspection seam used by prior independent QA. Expose the existing
// dev-control dependency object through CDP; the frozen bundle is not modified.
async function installCartInspection(client) {
  const evaluation = await client.cdp.send("Runtime.evaluate", { expression: "window.__ccDiag.control.setLocalCartXZ" });
  if (!evaluation.result?.objectId) throw new Error(`${client.label}: dev-control function unavailable`);
  const props = await client.cdp.send("Runtime.getProperties", { objectId: evaluation.result.objectId });
  const scopes = props.internalProperties?.find((property) => property.name === "[[Scopes]]")?.value;
  if (!scopes?.objectId) throw new Error(`${client.label}: scopes unavailable`);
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
        functionDeclaration: "function(){ window.__nrqaDeps = this; return this.getAllCarts()?.length ?? 0; }",
        returnByValue: true,
      });
      if (installed.result?.value === 4) return;
    }
  }
  throw new Error(`${client.label}: unable to expose live carts`);
}

async function startParking(host, slots) {
  await host.page.evaluate((humanSlots) => {
    const humans = new Set([humanSlots.host, humanSlots.guest]);
    const park = () => {
      const carts = window.__nrqaDeps?.getAllCarts?.() || [];
      const slots = window.__nrqaDeps?.getNetSlots?.() || [];
      let n = 0;
      for (let i = 0; i < carts.length; i += 1) {
        if (humans.has(i) || slots[i]?.kind !== "npc" || !carts[i]?.body) continue;
        carts[i].body.setTranslation({ x: -4 + n * 8, y: 0.65, z: 12 }, true);
        carts[i].body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        carts[i].body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        n += 1;
      }
    };
    park();
    window.__nrqaNpcPark = setInterval(park, 40);
  }, slots);
}

const HEIGHTS = Array.from({ length: 39 }, (_, index) => {
  const distance = index * 0.5;
  const grade = 3.4 / (19 - (2 + 9) / 2);
  if (distance < 2) return grade * distance ** 2 / 4;
  const toCrest = 19 - distance;
  if (toCrest < 9) return 3.4 - grade * toCrest ** 2 / 18;
  return grade * (distance - 1);
});
const WEIGHTS = Array.from({ length: 17 }, (_, i) => { const t = i / 16; return t * t * (3 - 2 * t); });

function surfaceAt(side, x, row) {
  const clampedRow = Math.max(0, Math.min(38, row));
  const lo = Math.floor(clampedRow), hi = Math.min(38, lo + 1), f = clampedRow - lo;
  const h = HEIGHTS[lo] * (1 - f) + HEIGHTS[hi] * f;
  const offset = Math.abs(x - side * 23);
  if (offset <= 4) return h;
  if (row > 14 || offset >= 12) return 0;
  const u = Math.max(0, Math.min(15.999, (12 - offset) / 8 * 16));
  const column = Math.floor(u), frac = u - column;
  return h * (WEIGHTS[column] * (1 - frac) + WEIGHTS[column + 1] * frac);
}

function yawFor(vx, vz) { return Math.atan2(-vx, -vz); }
function pose(side, x, row, vx, vz) {
  const z = side * (-25 + row * 0.5);
  return { x, y: surfaceAt(side, x, row) + 0.58, z, yaw: yawFor(vx, vz), vx, vy: 0, vz };
}

function routeDefinitions(side, speed) {
  const s = side;
  const defs = [
    ["straight", "z", 1, 950, pose(s, s * 23, -4, 0, s * speed)],
    ["diagonal", "z", 1, 950, pose(s, s * 20, -2, s * speed * 0.3, s * speed * 0.953939)],
    ["wall-lateral", "in", -1, 520, pose(s, s * 34.5, 7, -s * speed, 0)],
    ["diag-wall", "in", -1, 700, pose(s, s * 34.5, 2, -s * speed * 0.86, s * speed * 0.510418)],
    ["grazing-seam", "z", 1, 900, pose(s, s * 27.25, 2, -s * speed * 0.12, s * speed * 0.992773)],
    ["join-cross-out", "out", 1, 600, pose(s, s * 26.7, 7, s * speed, 0)],
    ["join-cross-diagonal", "in", -1, 700, pose(s, s * 30.5, 7, -s * speed * 0.7, s * speed * 0.714143)],
    ["backwards-descent", "z", -1, 900, pose(s, s * 23, 32, 0, -s * speed)],
    ["backwards-wall", "out", 1, 700, pose(s, s * 27.2, 12, s * speed * 0.8, -s * speed * 0.6)],
    ["wall-grazing", "z", 1, 700, pose(s, s * 34.5, 7, -s * speed * 0.25, s * speed * 0.968246)],
  ];
  return defs.map(([name, metric, sign, durationMs, start]) => ({ name, metric, sign, durationMs, start }));
}

async function setCart(host, slot, start, park = false) {
  await host.page.evaluate(({ slotIndex, p, parked }) => {
    const cart = window.__nrqaDeps?.getAllCarts?.()?.[slotIndex];
    if (!cart?.body) throw new Error(`Missing cart ${slotIndex}`);
    const q = { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) };
    const position = parked ? { x: slotIndex === 0 ? -5 : 5, y: 0.65, z: 17 } : { x: p.x, y: p.y, z: p.z };
    cart.body.setTranslation(position, true);
    cart.body.setRotation(q, true);
    cart.body.setLinvel(parked ? { x: 0, y: 0, z: 0 } : { x: p.vx, y: p.vy, z: p.vz }, true);
    cart.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    cart.prevPosition = { ...position };
    cart.prevRotation = { ...q };
  }, { slotIndex: slot, p: start, parked: park });
}

async function readCart(host, slot) {
  return host.page.evaluate((slotIndex) => {
    const cart = window.__nrqaDeps?.getAllCarts?.()?.[slotIndex];
    if (!cart?.body) return null;
    const p = cart.body.translation(), v = cart.body.linvel(), q = cart.body.rotation();
    const upY = Math.max(-1, Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)));
    return { at: performance.now(), x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z,
      tiltDeg: Math.acos(upY) * 180 / Math.PI, shatter: Boolean(cart._shatterState), respawnAtMs: cart.respawnAtMs ?? null };
  }, slot);
}

function progressFor(route, side, sample, start) {
  if (route.metric === "z") return (sample.z - start.z) * side * route.sign;
  const dx = (sample.x - start.x) * side;
  return route.metric === "in" ? -dx : dx;
}

async function recoverAfterFailure(host, slots, failed) {
  if (!failed) return;
  await sleep(2600);
  await host.page.waitForFunction((indices) => {
    const carts = window.__nrqaDeps?.getAllCarts?.() || [];
    return indices.every((index) => carts[index] && !carts[index]._shatterState && carts[index].respawnAtMs == null);
  }, [slots.host, slots.guest], { timeout: 12000 }).catch(() => {});
}

async function runRoute(host, guest, side, speed, role, route, slots) {
  const testedSlot = role === "host" ? slots.host : slots.guest;
  const otherSlot = role === "host" ? slots.guest : slots.host;
  await host.page.evaluate(() => window.__ccDiag.control.rewindRoundClock(150000));
  await setCart(host, otherSlot, route.start, true);
  await setCart(host, testedSlot, route.start);
  const samples = [];
  const required = route.name === "wall-grazing" ? 5 : route.metric === "z" ? 10 : 5;
  let maxProgress = 0;
  const testedClient = role === "host" ? host : guest;
  await testedClient.page.keyboard.down("KeyW");
  try {
    const deadline = Date.now() + route.durationMs;
    while (Date.now() < deadline) {
      const sample = await readCart(host, testedSlot);
      if (sample) {
        samples.push(sample);
        maxProgress = Math.max(maxProgress, progressFor(route, side, sample, route.start));
        if (maxProgress >= required) break;
      }
      await sleep(40);
    }
  } finally {
    await testedClient.page.keyboard.up("KeyW");
  }
  const last = samples.at(-1);
  const maxTiltDeg = Math.max(...samples.map((sample) => sample.tiltDeg));
  const minY = Math.min(...samples.map((sample) => sample.y));
  const failed = !last || maxProgress < required || maxTiltDeg >= 75 || minY < -1 || samples.some((sample) => sample.shatter);
  await recoverAfterFailure(host, slots, failed);
  let guestReconcile = null;
  if (role === "guest" && last) {
    const observed = await guest.page.evaluate(() => window.__ccTest?.getSelfCart?.() ?? null);
    guestReconcile = observed ? Math.hypot(observed.x - last.x, observed.y - last.y, observed.z - last.z) : null;
  }
  return { side: side < 0 ? "west" : "east", role, speed, route: route.name, pass: !failed,
    requiredProgressM: required, maxProgressM: maxProgress, maxTiltDeg, minY, samples, guestReconcile };
}

async function runSideBySide(host, guest, side, speed, slots) {
  const s = side;
  const a = pose(s, s * 21.5, -4, 0, s * speed);
  const b = pose(s, s * 24.5, -4, 0, s * speed);
  await setCart(host, slots.host, a);
  await setCart(host, slots.guest, b);
  const result = { side: s < 0 ? "west" : "east", speed, samples: { host: [], guest: [] } };
  await Promise.all([host.page.keyboard.down("KeyW"), guest.page.keyboard.down("KeyW")]);
  try {
    const deadline = Date.now() + 1000;
    while (Date.now() < deadline) {
      const [ha, gb] = await Promise.all([readCart(host, slots.host), readCart(host, slots.guest)]);
      if (ha) result.samples.host.push(ha);
      if (gb) result.samples.guest.push(gb);
      if (ha && gb && (ha.z - a.z) * s > 10 && (gb.z - b.z) * s > 10) break;
      await sleep(40);
    }
  } finally {
    await Promise.all([host.page.keyboard.up("KeyW"), guest.page.keyboard.up("KeyW")]);
  }
  result.pass = [[a, result.samples.host], [b, result.samples.guest]].every(([start, samples]) => samples.length > 3
    && Math.max(...samples.map((sample) => (sample.z - start.z) * s)) > 10
    && Math.max(...samples.map((sample) => sample.tiltDeg)) < 75
    && Math.min(...samples.map((sample) => sample.y)) > -1
    && samples.every((sample) => !sample.shatter));
  await recoverAfterFailure(host, slots, !result.pass);
  return result;
}

async function runUnderDeck(host, side, speed, slots) {
  const s = side;
  const cases = [
    { name: "center", x: s * 23, row: 11, vx: 0, vz: s * speed },
    { name: "midfield-bank", x: s * 15, row: 11, vx: -s * speed * 0.4, vz: s * speed * 0.916515 },
    { name: "wall-bank", x: s * 31, row: 11, vx: s * speed * 0.4, vz: s * speed * 0.916515 },
  ];
  const results = [];
  for (const item of cases) {
    const start = { ...pose(s, item.x, item.row, item.vx, item.vz), y: 0.58 };
    await setCart(host, slots.guest, start, true);
    await setCart(host, slots.host, start);
    const samples = [];
    const deadline = Date.now() + 800;
    while (Date.now() < deadline) {
      const sample = await readCart(host, slots.host);
      if (sample) samples.push(sample);
      await sleep(40);
    }
    // A valid guard blocks the low approach. The cart must not tunnel beneath the
    // raised deck, fall, flip, or remain able to pass through the guard plane.
    const guardZ = s * -18;
    const crossedBelow = samples.some((p) => (p.z - guardZ) * s > 0.45 && p.y < HEIGHTS[14] - 0.25);
    const pass = samples.length > 3 && !crossedBelow && Math.min(...samples.map((p) => p.y)) > -1
      && Math.max(...samples.map((p) => p.tiltDeg)) < 75 && samples.every((p) => !p.shatter);
    results.push({ side: s < 0 ? "west" : "east", speed, case: item.name, pass, crossedBelow, samples });
    await recoverAfterFailure(host, slots, !pass);
  }
  return results;
}

function summarizeFrames(values) {
  const frames = values.slice(1).filter((value) => value > 0 && value < 2000).sort((a, b) => a - b);
  if (!frames.length) return null;
  const sum = frames.reduce((a, b) => a + b, 0);
  const at = (q) => frames[Math.min(frames.length - 1, Math.floor((frames.length - 1) * q))];
  return { samples: frames.length, meanMs: sum / frames.length, fps: 1000 / (sum / frames.length),
    medianMs: at(0.5), p95Ms: at(0.95), p99Ms: at(0.99), maxMs: frames.at(-1),
    over16: frames.filter((v) => v > 16.7).length, over33: frames.filter((v) => v > 33.3).length,
    over66: frames.filter((v) => v > 66.7).length };
}

async function visualMetadata(client, slot) {
  return client.page.evaluate((slotIndex) => ({
    camera: window.__ccDiag.snapshot("camera"), round: window.__ccDiag.snapshot("round"),
    runtime: window.__ccDiag.snapshot("runtime"), cart: window.__ccTest.getState().carts.find((c) => c.slot === slotIndex),
    hud: Array.from(document.querySelectorAll(".hud-boost, .hud-bottom, .hud-scoreboard, [class*='boost']"))
      .filter((node) => node.getClientRects().length > 0).slice(0, 20).map((node) => ({
        className: node.className, rect: (() => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })(),
      })),
  }), slot);
}

async function runVisualCapture(host, guest, slots, before, runtimeBuild) {
  const captures = [];
  for (const side of [-1, 1]) {
    const s = side;
    const views = [
      { name: "wall-arrow", ...pose(s, s * 34.2, 7, -s, 0) },
      { name: "stripe-endpoint", ...pose(s, s * 30.5, 5, -s * 0.35, s * 0.93675) },
      { name: "toe-approach", ...pose(s, s * 23, -6, 0, s) },
    ];
    for (const view of views) {
      await host.page.evaluate(() => window.__ccDiag.control.rewindRoundClock(150000));
      await setCart(host, slots.guest, view, true);
      await setCart(host, slots.host, view);
      await sleep(900);
      const name = `${PRESET}-${s < 0 ? "west" : "east"}-${view.name}.png`;
      await host.page.screenshot({ path: resolve(OUT, name), fullPage: false });
      captures.push({ name, side: s < 0 ? "west" : "east", view: view.name, start: view,
        metadata: await visualMetadata(host, slots.host) });
      console.log(`[NIGHT-RAMP-QA] captured ${name}`);
    }
  }
  for (const client of [host, guest]) {
    await client.page.evaluate(() => {
      window.__nrqaFrameDeltas = [];
      let previous = null;
      const tick = (now) => {
        if (previous !== null) window.__nrqaFrameDeltas.push(now - previous);
        previous = now;
        if (window.__nrqaFrameDeltas.length < 2000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
  await sleep(10000);
  const frameTimes = {};
  for (const client of [host, guest]) {
    const values = await client.page.evaluate(() => window.__nrqaFrameDeltas || []);
    frameTimes[client.label] = { summary: summarizeFrames(values), rawMs: values,
      perf: await client.page.evaluate(() => window.__ccDiag.snapshot("perf")),
      runtime: await client.page.evaluate(() => window.__ccDiag.snapshot("runtime")) };
  }
  const after = await buildIdentity();
  const report = { id: `NIGHT-RAMP-QA-visual-${PRESET}`, capturedAt: new Date().toISOString(),
    build: { disk: before, runtime: runtimeBuild }, preset: PRESET, captures, frameTimes,
    errors: Object.fromEntries([host, guest].map((client) => [client.label, client.errors])),
    frozenBuildUnchanged: JSON.stringify(before) === JSON.stringify(after) };
  await writeFile(resolve(OUT, `visual-${PRESET}.json`), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[NIGHT-RAMP-QA] ${PRESET} frames ${JSON.stringify(Object.fromEntries(Object.entries(frameTimes).map(([k, v]) => [k, v.summary])))}`);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const before = await buildIdentity();
  if (!before.index.includes("7YL3LhND") || !before.rooftop.includes("BJHviVb8")) throw new Error(`Unexpected assigned build: ${JSON.stringify(before)}`);
  const preflight = await fetch(`${WORKER}/parties/main/preflight`, { signal: AbortSignal.timeout(10000) });
  console.log(`[NIGHT-RAMP-QA] worker preflight ${preflight.status}`);
  const { server, baseUrl } = await startServer();
  const room = generateRoomCode();
  const clients = [];
  try {
    const host = await launchClient(baseUrl, room, "host", PRESET); clients.push(host);
    const guest = await launchClient(baseUrl, room, "guest", PRESET); clients.push(guest);
    await Promise.all([selectNightShift(host), selectNightShift(guest)]);
    await sleep(500);
    await Promise.all([enterFriends(host), enterFriends(guest)]);
    const hostLobby = await waitState(host, (s) => s.phase === "lobby" && s.mode === "friends" && s.localSlotIndex >= 0, 40000, "host lobby");
    const guestLobby = await waitState(guest, (s) => s.phase === "lobby" && s.mode === "friends" && s.localSlotIndex >= 0, 40000, "guest lobby");
    await Promise.all([host.page.click(".hud-lobby-btn--ready"), guest.page.click(".hud-lobby-btn--ready")]);
    const [hostRunning, guestRunning] = await Promise.all([
      waitState(host, (s) => s.phase === "running" && s.carts.length === 4, 40000, "running"),
      waitState(guest, (s) => s.phase === "running" && s.carts.length === 4, 40000, "running"),
    ]);
    const [hostRound, guestRound] = await Promise.all([assertNightShift(host), assertNightShift(guest)]);
    await Promise.all([installCartInspection(host), installCartInspection(guest)]);
    const slots = { host: hostRunning.localSlotIndex, guest: guestRunning.localSlotIndex };
    await startParking(host, slots);
    const runtimeBuild = await host.page.evaluate(() => window.__ccBuild ?? null);
    const runtime = await host.page.evaluate(() => window.__ccDiag.snapshot("runtime"));
    console.log(`[NIGHT-RAMP-QA] build ${JSON.stringify(runtimeBuild)} slots ${JSON.stringify(slots)} arena ${hostRound.levelId}/${guestRound.levelId}`);
    if (PROBE_ONLY) {
      const probe = await host.page.evaluate(() => ({
        carts: window.__nrqaDeps.getAllCarts().map((c) => ({ keys: Object.keys(c).sort(), pos: c.body?.translation() })),
        deps: Object.keys(window.__nrqaDeps), build: window.__ccBuild,
      }));
      await writeFile(resolve(OUT, "probe.json"), `${JSON.stringify({ before, runtimeBuild, runtime, slots, rounds: { host: hostRound, guest: guestRound }, probe }, null, 2)}\n`);
      console.log(JSON.stringify(probe, null, 2));
      return;
    }
    if (VISUAL_ONLY) {
      await runVisualCapture(host, guest, slots, before, runtimeBuild);
      return;
    }
    if (DRIVE_PROBE) {
      const drives = [];
      for (const boost of [false, true]) {
        const start = { x: -23, y: 0.58, z: 30, yaw: 0, vx: 0, vy: 0, vz: 0 };
        await setCart(host, slots.guest, start, true);
        await setCart(host, slots.host, start);
        const samples = [];
        await host.page.keyboard.down("KeyW");
        if (boost) await host.page.keyboard.down("ShiftLeft");
        const deadline = Date.now() + 2400;
        while (Date.now() < deadline) {
          const sample = await readCart(host, slots.host);
          if (sample) samples.push(sample);
          await sleep(40);
        }
        if (boost) await host.page.keyboard.up("ShiftLeft");
        await host.page.keyboard.up("KeyW");
        drives.push({ boost, samples });
        console.log(`[NIGHT-RAMP-QA] real-key ${boost ? "boost" : "normal"} end ${JSON.stringify(samples.at(-1))}`);
      }
      await writeFile(resolve(OUT, "real-key-drive-probe.json"), `${JSON.stringify({ build: runtimeBuild, drives }, null, 2)}\n`);
      return;
    }
    const routes = [];
    for (const side of [-1, 1]) {
      for (const role of ["host", "guest"]) {
        for (const speed of [18, 27]) {
          for (const route of routeDefinitions(side, speed).filter((route) => !ROUTE_FILTER || route.name === ROUTE_FILTER)) {
            const result = await runRoute(host, guest, side, speed, role, route, slots);
            routes.push(result);
            console.log(`[NIGHT-RAMP-QA] ${result.pass ? "PASS" : "FAIL"} ${result.side} ${role} ${speed} ${route.name}: progress=${result.maxProgressM.toFixed(2)} tilt=${result.maxTiltDeg.toFixed(1)}`);
          }
        }
      }
    }
    if (!routes.length) throw new Error(`No routes matched --route=${ROUTE_FILTER}`);
    const sideBySide = [];
    if (!ROUTE_FILTER) for (const side of [-1, 1]) for (const speed of [18, 27]) {
      const result = await runSideBySide(host, guest, side, speed, slots); sideBySide.push(result);
      console.log(`[NIGHT-RAMP-QA] ${result.pass ? "PASS" : "FAIL"} side-by-side ${result.side} ${speed}`);
    }
    const underDeck = [];
    if (!ROUTE_FILTER) for (const side of [-1, 1]) for (const speed of [18, 27]) underDeck.push(...await runUnderDeck(host, side, speed, slots));
    const after = await buildIdentity();
    const report = {
      id: `NIGHT-RAMP-QA-routes${ROUTE_FILTER ? `-${ROUTE_FILTER}` : ""}`, capturedAt: new Date().toISOString(), room, routeFilter: ROUTE_FILTER,
      build: { disk: before, runtime: runtimeBuild }, runtime, slots, rounds: { host: hostRound, guest: guestRound }, routes, sideBySide, underDeck,
      summary: {
        routePassed: routes.filter((r) => r.pass).length, routeTotal: routes.length,
        sideBySidePassed: sideBySide.filter((r) => r.pass).length, sideBySideTotal: sideBySide.length,
        underDeckFailures: underDeck.filter((r) => !r.pass).length, underDeckTotal: underDeck.length,
      },
      errors: Object.fromEntries(clients.map((client) => [client.label, client.errors])),
      frozenBuildUnchanged: JSON.stringify(before) === JSON.stringify(after),
    };
    await writeFile(resolve(OUT, `routes${ROUTE_FILTER ? `-${ROUTE_FILTER}` : ""}.json`), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`[NIGHT-RAMP-QA] summary ${JSON.stringify(report.summary)} unchanged=${report.frozenBuildUnchanged}`);
    if (routes.some((r) => !r.pass) || sideBySide.some((r) => !r.pass) || underDeck.some((r) => !r.pass)) process.exitCode = 1;
  } finally {
    for (const client of clients) await client.close();
    server.close();
  }
}

main().catch((error) => { console.error("[NIGHT-RAMP-QA] FAILED", error); process.exitCode = 2; });
