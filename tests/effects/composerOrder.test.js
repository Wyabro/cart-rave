// @vitest-environment happy-dom
// composerOrder.test.js — COMPOSER-ORDER-1: pin EffectComposer pass order across both
// bloom pipelines (?bloompipe=display / ?bloompipe=hdr) AND Low-tier composerBypass in
// both normal and round-start rendering branches (with renderer tone mapping verified).

import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { CONFIG } from "../../src/config.js";
import {
  applyRendererColorGrading,
  createComposer,
  isComposerBypassActive,
  setBloomPipeline,
  setComposerBypassActive,
} from "../../src/scene.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";
import { getDebugParams } from "../../src/utils/debugParams.js";
import { armRoundStartRenderProbe, updateVisualsAndEffects } from "../../src/frameVisuals.js";

function makeMockRenderer() {
  return /** @type {any} */ ({
    getPixelRatio: () => 1,
    getSize: (v) => v.set(1280, 720),
    render: vi.fn(),
    toneMapping: THREE.NoToneMapping,
    toneMappingExposure: 1,
  });
}

function makeFrameDeps(rendererRender, composerRender) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  return {
    scene,
    camera,
    deps: {
      CONFIG,
      isHost: () => true,
      getLocalSlotIndex: () => 0,
      getAllCarts: () => [],
      getRoundState: () => ({ phase: "running", isSuddenDeath: false }),
      getNetSlots: () => [],
      getRoundScores: () => [],
      getYouConnId: () => "me",
      isMenuVisible: () => false,
      colorHexForSlot: () => 0,
      netTargetPosScratch: new THREE.Vector3(),
      cartLinvelScratch: new THREE.Vector3(),
      cartAngvelScratch: new THREE.Vector3(),
      scene,
      camera,
      updateCartVisuals() {},
      positionNameLabels() {},
      HUD: { update() {} },
      composer: {
        render: composerRender,
        renderer: { render: rendererRender },
      },
      labelRenderer: { render: vi.fn() },
      canvas: { style: {} },
    },
    frame: { now: 100, dt: 1 / 60, physicsAlpha: 0.5 },
  };
}

const initialBypass = isComposerBypassActive();

afterEach(() => {
  setComposerBypassActive(initialBypass);
  armRoundStartRenderProbe(0);
  vi.restoreAllMocks();
});

describe("COMPOSER-ORDER-1: QUALITY_KNOBS composerBypass matrix", () => {
  it("enables composerBypass only on low and disables it on medium, high, high-lite, and ultra", () => {
    expect(Object.keys(QUALITY_KNOBS).sort()).toEqual([
      "high",
      "high-lite",
      "low",
      "medium",
      "ultra",
    ]);
    expect(QUALITY_KNOBS.low.composerBypass).toBe(true);
    expect(QUALITY_KNOBS.low.postFx).toBe(false);

    for (const tier of ["medium", "high", "high-lite", "ultra"]) {
      expect(QUALITY_KNOBS[tier].composerBypass).toBe(false);
      expect(QUALITY_KNOBS[tier].postFx).toBe(true);
    }
  });
});

