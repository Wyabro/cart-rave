# Cart Clash · Steam 1.0

[Scope and pass criteria](ROADMAP.md) · [Human sessions](PLAYTEST.md) · [Completed archive](docs/planning/tasks-archive.md)

## Next

Complete the Chapter 1 test first. Then resume the numbered Steam order. Start the first unblocked item for your role. Work on one item per session. Keep the task ID when a check fails. Record the build, evidence and remaining blocker in the board below. A review row records evidence and does not start a second assignment.

### Chapter 1 first

**CH1-EXT · Review · Codex + Wyatt.** Private Windows test pending. Follow the [Chapter 1 milestone](ROADMAP.md#chapter-1-proof) before the Steam queue. Use the [session sheet](PLAYTEST.md#chapter-1-private-test) for evidence.

| Order | Owner and task | What closes it |
|---|---|---|
| 1 | CH1-W3 integrated. Wyatt reviews W1–3. | Check the integrated Break Room with current cinematics. Run Session H through every room state. Check rival reactions, Free Drive, Next Match, standings and retries. Record Wyatt’s verdict before W4. |
| 2 | Claude + Wyatt · [CH1-W4](docs/planning/shift-cups-work.md#ch1-w4) · Review | Match 1 and 3 teaching: Kevin shows the hop, price stickers on spilled bags, checkout sign totals the load, optional tips under HINTS. Self-review + Storerooms Classic pit bot stall fix + Match 5 Staff Refreshments prototype (`blueLightSpecial` `[40,40,40,15,15]`s Closing Shift `1.5×` schedule, pit-safe zone banana crates + peels, 4-slot spin-out with pit-edge braking, rival peel sidestep, produce lighting & perimeter Gary). Open: Wyatt and a first-time player review Match 5 vs Match 2 in Session H. |
| 3 | Codex + Wyatt · [CH1-W5](docs/planning/shift-cups-work.md#ch1-w5) | Gary changes parked after the fourth pass. Validate Gary’s pursuit, moving throws, repairs and final charges. Check collision size, difficulty, sound and the phase 3 load. Check counter cues, missed openings, phase saves, both stamps and the ending. Wyatt reviews the fight. |
| 4 | Codex + Wyatt · [CH1-CUT](docs/planning/produce-problems-audio.md#ch1-cut-audit-2026-12-23) · Review | Acting (`CH1-ACT`), Scene 10 (`CH1-S10`) and lens (`CH1-LENS`) integrated on `cart-clash`. Fixed Scene 10 Kevin imitation continuity (`late.js`), Scene 2 mid-shot unmute caption clearing (`cupScene.js`), and Gary Phase 1 duplicate/crossover barks (`garyFight.js`: `"Returns require a receipt!"`, `"Do not squeeze the management."`). Retired standalone `identity-theft.mp4` prototype video (~8.5 MB removed; Identity Theft stamp + headset/glasses rewards retained; Scene 2 + Scene 6 carry Kevin’s copying gag). Automated Chrome GPU verification passed all 10 live scenes, first visits, short retries, 12 Cinematics replays, Low/Reduced-Motion/context-loss/visibility-resume, Session H and CUSTOM-01 fresh/existing saves (zero errors; 3.6 ms median). Logged 34 active + 5 skip-for-Ch.1 temp voices and 3 temp scores. Open: Wyatt live viewing/listening/controller verdict in Session H & CUSTOM-01 and replacement voice/score recordings. |
| 5 | Codex · CH1-BUILD | Run QA and client build on the integrated commit. Package a fresh Windows build. Match manifest, executable and bundle. Repeat the chapter, training and save checks on that package. Keep the old comparison build separate. |
| 6 | Codex + Wyatt · CH1-LAB | Use PORT-03B and Sessions A, C, G. Verify a second PC, four human slots, relay, recovery, 20 consecutive matches and the hardware target on the candidate. Record independent review and outstanding risks. |
| 7 | Wyatt + Codex · CH1-EXT | Wyatt approves the exact build and private distribution. Run three groups, individual campaigns and next-day follow-up. Record all nine measures. Fix and retest misses before Wyatt decides on CAMP-06. |

Prepare hardware now. Repeat affected checks after a build change. No external sessions scheduled. The December 22 comparison build 82dd17c3 / BFRn3dA6 supersedes 48f8d3cf / BB4YfLfh. Neither covers the latest changes.

**CH1-FILM · Review · Codex + Wyatt.** Outcome | Updated [Another Day at Work](docs/planning/produce-problems-opening.md#revision-3--ch1-film) in 75 seconds with the family photo, arena promotion, decision, new audio and break room transition. Owned files | Opening stage, tape, sound, scene preload and menu entry, related assets, capture scripts, tests and production notes. Invariants | Preserve the player's look, receipt, line IDs, skips, standalone replays, accessibility, saves and gameplay. Proof | Three 1,800-frame review cuts, first visit, reduced-motion shelf replay, skips, pause, context loss, build index-DoNt1bKs.js, typecheck, 4,484 tests and four replay fixtures. Open | Wyatt’s picture and sound review, cold-start stutters and midrange performance.

### Current work

**SUNDIAL-COHESION · Review · Codex.** Outcome | Carried the brass dial and solar hardware through the harbour, launch bays and waterline. Restored the Ultra planet and Low haze. Owned files | TASKS.md, src/levels/{zanzibarPlatform,sundialArt,sundialSkyline,sundialFinish}.js and related level tests. Invariants | Preserved the deck, sea, grading settings, camera, collision and play. Proof | Build index-C5Kjcg9V.js against 5442c4cd, 20 matched views per tier, full shuttle paths, Low load, High and Ultra Solo drives, paired 1080p timings black-frame check and 4,488 passing tests at 18805e73. Open | Wyatt’s art review.

**RAVE-COHESION · Review · Codex.** Outcome | Connect Cart Rave’s vinyl, stage and suspended rigs through the stands and down the shaft. Owned files | TASKS.md, src/{sceneExtras,effects/crowd,effects/stage,levels/arena,levels/rave*,effects/rave*}.js, tests/levels/classic{Atmo,Booths}.test.js. Invariants | Visuals only, original play space, grading, light count and animation settings. Proof | 25 matched cameras per High and Ultra against 5442c4cd, fresh Low, isolated Solo drives, motion loops and frame samples. Local review in `.diag-captures/rave-cohesion/.diag-captures/proof/index.html`. An early Ultra run hit a 1.43 s stall. Cause unconfirmed.

**REPLAY-663 · Review · Codex.** Outcome | [Format 6 records and restores themed spill restitution](docs/guides/replays.md#replay-663--storerooms-spill-bounce) during and between steps. Owned files | scripts/replay/{driver,play,tape}.mjs, tests/replays/spillBounce.test.js, docs/{guides/replays,planning/bot-behavior}.md and TASKS.md. Invariants | Gameplay, original recordings and strict checks unchanged. Proof | Reused collider round trip, recovered Storerooms copy matched 1,200 steps, fresh capture matched 1,800 world checksums and 33,364 item observations. Both passed Chrome with AI.

**ROOM-COHESION · Art approved · Codex.** Outcome | Give The Storerooms distinct shipments, supported service floors and open freight shafts down to B3. Owned files | TASKS.md, src/levels/{backroomsSupermarket,storeService}.js, tests/levels/storeService.test.js. Invariants | Preserve physics, routes, grading, cues, camera and motion settings. Proof | 5442c4cd vs art build, 25 matched High and Ultra views each, isolated drives including fresh Low, video and timings in .diag-captures/storerooms-art/.diag-captures/proof/index.html and review.md. Median p95 over three 1080p runs, High 17.8 → 17.9 ms, Ultra 17.9 → 17.9 ms. Build, typecheck, 4,475 tests, health and replay passed across separate runs. Wyatt approved the visuals in dfe047d9. Open | Full QA reruns hit timeouts under load. Intermittent Ultra stalls need attribution.

**BOT-04 · Review · Codex.** Outcome | [End pursuit](docs/planning/bot-behavior.md#bot-04) on the first bot tick below the fall-entry height. Owned files | src/bots/{targets,goals,brain,driver,boost}.js, src/{orchestration/cartOrchestration,progression/cupRivals,modes/checkoutRush}.js, related tests in tests/{diagnostics,modes,progression}, affected bot replay fixtures, docs/{guides/replays,planning/bot-behavior}.md and TASKS.md. Invariants | Keep edge and airborne play, scoring, respawns, nitro strength, mode priorities and replay checks intact. Proof | Nine Solo rounds, 242,988 bot input checks, zero targets or charges held below the threshold. Both Hard fixtures match in Node and Chrome. Follow-up | REPLAY-663 tracks the separate Storerooms recording.

**RAM-NITRO · Review · Codex.** Outcome | Applied the [gentler nitro ramp](docs/planning/bot-behavior.md#ram-nitro) between 2 and 4 m/s. Owned files | src/simulation.js, tests/physics/ramClash.test.js, tests/rapier-live/ramCoasting.mjs, TASKS.md, PLAYTEST.md, docs/{planning/bot-behavior,reference/physics-and-networking}.md. Invariants | Preserved ordinary rams, taps, hard launches, clashes, hard-hit cues and host authority. Proof | 880 results matched the preview. All 167 hard nitro hits kept their force, speed, distance and feedback. Build, typecheck, 4,463 tests, four replay fixtures and both Chrome bot replays passed. Open | [Solo feel check](PLAYTEST.md).

**RAM-GENTLE · Review · Codex.** Outcome | [Gentle rear contacts](docs/planning/bot-behavior.md#ram-gentle) no longer launch carts traveling together. Owned files | src/simulation.js, tests/physics/{softContactTap,ramClash}.test.js, tests/rapier-live/ramCoasting.mjs, TASKS.md, PLAYTEST.md, docs/{planning/bot-behavior,reference/physics-and-networking}.md. Invariants | Preserved committed impacts, clashes, steering, host authority and replays. Proof | 12 taps matched the control and 30 hard hits kept their impulse and peak speed. Nine Solo rounds, build, typecheck, QA and both Chrome bot replays passed. The nitro follow-up is tracked under RAM-NITRO.

**SUNDIAL-GFX-SEA-4 · Review · Codex.** Outcome | Break up the ocean's regular diamonds and give cart deaths a taller, broader splash. Owned files | Sundial waves in zanzibarPlatform, redRockSundialTsl and their level tests, waterDeathFx and its tests. Invariants | Preserve the sunset grade, rim spray, trigger plane, cart visibility, simulation, other arenas and pass count. Proof | The old 23 m and 38 m repeats dropped from 0.88/0.89 to 0.11/0.25 in absolute height similarity. Ultra comparison clips and High/Ultra stills in `.diag-captures/sea4-proof/` against index-_zU6epwH.js. Build and 20 focused tests passed. Wyatt's motion review open.

**SUNDIAL-GFX-SEA-5 · Review · Codex.** Outcome | Stabilize distant water in Ultra. Owned files | Sundial ocean in src/webgpu/redRockSundialTsl.js, TASKS.md. Invariants | Three.js r187 only. Keep ambient occlusion, original wave reflections, glints, splashes, other arenas and pass count. r188 clamps its own horizon cosines. Proof | Across 120 frames per case, isolated dark spots fell from 741 to 10, matching the control with occlusion off. See `.diag-captures/sea5-proof/` for the comparison, High and Ultra drives, 1080p timings and version checks. Both drives passed. Intermittent long frames remain in timing runs.

**RIM-COHESION · Review · Codex.** Outcome | Cut distinct sandstone crests and ledges, ground the highline, groves and vehicles, and tie the river road to the rapids. Keep the highliner, BASE jumpers and raft crews as Wyatt’s Red Rock exception. Owned files | TASKS.md, slickrock{Art,Divide,Activities,Road,Relief}, Red Rock river in redRockSundialTsl and slickrock level tests. Invariants | Cap, collisions, routes, camera, grade and haze unchanged. Proof | Compare e3ee64ad with index-DQvtZ1XE.js in .diag-captures/rim-cohesion/.diag-captures/proof/index.html. 40 matched views per tier, 19 s film, 380 s motion sweep and 20 s Low, High and Ultra Solo drives. Two 15 s samples on RTX 4090 at 1080p gave 7.2 ms High and 7.2–14.2 ms Ultra p95. QA passed on 55803b3a. Open | Wyatt’s review and midrange hardware.

**RIM-DETAIL · Review · Codex.** Outcome | Rebuilt the highliner as one articulated mesh and replaced the triangular rapids with rolling, filtered foam. Owned files | TASKS.md, slickrockArt, slickrockHighliner, the Red Rock river in redRockSundialTsl, slickrock level tests. Invariants | Preserve the people, traversal, playing surface, canyon, lighting, routes and controls. Proof | Compare 80031fc6 to index-CY71AzeX.js in .diag-captures/rim-cohesion/.diag-captures/refine/index.html. 14 views per tier, 14 s film, turn and water loop checks, boot contact and resource disposal tests. Open | Wyatt’s review.

**CHECKOUT-COHESION · Review · Codex.** Outcome | Fluted counter and basket supports, tiled service court, mill, parcel depot, bridge steps, shop interiors and roof variations. Owned files | TASKS.md, src/levels/{lastCheckoutArt,checkoutCounter,checkoutMarket,checkoutFinish,checkoutTown,checkoutWindows}.js and tests/levels/{lastCheckout,checkoutFinish}.test.js. Invariants | No changes to the drivable surface, physics, routes, cues, camera or grading. Proof | Matched views in `.diag-captures/last-cohesion/.diag-captures/proof/index.html` and film against e3ee64ad, build index-Dg03JBjE.js. High and Ultra Solo drives, cold Low, flight and paper clearances, atlas disposal and motion checks. Wyatt review and midrange timing open.

**NIGHT-COHESION · Review · Codex.** Outcome | Opened roof parapets, added glazed skylights, ductwork and cisterns, and matched the arena facade to nearby towers. Owned files | nightShiftVisuals, nightShiftCityPlan, nightShiftMaterials, Night Shift skyline in storeroomsNightShiftTsl and tests/levels/nightShiftCity. Invariants | Deck, physics, ramps and moon unchanged. Existing draw batches and quality controls retained. Proof | Build `index-CWZbHnFa.js`, typecheck, 4,400 tests, four replays and 20 s High and Ultra Solo drives passed. Compare 21 views against bad59f85 in `.diag-captures/night-cohesion/.diag-captures/proof/index.html`. Isolated 1080p RTX 4090 samples measured 7.2 ms High and 10.7 ms Ultra at the 95th percentile over 15 s. Wyatt's review and midrange timings open.

**NIGHT-TRANSIT · Review · Codex.** Outcome | Matched both tower signs to the billboard. Added lit crossings, modeled cars, moving headlight pools and two detailed six-car trains. Owned files | src/levels/{rooftop,nightShiftCityPlan,nightShiftVisuals,nightShiftEffects,nightShiftTransit}.js and tests/levels/nightShift{City,Effects}.test.js. Invariants | Deck, collision, grade and motion controls preserved. Low keeps the tower sign and roads. Proof | Build `index-CwQlkaB1.js`, typecheck, 4,464 tests, 20 s High and Ultra Solo drives and 32 paired views vs faee47df in `.diag-captures/night-transit/.diag-captures/proof/index.html`. 1080p RTX 4090 p95 was 10.8/10.7 ms over 15 s. Offline canvas reads flagged both builds. The live monitor saw no black frames in 1,639 samples. Wyatt's review and midrange timings open.

**NIGHT-FACADES · Review · Codex.** Outcome | Six facade designs and 48 room variations, fitted window grids, projecting ledges, fluted piers and balconies. Owned files | src/levels/nightShift{Facades,Materials,Visuals}.js, skyline in src/webgpu/storeroomsNightShiftTsl.js, tests/levels/nightShift{Materials,City}.test.js. Invariants | Preserve roofs, signs, transit, deck, grade and collision. No new draw batches. Proof | Build `index--DUtqHej.js`, typecheck, 51 focused tests and 20 s High and Ultra Solo drives passed. Compare 48 views with 5442c4cd in `.diag-captures/night-facades/.diag-captures/proof/index.html`. Ultra 30 s RTX 4090 repeats had 6 frames over 50 ms before and 3 after, with a slower worst frame at 200 vs 164 ms. Wyatt's review and midrange timing open.

**BOT-03 · Review · Codex.** Outcome | [Bot behavior audit](docs/planning/bot-behavior.md). Queued rams caused 1,289 of 1,291 bot spikes across 39 Solo rounds at `de9c6249`. Both exceptions followed hits. Owned files | TASKS.md, audit, replay guide and scripts/replay/{regression,bot-speed}.mjs. Invariants | Gameplay unchanged. Proof | 32 old/new driver runs, two real-time checks, controlled contacts, [replay speed report](docs/guides/replays.md#d-check-npc-decisions), build, typecheck, 4,399 tests and both Chrome bot replays. Local baseline viewer in `.diag-captures/bot-audit-data/index.html`. Open | RAM-GENTLE and RAM-NITRO cover rear contacts. BOT-04 covers falling targets. Boost heading and Checkout Rush interception priorities remain open.

**SUNDIAL-GFX-SEA-3 · Review · Codex.** Outcome | Reflect the sunset sky, warm the AgX grade and remove water mist. Rim spray breaks at the deck edge and impact foam follows the swells. Owned files | Sundial sections of zanzibarPlatform, redRockSundialTsl, config and arenaLighting, sundialFx, waterDeathFx and their tests. Invariants | Preserved sun angles, horizon, triggers and simulation. No new passes. Proof | High and Ultra Solo captures and 1080p timings for index-_zU6epwH.js against de9c6249 in `.diag-captures/sea3-proof/`. Build, typecheck and 4,399 tests passed. Wyatt's visual review and midrange timings open.

**SAVE-01 · Review · Claude.** Outcome: progress is saved to `saves/progress.json` in the profile folder, ready for Steam Cloud, with a backup. The game still uses localStorage; the preload script swaps the two before the game starts. Identity, graphics and volume stay on each PC. Owned files: electron/saves.cjs, main.cjs, preload.cjs, tests/desktopSaves.test.js. Invariants: save formats, existing progress and the browser build unchanged. Proof: `node scripts/check-desktop-cloud-save.mjs` after packing. Steam setup waits for STEAM-01: Auto-Cloud, root WinAppDataRoaming, the profile folder's `saves` folder, pattern `progress.json`. Independent review open.

**UI-33 · Review · Claude.** Outcome: Settings has Audio, Graphics, Controls and Support tabs. Graphics has the approved [desktop menu](docs/planning/playtest-BQdKtMNs.md#desktop-graphics-menu-decision): display mode, resolution, frame limit, render scale, brightness and Show FPS. Electron fullscreen is already borderless, so the three modes became two. Resolution sizes the window, or the 3D picture in fullscreen. Owned files: electron/displaySettings.cjs, main.cjs, preload.cjs, displaySettings.js, frameLimit.js, settings markup and CSS, tests. Invariants: physics, netcode, saves and quality tiers unchanged at default values. Proof: `node scripts/check-desktop-display.mjs` after packing. Wyatt checks it in the build. Independent review open.

**DESK-01 · Review · Claude.** Outcome: error reports, stats and crash reports leave the desktop app. It asks for the stronger graphics chip, caches compiled code, holds the screen on for two minutes after controller input and no longer loads the website trackers. The privacy page opens on desktop. Owned files: electron/reports.cjs, keepAwake.cjs, main.cjs, preload.cjs, postReport.js, errorReporter.js, analytics.js, glitchPlatform.js, input.js, index.html, privacy page, tests. Invariants: physics, netcode, saves and the browser build's reports unchanged. Proof: `node scripts/check-desktop-reports.mjs` after packing. Wyatt checks a two-GPU laptop and launch time. Independent review open.

**BASKETS-01 · Review · Claude.** Outcome: all 12 baskets redrawn as [one set that gets cooler with rarity](docs/planning/shift-cups.md#basket-collections), with new Customize pictures. Owned files: scripts/baskets, build-baskets.mjs, bake-basket-icons.mjs, shared/baskets.js, basketVisuals.js, groceryPool.js, groceryDefinitions.js, the models and their tests. Invariants: saved ids, prices, handling, collisions and netcode stay. Unit tests, build, typecheck and replays passed. Wyatt approved the art and the merge. Four full machines hold about 8.6 ms a frame on the RTX 4090. Friends, slower PCs and the desktop build are open.

**PLAYTEST-01.** Start with the [Windows build](docs/planning/windows-playtest.md) and [grouped checks](PLAYTEST.md#group-the-next-review-by-setup). Review [Produce Problems and Gary](PLAYTEST.md#h--shift-cups) before starting CAMP-06. [Completed work and earlier branch results](docs/planning/tasks-archive.md#windows-playtest--december-19-2026) are archived.

| Order | ID | Owner | Action | Finish when |
|---|---|---|---|---|
| 1 | CAM-01 / GFX-REG | Codex + Wyatt | [Camera and arena decisions](docs/planning/camera-arena-review.md). Test the Windows camera, Sundial ocean and Red Rock heat shimmer. Keep the current crowd and blinds. | Check controller comfort and guest impacts on two PCs. Review motion and GPU timing before any separate arena change. |
| 2 | GFX-ROOM | Codex + Wyatt | [Repeat The Storerooms on a named midrange PC](PLAYTEST.md#g--camera-and-graphics-review) when available. Check High and Ultra at 1080p. | Record full rounds and rematches in Solo and Friends. Check grocery respawns. Trace any gap over 100 ms. |
| 3 | ARENA-ART-REVIEW | Codex + Wyatt | Use the earlier four-client evidence and finish the five active arena checks in [sessions B, D and E](PLAYTEST.md). Include all eight baskets and Night Shift ramps. | Record one verdict per route, basket and open visual check. Compare Low and High in a full room with falls and a rematch. |
| 4 | PORT-03B | Wyatt + Codex | Run the [two-PC Windows and browser session](docs/planning/port-03b-two-pc-playtest.md). Needs a second PC. | Verify join, controls, focus, reconnect, host change and rematch. Save both logs. Keep the real Steam build check separate. |
| 5 | MODE-01 | Codex + Wyatt | Before expanding modes beyond the local Solo test, repeat [Friends Blue Light](docs/planning/friends-rules.md) with two PCs and controllers on all five arenas. | Check the guest zone after a late room update. Verify scores across late join, lost packets, reconnect and host changes near awards. Keep Quickplay Classic. |

**In parallel · STEAM-01 · Wyatt.** Start private Steamworks onboarding. Arrange the second PC. Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. No purchase or publication is scheduled here.

**In parallel · MKT-01 · Wyatt + Codex.** Prepare 15 gameplay clips and a list of 25 creators now. Start the [free wishlist campaign](ROADMAP.md#free-steam-wishlist-campaign) when Coming Soon is public.

### Arena graphics queue

Defer experiments until the Chapter 1 decision. Fix issues that block the session.

Follow the [full plan](ROADMAP.md#arena-graphics-sequence) for GFX-RELEASE. Codex owns one arena at a time. Mark only the current row Active when implementation starts. Pass the [arena checks](ROADMAP.md#arena-graphics-checks) before advancing. Record the build, matched views, timing, verdict and open checks here or in a linked brief. Keep failures on the same ID.

| ID | Arena and scope | Start | Required comparison |
|---|---|---|---|
| GFX-20 | Six arenas · local material and visibility changes | Review · local | Cart label print/wear + emissive booth labels; Storerooms paint/leak contrast; Sundial wear + instanced windsocks; Night blinds + navigation pulses; Red Rock wax/areole maps/tints; Checkout grain/lobed canopies/legible receipts. Build `index-BPJ1RpNP.js`. QA 316 files/3161 tests + replay 200/600, typecheck/build green. Seeded High/Low RTX 4090 captures with zero browser errors in `.diag-captures/level-flare/compare-*.png`. Self-review and diff-check clean. Jev not run (MCP rejected key). Wyatt visual, midrange, multiplayer and rematch checks open; independent code review passed; no push/deploy. |
| GFX-14 | [Cart Rave](ROADMAP.md#gfx-14-cart-rave) | Review · combined | Self-review 413edb93, .diag-captures/all14. High and Ultra 720p Solo Classic, 4 carts, ?quarksKo=3. Both reached podium, 80 sweeps each, 22/13 credited KOs. Close falls wash out High 28.73 s and Ultra 108.73 s. Follow-up SHATTER-GFX-2 reduced the close flash. Check comfort. Recorded gaps up to 182/320 ms. Wyatt reviews wave and branch choice. Midrange, full room, rematch, speakers and ambient effects open; independent code review passed. |
| GFX-15 | [Night Shift](ROADMAP.md#gfx-15-night-shift) | Review | Codex integrated 78361bf8 visual changes. Self-review in .diag-captures/flash15. Six paired driving views per tier, High and Ultra at 720p. Both crest drives passed on both tiers. Build and 3,147 tests passed. Wyatt reviews windows, steam, sign and wet roof. Four carts, rematch and midrange timing remain open; independent code review passed. |
| GFX-16 | [The Storerooms](ROADMAP.md#gfx-16-the-storerooms) | Review | Codex integrated 9954443f in backroomsSupermarket, storeEffects and shared WebGPU materials. Separate flash and fan controls. Self-review in .diag-captures/store16. Six 720p driving pairs per tier on High and Ultra. Pit and exit visible. Mean brightness change below 0.2%. Build, 3,150 tests and replay checks passed. Wyatt reviews visuals. Midrange timing and rematch remain open; independent code review passed. |
| GFX-17 | [Red Rock Rim](ROADMAP.md#gfx-17-red-rock-rim) | Review | Wyatt approved all seven. Codex self-review index-w5QuuCS2. slickrockArt, slickrockRelief and redRockSundialTsl. High/Ultra relief and baked sun, 70% haze. Low and reduced-motion Medium load checks. Four-cart Solo Classic 150 s High/Ultra, 28/27 KOs, 1/2 gaps above 100 ms. Build, 3150 tests and replay checks passed. Evidence in .diag-captures/gfx17-preview/.diag-captures/rock-game. Ultra wheel dust now uses instanced quads. Codex self-review against 59a06f1f in .diag-captures/rimcheck17. High and Ultra at 22.6 m/s near the crest, plus isolated turns. Build, 3,153 tests and replays passed. Midrange timing and rematch open; independent code review passed. |
| GFX-18 | [Sundial Station](ROADMAP.md#gfx-18-sundial-station) | Review | Wyatt approved all five with revised coastal haze. Codex self-review index-DZEalBaB. zanzibarPlatform, sundialFinish and redRockSundialTsl. High WebGL and Ultra WebGPU 150 s Solo Classic, 4 carts, 26/33 KOs, 1/3 gaps over 100 ms. Nine views per tier, Low, Medium and reduced motion checked. Build, 3152 tests and replays passed. Evidence in .diag-captures/gfx18-preview/.diag-captures/station-game/index.html. WebGPU ocean now follows the live sun. Codex self-review in .diag-captures/stationcheck18 against e72b351d. Nine views per tier, four starts, south drive and motion toggle passed. Build, 3,154 tests and replays passed. Midrange timing and rematch open; independent code review passed. |
| GFX-19 | [The Last Checkout](ROADMAP.md#gfx-19-the-last-checkout) | Review | Wyatt approved all five refinements. [Local integration and tests](docs/planning/gfx19-integration.md). Codex owns remaining timing and multiplayer checks. No public rotation. |

### Remaining release work

Resume this sequence after the private test decision. Chapter 1 work above takes precedence.

| Order | ID | Owner | Required result |
|---|---|---|---|
| 6 | MODE-02 | Codex + Wyatt | Review [Checkout Rush in local Solo](PLAYTEST.md#checkout-rush--mode-02-local-solo). After MODE-01, verify bots, host ownership, score agreement, migration and rematch in Friends before adding arenas. |
| 7 | CAMP-01–05 | Wyatt + Codex | Review [Waves 1 and 2](docs/planning/shift-cups-work.md#ch1-w1) with the Living Break Room. Review each wave through Gary’s defeat. Check the locker, rewards and character selection before starting the next chapter. |
| 8 | ARENA-06 | Wyatt + Codex | Solo and Friends approved. Keep public Quickplay separate. Verify belts and stationary tiles on both clients. Test all three modes on all six arenas. Test Arena only covers the port. |
| 9 | GFX-RELEASE | Codex | After the stall checks, compare shadows, surfaces, reflections, effects and grading from the driving camera. Verify 1080p at 60 fps on a named midrange PC, WebGL fallback and saved presets. |
| 10 | STEAM-PLAY | Codex + Wyatt | Complete the under-one-minute tutorial, controller menus, audio tests, invites, overlay, saves and old-client prompt. Finish a six-arena rotation on two PCs running the Steam build with host changes. |
| 11 | STEAM-STORE | Wyatt + Codex | Prepare teaser, screenshots, capsule, copy, licenses and hardware targets. Wyatt approves claims and submission. Marketing prep can run alongside development. |
| 12 | STEAM-TEST | Wyatt + Codex | Run private groups and Steam Playtest. Check real relay play, minimum hardware, crashes, disconnects and rematches. New players must complete a match without coaching. |
| 13 | RELEASE | Wyatt + Codex | Freeze features, check upgrades and saves, rehearse rollback and prepare support. Wait for explicit release approval. Check live joins, 24-hour failures and first-week rematches. |

### Solo campaign queue

Hold CAMP-06 through CAMP-09 for the Chapter 1 decision.

**CAMP-00 · Review.** Codex saved the [story and rivals](docs/planning/shift-cups-story.md) and [Chapter 1 screenplay](docs/planning/produce-problems-screenplay.md). Documentation self-review checked shot times, voice IDs, links and the elevator timeline. Next, stage the draft in-engine and review with Wyatt. Recording and independent review remain open. [26 decisions](docs/planning/shift-cups.md) · [Cast](docs/planning/shift-cups-cast.md) · [Story and sound](docs/planning/shift-cups-production.md) · [Work order](docs/planning/shift-cups-work.md) · [Playtest H](PLAYTEST.md#h--shift-cups). [Documentation checks](docs/planning/tasks-archive.md#solo-campaign-planning) passed. The local build reaches Gary’s defeat. Keep the release order above.

| ID | Owner | Deliverable |
|---|---|---|
| [CAMP-01](docs/planning/shift-cups-work.md#camp-01) | Wyatt + Codex | Local review. Check controller play. Check permanent rewards in CUSTOM-01. |
| [CAMP-02](docs/planning/shift-cups-work.md#camp-02) | Wyatt + Codex | Review the first five models, reactions, complaints and imitation at driving speed. |
| [CAMP-03](docs/planning/shift-cups-work.md#camp-03) | Wyatt + Codex | Review the employee room, four stations, free drive and secrets with a physical controller. |
| [CAMP-04](docs/planning/shift-cups-work.md#camp-04) | Wyatt + Codex | Review Gary’s three phases, checkpoint retries and both stamps. |
| [CAMP-05](docs/planning/shift-cups-work.md#camp-05) | Codex + Wyatt | Use [After Hours](docs/planning/shift-cups-production.md#after-hours) as the direction reference. Check skips and replace [temporary audio](docs/planning/produce-problems-audio.md). |
| [CUSTOM-01](docs/planning/shift-cups-work.md#custom-01) | Codex + Wyatt | Check the foil, basket placement, matching colors, controller input, Friends spills, the staff board, the time card and Kevin’s film. |
| [CAMP-06](docs/planning/shift-cups-work.md#camp-06) | Codex | Chapters 3–6 with local rivals, boss encounters and clues. Chapter 2 is CAMPAIGN-2 below. |
| [CAMP-07](docs/planning/shift-cups-work.md#camp-07) | Codex | Required parking lot finale, beach epilogue, credits and Dennis’s final sip. |
| [CAMP-08](docs/planning/shift-cups-work.md#camp-08) | Codex | Mastery, final grants and Endless Shift. |
| [CAMP-09](docs/planning/shift-cups-work.md#camp-09) | Codex + Wyatt | Integrated playtests, saves, balance, performance and final asset checks. |

**CAMPAIGN-2 · Review.** Outcome: Chapter 2, Unauthorized Break, plays from the first match to the ending. | Owned files: `src/modes/{boss,earl}*.js`, `src/levels/night*.js`, `src/ui/nightShiftShots.js`, `src/progression/cupChapters.js`, Greg and Earl in `src/carts/cup*.js`. | Invariants: Chapter 1 saves and scenes keep working; host rules stay deterministic; no visible people. | Proof: [script](docs/planning/unauthorized-break-screenplay.md), `tests/ui/nightShift.test.js`, `tests/modes/earlFight.test.js`, `node scripts/earl-fight-sim.mjs`. Local branch only. Open: Wyatt plays the chapter, voices are temporary, controller check.

### Work outside the release order

- **Browser stabilization remains on hold.** [Engineering](docs/planning/BACKLOG.md#engineering) covers guest lag, silent rams, startup, reduced motion and measured performance work. Collect NET-LAG-PT-2 and SNAP-FINITE-PT-1 separately during the two-PC session. Recheck the Storerooms dust before a public post. Confirm SHARD-PT-2 through launch analytics.
- **Review before rebuilding.** [Art](docs/planning/BACKLOG.md#art) and [playtests](docs/planning/BACKLOG.md#playtest-owed) overlap sessions B–E. Keep each verdict separate. Check the [Night Shift center route](docs/planning/BACKLOG.md#design--gameplay) separately from the frozen ramp tests. Keep [maintenance](docs/planning/BACKLOG.md#tech-debt) parked until its trigger.
- **Optional.** Test Espresso first if Specials resume. Settle pickup authority first. Keep Ultra optional. After launch, consider Aisle Sprint, couch play, Steam Deck, more baskets and arena seven.
- **Accepted.** Wyatt prefers GAME-14. Keep the combat changes. A repeat three-arena evaluation is a suggestion. Controller comfort and assist readability remain human checks in [PLAYTEST.md](PLAYTEST.md).

### Remaining checks

Use one run for overlapping checks. Record the build, hardware, result and first failure against each original ID in [PLAYTEST.md](PLAYTEST.md). Keep checks open if the run skipped their conditions.

- **Session H first · Wyatt + Codex.** Follow steps 1–4 above. Include ROOM-ART-1, rivals, teaching, Gary and cinematic skips. [Chapter evidence](docs/planning/open-reviews.md#chapter-1).
- **Build and devices · A, B, D.** Codex packages and checks training, saves and notices. Wyatt checks UI-24–32, Locker, HUD, reduced motion, touch, Kevin’s lessons and Store Credit on new and existing profiles. [Device evidence](docs/planning/open-reviews.md#windows-and-devices) and [menu changes](docs/planning/open-reviews.md#menu-and-driving-handoffs).
- **Driving and two PCs · C, F.** Check hop steering, boost, ram balance, rim recovery and mutual feedback at 20 m/s. Include RAM-25’s retained cues in RAM-20 review. Run relay, guest hits, live Friends UI, migration and Blue Light reconnect. Capture F8 on both PCs for lag and SNAP-FINITE-PT-1. [Driving evidence](docs/planning/open-reviews.md#driving-and-friends).
- **Arena and camera · E, G.** Run the numbered comparisons on named hardware. Include sustained Storerooms rematches, Cart Rave frame gaps and Night Shift ramps. Keep the weak-GPU Solo countdown trace separate. [Arena evidence](docs/planning/open-reviews.md#arena-and-camera).
- **Independent review · Codex coordinates.** Check [fixes](docs/planning/open-reviews.md#cross-cutting-reviews) and [engineering handoffs](docs/planning/open-reviews.md#engineering) alongside each session. Close only the IDs covered by the reviewer. Keep REPLAY-01 separate from completed REPLAY-02.

## 1 · Active & Review Board

**DOCS-26 · Passed.** Consolidate checks in TASKS.md and docs/planning/{BACKLOG,open-reviews,tasks-archive}.md. Preserve unresolved gates and IDs. Verify tracking, backlog counts and evidence coverage.

Use Ready, Active, Review, Blocked or Passed. Record a blocker or evidence in each handoff.
Keep one active task per session. See the [work guide](docs/guides/work-cycle.md) and
[earlier evidence](docs/planning/review-evidence.md). Archive closed and superseded rows at each checkpoint.

| ID | Owner | State | Work and handoff |
|---|---|---|---|
| CH1-EXT | Codex + Wyatt | Review | Follow the Chapter 1 order above. Record the approved package before invitations. |
| CH1-BUILD | Codex | Ready | After creative checks, freeze and verify a new Windows package. |
| CH1-LAB | Codex + Wyatt | Blocked | Requires the matching package and second PC. |
| PLAYTEST-01 | Codex + Wyatt | Review | [Grouped checks](#remaining-checks) and [individual handoffs](docs/planning/open-reviews.md). Keep outstanding independent reviews open. |
| GFX-6 | Codex | Active | [Intro and in-round results](docs/planning/night-shadow-pass.md#gfx-6-intro-and-in-round-investigation). Fixed countdown, combo and first-use rendering stalls. Retained basket bases on respawn. Six High runs below 40 ms. Three Ultra outliers below 50 ms on repeat. Codex to check sustained play on midrange hardware and Friends. Independent findings tracked in GFX-REVIEW. |
| MODE-03 | Codex | Deferred | Consider Aisle Sprint and dedicated tracks after launch. |
| MKT-01 | Wyatt + Codex | Ready | [Roadmap proposals](ROADMAP.md#audience-tests-and-proposed-game-changes) link five tests to existing scope. Wyatt reviews results before changes. [Marketing research](docs/planning/steam-marketing.md) records dated posts, four sales estimates and tests. Self-review checked links and math. Wyatt to review [seven local trailers](docs/planning/windows-playtest.md#other-local-work) and audio rights. Follow the [wishlist plan](ROADMAP.md#free-steam-wishlist-campaign). Wyatt approves outreach. Record four weekly reports of visits and wishlist additions. Choose which channels to keep. |
| STEAM-01 | Wyatt | Ready | Start Steamworks onboarding privately. Arrange a second Windows PC. Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. At Steam launch, retire the public browser game and retain private browser builds for development and testing. |

### Branch evidence

These checkpoints are in `cart-clash`. Use the commit in `BUILD_INFO.json` for a new test.

| ID | Branch | Commit | Evidence | Next check |
|---|---|---|---|---|
| PLAYTEST-01 | cart-clash | 91756cfc | docs/planning/windows-playtest.md | [Chapter 1, controller, audio and two PCs](PLAYTEST.md#group-the-next-review-by-setup) |
| CAMP-01–05 | cart-clash | 51353e28 | docs/planning/shift-cups-work.md | Check permanent rewards and replay one result. |
| CAM-01 | cart-clash | 8c7d97be | docs/planning/camera-arena-review.md | Compare host and guest views. |
| MODE-01 | cart-clash | 026605c3 | docs/planning/friends-rules.md | Test host changes near an award. |
| MODE-02 | cart-clash | 3f2d6419 | docs/planning/windows-playtest.md | Check Solo steals, sound and camera. |
| ARENA-06 | cart-clash | bec2e5fc | docs/planning/gfx19-integration.md | Test timing on real peers before expansion. |
| GFX-REG | cart-clash | 11d0311c | docs/planning/windows-playtest.md | Check ocean and shimmer on High and Ultra. |
| GFX-ROOM | cart-clash | dfc90bc5 | docs/planning/camera-arena-review.md | Check 1080p on a named midrange PC. |

### Open issues

| ID | Owner | State | First evidence | Latest result | Source |
|---|---|---|---|---|---|
| REPLAY-01 | Codex | Low priority | Storerooms Classic hash recording (`78c5ca1e`) | Reproduced in Node and Chrome on `1d6c0ffb` (`@dimforge/rapier3d@0.21.0`, `parry3d-0.31.1`): step 5,259 Cart 3 Y differs by `-1` float32 ULP (`-1.1920928955078125e-7`, `qx` `-2.27e-13`) solely due to `world.broadPhase` BVH traversal order (`BA` vs `AB` for center-pile colliders `3.06e-322`/`3.1e-322`) during CCD sweep; component-swap isolated. Disabled-prop `setTranslation` at step 5,214 triggers BVH reorder, and skipping it + step 5,764 (or 5,660) passes all 8,989 steps; `confirm.ccr` likewise breaks at step 4,858 when skipping step 565. Live-vs-snapshot check stayed byte-identical for 8,205 steps in Chrome, and no unrecorded setter was found in runtime code; exact origin of the live-vs-replayed BVH phase flip on `hash.ccr` remains open. No tolerance or code change applied. | docs/guides/replays.md |
| GFX-ROOM | Codex | Intermittent | Storerooms High and Ultra | Earlier High rematch and Ultra gaps over 100 ms did not recur in isolated tests. High trace showed little CPU time. Cause open. Keep the smaller Ultra respawn delay separate. | docs/planning/gfx-room-hud.md |
| MODE-01 | Codex + Wyatt | Retest | 026605c3 | Local recovery tests passed. Check the guest zone during a real reconnect and host change. | docs/planning/friends-rules.md |
| CAM-01 | Wyatt | Review | 056660eb | [Spectator and impact fixes](docs/planning/camera-feel.md#sudden-death-and-guest-impacts) included with the jitter fix. Check comfort. | PLAYTEST.md |
| NIGHT-RAMP-01 | Codex + Wyatt | Review | 5f03ecf3 | Eight diagonal routes failed. The candidate passed the controlled retest. | docs/planning/arena-polish-review.md |

## Review notes

- Wyatt supplied the final independent review covering the remaining 27 items across podium and early cinematics, cart materials and reactions, arena integration, campaign and locker, and CC-02. It reports 70 original items reviewed, 60 clean, two with blockers and eight with recommendations. The report does not certify subsequent fixes. Keep CH1-REVIEW and REVIEW-HARDEN follow-up checks and human, two-PC and hardware checks open.
- Self-review of the two minor suggestions found a fresh victory overlay per sequence with the headline-free flash before reveal. The Night Shift ramp rejects zero width for positive lateral overrun. A near-tip velocity spike remains theoretical. Capture a failing replay before changing collision behavior.

- Wyatt retained the current crowd after the matched comparison at 5f03ecf3. The Ultra pit rim and lamp passed the frozen checks. Keep ACES and High/Ultra HDR on the five active arenas.
- The frozen Night Shift rerun at 4cb4e31e used held throttle. Keep this separate from later wall and guard tests.
- [PORT-03B](docs/planning/port-03b-two-pc-playtest.md) requires matching packages. Compare the browser and desktop bundle IDs before play. A port test on Test Arena does not cover Checkout.
- Codex owns technical follow-up. Keep independent review separate from self-review. Use [PLAYTEST.md](PLAYTEST.md) for Wyatt’s checks.
