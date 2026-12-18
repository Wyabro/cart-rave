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
