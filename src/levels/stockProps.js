import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { getSharedDracoLoader } from "../loaders/sharedDracoLoader.js";
import { publicUrl } from "../utils/publicUrl.js";

// Collect room-space and booth-local placements before creating GPU buffers.
// Draw once per material, irrespective of shelf count.
export async function loadStockBatches(own, kinds = ["carton", "pallet"], signal) {
  const batches = [];
  async function batch(kind) {
    const model = await loadStockProp(kind, own, signal);
    if (!model) return null;
    const slots = [];
    batches.push({ model, slots });
    return (x, y, z, w, h, d, yaw = 0, tint = null, parent = null) => {
      const matrix = new T.Matrix4().makeRotationY(yaw)
        .scale(new T.Vector3(w, h, d)).setPosition(x, y, z);
      if (parent) matrix.premultiply(parent);
      slots.push({ matrix, tint });
    };
  }
  const entries = await Promise.all([...new Set(kinds)].map(async kind => [kind, await batch(kind)]));
  return {
    ...Object.fromEntries(entries),
    addTo(group) {
      const white = new T.Color(0xffffff);
      for (const { model, slots } of batches) {
        if (!slots.length) continue;
        const colored = slots.some(slot => slot.tint);
        for (const part of model.children) {
          const mesh = new T.InstancedMesh(part.geometry, part.material, slots.length);
          mesh.name = model.name;
          slots.forEach(({ matrix, tint }, i) => {
            mesh.setMatrixAt(i, matrix);
            if (colored) mesh.setColorAt(i, tint ?? white);
          });
          own(mesh);
          group.add(mesh);
        }
      }
    },
  };
}

// A stage owns a single template per kind. The visible copies share its
// geometry and PBR maps, so only the owner should dispose them.
export async function loadStockProp(kind, own, signal) {
  if (signal?.aborted) return null;
  const resources = new Set();
  const images = new Set();
  function dispose() {
    for (const resource of resources) resource.dispose();
    for (const image of images) image.close?.();
    resources.clear();
    images.clear();
  }
  try {
    const loader = new GLTFLoader().setDRACOLoader(getSharedDracoLoader());
    const { scene } = await loader.loadAsync(publicUrl(`models/simready/${kind}.glb`));
    const parts = [];
    scene.traverse(part => {
      if (!part.isMesh) return;
      parts.push(part);
      resources.add(part.geometry);
      for (const mat of [].concat(part.material)) {
        resources.add(mat);
        for (const map of Object.values(mat)) {
          if (!map?.isTexture) continue;
          resources.add(map);
          if (map.image) images.add(map.image);
        }
      }
    });
    if (signal?.aborted) {
      dispose();
      return null;
    }

    // Bake all authored transforms, including unit conversion, before instancing.
    // Every existing placement can then supply its exact centre and dimensions.
    scene.updateMatrixWorld(true);
    const bounds = new T.Box3().setFromObject(scene, true);
    const size = bounds.getSize(new T.Vector3());
    if (!size.toArray().every(n => Number.isFinite(n) && n > 0)) {
      throw new Error("Invalid stock model dimensions");
    }
    const centre = bounds.getCenter(new T.Vector3());
    const normalize = new T.Matrix4().makeScale(1 / size.x, 1 / size.y, 1 / size.z)
      .multiply(new T.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
    const model = new T.Group();
    model.name = `StockProp:${kind}`;
    for (const part of parts) {
      const geometry = part.geometry.clone();
      resources.add(geometry);
      geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(normalize, part.matrixWorld));
      const mesh = new T.Mesh(geometry, part.material);
      mesh.name = part.name;
      model.add(mesh);
    }
    for (const part of parts) {
      if (resources.delete(part.geometry)) part.geometry.dispose();
    }
    own({ dispose });
    return model;
  } catch (error) {
    dispose();
    if (!signal?.aborted) console.warn(`Using fallback for ${kind}`, error);
    return null;
  }
}
