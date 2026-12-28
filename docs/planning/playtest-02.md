# Cart Clash | Electron playtest 02

December 22–23 and 26–27, 2026 · Wyatt · Windows Electron · **Guided pass closed** · [Fix board](../../TASKS.md#1--active--review-board)

**Session H · Earl parked at Wyatt’s request.** Wyatt finished all [eight Solo collision checks](#item-18-live-feedback), the audio replay, all ten regular campaign matches on Part-Time and Gary’s fight. Kevin’s rewards survived a restart. The remaining story checks are Earl from Phase 2 and the ending of Unauthorized Break. Device, performance and two-PC checks are separate.

**Follow-up work.** Use the [combined Windows playtest](#combined-windows-playtest) before podium polish. Review Checkout Rush and Blue Light Special in both chapters, Chapter 1 Match 4 and Chapter 2 Match 3. The campaign menu, NPC models, Stakeout and Lockdown need review.

## Closeout

The December 26–27 pass used `bc860199 / CjGxyrJN`. Keep that package and save as the reference. The [original prompt](playtest-02-prompt.md) and earlier knockback experiments below describe previous work. Return to individual failed checks after fixes. Keep the private Windows trial separate.

| Match | Produce Problems | Unauthorized Break |
|---|---|---|
| 1 · Classic | 1st. Gary’s badge, Kevin’s copied paint and pattern, Karen’s complaint and Identity Theft passed. | 1st. Enhance and the finish worked. Compare the cast on Night Shift. |
| 2 · Blue Light | 1st. Employee of the Month played through on retest. Bots sometimes sat in the ring. | 1st. The Binder and finish worked. Better rooftop fit, same passive bots. |
| 3 | 3rd in Checkout Rush. Clear rules, too much pressure at checkout. | 4th in Classic. Do Not Move and finish worked. Kevin 24, Wyatt 0 on Sundial. |
| 4 | 2nd in Night Shift Classic. Compare rival targeting and layout. | 3rd in Checkout Rush. Same issue at checkout. Stakeout was unclear. |
| 5 · Blue Light | 1st. Picture froze through replay and podium. Audio and save worked. | 1st. Lockdown needs work. Replay and podium worked. |
| Cup and boss | 41 points, first on wins. Gary’s fight and ending passed on Part-Time. | 35 points, first. Earl parked at Phase 2. |

Placements are retained best finishes. The save does not establish every attempt’s score or who delivered each hit. Treat the art suggestions and tuning options as proposals until reviewed. No changes to the release phase.

**Preserve.** Keep the collision feel, audio recovery, Break Room lighting, readable signs, prop reactions and resets, schedule difficulty, Locker focus and Arcade lock feedback. Keep Kevin’s imitation readable and his earned parts available after restart.

**Still separate.** Full device and accessibility coverage, first-time players, Friends and migration on two PCs, performance on other hardware, alternate routes, optional stamps and external sign-off remain open. Do not repeat the entire campaign to check one fix.

## Combined Windows playtest

Use `release/PT2_MERGED.json` for **3188a116 / 9UYlrN9m**. Follow the [Windows guide](windows-playtest.md#start-here) and the [short Part-Time route](../../PLAYTEST.md#combined-windows-build). The integrated game retains the single campaign save from PT2-SAVE. Keep the previous Windows builds for comparison. Leave Earl at Phase 2.

| Area | Change | Check in play |
|---|---|---|
| Shift schedule | The Break Room board puts the next match or boss action on the main sheet. Chapter and difficulty are at the top. Standings and stamps open separately. | Find the next match, switch chapters, check Back and confirm the autosave notice stays clear. |
| Staff fridge | The case has a new frame and a retracting shutter. The story still controls Dennis, the poster and the milk carton. | Check the parked view, approach it in Free Drive and park again. |
| Rival cargo | Live baskets fill with their own items. Checkout uses the host's remaining bag count. A copied player basket follows the normal spill path. | Check a partial hit, a knockout and the refill. Look for floating props or a second grocery spill. |
| Baguette | The grocery basket uses the original loaf with its crust and diagonal cuts. It fits the same space as the previous model. | Look at a regular grocery basket and the larger loaf that flies out on a hit. |
| Checkout Rush | On Part-Time an ordinary steal pays 2 points. A bag from the sole leader pays 4. The other difficulties still pay 3 for an ordinary steal. | Compare the bag label, HUD and receipt. Check whether repeated hits still prevent a fair delivery. |

**Integration evidence.** The isolated menu review on code matching `44d5354d` covered a staged Gary victory, the new stamp, the Chapter 2 transition, Locker focus, simulated controller input, difficulty after reload and eight disposable profiles. Six open and close cycles released both canvases and their graphics contexts. The main checkout reproduced an autosave overlap with Restart Fight. After the position change, 1280×720, 1024×768, 844×390 and 390×844 all kept the notice clear. Load returned to Officer Earl at Phase 2. Physical input and visual approval remain open.

The combined scene checks used a separate worktree at `44d5354d`. Greg lost two of three bags through the Checkout Rush ram handler. Kevin's spill and Karen's knockout each released three cargo items. The fridge test recorded open, close and open again with no page errors. Local evidence is under `.diag-captures/pt2-merge-proof/.diag-captures/`, `.diag-captures/pt2-merge-menu/` and `.diag-captures/pt2-menu-integration/.diag-captures/menu/`.

**Windows package.** The manifest, executable build record, portable ZIP digest and 393 shipped media files matched. A disposable pre-redesign save retained placements, stamps and Rematch Gary. The Chapter 2 shortcut, autosave placement, schedule focus and clock cleanup passed. A staged browser rematch reproduced the old seal taking priority. On `3188a116`, Produce Liability appeared ahead of Perfect Attendance and the cue did not repeat when reopening the board.

The packaged checks also covered autosave, manual save, load, write failure and retry, restart, Free Drive, Locker, standings, stamps, Chapter 1 driving and quit. All automated desktop profiles were disposable. See `.diag-captures/desktop-3188a116/` for screenshots.

**QA on 3188a116.** All 4,838 tests in 451 files and four replay fixtures passed on the final run with three workers and the original timeouts. Build, size, type, architecture and health checks passed. Earlier concurrent runs hit timeouts in six files. See `.diag-captures/pt2-merged-qa.log`.

**Chapter 1 Match 5.** The packaged High test used a temporary Part-Time profile, staged scores and the last 4.5 seconds on the clock. The replay logged 918 animation callbacks with a longest gap of 21 ms. The podium logged 202 with a longest gap of 68 ms, then the receipt appeared. The test ran muted. Check picture and sound through a natural finish and retry. See `.diag-captures/pt2-merged-high-5/trace.json`.

**Driving check.** The six-second Cart Rave drive on the frozen client passed with no page errors. The 15-second samples used High on WebGL 2 and Ultra on WebGPU. On High, 95% of frames took at most 21.4 ms and the longest took 582.3 ms. On Ultra those times were 25.1 ms and 235.8 ms. Other Windows jobs kept the CPU busy. These samples cannot establish a performance regression or confirm a frame rate target. Note any visible pause during ordinary play and check the Match 5 finish separately. See `.diag-captures/drives/run-xsUJ3i/` and `.diag-captures/pt2-merged-final-perf.json`.

## PT2-SAVE

**December 27 · Wyatt passed the Windows check on `d1849c7c / 6I_D-J75`.** The menu looked good. Load returned him to the correct checkpoint. He could see the autosave indicator easily without it distracting him. Keep the current layout and notice timing.

Use **Save / Load** beside **Back** in the parked Break Room. The ticket shows the chapter, difficulty, matches played or boss checkpoint and the time of the last campaign write. Save and autosave update one campaign. Load returns to the latest valid checkpoint. Keep live driving and the schedule separate from these controls.

The [save rules](../../src/progression/README.md#saves) cover recovery and conflicting writes. Run `node scripts/check-desktop-campaign-save.mjs release/PT2_SAVE.json` against the separate [Windows package](windows-playtest.md#start-here) with a disposable profile.

**December 27 · Automated Windows checks.** The packaged test observed **Saving…** and **Autosaved** on separate frames after a difficulty change. It compared the two local campaign records with `saves/progress.json` before closing the app. Manual Save advanced the revision. Load returned focus to the punch clock without another write. A simulated external change blocked the file write. The panel retained the warning after Back. Restoring the test file allowed a retry, and the checkpoint survived restart. The ZIP hash, notices and 393 media files passed. Screenshots are in `.diag-captures/desktop-d1849c7c/`.

The first save build `bc95e730 / dpXo3vvy` passed two settings restarts, transfer between two temporary profiles, the Chapter 1 route and quit. For Match 5 on High, a diagnostic set scores and reduced the clock to 4.5 seconds. The replay and podium reached the receipt. The largest gaps between sampled frames were 16 ms in replay and 44 ms on the podium. See `.diag-captures/pt2-save-high-5/trace.json`. A full natural finish still needs a human check.

All 4,778 tests passed, including old saves, recovery, quota errors, conflicting windows, repeat boss loads and simulated gamepad input. The build, size check, replay regression and generated document checks passed. A separate Chrome test restored Officer Earl at Phase 2 on a disposable profile. In the final isolated Storerooms drive, the 95th percentile frame time was 7.2 ms on High WebGL 2 and 7.3 ms on Ultra WebGPU. These short runs used one RTX 4090. They do not measure save latency or other hardware.

## First fixes

These checks used test profiles. They did not change Wyatt’s save. The package he played is still the comparison build.

**Integrated checks.** The local build passed typecheck, all 4,762 tests, the remaining QA gates and replay regression. The sandbox blocked local Worker tests on the first attempt. The normal Windows run passed all 447 files. Before packaging, Chrome build Bs8Sz9cD passed both six-second driving checks. In separate 15-second Storerooms runs on an RTX 4090, High WebGL 2 recorded a 7.2 ms 95th percentile frame time and Ultra WebGPU recorded 10.7 ms. Neither run had a frame over 43 ms. These short drives do not cover the end of a round or other hardware.

### Windows candidate

The [separate package](windows-playtest.md#start-here) uses `3ea73047 / BD90eSV5`. The original `bc860199 / CjGxyrJN` remains available. The build records, ZIP, licenses and 393 media files passed verification. Packaged checks passed for Break Room entry and driving, the first match, quit, settings and equipment across restarts with mute on and off, and all six lessons with a virtual controller. These checks used copies of the desktop scripts pointed at the candidate manifest. The combined Chrome build also matched the 1,200-step Blue Light and 9,000-step Checkout Rush bot replays.

The following shortened Match 5 checks used a normal Electron window, temporary profiles and muted audio. Each row counts animation callbacks while the relevant overlay was active.

| Package and route | Replay entry | Replay callbacks | Podium entry | Podium callbacks |
|---|---:|---:|---:|---:|
| CjGxyrJN · High | 7,873 ms | 1 | 1,157 ms | 1 |
| BD90eSV5 · High | 23 ms | 683 | 59 ms | 275 |
| BD90eSV5 · Ultra | 24 ms | 803 | 48 ms | 236 |
| BD90eSV5 · High · retry | 20 ms | 812 | 69 ms | 242 |

The candidate reached the receipt after both shots each time. The retry had one 129 ms gap during replay. The local retry images in `.diag-captures/pt2-desktop-retry-high-5/` show each shot separately. The earlier Ultra image labeled podium still shows the end of the replay. Use the retry for visual review. On a natural finish check audio, saved placement and how the new bot behavior feels.

### PT2-FREEZE · Staff Refreshments

At the end of Match 5 the game removed the special lights. That changed the light count after shader warm-up. The renderer compiled new programs while the replay and podium timers kept running. The fix stops the event, hides the props and sets the lights to zero until the scene closes. The regression test also checks disposal.

For the comparison, enter Produce Problems on Part-Time in a disposable profile. Use the same arena in Match 2 as a control. Allow time to record movement, set a clear winner and use the diagnostic clock to leave 4.5 seconds. Count animation callbacks for each overlay through the receipt. Repeat Match 5 with a previous finish. These are shortened Chrome runs at 1280 × 720, with sound muted. Entry times are gaps between animation callbacks.

| Build and route | Replay entry | Replay callbacks | Podium entry | Podium callbacks |
|---|---:|---:|---:|---:|
| DjUs-cmc · High · Match 2 | 19 ms | 1,086 | 66 ms | 321 |
| DjUs-cmc · High · Match 5 | 8,559 ms | 1 | 3,014 ms | 1 |
| CF3q7VDJ · High · Match 5 | 21 ms | 859 | 56 ms | 353 |
| CF3q7VDJ · High · retry | 17 ms | 837 | 84 ms | 307 |
| DjUs-cmc · Ultra · Match 5 | 708 ms | 3 | Missed | 0 |
| CF3q7VDJ · Ultra · Match 5 | 21 ms | 900 | 41 ms | 310 |

The first High replay went from 28 new WebGL links at entry to zero. Ultra used WebGPU. The fixed runs still had isolated replay gaps up to 182 ms. The checks show both shots progressed. They do not establish a frame rate target or confirm audio. Local traces are under `.diag-captures/pt2-*/trace.json`. Discard the hidden-window trial (`pt2-frozen-high-5`). Windows throttled it to one callback per second. The normal Electron window on CjGxyrJN reproduced the stall with 560 callbacks in the last 4.5 seconds of play, then just one during replay and one during the podium.

### PT2-RUSH · Checkout Rush

Within five metres of checkout on Part-Time, a carrier can draw one attacking bot. A spill delays another attack on that approach for 1.2 seconds. An earlier charge loses its target and cancels without firing if another bot covers the approach. The rule applies to bot and human carriers. Collisions, boosts already in motion, steals and payouts still work.

In the separate Checkout Rush comparison, multiple bots chose one carrier in 891 of 1,080 staged Easy approaches before the change and zero afterward. All 408 open-floor Easy cases and 2,976 Medium and Hard cases matched the baseline. A follow-up test reproduced and fixed the held charge case. A fresh 9,000-step Easy recording matched in Chrome with `replay:verify --ai`. Two older format-3 Rush recordings already failed bot playback at step 1, and `rush-merged.ccr` failed input playback at step 123 before and after the target changes. Keep that historical evidence separate.

### PT2-RING · Blue Light Special

The Blue Light agent reported 25 run-ups and 18 completed charges in 40 simulated Part-Time rounds on the isolated candidate. Only one charge finished in ten rounds of Chapter 1 Match 2. The player was outside the ring when it started. Chapter 2 Match 5 also had one completed charge in ten rounds. Prioritize both in the [next playtest](../../PLAYTEST.md). Keep the current tuning until a player assesses the frequency, warning and recovery.

In a slow crowd of at least three carts, one bot can reverse three metres past the ring and accelerate back through the group. It checks the lane first. The group shares a 12-second cooldown. The same decision applies in all Blue Light matches with bots. Scoring, collision physics and player handling stay unchanged.

In the separate Storerooms test on Easy with seed 42, all four carts stayed inside for six seconds before the change. Afterward one bot reached 11.19 m from center, returned at 22.94 m/s and pushed two rivals outside the 8 m ring. Playback matched 360 steps and 1,080 bot decisions. Check frequency during normal play, including near moving hazards and banana peels.

## Evidence and limits

Original local build **zrIX2v6G** came from **3749a05a**. The audio rebuild **q_ElKU59** included the change subsequently committed as **1a7dbe99**. Both packages were copied from Electron staging after Windows blocked the final rename. The original instance held the launch lock when the update was attempted. The precise executable for later rounds is unconfirmed. The attract clip shows 3749a05a. Record bundle and commit separately on reproduction.

Local evidence in the original checkout, outside Git. Preserve these files when working in another worktree.

| File under .diag-captures/ | What it establishes |
|---|---|
| wyatt-playtest-zrIX2v6G.md | Session notes. Later corrections take precedence. |
| wyatt-podium-receipt.png | Night Shift receipt, fourth place. Wyatt reports all arenas affected. |
| wyatt-ch1-schedule-post-gary.png | Campaign schedule after defeating Gary. Chapter 2 is available and Perfect Attendance is stamped. |
| wyatt-attract-0101.mp4 | First Cart Rave overhead orbit. Inspect 0–4 seconds. |
| wyatt-ring-check.png | Enlarged sequence showing dark streaks crossing the lettering. |

Visual passes describe Wyatt’s experience. Exact settings, frame timings, alternate accessibility modes, Friends, migration and other hardware were not verified in this pass.

## Reported problems and proposed checks

| Item | Observed | How to check the outcome |
|---|---|---|
| 02 · Cart Rave Classic | Easy 0 kills, Medium 1, Hard count unknown. Hits felt much softer across all three. On Hard bots could move Wyatt while he barely moved them. Boost use unconfirmed. | Run item 18 below. Compare equivalent contacts in both directions and across arenas. Check for unintended lift or easy ring-outs. |
| Receipt camera · all arenas | Podium sits right of the placement heading. The receipt hides nearly the entire fourth stand, cart and nameplate despite space on the left. | Recreate fourth place on Night Shift, then check all six arenas and multiple aspect ratios. Keep the intended lineup visible beside the receipt. |
| 07 · Shift Cup Match 2 | Opening cinematic froze, then skipped. Gameplay felt good. Played through on the December 27 retest. | If it recurs, test campaign entry cold and warm. Identify the cue and capture timing, errors and skip input. Verify natural completion, manual skip and a single transition with intact progress. |
| 08 · Blue Light Special | Bots sometimes shared the ring with Wyatt without fighting in all four campaign appearances, Matches 2 and 5 in both chapters. In Chapter 1 Match 5 this included all three bots. | Compare The Storerooms and Night Shift with Solo at matched difficulty. Check the shared bot behavior across Blue Light Special arenas and playlists. |
| 11 · Drift | Since the turning update, drift may fail to engage or simply offer too little advantage. | Compare ordinary turns, hop turns and powered drift on the same route. Check activation, charge and release before proposing a redesign. |
| 15 · Cart Rave menu | Dark jagged streaks flicker across the pale CART RAVE center label during the first orbit. The later camera cut was not the complaint. | Match the clip and compare consecutive frames through a full orbit. Cause unknown. Check the driving view too. |

## Balance, decisions and passes

- **01 · Audio** — Another Day at Work replay went silent through menu return until Solo started. Howler suspended the shared context after an effect went idle. Local fix 1a7dbe99 disabled that timer. Build, typecheck and 60 audio tests passed. Packaged testing measured menu signal after a 45-second replay skip. Wyatt confirmed the complete replay and both music returns on December 26. See [AUDIO-REPLAY](#audio-replay). Independent review remains open.
- **03 · The Storerooms Classic** — Wyatt corrected the setting to **Hard**. Second place, much easier than Cart Rave, stronger impacts. Pit navigation unconfirmed.
- **04 · The Storerooms Blue Light** — Easy win with 37 points felt right. Hard win by about 10 over second. Bots contested the ring and could be pushed out. Consider a slight Hard increase here.
- **05 · The Last Checkout Hard** — Won and felt good. Consider a tiny increase. Counter-edge behavior unconfirmed.
- **06 · Night Shift Hard** — Felt good. Normal collisions and immediate roof fall while steering back. Pursuit not separately rated.
- **Campaign decision** — Make each match a little harder within each chapter, relative to the selected difficulty. Preserve the baseline choice. No numeric curve approved. Matches 2 and 5 currently select the same arena, mode and run difficulty in src/progression/shiftCups.js. Avoid inferring a global Hard increase.
- **Blue Light proposal** — Award one point per kill alongside ring scoring. Confirm attribution and any existing scoring overlap before implementation. Reassess margins after any scoring change.
- **09 · Tutorial direction** — Basics taught well but presentation feels unfinished. Require several successful tap boosts and several fully charged boosts. Make practice more cinematic and fun while preserving clarity. Counts and presentation remain open.
- **10 · Boost** — Feel and trails good, no visible flicker. Preserve these. No decision to remove drift or give it a combat bonus.

## Arena art review

| Item | Verdict and direction |
|---|---|
| 12 · Night Shift | Looks good. Both ramps felt fine. No glitches or drops noticed. |
| 13 · Red Rock Rim | Looks good. No graphical issues or drops noticed. |
| 14 · Sundial Station | Plays fine and otherwise looks good. Water still needs more realism. Edge splash and mist look artificial and disconnected. Review all three together. |
| 15 · Cart Rave | Otherwise good. Make purple stands black. Resolve visible clipping where stands, stage and void meet. Wyatt still dislikes the crowd. Explore concepts with him before choosing a replacement. |
| 16 · The Storerooms | Looks good. No graphical issues or drops noticed. |
| 17 · The Last Checkout | Cash register and train tracks still have “big AI vibes.” Improve both. Rest looked good with no other graphical issues or drops noticed. |

## Item 18 · RAM-CLASH

Wyatt compared equal-speed head-on hits, one fully charged attacker, a slow target and a side hit on Cart Rave and The Storerooms. Group future [checks](../../PLAYTEST.md) by match or setup.

### Item 18 live feedback

Cart Rave Solo Classic, Medium. Wyatt felt the unboosted equal-speed head-on rebound was pretty even.

**December 26 · Full-charge head-on.** On the Windows playtest build `bc860199 / CjGxyrJN`, Wyatt reported that the bot went much farther than his cart and the hit felt “pretty good.”

**December 26 · Slow target, no boost.** Wyatt reported that the slow-moving bot traveled noticeably farther than his cart after the head-on hit. The impact felt “pretty good.”

**December 26 · Side hit, no boost.** Wyatt said the bot slid and spun naturally and the hit felt good.

**December 26 · The Storerooms, Solo Classic, Medium.** Wyatt said the unboosted head-on rebound at similar speeds felt pretty even, as it did on Cart Rave. The hit felt good.

**December 26 · The Storerooms, full-charge head-on.** Wyatt said the bot traveled much farther than his cart, just as on Cart Rave. The hit felt “pretty good.”

**December 26 · The Storerooms, slow target, no boost.** Wyatt said the bot traveled noticeably farther than his cart, as it did on Cart Rave. The hit felt “pretty good.”

**December 26 · The Storerooms, side hit, no boost.** Wyatt said the bot slid and spun naturally, just as on Cart Rave. The hit felt good.

**Solo summary.** All four contacts felt consistent across both arenas on Medium. Wyatt reported no concerns with the rebound, knockback or spin. Lift and ring-outs were not rated separately. Friends audio and hit notifications still need two PCs.

### AUDIO-REPLAY

**December 26 · Another Day at Work.** Wyatt said the audio played normally throughout the replay, including past 30 seconds, and sounded “pretty good.”

**December 26 · Music after playback.** Wyatt confirmed that the music returned normally on both the Cinematics shelf and the main menu without another Solo match. It sounded good in both places. AUDIO-REPLAY passed.

### Session H · Break Room

**December 26 · Free Drive station labels.** Wyatt found the Punch clock, Shift schedule, Locker and Arcade easy to identify and read from the driving camera. All four looked good.

**December 26 · Karen and Wayne.** Wyatt said their reactions to bumps worked fine. Their presence makes the Break Room feel crowded. He’d prefer to leave both characters out of the room. No changes made during the playtest.

**December 27 · Free Drive props.** Wyatt said the trophy shelf, vending machine and coffee counter all felt satisfying to hit. Everything reset correctly after parking and re-entering. The reduced-motion repeat remains open.

**December 27 · Break Room lighting.** Wyatt said the canopy and floor looked good both while parked and in Free Drive. Nothing looked too dark or too bright.

**December 27 · Full fridge rebuild · Open.** Wyatt wants the entire fridge rebuilt to match the quality of the other Break Room models. Check the replacement from the parked and Free Drive cameras. Preserve the Dennis story cues and the carton reveal after beating Gary.

**December 27 · Shift schedule.** Wyatt confirmed that the selected difficulty persisted after returning to the Break Room and reopening the schedule.

**December 27 · Locker navigation.** Wyatt confirmed that the Locker stayed highlighted after he backed out to the Break Room.

**December 27 · Arcade.** Wyatt found the lock message and the requirement to unlock Endless Shift clear. He said the sound effect fit well.

### Session H · Match 1

**December 27 · The Third Principle.** Wyatt could easily read Gary’s supervisor badge during the camera tilt. He liked the animation and camera movement, found the dialogue natural and noticed nothing that felt unfinished.

**December 27 · Kevin’s paint.** Wyatt confirmed that Kevin copied his paint color and that the two carts were still easy to tell apart during play.

**December 27 · Karen’s complaint.** Wyatt knocked Karen out and easily found her complaint in the Break Room. Her reaction felt natural after the knockout.

**December 27 · Match 1 result.** Wyatt confirmed that he finished ahead of Kevin.

**December 27 · Match 1 replay.** Wyatt confirmed that Kevin copied both the new paint color and the pattern. This check passed.

**December 27 · NPC basket fill and spills · Open.** Wyatt reported that Kevin, Karen and Greg do not visibly fill their baskets as expected and lack convincing spills of their own cargo. He wants custom fill and spill animations for every NPC with a custom basket. Check Wayne, Gary and Earl too. Those three are additional coverage, not confirmed failures.

For each custom basket, check that its own items appear as the load grows, spill from the basket on impact and clear or return with the actual cargo state. Check Kevin again after he copies the player's basket. Preserve the existing handling, scoring and unlock rules.

**Source check.** [Cup actors](../../src/carts/cupActors.js) pass the load level to [setFill](../../src/carts/cupCast.js), which moves a shelf vertically. [Cart shatter](../../src/cartShatter.js) scatters [rival props](../../src/effects/cupDebris.js) separately. That effect alone does not establish what appears during a normal spill. No gameplay changes during the guided pass.

**December 27 · Spill detail.** Wyatt saw what looked like ordinary groceries fly out while the NPC’s custom cargo stayed attached to the cart. Check both the items that leave the basket and the load left behind. Verify the result on a normal spill and a knockout separately.

**December 27 · Baguette remake · Open.** Wyatt prefers the older baguette and wants another modeling pass. The basket redraw in `1cd72a30` replaced `public/models/groceries/baguette.glb` with the [current grocery prop](../../scripts/baskets/props.mjs). The [original source model](../../art/models/groceries/baguette.glb) is still in the repo. Use it as the reference and compare the new loaf both in the basket and at the oversized spill scale. Keep the [two sizes](../../src/effects/groceryDefinitions.js) intact.

**December 27 · Identity Theft.** Wyatt finished ahead of Kevin again on the Match 1 replay and earned the Identity Theft stamp on the second qualifying finish.

**December 27 · Identity Theft rewards.** Wyatt confirmed that the Headset and Sports glasses unlocked, could be equipped and looked good on his cart. Both remained unlocked in the Locker after he restarted the game.

**December 27 · Save and load controls.** Wyatt requested one continuous campaign save and a visible autosave indicator. See [PT2-SAVE](#pt2-save) for the Break Room controls and checks.

### Session H · Match 2

**December 27 · Employee of the Month, item 07.** Wyatt watched the full cinematic without a freeze or an unexpected skip. Gameplay started normally. The earlier issue did not recur on this run.

**December 27 · Blue Light Special, item 08.** Wyatt approved the rest of Match 2. Bots sometimes stayed in the blue ring with him without trying to knock him out. This also happened in the earlier Match 5 test. The Cup save showed Part-Time.

**Requested behavior · Open.** Apply this to every Blue Light Special match with bots, across all arenas and playlists. When several carts share the ring, a bot should occasionally back up far enough to get a running start, then charge through the group to knock multiple carts out. Check whether the attack breaks up a crowded ring without changing the overall difficulty.

### Session H · Match 3

**December 27 · On the Road and Checkout Rush · Presentation passed.** Wyatt liked the cinematic and found collecting, stealing and scoring easy to understand.

**December 27 · Checkout Rush on Cart Rave · Part-Time balance open.** Wyatt could not win Match 3. It felt like all three rivals went after him as he approached checkout. Karen scored heavily while he was out. Karen and Wayne felt well ahead of the other two carts. The retained result was Karen 66, Wayne 53, Wyatt 50 and Kevin 40. The typical load and source of those points are unconfirmed.

**Target selection before the fix.** Part-Time maps to Easy. Easy disabled the assigned interception, but each empty bot could still choose a nearby loaded cart. In a staged check just outside checkout, all three bots within 5 m chose the same full player cart and each met the mode’s boost eligibility rule. With Karen carrying instead, both other bots chose her. This demonstrates overlapping targets. It does not establish how often they occur, whether all three actually hit, or what happened in Wyatt’s round.

**Scoring check.** In a staged [Checkout Rush](../../src/modes/checkoutRush.js) rules test, a full load of three ordinary bags was worth 4 points. A ram spilled two. With the carrier waiting to respawn, a rival collected both and banked 6 points, or 8 if the carrier had been the sole leader. This shows a possible swing. It does not establish which bags Karen scored in Wyatt’s match.

**Balance follow-up.** Compare Part-Time Match 3 with Solo Easy on Cart Rave. Track simultaneous targets and repeat hits per delivery, who collects each spill, and points banked during respawns. Test limiting how many bots attack one carrier near checkout on Easy before changing steal rewards across the mode. Keep the approved collision feel.

### Session H · Match 4

**December 27 · Night Shift Classic · Part-Time balance and layout open.** Wyatt repeatedly finished second and found the match surprisingly difficult for Easy. He suspects the rooftop layout contributes and wants to consider another redesign to improve playability. No specific obstacle or cause is confirmed. The Freight Elevator cinematic still needs feedback.

**Follow-up.** Compare the Cup with Solo Easy on the same roof. Record where attacks fail to produce ring-outs, where carts fall and how often rivals pursue the player. Check the center vent, side ramps and raised stages separately. [Night Shift bot targeting](../../src/bots/goals.js) can keep a chase active for [1.5 seconds on Easy](../../src/aiDifficulty.js). Test pursuit and layout separately before choosing a redesign.

### Podium presentation · All arenas

**December 27 · Visual direction open.** Wyatt suggested a tilt-shift effect for the podium shot and noticed that the beams point in different directions. He is considering animated lights or softer vertical beams. The [corner beams](../../src/effects/podiumStage.js) currently fan outward at the front and inward at the back.

**Suggested preview.** Keep all four carts and nameplates sharp as the camera pulls back. Soften the foreground floor and distant scenery. Leave the title and receipt sharp. Try diffuse vertical beams that brighten once as the platforms rise, then hold steady. Compare with a synchronized sweep using the same camera and results. Check fourth place remains visible when the receipt appears.

### Session H · Match 5

**December 27 · Staff Refreshments · High priority picture freeze.** Wyatt reported that the picture froze at round end while audio continued. He saw neither the replay nor the podium. The picture returned to normal when the receipt appeared. Everything else in Match 5 felt good. See [the diagnosis and subsequent checks](#first-fixes).

**Read-only checks.** The running Windows package was CjGxyrJN (bc860199). Its main window responded after the report. No matching Windows Application error or hang event appeared in the preceding 25 minutes. No local Electron log identified the cause. The two save revisions show that the Match 5 retry completed. The saved best result remained first with 33 points. Wyatt and Karen tied at 41 Cup points. Wyatt qualified in first on wins, 3 to 2. The saved best does not establish the score of the affected attempt.

**Follow-up.** [Round end](../../src/orchestration/roundLifecycle.js) records the Solo result before replay and podium presentation. On an isolated profile, compare frame times and displayed images across the last gameplay frame, Match 5 effects cleanup, replay, podium and receipt. Check whether the replay and podium advance behind a frozen image or the game skips them. Compare with Match 2 in the same arena. Check the first finish and a retry. Keep the live save intact.

### Session H · Gary and the campaign menu

**December 27 · Part-Time.** Wyatt liked the cinematic and Gary’s transformation. The fight felt solid at this difficulty. His screenshot shows Chapter 1 complete, two wins and one loss against Gary, the Perfect Attendance stamp and Unauthorized Break available.

**Campaign menu · Open.** Wyatt found the chapter and difficulty screen too complicated. Both the design and the wording felt AI-generated. The [schedule](../../src/ui/cupScreen.js) repeats the chapter title, labels every completed match RETRY and gives Rematch Gary more prominence than the newly available chapter. Rules, standings, rewards and rival dialogue all compete for space.

**Suggested direction for review.** Use one shift schedule with a single chapter heading and a compact difficulty control. After victory, feature the next chapter and show Perfect Attendance as a stamp. Offer a retry when a match is selected. Keep standings, rules and rematches accessible on demand. Preserve the current save and progression rules.

**December 27 · Chapter 1 ending.** Wyatt said the ending and overall experience after the fight felt good. The fridge interaction and campaign menu design choice remain open.

### Session H · Unauthorized Break · Match 1

**December 27 · Night Shift Classic.** Wyatt liked the cinematic and Greg’s appearance. The replay and podium worked on this run. Wyatt scored well ahead of the rivals and questioned how much the roof layout contributed to the earlier difficulty. The Chapter 1 Match 5 freeze remains open.

| Saved Part-Time finish | Wyatt | Kevin | Karen | Local rival |
|---|---:|---:|---:|---|
| Chapter 1 Match 4 | 0 | 0 | 2 | Wayne 0 |
| Chapter 2 Match 1 | 14 | 7 | 4 | Greg 0 |

**Comparison.** Both matches use the same rooftop and Classic rules. With Greg present, [Cup rivals](../../src/progression/cupRivals.js) have an extra opportunity to target one another when the player is more than 9 m away. The saved finishes do not show how often that happened. Compare targeting, ring-outs and failed hits across repeated rounds with each cast before deciding on a roof redesign.

### Session H · Unauthorized Break · Match 2

**December 27 · Night Shift Blue Light Special.** Wyatt liked The Binder. The replay and podium worked. The rooftop felt better suited to Blue Light Special than Classic. Bots still sometimes sat in the ring with Wyatt. This repeats item 08 on a second arena. Preserve what works for Blue Light when evaluating changes to the roof for Classic.

**NPC models · Open.** After a second look, Wyatt wants Greg refined and all NPCs brought closer to the default cart in style and quality. Prioritize the Chapter 2 cast, starting with Greg and Officer Earl. His earlier positive first impression of Greg is not final approval.

**Suggested art review.** Compare each character with the default cart under the same lighting from the driving camera, in a cinematic close-up and on the podium. Check proportions, material finish and how the accessories fit. Keep each character recognizable. Review Greg’s vest, moustache and stakeout kit and Earl’s cap, monitors and push bar first. Check the custom basket fill and spills separately.

### Session H · Unauthorized Break · Match 3

**December 27 · Sundial Station Classic · Part-Time balance open.** Wyatt liked Do Not Move. The replay and podium worked. The saved scores were Kevin 24, Karen 16, Greg 13 and Wyatt 0. All three rivals outscored Wyatt after he beat the same cast 14–7–4–0 on Night Shift Classic. Check whether he had few chances to hit, struggled to finish knockouts or spent much of the round waiting to respawn. Compare repeated rounds on both arenas before tuning.

**Character art clarification.** Wyatt identified blocky shapes on Greg and Officer Earl compared with the default cart. Compare silhouettes and edge detail at the same scale and angle, starting with the custom accessories and cargo.

### Session H · Unauthorized Break · Match 4

**December 27 · Stakeout · Story and models open.** Wyatt found the cinematic confusing and disliked both of Greg’s moustaches. The [screenplay](unauthorized-break-screenplay.md) calls for Greg to lose one and put on a spare. The [cinematic model](../../src/levels/zeroToleranceProps.js) tilts the first one and the [spare](../../src/levels/nightShiftProps.js) goes over it. Review both models together. Make the loss and replacement distinct on camera, then give the audience time to see the red tug pass unnoticed.

**Checkout Rush · Part-Time balance open in both chapters.** Wyatt again reported hits on nearly every approach to checkout and found the mode much too hard. The replay and podium worked. The saved Chapter 2 scores were Greg 76, Kevin 67, Wyatt 66 and Karen 43. Wyatt placed third in both chapters with different winners. Prioritize testing repeated attacks near checkout in the shared Easy rules. The results alone do not identify who delivered the hits.

### Session H · Unauthorized Break · Match 5

**December 27 · Lockdown.** Wyatt wants more work on the cinematic. The specific issue is open. Bots sometimes sat in the blue ring with him again (item 08). The replay and podium worked on this run. The Chapter 1 Match 5 freeze remains open.

**Part-Time standings.** Wyatt won Lockdown with 31 points, ahead of Greg (19), Karen (17) and Kevin (16). The saved Cup standings put Wyatt first with 35 points, then Kevin (32), Greg (23) and Karen (20). He qualified for Officer Earl.

### Session H · Officer Earl

**December 27 · Part-Time · Phase 2 blocked in play.** Wyatt said Earl barely fought back. He tried to knock Earl off the roof in Phase 2 and could not get past it. The save shows a Phase 2 checkpoint after two losses. Whether either camera broke during those attempts is unknown.

**Rules and feedback.** [Zero Tolerance](../../src/modes/earlFight.js) requires both tripod cameras to break, then one solid hit while Earl is unaware or winded. Only Phase 3 awards a rooftop knockout. With hints enabled, the [explicit camera instruction](../../src/modes/earlDisplay.js) waits for over 40 seconds without progress or six misses and can be displaced by dialogue. Both Earl test suites passed (28 tests). They do not establish how clear the objective is or how often Earl attacks during normal play.

**Follow-up.** Test showing the camera objective immediately with two visible targets and a count. Switch the prompt to the hit objective when both break. Separately measure time to first pursuit, alarms and charges on Part-Time before tuning aggression.

**December 27 · Parked.** Wyatt wants to return to Earl later. When ready, use Retry phase 2. Check camera visibility and breakage, the hit that advances the fight, Earl’s aggression in Phase 3, the victory scene and Exit Footage.

### Earl resumed

**December 27 · EARL-2 · Review.** Wyatt asked to resume Earl. Simulated Part-Time fights on the real roof reproduced the complaint. Earl charged 0.2 to 0.5 times a minute and the first charge came after about 110 seconds on average. Hits sent him off to search, and he only charged after spotting the player.

| Change | Result |
|---|---|
| Earl charges back after a hit, on a hunch and at a cart racing around him. A late dodge no longer cancels the charge. | 3.9 to 5.6 charges a minute on Part-Time. First charge after about 9 to 21 seconds. |
| Balance | 16 seeds for each of four drivers. Part-Time wins went from 45 to 49 of 64, Medium from 43 to 35 and Hard from 38 to 38. |
| Phase goals | Each phase names its goal at the top of the screen. Phase 2 counts the cameras, the arrow points to the nearest one, and both cameras are larger with a red light visible through the stages. |

In the browser, scripted keys broke both cameras in Phase 2 and cleared Phase 1 on Part-Time. The final knockout, Code Brown, victory, loss and Break Room scenes were checked by setting the fight state, not by a full natural win. Chapter 1 Match 5 ran the full 2:30 on High and reached the podium. The longest frame gap there was 161 ms while screenshots were being taken.

**Still for Wyatt.** Attack pressure, whether the goals are clear, the Phase 3 knockout and the ending with sound.

## RAM-CLASH baseline · December 23

Codex self-review on cart-clash 8a14c46f. Both Windows packages remain present. No running CartClash or Electron process found. Local dist points to q_ElKU59. Only audio changed under src since 3749a05a. The later playtest executable and Wyatt's inputs remain unknown.

**Shorter charged travel reproduced in both directions.** No consistent bot advantage in the launch. In src/simulation.js both drivers use applyArcadeControls. Pre-step velocity and facing qualify the hit. Direct comparable head-ons rebound both carts. Other hits use live motion and transfer limits. Boost changes approach speed and ram response. Hard affects pursuit, charge choices and edge recovery. The collision formula has no human or arena multiplier. Victim feedback in src/orchestration/cartOrchestration.js includes directional cues and shake thresholds. Camera feel was not measured.

Chrome Solo Classic Hard recordings under .diag-captures, pt02-classicRecord.ccr and pt02-backrooms.ccr, verified with --ai at 600 steps each. No first difference. These supply starting worlds, not recordings of the staged contacts or the original complaint.

1. Use the replay guide to record those filenames if absent. Verify each with npm run replay:verify -- FILE --ai.
2. Run `node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs scripts/replay/ram-baseline.mjs` from the root. Local pt02-baseline.json matched a second run exactly. Optional --swap-floor, --flat and --no-grip each change only the probe.
3. Compare attacker then target in each array. Both start at 37.5% cargo, mass 2.51651. Start at +16 versus −16 m/s, charge auto-fires after 1500 ms for the charged case. Slow target starts at −2, side target stationary at 90°. Contact step 2, launch step 3, post step 5, displacement and peak rise through step 30. Fall means crossing −10 or −18 m by step 150. No scoring or respawn callbacks.

192 cases cover two lanes (Z ±7), 4 and 12 m along +X to the lip, both role orders and three recovery inputs after step 5. Below are coasting target results at 12 m across both lanes and orders. Travel measures outward displacement at 0.5 s. Falls are staged outcomes, not probabilities.

| Contact | Cart Rave launch m/s | Storerooms launch m/s | Cart Rave travel m | Storerooms travel m | Falls Rave / Store |
|---|---:|---:|---:|---:|---:|
| Equal | 11.1 | 11.2 | 3.64–3.84 | 3.84–3.86 | 0/4 · 0/4 |
| Charged | 34.2 | 33.6 | 7.95–8.90 | 12.35–12.65 | 1/4 · 4/4 |
| Slow | 27.5 | 27.2 | 10.30–10.36 | 10.18 | 4/4 · 4/4 |
| Side | 26.6 | 26.0–26.1 | 2.89–2.91 | 2.91–2.92 | 0/4 · 0/4 |

Charged targets rose 1.40–1.46 m versus 0.87 m and deflected sideways 3.82–5.21 m versus 1.51–1.92 m. Swapping floor friction (0.80 and 0.55) gave mixed results. A flat substitute also varied by lane. Removing lateral grip after step 5 narrowed charged travel to 12.95–13.25 versus 13.66–13.80 m. All eight fell. Grip during rotation contributes. The cause of the different rotation and lift remains open.

Recovery matters independently. At Z +7 and 4 m on Cart Rave, a slow bot target coasted 11.22 m and fell. Hard steering reduced travel to 2.27 m and saved it. The third control holds both drivers forward. The bot arm calls getAiAxis with two carts and a coasting human. It excludes full match tactics, hop and charge orchestration. No evidence establishes why all three difficulties felt soft.

**Next decision for Wyatt.** Consider a small temporary reduction in lateral grip only on the receiving cart after a fully charged direct hit. Compare lift and edge saves before adopting it. No tuning applied. Independent review, player feel and Friends remain open. Resume at 18 only when ready.

## Receiver grip prototype · December 23

**Keep current gameplay.** A 35% lateral grip reduction for 18 steps (300 ms) after a fully charged head-on added 0.31 m to the original Cart Rave comparison. Three falls became saves. Hard bot targets still fell in 4 of 12 recovery cases. Global use made Sundial Station more vulnerable. The Cart Rave-only variant matched every measured baseline field on the other five arenas across 450 paired cases. No client, package or save changed.

Each cell counts receiver falls in 60 staged charged hits. These are matched scenarios, not match probabilities. The last column counts individual outcomes reversed by the global 35% cut.

| Solo Classic Hard | Stock | −10% | −20% | −35% | Cart Rave only −35% | Added / saved at global −35% |
|---|---:|---:|---:|---:|---:|---:|
| Cart Rave | 39 | 39 | 38 | 36 | 36 | 0 / 3 |
| The Storerooms | 50 | 50 | 50 | 50 | 50 | 0 / 0 |
| The Last Checkout | 55 | 55 | 55 | 53 | 55 | 1 / 3 |
| Night Shift | 48 | 48 | 47 | 48 | 48 | 1 / 1 |
| Sundial Station | 29 | 29 | 30 | 35 | 29 | 7 / 1 |
| Red Rock Rim | 53 | 54 | 52 | 52 | 53 | 0 / 1 |

Cart Rave mean outward travel at 0.5 s from 12 m with neutral inputs was 8.43, 8.49, 8.58 and 8.74 m in order of increasing reduction. Peak rise averaged 1.42 m stock and 1.39 m at −35%. The Storerooms baseline was 12.55 m. The restricted variant gained only 0.12 m on average across the bot recovery cases. Investigate the initial pitch, yaw and floor contacts before choosing another change.

### Reproduce

1. Use the local pt02-LEVEL.ccr recordings under .diag-captures. To create missing files, follow the replay guide with classicRecord, backrooms, lastCheckout, rooftop, zanzibar and slickrockDivide in Solo Classic. Preserve existing files.
2. Run `node scripts/replay/ram-grip.mjs` then `node scripts/replay/ram-grip-report.mjs`. Both accept optional level IDs. The isolated Vite transform multiplies grip only for the staged receiver. It redirects deck and cliff contact queries to the restored world. The test sets the round clock three seconds in and uses the live arena callbacks. Raw output is .diag-captures/grip-LEVEL.json.
3. Compare two lanes at 4, 8, 10, 12, 14 and 16 m from the outer lip, both role orders coasting or driving the receiver inward, plus a Hard bot steering against a coasting human. Equal-speed uncharged, slow and side controls run at 12 m. All 2,700 trials matched at initial contact. All uncharged controls matched across variants. Count threshold crossings over four seconds. Two carts only, no score callbacks, full bot orchestration or human feel test. Checkout starts off the belts. Red Rock Rim uphill cases produced unusually long travel even stock (33.48 m mean in the 12 m coasting sample). Treat those as slope-specific pending live confirmation.

### Replay and review

Chrome Solo Classic with AI passed 600 steps each on 8a14c46f for Cart Rave and The Storerooms and 120 each on 675c9ad5 for Night Shift, Sundial Station and Red Rock Rim. No first difference. The unchanged 675c9ad5 Last Checkout 120-step recording first diverged at step 35, cart 3 X velocity expected −4.604317, actual −4.955382 with AI and −4.955642 with recorded axes. Preserved pt02-lastCheckout.ccr, pt02-lastCheckout-verify.log and pt02-checkout-axes.log. Cause open. The controlled pair comparison uses the initial snapshot and does not resolve that replay failure. No simulation edits. Codex self-review only. Independent review, Wyatt feel and Friends checks remain open.

## Cart Rave fixed floor preview

**Update after the trial.** Wyatt chose to keep the fixed Cart Rave floor. It is now in local source. The following results describe the earlier isolated preview. The other arenas and shared tuning are unchanged.

The mesh spins visually in src/orchestration/gameBoot.js. The stationary annulus in src/levels/arena.js uses a velocity-based kinematic body, which Rapier treats as movable by code. The Storerooms floor is fixed. Both had zero linear and angular velocity. In the original +7 m lane, step 2 gave the target 8.63 m/s upward and −2.98 rad/s about the travel axis before the queued shove. With the fixed floor those were 5.94 and +1.01. The cart-to-cart normal was nearly horizontal. As the cart tips, the controls project its heading onto the floor and apply grip across that heading. By step 20 the original target moved 15.31 m/s outward and 17.51 sideways. Fixed gave 26.25 outward and 0.41 sideways. This isolates the body type's effect on contact response. It does not identify an internal Rapier bug.

**48 charged head-ons per row.** Two lanes, both roles, 12 initial separations spaced 1/15 m apart. Mean displacement after 30 steps and peak rise over those steps, in meters.

| Floor | Outward | Absolute sideways | Rise |
|---|---:|---:|---:|
| Cart Rave original | 9.13 | 4.02 | 1.41 |
| Cart Rave fixed | 12.29 | 1.00 | 0.94 |
| Storerooms original | 12.36 | 1.71 | 0.88 |
| Storerooms switched to kinematic | 8.75 | 4.38 | 1.26 |

Swapping only friction gave 9.16 m outward on Cart Rave. Settling for 30 steps before setting speed gave 9.87 m versus 13.08 m on The Storerooms. Matching world positions preserved the gap. All 48 fresh fixed-floor trials matched switching the original snapshot to fixed, including the representative trace.

**Six-arena comparison.** The earlier four coasting cases at 12 m went from 8.43 to 12.52 m outward, 4.50 to 0.92 m sideways and 1.42 to 1.01 m rise. The Storerooms gave 12.55 m outward. Across 60 charged Cart Rave cases, 39 to 46 receiver falls (eight new, one saved). Coasting went 16 to 22 of 24, inward throttle 19 to 18 of 24, Hard bot steering 4 to 6 of 12. Attacker falls went 0 to 4 when the receiver drove inward. In ten equal-speed uncharged cases receiver falls went 3 to 0 and attacker falls 0 to 4. These are four-second threshold crossings including follow-up contacts, not credited kills or probabilities. All 450 other-map pairs matched on every recorded field except the variant label. The earlier Checkout replay limitation still applies.

### Reproduce the experiment

1. Preserve the original pt02 recordings. The old --fixed-record preview switch was retired when the fixed floor became the default. Use a fresh Cart Rave Solo Classic capture for pt02-fixed.ccr if absent. Keep the original kinematic pt02-classicRecord.ccr for the comparison.
2. Run `node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs scripts/replay/ram-contact.mjs --preview > .diag-captures/ram-contact.json` with pt02-fixed.ccr present. Omit --preview for the two original worlds alone.
3. Run `node scripts/replay/ram-grip.mjs --floor` and `node scripts/replay/ram-grip-report.mjs --floor` using the six original captures. The comparison keeps normal grip. Local results are floor-LEVEL.json.

Codex self-review. Chrome Cart Rave Solo Classic with --ai passed 600 steps each for 8a14c46f before and after enabling the hook and dc7354d1+fixed-record fresh. No first difference. Playback restores the recorded body type, so only the new recording proves fixed creation. Seven focused tests passed. Replay regression passed Classic 200, host 600 and Blue Light 9,000. No production change, battery or build. Independent review, player feel and Friends checks remain open.

## Wyatt's fixed floor round

Wyatt thought it felt somewhat better and still struggled to knock carts out. No approval or tuning decision. Guided play remains paused at RAM-CLASH.

Cart Rave Solo Classic Hard, Chrome e12305f5+fixed-record. Local .diag-captures/wyatt-fixed-record-20261222-204832.ccr reached the podium in 8,998 steps. Chrome --ai --fixed-record verification and a second Chrome run logging recordHit both matched every step. Local wyatt-fixed-stats.json and wyatt-fixed-details.log. A separate Node probe first differed at step 2,863 on cart 3 X (4.321277141571045 expected, 4.320086479187012 actual). Cause open. Only Chrome results used.

- Last recorded scores were 15, 12, 15, 18. Wyatt gained 3, 6 and 6 at roughly 61, 104 and 106 seconds. Each followed a bot fall with Wyatt the last recorded hitter. Scores are external replay inputs.
- 20 of Wyatt's 26 recorded hit credits started at least 10 m from the outer lip, based on the target center. Repeat contacts can count more than once. The center hole is also a hazard.
- 17 boosts used the minimum charge multiplier and one reached full charge. During that full boost at 129 s the target initially moved nearly tangent to the perimeter, peaked at 19.19 m radius over the next second and returned inward. The outer lip is at 26.4 m. A later unboosted shove reached about 26 m and the target survived.
- The earlier straight full-charge tests represent a small part of this round. Compare oblique tap boosts and recovery before considering further changes. One round cannot establish a balance target. No gameplay edits.

## Fixed floor integration and impact study

Wyatt approved keeping the fixed floor after the preview. Only src/levels/arena.js changes gameplay. Cart Rave uses a fixed floor in every mode and still spins the visible vinyl. The other five arenas keep their own floor constructors. Friction stays at 0.8 on Cart Rave. No change to shared combat, controls, bots or scoring. The isolated preview switch is retired.

### What the round showed

Reproduce with `npm run replay:verify -- .diag-captures/wyatt-fixed-record-20261222-204832.ccr --ai --ram-study`. Read the sibling .ram.json using the [replay guide](../guides/replays.md#cart-rave-contact-comparisons). Chrome e12305f5+fixed-record, Cart Rave Solo Classic Hard, 8,998 steps. Every original pose, gameplay hash and AI check matched. All 26 unmodified target trajectories matched across 3,076 target steps in overlapping windows of up to two seconds. The study then compared 210 alternative responses. The study restores temporary directive settings, spill operations and sustained-contact timers. First diagnostic attempts omitted some of these and were discarded. The earlier Node mismatch remains open.

- **Angles.** Thirteen hit credits approached below the 0.85 direct-hit alignment threshold. Eight of those had no extra queued shove. In src/simulation.js, a hit can qualify on approach. Rapier can then change the attacker's velocity. The glancing shove requires that velocity to still point toward the target. All six taps without extra shove exited below the 0.18 cutoff. Those contacts still had a physical collision. Blending existing impulses 25% toward the line between carts increased outward displacement after half a second on only 7 of 17 contacts and spoiled a successful edge launch at step 3,538.
- **Tap boosts.** Eleven hit credits occurred during minimum-charge boosts. Five already had an extra impulse. Boosting it 15% gave a median 0.19 m more outward displacement at half a second, with no new falls in those windows. The other six were all angled. Adding a 5 m/s impulse along the contact line moved three farther outward and three inward relative to stock. One went into the center hole. Step 5,510 improved from 12.55 to 17.96 m from center. The target remained on the floor. At step 7,388 the stock tap already accelerated the target to 88.5 m/s after three steps. More raw force is a poor general solution.
- **Recovery.** After hits at 93.1 and 145.2 seconds (steps 5,587 and 8,713), targets reached 25.4 and 24.5 m radius at half a second. Suppressing forward/reverse input for 200 ms while retaining steering moved them to 30.4 and 30.5 m. Both crossed the fall threshold. Across all contacts this moved only 14 of 26 farther out at half a second, median gain 0.30 m. At step 6,175 the modified target was still at Y = −8.9 m when the original crossed −10 m. Its eventual outcome is unknown. Halving both axes for 200 ms or ramping throttle back over that time did not reliably help.

**Recommendation.** Leave the fixed floor as the only change. If more assistance is wanted, separately playtest a small minimum shove for fast, approaching Cart Rave tap hits left without an impulse. Check center-hole risk, both human and bot attackers, and other rounds before choosing a value. Avoid blanket force increases, aim correction or disabling bot control. The branches reused recorded inputs and external events after paths changed. They cannot establish new match totals, scoring or how a live opponent would react.

### Verification

Fresh local ac90dff3 working tree Solo Classic ram-live-new.ccr verified with AI for 600 steps without a difference. Direct snapshot inspection confirmed the floor was fixed without the preview switch. The old 8a14c46f recording retains its kinematic floor. Prior comparisons matched all 450 other-map controls. Build index-DaSaJ5mp.js and High 10-second driving capture in .diag-captures/drives/run-hrl9I4 passed with no reported errors. Codex self-reviewed the contact sheet. The cart fell and respawned. No physical two-PC or independent review.

Full QA passed 4,150 tests plus Classic 200, host 600 and Blue Light 9,000 steps. Eleven timeouts during concurrent runs cleared on a separate run. The final exit-alignment field was verified against all 26 contacts in Chrome. Network battery 5/8 on the first run. Software rendering blocked Solo rematches. Chrome passed 37/37 on repeat. Quickplay rejoin and Friends lobby also failed once in Chrome before passing in isolation on the integrated checkout (8/8 and 14/14). The comparison server was configured with the old arena but did not log a load of that module. Do not infer a floor cause from network timing. Local evidence in .diag-captures/ram-live-qa2.log, ram-live-study.log, ram-live-battery2.log, ram-live-chrome-solo.log and ram-chrome-final.log. All scenarios passed across runs. No single green battery run.

## Cart Rave tap and recovery trials

Wyatt requested isolated prototypes and a playable comparison. Selected **both** for the next Solo Classic Hard trial. Unmodified source gameplay retains the fixed floor. No other arena or multiplayer mode can opt in.

- Minimum adds a 5 m/s shove along the line between carts on an initial minimum-charge tap hit with no queued impulse. The attacker must be moving at least 16 m/s with at least 8 m/s toward the target.
- Recovery leaves 35% of normal drive acceleration for 12 ticks (200 ms) following an initial queued shove of at least 20 m/s before limiting. Steering, lateral grip and boost launch remain available. The small minimum shove alone cannot trigger it. Both drivers and bots use identical rules.

The [preview commands](../guides/replays.md#cart-rave-tap-and-recovery-previews) verified Wyatt's e12305f5+fixed-record recording with AI for all 8,998 steps. All 26 target controls matched 3,076 steps with no first difference. The 78 alternatives repeated with identical output in .diag-captures/wyatt-fixed-record-20261222-204832.ccr.trials.json. The independent windows overlap and retain recorded inputs. These counts measure threshold crossings, not predicted match kills.

| Variant | Target falls | Starting steps |
|---|---:|---|
| Standard | 3 | 1586, 3538, 6175 |
| Minimum | 4 | 208, 1586, 3538, 6175 |
| Recovery | 4 | 3538, 5587, 6175, 8713 |
| Both | 5 | 208, 3538, 5587, 6175, 8713 |

The combination produced the center-hole fall at 208 and both close edge falls at 5587 and 8713. At the end of the 1586 comparison the combined target was beyond the rim at radius 29.74 m and Y −1.51 m, short of the −10 m threshold. Its outcome is unknown. Watch for loss of control after taking hits and overly easy center-hole falls. No balance approval yet.

## Angled shove preview

Run `node scripts/replay/cli.mjs record NEW.ccr classicRecord classic 15000 --manual --ram-preview=angled`. This local Medium Solo trial includes both earlier changes. Use the same flag on verification. For an initial glancing contact with at least 8 m/s toward an outward target, restore the incoming heading only when an outward approach produces an inward queued impulse. Preserve planar impulse magnitude and recompute yaw. Both bots and humans use the rule.

Chrome verified both 4f937b61+ram-both recordings with AI, Hard 8,996 and Medium 8,999 steps. Isolated contact trials replay recorded controls for up to two seconds. Hard bot contact 1814 diverged at 1845 in the restored control and was excluded. No player control diverged. At Hard steps 6678 and 7935 the target radius after 0.5 s rose from 9.0 to 10.1 m and 8.7 to 15.3 m. A halfway blend gave only 9.6 and 8.7 m. Neither correction added a fall in those windows. Medium had no qualifying player reversal and one qualifying bot reversal. These trials cannot predict a full match score. The CLI rejects all six other level IDs and the injected hook checks classicRecord again. No shared physics changes.

## Grip preview

Use `--ram-preview=grip` for recording and verification. This Medium Cart Rave Solo Classic preview keeps the angled correction, minimum tap shove and acceleration recovery. The same strong initial hit (queued planar impulse divided by mass at least 20 m/s) also reduces lateral braking by 25% for 12 fixed steps (200 ms) for any victim, human or bot. No steering change. Compare with the angled Medium recording from df2f4003. Check both outgoing and incoming ring-outs.

## Center braking preview

Use `--ram-preview=brake75` to record or verify the selected Cart Rave Solo Classic Medium preview. The suffix is the percentage reduction in the automatic braking rate. The alternatives are brake25 and brake50. All three preserve the grip preview, steering window and launch limit. Both bots and players get the change.

Isolated two-second trials used recorded inputs, including later contacts. The original control matched all 170 contact snapshots across 4f937b61+ram-both and df2f4003+ram-angled (8,999 steps each) and the verified 3,826-step prefix of 1791d770+ram-grip. The grip tape still diverges at step 3,827 on cart 3. Three of 49 braking cases came from that prefix, all bot versus bot. For the live choice, apply the angled and grip rules from each contact onward, then vary only that hit's braking rate. Counts are overlapping trial windows, not predicted match scores.

| Less braking | Mean extra radius after 0.5 s on Wyatt's 8 boosted hits | Target falls on those hits | Wyatt falls in 7 incoming trials | All target falls in 49 trials |
|---|---:|---:|---:|---:|
| 0% | 0 m | 1 | 2 | 10 |
| 25% | 0.75 m | 1 | 2 | 12 |
| 50% | 2.07 m | 1 | 3 | 13 |
| 75% | 4.48 m | 3 | 3 | 15 |

With each recording's original grip and angle settings, falls on the same eight hits were 1, 1, 1 and 2 respectively. Only 75% improved both comparisons. Check whether the extra danger is acceptable before adoption.

## Standard Cart Rave combat

The loaded classicRecord arena now uses the fixed floor, the missing tap shove, outward angle correction, 35% drive acceleration and 75% lateral grip for 12 steps after a strong hit, and 25% of the prior automatic center braking rate. These settings apply to players and bots. Other levels keep the shared rules. Input and difficulty settings are unchanged in this integration. Earlier preview instructions above describe the archived trials.

Self-review on 7fb15715 plus working changes, Electron client index-tG2HCIOo.js. Standard Solo Classic replay with AI matched a fresh 1,200-step recording and the first 6,700 steps of the brake75 recording. Both the old preview and standard physics first diverged at 6,701 on cart 0 X, expected −27.654809951782227 and observed −27.65481185913086. No tolerance changes. All 900 saved probe rows matched across The Storerooms, Last Checkout, Night Shift, Sundial Station and Red Rock Rim. The old Last Checkout replay still diverges at 35, cart 3 X velocity. Other arena AI checks passed at 600 steps for The Storerooms and 120 each for Night Shift, Sundial Station and Red Rock Rim.

Matched 192 staged contacts using the new standard recording and the Storerooms snapshot. At 12 m from the edge, with both coasting after impact, the four equal-speed trials averaged 3.54 m of rebound per cart on Cart Rave and 3.85 m on The Storerooms. A single charged attacker sent its target 12.44 m and 12.55 m respectively. Local evidence in .diag-captures/standard-stage.json. These are staged trials. Wyatt's live observations and two-PC checks are separate.

Local implementation d3036976 passed build and QA (4,157 tests plus replay regression). Battery report battery-2026-12-23T08-11-52-158Z.json passed 6/8. The software-mode notice intercepted Play Again and Ready. Separate GPU Chrome reruns passed Solo 37/37 and Friends 14/14. Network checks were local. Independent review and physical two-PC checks remain open.
