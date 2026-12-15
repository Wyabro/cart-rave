# M4 GFX-04 — Cart Rave WebGL vs. WebGPU Parity & Performance Report

- **Date:** 2026-12-14
- **Owner:** Gemini Neon
- **Workload:** Matched 10 s busy 4-cart Solo Cart Rave (`classicRecord`, High preset, 1920×1080 @ DPR 1) in Chrome on native hardware GPU (`NVIDIA Lovelace`) via `scripts/m4-webgpu-parity.mjs`.
- **Evidence (local):** `shots/m4-gfx-04/results.json`, `cart-rave-webgl-drive.png`, `cart-rave-webgpu-drive.png`, `cart-rave-webgl-action.png`, `cart-rave-webgpu-action.png`.

---

## 1. Live Fix Caught During First WebGPU Boot

- **Defect:** `setupSceneEnvironment()` and `captureArenaEnvironment()` in `src/scene.js` called WebGL `gl.getProgramInfoLog.bind(gl)` on WebGPU's `GPUCanvasContext` and instantiated WebGL's `THREE.PMREMGenerator` instead of `three/webgpu`'s `PMREMGenerator`.
- **Fix:** Exported `createPmremGenerator(renderer)` from `src/webgpu/webgpuBackend.js` and guarded the X4122 WebGL log-suppression patch in `src/scene.js` behind `!isWebGpuRenderer(renderer)`. Native WebGPU then booted cleanly on the first retry with `0` `pageErrors` and `0` asset 404s.

---

## 2. Matched Performance Comparison (Cart Rave High, 1920×1080)

| Metric | WebGL (`?renderer=webgl`) | WebGPU (`?renderer=webgpu`) | Delta / Notes |
|---|---:|---:|---|
| **Actual Backend** | `webgl` | **`webgpu`** (native NVIDIA Lovelace) | `fellBackToWebGl: false` |
| **avgMs (avgFps)** | 4.74 ms (**211.1 fps**) | 5.34 ms (**187.4 fps**) | +0.60 ms (-11.2%) |
| **p50 / p95 / p99** | 3.6 / 7.2 / 10.7 ms | 3.6 / 10.7 / 14.3 ms | Well under 16.7 ms budget |
| **1% Low FPS** | 74.9 fps | 48.2 fps | First-pass pipeline/shader compile spikes |
| **Max Hitch** | 32.1 ms | 35.7 ms | Comparable |
| **Frames > 16.7 ms** | 3 / 2,145 | 10 / 1,911 | — |
| **Peak JS Heap** | 78.55 MB | 150.42 MB | Node/TSL graph + WGSL cache overhead |
| **`pageErrors` / Asset 404s** | 0 / 0 | **0 / 0** | Clean |

---

## 3. Visual Parity Verdict (Driving Camera)

Inspected `cart-rave-webgl-drive.png` vs. `cart-rave-webgpu-drive.png` side by side:
- **Cart neon colors & basket wire:** Hero magenta cart, rival green/yellow/cyan carts, sunglasses, groceries, and pink DJ booth frame match WebGL closely.
- **Crowd & stadium:** Instanced crowd + fan-card beat bounce, glowsticks, and stadium tiers match.
- **Lasers & volumetric beams:** Additive laser fans and overhead volumetric beams match.
- **Vinyl floor mirror (`ReflectorNode`):** Floor reflections and center label read cleanly with `cheapMirror.js` décor exclusions preserved.
- **Post-FX (`RenderPipeline`):** Display-referred `renderOutput` → `BloomNode` → TSL `arcadeFxNode` → `FXAANode` matches WebGL's neon bloom and ACESFilmic grading.

---

## 4. Open Items Before `GFX-05` / `ultra` Promotion

1. **Two `ShaderMaterial` warmup warnings on WebGPU:** `THREE.NodeBuilder: Material "ShaderMaterial" is not compatible.` logged twice from the `waterDeathFx` warmup anchors parked in the scene during boot (Sundial water shaders — Group C). Skip WebGL-only `waterDeathFx` warmup anchors when WebGPU is active (or port them in the Sundial pass).
2. **`renderer.info` counter on WebGPU:** `callsMean` reported `15,623` because `WebGPURenderer.info.reset()` differs from `WebGLRenderer`'s `autoReset = false` accumulation seam — align `src/utils/rendererInfo.js` so F8 diagnostics report accurate per-frame WebGPU draw calls.
3. **1% low FPS & heap tuning:** Profile `ReflectorNode` resolution scale and WGSL pipeline warm-up to bring WebGPU 1% low FPS (48.2 fps) up to parity with WebGL (74.9 fps) and test on a midrange GPU before exposing an `ultra` preset.
