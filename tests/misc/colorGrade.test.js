// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { applyRendererColorGrading, createComposer, resolveArenaExposure, resolveColorGrade, setBloomPipeline } from "../../src/scene.js";
import { getDebugParams } from "../../src/utils/debugParams.js";
import { createWebGpuPipeline } from "../../src/webgpu/webgpuBackend.js";

describe("GFX-1A shared color grading", () => {
  it("keeps the default and explicit ACES exposures unchanged", () => {
    for (const choice of ["auto", "aces"]) {
      expect(resolveColorGrade(choice, 0.528)).toEqual({
        toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.528,
      });
    }
  });

  it("applies AgX compensation once when entering, repeating and leaving previews", () => {
    const dbg = getDebugParams();
    const original = dbg.tonemap;
    const renderer = {};
    try {
      dbg.tonemap = "agx";
      for (const [level, override, expected] of [
        [undefined, undefined, 0.424], ["classicRecord", undefined, 0.445],
        ["backrooms", undefined, 0.498], ["zanzibar", undefined, 0.56],
        ["slickrockDivide", 0.65, 0.689], ["testArena", 0.65, 0.689],
        ["testArena", 0.4, 0.424], ["rooftop", undefined, 0.424],
      ]) {
        applyRendererColorGrading(renderer, level, override);
        applyRendererColorGrading(renderer, level, override);
        expect(renderer.toneMapping).toBe(THREE.AgXToneMapping);
        expect(renderer.toneMappingExposure).toBe(expected);
      }
      expect(resolveArenaExposure("zanzibar")).toBe(0.528);
    } finally {
      dbg.tonemap = original;
    }
  });
});

describe("GFX-1A scene smoothing before Arcade", () => {
  it("preserves the last two WebGL passes across bloom changes", () => {
    const renderer = { getPixelRatio: () => 1, getSize: v => v.set(1280, 720) };
    const parts = createComposer(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    const { composer, fxaaPass, arcadePass, outputPass, bloomPass } = parts;
    for (const mode of ["display", "hdr", "display"]) {
      setBloomPipeline(parts, mode, { levelId: "classicRecord" });
      expect(composer.passes.at(-1)).toBe(arcadePass);
      expect(composer.passes.at(-2)).toBe(fxaaPass);
      expect(composer.passes.indexOf(outputPass) < composer.passes.indexOf(bloomPass)).toBe(mode === "display");
    }
    for (const p of composer.passes) p.dispose();
    composer.dispose();
  });

  it("reuses the WebGPU outputs and rebuilds only when FXAA changes", () => {
    const { composer, fxaaPass } = createWebGpuPipeline(
      { dispose: vi.fn() }, new THREE.Scene(), new THREE.PerspectiveCamera(), {
        width: 1280, height: 720, pixelRatio: 1, fxaaEnabled: false,
        bloomCfg: { strength: 0.25, radius: 0.67, threshold: 0.5 },
        bloomScale: 0.5, bloomStrengthMul: 1.2, bloomEnabled: true,
        arcadeCfg: { aberration: 0, scanlineDensity: 1, vignette: 0 }, arcadeEnabled: true,
      },
    );
    const pipeline = composer.pipeline;
    const plain = pipeline.outputNode;
    pipeline.needsUpdate = false;
    fxaaPass.enabled = false;
    expect(pipeline.needsUpdate).toBe(false);
    fxaaPass.enabled = true;
    const smooth = pipeline.outputNode;
    expect(smooth).not.toBe(plain);
    expect(pipeline.needsUpdate).toBe(true);
    fxaaPass.enabled = false;
    expect(pipeline.outputNode).toBe(plain);
    fxaaPass.enabled = true;
    expect(pipeline.outputNode).toBe(smooth);
    composer.dispose();
  });
});
