# GFX-BLUR · Motion blur

The first commits used GFX-38, which the Sundial stripe work already had.

Optional motion blur on Ultra WebGPU. On by default in every arena. Wyatt approved the look at 75 on Night Shift on 2026-12-23, then asked for it on across the whole game. Night Shift is the reference arena. The pass has no arena list, so it runs on every arena.

| Control | Effect |
|------|------|
| Settings, Graphics, MOTION BLUR | Toggle and strength from 0 to 100. Starts at 75. Disabled below Ultra. |
| `?motionBlur=1`, `?motionBlur=30`, `?motionBlur=0` | On, on at 30, or off for one visit. Saves nothing until the player changes the setting. |
| `?ablate=motionblur` | Leaves the pass out. |

Reduced motion always turns it off.

## How it works

- One full-screen pass after temporal anti-aliasing and contact shading, before bloom. Blurred frames never enter the temporal history. The HUD is page markup and is never touched.
- World motion comes from depth and the last camera. Smoke and sparks write their own velocity, so reading the velocity buffer everywhere would smear what is behind them.
- Rival carts add their own motion from the velocity buffer that temporal anti-aliasing uses. The pass reads it only near a rival. They blur at half strength.
- The followed cart stays sharp inside 1.5 m and fades to full blur at 2.7 m.
- Camera turning, tilt and zoom count at a quarter strength.
- Exposure is in seconds, so blur length matches at any frame rate. Higher speed, boost and impacts lengthen it. A limit caps it.
- Each pixel takes 2 to 14 samples by blur length. Pixels moving under 0.75 px stop early. Samples at a different depth are dropped.
- Cuts, stalls, respawns, countdowns, menus and cinematics draw sharp. The blur then eases back in.
- Off removes the pass, its texture and its shader.

Tune the look in [`motionBlur.js`](../../src/graphics/motionBlur.js). The shader is in [`motionBlurTsl.js`](../../src/webgpu/motionBlurTsl.js).

`.sample(at).level(0)` on a Three.js pass texture drops the position. Use `texel()`. A test covers it.

## Results

