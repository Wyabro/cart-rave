// Host-only objective for Officer Earl. Step once after each live Rapier tick.
// Durations in seconds, positions in meters. No random draws here, so a
// recorded fight plays back the same way.
//
// One rule carries all three phases. The light sees you, the dark does not.
// Hit him from the dark, or after his charge misses, and it counts.
import { clamp, distance, launch, slow, capRam } from "./bossMotion.js";
import { yawFromQuaternion, wrapAngleRad } from "../physics/cartHeading.js";

const tuning = {
  easy: {
    strikes: 2, notice: 1.15, range: 15, half: .36, sweep: .7, cruise: 11, chase: 17, wind: 1.2, homing: 0,
    slam: 6, winded: 2.8, charges: 1, turn: .34, hunch: 8, hear: 1.5, search: 2.4, stagger: 1.6,
  },
  medium: {
    strikes: 3, notice: .8, range: 17, half: .42, sweep: .95, cruise: 13, chase: 20.5, wind: .95, homing: .22,
    slam: 7, winded: 2.2, charges: 1, turn: .5, hunch: 8, hear: 1.5, search: 3, stagger: 1.3,
  },
  hard: {
    strikes: 3, notice: .5, range: 19.5, half: .47, sweep: 1.25, cruise: 15, chase: 23, wind: .72, homing: .6,
    slam: 11, winded: 1.6, charges: 2, turn: .68, hunch: 7, hear: 1.7, search: 3.6, stagger: 1,
  },
};
const SOLID_HIT = 7; // closing speed. Leaning on the bumper does not count.
const CAMERA_HIT = 2.7; // from the tripod to the middle of a cart
const CAMERA_RANGE = 13, CAMERA_HALF = .3, CAMERA_SWING = 1.15;
const NIGHT_BEAMS = 4;
const HIGH = 2.4; // above the light: a stage, or the top of a launch

// Night Shift. The stages with their ramps, then the three launch vents.
const solids = [
  { x0:-26.5, x1:-19.5, z0:-5, z1:24 }, { x0:19.5, x1:26.5, z0:-24, z1:5 },
];
const vents = [[0,0],[13,23],[-13,-23]].map(([x,z]) => ({ x0:x-2.5, x1:x+2.5, z0:z-2.5, z1:z+2.5 }));
// The low end of a ramp hides nobody.
const covers = [{ x0:-26.5, x1:-19.5, z0:-5, z1:15 }, { x0:19.5, x1:26.5, z0:-15, z1:5 }];
const RIM = 31, EDGE = 34.5, BODY = 2.9;
const beat = [[8,10],[-8,15],[-12,-9],[8,-15]].map(([x,z]) => ({ x, z }));
export const CAMERA_SPOTS = [{ x:10, z:-21, yaw:Math.PI }, { x:-10, z:21, yaw:0 }];

function crosses(a, b, r, pad) {
  // Slab test for a segment against a padded rectangle.
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x-a.x, r.x0-pad, r.x1+pad], [a.z, b.z-a.z, r.z0-pad, r.z1+pad]]) {
    if (Math.abs(d) < 1e-6) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const u = (lo-p)/d, v = (hi-p)/d;
    t0 = Math.max(t0, Math.min(u,v));
    t1 = Math.min(t1, Math.max(u,v));
    if (t0 > t1) return false;
  }
  return true;
}
const obstacles = [...solids, ...vents];
const inside = (p, r, pad) => p.x > r.x0-pad && p.x < r.x1+pad && p.z > r.z0-pad && p.z < r.z1+pad;
// A point close beside a wall counts from the nearest open spot, so nobody can
// hide by parking against a stage.
function clearOf(p, pad = BODY) {
  const r = obstacles.find(r => inside(p, r, pad));
  if (!r) return p;
  const sides = [
    { x:r.x0-pad-.05, z:p.z }, { x:r.x1+pad+.05, z:p.z }, { x:p.x, z:r.z0-pad-.05 }, { x:p.x, z:r.z1+pad+.05 },
  ];
  let best = sides[0];
  for (const side of sides) if (distance(p,side) < distance(p,best)) best = side;
  return best;
}
function pathClear(from, to, pad = BODY) {
  const a = clearOf(from,pad), b = clearOf(to,pad);
  return !obstacles.some(r => crosses(a, b, r, pad));
}
const edge = p => Math.max(Math.abs(p.x),Math.abs(p.z));
// The corners to drive around, a little wider than the test itself.
const turns = obstacles.flatMap(r => [[r.x0-4.2,r.z0-4.2],[r.x1+4.2,r.z0-4.2],[r.x0-4.2,r.z1+4.2],[r.x1+4.2,r.z1+4.2]])
  .map(([x,z]) => ({ x, z })).filter(p => edge(p) < 32 && !obstacles.some(r => inside(p, r, BODY)));

