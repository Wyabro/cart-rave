import { expect, it } from "vitest";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { COUNTDOWN_MS, FLYOVER_PREROLL_MS } from "../../shared/roundConstants.js";
import { CONFIG } from "../../src/config.js";
import { applyIntroCartPose, createArenaIntro } from "../../src/ui/arenaIntroPaths.js";
import {
  initCameraFollow, beginCinematicCountdown, updateCinematicCountdown, endCinematicCountdown, updateCamera,
} from "../../src/camera.js";

const go = COUNTDOWN_MS + FLYOVER_PREROLL_MS;
const shots = [
  ["classicRecord", 30.4, 4.67, 0],
  ["backrooms", 38.15, 4.67, 0],
  ["zanzibar", 37.95, 4.67, 0],
  ["rooftop", 29.7, 4.67, 29.7],
  ["slickrockDivide", 21, 1.64, 0],
  ["lastCheckout", 16, 0.37, 16],
];

function cartAt(slotIndex, x, y, z) {
  const spawn = new Vector3(x, y, z);
  return {
    slotIndex, spawn, body: {}, _displayReady: true, _displayPos: spawn.clone(),
    _displayQuat: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(x, z)),
  };
}

function cameraFor(levelId) {
  const cam = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(cam, CONFIG.camera);
  if (levelId) beginCinematicCountdown(cam, undefined, levelId, go);
  return cam;
}

function frame(cam, cart, now, dt = 1 / 60, steady = false) {
  if (cam.userData.cinematicState && !updateCinematicCountdown(cam, dt, now, cart)) return;
  updateCamera(cam, cart, dt, cart._displayPos, cart._displayQuat, undefined, steady);
  cam.updateMatrixWorld();
}

it.each(shots)("%s reaches the local chase pose at all four spawns without a cut", (id, x, y, z) => {
  for (const hz of [30, 60, 120]) {
    let first;
    for (let slot = 0; slot < 4; ++slot) {
      const angle = slot * Math.PI / 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      const cart = cartAt(slot, c * x - s * z, y, s * x + c * z);
      const cam = cameraFor(id), chase = cameraFor();
      const intro = cam.userData.cinematicState.intro;
      const pos = new Vector3(), q = new Quaternion();
      let worstMove = 0, worstAngle = 0, worstZoom = 0;
      for (let i = 0; i < go * hz / 1000; ++i) {
        const now = i * 1000 / hz;
        if (now === FLYOVER_PREROLL_MS) beginCinematicCountdown(cam, undefined, id, go);
        pos.copy(cam.position);
        q.copy(cam.quaternion);
        const lens = cam.fov;
        frame(cam, cart, now, 1 / hz);
        frame(chase, cart, now, 1 / hz);
        if (!i) {
          first ??= cam.position.clone();
          const rotated = new Vector3(c * first.x - s * first.z, first.y, s * first.x + c * first.z);
          expect(cam.position.distanceTo(rotated)).toBeLessThan(1e-6);
        } else {
          worstMove = Math.max(worstMove, pos.distanceTo(cam.position));
          worstAngle = Math.max(worstAngle, q.angleTo(cam.quaternion));
          worstZoom = Math.max(worstZoom, Math.abs(lens - cam.fov));
        }
      }
      expect(worstMove * hz).toBeLessThan(21);
      expect(worstAngle * hz).toBeLessThan(2);
      expect(worstZoom * hz).toBeLessThan(18);
      expect(cam.userData.cinematicState.intro).toBe(intro);
      expect(intro.landed).toBe(true);
      expect(cam.userData.followState.slot).toBe(slot);
      expect(cam.position.distanceTo(chase.position)).toBeLessThan(1e-6);
      expect(cam.quaternion.angleTo(chase.quaternion)).toBeLessThan(1e-6);
      expect(cam.fov).toBe(chase.fov);
      const ndc = cart.spawn.clone().project(cam);
      expect(Math.abs(ndc.x)).toBeLessThan(0.05);
      expect(ndc.y).toBeGreaterThan(-1);
      expect(ndc.y).toBeLessThan(0);
      endCinematicCountdown(cam);
      cart._displayPos.x += 0.15;
      frame(cam, cart, go, 1 / hz);
      frame(chase, cart, go, 1 / hz);
      expect(cam.position.distanceTo(chase.position)).toBeLessThan(1e-6);
      expect(cam.userData.followState.transition).toBeNull();
    }
  }
});

it("waits for a valid local cart, holds through gaps and follows a revised assignment", () => {
  const cam = cameraFor("zanzibar");
  const cart = cartAt(1, -38, 4.67, 0);
  frame(cam, null, 0);
  frame(cam, { ...cart, _displayReady: false }, 500);
  frame(cam, { ...cart, isShattering: true }, 700);
  expect(cam.userData.followState.slot).toBeNull();
  frame(cam, cart, 1000);
  expect(cam.userData.followState.transition).toBeTruthy();
  for (let i = 1; i <= 60; ++i) frame(cam, cart, 1000 + i * 1000 / 60);
  // The spawn coordinates determine the path even if slot and bearing disagree.
  expect(cam.position.x).toBeLessThan(-30);
  const last = cam.position.clone();
  frame(cam, null, 2100);
  expect(cam.position.equals(last)).toBe(true);
  const next = cartAt(3, 38, 4.67, 0);
  frame(cam, next, 2200);
  expect(cam.position.distanceTo(last)).toBeLessThan(0.5);
  for (let i = 1; i <= 200; ++i) frame(cam, next, 2200 + i * 1000 / 60);
  expect(cam.userData.followState.slot).toBe(3);
  expect(cam.position.x).toBeGreaterThan(38);
  expect(cam.userData.cinematicState.intro.landed).toBe(true);
});

