# CAM-01 · Match camera

1. Open Solo with `?room=solo&debugCamera=1`. Select **Copy settings** before a reload. The ten controls change the current camera only. [Defaults](../../src/config.js) are in `CONFIG.camera`.
2. [Camera code](../../src/camera.js) controls chase, orbit, death, wall clearance and the field of view. The render hooks supply contact direction and the displayed cart pose. Wall hits use lost velocity when the contact has no normal. No change to physics, controls, colliders or network messages.
3. A 0.32 m sphere checks the view. The camera moves in immediately for an obstruction. It waits for 90 ms of clearance before moving back. A second path checks low ramps. A deep fall holds the camera above the rim. This can hide the last part of the cart breakup.

## Codex self-review

All local evidence paths start in `.diag-captures/` in the camera worktree.

1. Cart Rave, Solo High. Compare `drives/run-hbwXFo` (index-C0Pqm-7p.js) to `drives/run-B624h4` (index-Bo3wFiFN.js). Four falls per run. The lowest sampled camera height changed from −29.34 m to 2.71 m. See `final/pit-comparison.mp4`. The original view is on the left.
2. Night Shift, Solo High, index-D_mdMolK.js. The full match in `verified/round.json` includes 21 deaths and respawns. All 22,480 samples were finite. The largest movement on a mode switch was 0.18 m. One solid corner required a 6.2 m pull-in. This run preceded the final ramp and pillar fixes.
3. [Rapier clearance test](../../tests/rapier-live/cameraClearance.mjs). At 30, 60 and 120 Hz the raised deck no longer caused an 11.23 m jump. At 22 m/s the largest frame steps were 0.73, 0.37 and 0.18 m. A pillar graze previously bounced 0.67 m at 30 Hz. The final distance varied by at most 0.032 m across the three runs. [Camera tests](../../tests/input/cameraDynamics.test.js) also cover recoil, motion limits, viewport caps, transitions and target changes.
4. First preview index-pLkZUN69.js. Night Shift High, `drives/run-blrsaI`, two deaths and recoveries around 3 and 16 seconds. The chase returned above the roof. See `ready/respawn.jpg`. Sundial Station Blue Light, `ready/views.json`, ten live controls, reset, simulated clipboard, portrait 390 × 844 and reduced motion at 1680 × 720. No browser errors.
5. Build and all QA checks passed. Parallel runs had intermittent Git hook, architecture and server test failures. The final run used six test workers and unchanged timeouts. All 3,200 tests in 317 of 317 files passed. See `camera-ready.log`. Both Classic Record replays matched with no first difference. Solo dd7db136 ran 200 steps. Host 78c5ca1e ran 600 steps. The Blue Light simulation ran 9,000 steps.

## Cart jitter after the first preview

1. Wyatt saw the local cart shake. The first checks missed movement relative to the camera. In Solo and on the host, the camera used the latest 60 Hz body position. The renderer drew the cart between the last two positions. During a turn the camera also followed a different rotation.
2. [Game boot](../../src/orchestration/gameBoot.js) now prepares one local pose per frame for the chase and [cart renderer](../../src/frameVisuals.js). They use one timestamp for the impact freeze. [Camera follow](../../src/camera.js) accounts for target movement during each frame. Tuning values did not change.
3. Night Shift Solo High at 1280 × 720. Compare `ready/jitter-rooftop.json` to `smooth/jitter-rooftop.json` (index-BH7NbUie.js). A local browser probe compared the camera input and displayed cart after removing the mesh height offset. The maximum mismatch in ordinary chase fell from 0.684 m to zero across 788 new samples.
4. For unobstructed driving above 15 m/s, measure each cart center against the line between the adjacent frames at the same timestamp. The 95th percentile error fell from 2.81 px to 0.45 px. These separate drives include different turns and frame times. The controlled straight drive at 23.5 m/s and 144 Hz fell from 3.86 px peak to peak to less than 0.01 px. Mixed frame times also passed at 17, 23.5 and 28 m/s.

5. Sundial Station Friends, two local Chrome clients. The first attempt paused in both windows. The repeat isolated the keyboard clients from physical controller input and used a separate local port. All 19 checks passed, including host and guest clearance, input acknowledgement and live snapshots. See `smooth/keyboard.json`. The local Worker had no Cloudflare relay credentials.

Codex self-review passed. The new build passed `npm run qa` with 3,204 tests and both replays unchanged. See `qa-cart-sync.log`. The real Rapier test passed at all three rates. The largest pillar distance variation was 0.036 m.

Wyatt checks [comfort](../../PLAYTEST.md) on a physical controller. Independent review and two-PC testing remain open.
