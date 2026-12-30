# Human playtests

**PLAYTEST-03 · Guided pass closed December 28.** [Results and follow-ups](docs/planning/playtest-03.md#closeout). Wyatt completed Earl on a copied profile. The Phase 2 instructions below apply to the earlier session.

**PLAYTEST-02 · Guided pass closed December 27.** [Results](docs/planning/playtest-02.md#closeout) cover eight Solo collision checks, audio recovery, Break Room, ten regular matches, Kevin’s rewards and Gary. Leave Earl at Phase 2. Use the [fix board](TASKS.md#next) to select focused retests. Hardware and external testing remain separate.

## Combined Windows build

Use [Windows `c313bee9 / Dnf-88Uz`](docs/planning/windows-playtest.md#start-here) on Part-Time with a separate copy of the Earl Phase 2 save. Keep the original profile intact. The [December 29 package checks](docs/planning/windows-playtest.md#december-29-windows-checks) cover the technical results. Give each play or comfort decision its own verdict.

For a short check, open `.diag-captures/win29/.diag-captures/Review.html` in the main checkout. The **Record your verdicts** section groups the checks in threes. It keeps your answers in the local browser and copies only the items you scored. The review does not change the game save.

The [full run on build C](docs/planning/windows-playtest.md#packaged-campaign-at-1080p) includes a complete second-place qualification. Both [Gary stamps and their Locker rewards](docs/planning/windows-playtest.md#gary-and-the-stamps) survived a restart on separate profiles. The game picked the winners. A scripted controller and keyboard handled the driving. Leave difficulty, comfort and listening to the player.

1. **Controller and schedule.** Try the USB rumble test after pressing a button on the controller. Check chapter, difficulty, Standings, Stamps and Back with physical input. Check that the save notice leaves the buttons clear.
2. **Checkout and recovery.** Compare Chapter 1 Match 3 with Chapter 2 Match 4. Judge the moving scanner, repeated hits and time to recover. In Chapter 2 Match 3, check whether Sundial gives you room to steer after a hit.
3. **Ring and return.** Compare the shared ring in Chapter 1 Matches 2 and 5 with the fan in Chapter 2 Matches 2 and 5. Check the pressure after a bot backs out. After a natural finish, judge the transition to Standings and to Main Menu separately.

**PT3-FIX** — The earlier PT2-FREEZE concerned the picture during the replay and podium. [Wyatt passed that sequence](docs/planning/playtest-03.md#4-produce-problems-match-5-finish). If a pause returns, record its first visible frame and whether it happened before the receipt or after pressing a menu button.

**PT3-FIX · Part-Time ring pressure** — Start with Chapter 1 Match 2 in The Storerooms and Chapter 2 Match 5 in Lockdown. [Wayne and Greg both backed out and charged](docs/planning/windows-playtest.md#ring-contacts). Drive slowly with other carts in the ring. Do the rivals break up the group often enough? Can you see the charge in time to turn? Does recovery feel fair?

**PT3-ZONES · Part-Time** — [The Checkout scoring and recovery checks passed](docs/planning/windows-playtest.md#full-windows-route). Compare the moving scanner in Produce Problems Match 3 and Unauthorized Break Match 4. Judge the time to recover after repeated hits. Record one summary per match.

**BOT-01** — In Solo Classic, play Easy, Medium and Hard on any arena. Check that Hard bots boost at you and dodge more often than Easy ones, and that Easy still feels alive. In The Storerooms, check that bots drive past the pits instead of backing away. In Blue Light, check that Easy leaves the ring open at times and Hard keeps it. On The Last Checkout, roll slowly off the counter while steering back. The cart should drop into the bag. On Night Shift, slip off the roof while steering back and check that you fall straight away. Check that Hard bots reach you without feeling glued to you. Replay Shift Cup matches 2 and 5.

**TRAIN-01** — Check the [revised Sundial boost lesson](docs/planning/pt2-training.md) on a physical controller and touch screen. Earn two short bursts and two full boosts in either order. Check that a fall preserves marks and Retry clears them. Hop the bar while steering. Miss a gate and deliver a partial load. Check braking, Blue Light, Retry, Skip, Free practice, Menu and Play Solo. Confirm that practice leaves arena choice and progression intact.

**TRAIN-02** — Open How to Play. Follow Kevin through the gates in Drive, then watch him dash in Boost and clear three bars in Hop. Hop all three yourself at full speed, then retry, miss one and hop it on the way back. Knock him off in Ram. In Cargo, check that he is back in your color on one orange wheel. Finish in Blue Light. Check that he speaks at most once as a lesson starts, stays quiet on retries and never hides the instruction. Try a cart color other than pink.

**BOOST-D** — In Solo, tap Shift as quickly as you can. Check for a light tick and HOLD under the boost meter. Repeat on a controller and check for a faint rumble. On a touch screen, check that the button shakes on a quick tap, pops only when boost fires and changes color with the charge. In How to Play, let go too early on the full boost and check the prompt.

**BOOST-C** — Tap Shift for about 0.2 seconds. Hold it for a full boost. Check for a smooth release and return in both cases. Turn during the boost. Check that the original neon trails follow the path through the turn. Look for gaps or flicker behind the bumper. Check for cart color on taps and separate gold streaks at full charge. Repeat with Steady Camera and reduced motion.

**BOOST-B** — In Cart Rave and The Storerooms, compare taps, automatic full boosts and boosts after steering hops. Check empty carts, tight turns and bot approaches near pits.

**BOOST-A** — Compare a 150 ms tap, a 1.5 s hold and a boost after a steering hop. Check leader glow, active drain, sound, controller vibration and camera recovery. Repeat as a Friends guest and with steady camera and reduced motion.

Start with the [Windows playtest build](docs/planning/windows-playtest.md). Use the folder’s `BUILD_INFO.json` to record the commit and bundle. Keep the entire extracted folder together. Windows and browser saves are separate.
Record build IDs, hardware, result and the first failed step. Attach a clip for visual issues.

**PLAYTEST-01 session closed.** See [Wyatt’s earlier results](docs/planning/playtest-BQdKtMNs.md). Two-PC and midrange performance checks remain open.

## Chapter 1 private test

Use the Chapter 1 candidate in the [Windows guide](docs/planning/windows-playtest.md#start-here). Match the selected manifest’s commit and bundle with `BUILD_INFO.json` beside the executable. Reserve `release/FROZEN_COMPARISON.json` for comparisons. Check Night Shift banks and the fan on High and Ultra. Compare lighting in all six arenas. Run RAM-CLASH in Solo and on two PCs.

**Status · not ready for invitations.** Use the [ordered blockers](TASKS.md#chapter-1-first). Keep earlier packages for comparison. Follow the [Windows guide](docs/planning/windows-playtest.md#start-here) for the current build. Record results below under [Results](#results).

### Before invitations

- [ ] Record candidate commit, bundle, package date, included changes, QA and build results. Check the extracted copy on another Windows PC. Verify the correct build starts without developer tools. Check asset permissions before sharing. Obtain Wyatt’s approval for distribution.
- [ ] Run TRAIN-01 and [Session H](#h--campaign) including the locker. Check keyboard and controller, audio, subtitles, skip, focus, reduced motion, failed qualification, retry, Gary checkpoint, win and reload. Compare a clean profile and a backup copy of an existing save. Confirm the reward persists and ordinary Solo still works.
- [ ] Name the proposed minimum PC, GPU, driver, preset and resolution before testing. Record frame times, slowest 1%, worst stall and repeat runs in training, the five matches, Gary and a full room. Target steady 60 fps on the agreed minimum. Also check the roadmap’s 1080p midrange target. Report dips separately. An unnamed or unavailable PC leaves this open.
- [ ] Run a private code join on separate PCs, then fill four human slots. Check the same score, knockout, winner and rematch on every client. Exercise relay, reconnect and host change separately. Require **20 consecutive matches** without a crash, stuck round, lost input, forced restart or conflicting outcome. Log the first failure and restart the count after a fix. Do not require the external groups to play 20 matches.
- [ ] Record unresolved issues, independent reviewer, Wyatt’s build decision and test date. Use anonymous IDs A1–C4. Ask before recording or arranging follow-up. Keep a rollback copy and a contact for failures.

### External session

1. Use three existing friend groups of four new players on separate PCs. Give each group the same build and a room code. Say “Play together. Stop whenever you like.” Let them choose training. Give no driving hints. Log join time, first hit, first spill, help, exits and each voluntary start. Ask privately after round one whether each wants another. Count only willing players. Keep group decisions separate from individual answers.
2. Offer each person a solo session on a fresh campaign save. Ask them to try Campaign and stop whenever they want. Log the first point of confusion, retries, finish, reward, return visit and any unprompted laugh or story comment. Ask what they would do next, then whether they want another chapter. Ask about price last.
3. Next day, ask “Who do you remember, and what did they do?” Give no names or pictures. Keep all 12 in the denominator. Mark missing responses separately. Report first-session dropouts and assistance even if a later attempt succeeds.

| Measure | Pass | Evidence |
|---|---|---|
| Controls | 10/12 | Steer, boost and aim a hit without human help in the first match. |
| Immediate interest | 10/12 | Individually want another match after the first. |
| Repeat play | 8/12 | Voluntarily play at least five Friends matches each. |
| Learning | 9/12 | Compare an early missed maneuver with a later deliberate success, such as a lined-up boost or recovery. Record both moments. |
| Campaign | 9/12 | Want Chapter 2 after playing Chapter 1. Report actual Gary completions separately. |
| Character recall | 8/12 | Recall a rival by name or distinctive behavior the next day. |
| Performance | 60 fps | Attach minimum-PC results above and record issues on each participant’s machine. |
| Reliability | 20 consecutive matches | Attach internal run and any external incidents. |

The ninth measure is purchase interest. Ask “Would you consider buying this game at $5.99?” Target **8/12**. Record reasons and keep the final price open.

**Result format.** Build and date · group/player ID · hardware and settings · help and first failure · rounds and rematch choice · early/later maneuver · last campaign step and reward · next chapter · next-day recall · price answer · issue owner and retest. Summarize by group and total. Record Wyatt’s decision to expand or repeat.

## Group the next review by setup

**Wave 1** — Play Night Shift Blue Light. Check the spawn, bank descent, fan timing and corner hits. Challenge a bot inside the circle and check that it returns after a hit. In Produce Problems, check matches 2 and 5 and the elevator before match 4. Repeat Blue Light with a second PC and compare scores after a host change.

**RAM-SCATTER** — Drive through settled groceries on Cart Rave. Pass close to one side and hop over a second pile. Check that the wheels scatter the loose items without a change in steering or score. In Friends, item positions can differ between screens. Compare the short metal flecks on a regular hit with the lightning on a boosted hit.

**RAM-SPILL** — In Cart Rave Classic, compare a boost hit on the open floor with one at the rim. Check that the sparks clear before the groceries land. An empty basket should not release items. Check the view with a themed basket and in Friends.

**RAM-FX** — In Cart Rave Classic, hit a cart from the side and from behind. Check that the basket flexes briefly along the hit direction. Compare medium and heavy sparks. Boost through a group and check for repeated freezes. Repeat with reduced motion.

**RAM-CUES** — Use a fresh build in Solo Classic and Friends. Compare a scrape, boosted graze, clean shove and boosted shove. Check cyan HIT, gold SHOVE or BOOST SHOVE, sparks toward the victim and rear-wheel smoke. Miss a boost and listen for a soft fade as the trail shrinks. A landed boost should end quietly.

**RAM-GENTLE / RAM-NITRO** — In a current Solo build, follow a cart at nearly the same speed and ease into its bumper. Listen for a soft tap and watch for a delayed launch. Repeat with a short nitro press. Try easing off the throttle just before contact, then hold through contact. Check that you can control the shove. Take a longer run-up at a slower cart and try a fast glancing hit. Check the launch, crash sound, camera kick and brief impact pause. [Impact comparisons](docs/planning/bot-behavior.md#ram-nitro).

**RAM-CLASH** — In Cart Rave Classic, drive nose to nose at similar speeds. Check that both carts bounce back a little farther at 0.85 and still recover in time to steer near the rim. Repeat with one and both boosting. Check the 20 m/s rebound cap near the rim. Neither cart should play the miss cue on a head-on clash. Drive past without contact to hear it. Hit a slow cart and check that it moves farther than you. Check for excessive lift and easy ring-outs. In Friends, compare the sound and hit notices on both screens.

**RAM-SKID** — In Cart Rave and The Storerooms, hit a cart from the side and clip its rear corner. Check skid distance, tilt and steering recovery. Repeat near a pit. Compare both screens in Friends for sudden corrections. Check steering hops and boost exits.

**HOP-03** — In Solo and Friends, hop straight and then steer both ways. Check the stronger turn, basket lean and landing rebound. Repeat with reduced motion. Only the [comparison build](docs/planning/drift.md#hop-03) has J and K switches.

**HOP-02** — Hop straight, then steer left or right in the air. Release steering before landing. Check for a tighter turn and continuous speed on level ground. Repeat with a controller and as a Friends guest. See the [Solo comparison](docs/planning/drift.md#hop-02).

**HOP-01** — Review each [driving study](docs/planning/drift.md#hop-01) separately in both arenas. Check hop pitch, drift lean, spark contact, charge timing and release trails. Use half speed to check wheel movement. In the regular game, compare A or D with Space against Space alone. Steer after a straight hop and check for a late dodge.

**GAME-15** — In Solo, turn and hop at speed. Check for a tight turn without a sideways kick. Hold boost. Check that it fires once at full charge before you let go. Repeat with a straight hop. In Friends, repeat after a host change and compare both screens. See [driving checks](docs/planning/drift.md).

1. **One PC with a controller.** Start with [Session H](#h--shift-cups). Highlight **Solo**, select **Campaign**, and use the break room locker. Check the five matches, Kevin’s copied outfit and rewards and Gary’s three phases. Check the [locker goals](#locker-checks--custom-01) after a restart.
2. **Headphones or speakers.** Run Solo Classic for steering and camera comfort. Check CAM-01, CAM-02 and CINE-02 through CINE-10 below. Listen to the warning, replay and victory cues. Compare mute and reduced motion. Try [Checkout Rush](#checkout-rush--mode-02-local-solo) on Cart Rave.
3. **Two PCs.** Use [Session C](#c--two-pcs--port-03b) with the same client and local room server. Test reconnect, focus, controller return, spectators and rematch. In [Session F](#f--blue-light-special--mode-01-solo-and-friends) join Friends late and change host near a Blue Light award. Confirm both screens show the same zone and score. Friends Checkout Rush is still pending.
4. **Midrange PC.** Use [Session G](#g--camera-and-graphics-review) at 1920 × 1080. Compare High and Ultra in The Storerooms in Solo and Friends. Log the hardware, respawns, rematches and any frame gap over 100 ms.

### UI-32 · Main menu

- [ ] Open each main menu item with a mouse, a keyboard and a controller. Check that B or Escape returns to the item you came from. Check that the cart stays beside Home, Solo and Online.
- [ ] In Solo, change mode, variation, arena and bots, then press Play. In Online, type a room code and join. Change arena with LB and RB on both screens.
- [ ] In Customize, rename the cart, re-roll it and open Challenges. Check that the new name shows on the main menu. Quit the desktop build from the menu.

### UI-31 · Round finish

1. Check the score popup, combo, Match Point and Sudden Death from the driving camera. Check that the KO receipt clears the touch stick.
2. Follow the replay into the podium and Results. Check a long winner name, the receipt total and unlocks. Scroll long slips on a phone. Select Play Again with a controller.
3. On a PC that uses software graphics, confirm that Play Anyway dismisses the warning once per session.

### UI-30 · Round start

1. Start Solo. Compare the aisle number and arena title on the loading screen and the flyover.
2. Check that the three bars count down with the voice. Confirm that GO! leaves the cart in view. Repeat with touch controls and reduced motion.

### UI-29 · Consistency

1. Open the [review set](docs/planning/ui-consistency.md). With a pad, change the Solo trial. Use LB and RB in the guide and Locker. Rotate the cart with the right stick. Hold a hue direction, enter a name, delete with X and move the mouse.
2. Set turn sensitivity and Steady Camera in Settings. Start Solo and check the values in Pause. Check directive contrast, replay labels and the receipt on a TV and a phone.
3. With two PCs, check the Ready Up control and reconnect messages. Confirm the messages leave the cart and touch buttons clear.

### UI-28 · Menus and desktop opening

- [ ] Review the [opening and arena captures](docs/planning/identity-pass.md). Compare menu focus, the selected action and the cart on a TV. Check the loading title and tip on a phone.
- [ ] With a new desktop profile, watch the first opening. On a second new profile, tap A during the studio mark. Check that Solo stays on the menu. Restart and check that the studio mark does not repeat.

### UI-27 · Rewards and interruptions

- [ ] On the [review branch](docs/planning/rewards-ui.md), check the five groups with a controller and a phone. Earn one item and several items together. Check the receipt after the replay. Check a locked preview, the arena requirement and loading tips.
- [ ] On two PCs, check Ready Up, host and guest focus, the reconnect warning and notice placement through a replay. Check the next round for stale rewards.

### UI-26 · Pause and Settings

1. On the [review branch](docs/planning/pause-settings.md), pause Solo during a turn. Check Resume, the frozen clock and the cart. Select Settings, adjust music and turn sensitivity, expand Advanced Display & PA and resume. Pause again and check focus starts on Resume.
2. Try a physical controller and a phone. Check focus, scrolling, volume, vibration and Resume. In Friends, check that Restart Round stays hidden and no input reaches the cart while the panel is open.

### HUD-01 · Versus HUD

1. Run Solo Classic with the [Versus HUD](docs/planning/hud-study.md). Check the center gauge during a boost, a turn in the air and at match point.
2. Check if you can read the leader, your score, cargo and boost without losing sight of the cart or the edge. Check long names and the zone arrow.
3. Try a controller and a phone. Check Boost and Hop during a combo. Record the screen size and first issue.
4. Check a directive during Blue Light. Read the rule and seconds while the zone objective and direction arrow stay visible.

### CAM-01 · Camera comfort

1. Open Solo Classic with `?room=solo&debugCamera=1`. Collapse **Camera tuning** to see the full view.
2. Drive straight at speed, then turn through a boost. Check the basket for vibration above 60 FPS. Take a side hit. Check the rim, the landing point and the first second after a respawn.
3. Compare with Steady Camera on. Check that the view stays level during contact. Stop if you feel discomfort.
4. Use **Copy settings** to save preferred values before you reload. Record the arena, display size and control device.
5. On two PCs, compare a guest wall hit with a landing. In a three-way tie, watch as a guest outside the tie. Knock out the host while two drivers remain. Both screens must follow an active cart after the explosion. Check that Play Again returns control to each driver.

### CINE-02 · Friends on two PCs

1. In the next Friends test, check both screens from ready-up through GO. Each player must see the arena title and their own cart at the end of the countdown.
2. Change arenas for the next round. Hold forward at GO. Check for a jump in the view or a change to the wrong cart. Record the arena, host or guest role and cart color if this occurs.

### CINE-03 · Impacts in the same Friends session

1. Take turns as the attacker. Compare a normal ram, a Nitro ram and two KOs by the same player within 1.4 seconds. Check both screens for one effect per hit and listen for duplicate sounds.
2. End a tied Classic round with a KO. Check for one gold receipt on each screen. Start a rematch and check that the receipt clears. With impact flashes off, check for a still receipt and no new spark bursts.

### CINE-04 · Victory and podium

1. In the same two-PC Friends session, let the guest win. Compare the winner, four carts, names and scores on both screens. Check the final KO receipt above second place. Listen for a clear voice over the chord and crowd.
2. Hold a gamepad button at the finish. Release it and press again. Only that screen should skip. Check that the other screen shows the complete three-second shot. Select PLAY AGAIN and check for leftover carts or text.
3. Enable Steady Camera on one PC. Check for a fixed view with all four carts and no flash or fountains. Compare with the moving view on the other PC.
4. Check that four lights rise with each podium. Read each name and score under the corner beams. In Cart Rave, check that glare stays off the winner and that the receipt opens without a freeze.
5. Watch a full shot on each side. Check that the neon shower overlaps the ribbons, foreground pieces and basket bounce. Check that confetti and ribbons fire from both floor cannons on a win. The fireworks must stay at the screen edges. Keep the carts and scores visible. Listen for a half-second wind-up and a weak pop on the losing side. Check that each cannon drops after it fires three pieces. One piece should land on the losing cart.

### CINE-05 · Play of the match

1. Play three Friends matches on two PCs. Get at least one ram in each match. Check that both screens show the same carts, hit, result and camera edit. Check the order of Trackside, Wheel to Wheel and Over the Edge. Watch the tires and forks in slow motion.
2. Hold a controller button at the finish. Release it. Press once to skip the replay. Press again after the podium starts to show results. Check that the other player can watch both shots. Swap roles for the next match.
3. Compare Steady Camera with the moving view. Listen for a clean stop on skip and a clear victory call. Check one KO and one hit without a KO. Check that the rematch clears the old shot.

### CINE-06 · Falls and results

1. On two PCs, alternate host and guest falls. Try a Red Rock Rim launch, the Cart Rave center hole, a Storerooms shaft and the Sundial splash. Watch the cart until it breaks apart. Check that the camera clears the deck before it moves to the new cart. Compare Steady Camera and reduced motion.
2. Compare the four podium names and scores. Check each player's own finish, receipt, controller focus and rematch countdown. Skip on one screen. Confirm that the next countdown fills both screens.

### CINE-07 · Power Surge

1. In the same Friends session, take turns as the attacker. Listen for one electric hit on a nearby heavy ram and a Nitro ram. Compare a light tap and a clean near miss. A fast approach can make a rising sound before a miss. It must not make the impact sound.
2. Check both PCs with headphones and speakers. Listen for clear voice lines during a hit. Check the SFX slider, mute and a rematch.

### CINE-08 · Cinematic sound

1. In the same Friends session, drive one cart over the edge. Listen for wind, the crash and the return on that player's PC. On the other PC, check that the wind does not follow a remote fall.
2. Compare the music with the last ten seconds on both timers. Check mute and the Music and SFX sliders. Listen for clear speech during the countdown and the podium.
3. Watch all three replay angles over three rounds. Skip first on the host and then on the guest. Check that only the local sound changes. Listen for one receipt per player. Start the next round and check that no sound carries over.

### CINE-10 · Replay, winner and music on two PCs

1. In the same Friends session, get within two points in the final 15 seconds. Tie before time runs out. Check that both players hear the build, the brief rest and the sudden death cue under the announcement.
2. Compare the replay expressions, wheel motion and winning cart on both screens. Skip the replay on one PC only. The other PC must finish the replay. The winner should land as the title arrives. Check Steady Camera on one PC and listen for leftover sound on the rematch.
3. Check the music slider and mute. Record the arena, build, input devices, volume and any difference between the two PCs.

### CINE-09 · Integrated carts and cinematics

1. Use the [integrated build](docs/planning/camera-feel.md#cine-09--new-carts-and-cinematics) on two PCs. Check that both cameras arrive behind the correct cart. Use controllers to test turning, a hard ram, a fall and the return to driving. Check that the visor and face stay attached.
2. Check that both players see the same replay with two complete carts and turning wheels. Skip on one PC. Compare all four podium carts, final scores and the winner. Check the next arena after a rematch. Use the sound and spectator checks in this session.

### GAME-13 / GAME-14 · Classic combat

1. Use Solo Classic with 80% turning and Steady Camera. Keep the default settings unchanged for other profiles.
2. On Sundial Station, ram a cart across the center. Repeat toward the edge. Before you check the score, say who lost cargo and how many points you expect.
3. In The Storerooms, release Shift before a corner attack. Repeat with Shift held until contact. Say which hit used boost and why. Check the points and the match receipt.
4. Repeat both attacks with sound. Record the first wrong prediction, a close miss and whether you want another round. Use a controller for the second set.
5. Check the right-side hit and spill message against the left-side incoming warning. Let another cart finish your target within three seconds. Look for ASSIST without points. In the last 30 seconds, check the arrow beside the leader's crown from more than 8 m away. Check that the receipt includes the best multiplier even if that chain earned no knockout.

### GAME-11 / GAME-12 · Center launch recovery

1. On Sundial Station, use 80% turning and Steady Camera. Compare a normal ram with a boost ram near the center.
2. After a strong launch, steer toward the platform during the second bounce. Check whether the cart turns before landing. Repeat with the steering released and check for unwanted rotation.
3. Repeat near the edge. Check that a clean hit can still knock a cart off.

### GAME-06 / GAME-07 · Turn sensitivity

1. In Test Drive, keep Steady Camera unchanged. Press Esc and set Turn Sensitivity under Controls to 100%. Drive a circle.
2. Repeat at 80% and 65% (the former Slow Turning setting). Stop if you feel discomfort. Return to 100% to restore default handling.
3. Check if you can follow a nearby cart through a tight turn. Report comfort and control separately.

### GAME-05 · Turning comfort and ram strength

1. In Solo Classic, press Esc and open Advanced Display & PA. Start with Steady Camera on. The game saves the choice on this device.
2. Try a short turn in each direction. Stop if uncomfortable. Compare with the setting off only if comfortable. Record the screen size, controls and setting. Note whether the turn, the impact or the return to driving caused discomfort.
3. Check a normal side hit and a boosted hit near the rim. Check whether the side hit feels familiar and the boost still gives you a chance to knock a rival out.

## A · Windows and browser · Steam test build and second PC

1. Install on a second PC. Join a browser friend by code. Try an old client and check the update prompt.
2. Switch fullscreen, Alt-Tab and return. Check audio focus. Reconnect the controller.
3. Finish all six arenas together. Rematch from Red Rock Rim into The Last Checkout. Compare belt movement and stationary tiles on both PCs. Test Arena is a separate port check. Disconnect the host, check control and score after migration, then rematch.
4. Report stalls and lost input. Codex compares frame times to Chrome before Wyatt decides on Electron.

## B · Browser checks · QA-01 triage

**MENU-LIFE** On desktop above Low quality, watch the main menu for 20 seconds. Move the pointer during the nod. Check that the cart follows it. Watch the tires during the nod and charge. All four must stay on the platform with a shadow under each tire.

The browser backlog has **two checks on two PCs and one launch-day check**. Wyatt [passed all 14 local checks on December 29](docs/planning/completed-work.md#december-29-local-review).
Keep the [original steps](docs/planning/BACKLOG.md). Shared setup does not merge verdicts.
The optional console also includes PREFLIGHT and EXPORT. Neither is a gameplay check.

| Setup | Disposition | What to judge | Existing checks |
|---|---|---|---|
| Two PCs | Human | Swap hosts and capture F8 on both PCs. Record guest motion and collision feedback separately. | NET-LAG-PT-2, SNAP-FINITE-PT-1 |
| Launch day | Defer until five people join | Fifth player enters another room | SHARD-PT-2 |

Use the same local build with diagnostics enabled on both PCs. Take the guest across the center of Sundial Station. Watch for a sudden camera jump near the blade. Press F8 on both PCs before each host swap. If the guest snaps back, note the time and keep the [replay timing](docs/guides/netcode-harness.md#guest-replay-timing) with the pair.

- Geometry and unit coverage supplement the driving-camera checks; they do not replace visual judgment.
- **SHARD-PT-2** has unit/PartyDO overflow coverage and previous 5/5 rig evidence. At launch, confirm that the fifth player enters another room when the first room fills. The game no longer tracks room names in analytics.

## C · Two PCs · PORT-03B

Run the [short frozen-build LAN session](docs/planning/port-03b-two-pc-playtest.md): room join, 60-second drive, one podium/rematch, host migration, and F8 evidence. Record the actual manifest bundle on both PCs.

## D · Eight baskets · Windows review

1. Open Customize → Basket. Select Night Shift. Check the full wrench angle. Use a controller to switch collections and reload to check the saved choice.
2. Check that the three Solo opponents have different baskets and spill their own items. Drive and boost with each basket. Check the view of rivals and edges as cargo changes. Compare the starting and full loads.
3. As a Friends guest, take a hard hit, tip over and fall with loaded and empty carts. Check that the selected items bounce and tumble. Check respawn and rematch for leftover items or default groceries.
4. On a physical phone, check the cart preview, all eight choices, Back and Done. QA-08 tested six browser sizes.
5. Record the build, device, quality setting and a clip for any issue. Check the death camera on a loaded fall and a second hard hit after earning more cargo. See shots/basket-12b/night-shift/ for the focused retest.

## E · Arena polish

See the [five-arena browser results](docs/planning/arena-review-5f03ecf3.md). Use a physical controller. On the [current Night Shift roof](docs/planning/windows-playtest.md#night-shift-banks), drive onto each bank from the middle and both sides with and without boost. Check diagonal climbs, landings, the exposed edge and the fan as host and guest. The [old ramp test](docs/planning/night-ramp-fix.md) under the high end applies only to the frozen comparison. Keep the current Cart Rave crowd.

1. Use the [six routes](docs/planning/arena-polish-review.md). Start with The Storerooms and Night Shift. Keep this session separate from the short PORT-03B network test.
2. Use a full room and controller only. Drive each route with a full basket. Repeat falls and rematch. Capture the same approach on Low and High from the driving camera. Keep the spawn, cart color and camera direction the same.
3. Record one result per arena with build, hardware, input, player count, route, both views and the first failed step. Attach a short clip for motion issues. Codex reproduces issues and checks fixes. Wyatt judges game feel.
4. Play one round on Red Rock Rim to unlock The Last Checkout in Solo. For [GFX-21](docs/planning/checkout-parity.md), approach the scanner on Low, High and Ultra. Check the far belt lines in motion, the amber warning and the Final Sale sign. For GAME-CO, hit the register low and high. Check the basket drop, a return to the deck and a glancing rim hit. Check for one knockout on a fall and none on a save. For GFX-25, drive one lap. Check that you can tell the clock square, mill, orchard and depot apart. Check that the sails stop with reduced motion. For GFX-24, watch the wheels and connecting rods as the train crosses the canal. Follow an outbound belt into a basket and check the amber arrows and impact bounce. Check that the train stays clear of the deck and the new steam and paper stop with reduced motion. For GFX-22, read the price from the cart. For GFX-23, turn toward and away from the register on Ultra and High. Check the top edge of the reflections for missing pixels and watch both pairs of amber lights through a reversal. Record frame gaps over 50 ms. For GFX-30, look above the roofs during a turn. Check the sun and the plane against the warning signs. With reduced motion, check that the plane, gulls and clouds stay still. For GFX-29, check the fields and towers above the shop roofs during a turn. Look for flicker or lost warning cues. For GFX-28, check that the shop windows show through the jets. Check that the new trim leaves the belt warnings and basket arrows clear. For GFX-27, look down near the corners. Check moving light below the waves, pier reflections and the ripples under each fountain jet. Compare Ultra with High. With reduced motion, check that the water stops. Open Solo in a fresh tab and check that the first steering input starts the music if autoplay was blocked. Check tree spacing and shop signs. Listen for both Checkout tracks across rounds and compare music volume with cart sounds. Leave the full-room result open until both clients show the register and moving belts. A gray Test Arena run counts only for port coverage.
5. **FALL-01.** On Night Shift, fall close to the tower and steer back toward a wall or corner. Check that the cart deflects away and keeps falling. On Cart Rave, take a sideways hit toward the outer wall. Watch the wheels at the joint below the rim. Check for clipping, a second upward bounce or a stop before the knockout. Check control after each respawn.

## F · Blue Light Special · MODE-01 Solo and Friends

Start with `?room=solo&level=zanzibar&rules=blueLight` (dev unlocks arenas; `?rules=blueLight`
also resolves as `bls`, and any unknown value plays Classic). Friends hosts can select Blue Light. Quickplay stays Classic.

**Friends.** Use the [two-PC checks](docs/planning/friends-rules.md#remaining-checks) on all five active arenas. Record guest zone visibility and scores before and after reconnect, host loss and rematch.

**Solo.**

1. Drive into the cyan ring and stop. A point should land after roughly 2.5 s inside; the
   `BLUE LIGHT` chip counts down the zone and reads `ZONE 1/3 · <side>`. Check that driving
   *through* the ring still pays a little (presence accumulates for the whole zone).
2. Watch the bots: all three should drive for the ring, ram whoever is in it, and score on it.
   Report whether they are too aggressive or too passive on Easy and Hard.
3. Confirm the zone is the **only** score: ram a rival off the deck and check that no points
   are awarded and the score float does not appear. The kill feed still logs the launch.
4. Let the zone reach its 5 s warning: the chip turns amber, reads `MOVES · <side>`, and an
   amber ghost ring marks the next target. Check that the ring is readable from the driving
   camera before the move, not only after it.
5. Play a round to the timer. Two carts sharing a zone accrue at the same rate, so a contested
   round usually ends tied → Sudden Death → the next zone point wins. Report whether that
   ending reads clearly.
6. Repeat on The Storerooms, Cart Rave, Night Shift and Red Rock Rim (the ring radius is
   clamped per arena — check the ring sits on solid deck and looks right on each). Record one
   line per arena with build, arena, first failed step and a clip for anything visual.
7. With `?diag=1`, the `zone` probe and the DEV `window.__cartClashZone()` handle report zone
   position, per-slot presence ms and next-award thresholds — attach those numbers to any
   "I was in the zone and got nothing" report.

### Solo route checks

1. Choose Blue Light Special in Solo. Try Standard, Circuit (six 25-second stops) and Crossfire (five 30-second runs). Check the warning and next ring on each unlocked arena. Campaign and Friends retain their usual routes.
2. On Cart Rave in Solo Checkout Rush, compare the normal pickups with Outside lane. Turn away from the pit after landing. Find the green checkout on the opposite side.
3. In Blackout, check that the pink pit edge and cyan lanes stay readable while turning. In Red gates, carry two bags through a red circle and confirm only one disappears. Leave and return to pay again. The gates cost one bag per entry and do not affect banked points.

### Checkout Rush · MODE-02 local Solo

**Local self-review · 33854581.** Production build and QA passed with 3,715 tests, Classic 200 steps, host 600 steps and Blue Light 9,000 steps. See the local gallery at `.diag-captures/checkout-and-locker.html`. The original Cart Rave Solo Standard recording `.diag-captures/rush-merged.ccr` from 026605c3 matched before RAM-SKID. On the merged branch the first difference was step 123, cart 1 X, expected −9.8637056350708 and observed −9.86385726928711. Substituting only the 798c82e4 simulation in an isolated run restored all 780 steps. The side-impact change intentionally alters lateral braking. Kept the original file. A fresh Standard recording `.diag-captures/rush-33854581.ccr` matched all 780 steps including bot decisions. Neither recording covers optional variants. Independent review and human checks remain open.

**Optional groceries.** Select Cart Rave and Checkout Rush in Solo. Use the dropdown below the modes. Select one trial at a time. Find the cyan halo off the launch lanes. Bank a golden pineapple for 5. A watermelon pays 4 and adds one carrying tier up to the normal maximum. Eggs pay 5 but break first on a scoring ram. A mystery bag reveals 1–6 at checkout. Clearance pays 4 for six seconds after pickup, then 2. A steal keeps the special value. Check the 18-second restock and try the same route in Standard. Only the pineapple has a separate fruit model. The other specials use marked paper bags.

**First-time player check · Cart Rave Solo.** Use the [audience test](ROADMAP.md#audience-tests-and-proposed-game-changes) with ten new viewers. Pause before checkout. Ask how many points the cart has earned, what the green ring will pay and why. After delivery ask who lost the bag and who scored. Compare a regular bag plus a steal with a single leader steal. The pair pays three on Easy and four on Medium and Hard. The leader steal always pays four. Ask whether they would bank or risk another pickup. Record the answer before explaining the rule.

**Driving evidence · 589420b8.** Automated keyboard runs on Hard used High WebGL at 1280 × 720 with sound off and the tutorial skipped. In the collection run the first two bags arrived at 0.72 and 0.93 seconds. A spill at 1.33 left one bag. A steal at 1.82 raised the value to four. Checkout at 2.00 replaced the steal message. At 8.25 the display showed 3/3, CHECKOUT +8 and STOLEN BAG · 3 PTS together. In the chase run one leader bag paid four at 13.52. See the local driving frames in .diag-captures/rush26.html and the two local reports in .diag-captures/rush26prod and .diag-captures/rush26stock.

In the two 150-second rounds, chasing scored 73 (first) and collecting scored 46 (third). Different matches and incidental steals prevent a controlled balance comparison. Of 89 sampled local notices in the chase run, 9 had another notice within half a second. The collection run had 16 such cases in 84 notices. Sampling can miss fast changes.

**First comparison · local Solo.** Choose Practice in the Checkout Rush options to protect the first load from rams. Falling still loses it. Compare with Standard. Check the steal name, scanner sweep, one beep per bag and the extra full-cart tone. Keep the green scanner, arrow and scoring. Test three visible bag values and a separate full-cart bonus. Put the bank total beside the player's score so the next target cannot replace it. Then test a short protected first delivery in practice only. Keep the normal round fast. Compare payout predictions and voluntary rematches. Automated driving cannot measure enjoyment.

1. In the Windows build or on localhost select Cart Rave, Checkout Rush and Solo. Drive over a gold bag. Check the arrow, the basket and the bag count. Listen for the pickup sound.
2. Check the value beside CHECKOUT. Bank one ordinary bag for one point. Bank three ordinary bags for four points. Listen for the bell. Drive through again with an empty cart.
3. Ram a loaded bot. Check that one, two and three bags drop one, one and two respectively. Steal a bag from a pink ring. Check the sticker, HUD and receipt. On Easy the steal pays two points, or five with two ordinary bags and the full cart bonus. On Medium and Hard the same loads pay three and six. Check the value after a spill. Compare the time to steal and the bot attacks on Easy, Medium and Hard.
4. Fall with a load. Check that the banked score stays and the new basket starts empty. Try Play Again and check steering with a controller. Leave Friends and other arenas for a later test.
5. Repeat the two shortest trips. Check that the bags alternate between the short and wide routes after delivery. Watch for BOT IN PURSUIT on Medium and Hard. Try changing direction before checkout. Check that a bot can challenge a one-bag delivery and that you can evade it.
6. Ram the sole leader. Look for the large cyan ring. Steal the bag and bank it for four points. Check if this gives you a reason to chase the leader. Repeat with a tie for first and check that the bag pays the ordinary steal price for the difficulty.
7. Open the [local Hard challenge](src/modes/README.md#checkout-rush--cart-rave-solo-test) with Easy saved. Check the difficulty at the start. Return to the menu and check that Easy remains selected.
8. On Hard, compare collecting ordinary bags, taking loose bags and chasing carriers. Check if the scanner shows a delivery clearly. Compare the sound and sparks on an empty cart hit with Classic. Ram a full cart near checkout. Listen for one clatter. Follow the marked bag through the flying groceries during a turn. Check for a blocked camera. With reduced motion, check that the scanner stays still and the extra groceries stay in the bag.

## G · Camera and graphics review

**GFX-7.** Approved on all six arenas. On midrange hardware compare default High with `?bakedGI=0` during a full match. Check loading and a live switch from Medium to High.

**GFX-BLUR.** Motion blur approved at 75% on Night Shift. It is on by default on Ultra. Scripted Solo drives passed in all six arenas. Drive the other five yourself, then compare with `?motionBlur=0`. Check that your cart, rivals about to hit you and the edge stay easy to read. Boost, steer through a hop, take a hit, fall and respawn. Look for trails, halos around carts and discomfort in fast turns.

**GFX-31.** All six decks approved. Compare fresh High and Ultra starts with `?deckMaterials=0` on slower hardware.

**GFX-32.** Approved across all six arenas. Ultra WebGPU uses temporal AA by default. Compare with `?taa=0` on slower hardware and watch for trails after respawn.

**GFX-35.** [Four-cart results](docs/planning/night-shadow-pass.md#full-room-rounds). Look for stalls on Night Shift High and Storerooms Ultra. Check the paper and foil near the driving camera. Checkout has short-drive evidence only.

**GFX-34.** Compare High and Ultra against `arenaAir=0` in full rooms. Check Sundial gusts, Red Rock grit, Checkout receipts, Storerooms lint and Cart Rave foil for visibility near edges. Check rematches and arena changes. Night Shift keeps its separate switch.

**GFX-33.** Approved on all six arenas. Compare default High and Ultra against `impactParticles=0` under sustained pileups. Check first-hit hitches, rematches and lingering debris after arena changes. Compare default Night Shift steam and dust with `nightParticles=0` on High and Ultra.

**GFX-6.** On midrange hardware, drive at GO on Night Shift High. Check the countdown for early labels or a faint HUD. Watch for three, two and one lit bars before GO. Check the first combo timer, scoreboard dip, knockout stars and the first close pass by a rival. Watch the name tags and charge the boost meter. On The Storerooms Ultra, watch the floor arrows during the opening pan. Turn into a floor opening and check the wheel reflections through the fall. Check for pauses at GO, first boost, fall and respawn. Compare Hot Rod, Heart Rush and The Last Apple on High and Ultra. Watch the traveling reflection on your cart and on NPCs after respawn. Orbit and Diamond get a white sweep. Storm and Cubes add a white flash. Classic, Stripes and Checker stay dry. Repeat in Friends.

**GFX-LIGHT.** Approved and on by default on High and Ultra. Compare the default with `lighting=0` in all six arenas, first on midrange hardware. Drive toward the lamps, the sun and the deck edge. Check that edges, exits and cart colors stay clear through the haze. Watch the floor reflections in The Storerooms while turning. Use `volumetrics=0`, `reflections=0` or `probes=0` to judge one at a time. Turn Post-FX off on Cart Rave and check that the light cones stay.

**GFX-5 Cart Rave.** Compare the new default with `raveGrade=0` on High and Ultra. Turn across the neon rings. Check the black floor, center opening, reflections and team colors.

**GFX-5 The Storerooms.** Compare the new default with `storeroomsGrade=0` on High and Ultra. Check dark shelf detail, floor openings and cart colors under fluorescent lights. Watch the VHS tracking band while turning.

**GFX-5 The Last Checkout.** Compare the new default with `checkoutGrade=0` on High and Ultra. Check the belt stripes, reflections, platform edge and sky.

**GFX-5 Red Rock Rim.** Compare the new default with `redRockGrade=0` on High and Ultra. Check sunlit sandstone, the shaded canyon walls, tire tracks and the sky.

**GFX-5 Sundial Station.** Compare the new default with `sundialGrade=0` on High and Ultra. Face the sun and turn away. Check the yellow rim, cart colors and shadow detail.

**GFX-5 Night Shift.** Compare the new default with `nightGrade=0` on High and Ultra. Check the roof edge, wet reflections, boost arrows and cart colors.

**GFX-4B ambient occlusion.** On WebGL High with Post FX on, compare the default view with `ao=0` on the same route. Check narrow gaps at the wheel mounts and shelf bases. Look for dark outlines, shimmer in motion and changes to bright signs. Switch Post FX off and back on.

**GFX-4A Night Shift reflections.** On High and Ultra, drive across the wet patches near the center and turn toward the colored stage lights. Check the cart reflections against the shadows. Climb a bank and look back from the deck. Check for a bright edge or a second image above the roof. Select Play Again and check the same route.

**GFX-3 directional shadows.** Compare Night Shift, Sundial Station, Red Rock Rim, The Last Checkout, The Storerooms and Cart Rave Solo on High and Ultra. Start with the default shadows, then add `shadows=0` to disable moving shadows. Check the shadow under each cart on the bank and raised deck. Check for dark patches, floating circles and flicker during a jump. On Sundial, cross the podium and inspect the sunset shadows near the blade and the outer edge. On Red Rock, jump on the raised sandstone and drive off the rim. Compare moving shadows on High with static scenery shadows on Medium. On The Last Checkout, cross the belts and scanner. Check for a second dark circle and make sure the arrows stay clear. In The Storerooms, check the ceiling shadows across the center aisle and at the four pit edges. In Cart Rave, circle the glowing center hole and cross the label onto the vinyl. Check that the shadow follows the cart as the record turns and ends at the rim.

**KO-BLAST** — Compare a single KO and overlapping KOs in Cart Rave on Medium, High and Ultra. Check the fireball shape, ember size, smoke and floor reflection from the driving camera. Watch the fade before respawn and after a Sudden Death elimination. Check the podium and Play Again. Repeat with reduced motion and impact flashes off. Record any hitch on a midrange PC.

1. Record the Windows commit and bundle. Test the merged CAM-01 and CINE-09 camera. Use a physical controller. Check basket vibration above 60 fps, fast turns, a side hit, wall clearance, a fall and the first second after a respawn. Repeat with Steady Camera. Stop for discomfort. On two PCs, compare a guest wall hit with a landing. In a three-way tie, eliminate the host. Both spectators must see a surviving driver after the explosion. Check control after Play Again.
2. Compare the same route on High WebGL and Ultra WebGPU. Check the vinyl sweep and close flashes, shelf lights and pit, rooftop windows and steam, desert heat and dust, and ocean and lamp. Record each arena separately. Check reduced motion and flashes off.
3. Check impact sparks, objective rings, debris, Blue Light messages and rematch cleanup. In the local Checkout preview check the register, paper bursts and two-second belt warning. Verify the direction from a stationary tile.
4. On GFX-REG, check water flicker, heat and windows in motion. Repeat Sundial Medium on an idle GPU. Keep Wyatt's current crowd. Repeat the wall approach and low guards on the Night Shift candidate. Keep controller feel separate from automated clearance.
5. For GFX-ROOM, record the CPU and GPU of a midrange PC. Use 1920 × 1080. Play The Storerooms in Classic with four carts on High and Ultra. Use Play Again on each tier. After each fall, check for missing or duplicate groceries. Record the clock time of pauses at the start, after falls and during the last five seconds. Keep Solo and Friends results separate. See the [automated timing check](docs/planning/gfx-room-hud.md#repeat-the-storerooms-check). On the first Ultra rematch, record the time from Play Again to GO and the clock on the first playable frame on both PCs.
6. For CART-LUSTRE, rotate the blue cart in Customize. Check both lower edges of Classic and Circuit. Check that the pattern continues up the handle supports. Check the black grip, tire tread and silver casters. Check the saved Maze label (Circuit), both rows of Waves, the restored Orbit planets and the smaller Diamond facets. Stop rotation. Diamond should have a moving silver glint. Cubes should have moving rainbow edges. Turn off impact flashes or enable reduced motion. Both effects should stop at a fixed angle.
7. Compare High and Ultra from the driving camera. After a fall, check the paint, glasses and face. Record the map and time of each pause during the first boost, a spill or a return to play. Include Sundial Station, Cart Rave, Night Shift, Red Rock Rim and The Storerooms. On Cart Rave, note when a Breakfast of Champions basket fills. On Red Rock Rim, note the first return of each bot.

Record build, controller, hardware, resolution, renderer, actual tier and route. Keep each failed check open in [TASKS.md](TASKS.md#open-issues).

### CAM-02 · Rival carts

**Angle and visibility update · 2026-12-19.** Cart Rave now uses the Sundial angle limit for drivers and spectators. A rival that blocked the center line stays translucent for up to 90 ms after it clears that line. The effect ends sooner when the rival moves away. The respawn fade, Steady Camera and driving controls are unchanged.

Codex self-review repeated the round 2 route on Hard with the standard camera, automated keyboard input, High WebGL and no concurrent video encoding. Round 4 reached the podium with 14 points. The camera stayed above the floor during all five checkout groups and the rest of the drive. The player stayed visible during 21 crossings, including two with simultaneous rivals. Close hits can still bring the player's wheels near the lens. All five respawns showed movement during the fade. The longest frame gap across the five returns was 25 ms. The earlier 151 ms gap did not recur.

The angle test used the recorded vertical direction and timing of four round 2 hits at a fixed driving height. All four dipped below the floor with the earlier setting. None did with the limit. This check isolates tilt and does not recreate collision physics. Saved positions from Classic, Blue Light and Checkout Rush still covered all 31 original obstructions. Local clips and full rounds are in `.diag-captures/angle-review.html`. See `pack-4/metrics.json`, `pack-4/change.json` and `angle-profile.json` in the same directory.

**Hard playtest on `68ab397c` · 2026-12-19.** Codex self-review used automated keyboard inputs in three full Cart Rave Solo rounds on High WebGL at 1280 × 720. Each round reached the timer and podium. The driver chased carriers in round 1 and intercepted them at checkout in rounds 2 and 3. The latter two routes also took deliberate risks at the pit. The probes only observed gameplay. A group means the player was inside checkout with at least two rivals within 5 m of the player and 6 m of the checkout center. Gaps up to 250 ms count as one encounter.

| Round | Camera | Player points | Groups | Driving camera below floor | Respawns |
|---|---|---:|---:|---:|---:|
| 1 | Standard | 63 | 3 | 2 | 3 |
| 2 | Standard | 14 | 2 | 4 | 14 |
| 3 | Steady | 13 | 3 | 0 | 8 |

- **Main issue.** After checkout impacts the standard camera followed the cart nose up. The view went below floor height for 0.27 to 0.66 s while the player was still above the deck. See round 1 at 63.3 s and round 2 at 98.7 s. Steady Camera kept the ring visible even during a roll. Hits differed between rounds. Try the existing Sundial upward angle limit on Cart Rave before changing ordinary driving.
- **Rivals.** All 442 frames with detected obstructions showed translucent geometry. The player stayed visible. At 62.8 s in round 2 the blue cart became solid while it still filled much of the screen. The center line alone can clear too early. At 25.8 s in round 3 two rivals crossed the line together.
- **Respawn.** The cart moved in the first 100 ms of each fade. Median fade time was 260 ms. The timer ended the last round 2 fade early. One round 3 return had a 151 ms frame gap while another video was encoding. Other returns had gaps of 32 ms or less. Repeat under isolated load before assigning a cause.

Local recordings, slow motion and full rounds are in `.diag-captures/pack-review.html`. See `.diag-captures/pack-{1,2,3}/metrics.json` for timestamps. Controller, Friends and independent review remain open.

1. In Cart Rave Solo, take a rear hit in Classic, Blue Light Special and Checkout Rush. Turn through a group at checkout. Check that the floor stays in view when the cart tips back. You should see your cart through the rival's frame. The rival should keep its color and get fainter near the lens. Its normal finish and cargo should return as it passes. Carts beside and ahead of you should stay solid.
2. Drive off the edge. Hold the throttle through respawn. Check that the death view fades into the live driving view and that you can steer at once. Try a controller, Steady Camera and reduced motion.
3. In Friends Classic or Blue Light, check the guest view during a close pass and respawn. Check the followed driver during Sudden Death. Leave the separate CAM-01 candidate on its own branch.

Codex self-review on 2026-12-19 covered six controlled rival positions per Solo mode in Chrome. Checkout Rush used High WebGL, Classic used Ultra WebGPU and Blue Light used Low WebGL with Steady Camera. Across 427 frames, the renderer showed translucent rivals in all 189 cases that blocked the view. The player stayed visible. No rival stayed translucent after it passed. The translucent model omits the grocery batches. Normal cart materials stay intact.

Three controlled falls covered the same modes. The Checkout Rush camera moved about 51 m at respawn. The death view faded over the live spawn view for 260 ms. The cart moved under keyboard input during the fade. Reduced motion took 140 ms in Blue Light. See the local `.diag-captures/camera-review.html`, `cam-pane-*` and `cam-respawn-*` captures and [camera view tests](tests/effects/cameraView.test.js). The checks cover visibility and timing of the fade. They do not measure sustained frame rates.

Earlier test on `411a2ded` used Chrome at 1280 × 720. Before the fix, three 78-second drives recorded 21 obstructed frames in Classic, nine in Checkout Rush and one in Blue Light. A geometric check against those saved positions cleared all 31. After the change, three Hard keyboard drives had 30,957 visible follow frames. In 71 frames, 74 rival models crossed the line to the player. That build hid all 74. The simplified body bounds also covered some near misses. Every group of hidden frames ended with a clear view. The longest group lasted about 0.21 s.

Six controlled poses per mode passed on High WebGL, Low WebGL with Steady Camera and Ultra WebGPU. They covered the lens, mid-distance, a side pass, a cart ahead, a second obstruction and recovery. These concurrent runs checked visibility only. Local traces and views are in `.diag-captures/cam-{traffic-before,fixed-traffic,before,fixed-high,fixed-low,fixed-ultra}-*`. Use `.diag-captures/obstruction-trace.mjs` for the saved positions and [camera tests](tests/input/cameraBlockers.test.js) for repeatable cases.

<a id="h--shift-cups"></a>

## H · Campaign

**Current Windows build.** Select **Solo → Campaign**. Record the match number and first missing prop, unclear cue or incorrect route. The W3 package `7a570f43 / D-j37jCD` predates the current Gary fight and cinematics. Use it only for comparison.

**CH1-W3.** [Ten staged visits](docs/planning/windows-playtest.md#december-29-windows-checks) covered the next action, papers, cans, temporary manager, staff fridge, toy, parking and live motion switch. Check the portrait layout, lighting, aisle clearance and station labels by eye. With physical controls, try the clock, schedule, Locker and Arcade. Use Next Match, Break Room and a retry. Keep any controller issue under PT2-MENU.

**Acting and picture pass.** Watch Scenes 2–9 from Cinematics. Check that each face matches its line and that the focus blur stays subtle. Check Employee of the Month before Match 2. Watch the frame rate at 1080p on High. Repeat one scene on Low and one with reduced motion.

**Where’s Dennis?** Challenge Gary after qualifying first or second. Check the opening line, empty shelf, glasses, peel transfer and clipboard crack. Check the short rematch and full Cinematics replay. Confirm the first attack waits for the countdown.

**Staff Refreshments.** Start Match 5. Check Gary’s warning and Wayne carrying the tray. With sound off, check the inverted cup, Kevin looking at Dennis and the blue light. Check the short retry and the full Cinematics replay after a result.

**Freight Elevator and offscreen staging.** Check the unseen pull at 11.5 seconds in the opening. Check the Cart Rave crowd and headphones at the empty booth. On the first trip to Match 4, check Karen’s switch, the copied glasses, the recycling press reveal with sound off, Karen pressing CLOSE inside the cab and the arrival on the Night Shift deck. Repeat with flashes off. Check the short retry and full Cinematics replay.

**On the Road.** Start Match 3. Check that the soup can reads clearly with sound off. Watch the 46 to 47 count, Wayne’s check mark and Kevin’s reaction. Check that the can touches Wayne’s tire and rolls back. Listen for the latch as the tomato shutter closes. Check the short retry and replay from Cinematics after a finish. Confirm progress stays unchanged on replay.

**Employee of the Month.** Start Match 2 from the punch clock. Check the player reaction, the rotating striped sleeve against Dennis, Wayne’s look at “Thursday” and the award title under the glass. Check the short retry and full replay with reduced motion.

**The Third Principle.** Start Match 1 from the punch clock. Check the whitewalls, empty mug and Dennis sticker. Check the shelf cans and crate labels behind Wayne. Read Gary’s supervisor badge as the camera tilts up. Check the signs for blur and shimmer. Listen for the cut on “And” and the squeak. Check the short retry and the full replay in Cinematics.

**Personal Expression.** Skip the first opening. Watch Kevin when the door opens. Check that Kevin already has your paint. Watch the two-second stare, delayed tilt and empty mug. Check the punch clock after a skip. Replay **Personal Expression** from **Cinematics** with different paint. Check that the same title has focus after the replay.

**Opening review.** On a fresh profile, check the [75-second opening](docs/planning/produce-problems-opening.md#revision-2--pass-08). Watch the cart turn back at the printer. Check the narrator against the music and the floor switch against the click. Confirm that the receipt has the menu name. After the cut, reopen Campaign and check that it returns directly to the punch clock.

**Windows playtest · CAMP-01–05 and CUSTOM-01.** On `cart-clash`, highlight **Solo** and select **Campaign** in the mode panel. Use the [test schedule and controls](src/progression/README.md#play-the-local-prototype). Beat Gary and check that Unauthorized Break unlocks. Listen to the [Chapter 1 voices](docs/planning/produce-problems-audio.md#chapter-1-voice-and-effects-pass) alongside music and effects.

1. With a controller, open the schedule, change difficulty, return and open the locker. Check focus when you return. Check the locked arcade. Use the clock to play.
2. Check that Kevin wears your paint in Match 1 after watching or skipping the intro. Knock Karen out. Beat Kevin. Select **Standings**, return to the room and find Karen’s complaint. Change paint and replay a match. Check Kevin’s updated paint, copied pattern and the four distinct name labels. Check glasses, basket and expressions after the next three finishes ahead of Kevin. Check accessories after a fall.
3. Retry in the same place with a higher score. Check that all four finishes stay unchanged. Improve that place and check all four totals. Reload the same address and confirm the standings.
4. Select **Free Drive**. Hit the trophy shelf, vending machine and coffee counter. Park with B. Check every trophy returns. Repeat with reduced motion.

**CH1-W2.** In Classic, knock Karen out and watch for a marked complaint. Check that she pursues the attacker briefly after respawn. Follow Kevin at speed and look for a parallel run and a hop. Approach Wayne from his corner. Check that he attacks at close range. Confirm Blue Light and delivery objectives still work. Watch for cans, parcels and Gary’s bananas at the rim. Check Karen’s winning checklist, Kevin’s double celebration in second and lowered glasses in fourth. Repeat with reduced motion and skip the podium. Check that the next match starts with normal glasses and no grudge.

**CH1-W1.** Find the Sundial Station brochure on the locker and Gary’s photo with Dennis after Match 2. Check 31 days on the safety sign after an unsuccessful qualifier. Start Gary’s challenge and return to see zero. After victory, reload and check the gold banana beside five trophies. Hit the shelf and park. Check that all six return and the arcade stays locked.

**PRES-028 · Presentation review.** Check the side stations in landscape and portrait. Ram the vending machine and hit Little Gary again. Confirm he slides and stops. Watch the Match 4 elevator with sound, with flashes off and with reduced motion. Check all five subtitles, the silent attendant, immediate skip and the 1.6-second retry. In all three Gary phases, compare the tie, glasses, remaining crates and vent warning with the cart contact points in a narrow aisle.

**Full chapter session.** Use the [first playable chapter](docs/planning/shift-cups-work.md#first-playable-chapter). Keep a clean profile and a copy of an existing save. Record the build, controller, difficulty, schedule, retries, chapter time and pauses.

1. On a fresh profile, watch the [opening](docs/planning/produce-problems-opening.md#first-playable-cut). Check your cart, the name on the receipt, the missing back row and the prize. Listen for the narrator over the music. Skip on another fresh profile. Both routes must open the break room once. Select **Cinematics → Another Day at Work**. Watch or skip the replay. Check that the same title has focus and **Back** returns to the room with the same progress.
   Use only the controller to reach the schedule, locker, punch clock and locked arcade machine. Try free drive, topple the trophies and return to menu controls. Confirm awards return on reentry.
2. Play five matches with Karen, Kevin and Wayne. Check three home matches, two trips and all three modes. Watch one trip, skip another during loading and check for black frames, repeated intros, lost input and sound cuts.
   **CH1-W4.** On a fresh Cup save, play Match 1 and Match 3 for the first time. Do it once with **HINTS** on and once with it off. Are pits, boost, hop, stealing and banking clear? Compare the [six written tips](docs/planning/windows-playtest.md#first-visit-tips) after playing.
3. [The timed retry](docs/planning/windows-playtest.md#packaged-campaign-at-1080p) moved a staged third-place profile to second and unlocked Gary. In a player session, finish outside the top two and replay one match. Check all four standings, rival reactions and the 10/7/4/1 table. Change difficulty and restart the game. Confirm no lost progress or duplicate rewards.
4. **CH1-W5.** Fight Gary on Easy, Medium and Hard. Check that he keeps chasing, charging and throwing. Note when an exchange is unclear or a hit feels unfair. Dodge a charge, then hit him while he is winded. Hit him during a wind-up. Break one crate and stop the restock. Lure him into a vent. Turn **HINTS** off in the pause menu and see if the fight still explains itself. Take a banana, then a peel, and check that the spin feels fair near a shaft. Lure Gary over a peel. Break a crate at low speed and at full boost. Check his size and contact points in each phase. Read Gary’s warnings with sound off and reduced flashes. Return a banana. Quit in phase 2 or 3. Continue and win. Check that the no-retry stamp stays locked. Restart at phase 1 and win in one fight. Send Gary over the edge with his own banana for the second stamp.
5. Reload. Check both stamps, the five saved results and the original Solo arena. Return to ordinary Solo. Check for four normal carts. Record confusing cues, jokes that lost their timing and any reason to skip a repeat.
6. Check Karen’s ticket and binder, Kevin’s cans, Wayne’s scanner and Gary’s bananas, tie and gold rim. Watch their glasses during hits and falls. Check for gaps, flicker and extra frames. Review the [voice and effects mix](docs/planning/produce-problems-audio.md) on speakers.

**One Minute Late.** Compare A and B. Check the sticker-free trophy and missing poster. Watch muted for the change from 8:15 to 8:16 and the camera turn. Confirm replay leaves the cup save unchanged.

**Acting Manager.** Check refrigeration and the next combat warning. Retry from each saved phase. Watch losses 1, 2, 5 and 10 with sound off. Check the clock, shutter and clipboard. On victory, check the organic sticker, new badge, photograph and folder. Repeat with reduced motion and sound. Skip during a line. Check rewards, loss count and controller focus.

### Locker checks · CUSTOM-01

**Expansion.** [Local checks](docs/planning/windows-playtest.md#combined-windows-checks) covered one purchase, the two Stock controls and the parts count. With physical controls, compare the 12 colors in Shades, Wheels and Grips. Check their order and names. Equip Lagoon for all three. Restart, select Stock for wheels and check that the grip stays Lagoon. Repeat for grips. Check that Parts counts only employee items. Use a controller to reach Stock and all 12 colors, shades and patterns. Turn the cart to see the foil on Hot Rod, Heart Rush and The Last Apple. Check each design from the driving camera. Try reduced motion. Check Sweet Tooth, Rocket Fuel, Got Milk? and Alien Abduction at every fill level. Look for gaps, floating items and items through the sides. Check both screens during a spill and after a rematch. Test the original eight baskets on an old profile. See the [unlock goals](docs/planning/shift-cups.md#basket-collections).

**Items 24 and 25 · Live arena menus.** [Option C](docs/planning/menu-study.md) is the default. Check the arena when you enter and leave the Locker. Check Circuit and Waves in pink and blue. Check locked items, focus, text entry and Break Room stations with a physical controller. Check the lobby rules, ready state, next round and Play Again. On a phone, change quality and expand the pause controls.

Use the packaged game or a local browser with `?devUnlocks=off`. Open Customize from the menu or the break room. Select **Equip** to apply a change. **Back** discards the preview. Use separate test profiles. Keep the original save.

1. Start with a new profile. Check Groceries, nine basket prices and two basket goals. Earn points in two modes. Open an older profile and check that the original eight baskets and the previous selection remain available.
2. Finish ahead of Karen without a knockout. Check her fixed look. Knock her out and finish ahead in a single match. Check her stamp and individual parts. Try a replay that keeps the previous place.
3. Beat Gary from a checkpoint. Select him before earning either stamp. Earn each stamp in a different fight. Check the parts and the original outfit on My Cart.
4. Check the staff board and time card. Find the three rival goals and two boss goals. Look for accidental clues about the redacted employee. Check the controls with a physical controller.
5. Try locked items together. Read each goal beside the cart. Check that the equipped outfit stays intact. Earn all its parts. Equip the look, reload and check My Cart. Change one part and use Back to discard the preview.
6. Finish a round and compare the receipt with the [Store Credit payouts](docs/planning/shift-cups.md#store-credit). Finish a challenge and check its bonus. Try a spectator, a quit and a repeated result. Buy an item with two presses, equip it and restart. Check that an item you can't afford says how many points are missing. Check each feat just before and at its target, with both routes to Storm.
7. Stop two Jackpot reels at 7. Leave the third at 6. Change modes and reload. Complete the last reel. Check a single permanent unlock. For Claw Machine, knock out one opponent three times. Then knock out three different opponents in one round. Only the second case qualifies.
8. Repeat the goals as host and guest. Keep a record of which round grants each reward. Check an old profile with earned Diamond and a second with 14 bot knockouts, which turn into points once. Check that the balance does not grow on the next start. Check the selected pattern and color after reload.

**Chapter 1 time card.** Check the [five approved prizes](docs/planning/shift-cups.md#chapter-1-time-card) on Part-Time. Finish ahead of Kevin, change paint, then finish ahead of him again after he copies it. Check that the standings open directly. Confirm the headset and sports glasses remain available after a restart. Repeat the win and check for duplicate grants. Beat Wayne away, reload and beat him at home. Check each stamp and both parts once. Repeat the goals without changing the stamp count.

**Lobby.** Try four Garys and two Kevins. Check that Ready responds during an animation. Watch the seat marks and the saved looks on late join, host change and rematch.

## I · Campaign completion

**Future session with spoilers.** Use [CAMP-06 through CAMP-09](docs/planning/shift-cups-work.md#finish-the-campaign) when available. Record the profile state before and after each test. Use separate saves to test both orders.

1. Play each local rival and boss. Compare attack warnings, difficulty, voice timing, camera comfort and all six travel sequences. Check the break room over time. Keep the last profile redacted until discovery.
2. Finish the championship below and above the old 24-stamp threshold. Verify Derg always follows the Auditor. Skip, lose, resume and finish the final Classic duel. Check the coffee, gate, beach, resignation denial and post-credits sip. Confirm silent acting works with audio muted and every spoken cinematic variant has subtitles.
3. Test 29 stamps with victory, 30 without victory and both prerequisites together. Verify the final cart, completion title and persistent rewards. Check that every character is attainable on Part-Time.
4. Enter Endless Shift. Check a fifth-round boss, warning removal, save and resume, third strike and termination letter. Review recorded evidence for round 100. Verify the campaign save survived.
5. Test the Directory and playable looks in a full lobby. Try four Garys, paired reactions, late join and rematch. Verify readable player identity, normal handling, no boss powers and no delay to Ready.

## Results

2026-12-29 · CH1-BUILD · Codex · Windows x64 `c313bee9 / Dnf-88Uz` · [Package and comparison evidence](docs/planning/windows-playtest.md#december-29-windows-checks). The player checks in the [focused route](#combined-windows-build) stay open. Use the private shortcut on a separate save.

2026-12-29 · GFX-6 and GFX-ROOM · [Local 1080p results](docs/planning/windows-playtest.md#full-rounds-and-rematches). All eight Solo rounds passed. Both clients paused together in Friends Ultra on Cart Rave and Red Rock Rim. All 358 local grocery returns passed. Check the first bot respawn on both PCs. Keep the first short Storerooms rematch separate from its complete repeat.

2026-12-27 · PLAYTEST-02 · Wyatt and Codex · Windows Electron `bc860199 / CjGxyrJN`. Medium Solo collision comparisons and AUDIO-REPLAY passed. Both Part-Time Cups finished first. Gary passed. Earl is parked. [Findings and limits](docs/planning/playtest-02.md#closeout) · [Owners](TASKS.md#next).

2026-12-19 · PLAYTEST-01 · [Integrated Windows checks](docs/planning/windows-playtest.md). Codex self-review. QA, replays, local arena drives, packaged locker, video playback and save checks. Record controller, listening and two-PC results separately.

Wyatt accepted the GAME-14 improvements on local commit `655ffefb`. Individual controller, comfort and assist checks remain open.

Append one line per session with date, build, setup, passed IDs, failed IDs and owner.
Return bugs to the responsible owner in [TASKS.md](TASKS.md).
2026-12-19 · CAMP-02 / CAMP-04 / CAMP-05 · `codex/camp04-05` · [Local Chapter 1 evidence](docs/planning/shift-cups-work.md#camp-04). Five separate timed matches saved. One accelerated schedule tested checkpoint recovery. A Full-Time keyboard run earned both stamps and returned to Solo. Check balance, physical controller input and speakers with Wyatt.
2026-12-19 · CAMP-02 / CAMP-03 · `codex/camp02-03` · Chrome, keyboard, mouse and simulated controller. Local H route passed with a controlled knockout, accelerated result and a separate legacy save. [Evidence](docs/planning/shift-cups-work.md#camp-02). Wyatt checks physical controls, readability and comfort.
2026-12-19 · CAMP-01 / CAMP-02 · Local Chrome on `codex/camp01`. H2–3 partial. Build `index-Cy_nrbTm` completed one normal 150-second Classic match and restored its result. The accelerated three-mode run caught a stale difficulty. The corrected run passed all three settings, qualification by retry and return to Solo. Two local Friends clients and Test Drive passed isolation checks. [Evidence and open checks](docs/planning/shift-cups-work.md#camp-01). Wyatt reviews controller feel.
2026-12-17 · GAME-13 · a101b36f · Chrome Solo Classic, 80% turning, Steady Camera. Four automated rounds reached the receipt. Human verdict pending. Wyatt reviews [combat findings](docs/planning/game-13-combat.md).
2026-12-17 · GAME-14 · index-B-XiJKXR · Chrome Solo Classic, The Storerooms, 80% turning, Steady Camera. Named boost spill and 2× receipt passed. Local two-client ram cue checks passed 5/5. Wyatt checks human readability. Independent review open.
2026-12-19 · CAM-01 · 056660eb · Sundial Friends High. All 13 spectator checks passed on one PC. Wyatt checks comfort. GFX-REG · 22e61858 · [Local comparisons](docs/planning/camera-arena-review.md). Codex holds the graphics patch. Sundial Medium timing remains open.

**GFX-36.** Night Shift High and Ultra. Check the warm and blue windows above the roof during a turn. Check the brushed metal stage housings and spinning AC fans under neon lighting.

**GFX-37.** Check Sundial booth frames, rail posts, trim and rooftop equipment in sunset light on High and Ultra. Compare against sundialMaterials=0, which also disables detailed deck wear.

**GFX-38.** Check the diagonal black and yellow band across the Sundial corners and beside the bollards.

**GFX-43.** Cart Rave booth finishes approved. Check for a brief pause on Ultra during the first 15 seconds of driving, including falls.
