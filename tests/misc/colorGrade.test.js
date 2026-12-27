// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { applyArcadeColorGrade, applyRendererColorGrading, createComposer, resolveArenaExposure, resolveColorGrade, setBloomPipeline } from "../../src/scene.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";
import { getDebugParams } from "../../src/utils/debugParams.js";
import { createWebGpuPipeline } from "../../src/webgpu/webgpuBackend.js";

describe("GFX-1A shared color grading", () => {
  it("defaults auto to AgX (1.06x) and keeps explicit ACES exposure unchanged", () => {
    for (const choice of ["auto", "agx"]) {
      expect(resolveColorGrade(choice, 0.528)).toEqual({
        toneMapping: THREE.AgXToneMapping, toneMappingExposure: 0.56,
      });
    }
    expect(resolveColorGrade("aces", 0.528)).toEqual({
      toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.528,
    });
  });

  it("applies AgX compensation once when entering, repeating and leaving previews", () => {
    const dbg = getDebugParams();
    const original = dbg.tonemap;
    const renderer = {};
    try {
      dbg.tonemap = "agx";
      for (const [level, override, expected] of [
        [undefined, undefined, 0.424], ["classicRecord", undefined, 0.485],
        ["backrooms", undefined, 0.498], ["zanzibar", undefined, 0.56],
        ["slickrockDivide", undefined, 0.71], ["lastCheckout", undefined, 0.439],
        ["testArena", 0.65, 0.689],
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

describe("CINE-01 driving camera looks", () => {
  it.each(["webgl", "webgpu"])("resets the grade and bloom on every %s arena change", (backend) => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const parts = backend === "webgl"
      ? createComposer({ getPixelRatio: () => 1, getSize: v => v.set(1280, 720) }, scene, camera)
      : createWebGpuPipeline({ dispose: vi.fn() }, scene, camera, {
        width: 1280, height: 720, pixelRatio: 1, fxaaEnabled: false,
        bloomCfg: { strength: 0.25, radius: 0.67, threshold: 0.5 },
        bloomScale: 0.5, bloomStrengthMul: 1.2, bloomEnabled: true,
        arcadeCfg: { aberration: 0, scanlineDensity: 1, vignette: 0 }, arcadeEnabled: true,
      });
    const u = parts.arcadePass.uniforms;
    const params = getDebugParams();
    const originalGrade = params.nightGrade;
    const originalSundial = params.sundialGrade;
    const originalRedRock = params.redRockGrade;
    const originalCheckout = params.checkoutGrade;
    const originalRave = params.raveGrade;
    const originalStorerooms = params.storeroomsGrade;
    function checkTint(shadows, highlights) {
      for (const t of [0, 0.25, 0.5, 1]) {
        const tint = u.uGradeShadows.value.clone().addScaledVector(u.uGradeTintDelta.value, t);
        tint.toArray().forEach((v, i) => {
          expect(v).toBeCloseTo(shadows[i] * (1 - t) + highlights[i] * t, 10);
        });
      }
    }
    function checkCurve([contrast, lift, midtones, saturation]) {
      const [slope, shadowLift, offset, sat] = u.uGradeCurve.value.toArray();
      expect([shadowLift, sat]).toEqual([lift, saturation]);
      for (const y of [0, 0.18, 0.36, 0.75, 1]) {
        expect(y * slope + offset).toBeCloseTo(4 * ((y - 0.36) * contrast + midtones), 10);
      }
    }
    try {
      const scale = parts.bloomPass.userData.bloomScale < 1 ? 1.2 : 1;
      for (const [id, exposure, bloom, curve] of [
        ["classicRecord", 0.4578, 0.3914, [0.17, 0.044, 0.03, 1.09]],
        ["rooftop", 0.4, 0.32, null],
        ["slickrockDivide", 0.6695, 0.117, [0.215, 0.014, 0.001, 1.09]],
        ["backrooms", 0.47, 0.42, null],
        ["lastCheckout", 0.414, 0.096, [0.205, 0.02, 0.006, 1.11]],
        ["testArena", 0.4, 0.2, null],
        ["classicRecord", 0.4578, 0.3914, [0.17, 0.044, 0.03, 1.09]],
        ["zanzibar", 0.528, 0.24, null],
      ]) {
        applyArcadeColorGrade(parts.arcadePass, id, "medium");
        setBloomPipeline(parts, "hdr", { levelId: id });
        expect(resolveArenaExposure(id)).toBe(exposure);
        expect(parts.bloomPass.strength).toBeCloseTo(bloom * scale, 6);
        checkCurve(curve ?? [0, 0, 0, 1]);
        expect(u.uGradeShadows.value.length() > 0).toBe(Boolean(curve));
        expect(u.uGradeTintEnabled.value).toBe(curve ? 1 : 0);
        expect(u.uGradeTintDelta.value.length() > 0).toBe(Boolean(curve));
      }
      for (const [id, original, approved] of [
        ["rooftop", 0, 0.64], ["zanzibar", 0, 0.72], ["backrooms", 0, 0.5],
        ["classicRecord", 0.68, 0.9], ["lastCheckout", 0.82, 0.72], ["slickrockDivide", 0.86, 0.76],
      ]) {
        for (const tier of ["high", "medium", "ultra", "high-lite", "low"]) {
          applyArcadeColorGrade(parts.arcadePass, id, tier);
          expect(u.uGradeCurve.value.x).toBeCloseTo(["high", "ultra"].includes(tier) ? approved : original);
        }
      }
      params.storeroomsGrade = true;
      applyArcadeColorGrade(parts.arcadePass, "backrooms");
      checkCurve([0.125, 0.028, 0.005, 0.965]);
      checkTint([0, 0, 0], [0, 0, 0]);
      expect(u.uGradeTintEnabled.value).toBe(0);
      params.raveGrade = true;
      applyArcadeColorGrade(parts.arcadePass, "classicRecord");
      expect(u.uGradeTintEnabled.value).toBe(1);
      checkCurve([0.225, 0.026, 0.021, 1.12]);
      checkTint([0.012, -0.003, 0.047], [-0.006, 0.035, 0.045]);
      params.storeroomsGrade = false;
      params.redRockGrade = true;
      applyArcadeColorGrade(parts.arcadePass, "slickrockDivide");
      checkCurve([0.19, 0.024, 0.004, 1.065]);
      checkTint([-0.035, 0.012, 0.063], [0.058, 0.006, -0.025]);
      params.checkoutGrade = false;
      applyArcadeColorGrade(parts.arcadePass, "lastCheckout");
      checkTint([-0.049, 0.015, 0.045], [0.042, 0.013, -0.035]);
      params.checkoutGrade = true;
      applyArcadeColorGrade(parts.arcadePass, "lastCheckout");
      checkCurve([0.18, 0.032, 0.024, 1.075]);
      checkTint([-0.028, 0.018, 0.065], [0.033, 0.008, -0.009]);
      params.nightGrade = false;
      params.sundialGrade = true;
      applyArcadeColorGrade(parts.arcadePass, "zanzibar");
      checkCurve([0.18, 0.014, 0.008, 1.115]);
      checkTint([-0.012, 0.003, 0.025], [0.051, 0.022, -0.044]);
      applyArcadeColorGrade(parts.arcadePass, "rooftop");
      expect(u.uGradeCurve.value.toArray()).toEqual([0, 0, 0, 1]);
      params.nightGrade = true;
      applyArcadeColorGrade(parts.arcadePass, "rooftop");
      checkCurve([0.16, 0.024, 0.015, 1.075]);
      applyArcadeColorGrade(parts.arcadePass, "backrooms");
      expect(u.uGradeCurve.value.toArray()).toEqual([0, 0, 0, 1]);
    } finally {
      params.nightGrade = originalGrade;
      params.sundialGrade = originalSundial;
      params.redRockGrade = originalRedRock;
      params.checkoutGrade = originalCheckout;
      params.raveGrade = originalRave;
      params.storeroomsGrade = originalStorerooms;
      if (backend === "webgl") for (const pass of parts.composer.passes) pass.dispose();
      parts.composer.dispose();
    }
  });
});

describe("GFX-1B automatic bloom", () => {
  it("switches with the tier and keeps a display override", () => {
    const renderer = { getPixelRatio: () => 1, getSize: v => v.set(1280, 720) };
    const parts = createComposer(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    try {
      for (const tier of ["high", "medium", "high-lite", "low", "ultra"]) {
        setSessionQualityTier(tier);
        for (const levelId of ["classicRecord", "zanzibar", "backrooms", "rooftop", "slickrockDivide", "slickrock"]) {
          setBloomPipeline(parts, "auto", { levelId });
          const hdr = ["high", "ultra"].includes(tier) && ["classicRecord", "zanzibar", "rooftop", "slickrockDivide", "backrooms"].includes(levelId);
          expect(parts.bloomPass.userData.bloomPipelineMode).toBe(hdr ? "hdr" : "display");
        }
      }
      setBloomPipeline(parts, "display", { levelId: "classicRecord" });
      expect(parts.bloomPass.userData.bloomPipelineMode).toBe("display");
    } finally {
      setSessionQualityTier(null);
      for (const pass of parts.composer.passes) pass.dispose();
      parts.composer.dispose();
    }
  });
});

describe("GFX-1A scene smoothing before Arcade", () => {
  it("preserves the last two WebGL passes across bloom changes", () => {
    const renderer = { getPixelRatio: () => 1, getSize: v => v.set(1280, 720) };
    const parts = createComposer(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    const { composer, fxaaPass, arcadePass, outputPass, bloomPass } = parts;
    // Guard against a Three.js shader update silently removing the NaN check.
    expect(bloomPass.materialHighPassFilter.fragmentShader).toMatch(
      /floatBitsToUint[\s\S]+0x7f800000u[\s\S]+return;[\s\S]+float v = luminance/,
    );
    for (const mode of ["display", "hdr", "display"]) {
      const previous = bloomPass.renderTargetBright;
      const dispose = vi.spyOn(previous, "dispose");
      setBloomPipeline(parts, mode, { levelId: "classicRecord" });
      expect(dispose).toHaveBeenCalledTimes(previous === bloomPass.renderTargetBright ? 0 : 1);
      expect(bloomPass.renderTargetBright.texture.type).toBe(mode === "hdr" ? THREE.HalfFloatType : THREE.UnsignedByteType);
      dispose.mockRestore();
      bloomPass.setSize(960, 540);
      expect(bloomPass.renderTargetBright.width).toBe(480);
      expect(bloomPass.compositeMaterial.uniforms.blurTexture1.value).toBe(bloomPass.renderTargetsVertical[0].texture);
      expect(composer.passes.at(-1)).toBe(arcadePass);
      expect(composer.passes.at(-2)).toBe(fxaaPass);
      expect(composer.passes.indexOf(outputPass) < composer.passes.indexOf(bloomPass)).toBe(mode === "display");
    }
    for (const p of composer.passes) p.dispose();
    composer.dispose();
  });

  it("reuses the WebGPU outputs and rebuilds only when FXAA changes", () => {
    const parts = createWebGpuPipeline(
      { dispose: vi.fn() }, new THREE.Scene(), new THREE.PerspectiveCamera(), {
        width: 1280, height: 720, pixelRatio: 1, fxaaEnabled: false,
        bloomCfg: { strength: 0.25, radius: 0.67, threshold: 0.5 },
        bloomScale: 0.5, bloomStrengthMul: 1.2, bloomEnabled: true,
        arcadeCfg: { aberration: 0, scanlineDensity: 1, vignette: 0 }, arcadeEnabled: true,
      },
    );
    const { composer, fxaaPass, bloomPass } = parts;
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
    setBloomPipeline(parts, "hdr", { levelId: "classicRecord" });
    const hdr = pipeline.outputNode;
    expect(hdr).not.toBe(smooth);
    expect(pipeline.outputColorTransform).toBe(false);
    expect(bloomPass.threshold).toBe(1.05);
    setBloomPipeline(parts, "hdr", { levelId: "zanzibar" });
    expect(pipeline.outputNode).toBe(hdr);
    expect(bloomPass.threshold).toBe(1.2);
    expect(bloomPass.highPassUniforms.smoothWidth.value).toBe(0.25);
    for (const [levelId, threshold] of [["rooftop", 1.05], ["slickrockDivide", 1.2], ["backrooms", 1.12]]) {
      setBloomPipeline(parts, "hdr", { levelId });
      expect(pipeline.outputNode).toBe(hdr);
      expect(bloomPass.threshold).toBe(threshold);
      setBloomPipeline(parts, "display", { levelId });
      expect(pipeline.outputNode).toBe(smooth);
      expect(bloomPass.threshold).toBe({ rooftop: 0.5, slickrockDivide: 0.89, backrooms: 0.62 }[levelId]);
    }
    for (const levelId of ["testArena", "slickrock", "lastCheckout"]) {
      setBloomPipeline(parts, "hdr", { levelId });
      expect(pipeline.outputNode).toBe(smooth);
      expect(pipeline.outputColorTransform).toBe(false);
    }
    composer.dispose();
  });
});
