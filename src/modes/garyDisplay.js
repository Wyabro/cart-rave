import * as THREE from "three";
import { settingsStore } from "../stores/settingsStore.js";
import { GARY_PHASE_VISUAL_CONFIG, createGaryArmor, createGaryTransporter, createGaryPhaseRig } from "./garyVisuals.js";
import { createWreckage, softPuff } from "./garyDebris.js";
import { PEELS, PEEL_LIFE } from "./garyFight.js";
import { createGaryPeel } from "./garyPeel.js";
import { looseBanana } from "../levels/displayBananas.js";
import { playRamSurge, playSfx } from "../audioManager.js";
import { playCheckoutBell, playCrateBreak, playGrocerySpill } from "../sfxSynth.js";
import { wrapAngleRad, headingYawFromQuat } from "../physics/cartHeading.js";
import "../ui/styles/garyFight.css";

const TICK = 1/60;

function sound(cue) {
  switch (cue) {
    case "aim": playGrocerySpill(3); break;
    case "warning": playSfx("ventWhoosh", undefined, {rate: .7, volume: .45}); break;
    case "charge": playSfx("ventWhoosh", undefined, {rate: .55, volume: .6}); break;
    case "slip": playSfx("hop", undefined, {rate: 1.8, volume: .9}); playSfx("ventWhoosh", undefined, {rate: 1.9, volume: .5}); break;
    case "splat": playGrocerySpill(5, 1); playSfx("clang", undefined, {rate: .62, volume: .75}); break;
    case "shrug": playSfx("clang", undefined, {rate: .48, volume: .8}); break;
    case "litter": playSfx("hop", undefined, {rate: 1.35, volume: .35}); break;
    case "launch": playSfx("hop", undefined, {rate: .86, volume: .6}); break;
    case "return": playCheckoutBell(); break;
    case "dazed": playCheckoutBell(2); playSfx("clang", undefined, {rate: .8, volume: .6}); break;
    case "strike": playSfx("clang", undefined, {rate: 1.15, volume: .8}); break;
    case "break": playGrocerySpill(12, 1); playCrateBreak(1); playSfx("clang", undefined, {rate: .7, volume: .6}); break;
    case "fumble": playGrocerySpill(5); break;
    case "promote": playGrocerySpill(12, 1); playRamSurge("heavy", 1); break;
    case "recover": playSfx("hop", undefined, {rate: 1.5, volume: .4}); break;
    case "winded": playSfx("ventWhoosh", undefined, {rate: 1.3, volume: .35}); break;
    case "repair": playSfx("clang", undefined, {rate: 1.4, volume: .4}); break;
    case "restock": playCheckoutBell(1); break;
    case "cold": playSfx("ventWhoosh", undefined, {volume: .7}); break;
    case "hit": case "block": playSfx("clang", undefined, {volume: .55}); break;
  }
}

// The attacks should explain themselves. Hold these back until the player has
// missed a few chances, then say it plainly.
function hintFor(fight) {
  const level = fight.hintLevel();
  if (!level) return "";
  if (fight.phase === 1) {
    if (level === 2) return "Drive into a banana to send it back. Ram Gary while he’s dazed.";
    return fight.missedOpening ? "He’s dazed after a return. Hit him then." : "Bananas travel both ways.";
  }
  if (fight.phase === 2) return level === 2 ? "Boost into Gary or return a banana to break a crate."
    : "Those crates won’t survive a run-up.";
  if (!fight.vulnerable) return "";
  return level === 2 ? "Ram Gary off the floor. He flies farther when he’s dazed." : "He’s running out of floor.";
}

