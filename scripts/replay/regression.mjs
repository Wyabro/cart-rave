import { runMatch } from "./match.mjs";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { initRapier } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import { runFixedPhysicsStep, setAiDeliveryTarget, setLevelHazards } from "../../src/simulation.js";
import { getAiAxis } from "../../src/bots/brain.js";
import { resolveNpcChargeHold } from "../../src/bots/boost.js";
import { replayBots } from "./reads.mjs";
import { CONFIG } from "../../src/config.js";
import { play } from "./play.mjs";
import { decode } from "./tape.mjs";
import { observeSpeeds } from "./bot-speed.mjs";
await initRapier();
setRoundPhase("running");
const t = JSON.parse(
  gunzipSync(readFileSync(process.argv[2] ?? "tests/replays/classic.ccr")),
  decode,
);
const result = {};
// Arenas whose bots only need published numbers store them on the tape.
if (t.hazards !== undefined) {
  const { spawnRingRadius, ...shared } = t.arena;
  Object.assign(CONFIG, shared);
  CONFIG.cart.spawnRingRadius = spawnRingRadius;
  setLevelHazards(t.hazards, t.level);
}
const bots = process.argv.includes("--bots");
if (bots && t.hazards === undefined && t.level !== "classicRecord") {
  throw Error(
    `Node --bots replay requires serialized hazards; "${t.level}" uses live arena functions (use replay:verify --ai in Chrome)`,
  );
}
const checkoutRushBots = bots && t.rules === "checkoutRush";
if (checkoutRushBots) {
  const hasAi = t.frames.some((f) => f.ai?.length);
  const hasDelivery = t.frames.some((f) => f.reads?.some(([kind]) => kind === "delivery"));
  if (hasAi && !hasDelivery) {
    throw Error("Checkout Rush --bots replay requires recorded delivery reads");
  }
  setAiDeliveryTarget(() => null);
}
const speeds = process.argv.includes("--speeds")
  ? observeSpeeds(runFixedPhysicsStep, CONFIG.ramming.launchSoftStart)
  : null;
try {
  play(
    speeds?.run ?? runFixedPhysicsStep,
    { dt: CONFIG.fixedTimeStep, callbacks: {} },
    t,
    result,
    bots ? replayBots(getAiAxis, resolveNpcChargeHold, 1e-9) : null,
  );
} finally {
  if (checkoutRushBots) setAiDeliveryTarget(null);
}
if (bots) result.botDecisions = t.frames.reduce((sum, f) => sum + f.ai.length, 0);
if (
  t.multiplayer &&
  !t.frames.some((f) => f.remote.some(([, axis]) => axis.throttle > 0))
)
  throw Error("The host fixture lost guest input");
console.log(process.argv[2], result);
speeds?.report();

if (process.argv.includes("--match")) runMatch();
