// A cart that slips off a deck while its driver steers back toward it gets pressed against
// the deck's vertical side. Full throttle outweighs gravity there, so the cart hangs
// instead of falling, and creeps enough to keep resetting the stuck timer (DECK-SIDE-1).

const SHED_SPEED = 3; // m/s away from the deck
const SHED_ACCEL = 240; // m/s², above CONFIG.driving.accel
const SHED_REACH = 2; // m beyond the edge
const impulse = { x: 0, y: 0, z: 0 };

/**
 * Push a cart hanging beside a square deck clear of it. It cannot climb back up from there.
 * Host and predicting guests both call this from the fixed step.
 *
 * @param {any} body
 * @param {{ x: number, y: number, z: number }} position
 * @param {number} edge Deck half-size, with its surface at y = 0.
 * @param {number} dt
 * @returns {void}
 */
export function shedFromDeckSide(body, position, edge, dt) {
  if (position.y >= 0) return;
  const axis = Math.abs(position.x) > Math.abs(position.z) ? "x" : "z";
  const beyond = Math.abs(position[axis]) - edge;
  if (beyond < -1 || beyond > SHED_REACH) return;
  const outward = Math.sign(position[axis]);
  const along = body.linvel()[axis] * outward;
  // Leave a fast rebound alone.
  if (along < -SHED_SPEED || along >= SHED_SPEED) return;
  impulse.x = 0;
  impulse.z = 0;
  impulse[axis] = Math.min(SHED_SPEED - along, SHED_ACCEL * dt) * outward * body.mass();
  body.applyImpulse(impulse, true);
}
