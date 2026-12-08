// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { classifyCountdownBeat } from "../../src/hud.js";

describe("COUNTDOWN-KINETIC-1: 3-2-1-GO beat choreography", () => {
  it("classifies countdown and GO! beats accurately", () => {
    expect(classifyCountdownBeat("count-3")).toBe("3");
    expect(classifyCountdownBeat("count-2")).toBe("2");
    expect(classifyCountdownBeat("count-1")).toBe("1");
    expect(classifyCountdownBeat("go")).toBe("go");
    expect(classifyCountdownBeat("GO!")).toBe("go");
    expect(classifyCountdownBeat("sd")).toBeNull();
    expect(classifyCountdownBeat(null)).toBeNull();
  });

  it("defines escalating beat keyframes and reduced-motion fade fallback in hud.css", () => {
    const css = readFileSync(resolve("src/ui/styles/hud.css"), "utf8");
    expect(css).toContain('@keyframes hudBeat3');
    expect(css).toContain('@keyframes hudBeat2');
    expect(css).toContain('@keyframes hudBeat1');
    expect(css).toContain('@keyframes hudBeatGo');
    expect(css).toContain('hudBeatReducedFade');
  });
});
