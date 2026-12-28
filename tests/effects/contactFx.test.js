// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as debug from "../../src/utils/debugParams.js";
import * as THREE from "three";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { surgePath } from "../../src/effects/eventParticles.js";
import { poseRoundEvents, podiumFoil, zoneSparks, wetRate, sprayWater, eliminationBurst, prepareContactFx, strike, tireHaze, stepContactFx, clearContactFx } from "../../src/effects/contactFx.js";

vi.mock("../../src/utils/qualityMode.js", () => ({ isLowQualityMode: () => false, getQualityTier: () => "high" }));
vi.mock("../../src/contactShadows.js", () => ({ wheelSurfaceY: () => 0 }));
const scene = new THREE.Scene();
const point = new THREE.Vector3(0, 1, 0);
const step = (reduced = false) => stepContactFx(1 / 30, reduced);
let batch;

beforeEach(async () => {
  vi.spyOn(debug, "getDebugParams").mockReturnValue({ impactParticles: false });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    beginPath() {}, moveTo() {}, lineTo() {}, fill() {}, fillRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  });
  const finish = await prepareContactFx(scene, false);
  finish();
  batch = scene.getObjectByName("cartContactFx");
});
afterEach(() => {
  clearContactFx();
  vi.restoreAllMocks();
  expect(scene.children).toHaveLength(0);
});

function liveParticles() {
  return scene.children.flatMap(({ system }) => system?.particles.slice(0, system.particleNum) ?? []);
}

it("directs the spray along the impact and leaves headroom for boosted hits", () => {
  const hit = intensity => {
    strike(scene, point, Math.PI / 2, intensity);
    step();
    const particles = liveParticles();
    expect(particles.every(p => p.velocity.z > 0)).toBe(true);
    // Rewind one step to inspect the seeded contact patch across the impact.
    const origins = particles.map(p => p.position.x - p.velocity.x / 30);
    expect(Math.max(...origins) - Math.min(...origins)).toBeGreaterThan(.04);
    step(true);
    return { count: particles.length, fastest: Math.max(...particles.map(p => p.velocity.z)) };
  };
  const light = hit(.30), heavy = hit(.80), boosted = hit(1.35);
  expect(light.count).toBeLessThan(heavy.count);
  expect(heavy.count).toBeLessThan(boosted.count);
  expect(boosted.count).toBe(29);
  expect(boosted.fastest).toBeGreaterThan(light.fastest * 1.5);
});

it.each([-1, 1])("carries haze with signed rear axle slip %s in driving coordinates", slip => {
  const mesh = new THREE.Object3D();
  mesh.rotation.y = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    tireHaze(mesh, [point], 1, slip, 1);
    step();
  }
  const smoke = liveParticles();
  expect(smoke.length).toBeGreaterThan(0);
  expect(smoke.every(p => p.velocity.z * slip < 0)).toBe(true);
});

it("keeps light contacts quiet and recycles four sprays for a pileup", () => {
  for (const power of [NaN, 0, .19]) strike(scene, point, 0, power);
  step();
  expect(batch.visible).toBe(false);
  strike(scene, point, 0, .24);
  step();
  expect(batch.children[0].geometry.instanceCount).toBe(22);
  for (let i = 0; i < 12; i++) strike(scene, point, 0, 1);
  step();
  expect(batch.children[0].geometry.instanceCount).toBe(4 * 29);
  step(true);
  expect(batch.visible).toBe(false);
});

it("emits haze only from slipping contacts and fades after release", () => {
  const cart = new THREE.Object3D();
  tireHaze(cart, [point], 0, .8, 1);
  tireHaze(cart, [point], 1, .1, 1);
  step();
  expect(batch.visible).toBe(false);
  for (let i = 0; i < 5; i++) {
    tireHaze(cart, [point, point], 2, .8, 1);
    step();
  }
  expect(batch.children[1].geometry.instanceCount).toBeGreaterThan(0);
  for (let i = 0; i < 35; i++) step();
  expect(batch.visible).toBe(false);
  expect(batch.children[1].geometry.instanceCount).toBe(0);
});

it("only sprays on a wet roof, with a speed threshold and a bounded rate", async () => {
  expect(wetRate(20)).toBe(0);
  const finish = await prepareContactFx(scene, false, true);
  finish();
  batch = scene.getObjectByName("cartContactFx");
  expect(wetRate(3)).toBe(0);
  expect(wetRate(7)).toBe(40);
  expect(wetRate(60)).toBe(165);
  const mesh = new THREE.Object3D();
  const hubs = [new THREE.Vector3(-1, 0, 1), new THREE.Vector3(1, 0, 1)];
  sprayWater(mesh, hubs, 0, wetRate(20));
  step();
  expect(batch.visible).toBe(false);
  for (let i = 0; i < 5; i++) {
    sprayWater(mesh, hubs, 2, wetRate(20));
    step();
  }
  expect(batch.children[0].geometry.instanceCount).toBeGreaterThan(0);
  for (let i = 0; i < 20; i++) step();
  expect(batch.children[0].geometry.instanceCount).toBe(0);
});

