// Use the rendered path on this client. Only loose grocery bodies receive
// velocity changes. Their collision mask excludes carts.
const paths = [];
const previous = new WeakMap();
const velocity = { x: 0, y: 0, z: 0 };
let count = 0;

export function prepareSpillPasses(carts, now, visualOffset) {
  count = 0;
  if (!carts) return 0;
  for (const cart of carts) {
    if (!cart?.mesh?.visible || cart.isShattering || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) {
      if (cart) previous.delete(cart);
      continue;
    }
    const { x, y, z } = cart.mesh.position;
    let last = previous.get(cart);
    if (!last) {
      last = { x, z, now };
      previous.set(cart, last);
    }
    const dt = (now - last.now) / 1000;
    const dx = x - last.x, dz = z - last.z;
    const dist = Math.hypot(dx, dz);
    // Ignore parked carts, teleports and gaps after suspension.
    if (dt > 0 && dt <= .1 && dist >= 3 * dt && dist <= Math.min(5, 70 * dt)) {
      const path = paths[count++] ??= {};
      path.x = last.x;
      path.y = y - visualOffset;
      path.z = last.z;
      path.ux = dx / dist;
      path.uz = dz / dist;
      path.length = dist;
      path.speed = Math.min(24, dist / dt);
    }
    last.x = x;
    last.z = z;
    last.now = now;
  }
  return count;
}

// Read cached display positions so untouched sleeping bodies need no WASM calls.
export function scatterLooseItem(slot, x, y, z, now) {
  if (now - slot.spawnTimeMs < 500 || now < slot.kickUntil || !slot.body) return;
  for (let i = 0; i < count; i++) {
    const path = paths[i];
    const dx = x - path.x, dz = z - path.z;
    if (Math.abs(y - path.y) > .55) continue;
    const along = dx * path.ux + dz * path.uz;
    if (along < -.35 || along > path.length + 1.05) continue;
    const side = dz * path.ux - dx * path.uz;
    if (Math.abs(side) > .86) continue;
    const across = (side < 0 ? -1 : 1) * (2 + path.speed * .14);
    const forward = 1 + path.speed * .18;
    velocity.x = path.ux * forward - path.uz * across;
    velocity.y = 1.6 + path.speed * .09;
    velocity.z = path.uz * forward + path.ux * across;
    slot.body.setLinvel(velocity, true);
    slot.kickUntil = now + 420;
    return;
  }
}
