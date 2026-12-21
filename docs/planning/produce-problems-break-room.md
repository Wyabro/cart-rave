# Produce Problems · Scene 2 · Personal Expression

**Screenplay · 20 seconds · First break room visit.** Continue from [Another Day at Work](produce-problems-opening.md). Wyatt chose the awkward entrance, Karen’s immediate inspection, Kevin losing interest in Karen the instant he sees the paint, and Wayne watching over coffee. Kevin already wears the player’s paint during the argument. Keep his current accessories.

## The scene

**00:00–00:03 · Inside the break room.** Start on the other side of the door as the cassette ejects. Karen and Kevin are nose to nose. Karen has a stack of appearance forms clipped to her handle. Every sheet has the same employee photo in a different color. Behind them, Wayne drinks through a short straw from a mug clipped to his basket.

> **Karen** “Kevin, that’s your third paint job this week.”

**00:03–00:05 · Kevin’s defense.** Stay on Kevin. He leans forward, absolutely certain he has won this argument.

> **Kevin** “It’s called personal expression.”

On the last syllable, the door opens behind Karen. A narrow strip of the player’s paint appears. Kevin’s eyes snap to it. His front wheels turn before the rest of him does. He rolls right past Karen while she is still poised to answer. No reaction shot between the color and the turn.

**00:05–00:08 · The welcome.** Wide from behind the player. Karen, Kevin and Wayne are all staring. The player stops halfway across the threshold. Hold for two full seconds. Only Wayne’s eyes have moved. The coffee straw gurgles. The player backs up half a wheel.

**00:08–00:11 · Inspection.** Karen looks straight down at the yellow line under the player’s wheels. A complaint form drops into position on her clipboard.

> **Karen** “You’re parked in a doorway.”

The player tries to roll forward. Kevin has parked sideways across the entrance to study the paint. The player looks at Kevin, then back at Karen.

**00:10–00:14 · Color match.** Hold both carts in one shot. Kevin backs into place beside the player. Their paint already matches. The player looks down.

> **Karen** “Kevin?”

The player tilts. Kevin copies the tilt 0.43 seconds later. They both straighten in the same order.

**00:14–00:18 · Personal expression.** Cut closer. The player turns toward Kevin. He meets their gaze.

> **Kevin** “I’ve had this color since I saw you with it.”

He says it to the player. He still hasn’t looked back at Karen.

**00:18–00:20 · Wayne’s break.** Return to the opening angle. Karen flips to a fresh appearance form without looking. Wayne’s straw makes the same hollow sound. He glances into the empty mug and tries again. Cut on the second slurp.

## Recording cues

Use the quoted dialogue above as exact subtitles. Record five separate takes. The player and Wayne stay silent.

| Recording ID | Window | Direction |
|---|---|---|
| BR_KAREN_01 | 00:00–00:03 | Already in the middle of a familiar argument. Stress “third.” |
| BR_KEVIN_01 | 00:03–00:05 | Proud, almost rehearsed. Finish just as the paint appears. |
| BR_KAREN_02 | 00:08–00:10 | State a routine violation. She has not said hello. |
| BR_KAREN_03 | 00:12–00:13 | One quiet attempt to get his attention. |
| BR_KEVIN_02 | 00:15–00:18 | Sincere. He sees no contradiction. |

Let the last notes of the VHS die behind the door. Keep the refrigerator hum, wheel squeak, page turn, paired suspension squeaks and coffee sounds. No score under the silence. Caption the straw noise when sound captions are on.

## Continuity and handoff

