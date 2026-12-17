# GFX-1B · HDR bloom review

Wyatt selected ACES and HDR. High and Ultra use HDR on Cart Rave and Sundial Station. Use `?bloompipe=display` to compare the previous effect. Medium and High Lite retain display bloom. Low bypasses the composer. No material, palette or light intensity changes.

| Arena | Threshold | Transition width | Strength before resolution adjustment | Radius |
| --- | ---: | ---: | ---: | ---: |
| Cart Rave | 1.05 | 0.18 | 0.38 | 0.52 |
| Sundial Station | 1.20 | 0.25 | 0.24 | 0.40 |

The wider transition brings bright pixels into bloom gradually. Sundial uses less spread to keep the sunset clear. WebGL changes bloom targets to half float for HDR. WebGPU uses half float in both modes. The HDR graph applies ACES once before edge smoothing.

## Local review

Compare index-DmznNlBg display and index-BAQcjNk0 HDR in `.diag-captures/gfx1b/review.html`. The four Chrome driving comparisons cover WebGL High and WebGPU Ultra. The pink cart and rail edges remain clear. The High sun is softer and closer to Ultra. Moving effects differ between captures. No page errors, shader builder warnings or missing assets were recorded. The local server had external DNS errors.

Build and QA passed with 3,056 tests. Tests cover target replacement, resize, pass order, fallback and graph reuse. Live device recovery remains a separate release check.

## Performance and motion

Local Chrome 159 on an RTX 4090. Frozen build index-BAQcjNk0. The 1920 × 1080 viewport used a pixel ratio of 1.5 and a 2880 × 1620 canvas. High ran WebGL. Ultra ran WebGPU. Each solo run used the same input sequence for ten seconds. The carts followed different paths. Runs A and D used display bloom. B and C used HDR. Timings measure browser frame intervals during play. They exclude loading and screenshot capture.

| Arena | Run | FPS | Median ms | P95 ms | P99 ms | Slowest 1% FPS | Longest ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Cart Rave High | display-a | 99.8 | 9.1 | 16.9 | 20.7 | 33.6 | 65.5 |
| Sundial High | display-a | 259.4 | 3.6 | 7.1 | 7.8 | 97.9 | 25 |
| Cart Rave Ultra | display-a | 101.1 | 8.7 | 15.9 | 30.9 | 23.8 | 57.1 |
| Sundial Ultra | display-a | 129.9 | 7.3 | 10.3 | 17.5 | 38.4 | 74.4 |
| Cart Rave High | hdr-b | 92.4 | 10.3 | 15.9 | 20.8 | 36.3 | 53 |
| Sundial High | hdr-b | 117.4 | 8 | 13.7 | 20.6 | 48.5 | 20.8 |
| Cart Rave Ultra | hdr-b | 95.2 | 9.2 | 20.5 | 25.3 | 19 | 233.4 |
| Sundial Ultra | hdr-b | 120.8 | 7.9 | 11.2 | 17.2 | 42.1 | 41.5 |
| Cart Rave High | hdr-c | 92.6 | 10 | 17.7 | 22.3 | 36.6 | 50.2 |
| Sundial High | hdr-c | 130.9 | 7.7 | 10.1 | 13.1 | 58.1 | 36.7 |
| Cart Rave Ultra | hdr-c | 97.3 | 9.2 | 16.9 | 26.3 | 26.6 | 51.6 |
| Sundial Ultra | hdr-c | 215.9 | 3.6 | 7.2 | 14.2 | 51.3 | 39.3 |
| Cart Rave High | display-d | 88.1 | 10.4 | 19.3 | 22.1 | 35.5 | 55.2 |
| Sundial High | display-d | 114.7 | 8.6 | 10.6 | 14 | 56.4 | 25.8 |
| Cart Rave Ultra | display-d | 94.9 | 9.8 | 16.8 | 24 | 30.1 | 41.9 |
| Sundial Ultra | display-d | 128.4 | 7.3 | 11.5 | 20.6 | 42.5 | 43.2 |

The first Cart Rave Ultra HDR drive had one 233.4 ms stall. The repeat peaked at 51.6 ms. The cause is open. The two Sundial High display runs ranged from 114.7 to 259.4 FPS. These drives include variable collisions and falls. They cannot isolate the cost of bloom.

Six motion samples followed each of the 16 drives. The 48 HDR samples showed no blank frames or visible flicker. The dark Cart Rave frames showed a fall into the pit. Sampling can miss brief faults.

### Fixed camera

A local test server added a switch to the in-memory scene module for this diagnostic only. The switch calls the game's bloom setter. The camera stayed at (38, 8, 0) facing the arena center. After warm-up, each run used eight 3.5 second windows in display, HDR, HDR, display order and then the reverse. The table averages each metric across the four windows per mode and shows the longest single frame. Bots continued to move.

| Arena | Run | FPS | Median ms | P95 ms | P99 ms | Slowest 1% FPS | Longest ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Cart Rave High | display | 142.85 | 6.55 | 11.2 | 12.78 | 53.5 | 108.9 |
| Cart Rave High | hdr | 142.1 | 6.25 | 11.15 | 12.43 | 73.32 | 59.2 |
| Sundial High | display | 204.68 | 5 | 5.17 | 5.45 | 156.15 | 10 |
| Sundial High | hdr | 205.13 | 5 | 5.15 | 5.35 | 171.93 | 10.1 |
| Cart Rave Ultra | display | 141.07 | 5.07 | 10.1 | 12.53 | 77.13 | 15.1 |
| Cart Rave Ultra | hdr | 137.22 | 6.1 | 10.1 | 12.68 | 67.58 | 44.9 |
| Sundial Ultra | display | 202.05 | 5 | 5.13 | 6.58 | 142.17 | 25 |
| Sundial Ultra | hdr | 204.48 | 5 | 5.13 | 5.38 | 173.43 | 10.4 |

All four combinations returned from 1280 × 720 at pixel ratio 1 to 2880 × 1620 at ratio 1.5. Each post-resize image showed the arena. Fixed-camera HDR averages were within 3% of display. No 233 ms stall repeated. This check covers one desktop GPU. It does not establish a minimum hardware specification.

Local evidence lives under `.diag-captures/gfx1b/` in the four drive folders and `hdr-paired/`. The drive data uses `run.mjs`. The fixed camera uses `paired.mjs`.
