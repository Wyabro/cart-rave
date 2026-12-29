# Local Playwright checks

## Overnight run

1. Double-click [Start.cmd](../../tools/overnight/Start.cmd) in Windows and press **2**, **4**, **6** or **8** for that many hours. From a terminal, use `npm run overnight -- --hours 2`. Plain `npm run overnight` still runs for eight hours. Keep the window open and the computer awake. Codex can be closed.
2. Leave the checkout unchanged during the run. The browser uses one instrumented production build under `.diag-captures/overnight/<run>/build`. The local Worker and Node replay fixtures load from the checkout. Running QA or rebuilding `dist` can reload the Worker and interrupt Friends. No game files, desktop saves or public rooms are used for writing. This runs locally without an AI service. It uses the CPU, GPU, RAM and disk.
3. Open `.diag-captures/overnight/Latest.html` or the printed `Review.html` path. Refresh for progress. Keep the run folder together so links to local evidence work. To end early, create an empty file called `STOP` in the printed run directory. The current case finishes first.

The runner needs installed Chrome and project dependencies. All durations use the same six workloads. An eight-hour run allocates the budgets below. A two-hour run gives each workload a quarter as much time. Short runs cover fewer combinations.

| Eight-hour budget | Workload |
| --- | --- |
| 180 min | Full rounds with three bots against an automated driver that follows live objectives and steers around hazards. Cycles through 39 Solo combinations. Classic and Blue Light Special cover six arenas. Checkout Rush uses Cart Rave. Each runs at Easy, Medium and Hard. |
| 90 min | Full Hard Classic matches with repeated boost and hop, alternating turns or reversals across all six arenas. |
| 60 min | Five consecutive Play Again cycles per arena with 45 seconds of driving each. Samples animation frames, audio and GPU resource counts, and JS heap after garbage collection. Uses the existing rematch growth check to distinguish sustained increases from one-time warmup. |
| 60 min | Both chapters on all three difficulties, plus a separate early-skip case. Checks the real menu, arena, rules, forced win, save reload, places, qualification, rewards and Chapter 2 access. Synthetic boss results exercise Phase 2 loss and resume, then victory and stamp grants. This does not test fighting the bosses. |
| 60 min | Two Chrome contexts and a temporary loopback Friends Worker. Each rotation covers six arenas at 0, 50 and 100 ms each way with boosts and hops. Six more cases vary delay between 25 and 125 ms every four seconds and test reversals or alternating turns. Both clients must load the requested arena and agree at the scripted podium. These checks cannot establish internet or two-PC performance. |
| 30 min | Six opening frames against local references, followed by deterministic playback of four checked-in fixtures including host input and bot decisions. These are regression fixtures, not recordings of every overnight match. |

Each workload repeats until its time budget expires. The runner finishes the current case before switching. Longer cases reduce the next block's time. The final case can run past the target. A hung case has a separate timeout. The runner continues after failures and stops repeating a workload after a full cycle of consecutive failures. It stops before a new case if less than 1.5 GB is free. Each run keeps its private build, logs, samples and images. The runner flushes each sample and completed case to disk. A damaged comparison file from a previous run produces a warning and does not block the next run. There is no automatic deletion.

| Command | Use |
| --- | --- |
| `npm run overnight -- --hours 2 --plan` | Show the two-hour schedule without starting Chrome. The case counts show the size of each rotation. |
| `npm run overnight -- --smoke` | Run 18 short cases once. Forced scores are excluded from balance conclusions. |
| `npm run overnight -- --hours 2` | Scale the schedule to a different duration from 1 to 24 hours. Short runs can miss combinations. |
| `npm run overnight -- --record-visuals` | Replace all six local visual references from a trusted build after the set passes capture checks. This shares references with the focused visual command. Normal runs never approve frames. |
| `npm run overnight -- --report <run-folder-name>` | Rebuild the report from completed cases after the runner has stopped. Use the folder name only. |
| `node --test tools/overnight/suite.test.mjs` | Check scheduling, counters, comparisons and HTML generation without a browser. |

### Reading the report

Start with the review queue. Red means an assertion, runtime error, replay mismatch or timeout. A changed screenshot also returns a nonzero exit code. Missing references are marked as capture-only. The runner attempts screenshots on browser failures. A killed or crashed browser may leave only logs. `jobs.jsonl` holds finished cases. Open a case's `stats.json` for all counters, `events.json` for match events or `samples.jsonl` for individual rematches and campaign stages.

**Balance.** The private build uses the game's route planner to steer the local cart through normal controls. The same policy pursues a nearby rival in Classic, holds the live ring in Blue Light and collects and delivers bags in Checkout Rush. It keeps the human slot and can still fall, get hit and lose. The driver's decisions and unassisted falls help check whether a match is useful. Treat its scores as a benchmark for this driver. Human difficulty still needs a playtest. Comparisons separate these matches from older scripted rounds. Stress, performance and Friends keep their repeatable keyboard patterns.

**Friends.** A large correction is a gap of at least 6 m between the guest's predicted and corrected positions after replay. The guest applies host physics immediately and can catch up visually over at most 150 ms. For a fresh launch, travel at the host's velocity during replay must explain at least half the gap in the correction direction and leave under 6 m unexplained. When the guest processes a batch of updates, confirmed host movement can also explain a forward correction up to 12 m. A single fresh, consecutive snapshot can also move the predicted cart across the host position during input replay. If the predicted and replayed positions are each under 6 m from the host, the guest can smooth that movement over 150 ms. The raw counter includes all three types.

