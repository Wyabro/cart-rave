import { getMaterialQualityTier, getQualityTier } from "../utils/qualityMode.js";

// GFX-21 visual comparisons. ?shaders=0 restores the originals. Pass a comma-separated
// subset to isolate an effect. These comparisons never write to player settings.
const selected = new URLSearchParams(globalThis.location?.search).get("shaders")?.split(",");

/** @param {"materials" | "puddles"} name */
export function shaderTrial(name) {
  const tier = name === "materials" ? getMaterialQualityTier() : getQualityTier();
  return (tier === "high" || tier === "ultra") && (!selected || selected.includes(name));
}
