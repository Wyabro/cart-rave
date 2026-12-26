# GFX-LIGHT · Arena lighting

Light probes, reflections and volumetric light. Wyatt approved the look on 2026-12-22. All three are on by default on High and Ultra. Low, Medium and High-lite load, draw and compile none of it.

| Flag | Removes |
|------|------|
| `?volumetrics=0` | Haze, shadowed sunlight and lamp beams. Replaces the painted cones on Cart Rave. |
| `?reflections=0` | Captures on The Storerooms (aligned to the room) and The Last Checkout. Screen-space floor reflections on The Storerooms and Sundial Station. |
| `?probes=0` | Carts, groceries and debris pick up local bounced light, cart neon, lamp pools and knockout flashes. |
| `?lighting=0` | All three. A feature's own flag wins, so `?lighting=0&probes=1` keeps one. |

Use `?ablate=volumetrics` or `?ablate=reflections` to stop a draw without unloading it. Post-FX off stops haze and reflections and brings back the painted cones.

## Files

- [`arenaLighting.js`](../../src/graphics/arenaLighting.js) holds the per-arena values. Tune there.
- [`lightingPass.js`](../../src/graphics/lightingPass.js) and [`lightingShaders.js`](../../src/graphics/lightingShaders.js) draw WebGL High. [`lightingTsl.js`](../../src/webgpu/lightingTsl.js) draws Ultra. Change them together.
- [`probeField.js`](../../src/graphics/probeField.js) holds the probe grids. Rebake after moving arena geometry or lights: `node scripts/bake-light-probes.mjs --arena=rooftop` with the dev server running.

## Limits

- Night Shift, Cart Rave and The Last Checkout keep their existing mirrors. Red Rock Rim gets no floor reflections. A capture on Night Shift removed the approved white glints on the wet roof, so reflections change nothing there.
- Haze thins in front of the floor openings in The Storerooms so that they stay black.
- On Ultra, haze and reflections go in before temporal anti-aliasing. Drawn after it, haze edges and reflections flickered on a still camera.
- A live switch to High adds the capture, probes and pass. A switch below High removes them. Probe files download when a match first reaches High.
- On Ultra the reflection shader compiles once, with the neutral light. The capture then swaps in as a texture. Installing it after warm-up compiles every material twice.
- The probe bake runs with `lighting=0`, so it never records its own light.
- Captures change highlights only. Diffuse light stays as approved.
- Probes skip lightmapped decks, which already hold the bounce.
- Screen-space reflections fade near the screen edge. Objects outside the view cannot appear in them.
- The lighting shaders patch Three.js 0.188 source. A Three.js upgrade that moves those lines fails a test in `tests/misc/arenaLighting.test.js`.

## Results

Measured on 2026-12-22 at `c5a8386d`, before the Storerooms and Night Shift fixes and without temporal anti-aliasing.

RTX 4090, 1920 x 1080, four-cart Solo. Median of 300 frames per setting, from three matched chase views at the start of a round. Off and on alternated every 50 frames. High uses WebGL timer queries. Ultra adds up WebGPU pass timestamps, so do not compare the tiers with each other. Other programs shared the card.

| Arena | High off / on ms | Added | Ultra off / on ms | Added |
|---|---|---|---|---|
| Cart Rave | 1.81 / 2.09 | 0.27 | 1.18 / 1.31 | 0.13 |
| The Storerooms | 1.52 / 1.85 | 0.33 | 0.68 / 0.89 | 0.21 |
| Sundial Station | 0.92 / 1.12 | 0.20 | 0.42 / 0.54 | 0.12 |
| Night Shift | 0.88 / 1.04 | 0.16 | 0.43 / 0.53 | 0.10 |
| Red Rock Rim | 1.16 / 1.42 | 0.26 | 0.53 / 0.64 | 0.10 |
| The Last Checkout | 3.71 / 4.11 | 0.39 | 0.53 / 0.64 | 0.11 |

Ultra again on 2026-12-22 with both fixes and temporal anti-aliasing on, same method:

| Arena | Ultra off / on ms | Added |
|---|---|---|
| Cart Rave | 1.39 / 1.59 | 0.19 |
| The Storerooms | 0.82 / 1.04 | 0.23 |

A second Cart Rave run added 0.16 ms. In all six arenas, a stepped chase camera showed no trails, visible dither or jittering haze edges with lighting on. One Chrome page crashed during a Cart Rave timing run with lighting off. Two reruns finished.

First visit in a fresh browser on 2026-12-22, production build, same card. Median of four runs per setting. The longest frame covers the first 3 seconds after GO.

| Arena | Tier | Load off / on s | Longest frame off / on ms |
|---|---|---|---|
| The Storerooms | High | 8.1 / 8.1 | 22 / 13 |
| Cart Rave | High | 14.1 / 14.0 | 30 / 35 |
| The Storerooms | Ultra | 13.4 / 14.1 | 24 / 36 |
| Cart Rave | Ultra | 29.1 / 29.5 | 44 / 68 |

No frame reached 100 ms. The slowest was 99 ms, once, on Cart Rave Ultra with lighting on.

### Full matches

`node scripts/check-frame-gaps.mjs --full` with the defaults on 2026-12-22, same card. No page errors.

| Match | Longest frame, round 1 / Play Again |
|---|---|
| Solo, The Storerooms, High | 170 / 20 ms |
| Solo, Cart Rave, Ultra | 92 / 65 ms |
| Friends host, Cart Rave then The Storerooms, High | 57 / 55 ms |
| Friends guest, same match | 78 / 56 ms |

The first Storerooms round had three frames over 100 ms, at 29 and 64 seconds. Script tasks ran at the same moments. They did not return in two profiled rounds. The longest frame was 35 ms with lighting on and 59 ms with `lighting=0`. Reading lights and updating probes took about 0.01 ms of script per frame. The cause of the first three is unknown. Do not build during a Friends check. An earlier rematch stalled when the local server restarted, probably because a build replaced `dist`.

The budget is 2 ms on High and 3 ms on Ultra on a midrange card. That card has not been tested.
