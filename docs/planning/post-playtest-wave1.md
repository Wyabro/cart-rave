# First development checkpoints after BQdKtMNs

Codex self-review. Local test branch `codex/post-lead` starts at 9a9bf2aa. Specialist branches started at 266517fd. Combined client 714cdff0 built as `index-JIjl_gZ9.js`. Paths below start at the main checkout. Independent review, live multiplayer, matched performance and Wyatt’s approval remain open.

The final `npm run qa` passed 3,620 tests in 351 files, Knip and replay regression. The first run failed in the Workers runtime and on the old braking expectation. Workers passed outside the sandbox. Restoring the missing worktree-local skill copies fixed the health check. See `.diag-captures/post-lead/.diag-captures/qa-final.log`.

## Blue Light

`codex/post-blue` b88a8f9b owns simulation bot decisions, mode tests and `scripts/replay/blue-light-stats.mjs`. Bots brake near the zone, ignore distant opponents and hold without starting a stuck recovery. Aggressors can defend farther from the center than lurkers. The lead added diagnostic tests for braking near a circle, preserving the distant rim rule and holding still.

Hard Solo, three bots, W+A driver. Sum the host scoring mask samples across bots. These short runs started in different zones. They cannot prove an improvement against an idle player.

| Arena | Steps | Zone | Seconds inside | All exits | Points |
|---|---:|---|---:|---:|---:|
| Sundial | 1,200 | NE to SE | 11.93 → 28.23 | 18 → 9 | 3 → 8 |
| Storerooms | 900 | SW to SE | 8.47 → 15.18 | 13 → 4 | 1 → 4 |

Use `.diag-captures/post-blue/.diag-captures/` with `zone.ccr` and `after.ccr` for Sundial, `base.ccr` and `fixed.ccr` for Storerooms. Original recordings matched before edits. Recorded controls still matched after edits. Recomputing old decisions first changed Sundial cart 3 throttle from 1 to −0.8 at step 80. Storerooms first reported `Unexpected NPC read zone` at step 108 when a nearby bot kept the zone after a 0.99 roll. Both new recordings matched with `--ai` on the combined branch. Keep all recordings.

Storerooms time below 1.4 m/s outside fell from 0.63 to 0.40 seconds. One bot spent less time inside. The full comparison below supersedes the short samples.

### Full idle comparison

Codex self-review on `codex/post-lead`, starting at a1a27b30. A blocked path across a square hole could project the target onto the bot itself. The regression test reproduced this failure. Bots now select a visible corner and steer toward it. They track motion across decisions, reconsider displaced guards on the next step and brake for a predicted exit. Nearby bots use short rams without opportunistic boosts. During the last two seconds of the public warning, defenders aim at the next circle and late arrivals can head there.

Run `node scripts/blue-light-matrix.mjs .diag-captures/fresh.jsonl` from the integration worktree. The runner boots local Chrome Solo on the real arena and advances the host game flow, Rapier and scoring for 9,000 fixed steps without drawing regulation frames. It uses an idle human, fixed rosters and a fixed schedule seed per scenario. For Cups, it creates prior results in a private profile and launches the scheduled match with Karen, Kevin and Wayne. It checks the active difficulty, roster and level. This isolates the two Blue Light fixtures from unrelated campaign scenes.

The three runs are `baseline.jsonl`, `trial.jsonl` and `final.jsonl` in `.diag-captures/post-lead/.diag-captures/`. All 63 rounds reached the podium. Compare one 150-second round per cell before and after. Initial conditions can vary outside the seeded portion. Each cell shows **mean seconds inside per bot / total bot points** on the final build.

| Match | Easy | Medium | Hard |
|---|---:|---:|---:|
| The Storerooms | 99.29 / 114 | 99.79 / 113 | 104.86 / 119 |
| Cart Rave | 124.62 / 143 | 128.90 / 148 | 122.69 / 141 |
| Sundial Station | 132.71 / 153 | 124.29 / 143 | 129.80 / 151 |
| Night Shift | 132.22 / 152 | 132.22 / 152 | 131.02 / 149 |
| Red Rock Rim | 120.14 / 139 | 116.91 / 134 | 118.46 / 136 |
| Produce Problems 2 | 94.60 / 107 | 109.33 / 126 | 97.52 / 111 |
| Produce Problems 5 | 90.52 / 101 | 89.23 / 100 | 106.12 / 121 |

| Measure across 21 rounds | Before | Final |
|---|---:|---:|
| Seconds inside per bot | 98.10 | 114.53 |
| Seconds to enter after a move | 3.49 | 1.69 |
| Points per bot per minute | 14.86 | 17.48 |
| Same-circle exits | 1,087 | 729 |
| Exits without a ram timestamp in the previous 1.5 s | 67 | 63 |
| Respawn starts | 152 | 109 |
| Slow intervals outside | 5 | 2 |
| Bot wins against idle | 21 | 21 |

The ram timestamp is an estimate of unforced exits. It misses some contact and cannot prove cause. The intermediate run had 69 such exits, which prompted the extra rim brake. Count a slow interval at two continuous seconds under 1.4 m/s outside without a pending respawn. Both final flags were during Red Rock falls at Y −55 and −61 m. No final on-deck stalls met the threshold. All bots scored in all three zones. Cup respawns rose from 50 to 55 despite improved scoring. Check those falls and difficulty balance against an active player. An idle opponent cannot establish human difficulty.

### Replay checks

