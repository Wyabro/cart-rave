// MODE-02. One reusable token per grocery bag. Only its owner can bank or
// spill it. Restocking moves the same token back to its original floor spot.
export const BAG_LIMIT = 3;
const PICKUP_RADIUS = 2;
const RESTOCK_SECONDS = 4;
export const DROP_SECONDS = 0.28;

function distance2(a, b) {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

/** @param {ReturnType<typeof import("../levels/checkoutLayout.js").cartRaveCheckout>} layout */
export function createCheckoutRush({ checkout, homes, drop }) {
  const bags = homes.map(home => ({
    home, ...home, owner: -1, former: -1, ready: 0, fromX: 0, fromZ: 0,
  }));
  const slots = Array.from({ length: 4 }, () => ({
    load: 0, pos: null, message: "", until: 0, cue: "",
  }));
  const state = { checkout, bags, slots, time: 0, step, spill, target, nearestBag };
  // Reuse the award batch. The store consumes it synchronously.
  /** @type {Array<[number, number]>} */
  const awards = [];

  function notify(slot, message, cue = "") {
    slot.message = message;
    slot.cue = cue;
    slot.until = state.time + 1.35;
  }

  function restock(bag) {
    bag.owner = bag.former = -1;
    bag.x = bag.home.x;
    bag.z = bag.home.z;
    bag.ready = state.time + RESTOCK_SECONDS;
  }

  // Called only for a host-credited ram, before this step's pickup and bank.
  function spill(index, pos) {
    const slot = slots[index];
    if (!slot?.load || !pos) return;
    const count = Math.ceil(slot.load / 2);
    let released = 0;
    for (const bag of bags) {
      if (bag.owner !== index) continue;
      const landing = drop(pos.x, pos.z, released, count);
      bag.fromX = pos.x;
      bag.fromZ = pos.z;
      bag.x = landing.x;
      bag.z = landing.z;
      bag.owner = -1;
      bag.former = index;
      bag.ready = state.time + DROP_SECONDS;
      if (++released === count) break;
    }
    slot.load -= released;
    notify(slot, `SPILLED ${released}`, "spill");
  }

  function available(bag, index) {
    return bag.owner < 0 && state.time >= bag.ready
      && (bag.former !== index || state.time >= bag.ready + 0.85);
  }

  function nearestBag(index, pos = slots[index]?.pos) {
    if (!pos) return null;
    let nearest = null;
    for (const bag of bags) {
      if (!available(bag, index)) continue;
      if (!nearest || distance2(pos, bag) < distance2(pos, nearest)) nearest = bag;
    }
    return nearest;
  }

  // Keep the existing bot steering and pit avoidance. Only choose the goal.
  function target(index) {
    const slot = slots[index];
    if (!slot?.pos) return null;
    const bag = nearestBag(index);
    if (slot.load) {
      // Pick up another nearby bag if it lies on the way to the register.
      if (slot.load < BAG_LIMIT && bag && distance2(slot.pos, bag) < 9 ** 2
        && distance2(bag, checkout) < distance2(slot.pos, checkout)) return bag;
      return checkout;
    }
    let intercept = null;
    let range = 11 ** 2;
    for (const other of slots) {
      if (!other.load || !other.pos) continue;
      const d = distance2(slot.pos, other.pos);
      if (d < range && (!bag || d < distance2(slot.pos, bag) * other.load)) {
        range = d;
        intercept = other.pos;
      }
    }
    return intercept ?? bag ?? checkout;
  }

  function step(carts, dt) {
    state.time += dt;
    awards.length = 0;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const cart = carts?.[i];
      const pos = cart?.body?.translation();
      const lost = !pos || cart.respawnAtMs != null || cart.isSuddenDeathSpectator
        || cart.isShattering || pos.y < -2;
      slot.pos = !lost && pos.y >= 0 && pos.y <= 2.6 ? pos : null;
      if (lost && slot.load) {
        for (const bag of bags) if (bag.owner === i) restock(bag);
        notify(slot, `LOST ${slot.load}`);
        slot.load = 0;
      }
    }
    for (const bag of bags) {
      if (bag.owner >= 0) continue;
      // An abandoned spill must not starve the rest of the arena.
      if (bag.former >= 0 && state.time >= bag.ready + 12) {
        restock(bag);
        continue;
      }
      let winner = -1;
      let best = Infinity;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (!slot.pos || slot.load >= BAG_LIMIT || !available(bag, i)) continue;
        const d = distance2(slot.pos, bag);
        if (d <= PICKUP_RADIUS ** 2 && d < best) {
          best = d;
          winner = i;
        }
      }
      if (winner < 0) continue;
      const slot = slots[winner];
      slot.load++;
      bag.owner = winner;
      notify(slot, bag.former >= 0 && bag.former !== winner ? "BAG STOLEN" : "BAG COLLECTED", "pickup");
      bag.former = -1;
    }
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot.load || !slot.pos || distance2(slot.pos, checkout) > checkout.radius ** 2) continue;
      awards.push([i, slot.load]);
      notify(slot, `BANKED +${slot.load}`, "bank");
      for (const bag of bags) if (bag.owner === i) restock(bag);
      slot.load = 0;
    }
    return awards;
  }
  return state;
}
