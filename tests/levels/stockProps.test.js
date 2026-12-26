import { readFileSync, readdirSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadStockProp, loadStockBatches } from "../../src/levels/stockProps.js";

vi.mock("../../src/loaders/sharedDracoLoader.js", () => ({ getSharedDracoLoader: () => ({}) }));

function fixture() {
  const scene = new T.Group();
  const map = new T.Texture({ close: vi.fn() });
  const mat = new T.MeshStandardMaterial({ map, roughnessMap: map });
  const geometry = new T.BoxGeometry(2, 6, 8);
  for (const offset of [-1, 1]) {
    const part = new T.Mesh(geometry, mat);
    part.position.set(offset, 5, -4);
    scene.add(part);
  }
  scene.rotation.y = Math.PI / 2;
  scene.position.set(8, 12, 42);
  for (const item of [map, mat, geometry]) vi.spyOn(item, "dispose");
  return { scene, map, mat, geometry };
}

describe("SimReady stock", () => {
  it("normalizes the complete hierarchy and releases shared buffers and maps once", async () => {
    const { scene, map, mat, geometry } = fixture();
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValueOnce({ scene });
    const own = vi.fn();
    try {
      const model = await loadStockProp("carton", own);
      expect(load).toHaveBeenCalledWith(expect.stringContaining("models/simready/carton.glb"));
      const bounds = new T.Box3().setFromObject(model, true);
      expect(bounds.min.toArray()).toEqual([-.5, -.5, -.5]);
      expect(bounds.max.toArray()).toEqual([.5, .5, .5]);
      expect(model.children).toHaveLength(2);
      const release = own.mock.calls[0][0];
      release.dispose();
      release.dispose();
      for (const value of [geometry, mat, map]) expect(value.dispose).toHaveBeenCalledOnce();
      expect(map.image.close).toHaveBeenCalledOnce();
    } finally { load.mockRestore(); }
  });

  it("discards late results when the film closes, without registering anything", async () => {
    const { scene, map } = fixture();
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValue({ scene });
    const controller = new AbortController(), own = vi.fn();
    try {
      const pending = loadStockProp("cone", own, controller.signal);
      controller.abort();
      expect(await pending).toBeNull();
      expect(await loadStockProp("cone", own, controller.signal)).toBeNull();
      expect(load).toHaveBeenCalledOnce();
      expect(own).not.toHaveBeenCalled();
      expect(map.image.close).toHaveBeenCalledOnce();
    } finally { load.mockRestore(); }
  });

  it("retains the working model on a partial failure and bakes the original booth pivot once", async () => {
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync")
      .mockResolvedValueOnce(fixture()).mockRejectedValueOnce(new Error("missing pallet"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const resources = new Set();
    try {
      const stock = await loadStockBatches(item => resources.add(item));
      expect(stock.pallet).toBeNull();
      const parent = new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(5, 0, 0);
      stock.carton(0, 4, 3, 1, 2, 3, 0, null, parent);
      parent.identity();
      stock.carton(1, 2, 3, 1, 1, 1, 0, new T.Color("red"));
      const group = new T.Group();
      stock.addTo(group);
      expect(load).toHaveBeenCalledTimes(2);
      expect(group.children).toHaveLength(2);
      for (const part of group.children) {
        expect(part.count).toBe(2);
        const matrix = new T.Matrix4();
        part.getMatrixAt(0, matrix);
        const centre = new T.Vector3().setFromMatrixPosition(matrix);
        expect(centre.distanceTo(new T.Vector3(8, 4, 0))).toBeLessThan(1e-6);
        expect(new T.Vector3().setFromMatrixScale(matrix).toArray()).toEqual([1, 2, 3]);
        expect(resources.has(part)).toBe(true);
      }
    } finally {
      for (const item of resources) item.dispose();
      load.mockRestore();
      warn.mockRestore();
    }
  });

  it("loads only the requested types and shares repeated requests", async () => {
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValueOnce(fixture());
    const owned = [];
    try {
      const stock = await loadStockBatches(item => owned.push(item), ["vent", "vent"]);
      expect(load).toHaveBeenCalledOnce();
      expect(load).toHaveBeenCalledWith(expect.stringContaining("/vent.glb"));
      expect(stock.carton).toBeUndefined();
      const group = new T.Group();
      stock.vent(0, 1, 2, 1, 1, 1);
      stock.vent(3, 4, 5, 1, 1, 1);
      stock.addTo(group);
      expect(group.children.map(mesh => mesh.count)).toEqual([2, 2]);
    } finally {
      for (const item of owned) item.dispose();
      load.mockRestore();
    }
  });

  it("ships original notices, per-use credits and embedded attribution for each game model", () => {
    const folder = new URL("../../public/models/simready/", import.meta.url);
    const read = name => readFileSync(new URL(name, folder), "utf8");
    expect(read("LICENSE.txt")).toContain("Attribution 4.0 International");
    const credits = read("ATTRIBUTION.txt");
    const markdown = read("../../../docs/reference/CREDITS.md");
    const files = readdirSync(folder).filter(name => name.endsWith(".glb"));
    expect(files.sort()).toEqual([
      "berry", "bucket", "cabinet", "carton", "chair", "coffee", "cone", "cooler", "couch", "desk",
      "flightcase", "headphones", "monitor", "pallet", "panel", "plant", "printer", "rotor", "speaker",
      "tug", "vending", "vent",
    ].map(name => name + ".glb"));
    const uses = {
      berry: ["The Last Checkout"], carton: ["The Last Checkout"],
      cabinet: ["The Storerooms"], chair: ["The Storerooms"], couch: ["The Storerooms"], desk: ["The Storerooms"],
      flightcase: ["Cart Rave"], headphones: ["Cart Rave"], speaker: ["Cart Rave"],
      vent: ["Sundial Station"], panel: ["Sundial Station"], rotor: ["Night Shift", "Freight Elevator"],
      coffee: ["Break Room"], cooler: ["Break Room"], vending: ["Break Room", "One Minute Late"],
      monitor: ["Enhance", "The Binder", "Exit Footage"], plant: ["Stakeout"],
      tug: ["Stakeout", "Exit Footage"], printer: ["Exit Footage"],
    };
    for (const file of [...files, "../../../art/models/simready/forklift.glb"]) {
      const data = readFileSync(new URL(file, folder));
      const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
      const credit = gltf.scenes[0].extras.attribution;
      const source = credit.match(/https:\/\/huggingface\.co\/\S+/)[0];
      expect(credit).toContain("CC-BY-4.0");
      expect(credits).toContain(source);
      expect(markdown).toContain(source);
      for (const scene of uses[file.slice(0, -4)] ?? []) {
        const rows = credits.split("\n").filter(line => line.includes(source) && line.includes(" · " + scene + " · "));
        expect(rows, file + " in " + scene).toHaveLength(1);
        expect(rows[0]).toContain("converted USD to GLB");
      }
      expect(gltf.images.every(img => img.mimeType === "image/webp" && img.bufferView != null)).toBe(true);
      expect(gltf.extensionsRequired?.includes("KHR_draco_mesh_compression") ?? false).toBe(!file.includes("forklift"));
    }
  });
});
