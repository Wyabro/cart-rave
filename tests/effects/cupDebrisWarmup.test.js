import { expect, it, vi } from "vitest";
import { Scene } from "three";
import { disposeCupProps, prepareComplaintWarmup, prepareCupProps, scatterCupProps } from "../../src/effects/cupDebris.js";

it("warms the actual complaint once per draw before round setup and reuses it after a KO", () => {
  const scene = new Scene();
  const cart = { slotIndex: 2 };
  const slots = [{ kind: "human", name: "Karen" }, null, { kind: "npc", name: "Karen" }];
  const warm = () => prepareComplaintWarmup(scene, [null, cart], slots);
  const finish = warm();
  expect(cart).toEqual({ slotIndex: 2 });
  expect(scene.children).toHaveLength(1);
  const [preview] = scene.children;
  expect(preview.frustumCulled).toBe(false);
  expect(preview.position.y).toBeLessThan(-100);
  const cleanup = vi.spyOn(preview.material, "dispose");
  finish();
  expect(scene.children).toHaveLength(0);
  const repeat = warm();
  expect(scene.children[0].material).toBe(preview.material);
  repeat();
  cart.cupRival = "Karen";
  prepareCupProps(cart);
  scatterCupProps(scene, [], cart, { x: 0, y: 0, z: 0 }, false);
  expect(scene.children).toHaveLength(8);
  for (const sheet of scene.children) {
    expect(sheet.material).toBe(preview.material);
    expect(sheet.geometry).toBe(preview.geometry);
    expect(sheet.frustumCulled).toBe(true);
    expect(sheet.position.y).toBeGreaterThan(0);
  }
  expect(cleanup).not.toHaveBeenCalled();
  scene.clear();
  disposeCupProps(cart);
  expect(cleanup).toHaveBeenCalledTimes(1);
});

it("skips missing rivals, players named Karen and other NPCs", () => {
  const scene = new Scene();
  const carts = [{ slotIndex: 0 }, { slotIndex: 1 }];
  expect(prepareComplaintWarmup(scene, [], null)).toBeNull();
  expect(prepareComplaintWarmup(scene, carts, [
    { kind: "human", name: "Karen" }, { kind: "npc", name: "Greg" }, { kind: "npc", name: "Karen" },
  ])).toBeNull();
  expect(scene.children).toHaveLength(0);
});
