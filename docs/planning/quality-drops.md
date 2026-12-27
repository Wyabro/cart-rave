# Automatic quality changes and Ultra rendering

Measured on a GeForce RTX 4090 in Chrome 159 at 1920 × 1080, DPR 1 unless noted. Three.js r188. The control is `002d4a1a` with the upscaler and immediate Solo fixes. These are local development results.

## How a drop reaches the renderer

1. The game and attract loop sample frame times. The watchdog ignores the entry grace period, frames over 250 ms and windows with fewer than 20 samples. Two bad one-second windows trigger a step when p95 exceeds the larger of 20.5 ms and the selected frame budget plus 8 ms. The cooldown is four seconds.
2. The watchdog changes the session tier, leaving the saved setting alone. An Ultra session stays on WebGPU through High and High-lite. A direct High start uses WebGL.
3. The callback in `main.js` starts `rebuildForQualityChange`. It applies simulation limits, post-processing, buffer size, grading, anisotropy, mirror, extras, per-arena quality and reflection capture. The first draws pay for new shader programs. GPU work can then stall the browser's next animation callback even after the render call returns.

## Measurement

A local Vite observer logged the tier, callback, independent animation clock, renderer duration, draw calls, pipeline and shader creation, visibility, focus and GPU submissions. For forced drops the observer feeds 34 ms samples into the actual watchdog while the round runs. It adds no wait to the frame. Short isolation runs use the same session override and rebuild callback directly. Controls and candidates run serially in fresh Chrome windows. Angles and bot paths vary. Timings include driver and browser scheduling.

The 250 ms heartbeat uses a regular timer so it can report missing animation callbacks. A run with no frames is a stalled sample, never a zero-millisecond frame.

## 1. Quality drops

Night Shift's first Ultra → High draw spent 398 ms in the composer. The following High → High-lite draw took 225 ms and the browser then stopped delivering frames through the end of that short sample. With upscaling disabled the longest gaps were 551 and 2,254 ms. Direct High blocked for 4,336 ms in a WebGL draw.

- Motion blur was the only Ultra-specific output change. Dropping it rebuilt five pipelines.
- Keeping HDR and disabling the deck bake alone left 38 new pipelines and a 1,991 ms gap. Turning off shadows and probes from boot reduced the second drop to five pipelines and 76 ms. Removing the remaining graph and bake changes in the same control gave 11 and 13 ms with zero new pipelines.
- On a live step the blur shader runs its zero-exposure branch. High-lite stops updating moving shadows and probe lighting, restores contact blobs and neutralizes existing bindings. It keeps the current bloom grade and static capture. A manual preset change and arena disposal still release resources. This trades some retained GPU memory and a pass-through draw for stable shaders.

Cart Rave alone still built two physical material variants when it swapped its mirror for the solid deck. At that point a 540 ms gap remained on WebGPU. WebGL linked one program and stalled for 334 ms. Adding the solid vinyl variant to the existing play warm-up brought the direct High peak to 10–12 ms on two retests. The mirror stays visible at High and Ultra.

| Arena and start | Transition | Before | After |
| --- | --- | ---: | ---: |
| Night Shift, WebGPU | Ultra → High | 402 ms | 10.2 ms |
| Night Shift, WebGPU | High → High-lite | >2,576 ms without a new callback | 18.3 ms |
| Night Shift, WebGL | High → High-lite | 4,336 ms draw | 4 ms draw |
| Cart Rave, WebGL | High → High-lite | 11,647 ms draw, 67 links | 4 ms draw, 0 links |

The WebGL controls blocked long enough that the observer could finish before the next browser animation callback. Those rows use measured composer time. Other rows use the longest browser interval crossing the first 2.5 seconds after the change. Timing isn't capped at the end of the window.

## 2. Presentation after the second drop

