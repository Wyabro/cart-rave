import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

function release(models) {
  const resources = new Set();
  for (const model of models) model.traverse(node => {
    if (!node.isMesh) return;
    resources.add(node.geometry);
    for (const mat of [].concat(node.material)) {
      resources.add(mat);
      for (const tex of Object.values(mat)) if (tex?.isTexture) resources.add(tex);
    }
  });
  for (const resource of resources) {
    resource.dispose();
    if (resource.isTexture) resource.image?.close?.();
  }
}

// Static Y-up, metre units. Scene must be an untransformed root in physics world space.
// This call owns its GLTFLoader and its resources, shared across repeated placements.
export async function placeScene({ scene, world, RAPIER, manifest, baseURL, anisotropy = 4 }) {
  const models = new Map(), items = [];
  const loader = new GLTFLoader();
  const triple = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  function dispose() {
    for (const { object, collider } of items) {
      object.removeFromParent();
      if (collider) world.removeCollider(collider, true);
    }
    release(models.values());
    items.length = 0;
    models.clear();
  }
  try {
    for (const spec of manifest.instances) {
      const { file, position, size, yaw = 0, collider = "none" } = spec;
      if (!/^[\w.-]+\.glb$/i.test(file) || !triple(position) || !triple(size)
        || Math.min(...size) <= 0 || !Number.isFinite(yaw) || !["none", "box"].includes(collider))
        throw Error("Invalid placement for " + spec.name);
      if (!models.has(file)) {
        const { scene: source } = await loader.loadAsync(new URL(file, baseURL).href);
        models.set(file, source);
        source.traverse(node => {
          if (!node.isMesh) return;
          node.castShadow = node.receiveShadow = true;
          // Keep glTF's color spaces and metallic/roughness channel packing.
          for (const mat of [].concat(node.material)) {
            for (const tex of Object.values(mat)) if (tex?.isTexture) tex.anisotropy = anisotropy;
          }
        });
      }
      const object = new T.Group(), model = models.get(file).clone();
      const bounds = new T.Box3().setFromObject(model, true);
      const actual = bounds.getSize(new T.Vector3());
      const scale = size[1] / actual.y;
      const measured = actual.multiplyScalar(scale).toArray();
      if (measured.some((n, i) => !Number.isFinite(n) || n <= 0 || Math.abs(n - size[i]) > Math.max(0.001, n * 0.002)))
        throw Error("GLB proportions disagree with scene dimensions for " + file);
      model.position.sub(bounds.getCenter(new T.Vector3()).setY(bounds.min.y));
      object.add(model);
      object.name = spec.name;
      object.userData.simready = { ...spec, source: manifest.assets?.[spec.asset] };
      object.scale.setScalar(scale);
      object.position.fromArray(position);
      object.rotation.y = yaw;
      items.push({ spec, object, size: measured, collider: null });
    }
    // Keep the host world unchanged while the remaining models are loading.
    for (const item of items) {
      const { spec, object } = item;
      if (spec.collider === "box") {
        if (!world || !RAPIER) throw Error("A Rapier world is required for box colliders");
        const [x, y, z] = spec.position, [w, h, d] = item.size;
        const desc = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
          .setTranslation(x, y + h / 2, z).setRotation(object.quaternion);
        item.collider = world.createCollider(desc);
      }
      scene.add(object);
    }
    return { items, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
