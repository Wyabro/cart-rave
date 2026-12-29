import { spawn, execFileSync } from "node:child_process";
import {
  mkdirSync,
  existsSync,
  appendFileSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  statfsSync,
  readdirSync,
  renameSync,
} from "node:fs";
import { parseArgs } from "node:util";
import { basename, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { schedule, secondsLimit, idOf, arenas } from "./plan.mjs";
import { dashboard, compare } from "./report.mjs";

const { values } = parseArgs({
  options: {
    smoke: { type: "boolean" },
    "record-visuals": { type: "boolean" },
    hours: { type: "string" },
    report: { type: "string" },
    plan: { type: "boolean" },
  },
});
const mode = values.smoke ? "smoke" : values["record-visuals"] ? "reference" : "full";
const minutes = Number(values.hours ?? 8) * 60;
if (
  !(minutes >= 60 && minutes <= 1440) ||
  (values.smoke && values["record-visuals"]) ||
  (values.hours && mode !== "full")
)
  throw Error("Use --hours 1..24, --smoke, or --record-visuals separately");
const base = resolve(".diag-captures/overnight");
const plan = schedule(mode, minutes);
if (values.plan) {
  console.table(
    plan.map(({ name, jobs, minutes: m }) => ({
      name,
      minutes: m ? (m * minutes) / 480 : "once",
      cases: jobs.length,
    })),
  );
  process.exit(0);
}
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
if (values.report) {
  if (!/^\d+-(full|smoke|reference)$/.test(values.report)) throw Error("Use the run folder name");
  const root = resolve(base, values.report);
  const meta = read(resolve(root, "run.json"));
  const jobs = loadJobs(root);
  if (meta.active) meta.status = "Partial • last recorded state";
  publish(root, meta, jobs);
  console.log(resolve(root, "Review.html"));
  process.exit(0);
}
function loadJobs(root) {
  const path = resolve(root, "jobs.jsonl");
  if (!existsSync(path)) return [];
  // A power loss can leave an incomplete final record. Only a newline commits a case.
  const lines = readFileSync(path, "utf8").split("\n");
  return lines
    .slice(0, -1)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}
function save(path, content) {
  writeFileSync(path + ".tmp", content, { flush: true });
  renameSync(path + ".tmp", path);
}
function publish(root, meta, jobs) {
  const path = resolve(root, "Review.html");
  save(path, dashboard(meta, jobs));
}
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const root = resolve(base, Date.now() + "-" + mode);
mkdirSync(root, { recursive: true });
const jobs = [];
const meta = {
  mode,
  minutes: mode === "full" ? minutes : null,
  head: git("rev-parse", "HEAD"),
  dirty: !!git("status", "--porcelain", "--", "src", "shared", "party", "public", "tools/overnight"),
  start: Date.now(),
  status: "Building",
  schema: 1,
};
let previous = [];
if (mode === "full") {
  for (const name of readdirSync(base)
    .filter((x) => /^\d+-full$/.test(x))
    .sort()
    .reverse()) {
    const path = resolve(base, name, "run.json");
    if (!existsSync(path)) continue;
    // An interrupted write from an older run must not block a new night.
    try {
      const prior = read(path);
      if (prior?.schema === meta.schema && prior.finished && prior.minutes === minutes) {
        previous = loadJobs(resolve(base, name));
        meta.previous = { name, head: prior.head };
        break;
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      console.warn("Skipping damaged comparison data:", name);
    }
  }
}
function update() {
  meta.updated = Date.now();
  meta.comparison = compare(jobs, previous);
  save(resolve(root, "run.json"), JSON.stringify(meta, null, 2));
  publish(root, meta, jobs);
}
console.log("Morning report:", resolve(root, "Review.html"));
const hasSpace = () => {
  const space = statfsSync(root);
  return space.bavail * space.bsize > 1_500_000_000;
};
let stop = false;
process.on("SIGINT", () => {
  stop = true;
  console.log("Stopping after this case");
});
const stopped = () => stop || existsSync(resolve(root, "STOP"));
const trace = (dir, text) => appendFileSync(resolve(dir, "case.log"), text + "\n");

async function runCase(spec, n) {
  const folder = String(n).padStart(4, "0") + "-" + spec.kind;
  const dir = resolve(root, folder);
  mkdirSync(dir);
  const item = { folder, spec, start: Date.now(), samples: [] };
  const limit = secondsLimit(spec);
  const replay = spec.kind === "replay";
  const args = replay
    ? [
        "--experimental-wasm-modules",
        "--import",
        "./scripts/replay/node-hooks.mjs",
        "scripts/replay/regression.mjs",
        "tests/replays/" + spec.fixture + ".ccr",
        ...(spec.option ? [spec.option] : []),
      ]
    : ["tools/overnight/worker.mjs", root, dir, JSON.stringify(spec)];
  trace(dir, idOf(spec));
  const child = spawn(process.execPath, args, {
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  let result,
    output = "",
    timedOut = false;
  function log(chunk) {
    const msg = String(chunk);
    trace(dir, msg);
    output = (output + msg).slice(-4000);
  }
  child.stdout.on("data", log);
  child.stderr.on("data", log);
  child.on("message", (message) => {
    if (message.message) trace(dir, message.message);
    if (message.row) {
      const row = { ...message.row, at: Date.now() };
      item.samples.push(row);
      appendFileSync(resolve(dir, "samples.jsonl"), JSON.stringify(row) + "\n", { flush: true });
    }
    if (message.result) result = message.result;
  });
  const timer = setTimeout(() => {
    if (child.exitCode != null || !child.pid) return;
    timedOut = true;
    // Stop only this runner's own unresponsive worker and Chrome descendants.
    if (process.platform === "win32") {
      try {
        execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          windowsHide: true,
          timeout: 8000,
        });
        return;
      } catch {}
    }
    child.kill("SIGKILL");
  }, limit * 1000);
  const code = await new Promise((done) => {
    child.on("error", (e) => {
      log(e.message);
      done(-1);
    });
    child.on("close", done);
  });
  clearTimeout(timer);
  if (replay && code === 0) result = { verified: true, steps: Number(/steps:\s*(\d+)/.exec(output)?.[1]) || null };
  if (timedOut) result = { failure: "Watchdog stopped this case after " + limit + " seconds" };
  if (code !== 0 || !result)
    result = { ...result, failure: result?.failure || output.trim().slice(-900) || "Worker exit " + code };
  if (result.failure) result.failure = result.failure.replace(/\x1b\[[0-9;]*m/g, "").slice(0, 1000);
  writeFileSync(resolve(dir, "stats.json"), JSON.stringify({ ...item, ...result }, null, 2), { flush: true });
  const files = readdirSync(dir).filter((s) => /\.(jpg|png|json|jsonl|log)$/.test(s));
  return { ...item, ...result, files, end: Date.now() };
}

try {
  update();
  if (mode === "full") {
    const path = basename(root) + "/Review.html";
    save(
      resolve(base, "Latest.html"),
      `<!doctype html><meta http-equiv="refresh" content="0; url=${path}"><a href="${path}">Open latest overnight review</a>`,
    );
  }
  if (!hasSpace()) throw Error("Need at least 1.5 GB free to start");
  const { buildNight } = await import("./build.mjs");
  await buildNight(resolve(root, "build"));
  meta.status = "Running";
  meta.ready = Date.now();
  outer: for (const phase of plan) {
    const deadline = meta.ready + (phase.until ?? 0);
    let failures = 0;
    for (let i = 0; phase.once ? i < phase.jobs.length : Date.now() < deadline; i++) {
      if (stopped()) break outer;
      if (!hasSpace()) throw Error("Stopped below 1.5 GB free");
      const spec = phase.jobs[i % phase.jobs.length];
      meta.active = { name: phase.name, id: idOf(spec), n: jobs.length + 1 };
      console.log(new Date().toLocaleTimeString(), meta.active.n, meta.active.id);
      update();
      const item = await runCase(spec, jobs.length + 1);
      jobs.push(item);
      appendFileSync(resolve(root, "jobs.jsonl"), JSON.stringify(item) + "\n", { flush: true });
      console.log(
        item.failure ? "FAIL " + item.failure.split("\n")[0] : item.changedFrame ? "VISUAL CHANGE" : "OK",
        item.folder,
      );
      failures = item.failure ? failures + 1 : 0;
      meta.active = null;
      update();
      // Avoid filling the drive when a dependency goes away. Keep the other workloads.
      if (!phase.once && failures >= phase.jobs.length) {
        (meta.skipped ??= []).push(phase.name);
        break;
      }
      if (item.failure && !phase.once) await sleep(2500);
    }
  }
  if (mode === "reference" && !stopped() && jobs.length === arenas.length && jobs.every((x) => !x.failure)) {
    const refs = resolve(".diag-captures/pw-regression/baseline");
    mkdirSync(refs, { recursive: true });
    for (const j of jobs) copyFileSync(resolve(root, j.folder, "frame.png"), resolve(refs, j.spec.arena + ".png"));
    meta.recorded = true;
  }
  meta.status = stopped() ? "Stopped" : "Complete";
  meta.finished = !stopped() && !meta.skipped?.length;
  if (!meta.finished || jobs.some((x) => x.failure || (mode !== "reference" && x.changedFrame)))
    process.exitCode = 1;
} catch (error) {
  meta.status = "Interrupted";
  meta.error = error.message;
  process.exitCode = 1;
  console.error(error);
} finally {
  meta.active = null;
  meta.end = Date.now();
  update();
  console.log(meta.status, resolve(root, "Review.html"));
}
