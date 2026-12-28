// @vitest-environment happy-dom
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOTION_BLUR, MotionBlurState, driveMotionBlur, syncMotionBlur, wantsMotionBlur } from "../../src/graphics/motionBlur.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { STORAGE_KEYS } from "../../src/utils/storage.js";

const camera = () => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  c.position.set(0, 4, 10);
  return c;
};
const cart = (x = 0, z = 0) => ({ mesh: { position: new THREE.Vector3(x, 1, z), visible: true } });

/** Drives forward at a steady speed and returns the state after the given time. */
function drive(fps, { seconds = 1.5, speed = 25, intensity = 1, ...extra } = {}) {
  const state = new MotionBlurState(), view = camera();
  for (let i = 0; i <= seconds * fps; i += 1) {
    view.position.z = 10 - speed * i / fps;
    state.update(view, { now: 1000 + i * 1000 / fps, active: true, focus: 0, carts: [cart()], ...extra }, intensity);
  }
  return { state, view };
}
/** Image motion of a point 20 m ahead and 5 m aside, times the blur scale. */
function smear({ state, view }) {
  const clip = new THREE.Vector4(5, 0, view.position.z - 20, 1).applyMatrix4(view.matrixWorldInverse).applyMatrix4(view.projectionMatrix);
  const x = clip.x / clip.w;
  const last = clip.divideScalar(clip.w).applyMatrix4(state.travel);
  return Math.abs(x - last.x / last.w) * state.scale;
}

describe("motion blur length", () => {
  it("matches across frame rates", () => {
    const at60 = smear(drive(60));
    expect(at60).toBeGreaterThan(0.001);
    for (const fps of [30, 120, 144, 240]) expect(smear(drive(fps)) / at60).toBeCloseTo(1, 1);
  });

  it("grows with boost, drift and impacts, up to the limit", () => {
    const plain = smear(drive(60));
    expect(smear(drive(60, { boost: true }))).toBeGreaterThan(plain * 2);
    expect(smear(drive(60, { drift: 1 }))).toBeGreaterThan(plain * 1.8);
    expect(smear(drive(60, { impact: 1 }))).toBeGreaterThan(plain * 2);
    const all = drive(60, { boost: true, drift: 1, impact: 1 }).state;
    expect(all.scale / 60).toBeLessThanOrEqual(MOTION_BLUR.max + 1e-6);
  });

  it("follows intensity and draws nothing at zero", () => {
    expect(smear(drive(60, { intensity: 0.5 })) / smear(drive(60))).toBeCloseTo(0.5, 3);
    expect(drive(60, { intensity: 0 }).state.scale).toBe(0);
  });

  it("keeps stalled boosts sharp, opens the shutter with cart speed and retains impact blur", () => {
    // Hold camera travel constant to isolate the cart-speed contribution.
    const exposure = pace => drive(60, { boost: true, drift: 0.35, pace }).state.scale;
    expect(exposure(0)).toBe(0);
    expect(exposure(0.5)).toBeCloseTo(exposure(1) / 2, 6);
    expect(exposure(2)).toBe(exposure(1));
    expect(drive(60, { pace: 0, impact: 0.5 }).state.scale).toBeGreaterThan(0);
  });

  it("keeps camera turning out of the travel motion", () => {
    const { state, view } = drive(60, { speed: 0 });
    view.rotation.y += 0.03;
    state.update(view, { now: state.lastAt + 1000 / 60, active: true, focus: 0, carts: [] }, 1);
    const still = new THREE.Matrix4(), off = m => Math.max(...m.elements.map((v, i) => Math.abs(v - still.elements[i])));
    expect(off(state.travel)).toBeLessThan(1e-4);
    expect(off(state.full)).toBeGreaterThan(0.01);
  });
});

