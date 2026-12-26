# Cart Clash performance QA · 26 December 2026

**The biggest improvement is the first playable frame.** Staff Refreshments used to freeze for 8.65 seconds after GO. Its worst gap in the first four seconds of driving fell to 20.5 ms. Players now wait about 2.9 seconds longer before GO in that match. Low also reached GO a median 3.08 seconds sooner across all six arenas.

| Area | Result on this PC |
| --- | --- |
| Windows launch | First content in about 0.6 s. The first launch includes the studio splash. |
| Arena driving | All 30 arena and preset combinations passed. Six extra Low runs confirmed faster loading. |
| Full rounds | Ten minutes, including Play Again on two arenas. One 50.9 ms frame. No frame over 100 ms. |
| Campaign | All 21 High cases passed. All 18 handoffs reached the expected arena and accepted input. |
| Follow-up | [Cold High menu](#cold-high-menu-follow-up) covers the two 1.6 s stalls. [Arena construction](#arena-construction-follow-up) covers the next 270 ms hitch. [High menu frame pacing](#high-menu-frame-pacing) tracks the remaining gaps through GO. |
| Direct entry | [Immediate Solo on High](#immediate-solo-on-high) checks the shader bursts after cart creation and the first reflection with the new stage gear. |

The local interactive results are in `.diag-captures/perf26/index.html`. The tables below retain the results if local captures are removed.

## Startup and menu navigation

The Windows package ran from an isolated profile at a 1283×724 drawing buffer. The first two rows use the default High preset on Sundial Station. The second launch reuses that profile. The third uses a fresh profile and forces Ultra. The menu chip still read High under the test override. The gameplay renderer reported WebGPU.

| Windows package | First content | Splash gone | Start to countdown | Start to GO | Driving P99 | Driving max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High, first launch | 0.60 s | 3.54 s | 3.79 s | 7.39 s | 6.6 ms | 11.9 ms |
| High, relaunch | 0.51 s | 1.22 s | 3.67 s | 7.27 s | 7.0 ms | 17.7 ms |
| Ultra, first Cup match | 0.59 s | 3.34 s | 27.70 s | 31.30 s | 9.2 ms | 14.5 ms |

- The Cup case played all 34 shots. Opening took 75.005 seconds and Expression took 20.035. The longest interval during Opening was 144.6 ms. Start is the first match button in the break room. The 31.30 seconds include 20.05 seconds of Principle, which peaked at 7.7 ms. Its cut to GO took 6.70 seconds. A separate run skipped the opening pair and also passed.
- Each package run measured 12 seconds of play with actual input. The cart moved at least 64 m. All three runs reported zero errors. Warnings included canceled preloads, a WebGL shader warning and a missing UV attribute in Ultra. The loading animation can still pause. I measured 541 ms on fresh High and 1.74 seconds during Ultra scene preparation.
- The existing startup size check failed on the r188 control at 1,463,210 raw bytes. The first integrated build also failed at 1,463,834. I deferred the visual and network test hooks behind their URL flags. Build `CGnWHuj9` passed at 1,459,732 bytes across 42 initial files, just 589 bytes below the existing ceiling. The base budget and tolerance stayed fixed. This is a small saving and leaves little headroom.

### Opening the locker, training and returning to Solo

I paused the background title, cart and arena while full-screen panels cover them. The regular menu now finishes shader preparation if an arena was already being built. Starting a film still cancels that work. A new cart preview compiles its programs asynchronously before the first draw of the complete model.

| Action | Earlier High | Final High | Earlier Low | Final Low |
| --- | ---: | ---: | ---: | ---: |
| Open Customize | 1.72 s | 0.21 s | 1.54 s | 0.14 s |
| Return to menu | 0.29 s | 0.27 s | 1.51 s | 0.21 s |
| Training ready | 5.55 s | 4.20 s | 3.41 s | 3.41 s |
| First Solo start to GO | 9.63 s | 9.04 s | 8.33 s | 6.53 s |
| Second Solo start to GO | 6.96 s | 6.89 s | 6.10 s | 6.09 s |

These are single samples. The earlier High run predates the panel change. The Low comparison starts at `5dbabc11`. I added a trip through Challenges inside the locker for the later High run and both Low runs. Opening time measures the panel appearing, not the fully rendered cart.

- The earlier High Settings screen hid 494 title clears, 494 cart clears and 1,380 game clears in 2.4 seconds. Training hid 403 menu cart clears and 1,120 game clears in 1.96 seconds. Both final samples recorded zero background clears there. The menu resumed drawing on return.
- The first attempt at suspending work caused an 11.37-second frozen frame on exit from Customize. Finishing in-flight preparation brought the exit frame down to 182 ms. **At the end of PERF-26, High could still freeze while the locker was open.** A trace split a 3.24-second pause into 1.64 seconds capturing reflections and 1.59 seconds drawing the arena. I let the browser paint and process input in between, so a Cup click can also cancel the next draw. The follow-up showed two separate delays of 1.64 and 1.61 seconds. Total preparation time barely changed. Low peaked at 102 ms inside the locker.
- Pause, resume, exit and reentry all worked. The cart moved after each start and resume. Four player labels appeared during each match and all cleared on exit. A separate delayed-import test confirmed the camera and network hooks were ready on the first ready signal, even when their chunks arrived 450 ms late.

## Cold High menu follow-up

**PERF-27. The two 1.6 s stalls are gone in the tested High runs.** Cart Rave became ready about three seconds sooner. The first drive started another two seconds sooner after clicking Solo. The local timeline at `.diag-captures/perf26/cold-menu.html` compares three matched routes. Each orange interval shows a frame gap over 50 ms.

| Fresh High session | Original | Updated |
| --- | ---: | ---: |
| Menu buttons available | 1.06 s | 1.12 s |
| Arena backdrop ready | 8.49 s | 5.52 s |
| Biggest gap from menu buttons to Solo click | 1,695 ms | 270 ms |
| Last two gaps in backdrop preparation | 1,695 / 1,607 ms | 156 / 80 ms |
| Solo click to carts ready | 3.44 s | 1.09 s |
| Biggest gap from Solo click to GO | 2,575 ms | 127 ms |
| Solo click to GO | 9.35 s | 7.00 s |
| Launch to first drive, menu route | 19.95 s | 14.61 s |
| Launch to first drive, via Customize | 20.47 s | 15.41 s |
| Launch to first drive, immediate Solo | 16.31 s | 10.43 s |

The first eight rows use the same menu run. Reversing the run order gave **8.49 → 5.51 s** to the backdrop, **1,669 → 264 ms** for the worst menu gap, and **19.74 → 14.67 s** to driving. With Customize open, the two big gaps fell from **1,681 / 1,632 ms** to **153 / 78 ms**. Clicking Solo immediately bypasses the idle backdrop. Its longest loading gap fell from **4,526 ms** to **280 ms** and measured **327 ms** on repeat. The flyover and countdown still took about 2.0 and 3.6 seconds.

### Where the time went

- **Reflections.** Hiding five spotlights and two billboard lamps changed the light count. The driver compiled another set of surface shaders during both the first environment capture and the first full draw. The floor mirror now mutes the excluded lights for its draw and restores their live intensity in a cleanup block. It still renders the scene at the same resolution and cadence.
- **Shader submission.** The initial High warm-up submits about four new scene programs per frame and lets their compilation overlap. It prepares the visor before the arena queue, reuses the room's reflection conversion shaders and compiles the enabled full-screen passes with the correct geometry and render targets. Three clears a deleted program's handle, so readiness polling can skip the synchronous driver query that used to check it.
- **Starting Solo.** The hidden menu used to render newly spawned carts before their shaders finished compiling. The menu now holds its last frame under the loading overlay. The normal game warm-up, camera moves and countdown still run.

### Checks and limits

Fresh Chrome 159 processes on Windows, RTX 4090, ANGLE D3D11, 1920 × 1080, High at 100% render scale. These are local production bundles with the prior game's code at `37172cca`. A new browser profile does not clear system or driver caches. The menu route waits two seconds after backdrop readiness before selecting Solo. The Customize route opens the locker two seconds after the buttons appear. The timing runs record animation callbacks, loading marks and actual input. Separate diagnostic runs inspect driver calls. Local evidence is under `.diag-captures/perf26/` in `ctrl-menu*.json`, `new-menu*.json`, `ctrl-custom1.json`, `new-custom1.json`, `old-quick.json`, `new-quick*.json` and `cold-finalpair.json`.

I compared the old and new reflection draws at identical camera, cart and light positions twice in the menu and twice while driving. Across four 512 × 512 HDR buffers, 31 of 3,145,728 RGB samples differed. The maximum absolute difference was 0.0000153, within repeat-draw variation. No nonfinite samples or leaked light state appeared. A separate 10-second drive showed the crowd, floor, lighting, spill effects and respawns with High active throughout.

Two 15-second High driving runs per build gave 7.1 / 7.1 ms at the 95th percentile originally and 7.1 / 7.2 ms after. Both builds measured 7.2 ms at the 99th percentile. Average rates were lower in the updated samples (254 and 244 FPS versus 262 and 259). The bot encounters and visible geometry varied. These short runs cannot establish equal GPU cost, particularly on integrated graphics.

I also timed both mirror draws within the same frames, alternating their order. In two 48-pair driving samples the median per-pair GPU difference was 0.000 and +0.008 ms. The two menu samples gave +0.013 and +0.020 ms. The diagnostic deliberately includes the old shader variants and had timing outliers, including a 1.38 s old-path draw. Use these medians only to gauge typical mirror cost. See `cold-gpu.json` for the raw pairs.

**Navigation and input.** The extended route opened Customize, Challenges, graphics settings and training, then entered Solo, paused, resumed, quit and entered again. One endpoint-only measurement found the cart back at its start after 3.6 seconds. A rerun sampled position every 65 ms and confirmed movement up to 34.0 m on the first drive, 19.4 m after resume and 33.6 m on reentry. The first run did not record enough positions to establish why the endpoints matched.

Starting Solo while the idle shaders were linking also reached GO and accepted input. That run had a 331 ms gap before the click and a 175 ms maximum during loading. The cart moved 24.5 m. On High the five other arenas each completed a six-second driving check with zero reported errors. The longest driving frame across those five checks was 28.6 ms. Cart Rave also completed short Low and Ultra checks with zero reported errors.

**At the end of PERF-27**, arena construction could hold a frame for roughly 270 ms before the shader batches started. The separate training screen still took about 4.3 seconds to open. These results cover the local browser build. Packaged Electron and lower-end hardware need separate measurements for this follow-up.

## Arena construction follow-up

**PERF-28. Cart Rave's 273 ms cold High hitch fell to 149 ms.** The longest gap anywhere between the buttons appearing and starting Solo fell to 169 ms. Both figures are medians of three fresh launches per build.

Chrome spent 265 ms in one GPU process task finishing 2D canvas work, including five graphics pipeline compilations. The longest overlapping renderer main thread task was 6.8 ms. Three canvases now request CPU backing with `willReadFrequently` when drawing the deck record, speaker inset and pit-wall normal map once. The longest GPU task in that interval measured 110 ms in the follow-up trace. The GPU still renders the same textures at full size. Drawing commands, shaders, scene content, load gates and countdown timing are unchanged.

| High, Cart Rave | PERF-27 | PERF-28 |
| --- | ---: | ---: |
| Construction hitch, three menu runs | 263 / 273 / 301 ms | 152 / 149 / 147 ms |
| Worst menu gap, three runs | 263 / 273 / 301 ms | 178 / 160 / 169 ms |
| World initialization to shader start, median | 922 ms | 811 ms |
| Launch to backdrop ready, median | 5.81 s | 5.55 s |
| Solo click to GO after menu, median | 7.30 s | 7.09 s |
| Launch to GO after menu, median | 15.19 s | 14.76 s |
| Launch to GO via Customize, one pair | 15.43 s | 15.36 s |
| Immediate Solo click to GO, median | 9.37 s | 9.18 s |
| Launch to GO with immediate Solo, median | 11.30 s | 10.35 s |

**Where stalls remain.** The first gap during shader preparation grew from about 90 to 160 ms. The longest gap across that whole phase changed from 165 to 160 ms at the median. One instrumented trace also saw a later 358 ms gap that did not repeat in the three normal menu runs. With Customize open, the construction gap fell from 269 to 148 ms. The biggest loading gap on immediate Solo went from 276 to 225 ms at the median. That route bypasses idle preparation.

**Load time varied.** The first menu pair was 14 ms slower to backdrop and 264 ms slower to GO. The other two pairs were faster. Immediate Solo launch to GO ranged from 10.31–12.44 s before and 10.30–11.72 s after. No extra wait was added. These samples support a smaller hitch without a consistent load penalty. The exact time saved will vary.

**Visual check.** Replayed the same canvas drawing operations with both backing choices and swapped the textures in the same frame. Across four 1920 × 1080 views, the largest mean absolute difference was 0.0079 on a 0–255 scale per RGBA channel. Some edge pixels differed slightly. The local slider at `.diag-captures/perf26/arena28-results.html` compares the menu, booth, record and pit wall.

**Method and verification.** Used the production builds at `1c9e5d15` and PERF-28 on the RTX 4090, headless Chrome 159, High at full scale. Each run started a new browser profile. System and driver caches stayed intact. Swapped build order between runs. The menu route waits two seconds after backdrop readiness before opening Solo. Each of the 14 launches reached gameplay and drove at least 33 m without reported errors. The separate 15-second High drive recorded a 10.7 ms p95 and 25 ms maximum frame. Build, size, typecheck, drive review and all four replay fixtures passed. Two tests timed out under load on the first QA run. All 4,561 tests passed with eight workers and unchanged timeouts.

Local evidence in `.diag-captures/perf26/` includes `ref28m1–3` and `end28m1–3`, `ref28c2` and `end28c`, `ref28q2–4` and `end28q`, `end28q3–4`, the `p28base` and `final28trace` traces, `final28pair.json` and `drive28.json`.

## High menu frame pacing

**PERF-29.** The local report at `.diag-captures/perf26/cold-high29.html` includes a slider for six matched views and a timeline of every gap of at least 50 ms from the menu buttons through the first GO.

**The recurring gaps got shorter. Intermittent shader stalls remain.** Three paired normal launches on an RTX 4090 used fresh Chrome 159 profiles, 1920 × 1080, High, WebGL and full render scale. System driver caches remained in place. Each run waited two seconds after the backdrop was ready, pressed Solo and drove for 3.6 seconds. The second pair reversed build order. Both builds used the same source revision (`9be9ff3a`) apart from PERF-29.

| Median across three launches per build | Before | After |
| --- | ---: | ---: |
| Arena setup through start of shader preparation | 794 ms | 675 ms |
| Longest frame gap during setup | 152 ms | 107 ms |
| Longest gap in the first 200 ms of shader preparation | 163 ms | 103 ms |
| Longest gap starting in the last 300 ms before backdrop readiness | 159 ms | 47 ms |
| Longest gap after readiness until Solo | 56 ms | 101 ms |
| Menu gaps of 100 ms or more | 7 | 4 |
| Total menu frame time beyond 50 ms per frame | 856 ms | 456 ms |
| Worst gap anywhere in the menu | 210 ms | 213 ms |
| Launch to backdrop ready | 5.597 s | 5.544 s |
| Solo to GO | 7.039 s | 7.092 s |
| Worst gap from Solo to GO | 107 ms | 140 ms |
| Launch to GO | 14.736 s | 14.800 s |

Menu measurements start when the buttons become available. Each interval between animation frames contributes only its time above 50 ms to the cumulative figure. That total fell 47%. The worst menu gaps were 359, 158 and 210 ms before and 213, 268 and 106 ms after. Some work still lands on the first live frames. The 64 ms difference in median time to GO falls within run-to-run variation. These measurements cannot establish zero loading cost.

One pair opened Customize during warm-up. The worst menu gap fell from 258 to 241 ms and launch to GO rose from 15.558 to 15.842 s. One immediate Solo pair reached GO in 10.965 and 10.701 s, but its largest loading gap grew from 451 to 666 ms. All ten runs drove more than 33 m with no reported errors.

### Repeat checks under heavier load

Two more normal pairs ran in a slower session. Time to GO fell from 19.387 to 16.754 s and 20.882 to 17.864 s. The worst menu gaps fell from 353 to 311 ms and 416 to 172 ms. The extra immediate Solo pair went the other way. GO took 12.202 s before and 12.687 s after. Its worst loading gap rose from 353 to 474 ms. All six extra runs drove more than 33 m without errors.

| Median across all five normal launches per build | Before | After |
| --- | ---: | ---: |
| Longest setup gap | 165 ms | 107 ms |
| Worst menu gap | 353 ms | 213 ms |
| Menu gaps of 100 ms or more | 7 | 5 |
| Total menu frame time beyond 50 ms per frame | 914 ms | 506 ms |
| Longest gap after readiness until Solo | 63 ms | 103 ms |
| Worst gap from Solo to GO | 108 ms | 160 ms |
| Launch to backdrop ready | 5.827 s | 5.612 s |
| Solo to GO | 7.139 s | 7.155 s |
| Launch to GO | 15.068 s | 14.942 s |

The two slower pairs change the worst-frame and launch-time medians substantially. The repeatable gains are shorter setup gaps and less cumulative menu stutter. Immediate Solo still needs work. The local comparison page covers the first ten runs.

Traces showed main-thread waits when checking linked shader programs and preparing canvas textures. Trial delays between batches either left a 201 ms gap or pushed backdrop readiness to 5.67–6.11 s. Those delays were discarded.

Build, startup size, typecheck, 4,575 tests, project health checks and four replay fixtures passed in the isolated worktree.

### What changed on High

- The neutral room used for lighting links its shaders in parallel before drawing. The renderer restores the original target, cube face and mip level before waiting. It keeps the normal bake and has a fallback without parallel linking.
- The record mirror now grows its render target in place. This keeps its linked program, texture and visibility. The final color pass prepares the same tone-mapping and color-space settings as the live frame.
- Selected static textures for the booth, shaft, sky, cart and effects use CPU-backed drawing on High. The shared builders can also run outside Cart Rave. The original vinyl surface, label and booth scrim stay on their previous paths. Canvas uploads use existing shader preparation frames. They add no new loading gate.
- The renderer resolves linked programs' uniform and attribute locations before the first reflection draw. It also populates Sundial's lighting cache without drawing a disposable quad. A second lookup reused the same prefiltered environment texture.
- Arena reflection capture now loads in the existing game boot chunk. The initial JavaScript set fell from 1,460,864 to 1,459,690 bytes with the existing size limit.

### Visual and gameplay checks

The High mirror reached 512 × 512. All six matched 1920 × 1080 views retained the original dimensions, geometry, materials and postprocessing. Drawing the same texture commands on CPU and GPU produced small rasterization differences. The largest mean absolute change was 0.0503 per RGBA channel on a 0–255 scale, in the booth close-up. No drop in detail was visible in the comparison.

The separate High driving checks covered Cart Rave and Sundial Station for 12 seconds each. Both recorded a 7.2 ms p95 frame time, a 35.7 ms maximum, and zero reported errors. The ten-second Cart Rave drive review also completed without errors.

## Immediate Solo on High

**PERF-30.** The new stage equipment changed the baseline after PERF-29. Both sides of this comparison include the same equipment and sound updates from `b5616042`. Earlier captures of the 474 and 666 ms gaps used the previous stage.

### Results on this PC

The worst loading gap shrank in all five immediate pairs. Control peaks were 868, 856, 830, 900 and 1,012 ms. Updated peaks were 161, 173, 215, 173 and 136 ms. The first two seconds of play shader preparation still vary. In that window, the largest gap across all five runs fell from 626 to 215 ms, while the median peak rose from 89 to 126 ms.

| Median | Immediate Solo before | After | Settled menu before | After |
| --- | ---: | ---: | ---: | ---: |
| Paired launches | 5 | 5 | 3 | 3 |
| Buttons available | 1.101 s | 1.109 s | 1.066 s | 1.087 s |
| Worst gap before buttons | 78 ms | 72 ms | 87 ms | 85 ms |
| Worst menu gap | 16 ms | 17 ms | 922 ms | 184 ms |
| Backdrop ready before Solo | — | — | 6.554 s | 5.732 s |
| Worst gap from Solo to GO | 868 ms | 173 ms | 155 ms | 155 ms |
| Loading gaps of 100 ms or more | 5 | 4 | 2 | 2 |
| Cumulative loading time above 50 ms per frame | 1,417 ms | 578 ms | 236 ms | 231 ms |
| Solo to GO | 9.960 s | 8.954 s | 7.247 s | 7.181 s |
| Launch to GO | 11.149 s | 10.266 s | 16.057 s | 15.082 s |
| Worst frame gap during first drive | 25 ms | 27 ms | 32 ms | 33 ms |

All five immediate starts reached GO sooner. Across the eight pairs above, the internal menu-ready mark stayed at a median 667 ms. The small differences in button availability sit within the observed launch variation. The settled menu's cumulative time above 50 ms per frame fell from 1,296 to 600 ms. No extra delay or minimum display time was added.

### What held up loading

- Cart creation queued the same shader work as a live slot edit. One trace caught 83 program links in that timer, bypassing the loader's batches. Initial slots now get their materials immediately and use the existing pre-round compile. Edits after spawn still use the timer.
- The first texture filtering limit query waited 113–150 ms behind queued WebGL work. High reads and caches the same hardware limit alongside the other renderer capability checks.
- The slowest cart programs were near the end of the shader list. Direct High play now submits materials with clearcoat first. The scene graph, draw order, quality settings and idle menu order stay the same.
- The stage can replace its temporary props after shader preparation starts. In a diagnostic run the first reflection waited 257, 259 and 247 ms for the cases, headphones and speakers. The loader now listens for that swap during the cold compile and links the new materials against the arena lights as they arrive. It skips disposed props, removes the listener on exit and never waits for a model download. A late or failed download retains the existing stage behavior.

### Timing method

Fresh Chrome 159 profiles on the RTX 4090 used full-scale 1920 × 1080 High WebGL. Driver caches stayed in place. Build order alternated. The immediate route clicked through both Solo buttons at the first opportunity. The settled route waited two seconds after backdrop readiness. A separate pair opened Solo during idle shader preparation. Every launch held W for 3.6 seconds after GO. The local comparison at `.diag-captures/perf26/solo-high30.html` includes individual gaps and timings.

Frame gaps measure time between animation callbacks. The loading interval starts at the Solo click and ends at the first observed running frame with the overlay clear. Cumulative time above 50 ms counts only the part of each gap beyond 50 ms. Timing runs had no shader instrumentation. Separate diagnostic runs captured the WebGL calls.

Opening Solo during idle shader preparation reduced the worst loading gap from 290 to 242 ms and time from Solo to GO from 9.317 to 8.818 s in one additional pair. All 18 timing launches reached play, moved over 33 m and reported no page errors or failed assets. Each settled-menu run on both builds still logged 12 `GL_INVALID_VALUE` program queries after the backdrop appeared. They were also present in the earlier PERF-29 captures and absent from the immediate Solo runs.

### Shader parity and driving

The first comparison with randomized opponents found two additional programs on the updated run. With a matched random seed, both builds linked the same 126 distinct vertex and fragment shader pairs and drew with the same 124. The hashes cover actual WebGL shader sources. Both captured the same four carts, four speakers, four flight cases, headphones, texture dimensions, 512 × 512 mirror, exposure, tone mapping and full-resolution canvas. The seed and shader hooks applied only to the visual checks.

The ten-second visual review showed a fall, respawn, impact and driving on the record. In a separate pair of 12-second High drives, p95 frame time went from 7.2 to 10.6 ms, p99 held at 10.8 ms and the maximum went from 35.7 to 42.8 ms. Neither reported errors. The changes affect setup and shader preparation, with no added per-frame work.

Build, size budget, typecheck, 4,603 tests on the original timing build, project health checks and four replays passed. The initial JavaScript set grew by 48 bytes. Local evidence lives under `.diag-captures/perf26/` in `solo30/.diag-captures/drives/run-oPJ96b/`, `{baseline30,solo30}.drive.log`, `seed{Base,Ship}30.json` and `{base,ship}30{q1–q5,m1–m3,j}.json`.

### Verification after the local branch advanced

The Solo changes were reapplied in isolation on `31cc4678` with Three.js r188. Both production builds passed the bundle budget. The update still adds 48 bytes to the initial JavaScript. Typecheck, 4,648 tests in 436 files, health checks and all four replay fixtures passed. The comparison above remains tied to its original baseline.

A reversed-order pair on `31cc4678` recorded 10.8 ms p95 on both builds. The control averaged 6.24 ms with 289 draw calls, the update 6.34 ms with 296. The control also had a 300 ms outlier. Both runs started with no other active game test detected, but another agent was benchmarking shortly afterward. Treat sustained driving differences as inconclusive. Logs are in `{baseline30,solo30}.resume.log`.

One extra pair on `31cc4678` reached GO in 11.519 s versus 9.215 s after clicking Solo. The peak fell from 1,386 to 486 ms. The 486 ms gap happened 314 ms into shader preparation without a corresponding long task on the browser main thread. This pass reduces the hitches but does not eliminate every outlier.

The upscaler arrived in `78690614` after the timing series. Both the control and the fix were rebuilt on that revision. The initial set is now 35 bytes smaller with the Solo fix after simplifying the texture limit lookup for both renderer interfaces. The existing size limit stayed unchanged. The integrated suite passed 4,649 tests, health checks and four replays. Typecheck and 69 targeted tests passed again after the lookup simplification.

## What changed

| Player action | What the trace showed | Change and result |
| --- | --- | --- |
| Open Shift Cups early | The menu started building the arena under the first shot. The worst gap reached 3,304 ms. | Pause the backdrop, title and cart. Check again after asynchronous loading steps. The worst gap fell to 46 ms in the early-click sample. Clicking during world creation also fell from 3,585 ms on the first candidate to 77 ms after the extra guard. |
| Watch Award | The covered logo and cart each cleared their canvases 3,251 times in 12 seconds. The scene stalled for 358 ms. | Both stayed idle during playback. Let an almost-ready arena finish on the slate for up to 1.2 seconds. Skipping stays available. The last full pass peaked at 8.3 ms. |
| Ride the elevator | The six-second preparation budget expired before the late camera cuts. | Warm the elevator, hallway and rooftop first. Worst gap fell from 332 to 9.3 ms. Preparation took 9.79 seconds including scene loading, up from 7.51. |
| Watch One Minute Late | The assignment cut first drew a whole room during playback. | Prepare each camera before revealing the film. Worst gap fell from 2,019 to 46.8 ms. Playback took 10.02 seconds for a 10-second scene. |
| Begin Staff Refreshments | Adding a hemisphere light and a point light at GO changed shader variants across the arena. The first driving frame took 8,645 ms. | Prepare the lights at zero intensity, crates, peels and supervisor under the loading screen. Start the game logic at GO. Worst driving gap fell to 20.5 ms. Cut to GO took 9.62 seconds versus 6.75 before. |
| Enter Blue Light Special or Checkout Rush | Both built graphics for the first time in live play. | Warm the zone, scanner, bags and grocery instances before GO. Chapter 1 Match 2 went from 105 to 18.1 ms. Match 3 went from 670 to 26.8 ms. The original Match 3 overlapped another CPU test, so its improvement is less certain. |
| Enter the Storerooms in packaged Ultra | The post-film cart preparation destroyed a reflection texture still bound by the GPU. The first run reported 2,921 validation errors. A traced repeat found 67,871 binds to the destroyed texture. | Refill the same reflection target while the arena is unchanged. Release it on exit. Keep preview lighting separate. A traced repeat reported zero invalid binds and zero errors. I excluded the broken run from performance figures. |
| Start driving in Ultra | Cart Rave compiled three sky pipelines during countdown and two underglow pipelines early in play. Last Checkout compiled steam at GO. | Include these objects in the existing hidden render. The five Cart Rave creations and the two steam creations disappeared from their tested windows. Other effects can still compile during a round. |
| Render name tags | The HTML label renderer traversed the arena every frame. | Render the labels in their own scene and remove them on teardown. In a timed High build, the warm average fell from 120 to 20 microseconds per pass. |

### Startup and loading details

- Shared loading screens now honor a warm inner request. The minimum can drop from 720 to 200 ms. A new loading session cannot be dismissed by a stale timer. Actual asset and shader work often exceeds both limits.
- Solo now warms the countdown camera with the carts present and skips a duplicate empty-arena pass. WebGL checks each distinct program once per polling cycle. One cold trace fell from 10,745 readiness checks to 1,291. The cold High click-to-reveal time stayed near nine seconds in both traces. Warm High measured 3.88 seconds before and 3.51 after in single samples.
- The benchmark now includes Last Checkout, rejects unknown arena selections and measures the boundary into GO plus the first 1.2 seconds separately. WebGPU reports per-frame draw calls instead of the lifetime render-call count.

## Six arenas and five presets

The fixed `CIJy4br-` build ran all 30 combinations without an unexpected tier change, missing asset chunk, context loss, page error or reported console error. In 73,740 drive intervals none exceeded 50 ms. The worst frame across the GO boundary took 6.2 ms. The worst in the following 1.2 seconds took 30.5 ms. The largest later driving gap was 47.5 ms on Last Checkout High Lite.

| Preset | Range of average FPS | Worst P99 | Worst driving frame | Slowest to GO |
| --- | ---: | ---: | ---: | --- |
| Ultra | 181–205 | 10.5 ms | 35.1 ms | Cart Rave · 9.88 s |
| High | 193–207 | 10.1 ms | 31.9 ms | Cart Rave · 14.65 s |
| High Lite | 206–208 | 5.6 ms | 47.5 ms | Cart Rave · 9.13 s |
| Medium | 206–209 | 5.6 ms | 43.1 ms | Cart Rave · 8.75 s |
| Low before the follow-up | 207–209 | 5.6 ms | 27.9 ms | Red Rock Rim · 11.77 s |

Last Checkout drew the most geometry on High and Ultra, averaging about 1.4 million triangles per frame across render passes. High averaged 460 draw calls there and 164 on Red Rock Rim. I also reviewed contact sheets from separate ten-second drives on Cart Rave High and Last Checkout Ultra. Dark fall sequences on Cart Rave retained cart and HUD elements, followed by the return to the arena.

An earlier High sample on Red Rock Rim reached 282 ms when a second browser and a test runner overlapped. The quiet repeat peaked at 28.4 ms. The overlap makes the first run unsuitable for comparison. It does not prove the cause.

<details>
<summary>All 30 runs on the same build</summary>

The viewport was 1920×1080. Low used its usual smaller drawing buffer. Ready and GO start at Solo play entry. Ready includes arena setup and shader work. GO also includes the flyover and countdown. Entry is the largest interval across GO and the first 1.2 seconds. FPS, P95, P99, Max and the count over 50 ms describe the separate 12-second drive. P99 is the frame time that 99% of intervals met or beat.

| Arena | Tier | Buffer | Ready s | GO s | Entry ms | FPS | P95 ms | P99 ms | Max ms | >50 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cart Rave | high | 1920×1080 | 8.75 | 14.65 | 12.8 | 205 | 5.3 | 9.5 | 23.0 | 0 |
| Storerooms | high | 1920×1080 | 4.09 | 9.99 | 12.2 | 204 | 5.5 | 9.5 | 24.6 | 0 |
| Sundial Station | high | 1920×1080 | 2.73 | 8.61 | 15.9 | 206 | 5.5 | 5.6 | 28.2 | 0 |
| Night Shift | high | 1920×1080 | 2.63 | 8.52 | 22.4 | 205 | 5.5 | 9.1 | 31.9 | 0 |
| Red Rock Rim | high | 1920×1080 | 3.22 | 9.11 | 15.3 | 207 | 5.5 | 5.6 | 28.4 | 0 |
| Last Checkout | high | 1920×1080 | 2.33 | 8.23 | 20.7 | 193 | 9.5 | 10.1 | 25.4 | 0 |
| Cart Rave | ultra | 1920×1080 | 3.98 | 9.88 | 23.0 | 181 | 9.6 | 10.5 | 25.6 | 0 |
| Storerooms | ultra | 1920×1080 | 2.81 | 8.71 | 15.1 | 200 | 5.6 | 10.0 | 25.0 | 0 |
| Sundial Station | ultra | 1920×1080 | 1.91 | 7.81 | 15.9 | 203 | 5.5 | 9.5 | 34.9 | 0 |
| Night Shift | ultra | 1920×1080 | 2.52 | 8.46 | 20.2 | 204 | 5.5 | 9.5 | 29.1 | 0 |
| Red Rock Rim | ultra | 1920×1080 | 2.74 | 8.64 | 21.9 | 205 | 5.5 | 5.6 | 35.1 | 0 |
| Last Checkout | ultra | 1920×1080 | 2.17 | 8.08 | 20.7 | 192 | 9.5 | 10.3 | 32.8 | 0 |
| Cart Rave | high-lite | 1920×1080 | 3.25 | 9.13 | 16.0 | 207 | 5.3 | 5.6 | 28.6 | 0 |
| Storerooms | high-lite | 1920×1080 | 2.20 | 8.09 | 17.0 | 207 | 5.4 | 5.6 | 23.5 | 0 |
| Sundial Station | high-lite | 1920×1080 | 2.03 | 7.92 | 13.4 | 207 | 5.4 | 5.6 | 23.7 | 0 |
| Night Shift | high-lite | 1920×1080 | 1.94 | 7.82 | 14.8 | 208 | 5.1 | 5.5 | 29.0 | 0 |
| Red Rock Rim | high-lite | 1920×1080 | 2.90 | 8.79 | 12.5 | 208 | 5.1 | 5.5 | 28.0 | 0 |
| Last Checkout | high-lite | 1920×1080 | 1.87 | 7.75 | 17.5 | 206 | 5.2 | 5.6 | 47.5 | 0 |
| Cart Rave | medium | 1920×1080 | 2.85 | 8.75 | 14.4 | 206 | 5.5 | 5.6 | 43.1 | 0 |
| Storerooms | medium | 1920×1080 | 1.98 | 7.86 | 30.5 | 208 | 5.4 | 5.6 | 23.1 | 0 |
| Sundial Station | medium | 1920×1080 | 1.98 | 7.86 | 13.2 | 209 | 5.3 | 5.6 | 22.8 | 0 |
| Night Shift | medium | 1920×1080 | 1.91 | 7.80 | 14.0 | 206 | 5.4 | 5.6 | 29.0 | 0 |
| Red Rock Rim | medium | 1920×1080 | 2.61 | 8.51 | 19.4 | 207 | 5.4 | 5.6 | 24.0 | 0 |
| Last Checkout | medium | 1920×1080 | 1.76 | 7.65 | 12.3 | 209 | 5.2 | 5.5 | 28.0 | 0 |
| Cart Rave | low | 1440×810 | 4.63 | 10.52 | 14.4 | 208 | 5.3 | 5.6 | 24.1 | 0 |
| Storerooms | low | 1440×810 | 4.95 | 10.84 | 18.0 | 207 | 5.5 | 5.6 | 25.1 | 0 |
| Sundial Station | low | 1440×810 | 5.25 | 11.14 | 17.9 | 209 | 5.2 | 5.5 | 25.1 | 0 |
| Night Shift | low | 1440×810 | 4.79 | 10.68 | 14.3 | 209 | 5.1 | 5.5 | 23.6 | 0 |
| Red Rock Rim | low | 1440×810 | 5.88 | 11.77 | 22.0 | 207 | 5.2 | 5.5 | 27.9 | 0 |
| Last Checkout | low | 1440×810 | 3.86 | 9.75 | 12.6 | 208 | 5.2 | 5.6 | 25.0 | 0 |

</details>

### Follow-up on Low

In the first sweep, Low spent longer preparing shaders than Medium on every arena. The first pass prepared shaders for an offscreen buffer even though Low draws directly to the canvas. Three.js compiles different color and tone-mapping variants for those paths. I matched the target to the actual draw path and kept the warm-up cameras. No quality or simulation settings changed.

Across the six paired runs the median saving to GO was **3.08 seconds**. The median reduction in the preparation step was 3.10 seconds. No follow-up driving interval exceeded 50 ms. Red Rock Rim had one 48.6 ms peak. Times below are seconds except the last two columns. Differences use the unrounded measurements.

| Arena | Prep before | Prep after | GO before | GO after | Saved | New entry max (ms) | New drive max (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cart Rave | 4.04 | 1.13 | 10.52 | 7.60 | 2.91 | 15.3 | 28.6 |
| Storerooms | 4.48 | 1.28 | 10.84 | 7.68 | 3.16 | 15.9 | 24 |
| Sundial Station | 4.83 | 1.29 | 11.14 | 7.58 | 3.56 | 14.1 | 28.6 |
| Night Shift | 4.05 | 1.05 | 10.68 | 7.69 | 2.99 | 18.2 | 23.4 |
| Red Rock Rim | 4.36 | 1.05 | 11.77 | 8.44 | 3.33 | 12 | 48.6 |
| Last Checkout | 3.50 | 1.16 | 9.75 | 7.41 | 2.34 | 16.7 | 23.1 |

## Campaign playback and the first turn

The High sweep covered 21 cases in both chapters, 23 distinct scene IDs and 155 rendered shots including repeats. Both boss fights, their shorter retries, skips, both replay shelves, the chapter bridge and the ending ran. The replay cases preserved the seeded save. No case logged a page error, lost a graphics context or resumed drawing the covered title and cart during a full film.

- **Playback.** Of 103,476 intervals inside scenes, 10 exceeded 50 ms and two exceeded 100 ms. The two largest were 133.8 and 135.3 ms while the VHS played. The next scene starts preparing 3.4 seconds into `offer`. Its setup and first offscreen render line up with those gaps. The video element reported 659 frames, zero dropped and zero corrupted at the last sample. Skip input may still be delayed briefly. Moving that work onto the final cut risks interrupting a transition that currently takes 4.5 ms.
- **Timing.** Opening ran 75.006 seconds. Expression ran 20.044 seconds and handed control to the break room in 0.32 seconds. Across all driving routes the final cut to GO took 6.04–14.54 seconds, including the flyover and countdown. Road into Cart Rave was the slowest. It included a 4.58-second gap behind the load screen.
- **Control.** All 18 handoffs reached the expected arena. The fastest way to detect a false success here is to check position after pressing drive. Each cart moved at least 14 m. The worst gap during the first four seconds of play was 34.6 ms.

<details>
<summary>All film and transition measurements</summary>

Prep runs from the scene dialog opening to its first shot. Film and Max use active playback. Next runs from the end of a scene to the following shot, return screen or countdown. GO runs from the end of the scene through countdown. Drive max is the largest frame interval during the driving sample. A dash means that stage did not run or did not have a measurable shot. Skip rows time the exit path.

| Case | Scene ID | Shots | Prep s | Film s | P99 ms | Max ms | Next s | GO s | Drive max ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5 | `refreshments` | 5 | 3.10 | 12.03 | 5.6 | 6.4 | 6.02 | 9.62 | 20.5 |
| 1.2 | `award` | 5 | 5.29 | 12.03 | 5.6 | 8.3 | 4.42 | 8.02 | 18.1 |
| 1.3 | `road` | 5 | 1.11 | 13.03 | 5.6 | 49.8 | 10.92 | 14.54 | 26.8 |
| 1.4 | `travel` | 11 | 9.79 | 27.67 | 5.6 | 9.3 | 3.44 | 7.04 | 16.3 |
| shelf | `refrigeration` | 1 | 3.75 | 5.51 | 5.6 | 49.4 | 0.48 | — | — |
| shelf | `loss` | 1 | 0.23 | 4.91 | 5.6 | 6.0 | 0.48 | — | — |
| shelf | `victory` | 3 | 0.29 | 15.02 | 5.6 | 81.0 | 0.49 | — | — |
| bridge | `late` | 6 | 2.65 | 10.02 | 5.6 | 46.8 | 2.86 | — | — |
| bridge | `zeroTolerance` | 7 | 2.50 | 24.04 | 5.6 | 6.0 | 0.39 | — | — |
| bridge | `enhance` | 7 | 3.22 | 25.03 | 5.6 | 6.7 | 2.81 | 6.42 | 16.4 |
| shelf2 | `codeBrown` | 5 | 0.29 | 14.73 | 5.6 | 47.2 | 0.50 | — | — |
| shelf2 | `earlLoss` | 2 | 0.25 | 7.42 | 5.6 | 5.7 | 0.48 | — | — |
| shelf2 | `earlVictory` | 7 | 0.40 | 24.04 | 5.6 | 5.7 | 0.49 | — | — |
| 2.4 | `stakeout` | 6 | 0.43 | 26.04 | 5.6 | 49.2 | 4.01 | 7.61 | 20.7 |
| 2.5 | `lockdown` | 7 | 0.43 | 25.84 | 5.6 | 51.3 | 2.69 | 6.30 | 16.8 |
| 2.2 | `binder` | 7 | 0.41 | 28.28 | 5.6 | 52.3 | 2.71 | 6.31 | 23.9 |
| 2.3 | `motionSensor` | 8 | 0.46 | 25.74 | 5.6 | 51.6 | 3.31 | 6.91 | 20.3 |
| earl | `arrest` | 7 | 0.38 | 21.14 | 5.6 | 47.9 | 2.66 | 6.26 | 22.7 |
| earl3 | `arrest` | 2 | 0.25 | 5.02 | 5.6 | 47.1 | 2.65 | 6.25 | 23.2 |
| gary | `gary` | 9 | 0.89 | 24.05 | 5.6 | 49.8 | 4.41 | 8.01 | 32.6 |
| gary3 | `gary` | 1 | 0.26 | 2.95 | 5.6 | 50.9 | 3.23 | 6.84 | 34.6 |
| ending | `paperTrail` | 7 | 2.97 | 27.14 | 5.6 | 6.7 | 0.55 | — | — |
| retry | `travel` | 1 | 4.36 | 1.61 | 8.6 | 55.7 | 2.67 | 6.27 | 16.6 |
| retry2 | `travel` | 1 | 0.32 | 2.41 | 5.8 | 49.6 | 5.62 | 9.23 | 19.6 |
| fresh-skip | `opening` | Skip | — | — | — | — | 0.47 | — | — |
| fresh-skip | `expression` | Skip | — | — | — | — | 0.35 | — | — |
| fresh-skip | `principle` | Skip | — | — | — | — | 2.82 | 6.43 | 27.0 |
| 2.3-skip | `motionSensor` | Skip | — | — | — | — | 2.94 | 6.54 | 26.3 |
| fresh | `opening` | 16 | 2.11 | 75.01 | 5.6 | 135.3 | 0.00 | — | — |
| fresh | `expression` | 10 | 0.00 | 20.04 | 5.6 | 47.4 | 0.32 | — | — |
| fresh | `principle` | 8 | 2.62 | 20.05 | 5.6 | 6.5 | 2.44 | 6.04 | 18.7 |

</details>

### Skips and restarts

- With reduced motion on Low, skipping Opening, Expression and Principle reached live control, as did skipping Staff Refreshments. The two drives moved 33.6 m each. Peak frames were 18.3 and 14.3 ms.
- On High, I skipped Staff Refreshments and Road, drove, paused, selected Restart and drove again. Movement after restart was 33.6 and 31.6 m. Peak restart driving gaps were 14.1 and 9.2 ms.
- Two earlier localhost cases reported unhandled abort errors during skips. In a separate browser page I fetched the same local voice clip, consumed the response and canceled its signal. The local Eruda developer console reproduced the error even without the game loaded. The same requests with the console off did not. I reran the four cases above with the console excluded, as the arena benchmark already does. I left voice cancellation, the error reporter and the local console itself unchanged. Manual localhost sessions can still see that diagnostic.

## Full rounds and Play Again

I ran two 150-second Classic rounds on each arena and used the results screen to start the second. All four held the selected tier, 1920×1080 buffer and four carts. None reported a page, GPU validation or device error. Across 117,545 measured frame intervals, one exceeded 50 ms and none exceeded the existing 100 ms failure threshold.

| Arena | Round | Average FPS | P95 | P99 | Max | Textures, first to last |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cart Rave Ultra | 1 | 193.8 | 6.6 ms | 8.4 ms | 25.1 ms | 165 → 165 |
| Cart Rave Ultra | 2 | 194.1 | 6.5 ms | 8.1 ms | 12.8 ms | 165 → 165 |
| Last Checkout High | 1 | 197.7 | 6.0 ms | 7.7 ms | 50.9 ms | 116 → 118 |
| Last Checkout High | 2 | 198.0 | 5.9 ms | 7.4 ms | 12.1 ms | 118 → 118 |

The one 50.9 ms gap began 11.57 seconds into Last Checkout. The trace showed no coincident long task. Its cause remains open. Geometry counts on Last Checkout rose from 257 to 289 to 297 as effects appeared. Two rounds are too short to establish whether allocation stabilizes. Cart Rave created 11 and 8 WebGPU pipelines in play, without a matching long stall.

### Local multiplayer and post-match checks

The local suite exercised two independent clients on a Vite server and a local Worker. I left an existing preview on port 4000 untouched. The passed checks came from a full run and focused repeats. These local tests do not measure internet latency.

- Chrome on the 4090 passed spawn and movement (6/6), host-to-guest gameplay (18/18), migration (7/7), reload (13/13), teardown and rejoin (8/8) and the friends lobby (14/14). The first browser used software rendering. Its warning covered Ready and Play Again. The Chrome repeat exercised the real buttons.
- The first hardware Solo run reported a missing victory announcement. The event log showed a six-second replay, then victory 6.015 seconds after the podium phase started. The Solo diagnostic now waits up to eight seconds for the outcome and still checks for victory. The captured delayed win and an immediate win both passed. An injected defeat failed as expected. I did not change announcement timing or the replay.
- In three short rematch cycles the first hardware run recorded 229, 229 and 223 geometries, 112, 112 and 106 textures, 177, 177 and 174 shader programs, and 108 sound objects throughout. That run passed all growth checks. The next three-cycle sample did fail the geometry check at 225 → 231 → 245. The limit stayed unchanged. The extended Solo run passed 37/37 checks, including ten rematches. Geometry counts ranged from 218 to 226 and ended at 225. The development harness pumps frames near 60 Hz and the automatic quality system stepped down from High after the fifth cycle. Shader programs increased from 180 to 321 as tiers changed. This run cannot establish fixed-tier stability.
- A separate ten-cycle run pinned to High passed 8/8 checks. Geometry counts were 208, 216, 216, 221, 216, 216, 216, 216, 216 and 224. Textures ranged from 108 to 117, programs from 99 to 102 and sound objects stayed at 108. These samples did not show steady growth. They do not rule out intermittent leaks.
- The forced host pause did not take effect on the first Chrome attempt. A repeat verified a real pause, recovery and driving with all 11 checks passing. One black-frame check timed out on its separate test server. I repeated it on the shared local test server. All 30 frames passed, with no full-black frame. This particular check uses software rendering.
- Local development analytics and error-upload requests produced CORS and HTTP warnings. I excluded them from gameplay performance conclusions. Local logs include `extended.log`, `high-soak.log`, `battery-live.log`, `hardware.log`, `repeat.log`, `victory-during-replay.json` and `check-call.log`.

## Test conditions and reproduction

- Windows, Ryzen 9 9900X, RTX 4090, driver 621.47, Chrome 159 and Three.js r188. Ultra used WebGPU. The other presets used WebGL 2. Performance runs used local builds, isolated profiles and scripted controls. I left player saves and settings alone.
- I waited for six consecutive samples below 12% GPU utilization with no competing headless Chrome or FFmpeg job before starting the sweep. I ran the timed graphics cases serially. During the 30-run sweep, 351 samples of whole-GPU use averaged 17% and peaked at 47%, including load and launch intervals. This sampling cannot resolve individual frames. Three hard bots, steering, acceleration and hops exercised each short Solo drive. Browser animation intervals include CPU work and scheduling. The averages are not guaranteed display rates. Exact bot contacts and cache state vary between runs.
- Comparisons use targeted samples. Cold means a fresh browser or app profile. The operating system and GPU driver could retain caches. Campaign cases used screen actions with private saves seeded to reach both chapters. They do not establish that an entire campaign can be completed from a new save.
- Audio output was muted. I checked playback timing and loading, without a listening pass. This machine cannot establish performance on integrated graphics, weaker desktops, handhelds, other drivers or a real two-PC internet connection. No external release was made.

### Repeat the core checks

Run the timed commands separately after the GPU settles. Use a new capture filename for each run.

```powershell
npm run build
npm run size:check
npm run typecheck
npm run qa
node scripts/arena-perf-baseline.mjs --dist dist --presets high,ultra,high-lite,medium,low --duration 12000 --out .diag-captures/perf-repeat.json
node scripts/check-frame-gaps.mjs --full --arena=classicRecord --tier=ultra
node scripts/check-frame-gaps.mjs --full --arena=lastCheckout --tier=high
npm run review:drive -- dist classicRecord high 10
npm run review:drive -- dist lastCheckout ultra 10
npm run desktop:pack
```

## Verification and local evidence

The final source passed the production build, TypeScript, the startup size gate and `npm run qa`, including 4,554 tests in 424 files, unused-code checks and four deterministic replay fixtures. The Windows packager built the portable app locally. The camera and network test hooks install on demand. No simulation constants, quality presets, campaign saves or bot policies changed.

The worktree included the local Three.js r188 and Chapter 1 sound updates. The comparisons isolate specific paths. I used the r188 build at `0e51d254` for the original menu / shader comparisons. The complete High campaign used `98a5f4c2` with the new audio. The 30-run matrix, two contact sheets and the first package checks used `5dbabc11` (`CIJy4br-`). The two full-round builds compiled from source during the menu follow-up. The Low repeat, preview changes, delayed hooks, skip, restart and Windows runs used `CGnWHuj9` from the changes committed as `ea3a5e3b`. Its isolated QA package was built before that commit, so the manifest records the previous HEAD. The 21 cases and the entire matrix were not repeated after the last menu and Low changes. Build `SrlK2Xdd` added the menu paint between reflection capture and the first draw. I repeated High navigation, build checks and local browser regression tests on that change. I packaged this version separately and retested fresh High and a relaunch (`win-paint.json`). The Ultra film check uses the earlier package. The final game code is at `53e9fdcc`. The subsequent victory test change only affects the diagnostic tool.

Local evidence under `.diag-captures/perf26/` includes the following files.

| What to inspect | Files |
| --- | --- |
| Performance and load timings | `tiers.json`, `low-final.json`, `nav4.json`, `spans.json`, `low-nav-base.json`, `low-nav-new.json` |
| Matched development probes | `r188-control.json`, `probe1.json`, `probe2.json`, `trace188.json`, `trace1.json` |
| Campaign and restarts | `final-films.json`, `skipclean.json`, `restartclean.json`, `abort.log` |
| Desktop and reflection traces | `desktop2-cup.json`, `desktop4.json`, `desktop3-cup.json`, `pmrem.json`, `pmrem-after.json` |
| Long runs and drive captures | `full-check.log`, `full-heavy.log`, `qa/.diag-captures/drives/run-PjHm3f/`, `qa/.diag-captures/drives/run-vXukVP/` |
| Local scripts and QA logs | `film.mjs`, `cinema.mjs`, `nav-final.mjs`, `desktop.mjs`, `readiness.log`, `qa-paint.log`, `size-candidate.log` |
