# GFX-07-QA — Five-arena WebGL High vs. WebGPU Ultra visual parity audit

**Date:** 2026-12-15  
**Owner:** Kimi K3.1 (independent reproduction and review)  
**Result:** **Review / fixes required** — **0 Blocker, 11 Major** findings: nine visual mismatches and two WebGPU-only render-pipeline failures. All five arenas loaded and rendered on the requested backend; no WebGPU-to-WebGL fallback or fatal capture error occurred.

## Evidence index

- Matched side-by-side review (local `.diag-captures/gfx07-qa/review.html`) — WebGL High is always left; WebGPU Ultra is always right.
- Machine-readable captures and diagnostics (local `.diag-captures/gfx07-qa/results.json`)
- Capture and inventory verification (local `.diag-captures/gfx07-qa/verification.json`)
- Capture directory: `.diag-captures/gfx07-qa/`
- **Coverage:** 27 primary matched views per backend (**54 captures**) plus five matched-procedure post-input action pairs: **64 full-resolution PNGs** and **32 side-by-side pairs** in the review.
- Every primary/action PNG referenced by `results.json` exists and is **1920×1080**. No missing images, wrong dimensions, or `fatalError` results were found.

## Method and repro convention

The current local `dist/` was served read-only over loopback HTTP and captured with hardware-GPU Chrome 159 on an **NVIDIA GeForce RTX 4090**, at **1920×1080**, device scale factor 1. The capture harness used the Chrome GPU flags and seeded `localStorage` pattern from `scripts/m4-webgpu-parity.mjs`.

Baseline:

```text
?room=solo&level=<id>&preset=high&renderer=webgl&diag=1&harness=1&perfPump=1&t=12000
```

Candidate:

```text
?room=solo&level=<id>&preset=ultra&renderer=webgpu&diag=1&harness=1&perfPump=1&t=12000
```

For a static repro, append the listed `&cam=<camera>` value to both URLs. Static views use identical cameras and `t=12000`; carts are parked and the scene is settled before capture. Driving and action runs use the same seed and input/action procedure, but NPC physics, particle placement, and shader animation can diverge; those differences are not filed as rendering defects unless the effect itself is broken.

Each driving run measured 10 seconds of scripted input. These are diagnostic single-run measurements, not a controlled performance sign-off.

## Build identity

| Bundle | File | Bytes | SHA-256 |
|---|---|---:|---|
| Main | `dist/assets/index-CugrVdzu.js` | 109,457 | `4aa65e4a3ff1bc5bd4f7736bd11caf99ab7514cf8a09591f75c6d9b4eb401a10` |
| WebGPU backend | `dist/assets/webgpuBackend-DGj7N8JX.js` | 67,675 | `a366eae5e1f88a73a03e44aeb04d8ad658ed0e8cd0aa2dc51b266a1353cf2b1b` |

## Defects by arena

### 1. Cart Rave (`classicRecord`)

#### CR-01 — Major — Center record label loses its red/orange color on Ultra

- **What is wrong:** WebGL High renders the center `CART RAVE` label as saturated red/orange. WebGPU Ultra renders the same label light gray/white with much weaker colored bounce. The mismatch repeats at three fixed cameras with carts parked; it is not an NPC or chase-camera difference. Text, concentric grooves, and neon rings remain present, but the centerpiece's authored color is not preserved.
- **Evidence pairs:**
  - `classicRecord-overview-webgl.png` / `classicRecord-overview-webgpu.png`
  - `classicRecord-label-webgl.png` / `classicRecord-label-webgpu.png`
  - `classicRecord-edge-webgl.png` / `classicRecord-edge-webgpu.png`
- **Camera repro:**
  - Overview: `cam=0,14,22,0,0.5,0`
  - Label close-up: `cam=0,3,13,0,0,0`
  - Edge: `cam=18,6,4,0,0.2,0`
- **Suspected system / shader:** Cart Rave record-label material color/color-space handling, booth-bounce GI in `cartRaveUltraFx`, and/or interaction with the record reflector and Ultra bloom/tonemap path in `webgpuBackend.js`. Confirm intended Ultra lighting before changing the label's base material; the fixed-camera mismatch is reproducible, but the console does not identify the owning material.

#### CR-02 — Major — WebGPU async pipeline creation fails with missing `depthStencil.format`

