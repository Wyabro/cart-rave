// Blocking, camera and light for every Chapter 1 shot, keyed by shot ID.
// The camera side of each set is +Z. An actor at angle 0 faces it.
// Every shot is a pure function of its time. The springs live in the actors.
import * as T from "three";

const PI = Math.PI;
const smooth = (t, a, b) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a || 1e-6)));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, q) => a + (b - a) * q;
const between = (a, b, q) => a.map((v, i) => mix(v, b[i], q));
/** Hold each value until the next mark. The springs do the travelling. */
const hold = (t, ...marks) => {
  let value = marks[0][1];
  for (const [at, next] of marks) if (t >= at) value = next;
  return value;
};
const toward = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

// Light for each set. A shot can override single entries.
// key is a sun with shadows. rims are points. [color, intensity, x, y, z]
export const MOODS = {
  dock: {
    key: [0xffd9b0, 2.1, -4, 6, 6], rimA: [0x2be6ff, 46, -3.6, 3.2, -3.4], rimB: [0xff3fa4, 46, 3.8, 3, -3.2],
    fill: [0xffa65c, 12, 3.6, 2, 4.6], hemi: [0x8f86ff, 0x4a2a4c, .7], env: .5, bg: 0x140d26, fog: [0x2a1a46, 12, 46],
    exposure: .84, shadows: 0x0b0520,
  },
  dawn: {
    key: [0xffc490, 2.3, -4.6, 5.4, 5.4], rimA: [0xff8a4a, 60, -3.4, 3, -3.8], rimB: [0x3fd6ff, 40, 3.8, 3.2, -3],
    fill: [0xffb37a, 12, 3.4, 2, 5], hemi: [0xa08cff, 0x5a3340, .75], env: .5, bg: 0x2a1840, fog: [0x59305a, 14, 56],
    exposure: .84, shadows: 0x0d0618,
  },
  aisle: {
    key: [0xfff0d6, 2.3, -2.6, 7, 5], rimA: [0x7dffcf, 34, -3, 3.4, -3.2], rimB: [0xffc05e, 40, 3.2, 3, -2.8],
    fill: [0xffe1b0, 11, 2.6, 2.2, 5], hemi: [0xdff5e9, 0x5d4a38, .8], env: .46, bg: 0x0d1413, fog: [0x17251f, 9, 34],
    exposure: .8, shadows: 0x04120d,
  },
  hold: {
    key: [0xffd9a0, 1.8, .4, 7, 3.4], rimA: [0xff9a4a, 26, -3.4, 3, -1], rimB: [0x5aa0ff, 26, 3.6, 2.6, -.8],
    fill: [0xffc792, 7, 0, 2.6, 5], hemi: [0xb9acff, 0x4a3430, .6], env: .42, bg: 0x0c0914, fog: [0x20182c, 12, 40],
    exposure: .74, shadows: 0x0d0714,
  },
  street: {
    key: [0xffc27c, 1.7, 5, 7, 7], rimA: [0xff8f4a, 60, -4, 5, -3], rimB: [0x7a6bff, 60, 5, 4, -3],
    fill: [0xffb070, 18, 4.6, 1.6, 5], hemi: [0x8f7cff, 0x513048, .85], env: .5, bg: 0x1a1130, fog: [0x36224f, 16, 60],
    exposure: .86, shadows: 0x0c0620,
  },
  lift: {
    key: [0xe6f3ff, 1.9, -1.4, 7, 3.4], rimA: [0x6fc4ff, 26, -3.2, 3.4, -2.6], rimB: [0xffb14a, 26, 3.2, 3.2, -2.6],
    fill: [0xcfe4ff, 12, 1.4, 2.6, 3], hemi: [0xbfd6ff, 0x3b3a56, .8], env: .42, bg: 0x0a0d18, fog: [0x182036, 10, 34],
    exposure: .8, shadows: 0x050a1c,
  },
  hall: {
    key: [0xfff3d8, 2.2, 1.2, 7, 6.5], rimA: [0x8fd0ff, 22, -3, 3.2, -2], rimB: [0xffc46a, 22, 3, 3.2, -1.6],
    fill: [0xfff0cf, 34, 0, 2.8, 5.2], hemi: [0xfff3dc, 0x6d5a46, .85], env: .42, bg: 0x0a0d18, fog: [0x2c2a2e, 14, 44],
    exposure: .78, shadows: 0x0a0806,
  },
  roof: {
    key: [0xa9c4ff, 2.6, -4, 7, 6], rimA: [0xffd05a, 60, 0, 4.4, -4.2], rimB: [0x5a8cff, 50, 4.4, 3.4, -3],
    fill: [0x86a6ff, 14, -3, 2, 5], hemi: [0x6d8cff, 0x262a4a, .6], env: .45, bg: 0x0a1130, fog: [0x1a2752, 12, 50],
    exposure: .86, shadows: 0x030a24,
  },
  rave: {
    key: [0xffc0ea, 1.3, -3, 7, 5], rimA: [0x1ff0ff, 80, -3.8, 3.4, -3], rimB: [0xff35b0, 80, 3.8, 3.2, -3],
    fill: [0xb27aff, 20, 0, 2.2, 5], hemi: [0xa26bff, 0x3a1448, .65], env: .5, bg: 0x120820, fog: [0x2c1148, 9, 36],
    exposure: .86, shadows: 0x100420,
  },
};

const banks = (d, levels) => d.banks.forEach((bank, i) => { bank.visible = levels[i] > .5; });

/** Red cart pusher helper. Keeps his wheels honest. */
function pusher(s, x, z, angle, { tool = false, mop = false, scale = 1, y = 0 } = {}) {
  const { p, tool: wrench, mop: broom, hubs } = s.dock.pusher;
  p.visible = true;
  p.position.set(x, y, z);
  p.rotation.set(0, angle, 0);
  p.scale.setScalar(scale);
  wrench.visible = tool;
  broom.visible = mop;
  for (const hub of hubs) hub.rotation.z = -(x * Math.cos(angle) - z * Math.sin(angle)) / .25;
}

function carton(s, { open = 0, z = -1.85, lid = open } = {}) {
  const { carton: box, front, flaps, lid: top } = s.dock.props;
  box.visible = true;
  box.position.z = z;
  // Cardboard falls, then slaps the floor and settles.
  const fall = open < 1 ? open * open : 1;
  front.rotation.x = fall * PI * .497;
  flaps.forEach((side, i) => { side.rotation.z = Math.max(0, fall * 1.25 - .25) * (i ? -1 : 1) * PI * .497; });
  top.rotation.x = -Math.min(1, lid * 1.3) * PI * .62;
}

function confetti(s, at) {
  const { confetti: paper, approved } = s.dock.props;
  const age = s.t - at;
  approved.visible = age >= 0;
  paper.visible = age >= 0 && s.ctx.flashes;
  if (!paper.visible) return;
  const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), p = new T.Vector3();
  for (let i = 0; i < paper.count; i++) {
    const side = i % 2 ? 1 : -1, r = (n) => (Math.sin(i * n) * 43758.5453) % 1;
    const a = Math.max(0, age - Math.abs(r(3.1)) * .16);
    // Thrown hard, then drag takes over and the paper flutters down.
    const reach = 1 - Math.exp(-3.4 * a);
    p.set(side * 2.5 - side * reach * (1 + Math.abs(r(12.9)) * 2.6) + Math.sin(a * 4 + i) * .1,
      2.5 + reach * (.6 + Math.abs(r(7.7)) * 1.9) - a * .95, .2 + r(5.3) * 1.6 * reach + Math.cos(a * 3 + i) * .1);
    p.y = Math.max(.02, p.y);
    e.set(i + a * 7, a * 5 + i, i * 1.5);
    paper.setMatrixAt(i, m.compose(p, q.setFromEuler(e), one));
  }
  paper.instanceMatrix.needsUpdate = true;
}

// The four travellers in their usual places, facing the camera.
const LINE = { kevin: [-2.75, -.5], karen: [2.85, -.35], player: [-.95, .35], wayne: [1, .15] };

