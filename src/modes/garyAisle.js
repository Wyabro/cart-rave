import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { makeRng } from "../levels/storeStaging.js";
import { playSfx } from "../audioManager.js";
import { playGrocerySpill } from "../sfxSynth.js";
import { makeDebris } from "./garyDebris.js";

// Gary's department: the lane east of the filing cabinets, between the shafts.
// Dressing only. Nothing here touches Rapier, so the fight drives the same.
const CENTER = 10, HALF_WIDTH = 5.2, HALF_LENGTH = 30;
const REACH = 1.75; // cart center to crate center, in meters
const crates = [
  [5.6,-27],[14.2,-27],[5.8,-13],[14.4,-7],[6,-2],[14.5,1.5],[14.4,9],[5.7,14],[5.6,27],[14.2,27],
];
const fruits = [
  { hex:0xffc21a, size:.2, name:"BANANAS", price:"59¢" },
  { hex:0xff8a1f, size:.21, name:"ORANGES", price:"79¢" },
  { hex:0x7fbf32, size:.24, name:"MELONS", price:"2.49" },
];

function paint(shape, hex) {
  const color = new THREE.Color(hex), flat = shape.index ? shape.toNonIndexed() : shape;
  const colors = new Float32Array(flat.attributes.position.count*3);
  for (let i=0; i<colors.length; i+=3) color.toArray(colors, i);
  flat.setAttribute("color", new THREE.BufferAttribute(colors,3));
  if (flat !== shape) shape.dispose();
  return flat;
}

// A slatted crate heaped with one kind of fruit, as a single mesh.
function crateShape({ hex, size }, seed) {
  const rand = makeRng(seed), parts = [];
  const box = (x,y,z,w,h,d,color) => parts.push(paint(new THREE.BoxGeometry(w,h,d).translate(x,y,z), color));
  const wood = [0xb9773e,0xa9682f,0xc48449];
  for (let row=0; row<3; row++) {
    const y = .17 + row*.27;
    for (const side of [-1,1]) {
      box(0,y,side*.5,1.5,.21,.06, wood[(row+side+1)%3]);
      box(side*.72,y,0,.06,.21,1, wood[(row+side+2)%3]);
    }
  }
  for (const x of [-.7,.7]) for (const z of [-.48,.48]) box(x,.45,z,.1,.9,.1,0x7d4a22);
  box(0,.6,0,1.4,.06,.96,0x4c2e18);
  const base = new THREE.Color(hex), shade = new THREE.Color();
  for (let i=0; i<26; i++) {
    const x = -.56 + (i%7)*.187 + (rand()-.5)*.06, z = -.36 + Math.floor(i/7)*.24 + (rand()-.5)*.06;
    const y = .74 + .2*(1-Math.abs(x)/.8)*(1-Math.abs(z)/.7) + rand()*.05;
    const shape = hex === 0xffc21a ? new THREE.CapsuleGeometry(.075,.34,3,7).rotateZ(1.35+rand()*.4).rotateY((rand()-.5)*.6)
      : new THREE.IcosahedronGeometry(size*(.78+rand()*.16),1);
    shade.copy(base).multiplyScalar(.84+rand()*.2);
    parts.push(paint(shape.translate(x,y,z), shade.getHex()));
  }
  const merged = mergeGeometries(parts.map(part => {
    part.deleteAttribute("uv");
    return part;
  }));
  for (const part of parts) part.dispose();
  return merged;
}

