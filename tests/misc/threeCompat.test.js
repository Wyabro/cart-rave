import { expect, it, vi } from "vitest";
import { ShaderChunk, ShaderLib } from "three";
import "../../src/graphics/fillLights.js";
import "../../src/webgpu/threeCompat.js";

it("stops WebGL fill lights reflecting", () => {
  const source = ShaderChunk.lights_pars_begin;
  const body = source.slice(source.indexOf("vec3 getIndirectLightRadiance("));
  expect(body.slice(0, body.indexOf("}"))).toMatch(/\{\s*return vec3\( 0\.0 \);\s*$/);
  // The materials must still ask through that function.
  expect(ShaderLib.physical.fragmentShader).toContain("#include <lights_fragment_begin>");
  expect(ShaderChunk.lights_fragment_begin).toContain("vec3 radiance = getIndirectLightRadiance(");
});

it("stops WebGPU fill lights reflecting", async () => {
  const { AmbientLightNode, PhysicalLightingModel } = await import("three/webgpu");
  const { AmbientLight } = await import("three");
  const { vec3 } = await import("three/tsl");
  const lightingModel = new PhysicalLightingModel();
  const irradiance = { addAssign: vi.fn() }, radiance = vec3(0);
  const add = vi.spyOn(radiance, "addAssign");
  new AmbientLightNode(new AmbientLight()).setup({ context: { irradiance, radiance, lightingModel } });
  expect(irradiance.addAssign).toHaveBeenCalledOnce();
  expect(add).not.toHaveBeenCalled();
});

it("lets three.quarks turn off a particle texture's matrix", async () => {
  const { texture } = await import("three/tsl");
  const { Texture } = await import("three");
  const node = texture(new Texture()), other = texture(new Texture());
  expect(node.updateMatrix).toBe(true);
  node.updateMatrix = false;
  expect(node.updateMatrix).toBe(false);
  expect(other.updateMatrix).toBe(true);
});
