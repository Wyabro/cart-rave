# GFX-22 The Last Checkout

Local Solo review on 19 December 2026. The baseline was `7cf8b3cc`. Public rotation, campaign scheduling, collision and belt timing did not change.

1. In `96db0a7d`, the music lookup and menu entry select the two full Checkout tracks for the preview. The [music notes](../reference/music.md) describe the files. The playback check sought near the end of track 2 and confirmed track 1 started. Browser output was muted. Wyatt still needs to check the mix.
2. In `500f46c8`, the [arena files](../README.md) and WebGPU backend add the raised price display, drawer, keypad, scanner, shared ceramic finish and a single reflection pass across five surfaces. The belts remain matte. Each tall tree has one crown. The smaller trees now stand across the shop from it. The market has paired signs, street lamps, crossings, bridges, balloons and four fountains.
3. Codex self-review passed the build, full QA with 3,606 tests and both replay fixtures (200 and 600 steps). The Solo driving check ran on Ultra WebGPU, High WebGL and Low WebGL. Reduced motion stopped water scrolling, steam, paper drift and dust on all three. The 13 comparisons in `.diag-captures/checkout22/gallery.html` loaded successfully. See also `after-ultra-canal.jpg` and `after-ultra-canal2.jpg` in that folder.

## Driving sample

Chrome at 1280 × 720 for ten seconds with forward and left input. Times are milliseconds between browser frames. Bots, collisions and background load varied. This sample cannot isolate the cost of reflections. The High run overlapped a commit hook.

| Preset | Median before / after | 95th percentile before / after | Longest after |
| --- | --- | --- | --- |
| Ultra | 3.6 / 7.2 | 7.2 / 14.3 | 67.8 |
| High | 3.6 / 7.2 | 3.8 / 14.3 | 17.9 |
| Low | No baseline / 3.6 | No baseline / 7.2 | 21.4 |

The Ultra arena went from 783 to 877 drawable objects, 209,214 to 214,118 triangles and 53 to 51 textures. One Ultra frame exceeded 50 ms. Codex should profile the reflection pass separately before promotion. Independent visual review, the [listening and driving checks](../../PLAYTEST.md) and second-PC verification remain open.
