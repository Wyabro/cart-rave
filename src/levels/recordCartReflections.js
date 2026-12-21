import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The dark record mostly shows the underside of a cart. Keep the actual
// basket, decals and face, but batch the small parts below the rim.
const PACK_COLORS = {
  milk: 0x91bddb, cereal: 0xffcc44, soda: 0xb52942,
  soup: 0xe38945, orange: 0xff8723, baguette: 0xca8548,
};

function casterGeometry() {
  // Authored caster space, before the GLTF model scale. +Z points outboard.
  const parts = [];
  function part(geometry, hex) {
    const color = new THREE.Color(hex);
    const colors = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, color.r, color.g, color.b);
    geometry.setAttribute("color", colors);
    parts.push(geometry);
  }
  const tire = new THREE.LatheGeometry([
    [0.08, -0.071], [0.148, -0.071], [0.178, -0.046],
    [0.178, 0.046], [0.148, 0.071], [0.08, 0.071],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 14);
  part(tire.rotateX(Math.PI / 2), 0x15121d);
  part(new THREE.CylinderGeometry(0.084, 0.084, 0.15, 12).rotateX(Math.PI / 2), 0x79718d);
  part(new THREE.CylinderGeometry(0.046, 0.046, 0.16, 8).rotateX(Math.PI / 2), 0x343047);
  part(new THREE.BoxGeometry(0.105, 0.055, 0.11).translate(0, 0, -0.11), 0x4f4b61);
  part(new THREE.CylinderGeometry(0.07, 0.04, 0.19, 6).translate(0, 0.09, -0.154), 0x78768a);
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** @param {THREE.Scene} scene */
export function createRecordCartReflections(scene) {
  // Four live carts, four casters each. Leave any overflow on its original mesh.
  const wheels = new THREE.InstancedMesh(casterGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), 16);
  // Four full grocery bays. Each has 30 playable items and 60 support pieces.
  const packs = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4 * (30 + 60));
  wheels.name = "recordMirrorCasters";
  packs.name = "recordMirrorCargo";
  packs.setColorAt(0, new THREE.Color());
  packs.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const batches = [wheels, packs];
  for (const mesh of batches) {
    mesh.visible = false;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
  }
  /** @type {THREE.Object3D[]} */
  const hidden = [];
  const matrix = new THREE.Matrix4();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  const local = new THREE.Matrix4();
  const color = new THREE.Color();

  function hide(node) {
    hidden.push(node);
    node.visible = false;
  }

  function addCaster({ swivelPivot, rollPivot, wheelRollAxis }) {
    if (!swivelPivot?.visible || !rollPivot?.visible || rollPivot.parent !== swivelPivot ||
        wheelRollAxis !== "z" || wheels.count >= wheels.instanceMatrix.count) return;
    // Follow steering but ignore roll on the rotationally symmetric tire.
    const { x, y, z } = rollPivot.position;
    matrix.makeTranslation(x, y, z);
    if (z < 0) matrix.scale(size.set(-1, 1, -1));
    matrix.premultiply(swivelPivot.matrixWorld);
    wheels.setMatrixAt(wheels.count++, matrix);
    hide(swivelPivot);
  }

  function addPacks(source) {
    if (!source.visible || !source.isInstancedMesh || !source.count ||
        packs.count + source.count > packs.instanceMatrix.count) return;
    const geometry = source.geometry;
    const hex = PACK_COLORS[geometry.userData.groceryName];
    if (!hex && !(source.userData.isThemedBasketBase && source.material.color)) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    geometry.boundingBox.getSize(size);
    geometry.boundingBox.getCenter(center);
    local.makeTranslation(center.x, center.y, center.z).scale(size);
    if (hex) color.setHex(hex);
    else color.copy(source.material.color).multiplyScalar(0.32);
    for (let i = 0; i < source.count; i++) {
      source.getMatrixAt(i, matrix);
      matrix.multiply(local).premultiply(source.matrixWorld);
      packs.setColorAt(packs.count, color);
      packs.setMatrixAt(packs.count++, matrix);
    }
    hide(source);
  }

  function addShotPart(node) {
    if (node.userData.wheelRollAxis === "z") {
      addCaster({ swivelPivot: node.parent, rollPivot: node, wheelRollAxis: "z" });
    } else if (node.isInstancedMesh) addPacks(node);
  }

  function visibleModel(child) {
    return child.name === "RaveGltfModel" && child.visible;
  }

  function begin() {
    for (const mesh of batches) mesh.count = 0;
    for (const cart of scene.children) {
      if (!cart.visible) continue;
      // The shot copies sit under a stage instead of at the scene root.
      // Keep their wheels and cargo on the same mirror path when the receipt widens the view.
      if (cart.name === "victoryPodium" || cart.name === "matchReplay") {
        cart.traverseVisible(addShotPart);
        continue;
      }
      if (!cart.userData.isRaveGltf) continue;
      const casters = cart.userData.cartVisual?.casters;
      if (!casters || !cart.children.some(visibleModel)) continue;
      for (const caster of casters) {
        if (caster) addCaster(caster);
      }
      // Keep themed hero items and their animation. Only simplify the lower fill.
      const theme = cart.userData.themedBasketState;
      if (theme?.wrapper?.visible && theme.baseGroup?.visible) {
        theme.baseGroup.traverseVisible(addPacks);
      }
      for (const bay of cart.children) {
        if (bay.name !== "cargoBay" || !bay.visible) continue;
        for (const child of bay.children) {
          if (child === bay.userData.cargoSupport && child.visible) {
            for (const support of child.children) addPacks(support);
          } else addPacks(child);
        }
      }
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function end() {
    for (const node of hidden) node.visible = true;
    hidden.length = 0;
    for (const mesh of batches) mesh.visible = false;
  }

  function dispose() {
    end();
    for (const mesh of batches) {
      scene.remove(mesh);
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return { begin, end, dispose };
}
