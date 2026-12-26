import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
  return { at, box, beam, face, loft, finish, frame };
}

function chamferedSection(y, a, cut) {
  const b = a * cut;
  return [[-a, y, -b], [-b, y, -a], [b, y, -a], [a, y, -b],
    [a, y, b], [b, y, a], [-b, y, a], [-a, y, b]];
}

// Cast splash guards around the original square piles. Heights are relative
// to the pile centre. The skirt has a broader shoulder than the launch bays.
export function buildSundialPile(height, corner) {
  const { loft, box, finish } = batch();
  const r = corner ? 0.75 : 0.25;
  const half = height / 2;
  const steel = 0x687888, enamel = 0xf4deb0, oxide = 0xf17c32, seal = 0x283240;
  const bands = corner ? [
    [-half, 0.8, seal], [-1.43, 0.8, steel], [-1.22, 1.06, steel], [-1.1, 1.14, oxide],
    [-0.77, 1.14, seal], [-0.70, 1.10, enamel], [-0.62, 1.10, steel],
    [-0.02, 1.02, seal], [0.30, 0.83, steel], [0.55, 0.83, oxide],
    [0.72, 1.22, steel], [1.39, 1.22, enamel], [1.49, 1.24, steel], [half, r, steel],
  ] : [
    [-half, 0.3, seal], [-3.64, 0.3, steel], [-3.42, 0.47, steel], [-3.28, 0.5, oxide],
    [-2.87, 0.5, enamel], [-2.73, 0.5, steel], [-2.05, 0.46, seal],
    [-1.75, 0.32, steel], [-1.69, 0.32, steel], [-1.63, r, steel], [half, r, steel],
  ];
  loft(bands.map(([y, a]) => chamferedSection(y, a, a === r ? 0.92 : 0.56)),
    (layer, j) => layer === 0 && j % 2 ? steel : bands[layer][2]);
  if (corner) {
    // Seal the V where the two inclined skirt faces meet at the corner.
    box(1.13, 1.94, 0, 0.46, 1.04, 1.5, oxide);
    box(1.37, 1.9, 0, 0.08, 0.76, 1.31, seal);
    for (const z of [-0.44, 0, 0.44]) box(1.43, 1.9, z, 0.1, 0.65, 0.18, enamel, 0, -0.31);
    box(1.16, 2.42, 0, 0.54, 0.17, 1.62, enamel);
    // Vertical rubbing strips stop just short of the salt line.
    for (const z of [-0.4, 0.4]) box(1.06, -0.25, z, 0.13, 1.65, 0.15, seal);
  }
  return finish();
}

