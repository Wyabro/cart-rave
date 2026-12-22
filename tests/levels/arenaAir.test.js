import { it, expect, vi, afterEach } from "vitest";
import { Matrix4, Scene, Vector3 } from "three";
import { getQualityTier } from "../../src/utils/qualityMode.js";
import { installArenaAir } from "../../src/levels/arenaAir.js";

vi.mock("../../src/utils/qualityMode.js", () => ({ getQualityTier: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

it.each(["classicRecord", "lastCheckout", "backrooms", "slickrockDivide"])("limits and releases %s air", id => {
  const media = { matches: false };
  vi.stubGlobal("window", { matchMedia: () => media });
  const scene = new Scene();
  const update = vi.fn(), dispose = vi.fn();
  const visibility = vi.fn();
  const level = { update, dispose, updateCameraVisibility: visibility };
  getQualityTier.mockReturnValue("high");
  installArenaAir(id, scene, level, 26);
  const mesh = scene.children[0];
  const first = mesh.instanceMatrix.version;
  level.update(10, []);
  expect(mesh.instanceMatrix.version).toBe(first);
  expect(update).toHaveBeenCalledWith(10, []);
  for (const tier of ["low", "medium", "high-lite"]) {
    getQualityTier.mockReturnValue(tier);
    level.update(100);
    expect(mesh.visible).toBe(false);
  }
  getQualityTier.mockReturnValue("ultra");
  media.matches = true;
  level.update(110);
  expect(mesh.visible).toBe(false);
  expect(mesh.instanceMatrix.version).toBe(first);
  media.matches = false;
  level.update(150000);
  expect(mesh.visible).toBe(true);
  expect(mesh.instanceMatrix.version).toBe(first + 1);
  expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  const matrix = new Matrix4();
  mesh.getMatrixAt(1, matrix);
  expect(matrix.getMaxScaleOnAxis()).toBeGreaterThan(0);
  const camera = { position: new Vector3().setFromMatrixPosition(matrix) };
  level.updateCameraVisibility(camera);
  expect(visibility).toHaveBeenCalledWith(camera);
  level.update(150040);
  mesh.getMatrixAt(1, matrix);
  expect(matrix.getMaxScaleOnAxis()).toBe(0);
  expect(mesh.geometry.hasAttribute("color")).toBe(["lastCheckout", "classicRecord"].includes(id));
  const released = vi.fn();
  for (const item of [mesh, mesh.geometry, mesh.material]) item.addEventListener("dispose", released);
  level.dispose();
  expect(released).toHaveBeenCalledTimes(3);
  expect(dispose).toHaveBeenCalledOnce();
  expect(scene.children).toHaveLength(0);
});
