// Matched motion blur checks on Ultra WebGPU. Local evidence only.
// node scripts/motion-blur-review.mjs <new folder> [--arena=rooftop] [--seconds=20] [--size=1920x1080]
//   [--variants=off,30,50,75,100] [--taa=0]     matched videos, one simulated frame at a time
//   [--scale=60] [--upscaler=0]              render scale. Runs with the same seconds show the same drive
//   --timing=scale                           GPU cost of full scale, --scale stretched, and --scale upscaled
//   --timing                                 GPU cost, alternating off and on in one live round
// Every strength redraws the same finished scene frame, so the clips match exactly.
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { build, preview } from "vite";

const [dir, ...args] = process.argv.slice(2);
const option = (key, fallback) => args.find(a => a.startsWith(`--${key}=`))?.split("=")[1] ?? fallback;
if (!dir || dir.startsWith("--")) throw Error("Name a new output folder");
await mkdir(dir, { recursive: true });
const level = option("arena", "rooftop");
const taa = option("taa", "1");
const scale = option("scale", "100");
const upscaler = option("upscaler", "1");
const seconds = Number(option("seconds", "20"));
const [width, height] = option("size", "1920x1080").split("x").map(Number);
const timing = args.some(a => a.startsWith("--timing"));
const variants = option("variants", "off,75").split(",");
const outDir = option("build", dir + "/build");

if (!option("build")) await build({
  logLevel: "error", build: { outDir, emptyOutDir: true },
  plugins: [{
    name: "motion-blur-observer", enforce: "pre",
    transform(source, id) {
      const swap = (from, to) => {
        if (!source.includes(from)) throw Error("Review the observation point in " + id);
        return source.replace(from, to);
      };
      if (id.endsWith("/src/frameVisuals.js")) {
        const hook = "driveMotionBlur(deps.composer,";
        return 'import {getQualityTier as reviewTier} from "./utils/qualityMode.js";\n'
          + swap(hook, "window.reviewFrame?.({ composer: deps.composer, camera: deps.camera, carts: allCarts, round: roundState, slot: localSlotIndexThisFrame, tier: reviewTier(), now }); " + hook);
      }
      if (id.endsWith("/src/orchestration/roundLifecycle.js")) {
        return swap("function startCountdown(", "function startCountdown(...at) { window.reviewCountdown?.(); return startReviewedCountdown(...at); }\nfunction startReviewedCountdown(");
      }
      if (id.endsWith("/src/webgpu/webgpuBackend.js")) {
        return 'import { GPUTimer as ReviewTimer } from "three/webgpu";\nimport { sampleGpu } from "../../scripts/motion-blur-timer.mjs";\n'
          + swap("  const composer = {", "  window.reviewPasses = { sampleGpu, timer: new ReviewTimer(renderer), scenePass, temporal, upscaler: () => upscaler, upscalerInput: () => upscalerInput, aoPass, lightingNode, blur: () => blur };\n  const composer = {");
      }
    },
  }],
});

const server = await preview({ configFile: false, publicDir: false, logLevel: "error",
  build: { outDir }, preview: { host: "127.0.0.1", port: 0, open: false } });
const url = server.resolvedUrls.local[0];

