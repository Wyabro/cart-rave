import * as THREE from "three";
import { getDebugParams } from "../utils/debugParams.js";

// The two raised decks, ramp strips and banked entries use world-aligned geometry.
// Sample only these six meshes, never the scenery, colliders or cart itself.
function contactSampler(surfaces) {
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const hits = [];
  return (x, z, y) => {
    if (y < 0) return null;
    ray.ray.origin.set(x, y + 0.05, z);
    ray.far = y + 0.05;
    hits.length = 0;
    ray.intersectObjects(surfaces, false, hits);
    return hits.find(hit => hit.normal?.y > 0.5);
  };
}

// Leave the material traversal alone. Skip transparent effects, trim and fork hardware.
function collect(root) {
  const flags = new Map();
  function cast(mesh) {
    const mat = mesh?.material;
    if (!mesh?.isMesh || !mat || Array.isArray(mat) || mat.transparent || mat.wireframe || !mat.visible) return;
    if (!flags.has(mesh)) flags.set(mesh, mesh.castShadow);
    mesh.castShadow = true;
  }
  root.traverse(node => {
    const role = node.userData.raveGltfPartRole;
    if (node.userData.isCartFrame || role === "body" || role === "wheel") cast(node);
    for (const slot of node.userData.cargoImSlots ?? []) cast(slot.im);
  });
  return { flags, first: root.children[0], count: root.children.length };
}

/**
 * @param {THREE.DirectionalLight} light
 * @param {{ renderer?: any, getCarts?: () => any[], menuPreview?: boolean }} options
 * @param {boolean} [preview]
 */
export function nightShadows(light, { renderer, getCarts, menuPreview }, preview = getDebugParams().directionalShadows) {
  const state = renderer?.shadowMap;
  const surfaces = [];
  const sample = contactSampler(surfaces);
  const carts = new Map();
  const shadow = light.shadow;
  let previous;
  let disposed = false;

  function restore(cart) {
    for (const [mesh, value] of cart.flags) mesh.castShadow = value;
    if (cart.blob?.userData.sampleContact === sample) delete cart.blob.userData.sampleContact;
  }

  function update() {
    if (!previous) return;
    for (const cart of carts.values()) cart.active = false;
    for (const entry of getCarts?.() ?? []) {
      const root = entry?.mesh;
      if (!root) continue;
      let cart = carts.get(root);
      if (!cart || cart.first !== root.children[0] || cart.count !== root.children.length || cart.blob !== entry.contactShadow) {
        if (cart) restore(cart);
        cart = collect(root);
        cart.blob = entry.contactShadow;
        if (cart.blob) cart.blob.userData.sampleContact = sample;
        carts.set(root, cart);
      }
      cart.active = true;
    }
    for (const [root, cart] of carts) {
      if (!cart.active) {
        restore(cart);
        carts.delete(root);
      }
    }
  }

  function release() {
    if (!previous) return;
    for (const cart of carts.values()) restore(cart);
    carts.clear();
    for (const mesh of surfaces) mesh.castShadow = false;
    light.castShadow = false;
    shadow.dispose();
    shadow.map = shadow.mapPass = null;
    Object.assign(state, previous);
    previous = null;
  }

  function applyQualityTier({ dynamicShadowSize: size }) {
    if (disposed || !preview || !state || menuPreview) return;
    if (!size) return release();
    if (previous && shadow.mapSize.x === size) return;
    release();
    previous = { enabled: state.enabled, type: state.type };
    state.enabled = true;
    state.type = THREE.PCFShadowMap;
    // Fixed moon direction. Include roof corners, raised decks and launch height.
    Object.assign(shadow.camera, { left: -54, right: 54, bottom: -52, top: 52, near: 0.5, far: 123 });
    shadow.camera.updateProjectionMatrix();
    shadow.mapSize.set(size, size);
    Object.assign(shadow, { bias: -0.00022, normalBias: 0.04, autoUpdate: true, needsUpdate: true });
    for (const mesh of surfaces) mesh.castShadow = true;
    light.castShadow = true;
    update();
  }

  return { addSurface(mesh) { surfaces.push(mesh); }, applyQualityTier, update,
    dispose() { disposed = true; release(); } };
}
