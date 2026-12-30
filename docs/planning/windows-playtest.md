# Windows playtest · Cart Clash

[Current session](../../PLAYTEST.md) · [Integrated changes](windows-integration.md) · [Two-PC procedure](port-03b-two-pc-playtest.md)

## Start here

**Private candidate · December 29.** Use Windows x64 `c313bee9 / Dnf-88Uz` for the [focused checks](../../PLAYTEST.md#combined-windows-build). The [timing build](#windows-timing-build) includes the [menu camera](#menu-camera), [Skip response](#skip-and-playback) and [three rendering fixes](#first-use-pauses). It also includes guest corrections, Spill Bonus updates, the approved scenes and Part-Time changes. Steam is disabled. Wyatt’s original save remains at Earl Phase 2. Distribution needs Wyatt’s approval.

Use the checkout `.diag-captures/win29-time` under the main repository. The manifest is `release/WIN_TIMING.json`. The portable folder is `release/CartClash-Dnf-88Uz-win32-x64`. Its matching browser build is `dist`. Resolve the paths in the manifest from this checkout. Keep the same build on both PCs.

For an isolated single-PC test, use `release/Cart Clash - Local Review.lnk` in that checkout. It starts a separate copy of Earl Phase 2 in `.diag-captures/review-profile`. Its network address points to this PC and analytics are off. Keep this shortcut and profile private. The executable alone uses the normal profile. For images and receipts from the comparison builds, open `.diag-captures/win29/.diag-captures/Review.html` from the main repository.

1. Compare `gitSha`, `bundle` and `frozenAt` with `BUILD_INFO.json` beside the executable. The last field is called `packagedAt` in that file. For a ZIP, verify the SHA-256 below before extracting the entire folder.
2. Run the executable with an absolute `--user-data-dir` that points to a separate test profile. For retries, copy only `saves/progress.json` to that profile before the first launch. A better placement can change that copy. Never point an automated test at a personal profile.
3. Use [the grouped checklist](../../PLAYTEST.md#group-the-next-review-by-setup) for physical controls, sound, multiplayer and hardware. Keep the same game version on both machines. Record each result, setup and first failed step separately.

## December 29 Windows checks

Codex tested a Ryzen 9 9900X and RTX 4090 with driver 621.47 on Windows x64, Electron 45.7.0. Hardware results apply to this PC. The midrange and minimum hardware checks remain open.

### Windows timing build

Use `c313bee9 / Dnf-88Uz` for the next private check. It was packaged at 00:09 UTC on December 30, December 29 in local time. The ZIP is `CartClash-Dnf-88Uz-win32-x64-portable.zip` (256,832,834 bytes). Its SHA-256 is `eb2d307737a23cffbfbae30f585225c8a3fdab7c462b4050a290985ac7fdc536`.

All 76 files in the extracted ZIP matched the portable directory. The archive matched all 599 browser files and all 12 Electron files. Notices and the 418 shipped media files passed. The production build, typecheck, size check, 5,455 tests in 490 files, Knip, generated documentation, health and the four replay fixtures passed. The local dashboard matched `c313bee9`. Windows opened the extracted executable without developer tools. The window responded, exited normally and kept both campaign records on its test profile.

This is build D in the offline review. Its two changes from build C are the [short retry timing](#timing-a-short-retry) and [score animation](#score-animation). All checks labeled C below refer to the earlier `c474fc7d / mNoSmsVM` package. See [full rounds and rematches](#full-rounds-and-rematches) for two shared Ultra pauses and one short session. [The 15 completed reviews](#completed-windows-reviews) leave 11 cards on the [active board](../../TASKS.md#1--active--review-board).

All ten desktop checks passed on D. They covered campaign saves, a 33.63 m drive in Chapter 1, lessons, settings, startup panels, local profile transfer, display changes, focus, updates and crash reporting. The reporting check caused a deliberate renderer crash. Each of the four startup panels opened and closed before the restart check. Both the ordinary display and the 1280 × 800 simulated touchscreen kept the controller interface. The virtual controller completed all six lessons on each display. Back, Skip, Retry, Solo, reconnect and boost release passed.

The schedule test reached 19 targets in 41 D-pad presses. It changed chapters, selected all three difficulty settings and focused all five retries. Back returned focus from Standings and Stamps. Both records survived reload. See `win29-time/.diag-captures/run/suite.log`, `deck.log`, `padfinal.log` and `../pad/22-high-final` relative to that log directory.

### Graphics on this PC

Chrome ran the frozen browser builds with three Hard bots and a 1920 × 1080 window. The test waited for two seconds at or below 30% CPU use before each launch. It measured 32 seconds of driving after the countdown and warmup. Each column shows the two runs in order when available. Play to driving includes the countdown. The RTX 4090 used WebGL2 on High and WebGPU on Ultra. Both rendered at 1920 × 1080.

| Build · Arena | Quality | Play to driving (s) | Average fps | Slowest 1% (fps) | Longest frame (ms) |
|---|---|---:|---:|---:|---:|
| A · Night Shift | High | 8.02 / 8.00 | 277.0 / 277.2 | 136.0 / 139.4 | 57.1 / 50.1 |
| D · Night Shift | High | 8.02 / 7.98 | 276.5 / 276.0 | 124.2 / 119.8 | 53.7 / 57.2 |
| A · Night Shift | Ultra | 8.47 / 8.58 | 268.1 / 266.9 | 118.9 / 113.8 | 28.6 / 53.5 |
| D · Night Shift | Ultra | 8.51 / 8.46 | 271.6 / 268.8 | 122.2 / 109.2 | 25.0 / 32.1 |
| A · Cart Rave | High | 9.08 | 261.1 | 104.9 | 67.9 |
| D · Cart Rave | High | 9.13 | 258.3 | 109.0 | 53.6 |
| A · Cart Rave | Ultra | 10.47 | 238.6 | 83.3 | 57.2 |
| D · Cart Rave | Ultra | 10.47 | 251.1 | 99.5 | 28.6 |
| D · Night Shift | Low · AMD | 8.03 / 7.83 | 109.2 / 108.9 | 49.6 / 57.8 | 89.4 / 35.8 |
| D · Night Shift | Medium · AMD | 7.90 / 7.90 | 42.2 / 40.8 | 17.6 / 15.3 | 75.0 / 110.7 |

- **RTX 4090.** On Night Shift High the averages changed by about one frame per second. Both D runs had lower rates for the slowest 1%. Ultra showed mixed results. In Cart Rave the D runs had shorter peak frames. Cart positions and visible geometry varied. One run per setting in Cart Rave is too little to attribute the difference to the update.
- **Integrated graphics.** The two AMD rows used Radeon `0x13C0`, driver `32.0.21045.35002`, WebGL2. Low rendered at 1440 × 810 inside the 1080p window. Medium rendered at 1920 × 1080. Even Low dropped below 60 fps for the slowest 1%. The machine does not establish the minimum or midrange requirements.
- **Load.** The accepted runs peaked at 31.5% host CPU use. An earlier Ultra drive on D reached 100% CPU and a 321.5 ms frame while another test ran. The earlier A and D pair and four incomplete comparisons remain on disk. They are excluded from the table. No asset or page errors occurred in the counted runs.
- **Driving views.** Three separate 20-second recordings covered High Cart Rave, Ultra Night Shift and a straight drive at the record label. All matched the requested quality. The label drive had seven camera samples near the label, a 3.6 ms median frame and a 68 ms peak away from the label. The sampled pictures show the cart against the dark fall area and a bright rim at the center. Check the close flash and recovery in motion.

See `win29-time/.diag-captures/run/win-bench.json`. For A use `rest2`, `rest3` and `cart2` under `win29/.diag-captures`. For D use `rest1`, `rest2`, `cart2`, `amd1` and `amd2` under `win29-time/.diag-captures`. The D recordings are in `drives/run-zDFpgv`, `drives/run-bhGhjl` and `drives/run-ZSGc4T`.

### Full rounds and rematches

On December 29, Codex ran four carts at 1920 × 1080 in an instrumented Chrome build of `c313bee9` on the RTX 4090. The Solo tests used three bots. Friends used two local clients, two bots, a local Worker and a direct connection. High ran on WebGL and Ultra on WebGPU. The table gives the longest frame interval in each 150-second round. Friends entries list host and guest in that order.

| Route | High (ms) | Ultra (ms) |
|---|---:|---:|
| Solo · Night Shift | 58.3 | 58.3 |
| Solo · Night Shift rematch | 11.3 | 14.4 |
| Solo · The Storerooms | 57.1 | 54.4 |
| Solo · The Storerooms rematch | 13.4 | 14.5 |
| Friends · Night Shift | 32.2 / 51.7 | 63.9 / 70.9 |
| Friends · Red Rock Rim rematch | 15.6 / 12.0 | 122.6 / 117.0 |
| Friends · Cart Rave | 59.5 / 59.5 | 381.6 / 381.4 |
| Friends · The Storerooms rematch | 19.3 / 21.5 | 34.1 / 33.1 |

All eight Solo rounds passed. Both Friends routes passed on High. Both Ultra routes exceeded the 100 ms limit at one point on both clients. The game restored one stocked grocery group on the first frame of all 358 local returns across the 16 Friends recordings. The check counts visible scene objects. These results cover one PC and do not count toward the four-person test.

- **Red Rock Rim.** At 52.96 s the host and guest paused together. The host requested a pipeline for `Material_tripo_part_0` 7 ms before its gap. The follow-up stopped at the user's request before the rematch finished.
- **Cart Rave.** At 42.35 s the first return of the bot in slot 2 preceded two host requests for `CartFrame` material 1493. Both screens paused at about 42.4 s. The requests each took about 0.1 ms to submit. No long JavaScript task overlapped either pause. This evidence does not identify how long the GPU spent on each request. The next check is to compare the old and new material settings on that first bot respawn.
- **The Storerooms.** The first Ultra attempt recorded only 107.3 s on the host and 107.6 s on the guest. It took about 72 s to reach play after the preceding round. The validator rejected this attempt. The table uses a complete repeat with loading and material diagnostics. Both clocks had more than 149.98 s remaining at the first recorded frame. The cause of the short session remains open.

Under `win29-time/.diag-captures`, see `run/full-stats.json` for 24 validated recordings, including the four traces above 100 ms. The Solo folders are `frame-gaps-dic6Ic` and `frame-gaps-r7z2m2`. Friends used `frame-gaps-YRjuST` for Night Shift and Red Rock Rim, `frame-gaps-NOKLc3` for the High Cart Rave pair and the incomplete Ultra attempt, and `frame-gaps-YmYUpX` for the Ultra repeat. The stopped repeat is in `frame-gaps-7R1K6h`. Keep [two-PC and midrange checks](../../PLAYTEST.md#before-invitations) open.

### Previous Windows build

Build C `c474fc7d / mNoSmsVM` was built at 21:48 UTC on December 29. All 76 extracted files matched the portable directory. All 599 browser files and 12 Electron files matched the archive. The executable, notices, Draco and 418 media files passed. The ZIP is `CartClash-mNoSmsVM-win32-x64-portable.zip` (256,831,636 bytes). Its SHA-256 is `b92e72a0975df70a5d0e5a4185f49ff98fc7fbe7d6695644d08e03371a9dec08`.

### Combined Windows checks

On build C the production build, size check, typecheck, 5,451 tests in 490 files, Knip, generated files, health and all four replay fixtures passed. The offline dashboard matched `c474fc7d`. The extracted executable opened without developer tools. Windows reported the full game title and a responsive window. It closed with exit code 0. Both campaign records stayed intact. The launcher used a copy of the original Earl Phase 2 save.

- **Desktop.** All ten checks passed. They covered campaign saves, Chapter 1 driving, lessons, settings, early panels, transfer between profiles on this PC, display, focus, updates and local reports. One renderer crashed deliberately to test the report. The live four-cart drive covered 33.63 m with forward input.
- **PT2-TRAIN.** A virtual controller completed Drive, Boost, Hop, Ram, Cargo and Blue Light twice. The second run used a 1280 × 800 display with touch emulation. Windows desktop kept the controller interface. Back, Skip, Retry, Solo, disconnect, reconnect and boost release passed in both runs. Physical testing and first-time pacing remain open.
- **Touch.** On the matching browser build, simulated screen touches earned two short bursts and two full boosts at 1280 × 800. At 932 × 430 the driver earned both full boosts first. In both runs, Retry cleared the first mark. Both orders reached Hop with the saved records unchanged. See `win29-menu/.diag-captures/touch1/checks.json`.
- **PT2-MENU.** A virtual D-pad reached 19 targets in 40 presses. It changed chapters and difficulty, opened Standings and Stamps, focused all five retry buttons and returned with B. Both sets of results were intact after reload.
- **Locker.** A fresh profile showed one starting basket, two goals and nine prices. Shades, wheels and grips each had 12 color choices. Zero credit disabled the purchase. On a separate copy with the scripted driver's 560 credits after Match 4, the first click requested confirmation. The second spent 500 on Lagoon shades. The balance stayed at 60 through restarts. The earlier Jackpot basket stayed equipped. Restoring stock wheels kept the Lagoon grip. Restoring the stock grip kept the Lagoon wheels. No parts were added. See `win29-menu/.diag-captures/locker-N8Qaie/report.json`.

See `win29-menu/.diag-captures/run/desktop-summary.json`, `run/deck.log`, `run/suite.log` and `pad/22-high-final`. The local review groups 15 individual questions in five sets. No answer is selected by default.

### Packaged campaign at 1080p

On build C the scripted driver used keyboard controls at 1920 × 1080, High, WebGL2. It started Chapter 1 with an empty table and the opening already seen. Chapter 2 used a separate copy of Earl Phase 2. The game decided every hit, score and result. Each match ran for 150 seconds. The driver watched the replay and podium, then used Standings after Matches 1–4 and Main Menu after Match 5.

| Chapter · Match | Points | Finish / saved best | Average fps / slowest 1% | Worst driving frame (ms) | Replay / podium (ms) | Return gap (ms) |
|---|---:|---:|---:|---:|---:|---:|
| 1 · 1 | 1 | 4 / 4 | 198.6 / 90.0 | 24.5 | 13.4 / 59.2 | 155.8 |
| 1 · 2 | 34 | 1 / 1 | 189.7 / 92.9 | 18.9 | 11.1 / 42.2 | 196.6 |
| 1 · 3 | 44 | 3 / 3 | 209.1 / 97.4 | 38.8 | 19.3 / 44.9 | 148.7 |
| 1 · 4 | 11 | 3 / 3 | 258.4 / 121.8 | 33.9 | 10.2 / 39.0 | 147.3 |
| 1 · 5 | 38 | 1 / 1 | 155.9 / 73.5 | 20.7 | 11.7 / 45.6 | 106.0 |
| 2 · 1 | 4 | 4 / 1 | 262.2 / 121.1 | 88.6 | 11.4 / 52.1 | 187.2 |
| 2 · 2 | 29 | 1 / 1 | 259.2 / 126.7 | 14.7 | 9.0 / 43.2 | 144.0 |
| 2 · 3 | 3 | 4 / 4 | 243.3 / 115.5 | 14.0 | 17.8 / 17.7 | 155.4 |
| 2 · 4 | 44 | 3 / 3 | 206.9 / 98.9 | 16.1 | 9.4 / 41.3 | 151.3 |
| 2 · 5 | 38 | 1 / 1 | 240.9 / 111.3 | 14.1 | 7.4 / 38.6 | 59.9 |

Frame rates use animation callbacks. The slowest 1% uses the average duration of the longest 1% of frames. Replay, podium and return show the largest gap in each stage. The return sample starts when the driver presses the button. It includes at least 3.4 seconds of the new screen. These measurements include test overhead and apply to this PC.

Across the ten matches, the internal audio meter recorded 138–140 samples with sound in each replay, 66–70 on each podium and 43–45 at each receipt. The longest gap at a receipt was 24.3 ms. Windows speaker output was muted for these checks. After selecting Standings or Main Menu, the separate return measurement begins.

- **First chapter.** The driver finished second overall with 29 points, behind Karen with 35. The five payments totaled 515 Store Credit. Challenges added 350. All five results and the 865 balance survived reload. The driver recorded 34 entry shots across the five matches, including the full elevator ride.
- **Second chapter.** All five retries kept the prior result for each match, including the order and scores. The driver confirmed the original checkpoint on the copy after Match 5. Both records matched disk and stayed the same after reload.
- **Checkout.** Chapter 1 credited 44 points in 22 score increases. Chapter 2 credited 44 points in 24 score increases. The receipts matched. Across 13 spills followed by another pickup, the delay ranged from 0.3 to 8.1 seconds. Wyatt judges whether this is fair.
- **Failed qualification.** From a staged third place with 26 points, the schedule kept Gary locked and suggested Match 2, the worst finish. The driver scored 37 and won the timed retry. Karen finished on 38, the driver 35, Kevin 23 and Wayne 14. All four rows matched the 10/7/4/1 scoring rule. Gary unlocked. The game counted one retry and kept the other four results through reload. See `routes/12-high-tracemiss2`. An earlier trial reached the same rank. Its test expected title case and stopped on the uppercase word QUALIFIED before reload. The first trial is excluded from the completed count.
- **PT2-CLASSIC.** The three Sundial runs on Windows finished first, fourth and fourth with 16, 3 and 3 points. The driver scored four knockouts in the first run and one in each of the others. The game credited three, six and six knockouts against the driver. It recorded one, three and three falls without an attacker. See `sundial-check.json` in the same folder. Wyatt judges the pace.
- **Standings.** Eight returns produced gaps of 144–196.6 ms. Clock shaders accounted for 78.8–170.1 ms of recorded waits per return. The figures include the first draw on a new WebGL context. The live screen still opens before the clock appears.

In a separate browser test, the original clock took 795–845 ms to show the first picture across the two chapters. The longest pause was 200–231 ms. Moving shader setup across frames cut the longest pause to 170–181 ms but delayed the picture to 1,139–1,154 ms. Two other batches stalled for 382–385 ms. Each clock linked the same 17 programs. The clock released its canvas on close. The original code stays in place. See `clock1/results.json` and `clock2/results.json` in `win29-menu/.diag-captures`.

In `win29-menu/.diag-captures/run`, see `routes.json`, `gameplay.json`, `credits.json` and `observations.json`. The per-round folders in `routes` have the score sheets, save comparisons, game samples and raw frame times.

### First visit tips

CH1-W4 used new profiles on the Windows package at 1080p High. For Match 3, the test set earlier results and left the match unplayed. With HINTS on, the driver saw the Shift charge and release, pit scoring and Space hop tips in one Match 1 run. Across two first visits to Match 3 the driver saw where to bank, how to steal a two-point bag and why to bank stolen bags before a hit.

With HINTS switched off in Settings → Controls, the game displayed zero written tips in 80 seconds of Match 1 and 90 seconds of Match 3. The driver held cargo for 10.7 seconds in the latter run. The on-screen checks used the text, screen bounds and opacity of the hint. They do not measure how well a new player learns the controls. See `win29-menu/.diag-captures/tip-check`, runs `11-high-on3`, `13-high-on1`, `13-high-on2` and both `off2` runs.

### Night Shift banks

The old [ramp check](night-ramp-fix.md) used a gap under a separate high deck. Only the old comparison build has that route. The current roof has one continuous surface across both banks. The four spawn platforms are separate. The roof test compared all driving vertices and triangle indices with the collision surface.

On `c474fc7d`, all 56 controlled Solo cases passed at Low in Chrome. They covered 24 approaches to the banks, edge hits, respawns and fan timing. All eight slow approaches reached the deck. The eight runs along the banks at driving and boost speed landed on the roof. Driving straight out over the open rim or continuing diagonally over it caused a fall in the other eight. In the staged player ram, the driver hit the rival 50 ms before the fan fired. The game awarded two points. In the escape case the driver got clear in 783 ms. See `scripts/night-shift-contacts.mjs` and `win29-menu/.diag-captures/nightcontact/report.json`.

[Wyatt passed the local fan review](completed-work.md#december-29-local-review). The current two-PC test covers the bank approaches, the fan and the exposed edges. The historical NIGHT-RAMP-01 controller and independent comparison remain unscored.

### Ring contacts

At 1080p the driver shared the ring with at least one rival in each of the four matches. Times use position samples up to 0.29 seconds apart. The slow group measure counts at least three carts within 6 m of the center, each moving at 3 m/s or less. Contact counts use the game’s hit events with both carts inside at impact. One encounter can produce more than one event.

| Chapter · Match | Time with a rival (s) | Longest slow group (s) | Incoming hits together | Back out / charge |
|---|---:|---:|---:|---:|
| 1 · 2 | 60.93 | 0.68 | 75 | 0 / 0 |
| 1 · 5 | 74.14 | 0.66 | 92 | 0 / 0 |
| 2 · 2 | 44.46 | 0.87 | 46 | 0 / 0 |
| 2 · 5 | 68.58 | 0.65 | 86 | 1 / 1 |

In Night Shift Match 5, Greg reversed from 4.26 m to 11.08 m from the center of the 8 m ring. All four carts were present at the start. He accelerated back inside at a sampled 29.3 m/s. He hit the driver 0.40 s and 0.54 s after starting the charge. The driver also hit Karen between those two contacts. The next sample showed the driver and Karen outside. The three pictures are in `win29-menu/.diag-captures/routes/212345-high-tracechain/try-5-m5`. Compare `load.json`, `samples.json` and `run/ring-live.json` for the timing.

During the successful qualification retry, Wayne backed from 3.73 m to 11.09 m in the northeast ring in The Storerooms. He crossed back inside at a sampled 28.2 m/s. He hit the driver 0.52 s after starting the charge. At 0.80 s the driver was outside. See `routes/12-high-tracemiss2/try-1-m2`. The four rows above cover the main ten-match series only.

### Ring frequency

The driver aimed for the active ring on Part-Time. Codex ran ten simulations per match on the source for `c474fc7d`. Each ran the host game for 9,000 physics steps, 150 seconds. The earlier places were staged. The simulation chose every bot move. All 40 rounds reached the podium. These checks omit drawing and sound.

| Arena · Chapter · Match | Mean time the driver was inside (s) | Began reversing | Started charge | Came back inside | Longest slow group (s) |
|---|---:|---:|---:|---:|---:|
| Storerooms · 1 · 2 | 109.05 | 2 | 2 | 2 | 1.13 |
| Storerooms · 1 · 5 | 107.61 | 2 | 1 | 1 | 0.85 |
| Night Shift · 2 · 2 | 104.00 | 5 | 3 | 3 | 1.42 |
| Night Shift · 2 · 5 | 100.18 | 4 | 2 | 2 | 1.27 |

The driver was in the ring for all 13 attempts across 12 rounds. No two attempts overlapped. Bots abandoned five attempts before the charge. All eight charges crossed the rim at 11.65–26.15 m/s. A charge starts when a bot turns back from at least 3 m beyond the rim. Reentry counts only a return to the same ring during the tracked move or within 0.8 seconds of it. The slow group uses the same distance and speed criteria as the packaged runs, measured every step.

The fan was the middle stop on every Night Shift route. Both Match 5 routes used five stops. Lockdown followed south, northwest, fan, southeast and south. A first batch of 40 simulations used a room seed that bypassed the campaign routes. It is excluded. The corrected run kept the Solo route rules and checked every schedule. See `check-cup-ring.mjs`, `run/cupf.jsonl`, `run/cupg.jsonl` and `run/solo-rings.json` under `win29-menu/.diag-captures`.

Codex replayed the first reversal in each of those 12 rounds. All 12 pairs matched on the route, timing, positions sampled before the turn and prior hits. About 0.25 seconds after the bot started reversing, the test driver aimed 6.5 m to one side of the ring center for 1.6 seconds. The original driver kept aiming for the center. Both groups had seven charges. The driver was still inside 0.8 seconds after the move on 11 of 12 center runs and 10 of 12 turn runs.

At the fan, Greg hit both other bots when the driver aimed for the center. When the driver turned, Greg canceled the charge and the driver left the ring. Both groups had one encounter where the reversing bot later hit the driver. Those hits occurred after the tactic ended. The paired tests do not prove a reliable dodge. The Windows runs above show direct hits in two timed matches. See `run/evade1.jsonl` and `run/evasion.json`.

These runs show how often the move occurred with this driver. Wyatt still judges pressure, warning time and recovery under PT3-FIX and PT3-ZONES. No tuning changed.

### Menu camera

The original Windows menu passed through the orange booth at 15.21 seconds. At 277°, five of nine rays met the booth within 3.1 m. The closest hit was 0.149 m from the camera. At each degree, the test cast nine rays up to 3.1 m from the camera. The four paths had 84 nearby obstructions in 1,440 sampled positions. All 84 were on the low path.

Only the Cart Rave low path changed. Its radius went from 29.568 m to 26.4 m. The height stayed at 4.224 m. The repeat found zero blocked positions. Fixed views passed at 18 angles on each of Low, High and Ultra. The menu and its shader warmup use the same path. The booths, stage and driving camera are unchanged. Wyatt still checks comfort, labels, stands and stage edges on the first orbit.

The packaged game completed a moving 47.5-second menu sample at both levels. All 26 High views used WebGL2. The 26 Ultra views used WebGPU. None showed the booth covering the screen. The local review shows the two fixed views at the same angle. In the Orbit gallery, visible stage supports pass across the background on the wider shot. The two recording runs began at different camera angles.

Compare `before/hits.json` and `after/hits.json` under `win29-menu/.diag-captures`.

### Skip and playback

In One Minute Late, the third hidden frame waited 3,659 ms for shaders. The film now prepares those programs together before drawing. A cancellation or the loading deadline stops the optional draws. The six-second shader budget and 14-second overall limit are unchanged.

| Escape about 1.8 seconds after opening | Before | After |
|---|---:|---:|
| Packaged Windows, request to close | 3,228 ms | 31 ms |
| Packaged Windows, input to handler | 3,198 ms | 0 ms at millisecond precision |
| Local development repeat, request to close | 4,041 ms | 37 ms |

In an earlier development check at 0.28 seconds, Escape reached the handler in 7 ms. Closing the view still took 598 ms during preparation. See `win29-integrate/.diag-captures/ch1-cuts-6yh7S1` and `win29-menu/.diag-captures/ch1-cuts-B5u5CF` for the two packaged traces.

On the same Windows package, two early inputs spent 551 and 588 ms in the WebGL context release call. The first extension lookup took under 1 ms. Two experiments postponed only the release. The next frame then took 870–901 ms. The library became fully visible 1.49–1.54 seconds after input in all three trials. Keeping the current release avoids shifting the pause to the returning picture. See `win29-menu/.diag-captures/run/life3.log`, `life4.log` and `life5.log`.

### Chapter 1 playback

Build D passed all five Freight Elevator routes at 1080p High. The three full trips showed 11 shots and five captions each. The longest frames were 16.9 ms normally, 25.7 ms with reduced motion and 15.5 ms with flashes off. Skip took 16 ms. All five runs reached a four-cart match on Night Shift, accepted forward input and saved the correct attempt. See `win29-time/.diag-captures/ch1-cuts-H9uXCL`. A Low replay of the elevator peaked at 9.2 ms.

On D the 12 Break Room films each returned focus to their button. Both the normal and muted reduced-motion passes showed 80 shots and 29 captions in order. Including second place, the Phase 2 retry and loss counts 1, 2, 5 and 10, all 34 voice tracks started with the matching text and speaker. The meter detected sound in all 12 normal films and none in the muted films. The speakers stayed muted for these tests.

- **Playback.** The longest frame was 62 ms normally. With reduced motion, the Gary film had one 161.4 ms interval. The same scene peaked at 7.5 ms on repeat. The first campaign visit peaked at 211.9 ms during Another Day at Work and 22.8 ms during Personal Expression. The initial visit also worked when both films were skipped.
- **Skip.** Escape, Space, Enter and the button each worked three times on the shelf. Eleven inputs took 8–68 ms. An immediate click on One Minute Late took 1,184 ms, including 833 ms after input reached the film. The earlier [31 ms result](#skip-and-playback) used Escape later in the same loading sequence.
- **Exclusions.** One attempt stopped after ten films when the test session ended. In another run the game lost focus after the sixth film. Its audio meter went silent and frame intervals approached one second. The normal values above use a new uninterrupted foreground run.

See `win29-time/.diag-captures/run/windows-films.json`. The normal pass is in `ch1-cuts-Iihpx1`, the muted pass, opening and Skip tests in `ch1-cuts-6XKZaq`, the Gary repeat in `ch1-cuts-fXwjYU` and the interrupted run in `ch1-cuts-Tqz5LS`.

On Windows `c474fc7d` at 1920 × 1080, all 12 films in the Break Room returned focus to the correct button. The campaign records stayed intact. Each complete run showed 80 shots and 29 captions in order. The second run used reduced motion with the game muted. The audio meter detected sound in all 12 normal runs and none when muted. The longest frame intervals were 57.6 and 58.6 ms, respectively. The speakers stayed muted throughout. Wyatt still checks the mix, readability and comfort.

- **Voices.** All 34 Chapter 1 lines started with the expected words and speaker labels. Separate profiles covered second place, Gary’s Phase 2 retry and losses 1, 2, 5 and 10. Four first attempts used the Phase 2 profile before a win. It had only nine films. The corrected profiles passed all four checks.
- **Skip.** Escape, Space, Enter and the button each returned to the shelf three times. Eleven requests took 6–40 ms. One Minute Late took 880 ms on an immediate click, including 637 ms after the input. The fresh introduction worked both in full and with both films skipped. The full opening ran for 75.006 s, with one 156.2 ms frame interval. The second scene peaked at 14.5 ms.
- **Freight Elevator.** First visit, reduced motion, flashes off, Skip and Retry each led to a four-cart match on Night Shift. Forward input moved the driver and the saved attempt matched. The full trips each showed 11 shots and five captions. The final picture stayed lit. Reduced motion removed the two moving bars at the handoff to play. Longest frames were 14.9 ms normally, 15.8 ms with reduced motion and 56.8 ms with flashes off. A Low replay peaked at 7.6 ms. Skip closed the scene in 16 ms.
- **Retry.** The short Night Shift title paused for 378.5 ms. Two repeats without a screenshot measured 389.6 and 379.1 ms. A further trace showed the game renderer preparing the arena during the title. Two draws took 198 and 126 ms, including waits for shader programs. The Gary retry paused for 1,401 ms during its line. Without the screenshot the pause was 1,413 ms. Two calls to check the game’s shaders took 662 and 649 ms within that gap.

In `win29-menu/.diag-captures`, see `run/windows-films.json`, `ch1-cuts-rJQaok`, `ch1-cuts-9Pmo9T`, `ch1-cuts-UIGilM` and `retry-probe-jGMyeL`.

#### Timing a short retry

On a single-shot retry, the film can now wait up to four seconds for the arena to finish loading. It starts immediately when the arena is ready. Skip is available throughout. The 14-second scene loading budget and the final second reserved for the first frame stay intact. Full films keep the earlier 1.2-second allowance.

Matched trials in a local Windows test build at 1080p High measured the longest interval during playback and the time from opening the scene until play. The longer wait kept the graphics work off the retry title and Gary’s line. Gary’s retry took more time to reach play.

| Retry | Longest frame before / after | Play began before / after |
|---|---:|---:|
| Night Shift | 368.2 / 23.8 ms | 13.50 / 14.26 s |
| Gary Phase 2 | 1,455.3 / 27.5 ms | 13.98 / 16.28 s |

All four paired runs started the expected audio tracks. A separate baseline run did not detect Gary’s voice. It is excluded from the paired figures and retained in `win29-time/.diag-captures/preroll-88gl7h`. The paired logs are `run/retry-*-paired.log` in the same diagnostics folder.

The packaged check used the same 1080p High settings with no screenshots during playback. The longest frame fell from 389.6 to 17.3 ms on Night Shift and from 1,413 to 18 ms during Gary’s Phase 2 retry. Both runs reached the match. Gary’s caption appeared 13 ms after the voice track started. A separate repeat with images peaked at 22.8 ms on Night Shift and 26.7 ms in Gary’s retry. See `win29-time/.diag-captures/run/roofretry1.log`, `garyprobe1.log` and the two capture folders listed there.

### Gary and the stamps

On `c474fc7d`, a separate copy of the 29-point qualification above showed **Challenge Gary**. The simulated controller beat all three phases in one fight on Part-Time. The game awarded Perfect Attendance and credited 300 once, bringing the balance from 865 to 1,165. Chapter 2 opened on relaunch. The prior results, memories, wallet and stamp sheet matched. This win did not return a banana. See `win29-menu/.diag-captures/gary-drive-c474fc7d-zWsuTE/results.json`.

- **A separate Phase 3 retry.** The controller returned two of Gary’s throws. The second ended the fight. The game credited the banana knockout, earned Produce Liability and left Perfect Attendance locked. Both results survived a relaunch. A retry win without a returned banana left both locked. Compare `gary-drive-c474fc7d-iqYc4S` and `gary-drive-c474fc7d-5SrYZQ` in the same folder.
- **Locker rewards.** Both carts started with zero employee parts equipped. Perfect Attendance unlocked Gold glasses and Black tie. Produce Liability unlocked Banana crate and Gold rim. Each profile could equip its own two parts. Both outfits survived a restart, and the other pair stayed locked. Neither the standings nor the wallet changed. See `win29-menu/.diag-captures/gary-parts-czHQEq/report.json`.
- **Regular Solo.** On a copy of the uninterrupted victory, the driver opened Solo from Home and drove 31.3 m on Sundial Station with four carts. Both campaign records and both wallet records matched before and after the drive and on disk after closing. See `win29-menu/.diag-captures/post-campaign-d0LC77/results.json`.
- **Full-Time and Overtime.** The driver selected each difficulty in the schedule on a separate copy of the 29-point qualification. Full-Time ended in a Phase 2 loss. The retry appeared on relaunch and the balance stayed at 865. On Overtime a returned banana ended an uninterrupted fight. Both stamps appeared together and the game awarded 300 once. The Chapter 2 schedule and the 1,165 balance survived a restart. These are individual scripted runs. They do not measure player difficulty. See `win29-menu/.diag-captures/gary-levels-c474fc7d-Mg5YTP/results.json`.
- **Full-Time retry.** A separate copy of that loss resumed in Phase 2. The driver got through the crates and won in Phase 3. After a restart the game showed one loss and one win in two starts, Chapter 2 and 1,165 credits. Both special Gary stamps stayed locked. See `gary-resume-c474fc7d-JohOLW/results.json`.

On `786eff39`, all six staged combinations of Phase 2 or 3 and the three difficulties passed. The 12 launches covered 72 checks. Pausing, quitting, restarting the app and selecting Retry restored the right phase. Restart from the beginning returned to Phase 1. The previous best results, difficulty and stamps stayed intact.

A virtual controller also fought Gary on Part-Time from a qualified table and from a Phase 3 retry. The game decided both wins. The uninterrupted fight earned Perfect Attendance. The retry did not. Both wins opened Chapter 2. After restarting, the driver selected Chapter 1 again and verified both stamp sheets. Neither win came from a returned banana. Wyatt judges difficulty and the camera.

Evidence is in `win29-integrate/.diag-captures/boss-786eff39-319sIL` and `gary-drive-786eff39-cVbHWL` beside it. The first attempt to read the stamps after a win looked at Chapter 2. The repeat selected the correct chapter.

### Cast and Earl

[Wyatt said Greg and Earl looked better](playtest-03.md#8-cinematics-and-cast). In the Windows captures, Greg kept the mustache and glasses from the race through the podium and Stakeout. Earl kept the aviators, cap and security markings in Lockdown and Arrest. All nine sampled shots across the three films passed. Each replay returned focus to its button. Both campaign records stayed identical.

The driver started Officer Earl at Zero Tolerance, drove to within 4.56 m of his security cart on `c474fc7d`, exited to Main Menu and reopened Campaign. The Phase 2 retry and earlier results were intact. The original save never changed. See `win29/.diag-captures/routes/22345-high-a`, `win29-integrate/.diag-captures/cast/22-high-films1` and `win29-menu/.diag-captures/cast/22-high-all`. [Boss feedback](playtest-03.md#closeout) remains with PT2-EARL.

### Four local Steam clients

On build D, four keyboard drivers played The Storerooms on the local Steam simulator. The first host closed. The replacement host handed off the room during a simulated suspend. That player returned as a guest. A separate guest recovered after a simulated loss of connection. Each client showed all 34 score changes in the same order. The four feeds agreed on 34 credited knockouts and five falls. Slot 2 won with 59 points. The scores by slot were 37, 30, 59 and 29. All three guests received new input acknowledgements after the rematch. See `win29-time/.diag-captures/run/steamdrive1.log` and `steamdrive1-score.json`.

The previous check on build C used the `c474fc7d / mNoSmsVM` browser files in Electron on one PC. Four isolated clients joined Quickplay. Closing the first host’s window made the oldest remaining client the host. The original host rejoined. Suspending the second host transferred control again. On resume, that host returned as a guest. A separate guest disconnected and rejoined. Both recoveries received fresh sessions without a page reload. All three guests received acknowledgements for new input. Neither run tried a browser network fallback.

The standard `npm run net:steam -- --rematch` run ended in a scoreless draw. In a second run, four keyboard drivers played Night Shift on the normal round timer. Every client recorded the same 30 score changes, the same 30 credited knockouts and three other falls, in order. Slot 0 won. The final scores by slot were 47, 15, 33 and 12. All four clients reached the next round and the host processed fresh input from every guest.

The simulator schedules callbacks for its hidden windows at 60 Hz. These checks cover game messages and local recovery. They give no evidence for frame rate, real Steam service access, relay, two-PC latency or the required 20 consecutive matches with four people. See `win29-menu/.diag-captures/run/steam1.log`, `steamdrive1.log` and `steamdrive1-score.json`.

### Earlier integrated checks

The interim package `786eff39 / BLMxpmBb` was built at 21:15 UTC on December 29. Its ZIP passed all file checks. SHA-256 was `bb4b928e8feb8dcb89b9f5e8e56554b58fa052442473f71a966e61cd60a16860`. The camera and Skip fixes came later.

- **PT2-MENU.** A virtual D-pad reached 19 targets in 41 presses. Both chapters, all three difficulties, Standings, Stamps, Back and focus on five retry buttons passed. The chapter and both sets of saved results survived a reload.

- **CH1-BUILD.** Production build, size, typecheck, 5,447 tests in 490 files, Knip, project checks and four replay fixtures passed. The offline dashboard matched `786eff39`. The first health check lacked the five local skill mirrors in the new worktree. The full run passed after generating them. No checks were disabled.
- **Launch and quit.** A normal launch of the extracted executable without developer tools used an independent copy of Earl Phase 2. The window stayed hidden during automation. The first check required a visible window. The repeat matched the full game title, closed through Windows and returned exit code 0. Both campaign records stayed intact. The separate visible campaign test loaded all four carts and covered 33.63 m on forward input.
- **Desktop.** All ten checks passed. They covered the campaign, six lessons, virtual controller reconnect, settings, early panels, transfer between profiles on one PC, display changes, focus, updates and local error reporting. The test deliberately crashed one renderer. No report or save left the machine. The early panel test used the corrected order described below.
- **CH1-W3.** Nine staged visits to Chapter 1 and one to Chapter 2 passed. All seven contact tests and both save records passed again. Six additional visits checked the menu and Free Drive at 390 × 844, 600 × 1024, 960 × 1080 and 1280 × 800. All 12 views covered the viewport. Every visible navigation and footer button fit and responded to a hit test at its center. These are simulated display sizes. Wyatt checks lighting, comfort and physical navigation.

Evidence in `win29-integrate` is under `.diag-captures/run`, `.diag-captures/desktop-786eff39`, `.diag-captures/room-786eff39/run-VZIK9T` and `.diag-captures/viewports-786eff39/run-rz5iCr`.

### Rendering comparison

The original package is A in the local review. The three rendering fixes are in B. The menu camera and Skip corrections are in C. The timing build is D. Compare A and B to isolate the graphics changes. The manifest for B is `.diag-captures/win29-fix/release/WIN_SCENE.json`.

The updated package `7ecebd15 / D-ohEJ85` was built at 20:55 UTC on December 29. The 76 extracted files matched the portable directory. All 599 browser files and 12 Electron files matched the archive. Executable, notices, Draco and all 418 shipped media files passed verification. The ZIP is `CartClash-D-ohEJ85-win32-x64-portable.zip` (256,831,969 bytes). Its SHA-256 is `245b9ee142cf5db0853c356dbce0c547b2a60176ba47f3246297160fb14ac3d0`.

### First-use pauses

The matched Windows runs used High and WebGL2. Both versions used 1280 × 720 for the 150-second matches and 1920 × 1080 for the elevator. Loading times include preparation before the countdown. Bot motion and the time of the first knockout vary.

| Observation | Original `50bc6d0d` | Updated `7ecebd15` |
|---|---:|---:|
| First visible complaint form, Cart Rave | 244.5 ms | 8.6 ms |
| First visible complaint form, Night Shift | 94.9 ms | 4.7 ms |
| Select to first drive, Cart Rave | 9.16 s | 9.64 s |
| Select to first drive, Night Shift | 8.71 s | 8.73 s |
| First roof draw, Freight Elevator, normal / reduced motion | 4,015 / 3,994 ms | 2.7 / 2.5 ms |
| Longest visible frame, elevator, normal / reduced motion | 4,025 / 4,006 ms | 16.0 / 15.4 ms |
| Open to first picture, elevator, normal / reduced motion | 7.99 / 7.96 s | 4.65 / 4.29 s |

- **GFX-6.** A first playthrough waited 236 ms for Karen’s paper, 855 ms for the wheel and 139 ms for a close view of a cart. A second original Cart Rave round never showed the paper. The revised client prepares the sheet before play, retains the separate wheel and handle programs and prepares the transparent face on WebGL. The captured paper used the same material during loading and during play. The updated Cart Rave run peaked at 30.6 ms in play. Night Shift had a separate 105 ms gap 18.36 seconds into play, just after a knockout. No new program or slow WebGL call was recorded in that gap. Its cause remains open.
- **CH1-CUT.** The elevator originally reached the roof with 40 shader programs still to link. Preparing the three lighting setups together removed those 40 links at the cut. The two complete scenes ran for 27.65 and 27.64 seconds against 27.60 authored seconds. Both showed the five captions and five voice starts. The transition picture, motion setting and first forward input passed. No art, timing or loading limit changed.

Compare `.diag-captures/run/matched.json` in `win29` and the per-round `graphics.json` files in each checkout. The paired scene reports are `.diag-captures/ch1-cuts-UoaC0y` in `win29` and `.diag-captures/ch1-cuts-pof0Cg` in `win29-fix`.

All 12 Chapter 1 shelf entries on B returned to the Break Room in both normal and muted reduced-motion playback. Each pass showed 80 shots and 29 captions in order. All 29 voice sources started with game sound enabled. The speakers stayed muted. Both new-profile introductions and all 12 skips reached the expected screens. The last pointer test took 5.06 s from the automation request to close. This measurement includes the wait to click the button. See `.diag-captures/ch1-cuts-3hDTnW`.

### Night Shift knockout

A long frame followed the driver’s first credited knockout in Chapter 2 Match 1 on three Windows builds. These measurements use animation callbacks. The interval runs from the game’s knockout event to the end of the long frame.

| Build | Size | Frame (ms) | Interval (ms) |
|---|---|---:|---:|
| `50bc6d0d` | 1280 × 720 | 81.2 | 165 |
| `7ecebd15` | 1280 × 720 | 105.0 | 180 |
| `c474fc7d` | 1920 × 1080 | 88.6 | 212 |

One additional Windows trace caught a 74.4 ms frame 161 ms after the credit. The game credited a second knockout against the driver in that interval. Chromium spent 72.2 ms completing a raster draw. A graphics worker ran for 70.9 ms within that time. The recorded WebGL calls did not show a matching delay. The times overlap. They cannot be added.

Two other drives peaked at 10.5 and 8.3 ms in the same 430 ms window after a credited knockout. A further drive had no credit within the time limit. Some longer traces dropped earlier events. The trace with the 74.4 ms frame reported no data loss.

On a separate test profile, triggering the six overlay effects together without a collision took 47.9 ms on the longest frame and 10.1 ms on repeat. Triggering each one separately in both orders peaked at 14.7 ms. This did not identify the cause of the 74.4 ms gap. The game still shows every effect.

See `win29-menu/.diag-captures/ko-recheck` and `hud-recheck`. The captured gap is in `21-high-tracekothird/try-1-m1`. Times in `traced.json` are relative to the renderer clock used in `drive.json`.

#### Score animation

The next test used the same starting positions in a local development match at 1080p High. The host ran the collision, awarded the driver two points and showed the score and spill animations. With the score animation hidden for diagnosis the peak was 27.4 ms. With only the spill hidden it was 64.3 ms. Preparing the animations earlier still produced a 64.6 ms gap on repeat.

The fix asks the browser to put only the short score animation on a separate layer. The canvas follows the player when ranks change. It disappears after 1.2 seconds. The clips, timings and points are unchanged.

| Longest frame per collision, ms | Original | Separate score layer |
|---|---|---|
| Chrome | 61.4, 63.8, 63.5, 26.3, 26.2, 60.6 | 26.4, 25.4, 25.8 |
| Windows Electron | 18.9, 69.4, 19.1 | 22.3, 26.1, 20.1 |

The interval starts 50 ms before the knockout and ends 600 ms after it. Five of nine original runs peaked above 50 ms. None of six trials with the new layer did. Some original runs were faster. The longer trace also covered a boost before the hit and the removal of both effects. The controlled runs identify one cause of long frames. They cannot explain every earlier spike.

On the same paused frame in Electron the score, location and size matched. Two of 96,000 canvas channel values differed by one step, the same as a second reading without the change. The final screenshot showed slight differences at the edges of the animation. The mean difference across the 388 × 129 crop was 0.68 on a scale of 0–255. Compare `ko-set-testpixels/layer/before.png` and `after.png` under `win29-menu/.diag-captures`. The timing reports are in `ko-set-testa` through `ko-set-teste`.

### Original package

The initial checks below used `50bc6d0d / D2HGWiyc`. Its manifest is `.diag-captures/win29/release/WIN_50bc6d0d.json` under the main repository. Use this version only to reproduce those observations.

| Check | Evidence |
|---|---|
| CH1-BUILD | The build, size check, typecheck, 5,434 tests in 488 files, Knip, project checks and four replay fixtures passed. All 76 extracted files matched the portable folder. All 599 browser files and 12 Electron files matched the packaged archive. Notices, Draco, licenses and 418 shipped media files passed. |
| DESK-QUIT and campaign | Free Drive, schedule, Standings, Stamps and Locker opened. Four carts loaded. Full forward input moved the cart 33.39 m. The game exited after the save flush with analytics off. |
| PT2-SAVE and settings | Autosave, manual save, load, external write conflict, retry and restart passed. Equipment, volume, mute, quality, fullscreen and window size survived restarts. Two temporary profiles transferred progress both ways on one PC. |
| STEAM-PLAY local checks | Six lessons, skip, retry, Solo, virtual controller reconnect and boost release passed. Native focus, minimize, audio resume, mute, F11 and Alt+Enter passed. Both simulated version mismatch responses showed the update prompt. A local receiver recorded the deliberate test error, session report and test renderer crash. |
| Startup panels | The earlier check waited 45 s for background loading while Settings covered the menu. The game defers that work until the panel closes. The trace showed Settings close at 5.63 s and the world ready at 7.29 s. The revised test checks visibility after the splash, dismisses the panel, waits for world readiness and checks Solo. Customize, Settings, How to Play and Challenges passed without changing the timeout or game. |
| CH1-W3, PT2-ROOM and PT2-FRIDGE | Nine staged Chapter 1 visits and one Chapter 2 visit showed the correct next action. The live motion switch, focus and return checks used separate saves. Seven contacts covered all nine papers, all six cans, Kevin, the vending toy, the fridge before and after Gary’s defeat and the temporary manager. Both fridge visits opened and reset the shutter. Both campaign records stayed unchanged on all ten visits. |

ZIP checksum for `CartClash-D2HGWiyc-win32-x64-portable.zip` (256,831,309 bytes) is `084ceb3f1fcab45d76d432d706ffb101a2ff1074ff163b7ee9e75afdf3464f17`. Local evidence in the candidate checkout is under `.diag-captures/run`, `.diag-captures/desktop-50bc6d0d` and `.diag-captures/room-50bc6d0d/run-RENJPs`. The reports test generates one intentional crash. All reports stayed local.

### Campaign finishes

Nine Part-Time rounds reached the 150-second timer on High (WebGL2). Codex used keyboard input with a scripted driver. Chapter 1 started at staged match checkpoints. Chapter 2 used a copy of Wyatt’s Earl Phase 2 profile. Each run played the replay, podium and receipt. Each saved the expected best finish. Both save records matched after reloading each series. These checks cover the rules and screen transitions. Wyatt judges difficulty, camera comfort and sound.

| Chapter · Match | Points | Finish | Saved best | Replay / podium gap (ms) | Destination · gap (ms) |
|---|---:|---:|---:|---:|---|
| 1 · 2 | 39 | 1 | 1 | 17.9 / 61.8 | Standings · 203.7 |
| 1 · 2 retry | 37 | 1 | 1 | 19.0 / 46.2 | Standings · 219.1 |
| 1 · 3 | 31 | 4 | 4 | 53.1 / 79.8 | Main Menu · 190.5 |
| 1 · 5 | 48 | 1 | 1 | 16.9 / 79.0 | Standings · 173.1 |
| 1 · 5 retry | 38 | 1 | 1 | 13.9 / 76.4 | Main Menu · 79.7 |
| 2 · 2 | 34 | 1 | 1 | 17.6 / 67.4 | Standings · 201.4 |
| 2 · 3 | 16 | 1 | 1 | 11.6 / 28.9 | Standings · 238.1 |
| 2 · 4 | 27 | 4 | 3 | 21.8 / 45.9 | Standings · 200.6 |
| 2 · 5 | 38 | 1 | 1 | 8.9 / 42.5 | Main Menu · 70.6 |

Each gap is the longest interval between animation callbacks during that stage. The destination sample starts at the button press and continues for at least 3.4 seconds. These values include test overhead. They do not measure total loading time. The game ran in a window on this PC. Keep the 1080p hardware tests separate.

- **PT2-FREEZE closed.** [Wyatt passed the Match 5 finish](playtest-03.md#4-produce-problems-match-5-finish). Both Match 2 and Match 5 runs and retries in Chapter 1 showed changing frames through the six-second replay and three-second podium. The internal audio meter registered output in both stages of all five Chapter 1 rounds. The speakers were muted for automation. Check the remaining pause after the receipt separately under PT3-FIX.
- **Chapter 2 focus.** Audio suspended when the window lost focus in Match 2. The first four Chapter 2 audio checks failed with the picture still moving. With continuous native focus on another copy, all four repeats recorded audio during the replay, podium and receipt. The worst replay and podium gaps in those repeats were 27.6 ms and 58.6 ms. The separate minimize and restore test confirmed audio recovery.
- **PT2-CLASSIC and PT3-BALANCE.** On Sundial the first driver run had no points after a minute. It finished 16–12 and improved the copy from fourth to first. A second run on a fresh copy finished fourth with 3 points to the winner’s 16. Leave the pacing decision to Wyatt.
- **PT2-RUSH and PT3-ZONES.** Both chapters showed 2 points for an ordinary steal and 4 for a sole-leader steal. The 19 and 20 observed scoring increases totaled 31 and 27 points, matching the two receipts. Neither score dropped. Both moving scanners followed their expected paths. In 14 observed spill-to-pickup pairs, recovery took 0.3–11.0 seconds of simulation time. A new pickup alone does not establish fair pressure.
- **PT2-RING.** Both the driver and at least one rival occupied the ring for 67.8–77.8 seconds per Chapter 1 round and 57.0 and 82.5 seconds in Chapter 2. The Night Shift fan zone lasted 50 and 30 seconds. Carts occupied it for approximately 33.4 and 22.7 seconds. In each run all four carts earned points at the fan. The sampling interval limits the precision of these estimates.

The local traces, scores, active graphics backend, images and reload checks are in `.diag-captures/routes/{1223-high-a,155-high-a,22345-high-a,22345-high-trace,13-high-light}` under the candidate checkout. See `.diag-captures/run/routes.json` for individual reports. See `.diag-captures/run/observations.json` for native focus and contact data.

### Full Windows route

The original package completed 23 timed Part-Time rounds across all ten regular matches. All 23 receipts matched the expected round credit. All 23 best finishes matched the save after reload. Four Chapter 2 rounds in the first series and the first Chapter 2 Match 1 test lost audio after the game window lost focus. All five repeated with focus and a signal through the finish.

- **Chapter 1 from the first match.** With an empty results table and the opening already seen, the driver finished first, first, second, third and first. The scores were 18, 37, 39, 5 and 44. The five match payments totaled 655 Store Credit. Five challenge rewards across three receipts added 850. The wallet held 1,505 after restart. Each new result left the earlier matches intact.
- **PT2-RUSH.** Across seven timed Checkout rounds, 144 positive score changes totaled 231 points. Each receipt matched its final score. There were 48 measured intervals from a spill to another pickup, ranging from 0.1 to 14.7 seconds of game time. The two instrumented matches recorded 11 of 35 incoming hits within 5 m of the Chapter 1 scanner and 7 of 24 in Chapter 2. Three different rivals contacted the cart within 67 ms in Chapter 1. In Chapter 2, three hits arrived in about 183 ms, two after the load was lost. The game recorded no active chaser during either cluster. The [1.2-second rule](playtest-02.md#pt2-rush--checkout-rush) limits new pursuit. Carts already in motion can still collide. Wyatt judges recovery and pressure under PT3-ZONES.

See the original package’s `.diag-captures/run/credits.json`, `routes.json` and `observations.json`. The uninterrupted series is in `.diag-captures/routes/112345-high-tracetour`. The table above shows the first nine rounds only.

### Completed Windows reviews

These 15 rows account for the 15 cards removed from the 26-card active board. Several had already passed on an earlier build. Each row identifies the supporting check. Wyatt’s remaining decisions stay on the [session sheet](../../PLAYTEST.md#combined-windows-build).

| Board item | Basis for closure |
|---|---|
| CH1-BUILD | The [frozen ZIP, extracted app and matching browser build](#windows-timing-build) passed on this PC. Each new client build needs a new package check. |
| PT2-FIX | [Playtest 3](playtest-03.md#closeout) completed the combined run on a copy. The [first fixes](playtest-02.md#combined-windows-playtest) and [merged QA](pt2-wave.md#merged-qa) are historical. PT3-FIX, PT3-ZONES and PT3-BALANCE cover the retests. |
| PT2-FREEZE | [Wyatt passed the Match 5 finish](playtest-03.md#4-produce-problems-match-5-finish). The [ten-match Windows series](#packaged-campaign-at-1080p) also showed moving pictures and an audio signal through the receipt. Check the later return to Standings separately. |
| PT2-RUSH | [Both chapters](#full-windows-route) showed the correct steal values, receipts and recovery intervals. The moving scanner and player review stay with PT3-ZONES. |
| PT2-RING | [Both Windows charges](#ring-contacts) reached the driver. [Forty simulations and paired steering tests](#ring-frequency) measured frequency, the fan route and defensive steering. Wyatt judges pressure and recovery in PT3-FIX and PT3-ZONES. |
| PT2-CAST | [Greg and Earl](#cast-and-earl) matched the reviewed costumes during driving, the podium and the films. Combat remains separate. |
| PT2-CARGO | [Wyatt’s rival cargo check](playtest-03.md#3-produce-problems-objectives), earlier staged spills and 38 current tests cover pickup, partial loss, knockout, refill and Kevin’s copy levels. |
| PT2-BAGUETTE | The earlier basket and spill comparison shows crust and diagonal cuts on the same textured loaf. The current asset matches its recorded digest. The size and mesh test passed. See `.diag-captures/pt2-baguette/.diag-captures/PT2-BAGUETTE-frames.jpg` in the main checkout. |
| PT2-ROOM | [Seven contacts](#original-package) covered the papers, cans, Kevin, manager, vending toy and two fridge visits. CH1-W3 keeps the physical controls and lighting check. |
| PT2-FRIDGE | The cooler in `cb4b5032` replaced the earlier review version. Both [fridge visits](#original-package) opened the shutter and reset it on return. |
| PT2-PODIUM | The podium lights and focus in `9a2610b6` replaced the comparison. The [Windows runs](#packaged-campaign-at-1080p) reached all ten podiums. |
| PT2-FILM | Wyatt approved [Cold Chain pass 12](cine-finish.md). Boss combat and physical listening remain separate. |
| PLAYTEST-01 | The [first session](playtest-BQdKtMNs.md) ended. [Individual handoffs](open-reviews.md) still apply to the remaining device, multiplayer and independent checks. |
| PLAYTEST-02 | The [second feedback session](playtest-02.md#closeout) ended on December 27. Follow-up work retains its own IDs. |
| PT2-SAVE | Wyatt approved [Save, Load and the save indicator](playtest-02.md#pt2-save) on December 27. |

### Earlier packages

The December 27 candidate `release/CH1_BUILD.json` is for [comparison](#chapter-1-package-checks) on `8227b9d5 / DireOveb`. The [parallel candidate](pt2-wave.md) `123c87e8 / rLJSKNxn` uses `.diag-captures/dec27-wave/release/PT2_WAVE.json`. Resolve it from its own checkout. Keep `release/PT2_MERGED.json` for the [combined build](playtest-02.md#combined-windows-playtest), `release/PT2_SAVE.json` for the approved save controls, `release/PT2_CANDIDATE.json` for the first fixes and `release/FROZEN_COMPARISON.json` for the original comparison. The December 27 notices check needs the matching source tree in `.diag-captures/ch1-build-dec27` with `release/CH1_INTEGRATED.json`.

## Chapter 1 package checks

December 27 · Windows x64 · `8227b9d5 / DireOveb` · `release/CH1_BUILD.json` in the main checkout. Earlier packages and Wyatt’s profile stayed separate. The ZIP, executable, build record, notices and 393 shipped media files matched. All 567 browser files matched the packaged client byte for byte. Later PERF-35, arena art, HUD and menu font changes are outside this package.

The client build and full QA passed, including typecheck, all 4,871 tests in 452 files, Knip, generated indexes, health and four replays. A Storerooms circular drive test exceeded five seconds in a three-worker run. The one-worker run passed with the original limits. See `integrated-serial.log` below.

**Comparison only.** The earlier `release/CH1_ROOM.json` package (`86a7ee6e / BvYrf4mG`) passed 4,848 tests and four replays with one worker after test timeouts. Its first drive recorded no meaningful movement. The isolated retry passed, but the original cause remains unknown. Its notices predate the additional `Metal_04.wav` credit and fail the newer notices check. Use the integrated package above.

| Check | Result on this package |
|---|---|
| Chapter 1 | Free Drive, schedule, standings, stamps and Locker opened. The first match loaded four carts. The driving check recorded focus, full forward input, 33.63 m of travel and a clean quit. |
| Staged room visits | Nine temporary checkpoints showed the correct next action for matches 1–5, failed qualification, Challenge Gary, the Phase 2 retry and Rematch Gary. Fridge contents, props, camera and Arcade focus passed. Neither campaign record changed during the visits. |
| Reduced motion | Switching it on parked the train and stopped the camera. Switching it off in Free Drive restored movement. On return, Locker focus and both save records were unchanged. |
| How to Play | The first check read focus before the menu restored it on the next frame. After waiting for the original button to regain focus, the virtual controller retried all six skipped lessons and earned six passes. Solo driving, disconnect, reconnect and boost release passed. |
| Saves | Autosave, manual save, load, failed write, retry and restart passed. Equipment, volume and mute survived restarts. A copied save moved between two temporary profiles on one PC. |

Screenshots are in `.diag-captures/desktop-8227b9d5/`. The `integrated-*` logs and reports are in `.diag-captures/ch1-build-dec27/.diag-captures/`. The earlier drive logs are `room-cup.log` and `room-cup-retry.log`. The muted driving check covers the opening route and first match. Keep the natural Match 5 finish, listening, creative review, hardware and separate-PC checks open.

## Package and verify

Run from the repository root on Windows. To package a new candidate, choose a new manifest and use a clean worktree. The packager names the folder and ZIP after the client bundle and can replace an earlier copy of the same bundle. Skip this block for an existing package.

```powershell
npm run qa
if ($LASTEXITCODE) { throw "QA failed" }
$manifest = "release/CH1_$(git rev-parse --short HEAD).json"
if (Test-Path -LiteralPath $manifest) { throw "Manifest already exists" }
npm run desktop:pack -- --freeze "--manifest=$manifest"
if ($LASTEXITCODE) { throw "Packaging failed" }
```

For an existing package, skip the build step. For the December 29 package, start from the main checkout and select the matching files.

```powershell
Set-Location -LiteralPath .diag-captures/win29
$manifest = "release/WIN_50bc6d0d.json"
```

In the selected checkout, run one set of checks at a time so that the game keeps window focus.

```powershell
foreach ($check in @("notices", "campaign-save", "cup", "howto", "saves", "cloud-save", "display", "focus", "update", "reports")) {
  node "scripts/check-desktop-$check.mjs" $manifest
  if ($LASTEXITCODE) { throw "Failed $check" }
}
node scripts/check-desktop-saves.mjs $manifest --early-panels
if ($LASTEXITCODE) { throw "Startup panel or restart check failed" }
npm run dashboard
```

Each launch checks the selected package and uses a temporary profile. Keep the window visible. How to Play uses a virtual controller. The transfer check uses two profiles on one PC. The reports check deliberately crashes only the test renderer and sends reports to a local receiver. Preserve the [private test requirements](../../PLAYTEST.md#chapter-1-private-test) before inviting anyone.

## December 19 comparison only

The rest of this page records the earlier Windows build and its limitations. [Wyatt’s session](playtest-BQdKtMNs.md) ended after Red Rock Rim. Use the steps above for the current game.

### What changed

| Work | Integrated result |
|---|---|
| Chapter 1 and locker | `51353e28` includes the five-match schedule, rival memories, break room, Gary’s three phases, skippable scenes and rewards. Continue a saved phase after a loss or quit. Restart from phase 1 for a new chance at the uninterrupted win stamp. |
| Kevin | [Identity Theft](shift-cups-work.md#identity-theft) plays on the first qualifying stamp. The game uses a fixed pink cart, English captions and temporary speech and music in one mix. Reduced motion and missing video use a text scene. Friends shows animated portraits. |
| Camera and modes | The spectator, cinematic and rival visibility changes are together. `026605c3` includes Blue Light guest recovery from `e1973a42`. Checkout Rush runs in local Cart Rave Solo and the Cup. Friends supports Classic and Blue Light. Quickplay stays Classic. |
| Last Checkout | `97588da4` entered as `bec2e5fc`. The host and guest use round time for the belts. Guest prediction applies to the local cart. The inner boundary and stationary tile checks are included. [The arena](gfx19-integration.md) remains a development preview. It is absent from the Windows map picker and public rotation. |
| Red Rock and Sundial | `857fc0a8` entered as `11d0311c`. It slows the heat shimmer and corrects ocean depth. The [combined experiment](camera-arena-review.md#gfx-reg) remains out. Keep the current crowd and Night Shift blinds. |
| Windows | `e43c232c` skips the web player count on the packaged file protocol. The folder and ZIP include the media and third-party notices. `2f43a591` restores the locker focus outline. |

### Checks and limits

1. The integrated source at `8a0e638c` passed `npm run qa` with 3,602 tests across 351 files. A separate `npm run knip` reported no findings. A focused run hit the five-second furniture test limit once. All 970 checks passed with five workers and the same limit. The full suite passed at its normal settings.
2. The built client passed 36 locker checks. Each tested row showed nine items. High driving checks in Sundial Station and Red Rock Rim used `index-Bzr-immM.js` at 1280 × 720 for eight seconds each. Captures are in `.diag-captures/drives/run-SanmH8` and `run-Kf7FaU`. The development preview loaded the Last Checkout modules and ran a 16-second Solo drive. These short checks do not establish performance or real peer timing.
3. The first packaged check found three missing player count requests. The repeat on `e43c232c` passed with no local file errors. It opened the break room and locker, rejected locked combinations, counted five stamps, played and skipped Kevin’s video, and drove among four carts. The video check supplies a reward event. The separate browser check covered the first stamp and repeat behavior. Save checks used private profiles for new and existing players. On `91756cfc`, all five Windows scripts passed. They checked the Cup, saves, tutorial with a simulated controller, focus and two update prompts. The ZIP checksum, browser files and film matched.
4. Rebuild with `npm run desktop:pack -- --freeze`. Run `node scripts/check-desktop-notices.mjs`, `node scripts/check-desktop-cup.mjs` and `node scripts/check-desktop-saves.mjs`. The [packaging script](../../scripts/pack-electron.mjs) records the exact commit, ZIP checksum and browser bundle for each new package. Keep the package and reports local.
5. Independent review, real controllers, listening, two PCs, a real relay and midrange timing remain open. Review Chapter 1 before CAMP-06 through CAMP-09. Public deployment, Steam submission and outreach need separate approval.

### Replay checks

The suite matched 200 Classic Solo steps and 600 host steps. The 9,000-step Blue Light match finished 20–0. The older Checkout Rush recordings failed when the bots first needed an unrecorded target at steps 40 and 45. Keep those files as historical evidence.

The recorder from `f87d2183` entered as `3f2d6419`. The new `.diag-captures/rush-merged.ccr` uses Cart Rave Solo, Checkout Rush, Low WebGL and the game at `026605c3`. It contains 290 target reads and 40 objective updates. All 780 steps matched with recorded inputs and with `--ai` before and after the shared belt changes. There was no first difference. Chrome timed out during navigation in the full workspace. The same source ran in an isolated folder. See the [replay procedure](../guides/replays.md).

### Other local work

For the [private marketing review](../../TASKS.md#current-work), use `.diag-captures/win29/.diag-captures/Review.html` and open **Private video drafts**. The older trailer worktree path is gone. The checkout holds nine separate `Cart-Clash-*-1440p60.mp4` exports directly in `.diag-captures`. Their headers show H.264 at 2560 × 1440 and 60 fps with AAC audio. Seven run for 60 seconds. The Getaway and Shift Cups run for 120 seconds. Shift Cups uses a staged save and an earlier Gary. Wyatt still reviews edits and rights before any use.

The short player is `.diag-captures/dec27-wave/.diag-captures/shorts/exports/index.html`. The 15 silent clips are 720 × 1280, 25 fps and 8.76–8.80 seconds long. All 32 files inside the nearby `Cart-Clash-15-shorts.zip` matched their SHA-256 checksums in the export folder. The in-points are in `exports/clips.json` outside the ZIP. See `win29/.diag-captures/run/private-media.json` and `shorts-match.json` for the checks.

In an offline browser, all 15 shorts began playing from the local gallery. The arrow keys changed clips and Escape closed the player. The browser decoded pictures half a second from each end of all nine longer drafts. See `win29/.diag-captures/run/clip-playback.json`. This was a muted playback check. Editing, listening and rights review remain with Wyatt.

The [performance notes](rave-perf-02.md) and [Storerooms follow-up](gfx-room-hud.md) retain the open timing questions. The earlier Ultra comparison in `0c96f161` used Cart Rave at 1280 × 720. Hiding both the timer and scores reduced opening gaps in two trials. The current build keeps the HUD. Repeat on midrange hardware before drawing conclusions.

The separate `4a2e04fa` commit contains agent notes and task exports. The Beads database stays local. No game assets or task records require a database in the executable.
