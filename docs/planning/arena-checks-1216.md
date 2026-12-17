# Arena driving checks · December 16

Local Chrome at 1920 × 1080 on an RTX 4090. Build index-AX1n5TbN. Each drive used ten seconds of scripted steering and jumping. The 15 captures used the requested preset. No page exceptions, game asset 404s, shader warnings or WebGPU fallbacks. External service errors were present. Local tests ran concurrently for part of the matrix. Use these samples to identify stalls. Do not use them to certify release performance.

| Arena | Low | High | Ultra |
|---|---:|---:|---:|
| Cart Rave | 3.7 / 67.8 | 7.2 / 53.6 | 10.7 / 53.7 |
| The Storerooms | 3.7 / 25.0 | 3.7 / 7.2 | 7.1 / 25.0 |
| Night Shift | 3.7 / 7.2 | 3.7 / 10.8 | 3.7 / 21.5 |
| Red Rock Rim | 3.7 / 28.6 | 3.7 / 25.0 | 3.7 / 17.9 |
| Sundial Station | 3.7 / 21.3 | 14.2 / 39.2 | 7.2 / 53.7 |

Values are the 99th percentile and longest frame in milliseconds. Cart Rave exceeded 50 ms on all three presets. Sundial exceeded it on Ultra.

## Visual review

The local review at `.diag-captures/take17/review.html` contains the start, action and four later frames per drive. The samples show falls on Red Rock Rim, impacts on Night Shift and a pit fall on Cart Rave. The camera can look through foreground rails on Cart Rave and Sundial near spawn. Short frame sequences cannot exclude intermittent flicker. Continuous label motion, controller feel and a full multiplayer room still need review.

The eight matched High and Ultra checks in `.diag-captures/take17/detail/` covered the record label, a shattering cart, Sundial city lights and a water impact. They reproduced the white pit lip and dim mast light on Ultra.

## Corrections

Build index-CQw80J8A uses the existing magenta rim color on the WebGPU spindle. The WebGPU mast collars use a brighter yellow material. The deck keeps its original material. Four local Ultra checks in `.diag-captures/take17/confirm/` covered both driving views, the label and the city. The ring is pink again. The lamp is brighter. The two renderers still differ in bloom and highlights. There were no page exceptions, missing game assets, shader warnings or fallbacks in the 12 detail and confirmation checks. The full timing matrix predates these two material corrections.
