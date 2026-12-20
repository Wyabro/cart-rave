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