- **What is wrong:** Ultra logs `THREE.WebGPURenderer: Async render pipeline creation failed` for `MeshBasicNodeMaterial` pipelines because `GPUDepthStencilState.format` is undefined. Two failures occur in the overview capture and two in the label capture. The driving, edge, and shatter captures did not log this error, so it is view/run dependent rather than a universal Cart Rave failure.
- **Evidence pairs:**
  - `classicRecord-overview-webgl.png` / `classicRecord-overview-webgpu.png`
  - `classicRecord-label-webgl.png` / `classicRecord-label-webgpu.png`
- **Camera repro:** Use the overview and label cameras from CR-01; inspect the browser console after scene readiness. Overview reports material pipeline IDs `_410` and `_411`; label reports `_409` and `_410` in the recorded runs.
- **Exact diagnostic:** `Failed to read the 'depthStencil' property from 'GPURenderPipelineDescriptor': Failed to read the 'format' property from 'GPUDepthStencilState': Required member is undefined.`
- **Suspected system / shader:** WebGPU render-pipeline descriptor/depth-stencil setup. Investigate `webgpuBackend.js` post-processing and Cart Rave `MeshBasicNodeMaterial` reflector/overlay passes. The log alone does not prove which material owns the failed pipeline or that CR-02 causes CR-01.

**Coverage / passes:** Vinyl grooves and reflections, center-pit ring, DJ booths, crowd, lasers, and cart neon are visible on both backends. The forced shatter pair uses the real death camera after placing the local cart at `(0, -8.5, 0)` with `(0, -4, 0)` velocity and waiting for `isShattering`; both `classicRecord-shatter-webgl.png` and `classicRecord-shatter-webgpu.png` show a valid cart explosion. Shatter/KO is therefore **not** filed as missing. Dynamic explosion shapes differ normally.

### 2. Storerooms (`backrooms`)

#### ST-01 — Major — Fluorescent haze renders as dark, opaque-looking cones

- **What is wrong:** WebGL High has subtle illuminated haze beneath fluorescent fixtures. Ultra produces large dark triangular/conical volumes under the fixtures, darkening the ceiling and the scenery below instead of adding lit atmosphere. Similar black wedge-like patches are visible near the floor in the wider ceiling view.
- **Evidence pairs:**
  - `backrooms-ceiling-webgl.png` / `backrooms-ceiling-webgpu.png`
  - `backrooms-center-webgl.png` / `backrooms-center-webgpu.png`
- **Camera repro:**
  - Ceiling: `cam=0,2.4,12,0,5.2,-8`
  - Center: `cam=6,2,10,0,1,0`
- **Suspected system / shader:** `createStoreroomsAirHazeTsl` — opacity, normal/view fade, color-space, and `NormalBlending` interaction. The current transparent material should be checked against the WebGL additive/subtle-haze result rather than treating the dark cone as intentional Ultra contrast.

#### ST-02 — Major — Corner suction becomes an opaque black square annulus; drifting sparkles disappear

- **What is wrong:** WebGL High shows a clean square void with a faint luminous inward vortex and drifting golden sparkle motes on the surrounding carpet. Ultra covers the pit and carpet with a huge opaque black square annulus, leaves triangular carpet cutouts at its corners/center, and loses the readable drifting sparkle/vortex effect. This is a severe transparency/mask regression, not merely a darker pit.
- **Evidence pair:** `backrooms-void-webgl.png` / `backrooms-void-webgpu.png`
- **Camera repro:** `cam=12,5,12,20,-1,20`
- **Suspected system / shader:** `createStoreroomsSuctionVortexTsl` additive blending, alpha/radial-band mask, local-coordinate UV logic, and `createStoreroomsSuctionDriftTsl` point opacity/positioning. Determine whether the opaque annulus is also occluding the drift points.

#### ST-03 — Major — `MeshPhysicalNodeMaterial` sampler/texture bind-group mismatch