- Use the actual customized player and current paint in-engine. Use the player’s paint on Kevin for this scene only. Keep his earned pattern, visor and basket.
- Keep the clipped mug, wheels and bumper visible. No cart limbs. In the wide shot, frame the punch clock, schedule, locker and covered arcade machine around the characters. Let the player discover the room without a separate tour.
- Reserve “That’s identity theft.” for the later accusation. The [existing challenge](../../src/progression/staff.js) still needs two finishes ahead of Kevin. This scene grants no stamp, imitation progress or complaint count.
- On first entry, show this scene even if the player skipped the VHS. Watching or skipping this scene leaves the door clear, the same break room controls available. Return focus to the punch clock. Never start a match from this scene. Avoid repeating the introduction on retries.
- Check the turn with audio muted. The audience should see Kevin abandon the argument before the player fully enters. For reduced motion, hold the camera through the match. Check the paint under the same light on both carts.
- Next, play [The Third Principle](produce-problems-screenplay.md#scene-3--the-third-principle) before Match 1. Keep Wayne’s empty mug.

## Local cut

CH1-S2 · ch1-s2-personal-expression · 20 seconds. The first Campaign visit plays the opening and this scene in order. Each has its own skip. The existing opening flag covers both. Cinematics offers the scene on older saves. The scene never starts a match or changes the save.

Run `node scripts/expression.mjs 6 4.9` for a single frame. Omit the time for a pass. Pass 08 uses the same Three.js view, paused GSAP timeline and voice files as Campaign. Run `node scripts/check-opening-continuity.mjs --expression` for the live Campaign checks.

### Revision 3 · Glasses and mug

The glasses retain their fitted angle. Kevin and Wayne glance with a small sideways shift. The player turns with the basket. Wayne’s mug has a hollow ceramic body, handle, double stripe, curved retirement sticker and flexible straw. The bracket keeps the rim clear of his frames.

Codex self-review covered six times across five paint and imitation variants, 601 camera samples and selected frames from the full mix. See `.diag-captures/cine-ch1-s2-personal-expression/revision-3/` for pass-04 variants, pass-06 clearance and pass-08 exports. Independent review remains open.

### Revision 2 · Five passes

The review files are under `.diag-captures/cine-ch1-s2-personal-expression/revision-2/`. Pass 01 shows the blockout. Pass 02 shows forms in clay. Pass 03 adds detail and lighting. Pass 04 checks paint at 0, 6.5 and 13.5 seconds across five outfits. Pass 06 checks framing at 601 times. Pass 07 contains the Campaign checks. Pass 08 contains the final videos.

The opening and first cut both used 24 fps. The original 0.06-second glance and 0.14-second steering change took about one and three frames. The revision allows 0.22 and 0.42 seconds. Speech drives a weighted mouth blend. The pair stays in one shot from 10 to 14 seconds. The three exports use 30 fps and 600 frames each. The live renderer still uses the scene clock.

### First cut · Codex self-review

Evidence lives in `.diag-captures/cine-ch1-s2-personal-expression/pass-0N/`. The script saves the settings and six proof frames. The three review videos are in pass-08.

| Pass | Check |
|---|---|
| 01 | The opening rig measures 1.722 wide and 2.073 long. The door is at z −4.78. The rack pivots at x 0.47 and z −1.75. All six reverse seeks matched the forward PNGs. |
| 02 | Neutral clay and an 8 fps silent cut. The visor leads the steering and turn. Hold the wide shot from 5.52 to 7.53 seconds. The straw moves during the hold. |
| 03 | Directional key at (−4, 6, 5) with intensity 1.45. Hemisphere fill 1.23. Pink and amber point lights at (−3, 3.3, 1.45) and (3, 4, −3). Door light rises to 10. Shadow map 2048 square. |
| 04 | Default 720p and five 1080p color variants with short and long names. Imitation 0–4. Matching paint passes one extra sample and reverses. |
| 05 | Room reflections at 0.18. Fog from 10 to 34. Reduced motion holds the camera and cuts to the match. No flashes. |
| 06 | Camera clearance exceeded the 0.05 near plane at all 481 sample times. Minimum distance to mesh bounds was 0.126. All five subtitle boxes fit 1280×720, 1024×768 and 390×844. |
| 07 | Full watch, three skips, synthetic visibility change and context loss each returned once to the clock. Six existing profiles kept their saves. Full replay and replay skip restored selection. |
| 08 | Five temporary takes. Three 480-frame 720p exports at 24 fps. The silent export omits captions. The game captions the straw when muted or when effects volume is zero. |

The contact sheets and sampled video frames cover the sequence. Audio review covered the full mix. Independent review, real tab switching, final voice performances and Wyatt’s creative review remain open.