// Shortest drive between every pair of corners, worked out once. One corner is
// not always enough: the strip behind a stage takes two.
const legs = turns.map(a => turns.map(b => pathClear(a,b) ? distance(a,b) : Infinity));
turns.forEach((_, k) => turns.forEach((_, i) => turns.forEach((_, j) => {
  legs[i][j] = Math.min(legs[i][j], legs[i][k]+legs[k][j]);
})));

/** The corner to head for when a stage or vent is in the way. */
export function wayAround(from, to) {
  if (pathClear(from,to)) return to;
  const last = turns.map(c => pathClear(c,to) ? distance(c,to) : Infinity);
  let best = Infinity, pick = null;
  turns.forEach((c, i) => {
    const near = distance(from,c);
    if (near < 2.6 || !pathClear(from,c)) return;
    const cost = near + Math.min(...last.map((end, j) => legs[i][j]+end));
    if (cost < best) { best = cost; pick = c; }
  });
  return pick;
}

/** How far one ray of a beam travels before a stage stops it. */
export function reachOf(beam, yaw) {
  const end = { x:beam.x-Math.sin(yaw)*beam.range, z:beam.z-Math.cos(yaw)*beam.range };
  let reach = 1;
  for (const r of covers) {
    if (!crosses(beam, end, r, 0)) continue;
    let near = 0, far = 1;
    // Ten halvings put the edge within two centimeters.
    for (let i=0; i<10; i++) {
      const k = (near+far)/2;
      if (crosses(beam, { x:beam.x+(end.x-beam.x)*k, z:beam.z+(end.z-beam.z)*k }, r, 0)) far = k;
      else near = k;
    }
    reach = Math.min(reach, near);
  }
  return Math.max(.6, reach*beam.range);
}

/** Is this point in the light? The stages throw a shadow. */
export function lit(beam, p) {
  if (p.y > HIGH) return false;
  const dx = p.x-beam.x, dz = p.z-beam.z, d = Math.hypot(dx,dz);
  if (d > beam.range || d < .01) return false;
  // The cart is wider than a point, so nearby it fills more of the beam.
  if (Math.abs(wrapAngleRad(Math.atan2(-dx,-dz)-beam.yaw)) > beam.half + Math.min(.3, .7/d)) return false;
  return !covers.some(r => crosses(beam, p, r, 0));
}

/**
 * Which way a knock sends him. The raised stages used to stop most of the
 * hits, so a blocked one glances off to the nearest clear line.
 */
