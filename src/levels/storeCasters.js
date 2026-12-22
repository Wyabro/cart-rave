import * as T from "three";

// Keep the original positions, normals, UVs, surface wear and moving pivots.
// Each authored part uses one geometry across the roster. Only the mirror
// uses these batches. Body, cargo, trim and unusual materials stay untouched.
export function createStoreCasters(scene) {
  const batches = new Map();
  const group = new T.Group();
  group.name = "store-mirror-casters";
  group.visible = false;
  scene.add(group);
  const clip = new T.Matrix4();
  const flip = new T.Matrix4().makeScale(1,-1,1).setPosition(0,.004,0);
  const frustum = new T.Frustum();
  const hidden = [];
  const capacity = 8;

  function makeBatch(source) {
    const geometry = source.geometry.clone();
    const seeds = new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
    seeds.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute("storeWearSeed",seeds);
    const material = source.material.clone();
    material.defines = { ...material.defines, STORE_REFLECTED_CASTERS: 1 };
    material.onBeforeCompile = source.material.onBeforeCompile;
    material.customProgramCacheKey = source.material.customProgramCacheKey;
    const mesh = new T.InstancedMesh(geometry,material,capacity);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    group.add(mesh);
    const batch = {mesh,seeds};
    batches.set(source.geometry,batch);
    return batch;
  }

  function collect(o) {
    const role = o.userData.raveGltfPartRole;
    if ((role !== "fork" && role !== "wheel") || !o.isMesh || o.children.length ||
        !o.material.isMeshPhysicalMaterial || o.material.transparent || o.material.opacity !== 1 ||
        !o.material.visible || !o.material.userData.cartWearUniforms) return;
    const m = o.material;
    const {mesh,seeds} = batches.get(o.geometry) ?? makeBatch(o);
    const base = mesh.material;
    if (mesh.count >= capacity || m.map !== base.map || m.normalMap !== base.normalMap ||
        !m.color.equals(base.color) || !m.emissive.equals(base.emissive) ||
        m.emissiveIntensity !== base.emissiveIntensity || m.roughness !== base.roughness ||
        m.metalness !== base.metalness || m.clearcoat !== base.clearcoat ||
        m.clearcoatRoughness !== base.clearcoatRoughness || m.side !== base.side) return;
    hidden.push(o);
    o.visible = false;
    if (!frustum.intersectsObject(o)) return;
    const seed = m.userData.cartWearUniforms.uWearSeed.value;
    seeds.setXYZ(mesh.count,seed.x,seed.y,seed.z);
    mesh.setMatrixAt(mesh.count++,o.matrixWorld);
  }

  return {
    begin(camera) {
      if (!camera?.isPerspectiveCamera) return;
      // Reflect the view across the tile surface. Cull each source separately
      // so an offscreen cart never adds four wheels to an otherwise visible batch.
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(flip);
      frustum.setFromProjectionMatrix(clip,camera.coordinateSystem);
      for (const {mesh} of batches.values()) mesh.count = 0;
      for (const cart of scene.children) {
        // Keep partially fallen carts in the batch to avoid compiling a separate
        // wheel pipeline mid-fall. The mirror clips the parts at the floor and
        // storeMirrorPass hides the whole cart once it clears the plane.
        if (cart.visible && cart.userData.isRaveGltf) {
          cart.traverseVisible(collect);
        }
      }
      for (const {mesh,seeds} of batches.values()) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.needsUpdate = true;
        seeds.needsUpdate = true;
      }
      group.visible = true;
    },
    end() {
      group.visible = false;
      for (const o of hidden) o.visible = true;
      hidden.length = 0;
    },
    dispose() {
      group.removeFromParent();
      for (const {mesh} of batches.values()) {
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.dispose();
      }
      batches.clear();
    }
  };
}
