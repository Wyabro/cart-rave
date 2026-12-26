import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { compileColdScene, warmComposer } from "../../src/graphics/warmComposer.js";
import { patchSafeCompileAsync } from "../../src/scene.js";

afterEach(() => vi.unstubAllGlobals());

describe("cold High shaders", () => {
  it.each([false, true])("batches hidden anchors with the real scene lights and honors cancellation (%s)", async (cancel) => {
    const scene = new THREE.Scene();
    const light = new THREE.PointLight();
    const anchors = new THREE.Group();
    anchors.visible = false;
    scene.add(light, anchors);
    for (let i = 0; i < 9; i++) anchors.add(new THREE.Mesh());
    const seen = [];
    const flushed = [];
    let stale = false;
    const renderer = {
      info: { programs: [] },
      getContext: () => ({ flush: () => flushed.push(seen.length) }),
      compileAsync(batch, camera, target) {
        expect(target).toBe(scene);
        batch.traverseVisible((node) => expect(node.isLight).toBeFalsy());
        batch.traverse((node) => {
          seen.push(node);
          this.info.programs.push({});
        });
        return Promise.resolve(batch);
      },
    };
    vi.stubGlobal("requestAnimationFrame", (cb) => {
      stale = cancel;
      cb();
    });
    await compileColdScene(renderer, scene, new THREE.PerspectiveCamera(), () => stale);
    expect(flushed).toEqual(cancel ? [4] : [4, 8, 9]);
    expect(seen).toEqual(anchors.children.slice(0, cancel ? 4 : 9));
    expect(anchors.visible).toBe(false);
    expect(seen.every((mesh) => mesh.parent === anchors)).toBe(true);
  });

  it("stops if the driver failed before visiting the first object", async () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh());
    const compileAsync = vi.fn(async () => scene);
    const renderer = { info: { programs: [] }, getContext: () => ({}), compileAsync };
    await compileColdScene(renderer, scene, new THREE.PerspectiveCamera(), () => false);
    expect(compileAsync).toHaveBeenCalledOnce();
  });

  it("matches fullscreen shader keys, skips disabled passes and restores the target", async () => {
    const scratch = {};
    let target = scratch;
    const calls = [];
    const renderer = {
      getRenderTarget: () => target,
      setRenderTarget: (rt) => { target = rt; },
      compileAsync: async (mesh) => {
        expect(Object.keys(mesh.geometry.attributes).sort()).toEqual(["position", "uv"]);
        calls.push([target, mesh.material]);
      },
    };
    const composer = {
      writeBuffer: { samples: 0 },
      renderToScreen: true,
      passes: [
        { enabled: true, ao: { gtaoMaterial: "ao", pdMaterial: "denoise" }, material: "mix", needsSwap: true },
        { enabled: true, warmupMaterials: (blend) => [blend ? "blend" : "copy"] },
        { enabled: true, isOutputPass: true, material: "output" },
        { enabled: true, material: "arcade" },
        { enabled: false, material: "disabled" },
      ],
    };
    const ready = warmComposer(renderer, composer, new THREE.PerspectiveCamera());
    expect(target).toBe(scratch);
    await ready;
    expect(calls).toEqual([[scratch, ["ao", "denoise", "mix", "blend"]], [null, ["arcade"]]]);
  });

  it("polls shared programs once and skips a deleted Three handle without a GL round trip", async () => {
    const live = { program: {}, isReady: vi.fn(() => true) };
    const deleted = { program: undefined, isReady: vi.fn() };
    const isProgram = vi.fn();
    const renderer = {
      compile: () => new Set([{ currentProgram: live }, { currentProgram: live }, { currentProgram: deleted }]),
      getContext: () => ({ isProgram }),
      extensions: { get: () => ({}) },
      properties: { get: (material) => material },
      info: { programs: [live] },
    };
    patchSafeCompileAsync(renderer);
    await renderer.compileAsync(new THREE.Scene(), new THREE.PerspectiveCamera());
    expect(isProgram).not.toHaveBeenCalled();
    expect(live.isReady).toHaveBeenCalledOnce();
    expect(deleted.isReady).not.toHaveBeenCalled();
  });
});
