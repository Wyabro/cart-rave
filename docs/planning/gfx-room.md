# Five-arena match and rematch checks

Codex self-review of local build `8b2f597e`, 18 December 2026. No gameplay changes.
The instrumented browser bundle was `index-CoGeU22P.js`. The normal client build
and replay regression passed separately. The timing runs did not record replays.

## Results

All 20 rounds reached the podium. All ten Play Again clicks started another
150-second Solo Classic round in the same arena. Every sample showed four carts,
the requested tier and a 1920 × 1080 buffer. No page exceptions or monitored
renderer errors were recorded. Of 587 observed falls, 586 had a respawn during
play. The last Red Rock Rim Ultra rematch fall started 34 ms before the round ended.

Each cell gives the longest gap in milliseconds in the first match / rematch.
The last two columns count gaps over 100 ms after the first second across both rounds.

| Arena | High peak | Ultra peak | High later | Ultra later |
|---|---:|---:|---:|---:|
| Cart Rave | 149.2 / 17.5 | 163.8 / 105.0 | 0 | 1 |
| Night Shift | 157.0 / 14.7 | 273.4 / 293.6 | 0 | 6 |
| The Storerooms | 114.6 / 15.1 | 115.1 / 27.0 | 0 | 0 |
| Red Rock Rim | 134.8 / 89.5 | 130.7 / 575.4 | 0 | 2 |
| Sundial Station | 112.1 / 11.8 | 161.6 / 24.1 | 0 | 0 |

1. Trace the first four running frames on both backends. Every first match had
   a gap over 100 ms after frame two or three. No rematch had this opening gap.
   Compare against a run without the automated input and sampling hooks.
2. Repeat the Ultra rematches with browser and GPU timing. Red Rock Rim had
   gaps of 203 and 575 ms at 137.8 and 138.1 s with no recorded nearby event.
   Night Shift had a 294 ms gap at 137.6 s near a respawn. Timing alone cannot
   establish a common cause.
3. Check Cart Rave separately for frequent smaller stalls. It accounted for
   59 of 80 Ultra gaps above 50 ms. Its slowest 1% averaged 38.1 ms in the
   first round and 25.5 ms in the rematch.

## Method and limits

One fresh headless Chrome process per arena and tier. Runs were sequential on
an RTX 4090 with driver 621.47. High used WebGL and Ultra used WebGPU. Keyboard
input repeated throttle, turns and hops every 1.3 seconds. Bot interactions varied.
The observer measured time between running frames in frameVisuals, excluding
loading, countdown and podium. It sampled cart count, tier, buffer size, renderer
resource counts and JS heap every 120 frames. A nearby event means a contact,
KO effect, fall or respawn during the gap or within 100 ms of it.

Local evidence in `.diag-captures/room20/` includes run.mjs, run.log, per-round
JSON, report.mjs, summary.json and the report generator. The data measures browser
frame intervals. GPU execution time, presentation timing, private GPU memory,
midrange performance, independent review and multiplayer remain open. Solo
creates one driver and three NPCs in `src/netcode.js`. The snapshot limit in
`src/netcode/binary.js` is four. The eight-cart roadmap check requires a scope
decision. Solo rematches do not test arena rotation.