// Exposed edges catch salt and light. Recessed openings and the undersides of
// beams stay dark. All service equipment sits below the lip or on the canopy.
export function buildStationServices(radius, booth, low, stock = {}) {
  const { at, box, beam, face, loft, finish, frame } = batch();
  const steel = 0x8495a6, enamel = 0xe0d5b6, oxide = 0xc56631, recess = 0x293245;
  // The deep caissons show through the station on a low fall. A broad
  // flared cap and a faded boot stripe carry the outer pile profile inward.
  for (let i = 0; i < 4; i++) {
    at(Math.PI / 8 + i * Math.PI / 2, 15, 0);
    const colors = [recess, 0x995037, 0x514b57, steel, recess, steel];
    loft([[-8, 2.6], [-4.97, 2.6], [-4.55, 2.6], [-3.03, 2.42], [-2.53, 3.22], [-0.55, 3.22]]
      .map(([y, a]) => chamferedSection(y, a, 0.67)), layer => colors[layer]);
  }
  const span = radius * Math.tan(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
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
    // Four observation ports look out between the berths. Under the
    // launch gaps, alternate louvred air returns and split power units.
    const port = i % 2 === 1;
    box(0, -1.52, -0.42, 4.4, 1.65, 1.12, port ? enamel : steel);
    box(0, -1.53, 0.17, 3.9, 1.24, 0.1, recess);
    if (port) {
      box(0, -1, 0.28, 4.14, 0.15, 0.5, oxide);
      box(0, -2.01, 0.28, 4.14, 0.17, 0.46, steel);
      if (!low) {
        for (const s of [-1, 1]) box(0.64 * s, -1.5, 0.31, 0.068, 1, 0.14, steel);
      }
    } else if (i % 4 === 0) {
      for (const s of [-1, 1]) {
        if (stock.panel) {
          // Keep the orange mounting plates and the original paired openings.
          box(0.94 * s, -1.55, 0.23, 1.76, 1.06, 0.04, oxide);
          for (const dx of [-0.55, 0, 0.55]) {
            stock.panel(0.94 * s + dx, -1.55, 0.41, 0.34, 0.97, 0.49, -Math.PI / 2, null, frame);
          }
        } else {
          box(0.94 * s, -1.55, 0.23, 1.76, 1.06, 0.4, oxide);
          if (!low) box(1.54 * s, -1.55, 0.42, 0.18, 1.06, 0.15, enamel);
        }
      }
    } else if (!low) {
      if (stock.vent) {
        for (const x of [-1.26, 0, 1.26]) {
          stock.vent(x, -1.53, 0.37, 0.34, 1.12, 1.22, -Math.PI / 2, null, frame);
        }
      } else {
        for (let j = 0; j < 5; j++) box(0, -1.97 + j * 0.22, 0.26, 3.8, 0.065, 0.16, steel, 0, 0.32);
      }
      for (const s of [-1, 1]) box(s * 2.09, -1.54, 0.17, 0.14, 1.52, 0.1, oxide);
    }
    // Shallow ducts span the dark wedges under the rim lights.
    for (const s of [-1, 1]) {
      box(s * 5.23, -1.07, -0.14, 5.27, 0.52, 0.43, recess);
      if (!low) box(s * 5.23, -0.79, -0.07, 5.4, 0.1, 0.47, steel);
    }
  }
  const { platformWidth: w, platformDepth: d, platformY: y } = booth;
  for (let i = 0; i < 4; i++) {
    at(i * Math.PI / 2, radius + booth.gapDistance + booth.rampLength + d / 2, y);
    // Cranked launching sill. A deep, shaded header joins the two shoulders.
    box(0, -0.18, -d / 2, w, 0.13, 0.13, steel);
    box(0, -0.62, 0.37 - d / 2, w - 1.1, 0.75, 0.78, recess);
    box(0, -1.02, 0.27 - d / 2, w - 1.4, 0.15, 0.58, oxide);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.4);
      for (const z of [d / 2 - 0.4, -d / 2 + 0.4]) {
        // Cast shoulder tapers into the leg. Keep the seal below its lip.
        loft([[-0.99, 0.34], [-0.77, 0.44], [-0.3, 0.44]].map(([h, r]) => [
          [x - r, h, z - r], [x + r, h, z - r], [x + r, h, z + r], [x - r, h, z + r],
        ]), layer => layer === 0 ? recess : steel);
        box(x, -1.06, z, 0.76, 0.16, 0.76, oxide);
      }
      // Battery trays on the east/west launches, open ventilated outriggers
      // on the other two. Leave the water and the central X braces visible.
      const battery = i % 2 === 0;
      box(x, -0.72, 0, 0.72, 0.82, d - 1.2, battery ? steel : recess);
      if (battery) {
        for (const z of [-0.86, 0.86]) box(x, -1.26, z, 0.68, 0.47, 1.52, oxide);
      } else if (!low) {
        for (let j = -1; j <= 1; j++) box(x, -0.68 + j * 0.19, 0, 0.83, 0.086, 3.2, steel);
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
  const steel = 0x8495a6, ivory = 0xffe6ae, oxide = 0xf87525, recess = 0x24283c;
  // A folded instrument hood, with swept end plates following the solar rake.
  const edge = w * 0.49;
  box(0, 0.25, -1.99, 2 * edge, 0.83, 0.42, recess);
  box(0, 0.69, -2.03, 2 * edge + 0.12, 0.11, 0.56, ivory);
  box(0, -0.18, -2.04, 2 * edge, 0.11, 0.46, oxide);
  for (const s of [-1, 1]) {
    const x = s * (edge - 0.19);
    box(x, 0.26, -2.05, 0.48, 0.82, 0.51, oxide);
    box(x, 0.26, -0.03, 0.45, 0.71, d * 0.78, oxide, 0, 0.06);
    box(x, 0.66, -0.05, 0.51, 0.13, d * 0.79, ivory, 0, 0.06);
    box(x, 0.02, 1.94, 0.47, 0.43, 1.1, steel);
    for (const z of [-1.48, 1.28]) {
      box(x, 0.25 - z * 0.06, z, 0.53, 0.79, 0.11, recess, 0, 0.06);
    }
    // Reinforced cantilevers stay outboard of the launch opening.
    box(x, -0.68, 1.03, 0.32, 0.34, 2.8, ivory, 0, 0.49);
    box(x, -1.43, 2.17, 0.37, 2.87, 0.43, oxide);
    box(x, -1.40, 2.17, 0.39, 0.28, 0.46, ivory);
  }
  // The backs of the hoods are visible at the launch and on high jumps.
  box(0, 0.17, 2.28, 6.02, 0.52, 0.19, recess);
  box(0, 0.46, 2.28, 6.05, 0.09, 0.25, ivory);
  // Solar glass, fully clear of the pressed roof and supported along both edges.
  box(0, 0.49, -1.21, 5.28, 0.22, 0.19, steel);
  box(0, 0.66, 0.65, 5.28, 0.6, 0.2, steel);
  for (let j = -2; j <= 2; j++) {
    box(j * 1.04, 0.79, -0.28, 1, 0.09, 2.05, 0x3d507a, 0, -0.22);
    box(j * 1.04 + 0.5, 0.82, -0.28, 0.04, 0.08, 2.05, steel, 0, -0.22);
  }
  return finish();
}

// Backlit glass, enamel and inset work lamps share one mipmapped atlas.
// The roof faces ride with the camera-hidden hoods. The sill and hull stay put.
export function buildStationSigns(radius, booth, low) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = low ? 512 : 1024;
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width / 1024, canvas.height / 1024);
  const amber = "#ffb339", pearl = "#fff1ba", ink = "#282232";
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  rect(0, 0, 1024, 1024, ink);
  // Slotted setting sun cut by the shadow of the dial.
  function emblem(x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r, r);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.clip();
    rect(-1, -1, 2, 2, amber);
    for (let i = 0; i < 4; i++) rect(-1, i * 0.24, 2, 0.085, ink);
    ctx.beginPath();
    ctx.moveTo(-0.55, 0.06);
    ctx.lineTo(0.4, -1);
    ctx.lineTo(0.09, 0.06);
    ctx.fill();
    ctx.restore();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 113px Arial";
  ctx.fillStyle = pearl;
  ctx.fillText("SUNDIAL", 583, 72);
  emblem(233, 67, 53);
  for (let i = 0; i < 6; i++) {
    const h = i % 3 === 0 ? 35 : 18;
    for (const x of [31 + 22 * i, 993 - 22 * i]) rect(x, 68 - h / 2, 7, h, amber);
  }

  // Each number matches the stencil in its driving lane.
  for (let i = 0; i < 4; i++) {
    const y = 152 + i * 132;
    for (let x = 0; x < 2; x++) {
      const start = x ? 657 : 24;
      rect(start, y + 29, 343, 64, "#140f19");
      rect(start + 5, y + 37, 333, 47, "#a14f27");
      for (let j = 0; j < 8; j++) {
        rect(start + 10 + j * 41, y + 41, 36, 37, j === 2 + i ? amber : pearl);
      }
    }
    rect(404, y + 4, 216, 114, amber);
    ctx.font = "900 128px Arial";
    ctx.fillStyle = ink;
    ctx.fillText("0" + (i + 1), 512, y + 72);
    rect(416, y + 62, 192, 4, amber);
  }
  // Sectioned glass on the inspection gallery. Deep reveals, mullions and
  // reflected ceiling lights read as a single warm slit from the far side.
  for (let i = 0; i < 9; i++) {
    const x = i * 112 + 13;
    const pane = ctx.createLinearGradient(0, 697, 0, 818);
    pane.addColorStop(0, "#442638");
    pane.addColorStop(0.25, i % 4 === 0 ? "#925348" : "#f09a49");
    pane.addColorStop(1, "#361d2d");
    rect(x, 697, 101, 121, pane);
    rect(x + 12, 714, 76, 9, i % 4 === 0 ? "#a25032" : pearl);
    rect(x, 781, 101, 6, ink);
    rect(x + 7, 774, 35, 44, "#3e2631");
    rect(x + 58, 796, 31, 22, "#241a27");
  }
  rect(12, 852, 1000, 142, "#8d3b24");
  for (let i = 0; i < 28; i++) {
    const h = i % 7 === 0 ? 89 : 38;
    rect(36 + i * 35, 859, 10, h, "#ffc660");
  }
  rect(14, 960, 996, 17, pearl);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map });
  // Facing local +Z by default. Turn the inward faces through pi so the
  // wordmark and bay numerals read left to right from the cart.
  const panels = [];
  function plate(w, h, x, y, z, top, height, yaw, angle = 0, distance = 0) {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) {
      uv.setXY(i, 0.01 + 0.98 * uv.getX(i), 1 - (top + (1 - uv.getY(i)) * height) / 1024);
    }
    g.rotateY(yaw).translate(x, y, z + distance).rotateY(angle);
    panels.push(g);
  }
  function flush() {
    const merged = mergeGeometries(panels);
    for (const g of panels) g.dispose();
    panels.length = 0;
    return merged;
  }
  plate(5.92, 0.745, 0, 0.248, -2.21, 4, 126, Math.PI);
  for (const s of [-1, 1]) {
    plate(2.55, 0.37, s * (booth.platformWidth * 0.49 + 0.046), 0.26, -0.1, 846, 154, s * Math.PI / 2);
  }
  plate(5.76, 0.35, 0, 0.18, 2.39, 846, 154, 0);
  const roof = flush();
  for (let i = 0; i < 8; i++) {
    const yaw = Math.PI / 2 - i * Math.PI / 4;
    if (i % 2) plate(3.82, 0.88, 0, -1.5, 0.24, 689, 137, 0, yaw, radius);
    for (const s of [-1, 1]) {
      if (i % 4 === 0) plate(1.05, 0.42, s * 0.79, -1.51, 0.44, 844, 156, 0, yaw, radius);
      // Shorter glass packs on the shaded side of each launch.
      const bank = s === 1 || i % 2 ? 5.03 : 3.4;
      plate(bank, 0.38, s * 5.23, -1.08, 0.09, 689, 137, 0, yaw, radius);
    }
  }
  const bay = radius + booth.gapDistance + booth.rampLength;
  for (let i = 0; i < 4; i++) {
    const yaw = Math.PI / 2 - i * Math.PI / 2;
    if (i % 2 === 0) {
      for (const s of [-1, 1]) {
        plate(3.25, 0.52, s * (booth.platformWidth / 2 - 0.028), booth.platformY - 0.7,
          booth.platformDepth / 2, 689, 137, s * Math.PI / 2, yaw, bay);
      }
    }
    plate(5.19, 0.63, 0, booth.platformY - 0.62, -0.039, 152 + 132 * i, 122, Math.PI, yaw, bay);
  }
  return { map, material, roof, fixed: flush() };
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
