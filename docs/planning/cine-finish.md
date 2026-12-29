# Cold Chain Protocol · Campaign screening

Use the [eight passes](../guides/cinematic-workflow.md) with the [Chapter 1 notes](cine-finish-day.md), [Chapter 2 notes](cine-finish-night.md) and [sound cue sheet](cine-finish-sound.md). Open `.diag-captures/Campaign-11.html` for the local pass 11 screening. The first 23 entries cover both chapters. The last four cover retries and transfers. Previous shows pass 10 for Lockdown and Code Brown and pass 08 for the other main cuts.

## Pass 12 faces and paint

Open `.diag-captures/Campaign-12.html` to switch between pass 11 and the revised cuts at the same time. The mouth uses the cart’s original lip positions and color map, with a flatter open jaw for speech and the corrected brow poses. The dark uniforms keep their own edge contrast. Daylight paint uses the game materials. Rooftop crew paint retains its hue and scales its normal glow to 72%. Kevin follows the current imitation step and Gary uses his campaign green.

## Pass 11 direction

Chapter 1 uses warm practical lights and amber midtones. The freezer and the upper end of the freight elevator turn cool. The opening keeps its separate metering and recorded tape. Chapter 2 uses the pass 10 rooftop optics and 0.62 AgX exposure. Greg still wears the fitted vest and loose mustache at the checkpoint. Stakeout changes the disguise before the later scenes. The face finish isolates the brows from the lip profile. No campaign expression uses the zigzag shape.

The live dissolve carries the closing light into the arena for 4.2 seconds. The color follows the room or the alarm. The [mix](cine-finish-sound.md) has a separate sound tail. A replay or a skip cannot request the live transition. The following timing table and camera checks describe the earlier screening.

## Cut list

The durations include voice holds for the selected takes. Match times measure the period from first seeing the final frame copy until its last visible sample, including the dissolve. They exclude the flyover and countdown. The two boss transformations were triggered with the live match flag in disposable test builds.

| Cut | Cue | Seconds | Camera samples | Exit | Repeated frame difference |
|---|---|---:|---:|---|---|
| Another Day at Work | `opening` | 75.00 | 1800 | Personal Expression | Pass 6 |
| Personal Expression | `expression` | 20.00 | 480 | Break room | None sampled |
| The Third Principle | `principle` | 20.00 | 480 | Storerooms · 802 ms | None sampled |
| Employee of the Month | `award` | 12.00 | 289 | Storerooms · 770 ms | None sampled |
| On the Road | `road` | 13.00 | 312 | Cart Rave · 784 ms | Pass 5 |
| Freight Elevator | `travel` | 27.60 | 668 | Night Shift · 795 ms | None sampled |
| Staff Refreshments | `refreshments` | 12.00 | 290 | Storerooms · 1,023 ms | None sampled |
| Where’s Dennis? | `gary` | 24.00 | 578 | Gary introduction | None sampled |
| Refrigeration | `refrigeration` | 5.50 | 132 | Gary resumes | None sampled |
| Dismissal | `loss` | 4.90 | 118 | Standings | None sampled |
| That Was Organic | `victory` | 15.00 | 361 | Standings | None sampled |
| One Minute Late | `late` | 10.00 | 243 | Zero Tolerance | None sampled |
| Zero Tolerance | `zeroTolerance` | 22.50 | 541 | Break room | None sampled |
| Enhance | `enhance` | 15.75 | 381 | Night Shift · 894 ms | None sampled |
| The Binder | `binder` | 17.48 | 423 | Night Shift · 754 ms | None sampled |
| Do Not Move | `motionSensor` | 15.60 | 376 | Sundial Station · 785 ms | Pass 5 |
| Stakeout | `stakeout` | 17.00 | 411 | Cart Rave · 780 ms | None sampled |
| Lockdown | `lockdown` | 16.10 | 389 | Night Shift · 772 ms | None sampled |
| Active Investigation | `arrest` | 14.80 | 358 | Earl introduction | None sampled |
| Code Brown | `codeBrown` | 12.10 | 293 | Earl resumes | None sampled |
| Escorted Out | `earlLoss` | 6.05 | 146 | Standings | None sampled |
| Asked to Leave | `earlVictory` | 15.15 | 367 | Standings | None sampled |
| Exit Footage | `paperTrail` | 17.10 | 412 | Break room | None sampled |

## Evidence and limits

- Captured six diagnostic passes per scene at 640 pixels wide. Rooftop diagnostics use material and light overrides on the production stage. The camera sweep found no nonpositive clearance across 9,848 samples. All 195 caption placements fit at desktop, tablet and narrow widths.
- Byte comparison covers one repeated midpoint per pass. The opening and Do Not Move differed on a second run too. On the Road matched on rerun. The early One Minute Late sample differed in a separate worktree. None of these comparisons establish a cause.
- The player tests cover 23 timelines with mocked sound and rendering. Each checks completion with hide and resume, three skip points and context loss. Natural completion only carries a final frame when the caller requests a playable destination. The break room cannot request one through replay.
- Chrome used disposable profiles. All ten match introductions ran to completion, reached live driving and recorded results after accelerated rounds. Chapter 2 used seeded Chapter 1 completion. Gary and Earl entered live play and resumed after transformation. These runs do not constitute natural boss victories or an exhaustive replay-shelf review.
- Each of 23 cuts has a 720p 24 fps full mix, muted version without subtitles, and steady reduced-motion version without flashes. All 69 files decoded. The 29,439 frame checks found no uniformly dark frames using a 32 × 18 luminance sample and a maximum threshold of 20. Both audio versions use 48 kHz stereo. Decoded sample peaks stayed below full scale. Full listening and real-time viewing of every version remain open.
- The live handoff copies the last rendered frame before disposal. The existing Solo overlay keeps the round from starting during the film. Skips retain the fast exit. The video files end at the cut and contain no simulated gameplay.

## Reproduce the review

1. Run `node scripts/cine/pass-review.mjs --width=640` for the stage sheets and measurements.
2. Run `node scripts/cine/finish-export.mjs all` for the MP4 files, or pass individual cue IDs. Use `node scripts/cine/finish-export.mjs garyAgain arrestAgain dock nightTravel` for the four variants. The captures use Wyatt as the player name and choose a first-loss take.
3. Pass individual cue IDs to check a subset or run `node scripts/cine/finish-verify.mjs` to decode the videos, check stream properties and write the shot samples and `.diag-captures/verified-cuts-12.json`.
