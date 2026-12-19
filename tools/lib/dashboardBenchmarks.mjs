import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { bundleId, evidenceLink } from "./steamTracking.mjs";

const decimal = n => Math.round(n * 10) / 10;
const dims = (w, h) => w && h ? w + "×" + h : null;
const renderer = value => ({ webgl: "WebGL", webgl2: "WebGL", webgpu: "WebGPU" })[value] ?? "Unknown";
const gpuName = s => s?.match(/(?:RTX|GTX|RX) [\w ]+/i)?.[0]?.trim() || s || "Unknown";
const json = file => JSON.parse(readFileSync(file, "utf8"));

// Entries are elapsed frame timestamps. Browser recordings with pairs use the first clock.
export function frameStats(frames, deltas = false) {
  const times = frames.map(t => Array.isArray(t) ? t[0] : t);
  const gaps = deltas ? times : times.slice(1).map((t, i) => t - times[i]);
  if (!gaps.length || gaps.some(t => !Number.isFinite(t) || t < 0)) throw Error("Invalid frame series");
  const total = gaps.reduce((a,b) => a + b, 0);
  if (!total) throw Error("No measured duration");
  gaps.sort((a,b) => a - b);
  const tail = gaps.slice(-Math.ceil(gaps.length / 100));
  return { fps: decimal(1000 * gaps.length / total), seconds: decimal(total / 1000),
    low: decimal(1000 * tail.length / tail.reduce((a,b) => a+b, 0)),
    p95: decimal(gaps[Math.ceil(gaps.length * .95) - 1]), peak: decimal(gaps.at(-1)),
    stalls: gaps.filter(t => t > 100).length };
}

export function gapRun(r, round) {
  const [, players, tier, w, h] = r.samples[0];
  if (!r.samples.every(s => s[1] === players && s[2] === tier && s[3] === w && s[4] === h))
    throw Error("Changed tier, resolution or cart count");
  const stats = frameStats(r.frames);
  return { ...stats, arena: r.level, tier, renderer: renderer(r.backend), players,
    resolution: dims(w,h), mode: "Classic", gpu: gpuName(r.gpu), errors: r.errors?.length,
    scope: !r.end || stats.seconds < 149 ? "Opening / partial" : round === "2" ? "Rematch" : "Full round" };
}

function arenaRuns(report) {
  return report.runs.map(r => {
    const s = r.frameSummary, loop = r.loopRound, runtime = r.runtime;
    if (!s || !runtime || loop?.straddledDemotion || report.frozenBuildUnchanged === false) throw Error("Unstable baseline");
    return { arena: r.arena, tier: runtime.qualityTier, renderer: renderer(runtime.backend ?? r.backend),
      build: bundleId(report.build.index), gpu: gpuName(runtime.gpuRenderer), mode: "Classic",
      players: Number.isInteger(r.botCount) ? r.botCount + 1 : null, resolution: dims(r.canvas.width, r.canvas.height),
      scope: "Arena baseline", seconds: decimal(r.durationMs / 1000), fps: s.avgFps, low: s.onePercentLowFps,
      p95: s.p95Ms, peak: s.maxHitchMs, draws: loop?.callsMean, triangles: loop?.trianglesMean,
      errors: Object.values(r.errors ?? {}).reduce((n, list) => n + (list?.length ?? 0), 0) };
  });
}

// These two producers emit simple, fixed numeric CSV rows, with no quoted fields.
// Read the named columns so a format change cannot silently shift a metric.
function csvRows(file, required) {
  const [head, ...lines] = readFileSync(file, "utf8").trim().split(/\r?\n/);
  const names = head.split(",");
  if (!required.every(key => names.includes(key))) throw Error("Unexpected CSV header");
  return lines.map(line => {
    const fields = line.split(",");
    return Object.fromEntries(names.map((k,i) => [k, fields[i]]));
  });
}

