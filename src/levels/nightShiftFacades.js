// Night Shift. Each row is a construction type, with eight interior arrangements.
// Width and height are target bay sizes in metres. Fit whole bays to each shaft.
import * as THREE from "three";

const offices = { row: 0, width: 3.2, height: 3.6, color: 0x6e8caa };
const stone = { row: 1, width: 3.3, height: 3.9, color: 0xb2a594 };
const ribbon = { row: 2, width: 5.6, height: 3.5, color: 0x899ba7 };
const loft = { row: 3, width: 4.25, height: 4.4, color: 0xaa7771 };
const deco = { row: 4, width: 2.85, height: 3.8, color: 0xa79d89 };
const apartments = { row: 5, width: 4.2, height: 3.25, color: 0x9e9197 };
const landmarks = {
  "crown-mast": offices, "step-tower": deco, "wide-midrise": loft,
  "twin-slab": ribbon, spire: stone,
};
const city = [offices, loft, apartments, stone, ribbon, deco];

/** Keep the design across setbacks. The arena has an existing centred steel grid. */
export function facadeLayout(shaft, building, hash) {
  if (!building) {
    return {
      grid: [shaft.width / offices.width, shaft.depth / offices.width, offices.height, offices.row],
      tint: [1, 1, 1],
    };
  }
  const design = landmarks[building.landmark] ?? city[hash % city.length];
  const height = shaft.height - 1.7; // leave the transoms and parapet lights clear
  const floors = Math.max(1, Math.round(height / design.height));
  const bays = span => Math.max(2, Math.round(span / design.width));
  const color = new THREE.Color(design.color);
  color.multiplyScalar((building.detail === "core" ? 0.92 : 0.57) + (hash % 13) * 0.017);
  // Three applies the original instance colour to the whole box. Correct just
  // the walls in linear space so that roof caps retain their existing colour.
  const base = new THREE.Color(shaft.color);
  return {
    grid: [bays(shaft.width), bays(shaft.depth), height / floors, design.row],
    tint: [color.r / base.r, color.g / base.g, color.b / base.b],
  };
}

