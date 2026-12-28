import * as THREE from "three";
import { playSfx } from "../audioManager.js";
import { settingsStore } from "../stores/settingsStore.js";
import { createGroceryInstances } from "../effects/groceryPool.js";
import { playSpillFeedback } from "../effects/spillFeedback.js";
import { BAG_LIMIT, createCheckoutRush, DROP_SECONDS, isCheckoutPursued, EASY_STEAL_POINTS, STEAL_POINTS, LEADER_STEAL_POINTS } from "./checkoutRush.js";
import { cartRaveCheckout } from "../levels/checkoutLayout.js";
import { goldenPineapple, bagGeometry, bagPaper, checkoutSign, pickupMap, priceTag, scannerMap, SCANNER_RIM } from "./checkoutArt.js";

const transform = new THREE.Object3D();
const item = new THREE.Object3D();
const specialHalo = new THREE.Color(0x62ffff);
const gold = new THREE.Color(0xffc62a);
const loose = new THREE.Color(0xff547c);
const leaderDrop = new THREE.Color(0x31faff);
const GOODS = ["baguette", "orange", "soda", "milk"];
let markers = null;

function dynamic(group, mesh) {
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  group.add(mesh);
  return mesh;
}

function addRouteMarks(group, state) {
  const marks = [];
  function ring(x, z, inner, outer, color, opacity = 1) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 128),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, .04, z);
    mesh.renderOrder = inner === 6 ? -3 : -2;
    group.add(mesh);
    marks.push(mesh);
  }
  if (state.blackout) {
    ring(0, 0, 6, 26, 0x010217, .94);
    for (const radius of [6.3, 11, 18, 24]) {
      ring(0, 0, radius, radius + .13, radius === 6.3 ? 0xff4477 : 0x59faff);
    }
  }
  for (const gate of state.gates ?? []) {
    ring(gate.x, gate.z, 0, 2.6, 0xe40428, .68);
    ring(gate.x, gate.z, 2.35, 2.6, 0xff6050);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({
      map: checkoutSign("TOLL −1", true), depthWrite: false, toneMapped: false,
    }));
    sign.position.set(gate.x, 2.4, gate.z);
    sign.scale.set(3.4, 1.2, 1);
    group.add(sign);
    marks.push(sign);
  }
  return marks;
}

function markersLayoutKey(state) {
  return `${Boolean(state.gates)}:${Boolean(state.blackout)}:${state.bags.some(b => b.pineapple)}:${state.bags.length}`;
}

function makeMarkers(scene, state) {
  const { checkout, bags } = state;
  const group = new THREE.Group();
  group.name = "Checkout Rush";
  const paper = bagPaper();
  const stock = dynamic(group, new THREE.InstancedMesh(bagGeometry(),
    new THREE.MeshStandardMaterial({
      map: paper, emissiveMap: paper, emissive: 0xffffff, emissiveIntensity: .61,
      roughness: .86, side: THREE.DoubleSide,
    }), bags.length));
  const halos = dynamic(group, new THREE.InstancedMesh(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: pickupMap(), transparent: true, toneMapped: false, depthWrite: false,
    }), bags.length));
  const map = scannerMap();
  const size = checkout.radius * map.image.width / SCANNER_RIM;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, toneMapped: false,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(checkout.x, .055, checkout.z);
  const sweep = new THREE.Mesh(new THREE.PlaneGeometry(3.53, .077), new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.5, 3, .8), transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.AdditiveBlending,
  }));
  sweep.rotation.x = -Math.PI / 2;
  sweep.position.set(checkout.x, .072, checkout.z);
  sweep.renderOrder = 1;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({
    map: checkoutSign(), depthWrite: false, toneMapped: false, sizeAttenuation: false,
  }));
  sign.position.set(checkout.x, 4.4, checkout.z);
  const beam = sweep.clone();
  beam.visible = false;
  beam.scale.set(.68, 1.6, 1);
  group.add(floor, sweep, sign, beam);
  // The register rings up the load. A spilled bag shows its price to a thief.
  const signs = new Map([[0, sign.material.map]]);
  const prices = new Map([EASY_STEAL_POINTS, STEAL_POINTS, LEADER_STEAL_POINTS].map(n => [n, new THREE.SpriteMaterial({
    map: priceTag(n), depthWrite: false, toneMapped: false,
  })]));
  const tags = bags.map(() => {
    const tag = new THREE.Sprite(prices.get(state.stealPoints));
    tag.scale.set(1.5, 1.05, 1);
    tag.visible = false;
    group.add(tag);
    return tag;
  });
  const pineapple = bags.some(bag => bag.pineapple) ? goldenPineapple() : null;
  if (pineapple) group.add(pineapple);
  const routeMarks = addRouteMarks(group, state);
  scene.add(group);
  return {
    layoutKey: markersLayoutKey(state),
    routeMarks, pineapple, group, stock, halos, floor, sweep, sign, beam, signs, prices, tags, goods: [],
    hits: state.slots.map(() => ({ x: 0, y: 0, z: 0, start: -1, count: 0, speed: 0, pending: false })),
    lastSteal: null, lastReceipt: null, lastCue: 0, lastBank: -1, bankTime: -1,
    lastToll: null, lastPursuit: null, nextWarning: 0, latchAt: null,
  };
}

