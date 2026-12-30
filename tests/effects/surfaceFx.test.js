import { afterEach, expect, it } from "vitest";
import * as THREE from "three";
import { sundialWaveLift } from "../../src/levels/zanzibarPlatform.js";
import { CONFIG } from "../../src/config.js";
import { sundialFx } from "../../src/effects/sundialFx.js";
import {
  clearSurfaceFx, prepareSurfaceFx, sampleSurface, setBeltMotion, stepSurfaceFx,
} from "../../src/effects/surfaceFx.js";
import { getQualityTier, setQualityTier } from "../../src/utils/qualityMode.js";

const scene = new THREE.Scene();
const ocean = new THREE.Object3D();
ocean.name = "sundialOcean";
const pileRadius = CONFIG.record.radiusByLevel.zanzibar / Math.cos(Math.PI/8) - 1.8;
let oceanSeconds = 0;
function enterStation(lift = sundialWaveLift) {
  oceanSeconds = 0;
  ocean.userData = {
    time: () => oceanSeconds, waterY: -6, lift, pileRadius, sunDir: new THREE.Vector3(1,0,0),
  };
  scene.add(ocean);
  prepareSurfaceFx(scene, "zanzibar")();
}
function coastFrame(ms, enabled, camera) {
  oceanSeconds = ms / 1000;
  stepSurfaceFx(ms, enabled, camera);
}

const hubs = [-.8, .8].map(x => new THREE.Vector3(x, .035, 1));
const cart = { mesh: new THREE.Object3D(), hopAirborne: false, hopAwaitingLand: false };
const initialQualityTier = getQualityTier();
function frame(now, x = 0, z = 0, enabled = true) {
  sampleSurface(cart, { x, z }, hubs, cart.hopAirborne ? 0 : 2, now);
  stepSurfaceFx(now, enabled);
}
afterEach(() => {
  clearSurfaceFx();
  ocean.removeFromParent();
  setQualityTier(initialQualityTier);
  expect(scene.children).toHaveLength(0);
  cart.mesh.position.set(0, 0, 0);
  cart.hopAirborne = false;
  cart.hopAwaitingLand = false;
});

it("only scuffs tile during lateral slip and fades both tracks", () => {
  prepareSurfaceFx(scene, "backrooms")();
  const marks = scene.getObjectByName("tileSkids");
  frame(100, 0, -15);
  cart.mesh.position.z = -.2;
  frame(120, 0, -15);
  expect(marks.visible).toBe(false);
  cart.mesh.position.x = .1;
  frame(140, 5);
  expect(marks.visible).toBe(true);
  expect(marks.geometry.attributes.color.getW(0)).toBeGreaterThan(0);
  expect(marks.geometry.attributes.color.getW(6)).toBeGreaterThan(0);
  frame(2600);
  expect(marks.visible).toBe(false);
});

it("pulses once on touchdown and cancels for reduced motion", () => {
  prepareSurfaceFx(scene, "classicRecord")();
  const rings = scene.getObjectByName("vinylLanding");
  frame(0);
  expect(rings.visible).toBe(false);
  cart.hopAirborne = true;
  frame(20);
  expect(rings.visible).toBe(false);
  cart.hopAirborne = false;
  frame(400);
  expect(rings.children.filter(o => o.visible)).toHaveLength(1);
  frame(650);
  expect(rings.children.filter(o => o.visible)).toHaveLength(3);
  frame(660, 0, 0, false);
  frame(680);
  expect(rings.visible).toBe(false);
});

it.each([[0, 0, 8], [1, -8, 0], [2, 0, -8], [3, 8, 0]])(
  "keeps belt %i quiet off lane, at rest, with the belt and after reversal", (lane, x, z) => {
    prepareSurfaceFx(scene, "lastCheckout")();
    const marks = scene.getObjectByName("beltFriction");
    const directions = [-1, 1, -1, 1];
    setBeltMotion(6, () => -1, directions);
    frame(0, x, z);
    expect(marks.count).toBe(0);
    setBeltMotion(6, () => lane, directions);
    frame(100);
    frame(200, -x, -z);
    expect(marks.count).toBe(0);
    frame(300, x, z);
    expect(marks.count).toBe(2);
    frame(306, x, z);
    expect(marks.count).toBe(2);
    setBeltMotion(-6, () => lane, directions);
    frame(650, x, z);
    expect(marks.count).toBe(0);
    setBeltMotion(0, () => lane, directions);
    frame(900, x, z);
    expect(marks.count).toBe(0);
  },
);

it("creates uncullable coastal batches before surface warmup", () => {
  const { root } = sundialFx();
  for (const name of ["coastalWater", "coastalLight", "sundialRunup"]) {
    const mesh = root.getObjectByName(name);
    expect(mesh.frustumCulled).toBe(false);
    mesh.geometry.dispose();
    mesh.material.map?.dispose();
    mesh.material.dispose();
  }
});