- **What is wrong:** The Ultra center capture logs an async render-pipeline failure for `renderPipeline_MeshPhysicalMaterial_192`: the shader declares a **sampler** where the bind-group layout supplies a **texture** at `@group(1) @binding(7)`. No equivalent error occurs on WebGL.
- **Evidence pair:** `backrooms-center-webgl.png` / `backrooms-center-webgpu.png`
- **Camera repro:** `cam=6,2,10,0,1,0`; inspect the browser console after scene readiness.
- **Exact diagnostic:** `Binding type in the shader (sampler) doesn't match the type in the layout (texture).` Validation identifies fragment-stage group 1, binding 7.
- **Suspected system / shader:** A converted physical material or texture/sampler binding in `storeroomsNightShiftTsl.js` / `webgpuBackend.js`. The console does not identify the source material; do not assume this is the same root cause as ST-01 or ST-02 without a targeted repro.

**Coverage / passes:** Ceiling tiles and recessed gap cutouts, carpet, pillars, shelves, the void opening, and VHS treatment are present. The direct corner-void pair was added specifically to avoid judging the effect only from an oblique driving view.

### 3. Night Shift (`rooftop`)

#### NS-01 — Major — AC updraft becomes a dark cylindrical volume

- **What is wrong:** WebGL High shows a faint warm translucent updraft above the AC fan. Ultra renders a much more opaque dark brown/gray cylinder with a visible hard silhouette, obscuring the roof behind it rather than reading as illuminated rising air.
- **Evidence pair:** `rooftop-vent-webgl.png` / `rooftop-vent-webgpu.png`
- **Camera repro:** `cam=10,2.5,19,13,0,23`
- **Suspected system / shader:** `createNightShiftUpdraftTsl` transparency, blending, color-space, and radial/vertical opacity masks.

#### NS-02 — Major — Lit-window facade masks are substantially sparser and rearranged

- **What is wrong:** Fixed-camera Ultra facades do not preserve WebGL's lit-window distribution. In the city view, the central building changes from several broadly illuminated floors to a mostly dark block with a thin rooftop strip and scattered lower windows. The right foreground building in the sky view similarly loses most lit windows, retaining only a limited lower band. Geometry remains aligned; the emissive window mask/pattern is the mismatch.
- **Evidence pairs:**
  - `rooftop-city-webgl.png` / `rooftop-city-webgpu.png`
  - `rooftop-sky-webgl.png` / `rooftop-sky-webgpu.png`
- **Camera repro:**
  - City: `cam=29,2,29,70,4,51`
  - Sky: `cam=0,3,0,-82,58,-235`
- **Suspected system / shader:** `createNightShiftSkylineTsl` facade coordinates, hash/random cell selection, style-specific window masks, and emissive gain.

**Coverage / passes:** Wet-roof response and club washes, parapets, animated stage LED tiles, street sprawl, searchlights, and the moon/cloud/star sky are present. Cloud structure around the moon is visibly retained on Ultra; no missing-cloud defect is filed. Equalizer bar heights can differ with animation time and were not treated as a mismatch.

### 4. Red Rock Rim (`slickrockDivide`)

#### RR-01 — Major — Canyon sandstone shifts to dark crimson/purple and loses strata readability

- **What is wrong:** WebGL High renders canyon walls and distant rock as tan/orange sandstone with readable warm strata and desert varnish. Ultra renders the same walls much darker and more saturated red, with purple/near-black shadow regions; fine strata are swallowed by the color/contrast shift. The drivable cap remains comparatively close in hue, making the wall/cap mismatch especially visible. The cyan Colorado River remains visible and is not the source of the shift.
- **Evidence pairs:**
  - `slickrockDivide-wide-webgl.png` / `slickrockDivide-wide-webgpu.png`
  - `slickrockDivide-rock-webgl.png` / `slickrockDivide-rock-webgpu.png`
  - `slickrockDivide-gorge-webgl.png` / `slickrockDivide-gorge-webgpu.png`
  - `slickrockDivide-river-webgl.png` / `slickrockDivide-river-webgpu.png`
- **Camera repro:**
  - Wide: `cam=4,34,41,0,6,0`
  - Rock/cap: `cam=-9,12,7,3,6,-1`
  - Gorge: `cam=-35,-62,25,-145,-43,19`
  - River: `cam=106,-85,110,106,-141,180`
- **Suspected system / shader:** `createSlickrockRockTsl` base-color/color-space handling, canyon aerial transmittance/in-scatter, normal/sun response, and varnish/strata mixing. Check wall-specific branches separately from `isCap` because the cap does not shift equally.
- **Evidence caveat:** A parachute/raft enters the lower right of the Ultra river frame. That is dynamic scenery, not a reported rendering defect.

