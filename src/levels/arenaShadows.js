import * as THREE from "three";
import { getDebugParams } from "../utils/debugParams.js";
import { contactSampler } from "./stageContact.js";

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

// Light-space bounds cover the deck, its corners, and airborne carts.
// The low setting sun compresses the playable deck vertically in light space.
const profiles = {
  classicRecord: { width: 30, bottom: -23, top: 34, near: 25, far: 115, bias: -0.00016, normalBias: 0.028 },
  backrooms: { width: 41, bottom: -43, top: 46, near: 40, far: 145, bias: -0.00015, normalBias: 0.035 },
  lastCheckout: { width: 41, bottom: -27, top: 41, near: 25, far: 140, bias: -0.00015, normalBias: 0.035 },
  slickrockDivide: { width: 38, bottom: -34, top: 34, near: 36, far: 160, bias: -0.00018, normalBias: 0.055 },
  rooftop: { width: 54, bottom: -52, top: 52, near: 0.5, far: 123, bias: -0.00022, normalBias: 0.04 },
  zanzibar: { width: 46, bottom: -10, top: 26, near: 27, far: 135, bias: -0.00012, normalBias: 0.035 },
};

/**
 * @param {"rooftop" | "zanzibar" | "slickrockDivide" | "lastCheckout" | "backrooms" | "classicRecord"} arena
 * @param {THREE.DirectionalLight} light
 * @param {{ renderer?: any, getCarts?: () => any[], menuPreview?: boolean }} options
 * @param {boolean} [preview]
 */
export function arenaShadows(arena, light, { renderer, getCarts, menuPreview }, preview = !!renderer?.shadowMap && getDebugParams().directionalShadows) {
  const state = renderer?.shadowMap;
  const hasStaticMap = arena === "slickrockDivide";
  const surfaces = [];
  const casters = [];
  let directionalShadow;
  const carts = new Map();
  const shadow = light.shadow;
  let previous;
  let moving = false;
  let disposed = false;

  function restore(cart) {
    for (const [mesh, value] of cart.flags) mesh.castShadow = value;
    if (cart.blob?.userData.directionalShadow === directionalShadow) delete cart.blob.userData.directionalShadow;
  }

  function update() {
    if (!moving) return;
    // The floor mirror and main camera share one world-space map per frame.
    if (!shadow.autoUpdate) shadow.needsUpdate = true;
    for (const cart of carts.values()) cart.active = false;
    for (const entry of getCarts?.() ?? []) {
      const root = entry?.mesh;
      if (!root) continue;
      let cart = carts.get(root);
      if (!cart || cart.first !== root.children[0] || cart.count !== root.children.length || cart.blob !== entry.contactShadow) {
        if (cart) restore(cart);
        cart = collect(root);
        cart.blob = entry.contactShadow;
        if (cart.blob) cart.blob.userData.directionalShadow = directionalShadow;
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
    for (const mesh of casters) mesh.castShadow = false;
    light.castShadow = false;
    shadow.dispose();
    shadow.map = shadow.mapPass = null;
    Object.assign(state, previous);
    previous = null;
    moving = false;
  }

  function applyQualityTier({ dynamicShadowSize, staticShadowSize }) {
    if (disposed || !state) return;
    const dynamic = !!(preview && !menuPreview && dynamicShadowSize);
    const size = dynamic ? dynamicShadowSize : hasStaticMap ? staticShadowSize : 0;
    if (!size) return release();
    // Align the map with the square tile grid. Keep the original texels per meter.
    const store = arena === "backrooms";
    const mapWidth = store ? Math.ceil(size * 1536 / 2048) : size;
    const mapHeight = store ? Math.ceil(size * 1664 / 2048) : size;
    if (previous && shadow.mapSize.x === mapWidth && moving === dynamic) {
      // Static scenery density can change even when the resolution stays the same.
      if (!dynamic) shadow.needsUpdate = true;
      return;
    }
    release();
    if (dynamic) directionalShadow ??= { sampleContact: contactSampler(surfaces), contactScale: 0.25 };
    previous = { enabled: state.enabled, type: state.type };
    state.enabled = true;
    state.type = THREE.PCFShadowMap;
    const { width, bottom, top, near, far, bias, normalBias } = profiles[arena];
    Object.assign(shadow.camera, { left: -width, right: width, bottom, top, near, far });
    shadow.camera.updateProjectionMatrix();
    if (store) shadow.camera.up.set(0, 0, -1);
    shadow.mapSize.set(mapWidth, mapHeight);
    Object.assign(shadow, { bias, normalBias, autoUpdate: dynamic && !["lastCheckout", "backrooms", "classicRecord"].includes(arena), needsUpdate: true });
    for (const mesh of casters) mesh.castShadow = true;
    light.castShadow = true;
    moving = dynamic;
    update();
  }

  return {
    addSurface(mesh) { surfaces.push(mesh); if (!mesh.castShadow) casters.push(mesh); },
    addCaster(mesh) { casters.push(mesh); },
    applyQualityTier, update,
    dispose() { disposed = true; release(); },
  };
}