const opening = {
  dispatch(s) {
    s.set("street", { rimB: [0x9a6bff, 60, 5, 4, -3] });
    const roll = 6.6 - 8.2 * smooth(s.t, -1.2, 2.5);
    drive(s, roll, 0);
    s.cam([-3.2, .95, 7.6], [roll - .8, 1.75, 0], { to: [-3.9, 1.15, 7.2], fov: 30, ap: .5 });
  },
  delivery(s) {
    const { door, bay } = s.dock.sets.dock;
    s.set("dawn", { key: [0xffb98a, .8, -4, 6, 6], fill: [0xffe6bd, 90, 0, 2.6, -7.4], rimA: [0xffd9a0, 70, 0, 4.2, -7.2] });
    bay.visible = true;
    s.dock.sets.dock.town.visible = false;
    const up = smooth(s.t, .35, 2.1);
    door.position.y = up * 4.85;
    carton(s, { z: -7.2 });
    pusher(s, mix(-4.6, -2.25, smooth(s.t, .6, 2.7)), -1.3, mix(.1, .85, smooth(s.t, 2, 2.8)));
    s.cam([.5, .5, 5.6], [0, 1.7, -6], { to: [.1, .95, 3.4], fov: 32, focus: [0, 1.2, -6], ap: .7 });
  },
  unbox(s) {
    s.set("dawn", { fill: [0xffd9a6, 26, 1.4, 3.2, 3.4] });
    const open = Math.min(1, Math.max(0, (s.t - .85) / .55));
    carton(s, { open, lid: smooth(s.t, .35, .9) });
    const { player } = s.cast;
    player.pose(0, -1.95, 0, { drop: 0, face: s.t < 1.7 ? "flat" : "shock", lift: hold(s.t, [0, 0], [1.38, .11], [1.55, 0]), still: s.t < 1.5 });
    film(s, 0);
    pusher(s, -2.75, .1, .55);
    s.cam([1.15, 1.02, 3.6], [0, 1.24, -.6], { to: [.4, 1.3, 3.1], fov: 33, focus: [0, 1.2, -.9], ap: .5, shake: burst(s.t, 1.4, .05) });
  },
  film(s) {
    s.set("dawn");
    carton(s, { open: 1 });
    const { player } = s.cast;
    const peel = smooth(s.t, .5, 1.25);
    player.pose(0, -1.95, 0, {
      yaw: hold(s.t, [0, 0], [1.5, -.34], [2.2, .32]), roll: hold(s.t, [0, 0], [.62, .06], [1.2, 0]),
      pitch: hold(s.t, [0, 0], [1.2, -.09], [1.45, 0]), face: s.t < 1.3 ? "flat" : s.t < 2.3 ? "shock" : "smile",
    });
    film(s, peel);
    pusher(s, -2.3, -.4, .4 - peel * .2);
    s.cam([.55, 1.62, 1.95], [0, 1.22, -1.2], { to: [.32, 1.55, 1.55], fov: 27, ap: 1, focus: "player" });
  },
  squeak(s) {
    s.set("dawn", { rimA: [0xff9a52, 52, -3.4, 2.4, -3.4] });
    carton(s, { open: 1, z: -3.6 });
    const { player } = s.cast;
    const roll = smooth(s.t, .05, 1.25);
    const tapped = s.t > 2.08;
    player.pose(.1, -1.9 + roll * 1.3, .1, {
      roll: tapped ? hold(s.t, [2.08, -.07], [2.25, 0]) : Math.sin(s.t * 16) * .03 * smooth(s.t, .1, .4) * (1 - smooth(s.t, 1.1, 1.3)),
      lift: hold(s.t, [0, 0], [2.08, .07], [2.2, 0]),
      yaw: hold(s.t, [0, 0], [1.45, -.42], [2.5, -.1]), pitch: hold(s.t, [0, 0], [1.45, .12], [2.1, 0]),
      face: s.t < 1.2 ? "worry" : tapped ? "smile" : "flat",
    });
    pusher(s, mix(-3.4, -1.92, smooth(s.t, .7, 1.7)), .02, .12, { tool: true });
    s.dock.pusher.tool.rotation.z = .62 - .8 * smooth(s.t, 1.96, 2.08) + .5 * smooth(s.t, 2.12, 2.4);
    s.cam([-.35, .52, 3.05], [-.4, .82, -.6], { to: [-.5, .62, 2.85], look: [-.4, .95, -.6], fov: 34, ap: .8, focus: [-.4, .5, .1], shake: burst(s.t, 2.08, .03) });
  },
  badge(s) {
    s.set("dawn", { key: [0xffd2a0, 2.6, 3.6, 5, 5] });
    const { player } = s.cast;
    const snap = Math.min(1, Math.max(0, (s.t - .34) / .16));
    // Seen from behind. The plate lands on the handle.
    player.pose(0, -.6, PI, { pitch: hold(s.t, [0, 0], [.5, -.11], [.62, 0]), lift: hold(s.t, [0, 0], [.5, -.05], [.62, 0]), still: true });
    const tag = player.cart.getObjectByName("Employee128");
    if (tag) tag.position.z = 1.31 + 1.1 * (1 - snap);
    pusher(s, -1.9, .1, -.5);
    s.cam([.55, 1.98, 2.35], [0, 1.72, .3], { to: [.3, 1.9, 2.1], fov: 24, focus: [0, 1.7, .45], ap: .9, shake: burst(s.t, .5, .04) });
  },
  push(s) {
    s.set("dawn", { rimA: [0xffb060, 80, -2.4, 3, -5] });
    const { player } = s.cast;
    const go = smooth(s.t, .55, 3);
    player.pose(.1 - go * .2, -.4 - go * 4.6, PI, { pitch: hold(s.t, [0, 0], [.5, -.13], [.8, 0]), roll: Math.sin(s.t * 13) * .02 * go });
    // One nudge, then somebody needs him elsewhere.
    pusher(s, -.05 + smooth(s.t, 1.3, 2.6) * 2.9, 1.42 - .32 * burst(s.t, .5, 1), s.t < 1.25 ? PI / 2 : mix(PI / 2, -.1, smooth(s.t, 1.25, 1.6)));
    s.cam([1.5, 1.25, 5.4], [0, 1.25, -1.4], { to: [1.1, 1.75, 5.7], fov: 34, focus: "player", ap: .6 });
  },
  orientation(s) {
    s.set("dawn", { rimA: [0x32ffe0, s.t > 1.35 ? 90 : 30, -2.8, 3.4, -.8] });
    s.dock.props.arch.visible = true;
    const { player, karen, kevin } = s.cast;
    const roll = smooth(s.t, -.3, 1.7);
    player.pose(.06, -3.4 + roll * 3.1, 0, {
      face: s.t < 1.4 ? "smile" : "shock", lift: hold(s.t, [0, 0], [1.4, .13], [1.55, 0]),
      yaw: hold(s.t, [0, 0], [2.1, -.3], [2.7, .3]), pitch: hold(s.t, [0, 0], [1.4, -.1], [1.7, 0]),
    });
    karen.pose(-2.55, 1.5, .62, { yaw: hold(s.t, [0, -.3], [1.6, .34]), face: s.t < 1.6 ? "smug" : "frown", drop: s.t > 1.9 ? .07 : 0 });
    kevin.pose(2.55, 1.5, -.62, { yaw: hold(s.t, [0, .3], [1.8, -.34]), face: s.t < 1.8 ? "smug" : "shock" });
    confetti(s, 1.4);
    s.cam([0, 1.05, 7.2], [0, 1.85, -.4], { to: [0, 1.3, 6.2], fov: 38, focus: "player", ap: .35, shake: burst(s.t, 1.4, .05) });
  },
  objection(s) {
    s.set("dawn");
    s.dock.props.arch.visible = true;
    confetti(s, -1.9);
    const { player, karen } = s.cast;
    karen.pose(-1.05, .55, .26, { yaw: hold(s.t, [0, .4], [.3, .1], [2.35, .5]), pitch: hold(s.t, [0, 0], [.35, .1], [2.3, .02]), face: "frown", drop: hold(s.t, [0, 0], [.25, .1]) });
    player.pose(1.15, -.5, -.5, { yaw: hold(s.t, [0, -.1], [2.2, .3]), pitch: hold(s.t, [0, 0], [2.2, .22]), face: s.t < 2.2 ? "smile" : "worry" });
    // It is. The film is still stuck to the basket.
    film(s, 0, { x: 1.62, y: 1.1, z: .34, roll: .9, yaw: -.5, scale: .4 });
    s.cam([-.3, 1.18, 4.5], [-.35, 1.12, .4], { to: [-.18, 1.24, 3.85], fov: 28, focus: hold(s.t, [0, "karen"], [2.2, "player"]), ap: 1 });
  },
  rival(s) {
    s.set("dawn", { rimB: [0x2de2ff, 70, 3.6, 3, -2.4] });
    s.dock.props.arch.visible = true;
    confetti(s, -3);
    const { player, kevin } = s.cast;
    const slide = smooth(s.t, -.25, .4);
    kevin.pose(mix(3.4, .92, slide), .5, -.3, { roll: hold(s.t, [0, .14], [.35, -.05], [.6, 0]), yaw: hold(s.t, [0, 0], [.6, -.22], [1.2, .16]), pitch: hold(s.t, [0, 0], [1.1, -.1]), face: s.t < .5 ? "smug" : "laugh", mood: "win" });
    player.pose(-1.2, -.2, .5, { yaw: hold(s.t, [0, 0], [2.1, -.45]), face: s.t < 2.1 ? "flat" : "worry" });
    s.cam([.1, 1.25, 4.5], [.35, 1.25, .3], { to: [.35, 1.15, 3.8], fov: 27, focus: "kevin", ap: 1 });
  },
  firstday(s) {
    s.set("dawn");
    s.dock.props.arch.visible = true;
    confetti(s, -3.6);
    const { player, karen, kevin } = s.cast;
    player.pose(0, .6, 0, { yaw: hold(s.t, [0, -.4], [.6, .4], [1.25, 0]), face: hold(s.t, [0, "flat"], [1.3, "worry"], [1.95, "smile"]), drop: hold(s.t, [0, 0], [1.5, .05], [1.8, 0]), tilt: hold(s.t, [0, 0], [1.5, .12], [1.8, 0]) });
    karen.pose(-2.3, -.7, .5, { yaw: .2, face: "frown", drop: .08 });
    kevin.pose(2.3, -.7, -.5, { yaw: -.2, face: "grin", mood: "win" });
    // He is already sweeping up behind them.
    pusher(s, mix(4.8, -4.8, s.t / s.d), -2.6, PI);
    s.cam([.2, 1.2, 5.3], [0, 1.3, 0], { to: [0, 1.15, 4.3], fov: 31, focus: "player", ap: .8 });
  },
};

