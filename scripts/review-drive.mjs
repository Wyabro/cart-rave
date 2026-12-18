import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const [dist = "dist", level = "classicRecord", preset = "high", length = "20"] = process.argv.slice(2);
const horizon = process.argv.includes("--horizon");
if (horizon && level !== "zanzibar") throw Error("--horizon requires zanzibar");
const label = process.argv.includes("--label");
if (label && level !== "classicRecord") throw Error("--label requires classicRecord");
const seconds = Number(length);
if (!Number.isInteger(seconds) || seconds < 6 || seconds > 140) throw Error("Use 6 to 140 seconds");
const root = resolve(dist);
const build = (await readFile(resolve(root, "index.html"), "utf8")).match(/assets\/(index-[\w-]+\.js)/)?.[1];
if (!build) throw Error("Expected a built client");
const ffmpeg = (...args) => execFileSync("ffmpeg", ["-loglevel", "error", ...args], { stdio: "inherit" });
execFileSync("ffmpeg", ["-version"]);
await mkdir(".diag-captures/drives", { recursive: true });
const dir = await mkdtemp(".diag-captures/drives/run-");
console.log(dir, build);
const report = { build, level, preset, seconds, errors: [], samples: [], visualReview: "pending" };
const server = await preview({ configFile: false, publicDir: false, build: { outDir: root },
  preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  const viewport = { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport, recordVideo: { dir, size: viewport } });
  const video = page.video();
  page.on("pageerror", e => report.errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") report.errors.push(m.text()); });
  page.on("response", r => { if (r.status() >= 400) report.errors.push(r.status() + " " + r.url()); });
  await page.addInitScript(seed => Object.assign(localStorage, seed), {
    cartRaveUsername: "DriveTest", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
    cartRaveLevel: level, cartRaveDevUnlocks: "all", cartRaveAiDifficulty: "hard",
    cartRaveQualityTier: preset, cartRaveTierMigration: "2", cartRaveMuted: "true",
  });
  const query = new URLSearchParams({ room: "solo", diag: "1", analytics: "off", level, preset });
  await page.goto(server.resolvedUrls.local[0] + "?" + query);
  await page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "running", null, {timeout: 60000});
  if (!await page.evaluate(id => [...document.scripts].some(s => s.src.endsWith("/" + id)), build))
    throw Error("Loaded a different bundle");
  if (label) await page.evaluate(() => {
    const frames = window.labelFrames = [];
    const start = performance.now();
    let prev;
    function sample(t) {
      if (prev !== undefined) {
        const dt = t - prev;
        frames.push(dt);
        if (dt > (window.labelWorst?.ms ?? 0)) {
          const { mode, bodyPos } = window.__ccDiag.snapshot("camera");
          window.labelWorst = { ms: dt, endMs: t - start, mode, bodyPos };
        }
      }
      prev = t;
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  const start = Date.now();
  await page.keyboard.down("KeyW");
  for (let i = 0; i < seconds; i++) {
    // Approach the record label head-on. The normal route turns at spawn.
    const key = label ? null : horizon ? (i === 0 ? null : "KeyA") : ["KeyD", null, "KeyA", null, "Space", null][i % 6];
    if (key) await page.keyboard.down(key);
    const steps = horizon || label ? 10 : 1;
    for (let step = 0; step < steps; step++) {
      await page.waitForTimeout(1000 / steps);

      report.samples.push(await page.evaluate(ms => {
        const d = window.__ccDiag;
        return { ms, tier: d.snapshot("runtime").qualityTier, round: d.snapshot("round"), camera: d.snapshot("camera"), match: d.snapshot("score").match };
      }, Date.now() - start));
    }
    if (key) await page.keyboard.up(key);
  }
  const duration = (Date.now() - start) / 1000;
  if (label) {
    const { frames, worst } = await page.evaluate(() => ({ frames: window.labelFrames, worst: window.labelWorst }));
    frames.sort((a, b) => a - b);
    const near = report.samples.filter(({ camera: { mode, bodyPos: p } }) =>
      mode === "follow" && p && p.y > 0 && Math.abs(Math.hypot(p.x, p.z) - 5.35) <= 1.65);
    report.label = { crossingsMs: near.map(s => s.ms), frames: frames.length,
      medianMs: frames[Math.floor(frames.length / 2)], p95Ms: frames[Math.floor(frames.length * 0.95)],
      worst };
    if (!near.length || frames.length < 2) report.errors.push("Missing label approach or frame data");
  }
  await page.close();
  ffmpeg("-sseof", String(-duration), "-i", await video.path(), "-pix_fmt", "yuv420p", "-c:v", "libx264", dir + "/drive.mp4");
  ffmpeg("-i", dir + "/drive.mp4", "-vf", "fps=" + (12/duration) + ",scale=384:-2,tile=3x4", "-frames:v", "1", dir + "/review.jpg");
  await readFile(dir + "/review.jpg");
  const follow = report.samples.filter(s => s.camera.mode === "follow" && s.camera.bodyPos);
  if (horizon) {
    // Sundial landmarks are hundreds of metres away. Use the chase heading
    // as a coverage check. Review actual visibility in the recording.
    const sun = Math.PI * 0.78;
    const facing = angle => follow.filter(({ camera: { bodyPos: p, position: c } }) =>
      p.y > 0 && Math.cos(Math.atan2(p.z - c.z, p.x - c.x) - angle) > Math.cos(0.35)).length;
    report.horizon = { ring: facing(sun - 2), city: facing(sun + 3.05) };
    if (Math.min(report.horizon.ring, report.horizon.city) < 3) report.errors.push("Insufficient horizon coverage");
  }
  const origin = follow[0]?.camera.bodyPos;
  if (!follow.some(({camera: {bodyPos: p}}) => Math.hypot(p.x-origin.x, p.z-origin.z) > 3))
    report.errors.push("No follow-camera displacement over 3 m");
  if (report.samples.some(({round:r, tier}) => tier !== preset || r.levelId !== level || r.mode !== "solo" || r.phase !== "running"))
    report.errors.push("Unexpected quality, arena, mode or phase");
  if (report.errors.length) throw Error(report.errors.slice(0, 4).join("\n"));
  report.checks = "passed";
} catch (e) {
  report.checks = "failed";
  report.failure = String(e);
  throw e;
} finally {
  await writeFile(dir + "/report.json", JSON.stringify(report, null, 2));
  await browser?.close();
  await server.close();
}
