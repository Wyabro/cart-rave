# REPLAY-01

## A. Audit

The host loop in src/gameLoop.js takes a clock sample per batch. It drains hops before the step. Record the effective step time and external body changes. src/simulation.js reads local axes, remote inputs in Map order and NPC axes inside the step. Capture them at use. NPC decisions can change cart state and draw random values. Preserve the live random source. Keep client prediction and its correction replay separate.

Use an isolated developer server. The release build and normal Vite sessions must contain no instrumentation. Test the same browser and Rapier variant first.

### Chrome startup

The replay plugin disables file watching in its Vite config hook. Vite skips a null override when it merges the project settings. Moving `watch: null` back to the inline server options can make the runner watch the whole checkout. If Chrome stalls before navigation, check that `server.config.server.watch` is null after server creation.

Each run scans from `index.html` and uses its own temporary dependency cache under `node_modules`. This prevents another Vite process from replacing modules during startup. To check concurrent startup, run the Solo recording below while verifying `tests/replays/classic.ccr` in another terminal. Both commands must finish. Verify the new recording and repeat with `--ai`.

## B. Record a local match

Use Node with the project dependencies and Chrome. Run from the repository root. The runner starts a loopback Vite server with a development-only transform. It never edits the game source. The CLI refuses to overwrite a file. Keep local captures under .diag-captures. Use only trusted files. The format includes a Rapier snapshot, labels and gameplay data.

    npm run replay:record -- .diag-captures/solo.ccr classicRecord classic
    npm run replay:record -- .diag-captures/zone.ccr zanzibar blueLight 600
    npm run replay:record -- .diag-captures/rush.ccr classicRecord checkoutRush 780
    npm run replay:record -- .diag-captures/manual.ccr rooftop classic --manual

Add `--fast` to run the match without drawing, about 20 seconds for a full round. Add `--difficulty=easy`, `medium` or `hard` to set the bots.

The arguments are path, arena, rules and optional maximum physics steps. Use classicRecord, backrooms, zanzibar, rooftop, slickrockDivide or lastCheckout. Use classic or blueLight. Use checkoutRush only in local Cart Rave Solo. The default input holds W and A. Use --manual to drive the host. The first running step starts recording. The regulation timer, podium, step cap, change of host or change of roster ends it. Check the reason and duration before calling a run complete. A slow machine can process fewer steps.

Format 4 also stores changes to every cart made inside the spill callback. A Spill Bonus reloads the attacker there. Formats 1 to 3 omit that reload, so later spills can be skipped and carts can differ thousands of steps afterwards. Playback restores a missing award in older Classic files when a spill step is followed by a score gain equal to the bonus with no recorded cargo change. The file is never edited. If a contact differs without an input difference, first compare recorded spills with replayed spills.

Format 5 stores the round clock and contacts the checkout belts read, sudden death, and the arena settings the Node runner needs. The Last Checkout and Sudden Death need format 5 or later.

Format 6 also records each spill collider's restitution (bounce). The player accepts formats 1–6. Files recorded before format 6 can diverge when themed items bounced differently from the pool default. The reader never guesses missing values.

The recorder saves active Living Store multipliers in the existing `modifiers` array. Playback applies them to the live tuning values and clears them on exit. Use a real-time recording to exercise directive scheduling. The `--fast` loop skips the visual update that schedules directives.

## C. Play and compare

    npm run replay:verify -- .diag-captures/solo.ccr
    npm run replay:play -- .diag-captures/solo.ccr
    npm run replay:compare -- before.ccr after.ccr
    npm run replay:benchmark -- .diag-captures/solo.ccr

Playback starts a separate local Solo session for the arena setup. It restores the initial world in memory and runs the real fixed-step function with live input disconnected. It compares all 13 pose and velocity components for every cart after each step. New captures also check a hash of these values, cargo, score inputs, hop, boost, respawn and pending ram state. The first different step fails the command. Step numbers start at 1. A hash difference alone identifies the step. The pose comparison also identifies the cart and field.

Play also writes a local .ccr.html file. Open it to inspect recorded X and Z positions, scores and trails. Use the slider to inspect a failed step. The diagram shows recorded data even if verification fails. Compare checks two recordings. To test a code change, run verify against the same file on both builds. Benchmark measures the verification loop including comparisons. It excludes loading, drawing and networking.

