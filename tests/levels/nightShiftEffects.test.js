import { QUALITY_KNOBS } from "../../src/utils/qualityTiers.js";
import * as debug from "../../src/utils/debugParams.js";
// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import * as T from "three";
import { createNightShiftEffects } from "../../src/levels/nightShiftEffects.js";
import { createNightShiftCityPlan } from "../../src/levels/nightShiftCityPlan.js";
import { clearSurfaceFx, hasSurfaceFx, prepareSurfaceFx, sampleSurface, stepSurfaceFx } from "../../src/effects/surfaceFx.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";

vi.mock("../../src/scene.js", () => ({ getWebGpuTsl: () => null }));
afterEach(() => vi.restoreAllMocks());

function setup(reduced = false, initialTier = { skyExtras: true, reflector: true }) {
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: reduced });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillText: vi.fn(),
    save() {}, restore() {}, scale: vi.fn(),
    measureText: () => ({ actualBoundingBoxLeft: 5, actualBoundingBoxRight: 490 }),
  });
  const scene = new T.Scene();
  const root = new T.Group();
  root.name = "night-shift-blockout";
  scene.add(root);
  for (const key of ["skyline-core", "skyline-extended", "ac-rotors"]) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 1);
    mesh.name = "night-shift-" + key;
    mesh.setMatrixAt(0, new T.Matrix4().makeScale(10, 15, 10));
    root.add(mesh);
  }
  const fan = { x: 0, z: 0, halfWidth: 5.5 };
  const roofMap = new T.DataTexture();
  const effects = createNightShiftEffects(root, createNightShiftCityPlan(), roofMap, fan);
  effects.applyQualityTier(initialTier);
  return { effects, root, roofMap, get: key => root.getObjectByName("night-shift-" + key) };
}
function lampOpacities(group) {
  const values = [];
  group.traverse(object => { if (object.isSprite) values.push(object.material.opacity); });
  return values;
}

it("keeps the smaller marquee, animates aircraft lights and releases the roof mirror when quality drops", () => {
  const { effects, root, get } = setup();
  const deck = get("reflection");
  const release = vi.spyOn(deck.getRenderTarget(), "dispose");
  expect(get("marquee").scale.toArray()).toEqual([.8,.8,.8]);
  expect(get("rooms")).toBeUndefined();
  for (let i=0; i<200; i++) effects.update(i * 20);
  expect(get("steam")).toBeUndefined();
  const lamps = lampOpacities(get("air"));
  expect(lamps).toHaveLength(6);
  expect(lamps.some(opacity => opacity < 0.9)).toBe(true);
  effects.applyQualityTier({ skyExtras: true, reflector: false });
  expect(get("reflection")).toBeUndefined();
  expect(release).toHaveBeenCalledOnce();
  expect(get("air").visible).toBe(true);
  effects.applyQualityTier({ skyExtras: false, reflector: false });
  for (const name of ["air", "marquee"]) expect(get(name).visible).toBe(false);
  effects.applyQualityTier({ skyExtras: true, reflector: true });
  expect(get("reflection")).not.toBe(deck);
  effects.dispose();
  expect(root.children).toHaveLength(3);
});

it("shares the billboard artwork on both outward-facing cases, even on a cold Low load", () => {
  const { effects, get } = setup(false, QUALITY_KNOBS.low);
  const fascia = get("fascia");
  expect(fascia.count).toBe(2);
  expect(fascia.visible).toBe(true);
  expect(get("marquee").visible).toBe(false);
  expect(get("air")).toBeUndefined();
  const { map } = fascia.material;
  expect(map).toBe(get("marquee").children[0].material.map);
  const release = vi.spyOn(map, "dispose");
  for (const i of [0, 1]) {
    const m = new T.Matrix4();
    fascia.getMatrixAt(i, m);
    const center = new T.Vector3().setFromMatrixPosition(m);
    const normal = new T.Vector3(0, 0, 1).transformDirection(m);
    expect(center.z * normal.z).toBeGreaterThan(36.78);
    expect(center.y + fascia.geometry.parameters.height / 2).toBeLessThan(0);
  }
  const version = map.version;
  effects.update(500);
  expect(map.version).toBe(version);
  effects.applyQualityTier(QUALITY_KNOBS.high);
  effects.update(1000);
  expect(map.version).toBeGreaterThan(version);
  effects.dispose();
  expect(release).toHaveBeenCalledOnce();
});

