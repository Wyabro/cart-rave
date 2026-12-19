# Human playtests

Use the [numbered work order](TASKS.md#next) to select a session. No session is scheduled. Codex checks the build first. Group checks by setup.
Record build IDs, hardware, result and the first failed step. Attach a clip for visual issues.

## Group the next review by setup

1. Codex checks the latest build and links short clips for GAME-01 through GAME-07 as available. Flag missing events.
2. Wyatt uses one Solo Classic session to check scoring instructions, impact direction, launch and respawn comfort.
3. Use session E for arena and controller feel. Keep remote hit timing in the multiplayer checks.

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
3. Finish all six arenas together. Disconnect the host, check control and score after migration, then rematch.
4. Report stalls and lost input. Codex compares frame times to Chrome before Wyatt decides on Electron.

## B · Browser checks · QA-01 triage

Triaged on `b0c49777`: **14 human, 1 automated, 0 exact duplicates, 0 obsolete**.
Keep the [original steps](docs/planning/BACKLOG.md). Shared setup does not merge verdicts.
The optional console also includes PREFLIGHT and EXPORT. Neither is a gameplay check.

| Setup | Disposition | What to judge | Existing checks |
|---|---|---|---|
| Solo | Human | Launcher feel, impact and boost clarity, sunset contrast | NIGHT-SHIFT-POLISH-PT-1, PREMIUM-UPGRADE-1, SUNDIAL-COAST-1 |
| Mobile | Human | HUD readability during boosts | PREMIUM-UPGRADE-1 |
| Slickrock | Human | Canyon depth, fin bases, wall shapes, daylight and dust at speed | SLICKROCK-ART-PT-1, SLICKROCK-FACES-PT-1, SLICKROCK-GEOLOGY-PT-1, SLICKROCK-LIGHT-PT-1, SLICKROCK-SPINDRIFT-PT-1, SLICKROCK-WALLS-PT-1 |
| Storerooms | Human | Sign size, inward dust and wet floor visibility | STORE-SIGN-SIZE-PT-1, STORE-SUCTION-DRIFT-PT-1, STOREROOMS-FLOOR-PT-1 |
| Two PCs | Human | Check the guest view for jumps. Capture F8 on both PCs. Batch the session; record separate verdicts. | NET-LAG-PT-2, SNAP-FINITE-PT-1 |
| Launch day | Automated; defer production confirmation | Fifth player enters another room | SHARD-PT-2 |

- Split **PREMIUM-UPGRADE-1** into desktop VFX and mobile HUD verdicts. **SUNDIAL-COAST-1** is a parent implementation ID, not a PT-style ID.
- Geometry and unit coverage supplement the driving-camera checks; they do not replace visual judgment.
- **SHARD-PT-2** has unit/PartyDO overflow coverage and previous 5/5 rig evidence. Confirm launch-day `quickplay_shard_assigned` analytics; do not require a five-human session now.

## C · Two PCs · PORT-03B

Run the [short frozen-build LAN session](docs/planning/port-03b-two-pc-playtest.md): room join, 60-second drive, one podium/rematch, host migration, and F8 evidence. Record the actual manifest bundle on both PCs.

## D · Eight baskets · Xl4k0eBF · Wyatt review pending

1. Open Customize → Basket. Select Night Shift. Check the full wrench angle. Use a controller to switch collections and reload to check the saved choice.
2. Check that the three Solo opponents have different baskets and spill their own items. Drive and boost with each basket. Check the view of rivals and edges as cargo changes. Compare the starting and full loads.
3. As a Friends guest, take a hard hit, tip over and fall with loaded and empty carts. Check that the selected items bounce and tumble. Check respawn and rematch for leftover items or default groceries.
4. On a physical phone, check the cart preview, all eight choices, Back and Done. QA-08 tested six browser sizes.
5. Record the build, device, quality setting and a clip for any issue. Check the death camera on a loaded fall and a second hard hit after earning more cargo. See shots/basket-12b/night-shift/ for the focused retest.

## E · Arena polish

1. Use the [six routes](docs/planning/arena-polish-review.md). Start with The Storerooms and Night Shift. Keep this session separate from the short PORT-03B network test.
2. Use a full room and controller only. Drive each route with a full basket. Repeat falls and rematch. Capture the same approach on Low and High from the driving camera. Keep the spawn, cart color and camera direction the same.
3. Record one result per arena with build, hardware, input, player count, route, both views and the first failed step. Attach a short clip for motion issues. Codex reproduces issues and checks fixes. Wyatt judges game feel.
4. Record The Last Checkout Solo preview separately. Leave its full-room result open until both clients show the register and moving belts. A gray Test Arena run counts only for port coverage.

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

### Checkout Rush · MODE-02 local Solo

1. On localhost select Cart Rave, Checkout Rush and Solo. Drive over a gold bag. Check the arrow, the basket and the bag count. Listen for the pickup sound.
2. Check the value beside CHECKOUT. Bank one ordinary bag for one point. Bank three ordinary bags for four points. Listen for the bell. Drive through again with an empty cart.
3. Ram a loaded bot. Check that one, two and three bags drop one, one and two respectively. Steal a bag from a pink ring. Bank it for three points or add two ordinary bags for six points. Check the value after a spill. Compare the time to steal and the bot attacks on Easy, Medium and Hard.
4. Fall with a load. Check that the banked score stays and the new basket starts empty. Try Play Again and check steering with a controller. Leave Friends and other arenas for a later test.
5. Repeat the two shortest trips. Check that the bags alternate between the short and wide routes after delivery. Watch for BOT IN PURSUIT on Medium and Hard. Try changing direction before checkout. Check that a bot can challenge a one-bag delivery and that you can evade it.
6. Ram the sole leader. Look for the large cyan ring. Steal the bag and bank it for four points. Check if this gives you a reason to chase the leader. Compare a tie for first, when a stolen bag pays three.
7. Open the [local Hard challenge](src/modes/README.md#checkout-rush--cart-rave-solo-test) with Easy saved. Check the difficulty at the start. Return to the menu and check that Easy remains selected.
8. On Hard, compare collecting ordinary bags, taking loose bags and chasing carriers. Check if the scanner shows a delivery clearly. Compare the sound and sparks on an empty cart hit with Classic. Ram a full cart near checkout. Listen for one clatter. Follow the marked bag through the flying groceries during a turn. Check for a blocked camera. With reduced motion, check that the scanner stays still and the extra groceries stay in the bag.

## G · Camera and graphics review

1. Use the [branch list](TASKS.md#branch-evidence) to identify the build. Test CAM-01 on its candidate only. Use a physical controller. Check basket vibration above 60 fps, fast turns, a side hit, wall clearance, a fall and the first second after a respawn. Repeat with Steady Camera. Stop for discomfort. On two PCs, compare a guest wall hit with a landing. In a three-way tie, eliminate the host. Both spectators must see a surviving driver after the explosion. Check control after Play Again.
2. Compare the same route on High WebGL and Ultra WebGPU. Check the vinyl sweep and close flashes, shelf lights and pit, rooftop windows and steam, desert heat and dust, and ocean and lamp. Record each arena separately. Check reduced motion and flashes off.
3. Check impact sparks, objective rings, debris, Blue Light messages and rematch cleanup. In the local Checkout preview check the register, paper bursts and two-second belt warning. Verify the direction from a stationary tile.
4. On GFX-REG, check water flicker, heat and windows in motion. Repeat Sundial Medium on an idle GPU. Keep Wyatt's current crowd. Repeat the wall approach and low guards on the Night Shift candidate. Keep controller feel separate from automated clearance.
5. For GFX-ROOM, record the CPU and GPU of a midrange PC. Use 1920 × 1080. Play The Storerooms in Classic with four carts on High and Ultra. Use Play Again on each tier. After each fall, check for missing or duplicate groceries. Record the clock time of pauses at the start, after falls and during the last five seconds. Keep Solo and Friends results separate. See the [automated timing check](docs/planning/gfx-room-hud.md#repeat-the-storerooms-check).
6. For CART-LUSTRE, rotate the blue cart in Customize. Check both lower edges of Classic and Circuit. Check that the pattern continues up the handle supports. Check the black grip, tire tread and silver casters. Check the saved Maze label (Circuit), both rows of Waves, the restored Orbit planets and the smaller Diamond facets. Stop rotation. Diamond should have a moving silver glint. Cubes should have moving rainbow edges. Turn off impact flashes or enable reduced motion. Both effects should stop at a fixed angle.
7. Compare High and Ultra from the driving camera. After a fall, check the paint, glasses and face. Record the map and time of each pause during the first boost, a spill or a return to play. Include Sundial Station, Cart Rave, Night Shift, Red Rock Rim and The Storerooms. On Cart Rave, note when a Breakfast of Champions basket fills. On Red Rock Rim, note the first return of each bot.

Record build, controller, hardware, resolution, renderer, actual tier and route. Keep each failed check open in [TASKS.md](TASKS.md#open-issues).

## H · Shift Cups

**Ready locally · CAMP-01–05.** On `codex/camp04-05`, highlight Solo and select **Shift Cups** in the mode panel. Use the [test schedule and controls](src/progression/README.md#play-the-local-prototype). The prototype ends after Gary’s fight. The voices and score are temporary.

1. With a controller, open the schedule, change difficulty, return and open the locker. Check focus when you return. Check the locked arcade. Use the clock to play.
2. Knock Karen out. Beat Kevin. Select **Standings**, return to the room and find Karen’s complaint. Change paint and replay a match. Check Kevin’s paint and the four distinct name labels. Check accessories after a fall.
3. Retry in the same place with a higher score. Check that all four finishes stay unchanged. Improve that place and check all four totals. Reload the same address and confirm the standings.
4. Select **Free Drive**. Hit the trophy shelf, vending machine and coffee counter. Park with B. Check every trophy returns. Repeat with reduced motion.

**Full chapter session.** Use the [first playable chapter](docs/planning/shift-cups-work.md#first-playable-chapter). Keep a clean profile and a copy of an existing save. Record the build, controller, difficulty, schedule, retries, chapter time and pauses.

1. Watch Cart #128 arrive. Use only the controller to reach the schedule, locker, punch clock and locked arcade machine. Try free drive, topple the trophies and return to menu controls. Confirm awards return on reentry.
2. Play five matches with Karen, Kevin and Wayne. Check three home matches, two trips and all three modes. Watch one trip, skip another during loading and check for black frames, repeated intros, lost input and sound cuts.
3. Finish outside the top two. Replay one match. Check all four standings, rival reactions and the 10/7/4/1 table. Change difficulty and restart the game. Confirm no lost progress or duplicate rewards.
4. Read Gary’s warnings with sound off and reduced flashes. Return a banana. Quit in phase 2 or 3. Continue and win. Check that the no-retry stamp stays locked. Restart at phase 1 and win in one fight. Send Gary over the edge with his own banana for the second stamp.
5. Reload. Check both stamps, the five saved results and the original Solo arena. Return to ordinary Solo. Check for four normal carts. Record confusing cues, jokes that lost their timing and any reason to skip a repeat.
6. Check Karen’s ticket and binder, Kevin’s cans, Wayne’s scanner and Gary’s bananas, tie and gold rim. Watch their glasses during hits and falls. Check for gaps, flicker and extra frames. Review the [temporary audio](docs/planning/produce-problems-audio.md) on speakers.

**Future scene check.** Use [After Hours](docs/planning/shift-cups-production.md#after-hours) as the reference. Watch the tenth loss once with sound off. Check the tie, Gary’s look at the clock and the last light. Turn sound on. Check the click, ticks, voice and distant squeak. Skip during the turn and during the line. Check the loss count, next attempt and controller focus. Repeat with reduced motion.

### Locker checks · CUSTOM-01

Use the packaged game or a local browser with `?devUnlocks=off`. Open Customize from the menu or the break room. Select **Equip** to apply a change. **Back** discards the preview. Use separate test profiles. Keep the original save.

1. Start with a new profile. Check Groceries and seven visible basket goals. Make progress in two modes. Open an older profile and check that all eight baskets and the previous selection remain available.
2. Finish ahead of Karen without a knockout. Check her fixed look. Knock her out and finish ahead in a single match. Check her stamp and individual parts. Try a replay that keeps the previous place.
3. Beat Gary from a checkpoint. Select him before earning either stamp. Earn each stamp in a different fight. Check the parts and the original outfit on My Cart.
4. Check the staff board and time card. Find the three rival goals and two boss goals. Look for accidental clues about the redacted employee. Check the controls with a physical controller.
5. Try locked items together. Read each goal beside the cart. Check that the equipped outfit stays intact. Earn all its parts. Save a named outfit on a hook, reload and equip it again.
6. Finish three rounds without winning. Check custom paint after round 3. Try a spectator, a quit and a repeated result. Check each [approved cosmetic goal](docs/planning/shift-cups.md#existing-unlocks) just before and at its target. Verify both routes to Red, Storm and Purple. Check the result when both routes qualify at once.
7. Stop two Jackpot reels at 7. Leave the third at 6. Change modes and reload. Complete the last reel. Check a single permanent unlock. For Claw Machine, knock out one opponent three times. Then knock out three different opponents in one round. Only the second case qualifies.
8. Repeat the goals as host and guest. Keep a record of which round grants each reward. Check an old profile with earned Diamond, a second with 14 bot knockouts and a new one with 29 total knockouts. Check the selected pattern and color after reload.

**Chapter 1 time card.** Check the [five approved prizes](docs/planning/shift-cups.md#chapter-1-time-card) on Part-Time. Finish ahead of Kevin, change paint, then finish ahead of him again after he copies it. Check his accusation. Skip the first cut. Confirm the headset and glasses remain available. Repeat the win and check that the film does not play again. Beat Wayne away, reload and beat him at home. Check each stamp and both parts once. Repeat the goals without changing the stamp count.

**Lobby.** Try four Garys and two Kevins. Check that Ready responds during an animation. Watch the seat marks and the saved looks on late join, host change and rematch.

## I · Campaign completion

**Future session with spoilers.** Use [CAMP-06 through CAMP-09](docs/planning/shift-cups-work.md#finish-the-campaign) when available. Record the profile state before and after each test. Use separate saves to test both orders.

1. Play each local rival and boss. Compare attack warnings, difficulty, voice timing, camera comfort and all six travel sequences. Check the break room over time. Keep the last profile redacted until discovery.
2. Finish the championship with 23 stamps. Earn one more on a revisit. Separately finish with at least 24. Confirm both paths reach the secret encounter. Skip, lose, resume and finish the final Classic duel. Watch the return and second credits.
3. Test 29 stamps with victory, 30 without victory and both prerequisites together. Verify the final cart, completion title and persistent rewards. Check that every character is attainable on Part-Time.
4. Enter Endless Shift. Check a fifth-round boss, warning removal, save and resume, third strike and termination letter. Review recorded evidence for round 100. Verify the campaign save survived.
5. Test the Directory and playable looks in a full lobby. Try four Garys, paired reactions, late join and rematch. Verify readable player identity, normal handling, no boss powers and no delay to Ready.

## Results

Wyatt accepted the GAME-14 improvements on local commit `655ffefb`. Individual controller, comfort and assist checks remain open.

Append one line per session with date, build, setup, passed IDs, failed IDs and owner.
Return bugs to the responsible owner in [TASKS.md](TASKS.md).
2026-12-19 · CAMP-02 / CAMP-04 / CAMP-05 · `codex/camp04-05` · [Local Chapter 1 evidence](docs/planning/shift-cups-work.md#camp-04). Five separate timed matches saved. One accelerated schedule tested checkpoint recovery. A Full-Time keyboard run earned both stamps and returned to Solo. Check balance, physical controller input and speakers with Wyatt.
2026-12-19 · CAMP-02 / CAMP-03 · `codex/camp02-03` · Chrome, keyboard, mouse and simulated controller. Local H route passed with a controlled knockout, accelerated result and a separate legacy save. [Evidence](docs/planning/shift-cups-work.md#camp-02). Wyatt checks physical controls, readability and comfort.
2026-12-19 · CAMP-01 / CAMP-02 · Local Chrome on `codex/camp01`. H2–3 partial. Build `index-Cy_nrbTm` completed one normal 150-second Classic match and restored its result. The accelerated three-mode run caught a stale difficulty. The corrected run passed all three settings, qualification by retry and return to Solo. Two local Friends clients and Test Drive passed isolation checks. [Evidence and open checks](docs/planning/shift-cups-work.md#camp-01). Wyatt reviews controller feel.
2026-12-17 · GAME-13 · a101b36f · Chrome Solo Classic, 80% turning, Steady Camera. Four automated rounds reached the receipt. Human verdict pending. Wyatt reviews [combat findings](docs/planning/game-13-combat.md).
2026-12-17 · GAME-14 · index-B-XiJKXR · Chrome Solo Classic, The Storerooms, 80% turning, Steady Camera. Named boost spill and 2× receipt passed. Local two-client ram cue checks passed 5/5. Wyatt checks human readability. Independent review open.
2026-12-19 · CAM-01 · 056660eb · Sundial Friends High. All 13 spectator checks passed on one PC. Wyatt checks comfort. GFX-REG · 22e61858 · [Local comparisons](docs/planning/camera-arena-review.md). Codex holds the graphics patch. Sundial Medium timing remains open.