### Cart Rave contact comparisons

Run `npm run replay:verify -- path/to/solo.ccr --ai --ram-study` on a trusted Cart Rave Solo Classic recording. The runner writes a sibling `.ccr.ram.json` after full verification. This is an opt-in Chrome diagnostic. It does not change normal play.

Each row starts with a hit credited to the local driver. Repeated contacts count separately. The study restores the post-contact world, queued impulse and re-hit timers. It checks the unmodified target pose and velocity every tick for up to two seconds, ending at the target fall or before a respawn teleport. Check `control.steps` and `firstDifference` before using results. A mismatch truncates comparisons to the matching prefix. No alternatives run with fewer than 30 matching steps.

- `alignment` is the cosine between incoming travel and the line from attacker to target. `exitAlignment` uses the attacker velocity after contact. `shove` is queued horizontal impulse divided by mass before the speed limit. Zero leaves the normal collision response.
- `tap` adds 15% to an existing minimum-charge shove. `glance` adds 5 m/s along the contact line for an approaching minimum-charge hit with no queued shove. `redirect` blends the queued direction 25% toward the contact line at constant magnitude.
- `delay`, `short` and `soft` zero both driving axes for 200 ms, zero them for 100 ms or halve them for 200 ms. `steer` and `throttle` suppress only the named axis for 200 ms. `ease` ramps throttle back over that interval. `coast` zeros both axes throughout. Boost inputs remain recorded.
- `half` reports the first 0.5 seconds. Radius is distance from center, in meters. `fall` is the step crossing the arena fall threshold. Modified branches keep later recorded controls and external events, even when another decision would be plausible. Windows can overlap. Never total their falls as match kills.

### Cart Rave tap and recovery previews

Use `npm run replay:verify -- path/to/original.ccr --ai --ram-trials` on an unmodified Cart Rave Solo Classic round. The sibling `.ccr.trials.json` contains the control plus minimum, recovery and both for each eligible hit window. The alternatives reuse recorded controls, including later input decisions. Each starts at its own contact without prior experimental effects. A later hit in the same window uses the selected rule too.

Launch with `npm run replay:record -- .diag-captures/unique-name.ccr classicRecord classic 15000 --manual --ram-preview=both`. Use a fresh filename. Replace `both` with `minimum` or `recovery` for individual tests. Include the matching `--ram-preview=both` (or other recorded mode) when verifying that capture. Preview builds carry the mode suffix. Standard Cart Rave now includes the approved combat settings. Use no flags for new standard rounds. Historical preview flags replace the standard rules to avoid applying the recovery and braking changes twice. Use `--ram-preview=brake75` for the original 75% preview.

## D. Check NPC decisions

    npm run replay:verify -- .diag-captures/zone.ccr --ai
    npm run replay:verify -- .diag-captures/rush.ccr --ai

For a Node-compatible fixture, add `--speeds` to inspect launches after verification.

    npm run replay:fixture -- tests/replays/bots-storerooms.ccr --bots --speeds

Each row covers consecutive ticks at or above the horizontal ram taper threshold (65 m/s).
`before` and `after` measure the first tick in m/s. `queuedImpulse` is the horizontal ram
impulse queued for that tick in N·s before tapering. `peak` covers the entire run.
One tick lasts 1/60 s. Check the preceding contact before attributing a launch.
Other forces can also change speed. See the [bot audit](../planning/bot-behavior.md).

