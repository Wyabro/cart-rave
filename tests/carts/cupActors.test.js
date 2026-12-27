import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanupShatter, triggerCartShatter } from "../../src/cartShatter.js";
import { bindCartFace, transferCartFace, updateCartFace } from "../../src/carts/cartFace.js";
import { createCupActor } from "../../src/carts/cupCast.js";
import { disposeCupActor, noteCupKnockout, updateCupActor } from "../../src/carts/cupActors.js";

vi.mock("../../src/carts/cupCast.js", async importOriginal => {
  const cast = await importOriginal();
  return { ...cast, createCupActor: vi.fn((id, options) => {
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
      isRave: true, complaints: 1, imitation: 0, reducedMotion: true, liveCargo: true,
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
  mesh.userData.isRaveGltf = true;
  const model = new THREE.Group();
  model.name = "RaveGltfModel";
  model.scale.setScalar(2.7);
  const visor = new THREE.Mesh();
  visor.name = "SunglassesVisor";
  visor.position.y = 1;
  const mouth = new THREE.Mesh();
  mouth.name = "tripo_part_7";
  mouth.morphTargetDictionary = { charge: 0, boost: 1, hop: 2, hit: 3, fall: 4 };
  mouth.morphTargetInfluences = [0, 0, 0, 0, 0];
  mesh.add(mouth, model, visor);
  bindCartFace(mesh);
  return { mesh, mouth, visor };
}

it.each(["Gary","Karen","Kevin","Wayne"])("replaces the visor on %s and follows all five mouth blends", name => {
  const cart = makeFace();
  const slot = { kind: "npc", name };
  frame(cart, {slot});
  const glasses = cart.mesh.getObjectByName("EyewearTrim");
  const pivot = glasses.parent;
  expect(cart.visor.visible).toBe(false);
  expect(cart.mouth.visible).toBe(true);
  const poses = [
    {isChargingBoost: true}, {lastRamBoostTimeMs: 2000}, {lastHopAtMs: 3000},
    {lastRamTimeMs: 4000}, {fallEntryTimeMs: 5000},
  ];
  for (const [index, model] of poses.entries()) {
    const start = 1000*(index+1);
    updateCartFace(cart,start,true,model);
    for (const dt of [42,220]) {
      updateCartFace(cart,start+dt,true,model);
      expect(pivot.position.y).toBeCloseTo(2.7*(cart.visor.position.y-1),6);
      expect(pivot.rotation.x).toBeCloseTo(cart.visor.rotation.x,6);
    }
    expect(pivot.position.y).not.toBe(0);
    expect(cart.mouth.morphTargetInfluences[index]).toBe(1);
  }
  updateCartFace(cart,6000,false);
  expect(pivot.position.y).toBeCloseTo(0);
  disposeCupActor(cart);
  expect(cart.visor.visible).toBe(true);
  expect(cart.mesh.getObjectByName("EyewearTrim")).toBeUndefined();
});

it("binds the new stock visor on respawn and restores Kevin's copied pair at stage three", () => {
  const cart = makeFace();
  const slot = {kind:"npc",name:"Kevin"};
  frame(cart, {slot});
  const fresh = makeFace();
  cart.mesh.remove(cart.visor,cart.mouth);
  cart.mesh.add(fresh.visor,fresh.mouth);
  transferCartFace(fresh.mesh,cart.mesh);
  expect(fresh.visor.visible).toBe(false);
  frame(cart,{slot,progress:{imitation:3}});
  expect(fresh.visor.visible).toBe(true);
  expect(cart.mesh.getObjectByName("EyewearTrim")).toBeUndefined();
  expect(cart.mesh.getObjectByName("Headphones")).toBeTruthy();
});

it("replaces segmented and wire fallback glasses without hiding the smile", () => {
  const mesh = new THREE.Group();
  const parts = [8,9,11].map(n => Object.assign(new THREE.Mesh(),{name:"tripo_part_"+n}));
  const face = new THREE.Group();
  face.name = "BasketFace";
  const lens = new THREE.Mesh(new THREE.PlaneGeometry());
  const smile = new THREE.Mesh(new THREE.TubeGeometry());
  face.add(lens,smile);
  mesh.add(...parts,face);
  parts[1].visible = false;
  const actor = createCupActor("wayne");
  mesh.add(actor.group);
  expect(parts.every(part => !part.visible)).toBe(true);
  expect(lens.visible).toBe(false);
  expect(smile.visible).toBe(true);
  actor.dispose();
  expect(lens.visible).toBe(true);
  expect(parts.map(part => part.visible)).toEqual([true,false,true]);
});

it("replaces the stock pile until Kevin copies a basket, keeping his sponsor decal fixed", () => {
  const cart = makeFace();
  const slot = {kind:"npc",name:"Kevin"};
  const wrapper = new THREE.Group();
  cart.mesh.userData.themedBasketState = { wrapper };
  const decalHeights = [0,3,5,8].map(points => {
    cart.lifeCargoPoints = points;
    frame(cart, {slot});
    expect(wrapper.scale.y).toBe(1);
    expect(wrapper.visible).toBe(false);
    expect(cart.lifeCargoPoints).toBe(points);
    return cart.mesh.getObjectByName("EnergyDrinks").position.y;
  });
  expect(new Set(decalHeights).size).toBe(1);
  frame(cart,{slot,progress:{imitation:4}});
  expect(wrapper.scale.y).toBe(1);
  expect(wrapper.visible).toBe(true);
  expect(cart.mesh.getObjectByName("LimeCan")).toBeUndefined();
  const decal = cart.mesh.getObjectByName("EnergyDrinks").geometry;
  decal.computeBoundingBox();
  expect(decal.boundingBox.min.z).toBeGreaterThan(.9);
});

it("keeps the player's groceries and restores the bay after removing a rival", () => {
  const cart = makeFace();
  cart.cargoBay = new THREE.Group();
  frame(cart,{slot:{kind:"human"}});
  expect(cart.cargoBay.scale.y).toBe(1);
  expect(cart.cargoBay.visible).toBe(true);
  frame(cart);
  expect(cart.cargoBay.visible).toBe(false);
  disposeCupActor(cart);
  expect(cart.cargoBay.scale.y).toBe(1);
  expect(cart.cargoBay.visible).toBe(true);
});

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
