export function yawFromQuaternion(q) {
  const siny = 2 * (q.w * q.y + q.x * q.z);
  const cosy = 1 - 2 * (q.y * q.y + q.z * q.z);
  return Math.atan2(siny, cosy);
}

/**
 * * Ground-projected forward heading — where the cart's -Z nose actually points on
 * * the floor plane. Identical to the visual pipeline's YXZ Euler yaw
 * * (contactShadows.yawFromQuaternion), exact under any pitch/roll. Distinct from
 * * yawFromQuaternion above, whose cos term (z²) drifts under steep tilt — steering
 * * and AI are tuned against that one, so the two must not be merged.
 * @param {{ x: number, y: number, z: number, w: number }} q
 * @returns {number}
 */
export function headingYawFromQuat(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}

export function wrapAngleRad(angle) {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
