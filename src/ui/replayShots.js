import { MathUtils, Vector3 } from "three";

const { sin, cos, PI, exp } = Math;
const { lerp: mix, smoothstep: arc } = MathUtils;
const sat = (x) => MathUtils.clamp(x, 0, 1);
const smooth = (x) => arc(x, 0, 1);

// The three edits share two sync marks. Frame 0 is the ram. Frame 42 is
// the knockout or the end of the follow-through. All times are in seconds.
// Map presentation time to fractional source frames. Monotone cubic interpolation.
const ramps = {
  a: [
    [0, -34],
    [0.84, -10],
    [1.38, -1.2],
    [1.6, 0],
    [2.12, 3.55],
    [2.98, 15],
    [4.3, 37],
    [4.64, 42],
    [5.36, 50.8],
    [6, 66],
  ],
  b: [
    [0, -37],
    [0.71, -16],
    [1.16, -4],
    [1.47, -0.22],
    [1.55, 0],
    [2.15, 2],
    [2.88, 11],
    [3.68, 28],
    [4.1, 37],
    [4.45, 42],
    [5.15, 51],
    [6, 68],
  ],
  c: [
    [0, -35],
    [0.88, -11],
    [1.42, -1.48],
    [1.72, 0],
    [2.36, 0.64],
    [3.02, 3.9],
    [3.78, 14],
    [4.56, 32],
    [4.84, 37],
    [5.14, 42],
    [5.58, 48],
    [6, 54],
  ],
};
export function replayFrame(cut, t) {
  const path = ramps[cut];
  let i = 0;
  while (i < path.length - 2 && path[i + 1][0] < t) i++;
  const [x, y] = path[i],
    [xx, yy] = path[i + 1],
    u = sat((t - x) / (xx - x));
  const slope = (j) => (path[j + 1][1] - path[j][1]) / (path[j + 1][0] - path[j][0]);
  function speed(j) {
    if (!j) return slope(0);
    if (j === path.length - 1) return slope(j - 1);
    return 2 / (1 / slope(j) + 1 / slope(j - 1));
  }
  return mix(y, yy, smooth(u)) + (xx - x) * u * (1 - u) * ((1 - u) * speed(i) - u * speed(i + 1));
}

