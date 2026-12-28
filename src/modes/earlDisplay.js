// Officer Earl's lights, cameras and reactions. Presentation only. The fight
// decides what the light can see, and this draws exactly that shape.
import * as THREE from "three";
import { settingsStore } from "../stores/settingsStore.js";
import { createBossHud } from "./bossHud.js";
import { createEarlKit, createNightRig, createSecurityCamera, EARL_PHASES } from "./earlRig.js";
import { CAMERA_SPOTS, reachOf } from "./earlFight.js";
import { createWreckage, softPuff } from "./garyDebris.js";
import { playRamSurge, playSfx } from "../audioManager.js";
import { playCheckoutBell, playRadioSquelch, playSecurityTone } from "../sfxSynth.js";
import { headingYawFromQuat } from "../physics/cartHeading.js";

const TICK = 1/60, RAYS = 30, RINGS = 5, CAMERA_SIZE = 1.5;
const calm = new THREE.Color(0xffe2a6), sharp = new THREE.Color(0xff2a22), cool = new THREE.Color(0xbfe0ff);

function sound(cue) {
  switch (cue) {
    case "spot": playSecurityTone(); break;
    case "alarm": playSecurityTone(true); playRadioSquelch(); break;
    case "charge": playSfx("earlCharge", undefined, {volume: .88}); break;
    case "caught": playSfx("clang", undefined, {rate: .6, volume: .8}); break;
    case "winded": playSfx("airBrake", undefined, {volume: .73}); break;
    case "strike": playSfx("clang", undefined, {rate: 1.1, volume: .85}); break;
    case "camera": playSfx("cameraBreak", undefined, {volume: .97}); break;
    case "dazed": playCheckoutBell(2); break;
    case "promote": playRamSurge("heavy", 1); playSecurityTone(true); break;
    case "lost": case "hunch": playRadioSquelch(); break;
    case "block": playSfx("clang", undefined, {volume: .55}); break;
  }
}

function hintFor(fight) {
  const level = fight.hintLevel();
  if (!level) return "";
  if (fight.phase === 1) return level === 2 ? "Stay out of the light and ram him from the dark. A missed charge leaves him open too."
    : "He can’t see behind him.";
  if (fight.phase === 2) {
    if (!fight.cameras.some(c => !c.broken)) return "No cameras left. Hit him from the dark.";
    return level === 2 ? "Ram both cameras. Earl can break them too, if he’s chasing you." : "The cameras do his looking for him.";
  }
  return level === 2 ? "Slip between the lights and ram him off the roof. Every hit knocks him farther." : "Four lights. Four gaps.";
}

// The job in a few words, on screen from the first second of each phase.
export function goalFor(fight) {
  if (fight.phase === 3) return "Knock him off the roof";
  if (fight.phase === 1) return `Ram him from the dark · ${fight.level.strikes-fight.strikes}/${fight.level.strikes}`;
  const broken = fight.cameras.filter(c => c.broken).length, all = fight.cameras.length;
  return broken < all ? `Smash the security cameras · ${broken}/${all}` : "Cameras down. Ram him from the dark";
}

/** The nearest camera still standing. The arrows point there, not at him. */
export function nextCamera(fight, p) {
  let best = null, near = Infinity;
  if (fight.phase === 2) for (const c of fight.cameras) {
    const d = Math.hypot(c.x-p.x, c.z-p.z);
    if (!c.broken && d < near) { near = d; best = c; }
  }
  return best;
}

