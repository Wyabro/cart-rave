// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import {
  activeLighting, aimReflections, ARENA_LIGHTING, installArenaLighting, lighting, movingLights,
  readArenaLights, reflectionCapture, supportsArenaLighting,
} from "../../src/graphics/arenaLighting.js";
import { ArenaLightingPass, syncArenaLighting } from "../../src/graphics/lightingPass.js";
import { installLightingShaders, reflectionUniforms } from "../../src/graphics/lightingShaders.js";
import { PROBE_COUNT, PROBE_VALUES, PROBE_VOLUMES, ProbeField } from "../../src/graphics/probeField.js";
import { createComposer } from "../../src/scene.js";
import { syncHighAO } from "../../src/highAmbientOcclusion.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { getDebugParams } from "../../src/utils/debugParams.js";
import { setLiveQualityStep, setSessionQualityTier } from "../../src/utils/qualityMode.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";

const dbg = getDebugParams();
const original = { ...dbg };
const cells = PROBE_COUNT.x * PROBE_COUNT.y * PROBE_COUNT.z;
const chunks = { ...THREE.ShaderChunk };
let composer, level;

beforeEach(() => {
  setSessionQualityTier("high");
  Object.assign(dbg, { ao: false, volumetrics: false, reflections: false, probes: false, ablate: new Set(), postmin: false });
});
afterEach(() => {
  level?.dispose();
  composer?.passes.forEach(pass => pass.dispose());
  composer?.dispose();
  composer = level = null;
  setLiveQualityStep(false);
  setSessionQualityTier(null);
  Object.assign(dbg, original);
});

function setup() {
  const renderer = { getPixelRatio: () => 1, getSize: v => v.set(1280, 720) };
  composer = createComposer(renderer, new THREE.Scene(), new THREE.PerspectiveCamera()).composer;
  return composer;
}
const lightingPass = () => composer.passes.find(pass => pass instanceof ArenaLightingPass);

async function install(id, scene = new THREE.Scene()) {
  level = { dispose: vi.fn() };
  await installArenaLighting(id, scene, level, () => []);
  return scene;
}

it("changes nothing when turned off", async () => {
  setup();
  const scene = await install("rooftop");
  expect(lightingPass()).toBeUndefined();
  expect(composer.renderTarget1.depthTexture).toBeNull();
  expect(scene.children).toHaveLength(0);
  expect(lighting.haze).toBeNull();
  expect(reflectionCapture("backrooms")).toBeNull();
  installLightingShaders();
  expect({ ...THREE.ShaderChunk }).toEqual(chunks);
});

it("draws after ambient occlusion and before bloom, on High only", () => {
  Object.assign(dbg, { ao: true, volumetrics: true });
  setup();
  const pass = lightingPass();
  expect(composer.passes[1].ao).toBeDefined();
  expect(composer.passes[2]).toBe(pass);

  syncHighAO(composer, "high", false);
  syncArenaLighting(composer, "high");
  expect(composer.passes[1]).toBe(pass);
  expect(composer.renderTarget1.depthTexture).toBeInstanceOf(THREE.DepthTexture);
  expect(composer.renderTarget2.depthTexture).toBeInstanceOf(THREE.DepthTexture);

  syncHighAO(composer, "high");
  syncArenaLighting(composer, "high");
  expect(composer.passes[2]).toBe(pass);

  syncHighAO(composer, "medium");
  syncArenaLighting(composer, "medium");
  expect(lightingPass()).toBeUndefined();
  expect(composer.renderTarget1.depthTexture).toBeNull();
  expect(supportsArenaLighting(QUALITY_KNOBS.medium)).toBe(false);
  expect(supportsArenaLighting(QUALITY_KNOBS.low)).toBe(false);
});

it("keeps ambient occlusion's depth when the lighting is removed", () => {
  Object.assign(dbg, { ao: true, volumetrics: true });
  setup();
  syncArenaLighting(composer, "high", false);
  expect(lightingPass()).toBeUndefined();
  expect(composer.passes[1].ao.depthTexture).toBe(composer.renderTarget1.depthTexture);
});