// A local pause restart reuses the layout and bypasses the loading screen.
export function resetCheckoutVisuals() {
  if (!markers) return;
  markers.group.visible = false;
  markers.lastReceipt = markers.lastSteal = null;
  markers.lastBank = markers.bankTime = -1;
  markers.lastCue = 0;
  markers.lastToll = markers.lastPursuit = markers.latchAt = null;
  markers.nextWarning = 0;
  for (const hit of markers.hits) {
    hit.pending = false;
    hit.start = -1;
    hit.count = 0;
  }
}

export function clearCheckoutVisuals() {
  if (!markers) return;
  const { group, stock, halos, floor, sweep, sign, goods } = markers;
  group.removeFromParent();
  for (const mark of markers.routeMarks) {
    if (!mark.isSprite) mark.geometry.dispose();
    mark.material.map?.dispose();
    mark.material.dispose();
  }
  markers.pineapple?.traverse(child => {
    child.geometry?.dispose();
    child.material?.dispose();
  });
  for (const mesh of [stock, halos, floor, sweep]) mesh.geometry.dispose();
  for (const obj of [stock, halos, floor, sweep, sign]) {
    obj.material.map?.dispose();
    obj.material.dispose();
  }
  for (const map of markers.signs.values()) map.dispose();
  for (const material of markers.prices.values()) {
    material.map.dispose();
    material.dispose();
  }
  for (const mesh of goods) mesh.material.dispose();
  for (const mesh of [stock, halos, ...goods]) mesh.dispose();
  markers = null;
}

// Classic already handles the cart impact. Only actual bag loss gets a spill.
// Keep the loose pieces visual so they cannot knock away the remaining load.
export function showCheckoutImpact(state, index, pos, dropped) {
  const hit = markers?.hits[index];
  const slot = state.slots[index];
  if (!hit || !slot || !pos || !dropped) return;
  hit.start = state.time;
  hit.x = pos.x;
  hit.y = Math.max(.7, pos.y ?? .7);
  hit.z = pos.z;
  hit.count = dropped * 3;
  hit.speed = Math.hypot(slot.vx, slot.vz);
  hit.pending = true;
}

// The shared GLBs can finish loading after the first frame. The sack remains
// usable throughout. Reserve two flying pieces of each type per active spill.
function attachGoods(view, count) {
  while (view.goods.length < GOODS.length) {
    const mesh = createGroceryInstances(GOODS[view.goods.length], count + view.hits.length * 2);
    if (!mesh) return;
    // Keep the shared texture maps. Brighten just the pickup copies on dark vinyl.
    mesh.material = mesh.material.clone();
    if (mesh.material instanceof THREE.MeshStandardMaterial) mesh.material.emissiveIntensity = .6;
    view.goods.push(dynamic(view.group, mesh));
  }
}

function pack(mesh, x, y, z, rx, rz, scale) {
  if (!mesh) return;
  item.position.set(x, y, z);
  item.rotation.set(rx, 0, rz, "ZXY");
  item.scale.setScalar(scale);
  item.updateMatrix();
  item.matrix.premultiply(transform.matrix);
  mesh.setMatrixAt(mesh.count++, item.matrix);
}

