# GFX-13 · Cart Rave match and loading tests

## CART-FINISH · Sundial Station Ultra

Codex self-review on 19 December 2026. Local Chrome 159 with WebGPU on an RTX 4090 at 1920 × 1080. All eight Solo Classic rounds reached the podium after 150 seconds. Each had one scripted driver and three Hard bots. Bot paths and system load varied. These are live drives. Average FPS alone cannot isolate a change in cost.

Sundial rebuilt each shattered cart with a new material. The renderer sometimes requested a new graphics pipeline when the frame came into view. The WebGPU call returned quickly. Waiting for the queue after the call exposed the delay that the earlier test missed. Sundial now uses the existing hidden warmup and retains each compatible frame material on respawn. The material still reads the current cart colors, wear and pattern.

| Local diagnostic bundle | Rounds | Reused / rebuilt | Cart pipeline requests during play | Gaps over 100 ms | Of these, near a cart request |
|---|---:|---:|---:|---:|---:|
| Original dafa2755 · index-BOiSiWnd | 4 | 0 / 140 | 29 | 11 | 7 |
| New art with previous rebuild behavior · index-YvIGJn9Y | 1 | 0 / 37 | 7 | 3 | 3 |
| New art and reuse · index-19p2Lpzw | 2 | 61 / 61 | 0 | 2 | 0 |
| Reuse plus boost meter layer · index-DhXoGSRD | 1 | 38 / 38 | 0 | 0 | 0 |

1. In the new art control, requests preceded gaps of 176, 155 and 157 ms by 8–16 ms. The queue callbacks took 158 ms each. The drawing work on the main thread took 3–6 ms. Queue times include scheduling and any earlier work. They cannot measure driver compilation in isolation.
2. Separate CPU stalls also occurred. The original 373 ms gap coincided with 100% system CPU and a 535 ms interval on an independent 100 ms timer. Two more gaps of 132 and 230 ms coincided with 100% CPU. The old 636 ms recording lacked these probes. Its cause remains open.
3. In the two rounds with reuse, no gap exceeded 47 ms after the first three seconds. The Storm run still had two 136 ms gaps during the opening. System CPU use reached 100% and 93%. The Cubes run averaged 207 frames per second. Its worst gap was 84.7 ms during the first charge.

### First boost on Sundial

A separate Chrome trace showed a 67 ms raster flush during the first boost charge. A raster flush sends painted parts of the screen to the GPU. The game thread was mostly idle. In a short control the first charge stalled for 71.5 ms at 74%. Moving the charge 550 ms later moved the stall from 2.41 to 2.96 seconds. It lasted 77.3 ms at the same 74%.

Eight short openings compared the peak interval from 100 ms before to 200 ms after the meter reached 70%. The three ordinary meter runs peaked at 5.7, 77.3 and 71.5 ms. Hiding the meter, removing its stripe gradient or isolating the fill each peaked at 5.7 ms. Asking Chrome to keep the static stripes on their own layer peaked at 5.8 and 5.6 ms. The game keeps the stripes and uses that last option. The meter test did not change boost timing or inputs in the game build.

The final full Cubes round with both changes averaged 206 frames per second. The worst gap was 38.9 ms. Between 2.25 and 2.56 seconds the worst interval fell from 84.7 to 6.0 ms in the two Cubes rounds. Neither had any new cart frame pipeline requests. One full round with both changes cannot rule out intermittent stalls.

The test counted requests for the cart frame shader, including the first visible frame. A nearby request started up to 25 ms before a gap or within the first 5 ms of it. Reuse compares each slot's material ID after a mesh change with its starting ID. The original overlap test included three extra Chrome capture windows. Its two long gaps occurred inside and outside those windows. The same delay occurred in isolated matches.

Local evidence in `.diag-captures/cart-look/replica/runway/` includes `performance.html`, `timing.json`, full round logs, and separate captures. Timing probes differ by run. Keep Friends, midrange hardware and independent review open.

## Ultra frame reuse · 0601d79a and local GFX-13 changes

Respawn rebuilt the cart frame with a new Three.js shader graph. Chrome sometimes requested new render pipelines for the frame and its reflection. In the earlier 33086c5c diagnostic trace, two Material_tripo_part_0 requests followed a respawn. Chrome spent 708 ms in a WebGPU command flush within a 755 ms gap at 99.8 s. The trace measures GPU process time. It cannot isolate driver compilation from other queued work.

The fix keeps the shattered frame material on the same cart in Cart Rave. It checks geometry and the shader inputs baked into the graph. It reads live pattern values from the rebuilt cart. A different graph or geometry uses the new material. Cleanup releases the unused material. WebGL, rematch cleanup, simulation, scoring and visual settings keep their existing paths.

The current comparison used isolated 0601d79a before and after the change. Chrome 159 on a Ryzen 9 9900X and RTX 4090 ran at 1280 × 720 with quarksKo=3 and preparation enabled. Each condition used three complete 150 s Solo Classic rounds with three Hard bots and two extra launches. All rounds reached the podium with contacts, credited KOs and respawns. Fresh Chrome profiles used the same steering schedule. NPC encounters varied. The system and driver caches could persist. Separate video and profiler runs do not enter the table.

