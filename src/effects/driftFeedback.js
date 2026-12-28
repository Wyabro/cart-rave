import { hasSurfaceFx, sampleSurface } from "./surfaceFx.js";
import { tireHaze, wetRate, sprayWater } from "./contactFx.js";
import * as THREE from "three";
import { hasSfx, registerSfx, playSfx, fadeOutSfx, stopSfx } from "../audioManager.js";
import squeal from "./drift-caster.wav";
import ready from "./drift-ready.wav";
import { wheelSurfaceY } from "../contactShadows.js";
import { settingsStore } from "../stores/settingsStore.js";

// One reusable draw for the two rear wheel fans. Only mounted during a slide.
function makeSparks() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(28 * 9), 3));
  const sparks = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: true,
    depthWrite: false, toneMapped: false,
  }));
  sparks.name = "drift-sparks";
  sparks.frustumCulled = false;
  return sparks;
}

let sparks, squealId, lastHop, wasFull = false;
// Compile the main and mirror variants during the hidden play-entry draw.
export function prepareDriftSparks(scene) {
  sparks ??= makeSparks();
  sparks.position.set(0, -500, 0);
  scene.add(sparks);
  return () => sparks?.removeFromParent();
}

export function disposeDriftSparks() {
  if (!sparks) return;
  sparks.removeFromParent();
  sparks.geometry.dispose();
  sparks.material.dispose();
  sparks = undefined;
}

const hubs = [new THREE.Vector3(), new THREE.Vector3()];
const extraHub = new THREE.Vector3();
const inverse = new THREE.Quaternion();
// Only the local driver takes this pose. Reuse its scratch between draws.
const original = new THREE.Quaternion();
const yaw = [];

export function wheelFeedback(cart, velocity, now, footprint = null) {
  if (footprint) footprint.grounded = footprint.overVoid = 0;
  if (!cart?.mesh?.visible || cart.isSuddenDeathSpectator || cart.isShattering
    || cart.respawnAtMs) return 0;
  const speed = Math.hypot(velocity.x, velocity.z);
  const rate = wetRate(speed);
  if (!rate && !hasSurfaceFx() && (speed <= .7 || (!footprint && !hasSfx("cartRoll")))) return 0;
  const count = cart.hopAwaitingLand || cart.hopAirborne ? 0 : rearContacts(cart.mesh, footprint);
  if (rate > 0) sprayWater(cart.mesh, hubs, count, rate, velocity);
  if (hasSurfaceFx()) sampleSurface(cart, velocity, hubs, count, now);
  return count ? speed : 0;
}

export function shoveHaze(cart, slot, now) {
  if (!(cart?._shoveSmokeUntilMs > now) || !cart.mesh?.visible || cart.isShattering
    || cart.respawnAtMs || cart.isSuddenDeathSpectator || cart.hopAirborne || cart.hopAwaitingLand) return;
  const count = rearContacts(cart.mesh);
  tireHaze(cart.mesh, hubs, count, null, (cart._shoveSmokeUntilMs - now) / 320, slot);
}

function rearContacts(mesh, footprint = null) {
  const visual = mesh.userData.cartVisual;
  inverse.copy(mesh.quaternion).invert();
  let count = 0;
  // Resolve the back pair in driving coordinates, independent of the model axes.
  for (let i = 0; i < 4 && (count < 2 || footprint); i++) {
    const caster = visual?.casters?.[i];
    const wheel = caster?.rollPivot ?? visual?.wheelPitchObjects?.[i];
    if (!wheel) continue;
    const hub = wheel.getWorldPosition(hubs[count] ?? extraHub);
    const floor = wheelSurfaceY(hub.x, hub.z);
    if (floor == null) {
      if (footprint) footprint.overVoid++;
      continue;
    }
    if (Math.abs(hub.y - (caster?.wheelRadius ?? 0.27) - floor) > 0.15) continue;
    if (footprint) footprint.grounded++;
    if (count === 2) continue;
    hub.y = floor + 0.035;
    hub.sub(mesh.position).applyQuaternion(inverse);
    if (hub.z > 0) count++;
  }
  return count;
}

