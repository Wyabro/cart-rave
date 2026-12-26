import { afterEach, describe, expect, it, vi } from "vitest";
import { Box3, CylinderGeometry, Group, Mesh, Vector3 } from "three";
import { createRedPusher } from "../../src/levels/redPusher.js";
import * as stock from "../../src/levels/stockProps.js";

afterEach(() => vi.restoreAllMocks());

function harness() {
  const controller = new AbortController();
  const assets = new Set();
  const view = createRedPusher(new Group(), asset => {
    assets.add(asset);
    return asset;
  }, controller.signal);
  return { ...view, controller, dispose() { for (const asset of assets) asset.dispose(); } };
}

describe("red cart pusher", () => {
  it("uses only the four tires, keeps them on the floor and rolls by absolute distance", async () => {
    const source = new Group();
    for (let i = 0; i < 4; i++) {
      const wheel = new Mesh(new CylinderGeometry(.1,.1,.2,16).rotateX(Math.PI/2)
        .translate(i < 2 ? .3 : -.3, -.4, i%2 ? -.36 : .36));
      wheel.name = "Axle" + (i+1);
      source.add(wheel);
    }
    const cab = new Group();
    cab.name = "Cab";
    source.add(cab);
    const load = vi.spyOn(stock,"loadStockProp").mockResolvedValue(source);
    const unit = harness();
    await unit.ready;
    expect(load).toHaveBeenCalledWith("tug", expect.any(Function),unit.controller.signal);
    expect(unit.p.getObjectByName("Cab")).toBeUndefined();
    const tires = unit.p.children.filter(part => part.name.startsWith("Axle"));
    expect(tires).toHaveLength(4);
    for (const tire of tires) {
      const bounds = new Box3().setFromObject(tire,true);
      expect(bounds.min.y).toBeCloseTo(0,5);
      expect(bounds.getSize(new Vector3()).x).toBeCloseTo(.48,5);
    }
    unit.roll(.24);
    unit.roll(8);
    unit.roll(.24);
    expect(tires.map(tire=>tire.rotation.z)).toEqual([-1,-1,-1,-1]);
    for (const tire of tires) { tire.geometry.dispose(); tire.material.dispose(); }
    unit.dispose();
  });

  it("keeps a ground-level chassis with fallback tires if the truck is missing", async () => {
    vi.spyOn(stock,"loadStockProp").mockResolvedValue(null);
    const unit = harness();
    await unit.ready;
    expect(new Box3().setFromObject(unit.p,true).min.y).toBeCloseTo(0,5);
    for (const name of ["Enamel","Hardware","Bumpers"]) {
      const {material,geometry} = unit.p.getObjectByName(name);
      expect(material.userData.cartWear).toBe(true);
      expect(material.roughnessMap).toBeTruthy();
      expect(geometry.boundingBox.min.y).toBeGreaterThanOrEqual(-1e-6);
    }
    unit.roll(1);
    unit.dispose();
  });

  it("does not attach anything after the scene closes", async () => {
    vi.spyOn(stock,"loadStockProp").mockResolvedValue(null);
    const unit = harness();
    unit.controller.abort();
    await unit.ready;
    expect(unit.p.children).toHaveLength(0);
    unit.dispose();
  });
});