function mount({ p, q }, pos) {
  return new Vector3(...pos).applyQuaternion(q).add(p);
}
export function composeShot(k, t, f, state, plus, lens) {
  const turn = (p, r, a, h) => plus(p, r * cos(a), h, r * sin(a));
  const { ar, pa, pb, mid, outside } = state;
  const exit = state.ko ? outside : plus;
  const wide = state.ko
    ? mid.clone().lerp(pb, 0.55 + 0.45 * arc(pa.distanceTo(pb), 5, 15))
    : mid.clone().lerp(pa, arc(pa.distanceTo(pb), 10, 19));
  const bang = state.flashes ? exp(-Math.max(0, f) * 0.98) * arc(f, -0.18, 0.04) : 0;
  const end = arc(f, 42, 62);
  const drop = state.ko ? arc(f, 37, 58) : 0;
  if (k === "a") {
    if (t < 2.2) {
      const glide = arc(t, 0, 1.99),
        push = arc(t, 1.48, 2.28);
      const eye = plus(
        pa,
        6.2 + 2.8 * glide + push * 4.3 + 1.75 * sin(PI * arc(t, 0.69, 1.64)),
        -0.35 + 0.92 * glide + 2.6 * push,
        -4.9 + glide * 4 + push * 4,
      );
      const focus = pa.clone().lerp(pb, 0.47 * arc(t, 0.88, 1.37));
      lens(
        eye,
        plus(focus, 0, 0.16, -0.79 + 0.84 * glide),
        35 + glide * 1.8 + 5 * sin(PI * arc(t, 0.59, 1.47)) + push * 4 + bang * 3,
        -0.024 + 0.025 * glide + 0.014 * bang,
        -0.086 * (1 - glide),
        0.02,
      );
      return "TRACKSIDE";
    }
    if (t < 3.62) {
      const q = arc(t, 2.18, 3.64),
        target = pa.clone().lerp(pb, 0.59 + 0.41 * q);
      lens(
        exit(target, 6.1 - q * 3.5, 6.4 + 1.32 * q, 8.6 + 4.72 * q),
        plus(target, 0, -0.35, -0.3),
        43 - 11 * q,
        -0.02 - 0.057 * q,
      );
      return "EDGE CAM";
    }
    const q = arc(t, 3.5, 5.9),
      focus = wide;
    lens(
      exit(focus, 12 - q * 7, 7.4 - 5 * q, 9 + 4 * q),
      plus(focus, 0, drop * -2.3, 0),
      45 - 9 * q + 0.7 * end,
      0.014,
    );
    return state.ko ? "FALL CAM" : "WIDE CAM";
  }
  if (k === "b") {
    if (t < 0.83) {
      const eye = mount(ar, [1.43, -0.73, 1.77]),
        aim = mount(ar, [0.7, 0.35, -5.5]);
      lens(eye, aim, 70 - 7 * t, -0.08 + sin(t * 31) * 0.007, 0.08);
      return "WHEEL CAM";
    }
    if (t < 1.46) {
      const u = arc(t, 0.83, 1.46);
      // Stay outside the other basket as it approaches. Fit the face to
      // the lens instead of moving the camera through the groceries.
      const toward = pa.clone().sub(pb).setY(0);
      if (toward.lengthSq() < .001) toward.copy(plus(new Vector3(), 0, 0, 1));
      toward.normalize();
      const eye = pb.clone().addScaledVector(toward, 1.46);
      eye.x += 1.94 * toward.z;
      eye.z -= 1.94 * toward.x;
      eye.y += .32;
      const target = mount(ar, [0, .07, -.93]);
      const fov = 2 * Math.atan2(1.63 - .35 * u, Math.max(1.22, eye.distanceTo(target) - .15)) * 180 / PI;
      lens(eye, target, MathUtils.clamp(fov, 18, 89), .036 + .018 * u);
      return "ONCOMING";
    }
    if (t < 2.55) {
      const q = arc(t, 1.4, 2.47),
        focus = pa.clone().lerp(pb, 0.45);
      lens(
        plus(focus, 5.25 + q * 8.1, 0.26 + q * 1.12, 1.6 - 4 * q),
        plus(focus, 0, 0.22, 0),
        43 + bang * 6 + 3 * q,
        0.09 - 0.23 * q + 0.018 * bang,
        0,
        0.013,
      );
      return "CONTACT";
    }
    if (t < 3.87) {
      // Keep the camera level as the basket turns over. Sweep across
      // the drop in the shot's local coordinates, away from the ledge.
      const pull = arc(t, 3.06, 3.88);
      const x = -1.55 + (t - 2.55) * 2.84, z = 5.36 + pull * 2.45;
      const eye = exit(pb, x * cos(.2) - z * sin(.2), .38 + pull * 1.4, z * cos(.2) + x * sin(.2));
      lens(eye, pb.clone(), 38 + pull * 9, -.052 + pull * .126);
      return "CHASE CAM";
    }
    const q = arc(t, 3.86, 5.91),
      focus = wide;
    lens(
      exit(focus, 7.9 - 7 * q, 18.3 + 4 * q, 7 + 4 * q),
      plus(focus, 0, -drop * 2, 0),
      44 - 10 * q,
      -0.06 + q * 0.26,
    );
    return "OVERHEAD";
  }
  if (t < 1.04) {
    const q = arc(t, -0.25, 1.32);
    lens(plus(mid, 7 + q * 5, 32 - 15 * q, 4.4 - 5.5 * q), mid, 52 - 15 * q, -0.16 + q * 0.12);
    return "OVERHEAD";
  }
  if (t < 3.24) {
    const q = arc(t, 0.84, 3.56),
      focus = pa.clone().lerp(pb, 0.5);
    const angle = -0.62 + q * 1.76;
    const rad = 7.1 - 1.38 * sin(q * PI) + 10 * arc(t, 2.27, 3.35);
    lens(
      turn(focus, rad, angle, -0.36 + 0.54 * sin(q * PI) + arc(t, 2.25, 3.5) * 4.9),
      plus(focus, 0, 0.35, 0),
      40 + 3 * bang + 3 * arc(t, 2.3, 3.35),
      -0.07 + 0.15 * q,
      0,
      0.013,
    );
    return "TIME SLICE";
  }
  if (t < 4.52) {
    const q = arc(t, 3.3, 4.59);
    lens(
      exit(pb, 7.8 - q * 8.45, 1.4 + q * 1.8, 12.55 + q * 2.3),
      plus(pb, 0, 0.24, 0),
      16.7 + q * 1.7,
      -0.045 + q * 0.076,
      -0.098 + 0.13 * q,
      0.005,
    );
    return "LONG LENS";
  }
  const q = arc(t, 4.45, 6.35),
    focus = wide;
  lens(
    exit(focus, 11 + q * 4, 0.8 + q * 6, 9.8 + q * 5),
    plus(focus, 0, -1.34 * drop, 0),
    42 - q * 6,
    -0.039 + q * 0.068,
  );
  return state.ko ? "THE DROP" : "WIDE CAM";
}
