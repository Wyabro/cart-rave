import { runMatch } from "./match.mjs";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { initRapier } from "../../src/physics/rapierInstance.js";
import { setRoundPhase } from "../../src/stores/gameStore.js";
import { runFixedPhysicsStep } from "../../src/simulation.js";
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
play(
  runFixedPhysicsStep,
  { dt: CONFIG.fixedTimeStep, callbacks: {} },
  t,
  result,
);
if (
  t.multiplayer &&
  !t.frames.some((f) => f.remote.some(([, axis]) => axis.throttle > 0))
)
  throw Error("The host fixture lost guest input");
console.log(process.argv[2], result);

if (process.argv.includes("--match")) runMatch();
