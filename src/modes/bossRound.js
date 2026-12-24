// One entry for the campaign bosses. The saved match names the boss, and each
// round module owns its own fight, display and result.
import { getCupMatch } from "../progression/shiftCups.js";
import { clearGaryFight, getGaryFight, prepareGary, stepGaryFight, updateGaryRound } from "./garyRound.js";
import { clearEarlFight, getEarlFight, prepareEarl, stepEarlFight, updateEarlRound } from "./earlRound.js";

export const getBossFight = () => getGaryFight() ?? getEarlFight();

export function clearBossFight() {
  clearGaryFight();
  clearEarlFight();
}

export function prepareBoss(cart) {
  (getCupMatch()?.boss === "earl" ? prepareEarl : prepareGary)(cart);
}

export function stepBossFight(carts, dt) {
  if (getGaryFight()) stepGaryFight(carts, dt);
  else stepEarlFight(carts, dt);
}

/** True while a boss replaces Classic falls, boosts, respawns and Sudden Death. */
export const updateBossRound = (...frame) => {
  const boss = getCupMatch()?.boss;
  if (!boss) return false;
  return (boss === "earl" ? updateEarlRound : updateGaryRound)(.../** @type {Parameters<typeof updateGaryRound>} */ (frame));
};

const clearings = {
  // The eastern aisle clears the center furniture and all four shafts.
  gary: [{ x:10, z:12, yaw:0 }, { x:10, z:-9, yaw:Math.PI }],
  // Earl starts with his back turned.
  earl: [{ x:8, z:27, yaw:0 }, { x:-8, z:-9, yaw:0 }],
};

export function bossSpawns(boss) {
  const [hero, rival] = clearings[boss], pick = i => i === 0 ? hero : rival;
  return {
    spawnForSlot: i => ({ x:pick(i).x, y:.72, z:pick(i).z }),
    spawnYawForSlot: i => pick(i).yaw,
  };
}
