import * as THREE from "three";

// One static batch per distance range. Local +Z points offshore, +X follows the shore.
// Bake the transforms once so railings, cables and individual rock faces cost no updates.
function batch() {
  const positions = [], colors = [], indices = [], uvs = [];
  const frame = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const tint = new THREE.Color();
  const cube = new THREE.BoxGeometry();
  const transform = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  function at(angle, distance, height) {
    frame.makeRotationY(Math.PI / 2 - angle);
    frame.setPosition(distance * Math.cos(angle), height, distance * Math.sin(angle));
  }
  function vertex() {
    point.applyMatrix4(frame).toArray(positions, positions.length);
    tint.toArray(colors, colors.length);
  }
  function face(a, b, c, color) {
    const start = positions.length / 3;
    tint.set(color);
    for (const v of [a, b, c]) {
      point.fromArray(v);
      uvs.push((point.x + point.z * 0.6) / 8, point.y / 8);
      vertex();
    }
    indices.push(start, start + 1, start + 2);
  }
  function box(x, y, z, w, h, d, color, roll = 0, pitch = 0) {
    rotation.setFromEuler(new THREE.Euler(pitch, 0, roll));
    transform.compose(point.set(x, y, z), rotation, scale.set(w, h, d));
    tint.set(color);
    const start = positions.length / 3;
    const pos = cube.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(transform);
      const side = Math.floor(i / 8);
      uvs.push(cube.attributes.uv.getX(i) * (side === 0 ? d : w) / 8,
        cube.attributes.uv.getY(i) * (side === 1 ? d : h) / 8);
      vertex();
    }
    for (const i of cube.index.array) indices.push(start + i);
  }
  function beam(x, y, u, v, z, thickness, color) {
    box((x + u) / 2, (y + v) / 2, z, Math.hypot(u - x, v - y),
      thickness, thickness, color, Math.atan2(v - y, u - x));
  }
  // Closed cross-sections for rock strata, tapered piers and cast housings.
  // Walk clockwise as seen from above so the outside faces the water.
  function loft(rings, palette) {
    const count = rings[0].length;
    for (let layer = 1; layer < rings.length; layer++) {
      const a = rings[layer - 1], b = rings[layer];
      for (let j = 0; j < count; j++) {
        const k = (j + 1) % count;
        const color = palette(layer - 1, j);
        face(a[j], b[j], a[k], color);
        face(a[k], b[j], b[k], color);
      }
    }
    const lid = rings.at(-1);
    for (let j = 1; j < count - 1; j++) face(lid[0], lid[j + 1], lid[j], palette(rings.length - 1, j));
  }
  function finish() {
    cube.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return { at, box, beam, face, loft, finish };
}

