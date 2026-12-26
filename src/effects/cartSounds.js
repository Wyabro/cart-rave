import { playSfx } from "../audioManager.js";
import { headingYawFromQuat } from "../physics/cartHeading.js";

// The rendered local cart owns these one-shots. Never infer input from a ram,
// or treat a missing wheel contact on a jump as a trip over the edge.
let driver, lastTime, lastSpeed, overSince;
let braking, turning, nextSave, nextBrake, nextRattle, nextSpray;

export function resetCartSounds() {
  driver = null;
}

export function updateCartSounds(cart, velocity, yawRate, throttle, load, wheels, now, wetWheels = false) {
  if (!cart || !wheels.grounded || cart.hopAirborne || cart.hopAwaitingLand) {
    overSince = null;
    lastSpeed = 0;
    return;
  }
  const speed = Math.hypot(velocity.x, velocity.z);
  if (driver !== cart || now - lastTime > 250 || now < lastTime) {
    driver = cart;
    overSince = null;
    braking = turning = false;
    nextSave = nextBrake = nextRattle = nextSpray = 0;
    lastSpeed = 0;
  }
  lastTime = now;

  // At least one wheel stayed on the deck throughout. Wait for all four to
  // return before the catch. Ignore a one-frame skim or parking at the rim.
  if (wheels.overVoid) {
    if (speed >= 4) overSince ??= now;
    else overSince = null;
  } else if (overSince != null && wheels.grounded === 4) {
    const elapsed = now - overSince;
    overSince = null;
    if (elapsed >= 45 && elapsed < 900 && now >= nextSave) {
      playSfx("edgeSave", undefined, { volume: .866 });
      nextSave = now + 1350;
      nextRattle = Math.max(nextRattle, now + 800);
    }
  }

  const hit = cart.lastRammedAtMs != null && now - cart.lastRammedAtMs < 420;
  if (throttle >= -.1) braking = false;
  if (!braking && throttle < -.4 && lastSpeed >= 11 && speed < lastSpeed) {
    const yaw = headingYawFromQuat(cart.mesh.quaternion);
    const forward = -Math.sin(yaw) * velocity.x - Math.cos(yaw) * velocity.z;
    if (forward > 8) {
      braking = true;
      if (!hit && now >= nextBrake) {
        playSfx("quickStop", undefined, { volume: .879 });
        nextBrake = now + 1200;
        nextRattle = Math.max(nextRattle, now + 800);
      }
    }
  }
  lastSpeed = speed;

  // One onset per hard turn. Give the spray and the load time to settle independently.
  const lateral = Math.abs(yawRate) * speed;
  if (lateral < 7 || speed < 5) turning = false;
  if (!turning && lateral > 16 && speed > 7) {
    turning = true;
    if (hit || braking || wheels.overVoid) return;
    if (wetWheels && now >= nextSpray) {
      playSfx("wetWheels", undefined, { volume: .76 });
      nextSpray = now + 1600;
    }
    if (load >= 2 && now >= nextRattle) {
      playSfx("groceries", undefined, { volume: load >= 3 ? .762 : .46 });
      nextRattle = now + 2450;
    }
  }
}
