// One rig shared by Gary's on-floor promotion and his promotion scene.
// Fit to the actor's cart root. The boss scales the entire vehicle together.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const steel = 0x7e9fac, gold = 0xffb523, shell = 0x08634c, dark = 0x17232e;
const frost = 0x7cfaff, white = 0xfaf4d5, amber = 0xff7500;

function paintedParts() {
  const parts = [];
  function paint(shape, rgb, x, y, z, rx = 0, ry = 0, rz = 0) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const count = geo.attributes.position.count;
    const color = new THREE.Color(rgb);
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(data, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(data, 3));
    parts.push(geo);
  }
  return {
    box(rgb, x, y, z, w, h, d, r = 0, rz = 0) {
      paint(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d), rgb, x,y,z,0,0,rz);
    },
    tube(rgb, x, y, z, radius, length, rx = 0, rz = 0) {
      paint(new THREE.CylinderGeometry(radius, radius, length, 16), rgb, x, y, z, rx, 0, rz);
    },
    finish(name, parent, material) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      for (const g of parts) g.dispose();
      parts.length = 0;
      mesh.name = name;
      parent.add(mesh);
      return mesh;
    },
  };
}

function disposeRig(group) {
  group.removeFromParent();
  const materials = new Set();
  group.traverse(node => {
    if (node instanceof THREE.Mesh) {
      node.geometry.dispose();
      materials.add(node.material);
    }
  });
  for (const m of materials) m.dispose();
}

export function createGaryTransporter() {
  const group = new THREE.Group();
  group.name = "Acting Regional Manager";
  const kit = paintedParts();
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .4, roughness: .46 });
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const { box, tube, finish } = kit;
  const launchers = [];
  const across = Math.PI / 2;

  // The tie gets an uninterrupted view over the front fork.
  for (const side of [-1, 1]) {
    const x = side * .96;
    box(shell, x,-.47,.07, .55,.41,2.67,.075);
    box(gold, x,-.3,.07, .59,.08,2.68,.033);
    box(dark, x,-.49,-1.28, .47,.24,.08,.024);
    for (let i=-1; i<=1; i++) box(gold,x+i*.128,-.49,-1.331,.065,.218,.024,0,-.35);
    for (const z of [-.86, .9]) {
      tube(dark, x,-.846,z,.327,.538,0,across);
      tube(steel, 1.235*side,-.846,z,.222,.046,0,across);
      tube(gold, 1.266*side,-.846,z,.134,.032,0,across);
      tube(dark, 1.284*side,-.846,z,.071,.021,0,across);
      tube(steel, x,-.316,z,.078,.574);
      tube(shell, x,-.13,z,.109,.203);
    }
    // Refrigeration risers and fin stacks.
    tube(steel, x,.39,.987,.146,1.53);
    for (let i=0;i<5;i++) tube(dark,x,.428+i*.143,.987,.175,.057);
    tube(frost,x,.204,.987,.155,.225);
    tube(gold,x,1.19,.987,.176,.111);
    box(steel,x,.11,.51,.285,.29,.863,.059);

    finish("Cold chain " + side, group, body);
    // Pivot about the trunnion. A gold sleeve and black bore frame the banana.
    tube(shell,0,0,-.24,.24,1.22,across);
    tube(dark,0,0,-.867,.252,.196,across);
    tube(gold,0,0,-.973,.245,.061,across);
    tube(dark,0,0,-1.008,.179,.033,across);
    tube(0xffdf40,0,0,-1.104,.116,.18,across);
    tube(0x61401d,0,0,-1.207,.041,.041,across);
    for (let i=0;i<4;i++) tube(steel,0,0,-.286+i*.115,.255,.043,across);
    const launcher = finish("Banana launcher " + side, group, body);
    launcher.position.set(x,.224,-.218);
    launchers.push(launcher);
  }
  box(shell,0,-.44,1.232,2.17,.43,.252,.052);
  box(dark,0,-.425,1.375,1.87,.243,.061);
  for (let i=-5;i<=5;i++) box(steel,i*.137,-.427,1.419,.064,.216,.036,0,.3);
  for (const s of [-1,1]) {
    box(0xe73d42,s*1.023,-.435,1.396,.152,.263,.049,.015);
    tube(steel,s*.977,.93,1.031,.076,.639);
  }
  tube(steel,.977,1.49,1.031,.047,.603);
  tube(dark,.977,1.772,1.031,.173,.073);
  finish("Hydraulic frame",group,body);
  for (const s of [-1,1]) {
    box(white,s*.96,-.265,-1.297,.259,.073,.051);
    box(frost,s*1.241,-.459,.04,.02,.068,2.282);
  }
  finish("Frost lines",group,lit);
  tube(amber,0,0,0,.138,.216);
  box(white,0,0,-.13,.107,.137,.036);
  const beacon = finish("Safety first",group,lit);
  beacon.position.set(.977,1.899,1.031);

  return {
    group,
    update(elapsedSeconds, deployment = 1, reducedMotion = false) {
      const d = reducedMotion ? 1 : THREE.MathUtils.smoothstep(deployment,0,1);
      group.visible = deployment > 0;
      group.scale.set(.64 + .36*d, .51 + .49*d, .88 + .12*d);
      group.position.y = -1.18 * (1-group.scale.y);
      for (const launcher of launchers) launcher.rotation.x = (1-d) * 1.34 + .061;
      beacon.rotation.y = reducedMotion ? 0 : elapsedSeconds * 6;
    },
    dispose() { disposeRig(group); },
  };
}


// A pair of slatted crates. Remove one entire side at each credited break.
export function createGaryArmor() {
  const group = new THREE.Group();
  group.name = "Produce armor";
  const mat = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.75 });
  const {box, tube, finish} = paintedParts();
  for (const s of [-1,1]) {
    const x = s*.93;
    box(dark,x,0,.05,.5,.72,1.87,.045);
    for (let i=-1;i<=1;i++) {
      box(0xda8649,x,i*.249,.05,.574,.2,1.9,.018);
      tube(0xc23b22,x,.459,.05+i*.525,.22,.261);
      tube(0x00a755,x,.62,.05+i*.525,.095,.086);
    }
    for (const z of [-.689,.789]) box(gold,x,0,z,.612,.827,.106,.015);
    box(white,s*1.228,.012,.02,.029,.273,.48);
    for (let i=-3;i<=3;i++) box(dark,s*1.247,.012,.02+i*.05,.016,.182,i%2===0?.032:.016);
    finish("Produce armor",group,mat);
  }
  return { group, dispose:()=>disposeRig(group) };
}
