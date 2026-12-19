# GFX-ROOM • Six-arena HUD verification

Codex self-review on 18 December 2026. Local evidence in .diag-captures/hud6.
Baseline HUD from 178e2e35. Candidate src/ui/styles/hud.css Git blob
640e48a78b736cea97a3f8f934dd77de1e1b0c38 replaces two repeating gradients
with repeated solid shapes. Both builds loaded frozen CSS. No source change to
the HUD, cart materials, gameplay or rotation in this test.

## Results

Largest gap between running frames in the first second, in milliseconds.
Lower is better. The threshold is 100 ms.

| Arena | High WebGL before | After | Ultra WebGPU before | After |
|---|---:|---:|---:|---:|
| Cart Rave | 157.7 | 39.5 | 190.0 | 74.4 |
| Night Shift | 149.7 | 24.8 | 326.0 | **147.7** |
| The Storerooms | 154.5 | 28.6 | 151.8 | **206.0** |
| Red Rock Rim | 153.0 | 30.0 | 201.8 | 78.7 |
| Sundial Station | 197.7 | 20.7 | 298.5 | 63.3 |
| The Last Checkout | 152.3 | 31.7 | 198.2 | 30.6 |

The median of the 12 opening peaks fell from 173.9 to 35.6 ms.
Runs with an opening gap above 100 ms fell from 12 to 2. Across the sampled
windows the count of individual gaps above 100 ms fell from 13 to 4.
The automated threshold check remains red.

## Method

pairs.mjs used the local check-frame-gaps observer. Two instrumented Vite builds,
fresh headless Chrome per run, sequential, alternating which version ran first.
One pair per arena and tier. Same 1920 × 1080 buffer, four carts, Hard bots,
Solo Classic and keyboard cycle. Each sample stopped at the first poll after
12 seconds of play. Actual backend, tier, arena, cart count and dimensions passed
all 24 checks. No monitored renderer errors. Checkout used the Test Arena slot
with the loopback Solo guard and a positive scene marker. No public room.
Bot paths, machine load and driver caches can vary. This is an opening comparison.
Do not extrapolate to full rounds, low-end hardware or independent human play.

## Follow-up traces

- Night Shift Ultra had a 147.7 ms opening gap. A separate trace reproduced
  207 ms with the HUD visible and 142 ms with page overlays hidden. GPU main
  thread WebGPU tasks lasted 127 and 151 ms. A separate 154 ms gap at 2.53 s
  fell outside the detailed trace window.
- The Storerooms Ultra regressed in this pair. Gaps of 206 and 198 ms at
  0.33 and 0.56 s repeated at 209 and 196 ms with overlays hidden.
  WebGPU tasks took 206 and 200 ms in that control.
- Both affected arenas requested pipelines labelled Material_tripo_part_0
  immediately before the stalls. This is the cart frame in cartRaveGltf.js.
  Pipeline request times do not prove compile duration. Compare the cart frame
  pipeline variants in warmup and live play before changing any shaders.
- The Storerooms High gap of 204 ms at 9.79 s overlapped a 206 ms main-thread
  long task. No respawn transition coincided with it. The targeted repeat did
  not reproduce it. Keep CPU sampling separate from the Ultra investigation.
- A full 150 s Cart Rave High run reached the podium. A 127 ms gap at
  145.129 s aligned with a 126.8 ms GPU raster flush beginning at 145.125 s.
  Earlier local full rounds also stalled at 145.13 s. Isolate the overlay
  element painted in the final five seconds. A separate 216 ms gap at 105.97 s
  aligned with a 216 ms main-thread task outside the detailed GPU trace.
  Neither observation identifies an individual CSS rule.
