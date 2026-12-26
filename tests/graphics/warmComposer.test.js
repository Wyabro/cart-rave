import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { compileColdScene } from "../../src/graphics/warmComposer.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("compileColdScene render target re-bind (S10)", () => {
  it("captures the active render target and re-binds it before every compileAsync batch after rAF yields", async () => {
    const scene = new THREE.Scene();
    for (let i = 0; i < 6; i += 1) scene.add(new THREE.Mesh());

    const scratchTarget = /** @type {any} */ ({ isWebGLRenderTarget: true, name: "scratch" });
    let activeTarget = scratchTarget;
    /** @type {any[]} */
    const targetsDuringCompile = [];

    const renderer = /** @type {any} */ ({
      info: { programs: [] },
      getRenderTarget: vi.fn(() => activeTarget),
      setRenderTarget: vi.fn((rt) => {
        activeTarget = rt;
      }),
      getContext: () => ({ flush() {} }),
      compileAsync(batch) {
        targetsDuringCompile.push(activeTarget);
        batch.traverse(() => {
          this.info.programs.push({});
        });
        return Promise.resolve(batch);
      },
    });

    vi.stubGlobal("requestAnimationFrame", (cb) => {
      // Simulate another pass or frame callback clearing the bound target between yields.
      activeTarget = null;
      cb();
    });

    await compileColdScene(renderer, scene, new THREE.PerspectiveCamera(), () => false);

    expect(renderer.getRenderTarget).toHaveBeenCalledOnce();
    expect(targetsDuringCompile).toEqual([scratchTarget, scratchTarget, scratchTarget]);
    expect(renderer.setRenderTarget).toHaveBeenCalledTimes(3);
    for (const [arg] of renderer.setRenderTarget.mock.calls) {
      expect(arg).toBe(scratchTarget);
    }
  });
});
