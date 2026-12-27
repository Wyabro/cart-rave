import { expect, it, vi } from "vitest";
import { RingGeometry } from "three";
import { reflector } from "three/tsl";
import { createRecordReflectorTsl, createBoothFogTsl } from "../../src/webgpu/cartRaveTsl.js";

vi.mock("three/tsl", async (original) => {
  const tsl = await original();
  return { ...tsl, reflector: vi.fn(tsl.reflector) };
});

it("upgrades the existing WebGPU reflection target without rebuilding the material", () => {
  const cartReflections = { begin: vi.fn(), end: vi.fn() };
  const excluded = { visible: true };
  const mesh = createRecordReflectorTsl(new RingGeometry(), {
    textureSize: 256, colorHex: 0x111111, yOffset: 0, getExcludeRoots: () => [excluded], cartReflections,
    diffraction: 1,
  });
  const node = reflector.mock.results.at(-1).value;
  expect(mesh.material.uniforms.diffraction.value).toBe(1);
  mesh.material.uniforms.diffraction.value = 0;
  expect(mesh.material.uniforms.vinylGain.value).toBe(1);
  expect(mesh.material.uniforms.waveRadius.value).toBe(-1);
  expect(node.reflector.resolutionScale).toBe(0.5);
  mesh.userData.resizeReflection(0.75);
  expect(node.reflector.resolutionScale).toBe(0.75);
  expect(mesh.children).toContain(node.target);
  expect(() => JSON.stringify(mesh.userData)).not.toThrow();

  const origUpdateBefore = node.reflector.updateBefore;
  expect(typeof origUpdateBefore).toBe("function");
  expect(origUpdateBefore.name).toBe("cartFirstReflectorUpdate");
  expect(typeof mesh.dispose).toBe("function");
  // Verify the wrapped updateBefore runs cleanly and restores visibility on throw.
  const scene = { matrixWorldAutoUpdate: true };
  cartReflections.begin.mockImplementation(() => scene.matrixWorldAutoUpdate);
  expect(() => node.reflector.updateBefore({ scene, renderer: { getRenderTarget: () => null } })).toThrow();
  expect(cartReflections.begin).toHaveReturnedWith(false);
  expect(scene.matrixWorldAutoUpdate).toBe(true);
  expect(excluded.visible).toBe(true);
  expect(cartReflections.begin).toHaveBeenCalledOnce();
  expect(cartReflections.end).toHaveBeenCalledOnce();

  mesh.dispose();
  mesh.material.dispose();
  mesh.geometry.dispose();
});

it("uses a camera-facing WebGPU material for per-instance booth fog", () => {
  const mat = createBoothFogTsl({ opacity: 0.3, depthWrite: false, transparent: true });
  expect(mat.isSpriteNodeMaterial).toBe(true);
  expect(mat.positionNode.isNode).toBe(true);
  expect(mat.scaleNode.isNode).toBe(true);
  expect(mat.depthWrite).toBe(false);
  expect(mat.opacity).toBe(0.3);
  mat.dispose();
});
