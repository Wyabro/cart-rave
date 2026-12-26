import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The two inside tire paths overlap on this narrow road. Loose red grit
// accumulates between them and on the shoulders where the grade meets sand.
export function buildRiverRoad(roadX, routeEndZ, roadY) {
  const positions = [], colors = [], uvs = [], faces = [], postMatrices = [];
  const profile = [
    // distance from center, height, dry color
    [0, 0.04, 0x494340],
    [0.81, 0.04, 0x77665a],
    [1.72, 0.04, 0x494442],
    [2.1, 0.04, 0x65594d],
    [2.36, 0.01, 0xb59472],
    [3.22, -0.55, 0x98684f],
  ];
  const half = profile.length - 1;
  const stride = 2 * half + 1;
  const stone = new THREE.Color(), dust = new THREE.Color(0xaa7b5a);
  const pose = new THREE.Object3D();
  // Four exposed bends get short rail runs in the existing timber post batch.
  const rails = [[-345, -305], [-135, -65], [180, 235], [280, 320]];
  const steps = Math.ceil(2 * routeEndZ / 5); // match the basin samples
  for (let i = 0; i <= steps; i++) {
    const z = THREE.MathUtils.lerp(-routeEndZ, routeEndZ, i / steps);
    const x = roadX(z);
    for (let j = -half; j <= half; j++) {
      const [width, rise, hex] = profile[Math.abs(j)];
      const drift = Math.sin(z * 0.071 + j) + 0.45 * Math.cos(z * 0.23 - j);
      const dx = Math.sign(j) * (width + 0.065 * drift);
      positions.push(x + dx, roadY + rise, z);
      stone.setHex(hex).lerp(dust, Math.max(0, drift) * 0.18)
        .multiplyScalar(0.96 + 0.08 * Math.cos(z * 0.33 + j * 1.5));
      colors.push(stone.r, stone.g, stone.b);
      uvs.push(0.5 + dx / 4.2, (z + routeEndZ) / 12);
      if (i && j > -half) {
        const k = i * stride + j + half;
        faces.push(k - stride - 1, k - 1, k - stride, k - stride, k - 1, k);
      }
    }

    const rail = rails.find(([from, to]) => z >= from && z <= to);
    if (!rail && i % 7 !== 0) continue;
    const dx = roadX(z + 5) - x;
    pose.rotation.y = Math.atan2(dx, 5);
    pose.position.set(x - 2.56, roadY + 0.22, z);
    pose.scale.set(0.34, 1.18, 0.34);
    pose.updateMatrix();
    postMatrices.push(pose.matrix.clone());
    if (rail && z < rail[1]) {
      pose.position.set(x - 2.56 + dx / 2, roadY + 0.57, z + 2.5);
      pose.scale.set(0.26, 0.34, Math.hypot(5, dx));
      pose.updateMatrix();
      postMatrices.push(pose.matrix.clone());
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  roadGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(faces);
  roadGeo.computeVertexNormals();
  return { roadGeo, postMatrices };
}

// A river shuttle seen mainly from above. Keep the wheel openings clear
// around the existing 0.28 m wheels at z = ±0.95 in truck space.
export function buildPickupBody(paintVertexColor) {
  const parts = [];
  const oxide = 0xa8452c, cream = 0xdfd6c2, iron = 0x342d2b;
  function box(x, y, z, w, h, d, color, pitch = 0) {
    parts.push(paintVertexColor(new THREE.BoxGeometry(w, h, d)
      .rotateX(pitch).translate(x, y, z), color));
  }
  box(0, 0.39, 0, 1.14, 0.38, 3.1, iron);
  box(0, 0.44, 0, 1.44, 0.36, 1.28, oxide);
  box(0, 0.64, 0, 1.44, 0.12, 3.2, oxide);
  box(0, 0.77, 0.64, 1.44, 0.16, 1.92, oxide);
  box(0, 0.71, -0.94, 1.26, 0.04, 1.22, 0x49352d);
  box(0, 0.78, -1.55, 1.44, 0.2, 0.1, oxide);
  box(0, 0.63, 1.6, 1.06, 0.22, 0.05, iron);
  for (const sign of [-1, 1]) {
    box(0, 0.44, sign * 1.43, 1.44, 0.36, 0.34, oxide);
    box(0, 0.34, sign * 1.59, 1.48, 0.14, 0.16, 0x998d78);
    box(sign * 0.66, 0.78, -0.91, 0.12, 0.2, 1.2, oxide);
    box(sign * 0.59, 0.69, 1.6, 0.19, 0.16, 0.06, cream);
    box(sign * 0.62, 1.05, -0.25, 0.12, 0.45, 0.15, cream);
    box(sign * 0.62, 1.05, 0.82, 0.11, 0.48, 0.09, cream, -0.46);
  }
  const glass = new THREE.BoxGeometry(1.24, 0.44, 1.2);
  const points = glass.attributes.position;
  for (let i = 0; i < points.count; i++) {
    if (points.getY(i) > 0 && points.getZ(i) > 0) points.setZ(i, 0.38);
  }
  glass.computeVertexNormals();
  parts.push(paintVertexColor(glass.translate(0, 1.05, 0.33), 0x273f49));
  box(0, 1.28, 0.21, 1.39, 0.1, 1.13, cream);

  // Upswept bow and stern sit clear of the roof. The two dark straps wrap
  // over the hull on the same stations as the padded rack crossbars.
  const hull = new THREE.SphereGeometry(1, 10, 12).rotateX(Math.PI / 2);
  const shell = hull.attributes.position;
  for (let i = 0; i < shell.count; i++) {
    const t = shell.getZ(i);
    shell.setXYZ(i, 0.33 * shell.getX(i) * (1 - 0.54 * t * t),
      1.53 + 0.145 * shell.getY(i) + 0.11 * t * t, 1.46 * t - 0.12);
  }
  hull.computeVertexNormals();
  parts.push(paintVertexColor(hull, 0xd69030));
  parts.push(paintVertexColor(new THREE.SphereGeometry(1, 8, 4)
    .scale(0.22, 0.04, 0.37).translate(0, 1.66, -0.12), iron));
  for (const z of [-0.59, 0.35]) {
    if (z < 0) {
      for (const sign of [-1, 1]) box(sign * 0.65, 1.1, z, 0.09, 0.51, 0.09, iron);
    }
    box(0, 1.375, z, 1.4, 0.1, 0.11, iron);
    parts.push(paintVertexColor(new THREE.CylinderGeometry(1, 1, 0.1, 10, 1, true)
      .rotateX(Math.PI / 2).scale(0.31, 0.17, 1).translate(0, 1.54, z), iron));
  }
  const body = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return body;
}
