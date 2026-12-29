import { chromium } from "playwright";
import { preview } from "vite";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { localCapture } from "./shared.mjs";
import { campaign, match, friends, performanceRun, visual } from "./workloads.mjs";

const [root, dir, job] = process.argv.slice(2);
const spec = JSON.parse(job);
const send = (data) => (process.send ? process.send(data) : console.log(data));
const log = (message) => send({ message });
const emit = (row) => send({ row });
const file = (name) => resolve(dir, name);
const errors = [],
  pages = [];
let browser, server;
const check = () => {
  if (errors.length) throw Error(errors.slice(0, 3).join(" | "));
};
let captureId = 0;
async function open(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: false });
  const page = await ctx.newPage();
  pages.push(page);
  await page.route("**/api/playing*", (r) => r.fulfill({ json: { n: 0 } }));
  await page.route(server.resolvedUrls.local[0] + "api/captures", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const id = ++captureId;
    try {
      const capture = localCapture(route.request().postDataJSON(), id);
      await writeFile(file(capture.name), capture.json);
      log(name + " saved " + capture.name);
      if (capture.kind === "error" || capture.kind === "assert") errors.push(capture.name);
      await route.fulfill({ json: { ok: true, id } });
    } catch (e) {
      errors.push("Capture failed: " + e.message);
      await route.abort().catch(() => {});
    }
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on("crash", () => errors.push("Renderer crash"));
  page.on("pageerror", (e) => errors.push(e.name + " " + e.message + " " + (e.stack ?? "").slice(0, 250)));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().startsWith(server.resolvedUrls.local[0]))
      errors.push(r.status() + " " + r.url());
  });
  await page.addInitScript(
    ({ name, spec }) => {
      Object.assign(localStorage, {
        cartRaveUsername: name,
        cartRaveMuted: "true",
        cartRaveHowToSeen: "1",
        cartRaveBootSeen: "1",
        cartRaveQualityTier: spec.kind === "friends" ? "low" : "high",
        cartRaveTierMigration: "2",
        ...(spec.arena
          ? { cartRaveLevel: spec.arena, cartRaveDevUnlocks: "all", cartRaveAiDifficulty: spec.difficulty }
          : {}),
      });
      document.addEventListener(
        "webglcontextlost",
        () => {
          window.nightLost = true;
        },
        true,
      );
    },
    { name, spec },
  );
  return page;
}
let result;
try {
  server = await preview({
    configFile: false,
    build: { outDir: resolve(root, "build") },
    preview: { host: "127.0.0.1", port: 0, open: false },
  });
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--mute-audio",
      "--enable-gpu",
      "--use-gl=angle",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
    ],
  });
  const page = await open("Driver");
  const url = server.resolvedUrls.local[0] + "?nettest=1&diag=1&analytics=off";
  if (spec.kind !== "friends") {
    await page.goto(
      url +
        (spec.arena
          ? "&room=solo&preset=high&level=" + spec.arena + "&rules=" + spec.rules
          : "&devUnlocks=off"),
      { waitUntil: "domcontentloaded", timeout: 75000 },
    );
  }
  const run = { campaign, balance: match, stress: match, performance: performanceRun, friends, visual }[
    spec.kind
  ];
  result = await run({ spec, page, url, open, check, emit, file, log });
  for (const p of pages)
    if (await p.evaluate(() => window.nightLost || window.__ccDiag?.events().some((e) => e.ch === "error")))
      errors.push("Context loss or game error");
  check();
  result.browser = browser.version();
} catch (e) {
  result = { failure: e.message, errors: errors.slice(0, 5) };
  console.error(e.stack);
  await Promise.all(
    pages.map(async (p, i) => {
      await p.screenshot({ path: file("failure" + i + ".jpg"), timeout: 3500 }).catch(() => {});
      await p
        .evaluate(() => window.__ccDiag?.events().slice(-45))
        .then((data) => writeFile(file("tail" + i + ".json"), JSON.stringify(data ?? [])))
        .catch(() => {});
    }),
  );
} finally {
  await browser?.close().catch(() => {});
  server?.httpServer.close();
}
send({ result });
process.exitCode = result.failure ? 1 : 0;
