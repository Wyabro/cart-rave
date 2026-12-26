# Shift Cups scene instructions

For all eight passes with one final review, use the [cinematic workflow](cinematic-workflow.md). When Wyatt requests that workflow, follow its review schedule and GSAP instructions. The per-pass approval stops below apply to guided reviews only.

For new and existing scenes, follow the [prop sourcing steps](cinematic-workflow.md#warehouse-equipment-and-stock). Reuse the game library first. Search and download matching NVIDIA SimReady assets for any gaps, then credit each model and its changes per scene.

## Start the next scene

> Build only Pass 01 for `ch1-s2-personal-expression`, Scene 2 · Personal Expression. Read the [20-second script](../planning/produce-problems-break-room.md) and the rules below. Reuse finished game assets. Check signs and close-up props at full size. Confirm the beats and files first. Deliver the beat table, six PNGs, a contact sheet and the command to seek any frame. Stop for Wyatt’s go or fix. Keep Scene 1 intact.
>
> Enter on the far side of the break room door as the cassette ejects. This is the first visit, including after a skipped opening. Skip on subsequent visits. Exit with the doorway clear, Wayne’s mug empty and focus on the punch clock. Do not grant imitation progress, a complaint, a stamp or a match.
>
> The audience must see Kevin abandon Karen the instant the player’s paint appears. Keep the paint reveal and his turn in one shot. Hold the awkward welcome for two full seconds. Keep Wayne and his straw visible. Kevin already has the player’s paint. He copies the player’s tilt after 0.43 seconds. Preserve the five recording IDs.

Suggested proof frames for Scene 2. Use 2.50 s for the argument and mug, 4.90 s for the first glimpse of paint, 6.50 s for the stare, 9.75 s for the blocked doorway, 13.50 s for the match and 19.75 s for the empty mug. Start from those **times**, never from the last state rendered.

## Contract for every scene

Follow [Props and signs](cinematic-workflow.md#props-and-signs) in every scene. Search existing models before creating props. Replace visible blockout shapes and check sharp lettering in the closest and most angled shots.

1. Read [AGENTS.md](../../AGENTS.md), [animation rules](../planning/shift-cups-story.md#cinematics-and-animation), [production rules](../planning/shift-cups-production.md#scene-rules), [art direction](../reference/art-direction.md) and the scene screenplay. Record ID, runtime, first visit, retry, entry and exit states, outcome and any approved timestamps. State the single current pass and the files it owns. A second revision of an existing cut starts at Pass 01 unless Wyatt specifies a different gate.
2. Complete one pass per turn. Save proof in `.diag-captures/cine-<scene-id>/pass-0N/`. Stop for Wyatt’s go or fix after each pass. A fix stays in that pass. Preserve approved PNGs, settings, commit and hashes before a correction. Seek the changed time and the two nearest locked times. Compare the locked PNGs byte for byte in the same browser and size. Report any difference. Never overwrite approved proof with unreviewed results.
3. Use an isolated Three.js stage. Own all cameras, lights, GPU resources and cleanup. Never load the gameplay arena. Keep the working game path during layout. At integration, make the approved timeline the single source for both preview and play. Keep exact beat boundary tests. Never write saves, standings or rewards from the scene.
4. Use pure `sampleState(timeline, t)` and `renderAt(t)`. Record absolute seconds, beat-relative line offsets, prop positions, actor yaw, wheel and pitch angles, camera position, target, vertical FOV, aspect, lights and fog when present. Include the last review frame. Track the separate media clock across any pause. No sleeps, random drift or dependence on the preceding shot. See the [opening timeline](../../src/ui/cupOpeningShots.js), [layout](../../scripts/cine/opening-blockout.js) and [capture script](../../scripts/capture-opening.mjs).
5. Use measured footprints in Pass 01. Use the real silhouette under a neutral override in Pass 02. Restore the live wardrobe in Pass 04. Use `loadPreviewCartGltf`, `preparePreviewCartGltf`, `createCupActor`, `updateCartFace`, `loadPlayerCustomization()`, `cupPlayerName()` and Kevin’s actual imitation state. Keep the frozen material traversal and [palette](../../shared/palette.js). No cart limbs. Use wheel angles, suspension, visor, mouth and mounted props. Keep all people off screen, including hands, silhouettes, crowds and reflections. Imply actions through sound, objects and cart reactions. Keep all player and rival scenes in-engine. Reserve 4:3 video and WebP stills for standalone corporate films.
6. Prove the joke with sound off. Keep review labels and arrows outside the actual shot. In later passes capture a clean frame without guides as well. List only relevant state variants. Explain exclusions. Separate self-review, independent checks and Wyatt’s approval.

## One pass per review

| Pass | Work and proof |
|---|---|
| 01 · Stage and timeline | Supply a pure beat table with id, startSec, duration, lineId and lineAt. Render 4–6 blockout PNGs with footprints and gaze arrows. Supply a contact sheet. Seek in reverse and compare. |
| 02 · Blocking | Use flat #8a8a8a clay, a neutral hemisphere light and no textures. Show stops, wheel turns, reverses, suspension, prop contacts and holds. Submit 4–6 stills and a silent low-frame-rate MP4. |
| 03 · Light | Keep clay. Record key, rim, fill and fixture positions, angles, power, colors and contact pools. Show silhouette separation in 4–6 stills. Check flashes off where applicable. |
| 04 · Materials and cast | Show surface wear and readable props at 720p and 1080p. Compare default and contrasting live outfits, short and long names, and relevant Kevin stages. Check clipping. |
| 05 · Atmosphere | Compare with Pass 04 at identical times. Report fog ranges and colors, reflections, exposure and effects. Keep tape artifacts inside the film. Include reduced-motion and flashes-off pairs. |
| 06 · Camera | Report start and end poses, FOV, easing and per-frame clearance. Preserve the 1.47:1 horizontal composition. Check real subtitle bounds at 1280×720, 1024×768 and a narrow view. Compare locked cuts for steady camera and reduced motion. |
| 07 · State | Cover current retry, rank, losses, phase, imitation and complaint branches. Automate skips at zero, mid-line and the final frame, full watch, hide and resume, and context loss. Hiding pauses. Every exit releases once with identical focus, saves and destination. |
| 08 · Integration and audio | Integrate shots, view, sound and scene gate. Keep line IDs, subtitles and amplitude-driven faces in sync. Extend holds for longer takes. Use original temporary sound. Export full-mix.mp4, muted-gag.mp4 without captions, and reduced-motion.mp4 with steady camera and flashes off at 24 or 30 fps. Run the build, scene tests and new checks. Report build, counts, files and remaining human checks. |
