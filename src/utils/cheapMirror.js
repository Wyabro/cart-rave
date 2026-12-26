/**
 * cheapMirror.js — Classic vinyl floor reflection: cart-first pass.
 *
 * The stock Reflector re-renders the entire scene, including thousands of
 * crowd instances + stadium shell. Those drown out the carts that actually
 * matter in the spinning floor. This module:
 * 1. Registers heavy décor roots to hide during the reflection sub-render.
 * 2. Wraps Reflector.onBeforeRender so those roots stay out of the RT.
 *
 * Intentionally does NOT skip frames or reuse a stale RT — that read as
 * jitter on the rotating vinyl (see revert of budget-gated mirror).
 */

/** @type {import("three").Object3D[]} */
const mirrorExcludeRoots = [];
const groupsWithLights = new WeakSet();

/**
 * Registers a root that must not appear in the Classic floor reflection.
 * Safe to call multiple times with the same object.
 * @param {import("three").Object3D | null | undefined} obj
 */
export function registerMirrorExclude(obj) {
  if (!obj) return;
  if (mirrorExcludeRoots.includes(obj)) return;
  mirrorExcludeRoots.push(obj);
  // The billboard groups its geometry and two point lights together.
  if ("isGroup" in obj && obj.children.some((child) => "isLight" in child)) {
    groupsWithLights.add(obj);
  }
}

/**
 * Removes a root from the Classic floor reflection exclude list.
 * Safe to call if the object is null, undefined, or not registered.
 * @param {import("three").Object3D | null | undefined} obj
 */
export function unregisterMirrorExclude(obj) {
  if (!obj) return;
  const idx = mirrorExcludeRoots.indexOf(obj);
  if (idx !== -1) mirrorExcludeRoots.splice(idx, 1);
}

/**
 * The arena can register the shaft and label before the stadium loads.
 * @param {import("three").Scene} [keepScene] Retain live roots in this scene.
 */
export function clearMirrorExcludes(keepScene) {
  let kept = 0;
  if (keepScene) {
    for (const root of mirrorExcludeRoots) {
      let node = root;
      while (node.parent && node !== keepScene) node = node.parent;
      if (node === keepScene) mirrorExcludeRoots[kept++] = root;
    }
  }
  mirrorExcludeRoots.length = kept;
}

/** @returns {number} */
export function getMirrorExcludeCount() {
  return mirrorExcludeRoots.length;
}

/** @returns {import("three").Object3D[]} */
export function getMirrorExcludeRoots() {
  return mirrorExcludeRoots;
}

/**
 * Wraps a three.js Reflector's onBeforeRender so the reflection pass hides
 * registered décor for the duration of the sub-render, then restores it.
 * Carts, booths, stage, and the record stay visible in the mirror.
 *
 * @param {import("three").Mesh & { onBeforeRender?: Function, isReflector?: boolean }} reflector
 * @param {{begin: () => void, end: () => void}} [cartReflections]
 * @returns {import("three").Mesh & { onBeforeRender?: Function, isReflector?: boolean }}
 */
export function installCheapMirrorPass(reflector, cartReflections) {
  if (!reflector || typeof reflector.onBeforeRender !== "function") return reflector;

  const baseOnBeforeRender = reflector.onBeforeRender.bind(reflector);
  /** @type {import("three").Object3D[]} */
  const hidden = [];
  /** @type {import("three").Light[]} */
  const muted = [];
  /** @type {number[]} */
  const intensities = [];

  /** @param {import("three").Object3D} obj */
  function exclude(obj) {
    if (!obj.visible) return;
    // Removing lights changes the shader key. Keep the same light slots as
    // the outer render so the first reflection can reuse its PBR programs.
    const light = /** @type {import("three").SpotLight} */ (obj);
    if (("isPointLight" in obj || light.isSpotLight) && !light.castShadow && !light.map && !light.children.length) {
      if (!light.intensity) return;
      muted.push(light);
      intensities.push(light.intensity);
      light.intensity = 0;
    } else {
      obj.visible = false;
      hidden.push(obj);
    }
  }

  reflector.onBeforeRender = function cartFirstMirrorOnBeforeRender(renderer, scene, camera) {
    // The outer render just updated world matrices. The mirror only changes
    // visibility and instance buffers. Its camera still updates independently.
    const autoUpdate = scene?.matrixWorldAutoUpdate;
    try {
      for (const root of mirrorExcludeRoots) {
        if (!root.visible) continue;
        if (groupsWithLights.has(root)) {
          for (const child of root.children) exclude(child);
        } else exclude(root);
      }
      if (autoUpdate) scene.matrixWorldAutoUpdate = false;
      cartReflections?.begin();
      baseOnBeforeRender(renderer, scene, camera);
    } finally {
      if (autoUpdate) scene.matrixWorldAutoUpdate = true;
      for (let i = 0; i < hidden.length; i += 1) {
        hidden[i].visible = true;
      }
      for (let i = 0; i < muted.length; i += 1) {
        muted[i].intensity = intensities[i];
      }
      hidden.length = muted.length = intensities.length = 0;
      cartReflections?.end();
    }
  };

  reflector.userData = reflector.userData || {};
  reflector.userData.cheapMirror = true;
  return reflector;
}
