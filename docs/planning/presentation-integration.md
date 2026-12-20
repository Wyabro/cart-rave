# PRES-028 · Presentation integration

Codex self-review of the local integration from cart-clash 9217586a and selected files from 0282803c. The standalone UI and its design study are excluded. No release change.

## Final checks

The client build on d7192b93 produced index-Cm3tMDq5.js (437 modules, 629 ms). Full QA passed, including TypeScript, 3,649 tests in 354 files, Knip, architecture, briefing and health. The initial sandboxed Workers run failed. The full repeat with local database access passed. Replay matched classicRecord Classic at 200 Solo and 600 host steps with no first difference. The separate 9,000-step Blue Light simulation ended 20–0–0–0 for slot 0.

## Scope and evidence

Local evidence is under .diag-captures in the pres028 integration worktree.

1. Red Rock. The two rock shaders use the same heat settings. The 12-second Solo baseline and candidate used three hard opponents. See base.json and after.json. These are short runs on this PC. Routes can diverge after a fall.
2. Break Room. The roof covers the camera rail. The camera shows the side stations in landscape. The room applies explicit champion and secretWin flags. The current campaign ends with Gary and supplies neither final ending. Room motion uses local fixed steps and the match grip constant. Little Gary slides, bounces and resets. See room2.log and breakroom snapshots for all four presets, including Low portrait.
3. Sundial. Detached visual parts and local basket spills start near the water surface. Downward crossings trigger up to 0, 2, 4 or 6 pooled splashes per knockout. The host event, original death pose and fall threshold stay unchanged. The High and Ultra drives recorded five local falls in total. See drives/run-fP9BOD and drives/run-8GyStH. Red Rock drives are run-uWGxmy and run-dwWkMI.
4. Elevator. Match 4 uses eleven shots and a short retry. The arrival switches back to the rooftop set. See cine.jpg for staged scene views and the recording sheet for temporary voices. The shot clock can hold for a longer recording. The menu test in trip.log reached all eleven shots and five subtitles. All five voice requests returned HTTP 200. The browser was muted.
5. Gary. The existing 1.48 scale and phase-dependent collision shape remain authoritative. The three proposed sizes are study values only. The display reads the fight state and changes accessories, armor and vent effects. The local browser used a disposable profile and staged phase changes in The Storerooms. See gary1.png through gary4.png. These images do not prove a complete boss playthrough.

| Red Rock preset | Renderer | Mean ms before / after | Maximum ms before / after |
|---|---|---|---|
| Low | WebGL2 | 3.60 / 3.60 | 32.1 / 28.6 |
| Medium | WebGL2 | 3.61 / 3.61 | 28.5 / 35.8 |
| High | WebGL2 | 3.60 / 3.60 | 25.0 / 28.6 |
| Ultra | WebGPU | 3.65 / 3.63 | 32.1 / 35.8 |

The 95th percentile was 3.7 ms in each run. No browser errors were recorded. Repeat on midrange hardware before a performance sign-off.

## Open checks

Wyatt reviews controller feel, dialogue timing, the silent beat, water visibility and the three boss phases. A separate reviewer checks integration. Final performances, end-of-round music generation and later campaign endings remain separate work.

## REV-20

The supplied independent review covered changes through d7192b93. It passed FALL-01 and found no blocker in CINE-08 or CINE-10. Codex checked the findings on 0bee0e3d and reviewed the following changes itself.

1. CINE-07. The collision and network effects now lower only the crash sound that matches a successful Power Surge. Distant, duplicate and rate-limited hits keep their level. KO effects have separate slots. A KO does not automatically cancel a ram.
2. SIM-01. Both physics paths, host and guest callbacks, falls and the replay recorder pass the step or frame time to spill expiry. This timer controls presentation. The replay stores expiry, so a direct test checks the clock separately.
3. PRES-028. Gary flashes the right plate first and the left plate last for 140 ms. Reduced motion and disabled flashes hide the plate immediately. The break room discards stale Gary loads. Red Rock converts camera up to local space for transformed walls. No current wall defect was reproduced.
4. CINE-06. Chase, death and orbit transitions clear the podium offset. The suggested snap function does not exist. CINE-10 retains the documented Howler seek before playback. No stem defect was confirmed.

Local client index-DlH3gJL8.js built. QA passed outside the sandbox with 3,651 tests after sandbox server errors. Classic Record Classic matched 200 Solo steps before and after in Node and 600 host steps after, with no first difference. Blue Light passed 9,000 steps on the test floor. Chrome replay startup stalled, so no new recording or browser comparison was available. Red Rock Ultra Solo passed a six-second driving check. Codex inspected .diag-captures/drives/run-QctCtX/review.jpg. This does not prove transformed WebGPU shimmer direction.

REPLAY-02 completed the browser retry below. A separate reviewer must check the fixes. Wyatt retains driving, Gary timing and two-PC audio checks.

## REPLAY-02

Codex self-review on 3a4f1c02 with the replay runner changes. The first Chrome trace stopped at page creation after 19.2 seconds. The CPU profile showed 12,685 samples in file watcher setup. Vite skipped the inline null setting and returned FSWatcher. Applying the setting in the replay plugin returned NoopWatcher. The first fixed run loaded the page in under three seconds from server startup.

One concurrent playback attempt returned HTTP 504 (Outdated Optimize Dep) during game bootstrap. The runner now scans the game entry page and creates a separate temporary Vite cache per process. Parallel recording and verification passed. The temporary caches were removed on normal exit. Normal development and release settings did not change.

All recordings below use Classic Record, Classic rules. Chrome found no first difference.

| Local file | Source | Steps | Result |
|---|---|---:|---|
| .diag-captures/replay02-final.ccr | 3a4f1c02 | 900 | Solo matched saved inputs and recalculated NPC decisions. Five steps had spills. |
| .diag-captures/replay02-host.ccr | 3a4f1c02 | 600 | Local Friends matched. Guest throttle was positive for 488 steps. Two steps had spills. |
| tests/replays/classic.ccr | dd7db136 | 200 | Solo matched during parallel recording. |
| tests/replays/host.ccr | 78c5ca1e | 600 | Host matched. |

The new recordings ended at their requested limits. The local Worker reported missing Cloudflare credentials. This check covers local guest input only. Two-PC relay play remains open.

Full QA passed on retry with 3,653 tests, both Node fixtures and the 9,000-step Blue Light match on the test floor. The first run failed the Friends rematch unready timing assertion during concurrent playback. No server code or test changed. Separate review remains open.
