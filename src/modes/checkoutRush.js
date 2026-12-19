// MODE-02. One reusable token per grocery bag. Only its owner can bank or
// spill it. Restocking moves the same token back to its original floor spot.
export const BAG_LIMIT = 3;
const PICKUP_RADIUS = 2.25;
const SPILL_RADIUS = 2.65;
const RESTOCK_SECONDS = 4;
// At 20 m/s the attacker covers 3.6 m from first contact to touchdown.
export const DROP_SECONDS = 0.18;

function distance2(a, b) {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

/** @param {ReturnType<typeof import("../levels/checkoutLayout.js").cartRaveCheckout>} layout */
export function createCheckoutRush({ checkout, homes, drop }) {
  const bags = homes.map(home => ({
    home, ...home, owner: -1, former: -1, stolen: false, ready: 0, fromX: 0, fromZ: 0,
  }));
  const slots = Array.from({ length: 4 }, () => ({
    load: 0, pos: null, message: "", until: 0, cue: "",
  }));
  const state = { checkout, bags, slots, time: 0, step, spill, target, nearestBag, bankValue, canRamBoost };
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
    bag.stolen = false;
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
      bag.stolen = false;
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

  // The HUD and the host price the same load. Steals never stack on a token.
  function bankValue(index) {
    const load = slots[index]?.load;
    if (!load) return 0;
    let points = load + (load === BAG_LIMIT ? 1 : 0);
    for (const bag of bags) if (bag.owner === index && bag.stolen) points++;
    return points;
  }

  // Loaded bots commit to the delivery. Empty bots save their attack boost
  // for an actual carrier. Normal contact and emergency boosts still work.
  function canRamBoost(index, victim, difficulty) {
    const minimum = difficulty === "easy" ? BAG_LIMIT : difficulty === "hard" ? 1 : 2;
    return slots[index]?.load === 0 && slots[victim]?.load >= minimum;
  }

  // Keep the existing bot steering and pit avoidance. Only choose the goal.
  function target(index, difficulty = "medium", personality = "") {
    const slot = slots[index];
    if (!slot?.pos) return null;
    const easy = difficulty === "easy";
    const hard = difficulty === "hard";
    const reaction = easy ? 1.2 : hard ? 0 : 0.35;
    const hunter = personality === "aggressor" || personality === "lurker";
    const toBank = Math.sqrt(distance2(slot.pos, checkout));
    if (slot.load === BAG_LIMIT || (slot.load && toBank < checkout.radius + 2)) return checkout;

    // Compare whole routes. A nearby bag behind the cart must not hide one
    // on the way home. Scavengers take a wider line for a full basket.
    const detour = personality === "scavenger" ? (hard ? 6 : 4) : hunter ? 2 : 3;
    let best = Infinity;
    let pickup = null;
    for (const bag of bags) {
      if (!available(bag, index)) continue;
      // Allow time to notice a new bag before changing course. Contact
      // always collects it immediately, whatever the difficulty.
      if (bag.ready > 0 && state.time < bag.ready + reaction) continue;
      const steal = bag.former >= 0 && bag.former !== index;
      const distance = Math.sqrt(distance2(slot.pos, bag));
      if (slot.load) {
        const remaining = Math.sqrt(distance2(bag, checkout));
        const allowance = easy ? 1 : detour + (steal ? 3 : 0);
        if (remaining >= toBank || distance + remaining > toBank + allowance) continue;
      }
      const cost = distance * (steal && !easy ? 0.5 : 1);
      if (cost >= best) continue;
      best = cost;
      pickup = bag;
    }
    if (slot.load) return pickup ?? checkout;

    // A full cart can spill two bags. Even a collector will break off
    // for that chance, but easy bots stick to short chases.
    let intercept = null;
    for (const other of slots) {
      if (!other.load || !other.pos) continue;
      const full = !easy && other.load === BAG_LIMIT;
      const range = easy ? 5 : hunter || hard || full ? 14 : 9;
      const distance = Math.sqrt(distance2(slot.pos, other.pos));
      const cost = distance / (full ? 2.5 : Math.sqrt(other.load)) * (hunter && !easy ? 0.7 : 1);
      if (distance > range || cost >= best) continue;
      best = cost;
      intercept = other.pos;
    }
    if (intercept && (hard || (!easy && personality === "lurker"))) {
      const lead = Math.min(0.4, 3 / Math.sqrt(distance2(intercept, checkout)));
      return {
        x: intercept.x + (checkout.x - intercept.x) * lead,
        z: intercept.z + (checkout.z - intercept.z) * lead,
      };
    }
    return intercept ?? pickup ?? checkout;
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
      const radius = bag.former >= 0 ? SPILL_RADIUS : PICKUP_RADIUS;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (!slot.pos || slot.load >= BAG_LIMIT || !available(bag, i)) continue;
        const d = distance2(slot.pos, bag);
        if (d <= radius ** 2 && d < best) {
          best = d;
          winner = i;
        }
      }
      if (winner < 0) continue;
      const slot = slots[winner];
      slot.load++;
      bag.owner = winner;
      bag.stolen = bag.former >= 0 && bag.former !== winner;
      notify(slot, bag.stolen ? "BAG STOLEN" : "BAG COLLECTED", "pickup");
      bag.former = -1;
    }
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot.load || !slot.pos || distance2(slot.pos, checkout) > checkout.radius ** 2) continue;
      const points = bankValue(i);
      awards.push([i, points]);
      notify(slot, `BANKED +${points}`, "bank");
      for (const bag of bags) if (bag.owner === i) restock(bag);
      slot.load = 0;
    }
    return awards;
  }
  return state;
}