// Runs in the page before the game. Holds the clock, frames and random numbers.
function stage({ timing, level, scale }) {
  Object.assign(localStorage, {
    cartRaveUsername: "BlurTest", cartRaveHowToSeen: "1", cartRaveBootSeen: "1", cartRaveDevUnlocks: "all",
    cartRaveLevel: level, cartRaveAiDifficulty: "hard", cartRaveQualityTier: "ultra", cartRaveTierMigration: "2",
    cartRaveMuted: "true", cartRaveRenderScale: scale,
  });
  let seed = 1;
  const seeded = () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  window.review = { frames: [], running: false, latest: null };
  window.reviewFrame = f => {
    window.review.latest = f;
    if (f.round.phase !== "running") return;
    if (!window.review.running) {
      window.review.running = true;
      seed = 77;
    }
    const cart = f.carts[f.slot], v = cart?.body?.linvel();
    window.review.now = f.now;
    window.review.row = { t: f.now, mode: f.camera.userData.cameraMode, tier: f.tier,
      speed: v ? Math.hypot(v.x, v.z) : 0, y: cart?.mesh?.position.y,
      boost: cart?.ramBoostActiveUntilMs > f.now, drift: cart?.driftMix ?? 0,
      respawning: Boolean(cart?.respawnAtMs), falling: Boolean(f.camera.userData.followState?.falling) };
  };
  // Steers from the live positions. Chase, boost into a rival, drift in circles, then leave the roof.
  const held = new Set();
  const press = (code, down) => {
    if (held.has(code) === down) return;
    if (down) held.add(code); else held.delete(code);
    dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code }));
  };
  window.reviewDrive = (seconds, part) => {
    const { carts, slot } = window.review.latest, me = carts[slot], at = me?.body?.translation(), q = me?.body?.rotation();
    if (!at || me.respawnAtMs) { for (const code of [...held]) press(code, false); return; }
    const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    const radius = Math.hypot(at.x, at.z);
    let goal = { x: 0, z: 0 };
    if (part === "leave") goal = { x: at.x * 9 + 1, z: at.z * 9 };
    else if (part !== "drift" && radius < 24) {
      let best = Infinity;
      carts.forEach((c, i) => {
        const p = c?.body?.translation();
        if (i === slot || !p || c.respawnAtMs || p.y < -1 || Math.hypot(p.x, p.z) > 26) return;
        const d = Math.hypot(p.x - at.x, p.z - at.z);
        if (d < best) { best = d; goal = p; }
      });
    }
    const want = Math.atan2(-(goal.x - at.x), -(goal.z - at.z));
    const turn = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
    const circle = part === "drift" && radius < 17;
    press("KeyW", true);
    press("KeyA", circle || turn > 0.12);
    press("KeyD", !circle && turn < -0.12);
    const v = me.body.linvel(), stuck = Math.hypot(v.x, v.z) < 3 && seconds > 2;
    press("Space", (stuck || (part === "drift" && held.has("KeyA"))) && seconds % 1.4 < 0.1);
    press("ShiftLeft", part === "boost" && radius < 20 && seconds % 3 < 1.6);
  };
  if (timing) return;
  Math.random = seeded;
  // 1/64 ms steps are exact in floating point, so elapsed times repeat.
  const STEP = 1067 / 64, realFrame = window.requestAnimationFrame.bind(window);
  const epoch = 1766000000000;
  let clock = 1000, queue = new Map(), ids = 0;
  performance.now = () => clock;
  Date.now = () => epoch + Math.floor(clock);
  window.requestAnimationFrame = fn => { queue.set(++ids, fn); return ids; };
  window.cancelAnimationFrame = id => { queue.delete(id); };
  // Loading takes a different time in each run. The countdown always starts from here.
  Object.defineProperty(performance, "timeOrigin", { get: () => epoch });
  const realTimeout = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
  const timers = new Map();
  let timerId = 1e9;
  window.reviewCountdown = () => {
    if (timerId > 1e9) return;
    clock = 60000;
    seed = 5;
    timerId += 1;
    window.setTimeout = (fn, wait = 0, ...rest) => {
      timers.set(++timerId, { at: clock + wait, fn: () => fn(...rest) });
      return timerId;
    };
    window.clearTimeout = id => { if (!timers.delete(id)) realClear(id); };
  };
  const step = () => {
    clock += STEP;
    for (const [id, { at, fn }] of [...timers].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])) {
      if (at <= clock && timers.delete(id)) fn();
    }
    const now = [...queue.values()];
    queue = new Map();
    for (const fn of now) fn(clock);
  };
  const pump = () => { if (!window.review.running) { step(); realFrame(pump); } };
  realFrame(pump);
  window.reviewStep = (seconds, part) => new Promise(resolve => realFrame(() => {
    window.reviewDrive(seconds, part);
    const { scenePass } = window.reviewPasses, draw = scenePass.updateBefore;
    let drawn = 0;
    scenePass.updateBefore = function (frame) { drawn += 1; return draw.call(this, frame); };
    step();
    scenePass.updateBefore = draw;
    if (drawn !== 1) console.error("Scene drawn " + drawn + " times");
    const { row } = window.review;
    // Screen flashes and other page overlays paint on the next real frame.
    realFrame(() => realFrame(() => resolve({ ...row, scale: window.reviewPasses.blur().state.scale })));
  }));
  // Redraws the last frame's effects with the scene, its shading and its history held still.
  window.reviewVariant = name => new Promise(resolve => realFrame(() => {
    const { scenePass, temporal, upscaler, upscalerInput, aoPass, lightingNode, blur } = window.reviewPasses;
    const smooth = [temporal, upscaler()].filter(Boolean), { composer } = window.review.latest;
    const held = [scenePass, aoPass, lightingNode, upscalerInput(), ...smooth].filter(Boolean);
    const jitter = smooth.map(node => node._jitterIndex);
    const draws = held.map(node => node.updateBefore);
    for (const node of held) node.updateBefore = () => {};
    const pass = blur(), before = pass.beforeRender;
    pass.beforeRender = () => {
      const strength = name === "off" ? 0 : Number(name) / 100;
      pass.uniforms.scale.value = pass.state.scale * strength;
      pass.uniforms.reach.value = pass.state.reach * strength;
    };
    // Three.js skips passes it already drew in this frame number.
    composer.renderer._nodes.nodeFrame.update();
    composer.render();
    composer.renderer._nodes.nodeFrame.update();
    pass.beforeRender = before;
    held.forEach((node, i) => { node.updateBefore = draws[i]; });
    smooth.forEach((node, i) => { node._jitterIndex = jitter[i]; });
    resolve();
  }));
}

