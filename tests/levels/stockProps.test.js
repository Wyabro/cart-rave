import { readFileSync, readdirSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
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

  it("forwards an AbortSignal from loadStockBatches to each prop load", async () => {
    const { scene, map } = fixture();
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValueOnce({ scene });
    const controller = new AbortController();
    const own = vi.fn();
    try {
      const pending = loadStockBatches(own, ["carton"], controller.signal);
      controller.abort();
      const stock = await pending;
      expect(stock.carton).toBeNull();
      expect(own).not.toHaveBeenCalled();
      expect(map.image.close).toHaveBeenCalledOnce();
      const skipped = await loadStockBatches(own, ["pallet"], controller.signal);
      expect(skipped.pallet).toBeNull();
      expect(load).toHaveBeenCalledOnce();
    } finally {
      load.mockRestore();
    }
  });

  it("ships a usable tangent frame on every normal-mapped stock primitive", async () => {
    // The structural validator cannot inspect attribute values inside Draco.
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
      "draco3d.decoder": await draco.createDecoderModule(),
    });
    const folder = new URL("../../public/models/simready/", import.meta.url);
    const t = new T.Vector3(), n = new T.Vector3();
    let checked = 0;
    for (const file of readdirSync(folder).filter(name => name.endsWith(".glb"))) {
      const doc = await io.readBinary(readFileSync(new URL(file, folder)));
      for (const mesh of doc.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) {
        if (!part.getMaterial()?.getNormalTexture()) continue;
        const tangent = part.getAttribute("TANGENT");
        expect(tangent?.getType(), file).toBe("VEC4");
        expect(tangent.getCount(), file).toBe(part.getAttribute("POSITION").getCount());
        const values = tangent.getArray(), normals = part.getAttribute("NORMAL").getArray();
        for (let i = 0; i < tangent.getCount(); i++) {
          t.fromArray(values, 4 * i);
          n.fromArray(normals, 3 * i);
          if (!(Math.abs(t.length() - 1) < 0.001 && Math.abs(t.dot(n)) < 0.001 && Math.abs(values[i * 4 + 3]) === 1)) {
            throw Error(`Invalid tangent in ${file} at vertex ${i}`);
          }
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("ships original notices, per-use credits and embedded attribution for each game model", () => {
    const folder = new URL("../../public/models/simready/", import.meta.url);
    const read = name => readFileSync(new URL(name, folder), "utf8");
    expect(read("LICENSE.txt")).toContain("Attribution 4.0 International");
    const credits = read("ATTRIBUTION.txt");
    const markdown = read("../../../docs/reference/CREDITS.md");
    const files = readdirSync(folder).filter(name => name.endsWith(".glb"));
    const receiving = [
      "The Third Principle", "Employee of the Month", "Staff Refreshments", "Where’s Dennis?",
      "Gary retry", "Refrigeration", "Dismissal (inspection)", "Dismissal (checklist)",
      "Dismissal (shutter)", "Dismissal (closing)", "That Was Organic",
    ];
    const uses = {
      alarm: ["Freight Elevator"], bend: ["The Last Checkout"], berry: ["The Last Checkout"],
      bin: ["Break Room"], binder: ["The Binder"], bucket: ["Freight Elevator"],
      cabinet: ["The Storerooms"], carton: ["The Storerooms", ...receiving, "Do Not Move", "The Last Checkout"],
      chair: ["The Storerooms"], coffee: ["Break Room"], cooler: ["Break Room"], couch: ["The Storerooms"],
      cone: ["Zero Tolerance", "Enhance", "The Binder", "Do Not Move", "Stakeout", "Lockdown",
        "Active Investigation", "Active Investigation (retry)", "Code Brown", "Escorted Out",
        "Asked to Leave", "Exit Footage", "Chapter 2 travel"],
      conveyor: ["The Last Checkout"], crate: [...receiving, "The Storerooms", "The Last Checkout"],
      cup: ["Staff Refreshments", "Break Room", "Break Room Free Drive"], desk: ["The Storerooms"],
      duct: ["Night Shift"], elbow: ["Night Shift"], flightcase: ["Cart Rave"],
      handtruck: ["The Last Checkout"], headphones: ["Cart Rave"], hose: ["Freight Elevator"],
      jack: ["The Storerooms"], lifttruck: receiving, monitor: ["Enhance", "The Binder", "Exit Footage"],
      pallet: ["The Storerooms"], panel: ["Sundial Station", "Night Shift"], plant: ["Stakeout"],
      printer: ["Exit Footage"], rack: receiving, riser: ["Night Shift"], rotor: ["Night Shift", "Freight Elevator"],
      scanner: ["The Storerooms", "The Last Checkout"], speaker: ["Cart Rave"], table: receiving,
      terminal: ["The Storerooms", "The Last Checkout"], toolcart: ["Break Room"], trolley: ["Freight Elevator"],
      tug: ["Stakeout", "Exit Footage", "That Was Organic", "Travel (The Storerooms)", "Travel (Cart Rave)",
        "Break Room (cart return)", "Break Room (lunch break)", "One Minute Late"], vending: ["Break Room", "One Minute Late"],
      vent: ["Sundial Station", "Night Shift"], wetfloor: ["Freight Elevator", "Break Room"],
    };
    expect(files.sort()).toEqual(Object.keys(uses).sort().map(name => name + ".glb"));
    const expected = [];
    for (const file of [...files, "../../../art/models/simready/forklift.glb"]) {
      const data = readFileSync(new URL(file, folder));
      const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
      const credit = gltf.scenes[0].extras.attribution;
      const source = credit.match(/https:\/\/huggingface\.co\/\S+/)[0];
      expect(credit).toContain("CC-BY-4.0");
      expect(credits).toContain(source);
      expect(markdown).toContain(source);
      const scenes = file.includes("forklift")
        ? ["Another Day at Work (standard tape)", "Another Day at Work (no-flashes tape)", "Another Day at Work (reduced-motion still)"]
        : uses[file.slice(0, -4)];
      for (const scene of scenes) expected.push([source, scene].join(" · "));
      expect(gltf.images.every(img => img.mimeType === "image/webp" && img.bufferView != null)).toBe(true);
      expect(gltf.extensionsRequired?.includes("KHR_draco_mesh_compression") ?? false).toBe(!file.includes("forklift"));
    }
    // One source can have two distinct adaptations in the same scene (roof fan and rotor).
    // Compare the whole list, including repeats, so one line cannot cover both uses.
    const actual = credits.split("\n").filter(line => line.includes(" by NVIDIA · ")).map(line => {
      const [, source, , scene, changes] = line.split(" · ");
      expect(changes).toBeTruthy();
      return [source, scene].join(" · ");
    });
    expect(actual.sort()).toEqual(expected.sort());
  });
});
