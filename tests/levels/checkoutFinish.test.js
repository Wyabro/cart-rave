import { afterEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { finishCheckout } from "../../src/levels/checkoutFinish.js";
import { getQualityTier } from "../../src/utils/qualityMode.js";

vi.mock("../../src/utils/qualityMode.js", () => ({ getQualityTier: vi.fn(), isLiveQualityStep: () => false }));

afterEach(() => vi.unstubAllGlobals());

function build(tier = "high", tsl = null, stock = null) {
  getQualityTier.mockReturnValue(tier);
  const motion = { matches: false };
  vi.stubGlobal("window", { matchMedia: () => motion });
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({ createLinearGradient: () => gradient, createRadialGradient: () => gradient },
    { get: (target, key) => target[key] ?? (() => {}) });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
  const root = new T.Group();
  const lanes = [-1, 1, -1, 1].map(outward => ({ belt: new T.Mesh(), outward }));
  for (const lane of lanes) root.add(lane.belt);
  const fx = finishCheckout(root, lanes, tsl, stock);
  const carts = [0, 1, 2, 3].map(slotIndex => ({
    slotIndex, mesh: { position: new T.Vector3(slotIndex, 1, 16) }, body: {},
  }));
  const hits = new Map(carts.map(c => [c.slotIndex, { impactSpeed: 15 }]));
  const [shadows, slips, fragments, bags] = root.children.filter(o => o.isInstancedMesh).slice(-4);
  const count = () => slips.count + fragments.count + bags.count;
  const frame = (ms, running = true) => fx.frame(3, ms, carts, hits, running);
  return { root, frame, count, motion, hits, carts, shadows, bags, lanes, fx };
}

describe("Checkout finish", () => {
  it("seats the station gear, produce crates and parcel line on their supports", () => {
    const stock = {
      carton: vi.fn(), crate: vi.fn(), terminal: vi.fn(), scanner: vi.fn(),
      conveyor: vi.fn(), bend: vi.fn(), handtruck: vi.fn(), addTo: vi.fn(),
    };
    const {root, fx} = build("high", null, stock);
    try {
      expect(stock.addTo).toHaveBeenCalledWith(root);
      expect(stock.crate).toHaveBeenCalledTimes(12);
      expect(stock.handtruck).toHaveBeenCalledTimes(2);
      expect(stock.terminal).toHaveBeenCalledOnce();
      expect(stock.scanner).toHaveBeenCalledOnce();
      for (const [item, top] of [[stock.crate, 1.45], [stock.terminal, 2.135], [stock.scanner, 2.135],
        [stock.handtruck, 0], [stock.conveyor, 0], [stock.bend, 0]]) {
        for (const [, y, , , h] of item.mock.calls) expect(y - h / 2).toBeCloseTo(top);
      }
      const line = stock.conveyor.mock.calls;
      expect(line).toHaveLength(3);
      const [bendX, , , , , length] = stock.bend.mock.calls[0];
      let end = bendX + length / 2;
      for (const [x, , z, , height, length] of line) {
        expect(x - length / 2).toBeCloseTo(end);
        end = x + length / 2;
        const parcel = stock.carton.mock.calls.find(([u,, v]) => u === x && z === v);
        expect(parcel[1] - parcel[4] / 2).toBeCloseTo(height * .66);
      }
    } finally { fx.dispose(); }
  });
  it("keeps the original register display if the scanner is unavailable", () => {
    const stock = { terminal: vi.fn(), carton: vi.fn(), addTo: vi.fn() };
    const {fx} = build("high", null, stock);
    try {
      expect(stock.terminal).not.toHaveBeenCalled();
      expect(stock.carton).toHaveBeenCalledTimes(9);
    } finally { fx.dispose(); }
  });
  it.each(["low", "high"])("shares and releases the market window atlas on %s", tier => {
    const {root, fx} = build(tier);
    const panes = root.getObjectsByProperty("name","checkout-windows");
    expect(panes).toHaveLength(1);
    const windows = panes[0], atlas = windows.material.map;
    expect(atlas.image.width).toBe(tier === "low" ? 384 : 768);
    expect(atlas.generateMipmaps).toBe(true);
    expect(windows.geometry.attributes.position.count).toBeGreaterThan(40*4);
    for(const uv of windows.geometry.attributes.uv.array) {
      expect(uv).toBeGreaterThan(0);
      expect(uv).toBeLessThan(1);
    }
    const release = vi.spyOn(atlas, "dispose");
    const instances = vi.spyOn(windows, "dispose");
    fx.dispose();
    expect(release).toHaveBeenCalledOnce();
    expect(instances).toHaveBeenCalledOnce();
  });
  it("keeps loose receipts outside the counter and clear of the register for a complete orbit", () => {
    const {root, frame, fx} = build();
    const drift = root.getObjectByName("checkout-drift");
    const m = new T.Matrix4(), p = new T.Vector3();
    let margin = Infinity;
    for(let i=0; i<=360; i++) {
      frame(i/360 * Math.PI*2/.058 * 1000);
      for(let j=0; j<drift.count; j++) {
        drift.getMatrixAt(j,m);
        p.setFromMatrixPosition(m);
        margin=Math.min(margin,Math.max(Math.abs(p.x),Math.abs(p.z))-27,
          Math.max(Math.abs(p.x)-14.8,p.z+33.3));
      }
    }
    fx.dispose();
    expect(margin).toBeGreaterThan(.6);
  });
  it("skips submerged scenery only during reflection and restores it on failure", () => {
    let pass;
    const {root, fx} = build("ultra", {
      createCheckoutReflection(geometry, draw) {
        pass = draw;
        return Object.assign(new T.Mesh(geometry), {dispose() {}});
      },
    });
    fx.applyQualityTier({reflector: true});
    const scene = new T.Scene();
    scene.add(root);
    const below = new T.Mesh(new T.BoxGeometry(3, 1, 1));
    below.position.y = -1;
    const crossing = below.clone();
    crossing.rotation.z = Math.PI / 2;
    const off = below.clone();
    off.visible = false;
    root.add(below, crossing, off);
    scene.updateMatrixWorld();
    expect(() => pass(scene, () => {
      expect(scene.matrixWorldAutoUpdate).toBe(false);
      expect(below.visible).toBe(false);
      expect(crossing.visible).toBe(true);
      throw new Error("mirror failure");
    })).toThrow("mirror failure");
    expect(below.visible).toBe(true);
    expect(off.visible).toBe(false);
    expect(scene.matrixWorldAutoUpdate).toBe(true);
    below.position.y = 1;
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    pass(scene, () => expect(below.visible).toBe(true));
    expect(scene.matrixWorldAutoUpdate).toBe(false);
    fx.dispose();
  });

  it("keeps the whole projected mirror and its blur inside the reflection target", () => {
    const target = new T.RenderTarget(640, 360);
    const render = vi.fn();
    const { root, fx } = build("ultra", {
      createCheckoutReflection: geometry => Object.assign(new T.Mesh(geometry), {
        onBeforeRender: render, getRenderTarget: () => target,
        dispose() { this.material.dispose(); target.dispose(); },
      }),
    });
    fx.applyQualityTier({ reflector: true });
    root.updateMatrixWorld(true);
    const mirror = root.getObjectByName("checkout-reflection");
    const camera = new T.PerspectiveCamera(56, 16/9, .1, 500);
    const point = new T.Vector3();
    for (const [x,y,z,roll] of [[0,3,9,0],[15,4,16,.2],[0,45,2,0],[28,2,30,-.3]]) {
      camera.position.set(x,y,z);
      camera.lookAt(0,0,0);
      camera.rotateZ(roll);
      camera.updateMatrixWorld();
      mirror.onBeforeRender(null, root, camera);
      const { scissor, height } = target;
      expect(scissor.y + scissor.height).toBe(height);
      if (z === 9) expect(scissor.y).toBeGreaterThan(0);
      const vertices = mirror.geometry.attributes.position;
      for (let i=0; i<vertices.count; i++) {
        point.fromBufferAttribute(vertices,i).applyMatrix4(mirror.matrixWorld);
        if (point.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) continue;
        point.project(camera);
        const firstRow = Math.max(0, (.5 - point.y * .5 - .005) * height - 1);
        expect(scissor.y).toBeLessThanOrEqual(firstRow);
      }
    }
    expect(render).toHaveBeenCalledTimes(4);
    fx.dispose();
  });

  it("shares a reflection between glass and ceramic and excludes the belts", () => {
    const { root, fx } = build();
    fx.applyQualityTier({reflector:true});
    fx.applyQualityTier({reflector:true});
    const mirrors = root.children.filter(o => o.name === "checkout-reflection");
    expect(mirrors).toHaveLength(1);
    const mirror = mirrors[0];
    root.updateMatrixWorld(true);
    const sample = (x,z) => new T.Raycaster(new T.Vector3(x,3,z),new T.Vector3(0,-1,0)).intersectObject(mirror);
    expect(sample(0,0).length).toBeGreaterThan(0);
    for (const x of [-16,16]) for (const z of [-16,16]) {
      expect(sample(x,z).length).toBeGreaterThan(0);
      expect(sample(x,0)).toHaveLength(0);
      expect(sample(0,z)).toHaveLength(0);
    }
    const dispose = vi.spyOn(mirror, "dispose");
    fx.applyQualityTier({reflector:false});
    expect(dispose).toHaveBeenCalledOnce();
    expect(mirror.parent).toBeNull();
    fx.dispose();
  });
  it.each([["low", 3, 4, 0], ["high", 6, 10, 64]])(
    "limits ambient effects on %s and stops them on reduced motion or exit", (tier, steam, scraps, dust) => {
      const { root, frame, motion, fx } = build(tier);
      const pools = ["steam", "drift", "dust"].map(name => root.getObjectByName("checkout-" + name));
      const mill = root.getObjectByName("checkout-mill");
      expect(root.getObjectByName("checkout-clock")).toBeDefined();
      frame(100);
      const angle = mill.rotation.z;
      frame(150);
      expect(mill.rotation.z).not.toBe(angle);
      // The fixture has a bakery but no train.
      expect(pools.map(mesh => mesh.count)).toEqual([steam, scraps, dust]);
      motion.matches = true;
      frame(200);
      const parked = mill.rotation.z;
      frame(250);
      expect(mill.rotation.z).toBe(parked);
      expect(pools.every(mesh => !mesh.visible && mesh.count === 0)).toBe(true);
      motion.matches = false;
      frame(300, false);
      expect(pools.every(mesh => !mesh.visible && mesh.count === 0)).toBe(true);
      fx.dispose();
    });
  it.each([["low", 8], ["medium", 16], ["high", 32], ["ultra", 32]])(
    "caps overlapping bursts on %s and does not retrigger an unchanged hit", (tier, pieces) => {
      const { frame, count, bags, fx } = build(tier);
      frame(100);
      expect(count()).toBe(pieces);
      expect(bags.count).toBe(2);
      frame(1550);
      expect(count()).toBe(0);
      fx.dispose();
    });
  it("follows the lane phase and skips absent, falling or respawning carts", () => {
    const { frame, lanes, carts, shadows, hits, count, fx } = build();
    carts[0] = null;
    carts[1].respawnAtMs = 200;
    carts[2].mesh.position.y = -2;
    hits.clear();
    hits.set(3, { impactSpeed: 2 });
    frame(100);
    expect(lanes.map(l => l.belt.material.map.offset.y)).toEqual([-.5, .5, -.5, .5]);
    for (const { belt } of lanes) {
      const { map, bumpMap, roughnessMap } = belt.material;
      expect(bumpMap).toBe(roughnessMap);
      expect(bumpMap.colorSpace).toBe(T.NoColorSpace);
      expect(bumpMap.offset.equals(map.offset)).toBe(true);
      expect(bumpMap.repeat.equals(map.repeat)).toBe(true);
    }
    expect(shadows.count).toBe(1);
    expect(count()).toBe(0);
    fx.dispose();
  });
  it("clears active paper when motion is reduced or the round stops", () => {
    const { frame, count, motion, hits, fx } = build();
    frame(100);
    expect(count()).toBe(32);
    motion.matches = true;
    frame(200);
    expect(count()).toBe(0);
    motion.matches = false;
    frame(300);
    expect(count()).toBe(0);
    frame(400, false);
    frame(500);
    expect(count()).toBe(0);
    fx.dispose();
  });
});
