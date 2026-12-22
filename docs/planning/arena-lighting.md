# GFX-LIGHT · Arena lighting previews

Light probes, reflections and volumetric light for High and Ultra. All three are off by default. Low and Medium never load them.

| Flag | Adds |
|------|------|
| `?volumetrics=1` | Haze, shadowed sunlight and lamp beams. Replaces the painted cones on Cart Rave. |
| `?reflections=1` | Captures on The Storerooms (aligned to the room) and The Last Checkout. Screen-space floor reflections on The Storerooms and Sundial Station. |
| `?probes=1` | Carts, groceries and debris pick up local bounced light, cart neon, lamp pools and knockout flashes. |
| `?lighting=1` | All three. Add `&probes=0` to leave one out. |

Use `?ablate=volumetrics` or `?ablate=reflections` to stop a draw without unloading it.

## Files

- [`arenaLighting.js`](../../src/graphics/arenaLighting.js) holds the per-arena values. Tune there.
- [`lightingPass.js`](../../src/graphics/lightingPass.js) and [`lightingShaders.js`](../../src/graphics/lightingShaders.js) draw WebGL High. [`lightingTsl.js`](../../src/webgpu/lightingTsl.js) draws Ultra. Change them together.
- [`probeField.js`](../../src/graphics/probeField.js) holds the probe grids. Rebake after moving arena geometry or lights: `node scripts/bake-light-probes.mjs --arena=rooftop` with the dev server running.

## Limits

- Night Shift, Cart Rave and The Last Checkout keep their existing mirrors. Red Rock Rim gets no floor reflections. A capture on Night Shift removed the approved white glints on the wet roof, so `reflections=1` changes nothing there.
- Haze thins in front of the floor openings in The Storerooms so that they stay black.
- On Ultra, haze and reflections go in before temporal anti-aliasing. Drawn after it, haze edges and reflections flickered on a still camera.
- Captures change highlights only. Diffuse light stays as approved.
- Probes skip lightmapped decks, which already hold the bounce.
- Screen-space reflections fade near the screen edge. Objects outside the view cannot appear in them.
- The lighting shaders patch Three.js 0.187 source. A Three.js upgrade that moves those lines fails a test in `tests/misc/arenaLighting.test.js`.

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

The budget is 2 ms on High and 3 ms on Ultra on a midrange card. That card has not been tested.
