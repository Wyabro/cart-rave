import { describe, it, expect } from "vitest";
import { frameGapReport } from "../../scripts/report-frame-gaps.mjs";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";

function capture(tier, start, skip = [], overtime = 0) {
  const frames = Array.from({ length: (ROUND_DURATION_MS + overtime) / 50 + 1 }, (_, i) => i * 50)
    .filter(t => !skip.includes(t));
  return {
    level: "backrooms", backend: tier === "high" ? "webgl" : "webgpu",
    start, end: start + frames.at(-1) + 10, frames,
    samples: frames.filter((_, i) => i % 120 === 0).map(t => [t, 4, tier, 1920, 1080]),
    events: [], tasks: [], errors: [], pipelines: [], stalls: [],
  };
}

const ultra = { tier: "ultra" };
const names = ["backrooms-ultra-1.json", "backrooms-ultra-2.json"];
function report(first) {
  return frameGapReport(names, file => file === names[0] ? first : capture("ultra", 170000), ultra);
}

describe("full round frame gap evidence", () => {
  it("requires both tiers by default and a later rematch for each", () => {
    const all = [...names, "backrooms-high-1.json", "backrooms-high-2.json", "unrelated.json"];
    const load = file => capture(file.split("-")[1], file.endsWith("1.json") ? 1000 : 170000);
    expect(frameGapReport(all, load).rounds).toHaveLength(4);
    expect(() => frameGapReport(names, load)).toThrow("Missing backrooms-high-1");
    expect(() => frameGapReport([names[0]], load, ultra)).toThrow("Missing backrooms-ultra-2");
    expect(() => frameGapReport(names, load, { arena: "rooftop" })).toThrow("No matching");
    expect(() => report(capture("ultra", 30000))).toThrow("Rematch");
  });

  it("accepts exactly 100 ms and counts simultaneous falls, returns and a pending fall", () => {
    const r = capture("ultra", 100, [200, 55000, 145000]);
    r.events = [[100, 3], [150, 12], [500, 8]];
    r.pipelines = [[100, "material"]];
    const result = report(r);
    expect(result.passed).toBe(true);
    expect(result.rounds[0]).toMatchObject({
      peaksMs: { firstSecond: 100, seconds55to65: 100, finalFiveRegulation: 100, full: 100 },
      falls: 4, returns: 3, pipelineRequests: 1, gapsOver100Ms: 0,
    });
  });

  it("recomputes gaps from frames and reports only overlapping tasks and nearby changes", () => {
    const r = capture("ultra", 100, [55050, 55100]);
    r.tasks = [[54900, 100], [54950, 60], [55050, 120], [55150, 80]];
    r.events = [[54850, 1], [54900, 0], [55250, 8], [55300, 0]];
    const result = report(r);
    expect(result.passed).toBe(false);
    expect(result.rounds[0]).toMatchObject({
      peaksMs: { firstSecond: 50, seconds55to65: 150, finalFiveRegulation: 50, full: 150 },
      longTasks: 4, gapsOver100Ms: 1,
      gaps: [{ atMs: 55000, durationMs: 150,
        overlappingTasks: [{ atMs: 54950, durationMs: 60 }, { atMs: 55050, durationMs: 120 }],
        changesWithin100Ms: [{ atMs: 54900, cart: 0, event: "return" }, { atMs: 55250, cart: 3, event: "fall" }],
      }],
    });
  });

  it("keeps overtime outside the final regulation window", () => {
    const r = capture("ultra", 100, [ROUND_DURATION_MS + 50, ROUND_DURATION_MS + 100], 5000);
    expect(report(r).rounds[0].peaksMs).toMatchObject({ finalFiveRegulation: 50, full: 150 });
  });

  it.each([
    r => { delete r.end; }, r => { r.end += 150; }, r => { r.frames[2] = 10; }, r => { r.frames.length = 150; },
    r => { r.level = "rooftop"; }, r => { r.backend = "webgl"; }, r => { r.errors.push("device lost"); },
    r => { r.samples.pop(); }, r => { r.samples[1][1] = 3; }, r => { r.samples[1][2] = "high"; },
    r => { r.samples[1][3] = 1280; }, r => { r.events.push([50, 16]); }, r => { r.tasks.push([10, -1]); },
  ])("rejects invalid evidence case %#", mutate => {
    const r = capture("ultra", 100);
    mutate(r);
    expect(() => report(r)).toThrow(names[0]);
  });
});
