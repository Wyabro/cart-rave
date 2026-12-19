# GFX-ROOM • Six-arena HUD verification

Codex self-review on 18 December 2026. Local evidence in .diag-captures/hud6.
Baseline HUD from 178e2e35. Candidate src/ui/styles/hud.css Git blob
640e48a78b736cea97a3f8f934dd77de1e1b0c38 replaces two repeating gradients
with repeated solid shapes. Both builds loaded frozen CSS. No source change to
the HUD, cart materials, gameplay or rotation in this test.

## Results

Largest gap between running frames in the first second, in milliseconds.
Lower is better. The threshold is 100 ms.

| Arena | High WebGL before | After | Ultra WebGPU before | After |
|---|---:|---:|---:|---:|
| Cart Rave | 157.7 | 39.5 | 190.0 | 74.4 |
| Night Shift | 149.7 | 24.8 | 326.0 | **147.7** |
| The Storerooms | 154.5 | 28.6 | 151.8 | **206.0** |
| Red Rock Rim | 153.0 | 30.0 | 201.8 | 78.7 |
| Sundial Station | 197.7 | 20.7 | 298.5 | 63.3 |
| The Last Checkout | 152.3 | 31.7 | 198.2 | 30.6 |

The median of the 12 opening peaks fell from 173.9 to 35.6 ms.
Runs with an opening gap above 100 ms fell from 12 to 2. Across the sampled
windows the count of individual gaps above 100 ms fell from 13 to 4.
The automated threshold check remains red.

## Method

pairs.mjs used the local check-frame-gaps observer. Two instrumented Vite builds,
fresh headless Chrome per run, sequential, alternating which version ran first.
One pair per arena and tier. Same 1920 × 1080 buffer, four carts, Hard bots,
Solo Classic and keyboard cycle. Each sample stopped at the first poll after
12 seconds of play. Actual backend, tier, arena, cart count and dimensions passed
all 24 checks. No monitored renderer errors. Checkout used the Test Arena slot
with the loopback Solo guard and a positive scene marker. No public room.
Bot paths, machine load and driver caches can vary. This is an opening comparison.
Do not extrapolate to full rounds, low-end hardware or independent human play.

## Follow-up traces

- Night Shift Ultra had a 147.7 ms opening gap. A separate trace reproduced
  207 ms with the HUD visible and 142 ms with page overlays hidden. GPU main
  thread WebGPU tasks lasted 127 and 151 ms. A separate 154 ms gap at 2.53 s
  fell outside the detailed trace window.
- The Storerooms Ultra regressed in this pair. Gaps of 206 and 198 ms at
  0.33 and 0.56 s repeated at 209 and 196 ms with overlays hidden.
  WebGPU tasks took 206 and 200 ms in that control.
- Both affected arenas requested pipelines labelled Material_tripo_part_0
  immediately before the stalls. This is the cart frame in cartRaveGltf.js.
  Pipeline request times do not prove compile duration. Compare the cart frame
  pipeline variants in warmup and live play before changing any shaders.
- The Storerooms High gap of 204 ms at 9.79 s overlapped a 206 ms main-thread
  long task. No respawn transition coincided with it. The targeted repeat did
  not reproduce it. Keep CPU sampling separate from the Ultra investigation.
- A full 150 s Cart Rave High run reached the podium. A 127 ms gap at
  145.129 s aligned with a 126.8 ms GPU raster flush beginning at 145.125 s.
  Earlier local full rounds also stalled at 145.13 s. Isolate the overlay
  element painted in the final five seconds. A separate 216 ms gap at 105.97 s
  aligned with a 216 ms main-thread task outside the detailed GPU trace.
  Neither observation identifies an individual CSS rule.

## Cart warmup and timer results

Codex ran one automated Solo Classic round to podium per build and arena.
The local baseline used the opening HUD fix in 8abf8ed3. Both builds used
the same arena sources, four carts, Hard AI, 1920 x 1080 and the same timed
input sequence. Each pair used a fresh headless Playwright process per run.
High used Chromium headless shell. Ultra used bundled Chromium. The observer
checked the renderer, tier and cart count. The tests used loopback only.
The runs had different contacts and respawn times. These are single samples.

| Arena | First second peak ms | Full peak ms | Frames over 100 ms | Last 5 s peak ms | Late GPU raster flush peak ms |
| --- | --- | --- | --- | --- | --- |
| Night Shift Ultra WebGPU | 264 → 90 | 264 → 90 | 7 → 0 | 163 → 12 | 135.7 → 1.3 |
| The Storerooms Ultra WebGPU | 139 → 41 | 374 → 235 | 8 → 2 | 47 → 52 | 1.3 → 1.1 |
| Cart Rave High WebGL | 19 → 19 | 460 → 48 | 6 → 0 | 133 → 48 | 116 → 1.1 |

