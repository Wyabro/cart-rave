import * as THREE from "three";
import { createGaryArmor, createGaryTransporter } from "./garyVisuals.js";
import { playSfx } from "../audioManager.js";
import { playCheckoutBell, playGrocerySpill, playTimerTick } from "../sfxSynth.js";
import { wrapAngleRad, headingYawFromQuat } from "../physics/cartHeading.js";
import "../ui/styles/garyFight.css";

function sound(cue) {
  switch (cue) {
    case "aim": case "warning": playTimerTick(2); break;
    case "launch": playSfx("hop", undefined, {rate: .86, volume: .6}); break;
    case "return": playCheckoutBell(); break;
    case "break": case "promote": playGrocerySpill(10); break;
    case "cold": playSfx("ventWhoosh", undefined, {volume: .7}); break;
    case "hit": case "block": playSfx("clang", undefined, {volume: .55}); break;
  }
}

function makeHud() {
  const root = document.createElement("section");
  root.className = "gary-hud";
  root.innerHTML = `<div><strong>GARY</strong><span></span><b></b></div><p></p>`;
  document.getElementById("hud")?.append(root);
  const phase = root.querySelector("span");
  const bearing = root.querySelector("b");
  const hint = root.querySelector("p");

  function update(fight, hero, boss) {
    const p = hero?.translation(), g = boss?.translation();
    if (!p || !g) return;
    const angle = wrapAngleRad(Math.atan2(p.x-g.x,p.z-g.z)-headingYawFromQuat(hero.rotation()));
    const side = Math.abs(angle) < .65 ? "▲" : angle > 0 ? "◀" : "▶";
    const label = fight.phase === 1 ? "1/3 · Banana return" : fight.phase === 2
      ? "2/3 · Armor ×" + fight.plates : fight.vulnerable ? "3/3 · Ring out" : "3/3 · Cold storage";
    const danger = fight.vent && !fight.vent.burst;
    const tell = fight.shot?.left > 0;
    const s = fight.shot;
    const incoming = s && !s.returned && (p.x-s.x)*s.vx + (p.z-s.z)*s.vz > 0;
    const message = danger ? "Leave the blue ring!"
      : tell ? "Wait for the throw…"
      : incoming ? "NOW · Drive into the banana!"
      : fight.feedbackUntil > fight.time ? fight.feedback
      : fight.phase === 1 ? "Drive into a flying banana"
      : fight.phase === 2 ? "Ram Gary or return bananas"
      : fight.vulnerable ? "Knock Gary off the floor!" : "Watch for the blue ring";
    const tint = danger ? "ice" : tell ? "warning" : "normal";
    if (root.dataset.tint !== tint) root.dataset.tint = tint;
    if (phase.textContent !== label) phase.textContent = label;
    if (bearing.textContent !== side) bearing.textContent = side;
    if (hint.textContent !== message) hint.textContent = message;
  }
  return { update, dispose:() => root.remove() };
}

export function createGaryDisplay(scene, mesh) {
  const hud = makeHud();
  const rig = createGaryTransporter();
  const armor = createGaryArmor();
  mesh.add(rig.group, armor.group);
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const effects = new THREE.Group();
  effects.name = "Produce Problems";
  scene.add(effects);
  function part(parent, shape, color, opacity = 1) {
    const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({
      color, toneMapped:false, transparent:opacity < 1, opacity, depthWrite:opacity === 1,
    }));
    parent.add(m);
    return m;
  }
  function floor(parent, shape, y, color, opacity = 1) {
    const m = part(parent,shape,color,opacity);
    m.rotation.x = -Math.PI/2;
    m.position.y = y;
    return m;
  }
  const lane = new THREE.Group(), shot = new THREE.Group(), vent = new THREE.Group();
  effects.add(lane,shot,vent);
  const strip = floor(lane,new THREE.PlaneGeometry(2.4,1),.043,0xff7900,.28);
  strip.position.z = .5;
  for (const side of [-1,1]) {
    const line = floor(lane,new THREE.PlaneGeometry(.146,1),.056,0xffe64d);
    line.position.set(side*1.19,.056,.5);
  }
  const mark = floor(lane,new THREE.RingGeometry(1.63,1.85,40),.07,0xffee54);
  mark.position.z = .99;
  const peel = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.96,.46,0),new THREE.Vector3(-.52,-.131,0),
    new THREE.Vector3(.12,-.235,0),new THREE.Vector3(.743,.026,0),new THREE.Vector3(.977,.405,0),
  ]);
  const fruit = new THREE.Group();
  shot.add(fruit);
  part(fruit,new THREE.TubeGeometry(peel,14,.223,9,false),0xffda21);
  for (const s of [-1,1]) {
    part(fruit,new THREE.SphereGeometry(.221,10,7),0xf8c315).position.set(.967*s,.425,0);
    const tip = part(fruit,new THREE.CylinderGeometry(.09,.132,.264,8),0x64341a);
    tip.position.set(1.082*s,.633,0);
    tip.rotation.z = -.495*s;
  }
  fruit.position.y = 1.47;
  const halo = floor(shot,new THREE.RingGeometry(.62,1.08,32),.058,0xffdc27);
  floor(vent,new THREE.RingGeometry(.926,1,64),.068,0x26dfff);
  const warning = floor(vent,new THREE.CircleGeometry(.924,56),.072,0x2689ff,.42);
  const countdown = floor(vent,new THREE.RingGeometry(.884,.921,64),.08,0xffffff);
  const burst = part(vent,new THREE.CylinderGeometry(.91,.78,1,40,1,true),0x9dffff,.48);
  burst.material.side = THREE.DoubleSide;

  function update(state, hero, boss) {
    hud.update(state,hero,boss);
    if (state.cue) {
      sound(state.cue);
      state.cue = "";
    }
    const elapsed = state.time - state.phaseStart;
    rig.update(state.time, state.phase === 3 ? elapsed : 0, reduced);
    armor.group.visible = state.phase === 2;
    armor.group.children[1].visible = state.plates > 1;
    const s = state.shot;
    lane.visible = s?.left > 0;
    shot.visible = s?.left === 0;
    if (lane.visible) {
      lane.rotation.y = Math.atan2(s.vx,s.vz);
      lane.position.set(s.x,0,s.z);
      lane.scale.z = s.reach;
      mark.scale.y = 1/s.reach;
      strip.material.opacity = .15 + .37*(1-s.left/state.level.tell);
    }
    if (shot.visible) {
      shot.position.set(s.x,0,s.z);
      halo.material.color.setHex(s.returned ? 0x45ff99 : 0xffdc27);
      fruit.rotation.z = reduced ? 0 : state.time*6;
    }
    const v = state.vent;
    vent.visible = !!v;
    if (v) {
      vent.position.set(v.x,0,v.z);
      vent.scale.set(state.level.radius,1,state.level.radius);
      burst.visible = v.burst;
      countdown.visible = !v.burst;
      countdown.scale.setScalar(Math.max(.04,(v.at-state.time)/state.level.vent));
      warning.material.opacity = v.burst ? .57 : .28;
      if (v.burst) {
        const t = (state.time-v.at)/.5;
        burst.scale.y = reduced ? .3 : 2.6*Math.sin(t*Math.PI);
        burst.position.y = burst.scale.y/2;
        burst.material.opacity = .52*(1-t);
      }
    }
  }
  function dispose() {
    hud.dispose();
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