function drawn(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  if (g) draw(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function signArt(g) {
  g.fillStyle = "#143f33";
  g.fillRect(0,0,1536,512);
  // An awning along the top, the way the department looked in the brochure.
  for (let i=0; i<16; i++) {
    g.fillStyle = i%2 ? "#fff2c9" : "#2f9a58";
    g.beginPath();
    g.roundRect(i*96,-20,96,122,[0,0,48,48]);
    g.fill();
  }
  g.textAlign = "center";
  g.fillStyle = "#fff2c9";
  g.font = "900 232px Arial";
  g.fillText("PRODUCE",768,326,1400);
  g.fillStyle = "#ffc93c";
  g.font = "900 74px Arial";
  g.fillText("YOUR MANAGER TODAY IS GARY",768,442,1380);
}

// Worn paint. It should look older than Gary's job title.
function floorArt(g) {
  const W = 512, H = 3072, rand = makeRng(0x6a72);
  g.clearRect(0,0,W,H);
  g.fillStyle = "rgba(38,112,74,.5)";
  g.fillRect(0,0,W,H);
  for (let y=0; y<H/32; y++) for (const x of [0,1,14,15]) {
    g.fillStyle = (x+y)%2 ? "rgba(255,240,200,.72)" : "rgba(32,120,72,.85)";
    g.fillRect(x*32,y*32,32,32);
  }
  g.textAlign = "center";
  g.fillStyle = "rgba(255,240,200,.66)";
  g.font = "900 100px Arial";
  for (const y of [560,1760,2860]) g.fillText("PRODUCE",W/2,y,350);
  g.font = "900 40px Arial";
  for (const y of [620,1820,2920]) g.fillText("NO RUNNING",W/2,y,350);
  // Scuffs and wheel tracks wear through to the tile.
  g.globalCompositeOperation = "destination-out";
  for (let i=0; i<1500; i++) {
    g.fillStyle = `rgba(0,0,0,${.12+rand()*.5})`;
    g.fillRect(rand()*W, rand()*H, 1+rand()*7, 4+rand()*58);
  }
  for (let i=0; i<22; i++) {
    g.strokeStyle = `rgba(0,0,0,${.15+rand()*.3})`;
    g.lineWidth = 4+rand()*7;
    const x = rand()*W, y = rand()*H;
    g.beginPath();
    g.moveTo(x,y);
    g.quadraticCurveTo(x+(rand()-.5)*260,y+190,x+(rand()-.5)*340,y+420);
    g.stroke();
  }
}

export function createGaryAisle(scene) {
  const root = new THREE.Group();
  root.name = "Gary's produce aisle";
  scene.add(root);
  const resources = [];
  const own = item => (resources.push(item), item);
  const mesh = (shape, material, parent = root) => {
    const m = new THREE.Mesh(shape, material);
    parent.add(m);
    return m;
  };

  const mat = mesh(own(new THREE.PlaneGeometry(HALF_WIDTH*2,HALF_LENGTH*2)), own(new THREE.MeshStandardMaterial({
    map:own(drawn(512,3072,floorArt)), transparent:true, depthWrite:false, roughness:.8,
    polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
  })));
  mat.rotation.x = -Math.PI/2;
  mat.position.set(CENTER,.012,0);
  mat.renderOrder = -1;

  // One sign over each end, facing the middle of the aisle.
  const board = own(new THREE.BoxGeometry(9,3,.16)), face = own(new THREE.PlaneGeometry(8.9,2.95));
  const rod = own(new THREE.CylinderGeometry(.035,.035,5,6)), frame = own(new THREE.MeshStandardMaterial({ color:0x2a1c12, roughness:.7 }));
  const art = own(new THREE.MeshBasicMaterial({ map:own(drawn(1536,512,signArt)), color:0xe8e8e8 }));
  for (const end of [-1,1]) {
    const sign = new THREE.Group();
    sign.position.set(CENTER,8.1,end*21);
    root.add(sign);
    mesh(board,frame,sign);
    for (const side of [-1,1]) {
      const m = mesh(face,art,sign);
      m.position.z = side*.09;
      m.rotation.y = side < 0 ? Math.PI : 0;
      mesh(rod,frame,sign).position.set(side*3.6,4,0);
    }
  }

  // Pendant lamps. Their light is painted on the floor, which costs no real lights.
  const lampAt = [];
  for (const x of [CENTER-4.4,CENTER+4.4]) for (const z of [-26,-13,0,13,26]) lampAt.push([x,z]);
  const shadeParts = [
    paint(new THREE.CylinderGeometry(.16,.85,.55,18,1,true),0x1d6b48),
    paint(new THREE.CylinderGeometry(.02,.02,6,5).translate(0,3.2,0),0x1c1612),
  ];
  const shade = mergeGeometries(shadeParts);
  for (const part of shadeParts) part.dispose();
  const lamps = new THREE.InstancedMesh(own(shade), own(new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.5, side:THREE.DoubleSide })), lampAt.length);
  const bulbs = new THREE.InstancedMesh(own(new THREE.SphereGeometry(.3,12,8)), own(new THREE.MeshBasicMaterial({ color:0xffe2a4 })), lampAt.length);
  const pools = new THREE.InstancedMesh(own(new THREE.PlaneGeometry(9,9).rotateX(-Math.PI/2)), own(new THREE.MeshBasicMaterial({
    map:own(drawn(128,128,g => {
      const glow = g.createRadialGradient(64,64,0,64,64,64);
      glow.addColorStop(0,"rgba(255,214,140,.5)");
      glow.addColorStop(.45,"rgba(255,200,120,.2)");
      glow.addColorStop(1,"rgba(255,190,110,0)");
      g.fillStyle = glow;
      g.fillRect(0,0,128,128);
    })), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  })), lampAt.length);
  const place = new THREE.Matrix4();
  for (const [i,[x,z]] of lampAt.entries()) {
    lamps.setMatrixAt(i, place.makeTranslation(x,8.2,z));
    bulbs.setMatrixAt(i, place.makeTranslation(x,7.98,z));
    pools.setMatrixAt(i, place.makeTranslation(x,.03,z));
  }
  root.add(lamps,bulbs,pools);

  const shadow = own(new THREE.CircleGeometry(1.15,20).rotateX(-Math.PI/2));
  const dark = own(new THREE.MeshBasicMaterial({ color:0x090611, transparent:true, opacity:.4, depthWrite:false }));
  const crateSkin = own(new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.72 }));
  const shapes = fruits.map((fruit,i) => own(crateShape(fruit, 0x9a1+i*77)));
  const front = new THREE.PlaneGeometry(.8,.46), back = front.clone().rotateY(Math.PI);
  const cardShape = own(mergeGeometries([front, back]));
  front.dispose();
  back.dispose();
  const cards = fruits.map(({ name, price }) => own(new THREE.MeshBasicMaterial({ color:0xcfcfcf, map:own(drawn(320,184,g => {
    g.fillStyle = "#fff4cf";
    g.fillRect(0,0,320,184);
    g.fillStyle = "#b12b26";
    g.fillRect(0,0,320,58);
    g.textAlign = "center";
    g.fillStyle = "#fff4cf";
    g.font = "900 42px Arial";
    g.fillText(name,160,44,296);
    g.fillStyle = "#183344";
    g.font = "900 104px Arial";
    g.fillText(price,160,160,296);
  })) })));
  const stands = crates.map(([x,z],i) => {
    const group = new THREE.Group(), kind = i%fruits.length;
    group.position.set(x,0,z);
    group.rotation.y = Math.PI/2 + (i%3-1)*.16;
    root.add(group);
    mesh(shapes[kind],crateSkin,group);
    mesh(shadow,dark,group).position.y = .04;
    const card = mesh(cardShape,cards[kind],group);
    card.position.set(0,1.42,0);
    card.rotation.y = -group.rotation.y;
    return { x, z, kind, group, whole:true };
  });
  const debris = fruits.map((fruit,i) => makeDebris(root, fruit.hex, i > 0));
  let last = 0;

  return {
    // Fresh fruit for every attempt.
    restock() {
      last = 0;
      for (const pile of debris) pile.clear();
      for (const stand of stands) stand.whole = stand.group.visible = true;
    },
    // The crates are light. Either cart goes straight through them.
    update(carts, nowMs, gentle) {
      const dt = last ? Math.min(.1, Math.max(0, nowMs-last)/1000) : 0;
      last = nowMs;
      for (let i=0; i<2; i++) {
        const body = carts?.[i]?.body, at = body?.translation?.();
        if (!at || at.y > 1.8 || at.y < -.5) continue;
        for (const stand of stands) {
          if (!stand.whole || Math.hypot(at.x-stand.x, at.z-stand.z) > REACH) continue;
          stand.whole = stand.group.visible = false;
          const v = body.linvel(), n = Math.hypot(v.x,v.z) || 1;
          const pile = debris[stand.kind];
          pile.planks(stand.x,.6,stand.z,v.x/n,v.z/n,gentle);
          pile.fruit(stand.x,.9,stand.z,v.x/n,v.z/n,gentle);
          playGrocerySpill(9,.7);
          playSfx("clang", undefined, { rate:1.6, volume:.3 });
        }
      }
      for (const pile of debris) pile.update(dt);
    },
    dispose() {
      root.removeFromParent();
      lamps.dispose();
      bulbs.dispose();
      pools.dispose();
      for (const pile of debris) pile.dispose();
      for (const item of resources) item.dispose();
    },
  };
}
