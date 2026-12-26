import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The coast is only seen from the station. Local -Z faces the players.
// Keep the windows on that face and spend the saved triangles on the skyline.
export function buildSundialCityGeometry() {
  const steel = [], glass = [], beaconPositions = [];

  const facet = n => Math.sign(n) * (Math.abs(n) < 0.6 ? 0.33 : 0.5);

  // Broad front facets for the window banks, splayed sides to catch the key.
  // Map the same pane spacing up the shafts and across the short podiums.
  function tier(x, z, base, top, width, depth, taper = 1) {
    const height = top - base;
    const shell = new THREE.CylinderGeometry(1, 1, height, 8, 1, false, Math.PI / 8);
    const pos = shell.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const scale = pos.getY(i) > 0 ? taper : 1;
      pos.setX(i, facet(pos.getX(i)) * width * scale);
      pos.setZ(i, facet(pos.getZ(i)) * depth * scale);
    }
    // Eight facade tiles around a tower. The material's repeat wrap keeps
    // glazing at the same vertical pitch across adjacent setbacks.
    const uv = shell.attributes.uv;
    for (let i = 0; i < 18; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * height / 38);
    const flat = shell.toNonIndexed();
    flat.computeVertexNormals();
    steel.push(flat.translate(x, (base + top) / 2, z));
    shell.dispose();
  }

  function band(x, y, front, w, h = 1.35) {
    const pane = new THREE.PlaneGeometry(w, h);
    glass.push(pane.rotateY(Math.PI).translate(x, y, front - 0.12));
  }

  // Occupied floors repeat in pairs, grouped by riser. Leave unlit
  // mechanical floors between sections and under each overhang.
  function block(x, z, base, top, w, d, phase = 0) {
    tier(x, z, base, top, w, d);
    const front = z - d / 2;
    for (let y = base + 3; y < top - 3; y += 5, phase++) {
      if (phase % 5 === 0) continue;
      const side = phase % 4 < 2 ? -1 : 1;
      band(x + side * w * 0.17, y, front, w * 0.27);
      if (phase % 3 === 1) band(x - side * w * 0.17, y, front, w * 0.23);
    }
    band(x, top - 1.7, front, w * 0.61, 1.6);
  }

  function needle(x, z, base, h) {
    const mast = new THREE.CylinderGeometry(0.36, 1.55, h, 6);
    steel.push(mast.translate(x, base + h / 2, z));
    beaconPositions.push(x, base + h, z);
  }

  // The main observatory repeats the deck's dial in silhouette. The raised
  // outer gallery rests on two crossing spars through the instrument room.
  block(-2, 0, 0, 44, 29, 24);
  block(-2, 0, 44, 98, 21, 16, 2);
  band(-2, 71, -8, 1.1, 45);
  tier(-2, 0, 98, 104, 21, 16, 0.64);
  block(-2, 0, 104, 119, 13, 11);
  tier(-2, 0, 119, 124, 13, 11, 1.55);
  block(-2, 0, 124, 132, 20, 18);
  for (const angle of [0, Math.PI / 2]) {
    const arm = new THREE.BoxGeometry(36, 2.4, 2.4);
    steel.push(arm.rotateY(angle).translate(-2, 125, 0));
  }
  const dial = new THREE.TorusGeometry(18, 1.45, 4, 28);
  steel.push(dial.rotateX(Math.PI / 2).translate(-2, 125, 0));
  tier(-2, 0, 132, 141, 16, 14, 0.4);
  tier(-2, 0, 141, 147, 6, 6);
  needle(-2, 0, 147, 32.5);

  // Paired fins behind the western skybridge, with a slot of sky between.
  block(30, 7, 0, 65, 24, 17, 1);
  block(25, 7, 65, 94, 11, 14, 3);
  tier(25, 7, 94, 101, 11, 14, 0.45);
  needle(25, 7, 101, 15);
  tier(38, 7, 65, 80, 7, 12);
  tier(38, 7, 80, 84, 7, 12, 0.62);
  band(38, 73, 1, 1.8, 12);
  block(17, 2, 52, 57, 25, 4);

  // Eastern relay. A flared signal deck, an offset pair of antennae and
  // a long shadow under the cap distinguish it from the central dial.
  block(-35, 3, 0, 34, 26, 20, 4);
  block(-35, 3, 34, 88, 15, 14);
  tier(-35, 3, 88, 94, 15, 14, 1.65);
  block(-35, 3, 94, 102, 25, 19);
  tier(-35, 3, 102, 106, 28, 22, 0.56);
  tier(-35, 3, 106, 114, 12, 11, 0.67);
  needle(-36, 3, 114, 21);
  needle(-31, 3, 106, 14);
  block(-19, 0, 70, 76, 25, 5);
  block(-59, -6, 0, 63, 18, 16, 2);
  block(-63, -6, 63, 79, 10, 12);
  needle(-63, -6, 79, 11);
  block(-75, 1, 0, 43, 13, 14);

  // Lower quay in front of the towers. Separate wharves, tank farms,
  // an intake tower and a stepped ferry terminal leave open channels.
  block(59, -4, 0, 45, 20, 19);
  block(56, -4, 45, 57, 12, 12, 1);
  tier(56, -4, 57, 62, 12, 12, 0.55);
  needle(56, -4, 62, 12);
  for (const [x, w, y] of [[-67, 43, 15], [-27, 30, 20], [17, 33, 12], [61, 41, 16]]) {
    block(x, -21, -2, y, w, 14, 1);
    block(x + w * 0.14, -21, y, y + 7, w * 0.57, 10);
  }
  for (const [x, h] of [[-88, 22], [-97, 17], [83, 26], [92, 26], [101, 20]]) {
    tier(x, -7, -2, h, 8, 8);
    tier(x, -7, h, h + 3, 8, 8, 0.55);
    band(x, h - 2, -11, 5);
  }

  function merge(parts) {
    const triangles = parts.map(g => g.index ? g.toNonIndexed() : g);
    const result = mergeGeometries(triangles, false);
    for (const g of parts) if (g.index) g.dispose();
    for (const g of triangles) g.dispose();
    return result;
  }
  return { silhouetteGeo: merge(steel), windowGeo: merge(glass), beaconPositions };
}
