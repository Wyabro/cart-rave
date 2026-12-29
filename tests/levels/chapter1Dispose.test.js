// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const renderers = [];

vi.mock("three", async () => {
  const actual = await vi.importActual("three");
  class MockWebGLRenderer {
    constructor() {
      this.shadowMap = { enabled: false, type: null };
      this.dispose = vi.fn();
      this.forceContextLoss = vi.fn();
      this.resetState = vi.fn();
      this.setSize = vi.fn();
      this.render = vi.fn();
      this.getContext = vi.fn(() => ({}));
      this.compileAsync = vi.fn(async () => {});
      renderers.push(this);
    }
  }
  class MockPMREMGenerator {
    fromScene() {
      return { texture: new actual.Texture(), dispose: vi.fn() };
    }
    dispose() {}
  }
  return { ...actual, WebGLRenderer: MockWebGLRenderer, PMREMGenerator: MockPMREMGenerator };
});

vi.mock("three/addons/environments/RoomEnvironment.js", () => ({
  RoomEnvironment: class { dispose() {} },
}));
vi.mock("../../src/levels/cinematicLens.js", () => ({
  createLens: () => ({ draw: vi.fn(), dispose: vi.fn() }),
}));
vi.mock("../../src/levels/expressionCast.js", () => ({
  dress: vi.fn(async () => {}),
}));
vi.mock("../../src/levels/expressionRoom.js", () => ({
  furnish: () => vi.fn(),
}));
vi.mock("../../src/levels/produceBay.js", () => ({
  buildProduceBay: () => ({ ready: Promise.resolve(), pose: vi.fn() }),
}));
vi.mock("../../src/levels/breakRoom.js", async () => {
  const T = await vi.importActual("three");
  return {
    buildBreakRoom: () => {
      const scene = new T.Scene();
      const trophy = new T.Group();
      trophy.name = "GaryTrophy";
      const wall = new T.Group();
      const poster = new T.Group();
      poster.name = "Fridge door";
      wall.add(poster);
      const hardware = new T.Group();
      hardware.name = "Fridge hardware";
      scene.add(trophy, wall, hardware);
      return { scene, ready: Promise.resolve(), dispose: vi.fn() };
    },
  };
});
vi.mock("../../src/progression/breakRoomDrive.js", () => ({
  createBreakRoomDrive: () => ({ dispose: vi.fn() }),
}));
vi.mock("../../src/ui/cartPreviewGltf.js", () => ({
  prefetchPreviewCartGltf: vi.fn(() => Promise.resolve(null)),
  loadPreviewCartGltf: vi.fn(),
  preparePreviewCartGltf: vi.fn(),
  disposePreviewCartGltf: vi.fn(),
}));
vi.mock("../../src/effects/basketVisuals.js", () => ({
  syncPreviewBasketOnCart: vi.fn(),
  removeThemedBasketFromCart: vi.fn(),
}));
vi.mock("../../src/carts/cupCast.js", () => ({
  createCupActor: vi.fn(() => ({ group: { parent: null }, dispose: vi.fn() })),
  replacesCargo: vi.fn(() => false),
}));
vi.mock("../../src/carts/cartFace.js", () => ({
  bindStageFace: vi.fn(() => vi.fn()),
}));

import * as T from "three";
import { createExpression } from "../../src/levels/expression.js";
import { createPrinciple } from "../../src/levels/principle.js";
import { createLate } from "../../src/levels/late.js";
import { createSurfaces } from "../../src/levels/opening-surfaces.js";
import { cast } from "../../src/levels/opening-actor.js";
import {
  loadPreviewCartGltf,
  preparePreviewCartGltf,
  disposePreviewCartGltf,
} from "../../src/ui/cartPreviewGltf.js";

