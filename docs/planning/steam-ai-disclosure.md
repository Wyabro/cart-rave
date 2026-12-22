# Cart Clash Steam AI disclosure

Draft for Wyatt’s review. Nothing has been submitted. Source notes are in the [media inventory](store-media.md#wyatts-source-confirmations).

## Sample public wording

> We used generative AI during development to create Cart Clash’s artwork, 3D models, and menu and arena music. The developer recorded the English announcer lines. Cart Clash does not use generative AI during gameplay.

## Steamworks Content Survey

Use Valve’s [Content Survey guidance](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) and check the final submission build.

- **Pre-generated content — Yes.** The public wording above covers the player-facing assets. If more detail is requested, the original cart came from Tripo and was rebuilt with Codex. Multiple AI tools contributed to the artwork and other models. Suno generated the menu and arena tracks.
- **Live-generated content — No, assuming the release build retains the current workflow.** No live generative service was identified in the reviewed game code. Bot driving decisions and game rendering do not by themselves indicate live generative AI.

## Before submission

1. Wyatt recalls using Suno for some effects. If those effects ship, add “We also used generative AI for some sound effects.” Check the individual files before submitting.
2. If the submitted build still contains the temporary character audio, add “Some character dialogue and narration use prerecorded synthetic voices.” Check the film audio separately. Keep the human announcer credit specific to those lines.
3. Check the final game and store materials for any other AI-generated content. Revisit the live-generation answer if the runtime changes. Keep private billing and licensing evidence out of public copy.
