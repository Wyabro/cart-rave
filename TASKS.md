# Cart Clash · Steam 1.0

[Scope and pass criteria](ROADMAP.md) · [Human sessions](PLAYTEST.md) · [Completed archive](docs/planning/tasks-archive.md)

## Next

**CINE-EQUIPMENT** Outcome | Rebuild the opening CRT and employee printer through blockout, form, detail and paint. Play the tape on glass. Owned files | Opening stage, equipment, finish, prints, camera, related tests and export tools. Invariants | Approved timing, voice mix, name and receipt copy, stable and still alternatives. Proof | Four matched passes, decoder and seek checks, opening exports.

**CINE-FINISH** Outcome | Direct, mix and review each of the 23 campaign cuts and carry the final image into playable rounds. Owned files | Campaign stages and shots, cupScene and sound, cupDirection, gameBoot, menuPlayEntry, cinematic scripts, associated tests and planning notes. Invariants | Preserve saves, game clocks, approved lines, player settings, skip and replay destinations. Proof | [Individual pass evidence and cut list](docs/planning/cine-finish.md). 69 exports, 115 player scenarios and 14 browser handoffs. Repeated-frame flags and final listening review remain open.

**CINE-CHAIN** Outcome | Unify Cold Chain with the eight passes and revise both campaign chapters. Owned files | cinematic workflow, campaign stages, acting, shots, lens, cinematic audio, tests and review tools. Invariants | Preserve dialogue, saves, gameplay and accessibility. Proof | Scene captures, seek checks, build and QA.

