// Add missing tangents to the final simplified stock meshes. Run before updating
// media hashes. Skip completed assets to avoid re-encoding them on every import.
import { readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { draco, unweldPrimitive } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { Matrix3, Vector2, Vector3 } from "three";
import { generateTangents } from "three/addons/libs/mikktspace.module.js";

const primitives = doc => doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives());

/**
 * Linear (rotation * scale) UV transform matching glTF 2.0 KHR_texture_transform (T * R * S).
 * @param {[number, number]} scale
 * @param {number} rotation
 */
export function gltfUvTransformMatrix(scale, rotation) {
  const [sx, sy] = scale;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return new Matrix3().set(sx * c, sy * s, 0, -sx * s, sy * c, 0, 0, 0, 1);
}

/** @param {import("@gltf-transform/core").Primitive} part */
export function primitiveCornerCount(part) {
  return part.getIndices()?.getCount() ?? part.getAttribute("POSITION").getCount();
}

function bake(doc, part) {
  const info = part.getMaterial()?.getNormalTextureInfo();
  if (!info || part.getAttribute("TANGENT")) return false;
  // MikkTSpace works per triangle corner. Shared vertices can need opposite
  // signs across a mirrored UV seam. Draco welds matching corners afterwards.
  unweldPrimitive(part);
  const position = part.getAttribute("POSITION");
  const normals = part.getAttribute("NORMAL").getArray();
  const transform = info.getExtension("KHR_texture_transform");
  const channel = transform?.getTexCoord() ?? info.getTexCoord();
  const uv = part.getAttribute("TEXCOORD_" + channel).getArray().slice();
  if (transform) {
    // Match glTF KHR_texture_transform (R * S) orientation, leaving the texture and UV data intact.
    const matrix = gltfUvTransformMatrix(transform.getScale(), transform.getRotation());
    const point = new Vector2();
    for (let i = 0; i < uv.length; i += 2) point.fromArray(uv, i).applyMatrix3(matrix).toArray(uv, i);
  }
  const values = generateTangents(position.getArray(), normals, uv);
  const normal = new Vector3(), tangent = new Vector3();
  for (let i = 0; i < position.getCount(); i++) {
    normal.fromArray(normals, i * 3).normalize();
    tangent.fromArray(values, i * 4).projectOnPlane(normal);
    // Collapsed UVs can leave no usable direction. Choose a perpendicular
    // consistently, even for a surface whose normal points along X.
    if (tangent.lengthSq() < 1e-8) {
      if (Math.abs(normal.x) < 0.9) tangent.set(1, 0, 0);
      else tangent.set(0, 1, 0);
      tangent.projectOnPlane(normal);
    }
    tangent.normalize().toArray(values, i * 4);
    values[i * 4 + 3] *= -1; // glTF bitangent convention
  }
  part.setAttribute("TANGENT", doc.createAccessor().setType("VEC4").setArray(values).setBuffer(position.getBuffer()));
  return true;
}

async function main() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule(),
  });
  let count = 0;
  for (const file of (await readdir("public/models/simready")).sort()) {
    if (!file.endsWith(".glb")) continue;
    const path = "public/models/simready/" + file;
    const doc = await io.read(path);
    const parts = primitives(doc);
    const counts = parts.map(primitiveCornerCount);
    const added = parts.filter(p => bake(doc, p)).length;
    if (!added) continue;
    const scene = doc.getRoot().listScenes()[0];
    const extras = scene.getExtras();
    if (!extras.attribution?.includes("CC-BY-4.0")) throw Error("Missing stock credit for " + file);
    scene.setExtras({ ...extras, attribution: extras.attribution + " Baked MikkTSpace tangents." });

    // Edgebreaker can drop triangles with coincident positions after quantization.
    // Preserve those faces by switching just the affected models to sequential.
    for (const method of ["edgebreaker", "sequential"]) {
      await doc.transform(draco({ method }));
      const bytes = await io.writeBinary(doc);
      const decoded = primitives(await io.readBinary(bytes));
      if (decoded.length === counts.length && decoded.every((p, i) => primitiveCornerCount(p) === counts[i])) {
        await writeFile(path, bytes);
        console.log(file, added, method);
        count += added;
        break;
      }
      if (method === "sequential") throw Error("Triangle count changed for " + file);
    }
  }
  console.log("Baked tangents for", count, "primitives");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
