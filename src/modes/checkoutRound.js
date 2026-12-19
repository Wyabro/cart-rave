import { CONFIG } from "../config.js";
import { cartRaveCheckout } from "../levels/checkoutLayout.js";
import { gameStore, RoundPhase, addScores } from "../stores/gameStore.js";
import { createCheckoutRush, BAG_LIMIT } from "./checkoutRush.js";
import { getActiveRulesetId } from "./ruleset.js";

/** @type {ReturnType<typeof createCheckoutRush> | null} */
let round = null;

export function getCheckoutRush() {
  return round;
}

// Subscribe once at game boot. A pause only shifts the round clock. Leaving
// RUNNING always discards the old inventory, even when the render loop stops.
export function initCheckoutRush({ isHost, getSession, getLevel, setBotTarget, clearVisuals }) {
  return gameStore.subscribe((state, previous) => {
    if (state.roundPhase === previous.roundPhase) return;
    if (round) {
      round = null;
      setBotTarget(null);
      // A direct return to the menu skips the next visual update.
      clearVisuals?.();
    }
    if (state.roundPhase !== RoundPhase.RUNNING || !isHost()
      || getActiveRulesetId(getSession(), getLevel()) !== "checkoutRush") return;
    round = createCheckoutRush(cartRaveCheckout());
    setBotTarget(round.target);
  });
}

// The host already validated the contact. Keep the Classic tip and debris
// callbacks separate so one ram cannot also strip the remaining bags.
export function onCheckoutRam(index, pos) {
  round?.spill(index, pos);
}

export function stepCheckoutRush(carts, dt) {
  if (!round) return;
  const awards = round.step(carts, dt);
  // Map the three load sizes to the existing basket, nametag and weight tiers.
  for (let i = 0; i < round.slots.length; i++) {
    const cart = carts?.[i];
    if (!cart) continue;
    const load = round.slots[i].load;
    cart.lifeCargoPoints = Math.round(CONFIG.cargo.fullScore * load / BAG_LIMIT);
    if (load && cart.hasSpilled && !cart.isShattering && cart.respawnAtMs == null) cart.hasSpilled = false;
  }
  // The store calls the first scorer's win callback in Sudden Death. Do not
  // let a later delivery in that step put another cart ahead on the podium.
  if (awards.length > 1 && gameStore.getState().isSuddenDeath) awards.length = 1;
  if (awards.length) addScores(awards);
}
