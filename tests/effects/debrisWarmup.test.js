// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { initAmbientParticlesSystem, withDebrisWarmup } from "../../src/effects/ambientParticles.js";

describe("GFX-2 debris warm-up", () => {
  it("renders the three material variants in view without activating live particles", () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(41, 8, -20);
    camera.lookAt(0, 0, 0);
    initAmbientParticlesSystem(scene);
    const pool = [...scene.children];
    const render = vi.fn(() => {
      const root = scene.getObjectByName("debrisProgramWarmup");
      expect(root.position.clone().project(camera).length()).toBeLessThan(1);
      expect(root.children.every(child => !child.frustumCulled)).toBe(true);
      expect(root.children.map(({ material: m }) => [m.side, m.wireframe, m.blending, m.depthWrite])).toEqual([
        [THREE.DoubleSide, false, THREE.NormalBlending, true],
        [THREE.DoubleSide, true, THREE.NormalBlending, true],
        [THREE.DoubleSide, false, THREE.AdditiveBlending, false],
      ]);
      expect(pool.every(p => !p.visible && p.userData.life === 0)).toBe(true);
    });
    withDebrisWarmup(scene, camera, render);
    expect(render).toHaveBeenCalledTimes(1);
    expect(scene.children).toEqual(pool);
  });

  it("detaches after render errors, reuses anchors and releases them on pool replacement", () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    initAmbientParticlesSystem(scene);
    let root;
    expect(() => withDebrisWarmup(scene, camera, () => {
      root = scene.getObjectByName("debrisProgramWarmup");
      throw new Error("render interrupted");
    })).toThrow("render interrupted");
    expect(root.parent).toBeNull();
    const dispose = vi.spyOn(root.children[0].material, "dispose");
    withDebrisWarmup(scene, camera, () => expect(root.parent).toBe(scene));
    expect(dispose).not.toHaveBeenCalled();
    initAmbientParticlesSystem(new THREE.Scene());
    expect(dispose).toHaveBeenCalledTimes(1);
    withDebrisWarmup(scene, camera, () => expect(scene.children).toHaveLength(0));
  });
});
