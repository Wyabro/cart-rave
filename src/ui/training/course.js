import * as T from "three";
import {
  buildSundialBollardHardwareGeometry, buildSundialBollardLedGeometry, buildSundialOrbitalGateGeometry,
} from "../../levels/zanzibarPlatform.js";


// Echo the orbital truss on the horizon, with the same mooring fittings the
// station uses at the edge. The light curtains are markers, never colliders.
export function createCourse(scene) {
  const truss = buildSundialOrbitalGateGeometry();
  const hardware = buildSundialBollardHardwareGeometry();
  const leds = buildSundialBollardLedGeometry();
  const steel = new T.MeshStandardMaterial({ color: 0x594c50, metalness: .64, roughness: .38 });
  const arch = new T.TorusGeometry(4.25, .085, 8, 64, Math.PI);
  const line = new T.BoxGeometry(1, 1, 1);
  const group = new T.Group();
  const glow = new T.MeshBasicMaterial({ toneMapped: false });
  const gates = [];
  scene.add(group);

  function part(parent, geometry, material, x, y, z) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function gate(x, z, yaw = 0) {
    const frame = new T.Group();
    frame.position.set(x, .08, z);
    frame.rotation.y = yaw;
    group.add(frame);
    gates.push(frame);
    part(frame, truss, steel, 0, 0, 0).scale.setScalar(.092);
    part(frame, arch, glow, 0, 0, .28);
    part(frame, line, glow, 0, 0, 0).scale.set(8.5, .03, .12);
    for (const side of [-1, 1]) {
      part(frame, hardware, steel, 4.42 * side, 0, 0);
      part(frame, leds, glow, 4.42 * side, 0, 0);
    }
  }

  function arrow(x, z, yaw) {
    const mark = new T.Group();
    mark.position.set(x, .084, z);
    mark.rotation.y = yaw;
    group.add(mark);
    for (const side of [-1, 1]) {
      const bar = part(mark, line, glow, side * .46, 0, 0);
      bar.scale.set(1.21, .035, .18);
      bar.rotation.y = -side * .58;
    }
  }

  let obstacle;
  function reset({ index, info, x, z, gates: distances }) {
    obstacle = null;
    group.clear();
    gates.length = 0;
    glow.color.set(info.color).multiplyScalar(1.8);
    for (const distance of distances) gate(x, z - distance);
    if (index === 2) {
      obstacle = new T.Group();
      group.add(obstacle);
      obstacle.position.x = x;
      part(obstacle, line, steel, 0, .15, 0).scale.set(12, .3, .45);
      part(obstacle, line, glow, 0, .32, 0).scale.set(12, .08, .48);
      for (const side of [-1, 1]) {
        part(obstacle, hardware, steel, side * 6, 0, 0);
        part(obstacle, leds, glow, side * 6, 0, 0);
      }
    }
    if (index === 4) gate(x, z - 34);
    const end = [30, 0, 14, 18, 6, 7, 0][index];
    for (let d = 5; d < end; d += 5) arrow(x, z - d, 0);
  }
  return { reset, update({ cleared, z, bar }) {
    if (obstacle) obstacle.position.z = z - bar;
    gates.forEach((gate, i) => { gate.visible = i >= cleared; });
  } };
}
