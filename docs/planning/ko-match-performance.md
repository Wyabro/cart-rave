# GFX-13 · Cart Rave match and loading tests

## CART-RIM · Red Rock Rim cart materials

Codex self-review on 19 December 2026. The Red Rock Rim map ID was missing from `shouldWarmCartFrames()` in `src/entities.js`. The existing loading pass now includes off-screen cart frames. Each cart can retain its own WebGPU material through a shatter and respawn when the geometry and shader inputs match. The new cases in `tests/effects/cargoRespawn.test.js` cover reuse and both reasons to release the old material.

### Diamond comparison

Both runs used Chrome 159, an RTX 4090, WebGPU Ultra at 1920 × 1080, Solo Classic, three Hard bots and a scripted driver. Each 150-second match reached the podium by timer. The player had animated Diamond, groceries and the silver visor. The cart and visor file hashes matched. A freeze is a gap over 100 ms between game draw starts.

| Measurement | Before | After |
|---|---:|---:|
| Instrumented build | index-UPnWUJDM | index-BeL-4TsW |
| Mean FPS | 276 | 276 |
| 99th percentile gap | 5.6 ms | 5.5 ms |
| Longest gap | 109.5 ms | 28.5 ms |
| Gaps over 50 ms | 2 | 0 |
| Freezes | 1 | 0 |
| Rebuilds that retained the material | 0 / 29 | 25 / 25 |
| New cart frame pipeline requests in play | 12 | 0 |
| Browser setup to first running draw | 12.29 s | 11.95 s |
| Mean CPU use outside Chrome | 3.6% | 4.3% |

The earlier 109.5 ms and 88.9 ms gaps followed pipeline requests for the same Orbit bot. Queue callback time includes scheduling. The repeat kept one material per cart through all 25 rebuilds, including 17 for the player. Both handle supports shared each frame's material and render callback. Diamond stayed animated. Bot patterns and falls varied. One clean repeat cannot rule out intermittent stalls.

Both accepted rounds recorded zero CPU time from other Chrome jobs. Windows and background apps stayed open. A separate run with competing Chrome activity had three freezes at 99–100% CPU use, despite retaining all 26 materials. Excluded that run from the comparison.

