# Chapter 1 · Cold Chain direction review

The [unified workflow](../guides/cinematic-workflow.md) applies. This log covers the direction changes and local visual samples against `1a9781e8`. Shared playback, campaign continuity and sound exports are separate integration checks.

| Scene | Direction | Sample times in seconds |
|---|---|---|
| Another Day at Work | Settle before the paper reaches the caster. Let the choice register in silence. Keep the receipt and tape cuts intact. | 2.9, 4.3, 66.6 |
| Personal Expression | Karen’s paint file opens the scene. Hold the doorway and copied tilt in one shot, then cut directly to Wayne’s empty cup. | 4.56, 13.32, 17.2 |
| The Third Principle | Gary’s eyes interrupt a locked portrait. Pause after the apology without changing the sticker angle. | 12.6, 14.4, 19.66 |
| Employee of the Month | Clear the reflection and stop the camera in time to read the award. | 10, 10.45, 11.42 |
| On the Road | Wayne follows the can to his tire and looks up to verify the tally. | 8.3, 8.85, 10.56 |
| Freight Elevator | Let the restricted floor cast warm light through the moving doors. Stop before Wayne looks away. | 19.6, 21.8, 24.3 |
| Staff Refreshments | Hold Gary’s line and Wayne’s tray crossing. After Kevin reacts to the empty cup, follow his gaze to Dennis in one move. | 7.45, 9.48, 9.95 |
| Where’s Dennis? | Gary loads the suspension instead of squeezing his steel frame. Stop on his search before the accusation. | 11.45, 16.59, 20.36 |
| Refrigeration | Bring up the practical with the compressor. Return from the beacon insert to a locked low angle. | 2.32, 3.25, 4.45 |
| Dismissal | On first defeat, let Gary finish inspecting the fruit before a small nod. Keep later loss variants. | 2.62, 3.08, 3.7 |
| That Was Organic | Hold the sticker and let Gary meet the player’s gaze before the cut to paperwork. | 1.74, 3.47, 4.5 |
| One Minute Late | Let the poster read. Stop the clock push before Kevin’s close-up and let the practical dim in two stages. | 3.62, 6.5, 7.85 |

Reviewed 36 unvoiced 640-pixel-wide samples in the isolated day worktree at `.diag-captures/sheet.jpg`. Eleven cuts matched encoded JPEGs on returning to their middle sample. One Minute Late differed at 6.5 seconds. A repeat probe showed a small patch around x=135, y=164 on the first visit. Three later samples matched each other. The cause is open. All 12 hold tests and 108 existing focused tests passed, including timeline seek and reduced-motion coverage. TypeScript passed. These checks do not establish full-frame clearance or certify sound, captions or live campaign handoffs.
