# ARENA-PERF-01 — Five-Arena Performance Baseline & Cart Rave Fix

- **Date:** 2026-12-14
- **Owner:** Gemini Neon
- **Workload:** Repeatable 15 s busy 4-cart Solo match (3 hard NPCs + deterministic drive/steer/boost choreography, 1920×1080 @ dpr 1, Chrome hardware GPU, zero screenshots during timing window) via `scripts/arena-perf-baseline.mjs`.
- **Frozen Baseline Build:** `.diag-captures/five/fog-build/` (`assets/index-DPJKJ7fR.js`, SHA-256 `a5aea70e746feb91a537d18e0d37c7ca8438d605e1645ffd1de94013d97dacbd`, verified unchanged before/after).
- **Candidate Build (separate):** `release/dist-arena-perf-01/` (`assets/index-CnEQOBQW.js` SHA-256 `999c9cd5b04589191150c31d2a725fda5df57255f1f3937432368d866056adaa`; `assets/classicRecord-B9jNLsLf.js` SHA-256 `ac677cfe91b54bf4f2321e30cc9e2a140a1596790a9f99a9864de39de4ec32a8`).
- **Evidence:** `shots/arena-perf-01/baseline-fog-build.json`, `shots/arena-perf-01/candidate-classic.json`.

## 1. Five-Arena Baseline (`.diag-captures/five/fog-build/`, `index-DPJKJ7fR`)

### High Preset (1920×1080)

| Arena | avgMs (fps) | p95 / p99 | 1% low | maxHitch | Calls (mean / max) | Triangles (mean / max) | `sim` / `vis` / `visRender` | Peak Heap | Errors |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Cart Rave (`classicRecord`)** | **4.78 ms (209.3)** | **8.4 / 8.4 ms** | **87.9 fps** | 33.3 ms | **387.5 / 1,145** | **2,526,499 / 3,437,165** | 0.30 / **3.04** / **2.79** ms | 64.8 MB | 0 / 0 |
| Sundial Station (`zanzibar`) | 4.23 ms (236.6) | 4.3 / 4.3 ms | 99.1 fps | 33.4 ms | 255.0 / 460 | 532,529 / 813,694 | 0.20 / 2.03 / 1.76 ms | 65.2 MB | 0 / 0 |
| Storerooms (`backrooms`) | 4.20 ms (238.4) | 4.3 / 4.3 ms | 140.0 fps | 29.2 ms | 176.4 / 304 | 530,546 / 821,860 | 0.18 / 1.57 / 1.30 ms | 54.1 MB | 0 / 0 |
| Night Shift (`rooftop`) | 4.19 ms (238.8) | 4.3 / 4.3 ms | 157.3 fps | 29.1 ms | 143.8 / 328 | 487,368 / 722,835 | 0.25 / 1.38 / 1.10 ms | 76.0 MB | 0 / 0 |
| Red Rock Rim (`slickrockDivide`) | 4.19 ms (238.6) | 4.3 / 4.3 ms | 146.6 fps | 37.4 ms | 137.4 / 336 | 668,629 / 895,445 | 0.22 / 1.30 / 1.05 ms | 57.3 MB | 0 / 0 |

### Low Preset (1920×1080)

| Arena | avgMs (fps) | p95 / p99 | 1% low | maxHitch | Calls (mean / max) | Triangles (mean / max) | `sim` / `vis` | Peak Heap | Errors |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Cart Rave (`classicRecord`)** | 4.24 ms (235.9) | 4.3 / **8.3 ms** | **102.7 fps** | 29.2 ms | 190.9 / 409 | **819,989 / 1,164,608** | 0.21 / 1.70 ms | 57.6 MB | 0 / 0 |
| Sundial Station (`zanzibar`) | 4.20 ms (237.9) | 4.3 / 4.3 ms | 127.8 fps | 25.1 ms | 232.5 / 440 | 483,930 / 770,892 | 0.19 / 1.86 ms | 36.0 MB | 0 / 0 |
| Storerooms (`backrooms`) | 4.19 ms (238.6) | 4.3 / 4.3 ms | 149.1 fps | 33.4 ms | 170.9 / 306 | 464,079 / 765,269 | 0.19 / 1.38 ms | 39.5 MB | 0 / 0 |
| Night Shift (`rooftop`) | 4.19 ms (238.4) | 4.3 / 4.3 ms | 142.5 fps | 29.2 ms | 143.8 / 325 | 571,297 / 839,709 | 0.19 / 1.22 ms | 73.6 MB | 0 / 0 |
| Red Rock Rim (`slickrockDivide`) | 4.20 ms (238.2) | 4.3 / 4.3 ms | 135.2 fps | 33.4 ms | 115.5 / 260 | 578,163 / 679,911 | 0.21 / 1.09 ms | 59.8 MB | 0 / 0 |

