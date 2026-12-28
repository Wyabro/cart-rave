import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createCartContactShadow,
  createContactShadowBuilder,
  createStaticContactShadowCluster,
  disposeContactShadow,
  setContactShadowHazards,
  updateCartContactShadow,
  wheelSurfaceY,
} from "../../src/contactShadows.js";

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => ({
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }) });
});

afterEach(() => {
  setContactShadowHazards(null);
  vi.unstubAllGlobals();
});

function positions(cluster) {
  const points = cluster.group.children.map(({ position }) => [position.x, position.z]);
  cluster.ownedGeometries.forEach(geo => geo.dispose());
  cluster.ownedMaterials.forEach(mat => mat.dispose());
  return points;
}

it("keeps the Storerooms booths and Sundial bollards on their own surfaces across awaits", async () => {
  setContactShadowHazards({ isOnSurface: () => false });
  const square = createContactShadowBuilder({
    arenaHalf: 38, squareHoles: [{ x: 20, z: 20 }], half: 4.25,
  });
  const octagon = createContactShadowBuilder({ isOctagon: true, arenaHalf: 31.7 });
  const corner = { x: 33.28 * Math.cos(Math.PI / 8), z: 33.28 * Math.sin(Math.PI / 8) };
  const props = [{ x: 20, z: 20 }, { x: 34, z: 0 }, corner];
  const booths = Promise.resolve().then(() => square(props));
  expect(positions(octagon(props))).toEqual([[20, 20], [corner.x, corner.z]]);
  expect(positions(await booths)).toEqual([[34, 0], [corner.x, corner.z]]);
  expect(wheelSurfaceY(20, 20)).toBeNull();
});

it("keeps unscoped and null ring placements independent of the last runtime surface", () => {
  setContactShadowHazards({ isOnSurface: () => true });
  const props = [{ x: 0, z: 0 }, { x: 15, z: 0 }, { x: 34, z: 0 }];
  expect(positions(createStaticContactShadowCluster(props))).toEqual([[15, 0]]);
  expect(positions(createContactShadowBuilder(null)(props))).toEqual([[15, 0]]);
  const hazards = { isOnSurface: x => x === 34 };
  expect(positions(createStaticContactShadowCluster(props, { hazards }))).toEqual([[34, 0]]);
});

it("does not publish a failing builder's surface to live wheel or cart shadows", () => {
  setContactShadowHazards({ isOnSurface: () => true, sampleFloorY: () => 2.5 });
  const build = createContactShadowBuilder({
    isOnSurface: () => { throw new Error("invalid surface"); },
  });
  expect(() => build([{ x: 5, z: 0 }])).toThrow("invalid surface");
  expect(wheelSurfaceY(5, 0)).toBe(2.5);
  const cart = createCartContactShadow();
  try {
    updateCartContactShadow(cart, { x: 5, z: 0, yaw: 0, heightAboveFloor: 2.5 });
    expect(cart.visible).toBe(true);
    expect(cart.position.y).toBeGreaterThan(2.5);
  } finally {
    disposeContactShadow(cart);
  }
});
