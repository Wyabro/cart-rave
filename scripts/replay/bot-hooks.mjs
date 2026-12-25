/**
 * Routes a bot module's random draws, clock and mode goals through the replay. The Vite
 * runner and the Node regression runner both use it.
 */
export function instrumentBots(code, id, { checkoutRush = false, from }) {
  const delivery = "_aiDeliveryTarget?.(slotIndex, getActiveAiDifficulty(), cart.aiPersonality?.name)";
  const elapsed = "getRoundClockNowMs() - round.startedAtMs";
  if (id.endsWith("/goals.js") && !(code.includes(delivery) && code.includes(elapsed)))
    throw Error("Bot replay hook needs review");
  let bots = code
    .replaceAll("Math.random()", "draw()")
    .replaceAll("_aiZoneObjective?.()", "observe('zone',_aiZoneObjective)")
    .replace(elapsed, `observe('elapsed',()=>${elapsed})`);
  if (checkoutRush) bots = bots.replaceAll(delivery, `observe('delivery',()=>${delivery})`);
  return bots === code ? code : `import {draw,observe} from "${from}";\n${bots}`;
}