export function knockLine(from, dx, dz) {
  const yaw = Math.atan2(dx,dz);
  for (const bend of [0,.2,-.2,.4,-.4,.6,-.6,.8,-.8,1,-1,1.2,-1.2]) {
    const x = Math.sin(yaw+bend), z = Math.cos(yaw+bend);
    const end = { x:from.x+x*50, z:from.z+z*50 };
    if (!solids.some(r => crosses(from, end, r, 1.9))) return { x, z };
  }
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

// A checkpoint retry owes the same hits as getting there in one go.
const strikesIn = (phase, level) => phase === 1 ? level.strikes : phase === 2 ? 1 : 0;

export function createEarlFight(phase = 1, difficulty = "medium") {
  const level = tuning[difficulty] ?? tuning.medium;
  const axis = { forward: 0, turn: 0, boostHeld: false, boostCancel: false };
  const state = {
    time: 0, phase, phaseStart: 0, axis, level, strikes: strikesIn(phase, level), vulnerable: phase === 3,
    // Driving: patrol, search, pursue, wind, rush, winded
    move: "patrol", moveUntil: 0, rushDir: null,
    // Light. `exposure` fills while he can see you and empties in the dark.
    beams: [], cameras: [], exposure: 0, seen: false, alarms: 0, dark: 0,
    stunUntil: 0, openUntil: 0, creditUntil: 0, lastHit: "", ownCamera: false, whirl: { from:0, until:0, side:1 },
    cues: [], impact: { count: 0, ms: 0, strength: 0 }, line: { text: "", until: 0 },
    misses: 0, progressAt: 0, terminal: null, step, ram, isOpen, hintLevel, isFalling,
  };
  let carts = null, closing = 0, swing = 0, spin = 0, stop = 0, goal = beat[0], goalUntil = 0;
  let quietSince = 0, lostFor = 0, chain = 0, tippedFor = 0, stuckFor = 0, backUntil = 0;
  let slowRate = 0, slowUntil = 0, hitReady = 0, route = null, routeUntil = 0, halted = false, graceUntil = 1.5;
  let warned = 0, hits = 0, turnWanted = 0, outburst = 0, grudge = false, noise = 0;
  const lastSeen = { x:0, z:0 }, knock = { x:0, z:0, speed:0, until:0 };
  if (phase === 2) deploy();

  function cue(name) { if (state.cues.length < 12) state.cues.push(name); }
  function say(text, seconds = 2.4) {
    state.line.text = text;
    state.line.until = state.time + seconds;
  }
  function impact(ms, strength) {
    state.impact.count++;
    state.impact.ms = ms;
    state.impact.strength = strength;
  }
  function move(name, seconds) {
    state.move = name;
    state.moveUntil = state.time + seconds;
  }
  function brakeFor(seconds, rate) {
    slowRate = rate;
    slowUntil = state.time + seconds;
  }
  // Out of breath, or seeing stars.
  function isOpen() { return state.time < state.openUntil || state.move === "winded"; }
  // Knocked off the roof by the player, and past the point of coming back.
  function isFalling() {
    if (state.phase !== 3 || !state.creditUntil || state.time > state.creditUntil) return false;
    const body = carts?.[1]?.body;
    if (!body) return false;
    const g = body.translation();
    if (g.y < -1) return true;
    if (edge(g) <= 36.5) return false;
    const bv = body.linvel?.();
    if (!bv) return false;
    const outwardX = Math.abs(g.x) > 36.5 && g.x * bv.x > 0;
    const outwardZ = Math.abs(g.z) > 36.5 && g.z * bv.z > 0;
    return outwardX || outwardZ || bv.y < -0.25;
  }
  function hintLevel() {
    const waiting = state.time - state.progressAt;
    return waiting > 40 || state.misses >= 6 ? 2 : waiting > 20 || state.misses >= 3 ? 1 : 0;
  }
  function progress() {
    state.progressAt = state.time;
    state.misses = 0;
  }
  function deploy() {
    state.cameras = CAMERA_SPOTS.map((spot, i) => ({
      ...spot, home: spot.yaw, at: state.time, side: i ? 1 : -1, broken: false,
      half: CAMERA_HALF, range: CAMERA_RANGE, vx: 0, vz: 0,
    }));
  }
  function stun(seconds) {
    if (state.move === "rush") endRush();
    state.stunUntil = Math.max(state.stunUntil, state.time + seconds);
    chain = 0;
    brakeFor(.5, 3);
  }
  function whirl(p) {
    state.whirl.from = state.time;
    state.whirl.until = state.time + .95;
    state.whirl.side = p.x*3 + p.z > 0 ? 1 : -1;
  }
  function look(p) {
    lastSeen.x = p.x;
    lastSeen.z = p.z;
  }

  // A hit used to send him off to look somewhere else, so a player who kept
  // ramming never met a charge. Now he comes back at whoever is still in reach.
  // Get behind a stage, or far away, and he still has to search for you.
  const inReach = (p, g, d) => d < 26 && d > 5 && p.y < HIGH && pathClear(g,p);

  function search(p, seconds = level.search) {
    look(p);
    quietSince = state.time;
    move("search", seconds);
  }

  function alarm(p) {
    state.alarms++;
    state.misses++;
    state.exposure = 1;
    lostFor = 0;
    look(p);
    cue("alarm");
    const shouts = ["Stop right there!", "You're in a restricted area!", "I have you on camera!", "Hands where I can see them!"];
    // Carts have no hands. He has asked before.
    say(shouts[(state.alarms-1) % shouts.length], 1.8);
    if (state.phase === 3) chain = level.charges;
    move("pursue", 6);
  }

  function advance() {
    state.phase++;
    state.phaseStart = state.time;
    state.strikes = strikesIn(state.phase, level);
    state.vulnerable = state.phase === 3;
    state.openUntil = 0;
    state.exposure = 0;
    state.creditUntil = 0;
    grudge = false;
    stun(state.phase === 3 ? 1.9 : 1.4);
    move("patrol", 0);
    graceUntil = state.stunUntil + 1.4;
    quietSince = graceUntil;
    hitReady = state.time + 1.2;
    progress();
    cue("promote");
    impact(35, .9);
    if (state.phase === 2) {
      deploy();
      say("Fine. We'll use the good cameras.");
    } else {
      // The Code Brown scene cuts in here. Save the line for his return.
      state.cameras = [];
      state.line.until = 0;
      outburst = state.time + .3;
    }
  }

  // Credited rams, reported by the simulation before the objective step.
  function ram(victim) {
    if (state.terminal || !carts) return;
    const slamCap = level.slam * (state.phase === 1 ? .78 : 1) * (state.move === "rush" ? 1.6 : 1);
    const solid = closing >= SOLID_HIT, open = isOpen();
    const unseen = !state.seen && ["patrol","search"].includes(state.move) && state.time >= state.stunUntil;
    const counts = solid && (open || unseen);
    const bossCap = !solid ? 6 : state.phase < 3 ? counts ? 13 : 5 : counts ? 60 : 12;
    if (victim === 0) {
      capRam(carts[0], slamCap);
      if (carts[1]?.pendingRam) capRam(carts[1], bossCap);
      if (state.move === "rush") {
        state.misses++;
        endRush();
        chain = 0;
        search(carts[0].body.translation(), 1.2);
        graceUntil = state.time + 1.5;
        cue("caught");
      }
      return;
    }
    if (victim !== 1) return;
    capRam(carts[1], bossCap);
    if (carts[0]?.pendingRam) capRam(carts[0], slamCap);
    if (!solid || state.time < hitReady) return;
    // Still seeing stars. He can neither take the hit nor brace for it.
    if (!counts && state.time < state.stunUntil) return;
    const a = carts[0].body.translation(), b = carts[1].body.translation();
    if (!counts) {
      // Head on, in the light, he does not budge. The player bounces off.
      hitReady = state.time + .8;
      carts[0].pendingRam = null;
      const n = distance(a,b) || 1, reach = { x:a.x+(a.x-b.x)/n*6, z:a.z+(a.z-b.z)/n*6 };
      launch(carts[0].body, a.x-b.x, a.z-b.z, edge(reach) > EDGE ? 3 : 7, 1);
      state.misses++;
      cue("block");
      impact(0, .4);
      return;
    }
    hitReady = state.time + (state.phase === 3 ? .9 : 1.6);
    state.lastHit = open ? "open" : "ambush";
    state.openUntil = 0;
    state.exposure = 0;
    whirl(a);
    if (state.phase === 3) {
      // Every hit loosens another bolt, so he travels farther each time.
      hits++;
      state.creditUntil = state.time + 4;
      const line = knockLine(b, b.x-a.x, b.z-a.z);
      const speed = 11 + 5*Math.min(4,hits);
      launch(carts[1].body, line.x, line.z, speed, 3);
      Object.assign(knock, line, { speed, until:state.time + .8 });
      stun(level.stagger);
      slowUntil = 0; // Let him slide.
      search(a);
      state.moveUntil = state.stunUntil + level.search;
      grudge = true;
      if (hits === 1) say("This vehicle is evidence!");
      progress();
      cue("strike");
      impact(30, .9);
      return;
    }
    const cameras = state.cameras.filter(c => !c.broken).length;
    if (state.phase === 2 && cameras) {
      // It rattles him, but the cameras still have it covered.
      stun(level.stagger);
      search(a);
      state.moveUntil = state.stunUntil + level.search;
      grudge = true;
      cue("strike");
      impact(20, .6);
      say("The cameras saw that.", 1.8);
      return;
    }
    progress();
    if (--state.strikes <= 0) return advance();
    stun(level.stagger);
    // He turns toward the noise. Be somewhere else.
    search(a);
    state.moveUntil = state.stunUntil + level.search;
    grudge = true;
    say(state.strikes === 1 ? "Watch the antenna!" : "Who's there?", 2);
    cue("strike");
    impact(30, .8);
  }

  function breakCamera(c, v, own) {
    c.broken = true;
    c.vx = v.x;
    c.vz = v.z;
    progress();
    cue("camera");
    impact(own ? 45 : 25, own ? 1 : .7);
    const left = state.cameras.filter(o => !o.broken).length;
    if (own) {
      state.ownCamera = true;
      state.openUntil = state.time + level.winded;
      whirl(c);
      stun(level.winded);
      move("patrol", 0);
      cue("dazed");
      say("That one was already broken.", 2.8);
    } else {
      if (state.move === "patrol" || state.move === "search") search(c);
      say(left ? "That was company property!" : "I don't need cameras.", 2.4);
    }
  }

  function watchCameras(p, v, g, bv, dt) {
    for (const c of state.cameras) {
      if (c.broken) continue;
      const age = state.time - c.at;
      c.yaw = c.home + c.side*CAMERA_SWING*Math.sin(age*level.sweep*.75);
      if (age < 1.2) continue;
      if (p.y < HIGH && distance(c,p) < CAMERA_HIT && Math.hypot(v.x,v.z) > 4) breakCamera(c, v, false);
      else if (g.y < HIGH && distance(c,g) < CAMERA_HIT+.6 && state.move === "rush") breakCamera(c, bv, true);
    }
  }

  // Where every light is pointing now, then whether it is pointing at you.
  function shine(p, g, boss, dt) {
    const yaw = yawFromQuaternion(boss.rotation());
    state.beams.length = 0;
    state.dark = Math.max(0, state.stunUntil - state.time, state.openUntil - state.time, state.move === "winded" ? .1 : 0);
    const chasing = ["pursue","wind","rush"].includes(state.move);
    if (state.phase === 3) {
      spin = wrapAngleRad(spin + (chasing ? 0 : level.turn*dt));
      for (let i=0; i<NIGHT_BEAMS; i++) {
        state.beams.push({ x:g.x, z:g.z, yaw:wrapAngleRad(spin+i*Math.PI/2), half:.17, range:level.range-1 });
      }
    } else {
      swing += dt*level.sweep;
      const aim = chasing ? wrapAngleRad(Math.atan2(-(p.x-g.x),-(p.z-g.z))-yaw)
        : state.move === "search" ? wrapAngleRad(Math.atan2(-(lastSeen.x-g.x),-(lastSeen.z-g.z))-yaw) + .5*Math.sin(swing*1.7)
          : .85*Math.sin(swing);
      const now = state.lamp ?? 0;
      state.lamp = now + clamp(wrapAngleRad(aim-now), -2.4*dt, 2.4*dt);
      state.beams.push({ x:g.x, z:g.z, yaw:wrapAngleRad(yaw+state.lamp), half:level.half, range:level.range });
    }
    const quiet = state.dark > 0 || state.time < graceUntil || g.y > HIGH || g.y < -.5;
    const ownLight = !quiet && state.beams.some(b => lit(b, p));
    const onCamera = !quiet && state.cameras.some(c => !c.broken && state.time-c.at > 1.2 && lit(c, p));
    state.seen = ownLight || onCamera;
    if (chasing) {
      if (state.seen) look(p);
      return;
    }
    if (!state.seen || quiet) {
      state.exposure = Math.max(0, state.exposure - dt/1.1);
      if (!state.exposure) warned = 0;
      return;
    }
    if (!warned) {
      warned = state.time;
      cue("spot");
    }
    // Close to him there is less to work out.
    const near = distance(p,g) < 7 ? 1.4 : 1;
    state.exposure = Math.min(1, state.exposure + near*dt/level.notice);
    if (state.exposure >= 1) alarm(p);
  }

  function detour(g, to) {
    if (route && state.time < routeUntil && distance(g,route) > 2.6 && pathClear(g,route)) return route;
    route = wayAround(g,to);
    routeUntil = state.time + .8;
    return route;
  }

  function steer(g, target, boss, gain = 2.6) {
    let to = { x:clamp(target.x,-RIM,RIM), z:clamp(target.z,-RIM,RIM) };
    const open = clearOf(g, BODY-.6);
    // Leave by the nearest side before thinking about anyone else.
    if (open !== g) {
      const n = distance(g,open) || 1;
      to = { x:g.x+(open.x-g.x)/n*7, z:g.z+(open.z-g.z)/n*7 };
    } else if (!pathClear(g,to)) to = detour(g,to) ?? to;
    const yaw = yawFromQuaternion(boss.rotation());
    const diff = wrapAngleRad(Math.atan2(-(to.x-g.x),-(to.z-g.z))-yaw);
    turnWanted = clamp(diff*gain, -1, 1);
    return diff;
  }

  function throttle(g, boss, diff, top, dt) {
    const v = boss.linvel(), speed = Math.hypot(v.x,v.z);
    const next = { x:g.x+v.x*.36, z:g.z+v.z*.36 };
    const danger = speed > 3 && edge(next) > EDGE && edge(next) > edge(g);
    if (danger) halted = true;
    else if (Math.abs(diff) < .5) halted = false;
    if (halted) {
      if (speed > 1) slow(boss, 6, dt);
      else axis.forward = Math.abs(diff) > .5 ? .4 : 1;
      return;
    }
    const limit = Math.abs(diff) > .9 ? Math.min(top, 9) : top;
    // Ease off the throttle first. The motor beats any amount of braking.
    axis.forward = clamp((limit-speed)*.5+.12, 0, 1);
    if (speed > limit+1) slow(boss, Math.min(6, (speed-limit)*1.5), dt);
    stuckFor = speed < 1.2 ? stuckFor+dt : 0;
    if (stuckFor > .8) {
      stuckFor = 0;
      backUntil = state.time + .6;
    }
  }

  function endRush(wall = false) {
    if (state.move !== "rush" || !carts?.[1]?.body) return;
    carts[1].ramBoostActiveUntilMs = 0;
    brakeFor(wall ? .4 : .55, wall ? 8 : 3);
  }

  function startWind() {
    state.rushDir = null;
    move("wind", level.wind);
    cue("charge");
  }

  // Tire grip stops a sideways cart almost at once. Without this a hit from the
  // side went nowhere, while one from behind sent him across the roof.
  function slide(boss, dt) {
    if (state.time >= knock.until) return;
    knock.speed *= Math.exp(-.9*dt);
    const v = boss.linvel(), short = knock.speed - (v.x*knock.x + v.z*knock.z);
    const k = clamp(short, 0, 4) * boss.mass();
    if (k) boss.applyImpulse({ x:knock.x*k, y:0, z:knock.z*k }, true);
  }

  function drive(p, g, v, boss, dt) {
    turnWanted = 0;
    decide(p, g, v, boss, dt);
    // Turn the wheel at a human rate instead of snapping lock to lock.
    axis.turn += clamp(turnWanted-axis.turn, -7*dt, 7*dt);
    if (g.y > 0 && state.time < slowUntil) slow(boss, slowRate, dt);
  }

  function decide(p, g, v, boss, dt) {
    axis.forward = 0;
    axis.boostHeld = false;
    axis.boostCancel = state.move !== "wind" && state.move !== "rush";
    if (g.y < 0 || state.time < state.stunUntil) {
      axis.boostCancel = true;
      return;
    }
    if (state.time < backUntil) {
      const yaw = yawFromQuaternion(boss.rotation());
      const behind = { x:g.x+Math.sin(yaw)*4, z:g.z+Math.cos(yaw)*4 };
      axis.forward = edge(behind) > EDGE ? 1 : -1;
      turnWanted = .6;
      return;
    }
    const d = distance(p,g), bv = boss.linvel(), speed = Math.hypot(bv.x,bv.z);

    if (state.move === "wind") {
      const lead = state.phase === 1 ? .08 : .2;
      const aim = { x:p.x+v.x*lead, z:p.z+v.z*lead };
      const diff = steer(g, aim, boss, 3.4);
      axis.boostHeld = true;
      if (speed > 6) slow(boss, 3.2, dt);
      if (state.time < state.moveUntil) return;
      const n = distance(aim,g) || 1;
      // Get around behind him in time and he still goes, past you. He has
      // committed, and a miss is what opens him.
      const past = Math.abs(diff) > 1.3 ? yawFromQuaternion(boss.rotation())+Math.sign(diff)*1.3 : null;
      state.rushDir = past === null ? { x:(aim.x-g.x)/n, z:(aim.z-g.z)/n } : { x:-Math.sin(past), z:-Math.cos(past) };
      axis.boostHeld = false;
      axis.forward = 1;
      if (!pathClear(g, p, 2)) {
        axis.boostCancel = true;
        chain = 0;
        state.exposure = 0;
        graceUntil = Math.max(graceUntil, state.time + .5);
        search(p);
      } else move("rush", clamp((n+10)/31, .5, 1.1));
      return;
    }
    if (state.move === "rush") {
      const r = state.rushDir;
      const want = Math.atan2(p.x-g.x, p.z-g.z), have = Math.atan2(r.x,r.z);
      const bend = clamp(wrapAngleRad(want-have), -level.homing*dt, level.homing*dt);
      if (d > 4) {
        r.x = Math.sin(have+bend);
        r.z = Math.cos(have+bend);
      }
      turnWanted = clamp(wrapAngleRad(Math.atan2(-r.x,-r.z)-yawFromQuaternion(boss.rotation()))*2.4, -1, 1);
      axis.forward = 1;
      const next = { x:g.x+bv.x*.3, z:g.z+bv.z*.3 };
      const wall = edge(next) > EDGE || obstacles.some(o => inside(next, o, 1.8));
      if (!wall && state.time < state.moveUntil) return;
      endRush(wall);
      if (--chain > 0 && !wall && pathClear(g,p)) return startWind();
      // He looked right, you went left. Everything he owns is still settling.
      state.exposure = 0;
      move("winded", level.winded);
      cue("winded");
      return;
    }
    if (state.move === "winded") {
      if (state.time < state.moveUntil) return slow(boss, 1.8, dt);
      graceUntil = state.time + .5;
      search(p, level.search*.7);
    }

    if (state.move === "pursue") {
      lostFor = pathClear(g,p,0) ? 0 : lostFor+dt;
      if (lostFor > 1.8 || state.time > state.moveUntil || p.y > HIGH) {
        // Out of sight is out of the report.
        state.exposure = 0;
        chain = 0;
        search(p);
        say("Nothing to report.", 1.8);
        cue("lost");
        return;
      }
      const diff = steer(g, p, boss);
      if (d < 25 && d > 5 && pathClear(g,p) && Math.abs(diff) < 1.1) return startWind();
      throttle(g, boss, diff, level.chase, dt);
      return;
    }

    if (grudge) {
      if (state.move !== "search") grudge = false;
      else if (inReach(p, g, d)) {
        grudge = false;
        quietSince = state.time;
        return startWind();
      }
    }
    // He has ears. Keep racing around him and he comes for the noise.
    // A straight run-up from the dark is over before he can place it.
    noise = d < 17 && p.y < HIGH && pathClear(g,p,0) ? noise + dt*Math.min(1.5, Math.hypot(v.x,v.z)/16) : Math.max(0, noise-dt*.6);
    if (noise > level.hear && state.time > graceUntil) {
      noise = 0;
      quietSince = state.time;
      if (inReach(p, g, d)) return startWind();
      look(p);
      move("search", level.search);
    }

    if (state.move === "search") {
      if (state.time >= state.moveUntil) move("patrol", 0);
      else {
        // Drive over to look, then stand there looking.
        const diff = steer(g, lastSeen, boss);
        if (distance(g,lastSeen) > 7) throttle(g, boss, diff, level.cruise, dt);
        else {
          if (speed > 1) slow(boss, 3, dt);
          axis.forward = Math.abs(diff) > .4 ? .35 : 0;
        }
        return;
      }
    }

    // Too quiet for too long and he acts on a hunch. That is not an alarm.
    if (state.time - quietSince > level.hunch*(state.phase === 3 ? 1 : 1.25)) {
      quietSince = state.time;
      if (inReach(p, g, d)) {
        say("I have a feeling about this.", 1.8);
        return startWind();
      }
      cue("hunch");
      return search(p);
    }
    if (state.phase === 3 || state.time > goalUntil || distance(g,goal) < 4) {
      goalUntil = state.time + 7;
      if (state.phase === 3) goal = p.y < HIGH ? p : beat[0];
      else goal = beat[stop++ % beat.length];
    }
    const near = state.phase === 3 && d < 9;
    throttle(g, boss, steer(g, goal, boss), near ? 6 : level.cruise, dt);
  }

  function reset(recover, p) {
    recover(carts[1], p);
    grudge = false;
    knock.until = 0;
    state.openUntil = 0;
    state.exposure = 0;
    tippedFor = 0;
    route = null;
    slowUntil = 0;
    stun(.8);
    move("patrol", 0);
    graceUntil = state.time + 1.6;
    quietSince = state.time;
    cue("block");
  }

  function step(pair, dt, fallY, recover) {
    if (state.terminal) return;
    const hero = pair?.[0]?.body, boss = pair?.[1]?.body;
    if (!hero || !boss) return;
    carts = pair;
    state.time += dt;
    const p = hero.translation(), g = boss.translation(), v = hero.linvel(), bv = boss.linvel();
    const apart = distance(p,g) || 1;
    closing = ((v.x-bv.x)*(g.x-p.x) + (v.z-bv.z)*(g.z-p.z)) / apart;
    // If you both go over, his fall was yours to claim.
    if (p.y < fallY && !isFalling()) {
      state.terminal = { won:false, clean:false, trick:false };
      return;
    }
    if (g.y < fallY) {
      if (state.phase === 3 && state.creditUntil && state.time <= state.creditUntil) {
        state.terminal = { won:true, clean:!state.alarms, trick:state.ownCamera };
        return;
      }
      // A fall nobody caused is only paperwork.
      reset(recover, p);
      return;
    }
    if (p.y < -1 || g.y < -1) return;
    const q = boss.rotation();
    tippedFor = 1 - 2*(q.x*q.x + q.z*q.z) < .35 ? tippedFor+dt : 0;
    // A hit that rolls him over still gets the chance to finish the job.
    if (tippedFor > 1.6 && !(state.phase === 3 && state.time <= state.creditUntil)) return reset(recover, p);
    if (outburst && state.time >= outburst) {
      outburst = 0;
      say("You have been asked to leave the premises.", 3.6);
    }
    watchCameras(p, v, g, bv, dt);
    shine(p, g, boss, dt);
    drive(p, g, v, boss, dt);
    slide(boss, dt);
  }
  return state;
}
