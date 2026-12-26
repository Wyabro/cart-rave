import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// Allow Three to select its actual shaders without drawing, clearing or
// changing targets on the live renderer. CubeCamera also toggles XR.
function compileView(renderer) {
  const view = Object.create(renderer);
  view.xr = { enabled: false };
  view.setRenderTarget = view.clear = view.render = () => {};
  return view;
}

/**
 * Three builds its convolution materials inside fromScene(). Run it once
 * with compile-only draws so all five room programs can link in parallel.
 * Keep them alive until the real bake has acquired the same programs.
 * @template T
 * @param {THREE.WebGLRenderer & { isWebGLRenderer?: boolean }} renderer
 * @param {() => T} bake
 */
export async function warmRoom(renderer, bake) {
  if (!renderer.isWebGLRenderer || !renderer.extensions.has("KHR_parallel_shader_compile")) return bake();
  const view = compileView(renderer);
  const room = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(view);
  const pending = [];
  const seen = new Set();
  view.render = (object, camera) => {
    // All six faces use the same program. Three reuses one box for
    // different filtering materials, so deduplicate by material.
    const key = object.material ?? object;
    if (seen.has(key)) return;
    seen.add(key);
    pending.push(renderer.compileAsync(object, camera));
  };
  try {
    const scratch = new THREE.WebGLRenderTarget(1, 1);
    const previous = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const mip = renderer.getActiveMipmapLevel();
    try {
      renderer.setRenderTarget(scratch);
      generator.fromScene(room).dispose();
      renderer.getContext().flush();
    } finally {
      renderer.setRenderTarget(previous, face, mip);
      scratch.dispose();
    }
    await Promise.all(pending);
  } catch (error) {
    console.warn("[CartRave] room shader warm-up failed, using the normal bake:", error);
  }
  try {
    return bake();
  } finally {
    room.dispose();
    generator.dispose();
  }
}

/**
 * Resolve Three's lazy uniform and attribute lookups before queuing
 * the reflection draws. A lookup after a draw can stall on GPU work.
 * @param {THREE.WebGLRenderer} renderer
 */
export function prepareColdBindings(renderer) {
  if (!renderer.extensions.has("KHR_parallel_shader_compile")) return;
  for (const program of renderer.info.programs ?? []) {
    // Three r185 exposes isReady at runtime, but not in its declarations.
    const live = /** @type {typeof program & { isReady?: () => boolean }} */ (program);
    if (live.program && live.isReady?.()) live.getUniforms();
  }
}

/**
 * A single burst of arena shaders stalls Chrome's GPU process even with
 * parallel linking. Submit a few new programs per frame, letting their
 * readiness polls overlap. Never reparent objects or duplicate lights.
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 * @param {() => boolean} isStale
 */
export async function compileColdScene(renderer, scene, camera, isStale) {
  const objects = [];
  scene.traverse((object) => {
    if ("material" in object) objects.push(object);
  });
  // The first environment capture otherwise uploads every canvas at once.
  // Use only existing compile frames. Anything left is uploaded by Three
  // on first use, so texture preparation never adds a frame to the gate.
  const maps = new Set();
  scene.traverseVisible((object) => {
    if (!("material" in object)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material?.visible) continue;
      for (const value of Object.values(material)) {
        if (value?.isCanvasTexture) maps.add(value);
      }
    }
  });
  const uploads = maps.values();
  const pending = [];
  const gl = renderer.getContext();
  const hasTargetApi = typeof renderer.getRenderTarget === "function"
    && typeof renderer.setRenderTarget === "function";
  const target = hasTargetApi ? renderer.getRenderTarget() : null;
  let next = 0;
  while (next < objects.length && !isStale()) {
    if (hasTargetApi) renderer.setRenderTarget(target);
    const first = next;
    const start = renderer.info.programs.length;
    const batch = new THREE.Group();
    // WebGLRenderer.compile traverses the target scene for visible lights,
    // then this group for materials, including hidden warm-up anchors.
    batch.traverse = (visit) => {
      do {
        visit(objects[next++]);
      } while (next < objects.length && renderer.info.programs.length - start < 2);
    };
    pending.push(renderer.compileAsync(batch, camera, scene));
    // The safe compiler resolves on a driver error, even before traversal.
    if (next === first) break;
    for (let i = 0; i < 4; i++) {
      const texture = uploads.next();
      if (texture.done) break;
      renderer.initTexture(texture.value);
    }
    gl.flush();
    if (next < objects.length) await new Promise(requestAnimationFrame);
  }
  if (!isStale()) await Promise.all(pending);
}

/**
 * Compile the same full-screen materials as the first High frame while the
 * arena links. No draws or buffer swaps. The scene warm-up owns the current
 * offscreen target. Only the last enabled pass writes to the canvas.
 * @param {THREE.WebGLRenderer} renderer
 * @param {import("three/examples/jsm/postprocessing/EffectComposer.js").EffectComposer} composer
 * @param {THREE.Camera} camera
 */
export async function warmComposer(renderer, composer, camera) {
  const passes = composer.passes.filter((pass) => pass.enabled);
  const target = renderer.getRenderTarget();
  const offscreen = [];
  const screen = [];
  let swapped = false;
  for (const pass of /** @type {any[]} */ (passes)) {
    // Let OutputPass choose the real color-space and tone-mapping defines
    // without drawing or switching the live render target.
    if (pass.isOutputPass) {
      pass.render(compileView(renderer), composer.writeBuffer, composer.readBuffer);
    }
    const dest = pass === passes.at(-1) && composer.renderToScreen ? screen : offscreen;
    if (pass.ao) offscreen.push(pass.ao.gtaoMaterial, pass.ao.pdMaterial);
    if (pass.warmupMaterials) offscreen.push(...pass.warmupMaterials(swapped && !composer.writeBuffer.samples));
    if (pass.materialHighPassFilter) {
      offscreen.push(pass.materialHighPassFilter, ...pass.separableBlurMaterials, pass.compositeMaterial, pass.blendMaterial);
    }
    if (pass.material) dest.push(pass.material);
    if (pass.needsSwap) swapped = !swapped;
  }
  // Match Three's FullscreenTriangleGeometry. Both position and normal
  // presence affect the program key, even for shaders that ignore them.
  const geometry = new THREE.PlaneGeometry(2, 2).deleteAttribute("normal");
  const pending = [];
  try {
    if (offscreen.length) pending.push(renderer.compileAsync(new THREE.Mesh(geometry, offscreen), camera));
    if (screen.length) {
      renderer.setRenderTarget(null);
      pending.push(renderer.compileAsync(new THREE.Mesh(geometry, screen), camera));
    }
  } finally {
    renderer.setRenderTarget(target);
    geometry.dispose();
  }
  await Promise.all(pending);
}
