// @vitest-environment happy-dom
import * as THREE from "three";
import { afterEach, expect, it, vi } from "vitest";
import { destroyCarts, doRespawn, initCarts } from "../../src/entities.js";
import * as levels from "../../src/levels/levelManager.js";
import * as sceneApi from "../../src/scene.js";
import * as quality from "../../src/utils/qualityMode.js";
import * as simulation from "../../src/simulation.js";
import * as shadows from "../../src/contactShadows.js";
import * as models from "../../src/carts/cartRaveGltf.js";
import * as baskets from "../../src/effects/basketVisuals.js";

// Use real cart creation, respawn and disposal without loading Rapier or GLBs.
vi.mock("../../src/physics/rapierInstance.js", async original => {
  const chain = () => desc;
  const desc = { setCcdEnabled: chain, setAdditionalSolverIterations: chain, setTranslation: chain,
    setLinearDamping: chain, setAngularDamping: chain, setFriction: chain, setRestitution: chain,
    setRestitutionCombineRule: chain, setCollisionGroups: chain };
  return { ...await original(), RAPIER: { RigidBodyDesc: { dynamic: chain },
    ColliderDesc: { roundCuboid: chain }, CoefficientCombineRule: { Min: 0 } } };
});

afterEach(() => {
  destroyCarts();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setupCart(tier, backend) {
  vi.spyOn(sceneApi, "getActiveRendererBackend").mockReturnValue(backend);
  vi.spyOn(quality, "getMaterialQualityTier").mockReturnValue(tier);
  vi.spyOn(simulation, "applyCartMassPropertiesOverride").mockImplementation(() => {});
  vi.spyOn(shadows, "createCartContactShadow").mockReturnValue(null);
  vi.spyOn(models, "isRaveGltfSourceReady").mockReturnValue(true);
  vi.spyOn(models, "createRaveGltfCartInstance").mockImplementation(() => new THREE.Group());
  vi.spyOn(models, "prepareRaveGltfCart").mockImplementation(() => ({}));
  vi.spyOn(baskets, "syncThemedBasketOnCart").mockImplementation(() => {});
  const spawn = { x: 0, y: 1, z: 0 };
  const world = { createCollider: () => ({}), removeRigidBody() {},
    createRigidBody: () => ({ setRotation() {}, setTranslation() {}, setLinvel() {}, setAngvel() {},
      translation: () => spawn, rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) }) };
  const { allCarts } = initCarts({ scene: new THREE.Scene(), world, ramBoostStreaks: [],
    netSlots: Array.from({ length: 4 }, () => ({ kind: "human" })), youConnId: "local",
    colorHexForSlot: () => 0xffffff, spawnForSlot: () => spawn });
  return allCarts[2];
}

it.each([
  ["same", true],
  ["different geometry", false],
  ["different shader", false],
])("Red Rock Rim retains an Ultra frame only for a compatible rebuild (%s)", (variant, reuse) => {
  vi.spyOn(levels, "getCurrentLevelId").mockReturnValue("slickrockDivide");
  const cart = setupCart("ultra", "webgpu");
  const old = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial());
  old.name = "CartFrame";
  old.material._cartGraphKey = "diamond";
  const release = vi.spyOn(old.material, "dispose");
  cart._shatterState = { parts: [{ mesh: old, sharedGeometry: true }] };
  const fresh = new THREE.MeshPhysicalMaterial();
  fresh._cartGraphKey = variant === "different shader" ? "orbit" : "diamond";
  const frame = new THREE.Mesh(variant === "different geometry" ? new THREE.BoxGeometry() : old.geometry, fresh);
  frame.name = "CartFrame";
  vi.mocked(models.createRaveGltfCartInstance).mockImplementation(() => new THREE.Group().add(frame));
  cart.cartPatternId = "diamond";
  cart.cartFoilAllowed = true;

  doRespawn(cart);

  expect(cart.mesh.getObjectByName("CartFrame")).toBe(frame);
  expect(frame.material).toBe(reuse ? old.material : fresh);
  expect(frame.material.userData.cartPatternUniforms.uFoilPrism.value).toBe(2);
  expect(release).toHaveBeenCalledTimes(reuse ? 0 : 1);
});

it.each([
  ["ultra", "webgpu", "groceries", true],
  ["ultra", "webgl", "groceries", false],
  ["high", "webgpu", "groceries", false],
  ["ultra", "webgpu", "rave-crew", false],
])("gates delayed disposal on %s, %s and %s", (tier, backend, basket, defer) => {
  const cart = setupCart(tier, backend);
  cart.cartBasketId = basket;
  cart._shatterState = { parts: [] };
  const old = cart.cargoBay;
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
  old.add(im);
  const disposed = vi.spyOn(im, "dispose");
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  doRespawn(cart);
  expect(old.parent).toBeNull();
  expect(cart.cargoBay.parent).toBe(cart.mesh);
  expect(disposed).toHaveBeenCalledTimes(defer ? 0 : 1);
  destroyCarts();
  expect(disposed).toHaveBeenCalledTimes(1);
});