function graphicsRuns(file) {
  return csvRows(file, ["sample","backend","max_ms","p95_ms","mean_ms"]).map(r => {
    const match = /^(edge|repeat)?(old|final)Build(\w+?)(high|ultra)$/.exec(r.sample);
    if (!match) throw Error("Unknown comparison sample");
    const [,view,build,arena,tier] = match;
    return { arena, tier, renderer: renderer(r.backend), gpu: "RTX 4090", players: 4, mode: "Classic",
      build: "GFX-REG " + build + (view ? " " + view : ""), resolution: "1920×1080",
      scope: "Branch · shared GPU", seconds: 8, fps: decimal(1000/Number(r.mean_ms)), p95: +r.p95_ms, peak: +r.max_ms,
      draws: +r.mean_draws, triangles: +r.mean_triangles, load: +r.play_to_running_s, warm: +r.warmup_s };
  });
}

function driveRuns(file) {
  const rows = [];
  for (const r of csvRows(file, ["arena","verified","tier","renderer","build","p95_ms","max_ms"])) {
    if (r.verified !== "true" || r.arena === "testArena") continue;
    if (!["high","ultra"].includes(r.tier)) continue;
    const key = [r.arena,r.tier,r.renderer,r.build].join("_");
    if (!/^[\w-]+$/.test(key)) throw Error("Unexpected drive name");
    const sample = { arena: r.arena === "checkout" ? "lastCheckout" : r.arena,
      tier: r.tier, renderer: renderer(r.renderer), build: r.build, mode: "Blue Light",
      resolution: r.width === "1280" ? "1280×720" : null, scope: "Short drive", seconds: 4.2,
      fps: +r.fps, p95: +r.p95_ms, peak: +r.max_ms, errors: +r.errors };
    const raw = resolve(dirname(file), key + ".json");
    try {
      const d = json(raw);
      if (d.ok && d.name === key) Object.assign(sample, frameStats(d.frames, true));
    } catch { /* The CSV summary can outlive its raw frame series. */ }
    rows.push(sample);
  }
  return rows;
}

function repeatDrive(file) {
  const r = json(file);
  if (!r.ok || !r.start || !r.end) return [];
  const { level, checkout, backend, tier, width } = r.end;
  if (level === "testArena" && !checkout) return [];
  return [{ ...frameStats(r.frames, true), arena: checkout ? "lastCheckout" : level, tier,
    renderer: renderer(backend), mode: "Blue Light", build: r.name.split("_").at(-1),
    resolution: width === 1280 ? "1280×720" : null, scope:"Repeat drive", errors:r.errors?.length }];
}

function koRuns(report) {
  return report.filter(r => r.frames && r.counts?.length === 1 && r.sizes?.length === 1).map(r => {
    const [w,h,tier] = r.sizes[0].split(",");
    return { arena: r.level, tier, renderer: renderer(r.backend), players: r.counts[0],
      mode: "Classic", scope: "KO match", resolution: dims(w,h), build: r.name.replace(/^(high|ultra)-/,""),
      seconds: r.duration, fps:r.fps, p95:r.p95, peak:r.slow?.[0]?.[1], errors:r.errors,
      warm: decimal(r.shader/1000), load: decimal(r.toStart/1000) };
  });
}

function checkout(r) {
  if (r.scope !== "match" || r.level !== "testArena" || !Number.isFinite(r.zone) || !r.fx) return [];
  const [w,h,tier] = r.sizes[0];
  if (r.sizes.some(s => String(s) !== String(r.sizes[0]))) throw Error("Changed render size");
  return [{ ...frameStats(r.frames), arena: "lastCheckout", tier, renderer: renderer(r.backend),
    scope: "Preview round", build: "GFX-19", resolution: dims(w,h), players:r.counts[0],
    mode:r.zone ? "Blue Light" : "Classic", gpu:gpuName(r.gpu), errors:r.errors?.length }];
}

function list(path) {
  try { return readdirSync(path); } catch { return []; }
}