describe("motion blur resets", () => {
  const next = (state, view, ms = 1000 / 60, extra = {}) =>
    state.update(view, { now: state.lastAt + ms, active: true, focus: 0, carts: [cart()], ...extra }, 1);

  it.each([
    ["teleport", view => { view.position.x += 12; }, 1000 / 60],
    ["snap turn", view => { view.rotation.y += 1; }, 1000 / 60],
    ["lens change", view => { view.fov += 20; view.updateProjectionMatrix(); }, 1000 / 60],
    ["aspect resize", view => { view.aspect = 4 / 3; view.updateProjectionMatrix(); }, 1000 / 60],
    ["long stall", () => {}, 400],
    ["repeated frame", () => {}, 0],
  ])("draws a sharp frame after a %s, then eases back in", (_, change, ms) => {
    const { state, view } = drive(60, { boost: true });
    const before = state.scale;
    change(view);
    next(state, view, ms);
    expect(state.scale).toBe(0);
    next(state, view);
    expect(state.scale).toBeGreaterThan(0);
    expect(state.scale).toBeLessThan(before / 4);
  });

  it("stays sharp outside driving frames and for the first one after them", () => {
    const { state, view } = drive(60);
    state.update(view, null, 1);
    expect(state.scale).toBe(0);
    state.update(view, { now: 9000, active: true, focus: 0, carts: [] }, 1);
    expect(state.scale).toBe(0);
  });

  it("marks the followed cart, steady rivals and just-respawned rivals", () => {
    const { state, view } = drive(60, { speed: 0 });
    const carts = [cart(), cart(3), null, { mesh: { position: new THREE.Vector3(), visible: false } }];
    next(state, view, 16, { carts });
    expect(state.carts.map(c => c.w)).toEqual([2, 0, 0, 0]);
    next(state, view, 16, { carts });
    expect(state.carts.map(c => c.w)).toEqual([2, 1, 0, 0]);
    carts[1].mesh.position.x = 25;
    next(state, view, 16, { carts });
    expect(state.carts[1].w).toBe(0);
  });
});

describe("driving frames", () => {
  const frame = (view, over = {}) => {
    const c = { ...cart(), ramBoostActiveUntilMs: 0, driftMix: 0, ...over.cart };
    const composer = { motionBlur: { enabled: true, next: undefined } };
    driveMotionBlur(composer, { userData: { cameraMode: "follow", followState: { slot: 0 }, ...view } }, [c],
      { now: 100, running: true, pulse: null, ...over.frame });
    return composer.motionBlur.next;
  };

  it("only runs in the chase view of a live round and drops cart references when inactive", () => {
    expect(frame({}).active).toBe(true);
    expect(frame({}).carts).toHaveLength(1);
    expect(frame({ cameraMode: "death" }).active).toBe(false);
    expect(frame({ cameraMode: "death" }).carts).toEqual([]);
    expect(frame({ cinematicState: {} }).active).toBe(false);
    expect(frame({ followState: { slot: 0, transition: {} } }).active).toBe(false);
    expect(frame({}, { cart: { respawnAtMs: 500 } }).active).toBe(false);
    expect(frame({}, { frame: { running: false } }).active).toBe(false);
    expect(frame({}, { frame: { running: false } }).carts).toEqual([]);
  });

  it("reads boost and fading impacts", () => {
    expect(frame({ followState: { slot: 0, pace: 0.4 } }).pace).toBe(0.4);
    expect(frame({}, { cart: { ramBoostActiveUntilMs: 200 } }).boost).toBe(true);
    expect(frame({}, { cart: { ramBoostActiveUntilMs: 200, isChargingBoost: true } }).boost).toBe(false);
    expect(frame({}, { frame: { pulse: { until: 150, durationMs: 100, strength: 0.8 } } }).impact).toBeCloseTo(0.4);
    expect(frame({}, { frame: { pulse: { until: 90, durationMs: 100, strength: 0.8 } } }).impact).toBe(0);
  });

  it("ignores composers without the pass", () => {
    expect(() => driveMotionBlur(null, camera(), [], { now: 0, running: true })).not.toThrow();
    expect(() => driveMotionBlur({}, camera(), [], { now: 0, running: true })).not.toThrow();
  });
});

