// CH1-W4. Written tips for a first try at Match 1 and Match 3. The rivals and
// the arena show each move first. A tip only appears for a move the player has
// not used yet, and the HINTS setting turns them all off.
import { getInputMode } from "../input.js";
import { settingsStore } from "../stores/settingsStore.js";
import { STEAL_POINTS } from "../modes/checkoutRush.js";
import "./styles/matchTips.css";

const SHOW = 5;
const GAP = 7;
const KEYS = {
  keyboard: { boost: "Shift", hop: "Space" },
  gamepad: { boost: "RT", hop: "A" },
  touch: { boost: "BOOST", hop: "HOP" },
};

/** Distance to the closest rival that passes the test. */
function nearest(player, carts, test = null) {
  const p = player.body.translation();
  let best = Infinity;
  for (const cart of carts) {
    if (!cart?.body || cart === player || cart.respawnAtMs != null || (test && !test(cart))) continue;
    const q = cart.body.translation();
    if (Math.abs(q.y - p.y) < 2) best = Math.min(best, Math.hypot(q.x - p.x, q.z - p.z));
  }
  return best;
}

/** One match's lessons. Time only runs while the player is on the floor. */
export function createMatchTips(matchIndex) {
  const known = new Set();
  const shown = new Set();
  let time = 0, tip = "", since = 0, loaded = 0, stolenAt = null;

  // An ignored tip steps aside for the next one.
  const open = move => !known.has(move) && (!shown.has(move) || tip === move);

  function fighting(player, carts, score, now) {
    if (player.ramBoostActiveUntilMs > now) known.add("boost");
    if (now - (player.lastHopAtMs || -Infinity) < 300) known.add("hop");
    if (player.driftMix > .5) known.add("drift");
    if (score > 0) known.add("pit");
    const gap = nearest(player, carts);
    if (open("boost") && time > (gap < 12 ? 8 : 16)) return "boost";
    if (open("pit") && time > 22 && gap < 14) return "pit";
    if (open("hop") && time > 30 && gap < 9) return "hop";
    if (open("drift") && time > 45 && known.has("hop")) return "drift";
    return "";
  }

  function shopping(player, carts, rush, dt) {
    const slot = rush.slots[player.slotIndex];
    if (!slot) return "";
    loaded = slot.load ? loaded + dt : 0;
    if (slot.delivered) known.add("bank");
    if (slot.steal) {
      known.add("steal");
      stolenAt ??= slot.steal.time;
    }
    if (stolenAt != null && slot.receipt?.time >= stolenAt) known.add("keep");
    if (open("bank") && loaded > 7) return "bank";
    if (known.has("bank") && open("steal")
      && nearest(player, carts, cart => rush.slots[cart.slotIndex]?.load > 0) < 14) return "steal";
    if (known.has("steal") && open("keep") && loaded > 5) return "keep";
    return "";
  }

  /** @returns {string} the tip to show now, or an empty string */
  function update(player, carts, score, rush, dt, now) {
    if (!player?.body || player.respawnAtMs != null || player.fallEntryTimeMs != null) return "";
    time += dt;
    const wanted = matchIndex === 0 ? fighting(player, carts, score, now)
      : rush ? shopping(player, carts, rush, dt) : "";
    if (tip && (known.has(tip) || time - since > SHOW)) {
      tip = "";
      since = time;
    }
    if (!tip && wanted && (!shown.size || time - since > GAP)) {
      tip = wanted;
      since = time;
      shown.add(tip);
    }
    return tip;
  }
  return { update, known };
}

export function tipText(tip, mode = "keyboard", stealPoints = STEAL_POINTS) {
  const key = KEYS[mode] ?? KEYS.keyboard;
  switch (tip) {
    case "boost": return `Hold ${key.boost} to charge, then let go to ram`;
    case "pit": return "Knock a rival into a pit to score";
    case "hop": return `Press ${key.hop} to hop over a ram`;
    case "drift": return "Hop while turning to drift";
    case "bank": return "Bags only score at the green checkout";
    case "steal": return `Ram a loaded cart. Stolen bags are worth ${stealPoints}`;
    case "keep": return "Bank stolen bags before you get hit";
    default: return "";
  }
}

let owner = null;
let tips = null;
let line = null;

function clear() {
  line?.remove();
  owner = tips = line = null;
}

/** Called every frame. Leaving the round clears the lessons, so a restart begins again.
 * A pause moves the round clock, so the attempt ID identifies the match. */
export function updateMatchTips(cup, round, carts, slot, rush, dt, now) {
  const teaches = cup && !cup.boss && !cup.retry && cup.chapter !== 2 && (cup.matchIndex === 0 || cup.matchIndex === 2);
  if (!teaches || round.phase !== "running" || round.isSuddenDeath) {
    if (tips) clear();
    return;
  }
  if (owner !== cup.id) {
    clear();
    owner = cup.id;
    tips = createMatchTips(cup.matchIndex);
    line = document.createElement("p");
    line.className = "match-tip";
    document.getElementById("hud")?.append(line);
  }
  const tip = tips.update(carts?.[slot], carts, round.scores?.[slot] ?? 0, rush, Math.min(dt, .1), now);
  const text = settingsStore.getState().fightHints ? tipText(tip, getInputMode(), rush?.stealPoints) : "";
  if (line.textContent !== text) line.textContent = text;
}