#### RR-02 — Major — La Sal mountain snow is effectively missing

- **What is wrong:** WebGL High shows broad bright snow caps and snow-filled gullies across the La Sal peaks. Ultra reduces the mountains to dark blue/near-black silhouettes with only tiny pale flecks; the principal snow-cover shapes are absent. The Moab sky and clouds remain present.
- **Evidence pair:** `slickrockDivide-peaks-webgl.png` / `slickrockDivide-peaks-webgpu.png`
- **Camera repro:** `cam=21,16,-3,460,60,-68`
- **Suspected system / shader:** `createSlickrockAlpineTsl` — `snow` / `snowCol` attributes, `snowCover` mask, vertex-color handling, sun-facing term, and aerial-perspective compositing. The `uv` warnings are relevant investigation context but are not proven to cause this defect.

**Coverage / passes:** The sandstone cap/rim remains drivable, canyon geometry/ledges are present, the Colorado River and current are visible in the direct river close-up, and the sky dome/clouds/distant mesas render. Wheel/action frames were captured on both backends; physics and particle differences in those frames were not scored as parity defects.

### 5. Sundial Station (`zanzibar`)

#### SZ-01 — Major — Shoreline/piling wake foam is missing on Ultra

- **What is wrong:** WebGL High shows bright lacy wake foam around the platform supports in the lower-left water area. At the identical camera, Ultra shows only dark water and isolated blue glints; the foam lattice is absent. General ocean waves and sunset reflections remain, so this is specifically a foam/wake-mask failure rather than a missing ocean.
- **Evidence pair:** `zanzibar-sea-webgl.png` / `zanzibar-sea-webgpu.png`
- **Camera repro:** `cam=32,5,4,52,-6,8`; inspect the lower-left water around the platform supports.
- **Suspected system / shader:** `createSundialOceanTsl` `foamMap` sampling/binding, `dSolid` pile/leg distance mask, `froth` / `wakeTotal` computation, and foam color mixing. Sundial's elevated Ultra `uv` warning count is investigation context, not proof of root cause.

#### SZ-02 — Major — Sundial core and platform lights lose their hot emissive/bloom response

- **What is wrong:** WebGL High gives the central sundial a white-hot yellow core and strong luminous bloom; Ultra leaves a dim, translucent gold wireframe with no comparable hot center. In the city view, the foreground platform lamp changes from a bright white/yellow emitter to a flat orange housing with weak glow, and its reflected glint path is narrower. Deck edge lines remain visible, so the defect is concentrated in emissive intensity/bloom rather than missing geometry.
- **Evidence pairs:**
  - `zanzibar-overview-webgl.png` / `zanzibar-overview-webgpu.png`
  - `zanzibar-city-webgl.png` / `zanzibar-city-webgpu.png`
- **Camera repro:**
  - Overview: `cam=0,12,20,0,0.5,0`
  - City/lamp: `cam=18,4,-19,260,36,-259`
- **Suspected system / shader:** Sundial podium/glyph and lamp emissive materials in `zanzibarPlatform.js` / `sundialArt.js`, plus the Ultra `renderOutput` → bloom → arcade/tonemap path in `webgpuBackend.js`. Compare pre-bloom HDR emissive values before compensating with bloom strength alone.

**Coverage / passes:** Ocean wave structure, glint/Fresnel response, distant waterfront mist fade, deck geometry, and edge lights are present. A real water entry was triggered at `(52, -4, 8)` with `(0, -6, 0)` velocity; both backends reported **5 active water FX** after the trigger. `zanzibar-waterDeath-webgl.png` and `zanzibar-waterDeath-webgpu.png` both show a splash crown, so water death is **not** filed as missing. The Ultra splash also has weaker bloom, consistent with SZ-02, but dynamic effect timing prevents using particle shape alone as a separate defect.

## Runtime health and diagnostics

### Driving-run backend, FPS, and frame times

Every run used its requested backend and quality tier. `actualBackend` was `webgl` for all High runs and `webgpu` for all Ultra runs; `fellBackToWebGl` was false throughout.

