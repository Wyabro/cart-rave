// classicBooths.test.js — RAVE-GFX-BOOTH-1 unit checks for Cart Rave spawn booths,
// diagonal lattice truss, par-can beacons, DJ console/turntable/speaker hardware,
// and instanced textured pit shaft ribs/ring-beams/pipes/markers.

import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, it, expect, vi } from "vitest";
import { buildPlatterBack } from "../../src/levels/ravePlatter.js";
import { buildBoothPanels } from "../../src/levels/raveBooths.js";
import { buildServiceBays } from "../../src/levels/raveBays.js";
import { CLASSIC_RECORD_RING_SEGMENTS, getClassicRecordColliderSpec } from "../../src/levels/arena.js";
import { CONFIG } from "../../src/config.js";

const arenaSrc = readFileSync(new URL("../../src/levels/arena.js", import.meta.url), "utf8");

/** Extract source slice between two unique anchors. */
function sliceBetween(startAnchor, endAnchor) {
  const a = arenaSrc.indexOf(startAnchor);
  const b = arenaSrc.indexOf(endAnchor, a);
  expect(a, `missing anchor: ${startAnchor}`).toBeGreaterThan(-1);
  expect(b, `missing anchor: ${endAnchor}`).toBeGreaterThan(a);
  return arenaSrc.slice(a, b);
}

