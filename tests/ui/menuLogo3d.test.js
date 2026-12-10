import { describe, it, expect } from "vitest";
import { PerspectiveCamera, Scene } from "three";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { ROAD_RAGE_LOGO_FONT } from "../../src/ui/menuLogoGlyphs.js";
import { MenuLogo3D, isMenuLogo3dEligible } from "../../src/ui/menuLogo3d.js";

describe("MENU-LOGO-3D-1: Road Rage 3D glyph data & gating", () => {
  it("contains all required glyphs and builds valid Three.js TextGeometry for CART and CLASH", () => {
    for (const ch of ["C", "A", "R", "T", "L", "S", "H"]) {
      expect(ROAD_RAGE_LOGO_FONT.glyphs[ch]).toBeDefined();
      expect(ROAD_RAGE_LOGO_FONT.glyphs[ch].ha).toBeGreaterThan(0);
      expect(ROAD_RAGE_LOGO_FONT.glyphs[ch].o.length).toBeGreaterThan(10);
    }

    const font = new Font(ROAD_RAGE_LOGO_FONT);
    for (const word of ["CART", "CLASH"]) {
      const geom = new TextGeometry(word, {
        font,
        size: 1.28,
        depth: 0.34,
        curveSegments: 2,
        bevelEnabled: true,
        bevelThickness: 0.045,
        bevelSize: 0.022,
        bevelSegments: 2,
      });
      geom.computeBoundingBox();
      const pos = geom.getAttribute("position");
      expect(pos.count).toBeGreaterThan(100);
      expect(geom.boundingBox).not.toBeNull();
      expect(Number.isFinite(geom.boundingBox.max.x)).toBe(true);
      expect(geom.boundingBox.max.x - geom.boundingBox.min.x).toBeGreaterThan(1);
      geom.dispose();
    }
  });

  it("gates 3D logo off on low graphics tier and reduced motion, and on for medium/high", () => {
    const base = {
      qualityTier: "high",
      reducedMotion: false,
      menuVisible: true,
      suspended: false,
      containerWidth: 420,
      containerHeight: 220,
    };
    expect(isMenuLogo3dEligible(base)).toBe(true);
    expect(isMenuLogo3dEligible({ ...base, qualityTier: "medium" })).toBe(true);
    expect(isMenuLogo3dEligible({ ...base, qualityTier: "low" })).toBe(false);
    expect(isMenuLogo3dEligible({ ...base, reducedMotion: true })).toBe(false);
    expect(isMenuLogo3dEligible({ ...base, menuVisible: false })).toBe(false);
    expect(isMenuLogo3dEligible({ ...base, suspended: true })).toBe(false);
    expect(isMenuLogo3dEligible({ ...base, containerWidth: 80 })).toBe(false);
    expect(isMenuLogo3dEligible({ ...base, containerHeight: 30 })).toBe(false);
  });

  it("fades click sparks before their rotating shards hit the canvas edges", () => {
    const logo = new MenuLogo3D();
    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 1, 0.1, 40);
    logo.scene = scene;
    logo.camera = camera;
    logo.renderer = { render() {}, domElement: { remove() {} }, dispose() {} };
    logo._buildLogoMeshes(scene);
    logo._buildSparkPool(scene);
    try {
      for (const [width, height] of [[420, 220], [240, 320]]) {
        logo._fitCamera(width, height);
        logo.triggerBonk();
        const { mesh } = logo.sparks[0];
        mesh.scale.setScalar(1);
        mesh.position.set(0, 0, 0);
        logo._renderFrame(0);
        expect(mesh.material.opacity).toBe(1);

        for (const [axis, projectionIndex] of [["x", 0], ["y", 5]]) {
          const viewHalfSize = camera.position.z / camera.projectionMatrix.elements[projectionIndex];
          mesh.position.set(0, 0, 0);
          mesh.position[axis] = viewHalfSize * 0.8;
          logo._renderFrame(0);
          expect(mesh.material.opacity).toBeGreaterThan(0);
          expect(mesh.material.opacity).toBeLessThan(1);

          mesh.position[axis] = viewHalfSize * 0.98;
          logo._renderFrame(0);
          expect(mesh.material.opacity).toBe(0);
          expect(mesh.visible).toBe(false);
        }
      }
    } finally {
      logo.dispose();
    }
  });

  it("handles lifecycle methods and double-dispose cleanly", () => {
    const logo = new MenuLogo3D();
    logo.setBeat(0.8);
    logo.setBeat(Number.NaN);
    logo.setPointerParallax(0.5, -0.5);
    logo.resetPointerParallax();
    logo.triggerSlam();
    logo.triggerBonk();
    logo.pause();
    logo.resume();
    logo.dispose();
    expect(() => logo.dispose()).not.toThrow();
  });
});