// Exposed edges catch salt and light. Recessed openings and the undersides of
// beams stay dark. All service equipment sits below the lip or on the canopy.
export function buildStationServices(radius, booth, low) {
  const { at, box, beam, face, loft, finish } = batch();
  const steel = 0x8495a6, enamel = 0xe0d5b6, oxide = 0xc56631, recess = 0x293245;
  const span = radius * Math.tan(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    // Adjacent flats share a single sleeve on the existing corner pylon.
    at(i * Math.PI / 4 + Math.PI / 8, radius / Math.cos(Math.PI / 8) - 1.8, 0);
    box(0, -3.25, 0, 1.9, 0.55, 1.96, steel);
    box(0, -4.82, 0, 1.72, 0.24, 1.78, oxide);
    at(i * Math.PI / 4, radius, 0);
    box(0, -0.49, 0, span * 2, 0.15, 0.19, steel);
    box(0, -2.67, -1.14, 2 * span - 1, 0.23, 0.34, oxide);
    for (const s of [-1, 1]) {
      const x = s * (span - 0.8);
      beam(x, -3.8, x - s * 4, -2.65, -1.25, 0.29, steel);
      // The lower chord is inset. Join each bay to it instead of burying
      // the upper end of the diagonal inside the tapered skirt.
      for (const start of [2.5, 8]) {
        const run = start === 8 ? 4 : 5.5;
        const drop = Math.hypot(2.18, 1.15);
        box(s * (start + run / 2), -1.58, -0.56, Math.hypot(run, drop), 0.17, 0.19,
          steel, -s * Math.atan2(drop, run), 0.485);
      }
      for (const offset of [2.5, 8]) {
        box(s * offset, -1.5, -0.51, 0.38, 2.1, 0.25, enamel, 0, 0.45);
      }
    }
    // Oil cooler under each flat, with a recessed louvre grille.
    box(0, -1.52, -0.42, 4.4, 1.65, 1.12, steel);
    box(0, -1.53, 0.17, 3.9, 1.24, 0.1, recess);
    if (!low) {
      for (let j = 0; j < 5; j++) box(0, -1.97 + j * 0.22, 0.26, 3.8, 0.065, 0.16, steel, 0, 0.32);
      for (const s of [-1, 1]) box(s * 2.09, -1.54, 0.17, 0.14, 1.52, 0.1, oxide);
    }
  }
  const { platformWidth: w, platformDepth: d, platformY: y } = booth;
  for (let i = 0; i < 4; i++) {
    at(i * Math.PI / 2, radius + booth.gapDistance + booth.rampLength + d / 2, y);
    box(0, -0.18, -d / 2, w, 0.13, 0.13, steel);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.4);
      for (const z of [d / 2 - 0.4, -d / 2 + 0.4]) {
        // Cast shoulder tapers into the leg. Keep the seal below its lip.
        loft([[-0.99, 0.34], [-0.77, 0.44], [-0.3, 0.44]].map(([h, r]) => [
          [x - r, h, z - r], [x + r, h, z - r], [x + r, h, z + r], [x - r, h, z + r],
        ]), layer => layer === 0 ? recess : steel);
        box(x, -1.06, z, 0.76, 0.16, 0.76, oxide);
        box(x, -y - 3.9, z, 0.72, 1.2, 0.72, steel);
      }
      beam(x, -2.55, x * 0.53, -0.34, -d / 2 + 0.38, 0.19, enamel);
      box(s * w * 0.3, 0, -d / 2 - 0.015, 1.55, 0.32, 0.08, enamel);
      for (let j = 0; j <= i; j++) {
        // Painted on the plate. No back or side faces on these marks.
        const u = s * (1.65 + j * 0.27), z = -d / 2 - 0.059;
        const a = [u - 0.12, -0.15, z], b = [u - 0.02, 0.15, z];
        const c = [u + 0.12, 0.15, z], e = [u + 0.02, -0.15, z];
        face(a, b, c, recess);
        face(a, c, e, recess);
      }
    }
  }
  return finish();
}

// Keep the roof equipment with the canopy when it blocks the chase camera.
export function buildBoothRoofEquipment({ platformWidth: w, platformDepth: d }) {
  const { box, finish } = batch();
  const steel = 0x8495a6;
  box(0, 0.1, -1.78, w * 0.98, 0.14, 0.17, 0xe0d5b6);
  for (const s of [-1, 1]) {
    box(s * (w / 2 - 0.4), 0.16, 0.22, 0.19, 0.2, d * 0.8, 0xc56631);
  }
  // Sloped solar laminates with pale aluminium mullions.
  for (let j = -2; j <= 2; j++) {
    box(j * 1.04, 0.39, -0.28, 1, 0.09, 2.05, 0x475581, 0, -0.23);
    box(j * 1.04 + 0.5, 0.42, -0.28, 0.04, 0.08, 2.05, steel, 0, -0.23);
  }
  box(0, 0.34, 0.69, 5.28, 0.54, 0.15, steel);
  return finish();
}

