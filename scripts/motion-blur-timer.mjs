import { GPUTimer } from "three/webgpu";

// Only imported by the review build. Time the actual composer draw. Readbacks can
// finish several frames later, after the blur setting or driving state has changed.
export function sampleGpu(composer, keep) {
  const { renderer, render, motionBlur } = composer;
  if (!renderer.hasFeature("timestamp-query")) {
    throw new Error("WebGPU timestamp-query unavailable. This device cannot measure GPU time.");
  }
  const timer = new GPUTimer(renderer);
  const samples = { off: [], on: [] };
  let failure;
  composer.render = function (...args) {
    const group = motionBlur.enabled ? "on" : "off";
    timer.begin();
    let result;
    try {
      result = render.apply(this, args);
    } finally {
      // Don't wait for the GPU in the animation loop, even on a discarded frame.
      const reading = timer.end().catch(error => { failure = error; });
      if (keep()) samples[group].push(reading);
    }
    return result;
  };
  return async () => {
    composer.render = render;
    const kept = { off: [], on: [] };
    for (const group of ["off", "on"]) {
      const readings = await Promise.all(samples[group]);
      if (failure) throw failure;
      if (!readings.length || readings.some(r => !Number.isFinite(r?.delta) || r.delta <= 0)) {
        throw new Error("Missing or invalid WebGPU timestamps with blur " + group);
      }
      kept[group] = readings.map(r => r.delta);
    }
    return kept;
  };
}
