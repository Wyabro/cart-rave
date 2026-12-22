# Produce Problems · Chapter 1 screenplay

**First draft for staging.** Scene 3 combines Wyatt’s four choices. Keep Wayne’s retirement exchange and Gary’s apology to Dennis. Later scenes use the [workshop decisions](shift-cups-story.md#1--produce-problems). New lines and camera directions are proposals. The first eight scenes have playable cuts.

1. [Another Day at Work](produce-problems-opening.md) · 75 s. The brochure, training tape, recycling notice and registration.
2. [Personal Expression](produce-problems-break-room.md) · 20 s. Karen inspects the doorway while Kevin already has the player's color and Wayne finishes his coffee.
3. [The Third Principle](#scene-3--the-third-principle) · Match 1. Wayne, Gary and Dennis.
4. [Employee of the Month](#scene-4--employee-of-the-month) · Match 2. Gary delivers a performance review.
5. [On the Road](#scene-5--on-the-road) · Match 3. Wayne checks the passenger list. [Identity Theft](#identity-theft) follows its actual award.
6. [Freight Elevator](#scene-6--freight-elevator) · Match 4. Preserve the approved Night Shift trip.
7. [Staff Refreshments](#scene-7--staff-refreshments) · Match 5. Kevin notices the display.
8. [Where’s Dennis?](#scene-8--wheres-dennis) · Qualification. Gary finally steps in.
9. [Acting Manager](#scene-9--acting-manager) · Fight, retries, victory and demotion.
10. [One Minute Late](#scene-10--one-minute-late) · A lead into Night Shift.

## Scene 3 · The Third Principle

**20 seconds · The Storerooms · Classic.** First trip from the punch clock. Open on four competitors waiting at the loading bay. Gary is the supervisor. Keep the player silent and use their current outfit.

**00–03 s.** A shutter rises six inches. Two polished whitewalls appear through a strip of cold light. A full orchestra announces the arrival of someone very important. Track the wheels as they roll down a strip of red carpet. At the far end of the carpet, Wayne counts soup cans.

**03–06 s.** Pull back. The carpet is a tiny produce department floor mat. Karen feeds a complaint form into her binder. The player is the only one watching the entrance. Kevin notices the faded **3 DAYS TO RETIREMENT** sticker on Wayne's mug.

> **Kevin** “When do you retire?”
>
> **Wayne** “Thursday.”

**06–09 s.** Gary rolls between the camera and the two carts. Stay with the conversation. Lower the brass under the voices.

> **Kevin** “This Thursday?”
>
> **Wayne** “They haven't specified.”

Wayne takes a sip. The cup is still empty.

**09–15 s.** Start low at Gary's engraved badge. Tilt up past his immaculate black tie to his gold glasses. He addresses the four carts with the full weight of his office.

> **Gary** “Every great organization is built upon three fundamental principles. Integrity. Discipline. And—”

On “And,” his eyes shift a fraction to the left. The conductor cuts off the orchestra mid-note.

**15–17 s.** Cut to Gary's view. A row of immaculate bananas. One leans slightly to the left. Its tiny produce sticker reads **DENNIS**. Hold long enough to find the problem.

**17–20 s.** Gary eases his bumper against the spring-loaded edge of the display. The banana settles upright with a tiny squeak. Gary lowers his voice so the other fruit won't hear.

> **Gary** “Oh, goodness. I'm terribly sorry, Dennis.”

Stay on Gary checking that Dennis is comfortable. Cut straight to the arena reveal. Nobody learns the third principle.

**Acting check.** The player's gaze should lead the audience from Gary to Dennis. No hands. Dennis moves only when the tray moves. Use the same sticker, shelf position and angle for the empty space in Scene 8. With reduced motion, cut from the wheels to the badge instead of moving the camera up the cart.

### Scene 3 local cut

CH1-S3 · ch1-s3-the-third-principle. The first Classic trip to The Storerooms plays this scene while the arena loads. The Solo ready hook waits for the scene to finish or release. A retry keeps the short arrival. A completed Match 1 unlocks the full scene in Cinematics. No separate save flag.

Codex self-review used `node scripts/expression.mjs 8 --principle` at 1280×720 and 30 fps. Replace 8 with a pass number and add a time to seek a frame. Evidence is under `.diag-captures/cine-ch1-s3-the-third-principle/`.

| Pass | Evidence |
|---|---|
| 01 | Cart footprints and six reverse seeks. Gary enters from x −6.55. |
| 02 | Silent clay at 8 fps. Cut past Gary to preserve Wayne’s reply. |
| 03 | Warm key, cold shutter light, overhead fill and contact shadows. |
| 04 | Five wardrobe and imitation variants at 1080p. Retain the empty mug. |
| 05 | Environment reflections, fog from 7 to 25 and steady alternatives. |
| 06 | Minimum camera clearance 0.137 across 601 times. Six subtitles at three viewport sizes. |
| 07 | Run `node scripts/check-opening-continuity.mjs --principle`. Match 1 reached the arena reveal. Full replay, three skips, simulated visibility change and graphics context loss restored the selection and preserved the save. |
| 08 | Six temporary voices and a synthesized fanfare. Three 600-frame cuts. Review independent of the author and Wyatt’s approval remain open. |

For Scene 8 use the fifth place from negative Z. The tray origin is (2.24, 0, 0). Dennis sits at local (0, 1.04, 0.47) with an initial lean of −0.16 radians. The spring starts to compress when Gary reaches x 0.27. The tray moves 0.04 before the check.

### Scene 3 revision 2

The five visual passes use `.diag-captures/cine-ch1-s3-the-third-principle/revision-2/`. Pass 01 checks the blockout. Pass 02 rounds the stems and peel in clay. Pass 03 adds ridges. Pass 04 wraps the paint and oval labels around the fruit. Pass 08 contains the final cuts. Gary’s cargo and the spring cue stay unchanged.

The knot sits lower on Gary’s basket. Pass 06 checks camera clearance and the gap between the moving mouth and the tie at five speech levels. The smallest gap is 0.027 cart units. Use the same curved label and display fruit for Scene 8.

### Scene 3 revision 3

The loading bay shares the [Storerooms crate and pine materials](../../src/levels/storeStaging.js) and loads the basket soup model once for five cans. Gary wears a brass supervisor badge with a dark inset, slotted screws and two brackets. The [prop rules](../guides/cinematic-workflow.md#props-and-signs) apply to later scenes. Keep the badge and produce stand consistent in future close-ups.

Review the wide shot at 3.7 s, the soup shelf at 8.2 s, the badge at 9.3 s and the reverse angle at 17.3 s. Evidence is in `.diag-captures/cine-ch1-s3-the-third-principle/revision-3/`. Pass 06 checks the camera, speech poses and subtitles. Pass 07 checks campaign entry and replay. Pass 08 includes three 20-second exports and `detail.png`. Dialogue, timing and spring travel stay the same.

## Scene 4 · Employee of the Month

**12 seconds · The Storerooms · Blue Light Special.** Before Match 2.

**00–04 s.** A blue light sweeps across the back of a framed photograph. Gary stands behind it, consulting a performance chart. The player straightens up.

> **Gary** “Perfect attendance. Excellent presentation.”

**04–08 s.** Pull focus past the player. A polishing roller mounted on Gary's frame is gently buffing Dennis. The player follows the roller with their eyes.

> **Gary** “And you stayed late on Thursday.”

**08–12 s.** Wayne looks up sharply at “Thursday.” Gary rolls back. Reveal the photograph. Gary and Dennis, both in front of an employee award backdrop. The blue light crosses the glass again. Cut to the arena.

### Scene 4 local cut

CH1-S4 · ch1-s4-employee-of-the-month. The first Match 2 attempt plays this 12-second scene while The Storerooms loads. A retry uses the 1.6-second arrival. Match 5 uses the same arena and mode, so select Scene 4 by match index. A Match 2 result unlocks the full replay in Cinematics. The scene makes no save changes.

| Seconds | Picture and sound |
|---|---|
| 0–2.12 | A blue light crosses the frame back. Gary reads the chart. PP04_GARY_01 starts. |
| 2.12–4 | The player straightens at the compliment. |
| 4–5.19 | Focus moves from the player to the roller and Dennis. PP04_GARY_02 starts at 5. |
| 5.19–7.57 | The player follows the roller. Cut to the moving pad and oval label. |
| 7.57–9.55 | Wayne looks up at “Thursday.” Gary reverses with the roller. |
| 9.55–12 | Reverse angle on the award. The glass catches blue light. Four notes lead into Match 2. |

Use `node scripts/expression.mjs 8 --award` for the review cuts. Replace 8 with the pass number. Add a time after the flag for a single frame. Use `node scripts/check-opening-continuity.mjs --award` for Pass 07. Evidence lives under `.diag-captures/cine-ch1-s4-employee-of-the-month/pass-0N/`.

1. Blockout and six reverse seeks. Use the shared cart footprints.
2. Silent clay and suspension poses. Check the roller mount and Wayne’s response.
3. Warm shelf lighting and a moving blue spotlight.
4. Live wardrobe, five color and visor variants, and short and long profile names. Kevin and Karen are off camera. The award uses the scene’s 3D models.
5. Compare the focus shift, glass reflection and steady camera. Reset the renderer before a second cut on the same canvas.
6. Check 361 camera samples, five mouth positions and subtitle bounds at three sizes.
7. Check first play, replay, three skips, visibility changes and graphics loss. Replay returns focus to the same entry and preserves both saves.
8. Three 360-frame exports at 1280×720 and 30 fps. Temporary voices and synthesized effects. Codex self-review only. Wyatt and independent review remain open.

### Scene 4 revision 2

Gary now buffs Dennis with a vertical roller. A fixed fork holds both ends of the spindle. Short cream fibers and teal spirals show the sleeve turning. The carriage follows the peel. Check the first focus shift at 4.36 seconds and the side view at 6.5 seconds. Keep the dialogue, reaction, rollback and photo reveal on their original marks.

The new Scene 4 captures are in `.diag-captures/cine-ch1-s4-employee-of-the-month/revision-2/`. See Passes 01–05 for blockout, forms, detail, paint and focus. Pass 06 checks camera clearance, tie poses, subtitles and reverse seeks. Pass 07 checks campaign behavior. Pass 08 includes the three cuts and `before-after.png`.

The [shared WebGL lens](../../src/levels/cinematicLens.js) uses one color and depth render and a depth-aware filter on selected shots. The opening keeps the original training inserts. Use `node scripts/export-opening.mjs` for the opening and `node scripts/expression.mjs 8` for Scene 2. Add `--principle` for Scene 3 or `--award` for Scene 4. The new opening captures use `focus/pass-08/`. Scenes 2 and 3 use `revision-4/pass-08/`.

The [three-cinematic-dof add-on](https://github.com/kajukabla/three-cinematic-dof) requires the WebGPU renderer and TSL. This project uses WebGL for the four stages. No dependency was added. The display target uses Three’s display color path to preserve the opening grade. Recheck the brochure and printer glass when changing Three.js. Above 3840 × 2160 pixels the filter skips the extra target.

Codex self-review used Chrome WebGL2 on an RTX 4090. The table gives median milliseconds per frame at 4.36 seconds with the same roller and camera. Each condition used six alternating batches of 12 frames after warmup, with one pixel read at the end of each batch. These timings cover the stage render. They exclude arena loading and display refresh. The previous filter is Scene 4’s BokehPass. The linked add-on was not benchmarked.

| Resolution | No blur | Previous filter | Shared filter |
|---|---:|---:|---:|
| 1280 × 720 | 1.07 | 1.83 | 1.12 |
| 1920 × 1080 | 1.30 | 1.98 | 1.28 |
| 3840 × 2160 | 1.51 | 2.30 | 1.81 |

See `.diag-captures/lens-study/<width>/timings.json` for the local measurements and `.diag-captures/lens-study/scenes.png` for review frames. Small differences can come from measurement noise. Other GPUs and independent visual review remain open.

## Scene 5 · On the Road

**13 seconds · Cart Rave · Checkout Rush.** Before Match 3. Corporate needs employees to cover the checkout rush. A delivery truck is already heading there.

**00–04 s.** The loading door opens. Wayne checks four competitors against a manifest. Kevin tries to slip past him. A loose item rattles in Kevin's basket.

> **Wayne** “I had forty-seven cans of soup when I started this shift.”

**04–09 s.** The truck tips as the last cart boards. One can rolls out from under Kevin. Wayne's scanner chirps as the can passes. His tally flips from 46 to 47. The can taps Wayne’s front tire and rolls back.

**09–13 s.** Wayne ticks the last box. Kevin tries to look relieved and innocent at the same time. The door closes on them. Hold on the painted tomato as the latch clicks and the engine starts.

### Scene 5 local cut

The first trip to Match 3 plays the 13-second truck scene. Retries keep the 1.6-second arrival. Finish Match 3 to unlock On the Road in Break Room → Cinematics under the existing ID `travel-2`. Replay does not start a match or write a result.

| Pass | Self-review and evidence |
|---|---|
| 01 | Blocked the truck, four parking positions, ramp and scanner. Checked direct and reverse seeks. |
| 02 | Checked Kevin boarding, the suspension dip and the rolling can in silent clay. |
| 03 | Checked the lit clay silhouettes and floor contact under the can. |
| 04 | Used the live cast, basket soup, packed boxes and Wayne’s mug. Checked the manifest and count with wardrobe and name variants. |
| 05 | Set focus for the wheel insert, rolling can and faces. Restricted the scan beam to the crossing. Checked the steady camera. |
| 06 | Sampled the camera at 30 fps and checked subtitle bounds at three sizes. |
| 07 | Checked entry, three skips, resume, context loss and completion. Checked Cinematics playback and return. |
| 08 | Mixed temporary Wayne dialogue and effects. Exported three 390-frame cuts at 1280×720. Reviewed sampled frames and audio. |

#### Scene 5 revision 2

1. **Blockout.** Remove the stop and checkout set. Place Wayne’s front wheel in the roll path.
2. **Forms.** Fit the shutter between two cast channels. Add lamp housings, handles and a bottom seal.
3. **Detail.** Add slat fasteners, lamp lenses, grip sleeves, a recessed latch and a reinforced dock surround.
4. **Paint.** Map a single winged tomato across the moving slats. Add hazard stripes, reflectors and running lights.
5. **Final.** Follow the can between the wheels. It crosses the reader at 7.50 s, the count flips at 7.66 s and the can hits the tire at 8.04 s. It rolls back until 8.53 s. Hold the rear view from 11.23 s through the latch and engine cues. Keep the checkout lanes in gameplay.

Local evidence lives in `.diag-captures/cine-ch1-s5-on-the-road/revision-2/pass-01/` through `pass-08/`. Use `node scripts/expression.mjs 8 --road` for delivery and `node scripts/check-opening-continuity.mjs --road` for campaign checks.

### Identity Theft

**10 seconds · Once, when the reward is earned.** This can occur before or after Match 3. The [award rule](../../src/progression/staff.js) requires two finishes ahead of Kevin. Preserve the reward even when the scene is skipped. Do not make a player win another race to advance the story.

**00–04 s.** At the results board, show the player's real name ahead of Kevin. A polished loading door reflects two carts with the same paint. Kevin checks his reflection, then the player. Use his actual copied features.

**04–08 s.** Kevin rolls half a wheel closer, as if sharing confidential information.

> **Kevin** “I’ve had this color since I saw you with it. That’s identity theft.”

**08–10 s.** Karen slides a complaint form toward the player. Kevin intercepts it. He is the one filing. Cut to the existing award screen.

Play the repeated opening sentence as Kevin quoting himself for the record. If both scenes run close together, test a shorter alternate take of just “That’s identity theft.” The full line is the default. Preserve the [existing film](shift-cups-work.md#identity-theft) as a timing reference. Use the customized in-engine cart for the new cut.

## Scene 6 · Freight Elevator

**27.6 seconds · Night Shift · Classic.** First trip to the roof for overnight coverage. Use the [approved scene](playtest-BQdKtMNs.md#approved-match-4-freight-elevator-scene) and [existing timeline](../../src/ui/cupElevatorShots.js). No additional travel speech.

**00–08.4 s.** All four carts enter. The orchestral score builds.

> **Wayne** “Nobody touch anything.”

Karen immediately presses emergency assistance.

> **Karen** “I'd like to speak to whoever authorized this transportation.”

**08.4–16.2 s.** Kevin pulls alongside. Preserve his earned imitation stage.

> **Kevin** “We have completely different styles.”

The player adjusts their glasses. Kevin copies the movement. The player slowly turns.

> **Kevin** “Stop doing that.”

**16.2–24.9 s.** The elevator jolts. Doors open on a restricted floor. A yellow cart sits under a press marked CART RECYCLING. A mop and bucket stand to one side. Karen rolls into the green CLOSE button inside the cab. The doors shut before the press moves. Keep people off screen.

> **Wayne** “You didn't see that.”

**24.9–27.6 s.** Lightning over the roof. The orchestra returns at full strength. **NIGHT SHIFT.** Use the existing reduced flash and camera options.

### Scene 6 local cut

The first Night Shift trip runs for 27.6 seconds. Retries use the 1.6-second roof arrival. Finish Match 4 to unlock the full trip in Cinematics under `travel-3`. Keep the same save and the current imitation stage.

| Pass | Self-review |
|---|---|
| 01 | Framed the yellow cart under the press through the open doors. Kept the mop to the left. |
| 02 | Checked the live cart rigs in clay. Moved the arrival path clear of the central vent. |
| 03 | Added mop strands, bucket handle, rollers, hydraulic cylinders and switch trim. |
| 04 | Checked paint, visor and cargo variants. The cab control changes from red HELP to green CLOSE. |
| 05 | Checked the sign, button contact, lightning and steady camera. Used the Night Shift arena builder without match physics or optional mirror effects. |
| 06 | Sampled 829 camera positions and subtitle bounds at three viewport sizes. |
| 07 | Checked entry, replay, three skips, hidden tab resume and graphics loss. |
| 08 | Exported three 828-frame videos at 1280×720 and 30 fps. Reviewed sampled frames and the sound mix. |

Local captures are in `.diag-captures/cine-ch1-s6-freight-elevator/revision-2/pass-01/` through `pass-08/`. Use `node scripts/expression.mjs 8 --lift` and `node scripts/check-opening-continuity.mjs --lift`. Opening captures with the offscreen pull are in `.diag-captures/cine-ch1-s1-another-day-at-work/offscreen/pass-08/`.

The [offscreen rule](../reference/art-direction.md#the-direction) also applies to both Cart Rave crowd layers and the empty DJ booth. At High and Low, the compact carts kept the box geometry’s 12 triangles per seat. See `.diag-captures/crowd-yVSBdr/` for WebGL driving frames. Three of four repeat pairs matched exactly. One High pair had three channel values differ by one step out of 255. The separate image equality check remains open.

## Scene 7 · Staff Refreshments

**12 seconds · The Storerooms · Blue Light Special.** The four carts come home for the final qualifier.

**00–04 s.** The elevator opens onto the loading dock. Gary stands beside a sign that reads **UNAUTHORIZED PRODUCE CONSUMPTION IS A DISCIPLINARY OFFENSE**.

> **Gary** “Refreshments are provided for qualifying employees.”

**04–08 s.** Kevin sees a tray under **STAFF REFRESHMENTS**. Wayne rolls past carrying the tray away. One paper cup remains. It is upside down.

**08–12 s.** Kevin's eyes continue past the cup to the row of bananas. Rack focus to Dennis. Kevin's wheels drift in that direction. The blue light sweeps across the frame. Cut before he reaches the shelf.

**After the result.** If the player finishes outside the top two, return to the standings and individual retries. Keep Dennis on display until qualification. Never repeat the disappearance to explain a retry.

### Scene 7 local cut

Revision 2 holds the view over Kevin’s shoulder from 4.43 to 6.8 seconds. Wayne pauses with the loaded tray, then takes it out to the right. Keep the inverted cup on the fixed stand. The close-up starts after Wayne clears it. Gary’s smaller sign stands farther to his right. The rack backing and sliding doors sit behind their trim.

The first visit to Match 5 plays Staff Refreshments. A recorded Match 5 result unlocks the full cut as `travel-4` in Cinematics. An individual retry goes straight to the 1.6-second arrival. Keep the produce display intact through the last frame.

| Pass | Self-review |
|---|---|
| 01 | Opened the elevator onto Gary and the policy sign. Checked six frames in both directions. |
| 02 | Attached the coffee tray to Wayne. Checked the eight-cup silhouette and Kevin’s turn in clay. |
| 03 | Lit the stand and display separately. Reused the freight doors and the Scene 3 produce bay. |
| 04 | Checked the warning, cup sleeves, Dennis label and five wardrobe variants. |
| 05 | Pulled focus from the inverted cup to the display. Cut to the Scene 3 angle on Dennis. |
| 06 | Checked 361 camera positions, five speech levels and three subtitle layouts. |
| 07 | Checked first entry, full replay, three skips, tab resume and graphics loss. |
| 08 | Reviewed sampled frames and the temporary mix. Exported three 12-second cuts at 1280×720 and 30 fps. |

Use `node scripts/expression.mjs 8 --refreshments` and `node scripts/check-opening-continuity.mjs --refreshments`. Local captures are in `.diag-captures/cine-ch1-s7-staff-refreshments/revision-2/pass-01/` through `pass-08/`.

## Scene 8 · Where’s Dennis?

**24 seconds · First challenge after qualification.** The player can qualify in either position. Let the result change the opening line only.

**00–05 s.** Gary rolls up to a microphone. A folding lectern on his frame holds the clipboard between two basket rails.

> **First · Gary** “You may address me as Acting Regional Produce Manager.”
>
> **Second · Gary** “Second place. How very nearly impressive.”

**05–09 s.** As Gary turns a page, cut close on Kevin. Kevin takes a bite, pulls the half banana back into view, then eats the rest. He swallows and drops the empty peel. Keep the source of the banana out of frame. The viewer should suspect Kevin. Dennis must still be alive at Sundial Station.

**09–13 s.** Return to the exact angle from Scene 3. The tray is level. The space between two bananas is empty. Cut the music. Gary's glasses slide down.

> **Gary** “Where's Dennis?”

**13–18 s.** Kevin nudges the peel beneath the player's front wheel. The player looks down, at Kevin, then at Gary. Kevin looks directly at the player.

> **Kevin** “I'm just as disgusted as you are.”

**18–24 s.** Gary's front wheels turn inward. An eyebrow twitches. The basket flexes just enough to bend the trapped clipboard. **CRACK.** The two halves hang from their clips. Kevin reverses out of frame. Cut to **GARY · UNDEFEATED SINCE TUESDAY**. Let the first attack wait for the normal gameplay cue.

### Scene 8 local cut

The first Gary challenge plays the 24-second version. The current standings select the opening line. A first start unlocks Where’s Dennis? in Cinematics under `gary`. Replay uses the full cut and current rank. A rematch keeps the short phase entrance and GARY_009. The normal match countdown still controls combat.

| Pass | Self-review |
|---|---|
| 01 | Staged two bites with a pause between them. Moved the microphone clear of Gary’s face. Checked reverse seeks. |
| 02 | Checked the microphone yoke, curling paper, fruit and four peel strips in clay. |
| 03 | Added grille slats, pivot screws, springs and a bitten edge. Each half keeps its own clip. |
| 04 | Printed the shift report and two checklists. Checked six imitation stages. The peel has no sticker. |
| 05 | Checked both jaw closures and the warm light on the peel. Kept the Scene 3 shelf angle. |
| 06 | Checked 721 camera positions, three subtitle layouts and five speech levels. Moved the reverse shot clear of Wayne’s mug. |
| 07 | Tested both ranks, retry, replay, three skips, resume and graphics loss. |
| 08 | Reviewed sampled frames and the temporary mix. Exported first place, second place, silent and reduced motion at 1280×720 and 30 fps. |

Use `node scripts/expression.mjs 8 --dennis` and `node scripts/check-opening-continuity.mjs --dennis`. Captures are in `.diag-captures/cine-ch1-s8-wheres-dennis/revision-2/pass-01/` through `pass-08/`.

## Scene 9 · Acting Manager

**Fight inserts.** Use the [existing phase and defeat triggers](../../src/ui/cupShots.js). Keep consequence shots short enough for the player to see the next warning. The screenplay does not change combat or checkpoints.

- **Refrigeration · 5.5 s.** Lights fail. Cold air crosses the aisle. Gary rises inside the reinforced transporter. A tiny amber beacon starts spinning. The tie is still perfect. “Attention shoppers. There has been an incident in Produce.”
- **First loss · 4.9 s.** From the player's height, Gary inspects a banana. “You’ll never understand the responsibility of managing fresh produce.”
- **Losses 2–4 · 3 s.** He checks off a box with the remaining half of the clipboard. “Produce remains under my supervision.”
- **Losses 5–9 · 3 s.** A closing shutter sticks halfway. Gold glasses appear underneath. “You’re still here?”
- **Loss 10 onward · 3 s.** Half the aisle lights go out. Gary looks at the clock. “My shift ended twenty minutes ago.”
- **Retry · 2.95 s.** Show the saved phase. “Again? Very well.” Skip the peel, accusation and clipboard snap.

**Victory · 15 seconds.**

**00–05 s.** One loose banana rolls into Gary's wheel. It has a plain organic price sticker. No Dennis label. Gary reads it twice.

> **Gary** “That was organic.”

**05–10 s.** The choir swells. A printer on the lectern delivers a receipt. Gary leans in. **REASSIGNMENT · ASSISTANT TO THE PRODUCE ASSISTANT.** The choir stops. A smaller badge drops over his enormous engraved one.

**10–15 s.** Gary sees the empty spot again. He slides the photograph into a clear evidence sleeve on his damaged clipboard. In the background a red pusher crosses the loading bay. A folder marked **OPERATION CART RECOVERY** lands in the incoming tray. Cut to the existing victory rewards.

### Scene 9 local cut

The first Gary entrance still plays Scene 8. Scene 9 uses the existing phase, retry, result and Cinematics routes. A replay uses the latest loss count. The victory route returns to rewards. No fight, save or chapter rules changed.

The review video joins the inserts in script order. Refrigeration starts at 0 seconds. The losses start at 5.5, 10.4, 13.4 and 16.4 seconds. The phase 1 retry starts at 19.4 seconds. Victory starts at 22.35 seconds. The game plays each insert separately.

| Pass | Codex self-review |
|---|---|
| 01 | Put Gary at x −2 in the produce bay. Used a paused GSAP timeline, measured footprints and the original Scene 3 shelf angle. Compared direct and reverse seeks. |
| 02 | Checked the clay cut at 8 fps. Reused the combat transporter, armor, red pusher, broken clipboard and display fruit. The ordinary banana rolls against the front wheel. |
| 03 | Used the bay key at (4, 8, 5), power 2.1, fill 1.56, and rim at (−3.74, 2.7, 1.65), power 6. The cold cue reduces the key to 0.28 and raises the blue rim to 11. The closing cue turns off the receiving light. |
| 04 | Checked the organic sticker, clock, printed reassignment, badge and incoming tray at 720p and 1080p. The photograph uses the Scene 4 portrait setup. No player cart or people appear. |
| 05 | Checked cold air and the spinning beacon against the steady version. Reused room reflections, the bay fog from 7 to 25 and the scene lens. The paper moves through a fixed slot. |
| 06 | Sampled 1,122 camera positions and five speaking poses. Checked subtitles at 1280×720, 1024×768 and 390×844. Camera data and field of view are in pass-06/camera.json. |
| 07 | Checked three saved phases, refrigeration, all four loss thresholds, full victory, three skips, hide and resume, context loss, return focus and unchanged replay saves. |
| 08 | Retained the seven Gary takes. Used temporary sounds and a synthesized chord for the choir. Exported the complete review, silent review and reduced-motion review at 1280×720 and 30 fps. |

Run `node scripts/expression.mjs 8 --manager` and `node scripts/check-opening-continuity.mjs --manager`. Local evidence is in `.diag-captures/cine-ch1-s9-acting-manager/pass-01/` through `pass-08/`.

### Scenes 2–9 acting and picture pass

2026-12-22 · CH1-ACT. Dialogue, gags, beat times, sound cues, saves and routes are unchanged. Scene 1 is unchanged.

| Scene | Change |
|---|---|
| All | Carts change expression with the story. Baskets dip under braking and nod while speaking. New tone mapping, light glow, softer focus and a cool back light. |
| 2 | Kevin’s surprise when the door opens. The player’s frown under “since I saw you with it.” |
| 3 | Wayne perks up at “Thursday” and sinks at “They haven't specified.” Gary worries over Dennis, then smiles. |
| 4 | Restored the scene. It failed to start after Scene 9 because `createAward` had no scene name, so the shared stage looked for Karen. |
| 5 | Kevin panics as the can is scanned, then tries to look innocent. |
| 6 | Closer entry frame. Kevin copies the player’s face as well as the glasses. All four carts react to the jolt. |
| 7 | Reframed the opening so both signs and Gary fit. |
| 8 | Moved the first camera so the microphone no longer covers Gary. His extra eyebrow appears only for the twitch. |
| 9 | Gary’s mood follows each loss cut and the demotion. |

Claude self-review on a software renderer. Frame time on a real GPU, sound and Wyatt’s approval remain open.

## Scene 10 · One Minute Late

**10 seconds · Break room · First return after victory.** Let the player collect the trophy first. Keep the current chapter endpoint until Chapter 2 exists.

**00–04 s.** The trophy settles on the shelf. Behind it, a missing banana poster is already on the refrigerator. A carton in sunglasses is barely visible through the glass. The wall clock reads 8:15.

**04–07 s.** An overnight assignment prints. **REPORT TO NIGHT SHIFT · AUTHORIZED BREAK 15 MINUTES.** Kevin is parked beneath a timer labeled **BREAK START 8:00**.

**07–10 s.** Kevin watches the second hand approach twelve. He settles a little farther back. The clock clicks to 8:16. High in the corner, a security camera turns toward him. Cut on the motor sound. Save Earl's footage and Gary's question for Chapter 2.

### Scene 10 local cut

Use `node scripts/expression.mjs 1 --late` through pass 6 for the art and camera checks.
Use `node scripts/check-opening-continuity.mjs --late` for first return, skips, context loss, resume and completion.
Pass 8 exports the cuts. Add `--bench` separately for the timing report.

The 10-second cut uses the Break Room and the shared banana profile for the trophy and poster. B adds camera movement, reflections, light changes and a lens finish. A keeps the same action and timing.
Chrome WebGL2, RTX 4090, 1280×720, 60 warm-up frames each, then ABBAAB with 300 frames per run. A averaged 1.158 ms and B averaged 1.264 ms. The 95th percentiles were 1.90 and 2.00 ms. Measurements include synchronous pixel readback and exclude startup and video encoding.

## Recording sheet

Use the dialogue above as subtitles. Record new takes separately. Keep existing IDs for unchanged lines. The player never speaks. Times below are seconds from each scene's start.

| Proposed ID | Window | Direction |
|---|---|---|
| PP03_KEVIN_01 | 03–04.5 | Genuine interest in Wayne's plans. |
| PP03_WAYNE_01 | 04.5–05.5 | A routine answer after eleven years. |
| PP03_KEVIN_02 | 06–07 | Suddenly excited for him. |
| PP03_WAYNE_02 | 07–09 | Eyes on the cans. Let the empty cup follow. |
| PP03_GARY_01 | 09–15 | A practiced executive speech. Let “And” die as his focus shifts. |
| PP03_GARY_02 | 17–19.5 | A private and completely sincere apology. Leave half a second for the check. |
| PP04_GARY_01 | 00–03.5 | Warm professional approval. |
| PP04_GARY_02 | 05–08 | Proud of the extra shift. |
| PP05_WAYNE_01 | 00–04 | State the inventory count as a fact. |
| PP_ID_KEVIN_01 | 04–08 | He believes he has a case. |
| PP07_GARY_01 | 00–04 | Make “qualifying” sound generous. |
| PP08_GARY_01 | 11–13 | Quiet concern. The anger comes later. |
| PP08_KEVIN_01 | 15–18 | Offended on Gary’s behalf. |

Scene 6 keeps WAYNE_006, KAREN_007, KEVIN_008, KEVIN_013 and WAYNE_007. Scene 8 opens with GARY_006 or GARY_007. Scene 9 retains GARY_005, GARY_002, GARY_008, GARY_003, GARY_004, GARY_009 and GARY_001. See the [recording notes](produce-problems-audio.md).

## Edit checks

1. Keep the current [five-match schedule](../../src/progression/shiftCups.js). No new race, victory condition or automatic chapter advance. Before a match, return to the existing loading and countdown flow exactly once.
2. Use one short reaction on the results screen when practical. First place gets Karen crossing off a line. Second gets Kevin celebrating for two. Last gets Kevin quietly removing his glasses. Suppress extra reactions during reward scenes. Keep the plot fixed.
3. Compare first watch, skip, retry and reload. Preserve placement, earned stamps, imitation stage, phase and audio state. On repeat trips use short travel cuts. Keep essential cues readable with sound muted.
4. Use in-engine carts, mounted props and wheel movement. Test sightlines with different baskets and glasses. Keep subtitles clear of the produce sticker, peel and clock. Avoid camera shake and rapid wipes under reduced motion.
5. Watch the opening and boss cuts together. The first tray squeak and the later silence should tell the audience exactly whom Gary lost. No shot shows Dennis being eaten or moving on his own.
