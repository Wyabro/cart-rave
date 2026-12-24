// Host-only objective. Step once after each live Rapier tick. Durations in
// seconds, positions in meters. The regulation clock belongs to gameFlow.
// Gary drives through the same axis as every other cart. No random draws here,
// so a recorded fight plays back the same way.
import { aimGaryThrow, creditGaryHit, endGaryRush } from "./garyCombat.js";
import { yawFromQuaternion, wrapAngleRad } from "../physics/cartHeading.js";

const tuning = {
  easy: {
    strikes: 2, opening: 3.2, tell: 1.05, speed: 18, volley: 2, lead: .35, rest: 1.6, shove: 7,
    cruise: 18, wind: 1.15, homing: 0, slam: 6, winded: 2.4, charges: 1, crowd: 2.6, flight: .03,
    vents: 1, vent: 2, radius: 4.5, repair: 3.6, spin: .6, slick: 2.4,
  },
  medium: {
    strikes: 3, opening: 2.7, tell: .85, speed: 23, volley: 3, lead: .78, rest: 1, shove: 8.5,
    cruise: 21.5, wind: .9, homing: .25, slam: 6.5, winded: 1.9, charges: 2, crowd: 1.9, flight: .06,
    vents: 2, vent: 1.7, radius: 5, repair: 3, spin: .8, slick: 1.3,
  },
  hard: {
    strikes: 3, opening: 2, tell: .62, speed: 28, volley: 3, lead: .9, rest: .75, shove: 12,
    cruise: 23.5, wind: .7, homing: .7, slam: 12, winded: 1.35, charges: 3, crowd: 1.1, flight: .1,
    vents: 3, vent: 1.4, radius: 5.6, repair: 2.4, spin: .85, slick: .8,
  },
};
// How often he would rather drive at you than throw, before temper and range.
const nerve = { 1:.2, 2:.25, 3:.45 };
const MIN_RETURN_SPEED = 6;
const SOLID_HIT = 7; // closing speed. Leaning on the bumper does not count.
const CRATE_HIT = 17; // a proper run-up, a boost or meeting him head-on
const SHOT_RADIUS = 1.92;
const RETURN_SPEED = 42;
const REACH = 80;
const FAN = .22; // radians between bananas in one throw
export const PEELS = 8; // on the floor at once
export const PEEL_LIFE = 30;
const PEEL_RADIUS = 1.7;
const WHIRL = 1.05; // seconds Gary spins when something trips him

// The Storerooms floor. Gary is wider than the ordinary bots, so his path
// stays farther from the four shafts, the rim and the filing cabinets.
const SHAFT = 20, SHAFT_CLEAR = 8.3, CABINETS = 5.8, RIM = 32;
const corners = [[10,10],[10,-10],[-10,-10],[-10,10]].map(([x,z]) => ({ x, z }));

const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

function cabinetsBlock(a, b, clear) {
  const dx = b.x-a.x, dz = b.z-a.z;
  const t = clamp(-(a.x*dx + a.z*dz) / (dx*dx + dz*dz || 1), 0, 1);
  return Math.hypot(a.x+dx*t, a.z+dz*t) < clear;
}

function nearShaft(p, clear = SHAFT_CLEAR) {
  return shaftGap(p) < clear;
}

function shaftGap(p) {
  return Math.max(Math.abs(Math.abs(p.x)-SHAFT), Math.abs(Math.abs(p.z)-SHAFT));
}

function pathClear(a, b) {
  if (cabinetsBlock(a, b, CABINETS)) return false;
  const steps = Math.ceil(distance(a,b) / 2);
  for (let i=1; i<=steps; i++) {
    const t = i/steps;
    if (nearShaft({ x:a.x+(b.x-a.x)*t, z:a.z+(b.z-a.z)*t })) return false;
  }
  return true;
}

// Delta-velocity impulse. Keep vertical motion (hops or a previous impact)
// and use actual mass, since the same player can bring any basket.
function launch(body, dx, dz, strength, lift) {
  const mass = body.mass();
  const k = strength * mass / (Math.hypot(dx,dz) || 1);
  body.applyImpulse({x: dx*k, y: lift*mass, z: dz*k}, true);
}

// Bleed speed over several steps. Removing it in one looks like a snag.
function slow(body, rate, dt) {
  const v = body.linvel();
  const amount = 1 - Math.exp(-rate*dt);
  const k = -amount * body.mass();
  body.applyImpulse({ x:v.x*k, y:0, z:v.z*k }, true);
}

// The ram itself belongs to the simulation. In Classic a full hit crosses half
// the store. A fall here ends the attempt, so cap the speed it can add.
function capRam(cart, speed) {
  const ram = cart?.pendingRam;
  if (!ram) return;
  const k = Math.min(1, speed * cart.body.mass() / (Math.hypot(ram.impulse.x,ram.impulse.z) || 1));
  ram.impulse.x *= k;
  ram.impulse.z *= k;
  if (ram.moment) ram.moment *= k;
}

