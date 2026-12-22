import { afterEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { installDeckGI } from "../../src/levels/deckGI.js";
import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";

vi.mock("../../src/utils/qualityMode.js", () => ({ getQualityTier: () => "high" }));

afterEach(() => vi.restoreAllMocks());

it("projects all rotated Checkout tiles without moving the artwork or belts", async () => {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  root.name = "The Last Checkout";
  scene.add(root);
  const map = new THREE.Texture();
  const load = vi.spyOn(THREE.TextureLoader.prototype, "loadAsync").mockResolvedValue(map);
  const released = vi.spyOn(map, "dispose");
  const level = { applyQualityTier: vi.fn(), dispose: vi.fn() };
  const { applyQualityTier, dispose } = level;
  const material = new THREE.MeshStandardMaterial();
  const belt = new THREE.Mesh();
  root.add(belt);
  for (let i = 0; i < 4; i++) {
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(19.4, 19.4), material);
    tile.userData.tile = true;
    tile.position.set(i < 2 ? 16 : -16, 0, i % 2 ? 16 : -16);
    tile.rotation.x = -Math.PI / 2;
    tile.rotateZ(i * Math.PI / 2);
    root.add(tile);
  }
  await installDeckGI("lastCheckout", scene, level);
  expect(load).toHaveBeenCalledOnce();
  expect(material.lightMap).toBe(map);
  expect(map.channel).toBe(1);
  expect(belt.geometry.hasAttribute("uv1")).toBe(false);
  for (const tile of root.children.slice(1)) {
    const { position, uv, uv1 } = tile.geometry.attributes;
    const p = tile.localToWorld(new THREE.Vector3().fromBufferAttribute(position, 0));
    expect(uv1.getX(0)).toBeCloseTo(.5 + p.x / 56, 4);
    expect(uv1.getY(0)).toBeCloseTo(.5 - p.z / 56, 4);
    expect(uv.getX(0)).toBe(0);
  }
  level.applyQualityTier(QUALITY_KNOBS.medium);
  expect(material.lightMap).toBeNull();
  level.applyQualityTier(QUALITY_KNOBS.ultra);
  expect(material.lightMap).toBe(map);
  expect(applyQualityTier).toHaveBeenCalledTimes(2);
  level.dispose();
  expect(dispose).toHaveBeenCalledOnce();
  expect(released).toHaveBeenCalledOnce();
});