The client built as `index-8wPiKfFO.js`. Seven tests timed out during concurrent browser runs. Standalone `npm run qa` passed all 3,626 tests in 351 files with the original limits, Knip and replay regression. See `bot-qa-alone.log`. This is Codex self-review. Independent review, hardware performance and live Friends checks remain open.

Recordings use the a1a27b30 base. Keep all files, including mismatches. Storerooms Hard Blue Light `warning.ccr` matched 3,300 steps with old decisions and recorded inputs on the revised build. New decisions first request an extra elapsed-time read at step 81 after cart 1 leaves the inner hold radius. The trial `new-warning.ccr` first differs at step 441 on final steering, cart 1 throttle 0.97067 → 0.83107. Restoring trial motion tracking and braking in the diagnostic runner matched 3,300 steps. Final `rim-warning.ccr` matched all 3,300 with `--ai` through the move. Storerooms Classic f8a36dc4 matched 8,991 and Cart Rave Checkout Rush 026605c3 matched 780 with `--ai`.

## Night Shift

`codex/post-roof` 6e41ae14 owns rooftop geometry, Night Shift materials, visuals and level tests. Stage area fell from 144 to 100 m² each. Ramps narrowed from 8 to 7 m. Vents widened from 4.2 to 5 m. Removed two edge barriers and four solid corner supports. Bot avoidance uses the revised boxes. Lighting and global hit strength stay unchanged.

In `.diag-captures/post-roof/.diag-captures/`, Classic `roof-before.ccr` matched 600 steps before edits. After geometry changes, cart 1 X first differed at step 51, −16.115703582763672 versus −16.11566734313965. `roof-new.ccr` matched 600 steps on the combined branch. Both captures report base 266517fd.

Isolation on 6e41ae14 reproduced the exact step 51 difference with new ramps alone. The old Rapier snapshot still reads live JavaScript ramp data. On the west ramp, the surface velocity changed from −6.857 to −6.141 m/s. Relative vertical speed crossed the 1.5 m/s grip threshold from 1.594 to 0.878. Restoring both original ramp dimensions moved the first difference to step 99. Restoring vents moved it to 185. Restoring the original stage and support hazards matched all 600 with either collider handle set. See `roof-replay-isolation.txt`, `isolate.mjs` and `probe.mjs` beside the recordings. All 61 focused tests passed. Keep both recordings paired with their own layouts. No tolerance or baseline change.

### Matched driving checks

Open `.diag-captures/post-lead/.diag-captures/night-comparison.mp4` from the main worktree. The left view uses the three roof files from 266517fd. The right uses 42074b66 with the lower knockout point. Five staged Solo Classic shots use the High driving camera. The times start at the same action in each clip. Video timing can differ by a frame or more.

Run `node scripts/night-shift-contacts.mjs .diag-captures/night-test current` with a new output folder. Repeat with before, moderate or strong. Add video for footage. The local server disables random bot actions. The batch advances host physics and scoring at fixed steps. Each layout has 24 hits, 13 vent probes and two ramp drives. Compare reports in night-old, night-new, night-mid and night-hard under the lead capture folder.

1. At 23 m/s both side hits now scored. Neither scored before. At 27 m/s with boost all four corners now scored. None scored before. All 12 prototype knockouts awarded two points to the attacker. No 16 m/s hit scored on the prototype. One original open edge hit scored at that speed. These tests sample specific starting positions.
2. Open edge hits at 23 and 27 m/s took 533–550 ms from crossing −2 m to knockout before and 683–717 ms after. The roof now uses −13 m. Respawn took 1000–1017 ms. The 900-step rooftop Classic replay roof-timing.ccr from 42074b66 matched before and after. Host tests checked the awards separately.
3. All six aimed launches reached a stage at 27/20 m/s horizontal/vertical. Both 2.3 m offsets now work. All three 2.7 m probes missed. At 31/20 all six still landed, but angled runs ended closer to the edge. At 38/25 all six missed and both angled runs fell. Keep 27/20.
4. Classic host snapshots at 18 and 27 m/s passed 102 → 112 of 112 travel routes. Both passed 28 climbs, 40 short routes and 16 side entries. Descents improved from 18 to 28 of 28. Removing the old supports alone also restored all descents. Long climbs took at most 1.083 s and descents 1.15 s. All four center guard probes blocked. Eight lateral probes flagged on both layouts. They passed at least 8.61 m from the centerline, outside the 3.5 m half-width. The old check only uses height and distance along the ramp. See `.diag-captures/post-roof/.diag-captures/ramp-summary.txt`.

Codex self-review covered the contact reports, video samples and level cleanup. Independent review, human handling, spawn checks and Friends remain open.

## Controller and Rush

`codex/post-pad` 19a846a7 supplied haptics, storage, menu logic and input tests. Lead supplied markup, styles and `node scripts/check-input-menu.mjs`. Run after building. Chrome and unpackaged Electron passed twice with fresh profiles. The second run checked scaled pulse magnitude at 95%, zero strength, removal and saved Off. The simulated device appeared without a connection event. Screenshots are in `.diag-captures/post-lead/.diag-captures/` under chrome and electron prefixes.

Rush remained selectable after refresh and arena changes. No Rush tuning or eligibility edits. Check the packaged app, original save and physical USB controller during the next grouped session. A pulse request cannot confirm motor response.

## Coordination

Gemini has presentation work through 0282803c on its separate branch. Keep scene, art, UI exploration and audio direction there until review. The separate Checkout agent edits the main worktree and shared tracking files. Reconcile those rows before merging. Keep the release phase unchanged.
