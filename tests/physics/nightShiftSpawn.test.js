// @vitest-environment happy-dom
import * as THREE from "three";
import { afterEach, expect, it, vi } from "vitest";
import { destroyCarts, refreshCartSpawnPositions, initCarts } from "../../src/entities.js";
import { CONFIG } from "../../src/config.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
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

function setupCarts() {
  vi.spyOn(sceneApi, "getActiveRendererBackend").mockReturnValue("webgl");
  vi.spyOn(quality, "getMaterialQualityTier").mockReturnValue("high");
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
    colorHexForSlot: () => 0xffffff });
  return allCarts;
}

it("seats Night Shift carts on corner booths at load and after a rotation", () => {
  const { spawnRingRadius, spawnAngleOffset } = CONFIG.cart;
  try {
    CONFIG.cart.spawnRingRadius = CONFIG.cart.spawnRingRadiusByLevel.rooftop;
    CONFIG.cart.spawnAngleOffset = CONFIG.cart.spawnAngleOffsetByLevel.rooftop;
    const roof = getNightShiftBlockoutHazards();
    simulation.setLevelHazards(roof, "rooftop");
    const carts = setupCarts();
    for (const cart of carts) {
      expect(cart.spawn.y).toBeCloseTo(CONFIG.cart.spawnHeight);
      expect(simulation.isOnSpawnBooth(cart.spawn)).toBe(true);
      expect(simulation.sampleLevelFloorY(cart.spawn.x, cart.spawn.z)).toBe(0);
    }
    expect(simulation.isOnSpawnBooth({ x: 35, z: 0, y: 3.65 })).toBe(false);
    simulation.setLevelHazards({ isRoundArena: true, arenaHalf: 27,
      sampleDriveSurface: () => ({ y: 1, onCap: true }) }, "slickrockDivide");
    refreshCartSpawnPositions();
    for (const cart of carts) expect(cart.spawn.y).toBeCloseTo(1 + CONFIG.cart.size.y / 2 + 0.05);
    simulation.setLevelHazards(roof, "rooftop");
    refreshCartSpawnPositions();
    for (const cart of carts) expect(cart.spawn.y).toBeCloseTo(CONFIG.cart.spawnHeight);
  } finally {
    Object.assign(CONFIG.cart, { spawnRingRadius, spawnAngleOffset });
    simulation.setLevelHazards(null);
  }
});
