// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import * as T from "three";
import { createNightShiftEffects } from "../../src/levels/nightShiftEffects.js";
import { createNightShiftCityPlan } from "../../src/levels/nightShiftCityPlan.js";

vi.mock("../../src/scene.js", () => ({ getWebGpuTsl: () => null }));
afterEach(() => vi.restoreAllMocks());

function setup(reduced = false) {
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: reduced });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillText: vi.fn(),
    save() {}, restore() {}, scale: vi.fn(),
    measureText: () => ({ actualBoundingBoxLeft: 5, actualBoundingBoxRight: 490 }),
  });
  const scene = new T.Scene();
  const root = new T.Group();
  scene.add(root);
  for (const key of ["skyline-core", "skyline-extended", "ac-bases"]) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 1);
    mesh.name = "night-shift-" + key;
    mesh.setMatrixAt(0, new T.Matrix4().makeScale(10, 15, 10));
    root.add(mesh);
  }
  const effects = createNightShiftEffects(root, createNightShiftCityPlan());
  effects.applyQualityTier({ skyExtras: true, reflector: true });
  return { effects, root, get: key => root.getObjectByName("night-shift-" + key) };
}
function lampOpacities(group) {
  const values = [];
  group.traverse(object => { if (object.isSprite) values.push(object.material.opacity); });
  return values;
}

it("keeps the smaller marquee, animates the vents and releases the roof mirror when quality drops", () => {
  const { effects, root, get } = setup();
  const deck = get("reflection");
  const release = vi.spyOn(deck.getRenderTarget(), "dispose");
  expect(get("marquee").scale.toArray()).toEqual([.8,.8,.8]);
  expect(get("rooms").children[0].count).toBe(1);
  for (let i=0; i<200; i++) effects.update(i * 20);
  const count = get("steam").children[0].geometry.instanceCount;
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(70);
  const lamps = lampOpacities(get("air"));
  expect(lamps).toHaveLength(6);
  expect(lamps.some(opacity => opacity < 0.9)).toBe(true);
  effects.applyQualityTier({ skyExtras: true, reflector: false });
  expect(get("reflection")).toBeUndefined();
  expect(release).toHaveBeenCalledOnce();
  expect(get("air").visible).toBe(true);
  effects.applyQualityTier({ skyExtras: false, reflector: false });
  for (const name of ["air", "rooms", "marquee"]) expect(get(name).visible).toBe(false);
  effects.applyQualityTier({ skyExtras: true, reflector: true });
  expect(get("reflection")).not.toBe(deck);
  effects.dispose();
  expect(root.children).toHaveLength(3);
});

it("keeps static signage and hides moving air effects with reduced motion", () => {
  const { effects, get } = setup(true);
  const map = get("marquee").children[0].material.map;
  const version = map.version;
  const before = lampOpacities(get("air"));
  effects.update(1300);
  expect(map.version).toBe(version);
  expect(lampOpacities(get("air"))).toEqual(before);
  expect(before.every(opacity => opacity === 1)).toBe(true);
  expect(get("air").visible).toBe(false);
  expect(get("rooms").visible).toBe(true);
  effects.dispose();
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
