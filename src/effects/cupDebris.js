import { wheelSurfaceY } from "../contactShadows.js";
import { Group, Vector3 } from "three";
import { CONFIG } from "../config.js";
import { looseCargo, looseMustache } from "../carts/cupCast.js";
import { looseBanana } from "../levels/displayBananas.js";
import { complaintForm } from "./complaintForm.js";

// Each basket has one reusable flying copy per item. Both share the rig's painted
// geometry. Never detach a mesh from the cart or add a body to the host world.
const loads = new WeakMap();
const flying = new Set();
const GRAVITY = 18;
const FILL_SECONDS = .22;

function park(item) {
  item.pivot.removeFromParent();
  flying.delete(item);
}

export function clearCupSpills(cartId = null) {
  for (const item of flying) {
    if (cartId === null || item.cartId === cartId) park(item);
  }
}

export function stepCupSpills(dt) {
  for (const item of flying) {
    const { pivot, velocity, spin } = item;
    item.age += dt;
    if (item.age >= item.duration) {
      park(item);
      continue;
    }
    pivot.position.addScaledVector(velocity, dt);
    pivot.position.y -= .5 * GRAVITY * dt * dt;
    velocity.y -= GRAVITY * dt;
    pivot.rotation.x += spin.x * dt;
    pivot.rotation.y += spin.y * dt;
    pivot.rotation.z += spin.z * dt;
    pivot.scale.setScalar(Math.min(1, (item.duration - item.age) * 6));
  }
}

function prepareItem({ mesh, tier }, cartId) {
  const pivot = new Group();
  pivot.name = mesh.name;
  pivot.userData.isCupSpill = true;
  const copy = mesh.clone();
  pivot.add(copy);
  mesh.geometry.computeBoundingBox();
  const center = mesh.geometry.boundingBox.getCenter(new Vector3());
  return { mesh, tier, cartId, pivot, copy, center, restY: mesh.position.y,
    velocity: new Vector3(), spin: new Vector3(), age: 0, duration: 0, rise: 0 };
}

export function cupCargoFor(cart) {
  return loads.get(cart);
}

export function createCupCargo(cart, pieces, reducedMotion) {
  const bases = pieces.filter(piece => !piece.tier);
  const items = pieces.filter(piece => piece.tier).map(piece => prepareItem(piece, String(cart.slotIndex)));
  const origin = new Vector3();
  let level = -1;

  function setFill(next) {
    if (next === level) return;
    for (const { mesh } of bases) mesh.visible = next > 0;
    for (const item of items) {
      const { mesh, tier } = item;
      const show = tier <= next;
      if (show && !mesh.visible && !reducedMotion) item.rise = FILL_SECONDS;
      if (show && item.pivot.parent) park(item);
      mesh.visible = show;
    }
    level = next;
  }

  function update(next, dt, running) {
    // Rush restocks bags in the physics step. The fall entry marker is
    // recorded by gameFlow on the following frame. A delivery stays quiet.
    if (!next && level > 0 && running) {
      const pos = cart.fallEntryPos ?? cart.body?.translation?.();
      if (pos && pos.y < CONFIG.fall.entryYThreshold) {
        spill(cart.mesh.parent, { x: pos.x, y: .5, z: pos.z });
      }
    }
    setFill(next);
    for (const item of items) {
      if (item.rise <= 0) continue;
      item.rise = Math.max(0, item.rise - dt);
      const t = item.rise / FILL_SECONDS;
      item.mesh.position.y = item.restY - .32*t*t + .12*Math.sin(t*Math.PI);
    }
  }

  // The event supplies the pre-loss tier and the retained tier. The next
  // render may already include a pickup or delivery in the same physics tick.
  function spill(scene, pos, vel = null, { before = level, keep = 0, gentle = false } = {}) {
    const lost = [];
    if (before <= keep) return lost;
    // Catch up if a pickup happened since the last rendered frame.
    setFill(before);
    cart.mesh.getWorldPosition(origin);
    const lift = pos && origin.y < 0 && pos.y > origin.y;
    const carry = Math.min(.4, 3 / Math.max(1, Math.hypot(vel?.x ?? 0, vel?.z ?? 0)));
    for (const item of items) {
      const { mesh, pivot, copy, center, tier } = item;
      if (!mesh.visible || tier <= keep) continue;
      lost.push(mesh.name);
      if (!scene || reducedMotion) continue;
      // Rotate around the item's center, including the binder's live tilt.
      mesh.updateWorldMatrix(true, false);
      mesh.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      pivot.position.copy(center).applyMatrix4(mesh.matrixWorld);
      copy.position.sub(pivot.position);
      if (lift) pivot.position.sub(origin).add(pos);
      pivot.rotation.set(0, 0, 0);
      pivot.scale.setScalar(1);
      const i = lost.length;
      const angle = i * 2.4 + cart.mesh.rotation.y;
      const speed = gentle ? 1.6 : 2.7 + (i % 3) * .55;
      item.velocity.set(Math.cos(angle)*speed + (vel?.x ?? 0)*carry,
        gentle ? 2 : 4.8 + (i % 3)*.7, Math.sin(angle)*speed + (vel?.z ?? 0)*carry);
      item.spin.set(4 + i%4, i%2 ? 6 : -5, 2 + i%3).multiplyScalar(gentle ? .15 : 1);
      item.age = 0;
      item.duration = gentle ? .46 : .76;
      scene.add(pivot);
      flying.add(item);
    }
    setFill(keep);
    return lost;
  }

  function dispose() {
    for (const item of items) park(item);
    loads.delete(cart);
  }
  const cargo = { reducedMotion, update, spill, dispose };
  loads.set(cart, cargo);
  return cargo;
}