const travelling = {
  // Match 1. Wayne counts everyone.
  rollcall(s) {
    s.set("aisle");
    const { player, karen, kevin, wayne } = s.cast;
    wayne.pose(.9, .9, -.35, { yaw: hold(s.t, [0, -.45], [1.05, .1], [1.9, .3], [2.3, .35]), pitch: hold(s.t, [0, .14], [1.9, -.05]), face: "flat" });
    kevin.pose(-3, -2.3, .5, { yaw: hold(s.t, [0, 0], [1.4, .2]), face: "smug", mood: "win" });
    player.pose(-1.1, -2.1, .25, { yaw: hold(s.t, [0, .2], [2.4, -.35]), face: "smile", pitch: hold(s.t, [0, 0], [2.4, .08], [2.7, 0]) });
    karen.pose(2.9, -2.4, -.4, { face: "flat", drop: .04 });
    s.cam([-1.4, 1.1, 5.5], [.1, 1.3, -.3], { to: [-.7, 1.15, 4.5], fov: 33, focus: "wayne", ap: .8 });
  },
  astray(s) {
    s.set("aisle");
    const { player, karen, kevin, wayne } = s.cast;
    // A single caster rolls past the whole line. Then its owner.
    const x = -5.2 + s.t * 3.3, who = [[kevin, -2.7], [player, -.9], [wayne, .95], [karen, 2.8]];
    who.forEach(([actor, at], i) => {
      actor.pose(at, -.5 + (i % 2) * .16, 0, {
        yaw: T.MathUtils.clamp(toward(at, .6, x, 3.2), -.62, .62), pitch: .13,
        face: s.t > 2.7 && actor === wayne ? "sulk" : i % 2 ? "shock" : "flat",
      });
    });
    const { spare } = s.extras;
    spare.visible = true;
    spare.position.set(x, .3, 1.7);
    spare.rotation.set(.06 * Math.sin(s.t * 9), .1, -x / .3);
    pusher(s, x - 3.2, 2.2, .06);
    s.cam([0, 1.2, 7.6], [0, 1.28, 0], { to: [0, 1.15, 7.2], fov: 32, focus: [0, 1.3, .2], ap: .45 });
  },
  recount(s) {
    s.set("aisle");
    const { wayne, player } = s.cast;
    wayne.pose(.15, .4, -.05, { yaw: hold(s.t, [0, .5], [.55, 0]), pitch: hold(s.t, [0, .05], [.4, .2], [.75, -.02], [1.9, .1]), face: "sulk", drop: hold(s.t, [0, .02], [.45, .1]) });
    player.pose(-1.75, -1.5, .4, { yaw: hold(s.t, [0, 0], [1.2, .3]), face: "worry" });
    s.cam([.45, 1.32, 3.9], [.02, 1.22, .3], { to: [.3, 1.18, 3.3], fov: 25, focus: "wayne", ap: 1 });
  },
  // Match 2. The light picks somebody.
  bluelight(s) {
    s.set("aisle", { exposure: .62, key: [0xbfd2ff, .8, -2, 7, 5], hemi: [0x7fa8ff, 0x2a3044, .5] });
    banks(s.dock.sets.aisle, [0, 0, 1, 1]);
    const at = hold(s.t, [0, 2.1], [1.15, -2.2], [2.3, .5]);
    beam(s, at, .55, s.t > .1 && !(s.t > 1.05 && s.t < 1.15) && !(s.t > 2.2 && s.t < 2.3));
    for (const [id, [x, z]] of Object.entries(LINE)) {
      // The whole line leans after it. Wayne is a beat late.
      const lag = id === "wayne" ? .35 : id === "karen" ? .08 : .16;
      const seen = hold(s.t - lag, [-1, 2.1], [1.15, -2.2], [2.3, .5]);
      s.cast[id].pose(x, z - 1.5, 0, { yaw: T.MathUtils.clamp(toward(x, z - 1.5, seen, .9), -.6, .6), pitch: .08, roll: T.MathUtils.clamp((x - seen) * -.02, -.08, .08), face: id === "wayne" ? "flat" : "shock" });
    }
    s.cam([-.4, 1.15, 7.4], [0, 1.2, -.8], { to: [.3, 1.2, 6.6], fov: 33, focus: [0, 1.3, -1], ap: .4 });
  },
  claim(s) {
    s.set("aisle", { exposure: .64, key: [0xbfd2ff, 1, -2, 7, 5], rimB: [0x2a78ff, 90, 1.8, 3.6, -1], hemi: [0x7fa8ff, 0x2a3044, .55] });
    banks(s.dock.sets.aisle, [0, 0, 1, 1]);
    const { karen, kevin } = s.cast;
    beam(s, .1, -.2, true);
    const nudge = smooth(s.t, .1, 1.1);
    karen.pose(mix(1.6, .55, nudge), .2, -.15, { yaw: hold(s.t, [0, -.3], [.5, .16], [1.8, -.25]), pitch: hold(s.t, [0, 0], [.4, .1]), face: "smug", drop: .06 });
    kevin.pose(mix(-1.9, -1.5, nudge), -.4, .3, { yaw: hold(s.t, [0, .2], [1.5, .5]), roll: hold(s.t, [0, 0], [1, .08]), face: "frown" });
    s.cam([-.2, 1.3, 4.6], [-.05, 1.22, 0], { to: [.05, 1.2, 3.9], fov: 28, focus: "karen", ap: .9 });
  },
  chosen(s) {
    s.set("aisle", { exposure: .64, key: [0xbfd2ff, .9, -2, 7, 5], rimB: [0x2a78ff, 60, -1, 4, -1.4], hemi: [0x7fa8ff, 0x2a3044, .55] });
    banks(s.dock.sets.aisle, [0, 0, 1, 1]);
    const { player, karen, kevin, wayne } = s.cast;
    const landed = s.t > .75;
    beam(s, landed ? 0 : 1.7, landed ? .7 : -.6, s.t < .6 || landed);
    player.pose(0, .7, 0, { face: hold(s.t, [0, "flat"], [.8, "shock"], [2.1, "worry"]), yaw: hold(s.t, [0, .3], [.8, 0], [1.5, .35], [2.1, 0]), pitch: hold(s.t, [0, 0], [.8, -.12], [1.2, 0]), lift: hold(s.t, [0, 0], [.76, .06], [.9, 0]) });
    // Everybody turns. Nobody hurries.
    kevin.pose(-2.4, -.9, .3, { yaw: hold(s.t, [0, .4], [1.3, .55]), face: hold(s.t, [0, "shock"], [1.4, "glare"]) });
    karen.pose(2.5, -.9, -.3, { yaw: hold(s.t, [0, .1], [1.05, -.55]), face: hold(s.t, [0, "shock"], [1.2, "frown"]), drop: .08 });
    wayne.pose(1.1, -2.3, -.1, { yaw: hold(s.t, [0, .2], [1.6, -.3]), face: "flat" });
    s.cam([0, 1.05, 5.6], [0, 1.3, 0], { to: [0, 1.25, 4.5], fov: 32, focus: "player", ap: .6 });
  },
  // Match 3. Four carts, one truck, no aisle.
  boarding(s) {
    s.set("hold");
    truckSway(s, .4);
    const { player, karen, kevin, wayne } = s.cast;
    const shove = smooth(s.t, -.2, .9);
    karen.pose(mix(3.4, 1.05, shove), .5, -.2, { yaw: hold(s.t, [0, -.3], [.55, .06], [2.2, -.5]), pitch: hold(s.t, [0, 0], [.5, .1]), roll: hold(s.t, [0, .1], [.7, 0]), face: "frown", drop: .07 });
    player.pose(-.75, -.45, .15, { yaw: hold(s.t, [0, .4], [2.3, 0]), roll: hold(s.t, [0, 0], [.75, .1], [1.1, .03]), face: s.t > .7 ? "worry" : "smile" });
    kevin.pose(-2.6, -.5, .25, { roll: hold(s.t, [0, 0], [.85, .11], [1.2, .04]), face: "smug", mood: "win" });
    wayne.pose(2.95, -.75, -.3, { yaw: .05, face: "flat" });
    s.cam([.2, 1.15, 5.1], [.35, 1.22, 0], { to: [.45, 1.22, 4.3], fov: 31, focus: "karen", ap: .8 });
  },
  aisleseat(s) {
    s.set("hold");
    truckSway(s, .6);
    const { player, karen, wayne } = s.cast;
    wayne.pose(1.05, .45, -.2, { yaw: hold(s.t, [0, 0], [.4, -.35], [1.5, .1]), pitch: hold(s.t, [0, .1], [.5, -.02], [1.9, .1]), face: "flat", drop: .05 });
    karen.pose(-1.2, -.1, .45, { yaw: hold(s.t, [0, .3], [1.9, -.35]), pitch: hold(s.t, [0, 0], [1.9, -.08]), face: hold(s.t, [0, "smug"], [1.8, "frown"]), drop: hold(s.t, [0, .02], [1.9, .13]) });
    player.pose(-3.1, -.6, .4, { face: "flat", yaw: .2 });
    s.cam([.4, 1.18, 4.4], [.1, 1.22, .2], { to: [.2, 1.2, 3.9], fov: 28, focus: hold(s.t, [0, "wayne"], [1.95, "karen"]), ap: 1 });
  },
  brake(s) {
    s.set("hold");
    truckSway(s, 1);
    const { player, karen, kevin, wayne } = s.cast;
    // Everybody goes left. Everybody comes back. The binder does not forget.
    const lurch = smooth(s.t, .45, .7) - smooth(s.t, .95, 1.35);
    const lean = hold(s.t, [0, 0], [.42, -.26], [.95, .12], [1.2, 0]);
    const pack = [[kevin, -2.9, .2], [karen, -.95, .25], [player, .95, .2], [wayne, 2.8, -.05]];
    pack.forEach(([actor, x, z], i) => {
      actor.pose(x - lurch * (.35 + i * .2), z, 0, {
        roll: lean, yaw: actor === karen ? hold(s.t, [0, 0], [1.45, .42]) : actor === player ? hold(s.t, [0, 0], [1.7, -.25]) : 0,
        face: s.t < .42 ? "flat" : s.t < 1.4 ? "worry" : actor === karen ? "glare" : actor === player ? "worry" : "flat",
        drop: actor === karen && s.t > .7 ? .13 : 0, tilt: s.t > .6 && s.t < 1.4 ? -.14 : 0,
      });
    });
    s.cam([0, 1.25, 5.4], [0, 1.15, 0], { to: s.t > 1.4 ? [-.5, 1.22, 4] : [0, 1.22, 5.1], look: s.t > 1.4 ? [-.35, 1.22, 0] : [0, 1.15, 0], fov: s.t > 1.4 ? 27 : 34, focus: "karen", ap: s.t > 1.4 ? .9 : .35, roll: s.steady ? 0 : lean * -.18, shake: burst(s.t, .5, .06) });
  },
  dispatch(s) {
    s.set("street");
    drive(s, 0, 1);
    s.cam([4.9, .8, 6.2], [.5, 1.55, 0], { to: [3.3, .95, 7], fov: 33, focus: [1.2, 1.4, 1], ap: .45 });
  },
  // Match 4. The approved freight elevator scene.
  lift(s) {
    liftDoors(s, 0);
    s.set("lift", { fill: [0xe6f2ff, 26, 0, 3, 3.4] });
    crew(s, 1 - smooth(s.t, -.5, 2.3));
    s.cam([0, .75, 6.6], [0, 1.7, -1], { to: [0, 1.2, 5.2], fov: 36, focus: [0, 1.2, 0], ap: .35 });
    s.dock.sets.lift.doors.forEach((leaf, i) => { leaf.position.x = (i ? 1 : -1) * mix(3.7, 3, smooth(s.t, 2, 3)); });
  },
  rules(s) {
    liftDoors(s, 1);
    crew(s, 0, { wayne: { yaw: hold(s.t, [0, .5], [.3, -.12], [1.4, .1]), pitch: hold(s.t, [0, 0], [.35, .09]) }, karen: { yaw: hold(s.t, [0, 0], [1.7, .55]) } });
    s.cam([.75, 1.16, 2.5], [1.02, 1.25, -.2], { to: [.85, 1.2, 2.25], fov: 30, focus: "wayne", ap: 1 });
  },
  button(s) {
    liftDoors(s, 1);
    crew(s, 0, { karen: { x: 1.5 + smooth(s.t, .1, .5) * .5, z: 1.95, angle: PI / 2 - .12, yaw: hold(s.t, [0, 0], [1.05, -.3]), pitch: hold(s.t, [0, 0], [.4, .16], [.75, 0]), face: "smug" } });
    const { button, panel } = s.dock.sets.lift;
    const pressed = s.t > .52;
    button.position.z = pressed ? .025 : .06;
    panel.getObjectByName("Alarm").visible = pressed && (!s.ctx.flashes || Math.floor((s.t - .52) * 6) % 2 === 0);
    s.set("lift", pressed ? { rimB: [0xff2a22, 16, 2.6, 2.9, .9] } : {});
    s.cam([3.05, 1.62, -.5], [2.72, 1.3, 2.6], { to: [3.05, 1.55, -.25], fov: 36, focus: [3.3, 1.2, 2.5], ap: .35 });
  },
  authorized(s) {
    liftDoors(s, 1);
    s.set("lift", { rimB: [0xff3a2a, 44, 3.2, 3.2, -1.6] });
    crew(s, 0, { karen: { x: 1.55, z: .5, angle: .08, yaw: hold(s.t, [0, .3], [.4, -.1], [2.9, .2]), pitch: hold(s.t, [0, 0], [.35, .12], [2.9, 0]), face: "smug", drop: .09 }, wayne: { x: .1, z: -.95, yaw: hold(s.t, [0, .3], [1.6, .15]), pitch: hold(s.t, [0, 0], [1.5, .16]), face: "sulk" } });
    s.cam([.6, 1.12, 4.3], [1, 1.24, .2], { to: [.85, 1.2, 3.85], fov: 31, focus: hold(s.t, [0, "karen"], [2.95, "wayne"]), ap: .8 });
  },
  styles(s) {
    liftDoors(s, 1);
    pair(s, { yaw: hold(s.t, [0, .2], [.5, -.3], [2.3, -.12]), face: "smug", pitch: hold(s.t, [0, 0], [.7, -.08]) }, { yaw: hold(s.t, [0, 0], [2.2, .22]), face: "flat" });
    s.cam([-.2, 1.22, 4.05], [0, 1.25, 0], { to: [0, 1.22, 3.75], fov: 31, focus: "kevin", ap: .55 });
  },
  adjust(s) {
    liftDoors(s, 1);
    // You. Him. You again. Then the slowest turn in the building.
    const lookOver = smooth(s.t, 2.25, 3.55);
    const nudge = (at) => ({ tilt: hold(s.t, [0, 0], [at, .2], [at + .34, -.03], [at + .5, 0]), drop: hold(s.t, [0, 0], [at, -.06], [at + .34, 0]) });
    pair(s, { ...nudge(1.15), yaw: s.t > 3.65 ? .06 : 0, face: hold(s.t, [0, "smug"], [3.6, "flat"]) }, { ...nudge(.4), yaw: lookOver * .72, face: "flat" });
    s.cam([0, 1.25, 3.9], [0, 1.28, 0], { to: [0, 1.25, 3.5], fov: 31, focus: [0, 1.2, .95], ap: .35 });
  },
  stopit(s) {
    liftDoors(s, 1);
    pair(s, { yaw: hold(s.t, [0, 0], [.35, -.62]), pitch: hold(s.t, [0, 0], [.45, .09], [1.4, 0]), face: "frown" }, { yaw: .72, face: hold(s.t, [0, "flat"], [1.3, "worry"]) });
    s.cam([.55, 1.25, 2.95], [.62, 1.25, .2], { to: [.62, 1.25, 2.65], fov: 28, focus: "kevin", ap: 1 });
  },
  halt(s) {
    liftDoors(s, 1);
    const hit = s.t > .4;
    const dark = s.ctx.flashes ? hit && s.t < 1.15 && Math.floor(s.t * 13) % 3 !== 0 : hit && s.t < 1;
    s.set("lift", dark ? { exposure: .3 } : {});
    s.dock.sets.lift.lights.visible = !dark;
    const all = { lift: hold(s.t, [0, 0], [.4, -.16], [.5, .2], [.72, 0]), roll: hold(s.t, [0, 0], [.4, .05], [.6, 0]), face: hit ? "shock" : "flat" };
    const look = s.t > 1.45 ? { pitch: 0, yaw: 0 } : hit ? { pitch: -.18 } : {};
    crew(s, 0, { player: { ...all, ...look }, kevin: { ...all, ...look }, karen: { ...all, ...look }, wayne: { ...all, ...look, face: hit ? "sulk" : "flat" } });
    s.cam([0, 1.3, 4.7], [0, 1.25, -.2], { to: [0, 1.25, 4.5], fov: 40, focus: [0, 1.2, .3], ap: .2, shake: burst(s.t, .4, .16) });
  },
  restricted(s) {
    // From behind the four of them. The doors open. He was mopping.
    const open = smooth(s.t, .1, 1.05);
    liftDoors(s, 1 - open);
    s.dock.sets.lift.hall.visible = true;
    s.dock.sets.lift.beam.visible = open > .1;
    s.set("hall", { key: [0xfff3d8, 1.6, -2, 7, 9], exposure: .7 });
    crew(s, 0, { player: { still: true }, kevin: { still: true }, karen: { still: true }, wayne: { still: true } });
    const scrub = 1 - smooth(s.t, 1.35, 1.5);
    pusher(s, .1, 6.6, PI / 2 + .75 - smooth(s.t, 1.8, 2.5) * .75, { mop: true });
    s.dock.pusher.mop.rotation.x = Math.sin(s.t * 9) * .24 * scrub;
    s.cam([.15, 1.95, -2.75], [.05, 1.3, 6], { to: [.1, 1.8, -2.4], fov: 40, focus: [0, 1.1, 6.6], ap: .8 });
  },
  closedoor(s) {
    // Nobody moves. He reaches over and presses the button himself.
    const { hall } = s.dock.sets.lift;
    hall.visible = true;
    const shut = smooth(s.t, 1.35, 2.35);
    liftDoors(s, shut);
    s.set("hall", { key: [0xfff3d8, 2.4, 2, 7, 12], fill: [0xfff0cf, 60, -.4, 3, 8.4] });
    crew(s, 0, Object.fromEntries(["player", "kevin", "karen", "wayne"].map(id => [id, { still: true, yaw: 0, face: id === "wayne" ? "sulk" : "shock" }])));
    pusher(s, mix(3.4, 1.35, smooth(s.t, -.3, .8)) + smooth(s.t, 1.2, 1.35) * .06, 4.4, PI - .5, { mop: true });
    s.cam([-.7, 1.15, 8.6], [.15, 1.2, 0], { to: [-.5, 1.15, 8.2], fov: 33, focus: hold(s.t, [0, [1.4, 1, 4.6]], [1, [0, 1.2, .8]]), ap: .7 });
  },
  unseen(s) {
    liftDoors(s, 1);
    crew(s, 0, { wayne: { yaw: hold(s.t, [0, 0], [.55, -.42]), pitch: hold(s.t, [0, 0], [.6, .06]), face: "flat" }, player: { yaw: hold(s.t, [0, 0], [1.75, .55]), face: hold(s.t, [0, "shock"], [1.8, "worry"]) }, karen: { face: "shock", still: true } });
    s.cam([.35, 1.2, 3.3], [.35, 1.25, 0], { to: [.4, 1.22, 2.9], fov: 32, focus: hold(s.t, [0, "wayne"], [1.8, "player"]), ap: .9 });
  },
  // Match 5. Even Karen has a limit.
  whisper(s) {
    s.set("aisle", { exposure: .62, key: [0xd9f0ff, .9, -2, 7, 5], fill: [0xffc65a, 26, 0, .8, -6.2], rimB: [0xffb53c, 40, 1.8, 1.4, -4.4], hemi: [0x9fd8c4, 0x3a3428, .5] });
    gate(s, .13);
    banks(s.dock.sets.aisle, [1, 0, 0, 0]);
    const { player, karen, kevin, wayne } = s.cast;
    const creep = smooth(s.t, -.6, 1.5) * .7;
    wayne.pose(.95, .75 - creep * .2, -.35, { yaw: hold(s.t, [0, 0], [.6, -.2], [2.6, .4]), pitch: hold(s.t, [0, .1], [.7, .14]), face: "worry" });
    player.pose(-1.15, .1 - creep * .2, .35, { yaw: hold(s.t, [0, .2], [2.5, .6]), face: "flat" });
    kevin.pose(-2.8, -1.1, .4, { yaw: .4, face: "worry" });
    karen.pose(2.7, -1.2, -.4, { yaw: -.3, face: "worry" });
    s.cam([0, 1.15, 5], [0, 1.2, -.6], { to: [0, 1.3, 4.3], fov: 32, focus: "wayne", ap: .8 });
  },
  peel(s) {
    s.set("aisle", { exposure: .62, key: [0xd9f0ff, .8, -2, 7, 5], fill: [0xffc65a, 24, 0, .9, -6.3], rimB: [0xffb53c, 18, 1.4, 1, -5.6], hemi: [0x9fd8c4, 0x3a3428, .45] });
    const shut = smooth(s.t, 2.05, 2.2);
    gate(s, mix(.16, 0, shut));
    banks(s.dock.sets.aisle, [0, 0, 0, 0]);
    const roll = 1 - (1 - Math.min(1, s.t / 1.9)) ** 2;
    fruit(s, mix(-.7, .25, roll), mix(-6.8, -.9, roll), roll * PI * 5);
    const { player, kevin } = s.cast;
    // Low, between their wheels.
    player.pose(-1.25, 1.35, PI, { still: true, pitch: hold(s.t, [0, 0], [2.08, -.1], [2.3, 0]) });
    kevin.pose(1.75, 1.3, PI, { still: true, pitch: hold(s.t, [0, 0], [2.08, -.1], [2.3, 0]) });
    s.cam([.25, .42, 4.1], [.1, .75, -3], { to: [.22, .4, 3.7], fov: 30, focus: s.dock.evidence.fruit.position.toArray(), ap: 1, shake: burst(s.t, 2.12, .05) });
  },
  retreat(s) {
    s.set("aisle", { exposure: .66, key: [0xd9f0ff, 1.2, -2, 7, 5], hemi: [0x9fd8c4, 0x3a3428, .55] });
    gate(s, 0);
    banks(s.dock.sets.aisle, [1, 0, 0, 0]);
    const { player, karen, kevin, wayne } = s.cast;
    // Karen leaves without turning around.
    const away = smooth(s.t, 1.1, 3.6);
    karen.pose(.35 + away * 3.7, .85, -.05, { yaw: hold(s.t, [0, -.2], [.5, .05]), pitch: hold(s.t, [0, 0], [.6, -.06]), face: "worry", drop: hold(s.t, [0, .1], [.6, 0]), roll: -.03 });
    player.pose(-1.55, -.35, .4, { yaw: hold(s.t, [0, 0], [1.5, .3], [2.9, -.35]), face: hold(s.t, [0, "flat"], [2.9, "worry"]) });
    kevin.pose(-3.05, -.7, .35, { yaw: hold(s.t, [0, .2], [1.7, .5]), face: "shock" });
    wayne.pose(1.9, -1.1, -.3, { yaw: hold(s.t, [0, 0], [1.9, .5]), face: "sulk" });
    s.cam([-.1, 1.15, 4.7], [0, 1.22, .2], { to: [-.25, 1.15, 4.5], fov: 31, focus: hold(s.t, [0, "karen"], [2.8, "player"]), ap: .75 });
  },
  arrival(s) {
    const { player, karen, kevin, wayne } = s.cast;
    const quick = s.shot.duration < 2;
    const go = smooth(s.t, quick ? -.4 : -.2, s.d + .3), z = -6 + go * 6.8;
    const { sets } = s.dock;
    if (sets.roof) {
      s.set("roof");
      const strike = s.t > .55 && s.t < 1.5;
      const flash = strike && s.ctx.flashes ? Math.max(0, Math.sin((s.t - .55) * 21)) * Math.exp(-(s.t - .55) * 2.6) : 0;
      sets.roof.bolt.visible = s.ctx.flashes ? flash > .12 : strike;
      s.set("roof", { hemi: [0x8fa8ff, 0x262a4a, .6 + flash * 5], rimB: [0xbcd0ff, 50 + flash * 420, 4.4, 5, -5] });
    } else if (sets.rave) {
      const beat = s.ctx.reducedMotion ? .5 : Math.exp(-((s.time * 2.1) % 1) * 4);
      s.set("rave", { rimA: [0x1ff0ff, 60 + beat * 60, -3.8, 3.4, -3] });
      sets.rave.cones.forEach((cone, i) => cone.scale.set(1, 1, 1 + beat * (i % 2 ? 1.6 : .9)));
      sets.rave.bars.forEach((bar, i) => bar.scale.setY(1 + 3.6 * Math.abs(Math.sin(i * 1.9 + (s.ctx.reducedMotion ? 0 : s.time * 4.2)))));
      sets.rave.beams.forEach((beam, i) => { beam.rotation.z = Math.sin((s.ctx.reducedMotion ? 0 : s.time * .9) + i * 1.3) * .4; });
    } else {
      s.set("aisle");
      if (sets.aisle.blue) sets.aisle.blue.visible = false;
    }
    const bob = sets.rave && !s.ctx.reducedMotion ? Math.max(0, Math.sin(s.time * 13.2)) * .07 : 0;
    player.pose(-.05, z + .7, 0, { face: "teeth", pitch: -.03, lift: bob, roll: sets.rave ? bob : 0 });
    kevin.pose(-2.2, z - .9, .04, { face: "laugh", mood: "win", lift: bob });
    karen.pose(2.2, z - .7, -.04, { face: "glare", drop: .05, lift: bob * .3 });
    wayne.pose(1.05, z - 2.8, 0, { face: "flat" });
    if (!sets.roof) pusher(s, -4.2, z - 2.4, -PI / 2 + .3);
    s.cam([.25, .62, 6.6], [0, sets.aisle ? 1.75 : 2.15, -2], { to: [.05, .5, 6.1], fov: sets.aisle ? 38 : 40, focus: "player", ap: .3, roll: s.steady ? 0 : -.02, shake: s.t > .55 && sets.roof ? burst(s.t, .6, .05) : 0 });
  },
};

