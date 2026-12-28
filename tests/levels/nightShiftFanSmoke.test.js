import { expect, it, vi } from "vitest";
import * as T from "three";
import { BatchedRenderer, RenderMode } from "three.quarks";
import { createNightShiftFanVisual } from "../../src/levels/nightShiftFanVisual.js";

function setup(options = {}) {
  const root = new T.Scene();
  const fan = createNightShiftFanVisual(root, { x:0, z:0, halfWidth:5.5, surfaceY:0 }, options);
  const batch = root.getObjectByName("night-shift-fan-smoke");
  const system = root.getObjectByName("night-shift-fan-emitter")?.system;
  return { root, fan, batch, system };
}

it("spirals inward, jets upward and fades without respawning the Quarks pool", () => {
  const { fan, batch, system } = setup();
  try {
    expect(batch.visible).toBe(false);
    expect(system.renderMode).toBe(RenderMode.StretchedBillBoard);
    fan.update(11600);
    expect(batch.visible).toBe(true);
    const visible = () => system.particles.filter(p => p.color.w > 0);
    const first = visible();
    expect(system.material.blending).toBe(T.NormalBlending);
    expect(first.every(p => p.size.x > 1 && p.color.w < .5)).toBe(true);
    expect(first.length).toBeGreaterThan(60);
    expect(first.every(p => p.position.x*p.velocity.x + p.position.z*p.velocity.z < 0)).toBe(true);
    const sample = first[0].position.clone();
    fan.update(13000);
    expect(visible().length).toBeGreaterThan(first.length);
    const count = system.particleNum;
    fan.update(13750);
    expect(visible().some(p => p.velocity.y > 15 && p.color.z > p.color.x)).toBe(true);
    expect(visible().every(p => Math.max(p.color.x, p.color.y, p.color.z) <= 1)).toBe(true);
    fan.update(14100);
    expect(visible().length).toBeGreaterThan(0);
    fan.update(14700);
    expect(batch.visible).toBe(false);
    fan.update(25600);
    expect(system.particleNum).toBe(count);
    expect(first[0].position).toEqual(sample);
    fan.update(0);
    expect(batch.visible).toBe(false);
  } finally { fan.dispose(); }
});

it("uses the selected renderer batch, handles quality toggles and releases its resources", () => {
  const createArenaParticleBatch = vi.fn(() => new BatchedRenderer());
  const { root, fan, batch, system } = setup({ tsl: { createArenaParticleBatch } });
  expect(createArenaParticleBatch).toHaveBeenCalledOnce();
  fan.applyQualityTier(false);
  fan.update(13750);
  expect(batch.visible).toBe(false);
  expect(system.particleNum).toBe(0);
  fan.applyQualityTier(true);
  expect(batch.visible).toBe(true);
  const dispose = vi.spyOn(system.material.map, "dispose");
  const geometry = vi.spyOn(batch.children[0].geometry, "dispose");
  fan.dispose();
  expect(dispose).toHaveBeenCalledOnce();
  expect(geometry).toHaveBeenCalledOnce();
  expect(system.emitter.parent).toBeNull();
  expect(batch.parent).toBeNull();
  expect(root.children).toHaveLength(0);
});

it("keeps the warning but omits smoke with reduced motion", () => {
  const { fan, batch } = setup({ reducedMotion:true });
  fan.update(13000);
  expect(batch).toBeUndefined();
  expect(fan.phaseRing.material.color.getHex()).toBe(0xff271a);
  fan.dispose();
});
