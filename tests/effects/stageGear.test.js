import * as THREE from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CART_COLORS } from "../../src/config.js";
import { initStage, stageGroup } from "../../src/effects/stage.js";
import { loadStockProp } from "../../src/levels/stockProps.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";

vi.mock("../../src/levels/stockProps.js", () => ({ loadStockProp: vi.fn() }));

const stage = () => initStage(new THREE.Scene(), 44.304, CART_COLORS);
const gear = () => stageGroup.getObjectByName("classicStageGear");
const fallback = () => stageGroup.getObjectByName("classicStageGearFallback");
function drawCount() {
  let count = 0;
  stageGroup.traverseVisible(obj => { if (obj.isMesh) count++; });
  return count;
}

const released = vi.fn();
function model(kind, own) {
  const group = new THREE.Group();
  group.name = "StockProp:" + kind;
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  own({ dispose: () => released(kind) });
  return group;
}
beforeEach(() => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  setSessionQualityTier("high");
  loadStockProp.mockImplementation(model);
});
afterEach(() => {
  setSessionQualityTier("low");
  stage();
  setSessionQualityTier(null);
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("keeps the budget on load and batches nine placed pieces without touching the live deck", async () => {
  stage();
  const led = stageGroup.getObjectByName("classicStageLedScreen");
  expect(fallback()).toBeDefined();
  expect(drawCount()).toBeLessThanOrEqual(14);
  await vi.waitFor(() => expect(gear()).toBeDefined());
  expect(fallback()).toBeUndefined();
  expect(drawCount()).toBeLessThanOrEqual(14);
  expect(stageGroup.getObjectByName(led.name)).toBe(led);
  expect(loadStockProp).toHaveBeenCalledTimes(3);
  const floor = (kind, bottoms) => {
    const mesh = gear().getObjectByName("StockProp:" + kind);
    expect(mesh.count).toBe(bottoms.length);
    bottoms.forEach((y, i) => {
      const pose = new THREE.Matrix4();
      mesh.getMatrixAt(i, pose);
      expect(new THREE.Box3().setFromObject(new THREE.Mesh(mesh.geometry))
        .applyMatrix4(pose).min.y).toBeCloseTo(y);
    });
  };
  floor("speaker", [1.55, 1.55, 1.55, 1.55]);
  floor("flightcase", [1.55, 2.65, 1.55, 2.7]);
  floor("headphones", [3.28]);
  const instanceDisposed = vi.fn();
  gear().getObjectByName("StockProp:speaker").addEventListener("dispose", instanceDisposed);
  setSessionQualityTier("low");
  stage();
  expect(instanceDisposed).toHaveBeenCalledOnce();
  expect(released).toHaveBeenCalledTimes(3);
  expect(loadStockProp).toHaveBeenCalledTimes(3);
});

it("retains the complete procedural kit if any file fails and frees partial successes", async () => {
  loadStockProp.mockImplementation((kind, own) => kind === "flightcase" ? null : model(kind, own));
  stage();
  const original = fallback();
  await vi.waitFor(() => expect(released).toHaveBeenCalledTimes(2));
  expect(fallback()).toBe(original);
  expect(gear()).toBeUndefined();
});

it("cancels stale loads on reinitialization without replacing a lower-tier stage", async () => {
  let finish;
  loadStockProp.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  stage();
  const stale = stageGroup;
  await vi.waitFor(() => expect(loadStockProp).toHaveBeenCalledTimes(3));
  setSessionQualityTier("medium");
  stage();
  expect(loadStockProp.mock.calls[0][2].aborted).toBe(true);
  finish(null);
  await vi.dynamicImportSettled();
  expect(gear()).toBeUndefined();
  expect(stale.getObjectByName("classicStageGear")).toBeUndefined();
  expect(loadStockProp).toHaveBeenCalledTimes(3);
  expect(released).toHaveBeenCalledTimes(2);
});
