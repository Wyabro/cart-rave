import { expect, it, vi } from "vitest";
import { RingGeometry } from "three";
import { reflector } from "three/tsl";
import { createRecordReflectorTsl } from "../../src/webgpu/cartRaveTsl.js";

vi.mock("three/tsl", async (original) => {
  const tsl = await original();
  return { ...tsl, reflector: vi.fn(tsl.reflector) };
});

it("upgrades the existing WebGPU reflection target without rebuilding the material", () => {
  const mesh = createRecordReflectorTsl(new RingGeometry(), {
    textureSize: 256, colorHex: 0x111111, yOffset: 0, getExcludeRoots: () => [],
  });
  const node = reflector.mock.results.at(-1).value;
  expect(node.reflector.resolutionScale).toBe(0.5);
  mesh.userData.resizeReflection(0.75);
  expect(node.reflector.resolutionScale).toBe(0.75);
  expect(mesh.children).toContain(node.target);
  expect(() => JSON.stringify(mesh.userData)).not.toThrow();
  node.dispose();
  mesh.material.dispose();
  mesh.geometry.dispose();
});
