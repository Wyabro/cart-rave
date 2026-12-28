import { readFileSync } from "node:fs";
import { idOf, arenas, matrix } from "./plan.mjs";
import { cellSize, percentile, sum } from "./metrics.mjs";
const html = readFileSync(new URL("./dashboard.html", import.meta.url), "utf8");

function groups(jobs) {
  const rows = new Map();
  for (const j of jobs) {
    if (j.spec.quick) continue;
    const id = idOf(j.spec);
    if (!rows.has(id)) rows.set(id, []);
    rows.get(id).push(j);
  }
  const med = (values) => percentile(values.filter(Number.isFinite), 0.5);
  return new Map(
    [...rows].map(([id, group]) => {
      const valid = group.filter((j) => !j.failure);
      const perf = valid.flatMap((j) => (j.perf ? [j.perf] : j.samples.map((s) => s.perf).filter(Boolean)));
      const bots = valid.flatMap((j) => j.slots?.filter((a) => a.bot) ?? []);
      return [
        id,
        {
          total: group.length,
          failures: group.length - valid.length,
          fps: med(perf.map((p) => p.fps)),
          p95: med(perf.map((p) => p.p95)),
          heap: med(perf.map((p) => p.heap)),
          hits: med(valid.map((j) => j.perMinute)),
          ack: med(valid.flatMap((j) => j.samples.map((s) => s.ack))),
          botWin: bots.length
            ? (100 * valid.filter((j) => j.slots[j.winner]?.bot).length) / valid.length
            : null,
          targeting: sum(bots, "targets") ? (100 * sum(bots, "playerTargets")) / sum(bots, "targets") : null,
        },
      ];
    }),
  );
}
export function compare(current, prior) {
  if (!prior.length) return [];
  const before = groups(prior);
  return [...groups(current)]
    .filter(([id]) => before.has(id))
    .map(([id, now]) => {
      const prev = before.get(id);
      const warnings = [];
      if (prev.fps && now.fps && now.fps < prev.fps * 0.8) warnings.push("FPS fell over 20%");
      if (prev.p95 && now.p95 > prev.p95 * 1.3 + 3) warnings.push("Slower frames");
      if (prev.heap && now.heap > prev.heap * 1.2 + 8) warnings.push("Higher retained heap");
      if (prev.ack && now.ack > prev.ack * 1.3 + 20) warnings.push("Slower input acknowledgement");
      return { id, prev, now, warnings };
    });
}
export function dashboard(meta, jobs) {
  const data = { meta, jobs, arenas, matrix, cellSize };
  return html.replace("NIGHT_RUN_PAYLOAD", () => JSON.stringify(data).replaceAll("<", "\\u003c"));
}