it("limits elimination bursts to four carts and clears them on reduced motion", () => {
  eliminationBurst(new THREE.Scene(), point, 0xff0000);
  step();
  expect(batch.visible).toBe(false);
  for (let i = 0; i < 8; i++) eliminationBurst(scene, point, 0x33ff99);
  step();
  expect(batch.children[2].geometry.instanceCount).toBe(4 * 59);
  step(true);
  expect(batch.visible).toBe(false);
});

it.each([[0, 20], [20, 0], [-12, -16]])("throws water into the wake for velocity (%i, %i)", async (x, z) => {
  const finish = await prepareContactFx(scene, false, true);
  finish();
  const mesh = new THREE.Object3D(), hubs = [new THREE.Vector3(-1, 0, 1), new THREE.Vector3(1, 0, 1)];
  for (let i = 0; i < 4; i++) {
    sprayWater(mesh, hubs, 2, wetRate(20), { x, z });
    step();
  }
  const drops = liveParticles();
  expect(drops.length).toBeGreaterThan(0);
  expect(drops.every(p => x * p.velocity.x + z * p.velocity.z < 0)).toBe(true);
  const lateral = drops.map(p => x * p.velocity.z - z * p.velocity.x);
  expect(Math.min(...lateral)).toBeLessThan(0);
  expect(Math.max(...lateral)).toBeGreaterThan(0);
});

const running = { phase: "running" };
async function loadArena(id = "classicRecord") {
  const finish = await prepareContactFx(scene, false, false, {
    id, radius: 26.4, hazards: { arenaHalf: 38 }, axleHeight: .725, visualOffset: .82,
  });
  finish();
  return scene.getObjectByName("cartContactFx");
}

it("follows the record, square roofs, shop, octagon and sampled cliff and checkout edges", () => {
  expect(surgePath("classicRecord", null, 26.4)[23].z).toBeCloseTo(25.98*Math.cos(23*Math.PI/256));
  for (const level of ["backrooms","rooftop"]) {
    const path = surgePath(level, { arenaHalf: 36 }, 26.4);
    expect(path[64].x).toBeCloseTo(36-.42*Math.SQRT1_2);
  }
  const deck = surgePath("zanzibar", { arenaHalf: 31.7 }, 31.7);
  expect(deck[0].z).toBeCloseTo(31.28);
  expect(deck[32].z).toBeCloseTo(31.7-.42*Math.cos(Math.PI/8));
  for (const level of ["slickrockDivide", "lastCheckout"]) {
    const path = surgePath(level, {
      arenaHalf: 27, isOnSurface: (x,z) => Math.hypot(x/33,z/29)<=1, sampleFloorY: x => x*.1,
    }, 26.4);
    expect(path[0].z).toBeCloseTo(28.58,1);
    expect(path[128].x).toBeCloseTo(32.58,1);
    expect(path[128].y).toBeCloseTo(3.258,2);
  }
  expect(surgePath("testArena", null, 26.4)).toEqual([]);
});

it("fires once per sudden death, clears on a level switch and honors reduced motion", async () => {
  const first = await loadArena();
  const tie = { ...running, isSuddenDeath: true };
  const frame = (round, reduced = false) => {
    poseRoundEvents(round, [], [], null, 0, reduced)?.();
    step(reduced);
  };
  frame(tie);
  expect(first.children.some(o => o.geometry.instanceCount === 1750)).toBe(true);
  for (let i=0; i<75; i++) frame(tie);
  expect(first.visible).toBe(false);
  const next = await loadArena("backrooms");
  expect(first.parent).toBeNull();
  frame(tie,true);
  frame(tie);
  expect(next.visible).toBe(false);
  frame(running);
  frame(tie);
  expect(next.visible).toBe(true);
});

it.each([true, false])("restores cart and wheel transforms after a return with timer %s", async timed => {
  const fx = await loadArena();
  const mesh = new THREE.Group(), swivelPivot = new THREE.Group();
  swivelPivot.position.set(1,0,1);
  mesh.userData.cartVisual = {casters:[{swivelPivot}]};
  mesh.position.set(0,1.545,0);
  const cart = { mesh, spawn: point, isShattering: true, respawnAtMs: timed ? 600 : null };
  const frame = now => poseRoundEvents(running,[cart],[{}],()=>0xff10ee,now,false);
  frame(0)();
  step();
  expect(fx.visible).toBe(timed);
  cart.isShattering = false;
  cart.respawnAtMs = null;
  const restore = frame(600);
  step();
  expect(fx.visible).toBe(true);
  expect(mesh.scale.y).toBeLessThan(1);
  expect(swivelPivot.position.x).toBeGreaterThan(1);
  restore();
  expect(mesh.scale.toArray()).toEqual([1,1,1]);
  expect(mesh.position.y).toBe(1.545);
  expect(mesh.quaternion.toArray()).toEqual([0,0,0,1]);
  expect(swivelPivot.position.x).toBe(1);
  frame(1350)();
  step();
  expect(fx.children.every(o => o.geometry.instanceCount === 0)).toBe(true);
});

