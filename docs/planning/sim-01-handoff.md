# SIM-01 · Separate simulation from presentation

1. Start item #3 on `cart-clash`. Mark SIM-01 Active in [TASKS.md](../../TASKS.md). Wyatt wants the next agent to do this work. The existing Storerooms replay difference does not block it.
2. Read [AGENTS.md](../../AGENTS.md), [control flow](../reference/control-flow.md) and the [replay guide](../guides/replays.md). Check Git status first. The handoff starts at local commit `2a0c87ba`. Preserve unrelated work, including the existing task board edits and GFX-13.
3. Record the baseline below before changing code. Give Wyatt a short plan. Keep each change small enough to test and commit separately.

## Goal

Run a complete 150-second match without a browser, graphics or audio. Keep the same steering, boost, hop, collisions, scoring, camera response, sound and effect timing. The host still decides outcomes. Preserve the fixed timestep, client prediction, correction, migration, P2P messages and round lifecycle. Keep the server free of physics.

## Suggested order

1. Trace `runFixedPhysicsStep`, `applyRammingImpulse` and `fireRamContactPresentation` in `src/simulation.js`. First separate a single ram sound or visual effect. Test the event count, order and payload before moving other effects. Copy values from reused vectors before the next step can overwrite them.
2. Trace `hostSimCallbacks` and `clientSimCallbacks` in `src/orchestration/loopDeps.js`. Separate game state changes from effects. For example, `onSpill` strips cargo, arms a boost and handles scoring as well as showing debris. Boost release and cancel clear the NPC target in `src/orchestration/cartOrchestration.js`. Keep these changes at the same simulation step. Preserve which effects the client suppresses during correction.
3. Move remaining audio, HUD, camera and visual calls to presentation handlers. Test several physics steps in one rendered frame. Check that hits and spills occur once and in order. Preserve physical debris operations recorded by `scripts/replay/driver.mjs`. Review the Vite transform in `scripts/replay/cli.mjs` if simulation exports move.
4. Extend the real Rapier Node harness in `scripts/replay/regression.mjs`. Prove that a full match can produce its own scores and winner with presentation disabled. Existing replay supplies external scores and decisions. It cannot prove scoring or round completion on its own.

## Baseline and acceptance

Run these from the main checkout in PowerShell. The full recordings are local. Use an absolute path to this folder from another worktree.

    $matrix = Resolve-Path .diag-captures/replay01/.diag-captures/matrix
    npm run replay:regression
    npm run replay:verify -- "$matrix/classicRecord-classic-hash.ccr"
    npm run replay:verify -- "$matrix/classicRecord-blueLight-final.ccr" --ai
    npm run replay:verify -- "$matrix/backrooms-classic-confirm.ccr"
    npm run replay:verify -- "$matrix/backrooms-classic-hash.ccr"

The last command has a known failure. Cart 3 Y first differed at step 5,259 by about 0.00000012 m in both playback modes. The separate confirmation file matched all 8,991 steps. Preserve both files and exact checks. Investigate any new or earlier difference. Do not spend this assignment fixing the old one.

Before and after each relevant change, compare the same files. For full coverage use Classic `*-classic-hash.ccr` plus the confirmation file. Use Blue Light `*-blueLight-final.ccr` and `*-blueLight-last.ccr`. Check all five arenas. Run direct scoring and lifecycle tests, a live two-client Friends match, latency and migration checks, driving-camera checks, `npm run qa` and `npm run build`. The prior baseline passed 3,136 tests and two Node fixtures. Local Friends tests did not verify internet relay service.

Record evidence and gaps in the task row or this brief. Label self-review. Keep independent review open. Commit explicit paths locally. Wyatt has not authorized a push or deployment.

## SIM-01 implementation and Codex self-review

Local branch `cart-clash`. Baseline `c0949893`. The replay captures predate this work.
No push or deployment. Independent review remains open.

