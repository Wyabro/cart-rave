# Cart Clash developer guide

[Find a feature](#find-a-feature) · [Arena names](#arena-name-guide) · [Commands](#commands) · [Reference library](#reference-library)

| Question | Open |
|---|---|
| What should I work on? | [Current tasks and owners](../TASKS.md) |
| Where are the approved animations? | [GSAP arena titles](../src/ui/arenaIntroTitle.js), [Lottie unlocks](../src/ui/rewardMotion.js) and [HUD stamps](../src/ui/hudStamp.js). See the Rive entries below for gauges, cards and menus. |
| Where are the Three Quarks effects? | [Contact](../src/effects/contactFx.js), [surfaces](../src/effects/surfaceFx.js), [Sundial](../src/effects/sundialFx.js) and [events](../src/effects/eventParticles.js). |
| Where is How to Play? | [Sundial training](../training.html), [practice world](../src/ui/training/training.js), [objectives](../src/ui/training/lessons.js), [markers](../src/ui/training/course.js), [prompts](../src/ui/training/guide.js), [Kevin](../src/ui/training/coach.js) |
| How do I build a campaign scene? | [Cinematic workflow · all eight passes with GSAP](guides/cinematic-workflow.md) or [review one pass at a time](guides/cup-cinematics.md) |
| What are we building? | [Steam roadmap](../ROADMAP.md) |
| How do we test demand? | [Steam marketing and sales scenarios](./planning/steam-marketing.md) |
| What rules apply? | [Project rules](../AGENTS.md), [naming](brand.md) and [writing](style-guide.md) |
| How do I record or verify a match? | [Replay guide](guides/replays.md), [runner](../scripts/replay/cli.mjs), [tests](../tests/replays/) |
| How do I check hop steering and boost? | [Driving checks](planning/drift.md), [Solo recorder](../scripts/drift-drive.mjs), [air turn](../scripts/air-turn.mjs), [hop motion](../src/effects/hopMotion.js), [round event particles](../src/effects/eventParticles.js), [Sundial coast effects](../src/effects/sundialFx.js), [arena surface effects](../src/effects/surfaceFx.js), [impact sparks, wheel effects and elimination bursts](../src/effects/contactFx.js), [contact pool](../src/effects/contactPool.js), [Solo trial](../scripts/hop-trial.mjs), [comparison video](../scripts/air-turn-video.mjs), [wheel feedback](../src/effects/wheelFeedback.js) |
| How do I run the game? | [Setup and controls](../README.md#run-locally) and [preview guide](guides/preview-dev.md) |
| Which build did we test? | [Local browser checks](guides/preview-dev.md#browser-checks) and [release checks](guides/deploy-urls.md#prepare-a-release) |
| What needs a human check? | [Playtest 03 results](planning/playtest-03.md#closeout) · [Playtest 02 results](planning/playtest-02.md#closeout) · [Fix board](../TASKS.md#next) · [Full checklist](../PLAYTEST.md) |
| Which art fixes can run in parallel? | [NPC cargo](planning/pt2-cargo-prompt.md) · [Staff fridge](planning/pt2-fridge-prompt.md) |

<a id="match-rules-and-shift-cups"></a>

## Match rules and Campaign

Use the [match rules guide](../src/modes/README.md) for scoring, objectives and multiplayer. The [progression guide](../src/progression/README.md) covers the local Cup, results and save recovery.

| Solo campaign | Start here |
|---|---|
| Approved campaign cinematics | [Cold Chain pass 12 and integration checks](planning/cine-finish.md), [Chapter 1](planning/cine-finish-day.md), [Chapter 2](planning/cine-finish-night.md), [sound and transitions](planning/cine-finish-sound.md), [Lockdown study](guides/lockdown-review.md) |
| First cast and rival reactions | [Cart models](../src/carts/cupCast.js), [in-match animations](../src/carts/cupActors.js), [Cup driving](../src/progression/cupRivals.js), [match tips](../src/ui/matchTips.js), [rival props](../src/effects/cupDebris.js), [complaint sheets](../src/effects/complaintForm.js), [podium](../src/effects/podiumStage.js) and [pose tests](../tests/carts/cupActors.test.js) |
| Gary’s encounter | [Combat](../src/modes/garyFight.js), [helpers](../src/modes/garyCombat.js), [host integration](../src/modes/garyRound.js), [warnings](../src/modes/garyDisplay.js), [produce aisle](../src/modes/garyAisle.js), [crates and wreckage](../src/modes/garyDebris.js) and [armor](../src/modes/garyVisuals.js) |
| Zero Tolerance (Ch. 2 Scene 1) | [Screenplay and checks](planning/unauthorized-break-screenplay.md#scene-1--zero-tolerance), [stage](../src/levels/zeroTolerance.js), [props](../src/levels/zeroToleranceProps.js), [shots](../src/ui/zeroToleranceShots.js), [sound](planning/cine-finish-sound.md), [tests](../tests/ui/zeroTolerance.test.js) |
| One Minute Late | [Scene and checks](planning/produce-problems-screenplay.md#scene-10--one-minute-late), [stage](../src/levels/late.js), [shots](../src/ui/lateShots.js), [shared banana](../src/levels/displayBananas.js) |
| Acting Manager | [Scene and checks](planning/produce-problems-screenplay.md#scene-9-local-cut), [timing](../src/ui/managerShots.js), [set](../src/levels/manager.js), [props](../src/levels/managerProps.js), [printed details](../src/levels/managerPrint.js), [tests](../tests/ui/manager.test.js) |
| Where’s Dennis? | [Scene and checks](planning/produce-problems-screenplay.md#scene-8-local-cut), [direction](../src/ui/dennisShots.js), [set](../src/levels/dennis.js), [props](../src/levels/dennisProps.js), [tests](../tests/ui/dennis.test.js) |
| Staff Refreshments | [Scene and checks](planning/produce-problems-screenplay.md#scene-7-local-cut), [direction](../src/ui/refreshmentShots.js), [set](../src/levels/refreshments.js), [tests](../tests/ui/refreshments.test.js) |
| Freight Elevator | [Scene and checks](planning/produce-problems-screenplay.md#scene-6-local-cut), [direction](../src/ui/liftDirection.js), [set](../src/levels/liftStage.js), [equipment](../src/levels/liftProps.js), [roof](../src/levels/liftRoof.js), [sound](planning/cine-finish-sound.md), [tests](../tests/ui/liftDirection.test.js) |
| On the Road | [Scene and checks](planning/produce-problems-screenplay.md#scene-5-local-cut), [timeline](../src/ui/roadShots.js), [truck](../src/levels/roadBay.js), [props](../src/levels/roadProps.js), [tests](../tests/ui/road.test.js) |
| Employee of the Month | [Scene and checks](planning/produce-problems-screenplay.md#scene-4-local-cut), [timeline](../src/ui/awardShots.js), [award stage](../src/levels/awardBay.js), [portrait](../src/levels/awardPortrait.js), [tests](../tests/ui/award.test.js) |
| The Third Principle | [Scene and checks](planning/produce-problems-screenplay.md#scene-3-local-cut), [timeline](../src/ui/principleShots.js), [stage](../src/levels/principle.js), [loading bay](../src/levels/produceBay.js), [badge and soup](../src/levels/produceProps.js), [sound](planning/cine-finish-sound.md) |
| Chapter 1 scenes | [Scene instructions](guides/cup-cinematics.md), [opening review](planning/produce-problems-opening.md#revision-2--pass-08), [opening export](../scripts/export-opening.mjs), [Personal Expression](planning/produce-problems-break-room.md#local-cut), [stage](../src/levels/expression.js), [timeline](../src/ui/expressionShots.js), [capture](../scripts/expression.mjs), [continuity checks](../scripts/check-opening-continuity.mjs), [scene playback](../src/ui/cupScene.js), [shots](../src/ui/cupShots.js), [opening](../src/levels/cupOpening.js), [VHS and preview notes](planning/produce-problems-opening.md#first-playable-cut), [dock](../src/levels/cupDock.js), [elevator](../src/levels/cupFreightElevator.js), [Match 4 shots](../src/ui/cupElevatorShots.js), [shared enhanced lens and focus marks](../src/levels/cinematicLens.js), [shot timing](../src/levels/shotTiming.js), [expressions and cart weight](../src/ui/cupActing.js), [actors and camera](../src/ui/cupSceneView.js), [sound](../src/ui/cupSceneSound.js) and [recording sheet](planning/produce-problems-audio.md) |
| Employee break room | [Stations](../src/ui/breakRoomScreen.js), [cinematic replays](../src/ui/cupCinematics.js), [camera](../src/ui/breakRoomView.js), [set](../src/levels/breakRoom.js), [free drive](../src/progression/breakRoomDrive.js) and [interaction tests](../tests/ui/breakRoomScreen.test.js) |
| Local Solo prototype | [Schedule and sessions](../src/progression/shiftCups.js), [standings](../src/progression/cupRun.js), [saves](../src/progression/cupSave.js), [memories](../src/progression/cupMemories.js), [screen](../src/ui/cupScreen.js) and [tests](../tests/progression/) |
| Chapter 1 screenplay and recording cues | [Produce Problems](planning/produce-problems-screenplay.md) |
| Story, approved jokes, alternate lines and open writing questions | [Campaign writing reference](planning/shift-cups-story.md) |
| Decisions, rules and rewards | [26 design decisions](planning/shift-cups.md) |
| Character models, dialogue and boss mechanics | [Cast and encounters](planning/shift-cups-cast.md) |
| Cinematics, spoilers, voice recordings and music | [Story and production](planning/shift-cups-production.md) |
| Task dependencies, open questions and proof | [Work order](planning/shift-cups-work.md) and [Chapter 1 playtests](../PLAYTEST.md#h--shift-cups) |

## Find a feature

Paths start at the repository root. The game starts in [`src/main.js`](../src/main.js). For changes across systems, read the [control flow guide](reference/control-flow.md).

| I want to change | Start here | Follow this path if needed |
|---|---|---|
| Main menu | [`index.html`](../index.html) | [Menu controls](../src/ui/cart-rave-menu.js), [base styles](../src/ui/styles/cart-rave-menu.css), [live arena menus](../src/ui/styles/arenaMenus.css) and [capture checks](planning/menu-study.md#how-to-reproduce) |
| Rewards and interruptions | [Award routing](../src/ui/rewardNotices.js), [motion](../src/ui/rewardMotion.js) and [HUD stamps](../src/ui/hudStamp.js) | [Styles](../src/ui/styles/notices.css), [review](planning/rewards-ui.md) and [capture checks](../scripts/review-rewards.mjs) |
| Start a match | [`src/orchestration/menuPlayEntry.js`](../src/orchestration/menuPlayEntry.js) | [`src/orchestration/gameBoot.js`](../src/orchestration/gameBoot.js) and [`src/orchestration/roundLifecycle.js`](../src/orchestration/roundLifecycle.js) |
| Arena selection or loading | [`src/levels/arenaCatalog.js`](../src/levels/arenaCatalog.js) | [`src/levels/index.js`](../src/levels/index.js) loads the arena. [Deck lightmaps](../src/levels/deckGI.js) load on High and Ultra. [Offline baker for Red Rock, Checkout, Storerooms and Cart Rave](../scripts/bake-arena-lightmaps.mjs). [`shared/arenaPool.js`](../shared/arenaPool.js) controls multiplayer eligibility. |
| Loading speed | [`src/orchestration/levelOrchestration.js`](../src/orchestration/levelOrchestration.js) | [`src/utils/bootTimeline.js`](../src/utils/bootTimeline.js) and the arena builder below. Measure loading separately from frame time. |
| Graphics quality | [`src/utils/qualityTiers.js`](../src/utils/qualityTiers.js) | [`src/scene.js`](../src/scene.js), [WebGL High ambient occlusion](../src/highAmbientOcclusion.js) and [`src/webgpu/webgpuBackend.js`](../src/webgpu/webgpuBackend.js). [Arena lighting](planning/arena-lighting.md) use [`src/graphics/`](../src/graphics/arenaLighting.js). [Motion blur](planning/motion-blur.md) on Ultra uses [`motionBlur.js`](../src/graphics/motionBlur.js) and [`motionBlurTsl.js`](../src/webgpu/motionBlurTsl.js). Check shared effects before changing Ultra. |
| Chase camera | [Camera](../src/camera.js), [rivals and respawn](../src/effects/cameraView.js) and [framing](../src/ui/cameraFraming.js) | [Visuals](../src/frameVisuals.js), [camera tests](../tests/input/camera.test.js), [rival visibility tests](../tests/input/cameraBlockers.test.js), [transparency and respawn tests](../tests/effects/cameraView.test.js) and [CAM-01 candidate](../TASKS.md#branch-evidence) |
| Graphics review and timing | [Arena queue](../TASKS.md#arena-graphics-queue) and [playtests](../PLAYTEST.md#g--camera-and-graphics-review) | [Baseline](../scripts/arena-perf-baseline.mjs), [capture frame gaps](../scripts/check-frame-gaps.mjs), [check full rounds](../scripts/report-frame-gaps.mjs), [drives](../scripts/review-drive.mjs) and [measured limits](planning/gfx-room-hud.md) |
| Steering or boost | [`src/input.js`](../src/input.js) | [`src/simulation.js`](../src/simulation.js), especially applyArcadeControls. [Cart Rave combat](../src/physics/cartRaveCombat.js) adjusts the initial host shove. [Boost state](../src/physics/boost.js) starts a charge or an instant boost. [Deck-side shedding](../src/physics/deckSide.js) clears hanging carts on Night Shift and Last Checkout. See [cart motion](../src/animations.js) and [neon boost trails](../src/effects/ramBoostStreaks.js). Check tests/physics and tests/rapier-live. |
| Match camera | [`src/camera.js`](../src/camera.js) | [Arena openings](../src/ui/arenaIntroPaths.js) and [titles](../src/ui/arenaIntroTitle.js) use the local countdown clock. [Viewport FOV](../src/ui/cameraFraming.js) sets the base lens. Append `?debugCamera=1` to open [live controls](../src/ui/cameraTuning.js). Copy settings into `CONFIG.camera` in [config.js](../src/config.js). Reload to discard live edits. |
| Victory and podium | [Round lifecycle](../src/orchestration/roundLifecycle.js) | [Podium timing and order](../src/effects/victoryPodium.js), [stage and victory hop](../src/effects/podiumStage.js), [title and particles](../src/ui/victoryOverlay.js) and [tests](../tests/effects/victoryPodium.test.js). |
| Play of the match | [Host recording and rotation](../src/effects/replayTape.js) and [playback](../src/effects/matchReplay.js) | [Podium result format](../shared/podiumReplay.js), [cart copies and effects](../src/effects/replayStage.js), [face poses](../src/carts/cartFace.js), [camera edits](../src/ui/replayShots.js), [titles](../src/ui/replayOverlay.js) and [tests](../tests/effects/matchReplay.test.js). |
| Knockout credit | [`src/scoring/spillCredit.js`](../src/scoring/spillCredit.js) | [`src/scoring/koEvent.js`](../src/scoring/koEvent.js) and [`src/scoring/koReactors.js`](../src/scoring/koReactors.js). Check tests/scoring. |
| Blue Light, Checkout Rush and Classic combo HUD | [Mode motion](../src/ui/modeMotion.js), [Rive artboards](../src/ui/modes.riv) | Uses the shared interface renderer and styles. |
| Player cards, locker and command buttons | [Interface motion](../src/ui/interfaceMotion.js), [Rive artboards](../src/ui/interface.riv) and [styles](../src/ui/styles/interfaceMotion.css) | [Shared runtime](../src/ui/riveRuntime.js) also serves the desktop boost gauge. |
| Desktop boost gauge | [HUD](../src/hud.js), [Rive playback](../src/ui/boostDial.js) and [animation](../src/ui/boost.riv) | [HUD styles](../src/ui/styles/versusHud.css). Touch keeps its own ring. |
| In-game score display | [`src/hud.js`](../src/hud.js) | Check the scoring source before changing displayed values. |
| Match rules (how a round is scored) | [`src/modes/README.md`](../src/modes/README.md) | [`src/modes/blueLightSpecial.js`](../src/modes/blueLightSpecial.js) for the zone, [`src/levels/zoneCandidates.js`](../src/levels/zoneCandidates.js) for placement, [`shared/rulesets.js`](../shared/rulesets.js) for the ids. Classic is the default — `?rules=blueLight` in Solo. |
| Checkout Rush (local Solo) | [`src/modes/checkoutRush.js`](../src/modes/checkoutRush.js) | [Host and scoring](../src/modes/checkoutRound.js), [Cart Rave layout](../src/levels/checkoutLayout.js), [scanner and paper bags](../src/modes/checkoutArt.js), [markers and impacts](../src/modes/checkoutVisuals.js), [rules tests](../tests/modes/checkoutRush.test.js) and [visual tests](../tests/modes/checkoutVisuals.test.js). |
| Bots | [Goals](../src/bots/goals.js) `pickAiTarget` and [steering](../src/bots/brain.js) `getAiAxis` | The [driver](../src/bots/driver.js), its [cart model](../src/bots/cartPrediction.js) and [arena maps](../src/bots/arenaMap.js), [safe spots for goals](../src/bots/avoidance.js) and [boosts](../src/bots/boost.js). Run `node scripts/bot-map-check.mjs` after moving an arena edge, hole, ramp or obstacle. [Difficulty tuning](../src/aiDifficulty.js) sets per-opportunity rolls, chase commitment and zone breaks. Match rules supply targets through `setAiZoneObjective` and `setAiDeliveryTarget`. |
| Employee locker and staff portraits | [Locker](../src/ui/employeeLocker.js) and [portraits](../src/ui/employeePortrait.js) | [Chapter 1 rewards](../src/progression/staff.js), [equipped look](../src/carts/customization.js), [pattern art](../src/carts/patternArt.js), [network format](../shared/uniform.js) and [tests](../tests/progression/employeeLocker.test.js) |
| Rewards | [`src/unlockConfig.js`](../src/unlockConfig.js) | [`src/stores/unlockStore.js`](../src/stores/unlockStore.js) and [`src/progression/roundEvents.js`](../src/progression/roundEvents.js). Check arena-specific unlocks in the catalog. |
| Steam multiplayer | [Provider and test guide](guides/steam-networking.md) | Local Electron test and remaining Steamworks work. |
| Multiplayer | [`src/netcode.js`](../src/netcode.js) | [`src/netcode/p2p.js`](../src/netcode/p2p.js) carries live play. [`party/index.ts`](../party/index.ts) manages rooms. The host client decides outcomes. |
| Windows playtest | [Build and checks](planning/windows-playtest.md#start-here) · [Integration evidence](planning/windows-integration.md) | [Package](../scripts/pack-electron.mjs), [Campaign and rewards](../scripts/check-desktop-cup.mjs), [saves](../scripts/check-desktop-saves.mjs) and [notices](../scripts/check-desktop-notices.mjs) |
| Desktop support | [electron/](../electron/) | [`src/utils/desktopBridge.js`](../src/utils/desktopBridge.js) connects the game to the desktop app. |
| Assignment and driving review | [Work guide](guides/work-cycle.md) | [Local Solo recorder](../scripts/review-drive.mjs) |
| Build or test command | [`package.json`](../package.json) | Follow the exact command into scripts/ or tools/. Both contain active commands. |

## Arena name guide

All builder paths below start in src/levels/. Keep the internal IDs stable. Saved progress and room selection use them.

| Player name | Internal ID | Where to look |
|---|---|---|
| Cart Rave | classicRecord | [`classicRecord.js`](../src/levels/classicRecord.js) calls [`arena.js`](../src/levels/arena.js). See [record shadows](../src/levels/arenaShadows.js). The crowd uses [`src/effects/crowd.js`](../src/effects/crowd.js). See [reflected wheels and cargo](../src/levels/recordCartReflections.js) and [tests](../tests/levels/recordCartReflections.test.js). |
| The Storerooms | backrooms | [`backroomsSupermarket.js`](../src/levels/backroomsSupermarket.js) for layout and fixture positions, [ceiling shadows](../src/levels/arenaShadows.js), [shared crates and pallet materials](../src/levels/storeStaging.js), [`storeEffects.js`](../src/levels/storeEffects.js) for waxed tile, reflections, fluorescent covers, particles and packaging |
| Sundial Station | zanzibar | [`zanzibarPlatform.js`](../src/levels/zanzibarPlatform.js), [deck lightmap bake](../scripts/bake-sundial.mjs), [`arenaShadows.js`](../src/levels/arenaShadows.js), [`sundialFinish.js`](../src/levels/sundialFinish.js) and [`sundialArt.js`](../src/levels/sundialArt.js) |
| Night Shift | rooftop | [`rooftop.js`](../src/levels/rooftop.js) for arena assembly, [`nightShiftBanks.js`](../src/levels/nightShiftBanks.js) for the continuous deck and perimeter colliders, and the optional [deck lightmap bake](../scripts/bake-night-shift.mjs), [`arenaShadows.js`](../src/levels/arenaShadows.js) for directional shadows, [`stageContact.js`](../src/levels/stageContact.js) for ramp contacts, [`nightShiftCityPlan.js`](../src/levels/nightShiftCityPlan.js) for buildings, windows and neon, [`nightShiftVisuals.js`](../src/levels/nightShiftVisuals.js) for scenery, [`nightShiftEffects.js`](../src/levels/nightShiftEffects.js) for windows, reflections and the marquee, [`nightShiftFanVisual.js`](../src/levels/nightShiftFanVisual.js) for the center fan, [`nightShiftMaterials.js`](../src/levels/nightShiftMaterials.js) for surfaces |
| Red Rock Rim | slickrockDivide | [`slickrockDivide.js`](../src/levels/slickrockDivide.js), [`arenaShadows.js`](../src/levels/arenaShadows.js), [`slickrockArt.js`](../src/levels/slickrockArt.js), [`slickrockRelief.js`](../src/levels/slickrockRelief.js) and [`slickrockCacti.js`](../src/levels/slickrockCacti.js) |
| The Last Checkout | `lastCheckout` in Solo and Friends | [Preview switch](../src/levels/slickrockPreview.js), [sun shadows](../src/levels/arenaShadows.js), [materials](../src/levels/checkoutFinish.js), [paper bursts](../src/effects/paperBursts.js), [shops and clouds](../src/levels/checkoutMarket.js), [streets, fountains and flight](../src/levels/checkoutTown.js), [water shaders](../src/levels/checkoutWater.js), [baskets and railway](../src/levels/checkoutProps.js), [layout](../src/levels/lastCheckout.js), [bounce tests](../tests/rapier-live/checkoutBumpers.mjs) and [art](../src/levels/lastCheckoutArt.js). [Friends rotates through six arenas. Quickplay rotates through five.](../shared/arenaPool.js) |

## Local development

For separate terminals, run `npm run dev` for Vite and `npm run dev:party` for the local Worker. Use [the local game](http://127.0.0.1:4000/). See [player controls](../README.md#how-to-play) for driving. Arrow keys also steer. M controls sound and Esc opens the in-game menu.

## Tech stack

The client uses Three.js for rendering, Rapier for physics and Zustand for state. The Cloudflare Worker uses PartyServer for rooms. WebRTC carries live play. Vitest runs automated tests. Git hooks generate the briefing and architecture files.

## Other common changes

- [Cart models and materials](../src/carts/), [basket visuals](../src/effects/basketVisuals.js), [shared spill effects](../src/effects/spillFeedback.js) and [local grocery scatter](../src/effects/spillScatter.js)
- [Cart Rave and Night Shift music sync](../src/music/raveSync.js) and [offline Meyda analysis](../scripts/analyze-rave-music.cjs)
- [Music](../src/music/), [sound effects and finish music](../src/audioManager.js) and [announcements](../src/announcer/)
- [Spill state](../src/physics/spill.js), [contact effects](../src/orchestration/simPresentation.js) and [timer decisions](../src/regulation.js)
- [Cargo display](../src/cargoLoad.js) and [round directives](../src/directives/)
- [Source art](../art/) and [assets served by the game](../public/)

## Find a test

Start in [tests](../tests/). Check [arena tests](../tests/levels/), [menu tests](../tests/ui/), [round flow](../tests/orchestration/) or [multiplayer](../tests/netcode/). For example, check [Night Shift scenery](../tests/levels/nightShiftCity.test.js) when changing the skyline. Search for the file name before moving code. Some tests read source files by path.

## Commands

Run commands from the repository root. Start both local servers with `npm run dev:local`. Run `npm run qa` for the standard checks. Use `npm run build` for the client and `npm run battery` for browser tests.

<details>
<summary>All npm scripts by purpose</summary>

Use `npm run NAME` with a name below. Check [package.json](../package.json) for the exact command. Some scripts write files or contact external services. Publishing requires Wyatt’s explicit “ship it” and the [deployment checks](guides/deploy-urls.md).

| Purpose | Script names |
|---|---|
| Run the game and local server | `dev:local`, `dev`, `dev:party`, `dev:party:preview`, `dev:cart-clash`, `dev:next-level`, `desktop:dev` |
| Build, preview or package locally | `build`, `preview`, `desktop:pack`, `zip:cg` |
| [Inspect the bundle, models and menu accessibility](guides/dev-toolkit.md#local-build-checks) | `build:analyze`, `preview:analysis`, `models:tangents`, `models:validate`, `qa:a11y` |
| Check code and run tests | `qa`, `check`, `test`, `typecheck`, `knip`, `prepare:party-do`, `test:party-do`, `health:check` |
| Test gameplay and performance | `battery`, `gameharness`, `netharness`, `review:drive`, [`review:gpu`](planning/motion-blur.md#checks), `tabhidden`, `perf:profile`, `port:baseline` |
| [Record, compare and verify replays](guides/replays.md) | `replay:record`, `replay:host`, `replay:play`, `replay:verify`, `replay:benchmark`, `replay:compare`, `replay:regression`, `replay:fixture` |
| Capture and compare frames | `qa:visual`, `shoot`, `sheet`, `podium`, `states`, `loadshots`, `compare`, `blackframes` |
| [Steam dashboard](guides/observability.md#3-steam-dashboard) | `cc` watches for changes. `dashboard` saves a snapshot. `playtest:console` refreshes the session cards. |
| Check release state and bundle size | `release:check`, `verify:head`, `size:check` |
| Refresh the architecture map | Edit [system descriptions](../tools/lib/archMap.mjs). Run `npm run arch` to regenerate the manifest and local map. Run `npm run dashboard` after committing. |
| Check generated documents | `status:size`, `briefing:check`, `arch:check`, `backlog:check`, `backlog:audit` |
| Update generated files or size limits | `briefing`, `arch`, `backlog`, `size:update` |
| Set up tools and prepare assets | `setup`, `skills:sync`, `fonts:fetch`, `compress:rave-gltf`, `compress:groceries`, `build:baskets`, `bake:basket-icons` |
| Fetch remote data | `refresh`, `captures:pull`, `analytics:pull`, `analytics` |
| **Publish externally** | `ship`, `ship:glitch`, `glitch:deploy` |

</details>

## Reference library

Use [package.json](../package.json) for dependency versions and [credits](reference/CREDITS.md) for licenses. See [completed tasks](planning/tasks-archive.md) for past work.

### Browser stabilization records

These documents describe earlier browser work. Use the root [task board](../TASKS.md) for current assignments and the root [roadmap](../ROADMAP.md) for release scope.

| Doc | Purpose |
|-----|---------|
| [BRIEFING.md](BRIEFING.md) | Generated browser stabilization notes |
| [ARCHITECTURE.json](./ARCHITECTURE.json) | **Generated codebase manifest** (`npm run arch`) — per-file system map, edges, pitfalls, `do_not_break`; human map on the Command Center; never hand-edit |
| [STATUS.md](STATUS.md) | Browser stabilization history and browser diagnostics |
| [planning/completed-work.md](./planning/completed-work.md) | **Past** — historical log of shipped work |
| [planning/production-passes.md](./planning/production-passes.md) | **Past** — one-page index of the July 2026 production passes |
| [planning/project-state.md](./planning/project-state.md) | **Historical** — architecture snapshot, known issues, verified non-issues |
| [planning/ROADMAP.md](./planning/ROADMAP.md) | **Earlier browser plan** — phased plan (V2 blockers, future, stretch) |
| [planning/BACKLOG.md](./planning/BACKLOG.md) | **Earlier browser plan** — every open item, categorized + prioritized |
| [planning/net-10k.md](./planning/net-10k.md) | Multiplayer capacity, regional matchmaking, relay setup and local load tests |
| [planning/netcode-deep-dive.md](./planning/netcode-deep-dive.md) | Open netcode hazards (clocks, host migrate, buffers) + smoke add-ons for NET-1 |
| [planning/living-store-test-plan.md](./planning/living-store-test-plan.md) | Deferred two-browser checklist for Living Store |
| [planning/host-migration-test-plan.md](./planning/host-migration-test-plan.md) | Deferred live 2–3-client host-migration checklist |

### `playtest/` — manual QA kit (V2 validation phase)

| Doc | Purpose |
|-----|---------|
| [playtest/README.md](./playtest/README.md) | **Browser validation plan** — session order, category guide, blind-spot register |
| [playtest/solo-checklist.md](./playtest/solo-checklist.md) | Solo sessions (stability, queue drain, FTUE, edge cases, soak) |
| [playtest/multiplayer-smoke.md](./playtest/multiplayer-smoke.md) | NET-1 live smoke — wraps the two deferred plans above |
| [playtest/polish-checklist.md](./playtest/polish-checklist.md) | Screen-by-screen presentation sweep |
| [playtest/regression-checklist.md](./playtest/regression-checklist.md) | ~15-min pre-deploy regression pass |
| [playtest/templates.md](./playtest/templates.md) | Bug report · balance note · fun-factor sheet |

### `reference/` — how it's built

| Doc | Topic | Purpose |
|-----|-------|---------|
| [Control flow](reference/control-flow.md) | Architecture | Trace calls between modules |
| [Physics and multiplayer](reference/physics-and-networking.md) | Architecture | Follow an input from steering through host correction |
| [Known pitfalls](reference/gotchas.md) | Development | Check past issues before editing |
| [Announcer script](reference/announcer-recording-script.md) | Audio | Recording lines |
| [reference/Game_Architecture.md](./reference/Game_Architecture.md) | Architecture / Networking | July browser architecture snapshot |
| [reference/art-direction.md](./reference/art-direction.md) | Art / Rendering | **Canonical look doc** — the direction, per-arena budgets, the cart material contract, and five falsifiable rules |
| [reference/living-store.md](./reference/living-store.md) | Gameplay systems | Living Cargo + PA directives (as-built) |
| [reference/scoring-event-system.md](./reference/scoring-event-system.md) | Gameplay systems | Scoring & KO event fan-out (as-built) |
| [reference/announcer.md](./reference/announcer.md) | Audio | "The Store PA" announcer system + voice asset pipeline |
| [reference/ambience.md](./reference/ambience.md) | Audio | Per-arena ambient beds + reactive crowd + SD tension; loop-gen/loopify tools |
| [reference/music.md](./reference/music.md) | Audio | Per-arena music (multi-song-per-level) + loudness-matching recipe |
| [reference/CREDITS.md](./reference/CREDITS.md) | Meta | Third-party libraries, fonts, and assets |

### `guides/` — operational workflow

| Doc | Topic | Purpose |
|-----|-------|---------|
| [Content authoring](guides/content-authoring.md) | Game content | Add an arena, hazard or announcement |
| [Developer tools](guides/dev-toolkit.md) | Development | Local tools and shortcuts |
| [Diagnostics](guides/diagnostics.md) | Testing | Investigate game behavior |
| [Observability](guides/observability.md) | Testing | Review logs and captures |
| [guides/preview-dev.md](./guides/preview-dev.md) | Dev workflow | Local multiplayer dev workflow |
| [guides/visual-qa.md](./guides/visual-qa.md) | Dev workflow | Screenshot harness, ablation flags, black-frame battery; `npm run qa` / `qa:visual` |
| [guides/netcode-harness.md](./guides/netcode-harness.md) | Dev workflow | 2-client netcode E2E rig (`tools/netharness.mjs` + `?nettest` hook) for P2P prediction/reconciliation bugs |
| [guides/deploy-urls.md](./guides/deploy-urls.md) | Dev workflow | Production URLs and deploy verification |
| [guides/hook-enforcement.md](./guides/hook-enforcement.md) | Dev workflow | What each Claude Code hook blocks, its escape hatch, and its known false positives |
| [guides/cart-pattern-reuv.md](./guides/cart-pattern-reuv.md) | Art pipeline | Cart body second UV for pattern masks (Blender + compress) |

### Historical archive

See the [archive index](archive/README.md) for older records. Some links use paths from the original build. Use the [file map](#find-a-feature) to find current files.

| Doc | Purpose |
|-----|---------|
| [archive/decision-log-2026-07.md](./archive/decision-log-2026-07.md) | Full-text July 2026 decision entries (index lives in STATUS.md) |
| [archive/handovers/](./archive/handovers/) | Session handover notes (jam-era) |
| [archive/audits/](./archive/audits/) | Code audits (jam-era & July 2026 passes) |
| [archive/session-notes/](./archive/session-notes/) | Shipped/superseded July 2026 session plans (HUD, Zanzibar, production passes, flicker investigation, etc.) |
