import { COUNTDOWN_MS, FLYOVER_PREROLL_MS } from "../../shared/roundConstants.js";

// Each row is [seconds, camera XYZ, subject XYZ, extra vertical FOV].
// The approved views start at the first spawn. Rotate both the camera and
// its subject about the arena center for the local player's actual spawn.
const SHOTS = {
  rooftop: [
    [0, 5, 5.9, 33, -5, 4.1, 0, 3],
    [1.45, 15, 9.7, 40, 0, 3.7, 2, 8],
    [2.7, 27, 14, 43, 10, 3, 11, 12],
    [4.0, 34, 12, 39, 22, 4.5, 22, 6],
  ],
  classicRecord: [
    [0, 12, 25, -14, 0, 6.5, 0, 16],
    [1.5, 20, 24, -16, 0, 4.5, 0, 17],
    [2.8, 31, 19, -11, 6, 2, 0, 15],
    [4.0, 38, 14, -4, 19, 4.2, 0, 7],
  ],
  zanzibar: [
    [0, 21, 5, -19, 0, 4, 0, 1],
    [1.5, 32, 7, -20, 0, 3.7, 1, 4],
    [2.9, 42, 15, -13, 5, 2.5, 2, 11],
    [4.15, 47, 13, -4, 24, 4, 0, 6],
  ],
  slickrockDivide: [
    [0, 27, 1.6, 18, 1, 4.8, 10, 1],
    [1.45, 30, 7.8, 15, 0, 3, 6, 5],
    [2.8, 33, 13.4, 10, 2, 2, 2, 12],
    [4.1, 31, 10, 3, 11, 2.4, 0, 7],
  ],
  backrooms: [
    [0, 14, 12.15, 15, 2, 1.8, 4, 2],
    [1.5, 24, 9.5, 21, 6, 1.8, 1, 6],
    [2.7, 37, 7.5, 14, 19, 2, 1, 8],
    [4.12, 46, 9.8, 5.3, 30, 4.3, 0, 6],
  ],
  lastCheckout: [
    [0, 0.3, 0.85, 16, 0, 1.75, 0, 5],
    [1.5, 3.7, 6.5, 25, 0, 1.5, 0, 11],
    [2.8, 13, 13, 27, 4, 0, 3, 14],
    [4.15, 21, 8.2, 24, 11, 0.8, 10, 7],
  ]
};

const DURATION = (COUNTDOWN_MS + FLYOVER_PREROLL_MS) / 1000;
const THREE_AT = FLYOVER_PREROLL_MS / 1000;
const TWO_AT = THREE_AT + COUNTDOWN_MS / 3000;
const CART_BLEND_S = 0.35;
// Give the normal camera the final 140 ms before the player gets control.
const LAND = DURATION - 0.14;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createArenaIntro(levelId, startsAtMs) {
  // Solo holds frame zero underneath the loading fade, before GO is scheduled.
  if (!Object.hasOwn(SHOTS, levelId) || (startsAtMs !== null && !Number.isFinite(startsAtMs))) return null;
  return {
    levelId, startsAtMs, time: 0, landed: false, waiting: false, tracking: false,
    angle: null, keys: [], sample: [], end: [LAND, 0, 0, 0, 0, 0, 0],
    settled: new Map(),
  };
}

// startsAtMs is the local GO instant, even for guests. A late client joins
// the shot in progress. A repeated countdown signal cannot rewind the move.
export function advanceArenaIntro(intro, nowMs) {
  if (intro.startsAtMs === null || !Number.isFinite(nowMs)) return;
  const elapsed = DURATION + (nowMs - intro.startsAtMs) / 1000;
  intro.time = Math.max(intro.time, Math.min(DURATION, elapsed));
}

// The host places carts above the floor twice, at the start of the shot and
// at 3. Keep the first landing on screen while the bodies settle again.
// Work only on display transforms. A late arrival with no landing stays live.
export function applyIntroCartPose(intro, cart, position, rotation) {
  const t = intro.time;
  if (t < THREE_AT - 0.5 || t >= TWO_AT + CART_BLEND_S || !cart || cart.mesh?.visible === false) return false;
  let pose = intro.settled.get(cart);
  if (!pose) {
    if (t >= THREE_AT || !cart.spawn) return false;
    // Ignore a stale pose from the previous round or a pending guest snapshot.
    if (Math.hypot(position.x - cart.spawn.x, position.z - cart.spawn.z) > 1) return false;
    pose = { position: position.clone(), rotation: rotation.clone() };
    intro.settled.set(cart, pose);
  }
  // The slope at Red Rock Rim can move the second landing a few cm.
  const u = Math.max(0, (t - TWO_AT) / CART_BLEND_S);
  const weight = 1 - u * u * (3 - 2 * u);
  position.lerp(pose.position, weight);
  rotation.slerp(pose.rotation, weight);
  return true;
}

function orient(intro, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  intro.angle = angle;
  intro.keys = SHOTS[intro.levelId].map(([t, x, y, z, ax, ay, az, fov]) => [
    t, c * x - s * z, y, s * x + c * z,
    Math.atan2(z - az, x - ax) + angle,
    Math.atan2(y - ay, Math.hypot(x - ax, z - az)), fov,
  ]);
  intro.keys.push(intro.end);
}

// Cubic Hermite interpolation in seconds. The final tangent is zero so
// motion at the join comes entirely from the live chase pose.
function interpolate(keys, t, out) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const b = keys[i], c = keys[i + 1];
  const a = keys[i - 1] ?? b, d = keys[i + 2] ?? c;
  const span = c[0] - b[0];
  const u = (t - b[0]) / span;
  const u2 = u * u, u3 = u2 * u;
  for (let j = 1; j <= 6; j++) {
    const m = (c[j] - a[j]) * span / (c[0] - a[0]);
    const n = c === d ? 0 : (d[j] - b[j]) * span / (d[0] - b[0]);
    out[j] = b[j] + (c[j] - b[j]) * (3 * u2 - 2 * u3)
      + m * (u3 - 2 * u2 + u) + n * (u3 - u2);
  }
}

/**
 * The caller has already solved the chase pose, including occlusion.
 * Replace only this frame's output and leave the follow springs running.
 */
export function composeArenaIntro(intro, spawn, pos, aim, reducedMotion) {
  if (intro.landed || intro.time >= LAND || reducedMotion) {
    intro.landed = true;
    return 0;
  }
  const diagonal = intro.levelId === "rooftop" || intro.levelId === "lastCheckout";
  const angle = Math.atan2(spawn.z, spawn.x) - (diagonal ? Math.PI / 4 : 0);
  if (angle !== intro.angle) orient(intro, angle);

  const { keys, end, sample } = intro;
  const dx = pos.x - aim.x, dy = pos.y - aim.y, dz = pos.z - aim.z;
  const previousYaw = keys[keys.length - 2][4];
  end[1] = pos.x;
  end[2] = pos.y;
  end[3] = pos.z;
  end[4] = previousYaw + wrap(Math.atan2(dz, dx) - previousYaw);
  end[5] = Math.atan2(dy, Math.hypot(dx, dz));
  interpolate(keys, intro.time, sample);
  pos.set(sample[1], sample[2], sample[3]);
  aim.set(-Math.cos(sample[4]), -Math.tan(sample[5]), -Math.sin(sample[4]))
    .setLength(Math.hypot(dx, dy, dz)).add(pos);
  return sample[6];
}
