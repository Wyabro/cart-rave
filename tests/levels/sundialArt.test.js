import { describe, expect, it, vi } from "vitest";
import { Mesh, Raycaster, Vector3 } from "three";
import { buildBoothRoofEquipment, buildStationServices, buildStationSigns, buildSundialCoast, buildSundialPile } from "../../src/levels/sundialArt.js";

const booth = {
  platformY: 4, platformWidth: 7, platformDepth: 5, platformThickness: 0.6,
  gapDistance: 3.75, rampLength: 0,
};

describe("Sundial decorative geometry", () => {
  it("fits the electrical panels and fans into opposite pairs of recessed bays", () => {
    const panels = [], vents = [];
    const place = list => (x, y, z, w, h, d, yaw, tint, frame) => {
      expect(y + h / 2).toBeLessThan(-0.5);
      list.push(new Vector3(x, y, z).applyMatrix4(frame));
    };
    const geometry = buildStationServices(31.7, booth, false, { panel: place(panels), vent: place(vents) });
    geometry.dispose();
    expect(panels).toHaveLength(12);
    expect(vents).toHaveLength(6);
    for (const point of panels) expect(Math.abs(point.x)).toBeCloseTo(32.11);
    for (const point of vents) expect(Math.abs(point.z)).toBeCloseTo(32.07);
    expect(vents.filter(point => point.z < 0)).toHaveLength(3);
    expect(panels.filter(point => point.x < 0)).toHaveLength(6);
  });

  it("keeps the splash guards above the waterline foam and the pile cores submerged", () => {
    for (const [corner, height, center, radius] of [[true, 6.8, -4.4, 0.8], [false, 11, -1.5, 0.3]]) {
      const geo = buildSundialPile(height, corner);
      geo.computeBoundingBox();
      expect(geo.boundingBox.min.y + center).toBeLessThan(-6.6);
      expect(geo.boundingBox.max.y + center).toBeCloseTo(corner ? -1 : 4);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) + center <= -6) {
          expect(Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i)))).toBeLessThan(radius + 0.001);
        }
      }
      geo.dispose();
    }
  });

  for (const low of [false, true]) {
    it(`mounts the light boxes on steel without burying the glass (low=${low})`, () => {
      const paint = { scale() {}, fillRect() {}, fillText() {}, save() {}, restore() {},
        translate() {}, arc() {}, clip() {}, beginPath() {}, moveTo() {}, lineTo() {}, fill() {},
        createLinearGradient: () => ({ addColorStop() {} }) };
      vi.stubGlobal("document", { createElement: () => ({ getContext: () => paint }) });
      try {
        const signs = buildStationSigns(31.7, booth, low);
        const ray = new Raycaster();
        for (const [panels, steel] of [[signs.fixed, buildStationServices(31.7, booth, low)],
          [signs.roof, buildBoothRoofEquipment(booth)]]) {
          const backing = new Mesh(steel);
          const { position, normal } = panels.attributes;
          for (let i = 0; i < position.count; i += 4) {
            const center = new Vector3().fromBufferAttribute(position, i);
            center.lerp(new Vector3().fromBufferAttribute(position, i + 3), 0.5);
            ray.ray.direction.fromBufferAttribute(normal, i).negate();
            ray.ray.origin.copy(center);
            const hit = ray.intersectObject(backing)[0];
            expect(hit?.distance).toBeGreaterThan(0.003);
            expect(hit?.distance).toBeLessThan(0.03);
          }
          panels.dispose();
          steel.dispose();
          backing.material.dispose();
        }
        signs.map.dispose();
        signs.material.dispose();
      } finally { vi.unstubAllGlobals(); }
    });

    it(`keeps the floor and booth jumps clear (low=${low})`, () => {
      const services = buildStationServices(31.7, booth, low);
      const coast = buildSundialCoast(Math.PI * 0.78, -6, low, () => 0.5);
      for (const geometry of [services, coast]) {
        const { position, color, normal } = geometry.attributes;
        expect(position.count).toBeGreaterThan(0);
        expect(color.count).toBe(position.count);
        expect(normal.count).toBe(position.count);
        expect(position.array.every(Number.isFinite)).toBe(true);
        expect(normal.array.every(Number.isFinite)).toBe(true);
        expect(geometry.groups).toHaveLength(0);
        const sectors = new Set();
        let clear = true;
        for (let i = 0; i < position.count; i++) {
          const x = position.getX(i), z = position.getZ(i), y = position.getY(i);
          sectors.add(Math.floor(Math.atan2(z, x) * 4 / Math.PI + 4) % 8);
          if (geometry === coast) clear &&= Math.hypot(x, z) > 100;
          else if (y >= 0) clear &&= Math.max(Math.abs(x), Math.abs(z)) > 35 && (y < 4.3 || y > 7.2);
        }
        expect(clear).toBe(true);
        expect(sectors.size).toBe(8);
        geometry.dispose();
      }
      expect((coast.index.count + services.index.count) / 3).toBeLessThan(low ? 5500 : 8200);
    });
  }
});