Checkout Rush recordings from `3f2d6419` onward store the delivery targets each bot read and the cart changes from each objective step. Older recordings lack those reads. Keep the original failed capture and record a new one under a different name. Input playback alone cannot check objective scoring. Use the [delivery tests](../../src/modes/README.md#checkout-rush--cart-rave-solo-test) too.

Bot code lives in `src/bots/`. [bot-hooks.mjs](../../scripts/replay/bot-hooks.mjs) records every random draw, clock read and zone read there. If you move bot code, update it in the same change.

By default the simulation uses recorded NPC controls and their state changes. The AI option runs the NPC brain and charge decision again. It consumes the original random draws, elapsed clock reads and zone observations in order. It checks the controls and the resulting physics. Gameplay still uses its normal random source. The runner captures temporary physics multipliers and external body operations such as respawns. Inspect the simulation transform if any of its source anchors change.

## E. Check the host

    npm run replay:host -- .diag-captures/host.ccr classicRecord classic 600
    npm run replay:verify -- .diag-captures/host.ccr

This starts a local Worker on port 8974 and two Chrome contexts. Use an available port. The guest drives forward. The runner checks guest snapshots and guest throttle at the host. The recorder stores the throttle, steering and boost in the order the host resolves them. External impulses include hops. The guest never runs the recorder. Replay restores the accepted inputs in an isolated Solo process. It cannot verify transport, packet ordering before acceptance, prediction, migration continuity or internet relay service.

## F. Regression checks

    npm run replay:regression
    npm run replay:bots
    npm run qa

`replay:bots` runs the bots again in Node on two 20-second hard matches: The Storerooms Classic and Cart Rave Blue Light. It fails if any bot steers, brakes or boosts differently. `replay:regression` and `qa` include it. Node and Chrome round sines differently in the last digits, so this check allows a difference of 1e-9 in the controls and keeps driving with the recorded ones. Night Shift, Sundial, Red Rock and The Last Checkout publish functions with their hazards, so check those in Chrome with `--ai`, which compares exactly.

Recordings made before December 25, 2026 hold bots on older rules. Recordings from before BOT-04 can also differ with `--ai` when a player falls. Use recorded controls to check the original physics separately.

If you change how bots play on purpose, record the files it affects again with `--fast --difficulty=hard` and 1200 steps, and write down why.

The fast regression uses the real standard Rapier WebAssembly module in Node and a 200-step Solo fixture and a 600-step host fixture. It runs without Chrome. Use browser playback for complete matches and level-specific hazards. A change to a fixture needs a reason, the old result and the new result. Never replace a failure with a different passing match.

Scope is fixed-step simulation. The game supplies scoring, mode events, round transitions, frame inputs and other changes between steps. Test these systems separately. Keep the browser, Rapier version and variant matched. The runner rejects incompatible physics versions and timesteps. Cross-platform equality is unproven. Capture allocates per-step data in the developer process. Use normal sessions for frame-rate tests.

### BOT-04 · Falling targets

Both Hard fixtures at `5442c4cd` passed with the original bots. With BOT-04, both still reproduced all 1,200 steps using recorded controls. Rerunning the AI first changed its reads at these steps.

- **The Storerooms Classic, step 471.** Slot 2 dropped the player at Y = −2.165 m with 160 ms left before its next decision. The new recording exercises repeated pit entries. The local scripted player aimed at (20, −20) on steps 43–450 and held off on boosting through step 450. Slots 2 and 3 both dropped the player at step 102.
- **Cart Rave Blue Light, step 305.** Slot 1 skipped two random aim offsets for a player at Y = −3.481 m and read the zone earlier. The new recording uses the standard scripted player.

Both new recordings used `--fast --difficulty=hard` for 1,200 steps with the BOT-04 edits on top of the recorded Git revision. Each matched all 3,600 bot decisions in Node and passed Chrome `--ai`. The playback checks and tolerances are unchanged.

### REPLAY-663 · Storerooms spill bounce

**Fixed for new recordings in format 6.** [Basket spills](../../src/effects/basketVisuals.js#L1317) set each collider's size and restitution. Previously the recorder stored only the size, so every newly used item in this replay kept the pool's 0.34 bounce. The [Night Shift basket](../../src/effects/basketReactions.js#L50) uses 0.74 for the cone and 0.12 for the toolbox and barricade.

The [recorder](../../scripts/replay/driver.mjs#L120) and [player](../../scripts/replay/play.mjs#L34) now share an explicit list of collider operations. They preserve `setHalfExtents` and `setRestitution` in call order in both `spillOps` (at the spill callback) and `ops` (before the next step). The [round-trip test](../../tests/replays/spillBounce.test.js) covers a reused collider resetting to 0.34 and rejects unsupported collider methods.

**Why cart 0 first differed at step 663.** Debris motion changed Rapier's collision search order. At the outer edge the cart met both the slope and the flat floor. In a trace of the failing step, continuous collision detection checked the floor first. With the missing bounces restored, it checked the slope first and then tested the floor over a shorter time interval. The floor hit estimate changed from 0.667914 to 0.668952 of the sweep. The cart traveled 0.194 mm farther along X, matching the recorded 7.677816867828369 m. All six velocity components were identical in both cases.

**Original recording.** The file lacks per-item bounce data. For this diagnostic only, the basket ID, number of resized colliders, matching model layout and [toy names](../../src/effects/basketReactions.js#L312) identified the live settings. The relevant code and assets were unchanged between `5442c4cd` and `faaf9130`. Each test kept the original inputs and exact pose and state checks.

| In-memory test | First cart difference |
|---|---|
| Original playback or explicit 0.34 on every item | Step 663, X = 7.6776227951049805 |
| Restore only Sweet Tooth at step 120 | Same failure at 663 |
| Restore only Night Shift at step 233 | None in 1,200 steps |
| Restore all 20 settings, including later spills | None in 1,200 steps in Node and Chrome with bot decisions checked |

**Independent capture.** A fresh 1,800-step Hard Classic run at `faaf9130` used Night Shift and Sweet Tooth baskets. A separate trace logged 32 actual bounce calls, including changes between steps. Standard playback first differed in the physics world at the spill on step 118 and in cart 0 at step 260. Reapplying the logged values reproduced every world checksum and all 30,920 individual item checks, both with recorded controls and with bot decisions recomputed.

**Verification with the updated player.** The local copy `.diag-captures/replay663/Storerooms-recovered.ccr` adds the 20 verified bounce settings, a format marker and a recovery note. Removing those additions reproduces the original data exactly. Node and Chrome matched all 1,200 steps with bots recomputed. The original file still reproduces the missing-data failure.

A new 1,800-step Storerooms Hard Classic recording used a separate live trace of Night Shift and Sweet Tooth spills. Format 6 captured all 40 bounce changes during spills and four between steps. Node matched all 1,800 world checksums, 33,364 item observations and 5,400 bot decisions. Chrome verified all 1,800 steps with `--ai`. The separate step 5,259 recording predates the per-item bounce changes in `2b1c0a4a` and remains open.

The original failing file is retained locally at `.diag-captures/fall-check26/new-storerooms.ccr` (SHA-256 `c99cf4f9d3bea6262d648c2eb086e4a04c8de97f100422b35d3fb207d3b0ef74`). Run `npm run replay:fixture -- .diag-captures/fall-check26/new-storerooms.ccr` from the main worktree to reproduce it. Local probes and logs are in `.diag-captures/replay663/` and `.diag-captures/r663-agent/`.

## REPLAY-01 self-review

The runner owns scripts/replay, tests/replays, the package scripts and the replay guides. No shipped game module imports the runner. The tests used local Chrome, the standard Rapier build and the developer server. Results span local development checkpoints through f8a36dc4. Each file stores the Git HEAD at capture time. Uncommitted recorder changes are not part of that identifier.

| Arena | Classic steps | Blue Light steps |
|---|---:|---:|
| Cart Rave | 8,984 | 8,971 |
| The Storerooms | 5,258 before a mismatch | 8,975 |
| Sundial Station | 8,988 | 8,972 |
| Night Shift | 8,986 | 8,975 |
| Red Rock Rim | 8,985 | 8,970 |

Full recordings cover 150 seconds each. Different frame loads affect the step counts. The Sundial recording first failed at step 3,063. Supplying the floor collider handles for hop detection fixed the original file. The Cart Rave Blue Light recording also passed with the NPC brain active. A deliberately changed throttle failed at the edited step 61.

Keep the failed Storerooms capture in .diag-captures/replay01/.diag-captures/matrix/backrooms-classic-hash.ccr. At step 5,259 cart 3 Y was 1.4053353071212769 recorded and 1.4053351879119873 replayed. Both input playback and NPC recomputation reproduced the difference. Clearing respawn contact history did not fix it. An earlier independent 8,940-step run matched. Do not use a tolerance or a successful different file to close this issue.

Follow-up diagnosis (December 20, 2026, `@dimforge/rapier3d@0.21.0`, embedded `parry3d-0.31.1`, verified on `3a6f54fe` and `1d6c0ffb`):
- Real Chrome `replay:verify` and isolated Node playback both reproduce the exact step 5,259 diff: Cart 3 `y` off by `-1.1920928955078125e-7` (`-1` float32 ULP) and `qx` off by `-2.2737367544323206e-13`; all other 11 fields of Cart 3 and all other carts are `0`.
- Minimal 3-collider component swap (`broadPhase`, `islands`, `narrowPhase`, `bodies`, `colliders`, `impulseJoints`, `multibodyJoints`, `ccdSolver`) isolated **`broadPhase` alone**: baseline order `[1.003e-321, 3.1e-322, 3.06e-322]` (`BA`) produces the `-1.192e-7` CCD clamp; swapping `broadPhase` alone to `[1.003e-321, 3.06e-322, 3.1e-322]` (`AB`) flips `y` by `+1.1920928955078125e-7` and `qx` by `+2.2737367544323206e-13`. All other 7 components leave the result unchanged.
- In fresh Node processes, baseline flip-flops `AB`/`BA` across steps 5,253–5,262 (`s5259: BA`). Skipping only the 6 redundant `setTranslation({0,-999,0}, true)` calls on already-disabled props at step 5,214 (`parkThemedSpillSlot`) keeps `s5253–s5262` at `AB` (no step 5,215 reorder) and passes steps 5,259–6,055 before failing at step 6,056 (`hole=CF`). Also skipping step 5,764 (12 `setEnabled(false)` calls) or step 5,660 (spill spawn) passes all 8,989 steps (`poseFails: 0, hashFails: 0`). Moving a disabled dynamic body in `@dimforge/rapier3d@0.21.0` triggers a 15-entry static BVH reorder in a minimal repro even with zero enabled bodies moving.
- `backrooms-classic-confirm.ccr` (passes all 8,991 steps), `backrooms-classic-props.ccr` (8,940), and `backrooms-blueLight-final.ccr` (8,975) all pass in Node; however, skipping one disabled-prop `setTranslation` at step 565 breaks `confirm.ccr` at step 4,858 (`cart 0 x`: `22.907325744628906` vs `22.90732192993164`, 41 fails), confirming the latent BVH-order CCD sensitivity affects passing recordings too.
- Runtime audit found no unrecorded `body`, `collider`, or `world` setter outside `runFixedPhysicsStep` (`unknown handles: 0`, cart op anomalies: `[]`), and a live-vs-`restoreSnapshot(takeSnapshot())` shadow check in Chrome Backrooms Solo stayed byte-for-byte identical for 8,205 steps (`firstDiff: null`, though themed-basket `setHalfExtents` coverage was not asserted). Note `hash.ccr` was captured at `78c5ca1e` with uncommitted `format: 3` recorder code.
- Remaining gap (owner: Codex / Wyatt decision): determine whether the initial live-vs-replayed `broadPhase` phase flip in `hash.ccr` came from a rare Rapier/Parry snapshot/BVH edge case (e.g., `setHalfExtents` + disabled-body move) or from the uncommitted `78c5ca1e` recorder, and decide whether to avoid redundant `setTranslation` on already-disabled spill slots in `src/effects/basketVisuals.js` / `src/effects/groceryPool.js` (reducing unnecessary BVH churn) or investigate upstream Rapier fixes. No physics tolerance, baseline swap, or game code change was applied.

The two-client local Friends recordings passed 450 and 600 steps. The second included 599 steps with a remote entry. The local Worker lacked relay credentials. Test physical devices, internet transport, migration and subjective handling separately. The replay tool never sends messages to production.

QA passed 3,136 tests and both Node fixtures on the main checkout. The client build produced index-DilCQ7Pf.js. Recording time counters only cover work around the simulation. They exclude callback work, snapshot startup and export. The target of less than 1% additional CPU frame time remains unverified. Independent review remains open.

A fresh Classic Storerooms run reached the podium and matched all 8,991 steps. The local file is backrooms-classic-confirm.ccr in the same matrix directory. The isolated timing counter recorded 819 ms around the steps across that match. This does not establish total recording cost. The failed file remains an open regression. Final QA passed on cafe3ebc. A separate 600-step Blue Light check also passed with NPC recomputation.

## SIM-01 full match

Run `npm run replay:regression`. After the two recorded fixtures, [match.mjs](../../scripts/replay/match.mjs)
creates a new Rapier world with two carts on a flat deck. It uses no tape data.
The host runs the fixed step and Blue Light scoring for 150 simulated seconds.
The opening defender wins 20–0 at step 9,000. The test uses the same regulation
check and winner selection as the game. It checks that the round stays live
until expiry and enters the podium phase without a browser or presentation handlers.

Use the browser CLI for full arena recordings. The Node fixture runner does
not load the level, collider groups or surface motion.
Keep the direct Classic KO, sudden death and live networking checks.

## Themed basket comparison

On December 20, 2026, Codex tested build `1d6c0ffb` in Chrome 159.0.8154.110 with Rapier 0.21.0. The local test server forced the Rave Crew GLB basket on all four carts in Storerooms Classic Solo. It used Low WebGL, hard NPCs and W+A input.

The test restored a second physics world from the first running snapshot. It copied the observed body and collider operations in order. The initial snapshots matched. Before and after every physics step, the test compared the serialized worlds byte for byte. The match reached the podium after 8,987 steps with no difference.

| Operations applied to the restored world | Through step 5,259 | Full match |
|---|---:|---:|
| Collider size changes via `setHalfExtents` | 116 | 220 |
| Disabled bodies moved to Y = -999 by `parkThemedSpillSlot` | 108 | 204 |
| Of those moves, bodies already at Y = -999 | 0 | 0 |

The old file `backrooms-classic-hash.ccr` (build `78c5ca1e`, 8,989 steps) still failed in Chrome and in Node with Storerooms settings. At step 5,259 cart 3 Y was 1.4053353071212769 recorded and 1.4053351879119873 replayed. The generic Node fixture omitted arena settings and differed earlier at step 61 on cart 0 X. Use Chrome for this file.

The six bodies parked at step 5,214 in the old file were disabled at 5,124. Their prior recorded translations at 5,064 had positive Y values. Disabled and already parked are different conditions. This new match exercised both resizing and disabled-body parking. It cannot establish the cause of the old divergence or test the old recorder's operation order.

Local evidence in `.diag-captures/` includes `replay01-themed.mjs`, `replay01-themed.json`, `replay01-themed-original.log` and `replay01-context.log`. The JSON field `unrecorded` samples calls by timing. The comparison still applied those calls. Codex self-review only. Keep the original failure open.

## Recorder order investigation

Wyatt deferred REPLAY-01 as low priority. Keep `.diag-captures/replay01/.diag-captures/matrix/backrooms-classic-hash.ccr` unchanged. The 8,989-step file has SHA-256 `30455354959D23098AD277CF1FF380DC2EAE3001E923175EBE1A62E3F7F71035`.

Codex self-review on December 20, 2026. The Storerooms Classic file from 78c5ca1e has 8,989 steps. That commit predates the prop recording in the file. The first committed format 3 implementation, 278e976a, has the same game source as 78c5ca1e. A local Vite test used that implementation over the cafe3ebc worktree. It cannot recover uncommitted edits from the recording session.

1. The historical Chrome run and Node with Storerooms settings on acebfc70 both first failed at step 5,259. Cart 3 Y was 1.4053353071212769 recorded and 1.4053351879119873 replayed.
2. Outside the fixed step, the recorder appends body changes to the next frame in call order. During a spill, it removes the new prop operations from that queue and stores them under the cart slot. Playback applies them in the spill callback. The old file contains no independent trace of the live calls to check these boundaries.
3. A new Chrome match logged body and collider calls and arguments plus a checksum of each pre-step snapshot. All 8,992 steps matched, with 219,374 calls and 52 collider resizes. The live carts used groceries, Night Shift, Desert Loot and Breakfast of Champions. The original used groceries, Claw Machine, Jackpot and Desert Loot. The full trace used JSON comparison, which does not distinguish signed zero.
4. Fresh live worlds without snapshot restoration first differed at 5,259 or 5,592. None had byte-identical initial state. These runs cannot establish the cause. The original file lacks intermediate physics snapshots and the contact search order. No evidence supports changing the order of parking calls or removing them.

Local evidence under .diag-captures includes order-old.log, order-full.mjs, order-full.ccr, order-full-v.log and order-live-3.log. Keep the original failure and exact checks. A new failing capture with a live operation trace and per-step solver state would allow comparison before the cart poses diverge.
