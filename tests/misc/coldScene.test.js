import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { compileColdScene, warmComposer, warmRoom, prepareColdBindings } from "../../src/graphics/warmComposer.js";
import { patchSafeCompileAsync } from "../../src/scene.js";

afterEach(() => vi.unstubAllGlobals());

describe("cold High shaders", () => {
  it("links room and filter shaders once per material without touching the live view", async () => {
    const target = {};
    let current = target;
    const seen = [];
    const renderer = {
      isWebGLRenderer: true, extensions: { has: () => true },
      coordinateSystem: THREE.WebGLCoordinateSystem,
      xr: { enabled: true }, state: { buffers: { depth: { getReversed: () => false } } },
      getActiveCubeFace: () => 4, getActiveMipmapLevel: () => 2, getClearColor: c => c,
      getRenderTarget: () => current, setRenderTarget: vi.fn(rt => { current = rt; }),
      render: vi.fn(), getContext: () => ({ flush() {} }),
      async compileAsync(object) {
        expect(current).not.toBe(target);
        seen.push(object.material?.name ?? "room");
      },
    };
    const bake = vi.fn(() => {
      expect(current).toBe(target);
      expect(renderer.xr.enabled).toBe(true);
      return "ready";
    });
    const ready = warmRoom(renderer, bake);
    expect(current).toBe(target);
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(target, 4, 2);
    expect(bake).not.toHaveBeenCalled();
    expect(await ready).toBe("ready");
    expect(seen).toContain("room");
    expect(new Set(seen).size).toBe(3);
    expect(seen).toHaveLength(3);
    expect(renderer.render).not.toHaveBeenCalled();
    expect(bake).toHaveBeenCalledOnce();
  });

  it("skips disposed, unready and non-parallel programs when caching bindings", () => {
    const programs = [true, false, true].map(ready => ({ program: {}, isReady: vi.fn(() => ready), getUniforms: vi.fn() }));
    programs[2].program = undefined;
    const renderer = { extensions: { has: () => false }, info: { programs } };
    prepareColdBindings(renderer);
    expect(programs[0].isReady).not.toHaveBeenCalled();
    renderer.extensions.has = () => true;
    prepareColdBindings(renderer);
    expect(programs[0].getUniforms).toHaveBeenCalledOnce();
    expect(programs[1].getUniforms).not.toHaveBeenCalled();
    expect(programs[2].isReady).not.toHaveBeenCalled();
  });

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
    expect(flushed).toEqual(cancel ? [2] : [2, 4, 6, 8, 9]);
    expect(seen).toEqual(anchors.children.slice(0, cancel ? 2 : 9));
    expect(anchors.visible).toBe(false);
    expect(seen.every((mesh) => mesh.parent === anchors)).toBe(true);
  });

  it.each([false, true])("only gives clearcoat shaders priority on direct play (%s)", async (forPlay) => {
    const scene = new THREE.Scene();
    const arena = new THREE.Mesh();
    const coat = new THREE.MeshPhysicalMaterial({ clearcoat: 1 });
    const frame = new THREE.Mesh(undefined, coat);
    const anchors = new THREE.Group();
    anchors.name = "cartProgramWarmup";
    anchors.visible = false;
    const anchor = new THREE.Mesh(undefined, [arena.material, coat]);
    anchors.add(anchor);
    scene.add(arena, frame, anchors);
    const seen = [];
    const renderer = {
      info: { programs: [] },
      getContext: () => ({ flush() {} }),
      compileAsync: async batch => batch.traverse(obj => seen.push(obj)),
    };
    await compileColdScene(renderer, scene, new THREE.PerspectiveCamera(), () => false, forPlay);
    expect(seen).toEqual(forPlay ? [frame, anchor, arena] : [arena, frame, anchor]);
    expect(scene.children).toEqual([arena, frame, anchors]);
    expect(anchor.parent).toBe(anchors);
    expect(anchors.visible).toBe(false);
  });

  it.each(["mounted", "late", "missing", "cancelled"])("warms only the available stage kit (%s)", async mode => {
    const scene = new THREE.Scene();
    const stage = new THREE.Group();
    const fallback = new THREE.Group();
    fallback.name = "classicStageGearFallback";
    fallback.add(new THREE.Mesh());
    const gear = new THREE.Group();
    gear.name = "classicStageGear";
    gear.add(new THREE.Mesh());
    stage.add(mode === "mounted" ? gear : fallback);
    scene.add(new THREE.Mesh(), new THREE.Mesh(), stage);
    const linked = [];
    const kit = Promise.withResolvers();
    const scratch = {};
    let active = scratch;
    const renderer = {
      info: { programs: [] },
      getRenderTarget: () => active,
      setRenderTarget: target => { active = target; },
      getContext: () => ({ flush() {} }),
      compileAsync(object, camera, lights) {
        expect(lights).toBe(scene);
        expect(active).toBe(scratch);
        object.traverse(node => {
          if (!node.isMesh) return;
          linked.push(node);
          this.info.programs.push({});
        });
        return object === gear ? kit.promise : Promise.resolve();
      },
    };
    let stale = false;
    vi.stubGlobal("requestAnimationFrame", resume => {
      if (mode === "late" || mode === "cancelled") {
        stale = mode === "cancelled";
        // The stage can mount between batches after another draw cleared the target.
        active = null;
        fallback.removeFromParent();
        stage.add(gear);
        expect(active).toBeNull();
      }
      resume();
    });
    let done = false;
    const warm = compileColdScene(renderer, scene, new THREE.PerspectiveCamera(), () => stale)
      .then(() => { done = true; });
    if (mode === "late") {
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(done).toBe(false);
      kit.resolve();
    }
    await warm;
    if (mode === "missing") stage.add(gear);
    expect(linked.filter(mesh => mesh.parent === gear)).toHaveLength(
      mode === "late" || mode === "mounted" ? 1 : 0,
    );
    expect(linked.includes(fallback.children[0])).toBe(mode === "missing");
  });

  it("uploads visible canvas maps once within the available compile frames", async () => {
    const scene = new THREE.Scene();
    const maps = Array.from({ length: 6 }, () => new THREE.CanvasTexture({}));
    const add = (map, visible) => {
      const mesh = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ map }));
      mesh.visible = visible;
      scene.add(mesh);
    };
    add(maps[5], false);
    add(maps[0], true);
    maps.slice(0, 5).forEach(map => add(map, true));
    const uploaded = [];
    const renderer = {
      info: { programs: [] },
      compileAsync: async batch => batch.traverse(() => {}),
      initTexture: texture => uploaded.push(texture),
      getContext: () => ({ flush() {} }),
    };
    await compileColdScene(renderer, scene, new THREE.PerspectiveCamera(), () => false);
    expect(uploaded).toEqual(maps.slice(0, 4));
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
    const output = new OutputPass();
    const renderer = {
      toneMapping: THREE.AgXToneMapping, outputColorSpace: THREE.SRGBColorSpace,
      render: vi.fn(),
      getRenderTarget: () => target,
      setRenderTarget: (rt) => { target = rt; },
      compileAsync: async (mesh) => {
        expect(Object.keys(mesh.geometry.attributes).sort()).toEqual(["position", "uv"]);
        calls.push([target, mesh.material]);
      },
    };
    const composer = {
      readBuffer: { texture: new THREE.Texture() },
      writeBuffer: { samples: 0 },
      renderToScreen: true,
      passes: [
        { enabled: true, ao: { gtaoMaterial: "ao", pdMaterial: "denoise" }, material: "mix", needsSwap: true },
        { enabled: true, warmupMaterials: (blend) => [blend ? "blend" : "copy"] },
        output,
        { enabled: true, material: "arcade" },
        { enabled: false, material: "disabled" },
      ],
    };
    const ready = warmComposer(renderer, composer, new THREE.PerspectiveCamera());
    expect(target).toBe(scratch);
    await ready;
    expect(calls).toEqual([[scratch, ["ao", "denoise", "mix", "blend", output.material]], [null, ["arcade"]]]);
    expect(output.material.defines).toEqual({ SRGB_TRANSFER: "", AGX_TONE_MAPPING: "" });
    expect(renderer.render).not.toHaveBeenCalled();
    output.dispose();
    composer.readBuffer.texture.dispose();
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
