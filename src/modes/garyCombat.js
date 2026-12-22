// Aim at creation and during tracking without advancing the throw clock.
export function aimGaryThrow(t, p, g, level, v = null) {
  const d = Math.hypot(g.x-p.x, g.z-p.z);
  // Track until the last third of the wind-up, then commit to a line.
  if (d > .01 && (t.left > level.tell / 3 || (!t.vx && !t.vz))) {
    const lead = !v ? 0 : level.lead * Math.min(.9, d / level.speed);
    const dx = p.x + (v?.x ?? 0)*lead - g.x, dz = p.z + (v?.z ?? 0)*lead - g.z;
    const n = Math.hypot(dx,dz) || 1;
    t.vx = dx/n;
    t.vz = dz/n;
    t.reach = Math.max(5, d+1);
  }
  t.x = g.x;
  t.z = g.z;
}

export function creditGaryHit(state, source, solid, seconds) {
  if (!state.vulnerable || (source === "ram" && !solid)) return false;
  state.lastHit = source;
  state.creditUntil = state.time + seconds;
  return true;
}

// Cancel the active boost before stun changes the move back to chase.
export function endGaryRush(state, cart, halt) {
  if (state.move !== "rush" || !cart?.body) return;
  cart.ramBoostActiveUntilMs = 0;
  halt(cart.body, .55);
}
