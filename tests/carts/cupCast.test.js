import { describe, expect, it, vi } from "vitest";
import { Box3, Group } from "three";
import { createCupActor } from "../../src/carts/cupCast.js";

const cast = ["player", "karen", "kevin", "wayne", "gary", "greg", "earl"];
function poses(actor) {
  actor.group.updateMatrixWorld(true);
  const matrices = [];
  actor.group.traverse(node => {
    if (node.isMesh) matrices.push(node.matrixWorld.toArray());
  });
  return matrices;
}

describe("Cup cart accessories", () => {
  it.each(cast)("keeps %s separate from the chassis while moving and falling", id => {
    for (const isRave of [true, false]) {
      const parent = new Group();
      const actor = createCupActor(id, { isRave, complaints: 18 });
      parent.add(actor.group);
      const initial = poses(actor);
      // Greg's fixed vest, basket, detachable disguise and glasses move separately.
      expect(initial.length).toBeLessThanOrEqual(id === "greg" ? 4 : 3);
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
        // Officer Earl has a telescopic antenna above the standard basket envelope.
        expect(bounds.max.y).toBeLessThan(id === "earl" && isRave ? 2.46 : 1.9);
        expect(bounds.min.z).toBeGreaterThan(-1.55);
        expect(bounds.max.z).toBeLessThan(1.75);
      }
      expect(parent.rotation.z).toBe(0);
      actor.dispose();
      expect(parent.children).toHaveLength(0);
    }
  });

  it.each(["greg","earl"])("keeps %s's spillable gear in the well and matches the merged mesh budget", id => {
    const live = createCupActor(id, { isRave:true, liveCargo:true });
    const preview = createCupActor(id, { isRave:true });
    const triangles = actor => {
      let total = 0;
      actor.group.traverse(child => {
        if (child.isMesh) total += child.geometry.attributes.position.count / 3;
      });
      return total;
    };
    expect(triangles(live)).toBe(triangles(preview));
    live.group.updateMatrixWorld(true);
    for (const {mesh} of live.cargo) {
      const box = new Box3().setFromObject(mesh,true);
      expect(Math.max(-box.min.x,box.max.x)).toBeLessThan(.7);
      expect(box.min.z).toBeGreaterThan(-.8);
      expect(box.max.z).toBeLessThan(.8);
      expect(box.max.y).toBeLessThan(1.9);
    }
    live.dispose();
    preview.dispose();
  });

  it("keeps Karen's ticket and coffee inside both basket rims at every fill level", () => {
    for (const isRave of [true,false]) {
      const actor = createCupActor("karen", { isRave, complaints:12 });
      const tray = actor.group.getObjectByName("TicketsAndCoffee");
      for (const level of [0,1,2,3]) {
        actor.setFill(level);
        actor.update(.5,1.37,"hit");
        actor.group.updateMatrixWorld(true);
        const bounds = new Box3().setFromObject(tray,true);
        expect(Math.max(-bounds.min.x,bounds.max.x)).toBeLessThan(isRave ? .7 : .64);
        expect(bounds.min.z).toBeGreaterThan(isRave ? -1.13 : -1.033);
        expect(bounds.max.z).toBeLessThan(.89);
        expect(bounds.max.y).toBeLessThan(1.9);
      }
      actor.dispose();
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