function makeHud() {
  const root = document.createElement("section");
  root.className = "gary-hud";
  root.innerHTML = `<i></i><div><strong>GARY</strong><span></span></div><b></b><p></p>`;
  document.getElementById("hud")?.append(root);
  const phase = root.querySelector("span");
  const left = root.querySelector("i");
  const right = root.querySelector("b");
  const caption = root.querySelector("p");
  write(left, "◀");
  write(right, "▶");

  function write(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  // His cart shows how the fight is going. Name each phase once, point the
  // way when he is out of view, and otherwise stay off the screen.
  function update(fight, hero, boss) {
    const p = hero?.translation(), g = boss?.translation();
    if (!p || !g) return;
    const angle = wrapAngleRad(Math.atan2(p.x-g.x,p.z-g.z)-headingYawFromQuat(hero.rotation()));
    const { fightHints } = settingsStore.getState();
    const side = !fightHints || Math.abs(angle) < .85 ? "" : angle > 0 ? "left" : "right";
    if (root.dataset.side !== side) root.dataset.side = side;
    const intro = fight.time - fight.phaseStart < 3.2 ? "true" : "false";
    if (root.dataset.intro !== intro) root.dataset.intro = intro;
    write(phase, GARY_PHASE_VISUAL_CONFIG[fight.phase].name);
    const speaking = fight.time < fight.line.until;
    write(caption, speaking ? "“" + fight.line.text + "”" : fightHints ? hintFor(fight) : "");
    const voice = speaking ? "gary" : "hint";
    if (caption.dataset.voice !== voice) caption.dataset.voice = voice;
  }
  return { update, dispose:() => root.remove() };
}

export function createGaryDisplay(scene, cart, hero = null, shared = null) {
  const mesh = cart.mesh;
  const hud = makeHud();
  const rig = createGaryTransporter();
  const armor = createGaryArmor();
  const phaseRig = createGaryPhaseRig();
  // The live hull and base scale belong to garyRound. Animate accessories only.
  // Use the actor's tailored tie. The standalone tie is for previews.
  phaseRig.tiePivot.visible = false;
  phaseRig.bananaGroup.position.set(0, mesh.userData.isRaveGltf ? 1.33 : .85, 0);
  phaseRig.ventGroup.visible = false;
  phaseRig.group.remove(phaseRig.ventGroup);
  for (const part of [rig.group, armor.group, phaseRig.group]) {
    part.userData.isCupActor = true;
    mesh.add(part);
  }
  mesh.userData.garyPose = phaseRig.state;
  const input = {
    phase: 1, plates: 2, vulnerable: false, ventActive: false, ventBursting: false,
    ventProgress: 0, stunIntensity: 0, dt: 0, accelPitchInput: 0, reducedMotion: false,
    impactFlashesEnabled: true, phaseProgress: 1, flashIntensity: 0, flashSide: "",
  };
  const lean = new THREE.Euler(), whirl = new THREE.Quaternion(), upright = new THREE.Vector3(0,1,0);
  let tieLean = 0;
  cart.bossLean = new THREE.Quaternion();
  if (hero) hero.bossLean = new THREE.Quaternion();
  let lastTime = 0, lastSpeed = 0, lastPhase = 0, lastFrameMs = 0, clock = 0;
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const effects = new THREE.Group();
  effects.name = "Produce Problems";
  scene.add(effects);
  const shade = new THREE.MeshBasicMaterial({ color:0x090611, transparent:true, opacity:.34, depthWrite:false });
  const ice = new THREE.MeshBasicMaterial({ vertexColors:true, transparent:true, depthWrite:false });
  const puff = softPuff();
  const mistSkin = new THREE.SpriteMaterial({ map:puff, color:0xd8f3ff, transparent:true, depthWrite:false });
  function part(parent, shape, material) {
    const m = new THREE.Mesh(shape, material);
    parent.add(m);
    return m;
  }
  function floor(parent, shape, y, material) {
    const m = part(parent,shape,material);
    m.rotation.x = -Math.PI/2;
    m.position.y = y;
    return m;
  }
  // The same fruit as the scenes, with a store sticker. Dennis stays in the story.
  const banana = looseBanana();
  const shadowShape = new THREE.CircleGeometry(.8,24);
  // A short smear behind a banana in the air. Longer once it is on its way back.
  const streakShape = new THREE.ConeGeometry(.5,1,10,1,true).rotateX(-Math.PI/2).translate(0,0,-.5);
  const streak = new THREE.MeshBasicMaterial({ color:0xffd84a, transparent:true, opacity:.2, depthWrite:false, side:THREE.DoubleSide });
  function makeShot() {
    const shot = new THREE.Group(), fruit = new THREE.Group();
    shot.visible = false;
    effects.add(shot);
    shot.add(fruit);
    const model = banana.clone();
    model.scale.setScalar(2.5);
    fruit.add(model);
    const shadow = floor(shot,shadowShape,.05,shade);
    const tail = part(shot,streakShape,streak);
    tail.visible = false;
    return { shot, fruit, shadow, tail };
  }
  // Two full throws can overlap on Hard.
  const shots = Array.from({ length:7 }, makeShot);
  // The ones he is holding up, about to throw.
  const raised = [0,1,2].map(makeShot);

  const peelModel = createGaryPeel();
  const peels = Array.from({ length:PEELS }, () => {
    const group = new THREE.Group();
    group.visible = false;
    effects.add(group);
    group.add(peelModel.clone());
    floor(group,shadowShape,.045,shade);
    return group;
  });

  // Frost creeps across the tiles with a ragged, fading edge.
  function frostShape(seed) {
    const points = [0,.03,0], colors = [.86,.97,1,.82], index = [], count = 56;
    for (const [reach, alpha] of [[.8,.7],[1,0]]) {
      for (let i=0; i<count; i++) {
        const a = i/count*Math.PI*2;
        const r = reach * (.93 + .07*Math.sin(i*2.7+seed)*Math.cos(i*1.3+seed*2));
        points.push(Math.cos(a)*r, .03, Math.sin(a)*r);
        colors.push(.74,.92,1,alpha);
      }
    }
    for (let i=0; i<count; i++) {
      const a = 1+i, b = 1+(i+1)%count;
      index.push(0,b,a, a,b,a+count, b,b+count,a+count);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
    shape.setAttribute("color", new THREE.Float32BufferAttribute(colors,4));
    shape.setIndex(index);
    return shape;
  }
  const vents = [0,1,2].map(n => {
    const vent = new THREE.Group();
    vent.visible = false;
    effects.add(vent);
    const frost = part(vent,frostShape(n*1.9),ice);
    frost.position.y = .03;
    const mist = mistSkin.clone();
    const puffs = Array.from({ length:9 }, () => {
      const sprite = new THREE.Sprite(mist);
      vent.add(sprite);
      return sprite;
    });
    return { vent, frost, puffs, mist };
  });
  // The aisle owns the mess. A preview without one brings its own.
  const wreck = shared ?? createWreckage(effects);
  let dribble = 0;

  // The fight ticks at 60 Hz and the picture can run far faster. Follow it on
  // a steady clock, up to one tick behind, the way the cart meshes do.
  function follow(state, frameMs) {
    const step = lastFrameMs ? Math.max(0, frameMs-lastFrameMs)/1000 : 0;
    lastFrameMs = frameMs;
    clock = THREE.MathUtils.clamp(clock+step, state.time-TICK, state.time);
    return clock;
  }

  function update(state, player, boss, frameMs = performance.now()) {
    hud.update(state,player,boss);
    const time = follow(state, frameMs), lag = state.time - time;
    // The mesh already sits between physics steps. The body does not.
    const body = boss?.translation?.();
    const at = { x:mesh.position.x, y:body?.y ?? mesh.position.y, z:mesh.position.z };
    const scale = GARY_PHASE_VISUAL_CONFIG[state.phase].scale;
    const elapsed = Math.max(0, time - state.phaseStart);
    const settings = settingsStore.getState();
    const gentle = !!reduced || settings.steadyCamera;
    const dt = Math.max(0, Math.min(.1, time - lastTime));
    const velocity = boss?.linvel?.();
    const speed = velocity ? Math.hypot(velocity.x, velocity.z) : 0;
    input.dt = dt;
    input.accelPitchInput = dt > 0 ? THREE.MathUtils.clamp((speed - lastSpeed) / (35 * dt), -1, 1) : 0;
    lastTime = time;
    lastSpeed = speed;
    const spin = mesh.rotation ? headingYawFromQuat(mesh.quaternion) : 0;
    const sideX = Math.cos(spin), sideZ = -Math.sin(spin);
    for (const cue of state.cues) {
      sound(cue);
      if (cue === "break") {
        const side = state.lastPlateBreakSide === "right" ? 1 : -1;
        wreck.crate({ x:at.x+sideX*side*1.4, y:.5, z:at.z+sideZ*side*1.4, yaw:spin+Math.PI/2, vx:sideX*side*9, vz:sideZ*side*9, gentle });
      } else if (cue === "fumble") wreck.fruit({ x:at.x, y:2, z:at.z, count:6, gentle });
      else if (cue === "splat" && player) {
        const p = player.translation(), v = player.linvel();
        wreck.mash({ x:p.x, y:p.y+.7, z:p.z, vx:v.x, vz:v.z, gentle });
      } else if (cue === "dazed") wreck.fruit({ x:at.x, y:2, z:at.z, count:5, gentle });
    }
    state.cues.length = 0;
    if (state.phase === 3 && lastPhase === 2) {
      wreck.fruit({ x:at.x, y:2.6, z:at.z, count:12, gentle });
      wreck.clipboard({ x:at.x, y:2.8, z:at.z, vx:sideX, vz:sideZ, gentle });
    }
    lastPhase = state.phase;
    // While he is open his stock slides out of the basket. When he is only out
    // of breath, his wheels smoke. Either way he looks like a target.
    dribble -= dt;
    if (dribble <= 0 && time < state.openUntil) {
      dribble = gentle ? .6 : .28;
      wreck.fruit({ x:at.x, y:1.7*scale, z:at.z, count:1, gentle:true });
    } else if (dribble <= 0 && state.move === "winded") {
      dribble = .16;
      wreck.dust(at.x, at.z, 1);
    }
    if (!shared) wreck.update(dt);
    input.phase = state.phase;
    input.phaseProgress = Math.min(1, elapsed / GARY_PHASE_VISUAL_CONFIG[state.phase].transitionDuration);
    input.plates = state.plates;
    // Flash the crate that broke, or the next one in line when it holds.
    const broke = 1 - (time - state.lastPlateBreakAt) / .14;
    const held = .7 * (1 - (time - state.lastPlateHitAt) / .12);
    input.flashIntensity = Math.max(0, broke, held);
    input.flashSide = input.flashIntensity <= 0 ? "" : broke > 0 ? state.lastPlateBreakSide
      : state.plates === 2 ? "right" : "left";
    input.reducedMotion = gentle;
    input.impactFlashesEnabled = settings.impactFlashesEnabled;
    input.vulnerable = state.vulnerable;
    const burst = state.vents.find(v => v.burst);
    input.ventActive = state.vents.length > 0;
    input.ventBursting = !!burst;
    input.ventProgress = burst ? THREE.MathUtils.clamp((time - burst.at) / .5, 0, 1) : 0;
    input.stunIntensity = time < state.openUntil ? 1 : THREE.MathUtils.clamp((state.stunUntil - time) / .7, 0, 1);
    phaseRig.update(time, input, gentle);
    const glasses = phaseRig.eyewearState;
    phaseRig.state.dropY = glasses.dropY;
    phaseRig.state.tiltXRad = glasses.tiltXRad;
    phaseRig.state.tiltZRad = glasses.tiltZRad;
    const rave = mesh.userData.isRaveGltf;
    phaseRig.crackGroup.position.set(rave ? -.4 : -.32, (rave ? .38 : .207) + glasses.dropY, rave ? -1.305 : -1.19);
    phaseRig.crackGroup.rotation.set(glasses.tiltXRad, 0, glasses.tiltZRad);
    // No glowing exhaust to mark him as beatable. The wrecked cart says it.
    input.vulnerable = input.ventBursting = false;
    rig.update(time, state.phase === 3 ? elapsed : 0, gentle, input);
    armor.group.visible = state.phase === 2 || (input.flashIntensity > 0 && !gentle && input.impactFlashesEnabled);
    armor.update(time, input);
    if (state.repair > 0) {
      // The new crate slides up into place while he works.
      armor.crates[1].visible = true;
      armor.crates[1].scale.setScalar(.35 + .65*state.repair);
    }
    pose(state, time, elapsed, gentle);
    const t = state.volley;
    const fans = t?.fan ?? [];
    for (let i=0; i<raised.length; i++) {
      const { shot, fruit, shadow } = raised[i];
      shot.visible = i < fans.length;
      if (!t || !shot.visible) continue;
      // Out of the basket, up and back, then forward. Point where it will go.
      const k = 1 - Math.max(0, t.left)/t.tell;
      const up = Math.min(1, k*2.4), back = k < .82 ? up*.6 : .6 - (k-.82)*9;
      const yaw = Math.atan2(t.vx,t.vz) - fans[i], spread = (i-(fans.length-1)/2)*2.6;
      shot.position.set(at.x-Math.sin(yaw)*back+Math.cos(yaw)*spread, 0, at.z-Math.cos(yaw)*back-Math.sin(yaw)*spread);
      shot.rotation.y = yaw;
      fruit.position.y = (1.3+1.75*up)*scale;
      fruit.rotation.set(-1.1*back, 0, gentle ? 0 : Math.sin(time*30)*.08*up);
      fruit.scale.setScalar(.6+.6*up);
      shadow.visible = false;
    }
    for (let i=0; i<shots.length; i++) {
      const { shot, fruit, shadow, tail } = shots[i], s = state.shots[i];
      shot.visible = !!s;
      if (!s) continue;
      shot.position.set(s.x-s.vx*s.speed*lag, 0, s.z-s.vz*s.speed*lag);
      // Leaves his hand high, flies at bumper height, then drops to the floor.
      const rise = Math.max(0, 1-s.age/.22), fall = s.returned ? 1 : THREE.MathUtils.clamp(s.range/6, 0, 1);
      const height = .25 + 1.22*fall*(2-fall) + rise*rise*(2.65*scale-1.47);
      fruit.position.y = height;
      fruit.rotation.set(0, 0, gentle ? 0 : (s.returned ? 17 : -11)*time + i);
      shadow.scale.setScalar(1.25-height*.16);
      tail.visible = !gentle && s.age > .08;
      tail.position.y = height;
      tail.rotation.y = Math.atan2(s.vx,s.vz);
      tail.scale.set(1, 1, Math.min(s.returned ? 7 : 3.2, s.age*s.speed));
    }
    for (let i=0; i<peels.length; i++) {
      const o = state.peels[i];
      peels[i].visible = !!o;
      if (!o) continue;
      peels[i].position.set(o.x, 0, o.z);
      peels[i].rotation.y = o.x*3 + o.z;
      const age = time-o.at;
      peels[i].scale.setScalar(1.15*Math.max(.01, Math.min(1, age*6, (PEEL_LIFE-age)*2)));
    }
    for (let i=0; i<vents.length; i++) {
      const { vent, frost, puffs, mist } = vents[i], v = state.vents[i];
      vent.visible = !!v && (!v.burst || time < v.at+.5);
      if (!vent.visible) continue;
      vent.position.set(v.x,0,v.z);
      // The frost reaches its full size as the vent goes off.
      const ready = THREE.MathUtils.clamp(1-(v.at-time)/state.level.vent, 0, 1);
      frost.scale.setScalar(state.level.radius*(.2+.8*Math.sqrt(ready)));
      const k = v.burst ? THREE.MathUtils.clamp((time-v.at)/.5, 0, 1) : 0;
      mist.opacity = v.burst ? .75*(1-k) : .12 + .3*ready;
      for (let n=0; n<puffs.length; n++) {
        const a = n*2.4 + v.x, out = state.level.radius*(.15+.08*n);
        const drift = gentle ? .5 : (time*1.3+n*.37)%1;
        puffs[n].position.set(Math.cos(a)*out, v.burst ? .5+(1+n%3)*1.5*Math.sqrt(k) : .15+drift*.7*ready, Math.sin(a)*out);
        puffs[n].scale.setScalar(v.burst ? 3+4*k : .9+2.2*ready*(1-drift*.5));
      }
    }
  }
  // One full turn, quick at first. Reduced motion gets a sway instead.
  function turnFor(spin, time, turns, gentle) {
    if (time >= spin.until || time < spin.from) return 0;
    const k = (time-spin.from)/(spin.until-spin.from);
    return spin.side*(gentle ? Math.sin(k*Math.PI*2)*.3 : Math.PI*2*turns*(1-(1-k)**2.2));
  }

  // Everything he is about to do, and everything that hurt, shows in the cart.
  function pose(state, time, elapsed, gentle) {
    let pitch = 0, roll = 0;
    const open = time < state.openUntil, rig = phaseRig.state;
    // The tie slips a little farther with every hit until he can fix it.
    let tie = state.phase === 1 ? (state.level.strikes-state.strikes)*.34 : 0;
    if (state.move === "wind") {
      const k = THREE.MathUtils.clamp(1-(state.moveUntil-time)/state.level.wind, 0, 1);
      pitch = .2*Math.min(1,k*2);
      roll = gentle ? 0 : Math.sin(time*46)*.025*k;
    } else if (state.move === "rush") pitch = -.09;
    else if (state.volley) {
      const k = 1-state.volley.left/state.volley.tell;
      pitch = k < .82 ? .15*Math.min(1,k*2.4) : .15-(k-.82)*1.6;
    } else if (open) {
      roll = gentle ? .1 : Math.sin(time*8.5)*.17;
      pitch = gentle ? 0 : Math.cos(time*6.1)*.07;
      tie += gentle ? .5 : .5+Math.sin(time*8.5)*.7;
      rig.tiltZRad += .3;
      rig.dropY -= .06;
    } else if (state.move === "winded") pitch = gentle ? -.05 : -.06+Math.sin(time*13)*.035;
    else if (state.move === "gloat") {
      pitch = .1;
      roll = gentle ? 0 : Math.sin(time*5)*.05;
      tie *= THREE.MathUtils.clamp((state.moveUntil-time)*1.6-.4, 0, 1);
    }
    // Shed the crates, then swell up. He should look like he means it.
    if (state.phase > 1 && elapsed < .7 && !gentle) roll += Math.sin(elapsed*30)*.1*(1-elapsed/.7);
    const ease = 1-Math.exp(-16*input.dt);
    lean.x += (pitch-lean.x)*ease;
    lean.z += (roll-lean.z)*ease;
    tieLean += (tie-tieLean)*ease;
    rig.tieAngleRad += tieLean;
    cart.bossLean.setFromEuler(lean).premultiply(whirl.setFromAxisAngle(upright, turnFor(state.whirl, time, 2, gentle)));
    hero?.bossLean?.setFromAxisAngle(upright, turnFor(state.spin, time, 1, gentle));
  }
  function dispose() {
    cart.bossLean = null;
    if (hero) hero.bossLean = null;
    if (!shared) wreck.dispose();
    banana.material.map?.dispose();
    for (const item of [banana.geometry,banana.material,peelModel.geometry,peelModel.material,shade,ice,mistSkin,puff,streak,streakShape,...vents.map(v => v.mist)]) item.dispose();
    phaseRig.ventColumn.geometry.dispose();
    phaseRig.ventColumn.material.dispose();
    phaseRig.ventRing.geometry.dispose();
    phaseRig.ventRing.material.dispose();
    hud.dispose();
    delete mesh.userData.garyPose;
    phaseRig.dispose();
    rig.dispose();
    armor.dispose();
    effects.removeFromParent();
    effects.traverse(item => {
      if (item instanceof THREE.Mesh) {
        item.geometry.dispose();
        item.material.dispose();
      }
    });
  }
  return { update, dispose };
}
