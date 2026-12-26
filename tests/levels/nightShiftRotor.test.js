import { readFileSync } from "node:fs";
import * as T from "three";
import { expect, it, vi } from "vitest";
import { CONFIG } from "../../src/config.js";
import { createRooftopScenery, loadRooftopRotor, NIGHT_SHIFT_BLOCKOUT_LAYOUT } from "../../src/levels/rooftop.js";
import { loadStockProp } from "../../src/levels/stockProps.js";

vi.mock("../../src/levels/stockProps.js", () => ({ loadStockProp: vi.fn() }));
vi.mock("../../src/levels/nightShiftMaterials.js", () => ({
  createNightShiftMaterialBundle: () => ({
    materials: Object.fromEntries([
      "roof", "highRoof", "utility", "spawnPlatform", "tower", "brace", "skylineCore",
      "skylineExtended", "mastMetal", "antennaPaint", "beacon", "roofDressing", "roofWet",
    ].map(key => [key, new T.MeshBasicMaterial()])),
    disposeTextures() {},
  }),
}));

it("fits the authored hub to all three pulsing launcher axes and clears both guards", async () => {
  const bytes = readFileSync(new URL("../../public/models/simready/rotor.glb", import.meta.url));
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  const [primitive] = gltf.meshes[0].primitives;
  expect(gltf.meshes[0].primitives).toHaveLength(1);
  const { rotorExtent: extent, rotorOffset: offset } = primitive.extras;
  // Probe the true shaft centre and both extremes of the fitted height.
  const shaft = [-offset[0] / extent[0], 0, -offset[1] / extent[1]];
  const geo = new T.BufferGeometry();
  geo.userData = primitive.extras;
  geo.setAttribute("position", new T.Float32BufferAttribute([...shaft, -.5, -.5, 0, .5, .5, 0], 3));
  const mat = new T.MeshStandardMaterial();
  const dispose = vi.fn(() => { geo.dispose(); mat.dispose(); });
  loadStockProp.mockImplementationOnce(async (kind, own) => {
    expect(kind).toBe("rotor");
    own({ dispose });
    return new T.Group().add(new T.Mesh(geo, mat));
  });

  const rotor = await loadRooftopRotor();
  const stage = new T.Scene();
  const level = createRooftopScenery(stage, CONFIG, false, rotor);
  try {
    const mesh = stage.getObjectByName("night-shift-ac-rotors");
    expect(mesh.geometry).toBe(geo);
    expect(mesh.count).toBe(3);
    level.update(250);
    const before = mesh.instanceMatrix.array.slice();
    level.triggerLauncherPulse("west-route");
    level.update(250);
    // At a fixed timestamp only the pulsed fan should change its angle.
    expect(mesh.instanceMatrix.array.slice(0, 16)).not.toEqual(before.slice(0, 16));
    expect(mesh.instanceMatrix.array.slice(16)).toEqual(before.slice(16));
    NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.forEach((launcher, i) => {
      const pose = new T.Matrix4();
      mesh.getMatrixAt(i, pose);
      const centre = new T.Vector3().fromBufferAttribute(geo.attributes.position, 0).applyMatrix4(pose);
      expect(centre.x).toBeCloseTo(launcher.x);
      expect(centre.z).toBeCloseTo(launcher.z);
      const bounds = geo.boundingBox.clone().applyMatrix4(pose);
      expect(bounds.min.y).toBeGreaterThan(launcher.surfaceY + .142);
      expect(bounds.max.y).toBeLessThan(launcher.surfaceY + .147);
    });
  } finally {
    level.dispose();
  }
  expect(dispose).toHaveBeenCalledOnce();
});

it("keeps the old turbines available when no compatible rotor was loaded", async () => {
  loadStockProp.mockResolvedValueOnce(null);
  expect(await loadRooftopRotor()).toBeNull();
  const dispose = vi.fn();
  loadStockProp.mockImplementationOnce(async (kind, own) => {
    own({ dispose });
    return new T.Group().add(new T.Mesh());
  });
  expect(await loadRooftopRotor()).toBeNull();
  expect(dispose).toHaveBeenCalledOnce();
});