// A flat patch of light. Its edge stops where a stage blocks it.
function makePool(parent, material) {
  const cols = RAYS+1;
  const position = new THREE.BufferAttribute(new Float32Array(cols*(RINGS+1)*3), 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(new Float32Array(cols*(RINGS+1)*4), 4).setUsage(THREE.DynamicDrawUsage);
  const index = [];
  for (let r=0; r<RINGS; r++) for (let i=0; i<RAYS; i++) {
    const a = r*cols+i, b = a+1, c = a+cols, d = c+1;
    index.push(a,b,c, b,d,c);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", position);
  shape.setAttribute("color", color);
  shape.setIndex(index);
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 2;
  parent.add(mesh);
  return { mesh, update(beam, tint, strength) {
    mesh.visible = strength > .01;
    if (!mesh.visible) return;
    mesh.position.set(beam.x, .07, beam.z);
    for (let i=0; i<cols; i++) {
      const across = i/RAYS*2-1, yaw = beam.yaw + across*beam.half;
      const reach = reachOf(beam, yaw), dx = -Math.sin(yaw), dz = -Math.cos(yaw);
      const side = 1-Math.abs(across)**5;
      for (let r=0; r<=RINGS; r++) {
        const k = r/RINGS, d = .5 + k*(reach-.5), n = r*cols+i;
        position.setXYZ(n, dx*d, 0, dz*d);
        // Fade with distance from the lamp, not from the end of a shadow.
        const far = d/beam.range;
        color.setXYZW(n, tint.r, tint.g, tint.b, strength*side*(.95-.6*far)*Math.min(1,(1-far)*7+.06));
      }
    }
    position.needsUpdate = color.needsUpdate = true;
  } };
}

// The beam in the air, from the lamp down to the floor.
function makeShaft(parent, shape, material) {
  const mesh = new THREE.Mesh(shape, material.clone());
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  parent.add(mesh);
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  return { mesh, update(beam, height, tint, strength) {
    mesh.visible = strength > .01;
    if (!mesh.visible) return;
    const reach = Math.min(beam.range*.72, reachOf(beam, beam.yaw));
    from.set(beam.x, height, beam.z);
    to.set(beam.x-Math.sin(beam.yaw)*reach, .1, beam.z-Math.cos(beam.yaw)*reach);
    mesh.position.copy(from);
    mesh.lookAt(to);
    const wide = Math.tan(beam.half)*reach;
    mesh.scale.set(wide, wide*.55, from.distanceTo(to));
    const paint = /** @type {THREE.MeshBasicMaterial} */ (mesh.material);
    paint.color.copy(tint);
    paint.opacity = strength;
  } };
}

export function createEarlDisplay(scene, cart, hero = null) {
  const mesh = cart.mesh;
  const hud = createBossHud("OFFICER EARL", phase => EARL_PHASES[phase].name, hintFor, { goalFor, targetFor:nextCamera });
  const effects = new THREE.Group();
  effects.name = "Unauthorized Break";
  scene.add(effects);
  const tools = createEarlKit();
  const night = createNightRig(tools.kit);
  night.group.userData.isCupActor = true;
  mesh.add(night.group);
  mesh.userData.earlPose = { lamp:0 };
  cart.bossLean = new THREE.Quaternion();

  const light = new THREE.MeshBasicMaterial({
    vertexColors:true, transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending,
  });
  const haze = new THREE.MeshBasicMaterial({
    vertexColors:true, transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending,
  });
  // An open cone along +Z. Bright at the lamp and gone before the floor.
  const cone = new THREE.CylinderGeometry(1, .04, 1, 28, 6, true).rotateX(Math.PI/2).translate(0,0,.5);
  const at = cone.attributes.position, glow = new Float32Array(at.count*4);
  for (let i=0; i<at.count; i++) glow.set([1,1,1,(1-at.getZ(i))**1.6], i*4);
  cone.setAttribute("color", new THREE.BufferAttribute(glow, 4));
  const lamps = Array.from({ length:4 }, () => ({ pool:makePool(effects, light), shaft:makeShaft(effects, cone, haze) }));

  const puff = softPuff();
  const cameras = CAMERA_SPOTS.map(spot => {
    const model = createSecurityCamera(tools.kit);
    model.root.position.set(spot.x, 0, spot.z);
    model.root.visible = false;
    effects.add(model.root);
    return { ...model, spot, pool:makePool(effects, light), shaft:makeShaft(effects, cone, haze), record:recordLamp(), broke:0 };
  });
  const flareSkin = new THREE.SpriteMaterial({ map:puff, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending });
  const flares = [amberFlare(), amberFlare()];
  // The red light every camera has, seen across the roof and through the stages.
  function recordLamp() {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map:puff, color:0xff2433, transparent:true, depthTest:false, depthWrite:false, blending:THREE.AdditiveBlending,
    }));
    sprite.visible = false;
    effects.add(sprite);
    return sprite;
  }
  function amberFlare() {
    const sprite = new THREE.Sprite(flareSkin.clone());
    sprite.visible = false;
    effects.add(sprite);
    return sprite;
  }
  const wreck = createWreckage(effects, { produce: false, floorHalf: 36, shafts: false, centerPillar: false });
  const lean = new THREE.Euler(), whirl = new THREE.Quaternion(), upright = new THREE.Vector3(0,1,0);
  const tint = new THREE.Color();
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  let clock = 0, lastFrameMs = 0, lastTime = 0, smoke = 0, nightOpen = -1;

  function update(state, player, boss, frameMs = performance.now()) {
    hud.update(state, player, boss);
    // The fight ticks at 60 Hz. Follow it on a steady clock, up to one tick behind.
    const since = lastFrameMs ? Math.max(0, frameMs-lastFrameMs)/1000 : 0;
    lastFrameMs = frameMs;
    clock = THREE.MathUtils.clamp(clock+since, state.time-TICK, state.time);
    const time = clock, dt = Math.max(0, Math.min(.1, time-lastTime));
    lastTime = time;
    const settings = settingsStore.getState();
    const gentle = !!reduced || settings.steadyCamera, flashes = settings.impactFlashesEnabled && !reduced;
    const x = mesh.position.x, z = mesh.position.z, scale = EARL_PHASES[state.phase].scale;
    const spin = headingYawFromQuat(mesh.quaternion);
    for (const cue of state.cues) {
      sound(cue);
      if (cue === "strike" || cue === "promote") {
        wreck.clipboard({ x, y: 2.2, z, vx: 2.6, vz: -1.5, gentle });
        if (!gentle) wreck.dust(x, z, 2);
      }
    }
    state.cues.length = 0;
    smoke -= dt;
    if (smoke <= 0 && (state.move === "winded" || time < state.openUntil)) {
      smoke = .16;
      wreck.dust(x, z, 1);
    }
    wreck.update(dt);

    // Warm while he looks around, red as he becomes sure.
    const angry = ["pursue","wind","rush"].includes(state.move);
    const pulse = angry && flashes ? .72+.28*Math.sin(time*19) : 1;
    const on = state.dark > 0 ? (flashes && !gentle ? (Math.sin(time*47) > .55 ? .3 : .05) : .08) : 1;
    tint.copy(state.phase === 3 ? cool : calm).lerp(sharp, angry ? 1 : THREE.MathUtils.smoothstep(state.exposure, .05, .9));
    const lampY = (state.phase === 3 ? 2.35 : 1.12)*scale + (state.phase === 3 ? .6 : .5);
    for (let i=0; i<lamps.length; i++) {
      const beam = state.beams[i];
      if (!beam) {
        lamps[i].pool.mesh.visible = lamps[i].shaft.mesh.visible = false;
        continue;
      }
      // The mesh sits between physics steps. Hang the light from the mesh.
      const live = { ...beam, x, z };
      lamps[i].pool.update(live, tint, .62*on*pulse);
      lamps[i].shaft.update(live, lampY, tint, .2*on*pulse);
    }
    mesh.userData.earlPose.lamp = state.phase === 3 ? 0 : state.lamp ?? 0;

    for (let i=0; i<cameras.length; i++) {
      const c = cameras[i], live = state.cameras[i];
      c.root.visible = !!live;
      c.record.visible = !!live && !live.broken;
      if (!live || live.broken) {
        c.pool.mesh.visible = c.shaft.mesh.visible = false;
        if (live) topple(c, live, dt, gentle);
        continue;
      }
      c.broke = 0;
      const rise = THREE.MathUtils.clamp((time-live.at)/.7, 0, 1);
      c.root.position.set(live.x, 0, live.z);
      c.root.rotation.set(0,0,0);
      c.root.scale.setScalar(Math.max(.01, CAMERA_SIZE*(1-(1-rise)**3)));
      c.record.position.set(live.x, 3.35*CAMERA_SIZE, live.z);
      c.record.scale.setScalar(4.6*rise);
      c.record.material.opacity = flashes && !gentle ? .55+.45*(Math.sin(time*5) > 0 ? 1 : 0) : .9;
      c.head.rotation.set(-.32, live.yaw, 0, "YXZ");
      const ready = time-live.at > 1.2 ? 1 : 0;
      const red = tint.copy(cool).lerp(sharp, angry ? .8 : THREE.MathUtils.smoothstep(state.exposure, .05, .9));
      c.pool.update(live, red, .42*ready);
      c.shaft.update(live, 2.52*CAMERA_SIZE, red, .17*ready);
    }

    // Two beacons at the back of the cart. They only light up for an alarm.
    for (let i=0; i<flares.length; i++) {
      const s = i ? 1 : -1, sprite = flares[i];
      sprite.visible = angry;
      if (!angry) continue;
      const side = .62*scale*s, back = .8*scale;
      sprite.position.set(x+Math.cos(spin)*side+Math.sin(spin)*back, 1.75*scale, z-Math.sin(spin)*side+Math.cos(spin)*back);
      sprite.scale.setScalar(2.1);
      sprite.material.color.setHex(i ? 0xff3322 : 0xffa51f);
      sprite.material.opacity = flashes ? .25+.6*Math.max(0, Math.sin(time*11+i*Math.PI)) : .5;
    }
    const open = state.phase < 3 ? 0 : state.phaseStart > 0 ? THREE.MathUtils.clamp((time-state.phaseStart)/1.1, 0, 1) : 1;
    if (open || nightOpen !== open) night.pose(open, state.phase === 3 && state.beams[0] ? state.beams[0].yaw-spin : 0);
    nightOpen = open;
    pose(state, time, dt, gentle);
  }

  // Knocked flat in the direction of the hit. It keeps recording.
  function topple(c, live, dt, gentle) {
    c.broke = Math.min(1, c.broke + dt*(gentle ? 4 : 2.1));
    const n = Math.hypot(live.vx,live.vz) || 1, k = 1-(1-c.broke)**2;
    const reach = Math.min(5, n*.22)*k;
    c.root.position.set(live.x+live.vx/n*reach, (gentle ? 0 : Math.sin(Math.PI*c.broke)*1.4)+.18*k, live.z+live.vz/n*reach);
    c.root.rotation.set(live.vz/n*1.42*k, gentle ? 0 : 2.6*k, -live.vx/n*1.42*k);
  }

  // Everything he is about to do, and everything that hurt, shows in the cart.
  function pose(state, time, dt, gentle) {
    let pitch = 0, roll = 0;
    if (state.move === "wind") {
      const k = THREE.MathUtils.clamp(1-(state.moveUntil-time)/state.level.wind, 0, 1);
      pitch = .19*Math.min(1,k*2);
      roll = gentle ? 0 : Math.sin(time*46)*.025*k;
    } else if (state.move === "rush") pitch = -.09;
    else if (time < state.openUntil || state.move === "winded") {
      roll = gentle ? .08 : Math.sin(time*8.5)*.13;
      pitch = gentle ? -.04 : -.05+Math.cos(time*6.1)*.05;
    } else if (state.move === "search") roll = gentle ? 0 : Math.sin(time*2.4)*.03;
    const ease = 1-Math.exp(-16*dt);
    lean.x += (pitch-lean.x)*ease;
    lean.z += (roll-lean.z)*ease;
    const w = state.whirl;
    let turn = 0;
    if (time < w.until && time > w.from) {
      const k = (time-w.from)/(w.until-w.from);
      turn = w.side*(gentle ? Math.sin(k*Math.PI*2)*.3 : Math.PI*2*(1-(1-k)**2.2));
    }
    cart.bossLean.setFromEuler(lean).premultiply(whirl.setFromAxisAngle(upright, turn));
  }

  function dispose() {
    cart.bossLean = null;
    delete mesh.userData.earlPose;
    hud.dispose();
    wreck.dispose();
    night.group.removeFromParent();
    effects.removeFromParent();
    tools.dispose();
    for (const { pool, shaft } of [...lamps, ...cameras]) {
      pool.mesh.geometry.dispose();
      /** @type {THREE.Material} */ (shaft.mesh.material).dispose();
    }
    for (const sprite of [...flares, ...cameras.map(c => c.record)]) sprite.material.dispose();
    for (const item of [cone, light, haze, puff, flareSkin]) item.dispose();
  }
  void hero;
  return { update, dispose };
}
