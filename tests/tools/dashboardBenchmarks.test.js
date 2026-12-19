import { describe, it, expect } from "vitest";
import { frameStats, gapRun } from "../../tools/lib/dashboardBenchmarks.mjs";
import { groupSamples, renderTiming } from "../../tools/lib/dashboardTiming.mjs";

describe("recorded performance", () => {
  it("counts gaps strictly above 100 ms, using interval time rather than total frame count", () => {
    expect(frameStats([0, 10, 110, 310])).toMatchObject({ stalls: 1, p95: 200, peak: 200, low: 5, fps: 9.7 });
    expect(frameStats([10, 100, 200], true)).toEqual(frameStats([[0], [10], [110], [310]]));
    expect(() => frameStats([0,1,0])).toThrow();
  });
  it("keeps partial runs separate and rejects a tier change", () => {
    const r = { samples: [[0,4,"ultra",1920,1080]], frames: [0,10,20], backend: "webgpu", level: "backrooms" };
    expect(gapRun(r,"2").scope).toBe("Opening / partial");
    expect(gapRun({ ...r, end: 1, frames: [0,150000] },"2").scope).toBe("Rematch");
    expect(() => gapRun({ ...r, samples:[...r.samples,[100,4,"high",1920,1080]] },"1")).toThrow();
  });
  it("pairs equivalent conditions only", () => {
    const base = { arena: "backrooms", tier: "high", renderer: "WebGL", seconds: 150 };
    const ultra = { ...base, tier:"ultra", renderer: "WebGPU" };
    const groups = groupSamples([base,ultra,{...ultra,renderer:"WebGL"},{...ultra,scope:"Rematch"},
      {...ultra,gpu:"Intel"},{...ultra,seconds:4},{...ultra,build:"other"},{...ultra,players:2},
      {...ultra,mode:"Blue Light"},{...ultra,resolution:"1280×720"}]);
    expect(groups).toHaveLength(9);
    expect(groups[0]).toEqual({ high:[base], ultra:[ultra] });
  });
  it("escapes embedded evidence as data", () => {
    expect(renderTiming([], [{ gpu:"</script><script>oops()" }])).not.toContain("</script><script>oops()");
  });
});
