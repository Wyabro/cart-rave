import { Vector3, Vector4 } from "three";
import { bankHeight } from "./nightShiftBanks.js";

// The flat mirror uses (world X, -world Z). Six paired wheel contacts and a
// longer-lived touchdown per side. Store radius and amplitude in metres and
// relative slope so a paused or empty mirror needs no running shader clock.
const TRACKS = 12;
export function nightPuddles(roofMap, fan) {
  const waves = Array.from({ length: TRACKS + 2 }, () => new Vector4(0, 0, 0, 0));
  const bounds = new Vector4();
  const born = new Float64Array(waves.length);
  const strength = new Float32Array(waves.length);
  const wheel = new Vector3();
  let cursor = 0, next = 0, airborne;

  function reset() {
    bounds.set(1, 1, -1, -1);
    strength.fill(0);
    for (const wave of waves) wave.w = 0;
    airborne = null;
    cursor = next = 0;
  }
  reset();

  function sample(cart, count, hubs, now, velocity) {
    if (cart.hopAirborne) airborne = cart;
    if (!count || cart.hopAirborne || cart.hopAwaitingLand) return;
    const landed = airborne === cart;
    airborne = null;
    const speed = Math.hypot(velocity.x, velocity.z);
    if (!landed && (now < next || speed < .8)) return;
    const { data, width, height } = roofMap.image;
    for (let i = 0; i < count; i++) {
      wheel.copy(hubs[i]).applyQuaternion(cart.mesh.quaternion).add(cart.mesh.position);
      // rearContacts offsets floor contacts by 3.5 cm. A shallow bank toe
      // can fall within the height tolerance, even outside the mirror.
      if (Math.abs(wheel.y - .035) > .01 || Math.max(Math.abs(wheel.x), Math.abs(wheel.z)) >= 35.9) continue;
      if (bankHeight(wheel.x, wheel.z) > 0 ||
          (wheel.x - fan.x) ** 2 + (wheel.z - fan.z) ** 2 <= fan.halfWidth ** 2) continue;
      const u = Math.floor((wheel.x / 72 + .5) * width);
      const v = Math.floor((.5 - wheel.z / 72) * height);
      const damp = data[(v * width + u) * 4] / 255;
      if (damp < .025) continue;
      const index = landed ? TRACKS + i : cursor;
      if (!landed) cursor = (cursor + 1) % TRACKS;
      waves[index].set(wheel.x, -wheel.z, 0, 0);
      born[index] = now;
      strength[index] = Math.min(1, .42 + damp * 3) * (landed ? 1.5 : Math.min(1, speed / 8));
    }
    next = now + 55;
  }

  function draw(now) {
    // Exclude the rest of the roof from the per-fragment wave loop.
    bounds.set(40, 40, -40, -40);
    for (let i = 0; i < waves.length; i++) {
      if (!strength[i]) continue;
      const w = waves[i], impact = i >= TRACKS;
      const age = (now - born[i]) / (impact ? 790 : 350);
      if (age < 0 || age >= 1) {
        strength[i] = w.w = 0;
        continue;
      }
      w.z = .09 + age * (impact ? 2.25 : .82);
      w.w = strength[i] * (1 - age * age);
      const r = w.z + .24;
      bounds.x = Math.min(bounds.x, w.x - r);
      bounds.y = Math.min(bounds.y, w.y - r);
      bounds.z = Math.max(bounds.z, w.x + r);
      bounds.w = Math.max(bounds.w, w.y + r);
    }
  }
  return { waves, bounds, sample, reset, draw };
}
