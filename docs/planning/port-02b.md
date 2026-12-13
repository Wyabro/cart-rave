# PORT-02B — Electron performance and compatibility QA

**Verdict:** **Passed automated comparison; adopt Electron for the Windows/Steam port, conditional on the remaining human release gates below.** This is not production ship sign-off.

Final decision evidence uses frozen bundle **`ZvTwKZkp`** only. No game code was modified.

## Controlled setup

| Item | Value |
|---|---|
| Frozen manifest | `release/FROZEN_COMPARISON.json` |
| Portable Electron | `release/CartClash-ZvTwKZkp-win32-x64/CartClash.exe` |
| Browser assets | Existing `dist/`, served locally without rebuilding |
| Asset identity | 206/206 files identical by SHA-256 between `dist/` and packaged `app.asar`; no changed or missing files |
| Portable ZIP | 196,015,196 bytes; SHA-256 `4ba00189761afe7291a096f7449c87d3ebd85c965e1b89f90871ac19fdcce381`, matching the manifest |
| Hardware | AMD Ryzen 9 9900X, 32 GB RAM, NVIDIA RTX 4090 (driver 32.0.16.2147) |
| OS | Windows 11 Pro 10.0.26300 |
| Chrome | 159.0.0.0, headed |
| Electron | 45.7.0 / Chromium 156.0.8078.129, packaged and headed |
| Scenario | Solo Cart Rave, four carts, hard NPCs, High preset |
| Output | 1920 × 1080 canvas, DPR 1, visible and focused |
| Audio | Process-level `--mute-audio` plus stored `cartRaveMuted=true` and zero volume |
| Trials | Three 60-second trials per runtime; Chrome/Electron order alternated |
| Frame metric | rAF intervals; 1% low = 1000 / mean frame time of the slowest 1% of frames |

Chrome and Electron use different Chromium versions, so this compares the two shipping runtimes, not an engine-version-isolated experiment.

## Performance results

Each runtime row aggregates three minutes of live play. Spike counts are totals across all three trials; memory is the mean of trial values.

| Metric | Chrome | Electron | Observation |
|---|---:|---:|---|
| Mean average FPS | **68.33** | **81.98** | Electron +20.0% |
| Average FPS range | 63.41–72.63 | 76.13–85.39 | No overlapping trial averages |
| Mean 1% low FPS | **13.60** | **16.13** | Electron +18.6% |
| Worst frame-time hitch | **527.3 ms** | **571.6 ms** | Shared early shader-stall class |
| Frames > 33.3 ms | 576 | **272** | 53% fewer in Electron |
| Frames > 50 ms | 159 | **72** | 55% fewer in Electron |
| Frames > 100 ms | 7 | **6** | Comparable |
| Frames > 250 ms | 3 | 3 | One early stall per trial |
| Mean peak JS heap | **56.26 MB** | 59.82 MB | Electron +3.56 MB |
| Mean end JS heap | **57.36 MB** | 59.52 MB | Electron +2.16 MB |
| Mean process-tree working set after trial | 1,588.66 MB | **1,298.49 MB** | Electron 18.3% lower on this configuration |
| Mean process-tree private memory after trial | 2,300.42 MB | **2,082.15 MB** | Electron 9.5% lower on this configuration |
| Uncaught page errors / WebGL context losses | 0 / 0 | 0 / 0 | Pass |

Process memory includes the full child-process tree (typically nine Chrome processes and five Electron processes). It is an observed Windows measurement, not a cross-platform memory guarantee.

### Individual trials

| Runtime | Trial | Average FPS | 1% low FPS | Maximum hitch | Peak JS heap |
|---|---:|---:|---:|---:|---:|
| Chrome | 1 | 72.63 | 16.54 | 495.1 ms | 48.1 MB |
| Chrome | 2 | 63.41 | 10.88 | 527.3 ms | 68.8 MB |
| Chrome | 3 | 68.96 | 13.39 | 500.8 ms | 51.9 MB |
| Electron | 1 | 85.39 | 17.20 | 502.9 ms | 57.1 MB |
| Electron | 2 | 76.13 | 13.14 | 557.4 ms | 63.8 MB |
| Electron | 3 | 84.42 | 18.04 | 571.6 ms | 58.5 MB |

### Steady-state sensitivity check

Removing only the first five seconds from each capture separates the recurring startup/shader event from later play. Primary results above still include every measured frame.

| After 5 seconds | Chrome | Electron |
|---|---:|---:|
| Mean average FPS | 69.20 | **83.16** |
| Mean 1% low FPS | 16.26 | **19.88** |
| Frames > 33.3 ms | 517 | **231** |
| Frames > 100 ms | 4 | **3** |
| Worst hitch | 129.0 ms | **111.2 ms** |

## 325.8 ms historical hitch investigation

The historical `DdklOMx1` report was a 15-second **headless** Chrome run: 163.2 average FPS, 35.5 FPS 1% low, and a 325.8 ms maximum hitch. It did not retain raw samples or a CPU profile. It is useful historical evidence, but not bundle- or presentation-matched to this final comparison.

In the final `ZvTwKZkp` trials:

- Every trial's maximum rAF gap coincided with a renderer main-thread `longtask` of matching duration.
- Separate seven-second CPU-profile diagnostics reproduced 491.1 ms (Chrome) and 483.5 ms (Electron) maximum rAF gaps.
- Within the largest long tasks, native **`WebGLRenderingContext.getProgramInfoLog`** accounted for 309/326 Chrome samples (94.8%) and 295/308 Electron samples (95.8%).
- GC appeared in only one Electron sample and did not dominate either profile.

