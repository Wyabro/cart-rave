# Produce Problems · Scene 1 · Another Day at Work

**Another Day at Work · 75 seconds.** Wyatt chose a 1990s corporate training VHS with an enthusiastic narrator, cheesy music and awkward transitions. Revision 4 keeps the same sixteen beats and three lines. This replaces the receiving dock opening in the [older treatment](chapter1-cinematic-treatment.md). The [story reference](shift-cups-story.md#opening) sets the stakes.

**Picture.** Shoot the supermarket in-engine with the player's current cart. Only the corporate film is pre-rendered. The 4:3 picture stays clear of the captions and Skip control. Keep the player's name, custom parts and registration outside the tape.

## Revision 4 · CH1-FILM

The [OUR FAMILY ribbon](../../scripts/cine/family-ribbon.js) settles just below the carts at both shutters. Composite it before the tape grain. The blue cart leans over, loses its smile and sinks on its springs. Use the same artwork in the two stills, the wall poster and the paused CRT.

At the printer the player's smile falters on the second read, returns at the paper feed and drops again at the thank-you line. The glasses move first and the basket follows. The [floor switch](../../src/levels/opening-switch.js) has a textured tread, sliding sleeve and steel bezel. Keep the amber light until the registration cue at 70.5 seconds, then turn the ring and cap teal. The cut and mix are unchanged.

## Revision 3 · CH1-FILM

Hold the first portrait long enough to see the blue cart make space for its green friend. The second shutter catches it leaning into an empty space. The arena insert uses a silent crop from a Red Rock Rim Solo capture. Its impact and stamp land at 56.17 and 56.71 seconds. The trophy returns at 58.21. The receipt gag and the May 1997 clue stay intact.

The live scene catches the trophy in the player's glasses. The surf returns over the travel brochure. A caster trembles, straightens and presses the button. The camera turns from the confirmation screen to the break room as the tape ejects. On first entry, the game prepares *Personal Expression* during the trophy shot. If the player skips before the preload, Scene 2 loads normally. The opening replay returns directly to the shelf.

<a id="revision-2--pass-08"></a>

### Playback and export

The [live stage](../../src/levels/cupOpening.js) uses the current name, paint, pattern, glasses and basket. The [shot list](../../src/ui/cupShots.js) reads the [approved timeline](../../src/ui/cupOpeningShots.js). On a fresh profile, select **Solo → Campaign**. Returning players can select **Cinematics → Another Day at Work** in the break room, even if they skipped the opening. Playback returns to the same list entry without changing campaign progress.

Run these commands at the repository root with Chrome and FFmpeg available.

1. Use `node scripts/render-orientation.mjs` when the tape art changes. This builds the 27-second standard and stable tracks from the same 3D set. The stable track removes tracking motion. Reduced motion uses six stills. The original title card is an input. The tool regenerates the other five. Only the corporate inserts use recorded video.
2. Use `node scripts/check-opening-continuity.mjs` to test the actual player in Chrome. The check uses isolated browser profiles, simulated tab visibility and real WebGL context loss.
3. Use `node scripts/export-opening.mjs` to render the three review files under `.diag-captures/cine-ch1-s1-another-day-at-work/revision-4/pass-08/`. Each has 1,800 frames at 1280×720. The full mix and reduced-motion cut include captions and a 4 dB review gain and peak limiter. The silent cut omits the captions and audio. The exporter uses Wyatt as the sample name and omits the Skip control.

The narrator speaks off screen. Keep the player silent. The cart uses face and visor reactions. Speaking rivals retain amplitude-driven animation. The [mixer](../../src/ui/cupSceneSound.js) routes the [new narration, effects and score](produce-problems-audio.md) to separate volume controls. Each picture holds for a longer take plus 0.27 seconds. The video and score stay within the current insert. Review longer deliveries and update the export marks if the total changes from 75 seconds.

Wyatt reviews the full mix, the silent printer gag and the reduced-motion version before sign-off. Independent review and performance checks on a midrange PC remain open.

## Revision 2 · Pass 07

Wyatt approved the camera pass. Pass 07 used a temporary 960×540 test adapter. The continuity check now runs the integrated scene.

The [opening clock](../../src/levels/opening-continuity.js) maps each shot and elapsed time to absolute scene seconds. This drives the doors, tape, printer, receipt, cart, switch and cassette. The opening precedes the first match. Rank, complaints, imitation, Gary losses and phase cannot change it. The opening has no retry cut. The menu skips it once the profile has `openingSeen`. Keep rank and rival progression in later scenes.

Self-review used six fresh profiles. Full watch, immediate Escape, skip during the first narrator line, skip in the last quarter second, simulated document hide and resume during the forklift shot, and forced WebGL context loss each opened one break room. Each focused the punch clock and saved one revision with no active match. The profile comparisons exclude only the random run ID. Entering again preserved both save slots. The saved-profile check ran separately after correcting its Free Drive selector. Six profiles covered imitation and complaints 0–5, first and second place, losses 0–5 and phases 1–3. Each bypassed the opening and retained both slots.

Review `matrix.png` and `outcomes.json` under `.diag-captures/cine-ch1-s1-another-day-at-work/pass-07/`. The bottom six pictures show the destination for each saved profile. Kevin first appears in Scene 2. No scene integration or final audio work in this pass.

## Revision 2 · Pass 06

Wyatt approved Pass 05. Run `node scripts/capture-opening.mjs --camera`, then repeat with `--steady` and `--reduced --alt`. The local review folder is `.diag-captures/cine-ch1-s1-another-day-at-work/pass-06/`. Compare `camera.png` and `framing.png`. For the ten end marks, append `4.625 7.9 10.85 41.25 44.25 48.75 54.8 64.3 70.875 74.4` to the standard and steady commands.

The [camera moves](../../src/levels/opening-camera.js) start at the [approved marks](../../src/ui/cupOpeningShots.js). Each row specifies the move start, stop, next cut, final eye, final target and field of view in degrees. Smoothstep eases both ends. Hold every unlisted cut. Steady Camera and reduced motion keep the starting marks. Preserve the fixed forklift and printer reversal shots. For slots taller than 4:3, center the 4:3 frame vertically. Keep the 1.47 composition rule within that frame.

The [review tool](../../scripts/cine/camera-review.mjs) checks the lens against solid mesh bounds at 24 fps. It records the eye, target and field of view in `clearance.json`. The smallest gap was 0.171 scene units at 41.417 seconds. The three runs covered 5,400 frames. The tool uses the real caption stylesheet and narrator text. It reserves the tallest line block for the whole tape and keeps the picture clear of Skip. In 36 captures across 1280×720, 1024×768, 640×720 and 844×390, the minimum caption gap was 8 CSS pixels. Apply this framing to the player at integration. These checks cover the isolated stage.

## Revision 2 · Pass 05

Wyatt approved the 3D tape from Pass 04 and flagged the **OUR FAMILY** sign. Keep the six-cart pose, forklift transfer and three-cart pose. The tilted board now measures 3.12 × 0.495 at z 2.23. Its rotation is 0.067 radians. Two posts at x ±1.22 support it. Its lowest printed corner is 0.045 above y 0 in both poses. The paused TV uses frames from the new tape. Pass 08 integrated these changes.

Run `node scripts/capture-opening.mjs --finish --vhs` for six stills and a silent 648-frame tape at 24 fps. The review file `pass-05/Cart-Clash-Cup-VHS.mp4` uses the existing temporary mix. Use `--finish --reduced` or `--finish --no-flashes` for the two comfort checks. Append seconds to inspect individual frames. Use 23.5 and 33.5 for the two portraits, 28.5 and 29.75 for the lift, and 55.25 and 57 for the cup. Tape time runs from 0 to 20 seconds, pauses during the printer scene and resumes for the last seven seconds.

The [finish](../../src/levels/opening-finish.js) uses ACES filmic tone mapping. The entrance exposure is 0.528. Fog runs from 7.8 to 29 in #ffb581. The staff room exposure is 0.47. Fog runs from 5.8 to 23 in #75a6c0. The tape exposure is 0.59 with no fog. Keep the printed art in sRGB. The door opening controls the light shaft and 96 dust particles. The door glass and TV reflect the room. Keep the 360 scanlines, grain and tracking inside the 4:3 inserts.

Pass 05 used five stills with straight cuts. Revision 3 adds a sixth for the arena. The capture checks each hold at the first and last frame. Disabling impact flashes holds the grain and dust still and removes the tracking band. The forklift and trophy still move in that mode. The location cameras and lighting plots stay at their approved marks.

## Revision 2 · Pass 04

Run `node scripts/capture-opening.mjs --materials`. Append `--alt` for the second outfit and `--hd` for 1920×1080. Combine both options for the second outfit at 1080p. Review the four folders under `.diag-captures/cine-ch1-s1-another-day-at-work/pass-04/`. Each has six stills, a contact sheet and a record of the profile, light values and shots. Add seconds to inspect other marks. This stage stays separate from the playable first cut.

- The [rig](../../scripts/cine/opening-clay.js) reads the saved look in an isolated browser. The default test uses Wyatt, pink, silver glasses and groceries. The second uses Trolley McTrolleyface, blue checks, gold glasses and the claw machine. Kevin enters in Scene 2. The corporate cast has its own palette and no player cargo.
- [Surfaces](../../src/levels/opening-surfaces.js) include scuffed tile, steel, painted lockers, the CRT, cassette, receipt and floor switch. The rear locker bank moves off set for the register camera. The folded brochure sits between the caster mounts. [Printed art](../../src/levels/opening-prints.js) uses a common sunset for the brochure and horizon. The printer uses the menu name. The 4:3 inserts are layout proofs for the standalone tape.
- Self-review covered 24 frames across two sizes and two outfits. Another 22 frames at 720p and five at 1080p include the trophy and confirmation. The trophy turns above a fixed plate that reads **THE CART CLASH CUP**. The temporary narrator take lasts 6.31 seconds in a seven-second shot. All six Pass 03 hashes matched. Wyatt approved the move to Pass 05. Independent review remains open.

## Revision 2 · Pass 03

Wyatt approved the timing, including the return to the printer. Use `node scripts/capture-opening.mjs --light` for the lighting review. Find six 1280×720 stills, `contact-sheet.png` and `marks.json` in `.diag-captures/cine-ch1-s1-another-day-at-work/pass-03/`. The [light rig](../../src/levels/opening-light.js) uses the same #8a8a8a clay. No fog, grading or flicker. The light rig has no flash branch. Door travel controls sunlight continuously.

Each entry gives position, hex color and Three.js intensity. Key angles give elevation above the floor and azimuth from +Z toward +X in degrees. Point sources use inverse square falloff with ranges 12, 11 and 6 units respectively.

| Set | Key and angles | Rim | Fill | Local source |
|---|---|---|---|---|
| Entrance | [2,3,−8] #ffce96 3.2 · 19.99°, 165.96° | [0,2,−3.8] #ffa052 67 | [−3,4,4] #b8dbff 44 | [0,2,−8] #ffe5b0 24 |
| Tape | [−5,6,4] #fff2e0 2.9 · 43.14°, −51.34° | [1,5,.3] #ecf5ff 48 | [4,3,4] #ffffff 23 | [−3,2,−1.6] #ffffff 11 |
| Staff | [−3,7,−4] #e2faff 1.65 · 54.46°, −143.13° | [2.9,3.65,2.76] #94dfff 43 | [−2.2,2.6,.91] #ffedcf 25 | [−1.5,1.8,−1.64] #ffca7d 2.8 |

The entrance key and rim drop to .48 and 0 when the doors close. The hemisphere uses #e9efff over #817986 at .64. The key uses a 1536² shadow map. Each cart has a centered 2.42-unit contact pool at local y .009, opacity .84. The pressed button adds a .53-unit contact pool. Wyatt approved this lighting for Pass 04.

## Revision 2 · Pass 02

Run `node scripts/capture-opening.mjs --clay` for the silent motion study. The output folder is `.diag-captures/cine-ch1-s1-another-day-at-work/pass-02/`. Open `clay.mp4` for 900 frames at 12 fps, 1280×720. Open `contact-sheet.png` for six poses or `marks.json` for their exact coordinates. Add times after the flag to seek individual frames without replacing the movie. The first playable cut remains in the game.

The [clay rig](../../scripts/cine/opening-clay.js) keeps the four casters independent of the basket. The [motion sampler](../../src/ui/cupOpeningShots.js) drives wheel travel, steering, pitch, lean, changes in expression and props from elapsed seconds. All meshes use #8a8a8a with one hemisphere light, sky #ffffff, ground #333333, intensity 4.4, direction [−.58,1,.32]. No textures, fog, audio or dialogue. The black and white words mark the intended copy on the props and tape. The isolated profile uses the default menu name. Prop materials and final lettering come later.

| Seconds | Motion to review |
|---|---|
| 2.22–4.65, 11–12.48 | The brochure drifts into the front wheel. An offscreen creak at 11.37 signals the pull. The cart moves back 4.8 units. The paper catches and rides on the rack. |
| 18–35 | The middle employee in the rear row turns late. The picture holds at 23.2. The fork raises the row .62 units from 26.66 to 27.46. The load settles at 27.72 and waits until 28.24. The three survivors turn back for the same caption at 32.1. |
| 41.38–48.46 | Straighten before the verdict. Read it twice from 44.8 to 46.63. The basket pitches −.151 rad. Front wheels turn inward .61 rad each. |
| 49.08–55 | Roll away. Cut to the printer for .37 s. Reverse from 51.04 to 51.53. Tip up .148 rad. The last line feeds from 51.78 to 52.03. Hold the face from 53.6. |
| 64.36–75 | Cut to the saved brochure for 1.18 s. Approach the button, stop for 1.08 s from 68.92, then roll .822 units. The cassette ejects at 74.23. |

Codex self-review checked reverse seeks and the six original layout hashes. Wyatt approved moving to Pass 03. Independent review remains open.

## Revision 2 · Pass 01

**Scene ID** `ch1-s1-another-day-at-work` · **75 seconds** · First visit only. Keep the existing break room destination and save flag. The [review layout](../../scripts/cine/opening-blockout.js) runs separately from the first playable cut. Wyatt approved moving to Pass 02. See [the scene instructions](../guides/cup-cinematics.md).

Run `node scripts/capture-opening.mjs` for six 1280×720 PNGs, `contact-sheet.png` and `marks.json` in `.diag-captures/cine-ch1-s1-another-day-at-work/pass-01/`. To inspect other times, run `node scripts/capture-opening.mjs 8.5 25 53.6 70.5`. Custom frames go to `seeks/`. Archive approved captures before replacing them. Each run checks every beat boundary and compares the requested PNGs in reverse order. The [timeline](../../src/ui/cupOpeningShots.js) contains the exact cameras. All coordinates are local to one set. +Y is up. Yaw zero faces −Z.

| Beat | Start–end (s) | Duration (s) | Layout mark or line at offset 0 |
|---|---:|---:|---|
| sunset | 0–5 | 5 | Open at 1. Catch the paper at 4.5. |
| brochure | 5–11 | 6 | Paper, then matching horizon at 8.5. |
| doors | 11–13.5 | 2.5 | Cuff at 11.35. Pull at 12. Doors shut at 13. |
| cassette | 13.5–15 | 1.5 | Match door seam to tape slot. |
| orientation | 15–18 | 3 | Tape time 0. |
| family | 18–25 | 7 | VHS_001 · Six carts. |
| transfer | 25–31 | 6 | VHS_002 · Lift three away. |
| portrait | 31–35 | 4 | Three remain. Pause tape at 20. |
| review | 35–42 | 7 | Five printer marks, 1.45 s apart. |
| notice | 42–47 | 5 | Recycling on line six. |
| alone | 47–51 | 4 | One cart faces the printer. |
| thanks | 51–55 | 4 | Seventh line. Return to the face at 53.6. |
| offer | 55–62 | 7 | VHS_003 · Resume tape at 20. End at 27. |
| choice | 62–68 | 6 | Visor at 62, paper at 64.36, decision at 65.54. |
| register | 68–72 | 4 | Hold until 70. Press the switch by 70.5. |
| confirmed | 72–75 | 3 | Confirmation and title. End on the break room door. |

### Six review frames

| Time (s) | Camera [x,y,z] | Target [x,y,z] | Vertical FOV | Spatial check |
|---:|---|---|---:|---|
| 6.25 | [.45,2.24,1.63] | [−.22,.02,.54] | 38° | Paper center [−.22,.012,.632]. Wheel center in plan [−.717,.632]. |
| 11.45 | [1.82,2.25,6.62] | [−.74,1.35,−.72] | 38° | Cuff at [−1.1,2.029,2.094]. Sun [0,1.85,−10]. |
| 28.50 | [0,2.55,10] | [0,1.82,0] | 41.58° | 960×720 insert. Riser top [.56,2.04,−.84]. |
| 44.25 | [−.19,1.9,.76] | [−1.5,1.19,−2.48] | 38° | Receipt at x −1.5, z −2.48. Sixth line at y .675. |
| 49.00 | [−1.54,1.37,−2.19] | [1.55,1,1] | 38° | Camera on the printer side. Player yaw .726 rad. |
| 70.75 | [−2.48,1.17,5.2] | [−.32,.87,1] | 38° | Player yaw π/2 rad. Front wheel and switch both at x −.78, z 1.733. |

The player proxy uses the 0.79-scale cart. Its envelope is 1.722 wide, 1.989 high and 2.073 deep including the badge. The entrance yaw is 0 rad. Wheel turn and pitch are 0 rad throughout this layout. Lights, textures, fog, audio and motion between marks are absent. Cyan arrows show sightlines. Orange arrows show action. Labels are review guides. The tape uses proxy geometry here.

## First playable cut

Open Solo → Campaign on a fresh browser profile. The existing save flag controls the opening. A completed or skipped opening goes straight to the break room on later visits. The archived first-cut preview files are `.diag-captures/Cart-Clash-Opening.mp4` and `.diag-captures/Cart-Clash-Training-VHS.mp4`. The review export uses Wyatt as the sample name. It omits the skip control.

- [The opening stage](../../src/levels/cupOpening.js) uses the current menu cart and prints the menu name. An unseen customer pulls the cart away. The sound and cart movement imply the action. The cart registers without input. The current cut goes directly from the cassette to the tape and uses the trophy still on the monitor. Revision 3 puts the reflection in the visor and adds the muffled argument. Scene 2 still has its own replay.
- [The shot list](../../src/ui/cupShots.js) plays 20 seconds of tape, pauses for the review, then plays the last seven seconds. The game plays narration, music and effects separately. The MP4 in the game has no sound track. Each shot has a clean still for reduced motion or a failed video decode.
- Run `node scripts/render-orientation.mjs` with Chrome and FFmpeg to regenerate the two tape tracks and five scene cards. See the [audio sheet](produce-problems-audio.md) for mix sources. Leave 0.27 seconds after each take to keep the picture timing.
- Codex self-review used Chrome at 1280 × 720 and a muted, reduced-motion 844 × 390 window. Check the edit and sound on the target desktop with Wyatt. Independent review remains open.

## 00:00–00:15 · Front entrance · Sunset

**00:00–00:05.** Camera at wheel height inside the automatic doors. An unseen customer triggers the doors. The doors part. A stripe of warm light travels across the floor and up the player's basket. The front wheels turn toward it.

**00:05–00:11.** A folded brochure skates across the tile. The player stops it with a front wheel. Cut to the player's view. A striped umbrella sits to the left of the setting sun. A pier cuts across the right side of the picture.

> SUNDIAL STATION<br>
> GET AWAY FROM IT ALL

Tilt up until the real sun sits exactly above the one on the page. For two seconds the air conditioner sounds like surf. Save this framing for the [last shot on the beach](shift-cups-story.md#out-of-office).

**00:11–00:15.** Fabric rustles off screen. The handle creaks. The player rolls sharply backward. The rubber wheel catches the folded edge and wedges the brochure under the lower rack. Hold the camera still. The doors close on the sunset.

The two door panels meet. Match the closing doors to the black slot of a VHS player. A motor pulls the cassette into place. A sticker reads **STAFF TRAINING · APR 1997**.

## 00:15–00:35 · Training tape

**00:15–00:18.** A tube television clicks on in the employee area. Push into the screen. A blue field rolls once, then settles. A gold wireframe cart spins into a turquoise triangle. The cart stops early. The triangle keeps spinning.

> CART CLASH<br>
> EMPLOYEE ORIENTATION<br>
> TAPE 1 OF 1

A drum machine counts in. Bright electric piano, synthetic brass and one very proud slap bass. A synth chime lands a fraction after the logo.

**00:18–00:25.** A diagonal wipe reveals six freshly polished employee carts in two rows on a studio riser. A smiling yellow sun hangs from two plainly visible strings. The camera operator adjusts the zoom halfway through the line.

> **VHS_001 · Narrator**<br>
> “Here at Cart Clash, our employees aren't just equipment. They're family!”

The blue cart leans to let its green friend peek through. On “family,” the **OUR FAMILY** sign appears. The shutter clicks.

**00:25–00:31.** Unfreeze. A forklift reverses into frame and carries off the battered back row, riser and all. One cart's wheel keeps spinning. The three remaining carts glance sideways.

> **VHS_002 · Narrator**<br>
> “And like any family, we occasionally need to replace members.”

Keep the same smile in the voice. The reverse beeps stay in time with the music. Let the last beep continue after the forklift leaves.

**00:31–00:35.** The camera zooms in until the remaining three fill the frame. The blue cart leans again, remembers who is missing and frowns. The same **OUR FAMILY** sign and shutter click return. The picture holds slightly too long.

Cut back to the employee area. The second portrait appears on a faded poster beside the television.

## 00:35–00:55 · Performance review

**00:35–00:42.** A receipt printer rattles below the television. The music fades to a thin buzz from the television. Frame the paper squarely. Each click turns the lower roller and pushes the whole sheet up the side guides. Each new line appears at the roller. Use the current menu name as plain text.

~~~text
EMPLOYEE PERFORMANCE REVIEW
[PLAYER NAME]

CONDITION       ACCEPTABLE
PERFORMANCE     SATISFACTORY
ATTITUDE        SATISFACTORY
~~~

**00:42–00:47.** The player straightens up a little. The paper advances one line.

> **SCHEDULED FOR RECYCLING**

**00:47–00:51.** Cut to the exact angle used for the family portrait. The player is alone in the middle of the frame. Their front wheels slowly turn inward. Leave the room quiet.

**00:51–00:55.** The player starts to roll away. The roller turns just enough to move the paper. They reverse immediately, hopeful. The last line comes out only after they return.

> THANK YOU FOR YOUR SERVICE.

The paper cutter snaps. Hold on the player's face. No musical sting.

## 00:55–01:15 · Registration

**00:55–01:02.** The television resumes at full enthusiasm. Two loaded carts collide on Red Rock Rim. Freeze the spill. Stamp **TEAM BUILDING!** on the picture. Cut back to the trophy for the offer.

> **VHS_003 · Narrator**<br>
> “Scheduled for recycling? Good news! Win the Cart Clash Cup and earn permanent exemption!”

Keep **WIN THE CART CLASH CUP · PERMANENT EXEMPTION FROM RECYCLING** legible on the television. Small print at the bottom reads **TRIAL PROGRAM · REVIEW DUE MAY 1997**. Do not draw attention to it. Karen will find the same date in Chapter 5.

**01:02–01:08.** Return to widescreen. The trophy fills the player’s mirrored glasses. They look down at the brochure on the lower rack. The surf returns. Hold on the decision.

**01:08–01:12.** A low shot puts the cart and a large floor button in profile. A front wheel touches the rim. Hold. The player rolls forward deliberately. The switch sinks and lights up. The terminal chimes.

> REGISTRATION CONFIRMED

**01:12–01:15.** Cut to **THE CART CLASH CUP**. The tape runs out. The fanfare bends down in pitch and stops. A cassette ejects. Turn toward the break room door. We hear two carts arguing behind it.

**[Next scene · Personal Expression](produce-problems-break-room.md).** Open on Karen already halfway through a complaint about Kevin's registered appearance. The player rolls in. Kevin stops listening the instant he sees the paint.

## Recording and playback

| Take | Window | Delivery |
|---|---|---|
| VHS_001 | 00:18–00:24 | Warm welcome. Give “family” the biggest smile of the tape. |
| VHS_002 | 00:25–00:30 | Same warmth and pace. Give “replace” no special emphasis. |
| VHS_003 | 00:55–01:01 | Treat recycling as an exciting qualification. Give the prize a clear ending. |

- Use the quoted words as the exact subtitles. Keep a clean voice master. Apply the thin mono television sound to the playback mix. Leave subtitles, controls and in-engine text sharp.
- Use original music and graphics. Limit tracking noise to the tape. For reduced motion, replace the spinning logo, rolling image and wipes with static cards and straight cuts. Avoid flashes.
- Show all essential facts without audio. Check both ordinary and long names. Leave the receipt readable without the caption track. Never require a timed input. The floor button is the player's action within the film.
- On skip, stop the tape, voices and printer. Enter the same break room state exactly once. No match starts. Do not replay the opening on a match retry.
- Review the family portrait before and after the forklift with sound off. If the missing row is hard to spot, adjust the framing before adding dialogue.