// One set per rival for the life of the match. Respawns reuse the geometry,
// materials and textures. No prop construction or random draws on a KO.
const supplies = new WeakMap();

// Before the countdown only the Solo slot identifies the rival. Leave the
// simulation marker for markCupRivals to set when the round starts.
export function prepareComplaintWarmup(scene, carts, slots) {
  const cart = carts?.find(c => {
    const slot = c && slots?.[c.slotIndex];
    return slot?.kind === "npc" && slot.name === "Karen";
  });
  if (!cart) return null;
  prepareCupProps(cart, "Karen");
  // Use the same material, texture and geometry as the first knockout.
  // Only the offscreen copy bypasses culling during the hidden draw.
  const sheet = supplies.get(cart)[0].clone();
  sheet.position.set(0, -500, 0);
  sheet.frustumCulled = false;
  scene.add(sheet);
  return () => sheet.removeFromParent();
}

export function prepareCupProps(cart, name = cart?.cupRival) {
  if (!cart || !name || supplies.has(cart)) return;
  let models;
  if (name === "Karen") models = [complaintForm()];
  else if (name === "Greg") models = [looseMustache()];
  // Live actors own the cans, cartons and fruit. Kevin's imitation uses the
  // selected basket. Only standalone prop displays need fallback supplies.
  else if (cart.mesh) return;
  else if (name === "Gary") models = [looseBanana()];
  else if (name === "Kevin" || name === "Wayne") models = [looseCargo(name,false), looseCargo(name,true)];
  else return;
  for (const model of models) model.material.userData.isSharedMaterial = true;
  supplies.set(cart, models);
}

export function disposeCupProps(cart) {
  for (const model of supplies.get(cart) ?? []) {
    model.geometry.dispose();
    model.material.map?.dispose();
    model.material.dispose();
  }
  supplies.delete(cart);
}

export function scatterCupProps(scene, parts, cart, point, gentle) {
  // Direct boss KOs skip the regular spill. A prior strip leaves nothing to
  // throw here. The complaint and spare moustaches are separate KO gags.
  const cargo = cupCargoFor(cart);
  const models = supplies.get(cart);
  if (!models && !cargo) return;
  const name = cart.cupRival;
  // Fall entry is recorded below the rim. Keep the props visible at deck height.
  const deck = wheelSurfaceY(point.x, point.z) ?? 0;
  const baseY = Math.max(deck + .74, (point.y ?? deck) + .2);
  cargo?.spill(scene, { x: point.x, y: baseY, z: point.z }, null, { gentle });
  if (!models) return;
  const paper = name === "Karen";
  const count = name === "Greg" ? (gentle ? 1 : 3) : gentle ? 2 : paper ? 8 : 6;
  for (let i=0;i<count;i++) {
    const mesh = models[i%models.length].clone();
    mesh.name = paper && !i ? "ComplaintFiled" : name+"Debris";
    const angle = i*2.4;
    const x = Math.cos(angle), z = Math.sin(angle);
    mesh.position.set(point.x+.32*x,baseY+.13*(i%3),point.z+.32*z);
    mesh.rotation.set(-.32+i%3*.21,angle,i%2 ? -.28 : .22);
    const size = paper ? 1.09 : name === "Kevin" ? 1.42 : name === "Greg" ? 1.5 : name === "Gary" ? 1.35 : 1.06;
    mesh.scale.setScalar(size*(i===0 ? 1.21 : 1));
    scene.add(mesh);
    const speed = gentle ? 1.4 : 3.3+i%3;
    const spin = paper ? new Vector3(.65,1.6+i%3,.8-i%2*1.6)
      : new Vector3(2+i%3,3,4-i%4);
    parts.push({mesh, sharedGeometry:true,
      vel:new Vector3(x*speed,gentle ? 2 : 6.1+i%3,z*speed),
      angVel:spin.multiplyScalar(gentle ? .15 : 1)});
  }
}