| Median per run | Ultra before | Ultra after | High before | High after |
|---|---:|---:|---:|---:|
| FPS | 172.6 | 174.3 | 192.3 | 203.1 |
| Slowest 1% FPS | 34.1 | 45.3 | 74.5 | 79.5 |
| Slowest 0.1% FPS | 7.6 | 15.3 | 37.4 | 49.6 |
| Worst gap (ms) | 707.1 | 144.2 | 171.3 | 144.7 |
| Gaps above 50 / 100 ms | 24 / 7 | 24 / 3 | 2 / 2 | 1 / 1 |
| First KO peak (ms) | 18.3 | 21.9 | 17.8 | 15.5 |
| Median respawn peak (ms) | 48.2 | 50.3 | 11.3 | 10.8 |
| Play to carts ready (s) | 14.32 | 14.36 | 12.38 | 10.82 |
| Play to driving (s) | 20.36 | 20.38 | 19.24 | 17.57 |

Ultra requested 24 frame pipelines across 120 returns before and zero across 123 returns after. The worst gaps were 380, 894 and 707 ms before and 154, 125 and 144 ms after. This supports the fix for long stalls. Average FPS and typical respawn times showed no clear improvement. The first driving frames and some later frames still exceeded 100 ms. Profile the opening HUD paint and remaining respawn CPU work separately. Keep midrange hardware, multiplayer graphics and long sessions open. Final minus initial JS heap samples varied from −12 to +37 MB after the change. Late sample minima were 140–151 MB versus 144–147 MB before. These samples cannot rule out leaks.

Local evidence lives in .diag-captures/gfx13/. Open index.html for graphs, ranges and raw data. Only stock/accepted.txt and fixed/accepted.txt select runs. The monitor sampled every 10 s. The runner rejected competing automated jobs and CPU samples above 50%. See load.log, matrix.mjs, run.mjs and final.mjs. The profile directory contains the earlier diagnostic trace. The pre.ccr Solo Classic replay passed replay:verify with --ai on both versions at 8,983 steps with no difference. This Low WebGL check covers simulation only.

## Earlier preparation comparison

Codex self-review on ce9563e9. The isolated copy kept concurrent code edits out of the game. Other local capture work overlapped some tests. The results show what happened in these runs. They do not establish a causal FPS change.

Each condition used a full 150-second Solo Classic match. One player used repeating steering and jump inputs. Three Hard bots chose their own actions. Chrome used the RTX 4090 at 1280 × 720. All four matches reached the podium. All 12 launches used the requested renderer and preset with four carts and no recorded page or console errors.

| Preset | Preparation | Contacts | Credited KOs | FPS | p95 gap, ms | Gaps over 50 ms | First KO peak, ms | Later median peak, ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| High | Off | 52 | 18 | 122.5 | 14.9 | 11 | 50.4 | 10.2 |
| High | On | 46 | 20 | 136.5 | 14.7 | 3 | 20.0 | 10.0 |
| Ultra | Off | 41 | 12 | 112.1 | 15.0 | 32 | 74.1 | 20.5 |
| Ultra | On | 44 | 20 | 127.0 | 13.1 | 43 | 654.6 | 16.4 |

FPS measures visual updates. The 95th percentile is the gap at or below which 95% of intervals fall. Each KO peak covers the scoring interval and three subsequent intervals. The Ultra run with preparation had gaps of 9, 37, 655 and 367 ms around its first KO. The largest gap was 798 ms at 46.3 seconds. Both Ultra matches together had 71 of 75 long gaps outside KO windows. Trace CPU tasks, GPU work and respawns before assigning a cause.

## Startup

Each condition used the full match launch and two additional fresh browser launches. Times are medians. The preparation call excludes subsequent GPU work.

| Preset | Preparation | Play to carts ready | Play to driving | Driving range | Preparation call |
|---|---|---:|---:|---:|---:|
| High | Off | 12.13 s | 18.88 s | 17.65–19.21 s | 0.1 ms |
| High | On | 11.66 s | 18.56 s | 17.96–21.51 s | 2.4 ms |
| Ultra | Off | 15.69 s | 21.72 s | 21.20–27.37 s | 4.7 ms |
| Ultra | On | 17.45 s | 23.55 s | 20.12–29.99 s | 9.5 ms |

The startup ranges overlap. Repeat on an idle machine to isolate the loading penalty.

## Reproduction

Run an isolated Vite copy on 127.0.0.1 port 5196. Use the current repo root for the scripts. Run one Chrome process at a time. For each combination of high or ultra and cold or after, run the commands below with the corresponding arguments. Cold skips KO preparation. Both conditions render the full effects. The recorder writes `.diag-captures/ko13/<WAVE>/` (`WAVE` defaults to `current`), includes the scope in each filename, and records actual falls, returns and the runtime build stamp. Keep one source build per wave. List the exact raw files (full paths or basenames) in that wave's `accepted.txt`; this is required when the development build SHA is unknown. The summary rejects error runs, mixed known builds, duplicate identities and files without life-event logs. Older root-level files without scope and life-event logs remain historical and are not valid respawn evidence.

    node scripts/ko-match.mjs high cold 0
    node scripts/ko-match.mjs high cold 1 load
    node scripts/ko-match.mjs high cold 2 load
    node scripts/ko-match-summary.mjs .diag-captures/ko13/current

## GFX-13 verification record

Codex self-review checked frame ownership, graph inputs, live uniform binding, fallback disposal and the unchanged WebGL path. The integrated game sources matched the measured files after line ending normalization. Added cleanup and shader key checks. npm run qa passed 3,140 tests and npm run build passed (index-DB_2k7Cg). The separate Chrome recordings reached the podium. Local ultra.mp4 and high.mp4 align driving starts with the original on the left. The corresponding -sheet.jpg files sample driving, collisions, spills, destruction and returns. Encounters differ. Sampled views show intact carts, effects, crowds and lighting. Independent review remains open.
