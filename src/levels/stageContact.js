import * as THREE from "three";

// Index the fixed, world-aligned stage surfaces once. A downward ray only
// needs faces in its own 1 m square. The scratch result is consumed immediately.
export function contactSampler(surfaces) {
  const cells = new Map();
  const key = (x, z) => x * 256 + z; // Both arenas fit within +/- 128 m.
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  for (const mesh of surfaces) {
    const { index, attributes: { position, normal } } = mesh.geometry;
    const read = i => index ? index.getX(i) : i;
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const ia = read(i), ib = read(i + 1), ic = read(i + 2);
      a.fromBufferAttribute(position, ia).add(mesh.position);
      b.fromBufferAttribute(position, ib).add(mesh.position);
      c.fromBufferAttribute(position, ic).add(mesh.position);
      if (THREE.Triangle.getNormal(a, b, c, new THREE.Vector3()).y <= 0) continue;
      const face = { a: a.clone(), b: b.clone(), c: c.clone(), normal, ia, ib, ic };
      for (let x = Math.floor(Math.min(a.x, b.x, c.x)); x <= Math.max(a.x, b.x, c.x); x++) {
        for (let z = Math.floor(Math.min(a.z, b.z, c.z)); z <= Math.max(a.z, b.z, c.z); z++) {
          const id = key(x, z);
          if (!cells.has(id)) cells.set(id, []);
          cells.get(id).push(face);
        }
      }
    }
  }
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const result = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
  const point = new THREE.Vector3(), weights = new THREE.Vector3(), normal = new THREE.Vector3();
  return (x, z, y) => {
    const faces = cells.get(key(Math.floor(x), Math.floor(z)));
    if (!faces || y < 0) return null;
    ray.origin.set(x, y + 0.05, z);
    let best = -1;
    for (const face of faces) {
      if (!ray.intersectTriangle(face.a, face.b, face.c, true, point) || point.y < 0 || point.y <= best) continue;
      THREE.Triangle.getBarycoord(point, face.a, face.b, face.c, weights);
      THREE.Triangle.getInterpolatedAttribute(face.normal, face.ia, face.ib, face.ic, weights, normal);
      if (normal.y <= 0.5) continue;
      best = point.y;
      result.point.copy(point);
      result.normal.copy(normal);
    }
    return best < 0 ? null : result;
  };
}
