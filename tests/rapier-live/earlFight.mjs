// Officer Earl against three simple drivers, on the real Night Shift roof and
// real physics. Needs a browser for the arena: node scripts/earl-fight-sim.mjs
import * as THREE from "three";
import { initRapier, RAPIER } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import { CONFIG } from "../../src/config.js";
import { applyCartMassPropertiesOverride, runFixedPhysicsStep, setLevelHazards } from "../../src/simulation.js";
import { getNightShiftBlockoutHazards, initRooftop } from "../../src/levels/rooftop.js";
import { createEarlFight, lit, wayAround } from "../../src/modes/earlFight.js";
import { yawFromQuaternion, wrapAngleRad } from "../../src/physics/cartHeading.js";

await initRapier();
setRoundPhase("running");
const SCALE = [0, 1.3, 1.42, 1.72], LIMIT = 150;

function drive(kind, me, boss, fight, memory) {
  const p = me.body.translation(), g = boss.body.translation(), v = me.body.linvel(), bv = boss.body.linvel();
  const yaw = yawFromQuaternion(me.body.rotation()), away = Math.hypot(g.x-p.x, g.z-p.z) || 1;
  let to = { x:g.x+bv.x*.25, z:g.z+bv.z*.25 }, boost = false;
  if (kind === "brawler") {
    // Wyatt's first attempts: chase him, boost at him, ignore the light and the
    // cameras, back off after a hit and come again.
    if (away < 4 && !(memory.back > fight.time)) memory.back = fight.time+1.1;
    if (memory.back > fight.time) to = { x:p.x*2-g.x, z:p.z*2-g.z };
    boost = away > 7 && away < 22;
  } else if (kind !== "straight") {
    const open = fight.isOpen();
    if (["wind","rush"].includes(fight.move)) {
      // Sidestep across the charge, toward the middle.
      const nx = (g.x-p.x)/away, nz = (g.z-p.z)/away;
      const side = memory.side ??= (-nz*p.x + nx*p.z) > 0 ? -1 : 1;
      to = { x:p.x-nz*side*10, z:p.z+nx*side*10 };
    } else {
      memory.side = null;
      const camera = fight.cameras.find(c => !c.broken);
      if (!open && camera && kind === "careful") to = { x:camera.x, z:camera.z };
      else if (!open && fight.beams.some(b => lit(b, { x:p.x, y:p.y, z:p.z })) && away > 6) {
        const nx = (g.x-p.x)/away, nz = (g.z-p.z)/away, s = p.x*g.z-p.z*g.x > 0 ? 1 : -1;
        to = { x:p.x-nz*s*12, z:p.z+nx*s*12 };
      } else if (!open && fight.phase < 3 && kind === "careful") {
        const by = yawFromQuaternion(boss.body.rotation());
        const front = Math.cos(wrapAngleRad(Math.atan2(-(p.x-g.x), -(p.z-g.z))-by));
        if (front > .1) to = { x:g.x+Math.sin(by)*12+Math.cos(by)*9, z:g.z+Math.cos(by)*12-Math.sin(by)*9 };
      }
      boost = open || (fight.phase === 3 && away < 14);
    }
  }
  // Nobody drives flat out at the drop. Brake, then turn for the middle.
  const edge = Math.max(Math.abs(p.x+v.x*.9), Math.abs(p.z+v.z*.9)), inward = -(p.x*v.x+p.z*v.z);
  const danger = edge > 32 && inward < 0;
  if (danger) to = { x:0, z:p.z*.3 };
  to = { x:Math.max(-29, Math.min(29, to.x)), z:Math.max(-29, Math.min(29, to.z)) };
  to = wayAround(p, to) ?? to;
  const diff = wrapAngleRad(Math.atan2(-(to.x-p.x), -(to.z-p.z))-yaw);
  if (boost && Math.abs(diff) < .3 && fight.time > (memory.boost ?? 0) && edge < 28) {
    memory.boost = fight.time + 3.5;
    me.ramBoostActiveUntilMs = memory.now + 900;
  }
  return { forward: danger && Math.abs(diff) > .7 ? -1 : Math.abs(diff) > 1.8 ? .3 : 1, turn: Math.max(-1, Math.min(1, diff*2.6)), boostHeld:false };
}