it("pauses the lighting on an automatic step and brings the painted beams back", () => {
  dbg.volumetrics = true;
  setup();
  const pass = lightingPass();
  const beam = new THREE.Mesh();
  beam.layers.disableAll();
  lighting.paintedBeams.push(beam);
  setLiveQualityStep(true);
  syncArenaLighting(composer, "medium");
  expect(lightingPass()).toBe(pass);
  expect(pass.enabled).toBe(false);
  expect(beam.layers.isEnabled(0)).toBe(true);
  syncArenaLighting(composer, "high");
  expect(pass.enabled).toBe(true);
  syncArenaLighting(composer, "medium");
  setLiveQualityStep(false);
  syncArenaLighting(composer, "medium");
  expect(lightingPass()).toBeUndefined();
  setLiveQualityStep(true);
  syncArenaLighting(composer, "high");
  expect(lightingPass()).toBeUndefined();
  lighting.paintedBeams = [];
});

it("skips drawing when no arena is loaded", () => {
  dbg.volumetrics = true;
  setup();
  const renderer = { setRenderTarget: vi.fn() };
  lightingPass().render(renderer, composer.writeBuffer, composer.readBuffer);
  expect(renderer.setRenderTarget).not.toHaveBeenCalled();
  expect(lightingPass().needsSwap).toBe(false);
});

it("clears every arena value on unload", async () => {
  Object.assign(dbg, { volumetrics: true, reflections: true });
  await install("backrooms");
  expect(activeLighting()).toEqual({ haze: true, gloss: true });
  settingsStore.setState({ fxPassEnabled: false });
  expect(activeLighting()).toEqual({ haze: false, gloss: false });
  settingsStore.setState({ fxPassEnabled: true });
  aimReflections("backrooms", 3);
  expect(reflectionUniforms.boxMin.w).toBe(1);
  expect(reflectionUniforms.diffuse.red.w).toBeGreaterThan(0);
  level.dispose();
  level = null;
  expect(activeLighting()).toEqual({ haze: false, gloss: false });
  expect(reflectionUniforms.boxMin.w).toBe(0);
  expect(reflectionUniforms.diffuse.red.w).toBe(0);
});

it("brings back the painted beams when Post-FX goes off", async () => {
  dbg.volumetrics = true;
  setup();
  const beam = new THREE.Mesh();
  beam.name = "classicSpotBeam_0";
  await install("classicRecord", new THREE.Scene().add(beam));
  beam.layers.disableAll();
  settingsStore.setState({ fxPassEnabled: false });
  try {
    lightingPass().render({}, composer.writeBuffer, composer.readBuffer);
    expect(beam.layers.test(new THREE.Layers())).toBe(true);
  } finally {
    settingsStore.setState({ fxPassEnabled: true });
  }
});

it("follows narrow lamps as they dim and leaves wide floodlights out", async () => {
  dbg.volumetrics = true;
  const scene = new THREE.Scene();
  const lamp = new THREE.SpotLight(0xffffff, 80, 0, Math.PI / 8);
  scene.add(lamp, new THREE.SpotLight(0xffffff, 80, 0, 1.2));
  await install("classicRecord", scene);
  expect(lighting.spots).toEqual([lamp]);
  readArenaLights();
  const full = lighting.beamColor[0].x;
  lamp.intensity = 40;
  readArenaLights();
  expect(lighting.beamColor[0].x).toBeCloseTo(full / 2);
  lamp.visible = false;
  readArenaLights();
  expect(lighting.beamColor[0].x).toBe(0);
});

it("has settings and a matching probe file for every arena", () => {
  expect(Object.keys(ARENA_LIGHTING).sort()).toEqual(Object.keys(PROBE_VOLUMES).sort());
  for (const id of Object.keys(PROBE_VOLUMES)) {
    const file = readFileSync(`src/graphics/probes/${id}.bin`);
    expect(file.byteLength).toBe(cells * PROBE_VALUES * 2);
  }
});

