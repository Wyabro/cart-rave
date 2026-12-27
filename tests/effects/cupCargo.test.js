// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Group, Scene, Vector3 } from "three";
import { disposeCupActor, updateCupActor } from "../../src/carts/cupActors.js";
import { disposeCupProps, prepareCupProps, scatterCupProps } from "../../src/effects/cupDebris.js";
import { getBasketSpillHistory, releaseBasketSpillByCartId, resetBasketSpills,
  spillCupBasket, triggerThemedBasketSpill, updateBasketVisuals } from "../../src/effects/basketVisuals.js";
import { playSpillFeedback } from "../../src/effects/spillFeedback.js";
import { grantLifeCargo, updateCargoLoad } from "../../src/cargoLoad.js";
import { resolveCargoSpill } from "../../src/physics/spill.js";
import { resetCartTransientState } from "../../src/entities.js";
import { createCheckoutRush } from "../../src/modes/checkoutRush.js";
import { cartRaveCheckout } from "../../src/levels/checkoutLayout.js";

vi.mock("../../src/effects/spillFeedback.js", () => ({ playSpillFeedback: vi.fn() }));
vi.mock("../../src/announcer/announcerManager.js", () => ({ announce: vi.fn() }));

const bananas = Array.from({ length: 11 }, (_, i) => "Banana" + (i + 1));
const cast = [
  ["Kevin", [["LimeCan"], ["PinkCan"], ["Trophy"]], ["Headphones", "EnergyDrinks"]],
  ["Karen", [["Complaints"], ["Coffee"], ["Ticket001"]], ["TicketsAndCoffee", "EyewearTrim"]],
  ["Greg", [["Radio"], ["Binoculars"], ["Plant"]], ["UndercoverVest", "FakeMustache"]],
  ["Wayne", [["ParcelLarge"], ["ParcelLeft", "ParcelRight"], ["ParcelTop"]], ["Clipboard", "StockAndScanner"]],
  ["Gary", [bananas.slice(0, 6), bananas.slice(6, 10), bananas.slice(10)], ["PerfectTie", "RegionalProduce"]],
  ["Earl", [["MonitorLeft"], ["MonitorRight", "MonitorFront"], ["MonitorTop"]], ["SecurityDesk", "EarlLamp"]],
];
const pos = { x: 10, y: 1, z: 2 };
const vel = { x: 4, y: 0, z: 3 };
const carts = [];

function setup(name, { human = false, imitation = 1, reduced = false, isRave = true } = {}) {
  const scene = new Scene();
  const slot = { kind: human ? "human" : "npc", name };
  const basketId = !human && name === "Kevin" && imitation < 4 ? "rave-crew"
    : !human && name === "Wayne" ? "clean-up" : "groceries";
  const cart = { mesh: new Group(), cargoBay: new Group(), slotIndex: 1, cartBasketId: basketId,
    body: { setLinvel() {}, setAngvel() {}, translation: () => pos },
    cupRival: human ? null : name, lifeCargoPoints: 3 };
  carts.push(cart);
  cart.mesh.position.copy(pos);
  cart.mesh.rotation.y = .84;
  cart.mesh.userData.isRaveGltf = isRave;
  cart.mesh.add(cart.cargoBay);
  if (basketId !== "groceries") {
    const wrapper = new Group();
    cart.mesh.add(wrapper);
    cart.mesh.userData.themedBasketState = { wrapper };
  }
  scene.add(cart.mesh);
  prepareCupProps(cart);
  function draw(points = cart.lifeCargoPoints, retry = false) {
    cart.lifeCargoPoints = points;
    const phase = retry ? "countdown" : "running";
    updateCargoLoad([null, cart], 1500, { localSlotIndex: 0, netSlots: [null, slot], roundPhase: phase });
    updateCupActor(cart, slot, 1, { phase }, { imitation, complaints: 3 }, retry, 1500, 1/60, reduced);
    cart.mesh.updateMatrixWorld();
  }
  const params = { scene, cart, cartId: "1", basketId, pos, vel };
  const flying = () => scene.children.filter(m => m.userData.isCupSpill);
  const attached = names => names.filter(n => cart.mesh.getObjectByName(n)?.visible);
  return { cart, scene, params, draw, flying, attached };
}