**PW-NIGHT · Local tooling.** Outcome | [Autonomous overnight QA and morning report](docs/guides/playtest.md#overnight-run). Owned files | tools/overnight/**, tools/playtest.mjs, package.json, docs/guides/playtest.md, TASKS.md. Invariants | Isolated test build, local rooms and disposable saves, explicit visual references, unchanged game rules. Proof | 18 short cases passed in `.diag-captures/overnight/1798492540038-smoke/Review.html`. Three speed flags need review. Early cinematic skip produced an AbortError on the prior run. Keep early skip separate from normal progression. Eight-hour soak remains open.

**PW-REGRESSION · Local tooling.** Outcome | [Playwright checks](docs/guides/playtest.md) for campaign saves, visuals, bot endurance and performance. Owned files | tools/playtest.mjs, package.json, docs/guides/playtest.md, TASKS.md. Invariants | Isolated browser data and explicit baseline updates. Proof | Five accelerated Chapter 1 saves, two arena comparisons, two quick matches and one full Cart Rave match on `88cc56a2`. Performance references are machine-local. Eight-hour soak remains open.

**PT3-BALANCE · Review.** Outcome | Tune Part-Time Produce Problems Match 3 and Unauthorized Break Matches 3 and 5. Owned files | Cup rival tagging, round lifecycle, bot goals, Checkout Rush timing, focused tests and balance notes. Invariants | Preserve scoring, player handling, saved difficulty, other matches, Solo outside Cups, Friends and boss fights. Proof | [18 Sundial trials and retest](docs/planning/playtest-03.md#part-time-balance-follow-up), checkout and ring timing checks, 5,195 tests and four unchanged replay fixtures passed. Wyatt reviews difficulty.

**PT3-PODIUM · Approved by Wyatt.** Outcome | Upward wash lighting and tilt-shift on by default. Owned files | Podium effects and tests, scene.js and webgpuBackend.js. Invariants | Preserve approved visuals and legacy toggles. Proof | High WebGL2 and Ultra WebGPU on Night Shift and Storerooms, reduced motion, narrow layout and return checks in `.diag-captures/pt3-podium-review/final/Review.html`.

**PT3-ZONES · Review.** Outcome | Continuously moving checkout and a Night Shift fan stop. Owned files | Checkout layout, state, markers and diagnostics, Blue Light schedule, chapter patrol, mode tests and notes. Invariants | Fixed-step scoring, unchanged rewards, fan physics and shared rooms. Proof | [Windows checks](docs/planning/playtest-03.md#moving-objectives) on `4041975e`. 5,180 tests, four unchanged fixtures and both 4,200-step AI replays passed. Wyatt reviews checkout speed and fan pressure.

**PT3-FIX · Review.** Outcome | Match 5 menu transition, wired rumble, Part-Time ring challenges and Home training. Owned files | Session and schedule, Electron HID and haptics, bot goals, menu layout and tests. Invariants | Preserve saves, unrelated permissions, scoring and driving. Proof | [Windows follow-up](docs/planning/playtest-03.md#windows-follow-up) on local build `873a4444`. High return gap fell from 3,767 to 175 ms. Ultra measured 190 ms. QA passed. Check perceived hitch, physical rumble and ring pressure with Wyatt.

**PLAYTEST-03 · Guided pass closed December 28 · Wyatt + Codex.** Outcome | [Results and recommended priorities](docs/planning/playtest-03.md#closeout). Owned files | TASKS.md, PLAYTEST.md, docs/README.md and docs/planning/playtest-03.md. Invariants | Original save separate. Proof | All eight chunks on `ddaa1f96 / DeXcDrf8`. Wyatt beat Earl on the copy. Investigate the podium-to-menu freeze and wired rumble failure. Revisit boss fights and cinematic tone.

**STEAM-WAKE · Review · Codex + Wyatt.** Outcome | Automatic Steam rejoin after link loss and host handoff on sleep. Owned files | Desktop agent owns power events. Test agent owns the Steam lab. Coordinator owns recovery, gameplay integration, tests, capacity and [Steam guide](docs/guides/steam-networking.md). Invariants | One host, fresh membership, same lobby, no browser fallback or physics changes. Proof | 5,120 tests, four replay fixtures and all eight browser scenarios passed. Four Electron windows exercised host suspend, guest return, separate link loss, inputs, podium and rematch. All 5,000 simulated hosts returned as guests in a 20,000-member offline test. Native membership, relay and physical Deck sleep remain open. No release.

**STEAM-NET · Review · Codex + Wyatt.** Outcome | Run the game with a Steam lobby provider and player hosts before SDK setup. Owned files | Netcode agent owns steamPeers and tests. Desktop agent owns the Steam networking service and tests. Test agent owns the Electron driver. Coordinator owns integration, packet format, room protocol, bridge, local lobby provider, docs and QA. Invariants | Host authority, four seats, timing, browser WebRTC fallback and desktop sandbox. Proof | 5,096 tests and four replays passed. Four Electron windows completed Quickplay, host replacement, rejoin, a full round and rematch. All seven browser network scenarios passed. Offline routing passed for 20,000 members and 5,000 host replacements. See the [Steam guide](docs/guides/steam-networking.md) for native SDK, accounts, relay and Steam Deck checks. No release.

**FEEL-02 · Review · Codex + Wyatt.** Outcome | Removed drift and Power Ram. Kept hop steering, regular boost and the 1.5×, 2× and 3× ram combo. Owned files | Driving physics, input, seat and replay handling, wheel effects, HUD, training, diagnostics and tests. Invariants | Keep host authority, normal driving and landing behavior. Proof | Build, typecheck, 5,067 tests after the Steam merge, four unchanged replay fixtures, the 1,200-step Chrome replay and all eight local Solo and multiplayer checks passed. Four Night Shift holds took 1.50–1.52 s. The same steering input turned the cart 56.2° on the ground and 98.4° during a hop. See local `.diag-captures/feel-01/.diag-captures/simple-turn/air-turn.mp4`.

**FEEL-01 · Review · Codex + Wyatt.** Outcome | Responsive coasting and braking, speed and impact feedback, breakable cart joints and the original Classic combo experiment. FEEL-02 removes the Power Ram opener. Owned files | Input, boost and rams, camera, blur, cart motion, particles, audio, HUD, touch controls, integration and tests. Invariants | Keep host authority, replay physics, objective scoring, the 3× cap and motion settings. Proof | Build, typecheck, 5,020 tests, four replay fixtures and the 1,200-step Storerooms replay in Chrome passed. See local `.diag-captures/feel-01/.diag-captures/Review.html` for the previous build’s combo, reduced motion, touch layout and six arenas on High and Ultra against `49bdf3e1`. Two short Ultra runs slowed in The Storerooms. Both longer runs had a 17.9 ms 95th percentile. Wyatt reviews braking, camera comfort and sound. Two-PC play remains open.

**CINE-13 · Review · Codex + Wyatt.** Outcome | Recut all eleven Unauthorized Break scenes from 4:09 to 2:50, plus the travel card and rematch. Owned files | Night stage, acting, direction, sound, cue tests, recut scripts and media notes. Invariants | Preserve Chapter 1, dialogue, outcomes, motion settings, unlocks and saves. Proof | Build, typecheck, 4,983 tests and four replay fixtures passed. Checked 37 lines, 13 effects tracks, 225 frame samples and 23 shelf replays with unchanged saves. Local `.diag-captures/cine13/Review.html` switches between the revised and previous cuts at the same scene. Review the new Earl, Greg and Kevin performances, especially Earl in Lockdown and the rematch. Gary and Karen retain eight temporary lines. See the [production log](docs/planning/unauthorized-break-screenplay.md#audio-status).

**CINE-12 · Review · Codex + Wyatt.** Outcome | Restage the 11 remaining Produce Problems cuts and all 11 Unauthorized Break cuts against Another Day at Work. Owned files | Cinematic stages, props, camera tracks, acting, framing, subtitles and UI tests. Invariants | Keep the opener, dialogue, timing, outcomes, saves, customization and motion settings intact. Proof | Build, typecheck, 4,973 tests and four replay fixtures passed. Checked 23 shelf entries with unchanged saves and 984 layouts at 12 sizes. Local `.diag-captures/cine12/Review.html` includes 286 frame pairs against `499bbab2`, both chapters and ten alternates in full, silent and reduced-motion versions. Wyatt's picture and sound review remains open.

**HUD-CARGO · Review · Codex + Wyatt.** Outcome | Enlarge live scoreboard names and show three cargo bars below each one. Owned files | Frame visuals, HUD and styles, HUD tests and this board. Invariants | Follow each cart’s seat and existing cargo thresholds. Preserve scores, countdown, host, crown and touch controls. Proof | 88 focused tests passed including rank swaps and restocks. Checked 1600×900, 844×390 and 390×844 in play. A live spill emptied the bars at 19 points. Long names can still truncate on narrow cards.

**UI-CLARITY · Review · Codex + Wyatt.** Outcome | Barlow Semi Condensed menus, icon tag, white player card and cyan clock. Hide personality badges, shopper badges and seat shapes during play. Owned files | Menu and HUD styles, fonts and notices, HUD, nametags, feed, checks and this board. Invariants | Retain lobby and countdown identities, leader, host, cargo, combos, scoring and warnings. Proof | `8bf89831` passed 4,878 tests and packaged input checks. The follow-up passed 63 focused tests including countdown to play and back with identical scores, bot tags, host and combo indicators.

**PT2-TECH · Review · Codex.** Outcome | Faster QA tools, reliable desktop focus and less Night Shift rendering work. Owned files | Archive and architecture checks, desktop bridge and audio, rooftop rendering, capture scripts and tests. Invariants | Keep prior packages, saves, input timing, graphics settings and test limits. Proof | [Windows build 49692b7c and comparisons](docs/planning/pt2-wave.md#pt2-tech-integration) passed 5,039 tests in 462 files, four replay checks and two packaged focus runs. Six matched Night Shift views saved 14–16 draws and about 77,000 triangles per frame. Long frame gaps remain open under PT2-TECH.

**PT2-WAVE · Review · Codex.** Outcome | Private Windows candidate with campaign pacing, training, room, stage, models and cinematics. | Owned files | Coordinator integrated the gameplay branches, release evidence and desktop checks. | Invariants | Preserve Earl Phase 2, single save, selected tier, handling and earlier builds. | Proof | [Build, comparisons and remaining work](docs/planning/pt2-wave.md). Keep the proposed pace and art open for Wyatt.

**PT2-MERGE · Review · Codex + Wyatt.** Outcome | One Windows playtest build for the campaign menu, staff fridge, rival cargo, baguette and Part-Time checkout changes. Owned files | Integration, Checkout Rush spill dispatch, menu checks, docs and generated indexes. Invariants | Preserve the approved single save, player profile, prior packages, scoring authority and Earl checkpoint. Proof | Windows `3188a116 / 9UYlrN9m` passed the [package checks](docs/planning/playtest-02.md#combined-windows-playtest). Use the [short Part-Time route](PLAYTEST.md#combined-windows-build) for human review.

**DESK-QUIT · Review · Codex.** Outcome | Let Electron exit after the final save when no reports are pending. Owned files | `electron/main.cjs`, `scripts/check-desktop-cup.mjs` and this board. Invariants | Keep save acknowledgement, report timeout and privacy settings. Proof | With analytics off, `354bdd1f / Daj2j6sT` closed its last window but ignored the immediate quit retry. Deferring it one event loop turn let both Quit and window close finish after saving. The packaged campaign check now waits for the process to exit. Use the newer manifest for playtesting.

**PLAYTEST-02 · Guided pass closed December 27.** [Wyatt’s results and open findings](docs/planning/playtest-02.md) cover the Windows build `bc860199 / CjGxyrJN`. All ten regular matches played on Part-Time. Gary defeated. **Leave Earl parked at Phase 2.** No further full campaign run requested.

**PT2-FIX · First fixes · Codex.** Outcome | Diagnose the Match 5 picture freeze and address crowded objectives. Owned files | Coordinator owns docs, board, shared runtime integration, Match 5 effects and regression tests. PT2-RUSH owns src/modes/checkoutRush.js and its tests. PT2-RING owns src/bots/brain.js, src/bots/goals.js and Blue Light bot tests. Invariants | Isolate each writer. Keep the frozen package, profile, scoring, approved handling, authority, replay evidence and release phase intact. Proof | Reproduce before tuning, run focused tests and replays, then integrated build, QA and dashboard. Compare the affected routes on a fresh local candidate. Wyatt reviews feel.

Complete the Chapter 1 test before resuming the numbered Steam order. Start the first unblocked item for your role. Work on one item per session. Keep the task ID when a check fails. Record the build, evidence and remaining blocker in the board below. A review row records evidence and does not start a second assignment.

### Chapter 1 first

**CH1-EXT · Review · Codex + Wyatt.** Private Windows test pending. Follow the [Chapter 1 milestone](ROADMAP.md#chapter-1-proof) before the Steam queue. Use the [session sheet](PLAYTEST.md#chapter-1-private-test) for evidence.

**CH1-BUILD · Review · Codex.** Outcome | Verify the Windows build `8227b9d5 / DireOveb`. Owned files | Desktop package checks, focused tests, this board and Windows playtest instructions. Invariants | Keep earlier builds, profiles and Earl’s checkpoint intact. Proof | [Windows package checks](docs/planning/windows-playtest.md#chapter-1-package-checks) covered all 567 browser files, the ZIP, the first match, nine staged room visits, live reduced motion, six lessons and saves. Keep human checks open and repeat on later integrations before distribution.

| Order | Owner and task | What closes it |
|---|---|---|
| 1 | CH1-W3 · Review | Labels, lighting, Locker focus, difficulty persistence and prop resets passed. Follow PT2-ROOM and PT2-MENU. Live reduced motion and nine staged room visits passed on the Windows candidate. |
| 2 | [CH1-W4](docs/planning/shift-cups-work.md#ch1-w4) · Review | Wyatt understood stealing and banking. Address the Match 5 freeze, repeated hits near checkout and passive ring behavior. First-time teaching checks remain open. |
| 3 | [CH1-W5](docs/planning/shift-cups-work.md#ch1-w5) · Review | Wyatt beat Gary and liked the Part-Time fight, transformation and ending. Perfect Attendance visible. Keep other difficulties, camera comfort, checkpoint paths and the banana stamp open. |
| 4 | [CH1-CUT](docs/planning/produce-problems-audio.md#chapter-1-voice-and-effects-pass) · Review | Audio replay, Gary’s badge, Kevin’s imitation and both Identity Theft rewards passed. Check remaining skips, subtitle and reduced-motion coverage and Freight Elevator. Keep Chapter 2 notes separate. |
| 5 | Codex · CH1-BUILD · Review | Verified `release/CH1_BUILD.json`. Keep this package separate. Repeat the [build and checks](docs/planning/windows-playtest.md#package-and-verify) for any newer client. |
| 6 | Codex + Wyatt · CH1-LAB | Use PORT-03B and Sessions A, C, G. Verify a second PC, four human slots, relay, recovery, 20 consecutive matches and the hardware target on the candidate. Record independent review and outstanding risks. |
| 7 | Wyatt + Codex · CH1-EXT | Wyatt approves the exact build and private distribution. Run three groups, individual campaigns and next-day follow-up. Record all nine measures. Fix and retest misses before Wyatt decides on CAMP-06. |

Prepare hardware now. Repeat affected checks after a build change. No external sessions scheduled. Use the [current Windows manifest](docs/planning/windows-playtest.md#start-here) for local testing. Keep earlier packages for comparison.

### Current work

**NIGHT-SHIFT-RIVALS · Codex.** Outcome | Reduce repeated Hard Classic attacks on the same player and have bots hunt one another. Owned files | Roof tactics, bot goals, steering, boost selection and tests. Invariants | Preserve fan hits, objective play, scripted rivals, other tiers and arenas. Proof | 5,158 tests passed. Across six 30-second Solo trials per build with a stationary player returned to the roof after respawn, player hits fell from 70 to 55 and NPC-on-NPC hits rose from 55 to 73. Human feel review open.

**NIGHT-SHIFT-TACTICS · Codex.** Outcome | Difficulty-aware fan attacks, evasion, bank attacks and landing recovery. Check Blue Light and Lockdown, network sync, framing and warnings. Owned files | Bot logic and tests, Night Shift modes, progression, camera, HUD, network tests and related fixes. Invariants | Host authority, deterministic timing, unchanged fan and cart physics, other arenas unaffected. Proof | 5,155 tests, four replay fixtures, fresh 2,100-step Classic and Blue Light AI replays, eight local browser scenarios. Hard bots scored 15 fan KOs in 21 staged stationary-target trials. The older rooftop recording at 78b086d0 plays with recorded inputs but diverges with new AI at step 26. Two-PC validation and human difficulty review remain open.

**NIGHT-SHIFT-FAN-SMOKE · Codex.** Outcome | Replace sparks and paper with swirling vapor and a smoke jet. Owned files | Fan visuals, Night Shift effects and level tests. Invariants | Preserve timing, physics, warning lights and reduced motion. Proof | Particle tests, QA and High/Ultra drives.

**NIGHT-SHIFT-FAN-SPARKS · Codex.** Outcome | Three.quarks sparks follow fan pull, warning and blast. Owned files | Night Shift fan, arena effects, Quarks batch factory, focused tests. Invariants | Keep launch timing, force, camera and reduced motion unchanged. Proof | Phase, cleanup, QA, replay and High/Ultra drive checks.

**NIGHT-SHIFT-BANK-FINISH · Codex.** Outcome | Continuous roof collision, matching bank rendering, double fan suction and airtime. Owned files | Night Shift roof, bank geometry, materials, deck effects, contact shadows, chase camera, physics, spawns, bot launch cost, contact probes and tests. Invariants | Preserve the approved bank profile, fan cycle, open edges and ram credit. Proof | Live Rapier, replay, High and Ultra driving, performance and QA.

**NIGHT-SHIFT-CENTER-ROUTE-1 · Codex.** Outcome | Two open edge banks and a timed center fan. Owned files | Night Shift levels, hazards, simulation, bots, affected mode routes, contact checks, tests and planning docs. Invariants | Keep host authority, ram credit, High Ground and exposed edges. Proof | Live drives, contact probes, routing, QA and replays.

**Backlog review · Codex.** Outcome | Audit the remaining 29 browser cards and finish independently verifiable work. Owned files | Backlog, playtest notes, dependency checks, reward animation cleanup, Rapier selection, cart customization and focused tests. Invariants | Keep the standard physics build, stored choices, network behavior and human review gates. Proof | Clean install, production build, QA, replay verification and targeted browser checks.

**STEAM-STATS · Review · Codex + Wyatt.** Outcome | Remove website trackers and reduce optional game reports for Steam PC and Steam Deck. Owned files | Analytics agent owns src/analytics and tests/analytics. Coordinator owns the loader, event call sites, privacy copy, report summaries and tests, billing model, playtest notes, deployment compatibility, desktop touch detection and controller checks. Invariants | No change to physics, input rates, controls, saves, opt-out or error reporting. Proof | 5,067 tests passed. No external trackers in the built game. Desktop samples 5% of eligible sessions. Local reports, all six lessons, Solo and controller reconnection passed with a simulated 1280×800 touchscreen. The five-client test passed 17/17. Real Steam Deck, Steam Input and suspend and resume remain open. No deployment.

**NET-BILL · Review · Codex + Wyatt.** Outcome | Reduce Cloudflare costs and prepare player-hosted Steam games. Owned files | Worker analytics and directory renewals, shared readiness, netcode input frames, tests, harness and [capacity plan](docs/planning/net-10k.md). Invariants | Host physics and WebRTC cadence, reconnect ownership, round timing and analytics history. Proof | 5,044 tests and four replay fixtures on the integrated controls build. Two 1,000-socket runs completed all reconnects. The isolated five-client test passed 17 checks with input acknowledgments before and after migration. Both 20,000-player live simulations failed. Performance parity remains open. Hibernation is separate on `codex/netbill`. Steam lobbies and Valve relay require the SDK and multi-PC tests. No deployment.

**Backlog · Local · Codex.** Outcome | Closed [five browser backlog cards](docs/planning/completed-work.md#local-backlog-implementation--december-27). Owned files | DIR-1 covers directive readers and replays. PARTY-SERIALIZE-1 covers room snapshots. SHADOW-HAZARD-SEAM-1 and GLTF-1 cover level shadows and cart loading. MOTION-A11Y-1 covers the crowd, podium and previews. Invariants | Preserve handling, host authority, tape format, cart appearance and full-motion controls. Proof | `c946f892` passed the production build, typecheck, 5,082 tests, four replay fixtures and a 7,900-step AI replay. All eight browser scenarios passed on a private Worker (115 checks). No black frames in 30 samples. Ten High and Ultra drives passed before integrating CINE-13. No release or human sign-off.

**NET-10K · Review · Codex + Wyatt.** Outcome | Prepare multiplayer for 10,000 concurrent players before Steamworks. Owned files | Coordinator owns shared room codes, orchestration, Worker integration, matchmaking, config, tests and docs. Netcode owns TURN helpers and P2P. Desktop owns Steam invite preparation. Tools owns the isolated socket load harness. Invariants | Four seats per room, host simulation, WebRTC gameplay, existing invites, reconnects and Solo. No remote load, secrets, release or deployment. Proof | 10,000 local sockets in 2,500 rooms, 1,000 planned reconnects and zero errors. The 20,000-seat check was offline only. All eight browser scenarios, five-client host migration, 4,973 tests and packaged desktop invite checks passed. Real TURN, distributed load and Steamworks remain open. See [capacity and rollout](docs/planning/net-10k.md).

**CAPTURE-SPACE · Review · Codex.** Outcome | [Keep one-use builds out of long-term storage](docs/guides/work-cycle.md#capture-storage). Owned files | Review build helper, frame-gap, crowd and fresh drive scripts, size report, Vite warning, npm commands, tests and docs. Invariants | Keep evidence, caller-supplied builds, worktrees and releases. Proof | Six storage tests passed. Fresh drive and frame-gap checks passed. The High crowd control differed on both the original and updated scripts. Cleanup kept the failure reports and images under `.diag-captures/capture-space-20261227/`.

**CH1-BUILD · Independent room check · Review · Codex.** Outcome | Switching reduced motion now updates the camera, idle gestures, lighting and Free Drive without resetting a visit. Owned files | breakRoomScreen, breakRoomView, breakRoom, breakRoomDrive and their regression tests. Invariants | No save, scoring or match changes. Proof | Chrome `CcNx7tjX` kept gliding after the switch. Three regression tests failed before the fix. Ten disposable scenarios passed on `BCDwDkny`, including failed qualification, Gary’s checkpoint and victory. Those last two and the live switch passed again on `Dz5VuJy2` over `123c87e8`. All 4,857 tests passed with three workers. Health and four replays passed separately after restoring the worktree’s local skill mirror. Independent code review passed. See `.diag-captures/megacook-ch1-room/.diag-captures/room-proof/`. Both Storerooms drives passed. Repeat frame gaps of 239 ms High and 104 ms Ultra remain open under GFX-ROOM. Keep the Chapter 1 freeze and human checks open.

[Integration evidence through 2d65cb53](docs/planning/windows-integration.md) covers the chapter, sound, arena art, bot behavior, replays, performance and Windows changes. Keep listening and visual verdicts open unless the individual record says Wyatt approved them.

**Earlier reviews.** [Windows integration](docs/planning/windows-integration.md) and [open reviews](docs/planning/open-reviews.md) retain independent, device and performance checks. Use the PT2 rows below for the current fixes.

| Order | ID | Owner | Action | Finish when |
|---|---|---|---|---|
| 1 | CAM-01 / GFX-REG | Codex + Wyatt | [Camera and arena decisions](docs/planning/camera-arena-review.md). Test the Windows camera, Sundial ocean and Red Rock heat shimmer. Keep the current crowd and blinds. | Check controller comfort and guest impacts on two PCs. Review motion and GPU timing before any separate arena change. |
| 2 | GFX-ROOM | Codex + Wyatt | [Repeat The Storerooms on a named midrange PC](PLAYTEST.md#g--camera-and-graphics-review) when available. Check High and Ultra at 1080p. | Record full rounds and rematches in Solo and Friends. Check grocery respawns. Trace any gap over 100 ms. |
| 3 | ARENA-ART-REVIEW | Codex + Wyatt | Use the earlier four-client evidence and finish the five active arena checks in [sessions B, D and E](PLAYTEST.md). Include all eight baskets and Night Shift ramps. | Record one verdict per route, basket and open visual check. Compare Low and High in a full room with falls and a rematch. |
| 4 | PORT-03B | Wyatt + Codex | Run the [two-PC Windows and browser session](docs/planning/port-03b-two-pc-playtest.md). Needs a second PC. | Verify join, controls, focus, reconnect, host change and rematch. Save both logs. Keep the real Steam build check separate. |
| 5 | MODE-01 | Codex + Wyatt | Before expanding modes beyond the local Solo test, repeat [Friends Blue Light](docs/planning/friends-rules.md) with two PCs and controllers on all five arenas. | Check the guest zone after a late room update. Verify scores across late join, lost packets, reconnect and host changes near awards. Keep Quickplay Classic. |

**In parallel · STEAM-01 · Wyatt.** Use the [private onboarding checklist](docs/planning/steam-onboarding.md). Arrange the second PC. Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. No purchase or publication is scheduled here.

**In parallel · MKT-01 · Wyatt + Codex.** Review [15 private Solo cuts](docs/planning/pt2-wave.md#private-edits) and the [25-creator shortlist](docs/planning/creator-shortlist.md). Start the [free wishlist campaign](ROADMAP.md#free-steam-wishlist-campaign) when Coming Soon is public.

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

**CAMP-00 · Review.** Codex saved the [story and rivals](docs/planning/shift-cups-story.md) and [Chapter 1 screenplay](docs/planning/produce-problems-screenplay.md). Documentation self-review checked shot times, voice IDs, links and the elevator timeline. Wyatt reviewed both chapters through Earl’s second phase. See [the scene notes](docs/planning/playtest-02.md#closeout). Final recording and independent review remain open. [26 decisions](docs/planning/shift-cups.md) · [Cast](docs/planning/shift-cups-cast.md) · [Story and sound](docs/planning/shift-cups-production.md) · [Work order](docs/planning/shift-cups-work.md) · [Playtest H](PLAYTEST.md#h--shift-cups). [Documentation checks](docs/planning/tasks-archive.md#solo-campaign-planning) passed. The local build reaches Gary’s defeat. Keep the release order above.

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

**CAMPAIGN-2 · Review.** Outcome: Chapter 2, Unauthorized Break, plays from the first match to the ending. | Owned files: `src/modes/{boss,earl}*.js`, `src/levels/night*.js`, `src/ui/nightShiftShots.js`, `src/progression/cupChapters.js`, Greg and Earl in `src/carts/cup*.js`. | Invariants: Chapter 1 saves and scenes keep working; host rules stay deterministic; no visible people. | Proof: [script](docs/planning/unauthorized-break-screenplay.md), `tests/ui/nightShift.test.js`, `tests/modes/earlFight.test.js`, `node scripts/earl-fight-sim.mjs`. Integrated on `cart-clash`. Wyatt completed all five matches and parked Earl at Phase 2. Follow PT2-CAST, PT2-FILM and PT2-EARL. Final voices and controller review remain open.

### Work outside the release order

- **Browser stabilization remains on hold.** [Engineering](docs/planning/BACKLOG.md#engineering) covers guest lag, silent rams, startup, reduced motion and measured performance work. Collect NET-LAG-PT-2 and SNAP-FINITE-PT-1 separately during the two-PC session. Recheck the Storerooms dust before a public post. Check SHARD-PT-2 when five players join at launch.
- **Review before rebuilding.** [Art](docs/planning/BACKLOG.md#art) and [playtests](docs/planning/BACKLOG.md#playtest-owed) overlap sessions B–E. Keep each verdict separate. Check the [Night Shift center route](docs/planning/BACKLOG.md#design--gameplay) separately from the frozen ramp tests. Keep [maintenance](docs/planning/BACKLOG.md#tech-debt) parked until its trigger.
- **Optional.** Test Espresso first if Specials resume. Settle pickup authority first. Keep Ultra optional. After launch, consider Aisle Sprint, couch play, Steam Deck, more baskets and arena seven.
- **Accepted.** Wyatt prefers GAME-14. Keep the combat changes. A repeat three-arena evaluation is a suggestion. Controller comfort and assist readability remain human checks in [PLAYTEST.md](PLAYTEST.md).

### Remaining checks

Use one run for overlapping checks. Record the build, hardware, result and first failure against each original ID in [PLAYTEST.md](PLAYTEST.md). Keep checks open if the run skipped their conditions.

- **Session H · Guided pass closed.** Use [the results](docs/planning/playtest-02.md#closeout) to select failed routes after fixes. Separate original [Chapter 1 evidence](docs/planning/open-reviews.md#chapter-1) from the latest verdicts.
- **Build and devices · A, B, D.** Codex packages and checks training, saves and notices. Wyatt checks UI-24–32, Locker, HUD, reduced motion, touch, Kevin’s lessons and Store Credit on new and existing profiles. [Device evidence](docs/planning/open-reviews.md#windows-and-devices) and [menu changes](docs/planning/open-reviews.md#menu-and-driving-handoffs).
- **Driving and two PCs · C, F.** Check hop steering, boost, ram balance, rim recovery and mutual feedback at 20 m/s. Include RAM-25’s retained cues in RAM-20 review. Run relay, guest hits, live Friends UI, migration and Blue Light reconnect. Capture F8 on both PCs for lag and SNAP-FINITE-PT-1. [Driving evidence](docs/planning/open-reviews.md#driving-and-friends).
- **Arena and camera · E, G.** Run the numbered comparisons on named hardware. Include sustained Storerooms rematches, Cart Rave frame gaps and Night Shift ramps. Keep the weak-GPU Solo countdown trace separate. [Arena evidence](docs/planning/open-reviews.md#arena-and-camera).
- **Independent review · Codex coordinates.** Check [fixes](docs/planning/open-reviews.md#cross-cutting-reviews) and [engineering handoffs](docs/planning/open-reviews.md#engineering) alongside each session. Close only the IDs covered by the reviewer. Keep REPLAY-01 separate from completed REPLAY-02.

## 1 · Active & Review Board

**PT2-WAVE · Swarm QA · Review · Codex.** Outcome | Match training prompts to actual boost timing and correct Classic trials. Owned files | Training guide, lesson and tests, `scripts/classic-matrix.mjs`, host input test in `cc66d3a9` and review notes. Invariants | Keep handling, scoring, input limits, test budgets, saves, Earl Phase 2 and Windows builds intact. Proof | [Browser and QA results](docs/planning/pt2-wave.md#swarm-follow-up) on `index-BlmsxFsm.js`. Merged `be9e5a09` into `cart-clash` at `aaca5c38` with the live room settings and UI changes. [Full QA](docs/planning/pt2-wave.md#merged-qa) passed on the merge and again at `8bf89831` with 4,878 tests and four replays. Test limits stayed unchanged.

Use Ready, Active, Review, Blocked, Deferred or Passed. Record a blocker or evidence in each handoff.
Keep one active task per session. See the [work guide](docs/guides/work-cycle.md) and
[earlier evidence](docs/planning/review-evidence.md). Archive closed and superseded rows at each checkpoint.

| ID | Owner | State | Work and handoff |
|---|---|---|---|
| PT2-FIX | Codex + Wyatt | Active | Use the [combined Windows build](docs/planning/playtest-02.md#combined-windows-playtest) for the next short Part-Time check. Check the menu, fridge and cargo alongside the finish, ring behavior and checkout pressure. Keep Earl parked. |
| PT2-FREEZE | Codex · rendering | Review | Keep the prepared lights at zero through results. The High replay started after 23 ms vs 7,873 ms in Electron. Ultra and High retry played through. Confirm picture and sound through the receipt on a natural finish. |
| PT2-RUSH | Checkout Rush chat | Review | Part-Time limits attacks on approach. Ordinary steals pay 2 points, sole-leader steals pay 4. Check the HUD, receipt and time to recover in both chapters. |
| PT2-RING | Blue Light chat | Review | One bot can reverse past the rim and drive through a crowd. Seeded Storerooms test displaced two rivals. Check frequency, moving hazards and defensive play in The Storerooms and Night Shift. |
| PT2-CLASSIC | Codex | Review | [28 corrected trials](docs/planning/pt2-classic.md) include cargo weight, temporary directives and contact attribution. Longer waits between decisions did not consistently help the pilot. Keep the roof and check pacing with Wyatt. |
| PT2-CARGO | Cargo chat | Review | Merged in `b7608928` with the Checkout Rush impact handler. Check rival cargo on pickup, partial spill, knockout and refill. Check Kevin after copying the player’s basket. |
| PT2-BAGUETTE | Rendering | Review | The grocery basket uses the original scored, textured loaf in `9cc08053`. Compare it in the cart and at the larger spill scale. |
| PT2-CAST | Rendering | Review | Greg and Earl have new accessory shapes, printed details and fewer triangles. Check driving, podium and cinematic continuity. |
| PT2-FILM | Cinematics | Review | Greg loses the first moustache before replacing it. The red tug reaches the return bay. Greg approaches the gate before lockout. Review both cuts with sound. |
| PT2-FRIDGE | Fridge chat | Review | Merged in `f69c3eb6`. Check the new case and shutter from the parked camera and Free Drive. Park and return to check the reset. |
| PT2-ROOM | Rendering | Review | Karen and Wayne are out of the aisle. Hit papers and cans directly. Kevin, the temporary manager, complaint cues and vending toy remain. |
| PT2-MENU | Menu chat | Review | Merged in `44d5354d` with deferred entry and autosave placement. `3188a116` fixes the second stamp on rematch. Check the next match, chapter and difficulty controls, standings, stamps and Back with physical input. |
| PT2-SAVE | Codex + Wyatt | Passed | [Windows playtest](docs/planning/playtest-02.md#pt2-save) on December 27. Wyatt approved the menu, confirmed Load returned to the correct checkpoint and found the autosave indicator easy to see without distraction. |
| PT2-PODIUM | Rendering and UI | Review | Receipt framing now checks the active camera offset. Softer beams stand upright. Six arenas and five layouts passed on High. Keep soft focus and moving lights as comparisons. |
| PT2-ART | Rendering | Review | Recheck R15 first-orbit lettering, dark stands and stage edges, plus Sundial water and splash. Compare crowd concepts before replacement. Refine The Last Checkout register and tracks. Retain approved lighting and Red Rock Rim. |
| PT2-TRAIN | Gameplay and UI | Review | [Release cue](docs/planning/pt2-training.md#release-cue-check) accounts for drift timing. All 12 immediate releases earned a short mark in Chrome. Check first-time clarity and pace. |
| PT2-EARL | Wyatt + Codex | Deferred | Parked by Wyatt at Phase 2. Poor attack pressure and unclear camera objective. Keep the checkpoint. When resumed, check both cameras, final knockout and ending. |
| PLAYTEST-02 | Codex + Wyatt | Passed | Guided feedback collection complete on December 27. [Results and limits](docs/planning/playtest-02.md#closeout). Fixes and release checks tracked separately. |
| CH1-EXT | Codex + Wyatt | Review | Follow the Chapter 1 order above. Record the approved package before invitations. |
| CH1-BUILD | Codex | Review | Windows `8227b9d5 / DireOveb` drove 33.63 m and quit cleanly. PERF-35 and the later arena art need a separate package. |
| CH1-LAB | Codex + Wyatt | Blocked | Requires the matching package and second PC. |
| PLAYTEST-01 | Codex + Wyatt | Review | [Grouped checks](#remaining-checks) and [individual handoffs](docs/planning/open-reviews.md). Keep outstanding independent reviews open. |
| GFX-6 | Codex | Review | [Intro and in-round results](docs/planning/night-shadow-pass.md#gfx-6-intro-and-in-round-investigation). Fixed countdown, combo and first-use rendering stalls. Retained basket bases on respawn. Six High runs below 40 ms. Three Ultra outliers below 50 ms on repeat. Codex to check sustained play on midrange hardware and Friends. Independent findings tracked in GFX-REVIEW. |
| MODE-03 | Codex | Deferred | Consider Aisle Sprint and dedicated tracks after launch. |
| MKT-01 | Wyatt + Codex | Ready | [Roadmap proposals](ROADMAP.md#audience-tests-and-proposed-game-changes) link five tests to existing scope. Wyatt reviews results before changes. [Marketing research](docs/planning/steam-marketing.md) records dated posts, four sales estimates and tests. Self-review checked links and math. Wyatt to review [seven local trailers](docs/planning/windows-playtest.md#other-local-work) and audio rights. Follow the [wishlist plan](ROADMAP.md#free-steam-wishlist-campaign). Wyatt approves outreach. Record four weekly reports of visits and wishlist additions. Choose which channels to keep. |
| STEAM-01 | Wyatt | Ready | Start Steamworks onboarding privately. Arrange a second Windows PC. Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. At Steam launch, retire the public browser game and retain private browser builds for development and testing. |

### Branch evidence

These checkpoints are in `cart-clash`. Use the commit in `BUILD_INFO.json` for a new test.

| ID | Branch | Commit | Evidence | Next check |
|---|---|---|---|---|
| PLAYTEST-02 | cart-clash | bc860199 | docs/planning/playtest-02.md | CjGxyrJN. Preserve the package for comparison. Friends audio and hit notices require two PCs. |
| PT2-FIX | cart-clash | 3ea73047 | docs/planning/playtest-02.md | BD90eSV5. See release/PT2_CANDIDATE.json. Check natural finishes and Part-Time play before approval. |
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
| PT2-FREEZE | Codex | Review | Match 5 on CjGxyrJN | Reproduced in Electron. Both shots passed on High and Ultra in Chrome and Electron. Check a natural finish with sound. | docs/planning/playtest-02.md |
| PT2-RUSH | Codex | Review | Chapter 1 Match 3 and Chapter 2 Match 4 | Multiple attackers fell from 891 to zero in 1,080 staged Easy approaches. Actual hit rates remain open. | docs/planning/playtest-02.md |
| PT2-RING | Codex | Review | Both chapters, Matches 2 and 5 | The new run matched all 1,080 recorded bot decisions. Check ordinary play across both arenas. | docs/planning/playtest-02.md |
| REPLAY-01 | Codex | Low priority | Storerooms Classic hash recording (`78c5ca1e`) | Reproduced in Node and Chrome on `1d6c0ffb` (`@dimforge/rapier3d@0.21.0`, `parry3d-0.31.1`): step 5,259 Cart 3 Y differs by `-1` float32 ULP (`-1.1920928955078125e-7`, `qx` `-2.27e-13`) solely due to `world.broadPhase` BVH traversal order (`BA` vs `AB` for center-pile colliders `3.06e-322`/`3.1e-322`) during CCD sweep; component-swap isolated. Disabled-prop `setTranslation` at step 5,214 triggers BVH reorder, and skipping it + step 5,764 (or 5,660) passes all 8,989 steps; `confirm.ccr` likewise breaks at step 4,858 when skipping step 565. Live-vs-snapshot check stayed byte-identical for 8,205 steps in Chrome, and no unrecorded setter was found in runtime code; exact origin of the live-vs-replayed BVH phase flip on `hash.ccr` remains open. No tolerance or code change applied. | docs/guides/replays.md |
| GFX-ROOM | Codex | Intermittent | Storerooms High and Ultra | Earlier High rematch and Ultra gaps over 100 ms did not recur in isolated tests. High trace showed little CPU time. Cause open. Keep the smaller Ultra respawn delay separate. | docs/planning/gfx-room-hud.md |
| MODE-01 | Codex + Wyatt | Retest | 026605c3 | Local recovery tests passed. Check the guest zone during a real reconnect and host change. | docs/planning/friends-rules.md |
| CAM-01 | Wyatt | Review | 056660eb | [Spectator and impact fixes](docs/planning/camera-feel.md#sudden-death-and-guest-impacts) included with the jitter fix. Check comfort. | PLAYTEST.md |
| NIGHT-RAMP-01 | Codex + Wyatt | Review | 5f03ecf3 | Eight diagonal routes failed. The candidate passed the controlled retest. | docs/planning/arena-polish-review.md |

## Review notes

- Wyatt supplied the final independent review covering the remaining 27 items across podium and early cinematics, cart materials and reactions, arena integration, campaign and locker, and CC-02. It reports 70 original items reviewed, 60 clean, two with blockers and eight with recommendations. The report does not certify subsequent fixes. Keep CH1-REVIEW and REVIEW-HARDEN follow-up checks and human, two-PC and hardware checks open.
- Self-review of the two minor suggestions found a fresh victory overlay per sequence with the headline-free flash before reveal. The Night Shift ramp rejects zero width for positive lateral overrun. A near-tip velocity spike remains theoretical. Capture a failing replay before changing collision behavior.

- Wyatt retained the current crowd after the matched comparison at 5f03ecf3. The Ultra pit rim and lamp passed the frozen checks. Keep AgX and the five arena-specific HDR bloom profiles on High and Ultra.
- The frozen Night Shift rerun at 4cb4e31e used held throttle. Keep this separate from later wall and guard tests.
- [PORT-03B](docs/planning/port-03b-two-pc-playtest.md) requires matching packages. Compare the browser and desktop bundle IDs before play. A port test on Test Arena does not cover Checkout.
- Codex owns technical follow-up. Keep independent review separate from self-review. Use [PLAYTEST.md](PLAYTEST.md) for Wyatt’s checks.

CINE-EXPRESSION | Outcome: cohesive doorway reveal and coffee payoff | Owned files: expressionShots, expressionRoom, breakRoomPrint, expression, cinematicLens, expression tests and day notes | Invariants: 20s, dialogue, sound and progression | Proof: matched passes, playback, QA

CINE-SNACK | Outcome: readable coffee service and continuous Dennis reveal | Owned files: refreshmentShots, refreshments, refreshmentPrint, cinematicLens, refreshments tests and day notes | Invariants: 12s, VO, acting and unlocks | Proof: pass sheets, exports, QA

CINE-09 | Lockdown and Code Brown review | night cinematic cast, lighting, sound, transition and export | preserve replay and gameplay | 720p mixes, motion checks and timings

CINE-10 | Restore brows in both threat cuts | expressionCast, threatCast, cinematicContact test, export and review guide | preserve mouth profile and other scenes | rendered close-ups and morph checks

CINE-ZERO | Outcome: tailored undercover vest, sculpted slipping mustache, cohesive Greg reveal | Owned files: zeroTolerance, zeroToleranceProps, zeroToleranceShots, Zero Tolerance tests, check-opening-continuity fixture and night notes | Invariants: other costumes, 22.5s, lines, cues, handoff | Proof: close-ups, passes, continuity, QA

CINE-11 | Apply approved direction to remaining cuts | shared lens, faces, day and night stages, timeline, mix, exports and tests | preserve pass 10, warm first chapter, checkpoint costume, replay and match rules | all cuts, QA and matched frames

CINE-12 | Restore readable speech and campaign paint | shared face, cast, shots and review | keep brows, lighting, timing, audio and save behavior | matched expressions, palette, exports and QA
