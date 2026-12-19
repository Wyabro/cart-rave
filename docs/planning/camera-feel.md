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

## CINE-02 · Arena openings

1. [The six paths](../../src/ui/arenaIntroPaths.js) use seconds, camera position, aim and change in field of view. Each path turns with the actual spawn point. The camera uses the local connection's cart and the same displayed pose as the chase camera. It keeps the chase state current during the shot. The standard chase view takes over 140 ms before GO.
2. [Game boot](../../src/orchestration/gameBoot.js) holds frame zero during the Solo loading fade. The opening then uses the existing 2 s hold and 3.6 s countdown. Friends clients use their local GO time. Late arrivals join the shot in progress. No clock, network, physics or steering changes.
3. [Title cards](../../src/ui/arenaIntroTitle.js) use Road Rage. The Friends lobby clears during the opening and returns on cancellation. Steady Camera and reduced motion keep the driving view. The Last Checkout uses the existing local Solo preview.

### Codex self-review

1. [Camera tests](../../tests/input/arenaIntro.test.js) cover all six arenas and all four spawn bearings at 30, 60 and 120 Hz. They compare the camera to normal driving before and after GO. Additional checks cover delayed assignment, missing poses, reassignment, a repeated countdown, Steady Camera and the loading fade.
2. Local evidence is in `.diag-captures/intro/` in the camera worktree. The silent Solo reel `review/openings.mp4` uses the browser test clock, WebGL High and 1080p. All six captures include the first driving inputs. At GO, the field of view stayed constant. Position changed by less than 1.5 mm and rotation by less than 0.006° between the two recorded frames. See `game-metrics.json`.
3. Four local Friends clients ran in each of the five multiplayer arenas. All 80 checks passed. All 6,504 samples matched the assigned slot. See `four-*.log` and `four-*.jpg` for the title, 1 and GO in slot order. Initial screenshots showed the lobby over the title. After the fix, each client checked that the lobby was hidden. A separate [HUD test](../../tests/ui/readyHoldBanner.test.js) checks cancellation. The local Worker had no Cloudflare relay credentials.
4. Portrait on The Last Checkout, ultrawide on Night Shift and reduced motion on Cart Rave passed. See `portrait-quiet.log`. Chrome confirmed WebGPU Ultra at 1080p on Cart Rave and The Last Checkout in `gpu.log`. The gallery and seek checks passed.
5. Build index-bZdrcbAM.js and `npm run qa` passed. All 3,224 tests ran in 319 files. The Classic Record Solo and host replays matched at 200 and 600 steps. The Blue Light simulation completed 9,000 steps. See `game-build.log` and `game-qa.log`. [Two-PC play](../../PLAYTEST.md) and independent review remain open.