| Arena | Backend / tier | Avg FPS | Avg frame ms | p95 ms | 1% low FPS | Max hitch ms | Page errors | Asset 404s | Console errors | Node/UV warnings |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Cart Rave | WebGL / High | 222.2 | 4.50 | 7.2 | 70.6 | 32.2 | 0 | 0 | 7 | 0 |
| Cart Rave | WebGPU / Ultra | 190.0 | 5.26 | 10.6 | 43.8 | 50.1 | 0 | 0 | 6 | 10 |
| Storerooms | WebGL / High | 275.7 | 3.63 | 3.7 | 113.6 | 21.5 | 0 | 0 | 4 | 0 |
| Storerooms | WebGPU / Ultra | 205.0 | 4.88 | 5.1 | 85.6 | 28.1 | 0 | 0 | 3 | 5 |
| Night Shift | WebGL / High | 278.2 | 3.59 | 3.7 | 171.3 | 7.3 | 0 | 0 | 4 | 0 |
| Night Shift | WebGPU / Ultra | 206.5 | 4.84 | 5.1 | 102.8 | 23.0 | 0 | 0 | 3 | 4 |
| Red Rock Rim | WebGL / High | 278.2 | 3.59 | 3.7 | 171.4 | 7.2 | 0 | 0 | 4 | 0 |
| Red Rock Rim | WebGPU / Ultra | 204.9 | 4.88 | 5.3 | 91.9 | 23.5 | 0 | 0 | 3 | 4 |
| Sundial Station | WebGL / High | 278.2 | 3.60 | 3.7 | 167.7 | 10.6 | 0 | 0 | 4 | 0 |
| Sundial Station | WebGPU / Ultra | 201.5 | 4.96 | 5.1 | 73.1 | 33.6 | 0 | 0 | 3 | 14 |

The `Node/UV warnings` column uses the capture harness's broad `/NodeBuilder|AttributeNode|WGSL|WebGPU|TSL|shader/i` warning filter. In the recorded results, every message selected by that filter is the `AttributeNode` warning below; these counts are **not** claims of literal `NodeBuilder` exceptions.

### Aggregated console and network observations

- **Fatal/page errors:** 0 in all 54 primary captures, on both backends.
- **Asset 404s:** 0 in all 54 primary captures. `asset404s` counts failed URLs under `/assets/`.
- **WebGPU vertex warnings:** 167 occurrences across the 27 Ultra primary captures of `THREE.AttributeNode: Vertex attribute "uv" not found on geometry.` None occurred on WebGL. Per-capture counts are retained in `results.json` and `review.html`.
- **Chrome adapter warning:** once per Ultra capture (27 total): `The powerPreference option is currently ignored when calling requestAdapter() on Windows.` This is browser/platform noise, not a fallback.
- **Pipeline errors:** five Ultra-only occurrences across three static captures: four Cart Rave `depthStencil.format` failures (CR-02) and one Storerooms sampler/texture layout failure (ST-03).
- **Shared Cart Rave geometry errors:** both backends emit two `THREE.BufferGeometryUtils.mergeGeometries()` compatibility errors per Cart Rave primary capture, 10 per backend across its five views. The message says geometry index 6 has incompatible index attributes. These are not WebGPU-only and are not counted among the 11 Ultra parity findings.
- **Local API 404s:** `/api/playing` occurs on both backends; Cart Rave also records `/api/analytics`. These are local solo harness/API noise, **not asset 404s**.
- **External telemetry:** Cloudflare RUM CORS / `net::ERR_FAILED` and Glitch analytics HTTP 422 noise occurs during captures. It does not prevent arena readiness.
- **Request aborts:** `sounds/menu2.opus` is commonly `net::ERR_ABORTED` during page teardown on both backends; no corresponding asset 404 was recorded.
- Full unique messages, per-view URLs, adapter details, p99 frame times, and HTTP failures are embedded under **Diagnostics by capture** in `review.html` and in `results.json`.

## Handoff

**Next owner: Gemini Neon.** Fix the nine visual mismatches and investigate the two Ultra-only pipeline failures, then rerun this exact capture matrix at the same cameras. Do not use the shared WebGL telemetry/geometry noise as evidence of an Ultra regression, and do not suppress the `uv` warnings without checking the affected materials.

This audit changed only QA artifacts under `.diag-captures/gfx07-qa/`, this report, and the `GFX-07-QA` task row. Game source and `.agent/` were not edited by QA. No build, commit, push, or deployment was performed.