it("keeps an untimed guest return across an unrelated burst timeout", async () => {
  await loadArena();
  const mesh = new THREE.Group();
  const cart = {mesh, spawn:point, isShattering:true};
  const frame = now => poseRoundEvents(running,[cart],[{}],()=>0xff10ee,now,false);
  zoneSparks(scene,{zoneX:0,zoneY:0,zoneZ:0},8);
  frame(2400)();
  stepContactFx(2.5,false);
  cart.isShattering = false;
  const restore = frame(2416);
  expect(mesh.scale.y).toBeLessThan(1);
  restore();
  expect(mesh.scale.y).toBe(1);
});

it("skips Blue Light and foil when flashes are disabled", async () => {
  const fx = await loadArena();
  const previous = settingsStore.getState().impactFlashesEnabled;
  try {
    settingsStore.setState({ impactFlashesEnabled: false });
    zoneSparks(scene, {zoneX:10,zoneY:0,zoneZ:0},8);
    podiumFoil(scene,[point,point]);
  } finally {
    settingsStore.setState({ impactFlashesEnabled: previous });
  }
  step();
  expect(fx.visible).toBe(false);
});

it("uses separate Blue Light and foil bursts and cancels them for reduced motion", async () => {
  const fx = await loadArena();
  zoneSparks(scene, {zoneX:10,zoneY:0,zoneZ:0},8);
  step();
  expect(fx.children.some(o=>o.geometry.instanceCount===370)).toBe(true);
  podiumFoil(scene,[point,point]);
  step();
  expect(fx.children.some(o=>o.geometry.instanceCount===185)).toBe(true);
  step(true);
  expect(fx.visible).toBe(false);
});

it("times the local rebuild to the chase camera without changing the remote cart", async () => {
  await loadArena();
  const carts = [0,1].map(() => ({ mesh: new THREE.Group(), spawn: point, isShattering: true }));
  const frame = now => poseRoundEvents(running, carts, [{},{}], () => 0x18bbff, now, false, 0,
    { duration: .48, elapsed: .02 });
  frame(100)();
  for (const cart of carts) cart.isShattering = false;
  frame(500)();
  const restore = frame(800);
  expect(carts[0].mesh.scale.y).toBeLessThan(.8);
  expect(carts[1].mesh.scale.y).toBeGreaterThan(.9);
  restore();
  const finish = frame(1400);
  expect(carts[0].mesh.scale.y).toBe(1);
  finish();
});

it.each(["classicRecord", "rooftop", "backrooms", "zanzibar"])(
  "uses the arena palette and blending for %s sudden death", async id => {
    await loadArena(id);
    poseRoundEvents({ ...running, isSuddenDeath: true }, [], [], null, 0, false)?.();
    for (let frame = 0; frame < 16; frame++) step();
    const system = scene.getObjectByName("arenaSurge").system;
    const visible = system.particles.filter(p => p.color.w > 0);
    expect(visible.length).toBeGreaterThan(0);
    const soft = id === "backrooms" || id === "zanzibar";
    expect(system.material.blending).toBe(soft ? THREE.NormalBlending : THREE.AdditiveBlending);
    if (id === "classicRecord") {
      expect(visible.some(p => p.color.x > 1 && p.color.z > 1 && p.color.y < .1)).toBe(true);
      expect(visible.some(p => p.color.x < .1 && p.color.z > 1 && p.color.y > 1)).toBe(true);
    } else if (id === "rooftop") {
      expect(visible.every(p => p.color.z > p.color.y && p.color.z > p.color.x)).toBe(true);
      expect(visible.some(p => p.rotation < 0)).toBe(true);
      expect(visible.some(p => p.rotation > 0)).toBe(true);
    } else if (id === "backrooms") {
      expect(visible.every(p => p.color.z < .3 && p.size.x > 3)).toBe(true);
    } else {
      expect(visible.every(p => p.color.x >= 1 && p.color.w < .15 && p.size.x > p.size.y)).toBe(true);
    }
  },
);
it.each([true, false])("keeps four collisions within the spark budget (rooftop=%s)", async rooftop => {
  clearContactFx();
  vi.spyOn(debug, "getDebugParams").mockReturnValue({ impactParticles: true });
  const finish = await prepareContactFx(scene, false, rooftop);
  finish();
  batch = scene.getObjectByName("cartContactFx");
  for (let i=0; i<6; i++) strike(scene, point, i, 1);
  step();
  expect(batch.children.map(child => child.geometry.instanceCount)).toEqual([72,20,24]);
  for (let i=0; i<28; i++) step();
  expect(batch.children.every(child => !child.geometry.instanceCount)).toBe(true);
  step(true);
  expect(batch.visible).toBe(false);
});
