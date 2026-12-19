# Cart Clash · Steam 1.0

[Scope and pass criteria](ROADMAP.md) · [Human sessions](PLAYTEST.md) · [Completed archive](docs/planning/tasks-archive.md)

## Next

Use this order for Steam 1.0. Start the first unblocked item for your role. Work on one item per session. Keep the task ID when a check fails. Record the build, evidence and remaining blocker in the board below. A review row records evidence and does not start a second assignment.

### Current work

| Order | ID | Owner | Action | Finish when |
|---|---|---|---|---|
| 1 | CAM-01 / GFX-REG | Codex + Wyatt | [Camera and arena decisions](docs/planning/camera-arena-review.md). Test the integrated camera and new carts on a8571eac. Keep the current crowd. Hold the combined graphics patch. | Check controller comfort and guest impacts on two PCs. Review motion and GPU timing before any separate arena change. |
| 2 | GFX-ROOM | Codex + Wyatt | [Repeat The Storerooms on a named midrange PC](PLAYTEST.md#g--camera-and-graphics-review) when available. Check High and Ultra at 1080p. | Record full rounds and rematches in Solo and Friends. Check grocery respawns. Trace any gap over 100 ms. |
| 3 | ARENA-ART-REVIEW | Codex + Wyatt | Use the earlier four-client evidence and finish the five active arena checks in [sessions B, D and E](PLAYTEST.md). Include all eight baskets and Night Shift ramps. | Record one verdict per route, basket and open visual check. Compare Low and High in a full room with falls and a rematch. |
| 4 | PORT-03B | Wyatt + Codex | Run the [two-PC Windows and browser session](docs/planning/port-03b-two-pc-playtest.md). Needs a second PC. | Verify join, controls, focus, reconnect, host change and rematch. Save both logs. Keep the real Steam build check separate. |
| 5 | MODE-01 | Codex + Wyatt | Before MODE-02, repeat [Friends Blue Light](docs/planning/friends-rules.md) with two PCs and controllers on all five arenas. | Resolve or document the missing guest zone. Verify scores across late join, lost packets, reconnect and host changes near awards. Keep Quickplay Classic. |

**In parallel · STEAM-01 · Wyatt.** Start private Steamworks onboarding. Arrange the second PC. Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. No purchase or publication is scheduled here.

**In parallel · MKT-01 · Wyatt + Codex.** Prepare 15 gameplay clips and a list of 25 creators now. Start the [free wishlist campaign](ROADMAP.md#free-steam-wishlist-campaign) when Coming Soon is public.

### Arena graphics queue

Follow the [full plan](ROADMAP.md#arena-graphics-sequence) for GFX-RELEASE. Codex owns one arena at a time. Mark only the current row Active when implementation starts. Pass the [arena checks](ROADMAP.md#arena-graphics-checks) before advancing. Record the build, matched views, timing, verdict and open checks here or in a linked brief. Keep failures on the same ID.

| ID | Arena and scope | Start | Required comparison |
|---|---|---|---|
| GFX-20 | Six arenas · local material and visibility changes | Review · local | Cart label print/wear + emissive booth labels; Storerooms paint/leak contrast; Sundial wear + instanced windsocks; Night blinds + navigation pulses; Red Rock wax/areole maps/tints; Checkout grain/lobed canopies/legible receipts. Build `index-BPJ1RpNP.js`. QA 316 files/3161 tests + replay 200/600, typecheck/build green. Seeded High/Low RTX 4090 captures with zero browser errors in `.diag-captures/level-flare/compare-*.png`. Self-review and diff-check clean. Jev not run (MCP rejected key). Wyatt visual, independent, midrange, multiplayer and rematch checks open; no push/deploy. |
| GFX-14 | [Cart Rave](ROADMAP.md#gfx-14-cart-rave) | Review · combined | Self-review 413edb93, .diag-captures/all14. High and Ultra 720p Solo Classic, 4 carts, ?quarksKo=3. Both reached podium, 80 sweeps each, 22/13 credited KOs. Close falls wash out High 28.73 s and Ultra 108.73 s. Follow-up SHATTER-GFX-2 reduced the close flash. Check comfort. Recorded gaps up to 182/320 ms. Wyatt reviews wave and branch choice. Independent, midrange, full room, rematch, speakers and ambient effects open. |
| GFX-15 | [Night Shift](ROADMAP.md#gfx-15-night-shift) | Review | Codex integrated 78361bf8 visual changes. Self-review in .diag-captures/flash15. Six paired driving views per tier, High and Ultra at 720p. Both crest drives passed on both tiers. Build and 3,147 tests passed. Wyatt reviews windows, steam, sign and wet roof. Independent review, four carts, rematch and midrange timing remain open. |
| GFX-16 | [The Storerooms](ROADMAP.md#gfx-16-the-storerooms) | Review | Codex integrated 9954443f in backroomsSupermarket, storeEffects and shared WebGPU materials. Separate flash and fan controls. Self-review in .diag-captures/store16. Six 720p driving pairs per tier on High and Ultra. Pit and exit visible. Mean brightness change below 0.2%. Build, 3,150 tests and replay checks passed. Wyatt reviews visuals. Independent review, midrange timing and rematch remain open. |
| GFX-17 | [Red Rock Rim](ROADMAP.md#gfx-17-red-rock-rim) | Review | Wyatt approved all seven. Codex self-review index-w5QuuCS2. slickrockArt, slickrockRelief and redRockSundialTsl. High/Ultra relief and baked sun, 70% haze. Low and reduced-motion Medium load checks. Four-cart Solo Classic 150 s High/Ultra, 28/27 KOs, 1/2 gaps above 100 ms. Build, 3150 tests and replay checks passed. Evidence in .diag-captures/gfx17-preview/.diag-captures/rock-game. Ultra wheel dust now uses instanced quads. Codex self-review against 59a06f1f in .diag-captures/rimcheck17. High and Ultra at 22.6 m/s near the crest, plus isolated turns. Build, 3,153 tests and replays passed. Independent review, midrange timing and rematch open. |
| GFX-18 | [Sundial Station](ROADMAP.md#gfx-18-sundial-station) | Review | Wyatt approved all five with revised coastal haze. Codex self-review index-DZEalBaB. zanzibarPlatform, sundialFinish and redRockSundialTsl. High WebGL and Ultra WebGPU 150 s Solo Classic, 4 carts, 26/33 KOs, 1/3 gaps over 100 ms. Nine views per tier, Low, Medium and reduced motion checked. Build, 3152 tests and replays passed. Evidence in .diag-captures/gfx18-preview/.diag-captures/station-game/index.html. WebGPU ocean now follows the live sun. Codex self-review in .diag-captures/stationcheck18 against e72b351d. Nine views per tier, four starts, south drive and motion toggle passed. Build, 3,154 tests and replays passed. Independent review, midrange timing and rematch open. |
| GFX-19 | [The Last Checkout](ROADMAP.md#gfx-19-the-last-checkout) | Review | Wyatt approved all five refinements. [Local integration and tests](docs/planning/gfx19-integration.md). Codex owns remaining timing and multiplayer checks. No public rotation. |

### Remaining release work

| Order | ID | Owner | Required result |
|---|---|---|---|
| 6 | MODE-02 | Codex | Review the [Cart Rave Solo prototype](docs/planning/shift-cups-work.md#integration-snapshot). Verify bots, host ownership, score agreement and rematch in Solo and Friends before expanding. |
| 7 | CAMP-01 | Wyatt + Codex | Begin the [Solo campaign queue](#solo-campaign-queue) with standings and saves. Prove one three-mode chapter before expanding. |
| 8 | ARENA-06 | Wyatt + Codex | **Reopened for local development and tests only.** Verify belts and stationary tiles on both clients. Test all three modes on all six arenas. Test Arena only covers the port. |
| 9 | GFX-RELEASE | Codex | After the stall checks, compare shadows, surfaces, reflections, effects and grading from the driving camera. Verify 1080p at 60 fps on a named midrange PC, WebGL fallback and saved presets. |
| 10 | STEAM-PLAY | Codex + Wyatt | Complete the under-one-minute tutorial, controller menus, audio tests, invites, overlay, saves and old-client prompt. Finish a six-arena rotation on two PCs running the Steam build with host changes. |
| 11 | STEAM-STORE | Wyatt + Codex | Prepare teaser, screenshots, capsule, copy, licenses and hardware targets. Wyatt approves claims and submission. Marketing prep can run alongside development. |
| 12 | STEAM-TEST | Wyatt + Codex | Run private groups and Steam Playtest. Check real relay play, minimum hardware, crashes, disconnects and rematches. New players must complete a match without coaching. |
| 13 | RELEASE | Wyatt + Codex | Freeze features, check upgrades and saves, rehearse rollback and prepare support. Wait for explicit release approval. Check live joins, 24-hour failures and first-week rematches. |

### Solo campaign queue

**CAMP-00 · Design recorded.** [26 decisions](docs/planning/shift-cups.md) · [Cast](docs/planning/shift-cups-cast.md) · [Story and sound](docs/planning/shift-cups-production.md) · [Work order](docs/planning/shift-cups-work.md) · [Future tests](PLAYTEST.md#h--shift-cups). [Documentation checks](docs/planning/tasks-archive.md#solo-campaign-planning) passed. No game changes. Keep the release order above. These are planned assignments. Move only the current assignment to Active.

| ID | Owner | Deliverable |
|---|---|---|
| [CAMP-01](docs/planning/shift-cups-work.md#camp-01) | Codex | Standings, qualification, match retries, difficulty and saved progress. |
| [CAMP-02](docs/planning/shift-cups-work.md#camp-02) | Codex | First cast, expressions, tactics and memories. |
| [CAMP-03](docs/planning/shift-cups-work.md#camp-03) | Codex | Evolving break room, four destinations and optional free drive. |
| [CAMP-04](docs/planning/shift-cups-work.md#camp-04) | Codex | Produce Problems, five matches and Gary’s phases. |
| [CAMP-05](docs/planning/shift-cups-work.md#camp-05) | Codex + Wyatt | Skippable scenes, travel, temporary voices, recordings and music briefs. |
| [CUSTOM-01](docs/planning/shift-cups-work.md#custom-01) | Codex + Wyatt | Customize, Employee Directory, unlocks and lobby interactions. Review Chapter 1 before expansion. |
| [CAMP-06](docs/planning/shift-cups-work.md#camp-06) | Codex | Chapters 2–6 with local rivals, boss encounters and clues. |
| [CAMP-07](docs/planning/shift-cups-work.md#camp-07) | Codex | Two ending paths, secret encounter and credits. |
| [CAMP-08](docs/planning/shift-cups-work.md#camp-08) | Codex | Mastery, final grants and Endless Shift. |
| [CAMP-09](docs/planning/shift-cups-work.md#camp-09) | Codex + Wyatt | Integrated playtests, saves, balance, performance and final asset checks. |

### Work outside the release order

- **Browser stabilization remains on hold.** [Engineering](docs/planning/BACKLOG.md#engineering) covers guest lag, silent rams, startup, reduced motion and measured performance work. Collect NET-LAG-PT-2 and SNAP-FINITE-PT-1 separately during the two-PC session. Recheck the Storerooms dust before a public post. Confirm SHARD-PT-2 through launch analytics.
- **Review before rebuilding.** [Art](docs/planning/BACKLOG.md#art) and [playtests](docs/planning/BACKLOG.md#playtest-owed) overlap sessions B–E. Keep each verdict separate. Check the [Night Shift center route](docs/planning/BACKLOG.md#design--gameplay) separately from the frozen ramp tests. Keep [maintenance](docs/planning/BACKLOG.md#tech-debt) parked until its trigger.
- **Optional.** Test Espresso first if Specials resume. Settle pickup authority first. Keep Ultra optional. After launch, consider Aisle Sprint, couch play, Steam Deck, more baskets and arena seven.
- **Accepted.** Wyatt prefers GAME-14. Keep the combat changes. A repeat three-arena evaluation is a suggestion. Controller comfort and assist readability remain human checks in [PLAYTEST.md](PLAYTEST.md).

## 1 · Active & Review Board

Use Ready, Active, Review, Blocked or Passed. Record a blocker or evidence in each handoff.
Keep one active task per session. See the [work guide](docs/guides/work-cycle.md) and
[earlier evidence](docs/planning/review-evidence.md). Archive closed and superseded rows at each checkpoint.

| ID | Owner | State | Work and handoff |
|---|---|---|---|
| CINE-10 | Codex | Review | [Replay faces, victory hop and finish music](docs/planning/camera-feel.md#cine-10--replay-faces-victory-hop-and-finish-music) on a8571eac. Build and QA passed (3,359). Local checks passed in Friends (70), sudden death (16), Quickplay (18) and host migration (7). Codex self-review. [Two PCs and controllers](PLAYTEST.md#cine-10--replay-winner-and-music-on-two-pcs) and independent review remain open. |
| CINE-09 | Codex | Review | [New carts and cinematics](docs/planning/camera-feel.md#cine-09--new-carts-and-cinematics) on c7ca266d. Build, 3,354 tests, 55 Friends, 13 spectator and 18 Quickplay checks passed. Codex self-review. Full Solo recording in `.diag-captures/showround/full-round/`. Two-PC listening, controller and independent checks remain open. |
| CINE-08 | Codex | Review | [Cinematic sound](docs/planning/camera-feel.md#cine-08--cinematic-sound) adds Canyon Fall, Final Ten and Replay & Receipt. Audio only. Build index-DQKeGtvZ.js, 3,279 tests, replays and 37 local Friends checks passed. Codex self-review and full Solo video in `.diag-captures/showround/round8b/`. Two-PC listening and independent review remain open. |
| CINE-07 | Codex | Review | [Power Surge](docs/planning/camera-feel.md#cine-07--power-surge) plays on nearby heavy and Nitro rams. Audio only. Codex self-review, build index-C90mYbxh.js, 3,276 tests, Solo and 14 local Friends checks passed. Listen to `.diag-captures/impact/Power-Surge.wav`. Two-PC listening and independent review remain open. |
| CINE-06 | Codex | Review | [Falls and results](docs/planning/camera-feel.md#cine-06--falls-and-results) follow the cart to breakup and keep the live podium beside the receipt. Render only. Build index-DaRSHYav.js, 3,272 tests, replays and Codex self-review passed. Two live rematches and six layouts checked. Full Solo video in `.diag-captures/showround/round7/`. Wyatt reviews motion. Two-PC, controller and independent checks remain open. |
| CINE-05 | Codex | Review | [Play of the match](docs/planning/camera-feel.md#cine-05--play-of-the-match) rotates three edits and records wheel motion. Self-review, build, 3,261 tests and replay checks passed. Two local Friends clients passed 38 checks over three matches. The Cart Rave repeat passed 17 checks with no shader links during playback. Two-PC, controller, speaker and independent checks remain open. |
| CINE-04 | Codex | Review | [Top of the World](docs/planning/camera-feel.md#cine-04--top-of-the-world) uses the host result, four intact carts and the existing three-second window. Self-review, build index-CWvNoZMq.js, 3,250 tests and replays passed. Checked six Solo arenas, WebGPU Ultra, reduced motion and two local Friends clients. See `.diag-captures/podium/top-of-the-world.mp4`. Two-PC, controller, speaker and independent checks remain open. |
| CINE-03 | Codex | Review | [Impacts and KOs](docs/planning/camera-feel.md#cine-03--impacts-and-kos). Hot Metal, Neon Fracture and Paper Trail use existing events. No camera, simulation or protocol changes. Self-review, build index-D_S-C6Nk.js, 3,242 tests, replay, High, Ultra and reduced motion passed. Local Friends passed 74 four-player checks and 15 sudden-death session checks. See `.diag-captures/impact/`. Two-PC play, a listening check and independent review remain open. |
| CINE-02A | Codex | Review | [Single landing](docs/planning/camera-feel.md#cine-02a--repeated-cart-landing). Kept the displayed pose through the second placement. No simulation, network or camera path changes. Self-review, 24 Solo cart views, 20 local Friends checks, build index-BVETkHfd.js, 3,228 tests and replay checks passed. Wyatt reviews `.diag-captures/intro/review/landing.mp4`. Two-PC and independent review remain open. |
| CINE-02 | Codex | Review | [Six arena openings](docs/planning/camera-feel.md#cine-02--arena-openings) with Road Rage titles. Self-review, build index-bZdrcbAM.js, all 3,224 tests and replay checks passed. All 24 spawn cases passed at three frame rates. All 80 local four-player Friends checks passed across five arenas. The Last Checkout stays in the Solo preview. See `.diag-captures/intro/review/openings.mp4`. Wyatt checks live play. Two-PC and independent review remain open. |
| CINE-01 | Codex | Review | Applied Wyatt’s B to Cart Rave, Red Rock Rim and The Last Checkout. Kept A for Night Shift, Sundial Station and The Storerooms. Local rendering and grade tests only. Self-review, build index-C_yMizFK.js, 3,206 tests and replay checks passed. All six Solo driving views passed at 1080p on WebGL High and WebGPU Ultra. See `.diag-captures/cinema/selected-high.jpg`, `selected-ultra.jpg` and `game-high/records.json` in the camera worktree. Wyatt reviews live play. Independent review, performance and multiplayer checks remain open. |
| CART-RIM | Codex | Review | [Red Rock Rim Diamond Ultra results](docs/planning/ko-match-performance.md#cart-rim--red-rock-rim-cart-materials). Codex self-review on 0a7660e7. Added the map to existing cart warmup and compatible reuse. Isolated full round retained 25/25 materials. Zero new cart pipelines or freezes. Peak 109.5 to 28.5 ms. Build index-B_E1fzmz, 130 focused tests and replay checks passed. QA 3,238/3,239. Existing GFX-ROOM tracking warning. Wyatt reviews driving feel. Independent and midrange checks remain open. |
| CART-LUSTRE | Codex | Review | Codex self-review on c0b494e6. Restored Orbit. Added animated Diamond, [mapped supports and inset floor](docs/guides/cart-pattern-reuv.md), glossy plastic and reflective casters. Local proof in .diag-captures/cart-look/replica/lustre. Checked 81 pairs, eight cargo sets, 12 angles per pattern on High and Ultra, reduced motion and six respawns in short drives. Build index-gYHOHMzD, 101 focused tests and both replays passed. QA 3,235/3,236. Existing GFX-ROOM tracking warning. Wyatt reviews the finish. Independent review open. |
| CART-QUIET | Codex | Review | [Quiet Ultra results and artwork](docs/planning/ko-match-performance.md#cart-quiet--isolated-ultra-matches). Codex self-review on b4498e7b. Six full rounds. No other Chrome CPU time. Red Rock Rim 16 to 1. Cart Rave 3 to 2. No other freezes. Investigate frame reuse on the Rim and hidden breakfast groceries in Cart Rave. Aligned Waves and Orbit. Checked 81 pairs, High, Ultra and driving views. Build index-SHt-Xp2k and replays passed. QA 3,234/3,235. Existing GFX-ROOM warning. Wyatt reviews art. Independent, Friends and midrange checks remain open. |
| CART-PRISM | Codex | Review | [Ultra results and pattern checks](docs/planning/ko-match-performance.md#cart-prism--other-arenas). Codex self-review on 53340356. Circuit keeps saved Maze choices. Updated all six earned patterns. Animated Cubes on High and Ultra. Checked 81 pairs, eight sets and reduced motion. Ten full matches. CPU at 97–100% during 51/56 freezes. Checkout preview kept 34/34 materials. Build index-CNWuCF19 and replays passed. QA 3,234/3,235. Existing GFX-ROOM tracking failure. Wyatt reviews art. Independent, quiet PC, Friends and midrange checks remain open. |
| CART-FINISH | Codex | Review | [Sundial Ultra traces and fixes](docs/planning/ko-match-performance.md#cart-finish--sundial-station-ultra). Codex self-review on dafa2755. Updated six earned designs. Cubes has rainbow edges. Preserved all unlocks. Verified High and Ultra, 81 pairs and eight cargo sets. Eight full Ultra rounds. Reused 99/99 frames. Final Cubes peak 38.9 ms. Build index-Bx6rXsHu and replays passed. QA 3,233/3,234. Existing duplicate GFX-ROOM branch IDs failed Steam tracking. Local gallery in .diag-captures/cart-look/replica/runway. Wyatt reviews art. Independent, Friends and midrange checks remain open. |
| CART-FOIL | Codex | Review | Matched Ultra foil to High. Updated Classic, Stripes, Checker, Orbit, Diamond Weave and Cubes. Renamed Bolt to Storm. Preserved saved IDs and unlocks. Self-review on 70cdf8d2 with cart edits. Build index-DapgUc3h, 81 finish combinations, eight cargo sets and three replay checks passed. Five 1080p Ultra Solo rounds on RTX 4090. Median paired change under 0.01 ms. Live pauses remain open. See .diag-captures/cart-look/replica/foil/performance.html. QA passed 3,222 of 3,223 tests. Duplicate GFX-ROOM branch IDs on the base failed Steam tracking. Wyatt reviews art. Independent, Friends and midrange checks remain open. |
| CART-REACTIONS | Codex | Review | Installed the approved cart and visor with a closed smile and five reactions. Removed the charge and boost tabs. Updated both model pairs, cartFace, cartRaveGltf, frameVisuals and tests. Codex self-review on 71a459b9 with local changes. Build index-C-0z7ICs, 3,222 tests and both replays passed. Checked 81 finish combinations, eight cargo sets and 39 openings. High and Ultra Solo drives included reactions and respawn. Evidence in .diag-captures/cart-look/replica/installed. Wyatt reviews the art. Independent, network and midrange checks remain open. |
| CC-02 | Codex | Review | [Steam dashboard](docs/guides/observability.md#3-steam-dashboard), tracking docs, tools and tests. Codex self-review at 139d58cf plus final checks. QA passed 3,189 tests across 318 files and replay checks. Verified 152 measurements in 98 sets, six browser widths, missing reports and automatic reload. Local proof in .diag-captures/cc02-qa.log and cc02-overview.png. Independent review open. No game or release changes. |
| GFX-W1–3 | Codex | Review | Local merge 8c194cd7. Lights, impacts, Blue Light feedback, debris and Checkout warnings. Preserved cart warmup. Build DLRhYYEg and 3,181 tests passed with pending edits restored. Check visual approval, multiplayer and performance separately. |
| GFX-ROOM | Codex | Review | [Storerooms trace and Ultra respawn fix](docs/planning/gfx-room-hud.md#full-round-trace-and-isolated-comparisons). Codex self-review at 71a459b9. High and isolated Ultra passed full rounds and rematches on the RTX 4090. Two Ultra rematches during other captures failed. Zero grocery pipeline requests on 43 isolated local returns. Build, 3,217 tests and replay checks passed. Codex + Wyatt own midrange and Friends checks. Independent review open. |
| ARENA-ART-REVIEW | Codex + Wyatt | Review | [Routes](docs/planning/arena-polish-review.md) and GFX-14 through GFX-20 above. Check falls, rematches, eight baskets, phone, motion and four-cart rooms. Independent review open. |
| GAME-01–12 | Wyatt | Review | [Human checks](PLAYTEST.md) cover controls, turn speed, launch recovery and Steady Camera. GAME-14 accepted. Check assists and impact comfort. |
| MODE-01 | Codex + Wyatt | Review | [Solo and Friends](docs/planning/friends-rules.md) work locally. Test award timing, packet loss and promotion on two PCs. Quickplay stays Classic. |
| GFX-20 | Codex | Review | Wyatt-requested six-arena visual pass complete locally. Own `src/levels/{arena,backroomsSupermarket,nightShiftEffects,zanzibarPlatform,slickrockCacti,slickrockDivide,lastCheckout,lastCheckoutArt}.js`, `src/webgpu/storeroomsNightShiftTsl.js`, `tests/levels/nightShiftEffects.test.js` and this row. Preserved existing HUD/orchestration edits, physics, cart palette/material traversal, shared render paths and public rotation. Proof: full QA 316/316 files and 3161/3161 tests, replay 200+600 steps, final build `index-BPJ1RpNP.js`, matched High/Low captures in `.diag-captures/level-flare`. Jev unavailable (rejected key); independent and human checks remain open. |
| NET-ACK-01 | Codex | Review | [Codex self-review](docs/planning/net-ack-01.md). Software rendering delayed the harness. GPU Chrome averaged 141–149 ms across both builds with 50 ms each way. QA and local Friends passed. No game edits. Independent two-PC review remains open. |
| SIM-01 | Codex | Review | [Codex self-review and evidence](docs/planning/sim-01-handoff.md). Local e7f9b9ac. 9,000-step Node match, 3,138 tests, build and both live checks passed. All 11 replay outcomes unchanged. Storerooms step 5,259 remains open. Wyatt and independent reviewer next for two-PC feel and sound. |
| STAB-19 | Codex | Review | #19, 21–23. Server rolling limit, round-end warning, cart warmup cancellation and ram step guard. Codex self-review. Four regressions reproduced. QA 3131 and build index-hyfkgWHo passed. Chrome rematch timed out and Worker stopped responding. Isolated Chromium match and rejoin passed 26/26 (.diag-captures/stab19-iso.log). #20 has one boot. #24 stays with GFX-13 pending measurements. |
| MODE-02 | Codex | Planned | Use MODE-01 for Checkout Rush in both formats. Test pickups, ram spills, theft, banking and bot decisions. |
| CAMP-01 | Codex | Planned | [Rules and saves](docs/planning/shift-cups-work.md#camp-01) after CAMP-00. Test 10/7/4/1 standings, top-two qualification, retry and restore. Full chapter needs MODE-02 coverage. |
| MODE-03 | Codex | Deferred | Consider Aisle Sprint and dedicated tracks after launch. |
| MKT-01 | Wyatt + Codex | Ready | Follow the [wishlist plan](ROADMAP.md#free-steam-wishlist-campaign). Wyatt approves outreach. Record four weekly reports of visits and wishlist additions. Choose which channels to keep. |
| STEAM-01 | Wyatt | Ready | Start Steamworks onboarding privately. Arrange a second Windows PC. Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. At Steam launch, retire the public browser game and retain private browser builds for development and testing. |

### Branch evidence

The commits identify the tested changes. Verify ancestry before use. A branch result does not establish acceptance on the current build.

| ID | Branch | Commit | Evidence | Next check |
|---|---|---|---|---|
| CINE-10 | codex/cinematic-delivery | a8571eac | [Cinematic finish](docs/planning/camera-feel.md#cine-10--replay-faces-victory-hop-and-finish-music) | [Two PCs and controllers](PLAYTEST.md#cine-10--replay-winner-and-music-on-two-pcs) |
| CINE-09 | codex/cinematic-integration | c7ca266d | [Carts and cinematics](docs/planning/camera-feel.md#cine-09--new-carts-and-cinematics) | [Two PCs and controllers](PLAYTEST.md#cine-09--integrated-carts-and-cinematics) |
| CAM-01 | codex/cam01-spectator | 056660eb | [Follow-up to d0f7d75f](docs/planning/camera-arena-review.md#cam-01) | Fixed spectator targets and guest impact type. 13 live checks and 3,219 tests passed. Review comfort and later cinematic changes before integration. |
| GFX-REG | codex/arena-regressions | 22e61858 | [Six driving comparisons](docs/planning/camera-arena-review.md#gfx-reg) | Hold the combined patch. Keep the current crowd and blind detail. Sundial Medium stalls did not repeat. |
| GFX-ROOM | codex/gfx-room-friends | 0287dd24 | [Friends checks](docs/planning/camera-arena-review.md#gfx-room) | Test tools only. Timing remains open. |
| NIGHT-RAMP-01 | codex/arena-art-review | 153046de | docs/planning/night-ramp-fix.md | 80/80 routes and 12/12 guards on this candidate. Check physical controls. |
| ARENA-ART-REVIEW | codex/arena-art-review | c5d38f0a | docs/planning/arena-review-5f03ecf3.md | Five arenas and eight baskets on one PC. Check real devices. |
| GFX-ROOM / mid61 | codex/mid61 | 0d880bae | docs/planning/gfx-room-hud.md | Neither 61 s gap repeated. See the later full-round checks above. |
| STEAM-PLAY | codex/arena-coverage | 9f7095cf | TASKS.md | Review desktop changes and Blue Light award tests. Check physical devices. |
| STEAM-STORE | codex/store-licenses | cf64a820 | docs/planning/store-media.md | Credits, notices and five screenshots. Verify rights before submission. |

### Open issues

| ID | Owner | State | First evidence | Latest result | Source |
|---|---|---|---|---|---|
| REPLAY-01 | Codex | Reproduced | Storerooms Classic hash recording | Cart 3 Y differs at step 5,259. A separate matching recording cannot close it. | docs/guides/replays.md |
| GFX-ROOM | Codex | Intermittent | Storerooms High and Ultra | Earlier High rematch and Ultra gaps over 100 ms did not recur in isolated tests. High trace showed little CPU time. Cause open. Keep the smaller Ultra respawn delay separate. | docs/planning/gfx-room-hud.md |
| MODE-01 | Codex + Wyatt | Retest | Friends live5.log | Guest zone missing once. Test host change during scoring on two PCs. | docs/planning/friends-rules.md |
| CAM-01 | Wyatt | Review | 056660eb | [Spectator and impact fixes](docs/planning/camera-feel.md#sudden-death-and-guest-impacts) included with the jitter fix. Check comfort. | PLAYTEST.md |
| NIGHT-RAMP-01 | Codex + Wyatt | Review | 5f03ecf3 | Eight diagonal routes failed. The candidate passed the controlled retest. | docs/planning/arena-polish-review.md |

## Review notes

- Wyatt retained the current crowd after the matched comparison at 5f03ecf3. The Ultra pit rim and lamp passed the frozen checks. Keep ACES and High/Ultra HDR on the five active arenas.
- The frozen Night Shift rerun at 4cb4e31e used held throttle. Keep this separate from later wall and guard tests.
- [PORT-03B](docs/planning/port-03b-two-pc-playtest.md) requires matching packages. Compare the browser and desktop bundle IDs before play. A port test on Test Arena does not cover Checkout.
- Codex owns technical follow-up. Keep independent review separate from self-review. Use [PLAYTEST.md](PLAYTEST.md) for Wyatt’s checks.