// A shelf of columnar basalt. The tilted bedding planes continue across the
// fractures. Coarse steps break the skyline, smaller falls collect at the foot.
function headland(coast, rand, width, height, profile, low, offset) {
  const count = low ? 5 : 7;
  const rock = [0x1f1427, 0x301b30, 0x51263a, 0x8b4245];
  const sunX = Math.sin(offset), sunZ = Math.cos(offset);
  function column(x, z, r, h, tilt) {
    const outline = Array.from({ length: count }, (_, j) => {
      const a = (j + rand() * 0.38) * 2 * Math.PI / count;
      return [Math.cos(a) * r, Math.sin(a) * r * 0.72, rand() - 0.5];
    });
    const rings = [[-3, 1.35], [h * 0.24, 1.05], [h * 0.73, 0.94], [h, 0.55]];
    if (low) rings.splice(1, 1);
    coast.loft(rings.map(([y, scale]) => outline.map(([u, v, split]) =>
      [x + u * scale + tilt * y, y + (y > 0 ? u * 0.19 + split * y * 0.34 : 0), z + v * scale])),
    (layer, j) => {
      const [x0, z0] = outline[j], [x1, z1] = outline[(j + 1) % count];
      const facing = ((z1 - z0) * sunX - (x1 - x0) * sunZ) / Math.hypot(x1 - x0, z1 - z0);
      return rock[(layer >= rings.length - 2 ? 1 : 0) + (facing > 0.65 ? 2 : facing > 0 ? 1 : 0)];
    });
  }
  const pitch = width / (profile.length - 1);
  const tilt = rand() * 0.34 - 0.17;
  profile.forEach((h, i) => {
    const x = i * pitch - width / 2;
    column(x, rand() * 7, pitch * (0.68 + rand() * 0.24), h * height, tilt);
    if (!low && i % 2) column(x - pitch * 0.45, -pitch * 0.6, pitch * 0.64, h * height * 0.32, tilt);
  });
}

const iron = 0x241c30, paint = 0x984635, concrete = 0x705263, glass = 0xffbc74;

// A single luffing crane. The cable runs from the backstay over the head
// sheave to the boom tip. Keep the hook over open water beside the quay.
function cargoPier({ box, beam, face }, low) {
  box(-9, 3.5, 0, 54, 2.3, 11, iron);
  box(-9, 4.7, 0, 55, 0.48, 11.5, concrete);
  for (let i = -34; i <= 16; i += 5) box(i, 0.6, -4, 1.4, 5.6, 1.8, iron);
  for (const s of [-1, 1]) beam(5 + 6 * s, 4.7, 5 + 2 * s, 13, -2, 1.8, iron);
  box(5, 13, -2, 10, 1.4, 5, concrete);
  box(2, 15.4, -2, 12, 3.7, 4.7, paint);
  box(-3.5, 15.4, -2, 4, 4.4, 5, iron);
  box(8.3, 16, -3.4, 3.9, 4.4, 3.5, iron);
  box(8.3, 16.8, -5.2, 3.2, 1.6, 0.2, glass);
  // The pier is always viewed from inland. Flat details face local -Z and
  // stay in the coast batch, including on Low.
  function panel(x, y, z, w, h, color) {
    const a = [x, y, z], b = [x, y + h, z];
    const c = [x + w, y + h, z], d = [x + w, y, z];
    face(a, b, c, color);
    face(a, c, d, color);
  }
  panel(-2, 13.6, -4.58, 8.2, 0.42, 0xe08c50);
  panel(6.1, 18.05, -5.45, 4.5, 0.35, 0xb26544);
  panel(8.05, 15.9, -5.38, 0.32, 1.85, iron);
  panel(-5.4, 16.4, -4.65, 3.8, 0.46, 0xd99458);
  for (let i = 0; i < 5; i++) panel(-0.9 + i * 0.74, 15, -4.46, 0.39, 1.62, iron);
  for (let i = 0; i < 6; i++) {
    panel(-30.5 + i * 4, 9.88, -4.3, 3.3, 0.33, paint);
    panel(-30.5 + i * 4, 5.2, -4.3, 0.35, 4.6, 0xb16d49);
  }
  // Cable drums and a cross-braced travelling carriage.
  beam(-0.3, 5, 6.6, 12.4, -3, 0.52, paint);
  beam(10.8, 5, 3.4, 12.4, -3, 0.48, paint);
  box(3, 27, -2, 1.8, 1.8, 1.2, paint, Math.PI / 4);
  box(34, 23.7, -2, 1.6, 1.6, 1, iron, Math.PI / 4);
  beam(0, 17, 3, 27, -2, 0.78, iron);
  beam(6, 17, 3, 27, -2, 0.78, iron);
  beam(-4, 17, 3, 27, -2, 0.23, iron);
  beam(3, 27, 34, 24, -2, 0.22, iron);
  beam(8, 14, 34, 23, -2, 0.68, paint);
  beam(8, 17, 34, 24, -2, 0.44, iron);
  const spans = low ? 6 : 12;
  for (let i = 0; i < spans; i++) {
    const a = i / spans, b = (i + 1) / spans;
    beam(8 + 26 * a, i % 2 ? 17 + 7 * a : 14 + 9 * a,
      8 + 26 * b, i % 2 ? 14 + 9 * b : 17 + 7 * b, -2, 0.29, iron);
  }
  for (const x of [33.4, 34]) box(x, 16.5, -2, 0.15, 14, 0.16, iron);
  box(33.7, 9.5, -2, 1.65, 1.6, 1, paint);
  box(33.7, 8.4, -2, 4.5, 0.65, 1, iron);
  if (!low) {
    for (const x of [32, 33.4, 34.8]) panel(x, 8.17, -2.58, 0.66, 0.48, glass);
    for (const x of [-28, -22, -16, -10]) panel(x, 5.2, -4.36, 0.75, 1.12, 0xd78b50);
  }
  // Freight shed, stepped loading doors and clerestory.
  box(-19, 8.4, 0, 25, 7, 8, concrete);
  box(-19, 12, 0, 27, 0.5, 9, iron);
  box(-23, 13, 0, 14, 1.6, 5, paint);
  for (let i = -29; i <= -9; i += 4) {
    box(i, 7.3, -4, 3.15, 4.9, 0.4, iron);
    box(i, 10.7, -4, 2.9, 0.64, 0.3, glass);
  }
}

