import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

function paint(geometry, hex) {
  const rgb = new THREE.Color(hex);
  const colors = new Float32Array(geometry.getAttribute("position").count * 3);
  for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function oval(x, y, z, width, height, depth, hex) {
  return paint(new THREE.SphereGeometry(1, 8, 6).scale(width, height, depth).translate(x, y, z), hex);
}

function box(x, y, z, width, height, depth, hex) {
  return paint(new THREE.BoxGeometry(width, height, depth).translate(x, y, z), hex);
}

function rod(from, to, width, hex) {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const direction = end.clone().sub(start);
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  const midpoint = start.lerp(end, 0.5);
  return paint(new THREE.CylinderGeometry(width, width, direction.length(), 6)
    .applyQuaternion(rotation).translate(midpoint.x, midpoint.y, midpoint.z), hex);
}

function mergeParts(parts) {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

function batch(name, geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // * PERF-1 — all five of these props are 145–350 m out and rewrite their matrices every
  // * frame, so the per-frame computeBoundingSphere() (5 calls plus a throwaway 3-element array
  // * in each update) bought nothing: props that far out never leave the frustum and the test
  // * is per-object, not per-instance anyway. Same call the bird flock already makes.
  mesh.frustumCulled = false;
  return mesh;
}

function buildCanopy() {
  const panels = [0x2a9eae, 0x2a9eae, 0xf0bd47, 0xeb7132, 0xeb7132, 0xf0bd47, 0x2a9eae, 0x2a9eae];
  const sides = 10;
  const parts = [];
  for (const [cell, color] of panels.entries()) {
    const xyz = [];
    const uv = [];
    const faces = [];
    for (let row = 0; row <= 2; row++) {
      const x = ((cell + row * 0.5) / panels.length * 2 - 1) * 4.35;
      const tip = (x / 4.35) ** 2;
      const bulge = row === 1 ? 0.10 : 0;
      for (let i = 0; i < sides; i++) {
        const angle = i / sides * Math.PI * 2;
        xyz.push(x, 4.85 - 1.23 * tip + Math.sin(angle) * (0.40 + bulge),
          Math.cos(angle) * (1.52 - 0.24 * tip) - 0.43 * tip);
        uv.push(row * 0.5, i / sides);
        if (row > 0) {
          const here = row * sides + i;
          const next = row * sides + (i + 1) % sides;
          faces.push(here - sides, next, next - sides, here - sides, here, next);
        }
      }
    }
    for (let i = 1; i < sides - 1; i++) {
      if (cell === 0) faces.push(0, i, i + 1);
      if (cell === panels.length - 1) faces.push(2 * sides, 2 * sides + i + 1, 2 * sides + i);
    }
    const panel = new THREE.BufferGeometry();
    panel.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    panel.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    panel.setIndex(faces);
    panel.computeVertexNormals();
    parts.push(paint(panel, color));
  }
  for (const side of [-1, 1]) {
    for (const z of [-1.1, 0, 1.05]) {
      parts.push(rod([side * 0.31, 0, 0.05], [side * 2.9, 4.22, z], 0.025, 0xd2c9ae));
    }
  }
  return mergeParts(parts);
}

function createJumpers(material, riverX, waterY) {
  const group = new THREE.Group();
  const suit = 0x283747;
  const bodyGeo = mergeParts([
    oval(0, 1.10, 0, 0.24, 0.37, 0.15, suit),
    oval(0, 1.14, -0.17, 0.21, 0.30, 0.14, 0xde6431),
    oval(0, 1.10, 0, 0.255, 0.09, 0.17, 0xf5b547),
    oval(0, 1.66, 0.03, 0.165, 0.14, 0.15, 0xffd668),
    oval(0, 1.62, 0.03, 0.15, 0.17, 0.14, 0xe6ae5e),
    box(0, 1.60, 0.16, 0.22, 0.060, 0.08, 0x294354),
    ...[-1, 1].flatMap((side) => [
      rod([side * 0.15, 1.38, 0.06], [side * 0.10, 1.1, 0.14], 0.045, 0xeac287),
      rod([side * 0.13, 0.87, 0], [side * 0.16, 0.47, 0.12], 0.105, suit),
      rod([side * 0.16, 0.47, 0.12], [side * 0.15, 0.17, -0.06], 0.087, suit),
      oval(side * 0.15, 0.10, 0.02, 0.10, 0.08, 0.18, 0x343137),
      rod([side * 0.20, 1.32, 0], [side * 0.41, 1.36, 0.1], 0.087, 0xe77536),
      rod([side * 0.41, 1.36, 0.10], [side * 0.31, 1.59, 0.13], 0.061, 0xd7a181),
    ]),
  ]);
  // Give each jumper their own exit time and a slightly different glide line to the bank.
  const flights = [
    { delay: 0, launchZ: 71, touchdownZ: 181, tint: 0xffffff },
    { delay: 3.7, launchZ: 72, touchdownZ: 204, tint: 0xffcf97 },
    { delay: 7.5, launchZ: 70, touchdownZ: 158, tint: 0xa4f1ff },
  ].map((flight) => ({
    ...flight,
    touchdownX: riverX(flight.touchdownZ) - 15,
  }));
  const bodies = batch("slickrock-base-jumpers", bodyGeo, material, flights.length);
  const canopies = batch("slickrock-base-canopies", buildCanopy(), material, flights.length);
  group.add(bodies, canopies);

  const freefallTime = 2;
  const glideTime = 21;
  const landingTime = freefallTime + glideTime;
  const flyer = new THREE.Object3D();
  const attachment = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();

  function update(t) {
    let bodyCount = 0;
    let canopyCount = 0;
    for (const flight of flights) {
      const elapsed = THREE.MathUtils.euclideanModulo(t + 5 - flight.delay, 32) - 1.8;
      // * JUMPER-PRELAUNCH-1 — elapsed < 0 is the 1.8 s of each 32 s loop before the exit. Every
      // * term is clamped there, so the jumper drew rigid and motionless in mid-air with the
      // * canopy shut: always true at t = 0 for one flight, permanently true under reduced motion.
      // * The exit is the first honest frame; nothing is drawn before it.
      if (elapsed < 0 || elapsed >= landingTime + 1.7) continue;
      const fall = THREE.MathUtils.clamp(elapsed / freefallTime, 0, 1);
      const glide = THREE.MathUtils.clamp((elapsed - freefallTime) / glideTime, 0, 1);
      const glideX = glide * (1 + 1.30 * (1 - glide) ** 2);
      const glideZ = glide * (0.18 + 0.82 * glide);
      const descent = glide + 0.08 * Math.sin(Math.PI * glide);
      const dx = flight.touchdownX - 144;
      const dz = flight.touchdownZ - flight.launchZ - 7;
      flyer.position.set(
        THREE.MathUtils.lerp(160.5, 144, fall) + dx * glideX,
        THREE.MathUtils.lerp(-9.65, -24.2, fall * fall) + 1.3 * Math.sin(Math.PI * fall) + (waterY + 1.42 + 24.2) * descent,
        flight.launchZ + 7 * fall + dz * glideZ,
      );
      const opened = THREE.MathUtils.smoothstep(elapsed, freefallTime, freefallTime + 0.85);
      const glideHeading = Math.atan2(dx * (1 + 1.30 * (1 - glide) * (1 - 3 * glide)), dz * (0.18 + 1.64 * glide));
      flyer.rotation.set(0, THREE.MathUtils.lerp(-1.17, glideHeading, opened),
        Math.sin(glide * 12) * Math.sin(glide * Math.PI) * 0.12);
      flyer.updateMatrix();

      const dive = THREE.MathUtils.smoothstep(fall, 0, 0.32) * (1 - opened) * 0.9;
      matrix.makeRotationX(dive).premultiply(flyer.matrix);
      bodies.setMatrixAt(bodyCount++, matrix);

      const folded = THREE.MathUtils.smoothstep(elapsed, landingTime, landingTime + 1.3);
      const inflated = opened * (1 - folded);
      if (inflated === 0) continue;
      attachment.position.set(0, 1.59, 0.08);
      attachment.scale.set(inflated, 0.2 + 0.8 * inflated, inflated);
      attachment.updateMatrix();
      canopies.setMatrixAt(canopyCount, matrix.multiplyMatrices(flyer.matrix, attachment.matrix));
      canopies.setColorAt(canopyCount++, tint.setHex(flight.tint));
    }
    bodies.count = bodyCount;
    canopies.count = canopyCount;
    bodies.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  }

  return { group, update };
}

function createRafts(material, riverX, waterY, routeEndZ) {
  const group = new THREE.Group();
  const flotilla = [
    { gap: 0, drift: 0, color: 0xdf6b28 },
    { gap: 26, drift: 0.9, color: 0xe5bb37 },
    // Third raft was a saturated violet, which read as a bath toy against the river. Faded
    // red keeps the three hulls distinguishable without leaving the raft palette.
    { gap: 55, drift: -0.9, color: 0xb14a35 },
  ];
  const outline = [[0, -2.62], [0.85, -2.31], [1.12, -1.33], [1.12, 1.33], [0.84, 2.42],
    [0, 2.72], [-0.84, 2.42], [-1.12, 1.33], [-1.12, -1.33], [-0.85, -2.31]];
  const tube = new THREE.CatmullRomCurve3(outline.map(([x, z]) => new THREE.Vector3(x, 0.18 + 0.10 * (z / 2.7) ** 2, z)), true);
  const hulls = batch("slickrock-river-rafts", mergeParts([
    paint(new THREE.TubeGeometry(tube, 40, 0.31, 8, true), 0xffffff),
    box(0, 0.31, -1.66, 2.02, 0.21, 0.36, 0xb6b6b6),
    box(0, 0.31, 0.14, 2.03, 0.22, 0.39, 0xb6b6b6),
    box(0, 0.31, 1.78, 1.71, 0.20, 0.38, 0xb6b6b6),
  ]), material, flotilla.length);
  const color = new THREE.Color();
  flotilla.forEach((raft, index) => hulls.setColorAt(index, color.setHex(raft.color)));
  const seats = [
    [-1, -1.35, 0xefd37b], [1, -0.78, 0x389995],
    [-1, 0.56, 0xd1bc5d], [1, 1.05, 0xb74e42],
  ];
  const parts = [
    oval(0, 0.045, 0, 1.11, 0.18, 2.55, 0x565055),
    oval(0, 0.53, -1.45, 0.36, 0.28, 0.43, 0x514d3b),
  ];
  // Keep the four bright vests readable from the rim. Seated paddlers
  // straddle the tubes and lean inward. Helmets share the shuttle's ochre.
  for (const [side, z, vest] of seats) {
    const x = side * .86;
    parts.push(
      rod([x, .55, z], [x * .54, .31, z + .46], .14, 0x313943),
      rod([x * .54, .31, z + .46], [x * .48, .16, z + .69], .11, 0x372e2c),
      oval(x * .49, .15, z + .72, .12, .09, .19, 0x302a27),
      oval(x, .61, z, .24, .18, .21, 0x303642),
      oval(x, .92, z, .27, .33, .20, vest),
      oval(x, .86, z, .277, .056, .21, 0x354048),
      oval(x, 1.30, z + .07, .155, .18, .145, 0xab7152),
      oval(x, 1.41, z + .06, .19, .124, .20, 0xffcf60),
      rod([x - .15, 1.31, z + .16], [x + .15, 1.31, z + .16], .051, 0x263944),
    );
  }
  // Split each wake into trailing foam rather than a solid white tail.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const spray = oval(0, 0, 0, .32 - .037 * i, .044, .97 - .09 * i, i < 2 ? 0xc0dfcd : 0x82a598);
      parts.push(spray.rotateY(-side * .19).translate(side * (1.27 + i * .28), -.055, -1.65 - i * 1.08));
    }
  }
  const crews = batch("slickrock-raft-crews", mergeParts(parts), material, flotilla.length);

  // Rotate both arms with the paddle about the outer shoulder. The mirrored
  // pair uses a half turn about Y, keeping both hands locked to the shaft.
  const paddleGeo = mergeParts([
    rod([.77, -1.20, 0], [-.32, .36, 0], .044, 0x493b34),
    oval(0, 0, 0, .16, .36, .051, 0xffc857).rotateZ(.61).translate(.70, -1.1, 0),
    rod([0, 0, 0], [.27, -.20, -.11], .095, 0x403d3a),
    rod([.27, -.20, -.11], [.19, -.37, 0], .081, 0xba8059),
    rod([-.39, 0, 0], [-.32, .36, 0], .078, 0xba8059),
    oval(.21, -.40, 0, .092, .092, .092, 0xbb815e),
    box(-.32, .36, 0, .22, .09, .085, 0x363031),
  ]);
  const paddles = batch("slickrock-raft-paddles", paddleGeo, material, flotilla.length * seats.length);
  group.add(hulls, crews, paddles);
  // * PERF-1 — hoisted out of update: this list only flags the three uploads once per frame.
  const raftMeshes = [hulls, crews, paddles];

  const raftPose = new THREE.Object3D();
  const paddlePose = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  const run = routeEndZ - 21;
  function update(t) {
    for (const [index, raft] of flotilla.entries()) {
      const z = THREE.MathUtils.euclideanModulo(run - 40 - raft.gap + t * 3.35, run * 2) - run;
      const heading = Math.atan2(riverX(z + 2) - riverX(z - 2), 4);
      const ripple = index * 1.63;
      const sway = Math.sin(t * 0.73 + ripple);
      const bob = Math.sin(t * 3.1 + ripple);
      raftPose.position.set(riverX(z) + raft.drift + sway * 0.62, waterY + 0.15 + bob * 0.045, z);
      raftPose.rotation.set(Math.sin(t * 2.7 + ripple) * 0.037, heading + sway * 0.08, bob * 0.047);
      raftPose.updateMatrix();
      hulls.setMatrixAt(index, raftPose.matrix);
      crews.setMatrixAt(index, raftPose.matrix);

      for (const [i, [side, seatZ]] of seats.entries()) {
        const beat = t * 3.0 + i * 0.81 + ripple;
        paddlePose.position.set(side * 1.05, 1.07, seatZ + .05);
        paddlePose.rotation.set(.54 * Math.sin(beat), side < 0 ? Math.PI : 0, side * .16 * Math.cos(beat), "XZY");
        paddlePose.updateMatrix();
        paddles.setMatrixAt(index * seats.length + i, matrix.multiplyMatrices(raftPose.matrix, paddlePose.matrix));
      }
    }
    for (const mesh of raftMeshes) mesh.instanceMatrix.needsUpdate = true;
  }

  return { group, update };
}

/** @param {{waterY: number, routeEndZ: number, riverX: (z: number) => number}} options */
export function createCanyonActivities({ riverX, waterY, routeEndZ }) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 });
  const jumpers = createJumpers(material, riverX, waterY);
  const rafts = createRafts(material, riverX, waterY, routeEndZ);
  const group = new THREE.Group();
  group.add(jumpers.group, rafts.group);
  let lastTime = NaN;
  return {
    group,
    material,
    update(t) {
      if (t === lastTime) return;
      lastTime = t;
      jumpers.update(t);
      rafts.update(t);
    },
  };
}
