// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { getCurrentLevelId } from "../../src/levels/levelManager.js";
import { resetRoundToLobby, setRoundPhase } from "../../src/stores/gameStore.js";
import { play } from "../../scripts/replay/play.mjs";
import { decode } from "../../scripts/replay/tape.mjs";

class PropCollider {
  handle = Number.MIN_VALUE;
  bounce = 0.34;
  setHalfExtents(size) { this.size = size; }
  setRestitution(value) { this.bounce = value; }
}

vi.mock("../../src/physics/rapierInstance.js", async original => ({
  ...await original(),
  RAPIER: {
    version: () => "test",
    World: {
      restoreSnapshot() {
        const prop = new PropCollider();
        return { getCollider: handle => handle === prop.handle ? prop : null, free() {} };
      },
    },
    EventQueue: class { free() {} },
  },
}));

afterEach(() => {
  resetRoundToLobby();
  delete window.replayRequest;
  delete window.replay01;
});

it("round-trips a spill and the same collider's reset between ticks in call order", async () => {
  window.replayRequest = { level: getCurrentLevelId(), rules: "classic", limit: 2 };
  const { drive } = await import("../../scripts/replay/driver.mjs");
  setRoundPhase("running");
  const prop = new PropCollider();
  const cone = { x: 0.2, y: 0.3, z: 0.2 };
  const box = { x: 0.4, y: 0.1, z: 0.3 };
  const args = {
    dt: 1 / 60, isHost: true, allCarts: [], npcs: [],
    world: {
      takeSnapshot: () => [],
      forEachRigidBody: fn => fn({ isFixed: () => false, numColliders: () => 1, collider: () => prop }),
    },
    callbacks: {
      onSpill() {
        prop.setHalfExtents(cone);
        prop.setRestitution(0.74);
      },
    },
  };
  drive(({ callbacks }) => callbacks.onSpill({ slotIndex: 0 }), args);
  prop.setHalfExtents(box);
  prop.setRestitution(0.34);
  drive(() => {}, args);
  expect(window.replay01.error).toBeUndefined();
  const tape = JSON.parse(window.replay01.export(), decode);
  expect(tape.format).toBe(6);
  const pair = (size, bounce) => [
    [prop.handle, "setHalfExtents", [size], "shape"],
    [prop.handle, "setRestitution", [bounce], "shape"],
  ];
  expect(tape.frames[0].spillOps[0]).toEqual(pair(cone, 0.74));
  expect(tape.frames[1].ops).toEqual(pair(box, 0.34));
  expect(prop.setRestitution).toBe(PropCollider.prototype.setRestitution);
  const seen = [];
  play(({ world, callbacks }) => {
    const item = world.getCollider(prop.handle);
    if (!seen.length) {
      expect(item.bounce).toBe(0.34);
      callbacks.onSpill({ slotIndex: 0 });
    }
    seen.push([item.size, item.bounce]);
  }, args, tape, {});
  expect(seen).toEqual([[cone, 0.74], [box, 0.34]]);

  tape.frames[1].ops[1][1] = "setEnabled";
  expect(() => play(() => {}, args, tape, {})).toThrow("Unexpected collider operation");
});
