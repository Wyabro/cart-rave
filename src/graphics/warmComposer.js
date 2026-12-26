import * as THREE from "three";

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
  const pending = [];
  const gl = renderer.getContext();
  let next = 0;
  while (next < objects.length && !isStale()) {
    const first = next;
    const start = renderer.info.programs.length;
    const batch = new THREE.Group();
    // WebGLRenderer.compile traverses the target scene for visible lights,
    // then this group for materials, including hidden warm-up anchors.
    batch.traverse = (visit) => {
      do {
        visit(objects[next++]);
      } while (next < objects.length && renderer.info.programs.length - start < 4);
    };
    pending.push(renderer.compileAsync(batch, camera, scene));
    // The safe compiler resolves on a driver error, even before traversal.
    if (next === first) break;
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
    // OutputPass chooses its defines inside render().
    if (pass.isOutputPass) continue;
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
