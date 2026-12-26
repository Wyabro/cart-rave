import { getQualityTier } from "../utils/qualityMode.js";

/**
 * Draw these one-shot maps on the CPU on High. Compiling the 2D drawing
 * pipelines in the GPU process blocks menu frames even when JS is idle.
 * Three still uploads the finished canvases at their original resolution.
 * @param {HTMLCanvasElement} canvas
 */
export function staticTextureContext(canvas) {
  return getQualityTier() === "high"
    ? canvas.getContext("2d", { willReadFrequently: true })
    : canvas.getContext("2d");
}
