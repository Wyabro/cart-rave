// MODE-02. One reusable token per grocery bag. Only its owner can bank or
// spill it. Restocking moves the same token to its next floor spot.
export const BAG_LIMIT = 3;
const PINEAPPLE_POINTS = 5;
export const EASY_STEAL_POINTS = 2;
export const STEAL_POINTS = 3;
export const LEADER_STEAL_POINTS = 4;
const PICKUP_RADIUS = 2.25;
const SPILL_RADIUS = 2.65;
const RESTOCK_SECONDS = 4;
const EASY_CHASE_RANGE = 5;
const EASY_REACTION_SECONDS = 1.2;
// At 20 m/s the attacker covers 3.6 m from first contact to touchdown.
export const DROP_SECONDS = 0.18;

export const SPECIAL_LABELS = new Map([
  ["pineapple", "GOLDEN PINEAPPLE"], ["melon", "HEAVY MELON"], ["eggs", "FRAGILE EGGS"],
  ["mystery", "MYSTERY BAG"], ["clearance", "CLEARANCE"],
]);

// The warning and its sound should both ignore brief target changes.
export function isCheckoutPursued(state, index) {
  return state.slots[index]?.load > 0 && state.pursued === index && state.time - state.pursuitSince >= .12;
}

export function bagPoints(bag, time = 0, stealPoints = STEAL_POINTS) {
  if (bag.special === "eggs") return 5;
  if (bag.special === "melon") return 4;
  if (bag.special === "mystery") return bag.prize;
  if (bag.special === "clearance") return time < bag.saleEnds ? 4 : 2;
  if (bag.pineapple) return PINEAPPLE_POINTS;
  return bag.stolen ? (bag.leaderDrop ? LEADER_STEAL_POINTS : stealPoints) : 1;
}

