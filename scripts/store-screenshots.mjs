import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { preview } from "vite";
import sharp from "sharp";

const routes = {
  classicRecord: "breakfast-of-champions",
  backrooms: "clean-up",
  zanzibar: "groceries",
  rooftop: "night-shift",
  slickrockDivide: "desert-loot",
};
const levels = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(routes);
for (const level of levels) if (!Object.hasOwn(routes, level)) throw Error(level);
const build = (await readFile("dist/index.html", "utf8")).match(/assets\/(index-[\w-]+\.js)/)?.[1];
if (!build) throw Error("Run npm run build first");
await mkdir(".diag-captures", { recursive: true });
const dir = await mkdtemp(".diag-captures/store-");
console.log(dir, build);
const server = await preview({ configFile: false, publicDir: false, build: { outDir: "dist" },
  preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  for (const level of levels) {
    const basketId = routes[level];
    const errors = [], frames = [], tiles = [];
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    // The loopback preview injects a developer console absent on public hosts.
    for (const url of ["https://unpkg.com/eruda", "https://cdn.jsdelivr.net/npm/eruda"]) {
      await page.route(url, route => route.fulfill({ contentType: "application/javascript", body: "" }));
    }
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    page.on("response", r => { if (r.status() >= 400) errors.push(r.status() + " " + r.url()); });
    await page.addInitScript(seed => Object.assign(localStorage, seed), {
      cartRaveUsername: "Dash", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
      cartRaveLevel: level, cartRaveDevUnlocks: "all", cartRaveAiDifficulty: "hard",
      cartRaveQualityTier: "high", cartRaveTierMigration: "2", cartRaveMuted: "true",
      cartRaveCustomization: JSON.stringify({ basketId }),
    });
    const query = new URLSearchParams({ room: "solo", diag: "1", analytics: "off", level, preset: "high" });
    await page.goto(server.resolvedUrls.local[0] + "?" + query);
    await page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "running", null, { timeout: 60000 });
    if (!await page.evaluate(id => [...document.scripts].some(s => s.src.endsWith("/" + id)), build))
      throw Error("Unexpected build");
    const start = Date.now();
    await page.keyboard.down("KeyW");
    for (let i = 0; i < 16; i++) {
      if (i === 6) await page.keyboard.down("KeyA");
      if (i === 8) await page.keyboard.up("KeyA");
      await page.waitForTimeout(280);
      const state = await page.evaluate(() => {
        const d = window.__ccDiag;
        return { tier: d.snapshot("runtime").qualityTier, round: d.snapshot("round"), camera: d.snapshot("camera") };
      });
      const ms = Date.now() - start;
      const file = level + "-" + i + ".png";
      const png = await page.screenshot({ path: dir + "/" + file });
      const { width, height } = await sharp(png).metadata();
      if (width !== 1920 || height !== 1080 || state.tier !== "high" || state.round.levelId !== level ||
          state.round.mode !== "solo" || state.round.phase !== "running") throw Error("Unexpected capture " + file);
      frames.push({ file, ms, sha256: createHash("sha256").update(png).digest("hex"), ...state });
      tiles.push({ input: await sharp(png).resize(288).png().toBuffer(), left: i % 4 * 288, top: Math.floor(i / 4) * 162 });
    }
    await page.close();
    await writeFile(dir + "/" + level + ".json", JSON.stringify({ build, basketId, errors, frames }, null, 2));
    await sharp({ create: { width: 1152, height: 648, channels: 3, background: "black" } })
      .composite(tiles).jpeg({ quality: 92 }).toFile(dir + "/" + level + ".jpg");
    console.log(level, errors);
    if (errors.length) process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
}