The hidden play-entry render now includes off-screen cart frames on both
Ultra arenas. Respawn reuses the same cart's node material only if its graph
key and geometry match. Live Material_tripo_part_0 requests fell from 31
and 36 to zero. Labels can also cover cargo. Request counts do not measure
compile time. The change can move work to loading. Startup cost was not timed.

An accelerated HUD clock reproduced a 129 ms flush when the rounded gradient
reached 3%. Removing the radius alone left a 96 ms flush near 1% in a full
High round. For the last 5% within ten seconds, the fill now uses solid
alert red and the rounded track clips it. Width and clock timing are unchanged.
The Storerooms baseline did not reproduce the timer stall.

The remaining 235 and 204 ms gaps at 60.57 and 60.88 s in The Storerooms
had no nearby pipeline creation or recorded main-thread long task. The
detailed GPU trace covered the end of play only. Codex should trace that
mid-round interval separately. Other trials showed grocery pipelines near
some delays. This does not establish a cause for the two remaining gaps.

Evidence is local in .diag-captures/fix19. See the Ultra base and reuse JSON
files and the High old and new JSON files. Exclude the two short headless
shell trials that fell back to WebGL. Vite auto-open is off for development
and preview. Port 5326 was idle when checked. Its owner is unknown.
Codex self-review only. Human, independent, multiplayer and midrange checks
remain open. No changes to rotation, simulation or release state.

## Repeat the Storerooms check

Run these commands from the repository root in PowerShell. Stop other game
tests first. Allow about 11 minutes for four rounds. Use the evidence folder
printed by the capture command in place of `<directory>`.

~~~powershell
$env:CC_TRACE_LONG = "1"
node scripts/check-frame-gaps.mjs --full --arena=backrooms
Remove-Item Env:CC_TRACE_LONG
node scripts/report-frame-gaps.mjs <directory> --arena=backrooms
~~~

The capture runs Ultra and High in separate Chrome processes on one build.
Each process uses Play Again for the second round. To check a single tier,
add `--tier=ultra` or `--tier=high` to both commands.

The report checks the arena, renderer, tier, four carts, 1920 × 1080 buffer,
browser errors, sample sequence and round times. Exit 0 means both rounds
per requested tier passed. Exit 1 means a gap exceeded 100 ms. Exit 2 means
the evidence is missing or invalid. An opening sample cannot pass a full round.
The report counts the entire gap in each time window it overlaps.
The final five seconds exclude overtime.

The earlier trace in `codex/mid61` covered seconds 55–65. Its Ultra rematch
had gaps of 130.6 and 110.3 ms at 103.905 and 133.432 seconds. The report
confirmed both gaps and 196 long tasks in `frame-gaps-jTX3RX`. It also
confirmed the clean repeat in `frame-gaps-yPSiwd`. Both folders are under
`.diag-captures` in that worktree.

With `CC_TRACE_LONG=1`, check `traceLong` in each capture. When it is `on`,
`longFrames` records Chrome's long animation frames across the round.
Script and layout times use milliseconds relative to the first running
frame. A negative start means the frame began before the first sample.
An unsupported browser reports `unsupported`. The normal capture reports
`off`. Compare the raw entries with the report's overlapping main thread
tasks and cart state changes within 100 ms of each gap. These observations
cannot prove a cause or measure GPU execution time.

## Storerooms repeat on 19 December 2026

Codex self-review on `codex/gfx-room-repeat`. The game came from `0e760387`.
The timing build was `index-BLEZfTtc.js`. It excluded the uncommitted arena
edits in the main checkout. Chrome 159.0.8154.110 ran on an NVIDIA GeForce
RTX 4090 with driver 621.47. Solo Classic used one keyboard driver and three
Hard bots at 1920 × 1080. Each pair used the same 1.3 second input cycle.
Bot paths, contacts and falls can differ. The observer sampled running
frames. Loading, countdown and podium time are outside the measurement.

### Concurrent capture

The first Ultra pair in `.diag-captures/frame-gaps-trgnP2` overlapped a
separate graphics session. The other session wrote screenshots in
`.diag-captures/cart-look` in the main checkout during both rounds.
Keep these results separate from the isolated repeat.

| Ultra WebGPU | Opening peak ms | 55–65 s peak ms | Final 5 s peak ms | Full peak ms | Gaps over 100 ms | Long tasks | Falls / returns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Match | 42.3 | 19.6 | 25.4 | 442.2 | 9 | 8 | 30 / 29 |
| Rematch | 16.0 | 60.3 | 47.9 | 637.3 | 4 | 15 | 29 / 29 |