it("keeps static signage and hides moving air effects with reduced motion", () => {
  const { effects, get } = setup(true);
  expect(get("reflection").material.uniforms.waves).toBeUndefined();
  const map = get("marquee").children[0].material.map;
  const version = map.version;
  const before = lampOpacities(get("air"));
  effects.update(1300);
  expect(map.version).toBe(version);
  expect(lampOpacities(get("air"))).toEqual(before);
  expect(before.every(opacity => opacity === 1)).toBe(true);
  expect(get("air").visible).toBe(false);
  expect(get("rooms")).toBeUndefined();
  effects.dispose();
});

it("ripples only under grounded wheels in puddles and rebinds after replacing the mirror", () => {
  setSessionQualityTier("high");
  const { effects, get, root, roofMap } = setup();
  // Only (+X, +Z) is wet. Deck-local +Y points along world -Z.
  roofMap.image = { data: new Uint8Array(16), width: 2, height: 2 };
  roofMap.image.data[4] = 255;
  const cart = { mesh: new T.Object3D(), hopAirborne: false };
  const hubs = [-1, 1].map(x => new T.Vector3(x, .035, 7));
  function frame(now, speed = 12, enabled = true) {
    sampleSurface(cart, { x: speed, z: 0 }, hubs, cart.hopAirborne ? 0 : 2, now);
    stepSurfaceFx(now, enabled);
    return get("reflection").material.uniforms.waves.value.filter(w => w.w > 0);
  }
  try {
    prepareSurfaceFx(root.parent, "rooftop");
    expect(frame(0, 0)).toHaveLength(0);
    const [wake] = frame(80);
    expect(wake.toArray()).toEqual([1, -7, .09, 1]);
    expect(frame(105)).toHaveLength(1);
    expect(wake.z).toBeGreaterThan(.09);
    cart.mesh.position.y = 3.4;
    expect(frame(460)).toHaveLength(0);
    cart.mesh.position.y = 0;
    cart.hopAirborne = true;
    expect(frame(480)).toHaveLength(0);
    cart.hopAirborne = false;
    const [impact] = frame(820, 0);
    expect(impact.w).toBeGreaterThan(1);
    expect(frame(1250, 0)).toHaveLength(1);
    expect(impact.z).toBeGreaterThan(1);
    expect(frame(1260, 5, false)).toHaveLength(0);
    expect(frame(1320)).toHaveLength(1);
    effects.applyQualityTier(QUALITY_KNOBS.low);
    expect(hasSurfaceFx()).toBe(false);
    effects.applyQualityTier(QUALITY_KNOBS.high);
    expect(frame(1400, 0)).toHaveLength(0);
    expect(frame(1420)).toHaveLength(1);
    // Even a wet texel cannot start a wave on the intake or where the
    // bank is less than a centimetre above the flat wheel contact.
    hubs[1].set(5.4, .035, .2);
    expect(frame(1800)).toHaveLength(0);
    hubs[1].set(14.5, .040, 2);
    expect(frame(1900)).toHaveLength(0);
    hubs[1].set(13, .035, 2);
    expect(frame(2000)).toHaveLength(1);
    clearSurfaceFx();
    expect(get("reflection").material.uniforms.waves.value.every(w => w.w === 0)).toBe(true);
  } finally {
    clearSurfaceFx();
    setSessionQualityTier(null);
    effects.dispose();
  }
});

it("leaves a visible gap between the italic words on the marquee", () => {
  const { effects, get } = setup();
  const ctx = get("marquee").children[0].material.map.image.getContext("2d");
  const [[night, x1], [shift, x2]] = ctx.fillText.mock.calls;
  expect([night, shift]).toEqual(["NIGHT", "SHIFT"]);
  const right = x1 + ctx.measureText(night).actualBoundingBoxRight;
  const left = x2 - ctx.measureText(shift).actualBoundingBoxLeft;
  expect((left - right) * ctx.scale.mock.calls[0][0]).toBeGreaterThan(60);
  effects.dispose();
});

