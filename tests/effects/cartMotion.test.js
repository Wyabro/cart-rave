import { expect, it, vi } from "vitest";
import { Group, Quaternion, Scene, Vector3 } from "three";
import { buildCart } from "../../src/carts/cart.js";
import { poseCartMotion, sampleCartMotion } from "../../src/effects/cartMotion.js";
import { triggerCartShatter, updateShatterEffect, cleanupShatter } from "../../src/cartShatter.js";
import { settingsStore } from "../../src/stores/settingsStore.js";

function makeCart() {
  const mesh = buildCart(0x00e5ff);
  mesh.position.set(7, 1, -3);
  return { mesh, body: { linvel: () => ({x: 19, y: -14, z: -12}), angvel: () => ({x: 1, y: -4, z: 0}) } };
}

it("rocks the cart against acceleration and leaves no pose on the next simulation step", () => {
  const cart = makeCart();
  const { mesh } = cart;
  const forward = new Vector3(0, 0, -8);
  sampleCartMotion(cart, new Vector3(), .016, 0);
  sampleCartMotion(cart, forward, .016, 16);
  const restore = poseCartMotion([null, cart], 16, true);
  const pitch = mesh.rotation.x;
  restore();
  expect(pitch).toBeGreaterThan(0);
  expect(mesh.quaternion.angleTo(new Quaternion())).toBe(0);
  expect(forward.z).toBe(-8);
  expect(poseCartMotion([cart], 16, false)).toBeUndefined();
  // During hit-stop the render loop skips sampling. Keep the same lean.
  const hold = poseCartMotion([cart], 64, true);
  expect(mesh.rotation.x).toBeCloseTo(pitch);
  hold();
  sampleCartMotion(cart, new Vector3(20, 0, 14), .016, 320);
  expect(poseCartMotion([cart], 320, true)).toBeUndefined();
});

it("scales an impulse by speed, saturates extreme launches and settles at any refresh rate", () => {
  function lean(speed, hz, frames) {
    const cart = makeCart();
    const velocity = new Vector3(speed, 0, 0);
    sampleCartMotion(cart, new Vector3(), 1/hz, 0);
    for (let i = 1; i <= frames; i++) sampleCartMotion(cart, velocity, 1/hz, i*1000/hz);
    const restore = poseCartMotion([cart], frames*1000/hz, true);
    const angle = cart.mesh.rotation.z;
    restore?.();
    return angle;
  }
  expect(lean(8, 60, 3)).toBeCloseTo(2 * lean(4, 60, 3), 8);
  expect(lean(8, 120, 6)).toBeCloseTo(lean(8, 60, 3), 8);
  expect(lean(110, 60, 3)).toBeLessThan(.096);
  expect(lean(-8, 30, 30)).toBe(0);
});

it.each([true, false])("holds rolling wheels in place on a tipped cart, imported model = %s", imported => {
  const cart = makeCart();
  const { mesh } = cart;
  const visual = mesh.userData.cartVisual;
  const wheels = visual.wheelPitchObjects;
  mesh.rotation.set(.34, -.7, .18);
  if (imported) {
    const model = new Group();
    mesh.add(model);
    model.rotation.y = Math.PI/2;
    model.position.y = -.4;
    model.scale.setScalar(2.3);
    visual.casters = visual.casterYawGroups.map(yaw => {
      const swivelPivot = yaw.parent;
      model.add(swivelPivot);
      return { swivelPivot };
    });
  }
  wheels[0].rotation.x = 1.3;
  const matrix = part => { part.updateWorldMatrix(true, false); return part.matrixWorld.clone(); };
  const before = wheels.map(matrix);
  const root = matrix(mesh);
  sampleCartMotion(cart, new Vector3(), .016, 0);
  sampleCartMotion(cart, new Vector3(-22, 4, 8), .016, 16);
  const restore = poseCartMotion([cart], 16, true);
  expect(matrix(mesh)).not.toEqual(root);
  wheels.forEach((wheel, i) => matrix(wheel).elements.forEach((v, k) => expect(v).toBeCloseTo(before[i].elements[k], 8)));
  restore();
  expect(matrix(mesh)).toEqual(root);
  expect(wheels.map(matrix)).toEqual(before);
});

it("constrains four spinning wheels to moving mounts, then breaks the joints and removes all detached geometry", () => {
  const scene = new Scene();
  const cart = makeCart();
  cart.mesh.rotation.set(1.1, -.3, .9);
  scene.add(cart.mesh);
  triggerCartShatter(cart, scene);
  const { rig, explosion } = cart._shatterState;
  expect(rig.joints).toHaveLength(4);
  const first = rig.joints[0];
  expect(first.spin).not.toBe(0);
  for (let i = 1; i <= 12; i++) {
    updateShatterEffect(cart, 1/60, explosion.startMs + i*1000/60);
    for (const j of rig.joints) {
      const turn = rig.frame.mesh.quaternion.clone().multiply(rig.inverse);
      const pin = j.offset.clone().applyQuaternion(turn).add(rig.frame.mesh.position);
      const link = j.wheel.mesh.position.clone().sub(pin);
      expect(link.length()).toBeCloseTo(j.length, 7);
      expect(link.normalize().dot(j.down.clone().applyQuaternion(turn))).toBeGreaterThan(.34);
    }
  }
  expect(rig.joints).toHaveLength(4);
  updateShatterEffect(cart, .02, explosion.startMs + 425);
  expect(rig.joints.length).toBeGreaterThan(0);
  expect(rig.joints.length).toBeLessThan(4);
  updateShatterEffect(cart, .02, explosion.startMs + 650);
  expect(rig.joints).toHaveLength(0);
  expect(first.wheel.vel.length()).toBeLessThan(26);
  cleanupShatter(cart, scene);
  expect(cart._shatterState).toBeNull();
  expect(scene.children).toEqual([cart.mesh]);
});

it("uses incoming momentum and honors steady camera before and during a break", () => {
  const scene = new Scene();
  const cold = makeCart(), hot = makeCart(), gentle = makeCart();
  cold.body.linvel = () => new Vector3();
  const original = settingsStore.getState().steadyCamera;
  const random = vi.spyOn(Math, "random").mockReturnValue(.5);
  try {
    triggerCartShatter(cold, scene);
    triggerCartShatter(hot, scene);
    const a = cold._shatterState, b = hot._shatterState;
    expect(b.force).toBeGreaterThan(a.force);
    expect(b.rig.frame.vel.z).toBeLessThan(a.rig.frame.vel.z);
    expect(b.rig.joints[0].breakMs).toBeLessThan(a.rig.joints[0].breakMs);
    settingsStore.setState({ steadyCamera: true });
    updateShatterEffect(hot, .016, b.explosion.startMs + 16);
    expect(b.rig).toBeNull();
    triggerCartShatter(gentle, scene);
    expect(gentle._shatterState.rig).toBeNull();
    expect(gentle._shatterState.force).toBeLessThan(a.force);
  } finally {
    settingsStore.setState({ steadyCamera: original });
    random.mockRestore();
    for (const cart of [cold, hot, gentle]) cleanupShatter(cart, scene);
  }
});
