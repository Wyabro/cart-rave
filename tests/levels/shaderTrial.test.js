import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([
  ["high", "", [true, true]],
  ["ultra", "?shaders=materials", [true, false]],
  ["ultra", "?shaders=puddles", [false, true]],
  ["ultra", "?shaders=materials,puddles", [true, true]],
  ["high", "?shaders=0", [false, false]],
  ["high-lite", "?shaders=materials", [false, false]],
  ["medium", "", [false, false]],
  ["low", "", [false, false]],
])("selects the trial effects on %s with %s", async (tier, search, expected) => {
  vi.stubGlobal("location", { search });
  const { setSessionQualityTier } = await import("../../src/utils/qualityMode.js");
  const { shaderTrial } = await import("../../src/graphics/shaderTrial.js");
  setSessionQualityTier(tier);
  expect(["materials", "puddles"].map(shaderTrial)).toEqual(expected);
  setSessionQualityTier(null);
});