describe("motion blur setting", () => {
  afterEach(() => {
    settingsStore.getState().setMotionBlur(false);
    settingsStore.getState().setSteadyCamera(false);
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is on by default and only reaches Ultra", () => {
    expect(settingsStore.getState()).toMatchObject({ motionBlur: true, motionBlurStrength: 75 });
    settingsStore.getState().setMotionBlur(false);
    expect(wantsMotionBlur("ultra")).toBe(false);
    settingsStore.getState().setMotionBlur(true);
    expect(["low", "medium", "high", "ultra"].map(wantsMotionBlur)).toEqual([false, false, false, true]);
    const composer = { motionBlur: { enabled: false } };
    syncMotionBlur(composer, "ultra");
    expect(composer.motionBlur.enabled).toBe(true);
    syncMotionBlur(composer, "high");
    expect(composer.motionBlur.enabled).toBe(false);
  });

  it("stays off with reduced motion or steady camera", async () => {
    vi.resetModules();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {} }));
    const store = (await import("../../src/stores/settingsStore.js")).settingsStore;
    store.getState().setMotionBlur(true);
    expect((await import("../../src/graphics/motionBlur.js")).wantsMotionBlur("ultra")).toBe(false);
    store.getState().setMotionBlur(false);

    vi.resetModules();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {} }));
    const steadyStore = (await import("../../src/stores/settingsStore.js")).settingsStore;
    const { motionBlurChoice, wantsMotionBlur: wants } = await import("../../src/graphics/motionBlur.js");
    steadyStore.getState().setMotionBlur(true);
    steadyStore.getState().setSteadyCamera(true);
    expect(motionBlurChoice()).toMatchObject({ reduced: false, steadyCamera: true, enabled: false });
    expect(wants("ultra")).toBe(false);
    steadyStore.getState().setSteadyCamera(false);
  });

  it("falls back to default strength on empty or whitespace stored motionBlurStrength", async () => {
    for (const raw of ["", "   "]) {
      vi.resetModules();
      localStorage.setItem(STORAGE_KEYS.motionBlurStrength, raw);
      const { settingsStore: fresh } = await import("../../src/stores/settingsStore.js");
      expect(fresh.getState().motionBlurStrength).toBe(75);
    }
    vi.resetModules();
    localStorage.setItem(STORAGE_KEYS.motionBlurStrength, "0");
    const { settingsStore: zeroStore } = await import("../../src/stores/settingsStore.js");
    expect(zeroStore.getState().motionBlurStrength).toBe(0);
  });

  it("suppresses blur on the next frame in beforeRender when reduced-motion or steadyCamera flips live", async () => {
    vi.resetModules();
    const query = { matches: false, addEventListener() {} };
    vi.stubGlobal("matchMedia", () => query);
    const { settingsStore: liveStore } = await import("../../src/stores/settingsStore.js");
    const { pass } = await import("three/tsl");
    const { motionBlur, texel } = await import("../../src/webgpu/motionBlurTsl.js");

    liveStore.getState().setMotionBlur(true);
    liveStore.getState().setSteadyCamera(false);
    const view = camera();
    const scenePass = pass(new THREE.Scene(), view);
    const blur = motionBlur({
      camera: view,
      depth: scenePass.getTextureNode("depth"),
      velocity: null,
      sample: at => texel(scenePass.getTextureNode(), at),
    });
    const fakeRenderer = { getDrawingBufferSize: size => size.set(1280, 720) };
    const step = (i) => {
      view.position.z = 10 - i * 0.4;
      blur.next = { now: 1000 + i * 16, active: true, focus: 0, carts: [cart()] };
      blur.beforeRender(fakeRenderer);
    };
    try {
      step(0);
      step(1);
      step(2);
      expect(blur.uniforms.scale.value).toBeGreaterThan(0);

      // Live OS reduced-motion toggle suppresses blur on the very next frame.
      query.matches = true;
      step(3);
      expect(blur.uniforms.scale.value).toBe(0);

      // Recover, then verify live steadyCamera toggle suppresses blur on the next frame.
      query.matches = false;
      step(4);
      step(5);
      expect(blur.uniforms.scale.value).toBeGreaterThan(0);
      liveStore.getState().setSteadyCamera(true);
      step(6);
      expect(blur.uniforms.scale.value).toBe(0);
    } finally {
      blur.dispose();
    }
  });
});

it("keeps the sample position on pass textures", async () => {
  const { pass, vec2 } = await import("three/tsl");
  const { texel } = await import("../../src/webgpu/motionBlurTsl.js");
  const at = vec2(0.25, 0.75);
  const read = texel(pass(new THREE.Scene(), camera()).getTextureNode(), at);
  expect(read.uvNode).toBe(at);
  expect(read.levelNode.value).toBe(0);
});
