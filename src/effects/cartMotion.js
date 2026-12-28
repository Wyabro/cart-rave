import { MathUtils, Quaternion, Vector3 } from "three";

// Velocity changes carry both drive force and actual collision impulses. Keep
// these springs off the cart, so neither host nor guest prediction observes them.
const motion = new WeakMap();
const delta = new Vector3();
const inverse = new Quaternion();
const rotation = new Quaternion();
const axisX = new Vector3(1, 0, 0);
const axisZ = new Vector3(0, 0, 1);
const posed = [];

function bind(mesh, visual) {
  const mounts = [];
  for (let i = 0; i < 4; i++) {
    const pivot = visual.casters?.[i]?.swivelPivot ?? visual.casterYawGroups?.[i]?.parent;
    if (!pivot?.parent || pivot === mesh) continue;
    mounts.push({ pivot, pos: new Vector3(), quat: new Quaternion() });
  }
  return { mesh, visual, mounts, last: -Infinity, velocity: new Vector3(), original: new Quaternion(),
    pitch: 0, roll: 0, pitchRate: 0, rollRate: 0 };
}

export function sampleCartMotion(cart, velocity, dt, now) {
  const mesh = cart?.mesh;
  const visual = mesh?.userData?.cartVisual;
  if (!visual || !velocity || cart.isShattering || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) return;
  let s = motion.get(cart);
  if (s?.visual !== visual) {
    s = bind(mesh, visual);
    motion.set(cart, s);
  }
  const gap = now - s.last;
  s.last = now;
  if (gap > 160 || gap < 0 || !(dt > 0) || dt > .1) {
    s.pitch = s.roll = s.pitchRate = s.rollRate = 0;
    s.velocity.copy(velocity);
    return;
  }
  delta.subVectors(velocity, s.velocity).applyQuaternion(inverse.copy(mesh.quaternion).invert());
  s.velocity.copy(velocity);

  // Exact damped spring response to a velocity impulse. A top-heavy basket
  // takes longer to settle. The local forward axis is -Z.
  const damping = 15 - 3 * (cart.cargoFullness01 ?? 0);
  const decay = Math.exp(-damping * dt);
  const c = decay * Math.cos(17 * dt);
  const k = decay * Math.sin(17 * dt) / 17;
  const spring = (17 * 17 + damping * damping) * k;
  const pitchRate = MathUtils.clamp(s.pitchRate - delta.z * .21, -4, 4);
  const rollRate = MathUtils.clamp(s.rollRate + delta.x * .28, -4, 4);
  s.pitchRate = pitchRate * (c - damping * k) - s.pitch * spring;
  s.rollRate = rollRate * (c - damping * k) - s.roll * spring;
  s.pitch = MathUtils.clamp(s.pitch * (c + damping * k) + pitchRate * k, -.085, .085);
  s.roll = MathUtils.clamp(s.roll * (c + damping * k) + rollRate * k, -.095, .095);
}

function restore() {
  for (const s of posed) {
    s.mesh.quaternion.copy(s.original);
    for (const m of s.mounts) {
      m.pivot.position.copy(m.pos);
      m.pivot.quaternion.copy(m.quat);
    }
  }
  posed.length = 0;
}

// Tilt the chassis, face, accessories and cargo together. Undo that rotation
// at the four mounts so their steering, roll and deck contact remain exact.
export function poseCartMotion(carts, now, enabled) {
  if (!enabled) return;
  for (const cart of carts) {
    if (!cart?.mesh?.visible || cart.isShattering || cart.isSuddenDeathSpectator || cart.respawnAtMs != null) continue;
    const s = motion.get(cart);
    // Hit-stop holds the last sampled pose, including the suspension.
    if (!s || s.visual !== cart.mesh.userData.cartVisual || now - s.last > 160
      || Math.abs(s.pitch) + Math.abs(s.roll) < .0003) continue;
    posed.push(s);
    s.original.copy(s.mesh.quaternion);
    rotation.setFromAxisAngle(axisX, s.pitch).multiply(inverse.setFromAxisAngle(axisZ, s.roll));
    s.mesh.quaternion.multiply(rotation);
    rotation.invert();
    delta.set(0, 0, 0);
    const model = s.mounts[0]?.pivot.parent;
    if (model && model !== s.mesh) {
      // Imported models have a uniform scale, origin shift and +90° yaw.
      inverse.copy(model.quaternion).invert();
      delta.copy(model.position).applyQuaternion(rotation).sub(model.position)
        .applyQuaternion(inverse).divideScalar(model.scale.x);
      rotation.premultiply(inverse).multiply(model.quaternion);
    }
    for (const m of s.mounts) {
      m.pos.copy(m.pivot.position);
      m.quat.copy(m.pivot.quaternion);
      m.pivot.position.applyQuaternion(rotation).add(delta);
      m.pivot.quaternion.premultiply(rotation);
    }
  }
  if (posed.length) return restore;
}
