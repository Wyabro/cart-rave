import { runMatch } from "./match.mjs";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { initRapier } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import { runFixedPhysicsStep, setLevelHazards } from "../../src/simulation.js";
import { getAiAxis } from "../../src/bots/brain.js";
import { resolveNpcChargeHold } from "../../src/bots/boost.js";
import { replayBots } from "./reads.mjs";
import { CONFIG } from "../../src/config.js";
import { play } from "./play.mjs";
import { decode } from "./tape.mjs";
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
play(
  runFixedPhysicsStep,
  { dt: CONFIG.fixedTimeStep, callbacks: {} },
  t,
  result,
  bots ? replayBots(getAiAxis, resolveNpcChargeHold, 1e-9) : null,
);
if (bots) result.botDecisions = t.frames.reduce((sum, f) => sum + f.ai.length, 0);
if (
  t.multiplayer &&
  !t.frames.some((f) => f.remote.some(([, axis]) => axis.throttle > 0))
)
  throw Error("The host fixture lost guest input");
console.log(process.argv[2], result);

if (process.argv.includes("--match")) runMatch();
