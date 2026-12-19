import { describe, expect, it, vi } from "vitest";
import { Box3, Group } from "three";
import { createCupActor } from "../../src/carts/cupCast.js";

const cast = ["player", "karen", "kevin", "wayne", "gary"];
function poses(actor) {
  actor.group.updateMatrixWorld(true);
  const matrices = [];
  actor.group.traverse(node => {
    if (node.isMesh) matrices.push(node.matrixWorld.toArray());
  });
  return matrices;
}

describe("Chapter 1 cart accessories", () => {
  it.each(cast)("keeps %s separate from the chassis while moving and falling", id => {
    for (const isRave of [true, false]) {
      const parent = new Group();
      const actor = createCupActor(id, { isRave, complaints: 18 });
      parent.add(actor.group);
      const initial = poses(actor);
      expect(initial.length).toBeLessThanOrEqual(3);
      let triangles = 0;
      actor.group.traverse(child => {
        if (!child.isMesh) return;
        expect(child.userData.isThemeProp).toBe(true);
        expect(child.userData.isCartFrame).toBeUndefined();
        triangles += child.geometry.attributes.position.count / 3;
      });
      expect(triangles).toBeLessThan(4000);
      for (const mood of ["hit", "ko", "win", "loss", "fall", "rematch"]) {
        actor.update(.5, 1.83, mood);
        expect(poses(actor)).not.toEqual(initial);
        const bounds = new Box3().setFromObject(actor.group, true);
        expect(bounds.min.y).toBeGreaterThan(-1.11);
        expect(bounds.max.y).toBeLessThan(1.9);
        expect(bounds.min.z).toBeGreaterThan(-1.55);
        expect(bounds.max.z).toBeLessThan(1.75);
      }
      expect(parent.rotation.z).toBe(0);
      actor.dispose();
      expect(parent.children).toHaveLength(0);
    }
  });

  it("thickens the complaint binder without adding unlimited geometry", () => {
    const width = complaints => {
      const actor = createCupActor("karen", { complaints });
      const geo = actor.group.getObjectByName("Complaints").geometry;
      geo.computeBoundingBox();
      const depth = geo.boundingBox.max.z - geo.boundingBox.min.z;
      actor.dispose();
      return depth;
    };
    expect(width(2)).toBeGreaterThan(width(0));
    expect(width(12)).toBe(width(99));
  });

  it("clears Kevin's own trim when he copies the player's shades", () => {
    for (const imitation of [2,3,5]) {
      const actor = createCupActor("kevin", { imitation });
      expect(!!actor.group.getObjectByName("EyewearTrim")).toBe(imitation < 3);
      expect(actor.group.getObjectByName("Headphones")).toBeTruthy();
      actor.dispose();
    }
  });

  it("holds a static reaction for reduced motion and releases only its own assets", () => {
    for (const id of cast) {
      const actor = createCupActor(id, { reducedMotion: true });
      actor.update(.15, 1.5, "ko");
      const still = poses(actor);
      actor.update(.17, 5, "ko");
      expect(poses(actor)).toEqual(still);
      const mesh = actor.group.getObjectByProperty("isMesh", true);
      const freed = [mesh.geometry, mesh.material, mesh.material.map].map(o => vi.spyOn(o, "dispose"));
      actor.dispose();
      actor.dispose();
      for (const spy of freed) expect(spy).toHaveBeenCalledOnce();
    }
  });
});
