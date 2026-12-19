// node scripts/report-frame-gaps.mjs <check-frame-gaps --full directory> [--arena=backrooms] [--tier=ultra]
// Exit 0 for a complete pass, 1 for gaps over 100 ms, 2 for invalid or incomplete evidence.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ROUND_DURATION_MS } from "../shared/roundConstants.js";

const backends = { high: "webgl", ultra: "webgpu" };
const ms = x => Math.round(x * 1000) / 1000;

function summarize(r, level, tier) {
  const { frames, samples, events, tasks, pipelines, start, end } = r;
  if (r.level !== level || r.backend !== backends[tier]) throw Error("Wrong arena or renderer");
  if (!Array.isArray(r.errors) || r.errors.length) throw Error("Missing error log or browser errors");
  // Allow for ticks just inside regulation. A missing tail over the stall limit is inconclusive.
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(end) || !Array.isArray(frames) ||
      frames[0] !== 0 || frames.at(-1) < ROUND_DURATION_MS - 100 ||
      frames.at(-1) > end - start || end - start - frames.at(-1) > 100 ||
      frames.some((t, i) => !Number.isFinite(t) || (i && t <= frames[i - 1]))) {
    throw Error("Incomplete round or invalid frame times");
  }
  if (!Array.isArray(samples) || samples.length !== Math.ceil(frames.length / 120) ||
      samples.some(([t, count, quality, w, h], i) =>
        t !== frames[i * 120] || count !== 4 || quality !== tier || w !== 1920 || h !== 1080)) {
    throw Error("Missing samples or wrong cart count, tier or resolution");
  }
  if (!Array.isArray(tasks) || tasks.some(([t, duration]) =>
    !Number.isFinite(t) || t < 0 || t >= end - start || !Number.isFinite(duration) || duration <= 0)) {
    throw Error("Invalid long task log");
  }
  if (!Array.isArray(events) || (pipelines != null && !Array.isArray(pipelines))) throw Error("Invalid event log");
  const changes = [];
  let previous = 0, falls = 0, returns = 0;
  for (const [t, mask] of events) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 15 || mask === previous ||
        t <= (changes.at(-1)?.atMs ?? -1) || !frames.includes(t)) throw Error("Invalid respawn mask or time");
    for (let cart = 0; cart < 4; cart++) {
      const bit = 1 << cart;
      if (!((previous ^ mask) & bit)) continue;
      if (mask & bit) falls++;
      else returns++;
      changes.push({ atMs: t, cart, event: mask & bit ? "fall" : "return" });
    }
    previous = mask;
  }

  const peaksMs = { firstSecond: 0, seconds55to65: 0, finalFiveRegulation: 0, full: 0 };
  const gaps = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i], gap = b - a;
    // Count the entire gap in each window it overlaps. Exclude overtime from the timer window.
    if (a < 1000) peaksMs.firstSecond = Math.max(peaksMs.firstSecond, gap);
    if (a < 65000 && b > 55000) peaksMs.seconds55to65 = Math.max(peaksMs.seconds55to65, gap);
    if (a < ROUND_DURATION_MS && b > ROUND_DURATION_MS - 5000)
      peaksMs.finalFiveRegulation = Math.max(peaksMs.finalFiveRegulation, gap);
    peaksMs.full = Math.max(peaksMs.full, gap);
    if (gap > 100) gaps.push({
      atMs: ms(a), durationMs: ms(gap),
      overlappingTasks: tasks.filter(([t, d]) => t < b && t + d > a)
        .map(([t, d]) => ({ atMs: ms(t), durationMs: ms(d) })),
      changesWithin100Ms: changes.filter(c => c.atMs >= a - 100 && c.atMs <= b + 100)
        .map(c => ({ ...c, atMs: ms(c.atMs) })),
    });
  }
  for (const key of Object.keys(peaksMs)) peaksMs[key] = ms(peaksMs[key]);
  return { runningMs: ms(frames.at(-1)), peaksMs, falls, returns, longTasks: tasks.length,
    pipelineRequests: tier === "ultra" ? pipelines?.length ?? null : null, gapsOver100Ms: gaps.length, gaps };
}

export function frameGapReport(names, load, { arena, tier } = {}) {
  if (tier !== undefined && !Object.hasOwn(backends, tier)) throw Error("Expected --tier=high|ultra");
  const levels = new Set(names.map(name => name.match(/^(\w+)-(high|ultra)-[12]\.json$/)?.[1]).filter(Boolean));
  if (!levels.size || (arena !== undefined && !levels.has(arena))) throw Error("No matching captures");
  const rounds = [];
  for (const level of arena ? [arena] : levels) for (const quality of tier ? [tier] : Object.keys(backends)) {
    let previousEnd = -1;
    for (const round of [1, 2]) {
      const file = `${level}-${quality}-${round}.json`;
      if (!names.includes(file)) throw Error("Missing " + file);
      try {
        const r = load(file);
        if (r.start <= previousEnd) throw Error("Rematch did not follow match");
        rounds.push({ file, ...summarize(r, level, quality) });
        previousEnd = r.end;
      } catch (error) {
        throw Error(file + " " + error.message);
      }
    }
  }
  return { passed: rounds.every(r => !r.gapsOver100Ms), rounds };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true,
      options: { arena: { type: "string" }, tier: { type: "string" } } });
    if (positionals.length !== 1) throw Error("Specify one capture directory");
    const [dir] = positionals;
    const report = frameGapReport(readdirSync(dir), file => JSON.parse(readFileSync(join(dir, file), "utf8")), values);
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