The tables below use the earlier pass timing method. See [Checks](#checks) for the current r188 measurement.

RTX 4090, headless Chrome, 1080p, Ultra WebGPU on Night Shift, four carts. Off and on alternate every 30 frames in one live round. Only chase-camera driving frames count.

Two runs, first / second.

| | Off | On at 50 |
|------|------|------|
| GPU median | 0.706 / 0.706 ms | 0.758 / 0.727 ms |
| GPU p99 | 0.833 / 0.824 ms | 0.863 / 0.845 ms |
| GPU worst | 0.870 / 0.853 ms | 0.874 / 0.853 ms |
| Frame median | 5.0 / 5.0 ms | 5.0 / 5.0 ms |
| Frame p99 | 10.2 / 10.6 ms | 10.6 / 10.5 ms |
| 1% low | 90.9 / 56.1 fps | 53.9 / 90.6 fps |
| Worst frame | 14.5 / 57.0 ms | 34.6 / 14.5 ms |

Each run had one long pause, once with blur on and once with it off. It sets the 1% low for that side, so these runs show no stall caused by blur. At 75, the starting strength, one run gave a GPU median of 0.703 ms off and 0.752 ms on, and a GPU p99 of 0.779 and 0.869 ms. The frame median was 3.6 ms and the frame p99 10.8 ms on both sides. The worst frame was 57.2 ms off and 17.7 ms on.

With the exposure forced to 20 times normal, the GPU median rose by 0.01 to 0.03 ms.

### Other arenas

First run at strength 75, after the cart-clash merge. Same PC, size and method. Values are off / on.

| Arena | GPU median | GPU p99 | Frame median | Frame p99 | 1% low | Worst frame |
|------|------|------|------|------|------|------|
| Cart Rave | 1.277 / 1.347 ms | 2.114 / 2.167 ms | 7.2 / 7.2 ms | 28.6 / 14.3 ms | 18.1 / 55.9 fps | 157.1 / 28.5 ms |
| Storerooms | 0.935 / 0.975 ms | 1.171 / 1.365 ms | 7.2 / 7.2 ms | 17.8 / 14.3 ms | 38.8 / 61.9 fps | 75.0 / 21.4 ms |
| Sundial Station | 0.662 / 0.695 ms | 0.819 / 0.813 ms | 7.1 / 7.1 ms | 10.8 / 10.8 ms | 75.9 / 53.4 fps | 25.0 / 60.8 ms |
| Red Rock Rim | 0.729 / 0.761 ms | 1.026 / 1.103 ms | 3.6 / 3.6 ms | 10.7 / 14.3 ms | 52.9 / 52.9 fps | 64.3 / 42.9 ms |
| Checkout | 0.728 / 0.783 ms | 0.903 / 0.920 ms | 7.2 / 7.2 ms | 10.8 / 14.3 ms | 76.9 / 36.5 fps | 14.3 / 67.9 ms |

Every arena had a pause over 60 ms, three with blur off and two with it on. A second run on the two with the pause on the blur side reversed it. Checkout's worst frame was 78.6 ms off and 32.1 ms on. Sundial Station's was 32.1 ms off and 14.2 ms on. The GPU medians rose by 0.032 and 0.038 ms. Nothing here ties the pauses to blur.

Matched 20-second Solo drives at 720p had no errors in any of the five. Stills at the strongest moments showed a sharp player cart, sharp HUD and no halos or trails. Distant rivals soften during a boost. The Sundial drive had no drift.

Turning blur on during a round compiles its shader once. The worst frame around that switch was 35 to 43 ms. The worst frame around switching off, which came first in each run, was 56 to 57 ms.

## Checks

- Run `npm run review:gpu` for a 1080p Ultra drive on Night Shift, or append `-- --arena=zanzibar` for Sundial Station. The report is `.diag-captures/gpu-timing/report.json`.
- On r188 the review uses `GPUTimer` around the composer draw. It measures elapsed GPU time from the first pass to the last, including gaps. The older tables used summed pass times. Keep those measurements separate. The review tracks the setting at draw time and reads results asynchronously. Missing timestamp support or unusable samples fail the check.
- `frameMs` measures animation frame intervals during a separate stretch of driving. `gpuMs` measures the ordinary effect and `gpuMsLongest` uses an exaggerated exposure. The off and on groups alternate every 30 frames. A slow frame and a GPU spike in separate samples cannot establish a common cause.
- TOOLS-26 ran twice at 1080p on Night Shift in Chrome on an RTX 4090. Median GPU time with blur off and at 75% was 4.789 and 4.803 ms in the first run, then 4.397 and 4.438 ms in the second. The first run had a 115.548 ms GPU interval with blur off. Both runs had zero browser errors. The cause of intermittent stalls remains open.
- Matched clips redraw each finished frame at every strength, so the drives are identical: `node scripts/motion-blur-review.mjs <folder>`. Add `--taa=0` for no temporal anti-aliasing or `--timing` for cost. The drive steers itself and differs between runs.
- Unit tests cover frame rate, intensity, resets, cart masks, the driving gate and the setting.

## High WebGL

Not built. High can support a camera-only version:

- High already keeps scene depth for ambient occlusion and arena lighting, so reprojection needs no second scene draw. `MotionBlurState` has no WebGPU code and can drive it.
- High has no velocity buffer. Adding one means a second output on every material or a second scene draw. Rival carts can instead use the motion of their centers, which the state already tracks.
- It would be a `ShaderPass` after arena lighting and before bloom, using the composer's existing buffers. The cost is one full-screen pass.
- High uses multisampling, not temporal anti-aliasing. Resolved depth at cart edges is less exact, so check edges for halos.

Measure on midrange hardware before building it. High is the tier for slower GPUs.

## Open

- High and lower tiers have no motion blur.
- Merged with cart-clash 656a6a92, which rebuilds the bloom pass when tone mapping changes. The Night Shift timing predates that merge. The other arenas were measured after it.
- Midrange GPUs, Friends rooms and full matches are unchecked.
- Independent code review. Claude has reviewed its own work only.
