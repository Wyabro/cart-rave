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

function friendsPair(tier = "ultra", level = "classicRecord", next = "backrooms") {
  const files = {};
  for (const round of [1, 2]) for (const role of ["host", "guest"]) {
    const slot = role === "host" ? 0 : 1;
    // The two pages have independent time origins.
    const start = 1000 + (round - 1) * 170000 + (slot === 0 ? 200000 : 0);
    files[`friends-${level}-${tier}-${round}-${role}.json`] = {
      ...capture(tier, start), level: round === 1 ? level : next,
      friends: { room: "KALE7", role, slot, firstSnap: round === 1 ? 2 : 5001, lastSnap: round * 5000 },
      events: [[50, 3], [100, 2], [150, 0]], groceries: [[slot === 0 ? 100 : 150, 1]],
    };
  }
  return files;
}

function friendsReport(files, options = ultra) {
  return frameGapReport(Object.keys(files), file => files[file], { friends: true, ...options });
}

describe("Friends frame gap evidence", () => {
  const guest = "friends-classicRecord-ultra-2-guest.json";
  it("requires both clients, both rounds and all selected tiers, separate from Solo", () => {
    const files = friendsPair();
    expect(() => friendsReport(files, {})).toThrow("Missing friends-classicRecord-high");
    const result = friendsReport({ ...files, ...friendsPair("high") }, {});
    expect(result.passed).toBe(true);
    expect(result.rounds).toHaveLength(8);
    expect(result.rounds.find(r => r.file === guest)).toMatchObject({
      level: "backrooms", friends: { role: "guest", slot: 1 }, groceryChecks: 1, groceryDefects: [],
    });
    expect(() => frameGapReport(Object.keys(files), file => files[file])).toThrow("No matching");
    delete files[guest];
    expect(() => friendsReport(files)).toThrow("Missing " + guest);
  });

  it("uses the requested starting arena and wraps to the first arena", () => {
    const files = friendsPair("high", "slickrockDivide", "classicRecord");
    expect(friendsReport(files, { tier: "high", arena: "slickrockDivide" }).passed).toBe(true);
    expect(() => friendsReport(files, { tier: "high", arena: "unknown" })).toThrow();
  });

  it.each([[2, 5000], [5000, 10000]])("rejects stale snapshot ranges %i to %i on both rematch clients", (firstSnap, lastSnap) => {
    const files = friendsPair();
    for (const role of ["host", "guest"]) {
      Object.assign(files[`friends-classicRecord-ultra-2-${role}.json`].friends, { firstSnap, lastSnap });
    }
    expect(() => friendsReport(files)).toThrow("Stale snapshots on rematch");
  });

  it("fails on a guest rematch gap and reports the overlapping animation frame", () => {
    const files = friendsPair();
    const r = files[guest];
    Object.assign(r, capture("ultra", r.start, [55050, 55100]), { events: r.events });
    r.longFrames = [{ startMs: 54990, durationMs: 120 }, { startMs: 55150, durationMs: 80 }];
    const result = friendsReport(files);
    expect(result.passed).toBe(false);
    expect(result.rounds.find(row => row.file === guest)).toMatchObject({
      gapsOver100Ms: 1, gaps: [{ atMs: 55000, durationMs: 150, overlappingLongFrames: [r.longFrames[0]] }],
    });
  });

  it.each([0, 2])("fails when %i grocery bays are visible on return", count => {
    const files = friendsPair();
    files[guest].groceries = [[150, count]];
    const result = friendsReport(files);
    expect(result.passed).toBe(false);
    expect(result.rounds.find(r => r.file === guest).groceryDefects).toEqual([{ atMs: 150, visibleBays: count }]);
  });

  it.each([
    r => { r.level = "classicRecord"; }, r => { r.start -= 170000; r.end -= 170000; },
    r => { r.errors.push("GPU lost"); }, r => { r.frames.length = 50; },
    r => { delete r.friends; }, r => { r.friends.role = "host"; },
    r => { r.friends.room = "BEAN2"; }, r => { r.friends.slot = 2; }, r => { r.friends.slot = 0; },
    r => { r.friends.firstSnap++; }, r => { r.friends.lastSnap--; },
    r => { delete r.groceries; }, r => { r.groceries = []; }, r => { r.groceries = [[100, 1]]; },
    r => { r.groceries = [[150, -1]]; }, r => { r.groceries = [[150, 1], [150, 1]]; },
    r => { r.events = []; r.groceries = []; },
  ])("rejects invalid guest evidence case %#", mutate => {
    const files = friendsPair();
    mutate(files[guest]);
    expect(() => friendsReport(files)).toThrow(guest);
  });

  it.each([
    { slot: 0 }, { room: "solo" }, { firstSnap: -1 }, { firstSnap: 1.5 }, { lastSnap: 2 },
  ])("rejects a consistently invalid pair %o", fields => {
    const files = friendsPair();
    for (const r of Object.values(files)) {
      Object.assign(r.friends, fields);
      if (r.friends.slot === 0) r.groceries = [[100, 1]];
    }
    expect(() => friendsReport(files)).toThrow();
  });
});