afterEach(() => {
  for (const cart of carts.splice(0)) {
    disposeCupActor(cart);
    disposeCupProps(cart);
  }
  resetBasketSpills();
  vi.clearAllMocks();
});

describe.each(cast)("%s live cargo", (name, stages, fixed) => {
  const names = stages.flat();
  it("shows only the current tier, keeps equipment fixed and never redraws the stock pile", () => {
    const { cart, draw, attached, flying } = setup(name);
    for (const [points, level] of [[0,0], [3,1], [4,2], [7,2], [8,3], [0,0], [5,2]]) {
      draw(points);
      expect(attached(names)).toEqual(stages.slice(0, level).flat());
      expect(attached(fixed)).toEqual(fixed);
      expect(cart.cargoBay.visible).toBe(false);
      expect(cart.mesh.userData.themedBasketState?.wrapper.visible).not.toBe(true);
      expect(cart.lifeCargoPoints).toBe(points);
      expect(flying()).toHaveLength(0); // A delivery or reset is not an impact.
    }
  });

  it.each([1, 2, 3])("throws only the items lost from a Checkout load of %i", before => {
    const { cart, params, draw, attached, flying } = setup(name, { isRave: false });
    const rush = createCheckoutRush(cartRaveCheckout());
    for (const bag of rush.bags.slice(0, before)) bag.owner = 1;
    rush.slots[1].load = before;
    draw(Math.round(before * 8/3));
    const dropped = rush.spill(1, pos);
    const retained = rush.slots[1].load;
    const lost = stages.slice(retained, before).flat();
    const centers = new Map(lost.map(id => {
      const mesh = cart.mesh.getObjectByName(id);
      return [id, mesh.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(mesh.matrixWorld)];
    }));
    expect(spillCupBasket({ ...params, fillLevel: retained + dropped, retained })).toBe(true);
    expect(flying().map(m => m.name).sort()).toEqual(lost.toSorted());
    expect(attached(names)).toEqual(stages.slice(0, retained).flat());
    expect(attached(fixed)).toEqual(fixed);
    for (const pivot of flying()) {
      const source = cart.mesh.getObjectByName(pivot.name);
      expect(pivot.children[0].geometry).toBe(source.geometry);
      expect(pivot.children[0].material).toBe(source.material);
      expect(pivot.position.distanceTo(centers.get(pivot.name))).toBeLessThan(1e-6);
    }
    expect(playSpillFeedback).toHaveBeenCalledOnce();
    updateBasketVisuals([cart], .08, 1580);
    for (const pivot of flying()) expect(pivot.position.y).toBeGreaterThan(centers.get(pivot.name).y);
    draw(8); // Same-frame refill must not leave a second copy in the air.
    expect(attached(names)).toEqual(names);
    expect(flying()).toHaveLength(0);
  });

  it("strips once on a normal hit or KO, then restores the load on refill, respawn and retry", () => {
    const { cart, scene, params, draw, attached, flying } = setup(name);
    draw(5);
    const hit = () => resolveCargoSpill(cart, 1500, (count, fillLevel) => {
      expect(triggerThemedBasketSpill({ ...params, count, fillLevel, eventId: "hit" })).toBe(true);
    });
    hit();
    draw();
    const lost = stages.slice(0, 2).flat();
    expect(flying().map(n => n.name).sort()).toEqual(lost.toSorted());
    expect(getBasketSpillHistory().at(-1).items.map(i => i.id).sort()).toEqual(lost.toSorted());
    expect(attached(names)).toEqual([]);
    hit();
    const parts = [];
    scatterCupProps(scene, parts, cart, pos, false);
    expect(flying()).toHaveLength(lost.length);
    expect(playSpillFeedback).toHaveBeenCalledOnce();
    expect(parts).toHaveLength(name === "Karen" ? 8 : name === "Greg" ? 3 : 0);
    if (name === "Karen") expect(parts[0].mesh.name).toBe("ComplaintFiled");
    if (name === "Greg") expect(new Set(parts.map(p => p.mesh.geometry)).size).toBe(1);
    releaseBasketSpillByCartId("1");
    expect(flying()).toHaveLength(0);
    cart.mesh.remove(cart.mesh.children.find(n => n.userData.isCupActor));
    resetCartTransientState(cart);
    draw();
    expect(attached(names)).toEqual(stages[0]);
    grantLifeCargo(cart, 5);
    draw();
    expect(attached(names)).toEqual(names);
    hit();
    resetBasketSpills();
    resetCartTransientState(cart);
    draw(cart.lifeCargoPoints, true);
    expect(attached(names)).toEqual(stages[0]);
    expect(flying()).toHaveLength(0);
    expect(cart.mesh.children.filter(n => n.userData.isCupActor)).toHaveLength(1);
  });
});

