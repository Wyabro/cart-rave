import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanupShatter, triggerCartShatter } from "../../src/cartShatter.js";
import { bindCartFace, transferCartFace, updateCartFace } from "../../src/carts/cartFace.js";
import { createCupActor } from "../../src/carts/cupCast.js";
import { disposeCupActor, noteCupKnockout, updateCupActor } from "../../src/carts/cupActors.js";

vi.mock("../../src/carts/cupCast.js", async importOriginal => {
  const cast = await importOriginal();
  return { createCupActor: vi.fn((id, options) => {
    const rig = cast.createCupActor(id, options);
    vi.spyOn(rig, "update");
    vi.spyOn(rig, "dispose");
    return rig;
  }) };
});

afterEach(() => {
  for (const { value } of createCupActor.mock.results) value.dispose();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const traits = { imitation: 0, complaints: 0 };
const karen = { name: "Karen", kind: "npc" };
const playing = { phase: "running" };
function frame(cart, { slot = karen, now = 1000, round = playing, retry = false, progress = traits, reduced = false } = {}) {
  return updateCupActor(cart, slot, 1, round, progress, retry, now, 0.025, reduced);
}

describe("Shift Cup actor lifecycle", () => {
  it("uses the player's slot kind even with a rival name, and ignores missing or unknown slots", () => {
    const cart = { mesh: new THREE.Group() };
    frame(null);
    frame(cart, { slot: { kind: "empty" } });
    frame(cart, { slot: { kind: "npc", name: "Wrong" } });
    expect(createCupActor).not.toHaveBeenCalled();
    frame(cart, { slot: { kind: "human", name: "Karen" } });
    expect(createCupActor.mock.calls[0][0]).toBe("player");
    frame(cart, { slot: { kind: "npc", name: "Wayne" } });
    expect(createCupActor.mock.calls[1][0]).toBe("wayne");
    expect(cart.mesh.children).toHaveLength(1);
    disposeCupActor(cart);
    disposeCupActor(cart);
    expect(cart.mesh.children).toHaveLength(0);
    for (const { value } of createCupActor.mock.results) expect(value.dispose).toHaveBeenCalledOnce();
  });

  it("drives reactions from the round, actual KO and fall, never a score increase", () => {
    const cart = { mesh: new THREE.Group() };
    frame(cart, { round: { phase: "countdown" }, retry: true });
    const { update } = createCupActor.mock.results[0].value;
    frame(cart);
    cart.lastRamTimeMs = 990;
    frame(cart);
    noteCupKnockout(cart, 1010);
    frame(cart, { now: 1050 });
    cart.fallEntryTimeMs = 1100;
    frame(cart, { now: 1100 });
    frame(cart, { round: { phase: "podium", winnerSlotIndex: 1 } });
    frame(cart, { round: { phase: "podium", winnerSlotIndex: 0 } });
    expect(createCupActor).toHaveBeenCalledOnce();
    expect(update.mock.calls.map(call => call[2])).toEqual(["rematch", "idle", "hit", "ko", "fall", "win", "loss"]);
    expect(update.mock.calls[1][1]).toBe(0.05);
  });

  it("updates the binder at a new complaint, applies reduced motion, and keeps one accessory rig", () => {
    const cart = { mesh: new THREE.Group() };
    cart.mesh.userData.isRaveGltf = true;
    frame(cart);
    frame(cart, { progress: { ...traits, imitation: 4 } });
    expect(createCupActor).toHaveBeenCalledOnce();
    frame(cart, { progress: { ...traits, complaints: 1 }, reduced: true });
    expect(createCupActor).toHaveBeenLastCalledWith("karen", {
      isRave: true, complaints: 1, imitation: 0, reducedMotion: true,
    });
    expect(cart.mesh.children).toHaveLength(1);
    expect(createCupActor.mock.results[0].value.dispose).toHaveBeenCalledOnce();
  });

  it("leaves accessories attached through a real shatter and resumes them when the cart returns", () => {
    const gradient = { addColorStop() {} };
    const ctx = { createRadialGradient: () => gradient, createLinearGradient: () => gradient,
      save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
      clearRect() {}, fillRect() {}, beginPath() {}, arc() {}, closePath() {}, fill() {} };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
    const scene = new THREE.Scene();
    const cart = { mesh: new THREE.Group() };
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    cart.mesh.add(chassis);
    scene.add(cart.mesh);
    frame(cart);
    const { group, update } = createCupActor.mock.results[0].value;
    const parts = group.children.slice();
    triggerCartShatter(cart, scene);
    frame(cart);
    expect(cart._shatterState.parts.map(p => p.mesh)).toEqual([chassis]);
    expect(group.parent).toBe(cart.mesh);
    expect(group.children).toEqual(parts);
    expect(update).toHaveBeenCalledOnce();
    cleanupShatter(cart, scene);
    cart.mesh.visible = true;
    frame(cart);
    expect(createCupActor).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledTimes(2);
  });
});

function makeFace() {
  const mesh = new THREE.Group();
  const mouth = new THREE.Mesh();
  mouth.name = "tripo_part_7";
  mouth.morphTargetDictionary = { charge: 0, boost: 1, hop: 2, hit: 3, fall: 4 };
  mouth.morphTargetInfluences = [0, 0, 0, 0, 0];
  mesh.add(mouth);
  bindCartFace(mesh);
  return { mesh, mouth };
}

it("Kevin copies the player at stage five, keeps his own fall reaction and animates the replacement mouth", () => {
  const kevin = makeFace();
  const slot = { kind: "npc", name: "Kevin" };
  const player = { isChargingBoost: true };
  expect(frame(kevin, { slot, progress: { imitation: 4 } })).toBe(false);
  expect(frame(kevin, { slot, progress: { imitation: 5 } })).toBe(true);
  updateCartFace(kevin, 1000, true, player);
  updateCartFace(kevin, 1200, true, player);
  expect(kevin.mouth.morphTargetInfluences[0]).toBe(1);
  kevin.fallEntryTimeMs = 1240;
  updateCartFace(kevin, 1240, true, player);
  updateCartFace(kevin, 1400, true, player);
  expect(kevin.mouth.morphTargetInfluences[4]).toBe(1);
  const fresh = makeFace();
  kevin.mesh.remove(kevin.mouth);
  kevin.mesh.add(fresh.mouth);
  transferCartFace(fresh.mesh, kevin.mesh);
  kevin.fallEntryTimeMs = null;
  kevin.lastHopAtMs = 2000;
  updateCartFace(kevin, 2000, true);
  updateCartFace(kevin, 2200, true);
  expect(fresh.mouth.morphTargetInfluences[2]).toBe(1);
  expect(kevin.mouth.morphTargetInfluences[4]).toBe(1);
});
