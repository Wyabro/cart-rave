// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { Object3D, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { CONFIG } from "../../src/config.js";
import { updateVisualsAndEffects } from "../../src/frameVisuals.js";
import * as Netcode from "../../src/netcode.js";
import { prepareSpectatorView } from "../../src/orchestration/gameBoot.js";

afterEach(() => vi.restoreAllMocks());

function cart(slotIndex) {
  return {
    slotIndex, mesh: new Object3D(),
    body: {
      translation: () => new Vector3(12, 4, 8),
      rotation: () => new Quaternion(0, 1, 0, 0),
      linvel: () => new Vector3(), angvel: () => new Vector3(),
    },
    prevPosition: new Vector3(), prevRotation: new Quaternion(),
    _netTargetPos: new Vector3(8, 4, 12), _netTargetQuat: new Quaternion(0, 1, 0, 0),
    _themeGlowKey: "I|rave|0", _materialCache: {},
  };
}

function rig(host) {
  const parked = new Set([0, 1]);
  const carts = [cart(0), cart(1), null, cart(3)];
  const [local, eliminated, , driver] = carts;
  if (host) local.isSuddenDeathSpectator = eliminated.isSuddenDeathSpectator = true;
  vi.spyOn(Netcode, "isRemoteSuddenDeathSpectator").mockImplementation(slot => !host && parked.has(slot));
  const round = { phase: "running", isSuddenDeath: true };
  const frame = { now: 100, dt: 1 / 60, physicsAlpha: 0.25 };
  const follow = vi.fn();
  const render = vi.fn();
  const deps = {
    CONFIG, isHost: () => host, getLocalSlotIndex: () => 0, getAllCarts: () => carts,
    getRoundState: () => round, getNetSlots: () => [], getRoundScores: () => [],
    getYouConnId: () => "me", isMenuVisible: () => false, colorHexForSlot: () => 0,
    netTargetPosScratch: new Vector3(), cartLinvelScratch: new Vector3(), cartAngvelScratch: new Vector3(),
    camera: new PerspectiveCamera(), updateCartVisuals() {}, positionNameLabels() {}, HUD: { update() {} },
    composer: { render }, labelRenderer: { render() {} }, canvas: { style: {} },
  };
  const prepare = () => prepareSpectatorView(frame, round, local, carts, follow);
  return { carts, local, driver, frame, round, deps, follow, render, prepare };
}

it.each([true, false])("follows the visible survivor once after mesh sync, host=%s", host => {
  const { driver, frame, deps, follow, render, prepare } = rig(host);
  expect(prepare()).toBe(true);
  expect(follow).not.toHaveBeenCalled();
  updateVisualsAndEffects(deps, frame);
  expect(follow).toHaveBeenCalledTimes(1);
  expect(follow.mock.invocationCallOrder[0]).toBeLessThan(render.mock.invocationCallOrder[0]);
  const [target, position, rotation] = follow.mock.calls[0];
  expect(target).toBe(driver);
  expect(position.x).toBeCloseTo(host ? 3 : 6);
  expect(position.y).toBeCloseTo(driver.mesh.position.y - CONFIG.cart.visualOffset);
  expect(rotation.angleTo(driver.mesh.quaternion)).toBeCloseTo(0);
  expect(rotation.angleTo(new Quaternion())).toBeCloseTo(Math.PI * (host ? 0.25 : 0.75));
});

it("lets the local explosion play, then follows even if the parked cart stays shattered", () => {
  const { local, frame, prepare } = rig(true);
  local.isShattering = true;
  local._shatterState = { explosion: { startMs: 50, durationMs: 100 } };
  expect(prepare()).toBe(false);
  frame.now = 150;
  expect(prepare()).toBe(true);
});

it.each([true, false])("holds through hit-stop and follows the first recovery frame, host=%s", host => {
  const { driver, frame, deps, follow, prepare } = rig(host);
  deps.getHitStop = () => ({ until: 150, blendUntil: 200 });
  expect(prepare()).toBe(true);
  updateVisualsAndEffects(deps, frame);
  expect(follow).not.toHaveBeenCalled();
  expect(driver.mesh.position.x).toBe(0);
  frame.now = 160;
  expect(prepare()).toBe(true);
  updateVisualsAndEffects(deps, frame);
  expect(follow).toHaveBeenCalledTimes(1);
  expect(follow.mock.calls[0][1].x).toBeCloseTo(host ? 2.25 : 6);
});

it("switches to the next driver after a fall and holds the view if no driver remains", () => {
  const { carts, driver, frame, deps, follow, prepare } = rig(false);
  carts[2] = cart(2);
  expect(prepare()).toBe(true);
  updateVisualsAndEffects(deps, frame);
  expect(follow.mock.calls[0][0]).toBe(carts[2]);
  carts[2].isShattering = true;
  frame.now += 16;
  expect(prepare()).toBe(true);
  updateVisualsAndEffects(deps, frame);
  expect(follow.mock.calls[1][0]).toBe(driver);
  driver.isShattering = true;
  follow.mockClear();
  frame.now += 16;
  expect(prepare()).toBe(true);
  updateVisualsAndEffects(deps, frame);
  expect(follow).not.toHaveBeenCalled();
});

it("keeps normal chase for an active driver and ignores parked flags outside live overtime", () => {
  const { local, round, prepare } = rig(true);
  local.isSuddenDeathSpectator = false;
  expect(prepare()).toBe(false);
  local.isSuddenDeathSpectator = true;
  round.phase = "podium";
  expect(prepare()).toBe(false);
  round.phase = "running";
  round.isSuddenDeath = false;
  expect(prepare()).toBe(false);
});
