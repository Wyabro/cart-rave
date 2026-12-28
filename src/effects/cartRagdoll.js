import { MathUtils, Vector3, Quaternion } from "three";

const anchor = new Vector3(), direction = new Vector3(), rest = new Vector3(), projected = new Vector3();
const frameTurn = new Quaternion(), swing = new Quaternion(), roll = new Quaternion();

// Four breakable ball joints on the detached frame. Each wheel is a point
// mass at the end of a rigid fork, with independent spin about its axle.
// Use the actual pivots so paint, scale, steering and tipped poses survive.
export function bindCartJoints(mesh, parts, incoming, energy) {
  const visual = mesh.userData?.cartVisual;
  if (!visual) return;
  const frame = parts.find(p => p.mesh.name === "CartFrame");
  if (!frame) return;
  const joints = [];
  for (let i = 0; i < 4; i++) {
    const caster = visual.casters?.[i];
    const pin = caster?.swivelPivot ?? visual.casterYawGroups?.[i]?.parent;
    const hub = caster?.rollPivot ?? visual.wheelPitchObjects?.[i];
    if (!pin || !hub || pin === mesh) continue;
    const wheel = parts.find(p => p.mount === hub);
    if (!wheel) continue;
    pin.getWorldPosition(anchor);
    hub.getWorldPosition(direction).sub(anchor);
    const length = direction.length();
    if (length < .001) continue;
    // Match any lift at the waterline before recording the attachment point.
    anchor.subVectors(wheel.mesh.position, direction);
    const axle = new Vector3();
    axle[caster?.wheelRollAxis ?? "x"] = 1;
    axle.transformDirection(hub.matrixWorld);
    const spin = (incoming.z * axle.x - incoming.x * axle.z) / Math.max(.1, caster?.wheelRadius ?? .25);
    const members = [];
    for (const part of parts) {
      if (part.mount !== pin && part.mount !== hub) continue;
      members.push({ part, rolls: part.mount === hub, offset: part.mesh.position.clone().sub(anchor),
        rotation: part.mesh.quaternion.clone() });
    }
    joints.push({ members, wheel, length, axle, spin: MathUtils.clamp(spin, -25, 25),
      offset: anchor.clone().sub(frame.mesh.position), down: direction.clone().normalize(),
      // Larger impacts shear the same mounts sooner. Stagger opposite corners.
      breakMs: 365 + [0, 135, 195, 65][i] + Math.random() * 46 - energy * 130 });
  }
  if (joints.length) return { frame, inverse: frame.mesh.quaternion.clone().invert(), joints };
}

// Project the freely integrated wheel onto the fork's arc, then feed the
// displacement back to velocity so each piece carries its momentum at release.
export function solveCartJoints(rig, dt, elapsed, shaft) {
  if (!rig || !(dt > 0) || !rig.joints.length) return;
  const frame = rig.frame.mesh;
  frameTurn.multiplyQuaternions(frame.quaternion, rig.inverse);
  for (let i = rig.joints.length - 1; i >= 0; i--) {
    const j = rig.joints[i];
    anchor.copy(j.offset).applyQuaternion(frameTurn).add(frame.position);
    // Leave the shaft collision response in control as soon as a fork can touch.
    if (elapsed >= j.breakMs || (shaft && anchor.y - j.length < shaft.topY
      && Math.hypot(anchor.x, anchor.z) + j.length >= shaft.wallR)) {
      rig.joints.splice(i, 1);
      continue;
    }
    rest.copy(j.down).applyQuaternion(frameTurn);
    direction.subVectors(j.wheel.mesh.position, anchor).normalize();
    // Stop at 70 degrees so a swinging wheel cannot pass through the basket.
    const dot = direction.dot(rest);
    if (dot < .342) {
      direction.addScaledVector(rest, -dot).setLength(.94).addScaledVector(rest, .342).normalize();
    }
    swing.setFromUnitVectors(rest, direction).multiply(frameTurn);
    roll.setFromAxisAngle(j.axle, j.spin * elapsed * .001);
    for (const m of j.members) {
      const { mesh, vel } = m.part;
      projected.copy(m.offset).applyQuaternion(swing).add(anchor);
      vel.addScaledVector(projected.sub(mesh.position), 1 / dt).clampLength(0, 24);
      mesh.position.add(projected);
      mesh.quaternion.copy(m.rotation);
      if (m.rolls) mesh.quaternion.premultiply(roll);
      mesh.quaternion.premultiply(swing);
    }
  }
}
