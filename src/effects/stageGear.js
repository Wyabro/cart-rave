import * as THREE from "three";
import { mergeStaticMeshesByMaterial } from "../utils/mergeStaticMeshes.js";

export const monitorPositions = [-4.4, -1.7, 1.7, 4.4];
export const caseStacks = [
  { x: -5.2, z: -1.4, w: 1.7, h: 1.1, d: 1.15 },
  { x: -5.1, z: -1.3, w: 1.25, h: 0.78, d: 0.95, yOff: 1.1 },
  { x: 5.2, z: -1.4, w: 1.75, h: 1.15, d: 1.15 },
  { x: 5.3, z: -1.35, w: 1.3, h: 0.82, d: 0.92, yOff: 1.15 },
];

// One lazy load per kit, independent of the number of trips through the picker.
// Swap as a unit so a missing asset never leaves holes in the procedural stage.
export function mountStageGear(stage, fallback, caseMaterial, cyan, deckY) {
  const controller = new AbortController();
  const { signal } = controller;
  const gear = new THREE.Group();
  gear.name = "classicStageGear";
  const resources = new Set();
  function dispose() {
    controller.abort();
    gear.removeFromParent();
    for (const item of resources) item.dispose();
    resources.clear();
  }

  async function load() {
    const { loadStockProp } = await import("../levels/stockProps.js");
    if (signal.aborted) return;
    const kit = [
      { kind: "speaker", count: monitorPositions.length, fill: 0x778bcd },
      { kind: "flightcase", count: caseStacks.length, fill: 0x545084 },
      { kind: "headphones", count: 1, fill: 0xb0bfff },
    ];
    const models = await Promise.all(kit.map(
      ({ kind }) => loadStockProp(kind, item => resources.add(item), signal),
    ));
    if (signal.aborted || models.some(model => model?.children.length !== 1)) {
      dispose();
      return;
    }

    // The stage GLBs are each baked to one material. Let the artwork catch the
    // beat lighting, with a little reflected violet fill in the darkest gaps.
    const [speakers, cases, phones] = models.map((model, i) => {
      const part = /** @type {THREE.Mesh} */ (model.children[0]);
      const mat = /** @type {THREE.MeshStandardMaterial} */ (part.material);
      mat.emissiveMap = mat.map;
      mat.emissive.setHex(kit[i].fill);
      mat.metalness *= 0.48;
      const mesh = new THREE.InstancedMesh(part.geometry, mat, kit[i].count);
      mesh.name = model.name;
      resources.add(mesh);
      gear.add(mesh);
      return mesh;
    });
    const pose = new THREE.Object3D();
    const tilt = 0.22;
    pose.scale.set(0.72, 0.56, 1.15);
    pose.rotation.set(-tilt, -Math.PI / 2, 0);
    monitorPositions.forEach((x, i) => {
      pose.position.set(x, deckY + 0.28 * Math.cos(tilt) + 0.36 * Math.sin(tilt), 4.35);
      pose.updateMatrix();
      speakers.setMatrixAt(i, pose.matrix);
    });
    pose.rotation.set(0, 0, 0);
    caseStacks.forEach(({ x, z, w, h, d, yOff = 0 }, i) => {
      pose.position.set(x, deckY + yOff + h / 2, z);
      pose.scale.set(w, h, d);
      pose.updateMatrix();
      cases.setMatrixAt(i, pose.matrix);
    });
    pose.position.set(0, deckY + 1.73 + 0.175, 1.9);
    pose.scale.set(0.86, 0.35, 1);
    pose.rotation.y = -Math.PI / 2;
    pose.updateMatrix();
    phones.setMatrixAt(0, pose.matrix);

    // Move the original pulsing cyan accents onto the outer sides of the cups.
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.012, 6, 24), cyan);
      ring.position.set(side * 0.410, deckY + 1.909, 2.166);
      ring.rotation.set(0, side * 1.025, side * 0.13, "ZYX");
      gear.add(ring);
    }
    mergeStaticMeshesByMaterial(gear);
    for (const mesh of gear.children) {
      if (mesh.material === cyan) resources.add(mesh.geometry);
    }

    fallback.removeFromParent();
    for (const mesh of fallback.children) mesh.geometry.dispose();
    // Only the case finish belongs exclusively to the fallback. The stage
    // still uses the other materials and all the deck maps.
    caseMaterial.dispose();
    stage.add(gear);
  }

  load().catch(error => {
    if (!signal.aborted) console.warn("Using procedural stage gear", error);
    dispose();
  });
  return dispose;
}