// A banana should cost ground, not throw the player down the nearest shaft.
function gentle(p, dx, dz, strength) {
  const n = Math.hypot(dx,dz) || 1, reach = strength*.8;
  const end = { x:p.x+dx/n*reach, z:p.z+dz/n*reach };
  return nearShaft(end, 6) || Math.max(Math.abs(end.x),Math.abs(end.z)) > 36 ? strength*.45 : strength;
}

export function createGaryFight(phase = 1, difficulty = "medium") {
  const level = tuning[difficulty] ?? tuning.medium;
  const axis = { forward: 0, turn: 0, boostHeld: false, boostCancel: false };
  const state = {
    time: 0, phase, plates: 2, strikes: level.strikes, phaseStart: 0, axis, level,
    // Throws and vents
    volley: null, shots: [], peels: [], vents: [], nextVent: phase === 3 ? 1.4 : 0, vulnerable: false,
    // Driving: chase, wind, rush, winded, gloat, peel, repair
    move: "chase", moveUntil: 0, rushDir: null, repair: 0,
    // Results of the last exchange
    // One rule for both carts: a banana or a peel spins you out.
    spin: { from:0, until:0, side:1 }, whirl: { from:0, until:0, side:1 },
    stunUntil: 0, stunSource: "", openUntil: 0, lastHit: "", creditUntil: 0,
    lastPlateBreakSide: "", lastPlateBreakAt: -1, lastPlateHitAt: -1,
    // Presentation. The display drains cues and compares the impact number.
    cues: [], impact: { count: 0, ms: 0, strength: 0 }, line: { text: "", until: 0 },
    misses: 0, missedOpening: false, progressAt: 0,
    terminal: null, step, ram, isOpen, hintLevel,
  };
  let carts = null;
  let attackAt = phase === 3 ? 1.6 : .25, attackTurn = 0, attacks = 0;
  let plateReady = 0, burnedUntil = 0, repaired = false, chain = 0, policy = 0;
  let closing = 0, crowded = 0, staggerReady = 0, contact = false, stuckFor = 0, backUntil = 0, tippedFor = 0;
  let volleyId = 0, shotHitVolley = -1;
  let slowRate = 0, slowUntil = 0, contactReady = 0, route = null, routeUntil = 0;
  let halted = false, outburst = 0;
  let grudge = false, gloatReady = 0, encore = false, praised = false;
  let punish = false, spinReady = 0, tripReady = 0, litterReady = 0, shrugs = 0, shrugReady = 0, learned = false;
  const slide = { x:0, z:0 };
  const pedal = { turn:0 };
  const depot = { x:0, z:0 };

  function cue(name) {
    if (state.cues.length < 12) state.cues.push(name);
  }

  function say(text, seconds = 2.2) {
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

  // Uneven, but the same inputs always give the same fight.
  function whim(p, salt) {
    return Math.abs(p.x*7.13 + p.z*3.77 + state.time*1.618 + salt*.377) % 1;
  }

  // He just landed one, and stops to enjoy it. That is a mistake.
  function gloat() {
    if (state.phase === 3 || state.time < gloatReady || state.time < state.stunUntil) return;
    if (state.move === "repair" || state.move === "wind") return;
    if (state.move === "rush") endRush();
    gloatReady = state.time + 7;
    chain = 0;
    encore = false;
    state.volley = null;
    move("gloat", level.winded * .75);
    brakeFor(.5, 4);
    attackAt = state.moveUntil + .15;
    cue("gloat");
  }

  function brakeFor(seconds, rate) {
    slowRate = rate;
    slowUntil = state.time + seconds;
  }

  function stun(seconds, source) {
    if (state.move === "rush") endRush();
    state.stunUntil = Math.max(state.stunUntil, state.time + seconds);
    state.stunSource = source;
    state.volley = null;
    state.repair = 0;
    chain = 0;
    move("chase", 0);
    attackAt = Math.max(attackAt, state.stunUntil + .45);
  }

  // The player's cart spins out. It keeps sliding the way it was going and
  // ignores the wheel, so where you were heading matters.
  function spinOut(p, hero, seconds) {
    if (state.time < spinReady) return;
    const v = hero.linvel();
    slide.x = v.x;
    slide.z = v.z;
    state.spin.from = state.time;
    state.spin.until = state.time + seconds;
    state.spin.side = whim(p, volleyId) > .5 ? 1 : -1;
    spinReady = state.spin.until + .7;
    carts[0].ramBoostActiveUntilMs = 0;
    // Gary sees it too, and comes for you.
    punish = true;
    encore = false;
    // The charge itself waits until you can steer again.
    if (!state.volley) attackAt = Math.max(state.time + .2, state.spin.until + .25 - level.wind*(state.phase === 3 ? .8 : 1));
  }

  function skid(p, hero, dt) {
    if (state.time >= state.spin.until) return;
    // A ram takes over from the slide. So does leaving the floor.
    if (carts[0].pendingRam || p.y > 1.6 || p.y < -.2) {
      state.spin.until = state.time;
      return;
    }
    // Learning the rule should not cost the fight. Later on, mind the shafts.
    const v = hero.linvel(), mass = hero.mass();
    const lucky = (state.phase === 1 || level === tuning.easy) && nearShaft({ x:p.x+slide.x*.3, z:p.z+slide.z*.3 }, 6.8);
    const keep = Math.exp(-(lucky ? 9 : level.slick)*dt);
    slide.x *= keep;
    slide.z *= keep;
    hero.applyImpulse({ x:(slide.x-v.x)*mass*.6, y:0, z:(slide.z-v.z)*mass*.6 }, true);
    const spin = hero.angvel?.();
    if (spin) hero.setAngvel({ x:spin.x, y:0, z:spin.z }, true);
  }

  function whirl(p) {
    state.whirl.from = state.time;
    state.whirl.until = state.time + WHIRL;
    state.whirl.side = whim(p, attacks) > .5 ? 1 : -1;
  }

  // Dazed, out of breath after a charge that found nothing, or busy gloating.
  function isOpen() {
    return state.time < state.openUntil || state.move === "winded" || state.move === "gloat";
  }

  // Orientation is meant to be survivable.
  const soft = () => state.phase === 1 ? .78 : 1;

  // 0 shows only the job title. Nudge after missed chances, then explain.
  function hintLevel() {
    const waiting = state.time - state.progressAt;
    return waiting > 45 || state.misses >= 8 ? 2 : waiting > 26 || state.misses >= 4 ? 1 : 0;
  }

  function progress() {
    state.progressAt = state.time;
    state.misses = 0;
    state.missedOpening = false;
  }

  function advance() {
    state.phase++;
    state.phaseStart = state.time;
    state.lastHit = "";
    state.openUntil = 0;
    state.shots.length = 0;
    state.nextVent = state.time + 2.1;
    stun(state.phase === 3 ? 1.9 : 1.2, "promote");
    attackTurn = 0;
    plateReady = state.time + 1.2;
    progress();
    cue("promote");
    impact(35, .9);
    if (state.phase === 2) say("This is going in your file.");
    else {
      // The refrigeration scene cuts in here. Save the outburst for his return.
      state.line.until = 0;
      outburst = state.time + .3;
    }
  }

  // Credited rams, reported by the simulation before the objective step.
  function ram(victim) {
    if (state.terminal || !carts) return;
    if (victim === 0) {
      capRam(carts[0], level.slam * soft() * (state.move === "rush" ? 1.6 : 1));
      if (state.move === "rush") gloat();
      contact = state.move !== "gloat";
      return;
    }
    if (victim !== 1) return;
    const solid = closing >= SOLID_HIT;
    const open = isOpen();
    if (solid && state.volley && !state.volley.sure) {
      // Hit him mid wind-up and the throw is gone. Lean on him for too long
      // and he stops caring.
      state.volley = null;
      attackAt = state.time + .7;
      cue("fumble");
      // He drops what he was holding. Now it is on the floor for both of you.
      const b = carts[1].body.translation(), a = carts[0].body.translation();
      const n = distance(a,b) || 1, x = (b.z-a.z)/n*4.2, z = (a.x-b.x)/n*4.2;
      tripReady = Math.max(tripReady, state.time + 2.5);
      drop({ x:b.x+x, z:b.z+z });
      if (state.phase > 1) drop({ x:b.x-x, z:b.z-z });
    }
    // His armor and size soak up a hit until something staggers him.
    capRam(carts[1], !solid ? 8 : state.phase === 1 && !open ? 5 : state.phase < 3 ? 20 : open ? 70 : 24);
    if (state.move !== "rush" && state.move !== "wind" && state.move !== "repair") contact = true;
    hit("ram", solid);
  }

  function hit(source, solid = true) {
    // Being shown up makes him come straight at you.
    if (solid) grudge = true;
    if (state.phase === 1) {
      if (source === "banana") {
        state.openUntil = state.time + level.opening;
        whirl(carts[1].body.translation());
        stun(level.opening, "banana");
        if (!praised) say("Returns require a receipt!");
        praised = true;
        cue("dazed");
        impact(0, .7);
      } else if (solid && !isOpen()) {
        // On his feet he does not budge, and you bounce off. Trip him first.
        if (state.time < shrugReady) return;
        shrugReady = state.time + .8;
        const a = carts[0].body.translation(), b = carts[1].body.translation();
        launch(carts[0].body, a.x-b.x, a.z-b.z, gentle(a, a.x-b.x, a.z-b.z, 7), 1);
        if (++shrugs === 2) say("Do not squeeze the management.");
        cue("shrug");
        impact(0, .4);
      } else if (solid && isOpen()) {
        // A dodged charge leaves him as exposed as a returned banana.
        state.openUntil = 0;
        state.stunUntil = 0;
        progress();
        if (--state.strikes <= 0) advance();
        else {
          stun(.7, "ram");
          if (state.strikes === 1) say("Mind the tie!");
          cue("strike");
          impact(30, .8);
        }
      }
      return;
    }
    if (state.phase === 2) {
      if (state.time < plateReady) return;
      if (source === "ram" && (!solid || (closing < CRATE_HIT && !isOpen()))) {
        // The crate holds. Flash it so the player knows it took the blow.
        if (solid) {
          state.lastPlateHitAt = state.time;
          plateReady = state.time + .5;
          cue("block");
        }
        return;
      }
      plateReady = state.time + 2.4;
      state.lastPlateBreakSide = state.plates === 2 ? "right" : "left";
      state.lastPlateBreakAt = state.time;
      state.plates--;
      progress();
      cue("break");
      impact(30, .8);
      if (!state.plates) advance();
      else {
        state.openUntil = 0;
        if (source === "banana") whirl(carts[1].body.translation());
        stun(.9, source);
        say("Those were stacked by hand!");
      }
      return;
    }
    if (!creditGaryHit(state, source, solid, 4)) return;
    if (source === "banana") {
      state.openUntil = state.time + 1.5;
      whirl(carts[1].body.translation());
      stun(1.5, "banana");
      cue("dazed");
      impact(0, 1);
    } else if (solid && state.time >= staggerReady) {
      staggerReady = state.time + 2.5;
      stun(.8, "ram");
      cue("strike");
      impact(30, .9);
    }
  }

  // One banana always flies down the middle, so every throw can be returned.
  function fan() {
    if (state.phase === 1) return [0];
    return level.volley === 2 ? [0, attackTurn%2 ? FAN : -FAN] : [-FAN, 0, FAN];
  }

  // He throws where you are until you have seen a few. Then where you will be.
  function ahead(v) {
    if (state.phase > 1) return v;
    return learned || volleyId > 2 ? { x:v.x*.7, z:v.z*.7 } : null;
  }

  function windUp(p, g, v) {
    const t = state.volley;
    if (!t) return;
    aimGaryThrow(state.volley, p, g, level, ahead(v));
    t.left = Math.max(0, t.left - state.dt);
    if (t.left > 0) return;
    volleyId++;
    // The first few float over. Driving at him is enough to send one back.
    const pace = level.speed * (state.phase === 1 && !learned && volleyId <= 3 ? .72 : 1);
    for (const a of t.fan) {
      const c = Math.cos(a), s = Math.sin(a);
      const vx = t.vx*c - t.vz*s, vz = t.vx*s + t.vz*c;
      state.shots.push({ x:g.x+vx*1.5, z:g.z+vz*1.5, vx, vz, pace, speed:pace, range:t.reach+6, age:0, returned:false, volley:volleyId });
    }
    state.volley = null;
    cue("launch");
    // Sometimes a second one follows straight away. Sometimes he takes his time.
    const mood = whim(p, volleyId);
    encore = !encore && state.phase > 1 && mood > .68;
    attackAt = state.time + (encore ? .3 : level.rest * (.65 + mood*1.1) / soft());
  }

  // A banana that misses stays on the floor, and it does not take sides.
  function drop(s) {
    if (nearShaft(s, 6.4) || Math.max(Math.abs(s.x),Math.abs(s.z)) > 35 || Math.hypot(s.x,s.z) < 4.5) return;
    if (state.peels.length >= PEELS) state.peels.shift();
    state.peels.push({ x:s.x, z:s.z, at:state.time });
  }

  function slip(p, g, v, hero, boss) {
    const bv = boss.linvel();
    for (const o of [...state.peels]) {
      const age = state.time - o.at;
      let used = age > PEEL_LIFE;
      if (!used && age > .4) {
        if (p.y < 1.2 && distance(o,p) < PEEL_RADIUS && Math.hypot(v.x,v.z) > 6 && state.time >= spinReady) {
          spinOut(p, hero, level.spin * 1.15);
          state.misses++;
          cue("slip");
          impact(0, .8);
          used = true;
        } else if (g.y < 1.4 && distance(o,g) < PEEL_RADIUS+.7 && Math.hypot(bv.x,bv.z) > 9
          && (state.move === "rush" || state.time >= tripReady)) {
          // He steers around them when he is thinking. He is not always thinking.
          used = true;
          tripReady = state.time + 5;
          state.openUntil = state.time + (state.move === "rush" ? level.opening : level.winded);
          stun(state.openUntil - state.time, "peel");
          whirl(p);
          brakeFor(.7, 2.2);
          launch(boss, bv.z, -bv.x, gentle(g, bv.z, -bv.x, 5), 1.6);
          cue("slip");
          cue("dazed");
        }
      }
      if (used) state.peels.splice(state.peels.indexOf(o), 1);
    }
  }

  // Swing wide of a peel in the way.
  function sidestep(g, target, boss) {
    const v = boss.linvel(), n = Math.hypot(v.x,v.z);
    if (n < 4) return target;
    for (const o of state.peels) {
      const x = o.x-g.x, z = o.z-g.z, ahead = (x*v.x + z*v.z)/n, side = (x*v.z - z*v.x)/n;
      if (ahead < 0 || ahead > 11 || Math.abs(side) > 3.4) continue;
      const turn = side > 0 ? -5.5 : 5.5;
      return { x:o.x + v.z/n*turn, z:o.z - v.x/n*turn };
    }
    return target;
  }

  function fly(p, g, dt, hero, boss) {
    for (const s of [...state.shots]) {
      if (!state.shots.includes(s)) continue;
      if (s.returned) {
        // A successful parry locks onto Gary. Never ask the player to align
        // two moving carts again after the narrow contact.
        const d = distance(s,g);
        if (d > .01) {
          s.vx = (g.x-s.x)/d;
          s.vz = (g.z-s.z)/d;
        }
      }
      s.speed = s.returned ? RETURN_SPEED : s.pace;
      const travel = dt * s.speed;
      s.x += s.vx * travel;
      s.z += s.vz * travel;
      s.range -= travel;
      s.age += dt;
      let done = s.range <= 0 || Math.abs(s.x) > 40 || Math.abs(s.z) > 40;
      if (Math.hypot(s.x,s.z) < 3.7) {
        cue("block");
        done = true;
      } else if (!s.returned && p.y < 2.1 && distance(s,p) <= SHOT_RADIUS) {
        const v = hero.linvel();
        // Give him some room. Nobody reads a banana from bumper distance.
        if (s.age > level.flight && state.time >= state.spin.until && -(v.x*s.vx + v.z*s.vz) >= MIN_RETURN_SPEED) {
          s.returned = true;
          s.range = REACH;
          cue("return");
          learned = true;
          impact(45, .75);
          continue;
        }
        // One volley can only land once, however tightly it is grouped.
        if (shotHitVolley !== s.volley) {
          shotHitVolley = s.volley;
          launch(hero, s.vx, s.vz, gentle(p, s.vx, s.vz, level.shove * soft()), 1.2);
          spinOut(p, hero, level.spin);
          state.misses++;
          cue("splat");
          impact(50, 1);
        }
        done = true;
      } else if (s.returned && distance(s,g) < 2.3) {
        const phase = state.phase;
        brakeFor(.3, 5);
        launch(boss, s.vx, s.vz, phase === 3 && state.vulnerable ? 55 : 7, phase === 3 ? 4.4 : 1.5);
        hit("banana");
        if (state.phase !== phase) return;
        done = true;
      }
      if (done) {
        state.shots.splice(state.shots.indexOf(s), 1);
        if (!s.returned && s.range <= 0) drop(s);
      }
    }
  }

  function refrigerate(p, g, v, hero, boss) {
    if (!state.vents.length && state.time >= state.nextVent) {
      // Under the player, where the player is heading, then beside Gary.
      const spots = [p, { x:p.x+v.x*.75, z:p.z+v.z*.75 }, { x:(p.x+g.x)/2, z:(p.z+g.z)/2 }];
      for (let i=0; i<level.vents; i++) {
        const x = clamp(spots[i].x, -35, 35), z = clamp(spots[i].z, -35, 35);
        if (state.vents.some(o => distance(o,{x,z}) < level.radius*.8)) continue;
        state.vents.push({ x, z, at:state.time+level.vent+i*.28, burst:false });
      }
      cue("warning");
    }
    for (const o of state.vents) {
      if (o.burst || state.time < o.at) continue;
      o.burst = true;
      state.vulnerable = true;
      cue("cold");
      if (distance(o,p) < level.radius && p.y < 1.45 && state.time >= burnedUntil) {
        burnedUntil = state.time + 1;
        const dx = p.x-o.x || p.x-g.x, dz = p.z-o.z || p.z-g.z;
        launch(hero, dx, dz, gentle(p, dx, dz, level.shove), 4.5);
        state.misses++;
        cue("hit");
      }
      // He has not serviced these either. Lure him in for a free hit.
      if (distance(o,g) < level.radius && g.y < 1.6 && !isOpen()) {
        brakeFor(.35, 6);
        state.openUntil = state.time + level.winded;
        whirl(p);
        stun(level.winded, "vent");
        cue("dazed");
      }
    }
    if (state.vents.length && state.vents.every(o => state.time > o.at + .5)) {
      state.vents.length = 0;
      state.nextVent = state.time + level.rest + 2.4;
    }
  }

  function chooseAttack(p, g, v) {
    if ((state.move !== "chase" && state.move !== "peel") || state.volley || state.time < attackAt) return;
    const d = distance(p,g);
    // Answer what the player is doing. Angry or bored of throwing, he drives.
    // Far away or on the run, he throws. The third in a row is always a change.
    let urge = nerve[state.phase] + (grudge ? .6 : 0) + (d < 14 ? .08 : d > 22 ? -.25 : 0);
    if (Math.abs(attackTurn) >= 2) urge = attackTurn > 0 ? 1 : 0;
    const wanted = punish || (!encore && whim(p, attacks) < urge) ? "rush" : "throw";
    if (state.phase === 2 && state.plates === 1 && !repaired && state.time - state.lastPlateBreakAt > 5) {
      // One repair per fight. It costs him the initiative either way.
      repaired = true;
      let best = -1;
      for (const c of corners) {
        const far = distance(c,p) - distance(c,g)*.4;
        if (far > best) { best = far; depot.x = c.x; depot.z = c.z; }
      }
      say("Nobody touch the display!");
      move("repair", 2.6 + level.repair);
      return;
    }
    // Crowd him and the next throw comes at point-blank range.
    const near = crowded > level.crowd ? 0 : 8;
    if (wanted === "throw" && d > near && d < 36 && !cabinetsBlock(g,p,3.9)) {
      state.volley = { x:g.x, z:g.z, vx:0, vz:0, left:level.tell, reach:5, fan:fan() };
      aimGaryThrow(state.volley, p, g, level, ahead(v));
      state.volley.sure = near === 0;
      if (state.volley.sure) {
        state.volley.left *= .7;
        crowded = 0;
      }
      if (encore) state.volley.left *= .6;
      state.volley.tell = state.volley.left;
      cue("aim");
      attacks++;
      attackTurn = Math.max(0, attackTurn) + 1;
    } else if (wanted === "rush" && d > 5 && d < 28 && pathClear(g,p)) {
      if (state.phase === 3) chain = level.charges;
      startRush();
      grudge = punish = false;
      attacks++;
      attackTurn = Math.min(0, attackTurn) - 1;
    } else if (wanted === "throw" && d <= near) {
      // Make room for the throw instead of circling bumper to bumper.
      if (state.move === "chase") move("peel", .7);
    } else if (state.time > attackAt + 1.4) {
      // No clean line for that. Try the other thing.
      attackTurn = wanted === "rush" ? -2 : 2;
      encore = punish = false;
    }
  }

  function startRush() {
    const frantic = state.phase === 3;
    if (frantic && policy++ % 3 === 0) {
      const shouts = ["NO RUNNING IN PRODUCE!", "BADGES MUST BE VISIBLE!", "ONE COUPON PER CUSTOMER!", "BREAKS ARE FIFTEEN MINUTES!"];
      say(shouts[(policy-1)/3 % shouts.length], 1.6);
    }
    state.rushDir = null;
    move("wind", level.wind * (frantic ? .8 : 1));
    cue("charge");
  }

  // Keep a detour for a moment so a moving player cannot flip it every step.
  function detour(g, to) {
    if (route && state.time < routeUntil && distance(g,route) > 2.5 && pathClear(g,route)) return route;
    let best = Infinity;
    route = null;
    for (const c of corners) {
      const near = distance(g,c);
      if (near < 2.5 || !pathClear(g,c)) continue;
      const cost = near + distance(c,to) + (pathClear(c,to) ? 0 : 12);
      if (cost < best) { best = cost; route = c; }
    }
    routeUntil = state.time + .7;
    return route;
  }

  function steer(g, target, boss, gain = 2.6) {
    let to = { x:clamp(target.x,-RIM,RIM), z:clamp(target.z,-RIM,RIM) };
    if (nearShaft(g, SHAFT_CLEAR-.8)) {
      // Leave by the nearest side before thinking about anyone else.
      const hx = Math.sign(g.x)*SHAFT, hz = Math.sign(g.z)*SHAFT;
      const dx = g.x-hx, dz = g.z-hz;
      to = Math.abs(dx) > Math.abs(dz) ? { x:g.x+Math.sign(dx)*8, z:g.z } : { x:g.x, z:g.z+Math.sign(dz)*8 };
    } else if (!pathClear(g,to)) {
      to = detour(g,to) ?? { x:g.x*.4, z:g.z*.4 };
    }
    const yaw = yawFromQuaternion(boss.rotation());
    const diff = wrapAngleRad(Math.atan2(-(to.x-g.x),-(to.z-g.z))-yaw);
    pedal.turn = clamp(diff*gain, -1, 1);
    return diff;
  }

  // The pedal is all or nothing, so commit to each choice. Arc through turns,
  // ease off near a drop, then face the way out before driving again.
  function throttle(g, boss, diff, top, dt) {
    const v = boss.linvel();
    const speed = Math.hypot(v.x,v.z);
    // Look a third of a second down the road for a shaft or the rim.
    const next = { x:g.x+v.x*.34, z:g.z+v.z*.34 };
    const edge = o => Math.max(Math.abs(o.x),Math.abs(o.z));
    const danger = speed > 3 && ((nearShaft(next, 6.4) && shaftGap(next) < shaftGap(g))
      || (edge(next) > 35 && edge(next) > edge(g)));
    if (danger) halted = true;
    else if (Math.abs(diff) < .5) halted = false;
    if (halted) {
      if (speed > 1) slow(boss, 6, dt);
      return true;
    }
    const limit = Math.abs(diff) > .9 ? Math.min(top, 10) : top;
    axis.forward = 1;
    // Trim to the limit. Lifting the pedal instead makes the speed saw.
    if (speed > limit) slow(boss, Math.min(6, (speed-limit)*2), dt);
    return false;
  }

  function endRush(wall = false) {
    // Stop the nitro with the charge. The next one starts from a fresh wind-up.
    endGaryRush(state, carts?.[1], () => brakeFor(wall ? .4 : .5, wall ? 8 : 2.6));
  }

  function drive(p, g, v, boss, dt) {
    pedal.turn = 0;
    decide(p, g, v, boss, dt);
    // Turn the wheel at a human rate instead of snapping lock to lock.
    axis.turn += clamp(pedal.turn-axis.turn, -7*dt, 7*dt);
    if (g.y > 0 && state.time < slowUntil) slow(boss, slowRate, dt);
  }

  function decide(p, g, v, boss, dt) {
    axis.forward = 0;
    axis.boostHeld = false;
    axis.boostCancel = state.move !== "wind" && state.move !== "rush";
    if (g.y < 0 || state.time < state.stunUntil) return;

    if (contact && state.move !== "rush" && state.time < contactReady) contact = false;
    if (contact) {
      contact = false;
      contactReady = state.time + 1.5;
      if (state.move === "rush") {
        endRush();
        chain = 0;
      }
      if (state.move !== "wind") {
        move("peel", 1.1);
        // Nose to nose: roll back first, then swing around.
        const yaw = yawFromQuaternion(boss.rotation());
        if (-((p.x-g.x)*Math.sin(yaw) + (p.z-g.z)*Math.cos(yaw)) > 1) backUntil = state.time + .4;
      }
      if (crowded < level.crowd) attackAt = Math.max(attackAt, state.time + .4);
    }
    if (state.time < backUntil) {
      const behind = { x:g.x+Math.sin(yawFromQuaternion(boss.rotation()))*4, z:g.z+Math.cos(yawFromQuaternion(boss.rotation()))*4 };
      axis.forward = nearShaft(behind, 6) || Math.max(Math.abs(behind.x),Math.abs(behind.z)) > 35 ? 1 : -1;
      pedal.turn = .6;
      return;
    }

    const lead = state.phase === 1 ? .1 : level.lead * .45;
    const goal = { x:p.x+v.x*lead, z:p.z+v.z*lead };
    const d = distance(p,g);

    if (state.move === "wind") {
      const diff = steer(g, goal, boss, 3.4);
      axis.boostHeld = true;
      // Settle into the wind-up instead of stamping on the brake.
      const bv = boss.linvel();
      if (Math.hypot(bv.x,bv.z) > 6) slow(boss, 3.2, dt);
      if (state.time < state.moveUntil) return;
      const n = distance(goal,g) || 1;
      state.rushDir = { x:(goal.x-g.x)/n, z:(goal.z-g.z)/n };
      axis.boostHeld = false;
      axis.forward = 1;
      if (Math.abs(diff) > .7 || !pathClear(g,p)) {
        axis.boostCancel = true;
        chain = 0;
        move("chase", 0);
        attackAt = state.time + .4;
      } else move("rush", clamp((n+9)/31, .5, 1.05));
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
      const yaw = yawFromQuaternion(boss.rotation());
      const diff = wrapAngleRad(Math.atan2(-r.x,-r.z)-yaw);
      pedal.turn = clamp(diff*2.4, -1, 1);
      axis.forward = 1;
      const bv = boss.linvel();
      const next = { x:g.x+bv.x*.3, z:g.z+bv.z*.3 };
      const wall = nearShaft(next, 5.6) || Math.max(Math.abs(next.x),Math.abs(next.z)) > 35 || Math.hypot(next.x,next.z) < 4.4;
      if (!wall && state.time < state.moveUntil) return;
      endRush(wall);
      if (--chain > 0 && !wall && pathClear(g,p)) return startRush();
      move("winded", level.winded);
      cue("winded");
      attackAt = state.moveUntil + .2;
      return;
    }

    if (state.move === "winded") {
      if (state.time >= state.moveUntil) move("chase", 0);
      else return slow(boss, 1.6, dt);
    }

    if (state.move === "gloat") {
      // Face the player, roll to a stop and fix the tie.
      if (state.time >= state.moveUntil) move("chase", 0);
      else {
        steer(g, p, boss);
        return slow(boss, 2.4, dt);
      }
    }

    if (state.move === "repair") {
      const near = distance(g,depot) < 3.5;
      const working = state.repair > 0 || near || state.time > state.moveUntil - level.repair;
      if (!working) {
        throttle(g, boss, steer(g,depot,boss), level.cruise, dt);
        return;
      }
      if (!state.repair) cue("repair");
      const bv = boss.linvel();
      if (Math.hypot(bv.x,bv.z) > 1) slow(boss, 6, dt);
      state.repair = Math.min(1, state.repair + dt/level.repair);
      if (state.repair < 1) return;
      state.repair = 0;
      state.plates = 2;
      state.misses++;
      cue("restock");
      move("chase", 0);
      attackAt = state.time + .5;
      return;
    }

    let target = goal;
    if (state.move === "peel") {
      if (state.time >= state.moveUntil) move("chase", 0);
      const bv = boss.linvel(), speed = Math.hypot(bv.x,bv.z);
      if (state.phase > 1 && speed > 8 && d < 18 && state.time >= litterReady) {
        // Chase him and he leaves something behind for you.
        litterReady = state.time + (state.phase === 3 ? 3.5 : 5);
        drop({ x:g.x-bv.x/speed*3.4, z:g.z-bv.z/speed*3.4 });
        cue("litter");
      }
      // Loop out through the open middle of the store and come back around.
      const n = d || 1;
      target = { x:clamp(g.x+(g.x-p.x)/n*12,-12,12), z:clamp(g.z+(g.z-p.z)/n*12,-26,26) };
    } else if (state.volley && d < 16) {
      // Slide past while throwing. Keep the lane open for a return.
      const side = Math.sign((g.x-p.x)*v.z - (g.z-p.z)*v.x) || 1;
      target = { x:p.x + (g.z-p.z)/(d||1)*9*side, z:p.z - (g.x-p.x)/(d||1)*9*side };
    }
    const danger = throttle(g, boss, steer(g,sidestep(g,target,boss),boss), level.cruise, dt);
    const bv = boss.linvel();
    stuckFor = axis.forward > 0 && !danger && Math.hypot(bv.x,bv.z) < 1.5 ? stuckFor+dt : 0;
    if (stuckFor > .7) {
      stuckFor = 0;
      backUntil = state.time + .55;
    }
  }

  function reset(recover, p) {
    recover(carts[1], p);
    state.volley = null;
    state.shots.length = 0;
    state.peels.length = 0;
    state.openUntil = 0;
    encore = punish = false;
    tippedFor = 0;
    contact = false;
    route = null;
    slowUntil = 0;
    stun(.65, "ram");
    cue("block");
  }

  function step(pair, dt, fallY, recover) {
    if (state.terminal) return;
    const hero = pair?.[0]?.body;
    const boss = pair?.[1]?.body;
    if (!hero || !boss) return;
    carts = pair;
    state.time += dt;
    state.dt = dt;
    const p = hero.translation();
    const g = boss.translation();
    const v = hero.linvel();
    const bv = boss.linvel(), apart = distance(p,g) || 1;
    closing = ((v.x-bv.x)*(g.x-p.x) + (v.z-bv.z)*(g.z-p.z)) / apart;
    if (p.y < fallY) {
      state.terminal = { won:false, bananaKO:false };
      return;
    }
    if (g.y < fallY) {
      if (state.vulnerable && state.time <= state.creditUntil) {
        state.terminal = { won:true, bananaKO:state.lastHit === "banana" };
        return;
      }
      // Armor protects from falls. Recovery also stops a wandering boss
      // from giving away a mastery win without any contact.
      reset(recover, p);
      return;
    }
    if (p.y < -1 || g.y < -1) return;
    const q = boss.rotation();
    tippedFor = 1 - 2*(q.x*q.x + q.z*q.z) < .35 ? tippedFor+dt : 0;
    if (tippedFor > 1.6) {
      reset(recover, p);
      return;
    }
    if (state.openUntil && state.time >= state.openUntil) {
      state.openUntil = 0;
      if (state.phase === 1) {
        // The chance has passed. He straightens the tie and starts again.
        state.misses += 2;
        state.missedOpening = true;
        cue("recover");
      }
    }
    if (outburst && state.time >= outburst) {
      outburst = 0;
      say("I HAVE GIVEN THIS COMPANY THE BEST SIX MONTHS OF MY LIFE!", 4.4);
    }
    crowded = apart < 6.5 && !isOpen() ? crowded+dt : Math.max(0, crowded-dt*2);
    if (state.phase === 3) refrigerate(p, g, v, hero, boss);
    windUp(p, g, v);
    fly(p, g, dt, hero, boss);
    slip(p, g, v, hero, boss);
    skid(p, hero, dt);
    if (state.time >= state.stunUntil) chooseAttack(p, g, v);
    drive(p, g, v, boss, dt);
  }
  return state;
}
