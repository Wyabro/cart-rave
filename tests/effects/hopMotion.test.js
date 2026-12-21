import { afterEach, expect, it } from "vitest";
import { Group } from "three";
import { poseHop } from "../../src/effects/hopMotion.js";

function setup(yaw = 4) {
  const mesh = new Group(), chassis = new Group(), wheel = new Group();
  mesh.scale.setScalar(0.01);
  chassis.name = "RaveGltfBodyScale";
  chassis.position.y = 10;
  mesh.add(chassis, wheel);
  const cart = {
    mesh, lastHopAtMs: 100, hopAirborne: true, hopAwaitingLand: true,
    body: { angvel: () => ({ y: yaw }), linvel: () => ({ y: 8 }) },
  };
  return { cart, chassis, wheel };
}

afterEach(() => poseHop(null, 0, false));

it.each([-4, 4])("leans with yaw %s and restores the original pose", yaw => {
  const { cart, chassis, wheel } = setup(yaw);
  const base = chassis.quaternion.clone();
  poseHop(cart, 100, false)();
  const restore = poseHop(cart, 150, false);
  expect(chassis.rotation.x * yaw).toBeLessThan(0);
  expect(chassis.rotation.z).toBeGreaterThan(0);
  expect(wheel.quaternion.equals(base)).toBe(true);
  expect(cart.mesh.quaternion.equals(base)).toBe(true);
  restore();
  expect(chassis.quaternion.equals(base)).toBe(true);
  cart.hopAirborne = cart.hopAwaitingLand = false;
  poseHop(cart, 870, false)();
  const settle = poseHop(cart, 910, false);
  expect(chassis.position.y).toBeLessThan(10);
  settle();
  expect(chassis.position.y).toBe(10);
  expect(chassis.quaternion.equals(base)).toBe(true);
  expect(poseHop(cart, 1300, false)).toBeUndefined();
});

it("skips reduced motion, missing chassis and non-hop airtime", () => {
  const { cart, chassis } = setup();
  expect(poseHop(cart, 100, true)).toBeUndefined();
  cart.hopAwaitingLand = false;
  expect(poseHop(cart, 120, false)).toBeUndefined();
  cart.hopAwaitingLand = true;
  cart.mesh.remove(chassis);
  expect(poseHop(cart, 140, false)).toBeUndefined();
});
