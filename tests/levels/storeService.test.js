import { describe, expect, it } from "vitest";
import { BackSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { buildShaftLining, getStoreroomsDepartmentLayout } from "../../src/levels/backroomsSupermarket.js";
import { buildServiceStructure, shelfShipment } from "../../src/levels/storeService.js";

const holes = getStoreroomsDepartmentLayout().map(({ x, z }) => ({
  x: Math.sign(x) * 20, z: Math.sign(z) * 20,
}));
const layout = { wallHalf: 56, cliff: 39, holes, half: 4.25, bottom: -0.55 };

describe("The Storerooms service levels", () => {
  it("leaves the mouth open from inside, with a dark bottom and all four walls", () => {
    const mesh = new Mesh(buildShaftLining(), new MeshBasicMaterial({ side: BackSide }));
    const hits = (x, y, z) => new Raycaster(new Vector3(0, -3, 0), new Vector3(x, y, z)).intersectObject(mesh);
    expect(hits(0, 1, 0)).toHaveLength(0);
    expect(hits(0, -1, 0)[0].point.y).toBeLessThan(-25);
    for (const d of [-1, 1]) {
      expect(hits(d, 0, 0)[0].distance).toBeGreaterThan(layout.half);
      expect(hits(0, 0, d)[0].distance).toBeGreaterThan(layout.half);
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  it("keeps the rails, ducts and freight doors outside the fall path on both detail tiers", () => {
    let simpleCount = 0;
    for (const detailed of [false, true]) {
      const { frame, panels } = buildServiceStructure({ ...layout, detailed });
      for (const geo of [frame, panels]) {
        const { position, color, uv } = geo.attributes;
        expect(uv.count).toBe(position.count);
        expect(color.count).toBe(position.count);
        expect(geo.index.array.every(i => i < position.count)).toBe(true);
        expect(color.array.every(Number.isFinite)).toBe(true);
        expect(uv.array.every(Number.isFinite)).toBe(true);
        const faces = [0, 0, 0, 0];
        for (let i = 0; i < position.count; i++) {
          const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
          if (!(y <= 0)) throw Error("Service detail above the deck");
          if (Math.max(Math.abs(x), Math.abs(z)) >= layout.cliff) continue;
          const index = holes.findIndex(hole =>
            Math.max(Math.abs(hole.x - x), Math.abs(hole.z - z)) <= 4.4);
          const hole = holes[index];
          if (!hole || Math.max(Math.abs(x - hole.x), Math.abs(z - hole.z)) < layout.half) {
            throw Error("Detail crossed the lip at " + [x, y, z].join(", "));
          }
          faces[index]++;
        }
        expect(faces.every(n => n > 0)).toBe(true);
        geo.dispose();
      }
      if (!detailed) simpleCount = frame.index.count;
      else expect(frame.index.count).toBeGreaterThan(simpleCount);
    }
  });

  it("groups distinct shipments deterministically and keeps loads within their bay", () => {
    const kinds = new Set();
    for (let side = 0; side < 4; side++) {
      const count = side % 2 ? 15 : 22;
      const pitch = (114 + 0.04) / count;
      for (let b = 0; b < count; b++) {
        const lo = -57 + b * pitch, hi = lo + pitch - 0.04;
        for (let level = 0; level < (side % 2 ? 3 : 5); level++) {
          const loads = shelfShipment(side, b, level, lo, hi);
          expect(loads).toEqual(shelfShipment(side, b, level, lo, hi));
          let last = lo;
          for (const { a, kind, width, depth, yaw, height, color } of loads) {
            const rim = kind === "skid" ? 0.12 : kind === "file" || kind === "tray" ? 0.09 : 0;
            const extent = width * Math.cos(yaw) + Math.abs(Math.sin(yaw)) * depth;
            const radius = Math.max(extent, width + rim) / 2;
            expect(a - radius).toBeGreaterThanOrEqual(last);
            expect(a + radius).toBeLessThan(hi);
            expect(height * (kind === "pair" ? 2 : 1)).toBeLessThan(1.6);
            expect([0, 1, 2]).toContain(color);
            last = a + radius;
            kinds.add(kind);
          }
        }
      }
    }
    expect(kinds).toEqual(new Set(["skid", "pair", "file", "case", "tray"]));
  });
});
