# Produce Problems · Scene 1 · Another Day at Work

**Screenplay draft · 75 seconds.** Wyatt chose a 1990s corporate training VHS with an enthusiastic narrator, cheesy music and awkward transitions. The shots, audio and lines below are proposed for the first cut. This replaces the receiving dock opening in the [older treatment](chapter1-cinematic-treatment.md). The [story reference](shift-cups-story.md#opening) sets the stakes.

**Picture.** Shoot the supermarket in-engine with the player's current cart. Only the corporate film is pre-rendered. Its 4:3 picture fills the height of the screen with black bars at the sides. Keep the player's name, custom parts and registration outside the tape.

## First playable cut

Open Solo → Shift Cups on a fresh browser profile. The existing save flag controls the opening. A completed or skipped opening goes straight to the break room on later visits. The local preview files are `.diag-captures/Cart-Clash-Opening.mp4` and `.diag-captures/Cart-Clash-Training-VHS.mp4`. The review export uses Wyatt as the sample name. It omits the skip control.

- [The opening stage](../../src/levels/cupOpening.js) uses the current menu cart and prints the menu name. A gloved customer pulls the cart away. The cart registers without input. The current cut goes directly from the cassette to the tape and uses the trophy still on the monitor. The walkout, terminal reflection and voices through the break room door remain screenplay ideas. Scene 2 is separate.
- [The shot list](../../src/ui/cupShots.js) plays 20 seconds of tape, pauses for the review, then plays the last seven seconds. The game plays narration, music and effects separately. The MP4 in the game has no sound track. Each shot has a clean still for reduced motion or a failed video decode.
- Run `node scripts/render-orientation.mjs` with Chrome and FFmpeg to regenerate the tape and five cards. Run `node scripts/render-orientation-score.mjs` with FFmpeg to regenerate the score. Replace the three temporary [narrator takes](produce-problems-audio.md) in `public/sounds/cup` before release. Leave 0.27 seconds after each take to keep the picture timing.
- Codex self-review used Chrome at 1280 × 720 and a muted, reduced-motion 844 × 390 window. Check the edit and sound on the target desktop with Wyatt. Independent review remains open.

## 00:00–00:15 · Front entrance · Sunset

**00:00–00:05.** Camera at wheel height inside the automatic doors. A customer walks out. The doors part. A stripe of warm light travels across the floor and up the player's basket. The front wheels turn toward it.

**00:05–00:11.** A folded brochure skates across the tile. The player stops it with a front wheel. Cut to the player's view. A striped umbrella sits to the left of the setting sun. A pier cuts across the right side of the picture.

> SUNDIAL STATION<br>
> GET AWAY FROM IT ALL

Tilt up until the real sun sits exactly above the one on the page. For two seconds the air conditioner sounds like surf. Save this framing for the [last shot on the beach](shift-cups-story.md#out-of-office).

**00:11–00:15.** A customer's hand grips the handle. The player rolls sharply backward. The rubber wheel catches the folded edge and wedges the brochure under the lower rack. Hold the camera still. The doors close on the sunset.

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

On “family,” freeze the picture. Add **OUR FAMILY** in pink cursive. A camera shutter clicks.

**00:25–00:31.** Unfreeze. A forklift reverses into frame and carries off the battered back row, riser and all. One cart's wheel keeps spinning. The three remaining carts glance sideways.

> **VHS_002 · Narrator**<br>
> “And like any family, we occasionally need to replace members.”

Keep the same smile in the voice. The reverse beeps stay in time with the music. Let the last beep continue after the forklift leaves.

**00:31–00:35.** The camera zooms in until the remaining three fill the frame. The exact same **OUR FAMILY** graphic appears again. Same shutter click. Same chime. The picture holds slightly too long.

Cut back to the employee area. The same three carts smile on a faded poster beside the television.

## 00:35–00:55 · Performance review

**00:35–00:42.** A receipt printer rattles beneath the poster. The music fades to a thin buzz from the television. Frame the paper squarely. Each line advances with a separate click. Use the current menu name as plain text.

~~~text
EMPLOYEE PERFORMANCE REVIEW
[PLAYER NAME]

CONDITION       ACCEPTABLE
PERFORMANCE     SATISFACTORY
ATTITUDE        SATISFACTORY
~~~

**00:42–00:47.** The player straightens up a little. The paper advances one last inch.

> **SCHEDULED FOR RECYCLING**

**00:47–00:51.** Cut to the exact angle used for the family portrait. The player is alone in the middle of the frame. Their front wheels slowly turn inward. Leave the room quiet.

**00:51–00:55.** The player starts to roll away. The printer wakes up. They reverse immediately, hopeful.

> THANK YOU FOR YOUR SERVICE.

The paper cutter snaps. Hold on the player's face. No musical sting.

## 00:55–01:15 · Registration

**00:55–01:02.** The television resumes at full enthusiasm. A star wipe reveals a trophy rotating on a microwave turntable. The little rollers are visible below it. A matching trophy icon lights up on a real registration terminal beside the screen.

> **VHS_003 · Narrator**<br>
> “Scheduled for recycling? Good news! The Shift Cups champion earns permanent exemption!”

Keep **WIN THE SHIFT CUPS · PERMANENT EXEMPTION FROM RECYCLING** legible on the television. Small print at the bottom reads **TRIAL PROGRAM · REVIEW DUE MAY 1997**. Do not draw attention to it. Karen will find the same date in Chapter 5.

**01:02–01:08.** Return to widescreen. The television shows a demonstration cart above the word **REGISTER**. Beside it, the player's reflection appears in the terminal glass. The player looks down at the corner of the brochure sticking out of the lower rack, then at the exit doors.

**01:08–01:12.** A low shot puts the cart and a large floor button in profile. A front wheel touches the rim. Hold. The player rolls forward deliberately. The button sinks. The old printer clatters.

> REGISTRATION CONFIRMED

**01:12–01:15.** Cut to **CART CLASH — SHIFT CUPS**. The tape runs out. The fanfare bends down in pitch and stops. A cassette ejects. We hear two carts arguing through the break room door.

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
