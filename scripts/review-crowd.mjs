// CR-SHARED-01. Use --keep-build to retain the review client alongside the images.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { preview } from "vite";
import { withReviewBuild } from "./review-build.mjs";
import { chromium } from "playwright";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const revision = git("rev-parse", "HEAD").trim();
const source = git("show", "4545f908^:src/effects/crowd.js");
const builders = ["Person", "RaverBody"].map(kind => {
  const start = source.indexOf("function buildCrowd" + kind + "Geometry()");
  const end = source.indexOf("\n}", start);
  if (start < 0 || end < 0) throw Error("Missing original figure");
  // The head is non-indexed. Give the boxes the same layout before merging.
  return source.slice(start, end + 2).replace("parts.push(geo);",
    "parts.push(geo.index ? geo.toNonIndexed() : geo); if (geo.index) geo.dispose();");
});

await mkdir(".diag-captures", { recursive: true });
const dir = await mkdtemp(".diag-captures/crowd-");
console.log(dir);
const plugins = [{
  name: "crowd-review-only",
  transform(code, id) {
    if (!id.endsWith("/src/effects/crowd.js")) return;
    return code + "\n" + builders.join("\n") + `
      window.reviewCrowd = () => ({
        bodies: crowdLayers.slice(1, 3).map(layer => layer.mesh),
        figures: [buildCrowdPersonGeometry(), buildCrowdRaverBodyGeometry()],
      });`;
  },
  enforce: "pre",
}, {
  name: "crowd-camera-only",
  transform(code, id) {
    if (!id.endsWith("/src/frameVisuals.js")) return;
    return code.replace("tickBlackFrameMonitor();",
      "tickBlackFrameMonitor(); window.captureCrowd?.(deps, isComposerBypassActive());");
  },
  enforce: "pre",
}];

// Draw A, B and the original again within one frame. No simulation tick between draws.
function capture() {
  const { bodies, figures } = window.reviewCrowd();
  const boxes = bodies.map(m => m.geometry);
  const counts = bodies.map(m => m.count);
  const triangles = g => (g.index ?? g.attributes.position).count / 3;
  if (counts.length !== 2 || counts.some(n => !n) ||
      boxes.some(g => triangles(g) !== 12) || figures.some(g => triangles(g) !== 92))
    throw Error("Missing crowd layer or geometry fallback");
  return new Promise((resolve, reject) => {
    window.captureCrowd = (deps, bypass) => {
      delete window.captureCrowd;
      const renderer = deps.composer.renderer;
      const draw = geometries => {
        bodies.forEach((mesh, i) => { mesh.geometry = geometries[i]; });
        renderer.info.reset();
        if (bypass) renderer.render(deps.scene, deps.camera);
        else deps.composer.render(0);
        const { triangles, calls } = renderer.info.render;
        return { triangles, calls, image: renderer.domElement.toDataURL() };
      };
      try {
        const current = draw(boxes);
        const candidate = draw(figures);
        const control = draw(boxes);
        const d = window.__ccDiag;
        resolve({ counts, current, candidate, controlEqual: current.image === control.image,
          camera: d.snapshot("camera"), tier: d.snapshot("runtime").qualityTier,
          round: d.snapshot("round") });
      } catch (error) {
        reject(error);
      } finally {
        bodies.forEach((mesh, i) => { mesh.geometry = boxes[i]; });
        figures.forEach(g => g.dispose());
      }
    };
  });
}

