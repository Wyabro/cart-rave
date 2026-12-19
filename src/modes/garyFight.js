// Host-only objective. Step once after each live Rapier tick. Durations in
// seconds, positions in meters. The regulation clock belongs to gameFlow.
import { yawFromQuaternion, wrapAngleRad } from "../physics/cartHeading.js";

const tuning = {
  easy:   { tell: 1.85, speed: 13, rest: 2.4, vent: 2.55, radius: 4.5, chase: 7,  shove: 17 },
  medium: { tell: 1.45, speed: 16, rest: 1.9, vent: 2.05, radius: 5.5, chase: 10, shove: 23 },
  hard:   { tell: 1.15, speed: 20, rest: 1.4, vent: 1.65, radius: 6.5, chase: 14, shove: 29 },
};
const MIN_RETURN_SPEED = 2.5;
const SHOT_RADIUS = 1.92;
const REACH = 80;
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

// Delta-velocity impulse. Keep vertical motion (hops or a previous impact)
// and use actual mass, since the same player can bring any basket.
function launch(body, dx, dz, strength, lift) {
  const mass = body.mass();
  const k = strength * mass / (Math.hypot(dx,dz) || 1);
  body.applyImpulse({x: dx*k, y: lift*mass, z: dz*k}, true);
}

export function createGaryFight(phase = 1, difficulty = "medium") {
  const level = tuning[difficulty] ?? tuning.medium;
  const axis = { forward: 0, turn: 0 };
  const state = {
    time: 0, phase, plates: 2, phaseStart: 0, axis, level,
    nextShot: phase === 3 ? 2.9 : 1.1, shot: null, vent: null, nextVent: .9,
    vulnerable: false, lastHit: "", creditUntil: 0, stunUntil: 0,
    feedback: "", feedbackUntil: 0, cue: "", terminal: null, step, ram,
  };
  let plateReady = 0;

  function tell(message, cue) {
    state.feedback = message;
    state.feedbackUntil = state.time + 1.25;
    state.cue = cue;
  }

  function advance() {
    state.phase++;
    state.phaseStart = state.time;
    state.lastHit = "";
    state.shot = null;
    state.nextShot = state.time + (state.phase === 3 ? 2.9 : 1.3);
    state.nextVent = state.time + .9;
    state.stunUntil = state.time + 1.1;
    plateReady = state.time + 1;
    tell(state.phase === 2 ? "Return accepted!" : "Refrigeration failure!", "promote");
  }

  // Slot 1 must be the victim of the player's credited ram. One sustained
  // shove must not remove both crates on adjacent contact events.
  function ram(victim) {
    if (victim !== 1 || state.terminal) return;
    if (state.phase === 1) {
      tell("Drive into a flying banana!", "block");
      return;
    }
    hit("ram");
  }

  function hit(source) {
    if (state.phase === 2) {
      if (state.time < plateReady) return;
      plateReady = state.time + 1.05;
      if (--state.plates === 0) advance();
      else tell("One crate left!", "break");
    } else if (state.vulnerable) {
      state.lastHit = source;
      state.creditUntil = state.time + 3;
      state.stunUntil = state.time + (source === "banana" ? 1.45 : .95);
      if (source === "banana") tell("Produce recalled!", "break");
    }
  }

  function fire(p, g, dt, hero, boss) {
    if (!state.shot) {
      if (state.time < state.nextShot) return;
      state.shot = { x:g.x, z:g.z, vx:0, vz:0, left:level.tell, range:REACH, returned:false, reach:5 };
      state.cue = "aim";
    }
    const s = state.shot;
    if (s.left > 0) {
      // Track until the last third of the wind-up, then commit to a line.
      s.x = g.x;
      s.z = g.z;
      const d = distance(g,p);
      if (d > .01 && (s.left > level.tell / 3 || (!s.vx && !s.vz))) {
        s.vx = (p.x-g.x) / d;
        s.vz = (p.z-g.z) / d;
        s.reach = Math.max(5, d + 1);
      }
      s.left = Math.max(0, s.left-dt);
      if (s.left > 0) return;
      state.cue = "launch";
    }
    if (s.returned) {
      // A successful parry locks onto Gary. Never ask the player to align
      // two moving carts again after the narrow contact.
      const d = distance(s,g);
      if (d > .01) {
        s.vx = (g.x-s.x)/d;
        s.vz = (g.z-s.z)/d;
      }
    }
    const travel = dt * (s.returned ? 34 : level.speed);
    s.x += s.vx * travel;
    s.z += s.vz * travel;
    s.range -= travel;
    if (Math.hypot(s.x,s.z) < 3.7) {
      tell("The furniture blocks shots!", "block");
    } else if (!s.returned && p.y < 2.1 && distance(s,p) <= SHOT_RADIUS) {
      const v = hero.linvel();
      if (-(v.x*s.vx + v.z*s.vz) >= MIN_RETURN_SPEED) {
        s.returned = true;
        s.range = REACH;
        tell("Return to sender!", "return");
        return;
      }
      launch(hero,s.vx,s.vz,level.shove,3.6);
      tell("Drive toward the banana!", "hit");
    } else if (s.returned && distance(s,g) < 2) {
      if (state.phase === 1) advance();
      else {
        hit("banana");
        if (state.vulnerable) launch(boss,s.vx,s.vz,55,4.4);
      }
    } else if (s.range > 0 && Math.abs(s.x) < 40 && Math.abs(s.z) < 40) return;
    state.shot = null;
    state.nextShot = state.time + level.rest;
    if (state.phase === 3 && !state.vulnerable) state.nextShot = state.time + 2.9;
  }

  function refrigerate(p, g, hero) {
    if (!state.vent && state.time >= state.nextVent) {
      state.vent = { x:p.x, z:p.z, at:state.time+level.vent, burst:false };
      state.cue = "warning";
    }
    const v = state.vent;
    if (!v) return;
    if (state.time >= v.at && !v.burst) {
      v.burst = true;
      state.vulnerable = true;
      state.cue = "cold";
      if (distance(v,p) < level.radius && p.y < 1.45) {
        launch(hero,p.x-g.x,p.z-g.z,level.shove+5,5);
        tell("Escape the blue ring!", "cold");
      }
    }
    if (state.time > v.at + .5) {
      state.vent = null;
      state.nextVent = state.time + level.rest + .6;
    }
  }

  // Keep the first volley in the east aisle. Outside the safe floor Gary
  // turns back unless he is lining up a shot or reeling from a counter.
  function drive(p, g, boss) {
    axis.forward = 0;
    axis.turn = 0;
    if (state.time < state.stunUntil || g.y < 0) return;
    const home = !state.shot && Math.max(Math.abs(g.x),Math.abs(g.z)) > 12;
    const targetX = home ? (g.x < 0 ? -9 : 9) - g.x : p.x-g.x;
    const targetZ = home ? -g.z : p.z-g.z;
    const yaw = yawFromQuaternion(boss.rotation());
    const diff = wrapAngleRad(Math.atan2(-targetX,-targetZ)-yaw);
    axis.turn = Math.max(-1,Math.min(1,diff*1.4));
    if (state.shot || Math.abs(diff) > .55) return;
    const distanceToPlayer = distance(p,g);
    const pursuing = state.phase === 3 && state.vulnerable;
    const chase = pursuing ? level.chase : 6;
    const v = boss.linvel();
    const speed = Math.hypot(v.x,v.z);
    if (speed < chase && (home || pursuing || distanceToPlayer > 25)) axis.forward = 1;
    else if (!home && !pursuing && distanceToPlayer < 9 && speed < 5) axis.forward = -1;
  }

  function step(carts, dt, fallY, recover) {
    if (state.terminal) return;
    const hero = carts?.[0]?.body;
    const boss = carts?.[1]?.body;
    if (!hero || !boss) return;
    state.time += dt;
    const p = hero.translation();
    const g = boss.translation();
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
      recover(carts[1], p);
      state.shot = null;
      state.nextShot = state.time + 1;
      state.stunUntil = state.time + .65;
      tell(state.phase === 1 ? "Return a banana first!" : state.phase === 2
        ? "Break both crates first!" : "Knock Gary out yourself!", "block");
      return;
    }
    if (p.y < -1 || g.y < -1) return;
    if (state.phase === 3) refrigerate(p,g,hero);
    fire(p,g,dt,hero,boss);
    drive(p,g,boss);
  }
  return state;
}