## 2. Worst Bottleneck Attribution (Cart Rave)

Live scene traversal on `classicRecord` High attributed the 2.53M–3.44M triangle spike:
1. **`crowdLayers[0]` (`src/effects/crowd.js` — `buildCrowdCartSilhouetteGeometry`):** constructed 36 individual `BoxGeometry` bars + 4 `CylinderGeometry(6)` wheels = **528 triangles/cart × 2,600 instances = 1,372,800 triangles/frame** (~60% of the scene), even though the 0.04 m vertical wire bars are sub-pixel (<0.5 px) at 45–110 m stand distance.
2. **`crowdLayers[1..2]` (`buildCrowdPersonGeometry` / `buildCrowdRaverBodyGeometry`):** used 56-tri `SphereGeometry(0.18, 7, 5)` heads across 2,400 distant spectators.
3. **`pitWall` (`src/levels/arena.js`):** lives strictly at `y <= -3 m` (below the `y = +0.001 m` floor Reflector plane) with its shaft ribs/pipes/haze/fade children, yet was not registered with `registerMirrorExclude(pitWall)`, causing wasted reflection-pass submissions every frame.

## 3. Fixes Applied (Visual-Preserving)

- `src/effects/crowd.js`: simplified `buildCrowdCartSilhouetteGeometry` to a 192-tri silhouette (16 boxes: open top rim, floor pan, solid rear gate, 4 angled corner posts, handle bar, undercarriage tray, 4 wheel blocks — exact `refBox` fit preserved), and switched distant crowd heads to 20-tri `IcosahedronGeometry`.
- `src/levels/arena.js`: registered `registerMirrorExclude(pitWall)` right after `scene.add(pitWall)`.

## 4. Matched A/B Verification (`classicRecord`, High & Low)

| Preset | Metric | Baseline (`index-DPJKJ7fR`) | Candidate (`index-CnEQOBQW`) | Delta |
|---|---|---:|---:|---:|
| **High** | Triangles (mean / max) | 2,526,499 / 3,437,165 | **1,427,893 / 2,294,673** | **-43.5% / -33.2% (-1.10M/frame)** |
| **High** | avgMs (fps) | 4.78 ms (209.3) | 4.73 ms (211.4) | -0.05 ms (+2.1 fps) |
| **Low** | Triangles (mean / max) | 819,989 / 1,164,608 | **536,527 / 853,046** | **-34.6% / -26.8%** |
| **Low** | p99 / 1% low | 8.3 ms / 102.7 fps | **4.3 ms / 119.3 fps** | **-4.0 ms / +16.6 fps** |
| **Low** | `visMeanMs` / Peak Heap | 1.70 ms / 57.6 MB | **1.48 ms / 44.3 MB** | **-12.5% / -23.0%** |

- **`npm run qa`:** 294/294 specs, **2,951/2,951 tests passed**; `status:size`, `typecheck`, `knip`, `briefing:check`, `arch:check`, `health:check` all green.
- **Remaining risk / next steps:** Cart Rave High still runs ~394 draw calls/frame due to the planar Reflector pass + EffectComposer bloom; midrange-GPU 60 fps testing and Kimi independent verification on `release/dist-arena-perf-01/` remain open. All edits remain local-only alongside the unreviewed five-arena polish wave.
