import { readFile } from "node:fs/promises";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { Box3, Vector3 } from "three";
import { expect, it } from "vitest";
import { GROCERY_DEFINITIONS } from "../../src/effects/groceryDefinitions.js";

it("keeps the shipped baguette in one textured mesh with the existing spill collider dimensions", async () => {
  const loaf = GROCERY_DEFINITIONS.find(def => def.name === "baguette");
  expect(loaf).toMatchObject({ type: "cuboid", sizeM: 2, cargoMul: .26 });

  // GroceryPool uses the first primitive's raw vertices, ignoring node transforms.
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.readBinary(await readFile(new URL("../../public/" + loaf.path, import.meta.url)));
  const meshes = doc.getRoot().listMeshes();
  expect(meshes).toHaveLength(1);
  const parts = meshes[0].listPrimitives();
  expect(parts).toHaveLength(1);
  expect(parts[0].getMaterial().getBaseColorTexture().getImage()).toBeTruthy();
  const box = new Box3().setFromArray(parts[0].getAttribute("POSITION").getArray());
  const size = box.getSize(new Vector3());
  size.multiplyScalar(loaf.sizeM / Math.max(...size));
  expect(size.x).toBeCloseTo(2, 6);
  expect(size.y).toBeCloseTo(.46808508, 6);
  expect(size.z).toBeCloseTo(.39182779, 6);
});