it("only breaks at the pile struck by a rising crest, including after clock corrections", () => {
  const camera = new THREE.PerspectiveCamera();
  const a = Math.PI / 8;
  const x = Math.sin(a) * pileRadius, z = Math.cos(a) * pileRadius;
  enterStation((wx, wz, t) => Math.hypot(wx - x, wz - z) < 8 ? .5 * Math.exp(-4*t*t) : 0);
  const { geometry, material } = scene.getObjectByName("coastalWater");
  const sheet = scene.getObjectByName("sundialRunup");
  const { position, uv } = geometry.attributes;
  expect(material.blending).toBe(THREE.NormalBlending);
  expect(material.depthWrite).toBe(false);
  expect(sheet.material.forceSinglePass).toBe(true);
  for (const time of [-1, .4, 4, .4]) {
    oceanSeconds = time;
    stepSurfaceFx(17800, true, camera);
    if (time !== .4) {
      expect(geometry.drawRange.count).toBe(0);
      expect(sheet.geometry.drawRange.count).toBe(0);
      continue;
    }
    expect(sheet.geometry.drawRange.count).toBeGreaterThan(0);
    const tiles = new Set();
    for (let i = 0; i < geometry.drawRange.count / 6 * 4; i += 4) {
      const dx = (position.getX(i)+position.getX(i+3))*.5 - x;
      const dz = (position.getZ(i)+position.getZ(i+3))*.5 - z;
      expect(Math.hypot(dx, dz)).toBeLessThan(3.5);
      tiles.add(uv.getX(i));
    }
    expect(tiles.size).toBe(2);
  }
});

it("releases sheet and spray on each arena switch and never reuses an old ocean clock", () => {
  const camera = new THREE.PerspectiveCamera();
  for (let i = 0; i < 3; i++) {
    enterStation(i === 1 ? () => 0 : sundialWaveLift);
    coastFrame(480, true, camera);
    let disposed = 0;
    for (const name of ["coastalWater", "sundialRunup"]) {
      const mesh = scene.getObjectByName(name);
      expect(mesh.geometry.drawRange.count > 0).toBe(i !== 1);
      for (const asset of [mesh.geometry, mesh.material, mesh.material.map]) {
        asset.addEventListener("dispose", () => disposed++);
      }
    }
    prepareSurfaceFx(scene, "backrooms")();
    expect(disposed).toBe(6);
    expect(scene.getObjectByName("sundialCoast")).toBeUndefined();
    ocean.removeFromParent();
  }
});

it("aligns Sundial streaks to the ballistic path even when the camera rolls", () => {
  enterStation();
  const camera = new THREE.PerspectiveCamera();
  camera.rotation.set(0, Math.PI, .7);
  const { geometry } = scene.getObjectByName("coastalWater");
  const { position, uv } = geometry.attributes;
  function firstDrop(time) {
    coastFrame(time, true, camera);
    let i = 0;
    while (i < geometry.drawRange.count/6*4 && uv.getX(i) !== 0) i+=4;
    expect(i).toBeLessThan(geometry.drawRange.count/6*4);
    const corner = n => new THREE.Vector3().fromBufferAttribute(position, i+n);
    return {
      center: corner(0).lerp(corner(3), .5),
      axis: corner(2).sub(corner(0)).normalize(),
      width: corner(1).distanceTo(corner(0)),
    };
  }
  const a = firstDrop(450), b = firstDrop(500), c = firstDrop(550);
  const acceleration = (a.center.y+c.center.y-2*b.center.y)/(.05*.05);
  expect(acceleration).toBeLessThan(-10);
  expect(acceleration).toBeGreaterThan(-25);
  expect(c.width).toBeLessThan(a.width);
  const velocity = c.center.sub(a.center).setZ(0).normalize();
  expect(velocity.dot(b.axis)).toBeGreaterThan(.999);
});

it("limits Sundial sparks to seam landings and clears the coast for reduced motion", () => {
  const camera = new THREE.PerspectiveCamera();
  enterStation();
  const coast = scene.getObjectByName("sundialCoast");
  const water = scene.getObjectByName("coastalWater").geometry;
  const light = scene.getObjectByName("coastalLight").geometry;
  function tick(now, air = false, enabled = true) {
    cart.hopAirborne = air;
    sampleSurface(cart, {}, hubs, air ? 0 : 2, now);
    coastFrame(now, enabled, camera);
    const alpha = light.attributes.color;
    let peak = 0;
    for (let i = 0; i < light.drawRange.count / 6 * 4; i++) peak = Math.max(peak, alpha.getW(i));
    return peak;
  }
  cart.mesh.position.z = 15;
  tick(0, true);
  tick(400);
  expect(tick(480)).toBeLessThanOrEqual(.45);
  expect(water.drawRange.count).toBeGreaterThan(0);
  cart.mesh.position.z = 23.5;
  tick(800, true);
  tick(1200);
  expect(tick(1280)).toBeGreaterThan(.45);
  expect(tick(1900)).toBeLessThanOrEqual(.45);
  tick(2000, true);
  tick(2400, false, false);
  expect(coast.visible).toBe(false);
  expect(tick(2480)).toBeLessThanOrEqual(.45);
  const version = water.attributes.position.version;
  coastFrame(2500, true, camera);
  expect(coast.visible).toBe(true);
  expect(water.attributes.position.version).toBeGreaterThan(version);
  expect(scene.getObjectByName("coastalWater").frustumCulled).toBe(false);
  expect(scene.getObjectByName("coastalLight").frustumCulled).toBe(false);
  coastFrame(2600, true, null);
  expect(coast.visible).toBe(false);
});

