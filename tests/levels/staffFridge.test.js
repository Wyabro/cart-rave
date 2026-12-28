import { describe, expect, it, vi } from "vitest";
import { Box3, Vector3 } from "three";
import { buildBreakRoom } from "../../src/levels/breakRoom.js";
import { createBreakRoomDrive } from "../../src/progression/breakRoomDrive.js";

const afterGary = { completed: 5, dennisMissing: true, garyDefeated: true };

// Box3.setFromObject includes retracted slats. Measure just the vertices being drawn.
function visibleBounds(root) {
  root.updateWorldMatrix(true, true);
  const bounds = new Box3(), vertex = new Vector3();
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const { attributes: { position }, drawRange, index } = mesh.geometry;
    const end = Math.min(index?.count ?? position.count, drawRange.start + drawRange.count);
    for (let i = drawRange.start; i < end; i++) {
      vertex.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      bounds.expandByPoint(vertex);
    }
  });
  return bounds;
}

describe("Staff fridge", () => {
  it("keeps a full-size opening and round packages behind the retracted shutter", () => {
    const room = buildBreakRoom(afterGary);
    try {
      const fridge = room.scene.getObjectByName("Staff fridge");
      const door = fridge.getObjectByName("Fridge door");
      const paper = door.children.find(child => child.isMesh);
      expect(paper.geometry.parameters.width).toBeGreaterThan(1.9);
      // Static geometry is batched into the room. Its product transforms remain
      // available here, including any scale inherited from the cabinet.
      const dimensions = new Vector3();
      for (const [name, radius, height] of [["Chilled bottle", .138, .632], ["Rush", .113, .43], ["Sunglasses milk", .245, .745]]) {
        const products = fridge.children.filter(child => child.name === name);
        expect(products).toHaveLength(name === "Rush" ? 3 : name === "Chilled bottle" ? 2 : 1);
        for (const product of products) {
          product.getWorldScale(dimensions);
          expect(dimensions.distanceTo(new Vector3(1, 1, 1))).toBeLessThan(1e-6);
          const { x, y, z } = product.position;
          expect(Math.abs(x) + radius).toBeLessThan(.9);
          expect(z - radius).toBeGreaterThan(-.108);
          expect(z + radius).toBeLessThan(door.position.z - .1);
          expect(y + height).toBeLessThan(name === "Sunglasses milk" ? 1.88 : 1);
        }
      }
    } finally {
      room.dispose();
    }
  });

  it("rests Dennis on the tray and leaves it empty through the missing notice", () => {
    for (const dennisMissing of [false, true]) {
      const room = buildBreakRoom({ dennisMissing });
      try {
        const fridge = room.scene.getObjectByName("Staff fridge");
        const fruit = fridge.getObjectByName("Dennis");
        expect(!!fruit).toBe(!dennisMissing);
        expect(fridge.getObjectByName("Sunglasses milk")).toBeUndefined();
        if (fruit) expect(visibleBounds(fruit).min.y).toBeCloseTo(2.022, 4);
      } finally {
        room.dispose();
      }
    }
  });

  it("leaves only the pinned notice when Late hides the hardware", () => {
    const room = buildBreakRoom({ ...afterGary, reducedMotion: true });
    try {
      const door = room.scene.getObjectByName("Fridge door");
      const hardware = room.scene.getObjectByName("Fridge hardware");
      expect(hardware.parent).toBe(door);
      expect(door.parent.name).toBe("Staff fridge");
      expect(door.position.z).toBeGreaterThan(.627); // Late's glass
      expect(door.position.z).toBeLessThan(.643); // pin heads
      door.scale.multiplyScalar(.48);
      door.position.y = 2.37;
      hardware.visible = false;
      const visible = [];
      door.traverseVisible(child => { if (child.isMesh) visible.push(child); });
      expect(visible).toHaveLength(1);
      expect(visible[0].geometry.type).toBe("PlaneGeometry");
      const bounds = visibleBounds(door);
      expect(bounds.max.y).toBeGreaterThan(2.99);
      expect(bounds.min.y).toBeGreaterThan(1.6); // glasses below the poster
    } finally {
      room.dispose();
    }
  });

  it.each([false, true])("keeps the moving door above the floor and behind the aisle (Dennis missing %s)", dennisMissing => {
    const room = buildBreakRoom({ ...afterGary, dennisMissing, garyDefeated: dennisMissing });
    try {
      const door = room.scene.getObjectByName("Fridge door");
      const closed = visibleBounds(door);
      room.update(.04, 1, true);
      expect(visibleBounds(door).max.y).toBeLessThan(closed.max.y);
      expect(visibleBounds(door).max.y).toBeGreaterThan(1);
      for (const open of [true, false]) {
        for (let i = 0; i < 30; i++) {
          room.update(.05, 2 + i * .05, open);
          const bounds = visibleBounds(door);
          expect(bounds.min.y).toBeGreaterThan(0);
          expect(bounds.max.x).toBeLessThan(-6.68);
        }
        expect(visibleBounds(door).max.y).toBeCloseTo(open ? .46 : closed.max.y, 2);
      }
    } finally {
      room.dispose();
    }
  });

  it("handles forward and reverse hits, immediate reduced motion, parking and disposal", () => {
    const progress = Object.freeze({ ...afterGary, reducedMotion: true });
    const room = buildBreakRoom(progress);
    const door = room.scene.getObjectByName("Fridge door");
    const sound = vi.fn(), released = vi.fn(), resources = new Set();
    room.scene.getObjectByName("Staff fridge").traverse(child => {
      if (child.isMesh) resources.add(child.geometry).add(child.material);
    });
    for (const resource of resources) resource.addEventListener("dispose", released);
    const start = () => createBreakRoomDrive(room.scene, progress, [], room, sound);
    let drive = start();
    const parked = door.position.y;
    try {
      for (const direction of [1, -1, 1]) {
        const state = drive.step(0, {});
        Object.assign(state, { x: -5.4, z: -2.35, yaw: direction * Math.PI / 2 });
        for (let i = 0; i < 54; i++) drive.step(1 / 120, { throttle: direction });
        room.update(.001, 1, drive.fridgeOpen);
        expect(drive.fridgeOpen).toBe(direction === 1);
        expect(door.position.y).toBe(direction === 1 ? -1 : parked);
        for (let i = 0; i < 40; i++) drive.step(1 / 120, { throttle: -direction });
      }
      expect(sound.mock.calls).toEqual([["fridge", "open"], ["fridge", "close"], ["fridge", "open"]]);
      drive.dispose();
      drive = start();
      room.update(.001, 2, drive.fridgeOpen);
      expect(door.position.y).toBe(parked);
      expect(sound).toHaveBeenCalledTimes(3);
    } finally {
      drive.dispose();
      room.dispose();
      room.dispose();
    }
    expect(released).toHaveBeenCalledTimes(resources.size);
  });
});
