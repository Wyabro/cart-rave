# ARENA-ART-REVIEW · Five active arenas

**Codex self-review. Keep the current crowd and approved art.** Night Shift needs a collision review. No change to the game, tuning, sound or release state. Independent review and Wyatt's judgement of feel remain open.

## Evidence

- Local browser build 5f03ecf3, bundle B_XCmxsd. Windows, RTX 4090, Chrome, 1280 × 720. Four human slots in Friends on one PC with a loopback Worker. Low and High use the same build. No performance comparison.
- Local files under `.diag-captures/art/` in the review worktree. Open `index.html` for both views. Each `<level>-<tier>/<stage><client>.jpg` has a JSON record with the live round, tier, camera, build, input, slots and cargo. Client 0 is the host. Slot assignments vary. Use the client number for color and basket. Use slot 1 for the two forced falls.
- The first trial opened Sundial instead of The Storerooms. Excluded it. Selected the menu button and verified the live level for the recorded runs. Used simulated gamepads for driving. Menu automation and host controls set up the room, positions, cargo, spills, falls and early results. These runs cannot establish physical input feel, audio, real hit timing or two-PC behavior.
- Compare approach, boost and spill by event. A frame can differ by several physics steps. Spawn slots and opponents can change between runs. The pink driver's staged approach fixes position and heading. Use the extra Low pass for The Storerooms. Rematches rotate arenas.

## Checks

- Ten runs. All four clients reported the requested arena, tier and build in each drive. All ten rematches retained the selected basket IDs. The next arenas were Sundial after Storerooms, Red Rock after Night Shift, Night Shift after Sundial, Storerooms after Cart Rave and Cart Rave after Red Rock. Slot 1 returned after both forced falls in every run. The second fall used a refill except in The Storerooms.
- No uncaught page errors. The host logged a 404 at the High Red Rock to Cart Rave rematch. The initial console record omitted the URL. A second High run with HTTP response logging reached Cart Rave on all four clients without a failed response or console error. The first 404 remains unexplained. See recheck.log and slickrockDivide-recheck/ready0–3.json. The local Worker also reported missing Cloudflare credentials. The local connections worked. No live service was tested.
- Production build passed. Vitest passed 357 tests across 47 files in tests/levels, tests/baskets and tests/basketIntegration.test.js. Replay regression passed Cart Rave Classic from dd7db136 (200 steps), multiplayer Classic from 78c5ca1e (600 steps) and the 9,000-step Blue Light match. No first difference. These fixtures do not test the Night Shift paths.

## Driving verdicts

| Route and frames | Result on Low and High | First limit or remaining check |
|---|---|---|
| The Storerooms · backrooms · (20, 4) toward +Z | The black opening contrasts with the floor on both sides of the rival. The 01 sign is visible high on the back wall. White flecks mark the opening. | The rival covers the middle of the near lip. The spill message overlaps the rival. Check sign reading distance, inward dust motion, wet floor reflections and an unaided push with a new driver. |
| Night Shift · rooftop · (−23, 31) toward −Z | The cyan lines separate the entrance from the dark roof through boost. The ramp hides the landing before the crest. The wrench separates from the other debris in the spill. | Diagonal crossing fails below. Repeat both approaches with a physical controller for launch feel and landing prediction. |
| Sundial Station · zanzibar · approach0–3 toward the sun | All four headings show the sunset. Low retains more rail detail. High glare merges with the thin rail near the reflected sun. Cart bodies remain distinct. | The yellow cart is visible from its own camera. These frames do not prove that a chasing driver can track it along the rim during a spill. Repeat that chase before changing glare. |
| Cart Rave · classicRecord · (10, 16) toward −Z | The cyan rival stays distinct across the groove during boost. The outer stripe separates the stands from the floor. High has brighter stands and weaker wheel contrast. | In the High spill frame debris covers the rival. The next view shows the rival again. Keep the crowd. Check impact timing separately. |
| Red Rock Rim · slickrockDivide · (8, −7) toward the arch | The arch frames the rival. Layers and gaps separate the canyon walls. The rim and the distant rock have similar colors at the crest. The blue river shows the drop in the cyan driver's fall view. | Dust and the exact tire departure need motion review. The southeast Castleton spire is scenery at (176, 68), outside the 33 × 29 m cap radii. Do not score a bounce there. Identify an on-track target before repeating that step. |

## Night Shift failure

Separate High test with two browser clients and two bots. Used the local copy of the forward-input ramp test with the bundle and port set for this run. See `ramp/routes.json`. The driver holds W after the test sets the starting velocity. These results do not measure controller feel.

- **72/80 routes passed.** Straight, diagonal, wall-lateral, diag-wall, grazing-seam, join-cross-out, backwards-descent, backwards-wall and wall-grazing each passed 8/8. Side by side passed 4/4.
- **join-cross-diagonal failed 8/8.** Both sides, host and guest, 18 and 27 m/s. West starts at x −30.5, z 21.5 toward the center. The first cart stops near x −27.93, z 18.86, y 0.38. Inward travel is 2.54–2.58 m in 700 ms. The test requires 5 m. Mirror x and z for east. The focused repeat failed all eight again. See ramp/routes-join-cross-diagonal.json and ramp/stall.mp4. The clip shows west host at 18 m/s played back at 24 frames per second for inspection. Use the JSON for timing.
- **Under-deck checks passed 4/12.** Center passed 4/4. Midfield and wall each crossed below the reference height 4/4. Crossing a test plane alone does not prove entrapment. The current guard spans the central 8 m. The older 4cb4e31e geometry also had side closures. Do not transfer the older pass to this build.
- Codex should inspect contact points along the outside ramp edge at the join. Check whether each bank can exit under steering. Repeat these cases before changing or accepting the collision geometry. Keep the current layout and launch tuning.

## Basket checks

Each row covers the starting load, eight-point load, forward boost, forced spill and selection after rematch on both tiers. Compare the same client across tiers. The spill test sets the event directly.

| Basket | Folder and client | Result |
|---|---|---|
| Groceries | backrooms 0 | Cargo and selection pass. The spill can cover the rival. |
| Breakfast of Champions | backrooms 1 | Cargo and selection pass. |
| Rave Crew | backrooms 2 | Cargo and selection pass. |
| Desert Loot | backrooms 3 | Cargo and selection pass. |
| Night Shift | rooftop 0 | Cargo and selection pass. The wrench appears nearly edge-on beside the helmet. See previews/night-shift-preview.png. |
| Clean Up | rooftop 1 | Cargo and selection pass. |
| Claw Machine | rooftop 2 | Cargo and selection pass. |
| Jackpot | rooftop 3 | Cargo and selection pass. |

All eight preview layouts matched the approved item data. Pointer selection, reload, keyboard and virtual D-pad with A passed. The two Solo runs used Rave Crew and Groceries. Each had three distinct opponent collections. Each opponent retained its own ID and set the spill flag when triggered. This does not establish the shape or motion of each item after a natural collision. See selection.log and previews.log.

Phone emulation passed 53 checks at 320 × 568, 360 × 640, 375 × 667, 360 × 600, 390 × 844 and 844 × 390. The controls included Back, Done and gamepad navigation. See phone.log.

Keep [sessions B, D and E](../../PLAYTEST.md) open for the remaining human checks. Include desktop hit clarity, launcher feel, phone HUD and controls, a guest tip and second hard hit after earning cargo, and two-PC checks. The Last Checkout remains on hold.
