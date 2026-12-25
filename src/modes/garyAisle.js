import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { makeRng } from "../levels/storeStaging.js";
import { playSfx } from "../audioManager.js";
import { playCrateBreak, playGrocerySpill } from "../sfxSynth.js";
import { strike } from "../effects/contactFx.js";
import { createWreckage, crateBoards, fruits, fruitShape } from "./garyDebris.js";

// Gary's department: the lane east of the filing cabinets, between the shafts.
// Dressing only. Nothing here touches Rapier, so the fight drives the same.
const CENTER = 10, HALF_WIDTH = 5.2, HALF_LENGTH = 30;
const REACH = 1.75; // cart center to crate center, in meters
const crates = [
  [5.6,-27],[14.2,-27],[5.8,-13],[14.4,-7],[6,-2],[14.5,1.5],[14.4,9],[5.7,14],[5.6,27],[14.2,27],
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
export function createBananaCrateGeometry(seed = 0x9a1) {
  return crateShape(0, seed);
}

function crateShape(kind, seed) {
  const rand = makeRng(seed), parts = [];
  for (const { x, y, z, turn, tilt, size, hex } of crateBoards) {
    parts.push(paint(new THREE.BoxGeometry(...size).rotateZ(tilt).rotateY(turn).translate(x,y,z), hex));
  }
  parts.push(paint(new THREE.BoxGeometry(1.4,.06,.96).translate(0,.6,0), 0x4c2e18));
  const rawFruit = fruitShape(kind);
  const one = rawFruit.index ? rawFruit.toNonIndexed() : rawFruit;
  if (one !== rawFruit) rawFruit.dispose();
  const { radius } = fruits[kind];
  // Two layers, with the second sitting in the gaps of the first.
  const rows = kind === 2 ? [[4,2],[3,1]] : kind === 1 ? [[6,4],[5,3]] : [[7,2],[6,1]];
  for (const [layer,[wide,deep]] of rows.entries()) for (let i=0; i<wide*deep; i++) {
    const x = ((i%wide)-(wide-1)/2)*1.24/rows[0][0] + (rand()-.5)*.05;
    const z = (Math.floor(i/wide)-(deep-1)/2)*.86/rows[0][1] + (rand()-.5)*.05;
    const y = .7 + radius*(.7+layer*1.35) + rand()*.03;
    const shape = one.clone();
    if (kind) shape.rotateX(rand()*3).rotateZ(rand()*3);
    else shape.rotateY(rand()*.5).rotateX(1.25+rand()*.5).rotateY((rand()-.5)*.5);
    parts.push(shape.translate(x,y,z));
  }
  one.dispose();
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
  const shapes = fruits.map((_,i) => own(crateShape(i, 0x9a1+i*77)));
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
  const wreck = createWreckage(root);
  // The streak behind a banana and the frost use these two shaders. Draw a speck
  // of each now, behind the loading screen, so the first throw never waits.
  const speck = own(new THREE.BoxGeometry(.001,.001,.001));
  speck.setAttribute("color", new THREE.BufferAttribute(new Float32Array(speck.attributes.position.count*4).fill(1),4));
  for (const look of [{ side:THREE.DoubleSide }, { vertexColors:true }]) {
    mesh(speck, own(new THREE.MeshBasicMaterial({ transparent:true, depthWrite:false, ...look }))).frustumCulled = false;
  }
  let last = 0;

  return {
    wreck,
    // Fresh fruit for every attempt.
    restock() {
      last = 0;
      wreck.clear();
      for (const stand of stands) stand.whole = stand.group.visible = true;
    },
    // The crates are light. Either cart goes straight through them.
    // Returns the slot that broke one, so the round can make it felt.
    update(carts, nowMs, gentle) {
      const dt = last ? Math.min(.1, Math.max(0, nowMs-last)/1000) : 0;
      let broke = -1;
      last = nowMs;
      const movers = [];
      for (let i=0; i<2; i++) {
        const body = carts?.[i]?.body, at = body?.translation?.();
        if (!at || at.y < -.5) continue;
        const v = body.linvel();
        movers.push({ x:at.x, y:at.y, z:at.z, vx:v.x, vz:v.z });
        if (at.y > 1.8) continue;
        for (const stand of stands) {
          if (!stand.whole || Math.hypot(at.x-stand.x, at.z-stand.z) > REACH) continue;
          stand.whole = stand.group.visible = false;
          const speed = Math.hypot(v.x,v.z);
          wreck.crate({ x:stand.x, z:stand.z, yaw:stand.group.rotation.y, kind:stand.kind, vx:v.x, vz:v.z, gentle });
          strike(scene, { x:stand.x, y:.3, z:stand.z }, Math.atan2(v.z,v.x), .2+Math.min(.1,speed*.005));
          playCrateBreak(Math.min(1, .45+speed/40));
          playGrocerySpill(10,.8);
          if (broke) broke = i;
        }
      }
      wreck.update(dt, movers);
      return broke;
    },
    dispose() {
      root.removeFromParent();
      lamps.dispose();
      bulbs.dispose();
      pools.dispose();
      wreck.dispose();
      for (const item of resources) item.dispose();
    },
  };
}
