import { describe, it, expect } from "vitest";
import { metrics, selectRuns, summarizeDirectory } from "../../scripts/ko-match-summary.mjs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function run(overrides = {}) {
  const times = [1000, 1010, 1110, 1120, 1130, 1140, 1150, 1160];
  return {
    name: "ultra-after-1-match",
    scope: "match",
    errors: [],
    build: { sha: "abc123", bundle: "index-abc.js", builtAt: "2026-12-19T00:00:00Z", runtime: "browser" },
    frames: times.map(t => [t, t]),
    start: 1000,
    timeline: [
      { name: "play-entry", tMs: 0 },
      { name: "carts-ready", tMs: 500 },
      { name: "play-shader-start", tMs: 100 },
      { name: "play-shader-end", tMs: 200 },
    ],
    warm: [[300, 400, 500]],
    level: "classicRecord",
    backend: "webgpu",
    prepared: true,
    counts: [4],
    sizes: [[1280, 720, "ultra"]],
    kos: [1005],
    contacts: [[1005, 0, 1]],
    pulses: [1005],
    sparks: [],
    falls: [[1110, 0]],
    respawns: [[1120, 0]],
    phase: "podium",
    ...overrides,
  };
}

describe("KO match event metrics", () => {
  it("separates post-KO windows from actual return peaks", () => {
    const result = metrics(run());
    expect(result).toMatchObject({
      firstKoPeak: 100,
      medianRespawnPeak: 10,
      returns: 1,
      koPeaks: [100],
      respawnPeaks: [10],
    });
    expect(result).not.toHaveProperty("peaks");
  });

  it("reports null instead of a fabricated peak when no return was observed", () => {
    const result = metrics(run({ respawns: [], falls: [] }));
    expect(result).toMatchObject({ medianRespawnPeak: null, respawnPeaks: [], returns: 0 });
  });

  it("rejects a run with recorded browser or hook errors", () => {
    expect(() => metrics(run({ errors: ["device lost"] }))).toThrow("Invalid run ultra-after-1-match");
  });
});

describe("KO match cohort validation", () => {
  const names = ["ultra-after-1-match.json", "ultra-after-2-load.json"];
  const load = file => run({
    name: file.slice(0, -5),
    scope: file.endsWith("-load.json") ? "load" : "match",
  });

  it("accepts one known build across match and load scopes", () => {
    expect(selectRuns(names, load)).toHaveLength(2);
  });

  it("rejects mixed build identities", () => {
    const mixed = file => run({
      name: file.slice(0, -5),
      scope: file.endsWith("-load.json") ? "load" : "match",
      build: { ...run().build, sha: file.includes("-2-") ? "def456" : "abc123" },
    });
    expect(() => selectRuns(names, mixed)).toThrow("Mixed build cohorts");
  });

  it("requires an explicit cohort when development build identity is unknown", () => {
    const dev = file => run({
      name: file.slice(0, -5),
      scope: "match",
      build: { ...run().build, sha: "unknown", bundle: null },
    });
    expect(() => selectRuns([names[0]], dev)).toThrow("Explicit accepted.txt cohort");
    expect(selectRuns([names[0]], dev, [names[0]])).toHaveLength(1);
  });

  it("rejects duplicate files, identity mismatches, and missing life-event logs", () => {
    expect(() => selectRuns([names[0], names[0]], load)).toThrow("Duplicate runs");
    expect(() => selectRuns([names[0]], () => run({ name: "different-run" }))).toThrow("Run identity mismatch");
    const missing = run();
    delete missing.respawns;
    expect(() => metrics(missing)).toThrow("Missing life event log");
  });
  it("loads the accepted cohort from disk", () => {
    const dir = mkdtempSync(join(tmpdir(), "ko-match-"));
    try {
      writeFileSync(join(dir, names[0]), JSON.stringify(load(names[0])));
      writeFileSync(join(dir, "accepted.txt"), names[0] + "\n");
      const results = summarizeDirectory(dir);
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({ name: "ultra-after-1-match", medianRespawnPeak: 10 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

});