// Bake at load time so a room costs a single filtered lookup on both renderers.
// Channels are wall relief, glass coverage, transmitted light and sky reflection.
// Working within one bay keeps sills and mullions aligned across room variants.
export function createNightShiftFacadeMap() {
  const size = 512;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++) {
    const row = j >> 6;
    const y = THREE.MathUtils.clamp(((j % 64) - 7.5) / 48, 0, 1);
    for (let i = 0; i < size; i++) {
      const room = i >> 6;
      const x = THREE.MathUtils.clamp(((i % 64) - 7.5) / 48, 0, 1);
      const edge = Math.min(x, 1 - x);
      let pier = 0.045, sill = 0.20, head = 0.95;
      let relief = 0.44;
      let divider = false;
      if (row === offices.row) {
        divider = Math.abs(x - 0.5) < 0.022;
        relief = y < 0.06 ? 0.24 : y < 0.12 ? 0.64 : 0.4;
      } else if (row === stone.row) {
        pier = 0.18;
        sill = 0.29;
        head = 0.91;
        divider = Math.abs(y - 0.74) < 0.018;
        relief = edge < 0.07 ? 0.84 : y < 0.04 || Math.abs(y - 0.51) < 0.012 ? 0.43 : 0.67;
      } else if (row === ribbon.row) {
        pier = 0.02;
        sill = 0.37;
        head = 0.94;
        divider = Math.abs(x - 0.33) < 0.014 || Math.abs(x - 0.67) < 0.014;
        relief = y < 0.1 ? 0.2 : y < 0.2 ? 0.96 : 0.67;
      } else if (row === loft.row) {
        // Segmental brick arches and industrial steel sash.
        pier = 0.109;
        sill = 0.21;
        head = 0.91 - 1.04 * (x - 0.5) ** 2;
        divider = Math.abs(x - 0.5) < 0.019 || Math.abs(edge - 0.3) < 0.018
          || Math.abs(y - 0.59) < 0.022 || Math.abs(y - 0.4) < 0.014;
        const joint = (x * 6 + Math.floor(y * 12) * 0.5) % 1;
        relief = (y * 12) % 1 < 0.15 || joint < 0.1 ? 0.39 : 0.68;
        if (edge > 0.07 && y > head && y < head + 0.064) relief = 0.95;
      } else if (row === deco.row) {
        pier = 0.173;
        sill = 0.13;
        divider = Math.abs(x - 0.5) < 0.03 || Math.abs(y - 0.8) < 0.02;
        relief = edge > 0.15 ? 0.22 : edge < 0.04 ? 0.98 : edge < 0.1 ? 0.56 : 0.83;
      } else if (row === apartments.row) {
        pier = 0.105;
        sill = 0.24;
        head = 0.88;
        divider = Math.abs(x - 0.39) < 0.026 || (x < 0.39 && Math.abs(y - 0.65) < 0.02);
        relief = y < 0.1 ? 0.4 : edge < 0.04 ? 0.48 : 0.74;
      } else {
        // Louvered plant rooms and recessed solid panels under the cornice.
        pier = 1;
        relief = row === 6 ? (edge < 0.05 ? 0.48 : (y * 8) % 1 < 0.3 ? 0.33 : 0.15)
          : (edge < 0.03 || y < 0.13 ? 0.21 : 0.48);
      }

      const reveal = Math.min(edge - pier, y - sill, head - y);
      const glass = divider ? 0 : THREE.MathUtils.smoothstep(reveal, -0.011, 0.011);
      if (row < 6) {
        relief += (0.12 - relief) * THREE.MathUtils.smoothstep(reveal, -0.048, -0.022);
        if (y < sill && y > sill - 0.04 && edge > pier - 0.04) relief = 0.95;
        if (y < sill - 0.04 && y > sill - 0.09 && edge > pier - 0.04) relief *= 0.44;
      }

      let light = 0;
      let reflection = 0;
      if (glass) {
        const u = (x - pier) / (1 - 2 * pier);
        const v = (y - sill) / (head - sill);
        const side = room % 2 ? u : 1 - u;
        const inset = glass * (0.48 + 0.52 * Math.min(1, reveal * 10));
        // Ceiling reveal, side return and a darker floor behind the sill.
        light = v > 0.81 ? 0.48 : v < 0.12 ? 0.19 : 0.91 - v * 0.32;
        if (side < 0.14 + 0.08 * v) light *= 0.53;
        if (row === apartments.row || room === 3) {
          // Drawn curtains and a reading lamp on the other side of the glass.
          if (side < 0.17 + room * 0.048 || side > 0.9) light *= 0.48 + 0.12 * Math.cos(84 * u);
          if (room === 3 || room === 0) {
            if (Math.abs(side - 0.68) < 0.092 - (v - 0.32) * 0.28 && v > 0.32 && v < 0.47) light = 1;
            if (Math.abs(side - 0.68) < 0.018 && v < 0.32) light = 0.1;
          } else if (room === 2 || room === 5) {
            if (v < 0.25 && side > 0.45) light = 0.08;
            if (v > 0.7 && side > 0.49 && side < 0.75) light = 0.98;
          }
        } else {
          if (v > 0.8 && v < 0.87 && side > 0.28 && side < 0.82) light = 1;
          if (room < 3 && v > 0.46 + room * 0.14) light *= (v * 13) % 1 < 0.35 ? 0.29 : 0.54;
          if (room === 4 && side < 0.54) light *= 0.27;
          if (room === 5 || room === 6) {
            if (side > 0.23 && v < 0.19) light = 0.06;
            const screen = room === 5 ? 0.36 : 0.68;
            if (Math.abs(side - screen) < 0.12 && v > 0.19 && v < 0.37) light = 0.14;
          }
        }
        light *= inset;
        reflection = (0.38 + 0.58 * v) * inset;
      }
      const p = (j * size + i) * 4;
      pixels[p] = 255 * relief;
      pixels[p + 1] = 255 * glass;
      pixels[p + 2] = 255 * light;
      pixels[p + 3] = 255 * reflection;
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size);
  map.name = "night-shift-window-bays";
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}