const GARY = 1.12;
const garys = {
  gate(s) {
    // The shutter lifts on a pair of whitewall wheels, a tie and a sunrise.
    s.set("aisle", { exposure: .66, key: [0xffe2b0, .5, -2, 7, 5], hemi: [0x5f9a86, 0x2a2418, .32], fill: [0xffd070, 120, 0, 2.6, -8.6], rimA: [0xffe9b8, 90, -1.8, 4.2, -8.4], rimB: [0xffc04a, 90, 1.8, 4.2, -8.4] });
    banks(s.dock.sets.aisle, [0, 0, 1, 1]);
    gate(s, smooth(s.t, .3, 2.7) * .98);
    const { gary, player } = s.cast;
    gary.pose(0, -7.4 + smooth(s.t, 1.7, 3.3) * 1.1, 0, { scale: GARY, face: "flat", still: true });
    player.pose(-1.05, 2.9, PI - .12, { still: true, scale: .8 });
    s.cam([.5, .62, 5.6], [0, 1.45, -6], { to: [.35, .85, 5.1], fov: 27, focus: [0, 1.4, -6.6], ap: .9 });
  },
  tie(s) {
    s.set("aisle", { rimB: [0xffc04a, 60, 2.4, 3, -2.4] });
    gate(s, 1);
    s.cast.gary.pose(0, 0, 0, { scale: GARY, face: "flat", pitch: hold(s.t, [0, .1], [1.55, 0]), tie: hold(s.t, [0, .2], [.62, .1], [1, .015]), still: true });
    s.cam([.5, .55, 3.3], [0, .66, 1.1], { to: [.25, .8, 3.1], look: [0, .95, 1.1], fov: 25, focus: [0, .72, 1.38], ap: 1 });
  },
  manager(s) {
    s.set("aisle", { rimB: [0xffc04a, 64, 3, 3.2, -2.6], rimA: [0x5dffc0, 52, -3, 3.4, -2.8] });
    gate(s, 1);
    const { gary, player } = s.cast;
    gary.pose(.2, -.4, .02, { scale: GARY, yaw: hold(s.t, [0, .55], [.4, -.12], [2.3, .1], [3.6, -.12]), pitch: hold(s.t, [0, -.05], [.45, -.09], [3.4, .08]), face: hold(s.t, [0, "flat"], [.5, "smug"]), tie: 0, drop: hold(s.t, [0, 0], [3.4, .05]) });
    // The whole shot is from a new cart's height.
    player.pose(-1.75, 3.4, PI - .5, { still: true });
    s.cam([.35, .92, 6.2], [.1, 1.72, -.2], { to: [.2, 1.02, 5.2], fov: 30, focus: "gary", ap: .85 });
  },
  standoff(s) {
    s.set("aisle", { rimB: [0xffc04a, 64, 3, 3.2, -2.6] });
    gate(s, 1);
    const { gary, player } = s.cast;
    const lunge = smooth(s.t, 1.45, 2.7);
    player.pose(-1.6, .6, PI / 2 - .25, { yaw: hold(s.t, [0, 0], [.55, .1]), pitch: hold(s.t, [0, -.1], [.9, .06]), face: hold(s.t, [0, "worry"], [.85, "teeth"]), tilt: hold(s.t, [0, 0], [.6, .16], [.85, 0]) });
    gary.pose(1.9 - lunge * 1, .2, -PI / 2 + .3, { scale: GARY, yaw: -.1, pitch: hold(s.t, [0, 0], [.75, .14], [1.45, -.12]), face: hold(s.t, [0, "smug"], [.8, "teeth"]), drop: .04 });
    s.cam([.1, .95, 5.7], [.1, 1.4, 0], { to: [.05, 1, 5], fov: 34, focus: hold(s.t, [0, "player"], [1.2, "gary"]), ap: .45 });
  },
  rematch(s) {
    const { phase = 1 } = s.ctx;
    s.set("aisle", phase === 3 ? { exposure: .6, key: [0xff8a7a, .9, -2, 7, 5], rimA: [0xff2a22, 90, -3, 3.4, -2.8], rimB: [0x5ad4ff, 70, 3, 3, -2.6], hemi: [0x6fb0ff, 0x401818, .5] } : { rimB: [0xffc04a, 64, 3, 3.2, -2.6] });
    gate(s, 1);
    const { gary } = s.cast;
    gary.transporter?.update(s.time, 1, s.ctx.reducedMotion);
    gary.pose(0, -.5 + smooth(s.t, -.2, .8) * .5, 0, { scale: GARY, yaw: hold(s.t, [0, -.35], [.35, .06], [2.2, 0]), pitch: hold(s.t, [0, 0], [.35, .1], [2.1, -.05]), face: phase === 1 ? "flat" : "glare", drop: .05, tie: 0 });
    // A different angle for each phase. Third time, look up.
    const from = phase === 1 ? [-.9, 1.25, 5] : phase === 2 ? [1.7, 1.1, 5.6] : [-1.5, .7, 6.2];
    s.cam(from, [0, phase === 1 ? 1.65 : 1.55, 0], { to: [from[0] * .7, from[1], from[2] - .7], fov: phase === 1 ? 29 : 33, focus: "gary", ap: .8 });
  },
};

