// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { Scene } from "three";
import { burst, clear, prepare, step, updateImpacts } from "../../src/effects/quarksKo.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

const state = vi.hoisted(() => ({ backend: "webgl", level: "classicRecord" }));
vi.mock("../../src/scene.js", () => ({ getActiveRendererBackend: () => state.backend }));
vi.mock("../../src/levels/levelManager.js", () => ({ getCurrentLevelId: () => state.level }));

afterEach(() => {
  clear();
  vi.restoreAllMocks();
  state.level = "classicRecord";
});

it.each(["webgl", "webgpu"])("reuses the hidden %s warmup for the first full KO", async backend => {
  state.backend = backend;
  window.history.replaceState(null, "", "?quarksKo=3");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    beginPath() {}, moveTo() {}, lineTo() {}, fill() {},
  });
  const scene = new Scene();
  const finish = await prepare(scene);
  const batch = scene.getObjectByName("quarksKo");
  const pulse = scene.getObjectByName("koPulse");
  const sparks = scene.getObjectByName("heavyRamSparks");
  expect(Boolean(batch.isWebGPUBatchedRenderer)).toBe(backend === "webgpu");
  expect(pulse.position.y).toBeLessThan(-100);
  finish();
  expect(batch.visible).toBe(false);
  expect(pulse.visible).toBe(false);
  expect(sparks.visible).toBe(false);
  const koContact = { x: 7, y: .4, z: 12, vx: 20, vz: 0, dx: 2, dz: 0, time: 100 };
  updateImpacts(scene, [{ koContact }], 100);
  expect(scene.getObjectByName("heavyRamSparks")).toBe(sparks);
  expect(sparks.visible).toBe(true);
  expect(pulse.visible).toBe(false);
  updateImpacts(scene, [], 400);
  expect(sparks.visible).toBe(false);
  burst(scene, 0, -29, 0, { x: 7, z: 12, vx: 20, vz: 0, color: 0x22e6ff });
  step(1/60);
  expect(batch.visible).toBe(true);
  expect(batch.children[0].geometry.instanceCount).toBe(84);
  expect(pulse.visible).toBe(true);
  expect(pulse.position.toArray()).toEqual([7,.09,12]);
  burst(scene, 0, -29, 0, { ...koContact, x: -9, color: 0xff2bd6 });
  step(1/60);
  expect(scene.children.filter(o => o.name === "koPulse" && o.visible)
    .map(o => o.position.x)).toEqual([7, -9]);
  for (let i = 0; i < 60; i++) step(1/60);
  expect(batch.visible).toBe(false);
  expect(pulse.visible).toBe(false);
  clear();
  expect(scene.children).toHaveLength(0);
});

it("suppresses the extra spray, fragments and pulse with impact flashes off", async () => {
  window.history.replaceState(null, "", "?quarksKo=3");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    beginPath() {}, moveTo() {}, lineTo() {}, fill() {},
  });
  const scene = new Scene();
  const previous = settingsStore.getState().impactFlashesEnabled;
  try {
    settingsStore.setState({ impactFlashesEnabled: false });
    const finish = await prepare(scene);
    finish();
    const koContact = { x: 7, y: .4, z: 12, vx: 20, vz: 0, dx: 2, dz: 0, time: 100, color: 0xff2bd6 };
    updateImpacts(scene, [{ koContact }], 100);
    burst(scene, 0, -29, 0, koContact);
    step(1/60);
    expect(scene.getObjectByName("heavyRamSparks")?.visible).toBeFalsy();
    expect(scene.getObjectByName("quarksKo").visible).toBe(false);
    expect(scene.getObjectByName("koPulse").visible).toBe(false);
  } finally {
    settingsStore.setState({ impactFlashesEnabled: previous });
  }
});

it("leaves other arenas alone", async () => {
  state.level = "rooftop";
  const scene = new Scene();
  expect(await prepare(scene)).toBeUndefined();
  expect(scene.children).toHaveLength(0);
});
