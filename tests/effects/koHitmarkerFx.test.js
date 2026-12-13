import { describe, it, expect, beforeEach } from "vitest";
import * as THREE from "three";
import {
  spawnKoWorldHitmarker,
  spawnRamClashFx,
  updateKoHitmarkers,
  clearKoHitmarkers,
  installKoHitmarkerProgramWarmup,
} from "../../src/effects/koHitmarkerFx.js";

describe("koHitmarkerFx — AAA pooled KO & ram clash VFX", () => {
  /** @type {THREE.Scene} */
  let scene;

  beforeEach(() => {
    clearKoHitmarkers();
    scene = new THREE.Scene();
  });

  it("spawns and steps a KO hitmarker using instanced spark needles and releases back to pool", () => {
    spawnKoWorldHitmarker(scene, 1, 2, 3, 0xff2bd6, 1.0);
    expect(scene.children.length).toBe(1);
    const group = scene.children[0];
    expect(group.children.length).toBe(4); // ringA, ringB, core, instanced sparks

    const now = performance.now();
    updateKoHitmarkers(now + 100, 0.016);
    expect(scene.children.length).toBe(1);

    // Advance past full duration to verify clean release back to pool
    updateKoHitmarkers(now + 2000, 0.016);
    expect(scene.children.length).toBe(0);
  });

  it("spawns a snappy kinetic ram clash burst distinct from KO (single ring)", () => {
    spawnRamClashFx(scene, 0, 1, 0, 0xffb020, 0.9, true);
    expect(scene.children.length).toBe(1);
    const group = scene.children[0];
    // ringB is disabled on ram clash so it never reads as a KO confirm
    expect(group.children[1].visible).toBe(false);

    const now = performance.now();
    updateKoHitmarkers(now + 1000, 0.016);
    expect(scene.children.length).toBe(0);
  });

  it("caps active slots cleanly and warms all shader archetypes", () => {
    installKoHitmarkerProgramWarmup(scene);
    const baseCount = scene.children.length;
    for (let i = 0; i < 16; i += 1) {
      spawnRamClashFx(scene, i, 1, 0, 0x22e6ff, 0.7, false);
    }
    // Pool cap is 10 active slots
    expect(scene.children.length - baseCount).toBe(10);
    clearKoHitmarkers();
    expect(scene.children.length).toBe(baseCount);
  });
});