const RED_ALERT = { key: [0xff9a8a, .55, -2, 7, 5], rimA: [0xff1f18, 120, -3, 3.6, -2.6], rimB: [0x58d8ff, 80, 3, 2.6, -2.4], fill: [0xff4a30, 14, 0, 1, 4.6], hemi: [0x5a8cc4, 0x3a1010, .4], fog: [0x23131f, 7, 26], shadows: 0x14020a };
const refrigeration = {
  blackout(s) {
    // The lights leave from the back of the store.
    const out = [1.35, 1, .65, .3];
    const on = out.map(at => Number(s.t < at));
    banks(s.dock.sets.aisle, on);
    const left = on.reduce((a, b) => a + b, 0) / 4;
    s.set("aisle", { exposure: .3 + left * .5, key: [0xfff0d6, .3 + left * 2, -2.6, 7, 5], hemi: [0xdff5e9, 0x5d4a38, .12 + left * .7], rimA: [0x7dffcf, 34 * left, -3, 3.4, -3.2], rimB: [0xffc05e, 40 * left, 3.2, 3, -2.8] });
    const { gary } = s.cast;
    gary.transporter.update(s.time, 0, s.ctx.reducedMotion);
    gary.pose(0, -1, 0, { scale: GARY, yaw: hold(s.t, [0, 0], [.4, -.4], [1.1, 0]), face: hold(s.t, [0, "worry"], [1.2, "flat"]), pitch: hold(s.t, [0, 0], [1.2, .15]) });
    s.cam([0, 1.35, 6.8], [0, 2, -4], { to: [0, 1.3, 6.4], fov: 38, focus: "gary", ap: .3 });
  },
  intercom(s) {
    const pulse = s.ctx.flashes ? .75 + .25 * Math.sin(s.time * 3) : .8;
    banks(s.dock.sets.aisle, [0, 0, 0, 0]);
    s.set("aisle", { ...RED_ALERT, exposure: .74, rimA: [0xff1f18, 130 * pulse, -3, 3.6, -2.6] });
    const { gary } = s.cast;
    const rise = smooth(s.t, 2.5, 4.5);
    gary.transporter.update(s.time, rise, s.ctx.reducedMotion);
    gary.pose(0, -.2, 0, { scale: GARY, y: rise * .12, yaw: hold(s.t, [0, 0], [2, -.1], [3.6, .1]), pitch: hold(s.t, [0, .2], [.45, .02], [4.2, -.06]), face: hold(s.t, [0, "flat"], [4.3, "teeth"]), tie: 0, lift: rise > 0 && rise < 1 ? .05 : 0 });
    s.fogs(smooth(s.t, .2, 2.4));
    s.cam([.5, 1.2, 4.3], [0, 1.5, 0], { to: [-.5, .85, 6.1], look: [0, 1.65, 0], fov: 31, focus: "gary", ap: .8, shake: s.steady ? 0 : rise > 0 && rise < 1 ? .012 : 0 });
  },
  promotion(s) {
    const pulse = s.ctx.flashes ? .7 + .3 * Math.sin(s.time * 3) : .8;
    banks(s.dock.sets.aisle, [0, 0, 0, 0]);
    s.set("aisle", { ...RED_ALERT, exposure: .84, rimA: [0xff1f18, 160 * pulse, -3, 3.6, -2.6] });
    const { gary, player } = s.cast;
    gary.transporter.update(s.time, 1, s.ctx.reducedMotion);
    gary.pose(0, -.6 + smooth(s.t, 1.5, 2.9) * .7, 0, { scale: GARY * 1.12, y: .12, yaw: hold(s.t, [0, .2], [.5, 0]), pitch: hold(s.t, [0, -.1], [1.4, .1]), face: "teeth", drop: .05, tie: 0 });
    player.pose(1.75, 3.7, PI + .42, { scale: .62, pitch: hold(s.t, [0, 0], [.5, -.12]), still: true });
    s.fogs(1);
    s.cam([-1.1, .42, 6.9], [0, 2, 0], { to: [-.7, .5, 6.1], fov: 35, focus: "gary", ap: .5 });
  },
};