Inspect `corrections.json` for host velocities, each replayed input and its resulting position and velocity, nearby host hits and KOs, and displayed movement after each correction. `snapshotStride` measures the change in host sequence number between guest simulation updates. The time gap uses consecutive host timestamps when available. The review queue flags missing traces, large corrections without smoothing and any live display step of at least 6 m. It also flags steps that exceed expected travel by more than 2 m. Expected travel uses the higher speed at either end of the frame. Score mismatch samples count checks during play. The report flags consecutive differences spanning at least two seconds. Compare both score tables in the trace. The `scoreEvents` list includes host and guest score changes, host knockouts and Spill Bonus awards, with epoch times in milliseconds. Check whether the same slot reaches the same total before the next award. The scripted podium can conceal a missing update during play. The final score and winner must agree.

**Frame timing.** The performance table links `frames-<cycle>.json` for intervals of 100 ms or longer. The review queue highlights the five worst affected samples. Compare the game's CPU counters on both sides of each gap with browser long tasks, focus state and events. The renderer counter times CPU calls. It cannot establish how long the GPU took. A nearby KO or another app using the machine can be a lead. Confirm causes in a repeat run.

The Friends table links host and guest frame peaks to `frames-host.json` and `frames-guest.json` when a gap reaches 100 ms. In `corrections.json`, `frameGaps` lists the longest overlap of each gap with a gap on the other client and with a late test runner timer. The independent timer runs every 20 ms and logs intervals of at least 60 ms. Overlap identifies simultaneous delays. It cannot establish the cause. Compare the browser frame timestamps with `callbackGapMs`, layout and script timings to check whether callbacks ran late. The private browser saves automatic diagnostic uploads in the case folder. A host send gap over one second can trigger a `capture-net-*.json` bundle. The review queue links these captures. Captured assertions and game errors still fail the case.

Treat physics warnings as leads. The private build checks each physics step during balance and stress matches. It records horizontal speed separately from vertical speed. A horizontal speed above 85 m/s needs a matching ram impulse. It flags vertical speeds above 85 m/s separately. A position jump exceeds possible travel by more than 0.5 m. The movement history resets at sudden death and ignores spectators.

Inspect `events.json` for velocity before and after contact, rotation, spin and the objects in contact. The report counts observed fan launches and slower rebounds against a cactus or the central furniture separately. A height above 15 m without a matching fan launch stays in the review queue. A cart below Y = −1 m for five seconds triggers a warning even if it is moving. A distance under 0.65 m between cart centres triggers an overlap warning with both positions.

Bot movement and heat maps are sampled about every 200 ms for balance and 75 ms for stress. A bot inside the Blue Light zone that scored within the last three seconds can hold position. Its stall event stays in the log with `scoringHold`. The maps show recorded activity in 4 m cells. Empty space may be inaccessible. Opening positions and win rates are observational. All three bots share a difficulty, and score units vary by rule. A targeted boost counts once if it contacts its selected rival within 1.5 seconds.

Trends match the previous completed full run of the same duration by workload and settings. Watch for CPU or GPU contention before attributing changes to a build. The smoke run and explicit reference runs never become the comparison night.

## Focused commands

Run `npm run build` first. The tests serve the existing `dist` directory on loopback. They use installed Google Chrome at 1280 × 720 with High graphics and disposable browser storage. Run one performance job at a time on the same machine with other games closed.

| Command | Coverage |
| --- | --- |
| `npm run playtest -- campaign` | Starts a fresh Part-Time campaign, opens all five Chapter 1 schedule entries through the UI, drives briefly and forces a score and clock finish. Reloads after every match and checks completion and difficulty in the newest save. Excludes bosses, Chapter 2 and natural difficulty. |
| `npm run playtest -- visual` | Captures the first running view including HUD for Cart Rave and Storerooms. Compares 64 × 36 samples to allow for animation. Flags dark frames, mean channel change of 15 or more, or at least 12% of samples changing by over 40. Small UI or texture differences can escape detection. |
| `npm run playtest -- bots` | Rotates full Hard Solo rounds for eight hours, finishing the current match at the limit. The local cart is idle. Each match starts in a fresh context. Checks for movement, nonfinite coordinates, speed at or above 500 m/s, browser errors and a five-minute round timeout. Logs scores, winners, peak speeds and wins by slot for balance review. |
| `npm run playtest -- perf` | After four seconds of warmup, measures three six-second animation frame windows. Compares median FPS and median 95th-percentile frame interval in milliseconds. Measures JavaScript heap in MiB after garbage collection. GPU and native memory are outside this check. |

Use `--arenas classicRecord,backrooms` to select Solo arena IDs. Limit bots with `--hours 2` or `--rounds 3`. Use `--quick` for a single accelerated smoke match with a forced local victory. Exclude these scores from balance analysis.

## Local baselines

1. On a known good build, run `npm run playtest -- visual --record` and review the PNGs.
2. Run `npm run playtest -- perf --record` with stable GPU load.
3. Rebuild after changes and run both commands without `--record`. Inspect any differences before replacing references.

Results are stored in `.diag-captures/pw-regression/<mode>-<timestamp>/results.jsonl`. Check the loaded bundle name as well as Git HEAD since the checkout can change independently of the build. Each failure attempts a screenshot. The ignored `baseline/` directory holds machine-local references. Recording replaces only the requested mode and arenas after the run passes.

Performance fails below 80% of baseline FPS, above 130% of baseline frame interval plus 3 ms, above 120% of baseline heap plus 8 MiB, or at 64 MiB of retained growth. Repeat unexpected failures under comparable load before attributing a change to game code.
