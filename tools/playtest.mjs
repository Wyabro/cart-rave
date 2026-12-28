import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

import { preview } from "vite";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    record: { type: "boolean" },
    hours: { type: "string" },
    rounds: { type: "string" },
    arenas: { type: "string" },
    quick: { type: "boolean" },
  },
});
const [mode] = positionals;
assert(
  positionals.length === 1 && ["campaign", "visual", "bots", "perf"].includes(mode),
  "npm run playtest -- campaign|visual|bots|perf",
);
const arenas = (values.arenas ?? "classicRecord,backrooms").split(",");
assert(arenas.every((a) => /^[a-zA-Z0-9]+$/.test(a)));
const hours = Number(values.hours ?? 8);
const rounds = Number(values.rounds ?? (values.quick ? 1 : Number.MAX_SAFE_INTEGER));
assert(Number.isFinite(hours) && hours > 0 && Number.isSafeInteger(rounds) && rounds > 0);
assert(!values.quick || mode === "bots");
assert(!values.record || ["visual", "perf"].includes(mode));
assert(mode === "bots" || (!values.hours && !values.rounds), "Round limits apply to bots only");
assert(mode !== "campaign" || !values.arenas, "Campaign follows the Cup schedule");
const root = ".diag-captures/pw-regression";
const dir = root + "/" + mode + "-" + Date.now();
await mkdir(dir, { recursive: true });
await mkdir(root + "/baseline", { recursive: true });
console.log(dir);
const server = await preview({ configFile: false, preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
let page;
const errors = [];
// Publish references only once the whole set has passed.
const pending = new Map();
const regressions = [];
const wins = Object.create(null);
const report = async (data) => {
  console.log(data);
  await appendFile(dir + "/results.jsonl", JSON.stringify(data) + "\n");
};
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--mute-audio", "--enable-gpu", "--use-gl=angle"],
  });
  await report({
    head: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    browser: browser.version(),
    mode,
    values,
    arenas,
  });
  const deadline = Date.now() + hours * 3600000;
  const count = mode === "bots" ? rounds : mode === "campaign" ? 1 : arenas.length;
  for (let i = 0; i < count; i++) {
    const arena = arenas[i % arenas.length];
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    page = await context.newPage();
    await page.route("**/api/playing*", (route) => route.fulfill({ json: { n: 0 } }));
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("crash", () => errors.push("renderer crash"));
    page.on("response", (r) => {
      if (r.status() >= 400 && r.url().startsWith(server.resolvedUrls.local[0]))
        errors.push(r.status() + " " + r.url());
    });
    await page.addInitScript(
      ({ arena, cup }) => {
        Object.assign(localStorage, {
          cartRaveHowToSeen: "1",
          cartRaveBootSeen: "1",
          cartRaveMuted: "true",
          cartRaveQualityTier: "high",
          cartRaveTierMigration: "2",
          ...(cup
            ? {}
            : {
                cartRaveLevel: arena,
                cartRaveDevUnlocks: "all",
                cartRaveAiDifficulty: "hard",
              }),
        });
        document.addEventListener(
          "webglcontextlost",
          () => {
            window.contextLost = true;
          },
          true,
        );
      },
      { arena, cup: mode === "campaign" },
    );
    const url = server.resolvedUrls.local[0] + "?nettest=1&diag=1&analytics=off";
    await page.goto(url + (mode === "campaign" ? "" : "&room=solo&preset=high&level=" + arena), {
      timeout: 90000,
      waitUntil: "domcontentloaded",
    });
    if (!i)
      await report(
        await page.evaluate(() => ({
          bundle: document.querySelector('script[src*="assets/index-"]')?.getAttribute("src"),
        })),
      );
    if (mode === "campaign") await campaign();
    else {
      await running();
      assert.equal(await page.evaluate(() => window.__ccDiag.snapshot("round").levelId), arena);
      if (mode === "bots") await bots(arena, i);
      else if (mode === "visual") await visual(arena);
      else await perf(arena);
    }
    assert(!(await page.evaluate(() => window.contextLost)));
    assert.deepEqual(errors, []);
    await context.close();
    if (mode === "bots" && Date.now() >= deadline) break;
  }
  assert.deepEqual(regressions, [], "Performance regressions in " + regressions.join(", "));
  for (const [path, data] of pending) await writeFile(path, data);
  if (mode === "bots" && !values.quick) await report({ wins });
} catch (error) {
  await report({ failure: String(error), errors });
  await page?.screenshot({ path: dir + "/failure.jpg", timeout: 3000 }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  server.httpServer.close();
}

async function running() {
  await page.waitForFunction(
    () => {
      document.querySelector("#cr-cup-scene[open] button")?.click();
      return window.__ccDiag?.snapshot("round")?.phase === "running";
    },
    null,
    { timeout: 90000, polling: 200 },
  );
}
// Only the campaign save test and explicit short bot smoke may force results.
async function finish() {
  await page.evaluate(() => {
    const d = window.__ccDiag;
    const scores = { 0: 0, 1: 0, 2: 0, 3: 0 };
    scores[d.snapshot("round").localSlotIndex] = 50;
    d.control.setScores(scores);
    d.control.rewindRoundClock(1000);
  });
}
async function campaign() {
  const click = (selector) => page.locator(selector).click();
  for (let i = 0; i < 5; i++) {
    await page.waitForFunction(
      () => window.__cartRaveBootstrapped && !document.querySelector("#cr-boot-splash"),
      null,
      { timeout: 60000 },
    );
    await click("#cr-cup-open");
    if (!i) {
      await page.waitForSelector("#cr-cup-scene[open]");
      await page.keyboard.press("Escape");
      await click("#cr-cup-scene[open] button");
    }
    await click('#cr-break-room [data-station="schedule"]');
    if (!i) {
      const panel = page.locator("#cr-cup-screen [data-panel=difficulty]");
      if (await panel.count()) await panel.click();
      await click('[data-cup-difficulty="easy"]');
    }
    await click('[data-cup-round="' + i + '"]');
    await running();
    await page.keyboard.down("w");
    await page.waitForTimeout(1800);
    await page.keyboard.up("w");
    await finish();
    await page.waitForFunction(
      (n) =>
        ["A", "B"].some(
          (k) => JSON.parse(localStorage["cartRaveCupSave" + k] ?? "null")?.data.run.results[n],
        ),
      i,
    );
    await page.reload({ timeout: 90000, waitUntil: "domcontentloaded" });
    const info = await page.evaluate(() => {
      const slot = ["A", "B"]
        .map((k) => JSON.parse(localStorage["cartRaveCupSave" + k] ?? "null"))
        .filter(Boolean)
        .sort((a, b) => b.revision - a.revision)[0];
      return {
        revision: slot.revision,
        completed: slot.data.run.results.filter(Boolean).length,
        difficulty: slot.data.run.difficulty,
      };
    });
    await report(info);
    assert.equal(info.completed, i + 1);
    assert.equal(info.difficulty, "easy");
  }
}

async function bots(arena, index) {
  const started = Date.now();
  let previous;
  let peakSpeed = 0;
  let moved = false;
  while (Date.now() - started < 300000) {
    const state = await page.evaluate(() => ({
      carts: window.__ccTest.getState().carts,
      round: window.__ccDiag.snapshot("round"),
      scores: window.__ccDiag.snapshot("score").scores,
      lost: window.contextLost,
    }));
    assert(!state.lost && !errors.length, "Browser error");
    if (state.round.phase === "podium") {
      assert(moved, "No bot movement");
      const counts = (wins[arena] ??= {});
      const winner = state.round.winnerSlotIndex ?? "draw";
      counts[winner] = (counts[winner] ?? 0) + 1;
      await report({
        arena,
        index,
        seconds: (Date.now() - started) / 1000,
        peakSpeed,
        winner: state.round.winnerSlotIndex,
        scores: state.scores,
        accelerated: !!values.quick,
      });
      return;
    }
    const bots = state.carts.filter((c) => c.isNpc || c.kind === "npc");
    assert(bots.length > 0, "Missing bots");
    for (const c of state.carts) {
      assert(
        [c.x, c.y, c.z, c.speed].every(Number.isFinite) && c.speed < 500,
        "Invalid physics " + JSON.stringify(c),
      );
      peakSpeed = Math.max(peakSpeed, c.speed);
    }
    if (previous && bots.some((c) => Math.hypot(c.x - previous[c.slot].x, c.z - previous[c.slot].z) > 0.1))
      moved = true;
    previous = Object.fromEntries(bots.map((c) => [c.slot, c]));
    if (values.quick && moved && state.round.remainingMs > 10000) await finish();
    await page.waitForTimeout(500);
  }
  throw Error("Round failed to finish");
}

async function visual(arena) {
  const file = root + "/baseline/" + arena + ".png";
  const shot = await page.screenshot({ path: dir + "/" + arena + ".png" });
  const reference = values.record ? shot : await readFile(file);
  const result = await page.evaluate(
    async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 36;
      const ctx = canvas.getContext("2d");
      const pixels = [];
      for (const src of images) {
        const img = new Image();
        img.src = "data:image/png;base64," + src;
        await img.decode();
        ctx.drawImage(img, 0, 0, 64, 36);
        pixels.push(ctx.getImageData(0, 0, 64, 36).data);
      }
      let sum = 0,
        changed = 0,
        lit = 0;
      const [a, b] = pixels;
      for (let i = 0; i < a.length; i += 4) {
        const diff =
          (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
        sum += diff;
        if (diff > 40) changed++;
        if (a[i] + a[i + 1] + a[i + 2] > 45) lit++;
      }
      return { mean: sum / 2304, changed: changed / 2304, lit: lit / 2304 };
    },
    [shot, reference].map((b) => b.toString("base64")),
  );
  await report({ arena, ...result });
  assert(result.lit > 0.1 && result.mean < 15 && result.changed < 0.12, "Dark or changed frame");
  assert.deepEqual(errors, []);
  if (values.record) pending.set(file, shot);
}

async function perf(arena) {
  const file = root + "/baseline/" + arena + ".json";
  const session = await page.context().newCDPSession(page);
  const heap = async () => {
    await session.send("HeapProfiler.collectGarbage");
    return (await session.send("Runtime.getHeapUsage")).usedSize / 1048576;
  };
  await page.waitForTimeout(4000);
  const start = await heap();
  const windows = [];
  for (let i = 0; i < 3; i++) {
    windows.push(
      await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error("Frame sampling stalled")), 30000);
            const gaps = [];
            let first, last;
            function tick(t) {
              first ??= t;
              if (last) gaps.push(t - last);
              last = t;
              if (t - first < 6000) return requestAnimationFrame(tick);
              clearTimeout(timer);
              gaps.sort((a, b) => a - b);
              resolve({ fps: (gaps.length * 1000) / (t - first), p95: gaps[Math.floor(gaps.length * 0.95)] });
            }
            requestAnimationFrame(tick);
          }),
      ),
    );
  }
  const median = (key) => windows.map((row) => row[key]).sort((a, b) => a - b)[1];
  const sample = { windows, fps: median("fps"), p95: median("p95"), heap: await heap() };
  sample.growth = sample.heap - start;
  await report({ arena, ...sample });
  assert.deepEqual(errors, []);
  assert(sample.fps > 0 && sample.growth < 64, "Excessive retained JS heap or missing frames");
  if (values.record) return pending.set(file, JSON.stringify(sample));
  const base = JSON.parse(await readFile(file, "utf8"));
  assert(base.windows?.length === 3, "Record a three-window baseline first");
  if (sample.fps < base.fps * 0.8 || sample.p95 > base.p95 * 1.3 + 3 || sample.heap > base.heap * 1.2 + 8) {
    regressions.push(arena);
    await report({ arena, baseline: base });
  }
}