const report = { level, taa, scale, upscaler, size: [width, height], runs: {} };
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist",
  "--enable-unsafe-webgpu", "--enable-dawn-features=allow_unsafe_apis", "--disable-features=CalculateNativeWinOcclusion"] });
try {
  {
    const name = timing ? "timing" : "drive";
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error" || /GPUValidation|Invalid/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript(stage, { timing, level, scale: timing ? "100" : scale });
    const query = new URLSearchParams({ room: "solo", diag: "1", analytics: "off", level, preset: "ultra", taa, upscaler,
      motionBlur: timing ? "75" : "100" });
    await page.goto(url + "?" + query);
    await page.waitForFunction(() => window.review.running, null, { timeout: 60000, polling: 250 }).catch(async e => {
      await page.screenshot({ path: `${dir}/stuck.png` });
      throw Error(e.message + JSON.stringify(errors.slice(0, 5)));
    });
    const facts = await page.evaluate(() => {
      const r = window.review.latest.composer.renderer;
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return { backend: r.backend.isWebGPUBackend ? "webgpu" : "webgl", tier: window.review.latest.tier,
        canvas: [r.domElement.width, r.domElement.height], gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL) };
    });
    if (facts.backend !== "webgpu" || facts.tier !== "ultra") throw Error("Wrong renderer " + JSON.stringify(facts));
    console.log(JSON.stringify(facts));
    if (timing) {
      report.runs.timing = { facts, ...(await (option("timing") === "scale" ? timeScales(page, Number(scale) / 100) : time(page))) };
    } else {
      const films = variants.map(variant => spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe",
        "-framerate", "60", "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-crf", "16", "-preset", "fast",
        "-pix_fmt", "yuv420p", `${dir}/${variant}.mp4`], { stdio: ["pipe", "inherit", "inherit"] }));
      const rows = [];
      const cdp = await context.newCDPSession(page);
      for (let i = 0; i < seconds * 60; i += 1) {
        const t = i / 60;
        const part = t < 2.5 ? "chase" : t < 8 ? "boost" : t < 12.5 ? "drift" : t < 15 ? "boost" : t < 18 ? "leave" : "chase";
        rows.push({ part, ...await page.evaluate(([t, part]) => window.reviewStep(t, part), [t, part]) });
        for (const [k, variant] of variants.entries()) {
          await page.evaluate(v => window.reviewVariant(v), variant);
          const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95 });
          if (!films[k].stdin.write(Buffer.from(data, "base64"))) await new Promise(ok => films[k].stdin.once("drain", ok));
        }
      }
      await Promise.all(films.map(film => new Promise(ok => { film.once("close", ok); film.stdin.end(); })));
      report.runs.drive = { facts, rows };
    }
    report.runs[name].errors = errors;
    if (errors.length) console.log("errors", [...new Set(errors)].slice(0, 5));
    await context.close();
  }
} finally {
  await writeFile(`${dir}/report.json`, JSON.stringify(report));
  await browser.close();
  await server.close();
}
if (timing) console.log(JSON.stringify(report.runs.timing, null, 1));
process.exit(0);

