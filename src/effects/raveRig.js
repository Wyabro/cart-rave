// The lamp rail hangs from the eight upper-rim masts. Its four diagonal
// bearers meet the jumbotron chain motors and central spine from billboard.js.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CART_COLORS } from "../../shared/palette.js";

const RAIL_DROP = 2.88;

/** The yoke stays upright as the barrel pivots about its axle. */
export function buildLampCarriage() {
  const parts = [
    new THREE.CylinderGeometry(0.12, 0.12, 2.04, 8).rotateZ(Math.PI / 2),
    new THREE.BoxGeometry(2.04, 0.2, 0.34).translate(0, 1.95, 0),
    new THREE.CylinderGeometry(0.21, 0.21, 0.52, 8).translate(0, 2.3, 0),
    new THREE.BoxGeometry(1.22, 0.32, 0.73).translate(0, RAIL_DROP - 0.25, 0),
  ];
  for (const x of [-0.94, 0.94]) {
    parts.push(new THREE.BoxGeometry(0.16, 2, 0.28).translate(x, 0.96, 0));
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

/** One static draw, including the colored splice plates and mast stays. */
export function buildLampRail(radius, lampY, mastRadius, hullTex) {
  const lower = lampY + RAIL_DROP;
  const upper = lower + 0.92;
  const parts = [];
  const steel = new THREE.Color(0x9da4c9);
  // Bake the cool upper edge and shadowed underside into the plated hull
  // texture. Avoid extra real lights or a material per bank of splice plates.
  function add(geometry, tint = steel, gain = 1) {
    const normals = geometry.getAttribute("normal");
    const colors = new THREE.BufferAttribute(new Float32Array(normals.count * 3), 3);
    for (let i = 0; i < normals.count; i++) {
      const fill = gain * (1 + 0.5 * normals.getY(i) - 0.2 * normals.getX(i));
      colors.setXYZ(i, tint.r * fill, tint.g * fill, tint.b * fill);
    }
    geometry.setAttribute("color", colors);
    parts.push(geometry);
  }
  const at = (angle, y, r = radius) => new THREE.Vector3(r * Math.cos(angle), y, r * Math.sin(angle));
  const up = new THREE.Vector3(0, 1, 0);
  function strut(from, to, width) {
    const dir = to.clone().sub(from);
    const mid = from.clone().lerp(to, 0.5);
    const bar = new THREE.BoxGeometry(width, dir.length(), width);
    bar.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
    add(bar.translate(mid.x, mid.y, mid.z));
  }

  // Closed rolled sections, braced like the booth towers. The running shoe
  // overlaps the lower tube even at the midpoint of a chord.
  for (const [y, size] of [[lower, 0.18], [upper, 0.11]]) {
    const rail = new THREE.TorusGeometry(radius, size, 6, 96);
    const uv = rail.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 24);
    add(rail.rotateX(Math.PI / 2).translate(0, y, 0), steel, 2);
  }
  const step = Math.PI / 48;
  for (let i = 0; i < 96; i += 2) {
    const top = at(i * step, upper);
    for (const side of [-1, 1]) strut(top, at((i + side) * step, lower), 0.09);
  }
  const blue = new THREE.Color(CART_COLORS.blue.hex);
  const pink = new THREE.Color(CART_COLORS.pink.hex);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    const plate = (w, h, d, offset) => new THREE.BoxGeometry(d, h, w)
      .translate(radius, (lower + upper) / 2 + offset, 0).rotateY(-a);
    add(plate(1.4, 1.1, 0.48, 0));
    add(plate(1.06, 0.15, 0.51, -0.23), i % 2 ? blue : pink, 7);
    if (i % 2) {
      // Clamp below the laser head, not through the emitter.
      strut(at(a, upper), at(a, 48.8, mastRadius), 0.14);
      add(new THREE.BoxGeometry(0.86, 0.38, 0.86)
        .translate(mastRadius, 48.8, 0).rotateY(-a));
    } else if (i % 4 === 2) {
      const motor = at(a, 31.3, 5.1 * Math.SQRT2);
      strut(at(a, upper), motor, 0.25);
      strut(motor, new THREE.Vector3(0, 31, 0), 0.27);
      add(new THREE.BoxGeometry(0.95, 0.64, 0.95).translate(motor.x, motor.y, motor.z));
    } else {
      // Front booth pick points, just outboard of the four corner lights.
      for (const side of [-1, 1]) {
        const eye = new THREE.Vector3(28.4, 10.26, side * 3.18).applyAxisAngle(up, -a);
        strut(at(a + side * Math.PI / 16, upper), eye, 0.105);
      }
    }
  }
  add(new THREE.CylinderGeometry(0.74, 0.74, 0.62, 12).translate(0, 31, 0));
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const rail = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: hullTex, vertexColors: true }));
  rail.name = "classicLampRail";
  return rail;
}