const volume = PROBE_VOLUMES.backrooms;
const flat = (field, x, y, z) => {
  const slab = z + 1, at = (x + PROBE_COUNT.x * (y + PROBE_COUNT.y * slab)) * 4 + 3;
  return THREE.DataUtils.fromHalfFloat(field.light.texture.image.data[at]);
};

it("adds nothing where the arena matches its centre, or on the deck", () => {
  const even = new ProbeField(volume, new Float32Array(cells * PROBE_VALUES).fill(0.4));
  expect(even.light.texture.image.data.every(value => value === 0)).toBe(true);
  const baked = new Float32Array(cells * PROBE_VALUES);
  baked.fill(1, 0, PROBE_COUNT.x * PROBE_COUNT.y * PROBE_VALUES * 4);
  const uneven = new ProbeField(volume, baked);
  expect(flat(uneven, 5, 2, 2)).toBe(1);
  expect(flat(uneven, 5, 0, 2)).toBe(0);
  expect(flat(uneven, 5, 2, 0)).toBe(0);
  expect(() => new ProbeField(volume, new Float32Array(3))).toThrow("wrong size");
});

it("lights nearby probes and restores them when the light moves on", () => {
  const field = new ProbeField(volume, null);
  const before = field.light.texture.image.data.slice();
  field.setMovingLights([{ x: 0, y: 1.5, z: 0, r: 1, g: 0, b: 0, radius: 8 }]);
  expect(flat(field, 6, 1, 6)).toBeGreaterThan(0.1);
  expect(flat(field, 1, 1, 1)).toBe(0);
  field.setMovingLights([]);
  expect(field.light.texture.image.data).toEqual(before);
});

it("ignores missing and hidden carts", () => {
  const cart = visible => ({ cartColor: 0xff00ff, mesh: { visible, position: new THREE.Vector3(1, 0, 2) } });
  const lights = movingLights(new THREE.Scene(), volume, () => [null, {}, cart(false), cart(true)]);
  expect(lights).toHaveLength(1);
  expect(lights[0]).toMatchObject({ x: 1, z: 2, g: 0 });
});

it("captures the arena for reflections on High and Ultra only", () => {
  dbg.reflections = true;
  for (const [tier, wanted] of [["low", false], ["medium", false], ["high-lite", false], ["high", true], ["ultra", true]]) {
    setSessionQualityTier(tier);
    expect(Boolean(reflectionCapture("backrooms")), tier).toBe(wanted);
  }
});