it("disables mipmaps on Sundial splashTexture to prevent atlas bleed across u = 0.5", () => {
  const { root } = sundialFx();
  try {
    const water = root.getObjectByName("coastalWater");
    const map = water.material.map;
    expect(map.generateMipmaps).toBe(false);
    expect(map.minFilter).toBe(THREE.LinearFilter);
    // Right half (x = 64..127) is the wispy foam plume: wisp modulation must reach well above the 0.28 floor (R3).
    const data = map.image.data;
    let peakFoamAlpha = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 64; x < 128; x++) {
        const a = data[(y * 128 + x) * 4 + 3];
        if (a > peakFoamAlpha) peakFoamAlpha = a;
      }
    }
    expect(peakFoamAlpha).toBeGreaterThan(140);
  } finally {
    root.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.map?.dispose();
      obj.material?.dispose();
    });
  }
});

it("scales Sundial coastal spray and gold motes cleanly across High, Medium, and Low tiers", () => {
  const camera = new THREE.PerspectiveCamera();
  setQualityTier("high");
  enterStation();
  const water = scene.getObjectByName("coastalWater");
  const light = scene.getObjectByName("coastalLight");
  const waterGeo = water.geometry;
  const lightGeo = light.geometry;
  const waterMap = water.material.map;
  const lightMap = light.material.map;

  coastFrame(300, true, camera);
  const highWater = waterGeo.drawRange.count;
  const highLight = lightGeo.drawRange.count;
  expect(highWater).toBeGreaterThan(0);
  expect(highLight).toBeGreaterThan(0);

  // Switch to Medium mid-session (~50% density, same buffers).
  setQualityTier("medium");
  coastFrame(300, true, camera);
  const medWater = waterGeo.drawRange.count;
  const medLight = lightGeo.drawRange.count;
  expect(medWater).toBeGreaterThan(highWater * 0.35);
  expect(medWater).toBeLessThan(highWater * 0.65);
  expect(medLight).toBeGreaterThan(highLight * 0.35);
  expect(medLight).toBeLessThan(highLight * 0.65);

  // Switch to Low mid-session (coastal spray & motes skipped -> drawRange 0).
  setQualityTier("low");
  coastFrame(300, true, camera);
  expect(waterGeo.drawRange.count).toBe(0);
  expect(scene.getObjectByName("sundialRunup").geometry.drawRange.count).toBe(0);
  expect(lightGeo.drawRange.count).toBe(0);

  // Switch back to High mid-session -> restores full counts with zero buffer/texture reallocations.
  setQualityTier("high");
  coastFrame(300, true, camera);
  expect(waterGeo.drawRange.count).toBe(highWater);
  expect(lightGeo.drawRange.count).toBe(highLight);
  expect(water.geometry).toBe(waterGeo);
  expect(light.geometry).toBe(lightGeo);
  expect(water.material.map).toBe(waterMap);
  expect(light.material.map).toBe(lightMap);
});

it("grounds Sundial edge splashes from below the hull skirt to above the deck rim without cyan shift", () => {
  const camera = new THREE.PerspectiveCamera();
  setQualityTier("high");
  enterStation();
  const water = scene.getObjectByName("coastalWater");
  const { position, color } = water.geometry.attributes;

  // Sample across a breaking wave on both sun-facing and anti-sun faces.
  let minY = Infinity;
  let maxY = -Infinity;
  let maxBlueToRed = 0;
  for (const tMs of [350, 420, 960, 5800, 6000, 18200, 18500]) {
    coastFrame(tMs, true, camera);
    const verts = (water.geometry.drawRange.count / 6) * 4;
    for (let i = 0; i < verts; i += 4) {
      const cy = (position.getY(i) + position.getY(i + 3)) * 0.5;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      const r = color.getX(i);
      const b = color.getZ(i);
      if (r > 0.01) maxBlueToRed = Math.max(maxBlueToRed, b / r);
    }
  }
  // Plumes erupt from near the waterline / lower hull skirt and crest cleanly above the rim.
  expect(minY).toBeLessThan(-2.5);
  expect(maxY).toBeGreaterThan(0.3);
  // Sunset-harmonized dusk/peach tones: never cold electric cyan even on shadowed anti-sun faces.
  expect(maxBlueToRed).toBeLessThan(1.05);
});
