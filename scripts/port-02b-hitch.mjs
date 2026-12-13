/** Targeted CPU profiles for the recurring early PORT-02B long task. */
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { launchRuntime, startDistServer, waitRunning, beginRecorder, drive, endRecorder } from "./port-02b-qa.mjs";

const OUT = resolve(process.cwd(), "shots/port-02b");

function profileLongTask(profile, sync, recorderStart, task) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const totals = new Map();
  let clock = profile.startTime;
  let sampleCount = 0;
  for (let i = 0; i < profile.samples.length; i += 1) {
    clock += profile.timeDeltas[i] || 0;
    const atPerfMs = sync.perfNowMs + (clock / 1000 - sync.timestampSeconds * 1000);
    const relativeMs = atPerfMs - recorderStart;
    if (relativeMs < task.t || relativeMs > task.t + task.duration) continue;
    const node = nodes.get(profile.samples[i]);
    const frame = node?.callFrame;
    const parentId = node?.parent;
    const parent = nodes.get(parentId)?.callFrame;
    const key = `${frame?.functionName || "(anonymous)"} @ ${frame?.url || "native"}:${(frame?.lineNumber ?? -1) + 1} ← ${parent?.functionName || "root"}`;
    totals.set(key, (totals.get(key) || 0) + 1);
    sampleCount += 1;
  }
  return {
    task,
    sampleCount,
    topFunctions: [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([stack, samples]) => ({ stack, samples })),
  };
}

async function capture(runtime, baseUrl) {
  const client = await launchRuntime(runtime, { baseUrl, label: "hitch-profile" });
  try {
    await waitRunning(client.page, "classicRecord");
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 800));
    await client.cdp.send("Profiler.enable");
    await client.cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
    const [metrics, now] = await Promise.all([
      client.cdp.send("Performance.getMetrics"),
      client.page.evaluate(() => performance.now()),
    ]);
    const timestampSeconds = metrics.metrics.find((metric) => metric.name === "Timestamp")?.value;
    if (!timestampSeconds) throw new Error("CDP Timestamp unavailable");
    await client.cdp.send("Profiler.start");
    await beginRecorder(client.page);
    const recorderStart = await client.page.evaluate(() => window.__port02b.startedAt);
    await drive(client.page, 7000);
    const captured = await endRecorder(client.page);
    const { profile } = await client.cdp.send("Profiler.stop");
    const largest = captured.longTasks.slice().sort((a, b) => b.duration - a.duration)[0] || null;
    const result = {
      runtime,
      bundle: captured.build?.bundle,
      maxHitch: captured.samples.slice().sort((a, b) => b.dt - a.dt)[0],
      largestLongTask: largest,
      analysis: largest ? profileLongTask(profile, { perfNowMs: now, timestampSeconds }, recorderStart, largest) : null,
      errors: client.errors,
    };
    await writeFile(resolve(OUT, `hitch-${runtime}.json`), `${JSON.stringify(result, null, 2)}\n`);
    await writeFile(resolve(OUT, `hitch-${runtime}.cpuprofile`), `${JSON.stringify(profile)}\n`);
    console.log(`[PORT-02B-HITCH] ${runtime}: ${JSON.stringify(result, null, 2)}`);
  } finally { await client.close(); }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const { server, baseUrl } = await startDistServer();
  try {
    await capture("chrome", baseUrl);
    await capture("electron", baseUrl);
  } finally { server.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
