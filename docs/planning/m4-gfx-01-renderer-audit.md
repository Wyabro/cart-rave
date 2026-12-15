# M4 GFX-01 — Renderer, Shader, Mirror & Post-FX Audit (Cart Rave First)

- **Date:** 2026-12-14
- **Owner:** Gemini Neon
- **Scope:** Milestone 4, Step 1 ([ROADMAP.md](../../ROADMAP.md#L64-L87)) — audit the shipping WebGL renderer, custom shaders, planar mirror, post-processing stack, and installed Three.js `0.187.0` WebGPU/TSL capabilities to plan a parity-first Cart Rave migration without breaking the WebGL path or frozen architecture invariants.
- **Invariants preserved:**
  - Cart material traverse in `src/carts/cartRaveGltf.js` stays frozen (`AGENTS.md`).
  - `CART_COLORS` / `PALETTE` in `shared/palette.js` remain single source of truth.
  - WebGL stays a complete, zero-overhead shipping path; WebGPU Ultra is strictly optional with automatic WebGL recovery if unavailable or on device loss.
  - Host-authoritative Rapier physics, hitboxes, and P2P netcode remain untouched.

---

## 1. WebGL Reference Baseline (Cart Rave)

We already have repeatable 15 s busy 4-cart Solo WebGL baselines (1920×1080 @ DPR 1, Chrome hardware GPU, zero screenshots during timing window) via `scripts/arena-perf-baseline.mjs` ([arena-perf-01.md](arena-perf-01.md)):

| Build | Preset | avgMs (fps) | p95 / p99 | 1% low | Calls (mean / max) | Triangles (mean / max) | `visRender` | Peak Heap |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Post-`ARENA-PERF-01` (`index-CnEQOBQW`, checkpointed in `801b53ce`) | **High** | 4.73 ms (211.4) | 8.4 / 8.4 ms | 87.9 fps | ~394 / 1,145 | 1,427,893 / 2,294,673 | ~2.7 ms | ~64 MB |
| Post-`ARENA-PERF-01` (`index-CnEQOBQW`) | **Low** | 4.24 ms (235.9) | 4.3 / 4.3 ms | 119.3 fps | 190.9 / 409 | 536,527 / 853,046 | 1.48 ms (`vis`) | 44.3 MB |

**Before flipping WebGPU on Cart Rave (`GFX-04`):** lock a matched driving-camera reference capture set (spawn, center-record turn, high-speed ram + shatter, KO shockwave, booth-lit cart close-up) on WebGL High so cart neon colors, basket wire, vinyl reflections, and bloom halos can be compared pixel-for-pixel against WebGPU.

---

## 2. Renderer, Post-Processing & Bundle Audit

### 2.1 Current WebGL Pipeline (`src/scene.js`)
- **Renderer (`createRenderer`, lines 1006–1104):** `THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" })`, `patchSafeCompileAsync`, `webglcontextlost`/`restored` diagnostics, software-rasterizer detection (`SwiftShader` / `WARP` / `llvmpipe` → forces `low` tier + 720 px long-edge cap), and `setRendererRef(renderer)` for F8 `renderer.info`.
- **Color grading (`applyRendererColorGrading`, lines 750–766):** `THREE.ACESFilmicToneMapping` + per-arena `toneMappingExposure` (`resolveArenaExposure`).
- **IBL (`src/scene.js`):** `RoomEnvironment` baked via `PMREMGenerator` at startup; Medium/High tiers also capture an arena environment probe (`QUALITY_KNOBS.*.arenaEnvironment`).
- **Shadows:** `shadowMap` is currently **off** globally; cart grounding uses blob quads (`src/effects/contactShadows.js`).
- **Post-processing (`createComposer`, lines 1335–1445):**
  1. `RenderPass(scene, camera)` (4× MSAA on `high` / `high-lite` when `pixelRatio < 1.75`).
  2. `OutputPass` (ACESFilmic tone-map + sRGB encode — runs **before** bloom under the default `?bloompipe=display` path to prevent HalfFloat mip flicker).
  3. `UnrealBloomPass` (half-res `UnsignedByteType` mips, per-level display knobs; Cart Rave uses `BLOOM_DISPLAY_NEON`: `strength: 0.25, radius: 0.67, threshold: 0.5, smoothWidth: 0.025`, scaled ×1.2 for half-res).
  4. `ShaderPass(ArcadeFxShader)` (lines 552–735): KO & hard-hit expanding UV-warp shockwave rings + prism edges, chromatic aberration, scanlines, Storerooms VHS jitter/tracking/tear/HUD bracket, vignette, kill-confirm flash, Sudden Death edge heat rays, and deterministic ±1 LSB triangular-PDF dither.
  5. `ShaderPass(FXAAShader)` (only when `msaaSamples === 0 && pixelRatio < 1.75`).
  - Low tier sets `composerBypass: true` (direct-to-canvas render, all passes off).

### 2.2 Installed Three.js `0.187.0` WebGPU/TSL Surface
Verified directly against `node_modules/three` (`v0.187.0`):
- **`three/webgpu` (637 exports):** `WebGPURenderer`, `RenderPipeline`, `PostProcessing`, `ReflectorNode`, `MeshPhysicalNodeMaterial`, `MeshStandardNodeMaterial`, `MeshBasicNodeMaterial`, `PMREMGenerator`, `ACESFilmicToneMapping`, `AgXToneMapping`.
- **`three/tsl` (819 exports):** `pass`, `mrt`, `output`, `normalView`, `velocity`, `reflector`, `Fn`, `uniform`, `uv`, `attribute`, `positionLocal`, `positionWorld`, `normalWorld`, `texture`, `screenUV`, `time`, `renderOutput`.
- **`three/examples/jsm/tsl/display/`:** `BloomNode.js`, `FXAANode.js`, `GTAONode.js`, `SSRNode.js`, `TAAUNode.js`, `TRAANode.js`, `GodraysNode.js`, `ChromaticAberrationNode.js`, `SMAANode.js`, `Lut3DNode.js`.

### 2.3 Critical Bundler Finding (`vite.config.js`)
`vite.config.js` currently routes all `node_modules/three/` imports into a single `three` chunk (`732.5 kB` minified / `186.7 kB` gzip). If `three/webgpu` or `three/tsl` is imported without an explicit split group, Rolldown will merge the entire WebGPU/TSL bundle into the default WebGL `three` chunk.
- **Required fix in `GFX-02`:** Add a `{ name: "three-webgpu", test: /node_modules[/\\]three[/\\](build[/\\]three\.(webgpu|tsl)|examples[/\\]jsm[/\\]tsl)/ }` group **before** the `three` group, and load the WebGPU backend via dynamic `import()` only when WebGPU Ultra / `?renderer=webgpu` is selected. WebGL users pay **0 KB** extra download/parse cost.

---

## 3. Planar Mirror Audit (Cart Rave Vinyl Floor)

- **Only one `Reflector` exists in the codebase:** `src/levels/arena.js:2760` (`createRecordReflector`), mounted on the spinning `recordMesh` (`RingGeometry`, `512×512` RT, `clipBias: 0.003`, tint `0x1c1528`, overlaid by `vinylDetailMesh` at `+0.002 m` for groove normals + clearcoat).
- **Cart-first culling (`src/utils/cheapMirror.js`):** Wraps `reflector.onBeforeRender` to hide registered heavy décor roots (`crowd`, `stadiumGroup`, `crowdBulbInstancedMesh`, `lasers`, `billboardGroup`, `skyExtras`, `pitWall`) during the reflection sub-render, then restores them in `finally`.
- **TSL migration plan:** Replace `Reflector` on the WebGPU path with `reflector({ target: recordReflectorMesh, resolutionScale: 0.5, bounces: false })` (`ReflectorNode`), preserving `cheapMirror.js` exclusions (either via a dedicated reflection camera layer mask or hiding `mirrorExcludeRoots` around `ReflectorNode.updateBefore`). Keep the `0x1c1528` tint and `vinylDetailMesh` groove overlay identical.

---

## 4. Complete Custom Shader & `onBeforeCompile` Inventory

**Total across `src/`:** **27** `ShaderMaterial`s, **12** `onBeforeCompile` hooks, **0** `RawShaderMaterial`s.
Under `WebGPURenderer`, stock `MeshStandardMaterial` / `MeshPhysicalMaterial` / `MeshBasicMaterial` auto-convert to node materials, **but GLSL `ShaderMaterial` and `onBeforeCompile` hooks do not run on WGSL** and must have TSL equivalents.

### Group A — Carts & Shared Gameplay FX (Required for Cart Rave Parity)

| File : Line | Type | Purpose | WebGPU / TSL Plan | Risk |
|---|---|---|---|---|
| `src/carts/cartPatterns.js:535` | `onBeforeCompile` | UV/UV1 pattern mask, multi-accent tint/emissive, holographic foil diffraction | **Adapter inside `cartPatterns.js`** (leaves frozen `cartRaveGltf.js` traverse untouched): bind TSL `colorNode`/`emissiveNode` on WebGPU materials with identical uniforms | **High** (hero visual + frozen traverse invariant) |
| `src/carts/cartWear.js:239` | `onBeforeCompile` | Procedural edge wear & scratches (chained onto cart materials) | **Adapter inside `cartWear.js`**: compose TSL roughness/color wear node cleanly with `cartPatterns` | **Medium** |
| `src/cartShatter.js:562,591,618` | 3× `ShaderMaterial` | Additive plasma fireball, shockwave ring, directional shaft flare | Straightforward TSL `MeshBasicNodeMaterial` (`AdditiveBlending`, `depthWrite: false`) | Low |
| `src/effects/koHitmarkerFx.js:52,113` | 2× `ShaderMaterial` | Additive radial plasma ring + anamorphic starburst flash | Straightforward TSL `MeshBasicNodeMaterial` | Low |
| `src/effects/ramBoostStreaks.js:183` | `ShaderMaterial` | Additive hollow-shell speed-streak core & glow | Straightforward TSL `MeshBasicNodeMaterial` | Low |
| `src/effects/lasers.js:70` | `ShaderMaterial` | Additive animated laser beam/sheath | Straightforward TSL `MeshBasicNodeMaterial` | Low |

### Group B — Cart Rave Arena (`classicRecord` — Required for Cart Rave Parity)

| File : Line | Type | Purpose | WebGPU / TSL Plan | Risk |
|---|---|---|---|---|
| `src/effects/crowd.js:85` | `onBeforeCompile` | Instanced crowd vertex beat bounce (`aCrowdBeatAmp`, `aCrowdBeatLag`) | TSL `positionNode` reading `attribute('aCrowdBeatAmp')`, `attribute('aCrowdBeatLag')`, `uniform` phase/amp | Low |
| `src/effects/crowd.js:907` | `onBeforeCompile` | Background fan-card vertex beat bounce (`uFanBeat`, `uFanAmp`) | TSL `positionNode` on `MeshBasicNodeMaterial` (`alphaTest: 0.32`, `vertexColors: true`) | Low |
| `src/sceneExtras.js:400` | `ShaderMaterial` | Neon void sky dome (`uTime`) | TSL `MeshBasicNodeMaterial` (`BackSide`, `depthWrite: false`) | Low |
| `src/sceneExtras.js:562,604,685` | 3× `ShaderMaterial` | Far moon, banded gas-giant planet, Fresnel atmosphere halo | TSL `MeshBasicNodeMaterial` | Low |
| `src/sceneExtras.js:880` | `ShaderMaterial` | UFO metallic hull with rim highlight | TSL `MeshBasicNodeMaterial` (or standard PBR) | Low |
| `src/sceneExtras.js:1081,1407` | 2× `ShaderMaterial` | Volumetric spotlight beams + moat club haze cylinder | TSL `MeshBasicNodeMaterial` (`AdditiveBlending`) | Low |

### Group C — Remaining Arenas (Deferred until Cart Rave Parity Passes)

| Arena | File : Line | Count & Summary |
|---|---|---|
| **Storerooms** | `src/levels/backroomsSupermarket.js:4427,5028,6208,6377` | 1× `onBeforeCompile` (ceiling gap cutout), 3× `ShaderMaterial` (fluorescent air haze, suction drift, inward suction vortex) |
| **Night Shift** | `src/levels/nightShiftMaterials.js:556`, `src/levels/nightShiftVisuals.js:2195,2219,2317,2589,3248,4096` | 1× `onBeforeCompile` (skyline facade emissive/tint), 6× `ShaderMaterial` (stage LED tiles, club light-wash, AC updrafts, street sprawl, sky/haze) |
| **Red Rock Rim** | `src/levels/slickrockArt.js:143,722,1487,2087,2654` | 2× `ShaderMaterial` (dust motes, Moab sky dome), 3× `onBeforeCompile` (rock micro/macro + cliff sun, alpine snowline/scree, river current) |
| **Sundial Station** | `src/levels/zanzibarPlatform.js:2006,3902`, `src/effects/waterDeathFx.js:524,605,831` | 3× `onBeforeCompile` (ocean foam/wakes, waterfront mist fade, ripple caustics), 2× `ShaderMaterial` (splash plume/geyser, caustic ripple overlay) |

---

## 5. Recommended Execution Sequence

1. **`GFX-02` — WebGPU Boot Shell & Post-FX Parity (Cart Rave):**
   - Split `three-webgpu` lazy chunk in `vite.config.js` (verify 0 KB WebGL bundle growth via `dist/.chunk-manifest.json`).
   - Add `?renderer=webgpu` opt-in + automatic WebGL fallback if `navigator.gpu` is absent or `WebGPURenderer.init()` / device fails.
   - Port `EffectComposer` stack to TSL `RenderPipeline` (`renderOutput` + `BloomNode` display-referred parity + TSL `arcadeFxNode` + `FXAANode` / MSAA).
2. **`GFX-03` — Cart Rave TSL Shader & Mirror Parity:**
   - Port Group A (carts via `cartPatterns.js` / `cartWear.js` TSL adapters without touching `cartRaveGltf.js` traverse; shatter, hitmarker, boost streaks, lasers) and Group B (`crowd.js` beat bounce, `sceneExtras.js` sky/beams/haze, `ReflectorNode` vinyl floor with `cheapMirror.js` exclusions).
3. **`GFX-04` — WebGL vs. WebGPU Parity & Performance Gate (Cart Rave):**
   - Run matched driving-camera captures and `scripts/arena-perf-baseline.mjs` on WebGL High vs. WebGPU High. Verify cart neon colors, basket wire, reflections, bloom, 1% low fps, hitches, and fallback recovery.
4. **`GFX-05` — Milestone 4 Visual Upgrades (Steps 2–5):**
   - Only after parity passes: test AgX vs. ACES tone mapping, baked GI/probe lighting, softer shadows/GTAO, local reflections/wear, GPU sparks/haze, and the optional `ultra` preset across arenas.
