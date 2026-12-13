/** Aggregate PORT-02B trial evidence without changing the captures. */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const outArg = process.argv.slice(2).find((arg) => arg.startsWith("--out="));
const out = resolve(process.cwd(), outArg ? outArg.slice("--out=".length) : "shots/port-03b");
const frozen = JSON.parse(readFileSync(resolve(out, "frozen-manifest.json"), "utf8"));
const trials = JSON.parse(readFileSync(resolve(out, "performance-trials.json"), "utf8"));
const round = (value, digits = 2) => Number(value.toFixed(digits));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

function stats(samples) {
  const values = samples.map((sample) => sample.dt).sort((a, b) => a - b);
  const total = values.reduce((sum, value) => sum + value, 0);
  const count = Math.max(1, Math.ceil(values.length * 0.01));
  const slow = values.slice(-count);
  const slowMean = mean(slow);
  return {
    frames: values.length,
    totalMs: round(total, 1),
    avgFps: round(1000 / (total / values.length)),
    avgMs: round(total / values.length, 3),
    p95Ms: round(values[Math.min(values.length - 1, Math.floor(values.length * 0.95))], 3),
    p99Ms: round(values[Math.min(values.length - 1, Math.floor(values.length * 0.99))], 3),
    onePercentLowFps: round(1000 / slowMean),
    maxHitchMs: round(values.at(-1), 3),
    over33_3ms: values.filter((value) => value > 33.3).length,
    over50ms: values.filter((value) => value > 50).length,
    over100ms: values.filter((value) => value > 100).length,
    over250ms: values.filter((value) => value > 250).length,
  };
}

const enriched = trials.map((trial) => {
  const raw = JSON.parse(readFileSync(resolve(out, `${trial.runtime}-trial-${trial.trial}.raw.json`), "utf8"));
  const max = trial.frameTimes.spikes[0];
  const nearestLongTask = trial.longTasks.slice().sort((a, b) => {
    const da = Math.abs(a.t + a.duration - max.t) + Math.abs(a.duration - max.dt);
    const db = Math.abs(b.t + b.duration - max.t) + Math.abs(b.duration - max.dt);
    return da - db;
  })[0] || null;
  return {
    id: trial.id,
    runtime: trial.runtime,
    trial: trial.trial,
    build: trial.build.bundle,
    userAgent: trial.userAgent,
    visibilityState: trial.visibilityState,
    hasFocus: trial.hasFocus,
    gpu: trial.gpu.renderer,
    canvas: `${trial.resolution.canvasWidth}x${trial.resolution.canvasHeight}`,
    avgFps: trial.frameTimes.avgFps,
    onePercentLowFps: trial.frameTimes.onePercentLowFps,
    medianMs: trial.frameTimes.medianMs,
    p95Ms: trial.frameTimes.p95Ms,
    p99Ms: trial.frameTimes.p99Ms,
    maxHitchMs: trial.frameTimes.maxHitchMs,
    maxHitchAtMs: max.t,
    nearestLongTask,
    over16_7ms: trial.frameTimes.over16_7ms,
    over33_3ms: trial.frameTimes.over33_3ms,
    over50ms: trial.frameTimes.over50ms,
    over100ms: trial.frameTimes.over100ms,
    over250ms: trial.frameTimes.over250ms,
    heapStartMB: trial.memory.startHeapMB,
    heapPeakMB: trial.memory.peakHeapMB,
    heapEndMB: trial.memory.endHeapMB,
    processWorkingSetBeforeMB: trial.memory.processTreeBefore.workingSetMB,
    processWorkingSetAfterMB: trial.memory.processTreeAfter.workingSetMB,
    processPrivateAfterMB: trial.memory.processTreeAfter.privateMB,
    processCount: trial.memory.processTreeAfter.processCount,
    pageErrors: trial.errors.pageErrors,
    consoleErrorCount: trial.errors.consoleErrors.length,
    contextLosses: trial.contextLosses,
    steadyAfter5s: stats(raw.samples.filter((sample) => sample.t >= 5000)),
  };
});

const runtimes = {};
for (const runtime of ["chrome", "electron"]) {
  const rows = enriched.filter((row) => row.runtime === runtime);
  const avg = (key) => round(mean(rows.map((row) => row[key])));
  runtimes[runtime] = {
    trials: rows.length,
    avgFpsMean: avg("avgFps"),
    avgFpsRange: [Math.min(...rows.map((row) => row.avgFps)), Math.max(...rows.map((row) => row.avgFps))],
    onePercentLowMean: avg("onePercentLowFps"),
    onePercentLowRange: [Math.min(...rows.map((row) => row.onePercentLowFps)), Math.max(...rows.map((row) => row.onePercentLowFps))],
    maxHitchMs: Math.max(...rows.map((row) => row.maxHitchMs)),
    spikesOver33_3msTotal: rows.reduce((sum, row) => sum + row.over33_3ms, 0),
    spikesOver50msTotal: rows.reduce((sum, row) => sum + row.over50ms, 0),
    spikesOver100msTotal: rows.reduce((sum, row) => sum + row.over100ms, 0),
    spikesOver250msTotal: rows.reduce((sum, row) => sum + row.over250ms, 0),
    heapPeakMeanMB: avg("heapPeakMB"),
    heapEndMeanMB: avg("heapEndMB"),
    processWorkingSetAfterMeanMB: avg("processWorkingSetAfterMB"),
    processPrivateAfterMeanMB: avg("processPrivateAfterMB"),
    steadyAfter5sAvgFpsMean: round(mean(rows.map((row) => row.steadyAfter5s.avgFps))),
    steadyAfter5sOnePercentLowMean: round(mean(rows.map((row) => row.steadyAfter5s.onePercentLowFps))),
    steadyAfter5sOver33_3msTotal: rows.reduce((sum, row) => sum + row.steadyAfter5s.over33_3ms, 0),
    steadyAfter5sOver100msTotal: rows.reduce((sum, row) => sum + row.steadyAfter5s.over100ms, 0),
    steadyAfter5sMaxHitchMs: Math.max(...rows.map((row) => row.steadyAfter5s.maxHitchMs)),
    pageErrorsTotal: rows.reduce((sum, row) => sum + row.pageErrors.length, 0),
    contextLossesTotal: rows.reduce((sum, row) => sum + row.contextLosses.length, 0),
  };
}

const report = {
  id: "PORT-03B-performance-summary",
  bundle: frozen.bundle,
  method: "Three headed 60-second Solo Cart Rave trials per runtime, alternating runtimes; 1920x1080 canvas, DPR 1, High, hard NPCs, muted, RTX 4090. One-percent low is 1000 / mean frame time of slowest 1% of frames.",
  steadyStateNote: "After-5s values are a secondary sensitivity analysis; primary trial values retain startup and all measured frames.",
  runtimes,
  trials: enriched,
};
writeFileSync(resolve(out, "performance-summary.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(runtimes, null, 2));
console.log("\nMax-hitch long-task matches:");
for (const row of enriched) console.log(row.id, row.maxHitchMs, row.maxHitchAtMs, row.nearestLongTask);
