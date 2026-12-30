// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import * as T from "three";
import { satinMouth } from "../../src/levels/expressionCast.js";

it("softens only the daytime visor lens and restores the shared preview array on release", () => {
  const root = new T.Group();
  const geometry = new T.BoxGeometry();
  geometry.morphAttributes.position = [geometry.attributes.position.clone()];
  geometry.morphAttributes.position[0].name = "boost";
  const face = new T.Mesh(geometry, new T.MeshStandardMaterial());
  face.name = "tripo_part_7";
  const frame = new T.MeshStandardMaterial();
  const lens = new T.MeshPhysicalMaterial({ toneMapped: false, envMapIntensity: 2, emissiveIntensity: 0.6 });
  const original = [frame, lens];
  const visor = new T.Mesh(geometry, original);
  visor.name = "SunglassesVisor";
  root.add(face, visor);
  const restore = satinMouth(root, "gary");
  const [actorFrame, actorLens] = visor.material;
  expect(actorFrame).toBe(frame);
  expect(actorLens).not.toBe(lens);
  expect(actorLens.toneMapped).toBe(true);
  expect(actorLens.envMapIntensity).toBeCloseTo(0.96);
  expect(actorLens.emissiveIntensity).toBeCloseTo(0.33);
  expect(original[1]).toBe(lens);
  expect(lens.toneMapped).toBe(false);
  const dispose = vi.spyOn(actorLens, "dispose");
  restore();
  expect(dispose).toHaveBeenCalledOnce();
  expect(visor.material).toBe(original);
  const releaseNight = satinMouth(root, "gary", true);
  expect(visor.material).toBe(original);
  releaseNight();
  for (const resource of [geometry, face.material, frame, lens]) resource.dispose();
});
