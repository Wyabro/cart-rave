// Impulses shared by the campaign bosses. Run inside the fixed step only.
export const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
export const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

// Delta-velocity impulse. Keep vertical motion (hops or a previous impact)
// and use actual mass, since the same player can bring any basket.
export function launch(body, dx, dz, strength, lift) {
  const mass = body.mass();
  const k = strength * mass / (Math.hypot(dx,dz) || 1);
  body.applyImpulse({x: dx*k, y: lift*mass, z: dz*k}, true);
}

// Bleed speed over several steps. Removing it in one looks like a snag.
export function slow(body, rate, dt) {
  const v = body.linvel();
  const amount = 1 - Math.exp(-rate*dt);
  const k = -amount * body.mass();
  body.applyImpulse({ x:v.x*k, y:0, z:v.z*k }, true);
}

// The ram itself belongs to the simulation. In Classic a full hit crosses half
// the store. A fall here ends the attempt, so cap the speed it can add.
export function capRam(cart, speed) {
  const ram = cart?.pendingRam;
  if (!ram) return;
  const k = Math.min(1, speed * cart.body.mass() / (Math.hypot(ram.impulse.x,ram.impulse.z) || 1));
  ram.impulse.x *= k;
  ram.impulse.z *= k;
  if (ram.moment) ram.moment *= k;
}