describe("Cart Rave spawn booths & pit shaft hardware (RAVE-GFX-BOOTH-1)", () => {
  it("occludes the underside without covering the spindle or adding launch obstructions", () => {
    const noop = () => {};
    const ctx = {
      fill: noop, stroke: noop, fillRect: noop, fillText: noop, arc: noop, beginPath: noop,
      save: noop, restore: noop, drawImage: noop, translate: noop, scale: noop,
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop }),
    };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
    try {
      const { radius, innerRadius } = CONFIG.record;
      const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
      for (const low of [true, false]) {
        const back = buildPlatterBack(radius, innerRadius, 7, document.createElement("canvas"), low);
        for (const r of [0, innerRadius - 0.05, innerRadius + 0.2, 6, 14, radius - 0.1]) {
          ray.ray.origin.set(r, -10, 0);
          expect(ray.intersectObject(back).length > 0).toBe(r > innerRadius);
        }
        expect(back.material.depthWrite && !back.material.transparent).toBe(true);
        const { cabinets, map } = buildServiceBays(-3, 69.6, 44.304, low);
        expect(cabinets.material.map).toBe(map);
        const pos = cabinets.geometry.attributes.position;
        // All corners stay inside the existing service band, outside the collider.
        for (let i = 0; i < pos.count; i++) {
          expect(Math.hypot(pos.getX(i), pos.getZ(i))).toBeGreaterThan(43.3);
        }
        for (const mesh of [cabinets, back]) {
          mesh.material.map.dispose();
          mesh.material.dispose();
          mesh.geometry.dispose();
        }
      }
      const panels = buildBoothPanels(CONFIG.booth, 30.4, [0xff2bd6, 0x2bff6e, 0x2bd6ff, 0xff6b2b]);
      panels.geometry.computeBoundingBox();
      expect(panels.geometry.boundingBox.max.y).toBeLessThan(CONFIG.booth.platformY + CONFIG.booth.platformThickness / 2);
      panels.material.map.dispose();
      panels.material.dispose();
      panels.geometry.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses deterministic seeded PRNG in all booth builders (zero Math.random)", () => {
    const boothTextureSlice = sliceBetween(
      "function buildBoothMetalTextures()",
      "function buildDeckRecordTexture()",
    );
    const buildBoothsSlice = sliceBetween(
      "function buildBooths(",
      "export const CLASSIC_RECORD_RING_SEGMENTS",
    );

    expect(arenaSrc).toContain("function makeArenaRng(");
    expect(boothTextureSlice).not.toContain("Math.random()");
    expect(buildBoothsSlice).not.toContain("Math.random()");
    expect(boothTextureSlice).toContain("makeArenaRng(");
    expect(buildBoothsSlice).toContain("makeArenaRng(");
  });

  it("authors full PBR maps (map, normalMap, roughnessMap, emissiveMap) for booth steel & mixer", () => {
    const boothTexSlice = sliceBetween(
      "function buildBoothMetalTextures()",
      "function buildDeckRecordTexture()",
    );
    expect(boothTexSlice).toContain("return { map, normalMap, roughnessMap, emissiveMap };");
    expect(boothTexSlice).toContain("function buildSpeakerTolexTextures()");
    expect(boothTexSlice).toContain("function buildMixerConsoleTextures()");
    expect(boothTexSlice).toContain("function buildBoothScrimTexture()");
    expect(boothTexSlice).toContain("function buildPitDepthMarkerTexture()");
    // * Pit shaft panels are graphic-only club neon EQ plates (no text / "PIT 01" stencil).
    const pitPanelFn = sliceBetween("function buildPitDepthMarkerTexture()", "function buildDeckRecordTexture()");
    expect(pitPanelFn).not.toContain("fillText");
    expect(pitPanelFn).not.toContain("PIT 01");
    // * Speaker grille must set anisotropy = 4 (was missing in pre-card code).
    const grilleFn = sliceBetween("function buildBoothGrilleTexture(", "function buildSpeakerTolexTextures()");
    expect(grilleFn).toContain("tex.anisotropy = 4");
    expect(grilleFn).toContain("detailed ? 128 : 256");
    expect(grilleFn).toContain("tex.repeat.set(detailed ? 4 : 3, detailed ? 8 : 5)");
    expect(arenaSrc).toContain("new THREE.Mesh(mixerPanelGeo, mixerPanelMat)");

    const booths = sliceBetween("function buildBooths(", "export const CLASSIC_RECORD_RING_SEGMENTS");
    expect(booths).toContain("emissiveMap: boothMetal.emissiveMap");
    expect(booths).toContain("emissiveMap: mixerTex.emissiveMap");
    expect(booths).toContain("function boothEmissiveIntensity(hex, baseIntensity, refLuma = 0.42)");
  });

  it("adds diagonal lattice truss webbing, sculpted par-can beacons, tonearms, and recessed drivers", () => {
    const helpers = sliceBetween("function buildTrussParCanGeometry()", "function buildBooths(");
    expect(helpers).toContain("function buildTrussParCanGeometry()");
    expect(helpers).toContain("function buildSpeakerDriverGeometry(");
    expect(helpers).toContain("function buildTonearmGeometry()");

    const booths = sliceBetween("function buildBooths(", "export const CLASSIC_RECORD_RING_SEGMENTS");
    expect(booths).toContain("function setTrussDiagonalInstance(");
    expect(booths).toContain('trussLegMesh.name = "classicBoothTrussLegs"');
    expect(booths).toContain('trussBraceMesh.name = "classicBoothTrussBraces"');
    expect(booths).toContain("const totalBraces = totalTrusses * (TRUSS_BRACE_LEVELS * 4 + TRUSS_BAYS * 4);");
    expect(booths).toContain("boothNeonMeshes.push(lens);");
    // * Raw rotated diamond PlaneGeometry is retired in favor of framed acoustic scrims.
    expect(booths).not.toContain("diamondGeo");
  });

  it("instances pit ribs, pipes/collars, depth plates, and merges ring beams (42 draws -> 4)", () => {
    const pit = sliceBetween("const ribMat = pitMaterial", "const pitUplight = new THREE.PointLight");
    expect(pit).toContain("normalMap: pitSurfaceTex.normalMap");
    expect(pit).toContain("roughnessMap: pitSurfaceTex.roughnessMap");
    expect(pit).toContain('pitRibMesh.name = "classicPitRibs"');
    expect(pit).toContain('pitRingBeamMesh.name = "classicPitRingBeams"');
    expect(pit).toContain('pitPipeMesh.name = "classicPitServicePipes"');
    expect(pit).toContain('pitMarkerMesh.name = "classicPitDepthMarkers"');
    // * Old bare tick dashes and per-loop stubGeo allocation must be gone.
    expect(pit).not.toContain("const stubGeo = new THREE.CylinderGeometry");
    expect(pit).not.toContain("const tickGeo = new THREE.BoxGeometry(0.8, 0.12, 0.08)");
    // * Identity pit glow ladder & haze discs stay intact.
    expect(pit).toContain("const glowRingDefs = [");
    expect(pit).toContain("const hazeDefs = [");
  });

  it("keeps floor collider spec and booth cuboid colliders completely invariant", () => {
    const spec = getClassicRecordColliderSpec(CONFIG.record);
    expect(spec.segments).toBe(CLASSIC_RECORD_RING_SEGMENTS);
    expect(spec.centerY + spec.halfHeight).toBeCloseTo(0, 9);

    const booths = sliceBetween("function buildBooths(", "export const CLASSIC_RECORD_RING_SEGMENTS");
    expect(booths).toContain(
      "RAPIER.ColliderDesc.cuboid(B.platformWidth / 2, B.platformThickness / 2, B.platformDepth / 2)",
    );
    expect(booths).toContain(".setFriction(B.friction)");
    expect(booths).toContain(".setRestitution(B.restitution)");
    // * Under-chassis belly sits strictly below platform top (never intrudes on driveable deck).
    expect(booths).toContain("belly.position.set(0, topY - B.platformThickness * 0.5 - 0.18, 0)");
    // * Verify finite math sanity on a sample Three Vector3 transform used by diagonal truss placement.
    const dir = new THREE.Vector3(0.45, 2.0, 0).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    expect(Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z) && Number.isFinite(q.w)).toBe(true);
  });
});
