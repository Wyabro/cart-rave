# GFX-1C · Night Shift and Red Rock Rim

Wyatt approved both HDR profiles after this review. High and Ultra now select them automatically.

The original review build index-PaJmY-bP keeps ACES. Select `?bloompipe=hdr` to compare the candidate with the default display bloom in these arenas. Storerooms and Test Drive keep display bloom. The Red Rock preview and the playable arena have separate identifiers. Only the playable arena accepts the HDR override.

| Arena | Threshold | Transition width | Strength before resolution adjustment | Radius |
| --- | ---: | ---: | ---: | ---: |
| Night Shift | 1.05 | 0.16 | 0.32 | 0.48 |
| Red Rock Rim | 1.20 | 0.30 | 0.13 | 0.32 |

Night Shift uses a narrow transition for small lights in a dark scene. Red Rock uses lower strength and a higher threshold to retain detail on sunlit stone. No material, light, exposure, cart palette or gameplay values changed.

## Night Shift dark rectangle

Two of six initial WebGL motion samples showed a dark rectangle. A diagnostic render of the same scene with bloom disabled cleared the rectangle. Re-enabling bloom restored it. Reading the half-float bright target found three NaN color components on each of five affected frames. NaN means a value is not a number. Blur spread those values across a large part of the screen.

The WebGL high-pass shader checks the exponent bits of the sampled RGB values before it computes luminance. It discards invalid light contributions. Finite highlights keep their full range. A direct GLSL `isnan` check did not clear the issue in the local ANGLE test. The bit check cleared all five samples. The source of the invalid scene pixel is still unknown.

The final High retest sampled the center of every third frame across 3,839 frames in four scripted drives. No sample triggered the dark-region check. This test can miss short flashes or defects outside the center. The WebGPU renderer has a separate shader and showed no such defect in the sampled views.

## Local evidence

Open `.diag-captures/gfx1c/review.html` for the four driving comparisons and motion samples. The display baseline is index-C2C5QIaF. Captures use the same spawn and camera. Bot positions vary.

The timing table covers one ten-second HDR drive per arena and tier in local Chrome on an RTX 4090 at 2880 × 1620. These measurements do not establish the performance difference between HDR and display bloom.

| Arena | Run | FPS | Median ms | P95 ms | P99 ms | Slowest 1% FPS | Longest ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Night Shift High | hdr-final | 208.2 | 4.9 | 5.1 | 5.5 | 118.2 | 29.5 |
| Red Rock Rim High | hdr-final | 208.2 | 4.9 | 5.2 | 5.5 | 117.4 | 28.5 |
| Night Shift Ultra | hdr-final | 201.9 | 5 | 5.2 | 9.4 | 53.4 | 116.5 |
| Red Rock Rim Ultra | hdr-final | 206.1 | 5 | 5.2 | 5.6 | 116.5 | 18.6 |

The game reported WebGL High and WebGPU Ultra. All 24 motion samples showed the scene without the dark rectangle. Night Shift has less glare around the cart. The Red Rock change is subtle. The final WebGL checks confirmed automatic HDR on Cart Rave and Sundial and display bloom in Storerooms. No page errors, shader builder warnings or asset 404s appeared. Some external DNS and local service requests failed on the static server.

The local evidence folders under `.diag-captures/gfx1b/` are `display-new`, `hdr-final`, `hdr-fixedcatch`, `auto-final` and `hdr-repeat`. Use `hdr-bits` for the five diagnostic comparisons on the earlier candidate.

Night Shift Ultra had one 116.5 ms frame. A repeat averaged 205.3 FPS with a 33.5 ms maximum. The cause remains open. Check repeated runs before selecting this default. Build and QA passed with 3,057 tests.