/** GPU time per frame at each scale, in alternating blocks of the same round. */
async function timeScales(page, scale) {
  return page.evaluate(async scale => {
    const { composer } = window.review.latest, { renderer } = composer, full = renderer.getPixelRatio();
    const { timer } = window.reviewPasses;
    const start = performance.now();
    const frame = async () => {
      timer.begin();
      await new Promise(requestAnimationFrame);
      const taken = timer.end(), s = (performance.now() - start) / 1000;
      window.reviewDrive(s, s % 12 < 6 ? "boost" : "drift");
      return (await taken).delta;
    };
    const setups = {
      full: [full, 1], upscaled: [full, scale], stretched: [full * scale, 1],
    };
    const kept = Object.fromEntries(Object.keys(setups).map(name => [name, []])), switchMs = {};
    for (let round = 0; round < 9; round += 1) for (const [name, [ratio, drawn]] of Object.entries(setups)) {
      const before = performance.now();
      renderer.setPixelRatio(ratio);
      composer.setSceneScale(drawn);
      await frame();
      if (round < 1) switchMs[name] = Math.round(performance.now() - before);
      for (let i = 0; i < 75; i += 1) {
        const ms = await frame(), { round: match, camera, carts, slot } = window.review.latest;
        if (round && i > 20 && match.phase === "running" && camera.userData.cameraMode === "follow" && !carts[slot].respawnAtMs) kept[name].push(ms);
      }
    }
    return { switchMs, gpuMs: Object.fromEntries(Object.entries(kept).map(([name, list]) => {
      const s = list.toSorted((a, b) => a - b), at = q => +s[Math.floor(s.length * q)]?.toFixed(3);
      return [name, { frames: s.length, median: at(0.5), p95: at(0.95) }];
    })) };
  }, scale);
}

/** Blur flips every 30 frames, so both settings see the same round. */
async function time(page) {
  return page.evaluate(async () => {
    const { composer } = window.review.latest;
    const { sampleGpu } = window.reviewPasses;
    if (!sampleGpu) throw Error("Rebuild the motion blur review with Three.js GPUTimer support");
    const blur = composer.motionBlur;
    const start = performance.now();
    const frame = async () => {
      const t = await new Promise(requestAnimationFrame);
      const s = (performance.now() - start) / 1000;
      window.reviewDrive(s, s % 12 < 6 ? "boost" : "drift");
      return t;
    };
    // Build both pipelines before timing. Report what the live switch cost.
    const switchWorstFrameMs = {};
    for (const on of [false, true]) {
      blur.enabled = on;
      let worst = 0, last = await frame();
      for (let i = 0; i < 60; i += 1) { const t = await frame(); worst = Math.max(worst, t - last); last = t; }
      switchWorstFrameMs[on ? "on" : "off"] = worst;
    }
    const stats = list => {
      if (!list.length) throw Error("No driving frames captured for this setting");
      const s = list.toSorted((a, b) => a - b), at = q => +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(3);
      const slow = s.slice(Math.floor(s.length * 0.99));
      return { frames: s.length, median: at(0.5), p95: at(0.95), p99: at(0.99), worst: +s.at(-1).toFixed(3),
        low1fps: +(1000 / (slow.reduce((a, b) => a + b, 0) / slow.length)).toFixed(1) };
    };
    // Drawn frames only count while the chase camera drives, so off never includes a respawn that on skips.
    const driving = () => {
      const { round, camera, carts, slot } = window.review.latest;
      return round.phase === "running" && camera.userData.cameraMode === "follow"
        && !camera.userData.followState.transition && !carts[slot].respawnAtMs;
    };
    async function compare(total, gpu = false) {
      let kept = { off: [], on: [] };
      let last = await frame();
      let i = 0;
      const keep = () => i % 30 > 4 && driving() && (!blur.enabled || blur.state.scale > 0);
      const finish = gpu && sampleGpu(composer, keep);
      try {
        for (; i < total; i += 1) {
          blur.enabled = Math.floor(i / 30) % 2 === 1;
          const t = await frame();
          if (!gpu && keep()) kept[blur.enabled ? "on" : "off"].push(t - last);
          last = t;
        }
      } finally {
        if (finish) kept = await finish();
      }
      return { off: stats(kept.off), on: stats(kept.on) };
    }
    const frameMs = await compare(2100);
    const gpuMs = await compare(1200, true);
    // Longest allowed blur on every moving pixel, more than a real drive reaches.
    const update = blur.state.update;
    blur.state.update = function (...args) { update.apply(this, args); this.scale *= 20; };
    try {
      const gpuMsLongest = await compare(600, true);
      return { gpuTimer: "GPUTimer", switchWorstFrameMs, frameMs, gpuMs, gpuMsLongest };
    } finally {
      blur.state.update = update;
    }
  });
}
