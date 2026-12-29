// CAM-01. Exercise real sphere casts, including the change of contact normal
// as the camera crosses a deck edge. Vitest replaces Rapier with a stub.
// node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs tests/rapier-live/cameraClearance.mjs
import assert from "node:assert/strict";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { initCameraFollow, updateCamera, excludeFromCameraSweep } from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";
import { initRapier } from "../../src/physics/rapierInstance.js";

const rapier = await initRapier();
const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
function box(x, y, z, hx, hy, hz) {
  world.createCollider(rapier.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z));
}
box(0, -0.3, 0, 100, 0.3, 100); // floor
box(-18, 4, 2.4, 8, 4, 0.1); // wall
box(0, 4, 3.5, 0.2, 4, 0.2); // pillar
box(23, 3.24, -7.6, 4, 0.09, 5); // thin raised deck
world.step();

for (const hz of [30, 60, 120]) {
  const camera = new PerspectiveCamera(55, 16 / 9);
  const position = new Vector3(0, 0.4, 0);
  const rotation = new Quaternion();
  const velocity = new Vector3();
  const cart = { body: { linvel: () => velocity } };
  const context = { groundReach: 1, floorY: 0 };
  initCameraFollow(camera, CONFIG.camera);
  function tick(x) {
    position.x = x;
    updateCamera(camera, cart, 1 / hz, position, rotation, world, false, false, context);
    const pose = [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov];
    assert(pose.every(Number.isFinite));
    assert(Math.abs(camera.quaternion.length() - 1) < 1e-6);
    return camera.position.z;
  }

  for (let i = 0; i < hz; i++) tick(-20 + 4 * i / hz);
  const wall = tick(-16);
  assert(wall < 2.1);
  for (let i = 0; i < 2 * hz; i++) {
    assert(Math.abs(tick(-16 + Math.sin(i) * 0.005) - wall) < 0.01);
  }
  for (let i = 0; i < 3 * hz; i++) tick(0.45);
  // Alternate between contact and clearance at the pillar edge.
  const corner = camera.position.z;
  assert(corner < 3.5);
  let grazeVariation = 0;
  for (let i = 0; i < hz; i++) {
    const z = tick(i % 2 ? 0.45 : 0.6);
    grazeVariation = Math.max(grazeVariation, Math.abs(z - corner));
  }
  assert(grazeVariation < 0.05);
  for (let i = 0; i < 3 * hz; i++) {
    const previous = camera.position.z;
    const z = tick(3);
    if (i > hz / 3) assert(z >= previous - 0.002);
  }
  assert(Math.abs(camera.position.z - CONFIG.camera.baseDistance) < 0.001);

  initCameraFollow(camera, CONFIG.camera);
  rotation.setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2);
  position.set(12, 1.92, -7.6);
  velocity.x = 22;
  let peakStep = 0;
  for (let i = 0; i < hz; i++) {
    const previous = camera.position.clone();
    tick(12 + velocity.x * i / hz);
    if (i) peakStep = Math.max(peakStep, previous.distanceTo(camera.position));
    assert(position.x - camera.position.x >= CONFIG.camera.baseDistance);
  }
  assert(peakStep < 28 / hz);
  console.log({ hz, grazeVariation, peakStep });
}
world.free();

// Sundial, 100 ms each way. The rendered guest at (0.08, 1.8, 0.28) put
// the camera sphere inside the blade on both the direct and raised paths.
const sundial = new rapier.World({ x: 0, y: -9.81, z: 0 });
const bladeYaw = Math.PI / 2 - CONFIG.postFx.sunAzimuthByLevel.zanzibar;
const blade = sundial.createCollider(rapier.ColliderDesc.cuboid(.0375, 3.119, .375)
  .setTranslation(0, 3.631, 0)
  .setRotation({ x: 0, y: Math.sin(bladeYaw / 2), z: 0, w: Math.cos(bladeYaw / 2) }));
sundial.step();
const point = new Vector3(.08, 1.8, .28);
const view = (steady) => {
  const camera = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(camera, CONFIG.camera);
  updateCamera(camera, null, 1 / 60, point, new Quaternion(), sundial, steady, true,
    { arena: "zanzibar", floorY: .5 });
  return camera.position.z - point.z;
};
assert(view(true) < .5, "the unfiltered probe should reproduce the blade hit");
excludeFromCameraSweep(blade);
for (const steady of [true, false]) assert(view(steady) >= 4, "camera collapsed at the blade");
// The same blade must remain solid for gameplay queries.
const ray = new rapier.Ray({ x: 0, y: 2, z: 2 }, { x: 0, y: 0, z: -1 });
assert.equal(sundial.castRay(ray, 5, true)?.collider, blade);
// The camera must still find the wall immediately beyond that blade.
sundial.createCollider(rapier.ColliderDesc.cuboid(6, 6, .1).setTranslation(0, 5, 3));
sundial.step();
for (const steady of [true, false]) assert(view(steady) > 1 && view(steady) < 2.6);
sundial.free();