function drawImpacts(view, time, reduced, flashes, eye) {
  const { goods } = view;
  for (const hit of view.hits) {
    if (hit.pending) {
      hit.pending = false;
      playSpillFeedback(hit, hit.count, hit.speed, flashes);
    }
    const age = time - hit.start;
    if (reduced || age < 0 || age >= .76) continue;
    for (let i = 0; i < hit.count; i++) {
      const mesh = goods[i % GOODS.length];
      if (!mesh) continue;
      const a = i * 2.4 + hit.start;
      const u = Math.min(1, age / (.57 + .06 * (i % 4)));
      const distance = .28 + u * (1.6 + (i % 3) * .55);
      const lift = (hit.y + .69) * (1 - u) + (7 + i % 4) * u * (1 - u);
      item.position.set(hit.x + distance * Math.cos(a), .17 + lift, hit.z + distance * Math.sin(a));
      // The chase camera can swing through a spill after a hit. Fade only
      // the cosmetic pieces. Keep the actual bag and its landing mark visible.
      const clear = eye ? THREE.MathUtils.smoothstep(item.position.distanceToSquared(eye), 1, 4) : 1;
      if (clear === 0 || u >= 1) continue;
      item.rotation.set(a + u * 7, u * 5, u * 4);
      item.scale.setScalar((i % 4 ? 1.08 : .48) * Math.min(1, (1 - u) * 4) * clear);
      item.updateMatrix();
      mesh.setMatrixAt(mesh.count++, item.matrix);
    }
  }
}

function scan(view, state, reduced, flashes) {
  for (const cart of state.slots) {
    if (cart.cue === "bank" && cart.until > view.lastBank) {
      view.lastBank = cart.until;
      view.bankTime = state.time;
    }
  }
  const pulse = flashes ? Math.max(0, 1 - (state.time - view.bankTime) / .4) : 0;
  view.floor.material.color.setRGB(1.1 + pulse * .55, 1.38 + pulse * .82, 1 + pulse * .4);
  view.sign.scale.set(.259, .091, 1).multiplyScalar(1 + pulse * .1);
  const { x, z } = state.checkout;
  view.floor.position.set(x, .055, z);
  view.sign.position.set(x, 4.4, z);
  view.sweep.position.set(x, .072, z + (reduced ? 0 : Math.sin(state.time * 3.2) * .95));
  view.sweep.scale.y = 1 + pulse * 4;
}

// Render the actual bag instances and scanner in the hidden warm-up draw.
// This local layout never enters the round store or starts the scoring clock.
export function prepareCheckoutVisuals(scene, trial) {
  if (!scene) return null;
  const previewState = createCheckoutRush(cartRaveCheckout(trial), trial);
  if (markers) {
    if (markers.layoutKey === markersLayoutKey(previewState) && markers.group.parent === scene) return null;
    clearCheckoutVisuals();
  }
  try {
    updateCheckoutVisuals(previewState, scene, 0, true);
  } catch (error) {
    clearCheckoutVisuals();
    throw error;
  }
  if (!markers) return null;
  const group = markers.group;
  const culled = [];
  group.traverse(child => {
    if (child.frustumCulled) culled.push(child);
    child.frustumCulled = false;
  });
  return () => {
    for (const child of culled) child.frustumCulled = true;
    group.visible = false;
  };
}

function playCheckoutSounds(state, slot, local) {
  if (!local) return;
  if (local.tollAt != null && local.tollAt !== markers.lastToll) {
    markers.lastToll = local.tollAt;
    playSfx("gateToll", undefined, { volume: .78 });
  }
  if (local.receipt && local.receipt !== markers.lastReceipt) {
    markers.lastReceipt = local.receipt;
    playSfx("bank" + local.receipt.values.length);
  }
  if (local.steal && local.steal !== markers.lastSteal) {
    markers.lastSteal = local.steal;
    playSfx("basketSteal");
  }
  if (local.until > markers.lastCue) {
    markers.lastCue = local.until;
    if (local.cue === "pickup") playSfx(local.load > 1 ? "basketHeavy" : "basketLight");
    if (local.load === BAG_LIMIT && (local.cue === "pickup" || local.cue === "steal")) {
      // Keep the pickup or steal attack clear before the buckle clicks.
      markers.latchAt = state.time + .185;
    }
  }
  if (local.load !== BAG_LIMIT) markers.latchAt = null;
  if (markers.latchAt != null && state.time >= markers.latchAt) {
    markers.latchAt = null;
    playSfx("fullBasket", undefined, { volume: .935 });
  }
  if (isCheckoutPursued(state, slot) && state.pursuitSince !== markers.lastPursuit) {
    markers.lastPursuit = state.pursuitSince;
    if (state.time >= markers.nextWarning) {
      markers.nextWarning = state.time + 3;
      playSfx("botPursuit", undefined, { volume: .71 });
    }
  }
}