it("shares the roof texture across tier changes and leaves its disposal to the roof", () => {
  const { effects, get, roofMap } = setup();
  const release = vi.spyOn(roofMap, "dispose");
  const batches = () => get("reflection")?.parent.parent.children.filter(
    child => child.name === "recordMirrorCasters" || child.name === "recordMirrorCargo",
  );
  for (let i = 0; i < 3; i++) {
    const mirror = get("reflection");
    const active = batches();
    expect(active).toHaveLength(2);
    expect(active.every(mesh => !mesh.visible)).toBe(true);
    expect(mirror.material.uniforms.roofMap.value).toBe(roofMap);
    mirror.geometry.computeBoundingBox();
    const size = mirror.geometry.boundingBox.getSize(new T.Vector3());
    expect(size.x).toBeLessThanOrEqual(72);
    expect(size.y).toBeLessThanOrEqual(72);
    effects.applyQualityTier({ skyExtras: true, reflector: false });
    expect(get("reflection")).toBeUndefined();
    expect(active.every(mesh => !mesh.parent)).toBe(true);
    effects.applyQualityTier({ skyExtras: true, reflector: true });
  }
  effects.dispose();
  expect(release).not.toHaveBeenCalled();
  roofMap.dispose();
});

it("clips unused mirror rows while keeping room for ripple and blur", () => {
  const { effects, get, root } = setup();
  const mirror = get("reflection");
  const target = mirror.getRenderTarget();
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 4, 45);
  camera.lookAt(0, 0, 15);
  camera.updateMatrixWorld();
  root.parent.updateMatrixWorld();
  const renderer = { getRenderTarget() { throw new Error("stop before draw"); } };
  expect(() => mirror.onBeforeRender(renderer, root.parent, camera)).toThrow("stop before draw");
  const top = new T.Vector3(0, mirror.position.y, -35.9).project(camera);
  expect(target.scissorTest).toBe(true);
  expect(target.scissor.w).toBeGreaterThan((top.y * .5 + .5 + .02) * target.height);
  expect(target.scissor.w).toBeLessThan(target.height);
  effects.dispose();
});

it("skips below-deck scenery and particles and restores visibility after a failed reflection", () => {
  const { effects, root, get } = setup();
  effects.applyQualityTier({ skyExtras: true, reflector: false });
  const streets = new T.Group();
  streets.name = "night-shift-street-grid";
  const tower = new T.Group();
  tower.name = "night-shift-tower-shell";
  tower.visible = false;
  const slab = new T.Group();
  slab.userData.belowNightDeck = true;
  const vent = new T.Group();
  vent.name = "StockProp:vent";
  const skyline = get("skyline-core");
  skyline.userData.mirrorCount = 0;
  root.add(streets, tower, slab, vent);
  effects.applyQualityTier({ skyExtras: true, reflector: true });
  const scene = root.parent;
  const camera = new T.PerspectiveCamera();
  camera.position.y = 5;
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  const renderer = {
    getRenderTarget() {
      expect(scene.matrixWorldAutoUpdate).toBe(false);
      expect(get("air").visible).toBe(false);
      expect(get("marquee").visible).toBe(true);
      expect(streets.visible).toBe(false);
      expect(tower.visible).toBe(false);
      expect(slab.visible).toBe(false);
      expect(skyline.visible).toBe(true);
      expect(skyline.count).toBe(0);
      expect(vent.visible).toBe(true);
      expect(get("ac-rotors").visible).toBe(true);
      throw new Error("test reflection");
    },
  };
  expect(() => get("reflection").onBeforeRender(renderer, scene, camera)).toThrow("test reflection");
  expect(get("air").visible).toBe(true);
  expect(streets.visible).toBe(true);
  expect(skyline.count).toBe(1);
  expect(tower.visible).toBe(false);
  expect(slab.visible).toBe(true);
  expect(scene.matrixWorldAutoUpdate).toBe(true);
  effects.dispose();
});