// Deliberately bounded. Captures can include entire linked worktrees and multi-GB traces.
export function reportFiles(cwd) {
  const cap = resolve(cwd, ".diag-captures");
  const files = [];
  const add = (folder, re, type) => {
    for (const name of list(resolve(cap,folder))) {
      if (re.test(name)) files.push({ path: folder + "/" + name, type });
    }
  };
  add("../shots/arena-perf-01", /\.json$/, "arena");
  add("drive-results", /^summary\.csv$/, "drive");
  add("arena-fixes/.diag-captures/report", /^metrics\.csv$/, "graphics");
  add("drive-results/repeat", /_(high|ultra)_\w+_(merged|base)\.json$/, "repeat");
  add("ko13", /^metrics\.json$/, "ko");
  add("gfx13", /^stats\.json$/, "reuse");
  add("checkout-game", /^(high|ultra)-after-[12]\.json$/, "checkout");
  add("fix19", /^(classicRecord-high-(old|new)|(backrooms|rooftop)-ultra-(base|reuse))\.json$/, "timer");
  for (const prefix of ["", "mid61/.diag-captures/"]) {
    for (const dir of list(resolve(cap,prefix))) {
      if (/^frame-gaps-[\w-]+$/.test(dir) || (!prefix && dir === "room20"))
        add(prefix + dir, /^\w+-(high|ultra)-[12]\.json$/, "gap");
    }
  }
  return files;
}

function getSeries(type, file) {
  switch (type) {
    case "arena": return arenaRuns(json(file));
    case "graphics": return graphicsRuns(file);
    case "drive": return driveRuns(file);
    case "repeat": return repeatDrive(file);
    case "ko": return koRuns(json(file));
    case "checkout": return checkout(json(file));
    case "reuse": return json(file).rows.filter(r => r.fps != null).map(r => {
      const [variant, run] = r.path.split("/");
      const tier = run.split("-")[0];
      return { arena: "classicRecord", tier, renderer: tier === "high" ? "WebGL" : "WebGPU",
        scope: "GFX-13 match", resolution:"1280×720", players:4, seconds:150, gpu:"RTX 4090",
        mode:"Classic", build:variant, sample:run, fps:r.fps, p95:r.p95, low:r.low1,
        peak:r.max, stalls:r.gt100, draws:r.draws, load:decimal(r.drive / 1000) };
    });
    case "timer":
    case "gap": {
      const [,arena,tier,round] = /(\w+)-(high|ultra)-(\w+)\.json$/.exec(file);
      const data = json(file);
      const run = gapRun(data.r ?? data, round);
      if (run.arena !== arena || run.tier !== tier || run.renderer !== (tier === "ultra" ? "WebGPU" : "WebGL")) throw Error("Report identity mismatch");
      if (type === "timer") return [{ ...run, scope: "HUD trial", build: round }];
      let build;
      try { build = bundleId(readFileSync(resolve(dirname(file), "build/index.html"),"utf8")); } catch { /* unknown */ }
      return [{ ...run, build }];
    }
  }
}

export function collectBenchmarks(cwd, tracking) {
  const runs = [];
  const ids = new Set(tracking.arenas.map(a => a.id));
  for (const { type, path } of reportFiles(cwd)) {
    const file = resolve(cwd, ".diag-captures", path);
    try {
      const info = statSync(file);
      if (!info.size || info.size > 32 * 1024 * 1024) throw Error("Invalid report size");
      const source = evidenceLink(cwd, cwd, relative(cwd, file).split(sep).join("/"));
      const group = dirname(path).replaceAll("\\", "/");
      for (const run of getSeries(type, file)) {
        if (!ids.has(run.arena) || !["high","ultra"].includes(run.tier)) continue;
        if (![run.fps,run.p95,run.peak].every(n => Number.isFinite(n) && n > 0)) throw Error("Invalid frame metrics");
        runs.push({ ...run, group, type, when: info.mtime.toISOString(),
          source });
      }
    } catch (e) { tracking.warnings.push(path + " · " + e.message); }
  }
  return runs.sort((a,b) => b.when.localeCompare(a.when));
}
