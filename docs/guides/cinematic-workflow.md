# Cart Clash · Eight passes with one final review

**Start a new chat with this request.**

> Use `docs/guides/cinematic-workflow.md` for Chapter 1, Scene 2, Personal Expression. Reuse finished game assets. Check every sign and close-up prop at full size. Complete all eight passes and show me the final cut.

Replace the scene in that example with any scene title, ID or screenplay path. If the chat already identifies the scene, say “Use the cinematic workflow for this scene.”

## Assignment

Direct, build, integrate and verify the requested scene in Three.js. Work through all eight passes in order during this assignment. Wyatt reviews the completed cut. When Wyatt selects this workflow, it replaces the one-pass-per-turn and approval stops in [the scene guide](cup-cinematics.md). Keep its technical requirements and evidence for each pass. Its Scene 2 example applies only to Personal Expression.

1. Read [AGENTS.md](../../AGENTS.md), [TASKS.md](../../TASKS.md) and the [file map](../README.md). Find the requested screenplay, recording sheet and adjacent scenes. Use the specific scene brief for approved dialogue, timing and outcomes. For Chapter 1, see the [screenplay](../planning/produce-problems-screenplay.md), [break room script](../planning/produce-problems-break-room.md) and [audio inventory](../planning/produce-problems-audio.md).
2. Check the [story](../planning/shift-cups-story.md), [cast](../planning/shift-cups-cast.md), [production rules](../planning/shift-cups-production.md) and [art direction](../reference/art-direction.md). Use the [completed opening](../planning/produce-problems-opening.md#revision-2--pass-08) and its tools as the quality reference. Preserve approved scenes, including the opening printer revision.
3. State the scene ID, runtime, entry, exit, retry behavior, files and brief plan. Start Pass 01 immediately. Give short progress updates. Do not ask for approval between passes. Resolve routine staging, timing, lighting, camera and sound choices yourself. Ask only if a real blocker or major decision remains.
4. Keep each pass separate. Save its settings, measurements, captures and checks in `.diag-captures/cine-<scene-id>/pass-0N/`. Preserve approved versions. Inspect the results and fix problems before advancing. If a later check exposes an earlier fault, correct it and repeat affected checks. Keep the game buildable. Follow repository checkpoint rules. Do not push or deploy without approval.

## Enhanced rendering is the default

Use [createLens](../../src/levels/cinematicLens.js) for every in-engine cinematic, including travel, replays and exports. Call `lens.draw(world,camera,state)` for the finished picture and `lens.dispose()` on teardown. Use the same scene identifier for the stage and its focus marks. A null focus mark keeps the whole shot sharp and still applies the shared glow, contrast, color and vignette. Preserve the Low and oversized-frame fallbacks.

Use One Minute Late as the reference. Stage reflections with the existing room lighting. Time subtle camera moves and changes in light to story beats. Keep the steady and reduced-motion framing stable. Check wide shots, printed text, faces and reflective props after grading. Keep recorded inserts, captions and UI separate from the lens.

Keep one current cut per scene and retain required story outcomes and accessibility exports. Remove superseded runtime paths and obsolete review renders after checking callers. Do not add a standard variant or comparison unless requested.

## Direction

Play the corporate absurdity straight. Give each character a clear goal and a visible reaction. Let silence, awkward holds and background details carry jokes. Keep adult humor within the established tone. Avoid profanity. Preserve approved dialogue, story and progression. Use the menu name and actual player customization. Keep the player silent.

Keep people off screen in every cinematic and arena. Show no bodies, limbs, silhouettes, portraits or reflections of people. Imply activity with sounds, movement, unattended equipment and other effects. Check the background, crowds, screens and inserts. For example, an unseen shopper pulls the cart back and the lift opens on a cart under a recycling press.

When a scene arrives at a playable arena, use the arena’s scenery builder. Keep the cinematic camera and timing separate from match physics. Check cart paths against the real deck, vents and props. Use materials compatible with the cinematic renderer.

Carts have no limbs. Start with steering, wheels, momentum, suspension, bumpers and mounted props. Add eye, visor and mouth reactions. Show how each action works. A roller moves the entire sheet while new lines emerge at the slot. A bumper must reach a hinged rack before it turns. Check support, wheel contact, gaze, prop clearance and the direction of motion. Watch the gag without sound.

Keep the player and rivals in-engine. Reserve recorded inserts for standalone corporate films. An exported review video never replaces the playable scene.

## Props and signs

Use the Dennis model in [displayBananas.js](../../src/levels/displayBananas.js) for every whole banana, including trophies, cargo and replay props. Use the unlabelled geometry for batched fruit and the regular produce sticker for groceries. Only Dennis gets the name sticker. Preserve the organic sticker in Scene 9.

1. **Find existing assets before building props.** List the props visible in each shot. Check the level, cart and grocery libraries first. Reuse the finished model, materials and textures. For example, use the [Storerooms crates and pine boards](../../src/levels/storeStaging.js) and the [basket soup can](../../public/models/groceries/soup.glb). Share the asset builder when necessary. Keep gameplay scale and collision unchanged.
2. **Judge each prop in its closest shot.** Use simple shapes for blockout. Replace exposed blocks, cylinders and flat placeholder labels before final review. When no suitable asset exists, model the silhouette, edge profile, joints and supports. Give each surface a material that responds to light. For example, Gary’s badge needs a metal rim, inset lettering, fasteners and a visible attachment to the cart.
3. **Keep text crisp.** Check signs, badges, stickers and package labels at delivery resolution. Size the source artwork for the largest view. Use strong contrast, adequate margins and texture filtering for angled views. Check the full camera move for blur, shimmer, clipping and reversed text. Reframe or simplify text that the audience must read.
4. **Save proof.** Capture the closest view and the steepest visible angle with final lighting. Check the exported video with subtitles. Fix visible placeholders and unreadable signs before delivery.

### Warehouse equipment and stock

Search [NVIDIA SimReady](../../.agents/skills/simready-assets/SKILL.md) before modelling a new machine or warehouse prop. Describe the action and the silhouette in the search. Check the preview and moving parts before selection. A walk-behind stacker and a cabbed forklift can both match “forklift”.

- For a live shot, first check [the existing models](../../public/models/simready/). Call `loadStockProp(kind, own, signal)` from [stockProps.js](../../src/levels/stockProps.js) once per kind in the stage’s ready promise. Fit the centred unit model to the old prop envelope. Keep the original animated pivot, labels, contact shadows and gameplay colliders. Instance repeated objects and keep a fallback when loading fails. See [Produce Bay](../../src/levels/produceBay.js).
- For an articulated machine, keep the named parts and pivots. Inspect every tile of the texture atlas and compare the triangle count before simplifying. Check wheel contact, fork travel and load support in forward and reverse seeks. The [opening rig](../../scripts/cine/opening-forklift.js) uses the [offline forklift](../../art/models/simready/forklift.glb). Regenerate the insert with `node scripts/render-orientation.mjs`. Check the normal and no-flashes tapes and the reduced-motion still.
- Enter a line for each model in each scene or distinct cut in the game section of [CREDITS.md](../reference/CREDITS.md#nvidia-simready-assets). Include the asset ID, NVIDIA, revision-pinned source, CC BY 4.0 link and every adaptation. Keep the original license. Run `node scripts/check-credits.mjs --write` then `node scripts/check-credits.mjs` to update and verify the notices in the build. Keep local conversion tests outside the game section.

## Coordinate motion with GSAP

Use [GSAP](https://github.com/greensock/GSAP) for **camera movement, character motion and lighting changes**. Check the package manifest first. If missing, add `gsap` through the repository package manager when implementing the scene. Keep the dependency in the cinematic code. Preserve gameplay physics and the existing game loop.

1. **Use one clock.** Build a paused [GSAP timeline](https://gsap.com/docs/v3/GSAP/Timeline/) per scene instance with `gsap.timeline({ paused: true })`. Derive labels from the beat table in seconds. Position camera, cart and light tracks against those labels. Keep the timeline paused. The scene clock controls playback, pauses, voice holds and exports.
2. **Keep the choreography reproducible.** Keep `sampleState(timeline, t)` pure. Use GSAP to interpolate separate numeric controls from explicit starting values. In `renderAt(t)`, set [`timeline.totalTime(t, true)`](https://gsap.com/docs/v3/GSAP/Timeline/totalTime%28%29/) before applying the controls to the scene. The second argument suppresses callbacks during seeks. Use the same sampling path in the game and exporter. Each property has one owner. Never accumulate a previous frame's movement.
3. **Coordinate the action.** Animate camera position, target and vertical field of view. Animate cart travel, steering, suspension and mounted props. Derive wheel roll from distance. Animate fixture intensity and color when the action calls for a change. Use intentional holds and cuts. For example, hold the camera through a paint reveal, turn the eyes first, steer next and let the basket follow. Do not add a camera move or light cue to every beat.
4. **Protect playback.** Keep audio cues, saves, rewards and exits out of tween callbacks. Use the existing scene controller. Do not start another animation loop or change the global GSAP clock. Keep steady camera, reduced motion and flashes-off alternatives on the same beats. [Kill the timeline](https://gsap.com/docs/v3/GSAP/Timeline/kill%28%29/) and release owned resources on teardown.
5. **Test timing.** Compare fresh, forward, reverse and repeated seeks at the same timestamps. Check beat boundaries, holds and the last frame. Verify that hiding and resuming the tab keeps the actors, camera, lighting and audio together.

## Expressions and weight

Scenes 2–10 share [one acting layer](../../src/ui/cupActing.js).

1. **Set the face per beat.** Add `[second, face, blend]` rows to `moods`. Start a reaction just after its cause. Finish each blend before the next row. Speech opens the mouth from the current face.
2. **Leave the suspension to `bakeWeight`.** It reads the cart path once and adds the braking dip, the lean and the settle. Do not key those by hand. Reduced motion turns it off.
3. **Use `creep` on one reaction per scene.** It moves the camera up to 10% closer. Steady camera holds the first frame.
4. **Keep focus shallow and quiet.** Set the blur radius between 4 and 6 in [`focusMark`](../../src/levels/cinematicLens.js). Faces and signs stay sharp.
5. **Use the shared moves for physical gags.** Chapter 2 lists hops, flinches, glances and bumps per actor in `moves`. They live in [`cartMoves.js`](../../src/ui/cartMoves.js), and reduced motion keeps only the turns.
6. **Write new scenes in beats.** [`layoutBeats`](../../src/ui/sceneBeats.js) takes each beat's line, take length, hold and reactions, all timed from the start of that beat or from the end of its line. A longer take or pause pushes the rest of the scene along. The Chapter 2 binder scene is the first one written this way.

## Eight passes

Use the [full pass specifications](cup-cinematics.md#one-pass-per-review) for measurements, capture counts and tests. Treat each row as a self-review. Continue when the checks pass.

| Pass | Build and verify |
|---|---|
| 01 · Stage and timeline | Block out the isolated stage with measured footprints, sightlines and prop positions. Build the beat table, GSAP labels, direct seeking and capture tool. Compare reverse seeks. Save stills and a contact sheet. |
| 02 · Clay and acting | Use real silhouettes in neutral grey. Animate the complete physical performance. Watch the silent clay video. Fix timing, unclear reactions, sliding, collisions and unsupported props. |
| 03 · Lighting | Keep the clay. Add key, rim, fill, practical fixtures and contact shadows. Check silhouettes and light changes against the action. |
| 04 · Materials and live cast | Restore the actual rigs, materials, wardrobe and readable props. Test contrasting colors, outfits, short and long names and relevant imitation stages at 720p and 1080p. Preserve the clay performance. |
| 05 · Atmosphere | Compare matching frames with Pass 04. Check exposure, reflections, surface detail and motivated effects. Set [focus distances](../../src/levels/cinematicLens.js) per shot. Keep important signs and faces sharp. Check glass and thin edges during focus changes. Check reduced motion and flashes off. Keep VHS effects inside the tape. |
| 06 · Camera and editing | Refine camera tracks, holds and cuts. Check clearance on every frame. Check real subtitle bounds at 16:9, 4:3 and narrow widths. Compare steady and reduced-motion cuts. |
| 07 · Continuity | Verify applicable progression and retry states. Test full playback, early, middle and final skips, hide and resume, and context loss. Confirm one exit, correct focus and identical intended save outcomes. |
| 08 · Integration and sound | Integrate the same timeline into Campaign. Add the scene to [Cinematics](../../src/ui/cupCinematics.js) at its story milestone. Test replay and skip from the break room without changing progress. Check permanent line IDs, dialogue, subtitles, speaking faces, effects, music and longer voice takes. Use original temporary audio where needed. Test the actual game path and export the finished cut. |

## Final review and delivery

1. Run `npm run build`, `npx vitest run tests/ui/cupScene.test.js`, the scene-specific tests and other required repository checks. Inspect the final diff separately. For fixes, recapture the changed beat and compare the nearest locked frames on each side.
2. Export frame by frame at 24 or 30 fps, at least 1280×720, into `pass-08/`. Use [the opening exporter](../../scripts/export-opening.mjs) as a reference. Check duration, frame count, audio and subtitles. Review the complete sequence with sound and again silently. State any review limits.
3. **Show Wyatt `full-mix.mp4` first.** Link the three local videos below. Keep intermediate evidence available without requesting intermediate reviews.

| File | Contents |
|---|---|
| `full-mix.mp4` | Complete cut with dialogue, effects, music where scripted and subtitles. |
| `muted-gag.mp4` | Same cut without audio or subtitles. |
| `reduced-motion.mp4` | Steady camera, reduced motion, flashes off, audio and subtitles. |

Report the in-game trigger, creative decisions, temporary assets, changed files, build, test results and remaining issues. Distinguish self-review from independent checks and Wyatt's approval. Wait for creative feedback only after delivery.
