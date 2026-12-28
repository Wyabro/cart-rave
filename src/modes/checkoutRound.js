import { CONFIG } from "../config.js";
import { getActiveAiDifficulty } from "../aiDifficulty.js";
import { cartRaveCheckout } from "../levels/checkoutLayout.js";
import { gameStore, RoundPhase, addScores } from "../stores/gameStore.js";
import { createCheckoutRush, BAG_LIMIT } from "./checkoutRush.js";
import { getActiveRulesetId } from "./ruleset.js";
import { getCupMatch } from "../progression/shiftCups.js";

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
    const cup = getCupMatch();
    const trial = cup ? null : new URLSearchParams(window.location.search).get("rushTrial");
    round = createCheckoutRush(cartRaveCheckout(trial), trial, cup);
    setBotTarget(round.target);
  });
}

// The host already validated the contact. Keep the Classic tip and debris
// callbacks separate so one ram cannot also strip the remaining bags.
export function onCheckoutRam(index, pos) {
  return round?.spill(index, pos, gameStore.getState().roundScores) ?? 0;
}

export function stepCheckoutRush(carts, dt) {
  if (!round) return;
  const { chaser, pursued } = round;
  const difficulty = getActiveAiDifficulty();
  const awards = round.step(carts, dt, gameStore.getState().roundScores, difficulty);
  // A quick delivery can finish before a scheduled rethink. Refresh both
  // carts on a handoff without interrupting escape or recovery.
  if (round.chaser !== chaser || round.pursued !== pursued) {
    const outgoing = carts?.[chaser];
    const incoming = carts?.[round.chaser];
    if (outgoing?.aiDriveIntent === "chase") outgoing.aiNextDecisionMs = 0;
    if (incoming?.aiDriveIntent === "chase") incoming.aiNextDecisionMs = 0;
  }
  // Map the three load sizes to the existing basket, nametag and weight tiers.
  for (let i = 0; i < round.slots.length; i++) {
    const cart = carts?.[i];
    if (!cart) continue;
    const load = round.slots[i].load;
    const heavy = round.special?.special === "melon" && round.special.owner === i;
    const weight = heavy ? Math.min(BAG_LIMIT, load + 1) : load;
    const points = Math.round(CONFIG.cargo.fullScore * weight / BAG_LIMIT);
    // Change direction as soon as the bot collects or delivers its bag.
    if (difficulty === "hard" && cart.aiDriveIntent === "chase" && cart.lifeCargoPoints !== points) {
      cart.aiNextDecisionMs = 0;
    }
    cart.lifeCargoPoints = points;
    if (load && cart.hasSpilled && !cart.isShattering && cart.respawnAtMs == null) cart.hasSpilled = false;
  }
  // The store calls the first scorer's win callback in Sudden Death. Do not
  // let a later delivery in that step put another cart ahead on the podium.
  if (awards.length > 1 && gameStore.getState().isSuddenDeath) awards.length = 1;
  if (awards.length) addScores(awards);
}
