// The same poured floors, enamel nosings and lift rails continue below the shop.
// Build once in wall-local metres. Positive depth points towards the viewer.
import * as THREE from "three";
import { makeRng } from "./storeStaging.js";

const YAW = [Math.PI, 0, -Math.PI / 2, Math.PI / 2];
export const SHAFT_REVEAL = 0.14;

function serviceBatch(panels = false) {
  const unit = new THREE.BoxGeometry();
  const { position, normal, uv } = unit.attributes;
  const positions = [], colors = [], uvs = [], indices = [];
  const color = new THREE.Color();

  function wall(side, distance, cx = 0, cz = 0) {
    const c = Math.round(Math.cos(YAW[side])), s = Math.round(Math.sin(YAW[side]));
    // Bake light on the top arris and occlusion under each shelf. No lights
    // below the floor. The separate shaft lining stays black in the distance.
    if (panels) return (x, y, depth, w, h, tile, gain = 1) => {
      const base = positions.length / 3;
      const b = depth - distance;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const a = x + (u - 0.5) * w;
        const py = y + (v - 0.5) * h;
        positions.push(cx + a * c + b * s, py, cz - a * s + b * c);
        const light = gain * Math.exp(Math.min(0, py + 1) / 7);
        colors.push(light, light, light);
        uvs.push((tile % 2 + 0.01 + u * 0.98) / 2, 1 - (Math.floor(tile / 2) + 0.98 - v * 0.96) / 4);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    return (x, y, depth, w, h, d, paint, gain = 1) => {
      const base = positions.length / 3;
      color.setHex(paint);
      for (let i = 0; i < position.count; ++i) {
        const a = x + position.getX(i) * w;
        const b = depth + position.getZ(i) * d - distance;
        const py = y + position.getY(i) * h;
        positions.push(cx + a * c + b * s, py, cz - a * s + b * c);
        const ny = normal.getY(i);
        const light = gain * Math.exp(Math.min(0, py + 1) / 6.4)
          * (ny === 1 ? 1.32 : ny === -1 ? 0.22 : normal.getZ(i) === 1 ? 1 : 0.62);
        colors.push(color.r * light, color.g * light, color.b * light);
        uvs.push(uv.getX(i) * (normal.getX(i) ? d : w) / 2,
          uv.getY(i) * (ny ? d : h) / 2);
      }
      for (const index of unit.index.array) indices.push(base + index);
    };
  }

  function finish() {
    unit.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }
  return { wall, finish };
}

const CONCRETE = 0xb1a895;
const STEEL = 0x65645b;
const RECESS = 0x302e29;
const OCHRE = 0xcb9955;
// Offices (0/1), shutter (2), doors (3), plant (4). The sequence
// deliberately wraps out of phase with the 14 bays on each side.
const SERVICE_BAYS = [0, 1, 2, 4, 2, 2, 3, 1, 4, 2, 0, 4, 1];

export function buildServiceStructure({ wallHalf, cliff, holes, half, bottom, detailed }) {
  const batch = serviceBatch();
  const panels = serviceBatch(true);
  for (let side = 0; side < 4; side++) {
    const outer = batch.wall(side, wallHalf);
    const bay = panels.wall(side, wallHalf);
    // The perimeter shelves sit on a slab. Return it to the wall behind
    // each door, with a turned edge like the ochre coping across the pit.
    const front = side % 2 === 0 ? 2.12 : 1.63;
    outer(0, -0.23, front / 2, wallHalf * 2, 0.46, front, CONCRETE);
    outer(0, -0.16, front + 0.025, wallHalf * 2, 0.17, 0.05, OCHRE);
    outer(0, -0.69, front - 0.34, wallHalf * 2, 0.46, 0.48, STEEL);
    // Close the last two metres behind the intersecting corner piers.
    outer(0, -13, 0.11, wallHalf * 2, 25.8, 0.12, RECESS);
    for (let a = -54; a <= 42; a += 16) {
      const span = a === 42 ? 12 : 16;
      const x = -a - span / 2;

      for (const y of [-6, -12, -18]) {
        const floor = -y / 6;
        const index = (a + 54) / 8 + side * 3 + floor * 5;
        for (const wing of [-1, 1]) {
          const mid = x + wing * span / 4;
          const width = span / 2 - 0.8;
          const tile = SERVICE_BAYS[(index + (wing > 0 ? 0 : 1)) % SERVICE_BAYS.length];
          const lit = tile === 0 || (tile === 3 && floor === 1);
          bay(mid, y + 2.77, 0.23, width, 5.12, tile, lit ? 0.91 : 0.24);
          if (lit || (detailed && tile === 1)) {
            // Projecting tube hood, sill and mullion catch light from behind.
            outer(mid, y + 4.94, 0.57, width, 0.22, 0.8, STEEL);
            if (tile !== 3) {
              outer(mid, y + 1.31, 0.38, width, 0.15, 0.4, CONCRETE);
              outer(mid, y + 3.13, 0.3, 0.14, 3.58, 0.2, STEEL);
            }
            if (lit) outer(mid, y + 4.79, 0.61, 2.58, 0.10, 0.24, 0xfff2ca, 2.4);
          }
        }
        outer(x, y, 0.94, span, 0.5, 1.78, CONCRETE, 0.57);
        outer(x, y - 0.49, 1.02, span, 0.48, 0.9, STEEL);
      }
      for (const post of [-a, x]) {
        outer(post, -3.25, 0.94, 0.8, 5.5, 1.76, CONCRETE, 0.56);
        for (const y of [-9, -15, -21]) outer(post, y, 0.94, 0.8, 5.98, 1.76, CONCRETE, 0.56);
        outer(post, -0.88, 1.12, 1.36, 0.84, 1.8, STEEL);
      }
    }

    // Opposite faces of the arena slab, seen when the camera swings back.
    const inner = batch.wall(side, -cliff);
    const casing = panels.wall(side, -cliff);
    for (let n = 0; n < 8; n++) {
      const x = -31.5 + n * 9;
      const vent = (n + side) % 3;
      if (vent !== 0) casing(x, -3.57, 0.022, 7.85, 4.28, vent === 1 ? 4 : 2, 0.54);
      if (detailed) casing(x, -9, 0.022, 7.85, 5.3, vent ? 2 : 4, 0.44);
      if (vent === 0) casing(x, -2.7, 0.022, 3.5, 1.75, 5);
    }
    inner(0, -0.94, 0.012, cliff * 2, 0.62, 0.024, STEEL);
    inner(0, -0.81, 0.035, cliff * 2, 0.13, 0.032, OCHRE);
    for (let x = -36; x <= 36; x += 9) {
      inner(x, -10.8, 0.034, 0.65, 19, 0.068, CONCRETE);
      inner(x, -1.54, 0.054, 1.48, 0.58, 0.108, STEEL);
    }
    for (const y of [-6, -12, -18]) inner(0, y, 0.055, cliff * 2, 0.46, 0.11, STEEL);

    // Keep the face of every rail at or outside the true square. The spare
    // 14 cm of shaft depth is a reveal, never a ledge across the opening.
    for (const [i, hole] of holes.entries()) {
      const shaft = batch.wall(side, half + SHAFT_REVEAL, hole.x, hole.z);
      const panel = panels.wall(side, half + SHAFT_REVEAL, hole.x, hole.z);
      const width = half * 2 + SHAFT_REVEAL;
      const serviceSide = side < 2;
      for (let floor = 1; floor <= 3; floor++) {
        const y = -6 * floor + 2.86;
        if (serviceSide) {
          panel(0, y, 0.036, 6.55, 4.45, (side + Math.floor(i / 2)) % 2 ? 3 : 2, 0.33);
          if (detailed) {
            shaft(0, y + 2.25, 0.059, 6.8, 0.15, 0.118, STEEL);
            shaft(0, y + 2.15, 0.065, 1.36, 0.07, 0.074, 0xffe0a3, 0.92);
          }
        } else {
          panel(0, y, 0.022, 6.68, 4.32, 4, 0.42);
          if (side === 2 + i % 2) panel(0, y + 0.25, 0.05, 2.4, 1.2, 4 + floor, 0.64);
        }
      }
      shaft(0, bottom - 0.26, 0.065, width, 0.5, 0.13, STEEL);
      shaft(0, bottom - 0.22, 0.133, width, 0.12, 0.014, OCHRE, 0.68);
      for (const sign of [-1, 1]) {
        shaft(sign * 3.68, -10, 0.058, 0.54, 18, 0.116, CONCRETE);
        if (detailed) shaft(sign * 3.68, -10, 0.125, 0.14, 18, 0.026, STEEL);
      }
      for (const y of [-6, -12, -18]) {
        shaft(0, y, 0.07, width, 0.38, 0.14, CONCRETE);
        if (detailed) shaft(0, y - 0.29, 0.045, width, 0.2, 0.09, STEEL);
      }
    }
  }
  return { frame: batch.finish(), panels: panels.finish() };
}

// Two glazed offices, a rolling shutter, freight doors, ductwork and three
// floor plates. Leave a gutter around each frame for filtered distant mips.
export function buildServiceAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xb45e);
  function rect(color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function label(text, x, y, size, color) {
    ctx.fillStyle = color;
    ctx.font = "bold " + size + "px Arial, sans-serif";
    ctx.fillText(text, x, y);
  }
  for (let tile = 0; tile < 8; tile++) {
    ctx.save();
    ctx.translate(tile % 2 * 512, Math.floor(tile / 2) * 256);
    ctx.beginPath();
    ctx.rect(0, 0, 512, 256);
    ctx.clip();
    rect("#393a33", 0, 0, 512, 256);
    if (tile <= 1) {
      // The office keeps going downstairs. Dark file drawers behind old
      // wired glass, with the blinds pulled almost shut on the second bay.
      rect(tile ? "#999e94" : "#c2b380", 16, 14, 480, 220);
      rect("#565348", 16, 154, 480, 86);
      rect("#fff7d8", 176, 36, 160, 9);
      rect("#686657", 390, 69, 57, 94);
      rect("#33332e", 402, 78, 29, 36);
      for (let i = 0; i < 4; i++) {
        const x = tile ? 260 + i * 42 : 44 + i * 46;
        const y = i === 2 ? 128 : 95;
        rect("#3e403d", x, y, 44, 102);
        for (let j = y; j < 174; j += 23) {
          rect("#292922", x + 2, j, 39, 2);
          rect("#a49f86", x + 14, j + 6, 13, 5);
        }
      }
      for (let x = 28; x < 500; x += 8) rect("#272e301d", x, 32, 1, 166);
      for (let y = 34; y < (tile ? 174 : 71); y += 10) {
        rect("#32373399", 15, y, 482, 6);
        rect("#eee8cf66", 15, y, 482, 2);
      }
      for (const x of [12, 130, 250, 374, 488]) rect("#222621", x, 12, 12, 190);
      for (const y of [12, 72, 186]) rect("#242623", 8, y, 496, 10);
      rect("#4b4c42", 0, 198, 512, 58);
    } else if (tile === 2) {
      for (let y = 25; y < 238; y += 13) {
        rect("#868578", 30, y, 452, 10);
        rect("#aaa99a", 30, y, 452, 2);
        rect("#5b594e", 30, y + 8, 452, 3);
      }
      for (const x of [20, 476]) rect("#292823", x, 0, 16, 256);
      rect("#c19c53", 34, 214, 444, 13);
      rect("#252525", 229, 200, 54, 6);
    } else if (tile === 3) {
      rect("#242624", 58, 28, 396, 216);
      for (const x of [74, 259]) {
        rect("#76796c", x, 36, 179, 202);
        rect("#42473e", x, 187, 179, 41);
        rect("#363932", x + 49, 53, 82, 57);
        rect("#9f9b77", x + 56, 58, 68, 46);
        for (let dx = 57; dx < 124; dx += 7) rect("#29282366", x + dx, 58, 2, 46);
        for (let y = 62; y < 104; y += 7) rect("#29282366", x + 56, y, 68, 2);
        rect("#393831", x + 18, 137, 142, 10);
        rect("#c5baa1", x + 18, 137, 142, 3);
      }
      for (const x of [21, 461]) {
        rect("#b6863d", x, 135, 31, 99);
        for (let y = 144; y < 230; y += 24) {
          ctx.save();
          ctx.translate(x, y);
          ctx.transform(1, -0.34, 0, 1, 0, 0);
          rect("#2e2e29", 0, 0, 31, 11);
          ctx.restore();
        }
      }
      rect("#312a1d", 460, 75, 24, 41);
      rect("#ffba51", 466, 80, 12, 8);
    } else if (tile === 4) {
      rect("#5b594d", 0, 0, 512, 256);
      for (const x of [20, 410, 439, 462]) {
        rect("#302d26", x, 0, 23, 256);
        rect("#8f856c", x, 0, 13, 256);
        rect("#b9b398", x + 3, 0, 4, 256);
      }
      for (const y of [50, 197]) rect("#373831", 0, y, 512, 11);
      rect("#262725", 67, 41, 310, 173);
      for (let y = 54; y < 202; y += 15) {
        rect("#716e5f", 80, y, 284, 8);
        rect("#9b9886", 80, y, 284, 2);
      }
    } else {
      rect("#c9c3a7", 13, 15, 486, 226);
      rect("#657771", 14, 15, 18, 226);
      rect("#657771", 20, 221, 478, 20);
      label("B" + (tile - 4), 48, 178, 137, "#292c27");
      rect("#817e72", 245, 58, 3, 119);
      label("FREIGHT", 273, 113, 42, "#35362e");
      label("LIFT", 275, 157, 34, "#4c4b41");
      for (const x of [42, 477]) for (const y of [32, 205]) rect("#55544b", x, y, 7, 7);
    }
    const wash = ctx.createRadialGradient(249, 48, 2, 249, 64, 270);
    wash.addColorStop(0, tile <= 1 || tile === 3 ? "#fff5cb55" : "#ffffff0a");
    wash.addColorStop(0.65, "#201e1711");
    wash.addColorStop(1, "#171510b5");
    rect(wash, 0, 0, 512, 256);
    for (let j = 0; j < 500; j++) {
      rect(j % 3 ? "#2c281a13" : "#f4ebd017", rng() * 512, rng() * 256, 1 + rng() * 3, 1 + rng() ** 4 * 70);
    }
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Keep each shipment together. In wall coordinates the positive end of
// each aisle faces a different one of the four department placards.
const DEPARTMENTS = [[2, 1], [3, 4], [1, 3], [4, 2]];

export function shelfShipment(side, bay, level, left, right) {
  const department = DEPARTMENTS[side][Number(left + right > 0)];
  const rng = makeRng((0x927f + side * 0x1ce4e5b9 + bay * 0x35a7d + level * 0x9e3779b9) >>> 0);
  const span = right - left;
  const sparse = side % 2 === 1;
  const loads = [];
  if (span < 1.1 || rng() < (sparse ? 0.32 : 0.12)) return loads;
  const variant = (bay + level * 2) % 4;
  // Bulk skids at Receiving, file boxes in Returns, tall pairs in
  // Overstock. Only a few loose clearance bins are left at the far end.
  const kind = department === 1 && variant === 0 ? "skid"
    : department === 2 ? "file" : department === 4 ? "tray"
    : variant === 1 ? "pair" : "case";
  const pitch = kind === "skid" ? 1.92 : kind === "file" ? 0.98 : kind === "tray" ? 1.48 : 1.26;
  const n = Math.floor((span - 0.2) / pitch);
  const count = Math.min(n, department === 4 ? 1 + variant % 2 : 2 + Math.floor(rng() * 3));
  const offset = left + 0.1 + Math.max(0, span - 0.2 - count * pitch) * rng();
  for (let slot = 0; slot < count; slot++) {
    const a = offset + (slot + 0.5) * pitch;
    // Piers are 1.3 m wide, with wider shoes at the bottom. A slumped
    // plank occupies one slot on each of the two sparse walls.
    if (Math.abs(a + 54 - 16 * Math.round((a + 54) / 16)) < 0.82 + pitch / 2) continue;
    if (sparse && level === 0 && Math.abs(a - (side === 1 ? -28 : 18)) < 1 + pitch / 2) continue;
    const width = pitch * (0.77 + rng() * 0.12);
    const height = kind === "skid" ? 1.12 : kind === "file" ? 0.55 + 0.14 * variant
      : kind === "pair" ? 0.66 : kind === "tray" ? 0.43 : 0.82 + rng() * 0.54;
    const depth = (sparse ? 0.8 : 1.12) + rng() * 0.2;
    const main = department === 2 ? 0 : department === 1 ? 1 : 2;
    const color = department === 4 ? slot : (bay + level * 3) % 5 === 0 ? (main + 1) % 3 : main;
    loads.push({ a, width, height, depth, kind, color, yaw: (rng() - 0.5) * 0.13 });
  }
  return loads;
}
