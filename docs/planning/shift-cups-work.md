# Campaign · Development work order

[Steam roadmap](../../ROADMAP.md#solo-campaign) · [Task board](../../TASKS.md#solo-campaign-queue) · [Design](shift-cups.md) · [Cast](shift-cups-cast.md) · [Story and sound](shift-cups-production.md) · [Chapter 1 playtests](../../PLAYTEST.md#h--shift-cups)

**CAMP-01 through CAMP-05 and CUSTOM-01 are together on `cart-clash`.** Test [Produce Problems](../../src/progression/README.md) in the [Windows build](windows-playtest.md). Wyatt reviews the first chapter before work starts on Chapters 2–6.

## Chapter 1 rework

Run one wave at a time. Playtest each wave before combining changes. Codex checks the build and tests. Wyatt reviews character acting, pacing and difficulty. Keep independent review separate. Finish Chapter 1 before CAMP-06. Keep the [screenplay](produce-problems-screenplay.md) in sync.

### CH1-W1

**Character continuity.** Kevin wears the current paint from Match 1, even after a skip. Each finish ahead of him adds pattern, glasses, basket and expressions in order. Preserve his name and scoring color. Update reactions and the stamp hint. Keep Identity Theft at two finishes ahead, including retries. Check old saves, changed outfits and one-time grants. Replace the fixed movie with the customized reflection scene when producing Identity Theft.

Pin the Sundial Station brochure by the locker. Show Gary and Dennis together after Match 2. Keep Dennis through unsuccessful qualification attempts. Reset the safety sign when Gary discovers the loss. Give Gary a separate trophy after victory. Keep championship and arcade flags independent. Check these states after reload.

**Local checkpoint · Codex self-review.** Changed shiftCups, cupMemories, staff, breakRoomScreen, breakRoom, breakRoomDrive and associated tests. Used the Scene 4 render for gary-dennis.webp. The counter changes from 31 to zero on the first Gary start. The sixth trophy uses Gary wins. No save format or championship changes. Build index-BYXKj2dH.js passed. The first unit run failed a shatter assertion and timed out in the Git hook test. All 3,756 passed with eight workers. Staged Chrome Free Drive view in `.diag-captures/ch1w1/drive.png`. Wyatt checks [Session H](../../PLAYTEST.md#h--shift-cups) before W2. Independent review and the customized Identity Theft scene remain open.

### CH1-W2

**Rival personalities.** Karen briefly targets whoever knocked her out and files a complaint. Kevin shadows the player and attempts show-off hops. Wayne holds corners and waits near edges. Allow mistakes and lost scoring opportunities. Use normal rules and physics. Check that players can identify each rival without labels and that grudges end.

Scatter papers, energy drinks, parcels or soup cans, and Gary’s bananas on knockouts. Keep scoring pickups distinct. Show Karen crossing off her clipboard in first, Kevin celebrating for two in second and taking off his glasses in fourth. Check the driving view, reduced motion, bot replays and frame times.

**Local checkpoint · Codex self-review.** Cup-only flags in roundLifecycle and cupRivals drive target selection in simulation, the hop in cartOrchestration and KO attribution in gameFlow. Karen has 7.5 seconds from a credited knockout. Kevin offsets his target and can hop after 6.5 seconds without a hop. Wayne slows near the inside of a corner. Delivery, zone targeting and sudden death keep priority. No save, protocol or score changes. cupDebris, cartShatter and garyRound scatter non-scoring props. podiumStage uses actual placements and moves stage copies only.

**Evidence.** Worktree based on e450018d. Chrome Storerooms Classic with scripted steering and a staged Cup roster, not a completed campaign playtest. In the main checkout see `.diag-captures/ch1w2/`. Before and after AI verification matched base.ccr (ordinary Solo, 600 steps) and old.ccr (old roster run, 1,200 steps without new rival flags). The new trial.ccr (1,800 steps) and full.ccr (8,984 steps through podium) matched with no first difference. The full run recorded 31 grudge, 41 shadow and 123 guard targets. Four Kevin hops coincided with shadowing. Check driver.png and staged win.png, loss.png and props.png. Regression fixtures passed at 200 and 600 steps. Build and 3,871 tests passed after fixing the fractional shatter deadline and rerunning local server tests outside the sandbox. Wyatt checks [Session H](../../PLAYTEST.md#h--shift-cups), including readability, difficulty, Gary’s final fall and live objective play. Independent review and physical hardware comparisons remain open.

**Knockout art revision.** Wyatt rejected the simple debris. Reuse Kevin’s sponsor cans and Wayne’s taped cartons from cupCast and regular 4011 fruit from displayBananas. Keep Dennis out of the effect. Karen’s new complaintForm uses a curled sheet, folded corner and a two-sided FILED stamp. cupDebris prepares models at round start in roundLifecycle. cartShatter releases the copies on respawn. entities releases the originals when the carts leave. Reduced motion limits each burst to two props. No scoring or driving changes. See models.png and form-passes.png in the same capture folder. Check the effect near a pit with other carts in view.

### CH1-W3

**Living Break Room.** Park all three rivals with idle actions. Keep Kevin’s spot consistent for his absence in Chapter 4. Start with Dennis on display. After matches 1–4 show Kevin’s copied look and Karen’s papers, the shared portrait, Wayne’s souvenirs, then a growing complaint pile and Kevin watching refreshments. After the disappearance remove Dennis. After Gary add damage, the missing poster and a sunglasses carton in the fridge.

Improve turning and hopping in Free Drive. Let the player scatter papers, bump soup cans and reveal the carton. Offer Next Match and Break Room from results. Check both routes, individual retries, accessible stations and repeat visits.

**Local Wave 3 checkpoint.** Codex changed breakRoom, displayBananas, breakRoomDrive, breakRoomView, breakRoomScreen, its CSS and cupScreen. Room interactions reset when the player parks. They do not change saved results. Standings keep the existing retry and reward flow. Next Match selects the next available round. Break Room returns to the room.

Codex self-review covered staged desktop and portrait views, including the Free Drive camera. See the local Wave 3 worktree under `.diag-captures/room/`. The build and QA passed with 3,883 tests and replay checks. Tests cover the hop, both prop types, fridge, story states and both standings actions. Wyatt checks the live sequence in Session H. Independent review remains open.

**Room art.** Codex built the station canopy in blockout, shaped the cabinets and clock, stocked the shelves and added machine details. The paint pass adds a floor texture with baked light and contact shadows. The final pass sharpens the skyline, flattens stacked forms and masks the exterior on tall screens. Changes stay in breakRoom.js and breakRoomView.js. The driving limits, menu and story triggers stay the same. Codex self-review used staged before and after views, Free Drive and a 390 × 844 viewport. Local pass captures are in `.diag-captures/room/`. QA passed 3,883 tests. The build and 31 room tests passed again after the portrait fix. Live visual review and a midrange performance check remain open.

### CH1-W4

**Match progression.** Keep Storerooms Classic, Storerooms Blue Light Special, Cart Rave Checkout Rush and Night Shift Classic. Teach pits, hop, drift and boost in Match 1. Show theft value and banking in Match 3. Test with a first-time player. Recheck bot falls and stalls with an active player.

Prototype Staff Refreshments as a Cup-only variation of Storerooms Blue Light Special. Try produce lighting, banana shipments, Gary supervising and a more intense final 30 seconds. Kevin watches Dennis in the intro. Keep the disappearance once, after top-two qualification. Preserve 10/7/4/1 points, retries and five stamps. Compare clarity and balance with Match 2. Leave Checkout Rush expansion under MODE-02.

### CH1-W5

**Gary fight.** Use the east produce aisle. Match normal driving speed. Align body size and collision at 1.32, 1.56 and 1.82. Show changes in engine. Use sound, brief impact pauses and visible damage. Give hints after missed openings.

1. Employee Orientation. Gary pursues, boosts, rams and throws while moving. A return stuns him for a charged hit. He straightens his tie.
2. Management Intervention. Lead the target and spread throws. Break crates on hits. Gary tries to repair one.
3. Hostile Work Environment. Drop the clipboard, crack the glasses, loosen the tie and scatter bananas. Add vent bursts, frantic charges and shouted policy. Allow knockouts.

Check counter clarity and pace separately. Test skilled positioning, checkpoint retries, uninterrupted wins and banana knockouts. Check reduced motion, collisions, replay results and difficulty before chapter review.

**Local build, December 21, 2026. Review.** Claude rebuilt the three phases.

- Phase 1: a returned banana or a dodged charge opens Gary to a solid hit. Easy and Medium need two, Hard three.
- Phase 2: a returned banana or a fast hit breaks a crate. He tries to restock once.
- Phase 3: the first vent burst makes him vulnerable. His own vents can daze him.
- Hints wait for missed chances. Body, ride height and collision change size together.

Simulated fights with crude drivers won between 1 and 7 of 16 on each setting. Treat difficulty as unproven until a person plays. Staged frames of all three phases were checked from the driving camera in a software renderer. The fight still uses the whole store floor. The east produce aisle is open. New barks are temporary.

**Third pass, December 22, 2026. Review.** Wyatt called the first build janky, then “very AI”. This pass supersedes the notes above where they differ.

- Gary chooses by range, temper and how long he has repeated himself. A returned banana or broken crate usually brings a charge.
- A missed banana lands and stays as a peel. See the fourth pass below.
- He stops to gloat after a hit. A solid ram counts then.
- Medium now needs three hits in phase 1.
- The raised banana, body lean, crooked tie and spreading frost are the warnings. Floor lanes, rings, stars, meters and the restock line are gone.
- Steering and braking are smoother. Routine hits no longer freeze the picture. Scene changes fade, and Gary’s result skips the replay and podium.
- Wyatt liked this pass better. Gary now wears the same green in the fight as in the scenes, and throws the scene banana with a store sticker.
- The east lane is now the produce aisle: painted floor, two PRODUCE signs, lamps and ten light fruit crates. Either cart bursts a crate without slowing. It is dressing only and leaves with Gary’s cart. The rest of the Storerooms floor stays open.

Fourth pass, December 22. Wyatt kept the aisle, but found the crate breaks below the game’s standard, peels harmless and thrown bananas easy to ignore. He wants the fight to teach itself, with written hints optional.

- One rule for both carts: a banana or a peel spins you out. The player slides on without steering, then Gary charges. The charge starts after the wheel comes back.
- Gary shrugs off any ram in phase 1 until something trips him. The player bounces off.
- His first throws float, so driving at him returns one. Later throws lead a moving player. Leaning on him no longer cancels every throw.
- Peels last 30 seconds, eight at a time. He drops one behind him when chased from phase 2, and drops the throw when rammed mid wind-up. He steers around peels except when charging.
- While open he spins, sheds fruit or smokes at the wheels.
- **BOSS HINTS** in Settings and the pause menu turns off written tips and direction arrows. It starts on. Tips now wait longer. His spoken lines stay.
- Crates break into their own boards, which snap, tumble and settle. Fruit rolls, falls down shafts and bursts under wheels. A player hit adds a short pause and vibration.

Peels and gloating are additions to the plan for Wyatt to accept or cut. Crude simulated drivers fell more often than they won. Difficulty needs a person.

## Start here

For writing, use the [story reference](shift-cups-story.md) and its [continuity questions](shift-cups-story.md#continuity-before-scripting). Use the [local rival profiles](shift-cups-cast.md) to write the Chapter 1 screenplay. Historical prototype notes below describe earlier builds.

1. Read the [26 decisions](shift-cups.md#the-26-decisions). Check [current assignments](../../TASKS.md#next) and the actual branch. The first campaign implementation task is [CAMP-01](#camp-01). The first player milestone is the complete **Produce Problems** chapter.
2. Review the first cast, employee room, qualification, Gary’s encounter and the skippable scenes. Check the locker, stamps and permanent rewards in CUSTOM-01. Follow MODE-01 and MODE-02 checks before expanding modes. Leave Quickplay Classic. Keep The Last Checkout local.
3. Use one active assignment per session. Codex owns implementation, test automation and self-review. Wyatt owns game feel, character approvals, final recordings, music and release. Track independent review separately.
4. Use the [work guide](../guides/work-cycle.md) and [control flow](../reference/control-flow.md). When behavior changes, follow the [replay guide](../guides/replays.md). Keep real scoring and multiplayer tests. Check camera, art and effects from the driving view.
5. Save build, branch, chapter, match, difficulty, device, result and evidence against the same ID. Keep failed checks open. Leave story spoilers out of public claims.

### Integration snapshot

The table records the original planning baseline. The [Windows report](windows-playtest.md) covers the merged camera, Checkout Rush replay, locker and chapter. The Last Checkout still requires the development preview.

| Work | Available at planning time | Dependency |
|---|---|---|
| Base · `cart-clash` at `0a7660e7` | Classic, local Blue Light Special, round events, cart reactions and customization. No Cup runner. | Preserve current unlocks, cart rendering and ordinary matches. See [progression](../../src/progression/README.md). |
| MODE-02 · `codex/checkout-rush` at `6eb73f9b` | Cart Rave Solo prototype. Branch reports bot replay difference at step 40. | Review bots, controller view, sound and scores. Resolve coverage for the [draft schedule](shift-cups.md#qualification-and-attempts). Friends and other arenas remain separate tests. |
| CINE-06 · `codex/camera-feel` at `63d059ba` | Openings, impacts, podium, replay, falls and results on a separate branch. | Reconcile with CAM-01. Check camera ownership, skips, return of control and rematches before reusing scenes. |
| ARENA-06 | The Last Checkout has a local preview. Test Arena covers port testing only. | Prove the three modes and moving belts on the real map. Do not enable public rotation through campaign work. |

## First playable chapter

**Produce Problems** starts with the delivery box and ends with Gary’s defeat. Use the actual player cart, Karen, Kevin and Wayne. Reach the break room, play five regular matches with both trips away, recover a lost standing, challenge Gary, retry a phase, earn a stamp and reload. Use temporary sound and models as needed for early tests. Show remaining temporary assets in the review notes.

Build the rules, then the small set of actors and spaces this route needs. CAMP-04 proves the playable encounter. CAMP-05 supplies the directed version. CUSTOM-01 proves its rewards. Get a complete chapter in front of Wyatt before multiplying the work across Chapters 2–6.

### CAMP-01

**Championship rules, difficulty and saves.** Start with [the existing result path](../../src/progression/README.md#follow-a-result). Keep chapter logic independent of the renderer. Record the accepted result for each of five matches and track boss state separately.

- [x] Pass a four-cart three-mode Cup with the 10/7/4/1 table. Test qualification in second and failure in third. Test a tie at the boundary and a changed cart slot.
- [x] Retry a single match. Replace all four places only on a better player finish. Keep the previous result on a tie or lower finish. Never add a sixth result. Ignore duplicate deliveries. Test an interrupted write.
- [x] Restore regular matches, rival memories and difficulty. Change difficulty between matches. Reenter ordinary Solo, Friends and Test Drive without leaking Cup state.
- [x] Read old Cup saves and restore boss checkpoints and stamps. See [CAMP-04](#camp-04).
- [ ] Check the [local route](../../PLAYTEST.md#h--shift-cups) with a physical controller. Verify permanent rewards in CUSTOM-01.

**Local proof · December 19, 2026.** Branch `codex/camp01` includes the Cart Rave Solo Checkout Rush prototype at `6eb73f9b`. One full Chrome match reached the receipt. Five accelerated matches with controlled scores put the player third on 23. Winning a replay of match 1 moved the player to second on 32. The four carts still shared 110 points. A reload restored qualification. The original Solo arena and difficulty returned. Two local Friends clients entered a match. Test Drive had one cart. See [the tests](../../tests/progression/) and [result flow](../../src/progression/README.md#follow-a-result).

**Codex self-review.** A second agent reviewed the implementation. Tests now cover stale windows, duplicate results, storage recovery and changes to the active difficulty. The existing MODE-02 bot replay difference at step 40 remains open. Keep independent gameplay review separate.

### CAMP-02

**Characters and memories.** Use [the cast guide](shift-cups-cast.md) and CAMP-01 identities. Start with the player, Karen, Kevin, Wayne and Gary. Include Derg’s quiet background appearance. Use the same approach to add remaining actors with their chapters.

- [x] Use Karen, Kevin and Wayne in all five matches. Assign three existing bot profiles. Remember standings and retries across reloads. Show a text reaction on the schedule.
- [x] Inspect all five [accessory models](../../src/carts/cupCast.js) from the front, side and rear. Check four carts, reduced motion, reactions and falls. Keep rival physics standard.
- [x] Replay a result deliberately, then send the same result twice. Karen remembers real incidents once. Kevin’s imitation survives a restart. Check rivals after a change of player appearance.
- [ ] Wyatt reviews readability and personality at driving speed and in scenes. The fallback wire basket can partly cover Kevin’s rear decal.

**Second model pass · December 19, 2026.** Each custom frame replaces the stock glasses. [Face animation](../../src/carts/cartFace.js) drives the frames. Kevin switches to the player’s frames at imitation step three. Karen now carries a red **TAKE A NUMBER** dispenser, ticket 001, her binder and coffee. Kevin has detailed cans and a trophy. Wayne has taped and labeled parcels with a scanner in its cradle. Gary has three rows of bananas in a crate, a separate gold rim and a black tie with a banana clip. Check front, side and rear views. [Cart tests](../../tests/carts/cupCast.test.js) check both cart bodies and the dispenser at each cargo level. Chrome checks covered expressions, a forced fall and respawn. The player’s rear tag stays readable with bloom.

**Local proof · December 19, 2026.** Chrome showed all four rigs in The Storerooms. A controlled hit and fall produced one complaint. Karen returned with her accessories. An accelerated podium and reload preserved the complaint and Kevin’s paint through a Blue Light boost. A separate version 1 save with five wins over Kevin loaded in Checkout Rush. He matched green paint, Bolt, green mirror glasses and Jackpot. All four labels stayed distinct. Tests cover Kevin’s expression, old saves, retries and duplicate credit. Existing bot profiles still drive these rivals.

### CAMP-03

**Employee break room.** Use the [four objects](shift-cups.md#employee-break-room) with current progress. Keep the machine locked until the championship win.

- [x] Reach all four stations with simulated controller input and mouse. Activate without waiting for camera travel. Enter and leave free drive. Return to the same focus.
- [x] Knock down five trophies, park and confirm the trophies and save return intact. Check the empty room, a one-match save, a qualified save, window cameo, coffee spills and miniature Gary.
- [ ] Wyatt checks physical controller navigation and comfort. Revisit room evolution, the other attendant scenes and the mandatory finale and beach epilogue with CAMP-06 and CAMP-07. The arcade stays locked until the championship win. CUSTOM-01 supplies the Directory.

**Local proof · December 19, 2026.** [Room controls and save behavior](../../src/progression/README.md#characters-and-room). Chrome at 1366×768, 960×540, 844×390 and 390×844. A simulated pad reached the locker, schedule, clock and arcade with reduced motion. An 18,000-step prop check used five trophies and 32 loose cups. Codex self-review and a separate code review found and fixed Kevin’s boost color, startup focus, late cart loads and room cleanup. Independent playtest remains open.

### CAMP-04

**Produce Problems gameplay.** Integrate CAMP-01–03 and the required mode coverage. Start from the punch clock. Test both home and away transitions before adding the final edit.

- [x] Play five actual matches with the same rivals. Verify top-two entry and correction of a failed qualification. Take no points from a cutscene.
- [x] Teach a banana redirect, break produce armor, survive refrigeration and force Gary out. Save a phase, lose, resume and win. Also prove a clean victory. Check dialogue counters and challenge credit.
- [ ] Wyatt checks the cues, recovery time, difficulty and controller feel. Independent playtest remains open.

**Rules.** The [fight](../../src/modes/garyFight.js) uses the existing 150-second clock in The Storerooms. The [host](../../src/modes/garyRound.js) controls two carts. The other slots stay disabled. [The save](../../src/progression/shiftCups.js) tracks attempts, wins, losses, checkpoints and two stamps separately from the table. A quit keeps the saved phase. A win from phase 2 or 3 cannot earn the no-retry stamp. Restart from phase 1 and win in one fight for a fresh chance. A banana knockout can earn the other stamp from any checkpoint. Both work at any difficulty.

**Local proof · December 19, 2026.** A Chrome run with controlled scores and falls covered five results, a loss, reload, phase 2 retry, victory without a clean stamp and a fresh attempt with both stamps. The transformation stopped the match clock. During separate timed matches, an old Solo arena load overrode three scheduled arenas. The result guard correctly rejected these finishes. [The regression test](../../tests/orchestration/bootstrapIdleWarm.test.js) reproduced the late load. Play now cancels pending previews and owns the arena through travel.

**Timed retest.** Chrome ran each 150-second match on Part-Time with Karen, Kevin and Wayne. The five profiles had Sundial Station selected for ordinary Solo. Matches 2 through 5 started with earlier results in the save. Each run skipped travel early, loaded the correct arena and saved a real finish. The score totals for the player were 17, 8, 0, 0 and 0. The separate accelerated route used one profile for the full schedule. See [CAMP-01](#camp-01) for a qualification change on retry.

**Full-Time test and Codex self-review.** A separate Chrome run on High used a qualified version 1 save. Timed keyboard input returned four bananas, broke both crates and escaped the blue ring. The last return knocked Gary off the floor. The test read the positions to time the keys. It made no changes to the fight state or score. Both stamps appeared once. Ordinary Solo restored four carts and removed Gary’s display. A second code pass checked pause restart, checkpoint recovery and cart cleanup. Local QA passed 3,394 tests plus Classic (200 steps), host (600) and Blue Light (9,000) replay checks. The existing MODE-02 difference is outside these recordings.

### CAMP-05

**Cinematics, voice and sound.** Produce the [opening, travel and Gary scenes](shift-cups-production.md) for CAMP-04. Extend the same checks to each later chapter. Wyatt supplies the final performances and tracks as each brief is ready.

- [x] Compare a first watch, a repeat, an early skip during loading and a late skip. Verify the resulting match and reward count.
- [ ] Review focus, camera cuts and sound with a physical controller during a slow load.
- [x] Replace a temporary line without rebuilding the scene. Check subtitles, animation timing, reduced flashes, mute and loading pauses.
- [ ] Wyatt checks speakers, controller timing and the edit. Replace the temporary voices and music before release. Keep the final audio inventory and credits current.

**Local proof · December 19, 2026.** [Scenes](../../src/ui/cupScene.js) use the live cart designs on the [loading dock](../../src/levels/cupDock.js). The [shot list](../../src/ui/cupShots.js) varies with rank, losses, complaints, imitation and retries. The attendant appears without a name. Chrome covered keyboard, simulated controller, landscape and portrait, reduced motion, a slow first frame and mute. A longer replacement take extended its shot. The [recording sheet](produce-problems-audio.md) lists 15 temporary local voices and the music briefs. No final performances or tracks are included.

**Chapter 1 preview · December 19, 2026.** Local file in the main checkout at `.diag-captures/camp04-05/.diag-captures/Cart-Clash-Produce-Problems.mp4`. This edit uses 25 shots from `ee2f63e1`, 13 of the temporary lines and a separate temporary stereo score. Titles identify the first, fifth and tenth losses. Includes the ending. The game does not play this montage. Codex checked all 2,223 frames by decoding the file and sampled seven playback positions in Chrome. Audio and video both run 74.1 seconds at 1080p and 30 frames per second.

**Cinematic review remains open.** Wyatt wants stronger acting, camera work, lighting and environments. In the first edit, the loss scenes at 0:47, 0:52 and 0:54 keep nearly the same framing and grin. At 0:29 Kevin already has the player’s paint and glasses when his line starts. Show him copying the player before he complains. See the [staging proposals](shift-cups-production.md#chapter-1-staging-proposals).

**[After Hours](shift-cups-production.md#after-hours) · Codex self-review.** The local folder `.diag-captures/custom01/.diag-captures/` in the main checkout contains `Cart-Clash-After-Hours.mp4` and `After-Hours-source.zip`. The archive includes the scene, audio, export instructions and playback check. It uses game assets from `ee2f63e1`. A separate Three.js render uses Gary, a new produce aisle, moving lights, seven shots, facial animation, a loose tie and the unnamed attendant. GARY_004 is temporary. Both tracks run 20 seconds. FFmpeg decoded 480 frames at 1920 × 1080 and 24 frames per second with stereo audio. Chrome played the file and sought to seven positions. Codex reviewed frames from all shots. Wyatt liked the test. Real-time performance, skip, repeats, controller, reduced motion and speaker checks remain open for an adaptation. The playable game still uses its original scenes.

#### Identity Theft

**Kevin film test · December 19, 2026.** The local folder `.diag-captures/kevin-film/.diag-captures/` in the main checkout contains the 1080p master `Cart-Clash-Identity-Theft.mp4`, a compact 720p cut `identity-theft.mp4` and `Identity-Theft-source.zip`. Use the game assets at `ff15e52b`. The source archive includes a shot list, separate voice and sound tracks, temporary takes, the Three.js stage, the export scripts and the playback check.

The result board shows the player finishing ahead of Kevin. The loading door reflects both carts. Kevin copies two visor adjustments, lowers his microphone and delivers [the accusation](shift-cups-cast.md#kevin). The red attendant crosses behind the last imitation. Both edits use pink paint, a fixed outfit, English subtitles and temporary Microsoft Zira Desktop speech. Replace the voice before release. The cue starts at 10.42 seconds. The accusation starts at 14.04 seconds. Leave the player silent.

**Codex self-review.** FFmpeg decoded all 432 frames in each cut. Each file runs 18 seconds at 24 frames per second with stereo audio at 48 kHz. Chrome played both files and sought to 12 positions in each. The compact version played to the end. A frame comparison found no repeated frames. Codex checked the reflection, wheel contact, microphone, reaction, last imitation, sound and all 16 files in the archive. The compact file measures 8,495,765 bytes. The separate render reached 524 draw calls in the sampled frames. It has no real-time performance result.

**In the game.** [CUSTOM-01](#custom-01) plays the 720p cut when Kevin first awards the Identity Theft stamp. The packaged test used a simulated reward to check local file playback and the skip button. Check the actual finish, saved award, replay and volume with a controller. Wyatt reviews the cut and records Kevin’s line.

### CUSTOM-01

**Customize, Employee Directory, rewards and lobby.** Start with one rival, one boss, existing saves and a new profile. Use [the reward plan](shift-cups.md#customize-and-the-employee-directory). Add the remaining entries with their chapters.

**Local review · December 20, 2026.** Chapter 1 has four fixed employees, five stamps and ten parts. My Cart supports locked previews and one equipped look. The locker has separate Wheels and Grips tabs. Parts holds employee items. The [locker checks](../../PLAYTEST.md#locker-checks--custom-01) cover these features. Friends sends a validated cosmetic selection. The roster keeps the seat marks and adds animated portraits. More chapters and larger lobby scenes remain open.

**December 20 feedback · Codex self-review.** The menu keeps the Solo trial selector on the help line. Wyatt will test the rules. [Hot Rod, Heart Rush and The Last Apple](../../src/carts/cartPatternConfig.js) use three original [AI-generated prints](../../public/brand/patterns/) and [animated foil](../../src/carts/cartPatterns.js). They keep the `chevron`, `starburst` and `barcode` keys. Wheels and Grips use the [12 sunglasses colors](../../shared/uniform.js) in the same order. Each part has a separate Stock control. Existing finish keys still work.

Sweet Tooth and Rocket Fuel use staggered loads. Got Milk? keeps `splash-pack`. Alien Abduction keeps `triple-scoop`. Each model has 12 distinct moving props, a base layer, vertex colors and two clips, Idle and Knockout. See the [registry](../../shared/baskets.js), [unlock goals](shift-cups.md#basket-collections), [locker](../../src/ui/employeeLocker.js) and [basket tests](../../tests/basketIntegration.test.js).

Build and QA passed on `codex/locker-feedback` with 3,727 tests and replay checks. Chrome checked 1440 × 900, 1280 × 720, 390 × 844, 320 × 640 and 844 × 390. A new profile had 11 locked baskets. A profile from before basket unlocks kept Jackpot and the original eight. The outfit survived a reload. Stock worked for each part, including in landscape. Sampled model vertices cleared the cart walls. A bot caused an early spill during the first driving check. With the other carts parked across the arena, Solo on Cart Rave showed 4, 8 and 12 moving items in each basket, then zero after a test spill. Check Friends, controllers and the art with Wyatt. Independent review stays open.

**Codex self-review on `codex/custom01`.** Build, type check and 581 focused tests passed. In Chrome at 1440 × 900 and 390 × 844, a clean profile started with Groceries. A pre-locker profile kept eight baskets and the selected Jackpot. Locked parts could not be saved or equipped. A saved combination of Karen’s glasses and Gary’s tie survived switching to Gary and back. Three simulated Cup results unlocked Kevin, triggered his scene, then gave no duplicate reward. Skip and the static reduced-motion line both returned control. Check physical controllers and two PCs separately.

**Identity Theft.** Kevin’s first Identity Theft stamp starts the [18-second game cut](../../public/cinematics/identity-theft.mp4) after results. The player can skip it. Missing media and reduced motion use Kevin’s line with a Continue button. This internal test uses fixed pink paint, English captions and one temporary audio mix. Replace the voice and clear the audio before release. The 1080p master, shot source and separate audio tracks are local in `.diag-captures/kevin-film/.diag-captures/`.

**Approved [Chapter 1 time card](shift-cups.md#chapter-1-time-card).** Verify all five names, conditions and pairs of parts. Test Identity Theft on Kevin’s first copied paint job, then again after a change of player paint. His first loss alone unlocks his full look. The later qualifying finish earns his parts and triggers the accusation. For Stock Transfer, keep the home and away results in either order, including on retries.

**[Basket goals](shift-cups.md#basket-collections) and [custom paint after three rounds](shift-cups.md#existing-unlocks).** [Lifetime progress](../../src/stores/unlockStore.js) already records [event totals](../../src/progression/eventIds.js) for wins, completed rounds, spills caused, knockouts and SAVAGE combos. Test Solo, regular Cups and both host and guest in Friends. For Jackpot, check all three totals independently. For Claw Machine, [knockout events](../../src/scoring/koReactors.js) identify the victim. Track distinct opponents during one round. Test repeat hits on one opponent and a round restart. The current lifetime knockout count alone cannot prove this condition.

**Reward timing before implementation · Codex self-review.** Wyatt confirmed all six changes to glasses and patterns. The local script `.diag-captures/check-rewards.mjs` on `codex/custom01` fed 50 synthetic rounds to each of four profiles in isolated Chrome storage with developer unlocks off. It used the current knockout and round events and unlock store. It checked the approved goals against those totals separately. These examples do not measure how fast people play or verify multiplayer credit.

| Test history | Previous requirements | Approved requirements |
|---|---|---|
| One bot knockout, one spill caused and a positive score per round. Win every fourth round. | Orbit, Pearl and Obsidian arrive on round 10. Diamond arrives at 15, the approved Desert Loot goal. Custom paint takes 40 rounds. | Paint at 3, Pearl at 5, Orbit at 6, Obsidian at 10. Desert Loot at 15, Diamond at 30 for a new player. |
| Same events against human opponents. No ties. | Diamond, Purple, Red and Storm stay locked through round 50. | Red at 16, Jackpot at 28, Diamond at 30, Purple at 35 and Storm at 48. |
| No points, knockouts or wins | Obsidian at 10. Paint stays locked. | Paint at 3, including three straight losses. |
| Win each round in Sudden Death | Red at 3 and Storm at 5. | Red at 1 and Storm at 3. |

Before implementation, check the [round result path](../../src/orchestration/roundLifecycle.js). Boss encounters bypass ordinary podium credit. Keep boss progress separate. Check a guest’s actual spills, combo and knockout totals against the host record. Verify alternate goals on both sides of the threshold. Award each item once when both routes finish together.

**Save checks for Chapter 1**

- [ ] Load [old Cup results](../../src/progression/README.md#saves). Use [rival history](../../src/progression/cupMemories.js) to check who finished behind the player. Use Gary’s win count for his full look. Restore the rewards for each saved stamp. Never grant the same item twice.
- [ ] Check Karen’s knockout and finish in one completed match. The old save stores totals for complaints and finishes separately. Those totals alone cannot prove that both happened in the same match. Check a knockout in one match and a better finish in another.
- [ ] Replay a match without improving the stored result. Check rewards against the actual finish. Keep the prior championship result. Check a quit, a duplicate receipt and a reload.
- [ ] Beat Gary from phase 2 without a banana knockout. Check that the player can select Gary with no stamps. Earn his stamps in separate fights and check that the parts persist.
- [ ] Switch from a custom cart to Gary and back. Verify that Gary stays in his fixed outfit and the player’s cart keeps its previous appearance. Check that selecting Gary grants no separate items.

**Collection and lobby checks**

- [ ] Preview a locked tie and glasses together. Show the selected item’s goal beside the cart. Verify that preview cannot change the equipped cart or save unowned parts. Earn both, equip them and verify both after a restart. Check that the locker, staff board and time card reveal nothing about Derg before discovery.
- [ ] Start a clean profile with Groceries. Earn a basket across modes. Reload and verify the grant. Load an existing profile with all eight baskets and a non-default selection. Keep all eight available and preserve the selection. Check for existing save data before the first visit creates defaults.
- [ ] Earn each rival’s one stamp and both boss stamps. Verify exactly five different stamps in Chapter 1. Later chapters can award Karen and Kevin new stamps without unlocking the same employee twice.
- [ ] Preview and equip components and full looks. Restore a saved selection. Check all 15 profiles at completion. Keep Derg completely redacted until discovery. Retain current items and an accessible starter basket.
- [ ] Test clean and migrated saves, repeated grants, legitimate locked states, late join and rematch. Check four Garys and paired interactions. Keep cart dimensions, neon identity and gameplay consistent. A lobby animation must never delay Ready.

**Chapter review.** Record [session H](../../PLAYTEST.md#h--shift-cups) on the integrated build. Check clarity, humor, pacing, control, resume and one reward. Use the result to adjust repeated work before expanding.

## Finish the campaign

### CAMP-06

**Chapters 2–6.** Repeat the chapter review for each row. Expand the cast, encounters, travel, music briefs, home and away schedules and challenge list together. Each chapter needs five regular matches, one boss, five attainable stamps and one clue. Check past rivals and unlocks after every return.

| Chapter | Prove in play |
|---|---|
| Night Shift | Greg’s ambush, readable searchlights, Earl’s lockdown and the red vehicle footage. |
| Red Rock Rim | Rusty’s charges, Deborah’s exposed sides, escaping freight and the 1998 reference. |
| Sundial Station | VERA-9’s territorial tactics, Chudwick’s eclipse and the tracker. Check glare with reduced flashes. |
| Cart Rave | Steve’s reckless combos, the price countdown and speaker counters with sound off. Keep the distorted call audible with music on. |
| The Last Checkout | Doris’s timing and secret, conveyor direction, Auditor errors, championship trophy and transition into Closing Time. |

### CAMP-07

**Mandatory finale and credits.** Use the [parking lot encounter](shift-cups-story.md#closing-time). Keep Derg’s identity hidden until the reveal.

- [ ] Defeat the Auditor with zero, 23, 24 and 30 stamps. Verify the parking lot encounter always follows. Test skip and resume. Check redaction before discovery and never demand a second championship.
- [ ] Play four phases. Finish with a normal Classic duel. Verify the coffee, open gate, wider world, beach, resignation denial, credits and final sip. Test a loss and restart during the finale.

### CAMP-08

**Mastery and Endless Shift.** Test the [stamp card](shift-cups.md#employee-rewards-program) and [arcade machine](shift-cups.md#endless-shift) together.

- [ ] Verify 30 distinct chapter challenges across the three difficulties. Test 29 plus victory, 30 without victory, and both orders of receiving the final stamp and victory. Award Derg’s cart once. Confirm the separate completion title.
- [ ] Check first and second, third and fourth, a boss every fifth round, recovery at zero and two warnings, a third strike, the letter, saved statistics, resume and round 100. Keep run state separate from chapter progress.

### CAMP-09

**Integrated playtest and release checks.** Requires the completed campaign, Customize and final assets.

- [ ] Play from clean install and an existing profile through the mandatory finale and post-credits scene. Check all three settings, controller-only navigation, voluntary retries, recovery from interruption, readable attacks and all unlocked cosmetics.
- [ ] Run the relevant QA, client build, simulation regressions and live multiplayer checks. Verify frame timing, travel, rematches, memory and save compatibility against the [release roadmap](../../ROADMAP.md). Record human results in [sessions H and I](../../PLAYTEST.md#h--shift-cups).
- [ ] Review final audio rights, credits, subtitles and remaining temporary assets. Keep actual contributors in the real credits. Record independent checks separately. Wyatt decides release readiness.

## Decisions still open

These are proposals for their owning tasks. A decision here should never erase a confirmed rule in the [design](shift-cups.md).

| When | Proposal or decision needed |
|---|---|
| CAMP-01 | Review the prototype tie rules. The receipt orders tied scores. A full draw leaves the match open. Table ties use wins, then the last completed match in schedule order. The better-place retry rule is confirmed. |
| CUSTOM-01 | Preserve permanent grants on campaign restart. The uninterrupted win rule is set in [CAMP-04](#camp-04). |
| CAMP-04 and CAMP-06 | Settle exact schedules, themed event limits, attack cues, phase counts and tuning in play. Verify loading before promising continuous travel. |
| CUSTOM-01 and CAMP-08 | Review the [receipt and partial Diamond progress](shift-cups.md#existing-unlocks). Set foil and later chapter challenge goals. Define 100% and any optional collector or difficulty badges. Keep every character attainable at every difficulty. |
| CAMP-08 | Decide the consequence of a boss loss, boss pool before the parking lot reveal, earlier milestone rewards and whether a milestone counts on entering or completing the round. Keep Derg’s identity hidden. |

**Later only.** New Game Plus is a stretch goal. No new public map, paid service action, release date or deployment follows from this plan.
