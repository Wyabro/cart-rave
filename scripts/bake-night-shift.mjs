// Run node scripts/bake-night-shift.mjs after changing Night Shift's stage
// or spawn layout. Linear RGB irradiance, 12 units at white, +Z down.
import sharp from "sharp";
import { fileURLToPath } from "node:url";

const size = 144;
const step = 72 / size;
const floor = Array.from({ length: size ** 2 }, (_, i) => ({
  x: (i % size + 0.5) * step - 36,
  z: (Math.floor(i / size) + 0.5) * step - 36,
  rgb: [0, 0, 0],
}));
const surfaces = [];
// Form factor between two diffuse patches. Return the cosine product
// divided by pi r². The emitter area is applied by the caller.
function transfer(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const facing = a.nx ? dx * a.nx : a.y;
  if (facing <= 0) return 0;
  const r2 = dx * dx + dz * dz + a.y * a.y;
  return facing * a.y / (Math.PI * r2 * r2);
}

// Match the inward EQ bays and recessed vertical channels in nightShiftVisuals.
// Average the animated LEDs over time. Emission is in linear art-directed units.
for (const side of [-1, 1]) {
  const hue = side < 0 ? [0.055, 0.84, 1] : [0.54, 0.16, 1];
  for (let i = 0; i < 20; i++) {
    for (const y of [0.7, 1.4, 2.1, 2.8]) {
      const z = (i - 9.5) / 2;
      const power = y === 1.4 ? (Math.abs(z) > 4 ? 12 : 22) : 0;
      surfaces.push({ x: side * 18, y, z, nx: -side, area: 0.35,
        rgb: hue.map(c => c * power) });
    }
  }
}

// Sample the downward-facing booth soffits and their cyan launch strips.
const w = 7, d = 5, platformY = 4, platformThickness = 0.6;
for (let i = 0; i < 4; i++) {
  const angle = Math.PI / 4 + i * Math.PI / 2;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (let u = 0.5 - w / 2; u < w / 2; u++) {
    for (let v = 0.5 - d / 2; v < d / 2; v++) {
      const r = 42 + v;
      surfaces.push({ x: r * cos - u * sin, z: r * sin + u * cos,
        y: platformY - platformThickness / 2, nx: 0, area: 1,
        rgb: v === 0.5 - d / 2 ? [1, 23, 30] : [0, 0, 0] });
    }
  }
}

// Exchange energy locally. Keep the stage backs and hidden floor out of
// the solve. Static proxies omit the moving carts, speakers and small trim.
for (const a of surfaces) {
  a.links = [];
  for (const b of floor) {
    if (Math.abs(b.x) >= 18 && Math.abs(b.x) <= 28 && Math.abs(b.z) < 5) continue;
    if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 24 ** 2) continue;
    const f = transfer(a, b);
    if (f > 0) a.links.push([b, f]);
  }
}
for (const a of surfaces) {
  for (const [b, f] of a.links) {
    for (let c = 0; c < 3; c++) b.rgb[c] += a.rgb[c] * a.area * f;
  }
}
// Deck -> steel -> deck. Include the existing cool sky in the first
// bounce only. The renderer already supplies direct sky illumination.
for (const a of surfaces) {
  const bounce = [0, 0, 0];
  for (const [b, f] of a.links) {
    for (let c = 0; c < 3; c++) {
      bounce[c] += (b.rgb[c] + [2, 2.6, 3.6][c]) * 0.24 * step * step * f;
    }
  }
  a.rgb = bounce.map(v => v * 0.44);
}
for (const a of surfaces) {
  for (const [b, f] of a.links) {
    for (let c = 0; c < 3; c++) b.rgb[c] += a.rgb[c] * a.area * f;
  }
}
const pixels = Buffer.from(floor.flatMap(b => b.rgb.map(v => Math.round(255 * Math.min(1, v / 12)))));
// Both stage panels and booth pairs are symmetric across Z=0. Store
// the +Z half in PNG row order. Refuse to fold an asymmetric future bake.
const stride = size * 3;
for (let row = 0; row < size / 2; row++) {
  const mirror = size - row - 1;
  if (!pixels.subarray(row * stride, (row + 1) * stride)
    .equals(pixels.subarray(mirror * stride, (mirror + 1) * stride))) {
    throw new Error("Night Shift lighting is no longer symmetric across Z=0");
  }
}
await sharp(pixels.subarray(pixels.length / 2), { raw: { width: size, height: size / 2, channels: 3 } })
  .png().toFile(fileURLToPath(new URL("../src/levels/nightShiftGI.png", import.meta.url)));
