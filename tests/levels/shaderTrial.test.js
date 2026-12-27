import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([
  ["high", "", [true, true, true]],
  ["ultra", "?shaders=vinyl,materials", [true, false, true]],
  ["ultra", "?shaders=puddles", [false, true, false]],
  ["high", "?shaders=0", [false, false, false]],
  ["high-lite", "?shaders=materials", [false, false, false]],
  ["medium", "", [false, false, false]],
  ["low", "", [false, false, false]],
])("selects the trial effects on %s with %s", async (tier, search, expected) => {
  vi.stubGlobal("location", { search });
  const { setSessionQualityTier } = await import("../../src/utils/qualityMode.js");
  const { shaderTrial } = await import("../../src/graphics/shaderTrial.js");
  setSessionQualityTier(tier);
  expect(["materials", "puddles", "vinyl"].map(shaderTrial)).toEqual(expected);
  setSessionQualityTier(null);
});
