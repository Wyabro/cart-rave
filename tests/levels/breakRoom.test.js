import { describe, expect, it, vi } from "vitest";
import { Object3D } from "three";
import { buildBreakRoom } from "../../src/levels/breakRoom.js";

function meshData(scene) {
  const meshes = [];
  scene.traverse(child => {
    if (child.isMesh) meshes.push(child);
  });
  return meshes;
}

describe("Employee break room", () => {
  it("keeps Kevin’s spot and changes the fridge only at the two story events", () => {
    for(const [dennisMissing,garyDefeated] of [[false,false],[true,false],[true,true]]){
      const room=buildBreakRoom({completed:5,dennisMissing,garyDefeated,reducedMotion:true});
      const find=name=>room.scene.getObjectByName(name);
      expect(find("kevin parking").parent.position.x).toBe(-3.54);
      expect(!!find("Dennis")).toBe(!dennisMissing);
      expect(!!find("Sunglasses milk")).toBe(garyDefeated);
      const door=find("Fridge door");
      const y=door.position.y;
      room.update(.01,1,true);
      expect(door.position.y).toBeLessThan(y);
      room.dispose();
    }
  });

  it("moves security in for Chapter 2 and leaves the log out once Earl is beaten", () => {
    for (const [chapter, earlDefeated] of [[1, false], [2, false], [2, true]]) {
      const room = buildBreakRoom({ chapter, earlDefeated, completed: 5, garyDefeated: true, dennisMissing: true });
      expect(!!room.scene.getObjectByName("Break room camera")).toBe(chapter === 2);
      expect(!!room.scene.getObjectByName("Photocopied log")).toBe(earlDefeated);
      // Same spaces either way. Only the paint changes.
      expect(room.scene.getObjectByName("wayne parking").parent.position.x).toBe(2.84);
      expect(meshData(room.scene).length).toBeLessThan(80);
      room.dispose();
    }
  });

  it("keeps the Scene 4 photo after Match 2, including a failed qualifier", () => {
    for (const completed of [1, 2, 5]) {
      const room = buildBreakRoom({ completed, qualified: false });
      expect(!!room.scene.getObjectByName("Gary and Dennis")).toBe(completed >= 2);
      room.dispose();
    }
  });

  it("keeps the overhead ceiling and fluorescents visible in Free Drive and on exit", () => {
    const room = buildBreakRoom();
    const ceiling = room.scene.getObjectByName("Ceiling");
    expect(ceiling.visible).toBe(true);
    room.setDriving(true);
    expect(ceiling.visible).toBe(true);
    room.setDriving(false);
    expect(ceiling.visible).toBe(true);
    const hemi = room.scene.children.find(child => child.isHemisphereLight);
    expect(hemi.intensity).toBeCloseTo(1.05, 2);
    expect(room.scene.background.getHex()).toBe(0x141528);
    room.dispose();
  });

  it("keeps a single motionless cart train and steady tube under reduced motion", () => {
    const room = buildBreakRoom({ reducedMotion: true, flashes: true });
    const cart = room.scene.getObjectByName("Cart return");
    const tube = room.scene.getObjectByName("Old fluorescent");
    const initial = cart.position.clone();
    room.update(.01, 6.3);
    expect(tube.intensity).toBe(14);
    room.update(.01, 20);
    expect(cart.position).toEqual(initial);
    expect(cart.visible).toBe(true);
    room.dispose();
  });

  it("passes the window, then leaves it clear without affecting the lights when flashes are off", () => {
    const room = buildBreakRoom({ flashes: false });
    const train = room.scene.getObjectByName("Cart return");
    room.update(.016, 6.3);
    expect(Math.abs(train.position.x)).toBeLessThan(1);
    expect(room.scene.getObjectByName("Old fluorescent").intensity).toBe(14);
    room.update(.016, 10);
    expect(train.visible).toBe(false);
    room.dispose();
  });

  it("adds campaign souvenirs with bounded geometry and preserves the save", () => {
    const first = buildBreakRoom();
    const progress = Object.freeze({
      completed: 5, qualified: true, complaints: 1000, wins: 2, champion: true, secretWin: true,
    });
    const last = buildBreakRoom(progress);
    last.update(.016, 18);
    expect(last.scene.getObjectByName("Lunch tray").visible).toBe(true);
    expect(last.scene.getObjectByName("Cart return").visible).toBe(false);
    expect(first.scene.getObjectByName("Lunch tray")).toBeUndefined();
    const meshes = meshData(last.scene);
    expect(meshes.length).toBeGreaterThan(meshData(first.scene).length);
    expect(meshes.length).toBeLessThan(80);
    for (const { geometry } of meshes) {
      geometry.computeBoundingSphere();
      expect(Number.isFinite(geometry.boundingSphere.radius)).toBe(true);
    }
    first.dispose();
    last.dispose();
  });

  it("releases its own geometry and materials once and leaves the caller's actors alone", () => {
    const room = buildBreakRoom({ completed: 3 });
    const actor = new Object3D();
    room.scene.add(actor);
    const resources = new Set(meshData(room.scene).flatMap(m => [m.geometry,m.material]));
    const calls = [...resources].map(resource => vi.spyOn(resource,"dispose"));
    room.dispose();
    room.dispose();
    for (const call of calls) expect(call).toHaveBeenCalledOnce();
    expect(actor.parent).toBe(room.scene);
    expect(meshData(room.scene)).toHaveLength(0);
  });
});
