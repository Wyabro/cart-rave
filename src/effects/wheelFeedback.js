import { hasSurfaceFx, sampleSurface } from "./surfaceFx.js";
import { tireHaze, wetRate, sprayWater } from "./contactFx.js";
import * as THREE from "three";
import { hasSfx, registerSfx, playSfx, stopSfx } from "../audioManager.js";
import ready from "./drift-ready.wav";
import { wheelSurfaceY } from "../contactShadows.js";

let wasFull = false;

// A full charge can persist across draws until the next physics step.
export function updateBoostReady(cart, now, chargeMs) {
  if (cart && !hasSfx("boostReady")) registerSfx("boostReady", ready);
  const full = Boolean(cart?.isChargingBoost && now - cart.boostChargeStartedAtMs >= chargeMs);
  if (full && !wasFull) {
    if (cart.chargeUpSfxId != null) {
      stopSfx("chargeUp", cart.chargeUpSfxId);
      cart.chargeUpSfxId = null;
    }
    playSfx("boostReady");
  }
  wasFull = full;
}

const hubs = [new THREE.Vector3(), new THREE.Vector3()];
const extraHub = new THREE.Vector3();
const inverse = new THREE.Quaternion();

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
