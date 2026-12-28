import * as THREE from "three";
import { RAPIER } from "../physics/rapierInstance.js";

export const NIGHT_BANK_TOE = Object.freeze({ x: 28, z: 8, radius: 14 });

// Distance to a 10 x 20 m deck with 2 m corner radii. Every approach
// meets the main roof at zero slope and rises to the same crest.
function heightAtVertex(u, v) {
  const { x, z, radius } = NIGHT_BANK_TOE;
  const d = Math.hypot(Math.max(0, x - u), Math.max(0, v - z));
  const t = Math.min(1, Math.max(0, (radius - d) / 12));
  const lip = Math.max(0, (u - 34.5) / 1.5);
  return (3 + 0.35 * lip * lip) * t * t;
}

// The mesh splits each half-metre cell along its outward diagonal.
// Interpolate its actual triangles for grip, shadows, decals and bot heights.
export function bankHeight(x, z) {
  const u = Math.abs(x), v = Math.abs(z);
  if (u <= 14 || u > 36 || v >= 22) return 0;
  const a = Math.min(35.5, Math.floor(u * 2) / 2), b = Math.floor(v * 2) / 2;
  const du = 2 * (u - a), dv = 2 * (v - b);
  const low = heightAtVertex(a, b);
  if (!du && !dv) return low;
  const high = heightAtVertex(a + .5, b + .5);
  return du > dv
    ? low * (1-du) + high * dv + heightAtVertex(a + .5, b) * (du-dv)
    : low * (1-dv) + high * du + heightAtVertex(a, b + .5) * (dv-du);
}

export function addNightShiftBanks(root, world, roof, fascia, steel, shadows,
  geometries, materials, bodies, handles, edgeHandles, surface, thickness) {
  function mesh(name, positions, coords, triangles, material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
    g.setIndex(triangles);
    g.computeVertexNormals();
    geometries.push(g);
    const m = new THREE.Mesh(g, material);
    m.name = "night-shift-" + name;
    m.receiveShadow = true;
    root.add(m);
    return m;
  }

  // Keep the grid dense only through the curved approaches. The flat
  // strips share each seam vertex with their neighbours, including corners.
  const xs = [], zs = [-36];
  for (let x = -36; x <= 36; x += .5) {
    if (Math.abs(x) >= 14 || x % 7 === 0) xs.push(x);
  }
  for (let z = -22; z <= 22; z += .5) zs.push(z);
  zs.push(36);
  const xyz = [], uv = [], indices = [];
  for (const z of zs) {
    for (const x of xs) {
      const i = xyz.length / 3;
      xyz.push(x, bankHeight(x, z), z);
      uv.push(.5 + x / 72, .5 - z / 72);
      if (x === -36 || z === -36) continue;
      const a = i - xs.length - 1;
      if ((x > 0) === (z > 0)) indices.push(a, i-1, i, a, i, a+1);
      else indices.push(a, i-1, a+1, a+1, i-1, i);
    }
  }
  const deck = mesh("deck", xyz, uv, indices, roof);
  shadows.addSurface(deck);

  // The outer skirt has no upward faces. It closes the full distance to
  // the tower, with low friction so an eliminated cart cannot hang on it.
  const skirt = [], sides = [];
  function sideStrip(points) {
    const start = skirt.length / 3;
    for (const [x,z] of points) {
      const i = skirt.length / 3;
      skirt.push(x, -thickness, z, x, bankHeight(x,z), z);
      if (i !== start) sides.push(i-2,i-1,i, i,i-1,i+1);
    }
  }
  for (const side of [-1,1]) {
    sideStrip(zs.map(z => [36*side, z*side]));
    sideStrip(xs.map(x => [-x*side, 36*side]));
  }
  if (world) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    bodies.push(body);
    const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED;
    const floor = RAPIER.ColliderDesc.trimesh(deck.geometry.attributes.position.array,
      new Uint32Array(indices), flags).setFriction(surface.friction)
      .setRestitution(surface.restitution).setRestitutionCombineRule(surface.restitutionCombineRule);
    handles.push(world.createCollider(floor, body).handle);
    const wall = RAPIER.ColliderDesc.trimesh(new Float32Array(skirt), new Uint32Array(sides), flags)
      .setFriction(.05).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(surface.restitution).setRestitutionCombineRule(surface.restitutionCombineRule);
    edgeHandles.push(world.createCollider(wall, body).handle);
  }

  for (const side of [-1, 1]) {
    const label = side < 0 ? "west-" : "east-";
    const wall = [], wallUV = [], ends = [];
    for (let row = 0; row <= 88; row++) {
      const z = row / 2 - 22;
      const h = bankHeight(36, z), k = row * 2;
      wall.push(side * 36, 0, z, side * 36, h, z);
      wallUV.push(z/6, 0, z/6, h/6);
      if (row && side > 0) ends.push(k-2,k-1,k, k,k-1,k+1);
      if (row && side < 0) ends.push(k-2,k,k-1, k,k+1,k-1);
    }
    mesh(label + "fascia", wall, wallUV, ends, fascia);
    // Inset steel coping, segmented edge lights and uphill chevrons. Subdivide
    // the markings at the same half-meter spacing as the riding surface.
    const color = side < 0 ? 0x35d9e8 : 0xa35cff;
    const neon = new THREE.MeshBasicMaterial({ color });
    neon.color.multiplyScalar(2.4);
    const paint = roof.clone();
    paint.color.set(color).multiplyScalar(1.65);
    paint.emissive.set(color).multiplyScalar(.24);
    materials.push(neon, paint);
    function trim(name, material, paths, lift) {
      const points = [], tex = [], faces = [];
      for (const [u, v, du, dv, width, depth] of paths) {
        const count = Math.ceil(Math.hypot(du, dv) * 2);
        for (let j = 0; j <= count; j++) {
          const i = points.length / 3;
          for (const k of [0, 1]) {
            const x = side * (u + du*j/count + k*width);
            const z = v + dv*j/count + k*depth;
            points.push(x, bankHeight(x, z) + lift, z);
            tex.push(.5 + x/72, .5 - z/72);
          }
          if (j) {
            if (side * (dv * width - du * depth) > 0) faces.push(i-2,i,i-1, i-1,i,i+1);
            else faces.push(i-2,i-1,i, i-1,i+1,i);
          }
        }
      }
      mesh(label + name, points, tex, faces, material);
    }
    const caps = [[26,-8,0,16,.32,0], [35.5,-17,0,34,.5,0]];
    const lights = [], arrows = [];
    for (let z = -16; z < 16; z += 2) lights.push([35.6,z,0,1.7,.12,0]);
    for (let z = -8; z < 8; z += 2) lights.push([26.1,z,0,1.65,.09,0]);
    for (const dir of [-1, 1]) {
      caps.push([28,dir*9.68,7.5,0,0,.32*dir]);
      for (let u = 28; u < 35; u += 2) lights.push([u,dir*9.8,1.5,0,0,.09*dir]);
      for (const u of [18,20,22]) {
        for (const v of [-5,0,5]) arrows.push([u,v+dir*1.6,1, -dir*1.6,.52,0]);
        for (const end of [-1,1]) arrows.push([31+dir*1.6,end*(36-u),-dir*1.6,-end,0,.52]);
      }
    }
    trim("coping", steel, caps, .013);
    trim("leds", neon, lights, .023);
    trim("arrows", paint, arrows, .011);
  }
}
