# PORT-02B — Shader-stall handoff

**Owner:** Gemini Neon  
**From:** Kimi K3.1  
**Scope:** Diagnose and, if justified, fix the recurring shared Chrome/Electron renderer stall. This is not an Electron runtime blocker by itself.  
**Frozen QA evidence:** `ZvTwKZkp`; no game code was changed during PORT-02B.

## Observed problem

Every full trial's worst rAF gap aligned with a renderer main-thread long task. Separate seven-second CPU profiles reproduced:

| Runtime | Maximum rAF gap | Largest long task | `getProgramInfoLog` samples |
|---|---:|---:|---:|
| Chrome | 491.1 ms | 494 ms | 309/326 (94.8%) |
| Electron | 483.5 ms | 475 ms | 295/308 (95.8%) |

GC appeared in only one Electron sample. Both runtimes used the same verified assets, so prioritize shared rendering code over Electron scheduling or memory collection.

Evidence:

- `shots/port-02b/hitch-chrome.json` and `hitch-chrome.cpuprofile`
- `shots/port-02b/hitch-electron.json` and `hitch-electron.cpuprofile`
- Full comparison: `docs/planning/port-02b.md`

The old 325.8 ms `DdklOMx1` headless event retained no raw trace. Treat this as the same likely class, not a retroactively proven stack.

## Highest-value hypothesis

Three r187's `WebGLProgram.onFirstUse()` calls `gl.getProgramInfoLog()`, `getShaderInfoLog()`, and `LINK_STATUS` whenever `renderer.debug.checkShaderErrors` is true. `compileAsync()` waits for `COMPLETION_STATUS_KHR`, but does not itself run `onFirstUse()`; first uniform/attribute access during rendering can therefore still synchronize with the driver.

The existing X4122 wrapper in `setupSceneEnvironment()` filters warning text **after** calling the native `getProgramInfoLog`; it does not avoid the synchronization.

Relevant code:

- `src/scene.js`: `setupSceneEnvironment()`, `patchSafeCompileAsync()`, and `createRenderer()`
- `src/orchestration/levelOrchestration.js`: scene/VFX warm-up and `warm.render.*`
- `src/bootstrap.js`: `play-shader-start` / `play-shader-end`
- `node_modules/three/src/renderers/webgl/WebGLProgram.js`: `onFirstUse()`
- `node_modules/three/src/renderers/WebGLRenderer.js`: `compile()` / `compileAsync()`

## Requested experiment sequence

1. **Attribute the late program before redesigning warm-up.** Capture `warmupCompile` / `warmupSettle`, `parallelCompile`, program count, and `warm.*` spans around a reproduction. Identify whether the stall belongs to `warm.compile`, `warm.compilePoll`, `warm.render.*`, or a later scene/composer variant. A budget-expired settle can defer work into play.
2. **Run the smallest diagnostic A/B:** keep `renderer.debug.checkShaderErrors = true` in development, but disable it only for the production experiment after warm-up readiness has settled. Compare against the unchanged frozen baseline. Do not suppress shader errors in development or mistake warning filtering for removing the GL call.
3. **If the A/B removes the stall,** decide with Wyatt whether production may trade Three's detailed shader diagnostics for frame pacing. Add a development-only invalid-shader check so error reporting remains covered.
4. **If it does not,** profile the remaining first-use call and late program/pass. Warm the exact render-target, composer/direct, camera, material, and VFX variant that is missed. Avoid a broad renderer or material-system rewrite without new evidence.

## Measurement protocol

Keep the current QA harness unchanged for the baseline. For a candidate fix, use a new bundle and record its ID; do not compare it directly as though it were still `ZvTwKZkp`.

- Same PC, 1920 × 1080 canvas, DPR 1, High, hard NPCs, headed and focused.
- Three 60-second trials per runtime, alternating Chrome/Electron order.
- Keep audio muted for automated captures.
- Report average FPS, 1% lows, >33.3/>50/>100/>250 ms counts, worst hitch, and heap.
- Save raw samples and a CPU profile for any remaining worst hitch.
- Separately report the after-five-second sensitivity result; do not discard startup frames from the primary metric.

Reproduction on the QA machine:

```text
"C:\Program Files\nodejs\node.exe" scripts/port-02b-hitch.mjs
"C:\Program Files\nodejs\node.exe" scripts/port-02b-qa.mjs perf --trials=3 --duration=60000 --out=shots/port-02b-candidate
```

The performance runner writes trial and aggregate files to `--out`. Keep candidate evidence separate and do not overwrite the frozen baseline. `scripts/port-02b-analyze.mjs` targets the original evidence directory, so aggregate candidate results separately rather than overwriting its output.

## Acceptance criteria

- Eliminate the recurring roughly 500 ms live-play `getProgramInfoLog` long task in both runtimes: no >250 ms frame in three matched 60-second trials after recording starts.
- No material regression in average FPS, 1% lows, or steady-state frame pacing.
- Zero uncaught page errors, WebGL context losses, or newly invisible/broken materials.
- Development shader-error reporting remains functional and covered.
- Six-arena smoke remains 12/12; rerun the browser/desktop multiplayer smoke if warm-up timing changes.
- Wyatt judges countdown and live-multiplayer impact from the driving camera before release acceptance.

If the residual stall is consciously accepted instead, document the measured frequency, gameplay impact, and low-end GPU risk rather than calling it resolved.
