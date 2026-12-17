# Graphics checkpoint 1A · December 17

Keep ACES as the default. AgX is available with `?tonemap=agx`. It reveals more roof detail and lifts the deck shadows on Sundial, but noticeably desaturates the pink cart and Cart Rave rails. Do not promote it without visual approval.

## Scope

The shared resolver applies the existing 1.06 AgX factor once, including on arena changes and preview overrides. WebGL and WebGPU smooth edges before Arcade. The WebGPU pipeline selects the filtered output only when required. Display bloom remains the default. No changes to art assets, game rules, multiplayer or quality thresholds.

## Local checks

The baseline at 55d338f8 was index-C0ZCZNMk. The candidate was index-DmznNlBg. Existing planning, agent memory and Night Shift test edits were present before this work. The build and 3,056 tests passed. Inspect `.diag-captures/gfx1a/review.html` for the paired views. The local logs and JSON data are in that same directory.

Chrome 159 on Windows, RTX 4090, DPR 1, 1920 × 1080 viewport. Low used a 1440 × 810 drawing buffer. All other drawing buffers were 1920 × 1080. The three sets each include five WebGL High views, Medium Storerooms, Low Red Rock and Ultra Cart Rave. The viewer uses a repeat ACES Low capture because a collision blocked the original camera. One additional WebGPU Ultra Storerooms run disabled MSAA to exercise FXAA. All used the requested tier with no page exceptions, missing game assets, shader warnings or fallbacks. External resource and non-asset HTTP errors remained. The camera starts at the same spawn. Cart motion and timing vary. These are visual samples, not frame-time measurements.

| Arena | ACES | AgX | Display bloom strength / radius / threshold |
|---|---:|---:|---|
| Cart Rave | 0.42 | 0.445 | 0.25 / 0.67 / 0.5 |
| The Storerooms | 0.47 | 0.498 | 0.62 / 0.4 / 0.62 |
| Night Shift | 0.4 | 0.424 | 0.25 / 0.67 / 0.5 |
| Red Rock Rim | 0.65 | 0.689 | 0.12 / 0.35 / 0.89 |
| Sundial Station | 0.528 | 0.56 | 0.215 / 0.54 / 0.68 |

Values are configured exposure and bloom settings. Half-resolution bloom uses a 1.2 strength multiplier where active. Low bypasses the composer. Preview exposure and repeated application were unit tested. No full preview playthrough or continuous flicker check. The next comparison is HDR bloom on Cart Rave with ACES held constant.
