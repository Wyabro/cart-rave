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

### Initial verdict

All eight rounds reached the podium. All four Play Again requests started
another round. The first second, seconds 55–65 and last five seconds of
regulation stayed under 100 ms in each round. The original 61 second
stalls did not recur. There were 223 falls and 221 returns during play.
No monitored browser or renderer errors occurred. Each capture folder in
the worktree has a local `report.json` and the original round data.

**The full-round timing check failed.** High recorded seven gaps over
100 ms. The six Ultra rounds recorded 57 during concurrent graphics work.
None of the three Ultra pairs established an isolated result. See the
[follow-up trace and isolated comparisons](#full-round-trace-and-isolated-comparisons)
below. Check [midrange hardware and Friends](../../PLAYTEST.md#g--camera-and-graphics-review)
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

## Full-round trace and isolated comparisons

Codex self-review on 19 December 2026. Use the local evidence folders below
under `.diag-captures/gfx-room-repeat/.diag-captures/`. All comparisons used
the same saved `index-BLEZfTtc.js` and `gameBoot-DRYRoo6h.js` files from the
previous test. Their hashes matched. Settings stayed at 1920 × 1080 on the
RTX 4090, Chrome 159, Solo Classic in The Storerooms with three Hard bots.
Each pair used one browser session and Play Again. Timings exclude loading
and the podium. The drive was scripted. Contacts and falls can differ.

### High rematch trace

The first High pair in `frame-gaps-hightrace-GxylY1` overlapped other
graphics captures. The match had two gaps above 100 ms and the rematch
had eight. Five rematch gaps overlapped the requested 70–106 second window.
No cart changed its fall or return state within 100 ms of those five gaps.

Chrome recorded 66.695–108.079 seconds with no reported data loss.
The three clock markers agreed within 0.084 ms. The raw trace is in
`high.json`. See `high-analysis.json` for thread times and `report.json`
for the frame intervals. The same renderer task can overlap two gaps.

| Rematch time | Gap | Event in the renderer | Elapsed time | Time on CPU |
| --- | ---: | --- | ---: | ---: |
| 92.324 s | 335.6 ms | Delay before rendering began | 315.0 ms | Unmeasured |
| 92.659 s | 123.1 ms | Game loop callback | 95.2 ms | 10.8 ms |
| 103.887 s | 262.8 ms | Game loop callback | 257.3 ms | 16.9 ms |
| 104.150 s | 245.1 ms | Browser layout tree update | 229.2 ms | 0.4 ms |
| 104.410 s | 213.9 ms | Game loop callback | 220.6 ms | 15.6 ms |

The longest completed GPU process main thread task in that window was
11.4 ms. That measure does not include hardware execution time. The
renderer spent most of the long intervals off the CPU. This trace cannot
distinguish a blocked thread from one waiting for the operating system to
schedule it. The layout update alone gives no reason to change the HUD.

### Isolated High and Ultra

The two other graphics sessions reserved separate seven-minute windows
for these tests. Windows 3D engine samples identified the test Chrome
processes as 55876 for High and 59776 for Ultra. Other sampled Chrome
activity peaked at 1.1%. The counters sample about once per second and can
miss short jobs or processes started later. The direct test process samples
began about 2 seconds into High and 9 seconds into Ultra. Desktop activity
continued. No other game captures were identified during these tests.

| Round | First second peak ms | 55–65 s peak ms | Final 5 s peak ms | Full peak ms | Gaps over 100 ms | Falls / returns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 37.5 | 30.7 | 11.7 | 55.9 | 0 | 27 / 26 |
| High rematch | 13.1 | 13.1 | 8.3 | 17.9 | 0 | 28 / 28 |
| Ultra | 21.3 | 14.8 | 31.3 | 53.9 | 0 | 29 / 29 |
| Ultra rematch | 7.2 | 32.5 | 39.4 | 48.2 | 0 | 25 / 25 |

All four rounds reached the podium. No browser or renderer errors appeared.
The last fall of the first High round left less than one second to respawn.

- High evidence is in `frame-gaps-hightrace-AiiM6B`. The second trace
  covered 66.741–108.192 seconds with no reported loss. The peak in the
  70–106 second interval fell to 15.7 ms. None of the five earlier gaps
  recurred. The first trace and the isolated trace used the same settings.
- Ultra evidence is in `frame-gaps-ultraisolated-t6wkVi`. Three long tasks
  of 50–52 ms occurred in the first round. Each overlapped a local return
  and four grocery graphics pipeline requests. The rematch had no reported
  long task. A pipeline stores the GPU settings and shaders for a draw.
- The isolated runs passed the 100 ms check without a game change. This
  supports separating performance tests from other graphics work. It
  does not establish the cause of the original stalls or guarantee a
  steady 60 fps on other hardware.

## Ultra grocery respawns

### Controlled comparison

The isolated Ultra pair showed 41 local returns. Each of the last ten
returns in the first round and all 19 in the rematch requested four
grocery pipelines, for 116 requests. The UI agent recorded pipeline users and
the frame intervals for two full rounds. The test alternated immediate
cleanup and delayed cleanup on local returns. It kept the old bay off the
cart in both cases. See `frame-gaps-cargoprobe-rSeBvF/analysis.json` for
the instrumented build `index-t5N80DzI.js`.

The table covers local returns after all three bots had returned at least
once in that round. The bots can still use the same pipelines early in
the round. No other cart returned within 100 ms of these samples.

| Cleanup | Returns | Pipelines dropped and requested again | Pipelines reused | Median next frame | Median time for four frames |
| --- | ---: | ---: | ---: | ---: | ---: |
| Immediate | 15 | 60 | 0 | 43.4 ms | 69.1 ms |
| After two animation callbacks | 17 | 0 | 68 | 13.3 ms | 36.6 ms |

Immediate disposal removed the last user of four pipelines on each later
return. The new bay requested the same four pipelines. All 60 requests
matched the dropped pipelines. The calls took 1.5 ms of synchronous
JavaScript time in total. The test did not measure driver compilation time.
The 12 earlier returns produced eight requests with immediate cleanup and
none with delayed cleanup.

All 44 returns left one visible replacement bay with ten groceries.
At most 12 old instances awaited disposal at once. None remained at the
podium. The experiment still failed the 100 ms check. A 194.7 ms gap
started at 48.891 s and ended at an early return with no grocery requests.
Two long tasks overlapped that gap. This test explains a smaller delay
on Ultra returns. The larger intermittent gaps remain unexplained.

### Change and scope

On Ultra WebGPU, a shattered cart with the regular grocery basket now
detaches its old bay immediately. It disposes of the instance buffers on
the second animation callback so the new bay can use the pipelines first.
Each cart can hold one detached batch. A second replacement, tab hiding,
reset or disposal releases it. Shared materials and geometry stay in the
pool. WebGL, other tiers and themed baskets retain immediate cleanup.
This change applies across arenas. The measurements cover The Storerooms.

### Fixed build verification

Codex self-review of `71a459b9` used the same 1080p setup and route as the isolated
comparison. The timing build used `index-B3hS4RQj.js` and
`gameBoot-C6_Wx7-E.js`. It excluded unrelated arena edits. The normal
build `index-XQt-mbLW.js` passed the 22 second Ultra driving check.
The driving camera showed the cart return after falls. The recording
and contact sheet are in `drives/run-JaFtTF`.

The first run in `frame-gaps-8Zbsgv` overlapped other graphics work.
The repeated group of four requests did not recur. There were two
individual requests with the milk material label in each Ultra round.
That label can also appear on a themed basket. The standard observer
cannot identify the owner of a request. The median next frame after
a local return was 13.0 ms in the match and 14.9 ms in the rematch
(17 and 20 returns). The longest was 27.4 ms.

The Ultra rematch failed the 100 ms check. It had gaps of 127.1, 120.0,
197.6 and 214.4 ms at 9.022, 11.285, 58.633 and 61.623 s. Each overlapped
a long task. None had a cart return or pipeline request within 100 ms.
Both requests came after 102 s. Other graphics captures ran during that
rematch. These timings alone cannot establish why those gaps occurred.

The second Ultra pair in `frame-gaps-ultrafixed-skIg8C` used the same
two files. All 43 local returns avoided grocery pipeline requests.
The median next frame was 8.5 ms in the match and 12.5 ms in the rematch.
Other sessions resumed captures during that rematch. Chrome recorded
four gaps over 100 ms. One ended at the first local return. It included
184.8 ms before rendering began. The other three had no nearby cart
changes. The only two pipeline requests occurred at 89.7 s. Neither
had a grocery label. Keep this pair separate from the isolated check.

| Fixed build | First second peak ms | 55–65 s peak ms | Final 5 s peak ms | Full peak ms | Gaps over 100 ms | Falls / returns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High | 55.8 | 24.8 | 33.1 | 79.4 | 0 | 28 / 28 |
| High rematch | 6.8 | 11.5 | 12.6 | 14.3 | 0 | 29 / 29 |
| Ultra 1 | 64.6 | 76.1 | 12.2 | 80.9 | 0 | 22 / 22 |
| Ultra 1 rematch | 12.1 | 214.4 | 22.8 | 214.4 | 4 | 28 / 28 |
| Ultra 2 | 44.8 | 13.8 | 21.0 | 62.1 | 0 | 25 / 25 |
| Ultra 2 rematch | 8.5 | 230.7 | 19.7 | 230.7 | 4 | 31 / 31 |
| Isolated Ultra | 68.6 | 10.8 | 10.3 | 68.6 | 0 | 30 / 30 |
| Isolated Ultra rematch | 7.2 | 14.7 | 9.9 | 20.0 | 0 | 25 / 25 |

The final pair in `frame-gaps-ultrafixed-nwQ1XV` ran during a reserved
seven-minute pause. Both game files matched the earlier fixed build by
hash. The round and rematch ran from 10:03:20 to 10:08:28 UTC. The Windows
log `gfx-room-final-fixed.csv` identified Chrome GPU process 39800.
Other sampled Chrome activity peaked at 1.1% during play. The two other
sessions wrote no game images or video during that interval. Sampling
cannot exclude every short job.

**Both isolated rounds passed.** Chrome recorded no long tasks or
grocery pipeline requests. The match had two other pipeline requests
at 2.4 s. The rematch had none. The median interval after a local
respawn was 10.0 ms for 22 returns in the match and 9.8 ms for 21 in
the rematch. The earlier isolated Ultra rematch had a 32.8 ms median
for 19 returns. These are different drives. Use the controlled
comparison above to assess the cleanup change.

All eight fixed rounds reached the podium without monitored browser or
renderer errors. All four Play Again requests started the next round.
The High and isolated Ultra pairs passed. The two other Ultra rematches
failed. The evidence supports the grocery fix. It does not identify a
game cause for the intermittent gaps over 100 ms.

### Integration checks

- Rendering changed `src/entities.js` and `src/effects/groceryPool.js`.
  UI added 11 cases in `tests/effects/cargoRespawn.test.js` and
  `tests/effects/groceryPool.test.js`. All 18 focused tests passed.
- Before and after the change, the Storerooms Classic recording
  `backrooms-classic-confirm.ccr` from `f8a36dc4` matched all 8,991 steps.
  Replay checks simulation only. The separate historical recording
  `backrooms-classic-hash.ccr` from `78c5ca1e` already differed at step
  5,259 on cart 3's vertical position. Both original files remain intact.
- Both the clean integration worktree and the merged checkout passed
  the build, type check and full QA. Each ran 3,217 tests in 320 files,
  the two replay fixtures and the 9,000-step Blue Light check. The merged
  build `index-C4LOqzrF.js` included the pending arena edits. The timed
  rounds used the clean build. No simulation or network contract changed.
- The separate cart update `d840703b` landed after the timing checks.
  The combined checkout passed the build, type check, all 3,222 tests
  and replay checks. A 22 second Ultra drive on `index-8Svf5BYd.js`
  showed spills and returns with no visible duplicate basket in the
  sampled frames. See `drives/run-AvVwVn`. This short check does not
  establish full-round timings with the new cart.
- Codex self-review only. Independent review, Friends and named midrange
  hardware checks remain open. Use [session G](../../PLAYTEST.md#g--camera-and-graphics-review).

## Local Friends capture

Run from `codex/gfx-room-friends`. Allow about 12 minutes. Keep other builds and tests out of the worktree during capture. A change to `dist` can reload the local Worker. Use the printed folder in the report command.

~~~powershell
$env:CC_TRACE_LONG = "1"
node scripts/check-frame-gaps.mjs --friends --full
Remove-Item Env:CC_TRACE_LONG
node scripts/report-frame-gaps.mjs <directory> --friends
~~~

The host and guest start in Cart Rave. Play Again loads The Storerooms. The optional `--arena` sets the first arena. Use `--tier=high` or `--tier=ultra` on both commands to select one tier. The capture uses a local Worker and direct connections. It disables external relay servers. The Worker can report missing relay credentials.

`scripts/check-frame-gaps.mjs` records each client separately. The host tracks respawn timers. The guest tracks the end of the cart breakup effect. The first frame after a local return must show one attached grocery group with visible items. This checks the scene objects. Check the picture separately. `scripts/frame-gap-friends.mjs` verifies seats, host identity and new guest updates. `scripts/report-frame-gaps.mjs` rejects missing or stale evidence. A gap over 100 ms or the wrong grocery count fails the report. The tests are in `tests/tools/frameGapReport.test.js`.

### Local result on 19 December 2026

Codex self-review on `479fe683` with the new scripts. Ryzen 9 9900X, RTX 4090, Chrome 159, 1920 × 1080, four carts. No game code changed. The three-second High run in `.diag-captures/frame-gaps-LOLdty` passed the connection checks. The full report correctly rejected this short run.

The full run in `.diag-captures/frame-gaps-3RxC1g` used `index-C1x14T_U.js`. Other work overlapped it. Cart Rave Ultra recorded seven host gaps and five guest gaps over 100 ms. The Storerooms rematch showed one grocery group on all 22 host and 24 guest returns. The last running samples were at 149,837 and 149,785 ms. The report requires at least 149,900 ms and returned 2. High timed out after the local Worker reloaded during another build. **No full Friends timing pass.**

The normal build, type check and all 3,251 tests passed. The new worktree lacked its local skill copies. After restoring the copies, the health check and the 200, 600 and 9,000 step checks passed separately. Wyatt moved on to the camera review. Leave the timing repeat and midrange checks open.

## Storerooms mid-round trace

Codex self-review on b50f5f21. The trace build was index-CBarAB1N.
The repeat used index-5kAzZl2R from the same source revision.
Run the following commands from the worktree in PowerShell. The first command
enables Chrome tracing for seconds 55–65 of both rounds. Allow about 750 MB
for the two local traces. The running- marker gives elapsed milliseconds
at the trace marker. Subtract that value from the marker timestamp in
milliseconds to align the trace with the frame file.

    $env:CC_TRACE_MID = "1"
    node scripts/check-frame-gaps.mjs --full --arena=backrooms --tier=ultra
    Remove-Item Env:CC_TRACE_MID
    node scripts/check-frame-gaps.mjs --full --arena=backrooms --tier=ultra

Solo Classic, four carts, Ultra WebGPU, 1920 × 1080. Each round ran for
150 seconds. Local files are under .diag-captures in the mid61 worktree.
The first pair used frame-gaps-jTX3RX. The repeat used frame-gaps-yPSiwd.

| Run | Peak at 55–65 s (ms) | Full peak (ms) | Gaps over 100 ms |
| --- | ---: | ---: | ---: |
| Trace | 28 | 45.9 | 0 |
| Trace rematch | 17 | 130.6 | 2 |
| Repeat | 19.6 | 44.4 | 0 |
| Repeat rematch | 32.6 | 40.9 | 0 |

Four cart returns occurred across the two trace windows. Neither original
pause repeated there. The traced rematch failed the full-round limit at
103.905 s and 133.432 s. Both gaps overlapped main-thread work of 82 and
96 ms respectively. Chrome reported 196 long tasks from 90.8 to 137.1 s.
No cart changed respawn state within one second of either gap. The rematch
requested no render pipelines. The trace ended before these gaps.

Both rounds without tracing passed. Neither recorded a long task. The
results do not establish a cause for the earlier gaps or prove a fix.
Codex should capture the next long-task burst if it recurs. Independent
review, multiplayer and midrange hardware checks remain open.

QA passed 3,161 tests and replay regression. Production build index-DCRRkkN8
passed. The Storerooms Classic recording backrooms-classic-confirm.ccr
from f8a36dc4 matched all 8,991 steps with no first difference. This checks
simulation only. The script does not change the game or normal builds.
