import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { playCheckoutBag, playCheckoutBell, playGrocerySpill } from "../sfxSynth.js";
import { DROP_SECONDS } from "./checkoutRush.js";

// One instanced draw for the bags. The gold paper, folded rim, red fruit and
// baguette stay legible on a dark floor even with bloom switched off.
function bagGeometry() {
  const parts = [];
  function part(geo, tint, x, y, z, tilt = 0) {
    const color = new THREE.Color(tint);
    const rgb = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    for (let i = 0; i < rgb.count; i++) {
      const shade = 0.88 + geo.attributes.normal.getY(i) * 0.12 + geo.attributes.normal.getZ(i) * 0.1;
      rgb.setXYZ(i, color.r * shade, color.g * shade, color.b * shade);
    }
    geo.setAttribute("color", rgb);
    parts.push(geo.rotateZ(tilt).translate(x, y, z));
  }
  part(new THREE.BoxGeometry(1.18, 1.02, 0.78), 0xffac18, 0, 0, 0);
  part(new THREE.BoxGeometry(1.28, 0.17, 0.86), 0xffed80, 0, 0.46, 0);
  part(new THREE.CapsuleGeometry(0.17, 0.69, 3, 8), 0xffd187, 0.34, 0.73, -0.05, -0.32);
  part(new THREE.SphereGeometry(0.31, 10, 8), 0xff2349, -0.22, 0.57, 0);
  part(new THREE.SphereGeometry(0.14, 8, 6).scale(1.55, 0.62, 1), 0x84ff30, -0.36, 0.89, 0, -0.45);
  for (const z of [-0.4, 0.4]) {
    part(new THREE.TorusGeometry(0.24, 0.047, 5, 16, Math.PI), 0x552008, 0, 0.43, z);
    part(new THREE.BoxGeometry(0.79, 0.45, 0.03), 0xfff8e1, 0, -0.09, z);
    for (const [x, w] of [[-0.28, 0.04], [-0.16, 0.1], [-0.05, 0.03], [0.06, 0.07], [0.22, 0.13]]) {
      part(new THREE.BoxGeometry(w, 0.31, 0.06), 0x38152b, x, -0.09, z);
    }
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

function checkoutMap(sign) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = sign ? 192 : 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#8cff46";
  if (sign) {
    ctx.beginPath();
    ctx.roundRect(4, 4, 504, 130, 21);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(210, 126);
    ctx.lineTo(302, 126);
    ctx.lineTo(256, 186);
    ctx.fill();
    ctx.fillStyle = "#0b2019";
    ctx.font = "italic 900 76px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CHECKOUT", 252, 97, 452);
  } else {
    ctx.translate(256, 256);
    ctx.shadowBlur = 22;
    ctx.shadowColor = "#72ff16";
    ctx.strokeStyle = "#aaff51";
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(0, 0, 221, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#39ff4933";
    ctx.fill();
    ctx.fillStyle = "#e4ffc5";
    for (let i = 0; i < 16; i++) {
      ctx.rotate(Math.PI / 8);
      ctx.beginPath();
      ctx.moveTo(-17, -199);
      ctx.lineTo(17, -199);
      ctx.lineTo(0, -166);
      ctx.fill();
    }
    // Barcode on the floor under the floating till sign.
    let x = -102;
    for (const w of [5, 10, 4, 8, 16, 5, 4, 11, 7, 4, 16, 7, 8, 4, 6]) {
      ctx.fillRect(x, -54, w, 108);
      x += w + 6;
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function makeMarkers(scene, state) {
  const { checkout, bags } = state;
  const group = new THREE.Group();
  group.name = "Checkout Rush";
  const stock = new THREE.InstancedMesh(bagGeometry(),
    new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), bags.length);
  const halos = new THREE.InstancedMesh(new THREE.RingGeometry(1.04, 1.16, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ toneMapped: false }), bags.length);
  stock.frustumCulled = halos.frustumCulled = false;
  const size = checkout.radius * 512 / 221;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
    map: checkoutMap(false), transparent: true, depthWrite: false, toneMapped: false,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(checkout.x, 0.055, checkout.z);
  // Keep the sign readable across the pit without filling the camera on entry.
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({
    map: checkoutMap(true), depthWrite: false, toneMapped: false, sizeAttenuation: false,
  }));
  sign.position.set(checkout.x, 4.4, checkout.z);
  sign.scale.set(0.24, 0.09, 1);
  group.add(stock, halos, floor, sign);
  scene.add(group);
  return { group, stock, halos, sign, floor };
}

let markers = null;
const transform = new THREE.Object3D();
const gold = new THREE.Color(0xffc62a);
const loose = new THREE.Color(0xff547c);
const leaderDrop = new THREE.Color(0x31faff);
let lastCue = 0;

export function clearCheckoutVisuals() {
  if (!markers) return;
  const { group, stock, halos, sign, floor } = markers;
  group.removeFromParent();
  for (const mesh of [stock, halos, floor]) mesh.geometry.dispose();
  for (const obj of [sign, floor]) obj.material.map.dispose();
  for (const obj of group.children) obj.material.dispose();
  stock.dispose();
  halos.dispose();
  markers = null;
  lastCue = 0;
}

export function updateCheckoutVisuals(state, scene, slot, reducedMotion) {
  if (markers && (!state || markers.group.parent !== scene)) clearCheckoutVisuals();
  if (!state || !scene) return;
  markers ??= makeMarkers(scene, state);
  const { stock, halos } = markers;
  const local = state.slots[slot];
  if (local?.until > lastCue) {
    lastCue = local.until;
    if (local.cue === "bank") playCheckoutBell();
    if (local.cue === "pickup") playCheckoutBag(0.55);
    if (local.cue === "spill") playGrocerySpill(3);
  }
  let n = 0;
  for (const bag of state.bags) {
    if (bag.owner >= 0 || (bag.former < 0 && bag.ready > state.time)) continue;
    const flight = Math.max(0, (bag.ready - state.time) / DROP_SECONDS);
    transform.position.set(bag.x, 0.055, bag.z);
    transform.rotation.y = 0;
    transform.scale.setScalar(bag.leaderDrop ? 1.35 : 1);
    transform.updateMatrix();
    halos.setMatrixAt(n, transform.matrix);
    halos.setColorAt(n, bag.former < 0 ? gold : bag.leaderDrop ? leaderDrop : loose);
    transform.scale.setScalar(1);
    const t = reducedMotion ? 0 : state.time;
    transform.position.set(
      bag.x + (bag.fromX - bag.x) * flight,
      0.98 + 0.09 * Math.sin(t * 3 + bag.x) + flight * (1 - flight) * 6,
      bag.z + (bag.fromZ - bag.z) * flight,
    );
    transform.rotation.y = t * 1.1 + bag.z;
    transform.updateMatrix();
    stock.setMatrixAt(n++, transform.matrix);
  }
  stock.count = halos.count = n;
  stock.instanceMatrix.needsUpdate = halos.instanceMatrix.needsUpdate = true;
  if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
}
