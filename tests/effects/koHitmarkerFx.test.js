import { describe, it, expect, beforeEach } from "vitest";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { setSessionQualityTier } from "../../src/utils/qualityMode.js";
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
    const sparks = scene.getObjectByName("heavyRamSparks");
    const group = scene.children.find(child => child.isGroup);
    updateKoHitmarkers(performance.now() + 80, 0.016, scene);
    expect(sparks.count).toBe(24);
    expect(group.children[3].count).toBe(0); // No second needle spray.
    expect(sparks.visible).toBe(true);
    // ringB is disabled on ram clash so it never reads as a KO confirm
    expect(group.children[1].visible).toBe(false);

    const now = performance.now();
    updateKoHitmarkers(now + 1000, 0.016, scene);
    expect(sparks.visible).toBe(false);
    expect(scene.children).toEqual([sparks]);
    clearKoHitmarkers();
    expect(scene.children.length).toBe(0);
  });

  it("skips light hits, halves the Low spray and cancels it when flashes turn off", () => {
    const previous = settingsStore.getState().impactFlashesEnabled;
    try {
      setSessionQualityTier("low");
      spawnRamClashFx(scene, 0, 1, 0, 0xffb020, 0.4);
      expect(scene.getObjectByName("heavyRamSparks")).toBeUndefined();
      spawnRamClashFx(scene, 0, 1, 0, 0xffb020, 1);
      updateKoHitmarkers(performance.now() + 60, 0.016, scene);
      const mesh = scene.getObjectByName("heavyRamSparks");
      expect(mesh.count).toBe(13);
      settingsStore.setState({ impactFlashesEnabled: false });
      updateKoHitmarkers(performance.now() + 90, 0.016, scene);
      expect(mesh.visible).toBe(false);
    } finally {
      setSessionQualityTier(null);
      settingsStore.setState({ impactFlashesEnabled: previous });
      clearKoHitmarkers();
    }
  });

  it("moves the warmed meshes into the first impact and reuses them on a rematch", () => {
    installKoHitmarkerProgramWarmup(scene);
    const anchor = scene.getObjectByName("koHitmarkerProgramWarmup");
    expect(anchor.visible).toBe(false);
    const [third, second, slot] = anchor.children;
    expect(slot.children).toHaveLength(4);
    spawnKoWorldHitmarker(scene, 0, 1, 0);
    expect(slot.parent).toBe(scene);
    expect(slot.children[3].count).toBeGreaterThan(1);
    clearKoHitmarkers();

    const next = new THREE.Scene();
    installKoHitmarkerProgramWarmup(next);
    installKoHitmarkerProgramWarmup(next);
    expect(anchor.parent).toBe(next);
    expect(anchor.children).toHaveLength(3);
    expect(anchor.children[2]).toBe(slot);
    spawnRamClashFx(next, 0, 1, 0);
    expect(slot.parent).toBe(next);
    expect(slot.children[1].visible).toBe(false);
    spawnKoWorldHitmarker(next, 0, 1, 0);
    expect(second.parent).toBe(next);
    spawnRamClashFx(next, 1, 1, 1);
    expect(third.parent).toBe(next);
    clearKoHitmarkers();
    expect(slot.parent).toBeNull();
  });

  it("caps active slots cleanly and warms all shader archetypes", () => {
    installKoHitmarkerProgramWarmup(scene);
    const baseCount = scene.children.length;
    for (let i = 0; i < 16; i += 1) {
      spawnRamClashFx(scene, i, 1, 0, 0x22e6ff, 0.7, false);
    }
    // Ten clash slots share one spark mesh even during a pileup.
    expect(scene.children.filter(c => c.name === "heavyRamSparks")).toHaveLength(1);
    expect(scene.children.length - baseCount).toBe(11);
    clearKoHitmarkers();
    expect(scene.children.length).toBe(baseCount);
  });

  it("guards against NaN intensity on KO and ram clash bursts", () => {
    spawnKoWorldHitmarker(scene, 0, 1, 0, 0xff2bd6, Number.NaN);
    spawnRamClashFx(scene, 1, 1, 0, 0x22e6ff, Number.NaN, true);
    for (const child of scene.children) {
      if (child.isGroup) {
        expect(Number.isFinite(child.children[0].material.uniforms.uIntensity.value)).toBe(true);
      }
    }
    clearKoHitmarkers();
  });
});
