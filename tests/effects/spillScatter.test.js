import { expect, it, vi } from "vitest";
import { Scene } from "three";
import { prepareSpillPasses, scatterLooseItem } from "../../src/effects/spillScatter.js";
import { initAmbientParticlesSystem, spawnTrashBurst, updateTrashParticles } from "../../src/effects/ambientParticles.js";

function pass(distance = 1, height = 1.2) {
  const position = { x: 0, y: height, z: 0 };
  const cart = { mesh: { position, visible: true } };
  prepareSpillPasses([null, cart], 950, .82);
  position.x = distance;
  return prepareSpillPasses([cart], 1000, .82);
}

function grocery() {
  return { spawnTimeMs: 0, body: { setLinvel: vi.fn() } };
}

it("sweeps both sides of a fast cart and wakes each grocery only once", () => {
  expect(pass(2.8)).toBe(1);
  for (const side of [-1, 1]) {
    const item = grocery();
    scatterLooseItem(item, .6, .18, side * .4, 1000);
    scatterLooseItem(item, .6, .18, side * .4, 1050);
    expect(item.body.setLinvel).toHaveBeenCalledOnce();
    const [v, wake] = item.body.setLinvel.mock.calls[0];
    expect(wake).toBe(true);
    expect(v.z * side).toBeGreaterThan(2);
    expect(v.x).toBeGreaterThan(0);
    expect(v.y).toBeLessThan(4);
  }
});

it("skips parked, airborne and teleporting carts, new spills and near misses", () => {
  const item = grocery();
  for (const dist of [0, 12]) expect(pass(dist)).toBe(0);
  pass(1, 2.6);
  scatterLooseItem(item, 1, .2, 0, 1000);
  pass();
  scatterLooseItem(item, 1, .2, 1.2, 1000);
  scatterLooseItem(item, 3, .2, 0, 1000);
  item.spawnTimeMs = 800;
  scatterLooseItem(item, 1, .2, .2, 1000);
  expect(item.body.setLinvel).not.toHaveBeenCalled();
});

it("keeps spill fragments small and reserves paper for the grocery burst", () => {
  const scene = new Scene();
  initAmbientParticlesSystem(scene);
  const pos = { x: 0, y: 1, z: 0 };
  spawnTrashBurst(pos, 1, "grocery");
  const debris = () => scene.children.filter(c => c.visible && c.userData.vel);
  expect(debris()).toHaveLength(5);
  expect(debris().filter(c => c.userData.isPaper)).toHaveLength(3);
  for (const m of debris().filter(c => !c.userData.isPaper)) expect(m.scale.x).toBeGreaterThan(4 * m.scale.y);
  for (let i = 0; i < 15; i++) updateTrashParticles(.1);
  spawnTrashBurst(pos, .9, "cart");
  expect(debris().length).toBeGreaterThan(0);
  expect(debris().every(c => c.userData.isSliver && !c.userData.isPaper)).toBe(true);
});
