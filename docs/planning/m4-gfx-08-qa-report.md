# GFX-08-QA — Five-arena WebGL High vs. WebGPU Ultra repeat audit

**Date:** 2026-12-15  
**Owner:** Kimi K3.1 (independent reproduction and review)  
**Result:** **Review** — **10 of 11 original findings are closed**. `SZ-02` is partially resolved. The two original pipeline failures and the previous Ultra UV warnings did not recur. One new Ultra color mismatch, one shared Cart Rave crowd-geometry defect, and an Ultra frame-pacing risk remain.

## Evidence index

- Matched side-by-side review: `.diag-captures/gfx08-qa/review.html` — WebGL High left; WebGPU Ultra right.
- Machine-readable captures and diagnostics: `.diag-captures/gfx08-qa/results.json`.
- Integrity checks: `.diag-captures/gfx08-qa/verification.json`.
- Review contact sheets: `.diag-captures/gfx08-qa/*-sheet.jpg`.
- **Coverage:** 27 primary views per backend (**54 captures**) plus five matched-procedure post-input action pairs: **64 full-resolution PNGs** and **32 side-by-side pairs**.
- Every referenced PNG exists and is **1920×1080**. There are no missing images, fatal capture results, page errors, asset 404s, or backend fallbacks. Bundle hashes match the recorded GFX-08 build.

## Method and repro convention

The recorded GFX-08 production build was served read-only over loopback HTTP and captured with hardware-GPU Chrome 159 on an **NVIDIA GeForce RTX 4090**, at **1920×1080**, device scale factor 1. The capture matrix, cameras, localStorage seed, parked-cart procedure, and 10-second driving input sequence repeat `m4-gfx-07-qa-report.md`.

```text
High:  ?room=solo&level=<id>&preset=high&renderer=webgl&diag=1&harness=1&perfPump=1&t=12000
Ultra: ?room=solo&level=<id>&preset=ultra&renderer=webgpu&diag=1&harness=1&perfPump=1&t=12000
```

Static views use identical cameras and parked carts. Driving/action runs use the same seed and input procedure, but NPC physics, particles, and animated shaders can diverge. Those differences are not filed as rendering defects unless the effect itself is broken. Performance measurements are diagnostic single runs, not controlled release sign-off.

## Build identity

| Bundle | File | Bytes | SHA-256 |
|---|---|---:|---|
| Main | `index-B9wwdvas.js` | 109,457 | `9af914e90b19acda57129fc3460c0a90ac5a2b265a852d5e935c50a81f17d555` |
| WebGPU backend | `webgpuBackend-D0_TsqMJ.js` | 69,642 | `c38958366ca379504c34c67d60ca2c8aafa46da6d3d98c17fef9d198efd03ac4` |

This is the requested GFX-08 checkpoint. It does not include the later `RIM-DRY-01` commit.

## Original finding disposition

| Finding | Result | Evidence |
|---|---|---|
| `CR-01` record-label color | **Closed** | Center record label and vinyl treatment match in overview, label, and edge views. A separate center-pit ring mismatch is recorded below as `CR-03`. |
| `CR-02` missing `depthStencil.format` | **Closed** | 0 pipeline errors in all 54 captures. |
| `ST-01` dark haze cones | **Closed** | Center and ceiling views retain subtle fluorescent haze without opaque dark cones. |
| `ST-02` black suction annulus / missing drift | **Closed** | The void retains its clean opening and drifting sparkles on both backends. |
| `ST-03` sampler/texture bind-group mismatch | **Closed** | 0 binding or pipeline errors in all 54 captures. |
| `NS-01` dark updraft cylinder | **Closed** | The vent view retains warm translucent updraft without the dark solid silhouette. |
| `NS-02` lit-window masks | **Closed** | City and sky views retain aligned, comparably distributed lit windows. |
| `RR-01` crimson/purple canyon | **Closed** | Wide, rock, gorge, and river views preserve warm sandstone and readable strata. |
| `RR-02` missing La Sal snow | **Closed** | Broad snowfields and snow-filled gullies are restored in the peaks view. |
| `SZ-01` missing shoreline/piling foam | **Closed** | Sea and water-death views retain foam; both backends report 5 active water FX after the trigger. |
| `SZ-02` hot core / lamp emissive | **Partial** | The sundial core is restored and closely matched. The city lamp is still visibly dimmer and more orange on Ultra; see finding 2 below. |

Both forced shatter captures reach the real shatter camera. Both water-death captures show a splash and report 5 active water FX.

## Ranked remaining issues

### 1. `CR-SHARED-01` — Major — Authored spectators fall back to plain boxes on both backends