Seven of 13 gaps overlapped a main thread long task. Two gaps had a cart
return within 100 ms. No pipeline request fell within 100 ms of any gap.
One cart fell at 149.051 seconds with less than one second left to return.

1. The 442.2 ms gap at 25.188 seconds had no overlapping long task.
   Chrome recorded 436.2 ms before rendering began in the long animation
   frame. Its only reported script ran for 5.4 ms.
2. The rematch had a 407.2 ms gap at 9.249 seconds. Chrome recorded
   316 ms in the game loop callback. That callback covers several systems.
3. The 637.3 ms rematch gap at 24.865 seconds included a cart return.
   Chrome recorded 516.5 ms before rendering began in the long frame.
   The HUD layout callback then spent 55.8 ms on forced layout. That work
   accounts for only part of the gap.

### High and Ultra repeats

High ran after the first Ultra pair in `frame-gaps-trgnP2`. The two Ultra
repeats used `.diag-captures/rerun-gfx-room.mjs` in the same worktree.
This local copy of the runner copies the timing build instead of rebuilding.
The entry and gameBoot files had matching SHA-256 hashes in all three folders.
The route, observer, browser flags and 100 ms limit stayed the same.

| Round | Opening peak ms | 55–65 s peak ms | Final 5 s peak ms | Full peak ms | Gaps over 100 ms | Long tasks | Falls / returns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High WebGL | 33.5 | 16.5 | 14.6 | 57.8 | 0 | 0 | 25 / 25 |
| High rematch | 15.1 | 20.2 | 16.6 | 444.1 | 7 | 0 | 27 / 27 |
| Ultra WebGPU repeat 1 | 44.4 | 35.8 | 44.1 | 333.0 | 1 | 8 | 29 / 29 |
| Ultra rematch 1 | 10.1 | 53.7 | 18.7 | 59.6 | 0 | 13 | 27 / 26 |
| Ultra WebGPU repeat 2 | 59.9 | 13.7 | 25.6 | 522.8 | 10 | 8 | 28 / 28 |
| Ultra rematch 2 | 25.6 | 62.2 | 77.2 | 576.8 | 33 | 60 | 28 / 28 |

High failed on the rematch. Seven gaps exceeded 100 ms between 72.670 and
104.526 seconds. Three were near a fall or return. None overlapped a long
task. At 88.415 seconds the largest gap overlapped a 445.4 ms animation
frame. Chrome spent 436.5 ms before starting to render that frame. The
reported game loop callback took 8 ms.

The first Ultra repeat in `frame-gaps-9vZkZ4` still overlapped other work.
Its only gap over 100 ms started at 15.720 seconds. The long frame spent
245.9 ms before rendering and included a 76.8 ms game loop callback. There
was no nearby cart change or pipeline request. File times put a separate
cart model export and screenshots within about one second of the estimated
gap. File times cannot establish causation. The rematch ended with a fall
at 149.344 seconds.

The second Ultra repeat in `frame-gaps-Uqf5GM` overlapped another batch
of cart images. Of 43 gaps above 100 ms, 36 overlapped long tasks. Chrome
recorded 524.5 and 494.8 ms in the game loop callback near the largest
gaps in the match and rematch. The callback includes simulation and
rendering. These times do not identify the slow operation.

### Verdict and next check

All eight rounds reached the podium. All four Play Again requests started
another round. The first second, seconds 55–65 and last five seconds of
regulation stayed under 100 ms in each round. The original 61 second
stalls did not recur. There were 223 falls and 221 returns during play.
No monitored browser or renderer errors occurred. Each capture folder in
the worktree has a local `report.json` and the original round data.

**The full-round timing check failed.** High recorded seven gaps over
100 ms. The six Ultra rounds recorded 57 during concurrent graphics work.
Codex should trace browser and GPU
scheduling from 70 to 106 seconds of the High rematch. Repeat Ultra when
other graphics work stops. None of the three Ultra pairs established an
isolated result. Preserve the current game until a repeat identifies a
cause. Check [midrange hardware and Friends](../../PLAYTEST.md#g--camera-and-graphics-review)
separately. Independent review remains open.

The production build `index-Bk5l-UYM.js` passed without the capture code.
Full QA passed 3,206 tests in 319 files, including 17 report tests.
Type checking, both replay fixtures and the 9,000-step Blue Light match passed.
The local Worker tests required a run outside the sandbox. The clean
worktree also needed the ignored project skill copies for its health check.
The Storerooms Solo Classic replay `backrooms-classic-confirm.ccr` from
`f8a36dc4` matched all 8,991 steps before and after. No first difference.
The separate failing recording at step 5,259 remains open. No game, shader,
physics, input, network or release behavior changed.