1. `e11a1150` moved the crash sound behind a ram contact callback. The first 41 focused tests passed before the next change.
2. `95494904` moved contact presentation into `src/orchestration/simPresentation.js`. The fixed step emits owned position and direction samples. The handler uses cart references synchronously for identity and squash. The host and predicting client keep the same local feedback and duplicate suppression. Reconciliation still stops charge loops. The new three-step test saw one hit followed by one spill before rendering.
3. `642dec98` separated boost startup and regulation rules. `scripts/replay/match.mjs` runs a fresh Rapier world for 9,000 fixed steps. Two carts hold position on a flat deck. The Blue Light engine awards 20 points to slot 0 and none to slot 1. The host selects slot 0 at 150 seconds and enters the podium phase. This test uses no recorded scores or cart decisions. It does not test Classic KO credit, NPC driving or network delivery.
4. `e7f9b9ac` moved spill state to `src/physics/spill.js`. This removes the import path from physics through cargo display to graphics and audio. Both fall and tip spills create physical debris before cargo removal, boost, directive credit and network delivery. The Node fixture can strip cargo without effects. The browser replay still applies recorded debris operations.

### Exact comparisons

Local logs are in `.diag-captures/sim01/`. The browser run used the CLI transform and comparator with a longer page startup timeout. The local preview build used the same transform with a loopback tape route. The development baseline (`before`) and preview baseline (`initial`) agreed. Compared source, steps, outcome and first error across `sound`, `events`, `final` and `isolated`. The last prefix includes the spill import change. Cart Rave Blue Light recomputed NPC actions with `--ai`. Other files used recorded decisions. The Node regression fixtures matched 200 Solo and 600 Friends steps at each checkpoint.

| Arena | Classic | Blue Light |
|---|---:|---:|
| Cart Rave | 8,984 | 8,971 |
| Storerooms | 8,991 confirmation | 8,975 |
| Sundial Station | 8,988 | 8,972 |
| Night Shift | 8,986 | 8,975 |
| Red Rock Rim | 8,985 | 8,970 |

The original Storerooms Classic hash recording still diverges at step 5,259 on cart 3 Y. Expected 1.4053353071212769 m. Actual 1.4053351879119873 m. No earlier or new differences. Both files and the exact tests are unchanged. Codex retains the separate REPLAY-01 investigation.

### Local checks

- Compared 12 seconds of Cart Rave High in `.diag-captures/drives/run-99ISGA` (`index-w1f_yoon.js`) and `run-aG6Rxy` (`index-vweFIZP1.js`). Both passed the driving check. The contact sheets show the fall, debris and return to the chase camera around seconds 3–6. HUD and cart remain visible after recovery. The routes differ. This is a visual spot check.
- Final `npm run qa` passed 3,138 tests in 312 files, both fixtures and the full match (`qa5.log`). Includes Classic scoring, timer expiry, sudden death, client correction and host migration. The first runs hit Worker sandbox errors, architecture coverage, concurrent load and timeouts. Added the regulation file to the architecture map. Fixed the slow-motion test to use the same clock as the duration check. Preserved all expected step counts. Ran QA separately.
- Local Chrome and Worker, two clients. Friends Blue Light passed 19/19 (`solo-friendsBlueLight.log`), including guest point, driving, forced timer expiry, rematch and zone continuity after host exit. A concurrent run failed the rematch timeout. The separate run passed. The harness shortens the round. Local console included HTTP 422 and blocked analytics requests. No host simulation errors.
- Sundial steady camera with 50 ms added each way passed 19/19 on both builds using a local preview with development probes enabled. Baseline guest missed the center deadline once. Repeat on c0949893 averaged 566.1 ms for active input acknowledgement (33 samples, p95 671 ms). Final averaged 540.7 ms (35 samples, p95 678 ms). See `old2-sundialCamera.log` and `solo-sundialCamera.log`. Both are slow. The test checks delivery and camera clearance. These short runs do not establish a performance improvement.
- Open for Wyatt and independent review. Check handling, audio mix and input response on two PCs with controllers. The local Worker lacked relay credentials. Internet relay and subjective sound timing remain unverified. No rendering, asset, audio mix, network protocol or server changes.
