# Cart Clash  |  Steam 1.0
Working roadmap · December 26, 2026 · Windows first

**Pick your groceries. Knock your friends off the roof. Watch somebody’s entire breakfast go over the edge.**

The release should deliver that joke in the first match and give players enough control over a collision to want a rematch. Keep Classic centered on the driving. Make the basket the place players express themselves.

Use the [numbered work order](TASKS.md#next), [human tests](PLAYTEST.md) and [Steam art direction](docs/steam-art.md).

## Chapter 1 proof

**Next milestone · private Windows playtest.** Prove that four friends choose another match and that a solo player wants to follow the cast past Gary. Keep the Steam 1.0 commitments below. Pause later chapters, new modes, experimental graphics and optional systems until Wyatt reviews the results. Keep fixing issues that affect this test.

1. **Finish Produce Problems.** Keep Sundial training and practice, personalized baskets, five matches across three modes, the changing Break Room, Gary, a saved reward and a reason to replay. Test rival behavior during play as well as all ten scenes. Check the [recorded lines and effects](docs/planning/produce-problems-audio.md#chapter-1-voice-and-effects-pass) and confirm permission for private use.
2. **Qualify one build.** Follow the [work order](TASKS.md#chapter-1-first). Use private Friends Classic for the group test. Prove joining, driving, knockouts, spills and rematches on separate PCs. Complete the [internal checks](PLAYTEST.md#chapter-1-private-test) before inviting players. Steam publication, every arena and Friends support for every mode are separate release work.
3. **Decide from observed play.** Run the same build with 12 newcomers in three groups of four, then individually. Use the [nine measures](PLAYTEST.md#chapter-1-private-test). A crash, lost save or blocked progression stops the affected test. Fix it and repeat. If a target misses, investigate the first failure and retest with fresh players. Review group differences and actual counts before expanding. This small trial cannot forecast sales.

## Release scope

**Wave 1** — [Blue Light, Night Shift and input changes](docs/planning/post-playtest-wave1.md) join GAME-15 for local review. Keep [PRES-028](docs/planning/presentation-integration.md) runtime fixes for the presentation work.

**GAME-15** — The approved turning hop and automatic full-charge boost are in the local game. See [driving checks](docs/planning/drift.md) for the remaining multiplayer checks.

- **Commit to 1.0** — Six polished arenas, three modes in Solo and friends rooms, Solo Campaign with mastery unlocks, controller support throughout, custom baskets, saved settings, Steam invites and a short playable introduction.
- **Graphics for 1.0** — Improve lighting, materials and effects across all six arenas. Keep the stylized arcade look and a complete WebGL path. Judge each change from the driving camera.
- **Earn a spot through testing** — Power-ups in private matches and the WebGPU Ultra preset. Either can ship later without moving launch.
- **Paid Steam release** — Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. Keep the public browser game available until Steam launch. After launch, keep browser builds for development and private testing only. Public browser cross-play and unlock transfers are outside the 1.0 requirements.
- **After launch candidates** — Couch multiplayer, more grocery collections, Steam Deck optimization and a seventh arena. Prioritize using player feedback.

<a id="three-modes-and-shift-cups"></a>

## Three modes and Campaign

[Round flow and mode ownership](src/modes/README.md) · [Cup progression and rewards](src/progression/README.md)

### Current order and open work

The Chapter 1 work order above takes priority. Keep these release checks for later.

**PRES-028.** [Presentation checks](docs/planning/presentation-integration.md) cover Red Rock, the Break Room, Sundial, the Match 4 elevator and Gary. Keep [controller and timing review](PLAYTEST.md#h--shift-cups) open. The [end-of-round brief](docs/planning/end-of-round-presentation.md) is a proposal. Final music and voices require Wyatt’s review.

**PLAYTEST-01.** The [first Chapter 1 and Solo review](docs/planning/playtest-BQdKtMNs.md) is complete. Revisit Blue Light bots, Gary and campaign scenes before Chapter 1 sign-off and CAMP-06 through CAMP-09. Check The Last Checkout in Solo and Friends. Keep [two-PC and midrange checks](PLAYTEST.md#group-the-next-review-by-setup) open. Wyatt approved six Sundial lessons and free practice (TRAIN-01). STEAM-PLAY still needs controller, touch, invitation and Steam overlay checks. Steam onboarding and trailer review can proceed in parallel. Wyatt approves publication.

1. **Performance and arenas · Local review.** [CAM-01 and GFX-REG](docs/planning/camera-arena-review.md) have separate decisions. Test the corrected spectator camera and [cinematic finish](PLAYTEST.md#cine-10--replay-winner-and-music-on-two-pcs) on two PCs. Use the merged Red Rock shimmer and Sundial ocean changes. Keep the original crowd and blinds. [Ultra frame reuse](docs/planning/ko-match-performance.md) reduced the median worst gap from 707.1 to 144.2 ms on an RTX 4090 at 720p. [HUD and warmup trials](docs/planning/gfx-room-hud.md) reduced opening stalls. [Isolated High and Ultra Solo rounds and rematches](docs/planning/gfx-room-hud.md#isolated-high-and-ultra) passed the 100 ms check in The Storerooms at 1080p. The High stalls remain unexplained. [Ultra grocery cleanup](docs/planning/gfx-room-hud.md#ultra-grocery-respawns) reduced delays after respawns. Repeat on named midrange hardware and in Friends when available.
2. **Blue Light Special · MODE-01.** Solo tuning is accepted for now. Friends has a private host selector, shared targets and score updates, with local two-browser evidence in [friends rules](docs/planning/friends-rules.md). Quickplay stays Classic. The guest now recovers the zone after a late room update. Before expanding modes, repeat Friends on the five active arenas with real controllers and two PCs. Check reconnects and host changes near scoring thresholds. See [match rules](src/modes/README.md).
3. **Checkout Rush · MODE-02.** [Cart Rave Solo test](src/modes/README.md#checkout-rush--cart-rave-solo-test). Wyatt chose a fixed checkout and half-load spills rounded up. On Hard, use a controller to compare pickup races, three-point steals and four-point steals from the leader. Check shared Classic spill effects. Recorded inputs and bot decisions matched the same 780 steps after the [replay update](docs/guides/replays.md#d-check-npc-decisions). Complete the two-PC Blue Light checks before adding Friends. Verify shared ownership, scores, host recovery and rematch before adding arenas.
4. **Solo Campaign · CAMP-00 through CAMP-09 and CUSTOM-01.** The [local chapter](src/progression/README.md) in the Windows playtest runs from the delivery truck to Gary’s defeat. Review the cast, boss and temporary audio. Check the Chapter 1 collection and permanent rewards before expanding. See the [campaign design](docs/planning/shift-cups.md).

Wyatt approved The Last Checkout for Solo and Friends. Keep Quickplay separate. Continue the existing Windows, arena review and Steam work in parallel where assigned. Optional Specials are separate from Blue Light Special.

### Acceptance checklist

Checked items describe the stated implementation or measurement only. Read the milestone pass conditions separately. Wyatt controls release decisions.

- [x] **RAVE-PERF-02** Keep Ultra available. Measure time from arena selection to control and frame times during a busy four-cart round. Compare before and after on the same hardware at every WebGL and WebGPU preset. Check the driving view for lost detail. Measured on the test PC only; the midrange repeat stays open in [Cart Rave performance](docs/planning/rave-perf-02.md).
- [ ] **All modes** Keep the current ring-out rules for Classic. Offer Classic, Blue Light Special and Checkout Rush in both Solo and friends rooms. Target all six arenas. Test the six arenas in Solo and Friends. Keep The Last Checkout out of public rotation.
- [x] **MODE-01 · Blue Light Special** Mark a scoring zone near a hazard. Only carts inside score. Warn players before the zone moves. Show the next target and teach bots to contest it. Built with the Friends selector; the two-PC arena repeat stays open above.
- [ ] **MODE-02 · Checkout Rush** Collect groceries and show the load in the basket. A ram spills unbanked items for anyone to steal. Reach the active checkout to score. Bots must collect, intercept and bank.
- [x] **CAMP-01 · Local championship** Play the five-match test schedule, retry one result, qualify in the top two and restore progress. [Test limits](PLAYTEST.md#h--shift-cups) include the temporary schedule and controller review.
- [x] **CAMP-01 · Boss saves** Load old Cup saves. Restore Gary’s phase, record and stamps. Keep the five regular results separate. Verify permanent collection grants with CUSTOM-01.
- [x] **CAMP-02–03 · First local cast and room** Play from the clock or schedule, use the locker, knock over trophies and test Karen’s complaints and Kevin’s imitation. [Controller and art review](PLAYTEST.md#h--shift-cups) remain open.
- [x] **CAMP-04–05 · Local Produce Problems** Play the opening, break room, five home and away matches and Gary’s three phases. Retry a checkpoint or restart from phase 1. Skip scenes without losing progress.
- [ ] **CAMP-04–05 · Review** Use [After Hours](docs/planning/shift-cups-production.md#after-hours) as the direction reference. Check difficulty, controls, skips and timing with Wyatt. Replace the [temporary voices and score](docs/planning/produce-problems-audio.md). Check speakers and physical controller input.
- [x] **CUSTOM-01 · Chapter 1 collection** The locker, staff board and time card support the approved [five Chapter 1 prizes](docs/planning/shift-cups.md#chapter-1-time-card), [12 baskets including Groceries](docs/planning/shift-cups.md#basket-collections), [custom paint and six cosmetic changes](docs/planning/shift-cups.md#store-credit). Old saves retain their baskets and unlocks. My Cart keeps one equipped look. It has 12 patterns, 12 shades and separate Wheels and Grips tabs. Each tab has the same 12 colors as Shades and a Stock button. Check the [new options](PLAYTEST.md#locker-checks--custom-01) with two players.
- [ ] **CUSTOM-01 · Playtest** Verify the Directory, redaction, Kevin’s film, controller navigation and Friends lobby behavior.
- [ ] **CAMP-06–09 · Complete campaign** Finish all six chapters, the mandatory parking lot finale, beach epilogue and Endless Shift. Test 30 stamps, seven bosses, all difficulties, save recovery and the final sound and art.

For each mode, check bot play, controller selection, scoring, host changes and rematches. Start through `MSG.gameStart`. The host controls objectives and scores. Check that guests see the same results. Keep optional Specials separate.

**MODE-03 · Aisle Sprint** is a post-launch option. Test short lap races on one or two dedicated tracks with turns where carts can push rivals off the track.

### Solo variety trials

[Check the routes](PLAYTEST.md#solo-route-checks) before choosing launch defaults. Blue Light offers Circuit and Crossfire on existing arenas. Cart Rave adds three Checkout Rush layouts, five separate grocery options and a protected first delivery. Keep the standard rules available. These variants reuse the same arena geometry. They do not add new arenas to the release count.

### Audience tests and proposed game changes

Use the [marketing trial and test criteria](docs/planning/steam-marketing.md#product-tests-before-adding-scope) during private playtests. Run these separate trials after the Chapter 1 test. These proposals leave the 1.0 commitments unchanged. Repeat weak results with fresh players before Wyatt decides what to build.

1. **Checkout Rush · MODE-02.** Show ten new viewers a Cart Rave Solo steal and checkout. Ask who lost cargo, who recovered it and when it scored. If fewer than seven can explain the play, test clearer basket counts, spill cues and a score cue at checkout. Keep the fixed checkout, half-load spill and Classic rules. Repeat with friends after the existing network checks.
2. **Two-player rivalry.** Test ten pairs on separate PCs without coaching. Start with Classic or Blue Light. If fewer than eight pairs drive within two minutes of the invite, fix joining first. If fewer than six choose a rematch, compare the current flow with a best-of-five series, a running win count and a one-button rematch. Test optional bots separately to see whether they help small groups. Keep couch multiplayer after launch. Measure split-screen frame times and controller support before choosing a design.
3. **Solo · Campaign.** Ask ten new players to choose what to do after one round. If fewer than six continue, show the next Cup objective, best finish and next reward together. Check whether players return within seven days with consent. Use existing trophy and stamp progress before adding challenges.
4. **Shareable highlights.** Offer each group a manually edited ten-second clip of its best collision. Count requests to save or share it. If several groups independently ask, evaluate video export with slow motion, both drivers’ views and a vertical crop. Verify capture cost during play. Get permission before publishing footage or voices.
5. **Player choices between rounds.** If groups want more variety, test one optional private-room Special at a time. Let players vote on a slippery floor or a bonus grocery before a rematch. Compare voluntary rematches and fairness feedback with ordinary rounds. Consider runaway carts or extra hazards only after a simpler test succeeds. Preserve standard matches and host control.

### Solo campaign

**First playable milestone.** Follow the [campaign queue](TASKS.md#solo-campaign-queue) and [task checks](docs/planning/shift-cups-work.md). Play Chapter 1 from the player’s arrival through the first boss and a saved reward. Check it with Wyatt in [session H](PLAYTEST.md#h--shift-cups) and complete the private test before Wyatt decides on the other five chapters.

**Full design.** Each chapter brings two recurring rivals and one local rival to three home and two away matches. Finish first or second to challenge the home boss. The six chapters cover 30 regular matches. Difficulty can change between matches. All story content and character rewards remain accessible on Part-Time, Full-Time and Overtime.

**After the trophy.** The championship ends with The Auditor. Unlock Endless Shift and let players return for missing stamps. All championship winners face Derg in the [mandatory finale](docs/planning/shift-cups-story.md#closing-time), regardless of stamp count. Winning it and collecting all 30 earns the final playable cart. New Game Plus stays a stretch goal.

[26 decisions and rewards](docs/planning/shift-cups.md) · [Character art and boss mechanics](docs/planning/shift-cups-cast.md) · [Story, voice and music](docs/planning/shift-cups-production.md) · [Open decisions](docs/planning/shift-cups-work.md#decisions-still-open)

## Milestones

Work in order except for the Steam track below. Timing depends on the first packaged build and the current state of the six arenas.

### 1 · Prove the port

- [x] Run existing QA and capture one reproducible busy Cart Rave match in Chrome. Record frame times, memory, resolution and GPU.
- [x] Package local Vite assets with Electron for Windows x64. Share the game, simulation and network protocol. Keep Steam calls behind a small desktop interface.
- [ ] Install on a second PC. Test fullscreen, Alt-Tab, controller reconnect, audio focus, room codes, disconnect and rematch. Handle outdated clients with an update prompt.
- [ ] **Pass** when two PCs running the Steam test build finish a six-arena rotation together, swap hosts and rematch. Review frame-time spikes against Chrome before approving Electron.

Local Electron builds share the game, protocol and update prompt with the browser. Same-PC rotations of five arenas and Test Arena, rooms, rematches and host migration passed against Chrome. The [two-PC checklist](docs/planning/port-03b-two-pc-playtest.md) and a real Steam build remain.

### 2 · Make the basket memorable

- [x] Add BASKET to the existing Customize screen. Choose one complete collection. Preview it in the current cart with keyboard and controller.
- [x] Test Groceries (default) and [Rave Crew](art/models/baskets/rave-crew.glb) in play. The prototype uses the native cartrave4 model coordinates. Loop Dance at 120 BPM. On knockout, detach the crew at the cart transform and play Knockout once. These clips are visual references. Keep spill motion local.
- [x] Save the collection ID locally. Validate it on the server and send it to late joiners. Use Groceries for unknown IDs. Keep mass, handling and hitboxes unchanged.
- [ ] **Pass** when friends can recognize baskets from the driving camera, see the correct spill and change collections between rounds. Check sight lines, performance and identical impacts with both collections. Verified in four-client rooms, packaged Electron–Chrome runs and driving-camera spills for the original eight collections. Repeat those checks with Sweet Tooth and Rocket Fuel. The two-PC LAN check stays under milestone 1.
- [x] After the first two pass in play, integrate the remaining [basket prototypes](art/models/baskets/README.md). These are Breakfast of Champions, Desert Loot, Night Shift, Clean Up, Claw Machine and Jackpot. CUSTOM-01 covers the [approved goals](docs/planning/shift-cups.md#basket-collections).

### 3 · Finish the six arenas

Use the [six-arena visual review](docs/planning/arena-polish-review.md) and [playtest routes](PLAYTEST.md#e--arena-polish). Verify each in the current build before scheduling repairs. The Last Checkout uses its own arena ID in Solo and Friends. Test Arena remains separate.

| Arena | What to prove from cart height |
|---|---|
| Storerooms | First-time players can spot a ring-out opportunity and learn how to line up a hit. |
| Cart Rave | Stands stay readable, grooves catch light and bloom preserves distinct cart colors. |
| Sundial Station | Carts and the edge stay distinct against bright sand and glare from every spawn. |
| Night Shift | Side decks reward a good approach. Drive every ramp from both sides and test the underside for traps. |
| Red Rock Rim | Crest hills at speed, bounce clear of the spire and follow a fall past the arch to the river. Profile distant props. |
| The Last Checkout | Belts carry carts consistently on both clients. Park on a stationary tile and cross moving seams without jitter. |

- [x] Integrate the first five arena art passes and the [Checkout preview](docs/planning/gfx19-integration.md). Keep Checkout local.
- [x] Record [five-arena Solo rematches](docs/planning/gfx-room.md) on High and Ultra. A completed round can still fail the stall check.
- [ ] Check the [Night Shift ramp candidate](TASKS.md#branch-evidence) and verify Checkout belts on both clients before counting multiplayer coverage.
- [ ] **Pass** when each arena survives a full room, repeated falls, a rematch and a controller-only playthrough. Capture matching Low and High views for future checks.

Use the [arena queue](TASKS.md#arena-graphics-queue) for current reviews. The earlier [frozen ramp rerun](docs/planning/night-ramp-qa-triage.md) cannot establish the later wall and guard result.

### 4 · Test Specials and upgrade graphics

**Specials · optional friends-room rule.** Use one familiar arena first. Place a visible pickup in a contested lane. Show which item is available before anyone commits. Allow one held item and one activation button. Authority is unresolved. The original proposal assigns pickups to the server. Keep the current host model until Wyatt approves a design for ownership, timing and effects. Basket choices stay cosmetic.

| Pickup | Play it makes possible | Counterplay |
|---|---|---|
| Espresso | A short, straight burst to close a gap | Sidestep and let the driver overshoot |
| Family Size | Briefly brace against a hit at the cost of turning speed | Wait out the visible timer or flank |
| Spilled Milk | Leave a small, short-lived slippery patch | Steer around the bright puddle |

Start with Espresso alone. Alternate Classic and Specials with the same group, then reverse the order for another group. Ask who earned the last knockout and why. Track disputed pickups, unexplained falls and voluntary rematches. Ship the toggle only if both groups request another round and can explain the decisive hits. Keep one public queue at launch.

#### Steam graphics upgrade

[KO-BLAST](docs/planning/ko-blast.md) is ready for visual review. Check overlapping effects and frame times on midrange hardware in [Session G](PLAYTEST.md#g--camera-and-graphics-review).

Start shared art improvements during milestone 3. Use Cart Rave to test the renderer first. Extend successful changes to all six arenas. The techniques below are candidates. Keep the ones that improve play at the target frame rate. **Exclude real-time global illumination, ray tracing and Nanite-style virtual geometry.**

For the staged HDR/AgX, warm-up, shadow, reflection, AO and grading work, follow the [graphics upgrade implementation guide](docs/planning/graphics-upgrade-implementation.md). It preserves the current fallbacks, separates implementation from visual-approval gates and does not supersede `RAVE-PERF-02`.

Keep AgX as the default. High and Ultra use HDR bloom on five arenas. The Last Checkout uses display bloom. High and Ultra use directional cart shadows by default in all six arenas. Check startup, respawns and reflections on matched routes. [WebGL High ambient occlusion](docs/planning/night-shadow-pass.md#high-ambient-occlusion) is on by default with Post FX in all six arenas. [Night Shift color grading](docs/planning/night-shadow-pass.md#night-shift-color-grading) is approved. [Sundial Station](docs/planning/night-shadow-pass.md#sundial-station-color-grading) is approved. [Red Rock Rim](docs/planning/night-shadow-pass.md#red-rock-rim-color-grading) is approved. [The Last Checkout](docs/planning/night-shadow-pass.md#the-last-checkout-color-grading) is approved. [The Storerooms](docs/planning/night-shadow-pass.md#the-storerooms-color-grading) is approved with its original tint. [Cart Rave](docs/planning/night-shadow-pass.md#cart-rave-color-grading) is approved. All six approved grades are the default on High and Ultra with Post FX. [Integrated graphics tests](docs/planning/night-shadow-pass.md#integrated-graphics-testing) are in progress. Midrange validation remains open. Specials need a pickup authority decision.

1. **Match the current renderer.** Record WebGL reference runs. Audit custom shaders, mirrors and post-processing. Port required effects to Three.js Shading Language (TSL). Match cart colors, basket wire, reflections and bloom on WebGPU before adding effects. Keep the cart material traversal unchanged.
2. **Light the arenas.** [Night Shift deck lightmap](docs/planning/night-shadow-pass.md#gfx-7-night-shift-deck-lightmap) is approved and optimized. [Sundial Station](docs/planning/night-shadow-pass.md#sundial-station-deck-lightmap) is approved and optimized. [Red Rock Rim, The Last Checkout, The Storerooms and Cart Rave](docs/planning/night-shadow-pass.md#four-arena-deck-lighting) are approved. [Baked deck lighting](docs/planning/night-shadow-pass.md#default-deck-lighting) is on by default for all six on High and Ultra. Bake global illumination (GI) into lightmaps for fixed surfaces. Test multiple light bounces and color transfer. Let moving carts sample that same baked light from a grid of probes. Check for light leaking through walls. Test wheel contact shadows, softer sun shadows and ground-truth ambient occlusion (GTAO) for corners and gaps.
3. **Improve surfaces and reflections.** Add fine surface detail, roughness variation, beveled edges, wear and decals. Blend terrain textures to hide repetition. Test local reflection captures aligned to room walls. Compare selective screen-space reflections against existing mirrors. Use captures when reflected objects leave the screen. All six approved deck finishes now default on High and Ultra. [Light probes, local reflections and volumetric light](docs/planning/arena-lighting.md) are approved and default on for all six arenas on High and Ultra. Midrange timing and independent review remain open.
4. **Add atmosphere and impact effects.** Test illuminated haze, GPU sparks, soft dust, debris and brief impact lights. Test grouping nearby lights by screen region if many lights slow the game. Keep decorative particles local. Night Shift vent steam and airborne dust default on High and Ultra. [Collision sparks, smoke and debris](docs/planning/night-shadow-pass.md#default-contact-particles) default on High and Ultra across all six arenas. Preserve host physics, hitboxes and network outcomes.
5. **Stabilize the image and frame rate.** Check AgX with each arena’s color grade. Keep ACES available for comparisons. [Temporal AA](docs/planning/night-shadow-pass.md#six-arena-temporal-aa) defaults on across all six arenas with Ultra WebGPU. Check Ultra upscaling below 100% render scale. Check for trails after impacts and respawns. Measure GPU time, memory, draw calls and shader compilation. Test shader warm-up, batching, visibility checks and dynamic resolution where measurements show a need.

| Arena | First comparison from the driving camera |
|---|---|
| Cart Rave | Neon light spills onto scratched floors. Moving reflections and light beams preserve cart colors. |
| Storerooms | Fluorescent light reaches shelf interiors. Dust catches the light without hiding exits. |
| Sundial Station | Compare wave shapes, shoreline foam, water depth, refraction and spray against the existing sunset. Keep the edge visible through glare. |
| Night Shift | Separate rooftop silhouettes with moonlight and distant haze. Keep ramp entrances clear. |
| Red Rock Rim | Blend rock and sand. Test airborne dust, distant heat shimmer and cloud shadows without hiding the crest. |
| The Last Checkout | Use worn belt surfaces and local reflections to show belt direction and stationary tiles. |

**Proposed presets.** Preserve Low for compatibility. Test baked lighting and improved materials on Medium. Test richer shadows, reflections and occlusion on High. Reserve the most expensive lighting and particle effects for optional WebGPU Ultra. Consider Cinematic for captures only. Keep driving views sharp and honor reduced flashes.

- [x] Use AgX and the five HDR bloom profiles on High and Ultra. Keep the WebGL path.
- [x] Enable [directional cart shadows](docs/planning/night-shadow-pass.md#default-shadows) on High and Ultra in all six arenas.
- [x] Integrate local lighting, impact and scoring effects and the Checkout belt warning. See [wave evidence](docs/planning/review-evidence.md).
- [ ] Check motion, close flashes, steering comfort and branch graphics on matched routes. Compare first use, rematches and steady play separately.
- [ ] **Pass** at a steady 60 fps at 1080p on a named midrange PC with the recommended preset. Compare identical camera paths and full-room impacts across WebGL and WebGPU. Record the slowest 1% of frames, worst hitches and actual render resolution. Check first spills, repeated knockouts, respawns and rematches.
- [ ] **Keep Ultra** only if players can see the improvement while driving. Verify saved settings after restart and automatic recovery to WebGL if WebGPU is unavailable or fails. Ship shared improvements independently if Ultra needs more time.

#### Arena graphics sequence

The [arena queue](TASKS.md#arena-graphics-queue) records GFX-14 through GFX-20. Use the briefs below for comparisons. Review one arena at a time. Record the baseline before changing visuals. Keep one signature effect per arena. Test each optional detail separately and remove it if it hides play or costs too much.

**Tools and shared work**

1. Use [shader-skills](https://github.com/gokayfem/shader-skills) during development to write, check and optimize WebGL shaders. Use [glsl-studies](https://github.com/gokayfem/glsl-studies) to select visual references. Record the study, revision and license for any adapted code. Use existing Three.js functions and local shader code for the math. Match the WebGPU version in TSL.
2. Extend the installed [three.quarks](https://github.com/Alchemist0823/three.quarks) experiment in `src/effects/quarksKo.js`. Cap live particles by preset. Reuse batches and clear effects on rematch and arena change. Keep all effects local. Leave physics, scoring and network messages unchanged.
3. Reuse surface detail, wear, reflection and atmosphere controls as a second arena needs them. Share impact and skid triggers. Limit reactive lighting to Cart Rave, Night Shift and The Storerooms. Preserve AgX, cart colors, the frozen cart material traversal, CRT on every arena and VHS only in The Storerooms.

**Arena work** (paths start in `src/levels/` unless specified)

##### GFX-14 Cart Rave

Test three independent switches against the unchanged warehouse. Capture A, B, C and all three together on the same route.

- **A. Reactive vinyl.** Study diffraction, holographic surfaces and brushed metal. Add fine circular grooves with highlights that move with the camera. Test neon reflections and speaker finishes in `arena.js` and `classicRecord.js`.
- **B. Particles.** Use the existing knockout experiment for impact sparks and short bursts. Test bass-driven dust in light beams and occasional confetti. Check the first hit and simultaneous knockouts.
- **C. Light waves.** Study light scattering. Use local radial gradients and soft masks for subtle waves on strong beats. Preserve approved light levels, crowd silhouettes and distinct cart colors.

##### GFX-15 Night Shift

- **Living city.** Study procedural cities, window interiors and night reflections. Add depth to selected windows. Vary small groups slowly. Separate distant buildings with haze. Test animated signs and reflections on selected roof surfaces.
- Test distant moving aircraft lights, vent steam, wind-blown debris and rooftop dust. Keep both approaches to each ramp, landing zones and roof edges clear.
- Work in `nightShiftMaterials.js`, `nightShiftVisuals.js` and `nightShiftCityPlan.js`. Preserve ramp geometry.

##### GFX-16 The Storerooms

- **Aging fluorescent lights.** Study fluorescent lighting, worn plastic, surface flaws and analog interference. Vary fixture covers and brightness. Test slow changes on distant fixtures with matching reflections in waxed tiles. Add worn grout and packaging detail in `backroomsSupermarket.js`.
- Light dust beneath fixtures. Test loose paper, packaging fragments and rare electrical sparks. Avoid rapid flashes. Keep exits and ring-out lanes visible through the existing VHS effect.

##### GFX-17 Red Rock Rim

- **Skid dust.** Scale dust with wheel slip and speed on dusty ground. Use one wind direction for sand and distant dust. Test small rock fragments. Keep the crest, spire and fall route visible.
- Study sedimentary layers, erosion and heat distortion. Add fine sandstone grain, worn edges and mineral bands. Limit heat shimmer to distant scenery. Preserve approved formations in `slickrockArt.js`, `slickrockDivide.js` and `slickrockCacti.js`.

##### GFX-18 Sundial Station

- **Golden-hour atmosphere.** Study sunset gradients, light scattering and weathered metal. Vary paint and metal finishes. Test restrained sun-facing highlights and haze between the platform and distant scenery in `zanzibarPlatform.js` and `sundialArt.js`.
- Let dust catch sunlight. Test drifting particles and wind-blown debris. Preserve the existing sun direction and bright sky. Check every spawn for glare against the edge and carts.

##### GFX-19 The Last Checkout

- **Receipt storm.** Wyatt approved both art passes for local integration. See [GFX-19 checks](docs/planning/gfx19-integration.md). Keep the preview out of rotation. Test curling receipts on major impacts, drifting coupons, paper bags and small packaging fragments.
- Study paper, fabric, ink and halftone dots. Add cardboard fibers, print imperfections, painted storefronts, enamel signs and glass in `lastCheckout.js` and `lastCheckoutArt.js`. Preserve cream, teal, red and gold. Keep belt direction, seams and stationary tiles clear.

##### GFX-21 The Last Checkout visual parity

- [x] Complete the [local art waves and Shift Cup test](docs/planning/checkout-parity.md). Preserve the Solo preview and the existing campaign schedule.
- [ ] Review the moving belts and Final Sale on a second PC. Before scheduling a campaign round, give Checkout its own arena ID, schedule name and travel title. Keep it out of public rotation.

##### GFX-22 Checkout market and music

- [ ] Review register rebounds and basket contacts, corner reflections, GFX-25 market town, GFX-30 sky and flight, GFX-29 countryside, GFX-28 jets and paint, GFX-27 waves and GFX-26 music recovery, GFX-24 baskets and railway, and both tracks in the local Solo preview. Check [GFX-23 frame times](docs/planning/checkout-performance.md) on a second PC before campaign use.

##### Arena graphics checks

Proposed limits apply to the combined extra GPU time per frame against the same route with upgrades off. Measure them before adoption. The overall frame rate target still applies.

| Preset | Material detail | Ambient particles | Reflections | Atmosphere | Impact debris | Distortion | Extra GPU time |
|---|---|---|---|---|---|---|---|
| Low | Baked | Minimal | Static | Basic | Minimal | Off | 0.5 ms |
| Medium | Basic | Reduced | Approximate | Reduced | Limited | Off | 1 ms |
| High | Detailed | Full | Enhanced | Full | Full | Selective | 2 ms |
| Ultra | Full | Full | Enhanced | Full | Extended | Full | 3 ms |

1. Save matching before and after driving views. Compare all supported presets on WebGL and WebGPU. Check WebGL fallback for WebGPU-only options. Honor reduced flashes.
2. Run full four-cart matches with collisions, first spills, repeated knockouts, falls, respawns and a rematch. Check arena changes for lingering particles. Confirm carts, pickups, ramps and edges stay visible.
3. Record build, hardware, backend, preset, resolution, load time, GPU time, memory, slowest 1% and worst first-use stalls. Check 60 fps at 1080p on the recommended midrange preset. Run the build and applicable replay checks. Repeat earlier routes after shared changes.
4. Record evidence, retained effects, rejected variants and open human checks in the task row or linked brief. Separate self-review from independent review. Resolve regressions before advancing. Get Wyatt's decision on major visual changes.

**Estimated effort in hours.** Allow 3-5 for references, licenses and compatibility, 8-12 for shared Cart Rave prototypes, 12-18 for Cart Rave and Night Shift in sequence, 12-18 for The Storerooms and Red Rock Rim in sequence, 6-10 for Sundial Station, 6-10 for The Last Checkout and 8-12 for final checks. Total 55-85 hours including the local preview. Excludes the existing stall investigation and extra art revisions.

### 5 · Make Steam play effortless

- [x] Add Steady Camera, turn sensitivity and Sundial sight-line fixes. Check [Cart Rave impact angles, rival visibility and respawn](PLAYTEST.md#cam-02--rival-carts) on the Checkout Rush branch. Check the separate CAM-01 tuning and pose changes on their own build.
- [ ] Test spatial audio, sound obstruction, room reverb, surface-specific wheel sounds and music levels during collisions. Compare directional camera shake, controller rumble and secondary cart motion. Keep impact cues clear with shake and rumble disabled. These tests work with either renderer.

- [ ] From a clean install, teach steering, recovery and one ring-out in under a minute. Support keyboard and controller through every menu, including settings and exit.
- [ ] Test an invite with the game closed and again mid-session. Test room codes with Steam players. Test overlay, focus return, saved baskets, volume, resolution, remapping and reduced flashes.
- [ ] Run a private external test, then a larger Steam Playtest. Measure time to first match, match completion, rematches, disconnects and crashes. Test at twice the planned launch concurrency and record hosting cost.
- [ ] **Pass** when new groups can install, invite, play and rematch without developer coaching. Resolve reproducible crashes, lost saves, desyncs and stuck matches before release.

### 6 · Release and support

- [ ] Freeze features. Submit the release build for review with accurate store claims. Verify clean install, upgrade from beta, save compatibility, room version checks and the previous working build on a private branch.
- [ ] Rehearse a rollback with the server. Assign someone to monitor crashes, failed joins and server load. Prepare support contact, known issues and patch notes.
- [ ] Release 1.0 after approvals and timing requirements clear. Check real joins immediately, review failures at 24 hours and use the first week’s rematch data and feedback to choose the first update.

## Steam and trailer track · start alongside milestone 1

1. Complete Steamworks onboarding, payment and tax details. Budget $100 for the app fee. Allow at least a month for onboarding and check the actual earliest release date in Steamworks.
2. After the basket prototype, cut a gameplay teaser. Open tight on eggs trembling in a cart. Pull wide as a rival lines up the hit. Cut the music on impact. Let one egg land back in the winning cart. Use the gag as a staged trailer beat only if the game can produce it.
3. Prepare capsule art, real gameplay screenshots, description, supported features, hardware targets, content survey and asset licensing records. Submit the page early and allow time for revisions. Keep Coming Soon public for at least two weeks. Invite existing web players to wishlist and join scheduled tests.
4. Set a launch date after external testing establishes performance and hosting needs. Keep experimental features out of store promises until approved for release.
5. When the paid Steam game goes live, disable public access to the browser game. Verify that public game links no longer start a match. Confirm that private browser tests and Steam multiplayer still work.

## Free Steam wishlist campaign

Use the [Defilade research, sales scenarios and weekly test plan](docs/planning/steam-marketing.md) for this trial.

**MKT-01 · Start alongside STEAM-01.** Spend $0 on ads and paid placements. The Steam app fee is separate. Aim for the first 100 wishlists. Use this as a progress check, not a launch requirement. Wyatt approves public posts, creator messages and events.

1. **Start now.** Capture 15 vertical clips of real matches. Show a rooftop hit, a grocery spill or a last-second Blue Light win in the first two seconds. Keep each clip 8–20 seconds. Get permission before using voice reactions. Save clean copies for reuse. List 25 creators who play physics games with friends.
2. **When Coming Soon is public.** Test the Steam link from each profile. End clips with “Wishlist Cart Clash on Steam”. Add a wishlist link to the browser landing page, menu and match results. Keep rematches one click away. Use the browser game for public tests only until Steam launch.
3. **Run a four-week trial.** Each week, share five clips across TikTok, YouTube Shorts and Instagram Reels. Share one or two posts in communities that allow promotion. Invite creators in small batches with a personal note, one clip and a play link. Host one multiplayer session each week to capture new footage.
4. **Check results every week.** Use [Steam UTM links](https://partner.steamgames.com/doc/marketing/utm_analytics) to identify the source and clip. For example, append `?utm_source=youtube&utm_campaign=roof_hit` to the store URL. Record visits and wishlist additions by link. Record total wishlist growth separately because some visits cannot be attributed. Repeat clips that bring wishlists. If views bring few visits, test the link and closing message. If visits bring few wishlists, review the trailer and store page.
5. **After four weeks.** Compare results by channel and clip. Keep the best performers and set the next target. Review suitable Steam festivals. Consider Next Fest if Wyatt approves a demo and external players have tested it.

[Steam Direct](https://partner.steamgames.com/steamdirect) · [Steam build uploads](https://partner.steamgames.com/doc/sdk/uploading) · [Steam Playtest](https://partner.steamgames.com/doc/features/playtest) · [Three.js renderer migration](https://threejs.org/manual/pages/webgpurenderer)
