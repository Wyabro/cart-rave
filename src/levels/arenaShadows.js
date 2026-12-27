import * as THREE from "three";
import { getDebugParams } from "../utils/debugParams.js";
import { contactSampler } from "./stageContact.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";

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
  classicRecord: { width: 28, bottom: -19.6, top: 30.2, mapScale: [1920 / 2048, 1792 / 2048], near: 25, far: 115, bias: -0.00016, normalBias: 0.028 },
  backrooms: { width: 41, bottom: -43, top: 46, mapScale: [1536 / 2048, 1664 / 2048], near: 40, far: 145, bias: -0.00015, normalBias: 0.035 },
  lastCheckout: { width: 41, bottom: -27, top: 41, near: 25, far: 140, bias: -0.00015, normalBias: 0.035 },
  slickrockDivide: { width: 38, bottom: -34, top: 34, near: 36, far: 160, bias: -0.00018, normalBias: 0.055 },
  rooftop: { width: 54, bottom: -52, top: 52, near: 0.5, far: 123, bias: -0.00022, normalBias: 0.04 },
  zanzibar: { width: 46, bottom: -10, top: 26, near: 27, far: 135, bias: -0.00012, normalBias: 0.035 },
};

/**
 * @param {"rooftop" | "zanzibar" | "slickrockDivide" | "lastCheckout" | "backrooms" | "classicRecord"} arena
 * @param {THREE.DirectionalLight} light
 * @param {{ renderer?: any, getCarts?: () => any[], menuPreview?: boolean }} options
 * @param {boolean} [enabled]
 */
export function arenaShadows(arena, light, { renderer, getCarts, menuPreview }, enabled = !!renderer?.shadowMap && getDebugParams().directionalShadows) {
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
    // The reflection and main camera share one world-space map per frame.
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

  function stopMoving() {
    for (const cart of carts.values()) restore(cart);
    carts.clear();
    for (const mesh of casters) mesh.castShadow = false;
    moving = false;
  }

  function release() {
    if (!previous) return;
    stopMoving();
    shadow.intensity = previous.intensity;
    light.castShadow = false;
    shadow.dispose();
    shadow.map = shadow.mapPass = null;
    state.enabled = previous.enabled;
    state.type = previous.type;
    previous = null;
  }

  function applyQualityTier({ dynamicShadowSize, staticShadowSize }) {
    if (disposed || !state) return;
    const dynamic = !!(enabled && !menuPreview && dynamicShadowSize);
    const size = dynamic ? dynamicShadowSize : hasStaticMap ? staticShadowSize : 0;
    // Adding or removing a shadow light mid-round recompiles every lit
    // material. Leave the binding idle, or absent, until the next covered load.
    const live = isLiveQualityStep();
    if (live && !previous) return;
    if (!size && live) {
      stopMoving();
      shadow.intensity = 0;
      shadow.autoUpdate = shadow.needsUpdate = false;
      return;
    }
    if (!size) return release();
    // Trim unused map borders along with the camera bounds to preserve texels per meter.
    const profile = profiles[arena];
    const scale = "mapScale" in profile ? profile.mapScale : null;
    const mapWidth = scale ? Math.ceil(size * scale[0]) : size;
    const mapHeight = scale ? Math.ceil(size * scale[1]) : size;
    if (previous && shadow.mapSize.x === mapWidth && shadow.mapSize.y === mapHeight && moving === dynamic) {
      // Static scenery density can change even when the resolution stays the same.
      if (!dynamic) shadow.needsUpdate = true;
      return;
    }
    release();
    if (dynamic) directionalShadow ??= { sampleContact: contactSampler(surfaces), contactScale: 0.25 };
    previous = { enabled: state.enabled, type: state.type, intensity: shadow.intensity };
    state.enabled = true;
    state.type = THREE.PCFShadowMap;
    const { width, bottom, top, near, far, bias, normalBias } = profile;
    Object.assign(shadow.camera, { left: -width, right: width, bottom, top, near, far });
    shadow.camera.updateProjectionMatrix();
    if (arena === "backrooms") shadow.camera.up.set(0, 0, -1);
    shadow.mapSize.set(mapWidth, mapHeight);
    Object.assign(shadow, { bias, normalBias, autoUpdate: dynamic && !["lastCheckout", "backrooms", "classicRecord", "rooftop"].includes(arena), needsUpdate: true });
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
