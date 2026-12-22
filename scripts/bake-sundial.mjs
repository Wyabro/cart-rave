// Run node scripts/bake-sundial.mjs after changing Sundial Station's layout.
// Static proxies follow zanzibarPlatform.js. The hologram uses its mean pose.
import sharp from "sharp";
import { fileURLToPath } from "node:url";

const size = 160;
const radius = 31.7 / Math.cos(Math.PI / 8);
const step = 2 * radius / size;
const sun = 0.528;
const lights = [];
const steel = [];
for (let i = 0; i < 24; i++) {
  const a = i * Math.PI / 12;
  lights.push([3 * Math.cos(a), 4.25, 3 * Math.sin(a), 420 / 24, [1, 0.43, 0.11]]);
}
for (let i = 0; i < 4; i++) {
  const a = Math.PI / 4 + i * Math.PI / 2;
  lights.push([32 * Math.cos(a), 3.88, 32 * Math.sin(a), 138, [1, 0.66, 0.12]]);
}
// Integrate the lit faces of the eight striped corner cylinders.
for (let i = 0; i < 8; i++) {
  const angle = (i + 0.5) * Math.PI / 4;
  for (let j = 0; j < 12; j++) {
    const a = j * Math.PI / 6;
    const nx = Math.cos(a), nz = Math.sin(a);
    const x = 0.97 * radius * Math.cos(angle) + 0.55 * nx;
    const z = 0.97 * radius * Math.sin(angle) + 0.55 * nz;
    const key = 1.95 * Math.max(0, Math.cos(a - sun)) / Math.hypot(1, 14 / 80);
    steel.push({ x, z, nx, nz, energy: [key + 0.28, key * 0.30 + 0.36, key * 0.05 + 0.6] });
  }
}

const pixels = Buffer.alloc(size * size * 3);
const deck = [];
for (let i = 0; i < size * size; i++) {
  const x = (i % size + 0.5) * step - radius;
  const z = (Math.floor(i / size) + 0.5) * step - radius;
  const edge = Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) / Math.SQRT2);
  if (edge > 31.7 + step) continue;
  const y = 0.5 * Math.max(0, Math.min(1, (9.5 - edge / Math.cos(Math.PI / 8)) / 2.9));
  const rgb = [0, 0, 0];
  for (const [lx, ly, lz, power, color] of lights) {
    const h = ly - y;
    const factor = power * h / ((x - lx) ** 2 + (z - lz) ** 2 + h * h) ** 1.5;
    for (let c = 0; c < 3; c++) rgb[c] += factor * color[c];
  }
  deck.push({ i, x, z, rgb });
}

// Integrate deck -> bollard and sun -> bollard -> deck in linear space.
// Use the same form factors in reverse, weighted by the emitting area.
for (const patch of steel) {
  const links = [];
  for (const p of deck) {
    const dx = p.x - patch.x, dz = p.z - patch.z;
    const facing = dx * patch.nx + dz * patch.nz;
    const r2 = dx * dx + dz * dz + 0.8 ** 2;
    if (facing <= 0 || r2 > 100) continue;
    const f = 0.8 * facing / (Math.PI * r2 * r2);
    links.push([p, f]);
    for (let c = 0; c < 3; c++) patch.energy[c] += p.rgb[c] * 0.22 * step * step * f;
  }
  patch.links = links;
}
for (const { links, energy } of steel) {
  const area = 2 * Math.PI * 0.55 * 1.6 / 12;
  const paint = [0.58, 0.4, 0.14];
  for (const [p, f] of links) {
    for (let c = 0; c < 3; c++) p.rgb[c] += energy[c] * paint[c] * area * f;
  }
}
for (const { i, rgb } of deck) {
  for (let c = 0; c < 3; c++) pixels[i * 3 + c] = Math.round(255 * Math.min(1, rgb[c] / 16));
}
await sharp(pixels, { raw: { width: size, height: size, channels: 3 } })
  .png({ compressionLevel: 9 }).toFile(fileURLToPath(new URL("../src/levels/sundialGI.png", import.meta.url)));