function stub2dCanvas() {
  const noop = () => {};
  const ctx = new Proxy({
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }, {
    get(target, prop) {
      return prop in target ? target[prop] : noop;
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
}

beforeEach(() => {
  renderers.length = 0;
  stub2dCanvas();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Chapter 1 WebGL context loss on dispose (M7)", () => {
  it.each([
    ["expression", createExpression],
    ["principle", createPrinciple],
    ["late", createLate],
  ])("%s calls forceContextLoss when pass >= 8 and preserves canvas when pass < 8", (_name, factory) => {
    const canvas = document.createElement("canvas");
    const live = factory(canvas, {}, 8);
    const liveRenderer = renderers.at(-1);
    live.dispose();
    expect(liveRenderer.dispose).toHaveBeenCalledOnce();
    expect(liveRenderer.forceContextLoss).toHaveBeenCalledOnce();

    const exporter = factory(canvas, {}, 1);
    const exporterRenderer = renderers.at(-1);
    exporter.dispose();
    expect(exporterRenderer.dispose).toHaveBeenCalledOnce();
    expect(exporterRenderer.forceContextLoss).not.toHaveBeenCalled();
  });
});

describe("One Minute Late loading", () => {
  it.each(["skip", "deadline"])("stops before the first hidden draw on %s during shader compilation", async reason => {
    const view = createLate(document.createElement("canvas"));
    const renderer = renderers.at(-1);
    const controller = new AbortController();
    const sample = vi.fn(() => 0);
    const shot = { get startSec() { return sample(); }, duration: 1 };
    await view.ready;
    let complete;
    renderer.compileAsync.mockReturnValue(new Promise(resolve => { complete = resolve; }));
    vi.useFakeTimers();
    try {
      const warm = view.warm([shot], controller.signal, performance.now() + 30);
      expect(renderer.compileAsync).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ environment: expect.any(T.Texture) }), expect.any(T.PerspectiveCamera)
      );
      expect(sample).not.toHaveBeenCalled();
      if (reason === "skip") {
        controller.abort();
        complete();
      } else {
        await vi.advanceTimersByTimeAsync(30);
      }
      await warm;
      complete();
      await Promise.resolve();
      expect(sample).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
      view.dispose();
    }
  });
});

describe("Opening asset cleanup on failure/abort (S20 & N11)", () => {
  it("disposes already-allocated surfaces and textures when a .webp load fails", async () => {
    const loadedTex = new T.Texture();
    const lateTex = new T.Texture();
    const loadedDispose = vi.spyOn(loadedTex, "dispose");
    const lateDispose = vi.spyOn(lateTex, "dispose");
    const canvasDispose = vi.spyOn(T.CanvasTexture.prototype, "dispose");
    const late = Promise.withResolvers();
    let call = 0;
    vi.spyOn(T.TextureLoader.prototype, "loadAsync").mockImplementation(() => {
      call += 1;
      if (call === 1) return Promise.resolve(loadedTex);
      if (call === 2) return Promise.reject(new Error("webp missing"));
      return late.promise;
    });

    await expect(createSurfaces("Player", true)).rejects.toThrow("webp missing");
    expect(loadedDispose).toHaveBeenCalledOnce();
    expect(canvasDispose).toHaveBeenCalled();

    late.resolve(lateTex);
    await Promise.resolve();
    await Promise.resolve();
    expect(lateDispose).toHaveBeenCalledOnce();
  });

  it("disposes the preview cart immediately and skips setup when aborted after load", async () => {
    const mesh = new T.Group();
    const pending = Promise.withResolvers();
    loadPreviewCartGltf.mockReturnValueOnce(pending.promise);
    preparePreviewCartGltf.mockClear();
    disposePreviewCartGltf.mockClear();

    const controller = new AbortController();
    const promise = cast({ sunglassesStyle: "classic", hex: 0xffffff, pattern: "solid" }, true, true, controller.signal);
    controller.abort();
    pending.resolve(mesh);

    const handle = await promise;
    expect(disposePreviewCartGltf).toHaveBeenCalledExactlyOnceWith(mesh);
    expect(preparePreviewCartGltf).not.toHaveBeenCalled();
    expect(() => handle.dispose()).not.toThrow();
  });
});
