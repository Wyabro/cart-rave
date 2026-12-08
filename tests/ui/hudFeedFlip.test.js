// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import { computeFlipDeltas, classifyKillFeedEmphasis } from "../../src/hud.js";

describe("HUD-FEED-FLIP-1: kill-feed FLIP reflow & marquee emphasis", () => {
  it("computes inverted Y deltas for surviving rows and ignores sub-pixel noise", () => {
    const before = [
      { id: "row-1", top: 100 },
      { id: "row-2", top: 132 },
      { id: "row-3", top: 164 },
    ];
    const after = [
      { id: "row-new", top: 100 },
      { id: "row-1", top: 132 },
      { id: "row-2", top: 164 },
      { id: "row-3", top: 164.4 },
    ];

    expect(computeFlipDeltas(before, after)).toEqual([
      { id: "row-1", deltaY: -32 },
      { id: "row-2", deltaY: -32 },
    ]);
    expect(computeFlipDeltas([], after)).toEqual([]);
  });

  it("classifies SAVAGE, CARNAGE, and SPILLED kill-feed rows accurately", () => {
    expect(classifyKillFeedEmphasis("BOOTED", 3)).toBe("carnage");
    expect(classifyKillFeedEmphasis("BOOTED", 4)).toBe("carnage");
    expect(classifyKillFeedEmphasis("BOOTED", 2)).toBe("savage");
    expect(classifyKillFeedEmphasis("SPILLED", 0)).toBe("spill");
    expect(classifyKillFeedEmphasis("SPILLED", 1)).toBe("spill");
    expect(classifyKillFeedEmphasis("BOOTED", 1)).toBeNull();
    expect(classifyKillFeedEmphasis("BOOTED", 0)).toBeNull();
  });
});
