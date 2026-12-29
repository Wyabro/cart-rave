import { readFileSync } from "node:fs";
import { Scene, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { afterEach, expect, it, vi } from "vitest";
import {
  createRaveGltfCartInstance,
  installCartProgramWarmup,
  isRaveGltfSourceReady,
  prefetchRaveGltf,
  prepareRaveGltfCart,
  reapplyRaveGltfCartTuning,
  resetRaveGltfCartVisualState,
  updateRaveGltfCartVisuals,
} from "../../src/carts/cartRaveGltf.js";

vi.mock("../../src/loaders/sharedDracoLoader.js", () => ({ getSharedDracoLoader: () => null }));
// Pattern masks need a browser canvas. Keep the real material binding and geometry.
vi.mock("../../src/carts/cartPatterns.js", () => ({ applyCartPattern: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

// Use the authored geometry and hierarchy without a browser image decoder or Draco worker.
function loadMaster(name) {
  const bytes = readFileSync(new URL(`../../art/models/${name}.glb`, import.meta.url));
  return new GLTFLoader()
    .register(() => ({ name: "stubImages", loadTexture: async () => new Texture() }))
    .parseAsync(Uint8Array.from(bytes).buffer, "");
}

it("retries only cartrave4 after a failed load and binds the segmented cart", async () => {
  vi.spyOn(console, "debug").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementationOnce(() => {});
  const failure = new Error("missing model");
  const load = vi.spyOn(GLTFLoader.prototype, "load")
    .mockImplementation((_url, _done, _progress, fail) => fail(failure));
  await expect(prefetchRaveGltf()).rejects.toBe(failure);
  expect(isRaveGltfSourceReady()).toBe(false);
  expect(load.mock.calls.map(([url]) => url)).toEqual(["/models/cartrave4-draco.glb"]);

  load.mockImplementationOnce((_url, done, _progress, fail) => loadMaster("cartrave4").then(done, fail))
    .mockImplementationOnce((_url, done, _progress, fail) => loadMaster("sunglasses-visor").then(done, fail));
  await Promise.all([prefetchRaveGltf(), prefetchRaveGltf()]);
  expect(isRaveGltfSourceReady()).toBe(true);
  expect(load.mock.calls.slice(1).map(([url]) => url)).toEqual([
    "/models/cartrave4-draco.glb", "/models/sunglasses-visor.glb",
  ]);
  const cart = createRaveGltfCartInstance();
  prepareRaveGltfCart(cart, 0xff2bd6);
  const frame = cart.getObjectByName("CartFrame");
  expect(frame.material).toBe(cart.getObjectByName("tripo_part_15").material);
  expect(frame.material.emissiveMap).toBeTruthy();
  const face = cart.getObjectByName("RaveGltfFaceGroup");
  expect(face.getObjectByName("tripo_part_7").morphTargetInfluences).toHaveLength(5);
  expect(face.getObjectByName("SunglassesVisor").material).toHaveLength(2);

  const { casters, forkPivots, wheelPivots } = cart.userData.cartVisual;
  expect(casters).toHaveLength(4);
  reapplyRaveGltfCartTuning(cart);
  updateRaveGltfCartVisuals(cart, new Vector3(0, 0, -5), 1 / 60);
  for (const [i, caster] of casters.entries()) {
    expect(caster.swivelPivot).toBe(forkPivots[i]);
    expect(caster.rollPivot).toBe(wheelPivots[i]);
    expect(caster.rollPivot.parent).toBe(caster.swivelPivot);
    expect(Math.abs(caster.wheelRoll)).toBeGreaterThan(0);
    expect(caster.rollPivot.rotation[caster.wheelRollAxis]).toBeCloseTo(caster.wheelRoll);
  }
  // Handle and wheel both use cartWear. Only the wheel samples the metal mask.
  // Keep a material for each program when all four live carts are rebuilt.
  const scene = new Scene();
  expect(installCartProgramWarmup(scene)).toBe(true);
  const anchors = scene.getObjectByName("cartProgramWarmup");
  const wheel = wheelPivots[0].children[0].material;
  expect(wheel.metalnessMap).toBeTruthy();
  const paints = anchors.children.map(node => node.material);
  expect(paints.some(mat => mat !== wheel && mat.metalnessMap === wheel.metalnessMap
    && mat.clearcoatMap === wheel.clearcoatMap)).toBe(true);
  expect(paints.some(mat => mat.type === wheel.type && !mat.metalnessMap
    && mat.customProgramCacheKey() === wheel.customProgramCacheKey())).toBe(true);
  expect(installCartProgramWarmup(scene)).toBe(true);
  expect(scene.children).toEqual([anchors]);

  resetRaveGltfCartVisualState(cart);
  expect(casters.every(caster => caster.wheelRoll === 0)).toBe(true);
});