function distance2(a, b) {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

/** @param {ReturnType<typeof import("../levels/checkoutLayout.js").cartRaveCheckout>} layout */
export function createCheckoutRush({ checkout: start, homes, drop }, trial = null, cup = null) {
  // Speed up restock recognition only. Keep the recovery window after a ram.
  const quickRestock = cup?.chapter === 1 && cup.matchIndex === 2 && cup.difficulty === "easy";
  const checkout = { ...start };
  /** @type {Array<{
   *   home: {x: number, z: number}, spot: {x: number, z: number},
   *   x: number, z: number, owner: number, former: number, stolen: boolean, leaderDrop: boolean,
   *   ready: number, fromX: number, fromZ: number,
   *   special?: string, pineapple?: boolean, saleEnds?: number, prize?: number
   * }>} */
  const bags = homes.map(home => ({
    home, spot: home, x: home.x, z: home.z, owner: -1, former: -1, stolen: false, leaderDrop: false,
    ready: 0, fromX: 0, fromZ: 0, special: "", pineapple: false, saleEnds: 0, prize: 1,
  }));
  // One stable token retains its identity through spills, theft and delivery.
  const special = SPECIAL_LABELS.has(trial) ? bags[1] : null;
  if (special) {
    const spot = { x: -6.5, z: -6 };
    Object.assign(special, spot, { home: spot, spot, special: trial, pineapple: trial === "pineapple" });
  }
  /** @type {Array<{
   *   receipt: {values: number[], points: number, time: number} | null,
   *   steal: {from: number, value: number | string, time: number, x: number, z: number} | null,
   *   delivered: boolean, atGate?: boolean, tollAt: number | null, load: number, pos: {x: number, y: number, z: number} | null,
   *   vx: number, vz: number, message: string, until: number, cue: string,
   *   easyAttacker: number | null, easyRetryAt: number
   * }>} */
  const slots = Array.from({ length: 4 }, () => ({
    receipt: null, steal: null, delivered: false, atGate: false, tollAt: null,
    load: 0, pos: null, vx: 0, vz: 0, message: "", until: 0, cue: "",
    easyAttacker: null, easyRetryAt: 0,
  }));
  const cutoff = { x: 0, z: 0, intercept: true, targetSlot: -1 };
  const state = {
    gates: trial === "gates" ? [{ x: 16, z: -5 }, { x: 5, z: -16 }] : null,
    blackout: trial === "blackout",
    stealPoints: cup?.difficulty === "easy" ? EASY_STEAL_POINTS : STEAL_POINTS,
    special, practice: trial === "practice", checkout, bags, slots, time: 0, pursued: -1, chaser: -1, pursuitSince: 0,
    step, spill, target, nearestBag, bankValue, canRamBoost,
  };
  // Reuse the award batch. The store consumes it synchronously.
  /** @type {Array<[number, number]>} */
  const awards = [];

  function notify(slot, message, cue = "") {
    slot.message = message;
    slot.cue = cue;
    slot.until = state.time + 1.35;
  }

  function restock(bag, banked = false) {
    bag.owner = bag.former = -1;
    bag.stolen = bag.leaderDrop = false;
    if (banked && bag.home.alternate) {
      bag.spot = bag.spot === bag.home ? bag.home.alternate : bag.home;
    }
    bag.x = bag.spot.x;
    bag.z = bag.spot.z;
    bag.ready = state.time + (bag.special ? 18 : RESTOCK_SECONDS);
  }

  // Called only for a host-credited ram, before this step's pickup and bank.
  function spill(index, pos, scores = null) {
    const slot = slots[index];
    if (!slot?.load || !pos) return 0;
    if (state.practice && index === 0 && !slot.delivered) return 0;
    // Lock the reward at impact. A tie has no sole leader.
    const leader = !!scores && slots.every((_, i) => i === index || scores[index] > scores[i]);
    const count = Math.ceil(slot.load / 2);
    let released = 0;
    // An egg carton breaks first. Count it against the normal spill limit.
    if (special?.special === "eggs" && special.owner === index) {
      restock(special);
      released++;
    }
    for (const bag of bags) {
      if (released === count) break;
      if (bag.owner !== index) continue;
      const landing = drop(pos.x, pos.z, released, count, checkout);
      bag.fromX = pos.x;
      bag.fromZ = pos.z;
      bag.x = landing.x;
      bag.z = landing.z;
      bag.owner = -1;
      bag.former = index;
      bag.stolen = false;
      bag.leaderDrop = leader;
      bag.ready = state.time + DROP_SECONDS;
      if (++released === count) break;
    }
    slot.load -= released;
    slot.easyRetryAt = state.time + EASY_REACTION_SECONDS;
    notify(slot, `SPILLED ${released}`, "spill");
    return released;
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

  function currentBagPoints(bag) {
    return bagPoints(bag, state.time, state.stealPoints);
  }

  // The HUD and the host price the same load. Steals never stack on a token.
  function bankValue(index) {
    const load = slots[index]?.load;
    if (!load) return 0;
    let points = load === BAG_LIMIT ? 1 : 0;
    for (const bag of bags) {
      // The load already includes one base point per bag.
      if (bag.owner === index) points += currentBagPoints(bag);
    }
    return points;
  }

  // Within one short chase of the scanner, share one opportunity per carrier
  // between target selection and boosts. Null leaves the open floor unrestricted.
  function pickEasyAttacker(carts, carrier) {
    if (!carrier.pos || distance2(carrier.pos, checkout) > (checkout.radius + EASY_CHASE_RANGE) ** 2) return null;
    if (!carrier.load) return -1;
    let nearest = -1;
    let best = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const bot = slots[i];
      const cart = carts[i];
      if (!cart?.aiPersonality || !bot.pos || bot.load || cart.aiDriveIntent === "escape" || cart.aiDriveIntent === "recover") continue;
      const d = distance2(bot.pos, carrier.pos);
      // Don't hand off a close attack just because another cart edges ahead.
      if (i === carrier.easyAttacker && d <= EASY_CHASE_RANGE ** 2) return i;
      if (d < best) {
        nearest = i;
        best = d;
      }
    }
    return nearest;
  }

  function allowsEasyAttack(index, carrier) {
    return carrier.easyAttacker == null || (carrier.easyAttacker === index && state.time >= carrier.easyRetryAt);
  }

  // Send one nearby bot across an incoming delivery. Prefer the leader,
  // but stay in the fight when another cart offers a closer steal.
  function assignChase(carts, scores, difficulty) {
    const previous = state.chaser;
    const lastCarrier = state.pursued;
    state.chaser = state.pursued = -1;
    if (difficulty === "easy") {
      for (const carrier of slots) carrier.easyAttacker = pickEasyAttacker(carts, carrier);
      // An Easy bot can still be driving toward a goal chosen before the approach or spill.
      for (let i = 0; i < slots.length; i++) {
        const bot = carts?.[i];
        if (!bot?.aiPersonality) continue;
        const locked = slots[bot.npcBoostChargeTargetSlotIndex];
        if (bot.isChargingBoost && locked && !allowsEasyAttack(i, locked)) {
          // A lost target makes resolveNpcChargeHold cancel without firing.
          // Null would bypass the charge handler and allow a release burst.
          bot.npcBoostChargeTargetSlotIndex = -1;
        }
        const carrier = slots[bot.aiTarget?.targetSlot];
        if (bot.aiDriveIntent === "chase" && carrier && !allowsEasyAttack(i, carrier)) {
          bot.aiNextDecisionMs = 0;
        }
      }
      return;
    }
    if (!scores) return;
    const top = Math.max(scores[0], scores[1], scores[2], scores[3]);
    const hard = difficulty === "hard";
    let best = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const carrier = slots[i];
      if (!carrier.pos || !carrier.load) continue;
      const toBank = Math.sqrt(distance2(carrier.pos, checkout));
      if (toBank < checkout.radius + 0.5 || toBank > 22) continue;
      // Lead a moving cart by a fraction of a second. Clamp launch speeds
      // and never aim past the boundary of the checkout.
      const speed = Math.hypot(carrier.vx, carrier.vz);
      const dx = checkout.x - carrier.pos.x;
      const dz = checkout.z - carrier.pos.z;
      // Take the inside line while a Hard rival turns back with a bag.
      const turningAway = hard && carrier.vx * dx + carrier.vz * dz < 0;
      const seconds = turningAway ? 0 : Math.min(hard ? 0.19 : 0.15, 4 / Math.max(speed, 1));
      const inside = turningAway ? 6 : 1.5;
      const reach = toBank - checkout.radius - 0.5;
      const advance = Math.min(1, reach / (speed * seconds + inside));
      const x = carrier.pos.x + advance * (carrier.vx * seconds + dx * inside / toBank);
      const z = carrier.pos.z + advance * (carrier.vz * seconds + dz * inside / toBank);
      const priority = (scores[i] === top && top > 0 ? 5 : 0) + carrier.load;
      for (let j = 0; j < slots.length; j++) {
        const bot = slots[j];
        if (j === i || !carts[j]?.aiPersonality || !bot.pos || bot.load > 1) continue;
        if (bot.load && distance2(bot.pos, checkout) < (checkout.radius + 2) ** 2) continue;
        const distance = Math.hypot(bot.pos.x - x, bot.pos.z - z);
        // A Hard bot with cargo only attacks along its delivery route.
        if (hard && bot.load && distance + Math.hypot(x - checkout.x, z - checkout.z)
          > Math.sqrt(distance2(bot.pos, checkout)) + 3) continue;
        // Stay committed across small changes in distance. Prefer empty carts.
        const committed = previous === j && lastCarrier === i;
        const cost = distance + 2 * bot.load - priority - (committed ? 4 : 0);
        if (distance > Math.min(hard ? 17 : 14, toBank + 3) || cost >= best) continue;
        best = cost;
        state.pursued = i;
        state.chaser = j;
        cutoff.x = x;
        cutoff.z = z;
        cutoff.targetSlot = i;
      }
    }
  }

  function canRamBoost(index, victim, difficulty) {
    const load = slots[index]?.load;
    if (index === victim || !(slots[victim]?.load > 0)) return false;
    if (difficulty === "easy") {
      return load === 0 && slots[victim].load === BAG_LIMIT && allowsEasyAttack(index, slots[victim]);
    }
    if (index === state.chaser) return victim === state.pursued && load <= 1;
    return load === 0 || (difficulty === "hard" && load === 1 && slots[victim].load >= 2);
  }

  // Race a rival to a pickup only if the bot can reach it in time.
  function contested(slot, bag, distance, hard) {
    if (distance > (hard ? 16 : 12)) return false;
    for (const rival of slots) {
      if (rival === slot || !rival.pos || rival.load === BAG_LIMIT) continue;
      const dx = bag.x - rival.pos.x;
      const dz = bag.z - rival.pos.z;
      const gap = Math.hypot(dx, dz);
      if (gap > 13 || distance > gap + (hard ? 3 : 1)) continue;
      if (dx * rival.vx + dz * rival.vz > gap * 6) return true;
    }
    return false;
  }

  // Keep the existing bot steering and pit avoidance. Only choose the goal.
  function target(index, difficulty = "medium", personality = "") {
    const slot = slots[index];
    if (!slot?.pos) return null;
    const easy = difficulty === "easy";
    const hard = difficulty === "hard";
    if (!easy && index === state.chaser && slots[state.pursued]?.load) return cutoff;
    const reaction = easy ? EASY_REACTION_SECONDS : hard ? 0 : 0.35;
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
      const notice = easy && quickRestock && bag.former < 0 ? .9 : reaction;
      if (bag.ready > 0 && state.time < bag.ready + notice) continue;
      const steal = bag.former >= 0 && bag.former !== index;
      const distance = Math.sqrt(distance2(slot.pos, bag));
      if (slot.load) {
        const remaining = Math.sqrt(distance2(bag, checkout));
        const allowance = easy ? 1 : detour + (steal ? 3 : 0);
        if (remaining >= toBank || distance + remaining > toBank + allowance) continue;
      }
      let cost = distance;
      // Price the return trip too. A short trip can beat a closer pickup
      // on the far side of the pit. Keep close-range steals attractive.
      if (hard && !slot.load) cost += 0.65 * Math.max(0, Math.sqrt(distance2(bag, checkout)) - checkout.radius);
      if (bag.special) cost *= .28;
      else if (steal && !easy) cost *= bag.leaderDrop ? 0.25 : 0.5;
      else if (!easy && !slot.load && contested(slot, bag, distance, hard)) cost *= hard ? 0.4 : 0.6;
      if (cost >= best) continue;
      best = cost;
      pickup = bag;
    }
    if (slot.load) return pickup ?? checkout;

    // Compare opportunistic attacks with the outbound leg of the route.
    if (hard && pickup) best = Math.min(best, Math.sqrt(distance2(slot.pos, pickup)));
    // A full cart can spill two bags. Even a collector will break off
    // for that chance, but easy bots stick to short chases.
    let targetSlot = -1;
    for (let i = 0; i < slots.length; i++) {
      const other = slots[i];
      if (!other.load || !other.pos || (easy && !allowsEasyAttack(index, other))) continue;
      const full = !easy && other.load === BAG_LIMIT;
      const range = easy ? EASY_CHASE_RANGE : hunter || hard || full ? 14 : 9;
      const distance = Math.sqrt(distance2(slot.pos, other.pos));
      const cost = distance / (full ? 2.5 : Math.sqrt(other.load)) * (hunter && !easy ? 0.7 : 1);
      if (distance > range || cost >= best) continue;
      best = cost;
      targetSlot = i;
    }
    const intercept = slots[targetSlot]?.pos;
    if (!intercept) return pickup ?? checkout;
    if (hard || (!easy && personality === "lurker")) {
      const lead = Math.min(0.4, 3 / Math.sqrt(distance2(intercept, checkout)));
      return {
        x: intercept.x + (checkout.x - intercept.x) * lead,
        z: intercept.z + (checkout.z - intercept.z) * lead,
        targetSlot,
      };
    }
    return { x: intercept.x, z: intercept.z, targetSlot };
  }

  function step(carts, dt, scores = null, difficulty = "medium") {
    state.stealPoints = difficulty === "easy" ? EASY_STEAL_POINTS : STEAL_POINTS;
    state.time += dt;
    // One lap per simulation minute. Pause and restart follow the round,
    // and scoring, bot targets and the HUD share this single live position.
    const angle = state.time * (Math.PI / 30);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    checkout.x = start.x * cos - start.z * sin;
    checkout.z = start.x * sin + start.z * cos;
    awards.length = 0;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const cart = carts?.[i];
      const pos = cart?.body?.translation();
      const lost = !pos || cart.respawnAtMs != null || cart.isSuddenDeathSpectator
        || cart.isShattering || pos.y < -2;
      const previous = slot.pos;
      slot.pos = !lost && pos.y >= 0 && pos.y <= 2.6 ? pos : null;
      slot.vx = previous && slot.pos && dt > 0 ? (slot.pos.x - previous.x) / dt : 0;
      slot.vz = previous && slot.pos && dt > 0 ? (slot.pos.z - previous.z) / dt : 0;
      if (lost) slot.easyRetryAt = 0;
      if (lost && slot.load) {
        for (const bag of bags) if (bag.owner === i) restock(bag);
        notify(slot, `LOST ${slot.load}`);
        slot.load = 0;
      }
    }
    if (state.gates) {
      for (const slot of slots) {
        const inside = slot.pos && state.gates.some(g => distance2(slot.pos, g) < 2.6 ** 2);
        if (inside && !slot.atGate && slot.load) {
          const bag = bags.find(b => slots[b.owner] === slot);
          if (bag) {
            restock(bag);
            slot.load--;
            // A pickup later in this same step can replace the HUD message.
            slot.tollAt = state.time;
            notify(slot, "TOLL • LOST 1", "spill");
          }
        }
        slot.atGate = !!inside;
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
      if (bag.former < 0) {
        if (bag.special === "clearance") bag.saleEnds = state.time + 6;
        if (bag.special === "mystery") bag.prize = 1 + Math.floor(state.time * 1000) % 6;
      }
      slot.load++;
      bag.owner = winner;
      bag.stolen = bag.former >= 0 && bag.former !== winner;
      if (!bag.stolen) bag.leaderDrop = false;
      if (bag.stolen) {
        slot.steal = { from: bag.former, value: bag.special === "mystery" ? "?" : currentBagPoints(bag), time: state.time, x: bag.x, z: bag.z };
      }
      notify(slot, bag.special ? SPECIAL_LABELS.get(bag.special) : bag.leaderDrop ? "LEADER STEAL" : bag.stolen ? "BAG STOLEN" : "BAG COLLECTED", bag.stolen ? "steal" : "pickup");
      bag.former = -1;
    }
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot.load || !slot.pos || distance2(slot.pos, checkout) > checkout.radius ** 2) continue;
      const points = bankValue(i);
      slot.delivered = true;
      slot.receipt = { values: bags.filter(b => b.owner === i).map(currentBagPoints), points, time: state.time };
      awards.push([i, points]);
      notify(slot, `BANKED +${points}`, "bank");
      for (const bag of bags) if (bag.owner === i) restock(bag, true);
      slot.load = 0;
      slot.easyRetryAt = 0;
    }
    const previous = state.pursued;
    assignChase(carts, scores, difficulty);
    if (state.pursued !== previous) state.pursuitSince = state.time;
    return awards;
  }
  return state;
}
