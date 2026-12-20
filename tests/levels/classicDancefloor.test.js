import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildDancefloorRaveDecor } from "../../src/levels/arena.js";
import { CONFIG } from "../../src/config.js";

const arenaSrc = readFileSync(new URL("../../src/levels/arena.js", import.meta.url), "utf8");

function buildDecor() {
  const recordMesh = new THREE.Mesh(
    new THREE.RingGeometry(CONFIG.record.innerRadius, CONFIG.record.radius, 32),
    new THREE.MeshBasicMaterial(),
  );
  const decor = buildDancefloorRaveDecor(recordMesh, CONFIG, 0.28);
  return { recordMesh, decor };
}

function disposeDecor(recordMesh, decor) {
  decor.group.removeFromParent();
  decor.geos.forEach((geometry) => geometry.dispose());
  decor.mats.forEach((material) => material.dispose());
  recordMesh.geometry.dispose();
  recordMesh.material.dispose();
}

function expectFiniteAttribute(attribute) {
  for (let i = 0; i < attribute.count; i += 1) {
    for (let component = 0; component < attribute.itemSize; component += 1) {
      expect(Number.isFinite(attribute.array[i * attribute.itemSize + component])).toBe(true);
    }
  }
}

describe("Cart Rave dancefloor orientation and wear pass", () => {
  it("merges segmented EQ inlays and twelve booth-color approach ticks into one mesh", () => {
    const { recordMesh, decor } = buildDecor();
    const inlays = decor.group.getObjectByName("raveDancefloorEqInlays");
    expect(inlays).toBeInstanceOf(THREE.Mesh);
    expect(inlays.userData).toMatchObject({ inlaySegments: 24, approachTicks: 12 });
    expect(inlays.material.vertexColors).toBe(true);
    expect(inlays.material.blending).toBe(THREE.AdditiveBlending);
    expect(inlays.material.depthWrite).toBe(false);
    expect(inlays.material.toneMapped).toBe(false);
    expect(decor.geos).toContain(inlays.geometry);
    expect(decor.mats).toContain(inlays.material);

    for (const name of ["position", "normal", "uv", "color"]) {
      expectFiniteAttribute(inlays.geometry.getAttribute(name));
    }
    const positions = inlays.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i += 1) {
      const radius = Math.hypot(positions.getX(i), positions.getZ(i));
      expect(radius).toBeGreaterThan(CONFIG.record.innerRadius);
      expect(radius).toBeLessThan(CONFIG.record.radius);
    }

    let lightCount = 0;
    decor.group.traverse((object) => { if (object.isLight) lightCount += 1; });
    expect(lightCount).toBe(0);
    disposeDecor(recordMesh, decor);
  });

  it("adds faint non-additive traffic wear that is world-locked, not pressed into the record", () => {
    const { recordMesh, decor } = buildDecor();
    // * RAVE-WORLDWEAR-1: the wear lives in its own group so the caller can put it in the scene.
    // * Parenting it to the record made every skid crawl out from under the cart that made it.
    expect(decor.wearGroup).toBeInstanceOf(THREE.Group);
    expect(decor.group.getObjectByName("raveDancefloorTrafficScuffs")).toBeUndefined();
    const scuffs = decor.wearGroup.getObjectByName("raveDancefloorTrafficScuffs");
    expect(scuffs).toBeInstanceOf(THREE.Mesh);
    expect(scuffs.material.vertexColors).toBe(true);
    expect(scuffs.material.blending).toBe(THREE.NormalBlending);
    expect(scuffs.material.opacity).toBeLessThanOrEqual(0.16);
    expect(scuffs.material.depthWrite).toBe(false);
    // The mirror skips these decals because it sees only their backs.
    expect(scuffs.material.side).toBe(THREE.FrontSide);
    const normals = scuffs.geometry.getAttribute("normal");
    for (let i = 0; i < normals.count; i++) expect(normals.getY(i)).toBeCloseTo(1);
    expectFiniteAttribute(scuffs.geometry.getAttribute("position"));
    expectFiniteAttribute(scuffs.geometry.getAttribute("color"));
    // The wear group itself must not be a child of the spinning record.
    let node = decor.wearGroup.parent;
    while (node) {
      expect(node).not.toBe(recordMesh);
      node = node.parent;
    }
    disposeDecor(recordMesh, decor);
  });

  it("keeps the LED pulse bounded and produces identical geometry on every build", () => {
    const first = buildDecor();
    const second = buildDecor();
    const a = first.decor.group.getObjectByName("raveDancefloorEqInlays");
    const b = second.decor.group.getObjectByName("raveDancefloorEqInlays");
    expect(Array.from(a.geometry.getAttribute("position").array)).toEqual(
      Array.from(b.geometry.getAttribute("position").array),
    );
    expect(Array.from(a.geometry.getAttribute("color").array)).toEqual(
      Array.from(b.geometry.getAttribute("color").array),
    );

    const opacities = new Set();
    for (let timeMs = 0; timeMs <= 4000; timeMs += 250) {
      first.decor.update(timeMs);
      expect(a.material.opacity).toBeGreaterThan(0);
      expect(a.material.opacity).toBeLessThanOrEqual(a.material.userData.baseOpacity);
      opacities.add(a.material.opacity);
    }
    expect(opacities.size).toBeGreaterThan(4);
    disposeDecor(first.recordMesh, first.decor);
    disposeDecor(second.recordMesh, second.decor);
  });

  it("keeps the floor pass presentation-only", () => {
    const start = arenaSrc.indexOf("export function buildDancefloorRaveDecor(");
    const end = arenaSrc.indexOf("function buildTrussParCanGeometry()", start);
    const source = arenaSrc.slice(start, end);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(source).not.toContain("RAPIER");
    expect(source).not.toContain("createCollider");
    expect(source).not.toContain("applyImpulse");
  });
});
