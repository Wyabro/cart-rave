// Physical comedy for carts without limbs. A scene lists moves by second, and
// each one is a function of time, so a seek lands on the same frame every time.

/** [name, start second, amount, seconds]. The seconds are the hold for a look, a sink or a glance. */
/** @typedef {[string, number, number, number?]} Move */

const smooth = x => { const k = Math.max(0, Math.min(1, x)); return k*k*(3-2*k); };
/** Ease in, hold for `seconds`, ease out. */
const held = (t, seconds, rise = .24, fall = .32) => smooth(t/rise)*(1-smooth((t-rise-seconds)/fall));
const swell = (t, seconds) => Math.sin(Math.PI*Math.max(0, Math.min(1, t/seconds)))**.5;

// Each move adds to the pose: forward meters, height, yaw, pitch (nose down),
// roll, squash, a sideways slide of the glasses and the angle of a wheelie.
const MOVES = {
  // Crouch, jump, land heavily.
  hop(o, t, size, seconds = .46) {
    const u = t/seconds, tail = Math.exp(-Math.max(0, u-.8)*9);
    if (u < .2) o.squash -= .45*size*smooth(u/.2);
    else if (u < .8) { const k = (u-.2)/.6; o.lift += 4*size*k*(1-k); o.squash += .3*size*Math.sin(Math.PI*k); }
    else if (u < 2) o.squash -= .7*size*tail*Math.cos((u-.8)*9);
  },
  bounce(o, t, size, seconds = .8) {
    if (t < seconds) { const k = Math.abs(Math.sin(t*Math.PI/.2)); o.lift += size*k*swell(t, seconds); o.squash -= .5*size*(1-k); }
  },
  nod(o, t, size, seconds = .5) { if (t < seconds) o.pitch += size*Math.sin(Math.PI*t/seconds); },
  shake(o, t, size, seconds = .8) { if (t < seconds) { o.yaw += size*Math.sin(t*17)*swell(t, seconds); o.glance += 2*size*Math.sin(t*17+.6)*swell(t, seconds); } },
  tremble(o, t, size, seconds = 1) { if (t < seconds) { const k = size*swell(t, seconds); o.roll += k*Math.sin(t*71); o.yaw += .6*k*Math.sin(t*57+1); } },
  // Jump back, then roll in again as if nothing happened.
  flinch(o, t, size, seconds = .7) {
    const k = smooth(t/.13)*(1-smooth((t-.13-seconds)/.7));
    o.ahead -= size*k;
    o.pitch -= .35*size*smooth(t/.1)*(1-smooth((t-.12)/.3));
  },
  // Into something solid.
  bump(o, t, size, seconds = .4) {
    const k = t < .4*seconds ? smooth(t/(.4*seconds))**2 : 1-smooth((t-.4*seconds)/(.6*seconds));
    if (t < seconds) o.ahead += size*k;
    o.pitch += .22*size*smooth((t-.4*seconds)/.05)*(1-smooth((t-.4*seconds-.05)/.25));
  },
  // The glasses go first. The cart follows.
  look(o, t, angle, seconds = 1) { o.glance -= Math.sign(angle)*.3*held(t, seconds+.1, .14, .3); o.yaw += angle*held(t-.12, seconds, .3, .4); },
  eye(o, t, slide, seconds = .5) { o.glance += slide*held(t, seconds, .13, .16); },
  sink(o, t, depth, seconds = 1) { const k = held(t, seconds, .55, .5); o.squash -= depth*k; o.pitch += .35*depth*k; },
  wheelie(o, t, angle, seconds = .8) { if (t < seconds) o.rear += angle*Math.sin(Math.PI*t/seconds)**.8; },
};
// Reduced motion keeps the turns and drops the shaking and jumping.
const CALM = new Set(["look", "eye", "sink", "nod"]);

/**
 * @param {Record<string,number[]>} poses id to x, z, yaw, pitch
 * @param {Record<string,Move[]>|undefined} moves
 * @returns {Record<string,number[]>} id to x, z, yaw, pitch, lift, roll, squash, glance, rear
 */
export function applyMoves(poses, moves, time, still = false) {
  const out = {};
  for (const [id, [x, z, yaw, pitch]] of Object.entries(poses)) {
    const o = { ahead: 0, lift: 0, yaw: 0, pitch: 0, roll: 0, squash: 0, glance: 0, rear: 0 };
    for (const [name, at, amount, seconds] of moves?.[id] ?? []) {
      if (time > at && (!still || CALM.has(name))) MOVES[name](o, time-at, amount, seconds);
    }
    out[id] = [x - o.ahead*Math.sin(yaw), z - o.ahead*Math.cos(yaw), yaw+o.yaw, pitch+o.pitch, o.lift, o.roll, o.squash,
      Math.max(-.5, Math.min(.5, o.glance)), o.rear];
  }
  return out;
}
