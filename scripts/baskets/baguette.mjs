// The loaf also flies past the camera at two metres. Keep the original flour
// and score texture mapped to the crust as we reshape it for the toy basket.
import { readFile } from "node:fs/promises";
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from "@gltf-transform/extensions";
import { quantize, reorder, simplify, transformPrimitive } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { Box3, MathUtils, Matrix3, Matrix4, Vector3 } from "three";

// Bake the long axis along X. Taper the tips, round the shoulders and lift
// the lips above the five shallow cuts. Leave a flatter heel underneath.
function shape([lateral, height, length]) {
  const end = (2 * length) ** 4;
  const crown = MathUtils.smoothstep(height, .10, .17);
  return new Vector3(
    length * (1 + .035 * end),
    .084 + (height - .084) * (.89 - .11 * end) + .022 * crown,
    -lateral * (1 - .17 * end),
  );
}

export async function buildBaguette() {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const source = new URL("../../art/models/groceries/baguette.glb", import.meta.url);
  const doc = await io.readBinary(await readFile(source));
  const root = doc.getRoot();
  const mesh = root.listMeshes()[0].setName("baguette");
  root.listNodes()[0].setName("baguette");
  const prim = mesh.listPrimitives()[0];
  const pos = prim.getAttribute("POSITION"), normal = prim.getAttribute("NORMAL");
  for (let i = 0; i < pos.getCount(); i++) {
    const p = pos.getElement(i, []), n = normal.getElement(i, []);
    const v = shape(p);
    // Carry the smooth normals across UV seams with the same deformation.
    const tangent = axis => shape(p.map((x, j) => x + (j === axis ? .0001 : 0))).sub(v);
    const basis = new Matrix4().makeBasis(tangent(0), tangent(1), tangent(2));
    const mapped = new Vector3().fromArray(n).applyNormalMatrix(new Matrix3().getNormalMatrix(basis));
    normal.setElement(i, mapped.toArray());
    pos.setElement(i, v.toArray());
  }
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: .5, error: .002 }));

  // The pool reads raw positions for both packing and the cuboid collider.
  // Match the previous capsule's bounds after simplification, without a node scale.
  const points = prim.getAttribute("POSITION");
  const bounds = new Box3().setFromArray(points.getArray());
  const scale = new Vector3(.47, .11, .092079528).divide(bounds.getSize(new Vector3()));
  const offset = bounds.getCenter(new Vector3()).multiply(scale).negate();
  offset.y += .05;
  transformPrimitive(prim, new Matrix4().makeScale(...scale).setPosition(offset).elements);

  const crust = prim.getMaterial().setName("Toasted crust").setRoughnessFactor(.78);
  const texture = crust.getBaseColorTexture().setName("Flour and crumb");
  const image = await sharp(texture.getImage()).resize(384).modulate({ saturation: 1.3, hue: 5 })
    .linear(1.2, -38).webp({ quality: 83 }).toBuffer();
  texture.setImage(image).setMimeType("image/webp");
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: "size" }),
    quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/ }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  return { glb: await io.writeBinary(doc), triangles: prim.getIndices().getCount() / 3 };
}
