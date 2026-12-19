# CAM-01 · Match camera

1. Open Solo with `?room=solo&debugCamera=1`. Select **Copy settings** before a reload. The ten controls change the current camera only. [Defaults](../../src/config.js) are in `CONFIG.camera`.
2. [Camera code](../../src/camera.js) controls chase, orbit, death, wall clearance and the field of view. The render hooks supply contact direction and the displayed cart pose. Wall hits use lost velocity when the contact has no normal. No change to physics, controls, colliders or network messages.
3. A 0.32 m sphere checks the view. The camera moves in immediately for an obstruction. It waits for 90 ms of clearance before moving back. A second path checks low ramps. A deep fall holds the camera above the rim. This can hide the last part of the cart breakup.

## Codex self-review

All local evidence paths start in `.diag-captures/` in the camera worktree.

1. Cart Rave, Solo High. Compare `drives/run-hbwXFo` (index-C0Pqm-7p.js) to `drives/run-B624h4` (index-Bo3wFiFN.js). Four falls per run. The lowest sampled camera height changed from −29.34 m to 2.71 m. See `final/pit-comparison.mp4`. The original view is on the left.
2. Night Shift, Solo High, index-D_mdMolK.js. The full match in `verified/round.json` includes 21 deaths and respawns. All 22,480 samples were finite. The largest movement on a mode switch was 0.18 m. One solid corner required a 6.2 m pull-in. This run preceded the final ramp and pillar fixes.
3. [Rapier clearance test](../../tests/rapier-live/cameraClearance.mjs). At 30, 60 and 120 Hz the raised deck no longer caused an 11.23 m jump. At 22 m/s the largest frame steps were 0.73, 0.37 and 0.18 m. A pillar graze previously bounced 0.67 m at 30 Hz. The final distance varied by at most 0.032 m across the three runs. [Camera tests](../../tests/input/cameraDynamics.test.js) also cover recoil, motion limits, viewport caps, transitions and target changes.
4. Final build index-pLkZUN69.js. Night Shift High, `drives/run-blrsaI`, two deaths and recoveries around 3 and 16 seconds. The chase returned above the roof. See `ready/respawn.jpg`. Sundial Station Blue Light, `ready/views.json`, ten live controls, reset, simulated clipboard, portrait 390 × 844 and reduced motion at 1680 × 720. No browser errors.
5. Build and all QA checks passed. Parallel runs had intermittent Git hook, architecture and server test failures. The final run used six test workers and unchanged timeouts. All 3,200 tests in 317 of 317 files passed. See `camera-ready.log`. Both Classic Record replays matched with no first difference. Solo dd7db136 ran 200 steps. Host 78c5ca1e ran 600 steps. The Blue Light simulation ran 9,000 steps.

Wyatt checks [comfort](../../PLAYTEST.md) on a physical controller. Independent review and live multiplayer remain open.
