// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

const ablate = new Set();
vi.mock("../../src/utils/debugParams.js", () => ({
  getDebugParams: () => ({ ablate, bloom: "v2", bloomPipe: "display", bloomTune: null, level: null }),
}));

const { resolveComposerAntialias } = await import("../../src/scene.js");
const { QUALITY_KNOBS } = await import("../../src/utils/qualityTiers.js");

describe("resolveComposerAntialias", () => {
  it("uses 4x MSAA instead of FXAA on the High tiers at DPR 1", () => {
    expect(resolveComposerAntialias(QUALITY_KNOBS.high, 1)).toEqual({ msaaSamples: 4, fxaa: false });
    expect(resolveComposerAntialias(QUALITY_KNOBS["high-lite"], 1.5)).toEqual({ msaaSamples: 4, fxaa: false });
  });

  it("keeps FXAA on Medium and no AA on Low", () => {
    expect(resolveComposerAntialias(QUALITY_KNOBS.medium, 1.25)).toEqual({ msaaSamples: 0, fxaa: true });
    expect(resolveComposerAntialias(QUALITY_KNOBS.low, 0.75)).toEqual({ msaaSamples: 0, fxaa: false });
  });

  it("drops all screen-space AA once the drawing buffer is dense", () => {
    expect(resolveComposerAntialias(QUALITY_KNOBS.high, 2)).toEqual({ msaaSamples: 0, fxaa: false });
  });

  it("falls back to FXAA when ?ablate=msaa is set", () => {
    ablate.add("msaa");
    try {
      expect(resolveComposerAntialias(QUALITY_KNOBS.high, 1)).toEqual({ msaaSamples: 0, fxaa: true });
    } finally {
      ablate.delete("msaa");
    }
  });
});