it("downloads light probes when a match first reaches High", async () => {
  dbg.probes = true;
  setSessionQualityTier("medium");
  const file = readFileSync("src/graphics/probes/backrooms.bin");
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) }));
  vi.stubGlobal("fetch", fetch);
  try {
    const scene = await install("backrooms");
    level.update(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(scene.children).toHaveLength(0);

    level.applyQualityTier(QUALITY_KNOBS.high);
    // The light joins at once, so shaders do not compile twice.
    expect(scene.children).toHaveLength(1);
    const { data } = scene.children[0].texture.image;
    expect(data.every(value => value === 0)).toBe(true);
    await vi.waitFor(() => expect(data.some(value => value !== 0)).toBe(true));

    level.applyQualityTier(QUALITY_KNOBS["high-lite"]);
    expect(scene.children).toHaveLength(0);
    level.applyQualityTier(QUALITY_KNOBS.ultra);
    expect(scene.children).toHaveLength(1);
    const probe = scene.children[0];
    const bounds = probe.boundingBox.clone();
    setLiveQualityStep(true);
    for (const tier of ["high-lite", "medium", "low"]) {
      level.applyQualityTier(QUALITY_KNOBS[tier]);
      expect(probe.parent).toBe(scene);
      expect(probe.boundingBox.isEmpty()).toBe(true);
    }
    level.applyQualityTier(QUALITY_KNOBS.high);
    expect(probe.boundingBox.equals(bounds)).toBe(true);
    setLiveQualityStep(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    level.dispose();
    level = null;
    expect(scene.children).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

// Runs last: the patch stays in place for the rest of this file.
it("still finds its place in Three's shaders", () => {
  Object.assign(dbg, { reflections: true, probes: true });
  installLightingShaders();
  const environment = THREE.ShaderChunk.envmap_physical_pars_fragment;
  expect(environment).toContain("arenaReflection( transformDirection");
  // Without the probe grid, tiers below High compile Three's own code.
  expect(environment.startsWith("#if NUM_LIGHT_PROBE_GRIDS > 0\n")).toBe(true);
  expect(environment.endsWith(`\n#else\n${chunks.envmap_physical_pars_fragment}\n#endif`)).toBe(true);
  expect(THREE.ShaderChunk.lights_fragment_begin).toContain("! defined( USE_LIGHTMAP )");
  expect(THREE.ShaderChunk.lights_fragment_begin).toContain("RE_IndirectSpecular");
  expect(THREE.ShaderLib.physical.uniforms.arenaBoxMin.value).toBe(reflectionUniforms.boxMin);
});

it("shares both depth textures until the last pass leaves", () => {
  dbg.volumetrics = true;
  setup();
  const targets = [composer.renderTarget1, composer.renderTarget2];
  const depths = targets.map(t => t.depthTexture);
  const disposed = depths.map(depth => vi.spyOn(depth, "dispose"));
  dbg.ao = true;
  syncHighAO(composer, "high");
  expect(composer.passes[1].ao.depthTexture).toBe(depths[0]);
  syncHighAO(composer, "medium");
  targets.forEach((target, i) => {
    expect(target.depthTexture).toBe(depths[i]);
    expect(disposed[i]).not.toHaveBeenCalled();
  });
  syncArenaLighting(composer, "medium");
  targets.forEach((target, i) => {
    expect(target.depthTexture).toBeNull();
    expect(disposed[i]).toHaveBeenCalledOnce();
  });
});

it("restores autoClear if a lighting draw throws", async () => {
  dbg.volumetrics = true;
  setup();
  await install("backrooms");
  const renderer = { autoClear: true, setRenderTarget() { throw Error("draw failed"); } };
  expect(() => lightingPass().render(renderer, composer.writeBuffer, composer.readBuffer)).toThrow("draw failed");
  expect(renderer.autoClear).toBe(true);
});

it("releases probes and lighting when unloaded during the initial fetch", async () => {
  Object.assign(dbg, { probes: true, volumetrics: true });
  const { promise, resolve } = Promise.withResolvers();
  const fetch = vi.fn(() => promise);
  vi.stubGlobal("fetch", fetch);
  const scene = new THREE.Scene();
  const pending = install("backrooms", scene);
  try {
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const dispose = vi.spyOn(scene.children[0], "dispose");
    level.dispose();
    level = null;
    expect(dispose).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
  } finally {
    resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(cells * PROBE_VALUES * 2) });
    await pending;
    vi.unstubAllGlobals();
  }
  expect(lighting.arena).toBeNull();
});

it("skips empty WebGPU buffers without infinite pixel sizes", async () => {
  dbg.volumetrics = true;
  await install("backrooms");
  const { arenaLighting } = await import("../../src/webgpu/lightingTsl.js");
  const pass = arenaLighting(null, null, new THREE.PerspectiveCamera());
  try {
    for (const [w, h] of [[0, 0], [0, 720], [1280, 0]]) {
      pass.updateBefore({ renderer: { getDrawingBufferSize: v => v.set(w, h) } });
      expect(pass.pixel.value.toArray()).toEqual([1 / (w || 1), 1 / (h || 1)]);
    }
  } finally {
    pass.dispose();
  }
});