**Conclusion:** the recurring stall is synchronous shader-program/driver synchronization in shared game rendering code, not an Electron-specific scheduler defect and not primarily GC. The evidence supports the same class of explanation for the historical 325.8 ms hitch, but cannot prove its exact call stack retroactively. Keep shader warm-up / asynchronous compilation follow-up separate from Electron adoption; do not accept a long stall during live multiplayer without human impact testing.

## Six-arena compatibility

Each arena was entered directly in Solo on the frozen bundle, driven for five seconds, and captured from the driving camera. All 12 runtime/arena combinations reported the requested level, four carts, nonzero local-cart movement, zero uncaught page errors, and zero WebGL context losses.

| Arena | ID | Chrome | Packaged Electron |
|---|---|---|---|
| Cart Rave | `classicRecord` | Pass | Pass |
| The Storerooms | `backrooms` | Pass | Pass |
| Sundial Station | `zanzibar` | Pass | Pass |
| Night Shift | `rooftop` | Pass | Pass |
| Red Rock Rim | `slickrockDivide` | Pass | Pass |
| Test Arena (development-only) | `testArena` | Pass | Pass |

Screenshots and per-arena JSON are under `shots/port-02b/`. These automated checks do not replace human visual judgment.

Both runtimes emitted non-fatal local test noise: 404/422 resource responses and Cloudflare Insights CORS failures. Electron's `app://` origin produces a different CORS allowance response. There were no uncaught exceptions; production telemetry/insights behavior from the desktop origin remains worth checking before release.

## Browser/desktop multiplayer

A real same-PC session used packaged Electron as host, a separate headed Chrome process as guest, local Wrangler for signaling, and WebRTC DataChannels for gameplay. **All 20 checks passed.**

Covered:

- Electron creates a Friends room; Chrome joins the same code; CHECKOUT LINE shows 2/4.
- Host ready alone does not start; both clients reach the same running arena after both ready.
- Chrome receives advancing host snapshots and its input is sampled.
- Chrome guest drives 56.95 m locally; Electron's authoritative copy drives 56.17 m.
- Electron host drives 36.45 m in multiplayer.
- Decisive round end, podium, rematch, same room/Friends mode.
- Electron host disconnect promotes Chrome; NPC ownership transfers; migrated host drives 39.63 m.
- No uncaught page errors and no simulation errors after migration.

**Limit:** same-PC loopback signaling does not prove two-PC NAT/TURN traversal, real-network latency, invite handling, or human input feel.

## Adoption recommendation

**Adopt Electron for continued portable Windows and Steam integration.** On this controlled RTX 4090 configuration it delivered higher average FPS and 1% lows, fewer frame-time spikes, comparable JS heap, and lower observed process-tree memory. Six-arena and same-PC browser/desktop compatibility passed.

Treat the following as release conditions rather than reasons to reject the runtime:

1. Resolve or consciously accept the shared synchronous shader stall, especially on a host in multiplayer.
2. Complete the physical two-PC and desktop human checks below.
3. Verify production desktop-origin analytics/telemetry and any desired Cloudflare Insights behavior.
4. Test lower-end/integrated GPUs; this RTX 4090 result does not establish a low-end performance floor.

## Remaining human tests

1. **Two physical PCs:** install the portable build on a second Windows PC, join a browser friend by the production HTTPS invite/code over the real target network, and verify NAT/TURN behavior, guest smoothness, scoring, and an outdated-client update prompt.
2. **Desktop lifecycle:** exercise F11 and Alt+Enter fullscreen, Alt+Tab away/back, audio focus after unmuting, controller reconnect, and lost-input/stall checks.
3. **Multiplayer arenas:** finish all five production arenas together; disconnect the host, verify control/score after migration, then rematch. Test Arena is development-only and remains a separate Solo visual check.
4. **Visual/feel review:** inspect the saved driving-camera captures and judge actual frame pacing, latency, and shader-stall impact on both machines.
5. **Steam integration:** test the real Steam overlay/invite path when Steamworks is available; this build intentionally used the isolated stub.

## Evidence and reproduction

Final evidence:

- `shots/port-02b/asset-identity.json`
- `shots/port-02b/performance-trials.json` and per-trial raw frame samples
- `shots/port-02b/performance-summary.json`
- `shots/port-02b/arena-results.json` and 12 driving-camera PNGs
- `shots/port-02b/hitch-chrome.json`, `hitch-electron.json`, and CPU profiles
- `shots/port-02b/multiplayer-results.json` and three multiplayer PNGs

Runners (QA tooling only):

```text
node scripts/port-02b-qa.mjs perf --trials=3 --duration=60000 --out=shots/port-02b
node scripts/port-02b-qa.mjs arenas --out=shots/port-02b
node scripts/port-02b-analyze.mjs
node scripts/port-02b-hitch.mjs
# With Wrangler listening on 127.0.0.1:8899:
node scripts/port-02b-multiplayer.mjs
```

Earlier `DdklOMx1` and `BXZS7XK2` reports/smokes remain under `shots/port-01/` and `shots/port-02b-*` as historical diagnostics. They were excluded from the final decision because of bundle, headless/headed, DPR, smoke-duration, or harness-state differences.