const samples = [], errors = [];
async function captureTiers(browser, server) {
  for (const tier of ["high", "low"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.addInitScript(t => Object.assign(localStorage, {
      cartRaveUsername: "CrowdReview", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
      cartRaveLevel: "classicRecord", cartRaveAiDifficulty: "hard", cartRaveQualityTier: t,
      cartRaveTierMigration: "2", cartRaveMuted: "true",
    }), tier);
    await page.goto(server.resolvedUrls.local[0] +
      "?room=solo&level=classicRecord&diag=1&analytics=off&renderer=webgl&preset=" + tier);
    await page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "running",
      null, { timeout: 60000 });
    const origin = await page.evaluate(() => window.__ccDiag.snapshot("camera").bodyPos);
    await page.keyboard.down("KeyW");
    await page.keyboard.down("KeyD");
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(i ? 410 : 520);
      await page.waitForFunction(() => window.__ccDiag.snapshot("camera").mode === "follow");
      const sample = await page.evaluate(capture);
      for (const key of ["current", "candidate"]) {
        const name = tier + "-" + i + "-" + key + ".png";
        await writeFile(dir + "/" + name, Buffer.from(sample[key].image.split(",")[1], "base64"));
        sample[key].image = name;
      }
      const { current, candidate, counts, camera, round } = sample;
      console.log(tier, i, counts, current, candidate, sample.controlEqual);
      if (!sample.controlEqual || !camera.bodyPos || camera.bodyPos.y < 0 || sample.tier !== tier || round.phase !== "running" || round.levelId !== "classicRecord" ||
          camera.mode !== "follow" || candidate.calls !== current.calls ||
          candidate.triangles - current.triangles !== (counts[0] + counts[1]) * 80)
        errors.push("Unstable control, unexpected camera, tier or geometry cost at " + tier + i);
      samples.push(sample);
    }
    if (!samples.some(s => s.tier === tier && Math.hypot(s.camera.bodyPos.x - origin.x,
      s.camera.bodyPos.z - origin.z) > 3)) errors.push("No driving displacement on " + tier);
    await page.close();
  }
}
await withReviewBuild(dir, async outDir => {
  const server = await preview({ configFile: false, publicDir: false, build: { outDir },
    preview: { host: "127.0.0.1", port: 0, open: false } });
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
    await captureTiers(browser, server);
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
    await writeFile(dir + "/report.json", JSON.stringify({ revision, samples, errors }, null, 2));
  }
}, { plugins, keep: process.argv.includes("--keep-build") });
if (errors.length) throw Error(errors.join("\n"));

// A full-size A/B toggle keeps each comparison at the same scale.
const rows = samples.map(({ tier, counts, current, candidate }, i) => {
  const delta = candidate.triangles - current.triangles;
  return `<section><h2>${tier} · View ${i % 2 + 1}</h2>
    <p>${counts[0] + counts[1]} figures · +${delta.toLocaleString("en-US")} triangles
    (+${(100 * delta / current.triangles).toFixed(1)}% of this frame) · ${current.calls} draws in both</p>
    <img src="${current.image}" data-current="${current.image}" data-figures="${candidate.image}"
      alt="Cart Rave from the driving camera"></section>`;
});
await writeFile(dir + "/index.html", `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cart Rave · Crowd comparison</title>
<style>
body{margin:auto;max-width:1280px;background:#0c0d18;color:#f9f9ff;font:16px system-ui;padding:18px}
header{position:sticky;top:0;background:#0c0d18;padding:12px 0;border-bottom:1px solid #494858}
button{font:inherit;padding:10px;background:#292841;color:white;border:0;cursor:pointer}
button[aria-pressed=true]{background:#64f5dd;color:#09131f}img{width:100%}p{color:#c3c3d4}
h2{text-transform:capitalize}section{margin:32px 0}
</style><h1>Cart Rave · Crowd comparison</h1>
<p>Switch all views between the live boxes and original figures. Each pair uses one simulation step and camera pose. Triangle counts measure geometry, not frame rate.</p>
<header><button data-view="current" aria-pressed="true">Current boxes</button>
<button data-view="figures" aria-pressed="false">Original figures</button></header>
${rows.join("")}
<script>
for(const button of document.querySelectorAll("button")) button.onclick=()=>{
  for(const b of document.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b===button));
  for(const img of document.images) img.src=img.dataset[button.dataset.view];
};
</script></html>`);
