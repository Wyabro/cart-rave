# PT2-CLASSIC · Part-Time targeting and campaign pace

Keep the Night Shift roof for now. With Greg present, the bots spent more time targeting one another on the same roof. On Sundial, falls and knockouts rose without a jump in targeting the pilot. The scripted driver did not reproduce [Wyatt’s 24–0 finish](playtest-02.md#session-h--unauthorized-break--match-3).

## Local candidate

In each chapter, [regular rivals](../../src/progression/cupRivals.js) wait 8%, 6%, 4%, 2% and 0% longer between ordinary target decisions, respectively. The fifth match reaches the selected tier’s normal pace. The [AI](../../src/bots/brain.js) still refreshes lost targets immediately and keeps Checkout Rush’s existing upper bounds on wait time. The curve resets on a new chapter. A retry uses the same match index.

Only campaign NPCs get this adjustment. The selected difficulty, saves, bosses, handling, scoring and map geometry stay unchanged. The delay is a local proposal for Wyatt to judge. It does not guarantee a particular score or a steady increase in difficulty across different arenas and modes.

## Controlled comparison

Four Part-Time rounds per row, each 150 seconds. Each campaign scenario used both its original decision intervals and the candidate. The Solo control used the same names as Chapter 1 without the campaign behavior.

| Scenario | Wait added | Target pilot | Target another bot | Pilot hits | Pilot KOs | All KOs | Pilot falls | Credited against pilot | Mean respawn wait per round | Pilot scores |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Night Shift Solo Easy | 0% | 40.8% | 0.0% | 120 | 17 | 30 | 61 | 7 | 15.1 s | 22 / 9 / 20 / 16 |
| Night Shift with Wayne, Ch. 1 M4 | 0% | 29.2% | 0.0% | 110 | 9 | 19 | 55 | 10 | 13.7 s | 1 / 5 / 6 / 14 |
| Night Shift with Wayne, Ch. 1 M4 | 2% | 27.2% | 0.5% | 125 | 15 | 31 | 60 | 10 | 15.0 s | 24 / 15 / 8 / 16 |
| Night Shift with Greg, Ch. 2 M1 | 0% | 17.6% | 29.1% | 121 | 17 | 37 | 65 | 12 | 16.0 s | 25 / 3 / 27 / 8 |
| Night Shift with Greg, Ch. 2 M1 | 8% | 18.3% | 29.5% | 101 | 15 | 42 | 62 | 8 | 15.5 s | 17 / 13 / 15 / 14 |
| Sundial with Greg, Ch. 2 M3 | 0% | 16.3% | 27.5% | 125 | 27 | 55 | 75 | 15 | 18.6 s | 22 / 15 / 18 / 21 |
| Sundial with Greg, Ch. 2 M3 | 4% | 15.9% | 28.1% | 127 | 24 | 65 | 72 | 18 | 18.0 s | 14 / 23 / 23 / 22 |

Target shares count active bot steps with a stored target slot, including shadowing and tailing. Hits count changes in the last attacker recorded for each victim in a physics step. Falls and KOs come from finalized host events. Waiting time excludes the fall itself. The pilot chases the nearest rival, boosts regularly and ignores edges. Many falls had no credited attacker. These numbers do not measure a human’s exposure to attacks.

Across the 12 original Night Shift rounds, 326 of 351 pilot hits landed outside the ramp, stage and vent footprints. Nineteen landed over side ramps, four over the center vent, two over side vents and none over a stage. The pilot spent only 281 active steps over stages. This weak coverage leaves stage-specific problems open. No route change is justified by these runs alone.

## Repeat

Run from the integrated checkout with Chrome and a fresh output path. The [matrix](../../scripts/classic-matrix.mjs) uses Vite on loopback, a disposable browser profile per case and the [fast replay pilot](../../scripts/replay/fast.mjs). Seeds are 727, 8018, 15309 and 22600 in score order. A fixed countdown and separate bot random stream keep the simulation independent of render speed.

```powershell
node scripts/classic-matrix.mjs .diag-captures/classic.jsonl 4 2
node scripts/classic-matrix.mjs .diag-captures/classic.jsonl --report
```

Codex self-review on `f69c3eb6` plus the candidate. The isolated Vite run passed the match index to `markCupRivals` in memory. An integrated smoke repeated seed 727 with the real call in roundLifecycle.js and matched both Wayne rows for that seed. All 28 rounds completed 9,000 steps. The Wayne control at seed 727 matched the repeat’s per-cart statistics, falls and scores. Earlier pilots with variable countdown length were discarded. Raw local evidence is in `.diag-captures/dec27-classic/.diag-captures/matrix.jsonl` and `stable-a.jsonl` from the parent repository.

The eight focused suites passed 180 tests. Four regression replays passed, including 7,200 bot decisions. Chrome verified the existing Storerooms AI fixture for 1,200 steps. Independent code review found no blockers in the match-index wiring, timing and replay capture. Wyatt’s verdict on the curve remains open.
