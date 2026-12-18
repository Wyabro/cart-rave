# STEAM-STORE gameplay screenshots

[Open the gallery](index.html) or see [frame sources and SHA-256 hashes](frames.json).
These are private review candidates. Wyatt approves store use. Keep the [media evidence](../../../docs/planning/store-media.md) open.

## Codex self-review

Captured from Cart Clash on 90462b2c, bundle index-CrUNonfF.js. Local Chrome, Solo, Hard bots, High, 1920 × 1080. The capture used normal keyboard input, the follow camera and the game HUD. The preview skipped the localhost Eruda console. The test profile unlocked the basket choices. No retouching, overlays, staged poses or game edits. The basket ID records the requested loadout. Cargo can spill during play.

| Order | View | Reason |
|---|---|---|
| 1 | Sundial Station | The tilted cart and the sun frame the center obstacle. |
| 2 | Night Shift | Two carts and airborne cargo show the action on the rooftop. |
| 3 | Cart Rave | Rivals meet at the edge of the illuminated record. |
| 4 | The Storerooms | Three carts converge between the floor gaps. |
| 5 | Red Rock Rim | The cart goes over the edge of the canyon. |

Run `npm run build`, then `node scripts/store-screenshots.mjs`. Pass one arena ID to repeat a route. Each run writes 16 PNGs per arena under a new .diag-captures/store-* folder. The contact sheets run left to right from 0 to 15. The JSON records the state immediately before each screenshot. Times are approximate. Bot movement and capture timing vary.

The selected run was store-VEGWvy. All 80 images passed the size, arena, tier and running Solo checks. Zero reported browser errors. The five selected files match their source hashes. Earlier runs had a local developer console or failed requests for that console. No frame from either run is included. These captures do not establish multiplayer behavior or performance.
