// Officer Earl's equipment. The fight and the Code Brown scene share it.
import * as THREE from "three";
import { propPaint } from "../carts/cupCast.js";

const navy = 0x1b3566, midnight = 0x101d3b, steel = 0x9babc5, amber = 0xffa51f, ink = 0x141526, red = 0xef3452, glass = 0xfff8dc;

export const EARL_PHASES = Object.freeze({
  1: Object.freeze({ name: "Overnight Patrol", scale: 1.3 }),
  2: Object.freeze({ name: "Zero Tolerance", scale: 1.42 }),
  3: Object.freeze({ name: "Code Brown", scale: 1.72 }),
});
const GROW = .6;

/** Swell past the new size, then settle. */
export function getEarlScale(phase, elapsed = Infinity, still = false) {
  const { scale } = EARL_PHASES[phase];
  if (phase === 1 || still || elapsed >= GROW) return scale;
  const from = EARL_PHASES[phase-1].scale, u = Math.max(0, elapsed)/GROW - 1;
  return from + (scale-from) * (1 + 2.7*u**3 + 1.7*u*u);
}

// A floodlight on a tripod. Real enough to be bought in bulk.
export function createSecurityCamera(kit) {
  const root = new THREE.Group(), head = new THREE.Group();
  const stand = kit(root);
  for (let i=0; i<3; i++) {
    const a = i*Math.PI*2/3 + .4, x = Math.cos(a), z = Math.sin(a);
    stand.bend(steel,.045,[x*.12,1.9,z*.12],[x*.45,.95,z*.45],[x*.86,.05,z*.86]);
    stand.oval(ink,x*.88,.05,z*.88,.13,.05,.13);
  }
  stand.disc(steel,0,1.95,0,.07,1);
  stand.disc(ink,0,1.86,0,.17,.12);
  stand.box(0xd9a35c,.16,.62,.1,.42,.3,.34,0,.4);
  stand.assemble("Tripod");
  root.add(head);
  head.position.y = 2.55;
  const body = kit(head);
  body.box(0xe9edf5,0,0,.08,.52,.42,.86);
  body.box(navy,0,.235,.02,.62,.05,1.04);
  body.box(navy,0,0,.52,.4,.3,.06);
  body.put(new THREE.CylinderGeometry(.2,.17,.26,16),ink,0,-.01,-.46,-Math.PI/2);
  body.put(new THREE.CylinderGeometry(.155,.155,.02,16),glass,0,-.01,-.6,-Math.PI/2);
  body.box(red,.2,.13,-.36,.06,.06,.03);
  body.box(amber,0,-.23,.1,.3,.04,.5);
  body.assemble("Camera");
  return { root, head };
}

/** Riot plates that slide over his sides and four lights on folding arms. */
export function createNightRig(kit) {
  const group = new THREE.Group();
  const plates = [-1,1].map(s => {
    const plate = new THREE.Group();
    group.add(plate);
    const k = kit(plate);
    k.box(midnight,0,0,0,.13,.92,1.9);
    k.box(navy,s*.06,.02,0,.07,.78,1.76);
    for (const y of [-.36,.38]) k.box(steel,s*.1,y,0,.04,.07,1.8);
    for (const z of [-.8,-.27,.27,.8]) for (const y of [-.36,.38]) k.oval(steel,s*.13,y,z,.045,.045,.045);
    k.box(amber,s*.105,-.17,0,.03,.12,1.68);
    for (let i=0; i<8; i++) k.box(ink,s*.112,-.17,-.74+i*.21,.03,.12,.1,.6);
    k.stencil(k,0xf4ecd2,"CODE BROWN",s*.11,.13,0,1.42,.24,s < 0 ? "left" : "right");
    k.assemble("RiotPlate");
    return plate;
  });
  const bar = new THREE.Group();
  group.add(bar);
  const b = kit(bar);
  b.disc(ink,0,0,0,.24,.2);
  b.disc(steel,0,.13,0,.18,.08);
  b.assemble("LightHub");
  const arms = Array.from({ length:4 }, (_, i) => {
    const arm = new THREE.Group(), joint = new THREE.Group();
    arm.rotation.y = i*Math.PI/2;
    bar.add(arm);
    arm.add(joint);
    const k = kit(joint);
    k.box(steel,0,.02,-.36,.09,.09,.72);
    k.put(new THREE.CylinderGeometry(.26,.18,.36,16),ink,0,.02,-.84,-Math.PI/2);
    k.put(new THREE.CylinderGeometry(.275,.275,.06,16),amber,0,.02,-1.02,-Math.PI/2);
    k.put(new THREE.CylinderGeometry(.22,.22,.02,16),glass,0,.02,-1.056,-Math.PI/2);
    k.assemble("Searchlight");
    return joint;
  });
  /** `open` runs from 0 to 1. `yaw` turns the lights apart from the cart. */
  function pose(open, yaw = 0) {
    const slide = THREE.MathUtils.smoothstep(open, 0, .55), unfold = THREE.MathUtils.smoothstep(open, .4, 1);
    group.visible = open > 0;
    plates.forEach((plate, i) => {
      const s = i ? 1 : -1;
      plate.position.set(s*(.96+.5*(1-slide)), .1+1.15*(1-slide), .05);
      plate.rotation.z = s*.7*(1-slide);
    });
    bar.position.y = 1.55 + .75*unfold;
    bar.rotation.y = yaw;
    for (const arm of arms) arm.rotation.x = 1.45*(1-unfold);
  }
  pose(0);
  return { group, pose };
}

/** One material for everything he deploys. */
export function createEarlKit() {
  const shared = propPaint();
  const roots = [];
  return {
    kit(parent) {
      roots.push(parent);
      return shared.on(parent);
    },
    dispose() {
      for (const root of roots) root.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      shared.dispose();
    },
  };
}
