# GFX-BLUR · Motion blur

The first commits used GFX-38, which the Sundial stripe work already had.

Optional motion blur on Ultra WebGPU. On by default in every arena. Wyatt approved the look at 75 on Night Shift on 2026-12-23, then asked for it on across the whole game. Night Shift is the reference arena. The pass has no arena list, so it runs on every arena. Only Night Shift has been checked.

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
- Exposure is in seconds, so blur length matches at any frame rate. Boost, drift and impacts lengthen it. A limit caps it.
- Each pixel takes 2 to 14 samples by blur length. Pixels moving under 0.75 px stop early. Samples at a different depth are dropped.
- Cuts, stalls, respawns, countdowns, menus and cinematics draw sharp. The blur then eases back in.
- Off removes the pass, its texture and its shader.

Tune the look in [`motionBlur.js`](../../src/graphics/motionBlur.js). The shader is in [`motionBlurTsl.js`](../../src/webgpu/motionBlurTsl.js).

`.sample(at).level(0)` on a Three.js pass texture drops the position. Use `texel()`. A test covers it.

## Results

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

Turning blur on during a round compiles its shader once. The worst frame around that switch was 35 to 43 ms. The worst frame around switching off, which came first in each run, was 56 to 57 ms.

## Checks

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
- Merged with cart-clash 656a6a92, which rebuilds the bloom pass when tone mapping changes. Timing above predates that merge.
- Midrange GPUs, Friends rooms, full matches and the other five arenas are unchecked.
- Independent code review. Claude has reviewed its own work only.