const losing = {
  dismissal(s) {
    s.set("aisle", { rimB: [0xffc04a, 60, 3, 3.2, -2.6] });
    const { gary, player } = s.cast;
    // He addresses the banana. You are on your side in the foreground.
    gary.pose(.35, -.3, .05, { scale: GARY, yaw: hold(s.t, [0, .1], [.5, .42], [3, .3], [4.1, .75]), pitch: hold(s.t, [0, 0], [.4, .1], [2.6, -.08]), face: hold(s.t, [0, "smug"], [.5, "flat"], [2.7, "smug"]), tie: hold(s.t, [0, .16], [.35, 0]) });
    fruit(s, 1.62, .55, .4 + s.t * .25, 1.62 + Math.sin(s.t * 1.4) * .03);
    player.pose(-2.35, 1.5, .3, { y: .62, still: true, face: hold(s.t, [0, "worry"], [3.2, "flat"]) });
    player.hub.rotation.z = 1.45;
    s.cam([-.5, .62, 6.6], [-.25, 1.4, -.2], { to: [-.3, .74, 6], fov: 33, focus: "gary", ap: .6 });
  },
  report(s) {
    // Already walking away. He does not look back.
    s.set("aisle");
    const { gary, player } = s.cast;
    const go = smooth(s.t, .2, 4);
    gary.pose(.45, .6 - go * 4.8, PI - .06, { scale: GARY, yaw: hold(s.t, [0, 0], [.3, -.3], [2.1, 0]), face: "smug", pitch: -.05 });
    player.pose(-1.1, 2.3, .35, { yaw: hold(s.t, [0, 0], [.8, .5], [2.2, -.15]), pitch: hold(s.t, [0, .14], [2.2, .22]), face: "sulk", drop: .06 });
    s.cam([.35, 1.5, 6.3], [-.05, 1.35, 0], { to: [.1, 1.4, 5.7], fov: 32, focus: hold(s.t, [0, "gary"], [2, "player"]), ap: .75 });
  },
  shutter(s) {
    // Halfway down. It stops. Gold glasses.
    s.set("aisle", { exposure: .66, key: [0xffe2b0, 1.2, -2, 7, 5], fill: [0xffd070, 70, 0, 1.4, -2.6], hemi: [0x8fc4b0, 0x3a3220, .5] });
    banks(s.dock.sets.aisle, [0, 1, 1, 1]);
    const open = s.t < .75 ? mix(.62, .33, smooth(s.t, 0, .75)) : s.t < 2.9 ? .33 : mix(.33, 0, smooth(s.t, 2.9, 3.65));
    gate(s, open);
    const { gary, player } = s.cast;
    const peek = smooth(s.t, .95, 1.5);
    gary.pose(.15, -2.75 + peek * .5, 0, { scale: GARY * .9, pitch: hold(s.t, [0, 0], [1, .16], [2.7, .02]), lift: -.05, roll: hold(s.t, [0, 0], [1.1, .15], [2.7, 0]), face: "flat", drop: hold(s.t, [0, 0], [1.2, .07]) });
    player.pose(-1.6, 1.55, PI - .3, { still: s.t < 2.9, pitch: hold(s.t, [0, 0], [3, .1]) });
    s.cam([.8, .85, 4.7], [.1, 1.05, -1.2], { to: [.55, .85, 4.3], fov: 30, focus: [.1, 1.2, -1.4], ap: .7 });
  },
  // After Hours. Wyatt's approved reference cut, on the player's tenth loss.
  chime(s) {
    s.set("aisle", { rimB: [0xffc04a, 60, 3, 3.2, -2.6] });
    const { gary } = s.cast;
    gary.pose(0, 0, 0, { scale: GARY, yaw: hold(s.t, [0, 0], [2, -.3], [2.8, .15]), face: hold(s.t, [0, "laugh"], [1.7, "smug"], [2.5, "flat"]), pitch: hold(s.t, [0, -.05], [1.75, 0]), tie: 0, drop: hold(s.t, [0, 0], [1.8, .03]) });
    s.cam([4.3, 1.4, 1.9], [0, 1.6, 0], { to: [.75, 1.45, 4.6], fov: 31, focus: "gary", ap: .85 });
  },
  lastcarts(s) {
    // Three banks, back to front. One tired little pusher, six carts, no hurry.
    const on = [1, Number(s.t < 3.4), Number(s.t < 2.2), Number(s.t < 1)];
    banks(s.dock.sets.aisle, on);
    const left = (on[1] + on[2] + on[3]) / 3;
    s.set("aisle", { exposure: .6 + left * .2, key: [0xfff0d6, 1 + left * 1.2, -2.6, 7, 5], hemi: [0xbfe4ff, 0x4d4032, .34 + left * .4] });
    const { gary } = s.cast;
    const x = -7.6 + s.t * 2.75;
    gary.pose(0, 0, 0, { scale: GARY, yaw: s.t < 4.1 ? T.MathUtils.clamp(toward(0, 1, x, -3) > 0 ? 2.4 : -2.4, -.72, .72) * smooth(Math.abs(s.t - 2.75), .15, 1) : 0, face: hold(s.t, [0, "flat"], [3.8, "sulk"]), tie: .03 });
    pusher(s, x - .2, -2.6, .02);
    const { train } = s.dock;
    train.visible = true;
    train.position.set(x + 6.1, 0, -2.6);
    s.cam([.4, 1.55, 6.6], [0, 1.5, 0], { to: [.1, 1.85, 8.6], fov: 34, focus: hold(s.t, [0, "gary"], [.9, [0, 1.2, -2.6]], [4, "gary"]), ap: .8 });
  },
  knot(s) {
    s.set("aisle", { ...AFTER });
    banks(s.dock.sets.aisle, [1, 0, 0, 0]);
    // Square it. Hold it. Lose it.
    s.cast.gary.pose(0, 0, 0, { scale: GARY, face: "sulk", still: true, pitch: hold(s.t, [0, 0], [.35, .06], [.9, 0], [1.75, .09]), tie: s.t < .4 ? .17 : s.t < 1.62 ? mix(.17, 0, smooth(s.t, .4, .8)) : -.24 * smooth(s.t, 1.62, 1.78) });
    s.cam([.4, .66, 3.2], [0, .68, 1.1], { to: [.25, .7, 2.95], fov: 25, focus: [0, .7, 1.38], ap: 1 });
  },
  clock(s) {
    s.set("aisle", { ...AFTER, rimA: [0xffe0a0, 40, -2.4, 4.6, -5.6] });
    banks(s.dock.sets.aisle, [1, 0, 0, 0]);
    const tick = Math.floor(s.t + .3);
    const { hands } = s.dock.sets.aisle;
    hands[0].rotation.z = -(10 + 20 / 60) * PI / 6;
    hands[1].rotation.z = -20 * PI / 30;
    hands[2].rotation.z = -(38 + tick) * PI / 30;
    s.cast.gary.pose(1.5, -4.6, PI - .55, { scale: GARY, yaw: hold(s.t, [0, 0], [.3, .2]), pitch: hold(s.t, [0, 0], [.3, -.18], [2, -.05]), still: true });
    s.cam([-.35, 2.05, -1.6], [-1.05, 2.9, -8.4], { to: [-.5, 2.1, -2.2], fov: 29, focus: [-1.35, 3.4, -8.5], ap: .8 });
  },
  overtime(s) {
    s.set("aisle", { ...AFTER });
    banks(s.dock.sets.aisle, [1, 0, 0, 0]);
    s.cast.gary.pose(0, 0, 0, { scale: GARY, yaw: hold(s.t, [0, .7], [.25, 0]), pitch: hold(s.t, [0, -.08], [.4, .03], [3, .16]), face: "sulk", tie: -.24, drop: hold(s.t, [0, .03], [3, .11]) });
    s.cam([.35, 1.5, 4.7], [0, 1.6, .2], { to: [.12, 1.55, 3.9], fov: 26, focus: "gary", ap: 1 });
  },
  lightsout(s) {
    const lit = s.t < 1.25;
    banks(s.dock.sets.aisle, [Number(lit), 0, 0, 0]);
    s.set("aisle", { ...AFTER, exposure: lit ? .6 : .14 });
    // The light goes. He is still there.
    s.cast.gary.pose(0, 0, 0, { scale: GARY, face: "sulk", tie: -.24, drop: .1, pitch: .15, still: true });
    s.cam([.1, 1.85, 8.6], [0, 1.6, 0], { to: [.1, 1.95, 9], fov: 34, focus: "gary", ap: .4 });
  },
};
const AFTER = { exposure: .62, key: [0xffd9a0, 1.5, -1.6, 7, 4], hemi: [0x7fa8d8, 0x3a3026, .3], rimA: [0x6f9cff, 34, -3, 3.4, -3], rimB: [0xffb050, 34, 3, 3, -2.6], fill: [0xffcf90, 10, 1.6, 2, 4.4] };