function drawSparks(mesh, now, slip, strength, color, count, slot) {
  tireHaze(mesh, hubs, count, slip, strength, slot);
  if (settingsStore.getState().impactFlashesEnabled === false) return;
  const reach = .35 + .65 * Math.abs(slip);
  sparks ??= makeSparks();
  sparks.material.color.setHex(color).multiplyScalar(4);
  sparks.material.opacity = strength * reach;
  const attr = sparks.geometry.attributes.position;
  sparks.geometry.setDrawRange(0, count * 14 * 3);
  for (let i = 0; i < count * 14; i++) {
    const hub = hubs[i % count];
    const side = Math.sign(hub.x);
    // Stagger lifetimes so the two fans never pulse as a single sheet.
    const t = (now * (.004 + ((i * 5) % 9 - 4) * .00009) + i * .618) % 1;
    const dx = side * (.35 + (i % 7) * .14) * reach - slip;
    const dz = (1.1 + (i % 5) * .36) * reach;
    const x = hub.x + t * dx, z = hub.z + t * dz;
    const y = hub.y + t * (1 - t) * (.45 + (i % 4) * .25) * reach;
    const w = 0.042 * (1 - t);
    attr.setXYZ(i * 3, x - w, y, z);
    attr.setXYZ(i * 3 + 1, x + w, y, z);
    attr.setXYZ(i * 3 + 2, x + dx * 0.19, Math.max(hub.y, y - 0.1), z + dz * 0.19);
  }
  attr.needsUpdate = true;
  // The imported cart has a model-specific scale. Keep trail distances in metres.
  sparks.position.copy(mesh.position);
  sparks.quaternion.copy(mesh.quaternion);
  mesh.parent?.add(sparks);
}

// Apply visual offsets for this render only. Never change physics or camera history.
export function beginDriftFeedback(cart, camera, color, now, chargeMs, reduced) {
  if (cart && !hasSfx("driftCaster")) {
    registerSfx("driftCaster", squeal);
    registerSfx("driftReady", ready);
  }
  const full = Boolean(cart?.isChargingBoost && now - cart.boostChargeStartedAtMs >= chargeMs);
  if (full && !wasFull) {
    if (cart.chargeUpSfxId != null) {
      stopSfx("chargeUp", cart.chargeUpSfxId);
      cart.chargeUpSfxId = null;
    }
    playSfx("driftReady");
  }
  wasFull = full;
  const mix = cart?.driftMix ?? 0;
  // A quick steer can end before the wheels touch down. Save the slip for
  // one short landing spray, without extending the physical slide.
  if (cart?.hopAwaitingLand && mix && Math.abs(cart.driftSide) > 1.8) {
    cart.driftLandingHop = cart.lastHopAtMs;
    cart.driftLandingSlip = cart.driftSide;
  }
  const landing = cart?.driftLandingHop != null && cart.lastHopAtMs === cart.driftLandingHop
    && now - cart.lastHopAtMs < 950 && !cart.hopAwaitingLand;
  if ((!mix && !landing) || !cart?.mesh?.visible) {
    if (squealId != null) fadeOutSfx("driftCaster", squealId, 65);
    squealId = lastHop = null;
    return;
  }
  const contacts = cart.hopAwaitingLand || cart.hopAirborne ? 0 : rearContacts(cart.mesh);
  if (contacts && landing && cart.driftSprayHop !== cart.lastHopAtMs) {
    cart.driftSprayHop = cart.lastHopAtMs;
    cart.driftSprayAt = now;
  }
  const spray = landing && cart.driftSprayHop === cart.lastHopAtMs
    ? Math.max(0, 1 - (now - cart.driftSprayAt) / 220) : 0;
  const slip = THREE.MathUtils.clamp((spray > mix ? cart.driftLandingSlip : cart.driftSide) / 12, -1, 1);
  if (contacts && lastHop !== cart.driftHopSeen && Math.abs(slip) > 0.15) {
    lastHop = cart.driftHopSeen;
    squealId = playSfx("driftCaster", undefined, { rate: 0.93 + 0.14 * Math.abs(slip) });
  }
  if (reduced || (!mix && !spray)) return;
  const mesh = cart.mesh;
  const visual = mesh.userData.cartVisual;
  const cargo = mesh.userData.themedBasketState?.wrapper ?? cart.cargoBay;
  const lean = mix * slip;
  const roll = 0.007 * lean;
  const wobble = 0.12 * mix * Math.abs(slip) * Math.sin(now * 0.052);
  const wheels = visual?.casters ?? visual?.casterYawGroups;
  const wheelCount = wheels?.length ?? 0;
  original.copy(camera.quaternion);
  const cargoX = cargo?.position.x;
  if (contacts) drawSparks(mesh, spray > mix ? now - cart.driftSprayAt : now,
    slip, Math.max(spray, mix), color, contacts, cart.slotIndex);
  if (!settingsStore.getState().steadyCamera) camera.rotateZ(roll);
  if (cargo) cargo.position.x -= 0.08 * lean;
  for (let i = 0; i < wheelCount; i++) {
    const wheel = visual.casters ? wheels[i]?.swivelPivot : wheels[i];
    if (!wheel) continue;
    yaw[i] = wheel.rotation.y;
    wheel.rotation.y += i % 2 ? wobble : -wobble;
  }
  return () => {
    sparks?.removeFromParent();
    camera.quaternion.copy(original);
    if (cargo) cargo.position.x = cargoX;
    for (let i = 0; i < wheelCount; i++) {
      const wheel = visual.casters ? wheels[i]?.swivelPivot : wheels[i];
      if (wheel) wheel.rotation.y = yaw[i];
    }
  };
}
