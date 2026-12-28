import * as THREE from "three";
import { RAPIER } from "../physics/rapierInstance.js";

// Distance from a rounded 10 x 20 m deck. The same curve wraps all three
// approaches, so corner cuts never meet a guard or a vertical end face.
export function bankHeight(x, z) {
  const u = Math.abs(x), v = Math.abs(z);
  if (u <= 14 || u > 36 || v >= 22) return 0;
  const d = Math.hypot(Math.max(0, 28 - u), Math.max(0, v - 8));
  const t = Math.min(1, Math.max(0, (14 - d) / 12));
  const lip = Math.max(0, (u - 34.5) / 1.5);
  return (3 + 0.35 * lip * lip) * t * t;
}

export function addNightShiftBanks(root, world, concrete, fascia, steel, shadows,
  geometries, materials, bodies, handles, surface) {
  for (const side of [-1, 1]) {
    const xyz = [], uv = [], indices = [], wall = [], wallUV = [], ends = [];
    const stride = 45;
    for (let row = 0; row <= 88; row++) {
      const z = row / 2 - 22;
      for (let col = 0; col < stride; col++) {
        const x = side * (14 + col / 2);
        const y = bankHeight(x, z);
        const i = xyz.length / 3;
        xyz.push(x, y, z);
        uv.push(x / 12, -z / 12);
        if (row && col && (y || xyz[i*3-2] || xyz[(i-stride)*3+1] || xyz[(i-stride)*3-2])) {
          const a = i - stride - 1;
          if (side > 0) indices.push(a, i-1, i, a, i, a+1);
          else indices.push(a, i, i-1, a, a+1, i);
        }
      }
      const h = bankHeight(36, z), k = row * 2;
      wall.push(side * 36, 0, z, side * 36, h, z);
      wallUV.push(z/6, 0, z/6, h/6);
      if (row && side > 0) ends.push(k-2,k-1,k, k,k-1,k+1);
      if (row && side < 0) ends.push(k-2,k,k-1, k,k+1,k-1);
    }
    const label = side < 0 ? "west" : "east";
    function mesh(name, positions, coords, triangles, material) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
      g.setIndex(triangles);
      g.computeVertexNormals();
      geometries.push(g);
      const m = new THREE.Mesh(g, material);
      m.name = "night-shift-" + label + "-" + name;
      root.add(m);
      return m;
    }
    const bank = mesh("bank", xyz, uv, indices, concrete);
    shadows.addSurface(bank);
    mesh("fascia", wall, wallUV, ends, fascia);
    // Inset steel coping, segmented edge lights and uphill chevrons. Subdivide
    // the markings at the same half-meter spacing as the riding surface.
    const color = side < 0 ? 0x35d9e8 : 0xa35cff;
    const neon = new THREE.MeshBasicMaterial({ color });
    neon.color.multiplyScalar(2.4);
    const paint = concrete.clone();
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
            tex.push(x/6, -z/6);
          }
          if (j) {
            if (side * (dv * width - du * depth) > 0) faces.push(i-2,i,i-1, i-1,i,i+1);
            else faces.push(i-2,i-1,i, i-1,i+1,i);
          }
        }
      }
      mesh(name, points, tex, faces, material);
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
    trim("coping", steel, caps, .036);
    trim("leds", neon, lights, .062);
    trim("arrows", paint, arrows, .025);
    if (world) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const floor = RAPIER.ColliderDesc.trimesh(bank.geometry.attributes.position.array,
        new Uint32Array(indices), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED)
        .setFriction(surface.friction).setRestitution(surface.restitution)
        .setRestitutionCombineRule(surface.restitutionCombineRule);
      bodies.push(body);
      handles.push(world.createCollider(floor, body).handle);
    }
  }
}