const winning = {
  banana(s) {
    // Silence. One banana crosses the entire floor.
    s.set("aisle", { exposure: .7, key: [0xffecc8, 2, -2.6, 7, 5] });
    const roll = 1 - (1 - Math.min(1, s.t / 2.62)) ** 2.1;
    const x = -6.2 + roll * 5.1, z = 2.9 - roll * 1.62;
    fruit(s, x, z, roll * PI * 7, .12 + .05 * Math.abs(Math.sin(roll * PI * 7)));
    s.cast.gary.pose(.3, .1, -.1, { scale: GARY, face: "worry", still: true, yaw: -.5, pitch: .1 });
    s.cam(s.steady ? [-2.4, .5, 6.6] : [x - .6, .36, z + 2.5], s.steady ? [-2.2, .5, 1.6] : [x + .55, .32, z - .4], { fov: s.steady ? 40 : 34, focus: [x, .2, z], ap: .95, shake: burst(s.t, 2.6, .025) });
  },
  organic(s) {
    s.set("aisle", { exposure: .72, rimB: [0xffc04a, 60, 3, 3.2, -2.6] });
    fruit(s, -1.05, 1.35, PI * 7);
    s.cast.gary.pose(.3, .1, -.1, { scale: GARY, yaw: hold(s.t, [0, -.34], [2.2, .06]), pitch: hold(s.t, [0, .24], [2.2, .05]), face: "sulk", drop: hold(s.t, [0, .02], [.55, .12]), tie: .12 });
    s.cam([-1.25, .8, 5.1], [0, 1.4, .3], { to: [-.75, 1.25, 4.3], fov: 29, focus: "gary", ap: 1 });
  },
  requiem(s) {
    s.set("aisle", { exposure: .66, key: [0xffecc8, 2.6, -.4, 8, 2], hemi: [0x9fc8d8, 0x3a3026, .34] });
    banks(s.dock.sets.aisle, [1, 0, 0, 0]);
    fruit(s, -1.05, 1.35, PI * 7);
    s.cast.gary.pose(.3, .1, -.1, { scale: GARY, yaw: -.1, pitch: hold(s.t, [0, .05], [.5, .24]), lift: hold(s.t, [0, 0], [.55, -.09]), roll: hold(s.t, [0, 0], [.6, .05]), face: "frown", drop: hold(s.t, [0, .12], [.7, .17]), tie: hold(s.t, [0, .12], [.7, -.24]) });
    // Straight up and away, like the end of an opera.
    s.cam([-.3, 2.5, 5.2], [0, 1, .3], { to: [-.1, 5, 6.4], fov: 36, focus: "gary", ap: .4 });
  },
  classified(s) {
    s.set("aisle", { exposure: .72 });
    const { folder } = s.dock.evidence;
    folder.visible = true;
    // It slides out from under his crate.
    const slip = 1 - (1 - Math.min(1, s.t / .7)) ** 3;
    folder.position.set(mix(1.9, 0, slip), .04, mix(-.6, 1.5, slip));
    folder.rotation.y = mix(-1.1, -.07, slip);
    s.cast.player.pose(-.15, mix(-3, -1.05, smooth(s.t, .4, 1.6)), 0, { pitch: hold(s.t, [0, 0], [1.4, .3]), face: hold(s.t, [0, "flat"], [1.8, "shock"]), yaw: hold(s.t, [0, 0], [2.5, .16]), drop: hold(s.t, [0, 0], [1.6, .06]) });
    s.cam([.25, 2.3, 5], [0, .75, .6], { to: [.1, 2, 4.4], fov: 34, focus: [0, .5, .9], ap: .4 });
  },
  witness(s) {
    s.set("aisle", { exposure: .72 });
    const { folder } = s.dock.evidence;
    folder.visible = true;
    folder.position.set(-.6, .04, 1.9);
    folder.rotation.y = .4;
    // Look up. He was there. Look again.
    const gone = s.t > 1.95;
    if (!gone) pusher(s, mix(.55, 1.15, smooth(s.t, 1, 1.7)), -4.8, mix(.9, 0, smooth(s.t, .9, 1.3)));
    s.cast.player.pose(-.75, .9, .1, { yaw: hold(s.t, [0, 0], [.55, .62], [1.25, -.05], [2.1, .75], [2.9, 0]), pitch: hold(s.t, [0, .2], [.5, 0]), face: hold(s.t, [0, "flat"], [1.25, "worry"], [2.2, "shock"], [2.95, "worry"]), drop: hold(s.t, [0, .06], [1.3, 0]) });
    s.cam([.35, 1.35, 4.9], [0, 1.4, 0], { to: [.2, 1.38, 4.4], fov: 30, focus: hold(s.t, [0, "player"], [.65, [.6, 1, -4.8]], [1.3, "player"]), ap: .95 });
  },
};

