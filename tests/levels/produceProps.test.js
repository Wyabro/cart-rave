import { describe, expect, it, vi } from "vitest";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadSoup, stockSoup } from "../../src/levels/produceProps.js";

vi.mock("../../src/loaders/sharedDracoLoader.js", () => ({ getSharedDracoLoader: () => ({}) }));

function soupFixture() {
  const scene = new T.Group();
  const mapA = new T.Texture({ close: vi.fn() });
  const mapB = new T.Texture({ close: vi.fn() });
  const matA = new T.MeshStandardMaterial({ map: mapA });
  const matB = new T.MeshStandardMaterial({ map: mapB });
  const geometry = new T.CylinderGeometry(0.1, 0.1, 0.25, 8);
  const mesh = new T.Mesh(geometry, [matA, matB]);
  scene.add(mesh);
  for (const item of [geometry, matA, matB, mapA, mapB]) vi.spyOn(item, "dispose");
  return { scene, geometry, matA, matB, mapA, mapB };
}

describe("produceProps soup loader (S17)", () => {
  it("returns null on failure and lets stockSoup skip without throwing", async () => {
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockRejectedValueOnce(new Error("soup 404"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const own = vi.fn();
    const shelf = new T.Group();
    try {
      await expect(stockSoup(shelf, own, new AbortController().signal)).resolves.toBeUndefined();
      expect(shelf.children).toHaveLength(0);
      expect(own).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      load.mockRestore();
      warn.mockRestore();
    }
  });

  it("handles array materials and closes decoded ImageBitmaps on own disposal and abort", async () => {
    const ok = soupFixture();
    const aborted = soupFixture();
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync")
      .mockResolvedValueOnce({ scene: ok.scene })
      .mockResolvedValueOnce({ scene: aborted.scene });
    const owned = [];
    try {
      const can = await loadSoup(item => owned.push(item), new AbortController().signal);
      expect(can).toBeInstanceOf(T.Group);
      expect(owned).toHaveLength(1);
      owned[0].dispose();
      owned[0].dispose();
      for (const item of [ok.geometry, ok.matA, ok.matB, ok.mapA, ok.mapB]) {
        expect(item.dispose).toHaveBeenCalledOnce();
      }
      expect(ok.mapA.image.close).toHaveBeenCalledOnce();
      expect(ok.mapB.image.close).toHaveBeenCalledOnce();

      const controller = new AbortController();
      const pending = loadSoup(item => owned.push(item), controller.signal);
      controller.abort();
      expect(await pending).toBeNull();
      expect(owned).toHaveLength(1);
      for (const item of [aborted.geometry, aborted.matA, aborted.matB, aborted.mapA, aborted.mapB]) {
        expect(item.dispose).toHaveBeenCalledOnce();
      }
      expect(aborted.mapA.image.close).toHaveBeenCalledOnce();
      expect(aborted.mapB.image.close).toHaveBeenCalledOnce();
    } finally {
      load.mockRestore();
    }
  });
});
