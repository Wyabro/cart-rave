/**
 * Routes a bot module's random draws, clock and mode goals through the replay. The Vite
 * runner and the Node regression runner both use it.
 */
export function instrumentBots(code, id, { checkoutRush = false, peels = true, from }) {
  const delivery = "_aiDeliveryTarget?.(slotIndex, getActiveAiDifficulty(), cart.aiPersonality?.name)";
  const elapsed = "getRoundClockNowMs() - round.startedAtMs";
  const peelRead = "_aiPeelHazards?.()";
  if (id.endsWith("/goals.js") && !(code.includes(delivery) && code.includes(elapsed)))
    throw Error("Bot replay hook needs review");
  if (peels && id.endsWith("/driver.js") && !code.includes(peelRead))
    throw Error("Bot peel replay hook needs review");
  let bots = code
    .replaceAll("Math.random()", "draw()")
    .replaceAll("_aiZoneObjective?.()", "observe('zone',_aiZoneObjective)")
    .replace(elapsed, `observe('elapsed',()=>${elapsed})`);
  let needsReads = false;
  if (checkoutRush === "auto" && bots.includes(delivery)) {
    needsReads = true;
    bots = bots.replaceAll(
      delivery,
      `(reads.recorded?(reads.recorded[reads.cursor]?.[0]==="delivery"?observe("delivery",()=>${delivery}):${delivery}):${delivery})`,
    );
  } else if (checkoutRush) {
    bots = bots.replaceAll(delivery, `observe('delivery',()=>${delivery})`);
  }
  if (peels && bots.includes(peelRead)) {
    needsReads = true;
    bots = bots.replaceAll(
      peelRead,
      `(reads.recorded?(reads.recorded[reads.cursor]?.[0]==="peels"?observe("peels",_aiPeelHazards):null):((_p)=>_p?.length?observe("peels",()=>_p):_p)(_aiPeelHazards?.()))`,
    );
  }
  return bots === code ? code : `import {draw,observe${needsReads ? ",reads" : ""}} from "${from}";\n${bots}`;
}