// A low power intake at the foot of the cliff. The service trestle leads
// toward the city and leaves an uninterrupted stretch of sea to the west.
function intake({ box, loft, beam }, low) {
  const n = low ? 8 : 12;
  for (const [x, h, r] of [[-9, 13, 6], [1, 10, 4.4]]) {
    const profile = [[-3, 1.1], [3, 1], [h - 2.4, 1], [h - 1, 1], [h, 0.78]];
    loft(profile.map(([y, radius]) => Array.from({ length: n }, (_, i) => {
      const a = i * Math.PI * 2 / n;
      return [x + Math.cos(a) * r * radius, y, Math.sin(a) * r * radius];
    })), (layer, j) => layer === 2 ? paint : j < n * 0.7 ? iron : concrete);
  }
  // The trestle bends into the rock shelf instead of ending in the channel.
  box(21, 4, 0, 62, 1.35, 3, iron);
  box(50.5, 4, 29, 3, 1.35, 55, iron);
  for (let z = 2; z < 54; z += 10) box(50.5, 0, z, 2.4, 7.3, 1.3, iron);
  for (let i = 8; i < 52; i += 8) {
    box(i, 0, 0, 1.2, 7.3, 2.4, iron);
    if (!low) beam(i, 0, i + 3, 3.5, 0, 0.52, iron);
  }
  box(12, 7, 0, 9, 5, 6, paint);
  box(12, 9.6, 0, 10, 0.45, 7, iron);
  box(12, 8.1, -3, 7.7, 0.9, 0.3, glass);
  box(10, 13, 0, 0.4, 7, 0.4, iron);
  box(10, 16.6, 0, 0.58, 0.65, 0.58, glass);
}

export function buildSundialCoast(sun, waterY, low, rand) {
  const coast = batch();
  // Hand-placed skyline profiles leave gaps for the gate, turbine rotors,
  // basalt needles and lighthouse. Only the local joint shapes vary.
  for (const [offset, distance, width, height, profile] of [
    [-2.57, 238, 104, 31, [0.12, 0.32, 0.38, 0.61, 1, 0.95, 0.47, 0.16]],
    [-1.52, 232, 104, 19, [0.22, 0.92, 1, 0.87, 0.43, 0.21, 0.14]],
    [-0.68, 208, 48, 15, [0.1, 0.38, 0.33, 0.84, 1, 0.15]],
    [0.69, 199, 62, 13, [0.1, 0.29, 0.8, 1, 0.57, 0.18]],
    [1.83, 232, 152, 40, [0.09, 0.3, 0.46, 0.37, 0.74, 1, 0.97, 0.83, 0.32, 0.16]],
    [2.8, 269, 95, 16, [0.18, 0.8, 1, 0.44, 0.58, 0.33, 0.1]],
  ]) {
    coast.at(sun + offset, distance, waterY);
    headland(coast, rand, width, height, profile, low, offset);
  }
  coast.at(sun - 1.46, 170, waterY);
  cargoPier(coast, low);
  coast.at(sun + 2.04, 172, waterY);
  intake(coast, low);
  return coast.finish();
}
