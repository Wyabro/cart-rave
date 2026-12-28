# Local Playwright checks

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
