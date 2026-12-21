import { Vector3, Quaternion, MathUtils } from "three";

// Only the local driving camera takes a temporary pose. Restore it in the
// same frame so the next render starts from the authored chassis transform.
const rotation = new Quaternion();
const position = new Vector3();
const scale = new Vector3();
let mesh, body, hop, landed, last, bank, pitch;

function restore() {
  body.quaternion.copy(rotation);
  body.position.copy(position);
}

export function poseHop(cart, now, reduced) {
  if (reduced || !cart?.mesh?.visible || !cart.body) {
    mesh = body = null;
    return;
  }
  const air = cart.hopAirborne && cart.hopAwaitingLand;
  if (mesh !== cart.mesh || hop !== cart.lastHopAtMs) {
    mesh = body = null;
    if (!air) return;
    mesh = cart.mesh;
    body = mesh.getObjectByName("RaveGltfBodyScale");
    hop = cart.lastHopAtMs;
    last = now;
    landed = null;
    bank = pitch = 0;
  }
  if (!body?.parent) return;
  if (!air) landed ??= now;
  const t = air ? 0 : (now - landed) / 1000;
  if (t > 0.38) {
    mesh = body = null;
    return;
  }

  const dt = MathUtils.clamp((now - last) / 1000, 0, 0.05);
  last = now;
  const yaw = air ? cart.body.angvel().y : 0;
  const rise = air ? cart.body.linvel().y : 0;
  bank = MathUtils.damp(bank, MathUtils.clamp(yaw / 4, -1, 1) * 0.115, air ? 15 : 21, dt);
  pitch = MathUtils.damp(pitch, MathUtils.clamp(rise / 9, -0.55, 1) * 0.105, 15, dt);
  const rebound = Math.sin(t * 31) * Math.exp(-t * 11);

  // The imported chassis faces local +X. Its caster pivots stay independent.
  rotation.copy(body.quaternion);
  position.copy(body.position);
  body.rotateX(-bank);
  body.rotateZ(pitch - rebound * 0.036);
  body.position.y -= rebound * 0.12 / body.parent.getWorldScale(scale).y;
  return restore;
}
