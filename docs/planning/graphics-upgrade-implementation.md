# Graphics upgrade implementation guide

December 16, 2026 · **Proposed execution brief, not a release commitment**

[Roadmap](../../ROADMAP.md#steam-graphics-upgrade) · [Canonical art direction](../reference/art-direction.md) · [Visual QA](../guides/visual-qa.md) · [RAVE-PERF-02](rave-perf-02.md)

This guide turns the proposed Linear HDR / AgX / shadows / reflections / grading work into independently verifiable checkpoints. It is written for the executing agent. It does not authorize a release-phase change, deployment, a new global art direction, or work that conflicts with an active owner.

## Current scope · December 21

The [Steam roadmap](../../ROADMAP.md#steam-graphics-upgrade) and [current tasks](../../TASKS.md) govern work. Keep ACES and the five approved High and Ultra HDR profiles, including The Storerooms. Checkout is a local Solo preview. [Frame reuse](ko-match-performance.md) and [HUD changes](gfx-room-hud.md) are in local review. Verify remaining stalls and device coverage. Codex owns implementation and self-review. Separate reviewers verify independently. Wyatt approves design and release changes.

High and Ultra now use [directional cart shadows](night-shadow-pass.md#default-shadows) in all six arenas. Night Shift already renders wet rooftop reflections on WebGL and WebGPU. Checkpoint 4A reduced Night Shift mirror draw calls and passed Solo rematches on both tiers. The [checkpoint 4B preview](night-shadow-pass.md#high-ambient-occlusion) uses the installed Three.js GTAOPass on WebGL High. The two half-resolution buffers now use one 16-bit channel each. WebGL High enables it by default with Post FX. Use `ao=0` to disable it. Checkpoint 5 starts with the [Night Shift preview](night-shadow-pass.md#night-shift-color-grading). Ultra already uses GTAO. Checkpoint 5 covers grading after lighting stabilizes.

The following December 16 proposal records earlier assumptions, assignments and experiments. Do not use it as a list of current defaults or assignments.

## 1. Read this first

### Priority and ownership

- Use the current scope above. Retain the following dated comparisons for reference.
- Check `TASKS.md`, `git status`, and the current code before starting. This guide is a snapshot, not permission to overwrite uncommitted work.

### Non-negotiables

1. Preserve the stylized, handcrafted look in [the canonical art direction](../reference/art-direction.md). Physically more fashionable is not automatically visually better.
2. Keep `CART_COLORS` / `PALETTE` brand-aligned. Do not change the frozen cart material traversal. Do not add spectral neon through an emissive-retuning sweep.
3. CRT remains an all-arena effect; VHS/CCTV remains Storerooms-only. UI and HUD readability take priority over grading.
4. Preserve a complete WebGL path and a clean Low-tier composer bypass. Optional Ultra must recover to WebGL.
5. Do not change physics, hitboxes, network messages, scoring, round start, or host authority. Rendering work must not advance simulation during warm-up.
6. Judge from the driving camera, including ramps, falls, respawns, and busy impacts. Overview shots are supporting evidence only.
7. Keep the existing display-bloom path as a working fallback until each replacement has passed. Do not delete it during the first HDR implementation wave.
8. No deployment without Wyatt's explicit “ship it.” Report local, committed, pushed, and deployed states separately.

## 2. Verified starting point

Re-read these symbols at execution time; names are anchors, not permission to preserve outdated code forever.

| Area | Current implementation | Consequence for this plan |
|---|---|---|
| Tone mapping | [`applyRendererColorGrading`](../../src/scene.js) and [`createRendererAsync`](../../src/scene.js) map `?tonemap=agx` to AgX; the current `auto` path selects ACES. Arena exposure is resolved separately. | AgX is an experiment, not already the shipping default. The canonical look doc still records ACES. |
| Level exposure | [`applyLoadedLevelSideEffects`](../../src/orchestration/levelOrchestration.js) writes arena exposure directly and has special Red Rock / Checkout preview overrides. | A renderer-only AgX exposure multiplier can be lost or applied twice. Centralize effective exposure before changing the default. |
| WebGL bloom | [`createComposer`](../../src/scene.js) and [`setBloomPipeline`](../../src/scene.js) support both HDR and display bloom. Display bloom after `OutputPass`, with unsigned-byte bloom targets, is the default. | HDR infrastructure exists. The task is validation and promotion, not a from-scratch renderer rewrite. |
| Storerooms stability | The display path is the recorded VFX-1 fix for HalfFloat bloom flicker. Storerooms is forced onto display bloom in level side effects. | A global HDR default is a regression risk. Storerooms must be the last HDR promotion, not the first. |
| WebGL pass order | The composer currently applies Arcade before FXAA. High tiers can use MSAA instead; FXAA is skipped at sufficient pixel density. | Move FXAA before Arcade only where FXAA is active. Do not claim this changes MSAA-only frames. |
| WebGPU pass order | [`createWebGpuPipeline`](../../src/webgpu/webgpuBackend.js) applies GTAO, `renderOutput`, bloom, Arcade, then FXAA. | HDR bloom requires restructuring the node graph, not merely changing threshold uniforms. |
| Low | [`QUALITY_KNOBS`](../../src/utils/qualityTiers.js) sets `composerBypass: true`; direct rendering uses renderer tone mapping natively. | Test Low separately. Do not add a composer just to make its chain resemble High. |
| Red Rock shadows | [`initSlickrockDivide`](../../src/levels/slickrockDivide.js) already configures a directional shadow camera, PCF, bias, map sizes, quality changes, and disposal. Its shadow uses `autoUpdate = false`. | Extend the existing implementation. Enabling moving cart casters without changing the update policy would freeze their shadows. |
| Shadow tier coupling | Red Rock currently derives enablement and map size from `skyExtras` and `reflector`, not a dedicated shadow knob. Those knobs are also true on tiers outside a strict High/Ultra-only rule. | Preserve current Red Rock tier behavior during extraction. A strict global High/Ultra rule is a separate Wyatt decision. |
| Contact shadows | The art direction requires every cart to keep the same flat, centered circle. Static directional prop shadows are a separate level-prop affordance. | Do not turn cart blobs into ellipses, sun-offset streaks, or per-arena light-biased shapes. |
| Classic reflections | [`createRecordReflector`](../../src/levels/arena.js) has distinct WebGL `Reflector` and WebGPU `ReflectorNode` paths. [`installCheapMirrorPass`](../../src/utils/cheapMirror.js) removes heavy décor from the sub-render. | Night Shift needs backend-specific integration and its own scoped culling list. It is not a drop-in reuse of one mesh. |
| Reflection cost | The quality-tier documentation records Classic's reflector as roughly 60% of its High-tier GPU frame when that measurement was taken. | Half resolution alone is not a sufficient performance plan. Cull the reflected scene and measure the whole sub-render. |
| Night Shift surfaces | [`nightShiftMaterials.js`](../../src/levels/nightShiftMaterials.js) already authors roof albedo, roughness, normal, dampness, and runoff. | Reuse the existing surface field. Do not invent an unrelated puddle mask that disagrees with the visible material. |
| AO | WebGPU Ultra already has half-resolution GTAO with hot-emissive protection. No `n8ao` dependency is currently declared. | WebGL High AO is a new dependency and render-pass integration, with depth/normal and custom-shader compatibility risks. |
| Warm-up | WebGL has compile warm-up and persistent shatter material anchors. WebGPU deliberately neutralizes direct `compileAsync` because exact MRT / reflection descriptors are render-driven. | Do not “fix” WebGPU by restoring direct scene compilation. Warm the real pipeline with real render descriptors. |
| Performance evidence | [RAVE-PERF-02](rave-perf-02.md) links new pipeline requests with some long frames but does not prove compilation is the only cause. | Treat warm-up as a measured hypothesis. Record startup, queue, browser, and first-use evidence separately. |
| Debug surface | [`postFxDebug.js`](../../src/postFxDebug.js) and [`debugParams.js`](../../src/utils/debugParams.js) already expose tone mapping, exposure, bloom, Arcade, FXAA, ablation, and camera controls. | Extend this surface. Do not build a parallel `?debugLook=1` control system. |

## 3. Adversarial review of the previous recommendation

The earlier recommendation had the right visual priorities but several assumptions would have caused regressions or unnecessary work. These corrections are part of the implementation plan.

| Weak assumption | Adversarial finding | Required resolution |
|---|---|---|
| “Make AgX the default in Phase 1.” | ACES is the canonical current look. Changing the default across every arena is a major art decision, not a renderer cleanup. | Ship the shared resolver and matched ACES/AgX comparisons first. Flip the default only after Wyatt approves the driving views. |
| “HDR linear bloom is more correct, so promote it globally.” | The current display path encodes deliberate per-arena tuning and fixes a real Storerooms flicker. A technically conventional chain can still look worse or fail on a driver. | Promote per arena, retain display fallback, and make Storerooms the final promotion gate. |
| “Move all WebGPU warm-up before shadows and AO.” | Finalizing warm-up before later features would miss their new pipeline variants. Repeating full warm-up after every feature would also inflate startup. | Build the minimal exact-pipeline harness early, then extend its archetype coverage in the shadow, reflection, and AO checkpoints. Validate full coverage at final integration. |
| “Render every pooled VFX temporarily visible.” | Toggling live pools can alter game state, consume randomness, contaminate environment captures or reflections, and leave visibility behind after an exception. Invisible compile anchors do not solve render-driven WebGPU compilation. | Use dedicated warm meshes made by the same material factories, render through the live composer behind the overlay, and restore all state in `finally`. |
| “Fit one static arena shadow map and enable cart casting.” | Red Rock's current map is static. Moving carts require updates; enabling full-scene updates every frame can erase the performance budget. | Use a caster allowlist and measure dynamic updates. If dynamic cart casting misses the target, retain blob grounding rather than shipping frozen shadows. |
| “Use the same bias and High/Ultra gate everywhere.” | Bias is scale- and geometry-dependent. Strict High/Ultra gating can silently remove existing Red Rock shadows on other tiers. | Keep per-arena bias/frustum settings. Preserve existing Red Rock availability until Wyatt decides otherwise. |
| “Reduce every cart blob to a fixed opacity.” | Double-darkening varies with the key light, floor, and viewing angle. The canonical cart shadow shape is settled. | Keep shape and placement unchanged. Tune opacity from matched driving views, uniformly for the applicable tier, rather than treating `0.35–0.5` as a requirement. |
| “Reuse Classic's planar reflector on Night Shift.” | Night Shift has a main roof plus raised decks and ramps; one plane is wrong for non-coplanar surfaces. Classic also has separate WebGL/WebGPU implementations and a global culling registry. | Reflect only the coplanar main roof, mask other surfaces out, scope culling ownership to Night Shift, and implement both backends explicitly. |
| “Half-resolution N8AO is a cheap High-tier addition.” | AO also needs depth/normal work and can break on instancing, displaced geometry, transparent surfaces, and custom shaders. | Validate the exact installed API and compatibility, exclude unsuitable materials, and measure the entire pass before promotion. |
| “Bundle reflections and AO into one phase.” | Two expensive features would make visual and performance regressions hard to attribute. | Use separate checkpoints with separate before/after builds. |
| “Run every arena, tier, backend, and camera after every edit.” | That is enough repeated capture work to stall implementation and still produce noisy comparisons. | Use a focused matrix per checkpoint and reserve the complete five-arena sweep for integration and release review. |
| “Average FPS and zero shader errors prove success.” | Averages hide first-use stalls, startup queue delays, and host-affecting long frames. Screenshots can differ because of unseeded construction rather than the candidate change. | Record p50/p95/p99, 1% low, worst frames, first-use events, actual backend/resolution, and visual diff context. Never read a pixel percentage without its amplified panel. |

## 4. Target render contracts

These are contracts to test, not instructions to remove existing fallbacks.

### WebGL HDR candidate

```text
RenderPass (linear HDR scene target)
  → optional WebGL High AO (added in its own later checkpoint)
  → UnrealBloomPass (HalfFloat bright target and HalfFloat blur/composite mips)
  → OutputPass (ACES or approved AgX + output color-space transform, exactly once)
  → FXAA when active
  → Arcade / display-referred grade / CRT / Storerooms VHS
```

Requirements:

- Verify the composer scene target and every bloom-internal target. Making only the main target HalfFloat does not make the whole bloom chain HDR.
- `OutputPass` is the single tone-map and output-transform owner in the composer path.
- Low bypasses the composer and uses native renderer tone mapping instead.
- `?postmin=1` and `?ablate=` remain meaningful after quality changes and arena swaps.

### WebGL display fallback

```text
RenderPass
  → OutputPass
  → UnrealBloomPass (unsigned-byte display-referred targets)
  → FXAA when active
  → Arcade / grade / CRT / VHS
```

Keep this path operational during HDR rollout. An arena that fails HDR validation remains here without affecting other arenas.

### WebGPU HDR candidate

```text
scenePass with MRT color + view normals + depth
  → existing GTAO factor with emissive protection
  → bloom(linear HDR scene) and linear composite
  → renderOutput (tone map + output transform, exactly once)
  → FXAA when active
  → Arcade / grade / CRT / VHS
```

Do not bloom `renderOutput`'s result in HDR mode. Do not add a second `renderOutput` after bloom. Preserve the existing MRT normal exclusions for transparent and non-depth-writing materials.

### Anti-aliasing contract

- High / Ultra MSAA stays in the scene render target where currently selected.
- FXAA runs only when `resolveComposerAntialias` selects it.
- FXAA processes scene edges before CRT scanlines, VHS noise, tracking tears, and CCTV brackets.
- Arcade remains last so its intentional screen-space detail is not blurred away.

## 5. Execution checkpoints

Each checkpoint gets its own small, reviewable change and recorded result. Do not stack all phases into one dirty working tree.

### Checkpoint 0 — Coordinate and freeze baselines

**Files / systems to read:** `TASKS.md`, `RAVE-PERF-02`, `scene.js`, `webgpuBackend.js`, `levelOrchestration.js`, `qualityTiers.js`, the visual QA guide, and the active arena builders.

1. Record commit, dirty-tree state, build ID, browser, OS, GPU, viewport, DPR, actual canvas resolution, preset, and backend. Do not compare an unknown or software renderer against real-GPU references.
2. Freeze separate before/after build folders for performance work. Keep existing RAVE-PERF-02 captures separate from this candidate series.
3. Capture current ACES + display-bloom driving references on the five active arenas. Add close views only for the feature being changed.
4. Establish the minimal recurring matrix:
   - **WebGL Medium:** FXAA and general fallback behavior.
   - **WebGL High:** MSAA, Classic reflection, future AO, and recommended-preset performance.
   - **WebGPU Ultra:** GTAO, reflection, MRT, startup, and first-use behavior.
   - **WebGL Low:** direct-render smoke and compatibility.
   - **High-Lite:** explicit no-new-AO / no-new-Night-Shift-reflector checks when those features land.
5. For performance candidates, use matched A/B/B/A runs on named hardware. Record first-nitro and first-KO events separately from steady-state windows.
6. Do not treat an 8–18 second sample as a release claim. Use the existing benchmark for comparable windows, then run longer busy-round validation before final promotion.

**Exit:** reproducible baselines and an agreed owner for each implementation wave. If captures are noisy or software-rendered, fix the evidence before tuning.

### Checkpoint 1A — Shared tone-map selection and AA order

**Primary files:** [`scene.js`](../../src/scene.js), [`webgpuBackend.js`](../../src/webgpu/webgpuBackend.js), [`levelOrchestration.js`](../../src/orchestration/levelOrchestration.js), [`cartPreview.js`](../../src/ui/cartPreview.js), focused tests.

#### Tone mapping

1. Keep ACES as the default during implementation.
2. Introduce one pure resolver for tone-map selection and effective exposure, or extend the existing resolver without creating competing rules.
3. Keep base arena exposure separate from any AgX compensation. Apply compensation exactly once at renderer/level application time.
4. Include Red Rock and Checkout preview exposure overrides in the same calculation. Do not let level entry overwrite the renderer's selected tone-map policy.
5. Cover renderer creation, arena swaps, the customization preview, and Low direct rendering. The menu logo may retain its independent art treatment unless Codex requests a change.
6. Capture matched ACES/AgX driving views with exposure and bloom settings recorded.

#### AA order

1. In WebGL, place FXAA before Arcade without changing OutputPass placement or the selected bloom mode.
2. In WebGPU, build the FXAA result from the post-output scene first, then feed the selected AA/non-AA result into Arcade. Preserve the live FXAA toggle.
3. Verify that MSAA-only and high-density FXAA-off configurations do not acquire an extra pass.
4. Extend current debug controls and tests rather than adding another parameter namespace.

**Visual gate:** scene aliasing does not worsen; Storerooms brackets, scanlines, tracking tears, and text remain crisp; cart pink/cyan and silhouettes remain readable.

**Promotion gate:** Wyatt approves AgX driving views before `auto` defaults to AgX. Until then, AgX stays behind `?tonemap=agx`.

### Checkpoint 1B — HDR bloom, one arena at a time

**Primary files:** [`scene.js`](../../src/scene.js), [`webgpuBackend.js`](../../src/webgpu/webgpuBackend.js), [`config.js`](../../src/config.js), arena emissive-material owners, post-FX tests.

1. Start with the existing HDR candidates on Cart Rave and Sundial. Add Night Shift and Red Rock only after their backend chains match the target contract. Promote Storerooms last.
2. Keep display mode available per arena. Avoid a runtime switch that oscillates during play; fallback selection must be deterministic and diagnosable.
3. Verify HalfFloat allocation and resize behavior on quality changes, DPR changes, arena swaps, and context recovery. Dispose replaced targets exactly once.
4. Begin with threshold `1.05–1.2` and emissive intensity `2.0–4.5` only where Codex needs a tuning seed. These are not global shipping values.
5. Tune per arena. Record every material whose intensity changed and why. Leave cart palette/material traversal untouched.
6. Preserve blacks, white-surface detail, neon hue, sky gradients, and arena identity. Check Sundial's bright horizon specifically: a high threshold must not make the sun disappear or the whole sky bloom.
7. Run Storerooms motion/flicker and black-frame checks on the exact target GPU/backend before removing its forced display fallback.
8. Measure bloom bandwidth and frame-time cost, including High DPR and Ultra MRT/reflection interactions.

**Rollback triggers:** flicker, black frames, clipped neon hue, white albedo glowing, missing shader/output transforms, unexplained long frames, or failure on the recommended preset.

**Exit:** each approved arena has recorded HDR settings and driving evidence. Unapproved arenas remain on display bloom. A single global default is considered only after all five active arenas pass.

### Checkpoint 2 — Exact-pipeline warm-up harness

**Primary files:** [`bootstrap.js`](../../src/bootstrap.js), [`levelOrchestration.js`](../../src/orchestration/levelOrchestration.js), [`cartShatter.js`](../../src/cartShatter.js), [`webgpuBackend.js`](../../src/webgpu/webgpuBackend.js), VFX factories, RAVE-PERF-02 diagnostics.

1. Coordinate with the active RAVE-PERF-02 owner before editing.
2. Preserve WebGPU's render-driven compilation safeguard. Do not call the neutralized direct `compileAsync` and assume warm-up occurred.
3. Build a dedicated warm-up root using the same material factories and relevant defines as real VFX. Include nitro, sparks, fireball, shockwave, shaft flare, smoke sprites, instanced scrap/sparks, and points as applicable.
4. Render the warm root through the **actual live composer / RenderPipeline**, with the actual MRT, reflection, AO, shadow, viewport, and output configuration. An offscreen renderer or different target can compile the wrong descriptors.
5. Run behind the loading overlay after environment/reflection probe capture and before control is revealed. Do not advance physics, particles, animation state, audio, RNG-driven gameplay, scoring, or network state.
6. Place dedicated warm geometry in frustum instead of making the entire live scene visible or globally disabling culling.
7. Save and restore visibility, transforms, render target, viewport/scissor, clear state, shadow flags, and pipeline state in `finally`. Keep program/material anchors alive where disposal would force later recompilation.
8. Start with one or two frames, then measure. More hidden frames are not automatically better; startup time is part of the result.
9. Extend the archetype list when shadows, Night Shift reflections, and WebGL AO add variants. Do not repeatedly run the full harness for changes that reuse the exact same pipeline.
10. Use pipeline-request and queue diagnostics only as local evidence. `onSubmittedWorkDone()` delay is not a pure GPU execution-time measurement.

**Exit:** matched first-nitro / first-KO / first-respawn results identify any remaining new-pipeline events and long frames. Time to control is reported alongside them. “Zero hitches” is not an acceptable unmeasured claim.

### Checkpoint 3 — Directional shadows

**Primary files:** [`slickrockDivide.js`](../../src/levels/slickrockDivide.js), [`zanzibarPlatform.js`](../../src/levels/zanzibarPlatform.js), [`rooftop.js`](../../src/levels/rooftop.js), [`qualityTiers.js`](../../src/utils/qualityTiers.js), cart/cargo creation paths.

1. Extract a per-arena configuration from Red Rock's existing setup: light owner, playable bounds, orthographic extents, near/far, map size, bias, normalBias, caster policy, and update policy.
2. Use explicit shadow quality semantics when extracting shared helpers. Do not continue inferring unrelated shadow behavior from `skyExtras` or `reflector` in new code.
3. Preserve Red Rock's existing effective tier availability during the refactor. New Sundial / Night Shift directional shadows target High and Ultra. A strict removal on Medium / High-Lite requires Wyatt's separate approval.
4. Fit each frustum to playable bounds and relevant caster heights. Include airborne carts, ramps, arena edges, and the light's near/far axis—not just a top-down floor rectangle.
5. Start with 2048 on High/Ultra where the budget allows, but judge texel density from arena size. A whole-arena 2048 map is not automatically “crisp.”
6. Use a caster allowlist: hero carts, cargo, and selected major landmarks. Keep tiny dressing, particles, transparent effects, and invisible helpers out. Do not rewrite the frozen cart material traversal.
7. If moving carts cast into a map, that map needs a correct dynamic update policy. Measure full updates with the restricted caster set. If it misses budget, remove real-time cart casting before removing correct updates; never leave frozen cart shadows.
8. Tune bias and normalBias per arena. Red Rock's existing values are evidence for Red Rock, not universal constants.
9. Keep the canonical flat, centered cart blob. Adjust its opacity only after checking double-darkening under the directional shadow. Do not sun-offset or reshape it.
10. Verify quality changes and disposal restore renderer shadow state without another arena's setup stomping the new one.

**Visual gate:** no acne, peter-panning, frozen cart shadows, edge clipping, ramp discontinuities, or double-dark blobs. Check airborne jumps and falls from cart height.

**Performance gate:** record shadow-pass cost and total frame impact on High and Ultra, plus unchanged behavior on tiers where the feature is disabled.

### Checkpoint 4A — Night Shift planar reflections

**Primary files:** [`rooftop.js`](../../src/levels/rooftop.js), [`nightShiftMaterials.js`](../../src/levels/nightShiftMaterials.js), [`nightShiftVisuals.js`](../../src/levels/nightShiftVisuals.js), [`arena.js`](../../src/levels/arena.js), [`cheapMirror.js`](../../src/utils/cheapMirror.js), WebGPU TSL reflection builders.

1. Limit the planar reflection to the coplanar main rooftop floor. Mask out raised decks, ramps, fascia, and other surfaces for which that plane is physically wrong.
2. Derive reflection strength from the existing roof damp/runoff/roughness field. Keep damp concrete diffuse and reserve sharper reflections for puddles.
3. Start with a half-resolution reflection target. Add Fresnel and roughness-appropriate softening only if the driving view needs it; avoid a second full effects stack.
4. Build a Night Shift-owned reflection include/exclude list. Include carts and the signage/landmarks that read in puddles; exclude tiny décor, particles, sky-only geometry, and objects with negligible reflected contribution.
5. Do not reuse Classic's module-global exclusion registry without scoping and cleanup. Stale roots or cross-arena visibility toggles are a correctness bug, not an optimization.
6. Implement WebGL `Reflector` and WebGPU `ReflectorNode` paths explicitly. Prevent recursive reflection and disable unnecessary AO/shadow/post work in the sub-render where supported.
7. Ensure reflection culling restores visibility in `finally`, including when the reflected render throws.
8. Dispose targets, materials, geometry, and registry entries on arena and quality changes. Verify repeated switches do not accumulate GPU resources.

**Visual gate:** puddles reflect carts and neon at driving distance; damp areas remain diffuse; non-coplanar surfaces show no impossible reflection; no z-fighting or dark plane appears when the feature is off.

**Performance gate:** report the full reflection sub-render cost, not only target resolution. High-Lite, Medium, and Low remain off. If the target is missed, reduce reflected content before reducing gameplay readability.

### Checkpoint 4B — WebGL High AO

**Primary files:** [`scene.js`](../../src/scene.js), [`qualityTiers.js`](../../src/utils/qualityTiers.js), [`debugParams.js`](../../src/utils/debugParams.js), dependency manifests, post-FX tests.

1. Confirm the N8AO package choice, version, license, bundle impact, and exact `EffectComposer` API before installing it. Do not mix the `pmndrs/postprocessing` composer with the existing Three examples composer by assumption.
2. Add AO only to WebGL High. Keep Low, Medium, High-Lite, and WebGPU Ultra off this path; Ultra retains its existing GTAO.
3. Target `RenderPass → N8AO → HDR bloom → OutputPass → FXAA → Arcade` for the HDR candidate, with the equivalent AO-before-bloom order for any supported display variant.
4. Start with half-resolution AO, low radius, and restrained intensity. Validate the installed version's actual option names rather than copying pseudocode.
5. Audit depth/normal generation for instanced meshes, displaced/custom vertex shaders, points, sprites, transparent surfaces, sky geometry, and non-depth-writing VFX. Exclude unsupported classes rather than accepting false occlusion.
6. Protect hot emissives and additive neon from AO darkening, matching the intent of WebGPU's emissive guard.
7. Integrate AO with post-FX user settings, `postmin`, URL ablation, resize, quality rebuilds, and disposal. URL ablation must win after tier re-enablement.
8. Run High at native and capped DPR, with MSAA active, in busy scenes. Half-resolution AO does not mean half total AO cost.

**Visual gate:** contact improves around wheels, ramps, booth feet, and seams without full-frame darkening, neon halos, sky occlusion, or shimmering.

**Exit:** independent before/after measurements show the total pass cost and no resource growth after repeated arena/quality switches.

### Checkpoint 5 — Per-arena display-referred color grading

**Primary files:** [`scene.js`](../../src/scene.js), [`webgpuBackend.js`](../../src/webgpu/webgpuBackend.js), [`config.js`](../../src/config.js), [`frameVisuals.js`](../../src/frameVisuals.js), debug panel.

1. Implement grading only after bloom, exposure, shadows, and reflections are visually stable.
2. Use a neutral-default per-arena config for lift/gamma/gain, contrast, saturation, and tint. Neutral values must be a measurable no-op.
3. Prefer folding the grade into the existing final Arcade shader / TSL node to avoid another fullscreen pass. Define it explicitly as a display-referred artistic grade; use identical math on both backends.
4. Apply the scene grade before drawing UI-like CCTV brackets and other overlays that should remain crisp and controlled. Keep it after FXAA in the final-pass implementation; color-only grading does not need geometric AA.
5. Keep Low's composer bypass. Low retains arena exposure and native tone mapping but does not gain a new fullscreen grading pass.
6. Start from the proposed moods:
   - Cart Rave: punchy contrast and clean blacks.
   - Storerooms: restrained fluorescent green/yellow midtones with controlled shadows.
   - Sundial: warm highlights and cool shadows without losing the edge through glare.
   - Night Shift: restrained cyan/magenta separation while preserving roof readability.
   - Red Rock: warm sandstone separation without flattening the cool recesses or sky.
7. Treat “10–15% strength” as a tuning hint, not a portable numeric formula. Codex supplies final values; Wyatt approves the look.
8. Do not grade DOM HUD/menu output, change roster hexes, or let event-pulse restoration overwrite the new arena's grade. Clear stale pulse state on level entry as the current code already does for Arcade values.

**Visual gate:** neutral configs match the pre-grade image within the established capture-noise floor; blacks, cart neon, silhouettes, exits, and HUD remain readable in motion.

### Checkpoint 6 — Integrated validation and promotion

1. Run focused tests at every checkpoint, then `npm run qa` and `npm run build` when combining the wave.
2. Capture the full five-active-arena driving matrix on the integrated build. Include Low and High at minimum, Ultra for shared/WebGPU changes, and Medium/High-Lite for their specific bypass/AA behavior.
3. Add first nitro, first KO, repeated KOs, first respawn, rematch, arena rotation, quality rotation, and a busy four-cart room. Include host and guest views for final shared-renderer validation.
4. Run the Storerooms black-frame/flicker battery and a real-motion VHS check. Zero page/shader/pipeline errors is required but not sufficient.
5. Compare identical camera paths and full-room impacts on named hardware at 1080p. Record actual render resolution, p50/p95/p99, 1% low, worst frame, frames over 50 ms, and time to control.
6. Use the roadmap's steady-60-fps target at 1080p on a named midrange PC. If the recommended preset misses it, stop promotion and present the tradeoff to Wyatt rather than quietly lowering the evidence standard.
7. Confirm WebGPU failure recovery to WebGL and saved quality settings after restart.
8. Keep all evidence in the ignored capture location, with build IDs and sidecars. Commit only the intended source/docs/tests with explicit paths.

## 6. Focused test matrix

Do not run this entire matrix for every slider adjustment. Use the relevant rows per checkpoint; run all applicable rows for integration.

| Change | Required arenas | Required tiers / backends | Required evidence |
|---|---|---|---|
| Tone-map resolver | Classic control + every active arena before default promotion | Low, Medium, High, Ultra; customization preview | Matched driving views, exposure audit, no double tone map, palette check |
| FXAA reorder | Storerooms + Classic control | Medium with FXAA; High with MSAA; Ultra | Crisp VHS/brackets, unchanged MSAA cost, no extra disabled pass |
| HDR bloom | Candidate arena + Classic control; Storerooms last | High and Ultra; Low bypass smoke | Neon/white/black checks, motion flicker, target types, frame times |
| Warm-up | Classic + the arena owning each new variant | Ultra primarily; WebGL paths affected by the same change | Time to control, first-use events, first nitro/KO/respawn, state restoration |
| Directional shadows | Red Rock + new Sundial/Night Shift implementation | New arenas High/Ultra; existing Red Rock tiers preserved | Jump/ramp/edge views, acne/detachment, update correctness, frame cost |
| Night Shift reflection | Night Shift + Classic reflection control | High/Ultra on; Medium/High-Lite/Low off | Puddle mask, non-coplanar exclusion, culling restoration, disposal, frame cost |
| WebGL AO | Classic control + each arena receiving High AO | WebGL High on; Medium/High-Lite/Low/Ultra off this path | Contact close-ups, emissive/transparent exclusions, ablation, frame cost |
| Color grading | Each active arena as its config is enabled | High/Ultra plus Low bypass smoke | Neutral no-op, driving views, palette/HUD, arena swap pulse reset |
| Integrated wave | All five active arenas; Last Checkout shared-path smoke where practical | All five presets for benchmark coverage where claimed | Full QA/build, driving matrix, busy room, memory/quality cycling, recovery |

## 7. Evidence template

Copy this into the ignored result JSON or review note for every performance candidate. Leave unknown fields unknown; do not invent values.

```text
Checkpoint:
Commit / dirty state:
Build ID / bundle:
Browser + OS:
GPU / driver:
Hardware name:
Arena:
Preset / requested backend / actual backend:
Viewport / DPR / actual canvas resolution:
Debug flags and bloom/tone-map mode:
Run order (A/B/B/A or other):
Play-entry to control (s):
Mean / p50 / p95 / p99 frame (ms):
1% low (fps):
Worst frame / frames over 50 ms:
First nitro / first KO / first respawn observations:
New pipeline or program events during play:
Page / shader / pipeline / asset errors:
Memory before and after repeated arena-quality cycles:
Capture folder and build sidecars:
Visual result:
Performance result:
Remaining risk:
Next owner:
```

Interpretation rules:

- Check the screenshot sidecar's `gpuVendor` and `software` fields before using a frame as look-critical evidence.
- Use `--require-gpu` for important still captures.
- Pin animation with `--t` where supported, but account for unseeded construction and stateful effects. Read the amplified diff panel rather than trusting a percentage.
- Do not compare runs with different bot counts, actual presets, backends, canvas sizes, or build contents.
- Do not infer GPU time from browser callback time or queue-completion delay alone.

## 8. Decision gates and stop conditions

### Wyatt

- Approves AgX as the default after matched driving views.
- Approves any strict High/Ultra-only policy that removes existing Red Rock shadows from another tier.
- Approves final per-arena grading and any visual improvement that misses the recommended performance target.
- Alone authorizes deployment.

### Codex

- Owns bloom/emissive retuning, contact-shadow appearance, and grading values.
- Confirms palette, blacks, silhouettes, arena identity, and the canonical cart blob contract.
- Updates the canonical art-direction document if an approved default changes.

### Gemini Neon

- Coordinates with RAVE-PERF-02, owns backend integration and resource lifecycle, and validates exact WebGPU descriptors.
- Confirms the AO dependency/API and avoids mixing composer ecosystems.

### Kimi K3.1

- Reproduces flicker, frozen shadows, visibility leaks, disposal problems, and first-use stalls independently.
- Checks matched evidence and reports local results with build IDs; does not promote from screenshots alone.

### Stop and retain the previous path when

- Storerooms flicker or black frames return.
- Output color-space conversion or tone mapping runs zero or two times unintentionally.
- Warm-up changes gameplay state, contaminates captures, or adds unexplained startup delay.
- Cart shadows freeze, detach, or miss the frame budget.
- Reflection visibility is not restored, non-coplanar surfaces reflect incorrectly, or targets accumulate.
- AO darkens the whole frame, corrupts custom/transparent materials, or cannot be cleanly bypassed.
- The recommended preset misses the roadmap target without an explicit accepted tradeoff.

## 9. Practical implementation map

Start with symbols, not line numbers. Search the current tree because several of these files already have parallel work.

| Need | Start here |
|---|---|
| Renderer creation, composer order, bloom target types, AA, exposure | [`scene.js`](../../src/scene.js): `createRendererAsync`, `applyRendererColorGrading`, `resolveArenaExposure`, `createComposer`, `setBloomPipeline`, `applyComposerQualityTier` |
| WebGPU MRT, GTAO, bloom, output, FXAA, Arcade | [`webgpuBackend.js`](../../src/webgpu/webgpuBackend.js): `createWebGpuRenderer`, `createWebGpuPipeline` |
| Arena swaps, quality rebuilds, ablation, warm-up placement | [`levelOrchestration.js`](../../src/orchestration/levelOrchestration.js): `applyLoadedLevelSideEffects`, `rebuildForQualityChange` |
| Tier gates and actual pixel ratio | [`qualityTiers.js`](../../src/utils/qualityTiers.js): `QUALITY_KNOBS`, `effectivePixelRatio` |
| Existing debug controls and ablation | [`postFxDebug.js`](../../src/postFxDebug.js), [`debugParams.js`](../../src/utils/debugParams.js) |
| Existing shadow reference | [`slickrockDivide.js`](../../src/levels/slickrockDivide.js) |
| Sundial key light and prop contact shadows | [`zanzibarPlatform.js`](../../src/levels/zanzibarPlatform.js) |
| Night Shift key light and roof | [`rooftop.js`](../../src/levels/rooftop.js), [`nightShiftMaterials.js`](../../src/levels/nightShiftMaterials.js) |
| Classic reflection reference and culling | [`arena.js`](../../src/levels/arena.js), [`cheapMirror.js`](../../src/utils/cheapMirror.js), [`cartRaveTsl.js`](../../src/webgpu/cartRaveTsl.js) |
| Existing VFX warm archetypes | [`cartShatter.js`](../../src/cartShatter.js): `installShatterProgramWarmup` |
| Boot sequencing | [`bootstrap.js`](../../src/bootstrap.js), [`levelOrchestration.js`](../../src/orchestration/levelOrchestration.js) |
| Reproducible performance procedure | [RAVE-PERF-02](rave-perf-02.md), [`arena-perf-baseline.mjs`](../../scripts/arena-perf-baseline.mjs) |
| Capture and comparison procedure | [Visual QA](../guides/visual-qa.md) |

The successful implementation is not the one that enables every candidate. It is the one that keeps only the changes that improve driving readability at the target frame rate while preserving a stable WebGL fallback.
