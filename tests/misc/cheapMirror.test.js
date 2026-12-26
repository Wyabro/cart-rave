import { describe, expect, it, beforeEach, vi } from "vitest";
import * as THREE from "three";
import {
  registerMirrorExclude,
  unregisterMirrorExclude,
  clearMirrorExcludes,
  getMirrorExcludeCount,
  installCheapMirrorPass,
} from "../../src/utils/cheapMirror.js";

describe("cheapMirror (cart-first, no skip)", () => {
  beforeEach(() => {
    clearMirrorExcludes();
  });

  it("registers unique exclude roots", () => {
    const a = new THREE.Group();
    const b = new THREE.Group();
    registerMirrorExclude(a);
    registerMirrorExclude(a);
    registerMirrorExclude(b);
    registerMirrorExclude(null);
    expect(getMirrorExcludeCount()).toBe(2);
    clearMirrorExcludes();
    expect(getMirrorExcludeCount()).toBe(0);
  });

  it("always runs the base reflection pass (no budget skip)", () => {
    const reflector = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    const base = vi.fn();
    reflector.onBeforeRender = base;
    installCheapMirrorPass(reflector);
    reflector.onBeforeRender({}, {}, {});
    expect(base).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("reuses the outer world transforms and restores auto update (%s)", (auto) => {
    const scene = new THREE.Scene();
    scene.matrixWorldAutoUpdate = auto;
    const reflector = new THREE.Mesh();
    const excluded = new THREE.Group();
    registerMirrorExclude(excluded);
    const cartReflections = { begin: vi.fn(), end: vi.fn() };
    reflector.onBeforeRender = () => {
      expect(scene.matrixWorldAutoUpdate).toBe(false);
      expect(excluded.visible).toBe(false);
      throw new Error("mirror failure");
    };
    installCheapMirrorPass(reflector, cartReflections);
    expect(() => reflector.onBeforeRender({}, scene, {})).toThrow("mirror failure");
    expect(scene.matrixWorldAutoUpdate).toBe(auto);
    expect(excluded.visible).toBe(true);
    expect(cartReflections.end).toHaveBeenCalledOnce();
    reflector.geometry.dispose();
    reflector.material.dispose();
  });

  it("hides exclude roots during the pass and restores them", () => {
    const crowd = new THREE.Group();
    crowd.visible = true;
    registerMirrorExclude(crowd);

    const reflector = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    let sawHidden = false;
    reflector.onBeforeRender = () => {
      sawHidden = crowd.visible === false;
    };
    installCheapMirrorPass(reflector);
    reflector.onBeforeRender({}, {}, {});

    expect(sawHidden).toBe(true);
    expect(crowd.visible).toBe(true);
  });

  it("unregisters individual exclude roots safely", () => {
    const a = new THREE.Group();
    const b = new THREE.Group();
    const c = new THREE.Group();
    registerMirrorExclude(a);
    registerMirrorExclude(b);
    unregisterMirrorExclude(null);
    unregisterMirrorExclude(c);
    expect(getMirrorExcludeCount()).toBe(2);
    unregisterMirrorExclude(a);
    expect(getMirrorExcludeCount()).toBe(1);
    unregisterMirrorExclude(a);
    expect(getMirrorExcludeCount()).toBe(1);
    unregisterMirrorExclude(b);
    expect(getMirrorExcludeCount()).toBe(0);
  });

  it("keeps the same light count without illuminating reflected geometry, even on failure", () => {
    const scene = new THREE.Scene();
    const spot = new THREE.SpotLight(0xff8800, 3);
    const billboard = new THREE.Group();
    const panel = new THREE.Mesh();
    const lamp = new THREE.PointLight(0x33aadd, 2.36);
    const off = new THREE.PointLight();
    off.visible = false;
    billboard.add(panel, lamp, off);
    scene.add(billboard, spot);
    registerMirrorExclude(spot);
    registerMirrorExclude(billboard);
    registerMirrorExclude(lamp);
    const reflector = new THREE.Mesh();
    reflector.onBeforeRender = () => {
      const lights = [];
      scene.traverseVisible((node) => { if (node.isLight) lights.push(node.intensity); });
      expect(lights).toEqual([0, 0]);
      expect(panel.visible).toBe(false);
      throw new Error("mirror failure");
    };
    installCheapMirrorPass(reflector);
    for (const brightness of [3, 6, 0]) {
      spot.intensity = brightness;
      expect(() => reflector.onBeforeRender({}, scene, {})).toThrow("mirror failure");
      expect([spot.intensity, lamp.intensity, off.intensity]).toEqual([brightness, 2.36, 1]);
      expect([panel.visible, off.visible]).toEqual([true, false]);
    }
  });

  it("keeps live shaft and label exclusions when the crowd loads after the arena", () => {
    const scene = new THREE.Scene();
    const record = new THREE.Group();
    const label = new THREE.Group();
    record.add(label);
    scene.add(record);
    const prior = new THREE.Group();
    registerMirrorExclude(prior);
    registerMirrorExclude(label);
    clearMirrorExcludes(scene);
    expect(getMirrorExcludeCount()).toBe(1);
    unregisterMirrorExclude(label);
    expect(getMirrorExcludeCount()).toBe(0);
  });
});
