import { describe, expect, it } from "vitest";
import { buildStationServices, buildSundialCoast } from "../../src/levels/sundialArt.js";

const booth = {
  platformY: 4, platformWidth: 7, platformDepth: 5, platformThickness: 0.6,
  gapDistance: 3.75, rampLength: 0,
};

describe("Sundial decorative geometry", () => {
  for (const low of [false, true]) {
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