const identity = {
  board(s) {
    s.set("dock");
    const { player, kevin } = s.cast;
    player.pose(.35, -.7, -.3, { yaw: -.2, pitch: -.1, face: "smile" });
    kevin.pose(2.35, -1, -.4, { yaw: hold(s.t, [0, 0], [1.2, -.2]), pitch: -.08, face: hold(s.t, [0, "smug"], [1.1, "frown"]) });
    s.cam([-1.7, 1.9, 3.9], [-1.55, 3.3, -2], { to: [-1.05, 2, 4.4], look: [-.75, 2.55, -1.6], fov: 34, focus: [-2.2, 3.4, -1.9], ap: .5 });
  },
  mirror(s) {
    s.set("dock", { key: [0xffd9b0, 2.4, -3, 6, -2] });
    const { player, kevin } = s.cast;
    const nudge = at => ({ tilt: hold(s.t, [0, 0], [at, .22], [at + .32, 0]), drop: hold(s.t, [0, 0], [at, -.05], [at + .32, 0]) });
    // Their backs in the room. Their faces in the polished door.
    s.reflect(true);
    player.pose(-2.1, -2.6, PI, { ...nudge(.7), roll: hold(s.t, [0, 0], [2.05, .13], [2.6, 0]), face: "smile" });
    kevin.pose(2.1, -2.6, PI, { ...nudge(1.25), roll: hold(s.t, [0, 0], [2.45, .13], [3, 0]), yaw: hold(s.t, [0, 0], [1.05, .12], [1.2, 0]), face: "smile" });
    s.cam([.12, 1.4, 1.5], [0, 1.2, -5.2], { to: [0, 1.36, 1.1], fov: 27, focus: [0, 1.4, -5.2], ap: .9 });
  },
  copy(s) {
    s.set("dock");
    const { player, kevin } = s.cast;
    const nudge = at => ({ tilt: hold(s.t, [0, 0], [at, .2], [at + .3, -.05], [at + .5, 0]), drop: hold(s.t, [0, 0], [at, -.06], [at + .3, 0]) });
    player.pose(-1.12, .2, .1, { ...nudge(.4), roll: hold(s.t, [0, 0], [1.5, .12], [2.2, 0]), face: hold(s.t, [0, "smile"], [2.4, "flat"]), yaw: hold(s.t, [0, 0], [2.55, .2]) });
    kevin.pose(1.12, .2, -.1, { ...nudge(.85), roll: hold(s.t, [0, 0], [1.85, .12], [2.55, 0]), face: hold(s.t, [0, "smile"], [2.8, "flat"]), yaw: hold(s.t, [0, 0], [.7, -.14], [.9, 0]) });
    s.cam([0, 1.2, 5.3], [0, 1.22, 0], { to: [0, 1.3, 4.7], fov: 32, focus: [0, 1.2, 1], ap: .7 });
  },
  caught(s) {
    s.set("dock", { fill: [0xff7a3c, 40, 3, 2, 2] });
    const { player } = s.cast;
    player.pose(0, .1, .1, { yaw: smooth(s.t, .1, 1.1) * .62, face: hold(s.t, [0, "flat"], [1, "frown"]), drop: hold(s.t, [0, 0], [1.05, .04]) });
    s.cam([-.25, 1.2, 4], [.05, 1.25, .3], { to: [-.15, 1.22, 3.6], fov: 26, focus: "player", ap: 1 });
  },
  accuse(s) {
    s.set("dock", { rimA: [0x2be6ff, 60, -3, 3.2, -2.6] });
    const { player, kevin } = s.cast;
    // Half a wheel closer.
    const inch = smooth(s.t, .1, .55) * .3;
    kevin.pose(-.5 + inch, .35, .22, { yaw: hold(s.t, [0, .2], [.6, .1], [1.9, .3]), pitch: hold(s.t, [0, 0], [.2, -.08], [.6, .07], [2.2, .02]), face: hold(s.t, [0, "flat"], [.6, "glare"]) });
    player.pose(1.75, .95, -.75, { yaw: -.1, face: "flat" });
    s.cam([.25, 1.18, 4.2], [.05, 1.26, .3], { to: [.15, 1.22, 3.8], fov: 28, focus: "kevin", ap: 1 });
  },
  gasp(s) {
    s.set("dock", { fill: [0xff7a3c, 40, 3, 2, 2] });
    s.cast.player.pose(0, .1, -.12, { yaw: -.3, lift: hold(s.t, [0, 0], [.12, .08], [.26, 0]), pitch: hold(s.t, [0, 0], [.12, -.12], [.5, 0]), face: s.t < .1 ? "flat" : "shock", drop: hold(s.t, [0, 0], [.14, .07]) });
    s.cam([.2, 1.22, 3.6], [0, 1.26, .3], { to: [.15, 1.22, 3.3], fov: 25, focus: "player", ap: 1 });
  },
  theft(s) {
    s.set("dock", { rimA: [0x2be6ff, 60, -3, 3.2, -2.6] });
    const { player, kevin } = s.cast;
    kevin.pose(-.2, .55, .15, { yaw: hold(s.t, [0, .2], [1.7, .02]), pitch: hold(s.t, [0, -.05], [.45, .1], [1.75, -.07]), face: hold(s.t, [0, "glare"], [1.6, "frown"]) });
    player.pose(1.95, .8, -.75, { yaw: -.1, face: "worry" });
    s.cam([.12, 1.2, 3.7], [-.05, 1.27, .4], { to: [.02, 1.24, 3.2], fov: 26, focus: "kevin", ap: 1 });
  },
  shared(s) {
    s.set("dock");
    const { player, kevin } = s.cast;
    const both = { tilt: hold(s.t, [0, 0], [1.35, .2], [1.7, 0]), drop: hold(s.t, [0, 0], [1.35, -.06], [1.7, 0]) };
    // Same gesture. Same instant. He crosses behind and has seen worse.
    kevin.pose(-1.3, .1, .12, { yaw: hold(s.t, [0, .42], [.75, 0], [2.05, .5]), face: "frown", ...both });
    player.pose(1.3, .1, -.12, { yaw: hold(s.t, [0, -.42], [.75, 0], [2.05, -.5]), face: "frown", ...both });
    pusher(s, mix(-3.6, 3.6, s.t / s.d), -2.9, 0);
    s.cam([0, 1.15, 5.7], [0, 1.2, 0], { to: [0, 1.2, 6.1], fov: 32, focus: [0, 1.2, .9], ap: .6 });
  },
};

export const STAGING = {
  opening, travel: travelling, gary: garys, refrigeration, loss: losing, victory: winning, identity,
};

// Shared business.
function burst(t, at, size) {
  return t < at ? 0 : size * Math.exp(-(t - at) * 8);
}

function film(s, peel, stuck) {
  const { film: sheet } = s.dock.props;
  sheet.visible = peel < 1;
  if (stuck) {
    sheet.position.set(stuck.x, stuck.y, stuck.z);
    sheet.rotation.set(.1, stuck.yaw, stuck.roll);
    sheet.scale.setScalar(stuck.scale);
    return;
  }
  sheet.scale.setScalar(1);
  sheet.position.set(-peel * 1.5, 1.57 + peel * .7, -.86 + peel * .9);
  sheet.rotation.set(0, -peel * 1.2, peel * .8);
}

function fruit(s, x, z, spin, y = .12) {
  const { fruit: banana } = s.dock.evidence;
  banana.visible = true;
  banana.position.set(x, y, z);
  banana.rotation.set(0, .27 + spin, .05);
}

function gate(s, open) {
  const { gate: frame, curtain } = s.dock.sets.aisle;
  frame.visible = true;
  curtain.position.y = open * 5;
}

function beam(s, x, z, on) {
  const { blue } = s.dock.sets.aisle;
  blue.visible = on;
  blue.position.set(x, 0, z);
  if (on) s.spot(0x2a78ff, 110, x, 4.2, z);
}

function drive(s, x, speed) {
  const { truck, wheels, lamps, town } = s.dock.sets.street;
  const travelled = s.ctx.reducedMotion ? 0 : s.t * 9 * speed;
  truck.position.set(x, s.ctx.reducedMotion ? 0 : Math.sin(s.t * 17) * .012, 0);
  lamps.position.x = -(travelled % 6.6);
  town.position.x = -travelled * .12;
  for (const hub of wheels) hub.rotation.z = -(travelled + x) / .52;
  s.dock.sets.street.depot.visible = !speed;
}

function truckSway(s, amount) {
  const { van, lamp, gleam } = s.dock.sets.hold;
  const wave = s.ctx.reducedMotion ? 0 : s.time;
  lamp.rotation.z = Math.sin(wave * 2.3) * .16 * amount;
  van.position.y = Math.sin(wave * 19) * .006;
  gleam.position.x = s.ctx.reducedMotion ? 0 : 9 - (wave * 7) % 19;
  if (!s.ctx.reducedMotion) s.spot(0xffb066, 26, 9 - (wave * 7) % 19, 3, 1.6);
}

function liftDoors(s, shut) {
  const { doors, lights, hall, panel } = s.dock.sets.lift;
  s.set("lift");
  lights.visible = true;
  hall.visible = false;
  s.dock.sets.lift.beam.visible = false;
  panel.getObjectByName("Alarm").visible = false;
  // The camera sits in the doorway when they are shut. Leave a gap for it.
  const cutaway = ["restricted", "closedoor"].includes(s.shot.id);
  doors.forEach((leaf, i) => {
    leaf.visible = cutaway || shut < .5;
    leaf.position.x = (i ? 1 : -1) * mix(4.2, 1.45, shut);
  });
}

const CREW = {
  player: [-1, .15, .05], wayne: [1.02, -.55, -.05], kevin: [-2.75, -.6, .12], karen: [2.6, .1, -.12],
};
function crew(s, entering, acting = {}) {
  for (const [id, [x, z, angle]] of Object.entries(CREW)) {
    const { x: ax = x, z: az = z, angle: aa = angle, ...pose } = acting[id] ?? {};
    s.cast[id].pose(ax, az + entering * 5.4, aa, { face: id === "player" ? "smile" : "flat", drop: id === "karen" ? .05 : 0, ...pose });
  }
}
function pair(s, his, yours) {
  crew(s, 0, { player: { x: -.98, z: .1, angle: .06, ...yours }, kevin: { x: .98, z: .1, angle: -.06, ...his }, wayne: { x: 3, z: -1.7 }, karen: { x: -3, z: -1.9, yaw: .3 } });
}