Local evidence is in `.diag-captures/cart-look/replica/rim-reuse/`. See `index.html`, `quiet.json`, `verification.json` and `overlap1/`. The earlier run is in `../rim-diamond/`. Verified the same `rim.ccr` on 0a7660e7 and on the updated source. All 900 Red Rock Rim Classic steps matched. The replay checks simulation only. See [the manual driving check](../../PLAYTEST.md#g--camera-and-graphics-review) for human review.

## CART-QUIET · Isolated Ultra matches

Codex self-review on 19 December 2026. Repeated the animated Cubes matches from CART-PRISM on the same RTX 4090. Chrome 159 ran WebGPU Ultra at 1920 × 1080. One scripted driver and three Hard bots played each 150-second Solo Classic round through the timer. I kept the timing code and driving inputs from the earlier tests. Bot routes, baskets and falls can vary. A freeze is a gap over 100 ms between the starts of successive game draws.

The regular matches used the same instrumented bundle `index-BRVVvG7V`. The Last Checkout preview used local development sources at `b4498e7b`. These tests exclude the placement edits below and concurrent arena work. Sundial Station is an extra check. The comparison across the same five maps went from 35 freezes to three.

| Arena | Earlier freezes | Quiet freezes | Peak ms | 99th percentile ms | Mean FPS | Mean CPU outside Chrome |
|---|---:|---:|---:|---:|---:|---:|
| Red Rock Rim | 16 | 1 | 108.9 | 7.2 | 212 | 0.9% |
| Cart Rave | 3 | 2 | 142.8 | 11.0 | 172 | 1.0% |
| Night Shift | 1 | 0 | 44.9 | 7.6 | 210 | 1.0% |
| The Storerooms | 7 | 0 | 32.4 | 8.5 | 205 | 1.2% |
| Last Checkout | 8 | 0 | 37.1 | 9.0 | 202 | 1.0% |
| Sundial Station | — | 0 | 37.2 | 7.7 | 211 | 2.0% |

The launcher waited for a six-second check with no Chrome processes at the end, at most 10% CPU, 1.5% Node CPU and 18% GPU use. Windows, the recorder and idle apps stayed open. Windows process samples were compared with the test browser's process IDs throughout each round. No other Chrome process recorded CPU time during the accepted matches. Peak sampled CPU across those matches was 56%. Excluded the first Red Rock Rim attempt. Another Chrome run consumed about 95 CPU seconds during seconds 51–76. That attempt had a 105.5 ms cart delay before the overlap and a 213.7 ms pause at 100% CPU during the overlap.

1. Red Rock Rim paused at 46.50 seconds. The bot in slot 2 had just rebuilt its Circuit frame with material 1473. Its pipeline request preceded the pause by 8 ms. The queue callback took 111 ms. Main-thread drawing took 1.6 ms. CPU use was 7%. No frame materials survived the 29 rebuilds. This map skips the reuse path.
2. Cart Rave paused at 14.73 and 15.72 seconds. Both requests used material 769 on `breakfast-of-champions/Slot2/baguette_2`. Slot2 started hidden. It was visible when the requests occurred. They preceded the gaps by 18 and 11 ms. Queue callbacks took 138 and 121 ms. CPU use was 12% and 10%. Both shader lengths match the earlier 247 ms incident. The older recording cannot prove that object's identity.
3. These timings point to first use of graphics pipelines. Queue timing includes earlier work and callback scheduling. It cannot measure compiler time alone. None of these gaps coincided with a new pipeline for the player's animated Cubes cart. The next performance checks are Red Rock Rim frame reuse and earlier preparation of hidden themed groceries. This change leaves both paths intact.

### Pattern placement

`src/carts/cartPatterns.js` fits Waves and Orbit to a full basket wall. The two foam crests sit between opening rows. The three main planets sit on rail intersections. `tests/carts/patternSeam.test.js` checks the repeat and tile dimensions. No changes to the model, shaders, other designs or unlocks. Checked all 81 pattern and glasses combinations, eight baskets, foil on High and Ultra at 12 angles, and both new placements from the Ultra driving camera after a fall.

The isolated build `index-SHt-Xp2k` passed. QA passed 3,234 of 3,235 tests. The existing GFX-ROOM branch ID warning still fails `tests/tools/steamTracking.test.js`. Type, dependency, generated file, health and both replay fixture checks passed. Simulation replays cannot measure these graphics pauses. Local evidence in `.diag-captures/cart-look/replica/quiet/` includes `runs.log`, `quiet.json`, the `overlap1-` traces, `performance.html` and `placement.png`. Independent review, Friends and midrange hardware remain open.

## CART-PRISM · Other arenas

Codex self-review on 19 December 2026. The baseline was `53340356` in a separate worktree. The measurements exclude concurrent arena edits. The four regular maps used production builds with timing probes. The Last Checkout tests used the local Solo preview in the test slot. They do not establish performance in a release build.

Each Solo Classic round had one scripted driver with Cubes and three Hard bots. Each reached the podium on the 150-second timer. The tests used Chrome 159, WebGPU Ultra, an RTX 4090 and 1920 × 1080. The scripts checked the arena, active cart count, quality, material IDs and foil settings. They sampled main-thread drawing, frame times, graphics pipeline requests, queue completion and system load. A freeze here is a gap over 100 ms between starts of consecutive game draws. The comparison uses live matches. Bot choices, falls and other work on the PC varied.

| Arena | Cubes | Mean FPS | 99th percentile ms | Peak ms | Over 100 ms | Frame materials kept / rebuilds | Cart pipeline requests |
|---|---|---:|---:|---:|---:|---:|---:|
| Red Rock Rim | Previous | 268 | 7.5 | 34.4 | 0 | 0 / 25 | 5 |
| Red Rock Rim | Animated | 201 | 8.8 | 696 | 16 | 0 / 21 | 4 |
| Cart Rave | Previous | 174 | 12.7 | 247.1 | 1 | 37 / 37 | 0 |
| Cart Rave | Animated | 140 | 16.4 | 664.3 | 3 | 40 / 40 | 0 |
| Night Shift | Previous | 222 | 10.1 | 434.2 | 6 | 25 / 25 | 0 |
| Night Shift | Animated | 152 | 13.5 | 314.5 | 1 | 26 / 26 | 0 |
| The Storerooms | Previous | 190 | 13.4 | 310.6 | 4 | 27 / 27 | 0 |
| The Storerooms | Animated | 145 | 17 | 516.6 | 7 | 30 / 30 | 0 |
| Last Checkout | Previous | 175 | 13.9 | 289.6 | 10 | 0 / 35 | 4 |
| Last Checkout | Animated | 163 | 13.6 | 697.1 | 8 | 34 / 34 | 0 |

### What the traces show

1. The first five matches had 21 freezes. System CPU load reached 98–100% in 18 of them. All six on Night Shift and all four in The Storerooms fell in that group. The test browser used about 3–6% of total CPU capacity in those ten intervals. There was no new graphics pipeline request near any of the ten.
2. At 104.83 s on Cart Rave a frame took 247.1 ms. Two requests for the same baguette material started 24 and 11 ms before the gap. The corresponding queue callbacks took 137 and 248 ms. Main-thread drawing took 3.7 ms. System CPU load was 21%. The grocery pool and a themed basket share the material name. The first capture did not record its owner. The repeat instrumented the object IDs but did not reproduce that request.
3. The longest gap on the Cart Rave repeat overlapped 100% system CPU use. Windows recorded 20.28 CPU seconds for Chrome across 24 logical processors in a 924 ms sample. This is about 91% of the machine. The test browser accounted for about 3% in the overlapping browser samples. An independent 100 ms timer took 912 ms. The drawing code took 13.4 ms. No pipeline request occurred near the gap. This supports a scheduling delay. These runs cannot quantify the frame cost of the animation.
4. In Last Checkout two new cart frame requests preceded pauses of 114.5 and 113.0 ms by 9 and 10 ms. Both belonged to the bot with Waves. The queue callbacks took 119 and 115 ms. The local preview now uses the same cart warmup and reuse as Sundial. The ordinary test arena and public level list are unchanged. Red Rock Rim had five cart requests and a 34.4 ms peak on the first run. None of the four requests on its repeat occurred near a freeze. During the 696 ms gap the independent timer took 1,037 ms. Chrome used 32.125 CPU seconds across 24 logical processors in a 1.405 second sample. This is about 95% of the machine. The test browser used about 1% in overlapping samples. Red Rock Rim retains its previous behavior.
5. On the Last Checkout repeat, all 34 rebuilds kept their materials. New cart requests fell from four to zero. Eight freezes remained. The longest was 697.1 ms. The CPU reached 100% and an independent 100 ms timer took 875 ms. Across the ten rounds, 48 of 56 freezes overlapped system load of at least 98%. Samples at that load covered 100.5 seconds of 1,499.8 seconds (6.7%). Three more freezes overlapped 97% CPU use on Red Rock Rim. Three followed the requests above. Two remain unexplained. They lasted 149.4 ms in The Storerooms and 105.6 ms in Last Checkout.

Pipeline timing counts requests from 35 ms before through 8 ms after a frame starts. Queue callbacks include earlier work and scheduling delays. The timings cannot isolate shader compilation. The test browser CPU estimate uses overlapping process samples. It does not identify the work in other browser sessions.

### Pattern checks

- Changed the six earned patterns in `src/carts/cartPatternConfig.js` and `src/carts/cartPatterns.js`. Circuit uses the saved `dots` ID. Kept the first three designs and all unlock conditions. Cubes uses a 6.4-second edge reflection in WebGL and `src/webgpu/cartRaveTsl.js`. The sweep stops for reduced motion, disabled impact flashes and carts without foil. No extra render pass or per-frame texture update.
- Checked 81 pattern and glasses pairs, eight basket sets, the interactive gallery and the Sundial driving view. At a fixed angle 7,236 pixels changed by at least 8 color units on High and 7,247 on Ultra. With reduced motion, zero pixels changed on either tier. The first High comparison found two one-unit differences in separate stills. Holding the phase fixed for the still comparisons gave identical foil-off controls across 12 angles, nine patterns and both tiers.
- `src/entities.js` limits the added warmup to the local checkout preview. Checks are in `tests/carts` and `tests/shaderWarmupStall.test.js`. The normal isolated build was `index-CNWuCF19`. Type checks, dependency checks, generated file checks, health and both simulation replay fixtures passed. QA passed 3,234 of 3,235 tests. The existing repeated GFX-ROOM branch ID still fails `tests/tools/steamTracking.test.js`.
- Local evidence in `.diag-captures/cart-look/replica/prism/` includes `index.html`, `foil.html`, `performance.html`, `rounds.json`, `ultra-*.json`, CPU profiles and the measurement scripts. Use `index-DhXoGSRD` for the first four regular matches and `index-BRVVvG7V` for repeats. Simulation replays do not reproduce GPU pauses. Wyatt reviews the art. Independent review, Friends, midrange hardware and a quiet PC comparison remain open.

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