A foreground Cart Rave game reproduced a multi-second stop on both settings. At 100% the upscaler is available but its resolve does not run. The timer confirmed the page was visible and focused throughout. Animation callbacks and GPU submissions stopped together after the game requested 42 new render pipelines. The timer kept firing. No device loss or crash appeared. The fix in `e7a09cd1` removed the burst and left one already-warmed vinyl pipeline request. The original 13-second stall wasn't reproduced at its full duration. A hidden window isn't required for this failure, and there is no evidence of a separate permanent game-loop halt.

| Fresh Ultra session | Ultra → High | High → High-lite | Worst interval over 15 s after High-lite |
| --- | ---: | ---: | ---: |
| Before, enabled | 909 ms | 5,816 ms | 5,816 ms |
| Before, disabled | 1,038 ms | 7,119 ms | 7,119 ms |
| After, enabled | 39.8 ms | 111.0 ms | 111.0 ms |
| After, disabled | 14.0 ms | 29.5 ms | 258.2 ms |
| After, enabled repeat | 20.0 ms | 33.3 ms | 49.3 ms |
| After, stretched 60% | 17.0 ms | 19.0 ms | 165.0 ms |
| After, upscaled 60% | 27.5 ms | 33.4 ms | 108.8 ms |

The sub-50 ms target is achievable on clean drops. It is not a reliable ceiling. In the 111 ms case, the 500 ms before High-lite already contained five gaps of 50–75 ms. The 258 ms outlier occurred nearly 14 seconds later with no new shader compilation. The traces don't establish its cause.

## 3. First Ultra Render Scale change

On Night Shift the slider event returned immediately. The next change to the output graph built 13 pipelines, including synchronous `TAAU.seed` and `TAAU.resolve`. The first switch cost 133.1 and 161.9 ms. Stretching to 60% took 21.3 ms with no new pipelines. Repeating the upscaled switch cost 30.6–40.8 ms even before the fix.

With `9f4ac594`, the parallel warm-up now includes a single 128 × 72 draw for eligible native-scale Ultra sessions. It restores the native dimensions and render scale before returning. A saved subnative setting already has the upscaler. WebGL and the opt-out skip the draw. The trace moved seed and resolve to asynchronous requests at 3.94–4.08 s after navigation. Eleven other pipeline requests remain on a switch.

- First switch after the change took 39.1 and 40.5 ms, plus 33.6 ms in the isolated experiment.
- GO took 10.216 and 9.928 s before, 10.210 and 10.278 s after. The two-run means differ by +172 ms (1.7%). This sample can't rule out a small loading cost.
- The regression check covers native size restoration on an exception, opt-out and avoiding repeat warm-ups.

## 4. Last Checkout reflection lifetime

The original error did not reproduce. Tested the control in visible Ultra using the actual pause menu and Solo buttons. The observer matched each PMREM (prefiltered environment texture) to its views and bind groups and counted attempts to bind an already destroyed texture. Each row includes four game entries and three returns to the menu.

| Run | PMREMs seen | Destroyed | Binds after destroy | Validation errors |
| --- | ---: | ---: | ---: | ---: |
| Control, same arena | 6 | 0 | 0 | 0 |
| Control, forced High-lite after reentry | 5 | 1 | 0 | 0 |
| Control, browse Sundial then return each time | 19 | 12 | 0 | 0 |
| Fixed build, same arena | 7 | 0 | 0 | 0 |

Same-arena reentry reuses the capture. The two disposal controls also stayed clean. There is insufficient evidence for a new change to `setArenaEnvironment`. See [earlier desktop results](performance-26.md) for a separate Storerooms texture lifetime fix.

## 5. Upscaler GPU time

Used `scripts/motion-blur-review.mjs` with `--timing=scale --scale=60` in Night Shift Ultra on WebGPU. One run per size alternating full, upscaled and stretched blocks. The tool filters startup, respawns and camera transitions and uses Three's GPU timestamp queries. No errors were reported. Each cell shows median / p95 GPU milliseconds, followed by frame count.

| Output | Native 100% | Stretched 60% | Upscaled 60% |
| --- | ---: | ---: | ---: |
| 2560 × 1440 | 3.824 / 6.148 (417) | 3.431 / 5.958 (432) | 3.479 / 6.316 (384) |
| 3840 × 2160 | 4.754 / 6.739 (415) | 3.597 / 5.173 (432) | 4.044 / 7.728 (404) |

