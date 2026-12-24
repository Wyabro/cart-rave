// hostCollisionBatch.js — host-side collision FX queue (flushed with host_transform)

/** @type {Map<string, any>} */
const pendingByPair = new Map();

/**
 * @param {number} slotA
 * @param {number} slotB
 * @returns {string}
 */
function collisionPairKey(slotA, slotB) {
  const a = Math.min(slotA, slotB);
  const b = Math.max(slotA, slotB);
  return `${a}|${b}`;
}

/**
 * * Queues one collision FX event for the next host send tick.
 * * Keeps the highest-intensity event per slot pair until flush.
 *
 * @param {{
 *   slotA: number,
 *   slotB: number,
 *   intensity: number,
 *   midpoint?: { x: number, y: number, z: number } | null,
 *   rammerSlot?: number,
 *   isBoosting?: boolean,
 *   clash?: boolean,
 *   presentationOnly?: boolean,
 * }} event
 * @returns {void}
 */
export function queueHostCollisionEvent(event) {
  if (!event || typeof event !== "object") return;
  const { slotA, slotB } = event;
  if (!Number.isFinite(slotA) || !Number.isFinite(slotB)) return;

  const key = collisionPairKey(slotA, slotB);
  const intensity = Number.isFinite(event.intensity) ? event.intensity : 0;
  const existing = pendingByPair.get(key);
  if (existing && intensity <= (existing.intensity ?? 0)) return;

  const mp = event.midpoint;
  pendingByPair.set(key, {
    slotA,
    slotB,
    intensity,
    rammerSlot: Number.isFinite(event.rammerSlot) ? event.rammerSlot : undefined,
    isBoosting: Boolean(event.isBoosting),
    ...(event.clash ? { clash: true } : {}),
    ...(event.presentationOnly ? { presentationOnly: true } : {}),
    midpoint: mp && Number.isFinite(mp.x) && Number.isFinite(mp.y) && Number.isFinite(mp.z)
      ? { x: mp.x, y: mp.y, z: mp.z }
      : null,
  });
}

/**
 * @returns {any[]}
 */
export function drainHostCollisionBatch() {
  if (pendingByPair.size === 0) return [];
  const batch = Array.from(pendingByPair.values());
  pendingByPair.clear();
  return batch;
}

/** @returns {void} */
export function clearHostCollisionBatch() {
  pendingByPair.clear();
}