export async function play(kind, difficulty, phase = 1, seed = 0, trace = 0) {
  const world = new RAPIER.World({ x:0, y:CONFIG.gravity, z:0 }), queue = new RAPIER.EventQueue(true);
  const dt = world.timestep = CONFIG.fixedTimeStep, c = CONFIG.cart;
  const scene = new THREE.Scene(), config = structuredClone({ record:CONFIG.record, fall:CONFIG.fall, booth:CONFIG.booth, cart:CONFIG.cart });
  const arena = await initRooftop(scene, world, config, { webgl:true });
  setLevelHazards(getNightShiftBlockoutHazards(), "rooftop");
  const hx = c.size.x/2, hy = c.size.y/2-c.collider.hyReduction, hz = c.size.z/2, local = c.collider.localYOffset;
  const cart = (slotIndex, x, z) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x,hy+.08-local,z)
      .setLinearDamping(c.linearDamping).setAngularDamping(c.angularDamping));
    const collider = world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx,hy,hz,.08).setTranslation(0,local,0)
      .setFriction(c.friction).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)
      .setRestitution(c.restitution).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min), body);
    applyCartMassPropertiesOverride(body, collider, { hx, hy, hz, colliderLocalY:local });
    return { body, collider, slotIndex, ramBoostActiveUntilMs:0 };
  };
  const me = cart(0, 8+seed*1.5, 27-seed), boss = cart(1, -8, -9), carts = [me, boss], memory = {};
  const fit = n => {
    const k = SCALE[n], y = hy*k, side = n === 3 ? 1.16 : hx;
    boss.collider.setShape(new RAPIER.RoundCuboid(side*k, y, hz*k, .08));
    boss.collider.setTranslationWrtParent({ x:0, y:local+y-hy, z:0 });
  };
  const fight = createEarlFight(phase, difficulty);
  let last = phase, resets = 0;
  const log = { hits:0, phases:{}, cues:{}, moves:{}, rushes:0, firstRush:0, knocks:0, seenAt:0 };
  let was = "";
  fit(phase);
  const recover = (b, p) => {
    resets++;
    const s = p.z >= 0 ? -1 : 1;
    b.body.setTranslation({ x:p.x < 0 ? 9 : -9, y:1, z:s*11 }, true);
    b.body.setRotation({ x:0, y:0, z:0, w:1 }, true);
    b.body.setLinvel({ x:0, y:0, z:0 }, true);
    b.body.setAngvel({ x:0, y:0, z:0 }, true);
  };
  try {
    for (let i=1; i<LIMIT*60 && !fight.terminal; i++) {
      const now = memory.now = 2000+i*dt*1000;
      runFixedPhysicsStep({ world, eventQueue:queue, allCarts:carts, localCart:me, npcs:[boss], dt, now, roundNowMs:now, isHost:true,
        callbacks:{ getAxis:() => drive(kind, me, boss, fight, memory), getAiAxis:() => fight.axis,
          onCreditedRam:slot => fight.ram(slot),
          onHostObjectiveStep:(pair, step) => fight.step(pair, step, CONFIG.fall.entryYThreshold, recover) } });
      if (trace && i % trace === 0) {
        const p = me.body.translation(), g = boss.body.translation(), v = me.body.linvel(), b = boss.body.linvel();
        (log.trace ??= []).push([fight.time.toFixed(1), "me", p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1), Math.hypot(v.x,v.z).toFixed(0),
          "earl", g.x.toFixed(1), g.y.toFixed(1), g.z.toFixed(1), Math.hypot(b.x,b.z).toFixed(0), fight.move, fight.seen, fight.exposure.toFixed(1), fight.isOpen()].join(" "));
      }
      log.moves[fight.move] = (log.moves[fight.move] ?? 0)+dt;
      if (fight.time < fight.stunUntil) log.moves.stunned = (log.moves.stunned ?? 0)+dt;
      if (fight.move === "rush" && was !== "rush") { log.rushes++; log.firstRush ||= +fight.time.toFixed(1); }
      was = fight.move;
      if (last === 3) log.hits += fight.cues.filter(c => c === "strike").length;
      for (const cue of fight.cues) log.cues[cue] = (log.cues[cue] ?? 0)+1;
      fight.cues.length = 0;
      if (fight.phase !== last) {
        last = fight.phase;
        log.phases[last] = +fight.time.toFixed(1);
        fit(last);
      }
    }
    return { won:!!fight.terminal?.won, lost:fight.terminal?.won === false, time:+fight.time.toFixed(1), phase:fight.phase, alarms:fight.alarms, resets, ...log };
  } finally {
    arena.dispose?.();
    queue.free();
    world.free();
  }
}

