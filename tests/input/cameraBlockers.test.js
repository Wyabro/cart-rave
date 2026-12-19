import { beforeEach, expect, it } from "vitest";
import { Group, PerspectiveCamera } from "three";
import { CameraMode, hideCameraBlockers, initCameraFollow, updateCamera } from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";

const cart = (slotIndex, x, y, z) => {
  const mesh = new Group();
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld();
  return { mesh, slotIndex };
};
let camera, carts, hidden;
function check(now = 0) {
  for (const mesh of hidden) mesh.visible = true;
  hidden.length = 0;
  hideCameraBlockers(camera, carts, hidden, now);
  return hidden;
}

beforeEach(() => {
  camera = new PerspectiveCamera();
  initCameraFollow(camera, CONFIG.camera);
  carts = [cart(0, 0, 1.2, 0), cart(1, 0, 2.7, 4), cart(2, 4, 1.2, 4), null];
  camera.userData.followState.resetOnFollow = true;
  updateCamera(camera, carts[0], 1 / 60, { x: 0, y: .38, z: 0 }, carts[0].mesh.quaternion);
  hidden = [];
});

it("uses the final camera position and the rendered cart, even with a different physics pose", () => {
  camera.position.set(13.62, 4.27, 1.95);
  carts[0] = cart(0, 12.56, 1.19, -7.95);
  carts[1] = cart(1, 14.33, 3.55, .78);
  carts[1].body = { translation: () => ({ x: 30, y: 0, z: 10 }) };
  expect(check()).toEqual([carts[1].mesh]);
  expect(carts[1].mesh.visible).toBe(false);
  expect(carts[0].mesh.visible).toBe(true);
  expect(camera.position.toArray()).toEqual([13.62, 4.27, 1.95]);
});

it("allows more than one blocker, including one around the lens", () => {
  carts[2].mesh.position.copy(camera.position);
  carts[2].mesh.updateMatrixWorld();
  expect(check()).toEqual([carts[1].mesh, carts[2].mesh]);
});

it("keeps a recent blocker translucent across the upper view for at most 90 ms", () => {
  const rival = carts[1].mesh;
  expect(check()).toEqual([rival]);
  // Cart Rave Hard, round 2, 62.8 s. Only the centers were recorded.
  camera.position.set(10.46, 3.161, -23.756);
  carts[0].mesh.position.set(8.6, 1.8, -19.72);
  rival.position.set(9.67, 3.75, -18.35);
  rival.updateMatrixWorld();
  expect(check(35)).toEqual([rival]);
  expect(check(89)).toEqual([rival]);
  expect(check(90)).toHaveLength(0);
});

it("releases early on separation and never starts a hold on a near miss", () => {
  const rival = carts[1].mesh;
  expect(check()).toEqual([rival]);
  rival.position.x = 3.5;
  rival.updateMatrixWorld();
  expect(check(10)).toHaveLength(0);
  rival.position.x = 1.8;
  rival.updateMatrixWorld();
  expect(check(25)).toHaveLength(0);
});

it("drops a hold after leaving follow or switching spectator targets", () => {
  const rival = carts[1].mesh;
  expect(check()).toEqual([rival]);
  camera.userData.cameraMode = CameraMode.DEATH;
  expect(check(8)).toHaveLength(0);
  camera.userData.cameraMode = CameraMode.FOLLOW;
  rival.position.x = 1.8;
  rival.updateMatrixWorld();
  expect(check(18)).toHaveLength(0);
  rival.position.x = 0;
  rival.updateMatrixWorld();
  expect(check(28)).toEqual([rival]);
  carts[0] = null;
  camera.userData.followState.targetSlot = 2;
  expect(check(40)).toHaveLength(0);
});

it("leaves a cart beside the line, beyond the player, or behind the camera visible", () => {
  carts[1] = cart(1, 0, 1.2, -2.3);
  carts[2] = cart(2, 1.8, 2.7, 4);
  carts[3] = cart(3, 0, 4, 11);
  expect(check()).toHaveLength(0);
  for (const c of carts) expect(c.mesh.visible).toBe(true);
});

it("follows the spectator target and uses cart rotation during a sideways crossing", () => {
  carts[0] = null;
  carts[1] = cart(1, 0, 1.2, 0);
  carts[2] = cart(2, 1.2, 2.7, 4);
  updateCamera(camera, carts[1], 1 / 60, { x: 0, y: .38, z: 0 }, carts[1].mesh.quaternion);
  expect(check()).toHaveLength(0);
  carts[2].mesh.rotateY(Math.PI / 2);
  carts[2].mesh.updateMatrixWorld();
  expect(check()).toEqual([carts[2].mesh]);
  expect(carts[1].mesh.visible).toBe(true);
});

it("leaves a view above an empty basket clear and hides cargo crossing that view", () => {
  camera.position.set(0, 1.2, 8);
  carts[1] = cart(1, 0, .1, 4);
  carts[1].mesh.rotateY(Math.PI / 2);
  carts[1].mesh.updateMatrixWorld();
  expect(check()).toHaveLength(0);
  carts[1].lifeCargoPoints = 1;
  expect(check()).toEqual([carts[1].mesh]);
});

it("can see between the wheels while a rival flies over the sightline", () => {
  camera.position.set(0, 1.2, 8);
  carts[1] = cart(1, 0, 2.2, 4);
  expect(check()).toHaveLength(0);
  carts[1].mesh.position.x += .8;
  carts[1].mesh.updateMatrixWorld();
  expect(check()).toEqual([carts[1].mesh]);
});

it("does not restore a hidden cart or act on a missing target", () => {
  carts[1].mesh.visible = false;
  expect(check()).toHaveLength(0);
  carts[0] = null;
  carts[1].mesh.visible = true;
  expect(check()).toHaveLength(0);
});

it.each([CameraMode.DEATH, CameraMode.CINEMATIC_COUNTDOWN, CameraMode.CINEMATIC_PODIUM])(
  "leaves %s alone", mode => {
    camera.userData.cameraMode = mode;
    expect(check()).toHaveLength(0);
    expect(carts[1].mesh.visible).toBe(true);
  },
);
