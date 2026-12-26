// Run from a project containing three, @dimforge/rapier3d, vite, vite-plugin-wasm and playwright.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFile, writeFile, realpath } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

if (!process.argv[2]) throw Error("Usage: node accept.mjs <directory containing scene.json>");
const root = await realpath(process.argv[2]);
const manifest = JSON.parse(await readFile(resolve(root, "scene.json"), "utf8"));
const save = report => writeFile(resolve(root, "acceptance.json"), JSON.stringify(report, null, 2) + "\n");
await save({ passed: false, revision: manifest.revision, errors: ["Preflight or run incomplete"] });
const files = new Map();
for (const { file, asset } of manifest.instances) {
  if (!/^[\w.-]+\.glb$/i.test(file)) throw Error("Expected a local GLB filename");
  const info = manifest.assets[asset];
  if (info?.file !== file || !info.license || !info.source) throw Error("Missing source or license for " + file);
  if (files.has(file)) continue;
  const path = await realpath(resolve(root, file));
  if (dirname(path) !== root) throw Error("Model outside scene directory");
  const bytes = await readFile(path);
  if (createHash("sha256").update(bytes).digest("hex") !== info.sha256) throw Error("GLB checksum mismatch for " + file);
  files.set(file, bytes);
}

// Resolve npm dependencies in the project even when the skill lives elsewhere.
const require = createRequire(resolve("package.json"));
const { chromium } = require("playwright");
const { build } = await import(pathToFileURL(require.resolve("vite")));
const wasm = require("vite-plugin-wasm");
function compile(main) {
  const entry = resolve(main).replaceAll("\\", "/");
  const modules = new Map([main, "bay.mjs", "place.mjs"].map(file =>
    [resolve(file).replaceAll("\\", "/"), new URL(file, import.meta.url)]));
  return build({
    configFile: false, publicDir: false, logLevel: "error",
    plugins: [wasm(), {
      name: "simready-in-memory",
      resolveId(id) {
        const path = resolve(id).replaceAll("\\", "/");
        if (modules.has(path)) return path;
      },
      load(id) {
        if (modules.has(id)) return readFile(modules.get(id), "utf8");
      },
    }],
    build: {
      target: "esnext", write: false, minify: main === "viewer.mjs",
      rollupOptions: { input: entry, preserveEntrySignatures: "strict" },
    },
  });
}
const bundle = await compile("verify.mjs");

// Intercept everything in the browser. No HTTP server or project directory is exposed.
const origin = "http://simready.test";
const errors = [], loads = {};
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
let result;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path === "/") return route.fulfill({ contentType: "text/html", body:
      '<!doctype html><link rel="icon" href="data:,"><body style="margin:0">' });
    const file = path.slice(1);
    if (files.has(file)) {
      loads[file] = (loads[file] ?? 0) + 1;
      return route.fulfill({ body: files.get(file), contentType: "model/gltf-binary" });
    }
    const part = bundle.output.find(p => "/" + p.fileName === path);
    if (!part) {
      errors.push("Unexpected resource " + path);
      return route.abort();
    }
    return part.type === "chunk"
      ? route.fulfill({ contentType: "text/javascript", body: part.code })
      : route.fulfill({ contentType: "application/wasm", body: Buffer.from(part.source) });
  });
  await page.goto(origin);
  const path = "/" + bundle.output.find(p => p.isEntry).fileName;
  result = await page.evaluate(async ({ path, manifest }) => {
    const { verify } = await import(path);
    return verify(manifest);
  }, { path, manifest });
  await page.screenshot({ path: resolve(root, "preview.png") });
  if ([...files.keys()].some(key => loads[key] !== 1)) errors.push("Expected one load per distinct GLB");
  if (process.argv.includes("--html")) {
    const visual = await compile("viewer.mjs");
    if (visual.output.length !== 1) throw Error("Viewer needs a self-contained bundle");
    const glb = await readFile(resolve(root, "scene.glb"));
    if (createHash("sha256").update(glb).digest("hex") !== manifest.assembledSha256)
      throw Error("Rebuild the assembled scene with --blend before requesting --html");
    const license = await readFile(resolve(dirname(require.resolve("three")), "../LICENSE"), "utf8");
    const template = await readFile(new URL("../assets/viewer.html", import.meta.url), "utf8");
    const html = template.replace("THREE_LICENSE", () => license)
      .replace("SCENE_DATA", () => glb.toString("base64"))
      .replace("VIEWER_CODE", () => visual.output[0].code.replace(/<\/script/gi, "<\\/script"));
    const target = resolve(root, "preview.html");
    await writeFile(target, html);
    await page.unrouteAll();
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(target).href);
    await page.waitForSelector("body[data-ready]", { timeout: 15000 });
    await page.locator("#source").click();
    const credits = await page.locator("dialog p").textContent();
    if (Object.values(manifest.assets).some(a => !credits.includes(a.source) || !credits.includes(a.license)))
      throw Error("Viewer attribution missing");
    await page.locator("dialog button").click();
    await page.locator("#boxes").click();
    const count = Number(await page.locator("body").getAttribute("data-ready"));
    if (count !== result.models.filter(m => m.collider).length) throw Error("Viewer collider count differs");
    await page.screenshot({ path: resolve(root, "colliders.png") });
    result.viewer = { boxes: count, bytes: glb.length };
  }
} catch (e) {
  errors.push(e.message);
} finally {
  await browser.close();
}
const report = { passed: !!result && errors.length === 0, revision: manifest.revision, errors, loads, ...result };
await save(report);
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
