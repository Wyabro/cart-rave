# Six-arena polish review

13 Dec 2026 · Codex · Visual review of saved frames. This is the original visual baseline. See [current reviews](../../TASKS.md#arena-graphics-queue) and [candidate evidence](../../TASKS.md#branch-evidence). Four local clients covered five arenas and eight baskets at 5f03ecf3. The later Night Shift candidate 153046de passed 80 routes and 12 guards. Test physical controls separately.

**Check The Storerooms and Night Shift first.** Both need a decision before the cart reaches a hazard. Test with a new driver before changing the art. Keep Cart Rave first for the separate renderer comparison.

**Coverage gap.** [The catalog](../../src/levels/arenaCatalog.js) lists five named arenas and Test Arena. The PORT-03B Chrome frame for `testArena` shows a gray grid. [The loader](../../src/levels/index.js) selects The Last Checkout only in the [local development preview](../../src/levels/slickrockPreview.js) with `?room=soloCheckout`. Use that for Solo visuals. Wyatt decides when to add Checkout to the shared rotation. Codex owns integration after approval. An independent reviewer must confirm the register and belts on both clients before counting a multiplayer result.

## Wyatt's direction · 14 Dec 2026

Work one arena at a time. Compare matched views and frame times before accepting changes. Wyatt reviews each pass. Codex owns fixes and self-review. Independent checks remain separate. These directions take priority over the earlier suggestions below.

1. **The Storerooms** — Keep the playful horror and overall brightness. Push the center lighting and the uneasy repetition of the Backrooms. Rework the fin-like perimeter props. Texture the drop and lose the bottom in darkness. The openings already stand out enough. Skip the proposed lip trim.
2. **Night Shift** — Keep stylized midnight. Build a richer skyline and star field. Show colored light falling on the roof. Make the launchers look like directional air vents. Review the prototype for a roughly 240° approach around the wall and test for snags.
3. **Sundial Station** — Preserve the sunset and sundial. Prioritize realistic wave contact, foam and reflections. Investigate the planet artifact. Match the crane and city to the best scenery. Mix wet highlights with worn paint and rust.
4. **Cart Rave** — Protect Wyatt's favorite arena. Prioritize crowd detail, density and the void within the existing frame budget. Investigate vinyl flicker near the label at grazing angles. Compare any finish changes side by side. Keep lighting and stage changes subtle.
5. **Red Rock Rim** — Keep the sunshine, falls and river. Aim for a hot Utah summer day. Improve mountain detail and distant transitions. Reduce rock gloss and strengthen cart dust. Keep other activity sparse.
   Use the [Arches and La Sal panorama](https://lirp.cdn-website.com/8237dfbc/dms3rep/multi/opt/moab-arches-national-park-windows-m-lasals-52-1920w.jpg) as Wyatt's primary reference for the whole arena. Match the sunlit ochre faces, cool recesses, sparse shrubs, overlapping blue foothills and broad snowfields. Preserve the original peak shapes.
6. **The Last Checkout** — [Reopened for local Solo tests](gfx19-integration.md). Check belt warnings, stationary tiles and receipt motion. Keep multiplayer validation open.

## Night Shift ramp prototype · Original scope

1. Compare the current approach with an approximately 240° driveable approach around the wall side of each deck. Keep the current deck height, launcher destinations, rooftop boundary and round rules. Keep this local until Wyatt checks the feel.
2. Start with `stageRamps` and `sideEntry` in `src/levels/rooftop.js`. Use the same profile for the visible surface and collision shape. Check the AI route and match the existing roof texture scale. Coordinate with Codex before editing the visual modules.
3. Test straight, diagonal and grazing approaches at normal speed and boost speed. Drive across both joins, descend backwards and collide side by side. Check for wheel catches, abrupt launches, invisible ledges and traps under the deck. Record the first failed approach on each side.
4. An independent reviewer repeats the routes after the basket checks. Compare host and guest motion and capture Low and High driving views. Keep the lighting comparison separate from the ramp verdict.

## Driving-camera checks

| Arena | What the saved frames show | Test before changing art | If it fails |
|---|---|---|---|
| The Storerooms | The black opening stands out against carpet. The cyan cart covers the near corner. The sign sits behind the action text. | Ask a new driver to point out the opening and line up a push from the shelf end. Repeat during suction. | Give the lip a short strip of worn carpet trim. Keep the dust thin at wheel height. |
| Night Shift | The two booths frame the center. The roof and the ramp approaches share a blue-gray value. The large exterior sign faces away from the driver. | Approach both side decks from each direction at boost speed. Call out the entry and landing before takeoff. Check underneath for traps. | Catch moonlight on the entry corners. Keep the center dark. Send collision traps to Codex. |
| Sundial Station | The gold center ring reads clearly against the deck. In the coast detail the sun reflection crosses the thin gold rail. | Face the sun from every spawn. Track a yellow rival to the outside edge during a spill. | Reduce glare where the water meets the rim. Retain the bright path across open water. |
| Cart Rave | The pink cart stands out against black vinyl. The crowd repeats the cart colors. The cyan groove is clearer than the dark red floor marks. | Follow a cyan rival across the groove and past the crowd during a boost. Check wheels, outer edge and stand detail with bloom. | Reduce crowd glow behind the racing line first. Keep the grooves and cart colors intact. |
| Red Rock Rim | The arch and spire frame the crest. The track and far rock share warm bands. The blue river gives the fall a clear endpoint. | Crest at speed behind a rival in dust. Bounce off the spire and follow a fall past the arch. Check where the tires leave the rock. | Thin dust at the crest before changing rock color. Ask Codex to profile distant props separately. |
| The Last Checkout | The strawberry tile and striped belts are distinct. The stripes show belt orientation. A still cannot establish travel direction. | From the tile, predict belt travel before crossing. Park, cross each seam both ways and compare drift on host and guest when available. | If direction is unclear, test moving scuffs on the belt only. Send drift or jitter to Codex with both clips. |

## Evidence and limits

- Local PORT-03B archive, bundle `TF3VuAJR`. See `shots/port-03b/chrome-<id>-attempt-1.png` for backrooms, rooftop, zanzibar, classicRecord, slickrockDivide and testArena. The canyon frame shows a fall.
- Supplemental local views in `.diag-captures/` include `detail-view-*.jpg`, `rim-east-after.png`, `checkout-driving.jpg` and `checkout-floor.jpg`. The Checkout countdown is an overview. The floor frame shows the driving view. These files have no verified common build.
- No current-build motion, performance or contrast measurements here. Use [session E](../../PLAYTEST.md#e--arena-polish) for fresh evidence. Apply the [art rules](../reference/art-direction.md) to matching frames. Check silhouettes in black and white and cart color against the busiest background. Record the threshold used. No numeric pass threshold is approved.
