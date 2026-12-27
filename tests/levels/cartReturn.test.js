// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Texture } from "three";
import * as stock from "../../src/levels/stockProps.js";
import * as carts from "../../src/ui/cartPreviewGltf.js";
import { nightProps } from "../../src/levels/nightShiftProps.js";

afterEach(() => vi.restoreAllMocks());

function tow(id, source) {
  vi.spyOn(stock, "loadStockProp").mockResolvedValue(null);
  vi.spyOn(carts, "prefetchPreviewCartGltf").mockResolvedValue(source);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(new Proxy({}, {
    get: (_, key) => key === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {},
  }));
  const controller = new AbortController(), resources = new Set(), world = new Group(), pending = [];
  const own = item => { resources.add(item); return item; };
  const group = (parent, x, y, z) => {
    const node = new Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  };
  const box = (parent, x, y, z, w, h, d, color, geometry) => {
    const m = new Mesh(geometry, own(new MeshStandardMaterial({ color })));
    parent.add(m);
    return m;
  };
  const prop = nightProps.tug({ world, own, group, box, pending, signal:controller.signal }, {}, id);
  const root = world.getObjectByName("Recycling tug"), bay = world.getObjectByName("Cart return bay");
  return { root, bay, ready:Promise.all(pending), pose:prop.pose, dispose(){
    controller.abort();
    for(const item of resources) item.dispose();
  }};
}

it.each(["stakeout", "paperTrail"])("pulls the same twelve carts through %s and rewinds the wheels by distance", async id => {
  const source = new Group(), geometry = new BoxGeometry(.24,.24,.12);
  const material = new MeshStandardMaterial({ map:new Texture() });
  for(let i=0; i<24; i++) {
    const m = new Mesh(geometry, material);
    m.name = "tripo_part_"+i;
    source.add(m);
  }
  const disposeTexture = vi.spyOn(material.map,"dispose");
  const cut = tow(id, source);
  await cut.ready;
  const baskets = cut.root.getObjectByName("Return baskets"), wheels = cut.root.getObjectByName("Return wheels");
  expect(baskets.count).toBe(12);
  expect(baskets.material.map).toBe(material.map);
  expect(wheels.count).toBe(48);
  const disposeLocal = vi.spyOn(wheels.geometry, "dispose");
  cut.pose({t:0, tug:0});
  expect(cut.root.visible).toBe(false);
  expect(Boolean(cut.bay)).toBe(id === "stakeout");
  const entrance = cut.bay?.position.clone();
  cut.pose({t:1, tug:.4});
  expect(cut.root.visible).toBe(true);
  const wheel = new Matrix4();
  wheels.getMatrixAt(0, wheel);
  expect(wheel.elements[13]).toBeCloseTo(.12*.9);
  const first = wheels.instanceMatrix.array.slice();
  const x = cut.root.position.x;
  cut.pose({t:2, tug:.5});
  expect(cut.root.position.x).toBeLessThan(x);
  expect(wheels.instanceMatrix.array).not.toEqual(first);
  cut.pose({t:1, tug:.4});
  expect(wheels.instanceMatrix.array).toEqual(first);
  if (id === "stakeout") {
    cut.pose({t:4.2, tug:1});
    const last = new Matrix4();
    baskets.getMatrixAt(baskets.count - 1, last);
    expect(cut.bay.position).toEqual(entrance);
    expect(cut.bay.visible).toBe(true);
    expect(cut.root.position.x + last.elements[12]).toBeLessThan(entrance.x);
  }
  cut.dispose();
  expect(disposeLocal).toHaveBeenCalledOnce();
  expect(disposeTexture).not.toHaveBeenCalled();
  material.map.dispose(); material.dispose(); geometry.dispose();
});

it("hitches the old covered trailer only for an incompatible cart and skips late arrivals", async () => {
  const cut = tow("stakeout", new Group());
  await cut.ready;
  expect(cut.root.getObjectByName("Return baskets")).toBeUndefined();
  expect(cut.root.children.some(c => c.children.some(m => m.geometry?.type === "SphereGeometry"))).toBe(true);
  cut.dispose();
  const closed = tow("paperTrail", new Group());
  closed.dispose();
  const count = closed.root.children.length;
  await closed.ready;
  expect(closed.root.children.length).toBe(count);
});
