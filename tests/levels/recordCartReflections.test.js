import * as THREE from "three";
import { expect, it } from "vitest";
import { createRecordCartReflections } from "../../src/levels/recordCartReflections.js";
import { installCheapMirrorPass } from "../../src/utils/cheapMirror.js";
import { mountCart } from "../../src/effects/podiumStage.js";

function fixture() {
  const scene = new THREE.Scene();
  const reflection = createRecordCartReflections(scene);
  const wheels = scene.getObjectByName("recordMirrorCasters");
  const packs = scene.getObjectByName("recordMirrorCargo");
  const cart = new THREE.Group();
  const model = new THREE.Group();
  model.name = "RaveGltfModel";
  const swivelPivot = new THREE.Group();
  const rollPivot = new THREE.Group();
  swivelPivot.add(rollPivot);
  model.add(swivelPivot);
  const bay = new THREE.Group();
  bay.name = "cargoBay";
  const items = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2, 3), new THREE.MeshBasicMaterial(), 2);
  items.geometry.userData.groceryName = "milk";
  bay.add(items);
  cart.add(model, bay);
  scene.add(cart);
  cart.userData.isRaveGltf = true;
  cart.userData.cartVisual = { casters: [{ swivelPivot, rollPivot, wheelRollAxis: "z" }] };
  return { scene, reflection, wheels, packs, cart, model, swivelPivot, rollPivot, bay, items };
}

it("uses the steered axle and the live item transforms only inside the mirror", () => {
  const { scene, reflection, wheels, packs, cart, swivelPivot, rollPivot, items } = fixture();
  cart.position.set(4, 2, 6);
  swivelPivot.rotation.y = Math.PI / 2;
  rollPivot.position.z = -0.2;
  items.count = 1;
  items.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 1, 0));
  scene.updateMatrixWorld();
  expect(wheels.visible || packs.visible).toBe(false);
  reflection.begin();
  expect(swivelPivot.visible || items.visible).toBe(false);
  expect(wheels.count).toBe(1);
  expect(packs.count).toBe(1);
  const matrix = new THREE.Matrix4();
  wheels.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBeCloseTo(3.8);
  expect(matrix.determinant()).toBeGreaterThan(0);
  packs.getMatrixAt(0, matrix);
  expect(new THREE.Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([4, 3, 6]);
  expect(new THREE.Vector3().setFromMatrixScale(matrix).toArray()).toEqual([1, 2, 3]);
  reflection.end();
  expect(swivelPivot.visible && items.visible).toBe(true);
  items.count = 0;
  cart.visible = false;
  reflection.begin();
  expect(wheels.count + packs.count).toBe(0);
  reflection.end();
  reflection.dispose();
  expect(scene.children).toEqual([cart]);
});

it("keeps hidden parts hidden and restores the full model when a mirror draw fails", () => {
  const { reflection, wheels, packs, swivelPivot, items } = fixture();
  const mirror = new THREE.Mesh();
  swivelPivot.visible = false;
  mirror.onBeforeRender = () => {
    expect(wheels.visible).toBe(false);
    expect(packs.visible).toBe(true);
    throw new Error("draw failed");
  };
  installCheapMirrorPass(mirror, reflection);
  expect(() => mirror.onBeforeRender()).toThrow("draw failed");
  expect(swivelPivot.visible || packs.visible).toBe(false);
  expect(items.visible).toBe(true);
  reflection.dispose();
});

it("keeps the themed display, batches only its base and falls back on overflow", () => {
  const { cart, model, reflection, items, packs } = fixture();
  const wrapper = new THREE.Group();
  const baseGroup = new THREE.Group();
  const display = new THREE.Mesh();
  model.add(wrapper);
  wrapper.add(baseGroup, display);
  baseGroup.add(items);
  items.userData.isThemedBasketBase = true;
  delete items.geometry.userData.groceryName;
  reflection.begin();
  expect(packs.count).toBe(0);
  reflection.end();
  cart.userData.themedBasketState = { wrapper, baseGroup };
  reflection.begin();
  expect(packs.count).toBe(2);
  expect(display.visible).toBe(true);
  expect(items.visible).toBe(false);
  reflection.end();
  items.count = packs.instanceMatrix.count + 1;
  reflection.begin();
  expect(items.visible).toBe(true);
  expect(packs.count).toBe(0);
  reflection.end();
  reflection.dispose();
});

it.each(["victoryPodium", "matchReplay"])("batches copied wheels and cargo in %s only for the mirror", name => {
  const { scene, reflection, wheels, packs, cart, items, swivelPivot, rollPivot } = fixture();
  swivelPivot.userData.forkGroupId = 0;
  rollPivot.userData.wheelRollAxis = "z";
  rollPivot.position.set(1, 2, 3);
  rollPivot.add(new THREE.Mesh());
  const stage = new THREE.Group();
  stage.name = name;
  scene.add(stage);
  const column = new THREE.Group();
  stage.add(column);
  const rig = { column, instances: [] };
  const base = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 1);
  base.userData.isThemedBasketBase = true;
  cart.add(base);
  mountCart(rig, { mesh: cart });
  cart.visible = false;
  scene.updateMatrixWorld();
  reflection.begin();
  expect(packs.count).toBe(3);
  expect(wheels.count).toBe(1);
  const matrix = new THREE.Matrix4();
  wheels.getMatrixAt(0, matrix);
  expect(new THREE.Vector3().setFromMatrixPosition(matrix)).toEqual(rollPivot.position);
  expect(rig.instances.every(mesh => !mesh.visible)).toBe(true);
  expect(items.visible && base.visible).toBe(true);
  reflection.end();
  expect(rig.instances.every(mesh => mesh.visible)).toBe(true);
  mountCart(rig, null);
  reflection.dispose();
});

it("keeps all four full grocery bays on the cheap mirror path", () => {
  const { scene, reflection, packs, cart, items } = fixture();
  cart.visible = false;
  const stage = new THREE.Group();
  stage.name = "victoryPodium";
  scene.add(stage);
  for (let i = 0; i < 4; i++) {
    stage.add(new THREE.InstancedMesh(items.geometry, items.material, 30));
    stage.add(new THREE.InstancedMesh(items.geometry, items.material, 60));
  }
  reflection.begin();
  expect(packs.count).toBe(360);
  expect(stage.children.every(item => !item.visible)).toBe(true);
  reflection.end();
  expect(stage.children.every(item => item.visible)).toBe(true);
  reflection.dispose();
});
