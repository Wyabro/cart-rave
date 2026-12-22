import * as THREE from "three";
import { CameraMode, hideCameraBlockers } from "../camera.js";

// Use the rival's animated geometry with a separate translucent finish. The
// production paint, shared grocery materials and shadow settings stay intact.
/** @type {THREE.Object3D[]} */
const blockers = [];
const silhouettes = new THREE.Group();
/** @type {WeakMap<THREE.Object3D, THREE.Mesh>} */
const copies = new WeakMap();
/** @type {THREE.MeshBasicMaterial[]} */
const finishes = [];

const finishFor = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });

/**
 * The see-through finish needs its own shaders, one for plain parts and one for
 * the animated face. Without these, the first cart to block the view compiles
 * both in a live frame. Add the group behind a loading screen and keep it.
 */
export function silhouetteWarmup(root) {
  const group = new THREE.Group(), finish = finishFor();
  group.name = "silhouetteWarmup";
  group.scale.setScalar(.001);
  const kinds = new Set();
  root.traverse(node => {
    if (!node.isMesh || node.isInstancedMesh || node.userData.isThemedBasket) return;
    const morphs = node.geometry?.morphAttributes?.position?.length ?? 0;
    if (kinds.has(morphs)) return;
    kinds.add(morphs);
    const anchor = new THREE.Mesh(node.geometry, finish);
    anchor.frustumCulled = false;
    group.add(anchor);
  });
  return { group, dispose: () => { group.removeFromParent(); finish.dispose(); } };
}

function silhouetteFinish(slot) {
  return finishes[slot] ??= new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
  });
}

// WebGPU needs both the main and reflected transparent pipelines. Use one
// cart's real vertex layouts during the existing hidden render. Never edit
// the live meshes or dispose their shared geometry.
export function prepareCartSilhouettes(scene) {
  const root = scene.children.find(child => child.userData.isRaveGltf);
  if (!root) return;
  const group = new THREE.Group();
  group.scale.setScalar(0);
  const seen = new Set();
  root.traverseVisible(node => {
    if (!node.isMesh || !node.geometry || node.userData.isThemedBasket ||
        node.isInstancedMesh || seen.has(node.geometry)) return;
    seen.add(node.geometry);
    const proxy = new THREE.Mesh(node.geometry, silhouetteFinish(0));
    proxy.frustumCulled = false;
    group.add(proxy);
  });
  scene.add(group);
  return () => group.removeFromParent();
}

export function beginCartSilhouettes(camera, scene, carts, slots, colorForSlot) {
  hideCameraBlockers(camera, carts, blockers);
  if (!blockers.length) return;
  for (const root of blockers) {
    const slot = carts.findIndex(cart => cart?.mesh === root);
    const finish = silhouetteFinish(slot);
    finish.color.setHex(colorForSlot(slots?.[slot]));
    // A cart right against the lens covers far more pixels than one at mid-distance.
    const distance = camera.position.distanceTo(root.position);
    finish.opacity = (.065 + .115 * THREE.MathUtils.smoothstep(distance, 1, 5)) / Math.sqrt(blockers.length);
    root.updateMatrixWorld();
    for (const child of root.children) child.traverseVisible(node => {
      // Instanced groceries have separate transforms. A plain mesh would
      // stack them at the batch origin. Keep only the cart silhouette.
      if (!node.isMesh || !node.geometry || node.userData.isThemedBasket) return;
      if ("isInstancedMesh" in node && node.isInstancedMesh) return;
      let part = copies.get(node);
      if (!part) {
        part = new THREE.Mesh(node.geometry, finish);
        part.matrixAutoUpdate = false;
        copies.set(node, part);
      }
      part.geometry = node.geometry;
      part.material = finish;
      part.matrix.copy(node.matrixWorld);
      silhouettes.add(part);
    });
  }
  scene.add(silhouettes);
}

export function endCartSilhouettes() {
  if (!blockers.length) return;
  silhouettes.removeFromParent();
  silhouettes.clear();
  for (const root of blockers) root.visible = true;
  blockers.length = 0;
}

/** @type {HTMLCanvasElement | null} */
let still = null;
let started = -1;

// Capture inside the render task, before the drawing buffer is cleared.
// Keep a settled frame for slow devices and guests without a respawn timer.
// Refresh it at the end so moving debris doesn't jump back during the dissolve.
export function updateRespawnView(camera, canvas, now, running, reducedMotion, respawnAtMs = null) {
  const { cameraMode, deathState } = camera.userData;
  if (running && cameraMode === CameraMode.DEATH && deathState) {
    if (started >= 0) clearRespawnView();
    if (still) {
      if (respawnAtMs != null && Math.abs(respawnAtMs - now) <= 40) {
        still.getContext("2d")?.drawImage(canvas, 0, 0, still.width, still.height);
      }
      return;
    }
    // The new fall camera lifts out of the shaft before it returns to chase.
    const elapsed = deathState.start == null ? deathState.elapsed * 1000 : now - deathState.start;
    if (elapsed < (camera.userData.followState?.fall ? 980 : 800) || !canvas?.width || !canvas.height) return;
    const image = document.createElement("canvas");
    const scale = Math.min(1, 1280 / canvas.width);
    image.width = Math.round(canvas.width * scale);
    image.height = Math.round(canvas.height * scale);
    const ctx = image.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(canvas, 0, 0, image.width, image.height);
    image.dataset.respawnView = "";
    image.setAttribute("aria-hidden", "true");
    image.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none";
    still = image;
    return;
  }
  if (!still) return;
  if (!running || cameraMode !== CameraMode.FOLLOW) {
    clearRespawnView();
    return;
  }
  if (started < 0) {
    started = now;
    canvas.after(still);
  }
  const t = Math.max(0, now - started) / (reducedMotion ? 140 : 260);
  if (t >= 1) clearRespawnView();
  else still.style.opacity = String((1 - t) ** 2);
}

function clearRespawnView() {
  still?.remove();
  still = null;
  started = -1;
}