export function updateCheckoutVisuals(state, scene, slot, reducedMotion, eye = null) {
  if (markers && ((!state && markers.group.visible) || markers.group.parent !== scene || (state && markers.layoutKey !== markersLayoutKey(state)))) clearCheckoutVisuals();
  if (!state || !scene) return;
  markers ??= makeMarkers(scene, state);
  markers.group.visible = true;
  const { stock, halos, goods } = markers;
  attachGoods(markers, state.bags.length);
  const local = state.slots[slot];
  playCheckoutSounds(state, slot, local);
  const flashes = !reducedMotion && settingsStore.getState().impactFlashesEnabled !== false;
  scan(markers, state, reducedMotion, flashes);
  const elapsed = local?.receipt ? state.time - local.receipt.time : Infinity;
  markers.beam.visible = flashes && !!local?.pos && elapsed < .32;
  if (markers.beam.visible) {
    markers.beam.position.set(local.pos.x, local.pos.y + .85, local.pos.z - 1 + elapsed * 6);
  }
  const total = local?.load ? state.bankValue(slot) : 0;
  if (!markers.signs.has(total)) markers.signs.set(total, checkoutSign("CHECKOUT +" + total));
  markers.sign.material.map = markers.signs.get(total);
  stock.count = halos.count = 0;
  if (markers.pineapple) markers.pineapple.visible = false;
  for (const mesh of goods) mesh.count = 0;
  const t = reducedMotion ? 0 : state.time;
  for (let i = 0; i < state.bags.length; i++) {
    const bag = state.bags[i];
    const tag = markers.tags[i];
    tag.visible = bag.owner < 0 && bag.former >= 0 && bag.former !== slot && !bag.special;
    if (tag.visible) {
      tag.material = markers.prices.get(bag.leaderDrop ? LEADER_STEAL_POINTS : state.stealPoints);
      tag.position.set(bag.x, 2.85, bag.z);
    }
    if (bag.owner >= 0 || (bag.former < 0 && bag.ready > state.time)) continue;
    const flight = Math.max(0, (bag.ready - state.time) / DROP_SECONDS);
    transform.position.set(bag.x, .065, bag.z);
    transform.rotation.set(0, 0, 0);
    transform.scale.setScalar(bag.special ? 1.55 : bag.leaderDrop ? 1.35 : 1);
    transform.updateMatrix();
    halos.setMatrixAt(halos.count, transform.matrix);
    halos.setColorAt(halos.count++, bag.special ? specialHalo : bag.former < 0 ? gold : bag.leaderDrop ? leaderDrop : loose);
    transform.scale.setScalar(1);
    transform.position.set(
      bag.x + (bag.fromX - bag.x) * flight,
      .97 + .075 * Math.sin(t * 3 + bag.x) + flight * (1 - flight) * (reducedMotion ? 0 : 6),
      bag.z + (bag.fromZ - bag.z) * flight,
    );
    transform.rotation.y = t * .78 + bag.z;
    transform.updateMatrix();
    if (bag.pineapple && markers.pineapple) {
      markers.pineapple.visible = true;
      markers.pineapple.position.copy(transform.position);
      markers.pineapple.rotation.y = t * .9;
      continue;
    }
    stock.setMatrixAt(stock.count++, transform.matrix);
    const side = i % 2 ? 1 : -1;
    pack(goods[0], side * .4, .8, -.12, -1.4, side * -.32, .57);
    pack(goods[1], side * -.12, .67, .19, .1, .1, 1.03);
    pack(goods[2 + i % 2], side * -.32, .74, -.16, -.06, side * .19, 1.24);
  }
  // Borrow an unused instance while the stolen bag flies into the basket.
  const steal = local?.steal;
  if (!reducedMotion && steal && local.pos && stock.count < state.bags.length) {
    const u = (state.time - steal.time) / .32;
    if (u >= 0 && u < 1) {
      transform.position.set(steal.x + (local.pos.x - steal.x) * u,
        1 + 4 * u * (1 - u), steal.z + (local.pos.z - steal.z) * u);
      transform.rotation.set(0, u * 3, 0);
      transform.scale.setScalar(.75 - .55 * u);
      transform.updateMatrix();
      stock.setMatrixAt(stock.count++, transform.matrix);
    }
  }
  drawImpacts(markers, state.time, reducedMotion, flashes, eye);
  stock.instanceMatrix.needsUpdate = halos.instanceMatrix.needsUpdate = true;
  if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
  for (const mesh of goods) if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
}
