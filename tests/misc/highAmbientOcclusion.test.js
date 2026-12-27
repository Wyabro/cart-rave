// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { createComposer, setBloomPipeline } from "../../src/scene.js";
import { syncHighAO } from "../../src/highAmbientOcclusion.js";
import { getDebugParams } from "../../src/utils/debugParams.js";
import { setLiveQualityStep, setSessionQualityTier } from "../../src/utils/qualityMode.js";

const dbg = getDebugParams();
const original = { ao: dbg.ao, ablate: dbg.ablate, postmin: dbg.postmin };
let parts;
beforeEach(() => {
  setSessionQualityTier("high");
  Object.assign(dbg, { ao: true, ablate: new Set(), postmin: false });
});
afterEach(() => {
  if (parts) {
    for (const pass of parts.composer.passes) pass.dispose();
    parts.composer.dispose();
    parts = null;
  }
  setSessionQualityTier(null);
  Object.assign(dbg, original);
});

function setup() {
  const renderer = { getPixelRatio: () => 1, getSize: v => v.set(1280, 720) };
  parts = createComposer(renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
  return parts.composer;
}

it("keeps the opted-out WebGL path free of AO and depth textures", () => {
  Object.assign(dbg, { ao: false, volumetrics: false, reflections: false });
  const composer = setup();
  expect(composer.passes.some(p => p.ao)).toBe(false);
  expect(composer.readBuffer.depthTexture).toBeNull();
  expect(composer.writeBuffer.depthTexture).toBeNull();
});

it("uses scene depth and half resolution before both bloom orders", () => {
  const composer = setup();
  const pass = composer.passes[1];
  for (const target of [pass.ao.gtaoRenderTarget, pass.ao.pdRenderTarget]) {
    expect(target.texture.format).toBe(THREE.RedFormat);
    expect(target.texture.type).toBe(THREE.HalfFloatType);
  }
  expect(pass.ao.pdMaterial.defines.SAMPLE_LUMINANCE).toBe("a.r");
  expect(pass.ao.normalRenderTarget).toBeUndefined();
  expect(pass.ao.depthTexture).toBe(composer.renderTarget1.depthTexture);
  expect(composer.renderTarget2.depthTexture).toBeInstanceOf(THREE.DepthTexture);
  for (const mode of ["display", "hdr"]) {
    setBloomPipeline(parts, mode, { levelId: "rooftop" });
    expect(composer.passes[1]).toBe(pass);
  }
  composer.setSize(1237, 721);
  expect([pass.ao.width, pass.ao.height]).toEqual([619, 361]);
  const render = vi.spyOn(pass.ao, "render").mockImplementation(() => {});
  const renderer = { setRenderTarget: vi.fn(), render: vi.fn() };
  for (let i = 0; i < 2; i++) {
    composer.swapBuffers();
    pass.render(renderer, composer.writeBuffer, composer.readBuffer);
    const depth = composer.readBuffer.depthTexture;
    expect(pass.ao.gtaoMaterial.uniforms.tDepth.value).toBe(depth);
    expect(pass.ao.pdMaterial.uniforms.tDepth.value).toBe(depth);
    expect(pass.uniforms.tDepth.value).toBe(depth);
  }
  expect(render).toHaveBeenCalledTimes(2);
});

it("releases AO and both depth attachments on tier or post FX changes", () => {
  const composer = setup();
  for (const tier of ["medium", "high-lite", "ultra", "low", "high"]) {
    syncHighAO(composer, "high");
    syncHighAO(composer, "high");
    expect(composer.passes.filter(p => p.ao)).toHaveLength(1);
    const dispose = vi.spyOn(composer.passes[1].ao, "dispose");
    syncHighAO(composer, tier, tier !== "high");
    expect(dispose).toHaveBeenCalledOnce();
    expect(composer.passes.some(p => p.ao)).toBe(false);
    expect(composer.readBuffer.depthTexture).toBeNull();
    expect(composer.writeBuffer.depthTexture).toBeNull();
  }
});

it.each(["ao", "gtao", "all", "postmin"])("respects %s on re-enable", flag => {
  if (flag === "postmin") dbg.postmin = true;
  else dbg.ablate.add(flag);
  const composer = setup();
  syncHighAO(composer, "high", true);
  expect(composer.passes.some(p => p.ao)).toBe(false);
});

it("pauses AO on an automatic step and removes it at the next covered rebuild", () => {
  const composer = setup();
  const pass = composer.passes[1];
  try {
    setLiveQualityStep(true);
    syncHighAO(composer, "medium");
    expect(composer.passes[1]).toBe(pass);
    expect(pass.enabled).toBe(false);
    syncHighAO(composer, "high");
    expect(pass.enabled).toBe(true);
    syncHighAO(composer, "medium");
    setLiveQualityStep(false);
    syncHighAO(composer, "medium");
    expect(composer.passes).not.toContain(pass);
    setLiveQualityStep(true);
    syncHighAO(composer, "high");
    expect(composer.passes.some(p => p.ao)).toBe(false);
  } finally {
    setLiveQualityStep(false);
  }
});