it("holds the opening under the Solo loading fade without spending countdown time", () => {
  const cam = cameraFor(), cart = cartAt(0, 21, 1.64, 0);
  beginCinematicCountdown(cam, undefined, "slickrockDivide", null);
  frame(cam, cart, 1000);
  const pose = cam.position.clone();
  frame(cam, cart, 10000);
  expect(cam.position.equals(pose)).toBe(true);
  beginCinematicCountdown(cam, undefined, "slickrockDivide", 10000 + go);
  frame(cam, cart, 10010);
  expect(cam.userData.cinematicState.intro.time).toBeCloseTo(0.01);
  expect(cam.position.distanceTo(pose)).toBeLessThan(0.1);
});

it.each([30, 60, 120])("shows a single landing when the host places carts again at 3 (%i Hz)", hz => {
  const cam = cameraFor("lastCheckout");
  const cart = cartAt(0, 16, 5.025, 16);
  const landed = new Vector3(16, 0.375 + CONFIG.cart.visualOffset, 16);
  const atRest = cart._displayQuat.clone();
  const original = cart.spawn.clone();
  let maxRise = 0, maxAngle = 0;
  for (let i = 0; i < hz * 4; i++) {
    const ms = i * 1000 / hz;
    if (ms === FLYOVER_PREROLL_MS) beginCinematicCountdown(cam, undefined, "lastCheckout", go);
    const drop = ms % FLYOVER_PREROLL_MS;
    cart._displayPos.copy(landed);
    cart._displayQuat.copy(atRest);
    if (drop < 800) {
      cart._displayPos.y += 5.65 * (1 - drop / 800);
      cart._displayQuat.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.1));
    }
    frame(cam, cart, ms, 1 / hz);
    if (i === 0) expect(cart._displayPos.y).toBeCloseTo(landed.y + 5.65);
    if (ms >= FLYOVER_PREROLL_MS) {
      maxRise = Math.max(maxRise, cart._displayPos.y - landed.y);
      maxAngle = Math.max(maxAngle, cart._displayQuat.angleTo(atRest));
      expect(cam.userData.followState.playerPosition.equals(cart._displayPos)).toBe(true);
    }
  }
  expect(maxRise).toBeLessThan(0.001);
  expect(maxAngle).toBeLessThan(1e-6);
  expect(cart.spawn.equals(original)).toBe(true);
});

it("keeps individual landings and returns to live poses before 1, including a late guest", () => {
  const intro = createArenaIntro("slickrockDivide", go);
  const high = cartAt(0, 21, 2, 0), low = cartAt(1, 0, 0.725, 21);
  const pose = c => applyIntroCartPose(intro, c, c._displayPos, c._displayQuat);
  intro.time = 1.7;
  pose(high);
  pose(low);
  intro.time = 2.1;
  high._displayPos.y += 1;
  low._displayPos.y += 1;
  pose(low);
  pose(high);
  expect(high._displayPos.y).toBe(2);
  expect(low._displayPos.y).toBeCloseTo(0.725);
  const replacement = cartAt(0, 21, 2.2, 0);
  expect(pose(replacement)).toBe(false);
  expect(replacement._displayPos.y).toBe(2.2);
  intro.time = 3.375;
  high._displayPos.y = 1.98;
  pose(high);
  expect(high._displayPos.y).toBeCloseTo(1.99, 5);
  intro.time = 4;
  high._displayPos.y = 1.98;
  expect(pose(high)).toBe(false);
  expect(high._displayPos.y).toBe(1.98);
});

it("joins by the local GO time and never restarts the path on a repeated signal", () => {
  const cam = cameraFor("rooftop"), cart = cartAt(2, -29.7, 4.67, -29.7);
  frame(cam, cart, go - 500);
  const intro = cam.userData.cinematicState.intro;
  expect(intro.time).toBeCloseTo((go - 500) / 1000);
  beginCinematicCountdown(cam, undefined, "rooftop", go + 50);
  frame(cam, cart, go - 480);
  expect(intro.time).toBeCloseTo((go - 500) / 1000);
  frame(cam, cart, go - 10);
  expect(intro.landed).toBe(true);
});

it("keeps Steady Camera in the player's driving view for the whole countdown", () => {
  const cam = cameraFor("backrooms"), cart = cartAt(3, 0, 4.67, -38);
  const chase = cameraFor();
  for (const now of [0, 3000, go - 10]) {
    frame(cam, cart, now, 1 / 60, true);
    frame(chase, cart, now, 1 / 60, true);
    expect(cam.position.equals(chase.position)).toBe(true);
    expect(cam.fov).toBe(chase.fov);
  }
});
