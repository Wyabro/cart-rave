// node scripts/bake-light-probes.mjs [--arena=rooftop] [--url=http://127.0.0.1:5173]
// Bakes bounced light for moving objects. Loads each arena at High, hides the
// carts and effects, then photographs the arena from every probe. Rerun after
// changing an arena's lights, walls or large props. Needs `npm run dev`.
// --browser=<path> picks a Chromium other than Playwright's own.
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { DataUtils } from "three";
import { PROBE_COUNT, PROBE_VALUES, PROBE_VOLUMES } from "../src/graphics/probeField.js";

const option = key => process.argv.find(arg => arg.startsWith(`--${key}=`))?.split("=")[1];
const base = option("url") ?? "http://127.0.0.1:5173";
const arenas = option("arena")?.split(",") ?? Object.keys(PROBE_VOLUMES);
for (const arena of arenas) if (!PROBE_VOLUMES[arena]) throw Error(`Unknown arena ${arena}`);

// Runs in the page. Returns first-order incoming light for each probe.
async function bake({ volume, count, size }) {
  window.requestAnimationFrame = () => 0;
  await new Promise(resolve => setTimeout(resolve, 300));
  const { renderer, scene } = window.__cartRavePerf;
  const { WebGLRenderTarget } = Object.fromEntries([[ "WebGLRenderTarget", window.__cartRavePerf.composer.renderTarget1.constructor ]]);
  const Camera = window.__cartRavePerf.camera.constructor;
  const target = new WebGLRenderTarget(size, size, { type: 1016 });
  const camera = new Camera(90, 1, 0.1, 900);
  const carts = scene.children.filter(o => {
    let cart = false;
    o.traverse(n => { if (n.userData.isCartFrame || n.userData.raveGltfPartRole || n.name === "CartFrame") cart = true; });
    return cart || o.isPoints || o.isSprite;
  });
  for (const o of carts) o.visible = false;
  // Mirrors draw the arena again for every view. Their last image is enough.
  scene.traverse(o => { if (o.isReflector || o.getRenderTarget) o.onBeforeRender = () => {}; });
  renderer.shadowMap.autoUpdate = false;
  const faces = [
    [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]],
    [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]],
  ];
  const pixels = new Uint16Array(size * size * 4);
  const half = h => {
    const e = (h >> 10) & 31, m = h & 1023, s = h >> 15 ? -1 : 1;
    return e === 31 ? 0 : s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24);
  };
  const result = [];
  const step = volume.max.map((v, i) => (v - volume.min[i]) / count[i]);
  const V = camera.position.constructor;
  const right = new V(), up = new V(), front = new V(), ray = new V();
  for (let z = 0; z < count[2]; z++) for (let y = 0; y < count[1]; y++) for (let x = 0; x < count[0]; x++) {
    const flat = [0, 0, 0], side = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    let solid = 0;
    for (const [dir, over] of faces) {
      camera.position.set(volume.min[0] + (x + .5) * step[0], volume.min[1] + (y + .5) * step[1], volume.min[2] + (z + .5) * step[2]);
      camera.up.set(...over);
      front.set(...dir);
      ray.copy(camera.position).add(front);
      camera.lookAt(ray);
      camera.updateMatrixWorld(true);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const u = (i + .5) / size * 2 - 1, v = (j + .5) / size * 2 - 1;
        const l2 = 1 + u * u + v * v;
        const angle = 4 / (size * size) / (l2 * Math.sqrt(l2));
        ray.copy(front).addScaledVector(right, u).addScaledVector(up, v).normalize();
        for (let c = 0; c < 3; c++) {
          // Cap tiny lamps. They light the scene directly already.
          const light = Math.min(Math.max(half(pixels[(j * size + i) * 4 + c]), 0), 6) * angle;
          flat[c] += light;
          side[c][0] += light * ray.x;
          side[c][1] += light * ray.y;
          side[c][2] += light * ray.z;
        }
        solid += angle;
      }
    }
    // Cosine lobe: a quarter of the total from all sides, half along each axis.
    const fix = 4 * Math.PI / solid;
    for (let c = 0; c < 3; c++) result.push(side[c][0] * fix / 2, side[c][1] * fix / 2, side[c][2] * fix / 2, flat[c] * fix / 4);
  }
  renderer.setRenderTarget(null);
  return result;
}

async function run(arena) {
  const browser = await chromium.launch({ executablePath: option("browser"), args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-gl=angle"] });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.setDefaultTimeout(240000);
    await page.addInitScript(level => {
      Object.assign(localStorage, {
        cartRaveUsername: "ProbeBake", cartRaveHowToSeen: "1", cartRaveBootSeen: "1", cartRaveDevUnlocks: "all",
        cartRaveLevel: level, cartRaveQualityTier: "high", cartRaveTierMigration: "2", cartRaveMuted: "true",
      });
      // The software renderer would otherwise force Low.
      for (const Context of [WebGL2RenderingContext, WebGLRenderingContext]) {
        const read = Context.prototype.getParameter;
        Context.prototype.getParameter = function (key) { return key === 37446 ? "probe bake" : read.call(this, key); };
      }
    }, arena);
    const url = new URL(base);
    url.search = new URLSearchParams({ level: arena, preset: "high", renderer: "webgl", diag: "1", analytics: "off", room: "solo", t: "4000", lighting: "0" });
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__cartRavePerf?.scene && window.__ccDiag?.captureBundle({ scenario: "bake" }).phase === "running",
      undefined, { polling: 1000 });
    const values = await page.evaluate(bake, { volume: PROBE_VOLUMES[arena], count: PROBE_COUNT.toArray(), size: 16 });
    if (values.length !== PROBE_COUNT.x * PROBE_COUNT.y * PROBE_COUNT.z * PROBE_VALUES || !values.every(Number.isFinite)) {
      throw Error(`Bad bake for ${arena}`);
    }
    const dir = new URL("../src/graphics/probes/", import.meta.url);
    await mkdir(dir, { recursive: true });
    await writeFile(new URL(`${arena}.bin`, dir), Buffer.from(Uint16Array.from(values, DataUtils.toHalfFloat).buffer));
    console.log(arena, "peak", Math.max(...values).toFixed(2));
  } finally {
    await browser.close();
  }
}

for (const arena of arenas) await run(arena);