it.each(["Gary", "Earl"])("direct shatter releases %s cargo even without a Classic event", name => {
  const { cart, scene, draw, flying } = setup(name);
  draw(3);
  cart.mesh.visible = false;
  cart.mesh.position.y = -1.1;
  cart.isShattering = true;
  scatterCupProps(scene, [], cart, cart.mesh.position, false);
  expect(flying().map(m => m.name)).toEqual(cast.find(row => row[0] === name)[1][0]);
  expect(flying().every(m => m.position.y > .5)).toBe(true);
  for (let i = 0; i < 9; i++) updateBasketVisuals([cart], .1, 1600 + i*100);
  expect(flying()).toHaveLength(0);
});

it("uses the authoritative tiers when pickup and ram occur between rendered frames", () => {
  const { params, draw, flying, attached } = setup("Greg");
  draw(3);
  spillCupBasket({ ...params, fillLevel: 2, retained: 1 });
  expect(flying().map(n => n.name)).toEqual(["Binoculars"]);
  expect(attached(["Radio", "Binoculars", "Plant"])).toEqual(["Radio"]);
});

it("releases the last Rush bag above the rim even when fall entry arrives a frame late", () => {
  const { cart, scene, draw, flying } = setup("Greg");
  draw(3);
  cart.body.translation = () => ({ ...pos, y: -2.1 });
  cart.mesh.position.y = -1.18;
  draw(0);
  expect(flying().map(n => n.name)).toEqual(["Radio"]);
  cart.fallEntryPos = { ...pos, y: -2 };
  draw(0);
  scatterCupProps(scene, [], cart, pos, true);
  expect(flying().map(n => n.name)).toEqual(["Radio"]);
  expect(flying()[0].position.y).toBeGreaterThan(.5);
});

it("honors reduced motion without falling through to groceries", () => {
  const { params, draw, flying, attached } = setup("Greg", { reduced: true });
  draw(8);
  expect(spillCupBasket({ ...params, fillLevel: 3, retained: 1 })).toBe(true);
  expect(flying()).toHaveLength(0);
  expect(attached(["Radio", "Plant"])).toEqual(["Radio"]);
  expect(playSpillFeedback).toHaveBeenCalledWith(pos, 2, 5, false);
});

it.each([[true, 1], [false, 4], [false, 5]])("leaves grocery dispatch alone for human=%s imitation=%i", (human, imitation) => {
  const { cart, scene, params, draw, flying } = setup("Kevin", { human, imitation });
  draw(8);
  expect(cart.cargoBay.visible).toBe(true);
  expect(spillCupBasket({ ...params, fillLevel: 3, retained: 1 })).toBe(false);
  expect(triggerThemedBasketSpill({ ...params, fillLevel: 3 })).toBe(false);
  const parts = [];
  scatterCupProps(scene, parts, cart, pos, false);
  expect(parts).toHaveLength(0);
  expect(flying()).toHaveLength(0);
});