Median GPU time dropped 9.0% at 1440p and 14.9% at 4K against native. Reconstruction cost 0.048 and 0.447 ms over stretching at the median. The difference at 1440p is small enough that a single run cannot reliably distinguish it from noise. At both sizes the upscaled p95 exceeded native. These are GPU times, not full frame intervals or a claim about every arena.

The timing tool's first upscaled switch took 64 and 88 ms of wall time respectively, including a resize, a drawn frame and a GPU timer readback. The corresponding stretch switches took 63 and 71 ms. The 1080p live-slider results above are measured separately.

## High and Ultra in normal play

Two pairs of 12-second Cart Rave runs with three hard bots and a scripted drive. The second pair ran in reverse order. Used `scripts/arena-perf-baseline.mjs` with the preset locked at 1080p. Each entry shows the first and second run. Timing is in milliseconds except for Solo to GO. Calls include all rendering passes.

| Build and renderer | Mean frame | p95 | Longest | Mean draw calls | Solo to GO (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before High WebGL | 3.97 / 3.77 | 7.1 / 7.0 | 25.0 / 25.1 | 300 / 304 | 8.649 / 8.631 |
| After High WebGL | 4.28 / 3.80 | 7.2 / 7.1 | 39.2 / 25.0 | 366 / 324 | 8.947 / 8.751 |
| Before Ultra WebGPU | 6.84 / 4.56 | 10.8 / 7.2 | 253.5 / 146.4 | 287 / 292 | 10.627 / 10.452 |
| After Ultra WebGPU | 4.56 / 4.55 | 7.2 / 7.2 | 157.2 / 150.1 | 291 / 295 | 10.593 / 10.400 |

High used more calls on the scripted drives. A separate check seeded randomness and held the camera at three identical angles on both builds. Median draw calls were 705 → 697, 560 → 554 and 590 → 608. This did not reproduce a consistent increase at fixed camera positions. Differences in the live paths and effects remain possible. Direct High took 120–298 ms longer to reach GO in the two driven pairs. The two fixed-camera runs went the other way (10.814 → 10.375 s from navigation). These small samples cannot establish unchanged loading time.

Ultra still had 150–157 ms spikes in locked play. The control also had them. No automatic tier change occurred in those drives. The [first turn follow-up](#locked-ultra-first-turn) traces them to the stage gear. All eight drives had zero page, console, missing-asset and context-loss errors. The separate Ultra drive review included a fall, respawn and return to play.

## Verification and integration

- Local branch `codex/quality31` contains the [immediate Solo work](performance-26.md#immediate-solo-on-high) and both changes above. It is based on `78690614`. No merge, push or deployment.
- Build and size check passed with 19 bytes below the initial bundle ceiling. The six probe grids share a bounds helper to keep all original values within budget. Typecheck, full QA (4,651 tests in 436 files) and all four replay fixtures passed. The packaged Electron checks passed for display settings, restart, Solo focus, minimization, fullscreen and mute.
- The newer local `cart-clash` at `220bf4ac` was not part of these runs. A read-only patch check found overlapping changes in `src/graphics/warmComposer.js` and `src/orchestration/levelOrchestration.js`. Preserve its render-target restoration and cold-compile completion guards along with this branch's shader scheduling, stage listener and solid-floor warm-up when integrating. That branch also has a separate capture-eligibility change. Rerun loading and drop tests on the combined build.
- The parent checkout's `.diag-captures/perf26/` holds the local probes (`b31.mjs`, `p31.mjs`, `tr31.mjs`, `locked31.mjs`), raw `p31-*.json` traces, `pre31*.json` and `post31*.json`, build, QA and desktop logs. The quality worktree's `.diag-captures/` holds the `timing-1440` and `timing-4k` reports and `drives/run-F5DqdF`.

## Locked Ultra first turn

**PERF-32** investigated the three remaining 150–157 ms stalls in Cart Rave on `06e40403`. The game used the Ultra preset on an RTX 4090 with Chrome 159, WebGPU and Three.js r188 at 1920 × 1080. All runs used fresh browser sessions and serial GPU measurements.

### Cause and change

The first turn brings the stage into view. The case, speaker and headphone meshes had loaded before GO. Their main-camera shader variants had never drawn. The WebGPU warm-up included direct children of `classicMainStageGroup`, but each of those meshes sits inside a second group. Three tests each mesh against the camera independently. Turning off culling on a parent group still skips a mesh outside the camera view.

The fix includes the second level of stage children in the existing hidden play draw. The parallel compiler receives those three variants alongside the other materials. The existing cleanup restores culling before gameplay. This adds no extra render, timer, model download or wait for the gear. Menu loading, WebGL, scene geometry and post-processing are unchanged.

### How the cause was isolated

1. Steering reproduced three delayed frames even with the preset locked. The first began before the first hop input. In one repeat the second and third shifted to 5.53 and 5.74 seconds after GO.
2. In each control drive, those intervals lined up with three synchronous WebGPU pipeline requests for the case, speaker and headphones. The first control had gaps of 168, 154 and 161 ms. Browser tracing produced larger stalls, so the heavier capture is excluded from the comparisons.
3. With the change, all three requests were asynchronous, 7.85–8.00 seconds before GO. The three paired runs recorded zero new stage pipelines during gameplay. In the shader comparison both builds drew all three materials after GO. Their vertex and fragment shader sources, buffer layouts, primitive state, depth state and render targets matched byte for byte.

### Scripted drives

| Run | Peak frame before → after | Frames over 50 ms | Solo to GO before → after |
| --- | ---: | ---: | ---: |
| Pipeline trace, 9.8 s | 167.8 → 42.9 ms | 3 → 0 | 11.125 → 11.121 s |
| Shader comparison, 12.5 s | 171.4 → 25.0 ms | 3 → 0 | 10.805 → 10.761 s |
| Pipeline trace, 12.5 s, fixed first | 164.3 → 35.7 ms | 3 → 0 | 11.687 → 10.924 s |
| Standard benchmark, 12 s | 221.5 → 32.2 ms | 3 → 0 | 11.595 → 11.731 s |
| Standard benchmark, 12 s, fixed first | 189.3 → 32.1 ms | 3 → 0 | 10.891 → 10.760 s |

Across five pairs the median worst frame fell from **171.4 to 32.2 ms**. All 15 frames over 50 ms disappeared in these runs. The median Solo-to-GO time changed from 11.125 to 10.924 s. In the two uninstrumented pairs the fixed build took 136 ms longer in one order and 132 ms less in the other, a mean increase of about 2 ms. There is no consistent loading penalty in this sample. A few milliseconds of variation are below what this comparison can establish.

The uninstrumented runs measured p95 frame time of 10.7 → 7.2 ms in both orders. Average draw calls were 274 → 302 and 286 → 312. Peak calls were 733 in all four runs. Camera and bot paths varied. The change adds no live draw pass. It only affects meshes present during warm-up, so a delayed stage model that arrives after the hidden draw remains untested. Other arenas and long matches may have different spikes.

### High and desktop scope

The settled High menu had a worst gap of 125 → 124 ms. The menu became usable in 716 → 726 ms, and the world was ready in 5.701 → 5.363 s. Solo from the settled menu took 7.268 → 7.024 s. The same 12 WebGL warnings about invalid programs appeared in both settled-menu runs and were absent from the immediate starts.

In five alternating pairs of immediate High starts the median menu-ready time was 706 → 678 ms, and median Solo to GO was 8.956 → 8.896 s. The largest individual gap in each load was noisy. The median of those peaks rose from 219 to 283 ms, with ranges of 155–457 and 206–422 ms. The overall play shader phase took a median 2.257 → 2.248 s. A separate timing marker immediately before the stage traversal confirmed that High uses WebGL and skips the new condition. In this pair the worst gaps (293 and 286 ms) both finished about 1.39 s before the traversal. The earlier High loading variation remains unresolved.

The behavior test failed for the GLB kit and its fallback on the control. It now checks that both types of nested gear draw with culling disabled while an unrelated mesh keeps its own setting, and that culling is restored. All 4,653 tests, four replays, typecheck, build, bundle-size check and the Ultra drive capture passed. The change was measured on top of `codex/quality31`, separate from newer changes on `cart-clash`. These are Chrome measurements. The packaged Electron smoke tests in the earlier report apply to the preceding build.

Local evidence in the parent checkout's `.diag-captures/perf26/` includes the interactive `ultra32.html`, `trace32.mjs`, `shader32.mjs`, `old32*.json`, `fix32*.json`, `raw32*.json`, `m32*.json`, `q32*.json` and `qa32all.log`. The benchmark command was `node scripts/arena-perf-baseline.mjs --dist dist --arenas classicRecord --presets ultra --duration 12000 --out ../raw32fix.json`.

## Every automatic step

**PERF-35** continues PERF-31, which protected Ultra → High → High-lite. Measured on `dfb3944c` in Chrome on the same RTX 4090 at 1920 × 1080, with fresh browser profiles. Other agents were using the PC, so shader counts are the firm evidence and single timings are rough.

### What was left

The drop from High-lite to Medium still removed the shadow light, probe grid and light map. Cart Rave built 44 pipelines and froze for 854 and 1,018 ms on Ultra. On High it froze for 17.0 and 18.8 s across two cold starts. Night Shift, Storerooms and Sundial built 38–47 pipelines on Ultra, and Red Rock Rim built 18. The Last Checkout has no before run. Low also moved tone mapping into every material by leaving the composer.

Cart materials had a second problem. A cart knocked out after a drop is rebuilt, and the new materials took their paint finish from the current tier. The first KO after a drop compiled two cart shaders and froze High for 609 and 1,551 ms.

### Change

`rebuildForQualityChange({ live: true })` marks an automatic step. During one:

- Lights, shadow bindings, light maps, the bloom order, the WebGPU output graph and the composer path stay as loaded. Uniforms fade the disabled features. Moving shadows and probes stop updating.
- The WebGL ambient occlusion and haze passes pause instead of being disposed. Arena mirrors in Night Shift, Storerooms and The Last Checkout still go away on a drop.
- A step back up restores only what this arena loaded with. Those three mirrors return at the next arena load.
- `getMaterialQualityTier()` keeps rebuilt carts on the finish that the session started with.

The next covered warm-up runs the full rebuild before the countdown. A settings change still applies everything at once.

### Results

| Case | Before | After |
| --- | ---: | ---: |
| Pipelines at High-lite → Medium, Ultra | 18–47 | 0 |
| Programs linked at High-lite → Medium, High | 13–14 | 1 (FXAA) |
| Cart Rave Ultra, longest frame at that step | 854–1,018 ms | 13 ms |
| Cart Rave High, longest frame at that step | 17.0–18.8 s | 36–52 ms |

The first pass over six arenas had several long frames with no new shaders. Repeating Night Shift and Sundial twice on both presets gave 27 of 28 steps under 50 ms. The other took 116 ms, also with no new shaders. Climbing back to High built at most two pipelines.

### Costs and limits

- Keeping lights and the composer means Medium and Low save less GPU time until the next arena load. Storerooms keeps all eight ceiling spots. Resolution, multisampling, mirrors, moving shadows and crowd reductions still apply. The saving on a weaker GPU is unmeasured.
- Replaying the same arena after a drop to Low rebuilds shaders behind the loading screen. One Ultra run stalled for 3.6 s there, about 2.6 s before the countdown.
- The packaged Electron game was not tested with this change.

The probes are `b.mjs`, `p.mjs`, `p2.mjs` and `first.mjs` with `r-*.json` traces in the `quality-freeze` worktree under `.diag-captures/drop/`.