it("warms real boost trails within the pool cap without emitting a trail", async () => {
  const fx = await import("../../src/effects/ramBoostStreaks.js");
  const scene = new T.Scene();
  fx.initRamBoostStreaks(scene, {
    enabled: true, streakMaxActive: 2, streakSpawnRatePerSec: 10,
    streakDurationSec: 0.25, streakLengthMeters: 1, streakSecondaryChance: 0,
  });
  fx.installRamStreakProgramWarmup(scene);
  const anchor = scene.getObjectByName("ramStreakProgramWarmup");
  const finish = fx.prepareReflectedStreaks(scene);
  const groups = anchor.children.filter(child => child.isGroup);
  expect(groups).toHaveLength(2);
  expect(fx.getRamBoostStreaks()).toHaveLength(0);
  finish();
  expect(groups.every(g => g.parent === null)).toBe(true);
  const cart = {
    mesh: new T.Group(), cartColor: 0xff40df, ramBoostActiveUntilMs: 1000,
    body: { rotation: () => new T.Quaternion(), translation: () => new T.Vector3() },
  };
  fx.tickRamBoostStreakSpawners([cart], 100, 0.1);
  const [live] = fx.getRamBoostStreaks();
  expect(groups).toContain(live.group);
  expect(live.group.parent).toBe(scene);
  expect(live.coreMat.forceSinglePass && live.glowMat.forceSinglePass).toBe(true);
  expect(fx.prepareReflectedStreaks(scene)).toBeUndefined();
  fx.initRamBoostStreaks(scene, null);
});

it("keeps the wet roof reflection off the center intake and all bank approaches", () => {
  const { effects, root, get } = setup();
  root.updateMatrixWorld(true);
  const mirror = get("reflection");
  const hits = (x, z) => new T.Raycaster(new T.Vector3(x, 5, z), new T.Vector3(0, -1, 0))
    .intersectObject(mirror).length;
  expect(hits(0, 0)).toBe(0);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    expect(hits(5.48 * Math.cos(a), 5.48 * Math.sin(a))).toBe(0);
    expect(hits(5.52 * Math.cos(a), 5.52 * Math.sin(a))).toBeGreaterThan(0);
  }
  for (const side of [-1, 1]) {
    expect(hits(side * 13.98, 0)).toBeGreaterThan(0);
    expect(hits(side * 14.02, 0)).toBe(0);
    for (const end of [-1, 1]) {
      expect(hits(side * 30, end * 22.02)).toBeGreaterThan(0);
      expect(hits(side * 30, end * 21.98)).toBe(0);
      for (let i = 1; i < 32; i++) {
        const a = i * Math.PI / 64;
        const corner = r => hits(side * (28 - r * Math.cos(a)), end * (8 + r * Math.sin(a)));
        expect(corner(14.02)).toBeGreaterThan(0);
        expect(corner(13.98)).toBe(0);
      }
    }
  }
  effects.dispose();
});

it("reuses the fleck buffer and restores it when the particle trial drops to Medium", () => {
  vi.spyOn(debug, "getDebugParams").mockReturnValue({ nightParticles: true });
  const { effects, get } = setup();
  const dust = get("air").children.find(child => child.isPoints);
  const pos = dust.geometry.getAttribute("position");
  const initial = pos.array.slice();
  effects.applyQualityTier(QUALITY_KNOBS.ultra);
  for (let i = 0; i < 150; i++) effects.update(i * 20);
  expect(dust.geometry.getAttribute("position")).toBe(pos);
  expect(pos.array[0]).not.toBe(initial[0]);
  const version = pos.version;
  effects.update(2985);
  expect(pos.version).toBe(version);
  effects.update(3000);
  expect(pos.version).toBeGreaterThan(version);
  effects.applyQualityTier(QUALITY_KNOBS.medium);
  expect(pos.array).toEqual(initial);
  effects.dispose();
});

it("handles update() safely before applyQualityTier() initializes atmosphere (S18)", () => {
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillText: vi.fn(),
    save() {}, restore() {}, scale: vi.fn(),
    measureText: () => ({ actualBoundingBoxLeft: 5, actualBoundingBoxRight: 490 }),
  });
  const root = new T.Group();
  const roofMap = new T.DataTexture();
  const effects = createNightShiftEffects(root, createNightShiftCityPlan(), roofMap, { x: 0, z: 0, halfWidth: 5.5 });
  try {
    expect(() => effects.update(250)).not.toThrow();
  } finally {
    effects.dispose();
    roofMap.dispose();
  }
});
