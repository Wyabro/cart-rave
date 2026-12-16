# Cart Rave crowd performance · RAVE-PERF-02

December 16, 2026 · [Roadmap](../../ROADMAP.md#three-modes-and-shift-cups) · [Task board](../../TASKS.md)

## Result

The crowd uses fewer vertices and less CPU time. Full-game results vary. Keep startup and hitch investigation open. The sample is too small for a release performance claim.

- The [crowd renderer](../../src/effects/crowd.js) used to combine indexed boxes and unindexed heads. Both merges failed, so players saw two box silhouettes. Construct those exact shapes directly. This removed two console errors per load without introducing different spectator models.
- The four unlit layers now share eight corners per box. Their base geometries use 160 distinct vertex entries in total, down from 480. Faces, triangle order, colors, glowstick pairing and crowd budgets stay the same. This does not reduce the whole scene's vertex count by two thirds.
- The animation reads position and positive scale directly and uses the saved rotation. It skips rotation extraction and Euler updates. An isolated local test measured 27.3 to 9.8 microseconds per crowd update, using the median of 11 batches of 1,000 updates.
- Before and after hashes matched for the expanded triangle positions, instance transforms, colors and beat attributes. All layer transforms also matched across 240 updates at 16 ms intervals. [Bowl tests](../../tests/levels/classicBowl.test.js) check vertex counts and the exact triangle positions of both spectator boxes.
- No physics, controls, camera, materials, lighting, network, preset or resolution changes.

## Matched browser samples

Frozen builds `index-BnRFiw6r` and `index-mOxJUGYz` included the same local work before the later MODE-01 checkpoint. Chrome used an RTX 4090 at a 1920 × 1080 viewport. Low rendered at 1440 × 810. Other presets rendered at 1920 × 1080. Ultra used WebGPU and all other tiers used WebGL 2. Each sample requested three hard bots and used the same steering and boost sequence. Bot paths, collisions and camera positions vary.

Two runs per build and tier. Order was original, optimized, optimized, original. The second pair ran presets in reverse. Each timed window lasted 8.5 seconds after settling. Numbers are the arithmetic means of the two runs. Lower is better. The 99th percentile is the frame time that 99% of sampled frames met or beat.

| Preset | Play entry to running, seconds | Average frame, ms | 99th percentile, ms |
|---|---:|---:|---:|
| Low | 11.80 → 11.70 | 3.67 → 3.71 | 5.45 → 7.15 |
| Medium | 11.86 → 11.14 | 3.87 → 3.70 | 5.50 → 7.15 |
| High-Lite | 15.09 → 10.89 | 4.28 → 4.00 | 8.95 → 7.25 |
| High | 21.33 → 19.46 | 5.03 → 4.98 | 12.50 → 12.55 |
| Ultra | 17.41 → 19.63 | 6.01 → 5.12 | 19.70 → 14.30 |

Play entry to running includes the countdown and polling delay. It approximates time to control. Ultra reached the carts-ready marker sooner on average (7.84 → 6.68 seconds), but the running phase came later. Its longest optimized frame was 189.3 ms versus 75 ms before. Low and Medium also had slower 99th percentile times. Do not infer a cause from these short samples.

## Verification and follow-up

The full build with MODE-01 at `396a999b` produced `index-DASzc4Y8`. All 3,037 tests passed. All five presets stayed at the selected tier. Ultra ran on WebGPU at 1920 × 1080. The checks recorded no page exceptions, missing game assets, context losses or crowd merge errors. The browser console still reported some analytics and HTTP request errors. Treat these driving checks separately from the matched runs above.

For repeats, use [the arena benchmark](../../scripts/arena-perf-baseline.mjs) with `--arenas classicRecord --presets low,medium,high-lite,high,ultra --duration 8500` and separate frozen build folders. Local copies in `.diag-captures/rave-perf02/` also recorded play-entry timestamps, the canvas backend and screenshots outside the timed window. See `base.json`, `next.json`, `next2.json`, `base2.json` and `current.json`. The capture folder is ignored by Git.

Next, trace the interval between carts ready and player control, and capture long frames during repeated impacts. Compare longer samples on a midrange machine. Keep shader warm-up, quality settings and gameplay intact until that evidence identifies a safe change.
