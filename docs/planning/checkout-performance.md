# GFX-23 The Last Checkout frame times

## What changed

Compared with local commit `55902ed9`, the checkout now draws the 64 lane lamps in groups. Each lane draws one group normally and two during its warning. The two bright pairs still advance through the same eight positions. The moving train, keys and roller ribs keep their local transforms. The town shares geometry for clouds, trees, bridges, hills and contact shadows.

The scanner and the ceramic corners still share one reflection at the original resolution every visible frame. The renderer skips pixel rows above the projected deck after adding room for the blur filter. This uses a scissor rectangle, which limits pixel processing without changing camera framing. It does not skip the visible sky or change reflection strength. No changes to gameplay, tier settings, art assets or public rotation.

## Diagnosis

Local evidence lives in `.diag-captures/checkout23/`. The isolated register view in `isolate.log` showed two scene renders with the mirror active and one with it hidden. On High WebGL the view needed 592 draw calls with the mirror and 342 without. The two High runs without the mirror averaged 3.58 and 3.64 ms. Three with it averaged 5.87 to 6.41 ms. Ultra WebGPU ranges were 3.87 to 4.49 ms without and 4.71 to 6.07 ms with the mirror. Hiding objects for diagnosis was temporary.

The display scheduled many samples about 3.6 ms apart. A shift from one refresh interval to two can double the median without doubling average work. Bot movement and impacts also changed the load in the original GFX-22 runs.

## Verification

`proof.mjs` ran local Chrome at 1280 × 720 with four Solo carts. After warmup, the camera followed three identical 420-frame orbits with physics paused. The separate live test held forward and left for ten seconds after 900 ms of forward input. The carts and collisions differed between live runs. Times are browser frame intervals. They include presentation waits and do not measure GPU time directly.

| Run | Mean ms before / after | Median ms before / after | 95th percentile ms before / after | Average draw calls before / after |
| --- | --- | --- | --- | --- |
| Ultra WebGPU orbit | 8.48 / 4.73 | 7.2 / 3.6 | 10.8 / 7.2 | 805 / 604 |
| High WebGL orbit | 7.69 / 5.23 | 7.2 / 3.6 | 10.8 / 7.2 | 803 / 607 |
| Ultra live | 8.19 / 5.29 | 7.2 / 3.6 | 14.3 / 7.3 | 653 / 517 |
| High live | 8.33 / 5.27 | 7.2 / 3.6 | 14.3 / 7.2 | 638 / 515 |

The first Ultra live sample had two frames over 50 ms before and one after (60.7 ms). Neither orbit had a frame over 50 ms. The scene still contains all the models. The number of drawable objects in the level fell from 877 to 546. The Ultra texture count stayed at 51.

## Self-review

Codex compared 15 matched views per renderer including the scanner, warning, Final Sale, overhead view and canal. See `gallery.html` and `pixels.log`. Across all 30 PNG pairs, the largest mean absolute difference was about 0.002 per color channel on a 0–255 scale. Individual edge pixels can vary. Live starts are separate and include carts.

The original diagnostic recording `race.ccr` failed at step 35 on the unchanged build (cart 0, Z velocity). The built-in format omits elapsed belt time and the level checks contacts in the original world. The local `belt.mjs` harness captured elapsed round time per step and used the restored world for the contact query. It retained the pose and state checks. The new `belt.ccr` recording from `55902ed9` passed all 480 Classic Solo steps on both versions. No changes to the shared replay tools or simulation.

## Reversed test order

With the optimized build first and the original second, Ultra averaged 6.05 → 4.83 ms on the orbit (850 → 653 calls) and 7.56 → 5.71 ms live (630 → 561 calls). The 95th percentile stayed at 7.2 ms on the orbit and fell from 14.2 to 10.7 ms live. Both live runs had one interval over 50 ms (85.7 → 57.1). The repeat started the orbit at round entry, without the screenshot session. The reliable result is the direction and range of the improvement. The original baseline varied with system load.

Independent review, second-PC timings and investigation of isolated long frames remain open. This is a local Solo preview.

## Local checkpoint

The GFX-23 code is in `78b833a6` under the parent GFX-22 subject. The client build and full QA passed with 3,607 tests and both shared replay fixtures (200 and 600 steps). The final build repeated the original recorder failure at step 35 and passed all 480 steps with the belt clock and restored contacts. Low WebGL loaded without a mirror. Reduced motion passed on Low, High and Ultra. The gallery check decoded all 32 image pairs including the two live starts.
