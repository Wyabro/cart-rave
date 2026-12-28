# Cart Clash · December 27 private candidate

Windows x64, commit `123c87e8`, bundle `rLJSKNxn`. The local worktree is `.diag-captures/dec27-wave` under the main checkout. Paths in the table start there.

| File | Purpose |
|---|---|
| `release/PT2_WAVE.json` | Version, executable, archive and SHA-256 |
| `release/CartClash-rLJSKNxn-win32-x64/CartClash.exe` | Local Windows candidate with Steam disabled |
| `.diag-captures/wave.html` | Room comparison, boost lesson, receipt framing, cart models and silent film previews |
| `.diag-captures/shorts/exports/index.html` | Local short video player and trailer notes |

The isolated candidate includes the menu, fridge, cargo, Checkout Rush and baguette work through `3188a116`. Earlier packages and the Earl Phase 2 checkpoint remain separate. Keep the candidate private. No distribution, pricing or release decision was made.

## Gameplay and art

- **PT2-CLASSIC**. [28 automated rounds](pt2-classic.md) found different targeting with the two casts on the same roof. Keep the layout. Try the chapter pacing curve locally. The scripted driver did not reproduce the Sundial shutout.
- **PT2-TRAIN**. [Six lessons and the drift comparison](pt2-training.md) cover two bursts and two full boosts. The powered exit charges faster. The comparison found no extra turning angle over a hop on that route.
- **PT2-ROOM**. Both chapters share the roster for shadows, markings, models and collisions. Cross the right aisle and hit the paper stack or cans directly. Chapter 2 keeps Gary. The vending toy is separate.
- **PT2-PODIUM**. The camera now restores the requested offset if another lens operation clears it. The original trigger remains unknown. Thirty High views across six arenas plus five reduced-motion Ultra views on Night Shift passed. The candidate uses softer upright beams. Blur and sweeping lights remain comparison images.
- **PT2-CAST and PT2-BAGUETTE**. Greg and Earl use fewer accessory triangles with unchanged draw counts. The baguette uses the [original scored loaf](playtest-02.md#session-h--match-1). Check the character details in motion.
- **PT2-FILM**. Stakeout separates the two moustaches and shows the return train. Lockdown shows Greg reaching the barrier. The cuts retain their dialogue and runtime. Review the timing with sound before approving them.

## Private edits

The 15 silent 720 × 1280 edits are 8.76–8.80 seconds each. Clips 01–10 use archived Solo footage from `.diag-captures/combat13`. Clips 11–15 use a new Night Shift Blue Light round on `DQh9kWAF`. The player cart used scripted inputs against bots. Source paths and in-points are in `clips.json` beside the local player. The final three cuts use revised in-points. All 15 played in Chrome and the last three passed the 450 ms freeze scan. The local archive is `.diag-captures/shorts/Cart-Clash-15-shorts.zip`. Keep these drafts separate from genuine Friends reactions, two synchronized viewpoints and a verified last-second win.

Review [25 creator leads](creator-shortlist.md) before outreach. The [private setup checklist](steam-onboarding.md) covers account work. The [audio ledger](audio-clearance.md) identifies source evidence, gaps and temporary recordings. Retain private licenses outside Git.

## Verification

The ZIP, executable metadata, desktop notices and all 393 shipped media files matched the candidate. The gallery combines isolated comparisons. A code review covered the six gameplay and art changes and the live Cup match index. Human judgments of pacing, sound, presentation and accessibility remain open.

The final full QA run passed 4,851 of 4,854 tests across 451 files. The architecture and ZIP tests exceeded five seconds. The remote input test reached its 80 ms stale threshold during a shorter requested wait. All 128 tests in those three files passed with one worker using their original limits. No timeouts, tolerances or fixtures were changed. The full parallel run remains red.

Build, typecheck, Knip, generated indexes, health checks and all four replay regressions passed separately. The regressions include 7,200 bot decisions. Earlier integration testing caught the Stakeout test selecting the new bay in place of the moving tug. The test now locates both by name and checks that the last basket enters the bay.

The Windows checks used disposable profiles. Chapter 1 drove 33.61 m and quit after the save. Autosave, manual save, load, failed write and retry, settings restart, transfer, display, updates and crash reporting passed. A virtual controller navigated the tutorial and skipped its lessons. The separate browser course check completed them.

Focus remains open. The first run recorded an extra loss of focus after switching windows. A second run passed minimize and window switching, then found background audio muted after entering fullscreen with F11. Another Cart Clash build was open. The cause is unconfirmed.

Both 12-second Night Shift drives ran without browser errors. The 30-frame Cart Rave check returned no black frames. Chrome verified 1,200 AI replay steps. The 15-second Night Shift samples at 1080p averaged 117.4 fps on High and 111.9 on Ultra. The worst gaps were 275.1 and 210.8 ms. Other processes were active. Investigate the gaps under controlled load before making performance claims. See `.diag-captures/arena-performance.json` in the candidate worktree.

The release coordinator should keep the existing candidate separate from the alternate Break Room implementation in `30152d77`. The live reduced-motion follow-up in `5663fefa` builds on this wave but is outside this package.

## Swarm follow-up

The follow-up uses the same game source as the package, plus a [training cue fix](pt2-training.md#release-cue-check). The [Classic comparison](pt2-classic.md) now includes changing cargo weight and temporary directives. Neither the Windows package nor the saved campaign changed.

- **Training.** Chrome reproduced four bad release recommendations across 24 timing checks. After the fix all 12 recommendations earned a short mark. All six lessons passed. Check the cue with a new player.
- **Classic.** With normal decision intervals, the Greg cast targeted the pilot on 19.4% of active steps against Wayne’s 32.4% on Night Shift. Their actual hits on the pilot were 37 and 24 respectively. Keep the layout. The trials do not justify another change to difficulty.
- **Podium and Break Room.** Geometry checks covered six arenas, eight screen shapes and normal and tied results. All 96 projections cleared the receipt. At square and near-square sizes, check name contrast against the translucent fade. Ten scripted room approaches covered both chapters, both prop piles and the remaining parked characters.
- **Cast and film.** Probes found matching poses when sampling forward and backward. Greg’s disguise change leaves his face bare for 112 frames at 60 Hz. With reduced motion, Lockdown keeps the three sounds while suppressing Greg’s gate bumps. Check whether the gag still reads with sound.
- **Driving.** The isolated browser build `index-BlmsxFsm.js` passed 10-second Sundial drives and 15-second samples on High and Ultra with zero browser errors. High peaked at 46.5 ms during play. Ultra reached 110.8 ms during play and 200.2 ms on entry. Other work was running. Repeat in isolation before judging performance.

**QA on `21e4c3fb` plus the follow-up.** The host input test now checks the 80 ms test threshold and expiry at 81 ms using a controlled clock. The architecture, ZIP and input checks passed in the integrated run. Build, typecheck, Knip, generated indexes, health and all four replay regressions passed, including 7,200 bot decisions.

Full QA with four workers ran all 451 files. 4,848 of 4,861 tests passed. The other 13 timed out across ten files. Running those ten files with one worker passed all 326 tests with the original limits. The machine reached 100% CPU use during that run.

Local evidence starts in `.diag-captures/pt2-swarm-qa/.diag-captures/` under the main checkout. See `before-course.json`, `after-course.json`, `classic.jsonl`, `drives/`, `sundial-perf.json`, `qa-integrated.log` and `isolated-groups.log`.

## Merged QA

Merge `aaca5c38` combined `be9e5a09` with the live Break Room settings and UI changes at `8d126113`. Build `index-BIvYtSCc.js` passed full QA with three test workers. All 4,864 tests across 451 files passed, including the previous timeouts. Test limits and replay tolerances stayed unchanged. Typecheck, Knip, generated indexes, health checks and four replay regressions passed. Chrome also verified 1,200 Storerooms steps with bot decisions.

Both 10-second Sundial drives passed without browser errors. The 15-second samples recorded maximum frame gaps of 103.5 ms on High and 410.8 ms on Ultra. On `8bf89831`, both drives passed again and maximum gaps were 60.8 ms and 75.0 ms respectively. The builds and system loads differed, so these samples do not establish the cause of the spike.

In the next full run at `94f6572c`, the Storerooms floor test exceeded five seconds and the tutorial playback worker timed out on startup. CPU use reached 100%. All 19 tests in those two files passed in isolation.

After the graphics, arena and UI merges, `8bf89831` built `index-CFW5PPQq.js`. With two workers, full QA passed all 4,878 tests in 452 files, including both affected files. All four replay regressions passed with 7,200 bot decisions. The 13 capture and Windows tooling tests also passed separately at `8b31ed3e`.

The Windows candidate above is unchanged. See `qa.log` under `.diag-captures/merge-<commit>/.diag-captures/` for `aaca5c38`, `94f6572c` and `8bf89831`. The first and last directories also contain `merge-sundial.json` and `drives/`.

## PT2-TECH integration

**Combined Windows build.** `49692b7c / DvrpMf9n` adds the local FEEL-01 driving feedback to the verified PT2 changes. The manifest is `.diag-captures/pt2-finish/release/PT2_COMBINED.json`. The portable ZIP and executable are in the same release directory. The Electron tests used temporary profiles. Keep the earlier Windows candidates and the Earl Phase 2 save separate.

Build, typecheck and full QA passed with three workers. All 5,039 tests in 462 files ran. The four replay fixtures passed and Chrome verified 1,200 Storerooms steps with AI. Both packaged focus runs, the Chapter 1 drive and quit, campaign autosave, manual save, load and restart passed. The ZIP, notices and 407 media files matched. High and Ultra Night Shift drives ran ten seconds each with no browser errors. See `qa-combined.log`, `combined-*.log` and `drives/run-yZccMp` and `drives/run-RpzI5g` in the integration worktree’s `.diag-captures/` folder.

The final 15-second 1080p Solo samples peaked at 117.9 ms on High and 46.4 ms on Ultra. Host CPU peaked at 98.6% and 98.7% respectively. Keep the quiet-machine check open. See `combined-perf.json`.

**Comparison build.** Local Windows x64 build `271bf32b / B8QeeUEi` includes the committed CINE-13 media inventory. The comparison build and player saves remain separate. Find the manifest in `.diag-captures/pt2-finish/release/FROZEN_COMPARISON.json` under the main checkout. Logs below are in that worktree’s `.diag-captures/` directory.

### QA and desktop

- The architecture tests share read-only tree snapshots. ZIP creation and validation run in Node. An independent reader and .NET matched all five test payloads, including empty, compressed and UTF-8 entries. The CrazyGames limits are unchanged.
- Three tests exceeded five seconds during the first run under load. The integrated run with three workers passed 5,002 tests across all 461 files, including matchmaking and the Git hook. Architecture took 97 ms and ZIP took 46 ms. Typecheck, build, Knip, generated indexes, health and four replay fixtures passed, including 7,200 bot decisions. No test budgets or input thresholds changed. See `qa-final.log`.
- Electron reports native focus on startup and window transitions. A pending music start can no longer run through a blur. Rapid focus changes reconcile against the current audio context. A visible cinematic keeps its clock while muted. Both packaged focus runs passed minimize, window switching, F11, Alt+Enter, user mute, cursor recovery and neutral controls. Display settings survived restart. The Chapter 1 drive covered 33 m and quit. Campaign autosave, manual save, load and restart passed on temporary profiles. The ZIP, executable, notices, Draco and 407 media files matched. See `final-1-focus.log` through `final-6-display.log`.

### Night Shift

The roof uses two material groups. Matching plinths, spawn platforms and billboard posts share draws. The mirror skips buried geometry and keeps fans and breaker panels. Equalizers, rotors and particles write only the instance data that changes. The original lights, traffic detail, motion cadence, AgX, HDR bloom and collider order remain.

Fixed 1280 × 720 views at 7.25 s compared `903f002e / nPQp8UFB` with `271bf32b / B8QeeUEi`. Counts come from the game canvas only, excluding menu previews. See `game-draws.json`.

| View | High WebGL2 draws | Ultra WebGPU draws | Fewer triangles per frame |
|---|---:|---:|---:|
| Deck | 140 → 124 | 142 → 126 | 77,024 |
| Stage | 138 → 124 | 140 → 126 | 77,000 |
| Edge | 102 → 87 | 103 → 88 | 77,036 |

Codex self-review on the rendering integration `02726ef6 / CAVxaCWk` covered both 12-second drives, six matched views and 30 black-frame samples per preset. No black frames or browser errors. Mean RGB brightness changed by less than 0.2% per matched view. HDR bloom stayed at 1.05. See `drives/`, `compared.json`, `pixel-checks.json` and `black-*.json`.

The 32-second 1080p Solo route used three hard bots. Bot movement and impacts vary. Host CPU peaked at 100% on every run. These samples do not establish a frame rate gain.

| Loaded run | Mean draws | Mean triangles | 99th percentile frame | Worst gap | Frames over 50 ms |
|---|---:|---:|---:|---:|---:|
| High before | 260 | 753,219 | 25.0 ms | 1,318.0 ms | 10 |
| High integrated | 243 | 651,255 | 21.4 ms | 135.8 ms | 6 |
| Ultra before | 247 | 752,113 | 18.0 ms | 593.0 ms | 7 |
| Ultra integrated | 258 | 684,056 | 17.9 ms | 300.2 ms | 4 |

Separate 22-second traces of `CAVxaCWk` caught a High animation callback at 166.7 ms elapsed and 7.3 ms of thread CPU. Ultra’s 117.9 ms gap overlapped a 121.6 ms interval between renderer tasks. The traces show waiting but cannot identify the source of every pause. See `before-loaded.json`, `after-loaded.json`, `candidate-trace.json` and `trace-summary.json`.

The 30% CPU preflight timed out after two minutes on both the baseline and the rebuilt Windows client’s browser bundle. After the other PT2 checks closed, the separate loaded run on `B8QeeUEi` still reached 98.0% CPU on High and 98.3% on Ultra. High peaked at 242.9 ms and Ultra at 303.6 ms. Keep the intermittent gaps open. See `final-quiet.log` and `final-loaded.json`. To repeat on an idle PC, run the following in the integration worktree against the matching browser build.

```powershell
node scripts/arena-perf-baseline.mjs --dist dist --arenas rooftop --presets high,ultra --duration 32000 --idle-cpu 30 --out .diag-captures/quiet-repeat.json
```
