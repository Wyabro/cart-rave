# Cart Rave crowd performance · RAVE-PERF-02

December 16, 2026 · [Roadmap](../../ROADMAP.md#three-modes-and-shift-cups) · [Task board](../../TASKS.md)

## Result

The crowd uses fewer vertices and less CPU time. Full-game results vary. Keep startup and hitch investigation open. The sample is too small for a release performance claim.

- The [crowd renderer](../../src/effects/crowd.js) used to combine indexed boxes and unindexed heads. Both merges failed, so players saw two box silhouettes. Construct those exact shapes directly. This removed two console errors per load without introducing different spectator models.
- The four unlit layers now share eight corners per box. Their base geometries use 160 distinct vertex entries in total, down from 480. Faces, triangle order, colors, glowstick pairing and crowd budgets stay the same. This does not reduce the whole scene's vertex count by two thirds.
- The animation reads position and positive scale directly and uses the saved rotation. It skips rotation extraction and Euler updates. An isolated local test measured 27.3 to 9.8 microseconds per crowd update, using the median of 11 batches of 1,000 updates.
- Before and after hashes matched for the expanded triangle positions, instance transforms, colors and beat attributes. All layer transforms also matched across 240 updates at 16 ms intervals. [Bowl tests](../../tests/levels/classicBowl.test.js) check vertex counts and the exact triangle positions of both spectator boxes.
- No physics, controls, camera, materials, lighting, network, preset or resolution changes.

## Matched browser samples

Frozen builds `index-BnRFiw6r` and `index-mOxJUGYz` included the same local work before the later MODE-01 checkpoint. Chrome used an RTX 4090 at a 1920 × 1080 viewport. Low rendered at 1440 × 810. Other presets rendered at 1920 × 1080. Ultra used WebGPU and all other tiers used WebGL 2. Each sample requested three hard bots and used the same steering and hop sequence. Bot paths, collisions and camera positions vary.

Two runs per build and tier. Order was original, optimized, optimized, original. The second pair ran presets in reverse. Each timed window lasted 8.5 seconds after settling. Numbers are the arithmetic means of the two runs. Lower is better. The 99th percentile is the frame time that 99% of sampled frames met or beat.

| Preset | Play entry to running, seconds | Average frame, ms | 99th percentile, ms |
|---|---:|---:|---:|
| Low | 11.80 → 11.70 | 3.67 → 3.71 | 5.45 → 7.15 |
| Medium | 11.86 → 11.14 | 3.87 → 3.70 | 5.50 → 7.15 |
| High-Lite | 15.09 → 10.89 | 4.28 → 4.00 | 8.95 → 7.25 |
| High | 21.33 → 19.46 | 5.03 → 4.98 | 12.50 → 12.55 |
| Ultra | 17.41 → 19.63 | 6.01 → 5.12 | 19.70 → 14.30 |

Play entry to running includes the countdown and polling delay. It approximates time to control. Ultra reached the carts-ready marker sooner on average (7.84 → 6.68 seconds), but the running phase came later. Its longest optimized frame was 189.3 ms versus 75 ms before. Low and Medium also had slower 99th percentile times. Do not infer a cause from these short samples.

## Verification and follow-up

The full build with MODE-01 at `396a999b` produced `index-DASzc4Y8`. All 3,037 tests passed. All five presets stayed at the selected tier. Ultra ran on WebGPU at 1920 × 1080. The checks recorded no page exceptions, missing game assets, context losses or crowd merge errors. The browser console still reported some analytics and HTTP request errors. Treat these driving checks separately from the matched runs above.

For repeats, use [the arena benchmark](../../scripts/arena-perf-baseline.mjs) with `--arenas classicRecord --presets low,medium,high-lite,high,ultra --duration 8500` and separate frozen build folders. Local copies in `.diag-captures/rave-perf02/` also recorded play-entry timestamps, the canvas backend and screenshots outside the timed window. See `base.json`, `next.json`, `next2.json`, `base2.json` and `current.json`. The capture folder is ignored by Git.

## Follow-up at 4545f908

The game stayed on frozen build `index-DASzc4Y8`. Chrome used the same RTX 4090, viewport and resolutions as above. This investigation changed only the benchmark and records. It measured variation on one build. No speedup claim.

**Input correction.** The original benchmark and all runs here use W, A, D and Space. Space triggers a hop. The earlier description called this boost in error. The script does not press Shift. Bot routes, impacts and falls vary.

### Ultra startup and hitches

- In `traceA.json`, idle shader warm-up took 7.66 s and play warm-up took 1.62 s. Another 13.58 s elapsed from carts ready to the first observed running state. Chrome reported an 8.97 s animation frame in that interval. Its recorded animation callback lasted 19 ms.
- The running state can precede a usable driving view. The first Ultra screenshot after the poll already showed 2:19 on the 2:30 clock. Screenshot capture itself can wait for the browser. Do not treat the poll or screenshot as an exact first input time.
- A separate diagnostic run (`probeA.json`) counted WebGPU render pipeline requests between queue submissions. It sampled `onSubmittedWorkDone()` after new requests and at roughly 100 ms intervals otherwise. This adds work. The delay includes browser scheduling and previously queued work. It is not GPU execution time.
- The probe counted 324 requests before carts ready and 28 during the 18 s drive. Four browser frames over 200 ms began 30, 14, 26 and 6 ms after submissions with new pipelines. The frames lasted 375, 371, 214 and 488 ms. Their recorded callbacks lasted 6.5–13.7 ms. Queue completion callbacks for those submissions took 396, 396, 223 and 507 ms. First use of pipelines is a lead. Neither compilation alone nor collisions are proven causes.
- A separate label capture (`labels.json`) recorded 24 new pipeline requests in play. Two browser frames of 109 and 130 ms followed `MeshBasicNodeMaterial` requests. Both involved two color targets. The first also involved a single target. Material IDs are local to a run. The longest recorder gap (399 ms) was the partial first frame. Do not assign every gap to pipeline creation.
- [The Ultra backend](../../src/webgpu/webgpuBackend.js) relies on the first real render to build its two-target and reflection pipelines. A direct scene compile uses different targets. Keep this safeguard. Next, match these material labels to visible objects and Chrome GPU process timings before changing warm-up.

### Low and Medium

The first Low, Medium and High-Lite stalls over 50 ms began 3.11, 3.06 and 3.11 s into the drive. In a WebGL probe, Low stalled at 2.44 s without program links or texture uploads during the first seven seconds. Medium uploaded textures near its 2.53 s stall. Neither linked a new program during that interval.

With controls delayed by 3 s (`probeDelay.json`, 9.5 s window), Low still stalled at 2.33 s for 60.7 ms. Medium peaked at 50.0 ms at 6.20 s. Local input was unnecessary for the Low stall. These tests do not establish a common cause. Repeat on midrange hardware with browser and GPU process tracing before changing either preset.

### Repeat procedure

Run `node scripts/arena-perf-baseline.mjs --dist dist --arenas classicRecord --presets ultra,low,medium,high-lite,high --duration 18000 --out .diag-captures/rave-perf02/repeat.json`. Use separate build and output paths for each candidate. Reverse the order for the second pair. Check bot count, actual tier, backend and canvas dimensions before comparing.

The reverse-order check (`verifyTrace.json`) exposed a timing error. Ultra waited about 9.42 s for the first frame timestamp. Only 8.59 s of frame intervals remained. Exclude this sample from performance comparisons. The script now waits for the first callback before starting the input clock. It reports that initial wait separately in `sample.firstCallbackDelayMs` and retains stalls of five seconds or more.

The benchmark records boot markers, frame gaps over 50 ms and browser long animation frames on the same navigation clock. Filter browser entries from `sample.firstRafMs` through `sample.lastRafMs` for driving analysis. The optional local probes and screenshots are in the ignored capture folder. They are separate from the standard benchmark.

### Verified window

`verifiedWindow.json` used the corrected recorder. Each run recorded 18.01–18.04 s with three bots. All five presets retained the requested tier and backend. No page exceptions, missing game assets or context losses were recorded. DNS and HTTP console errors persisted. GPU load varied across the investigation. Treat this as a diagnostic sample.

| Preset | Play to running (s) | Carts ready to running (s) | First callback wait (ms) | Mean (ms) | 99th percentile (ms) | Worst (ms) | Over 50 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Low | 14.16 | 6.03 | 5 | 4.33 | 8.8 | 75.4 | 1 |
| Medium | 15.16 | 7.54 | 7 | 4.88 | 10.8 | 57.1 | 1 |
| High-Lite | 16.09 | 7.93 | 9 | 5.52 | 14.3 | 75.1 | 2 |
| High | 28.04 | 7.52 | 12 | 7.42 | 17.9 | 71.4 | 2 |
| Ultra | 18.67 | 10.16 | 9948 | 13.16 | 47.7 | 2670.7 | 12 |

The callback wait starts when the recorder arms after the 1.2 s settling period. Ultra's worst interval was the first full frame after that wait. Chrome reported a 2.71 s animation frame with 56 ms of recorded script. The startup problem extends into play. Ultra round counters were unavailable in this sample. Do not infer playable time from the running flag alone.

## December 16 local comparison

Chrome at 1920 × 1080 on an RTX 4090. Each run used three bots and an 18-second drive. The order was Ultra, Low, Medium, High-Lite and High. The first candidate ran before the baseline. The final Ultra run checks the corrected mirror scale. Each row is one sample. The driving window starts after a 1.2-second settling period. The callback wait starts after that period.

| Build | Preset | Play to running (s) | First callback (ms) | 99th percentile (ms) | Worst (ms) |
|---|---|---:|---:|---:|---:|
| index-DkszZhM0 | ultra | 22.23 | 1992 | 28.6 | 596.6 |
| index-DkszZhM0 | low | 12.23 | 4 | 3.7 | 57.1 |
| index-DkszZhM0 | medium | 11.99 | 5 | 7.2 | 46.4 |
| index-DkszZhM0 | high-lite | 13.86 | 4 | 7.2 | 64.2 |
| index-DkszZhM0 | high | 23.93 | 6 | 10.7 | 68 |
| index-D5GQ58fR | ultra | 27.90 | 34 | 10.8 | 67.9 |
| index-D5GQ58fR | low | 11.86 | 3 | 3.7 | 64.3 |
| index-D5GQ58fR | medium | 12.06 | 5 | 7.2 | 49.9 |
| index-D5GQ58fR | high-lite | 11.84 | 5 | 7.2 | 67.8 |
| index-D5GQ58fR | high | 21.96 | 8 | 10.8 | 57.2 |
| index-AX1n5TbN | ultra | 28.55 | 8 | 14.3 | 64.3 |

Local evidence in `.diag-captures/take17/` includes base.json (d18a52e6), next.json (Gemini), and fixed.json (corrected mirror scale and bounded queue wait). No game asset 404s, page exceptions or context losses. External DNS errors remain. The queue wait moves work under the loading screen. A 25-second timeout limits this additional wait. The results cannot establish a midrange performance target.

## Ultra drive after the label merge

Compare ad954ecd (index-D7qy3MQS) with index-BRnxTMAl. Start fresh Chrome for each run. Use 1280 × 720, Cart Rave Solo Hard, Ultra WebGPU. Hold W for six seconds from running. Log animation frame times and WebGPU pipeline creation without video. Local probe and logs are in .diag-captures/stalls/.

| Run order | Navigation to running (s) | First gap (ms) | Worst gap starting 250–900 ms into play (ms) |
| --- | ---: | ---: | ---: |
| Fixed | 29.22 | 161 | 61 |
| Baseline | 28.10 | 168 | 257 |
| Fixed | 28.22 | 171 | 57 |

The baseline requested main and mirror pipelines for Material_tripo_part_0_535 at 335 and 359 ms. The gap started at 369 ms. Earlier baseline drives showed the same sequence. Both fixed runs avoided those late requests. This comparison does not isolate driver compilation time or prove a loading time improvement.

Self-review of src/orchestration/levelOrchestration.js confirmed that the existing hidden play render includes off-screen CartFrame meshes on Cart Rave WebGPU only. The finally block restores culling before play. No extra render, material edits, camera changes or physics changes. The first gap and occasional later spikes remain open. Repeat on midrange hardware before setting a target.

The production build and npm run qa passed (3,093 tests). The separate 10-second recorded Ultra drive with --label passed with no reported errors. Self-review of .diag-captures/drives/run-ETkIez/review.jpg showed normal label crossings, falls and respawns. The 95th percentile was 17.9 ms. A 239 ms gap ended at 4.82 s. The cause of this later gap is unconfirmed.

## Ultra start and respawn investigation

Merge ce9563e9 combines the original CartFrame warmup with GFX-12. Compare index-CgC99txb with index-Se4yzpE2. Use fresh Chrome, WebGPU Ultra, Solo Hard on Cart Rave at 1280 × 720. Record video, hold W from running, and log animation frame gaps above 32 ms and GPUDevice.createRenderPipeline labels. Check 4.0–5.2 seconds and review the fall and respawn. Local logs are under .diag-captures/residual/.

| Build | Start gaps (ms) | Worst gaps at 4.0–5.2 s (ms) | Late CartFrame requests in window |
| --- | --- | --- | --- |
| Merged (b1, b2) | 218, 175 | 50, 282 | 1, 1 |
| Fixed (f1, f2) | 168, 172 | both at or below 32 | 0, 0 |

The stall was intermittent. b2 requested Material_tripo_part_0 at 4580 ms, then stalled at 4586 ms. Extra traces with object names identified the one-target mirror pass on a rebuilt CartFrame. Its shader source matched the earlier warmup. Both final runs also used Chrome tracing. These small samples show that the late requests stopped. They cannot establish a general frame rate improvement.

Codex self-review found that cleanupShatter defers material disposal for two animation frames. An off-screen replacement could miss that interval. In src/entities.js the rebuilt Cart Rave node material frame now bypasses frustum culling through that interval. Only previously culled frames change. Normal culling resumes on the second callback. No camera, simulation, material traversal or quality settings changed. tests/shaderWarmupStall.test.js checks the scope and restoration.

The opening gap remains. Chrome spent 170 ms in a raster flush in one trace. Hiding GO, boost, scores or timer separately did not eliminate the gap. Delaying W alone did not help. Hiding the entire HUD with delayed input removed it in one trial. Codex should isolate individual paint operations before changing the HUD. A separate basket trial still requested graphics after respawn, so it was removed. Other hardware and multiplayer remain untested.

Production build, 38 focused tests and npm run qa (3,102 tests) passed. Codex driving review in .diag-captures/drives/run-ppiLTu passed the label check and showed normal driving, falls and respawns. Its 95th percentile was 21.3 ms. A 511 ms gap ended during a fall at 6.77 s. A 12-second repeat (long.log) showed no late CartFrame requests, an 89 ms gap at 6.91 s and a 136 ms gap at 9.55 s. The 511 ms gap did not repeat. Codex should profile the fall separately before attributing it to a graphics request.

## HUD paint and frame checks

Codex self-review, 18 December 2026. Local only. The timer header and score
barcodes now use repeated solid shapes in src/ui/styles/hud.css. The original
Sundial High opening had a 141 ms Chrome raster flush in a 151.5 ms gap.
Hiding the HUD reduced the gap to 14 ms. Replacing both gradients in the
prototype reduced it to 30 ms. Removing either alone left gaps above 100 ms.
The captured HUD retained its layout at widths of 1920, 1280, 844 and 375 px.
Stripe edges and barcode intensity differ slightly.

Run node scripts/check-frame-gaps.mjs for three seconds per opening. Add
--full for 150 seconds and Play Again. The script checks four carts, the
arena, tier, renderer and 1920 by 1080 buffer. It returns 1 for any interval
above 100 ms. It measures running frame intervals, not GPU execution time.

Local evidence in .diag-captures/room20 (8b2f597e), frame-gaps-apUA55
(178e2e35 plus HUD CSS) and stable21 (traces, replay and report generator).
First-round peak intervals in the first three seconds, in milliseconds.

| Arena | High before | High after | Ultra before | Ultra after |
| --- | ---: | ---: | ---: | ---: |
| Cart Rave | 149.2 | 35.9 | 163.8 | 51.0 |
| Night Shift | 157.0 | 27.2 | 273.4 | 151.3 |
| Storerooms | 114.6 | 326.2 | 115.1 | 103.8 |
| Red Rock Rim | 134.8 | 19.0 | 130.7 | 21.2 |
| Sundial Station | 112.1 | 28.6 | 161.6 | 22.1 |

All 20 rounds completed. All rematch openings stayed below 100 ms.
First-round openings over 100 ms fell from 10 to 3. The full check failed.
Later gaps over 100 ms rose from 9 to 48. The largest was 608.9 ms on
Sundial High. Other graphics checks overlapped this run. Input cycles matched
but events and instrumentation differed. Repeat in isolation before attributing
the increase to this patch. The earlier 138 s stalls did not repeat at that
time in targeted rematch traces. No allocation change had sufficient evidence.

Nine gaps occurred near 145.13 s. On the frozen Sundial High build, forcing
the timer fill from 3.5% to 3% reduced its width from 9 to 7 px at 8 px high.
The rounded fill produced a 105 ms gap. Square ends produced no gap over
40 ms during the width sweep. See [GFX-ROOM](gfx-room-hud.md) for separate
timer and cart work. This matrix excludes those follow-up changes.

The local production build and QA passed with 3161 tests in the shared checkout.
The same Sundial Classic replay from 7d6fdb9f matched all 300 steps before
and after with a longer page load timeout. No first difference. Independent
review, multiplayer and midrange hardware remain open.