describe("COMPOSER-ORDER-1: EffectComposer pass order across both bloom pipelines", () => {
  it("orders display bloom as RenderPass → OutputPass → UnrealBloomPass → FXAA → Arcade", () => {
    const dbg = getDebugParams();
    const prevBloomPipe = dbg.bloomPipe;
    try {
      dbg.bloomPipe = "display";
      const parts = createComposer(makeMockRenderer(), new THREE.Scene(), new THREE.PerspectiveCamera());
      const { passes } = parts.composer;

      expect(passes).toHaveLength(5);
      expect(passes[0]).toBeInstanceOf(RenderPass);
      expect(passes[1]).toBe(parts.outputPass);
      expect(passes[1]).toBeInstanceOf(OutputPass);
      expect(passes[2]).toBe(parts.bloomPass);
      expect(passes[2]).toBeInstanceOf(UnrealBloomPass);
      expect(passes[3]).toBe(parts.fxaaPass);
      expect(passes[3]).toBeInstanceOf(ShaderPass);
      expect(passes[4]).toBe(parts.arcadePass);
      expect(passes[4]).toBeInstanceOf(ShaderPass);
    } finally {
      dbg.bloomPipe = prevBloomPipe;
    }
  });

  it("orders HDR bloom as RenderPass → UnrealBloomPass → OutputPass → FXAA → Arcade", () => {
    const dbg = getDebugParams();
    const prevBloomPipe = dbg.bloomPipe;
    const prevLevel = dbg.level;
    try {
      dbg.bloomPipe = "hdr";
      dbg.level = "classicRecord";
      const parts = createComposer(makeMockRenderer(), new THREE.Scene(), new THREE.PerspectiveCamera());
      const { passes } = parts.composer;

      expect(passes).toHaveLength(5);
      expect(passes[0]).toBeInstanceOf(RenderPass);
      expect(passes[1]).toBe(parts.bloomPass);
      expect(passes[1]).toBeInstanceOf(UnrealBloomPass);
      expect(passes[2]).toBe(parts.outputPass);
      expect(passes[2]).toBeInstanceOf(OutputPass);
      expect(passes[3]).toBe(parts.fxaaPass);
      expect(passes[4]).toBe(parts.arcadePass);
    } finally {
      dbg.bloomPipe = prevBloomPipe;
      dbg.level = prevLevel;
    }
  });

  it("preserves OutputPass before FXAA and Arcade when setBloomPipeline swaps hdr ↔ display", () => {
    const dbg = getDebugParams();
    const prevBloomPipe = dbg.bloomPipe;
    try {
      dbg.bloomPipe = "display";
      const parts = createComposer(makeMockRenderer(), new THREE.Scene(), new THREE.PerspectiveCamera());

      setBloomPipeline(parts, "hdr", { levelId: "classicRecord" });
      expect(parts.composer.passes).toEqual([
        parts.composer.passes[0],
        parts.bloomPass,
        parts.outputPass,
        parts.fxaaPass,
        parts.arcadePass,
      ]);

      setBloomPipeline(parts, "display", { levelId: "classicRecord" });
      expect(parts.composer.passes).toEqual([
        parts.composer.passes[0],
        parts.outputPass,
        parts.bloomPass,
        parts.fxaaPass,
        parts.arcadePass,
      ]);
    } finally {
      dbg.bloomPipe = prevBloomPipe;
    }
  });
});

describe("COMPOSER-ORDER-1: Low composerBypass and renderer tone mapping in frame loop", () => {
  it.each([
    { label: "normal render branch", roundStartFrames: 0 },
    { label: "round-start render branch", roundStartFrames: 1 },
  ])("bypasses EffectComposer and renders directly on Low ($label)", ({ roundStartFrames }) => {
    const rendererRender = vi.fn();
    const composerRender = vi.fn();
    const { deps, frame, scene, camera } = makeFrameDeps(rendererRender, composerRender);

    setComposerBypassActive(QUALITY_KNOBS.low.composerBypass);
    expect(isComposerBypassActive()).toBe(true);
    armRoundStartRenderProbe(roundStartFrames);

    updateVisualsAndEffects(deps, frame);

    expect(rendererRender).toHaveBeenCalledTimes(1);
    expect(rendererRender).toHaveBeenCalledWith(scene, camera);
    expect(composerRender).not.toHaveBeenCalled();
  });

  it.each([
    { label: "normal render branch", roundStartFrames: 0 },
    { label: "round-start render branch", roundStartFrames: 1 },
  ])("uses EffectComposer when composerBypass is inactive ($label)", ({ roundStartFrames }) => {
    const rendererRender = vi.fn();
    const composerRender = vi.fn();
    const { deps, frame } = makeFrameDeps(rendererRender, composerRender);

    setComposerBypassActive(QUALITY_KNOBS["high-lite"].composerBypass);
    expect(isComposerBypassActive()).toBe(false);
    armRoundStartRenderProbe(roundStartFrames);

    updateVisualsAndEffects(deps, frame);

    expect(composerRender).toHaveBeenCalledTimes(1);
    expect(rendererRender).not.toHaveBeenCalled();
  });

  it("configures renderer toneMapping and exposure so Low direct-render path tone-maps natively", () => {
    const renderer = makeMockRenderer();
    applyRendererColorGrading(renderer, "classicRecord");

    expect(renderer.toneMapping).not.toBe(THREE.NoToneMapping);
    expect([THREE.ACESFilmicToneMapping, THREE.AgXToneMapping]).toContain(renderer.toneMapping);
    expect(renderer.toneMappingExposure).toBeGreaterThan(0);
  });
});
