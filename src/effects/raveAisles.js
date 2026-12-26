import * as THREE from "three";

// Stagger the breaks between the three decks. Reserve the same wedge in
// the 3D crowd and the distant cards, even when quality draws a short prefix.
const counts = [16, 20, 24];
export function inAisle(tier, angle, radius) {
  const pitch = Math.PI * 2 / counts[tier];
  return Math.abs((angle % pitch) - pitch / 2) * radius < 2.3;
}

// The risers are mostly seen across 50–100 metres of haze. Bake tread
// shadows and aisle lights into a single strip mesh, with no extra lights.
export function buildAisles(decks, rake, stageHalfAngle) {
  const positions = [], colors = [], indices = [];
  const tint = new THREE.Color();
  for (const [tier, deck] of decks.entries()) {
    const count = counts[tier];
    const span = deck.r1 - deck.r0;
    const steps = Math.round(span / 0.85);
    const run = span / steps;
    for (let lane = 0; lane < count; lane++) {
      const a = (lane + 0.5) * Math.PI * 2 / count;
      if (tier === 0 && Math.min(a, Math.PI * 2 - a) < stageHalfAngle) continue;
      const c = Math.cos(a), s = Math.sin(a);
      const accent = (lane + tier) % 4 < 2 ? 0x52bada : 0xe05ca9;
      // x is across the aisle. The other two axes follow the tread profile.
      const strip = (x, w, r, y, endR, endY, nearColor, farColor = nearColor) => {
        const first = positions.length / 3;
        for (const far of [false, true]) {
          const radius = far ? endR : r;
          tint.setHex(far ? farColor : nearColor);
          for (const dx of [x - w / 2, x + w / 2]) {
            positions.push(radius * c - dx * s, far ? endY : y, radius * s + dx * c);
            colors.push(tint.r, tint.g, tint.b);
          }
        }
        indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
      };
      for (let step = 0; step < steps; step++) {
        const r = deck.r0 + step * run;
        const y = deck.y0 + step * run * rake + 0.04;
        const rise = y + run * rake;
        strip(0, 3.45, r, y, r, rise, 0x0d0c14, 0x3c3944);
        strip(0, 3.45, r, rise, r + run, rise, 0x25232a, 0x101017);
        if (step % 3 === 1) {
          for (const side of [-1, 1]) strip(side * 1.26, 0.68, r - 0.025, y + 0.09, r - 0.025, rise, accent);
        }
      }
      // Recessed access shutters in the breaks between seat banks.
      if (tier === 2) continue;
      const y = deck.y0 + span * rake;
      const end = deck.r1;
      strip(0, 5.4, end, y, end, y + 3.44, 0x06060c, 0x302936);
      strip(0, 4.6, end - 0.05, y, end - 0.05, y + 2.96, 0x241c2d, 0x07060d);
      for (const side of [-1, 1]) {
        strip(side * 2.43, 0.55, end - 0.4, y, end - 0.4, y + 3.25, 0x14121d, 0x424050);
        strip(side * 2.43, 0.55, end - 0.4, y + 3.25, end, y + 3.44, 0x444353);
      }
      strip(0, 5.4, end - 0.42, y + 2.65, end - 0.42, y + 3.3, 0x191724, 0x343142);
      strip(0, lane % 2 ? 2.5 : 4.6, end - 0.44, y + 2.72, end - 0.44, y + 2.99, accent);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const aisles = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  aisles.name = "classicBowlAisles";
  return aisles;
}