- **What is wrong:** Every Cart Rave capture logs two `THREE.BufferGeometryUtils.mergeGeometries()` failures, **20 total across the ten Cart Rave captures**. The fallback replaces the authored spectator silhouettes with box geometry on WebGL High and WebGPU Ultra alike.
- **Independent reproduction:** `buildCrowdPersonGeometry()` and `buildCrowdRaverBodyGeometry()` merge indexed `BoxGeometry` parts with non-indexed `IcosahedronGeometry` heads in `src/effects/crowd.js`. A focused Three.js reproduction confirmed that this indexed/non-indexed mix returns `null` from `mergeGeometries()`.
- **Evidence:** `classicRecord-drive-*.png`, `classicRecord-label-*.png`, and all other Cart Rave pairs; `results.json` console errors; `src/effects/crowd.js` merge fallbacks at the two spectator builders.
- **Next owner:** Gemini Neon. Normalize index compatibility before merging and add a live browser assertion for zero merge errors so the fallback cannot silently replace the authored crowd.

### 2. `CR-03` / residual `SZ-02` — Moderate — Ultra still changes authored emissive color and intensity

- **Cart Rave:** High renders the center-pit ring saturated magenta. Ultra renders the same ring white or very pale lavender in the matched overview, label, and edge views. The record label itself now matches; this is a separate residual bloom/emissive mismatch.
- **Sundial:** The central core is restored, but the matched city lamp remains dimmer and more orange on Ultra than on High.
- **Evidence pairs:**
  - `classicRecord-overview-webgl.png` / `classicRecord-overview-webgpu.png`
  - `classicRecord-label-webgl.png` / `classicRecord-label-webgpu.png`
  - `classicRecord-edge-webgl.png` / `classicRecord-edge-webgpu.png`
  - `zanzibar-overview-webgl.png` / `zanzibar-overview-webgpu.png`
  - `zanzibar-city-webgl.png` / `zanzibar-city-webgpu.png`
- **Camera repro:** Use the original overview, label, edge, Sundial overview, and city cameras in the matched URLs above.
- **Next owner:** Gemini Neon. Compare pre-bloom HDR emissive values and the Ultra bloom/tonemap path before compensating with global bloom strength. Wyatt can accept an intentional Ultra difference, but it should not be mistaken for exact parity.

### 3. `PERF-01` — Performance risk — Ultra has weaker worst-frame behavior despite high average FPS

| Arena | Backend / tier | Avg FPS | p95 ms | 1% low FPS | Max hitch ms | Frames >16.7 ms |
|---|---|---:|---:|---:|---:|---:|
| Cart Rave | WebGL / High | 200.2 | 10.6 | 68.2 | 46.4 | 2 |
| Cart Rave | WebGPU / Ultra | 216.1 | 7.2 | **47.6** | 39.3 | **14** |
| Storerooms | WebGL / High | 277.4 | 3.7 | 142.2 | 17.8 | 1 |
| Storerooms | WebGPU / Ultra | 273.4 | 3.7 | 112.9 | 14.3 | 0 |
| Night Shift | WebGL / High | 277.3 | 3.7 | 144.6 | 10.8 | 0 |
| Night Shift | WebGPU / Ultra | 271.1 | 3.7 | 90.7 | **64.4** | 4 |
| Red Rock Rim | WebGL / High | 277.6 | 3.7 | 150.1 | 17.8 | 1 |
| Red Rock Rim | WebGPU / Ultra | 275.5 | 3.7 | 122.2 | 21.5 | 1 |
| Sundial Station | WebGL / High | 272.8 | 3.7 | 129.7 | 14.3 | 0 |
| Sundial Station | WebGPU / Ultra | 252.6 | 7.1 | 68.6 | 39.3 | 6 |

Cart Rave is the clearest concern: Ultra averages 216.1 FPS but drops to a 47.6 FPS 1% low and records 14 frames over 16.7 ms. Night Shift also has one 64.4 ms hitch. These are single 10-second diagnostic windows on an RTX 4090, so they do not prove a sustained regression or midrange-PC failure. They do justify matched repeated runs under `RAVE-PERF-02` before calling Ultra's frame pacing finished.

## Runtime health

- **54/54 primary captures completed:** 27 WebGL High and 27 WebGPU Ultra.
- **0 fatal capture errors, 0 page errors, 0 asset 404s, and 0 backend fallbacks.**
- **0 render-pipeline errors and 0 missing-UV warnings.** The original five pipeline failures and 167 Ultra UV warnings did not recur.
- Local `/api/*` 404s, Cloudflare RUM CORS failures, Glitch analytics HTTP 422s, Chrome's Windows `powerPreference` warning, and audio request teardown aborts are harness/platform noise, not arena-render failures.
- `verification.json` confirms all 64 PNGs, 32 review pairs, dimensions, result counts, and build hashes.

## Handoff

**Next owner: Gemini Neon** for the shared crowd merge and residual Ultra emissive parity. Fold the frame-pacing measurements into `RAVE-PERF-02`; use repeated matched runs rather than treating these single windows as a release performance verdict. Wyatt reviews the remaining visual differences and the driving views.

QA changed only `.diag-captures/gfx08-qa/`, this report, and the `GFX-07-QA` task row / its `Next` handoff. Game source was not edited. No build, commit, push, or deployment was performed.
