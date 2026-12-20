# Red Rock Rim — Environment & Visual Parity Study

> **Scope:** Read-only visual & technical audit of Red Rock Rim (`slickrockDivide`) in worktree `C:/Users/wyatt/cart-rave-gemini-presentation` (`gemini/post-playtest-presentation`), responding to [playtest-BQdKtMNs.md](playtest-BQdKtMNs.md) item 27 and governed by [art-direction.md](../reference/art-direction.md).
> **Ownership boundary:** No `src/` edits made in this study. Codex owns the 10% fall-distance physics reduction (`SLICKROCK_FALL_Y`: `-60.96` → `-54.864 m`) and all Rapier collision shapes — **do not edit colliders or fall physics in any presentation follow-up.**

---

## Executive Summary

Wyatt liked Red Rock Rim's nearby scenery, wheel dust, and canyon impacts, but flagged four concrete visual problems: poor views down the river-side canyons, a detail gap between near and distant canyon walls, invisible background heat shimmer, and a desire to reassess fog and explore visible sun shafts.

Auditing the live source across WebGL and WebGPU TSL uncovered **specific, fixable root causes** for every complaint:

1. **Why heat shimmer wasn't visible:** It is enabled on Medium/High/Ultra (`lowTier === false`), **but** its only motion is a **±0.43 px (720p) / ±0.65 px (1080p) vertical vertex wobble** at ~0.135 Hz (`0.0012 * gl_Position.w`) — imperceptible from a moving chase camera — plus a subtle ±6% orange tint oscillation buried under the aerial veil. WebGPU TSL also computes that offset in object-local Y divided by `proj[1][1]`, introducing subtle pitch/FOV divergence from WebGL.
2. **Why distant walls look disconnected:** `buildCanyonRelief()` stops subdividing at **350 m** and fades displacement out at **280–435 m**; `bakeSun()` only covers **±335 m**; `scarpMat` (used by `farEastRim` and `farWestHorizon`) omits `hasTalus: true`, stripping sunlit ledge lips, undercuts, and vertical fractures from distant cliffs.
3. **What breaks looking down the river-side canyons:** `routeClearance()` flattens `innerEscarpment`, `farEastRim`, and `desertProfile` straight down to `BASIN_Y - 4` / `-5` (`-144`/`-145 m`), opening straight sightlines down a flat basin corridor where the river terminates at `±650 m`.
4. **Why fog flattens the canyon:** Three overlapping haze/fog layers plus a fourth orange `drift` band wash out distant strata contrast, while props (`scene.fog`, cool blue-grey `0x9fc3d8`) attenuate differently from rock cliffs (warm orange `gorgeHaze` + 70% aerial veil).

---

## Source Inventory Audited

| File | Role |
|---|---|
| `src/levels/slickrockDivide.js` | Arena cap mesh, `buildButteCliff()`, `buildButteSkin()`, basin/river meshes, lighting rig, `scene.fog`, `SLICKROCK_FALL_Y`, Rapier colliders (off-limits), tier shadow config |
| `src/levels/slickrockArt.js` | `AERIAL_PERSPECTIVE`, `distantSilhouette()`, `createCartDust()`, `sandstoneTextureSet()`, `weather()` WebGL shader injection, landmarks, `innerEscarpment`, `farEastRim`, `farWestHorizon`, `laSalMesh`, sky dome, river current shader, instanced foliage/debris, `update()`, `applyQualityTier()` |
| `src/levels/slickrockRelief.js` | `buildCanyonRelief()` adaptive subdivision + erosion displacement + `bakeSun()` static vertex-color shadow baker |
| `src/levels/slickrockPreview.js` | `SLICKROCK_SUN_DIR`, `SLICKROCK_FOG_COLOR`, `SLICKROCK_FOG_DENSITY`, `SLICKROCK_AERIAL` |
| `src/levels/slickrockCacti.js` | Arena cacti visuals & textures (preserve as approved nearby scenery; colliders off-limits) |
| `src/webgpu/redRockSundialTsl.js` | WebGPU TSL parity builders: `evalCanyonAerialTsl()`, `createSlickrockCartDustTsl()`, `createSlickrockSkyTsl()`, `createSlickrockRockTsl()`, `createSlickrockAlpineTsl()`, `createSlickrockRiverTsl()` |
| `src/utils/qualityTiers.js` | Tier knob definitions (`skyExtras`, `dustMul`, `anisotropy`, `reflector`, `pixelRatioCap`) |

---

## Priority Study (All 8 Areas)

### 1. Distant Canyon Wall Geometry

#### Current State & Root Cause
- **`innerEscarpment`** (`slickrockArt.js:1808-1934`): 384 angular segments × 21 profile rows (`scarpProfile`). Gets **2× adaptive subdivision + geometric erosion + baked sun shadows** via `buildCanyonRelief()` (`slickrockRelief.js:3-151`).
- **`farEastRim`** (`slickrockArt.js:1945-1997`): 256 segments × 13 rows (11 `rimRadii` rows 292–410 m + 2 `desertProfile` rows at 464/497 m). **Skipped entirely** by `buildCanyonRelief()`.
- **`farWestHorizon`** (`slickrockArt.js:2036-2055`): 140 segments × 6 rows (420–504 m). **Skipped entirely** by `buildCanyonRelief()`.
- **Outer mesa ring** (`slickrockArt.js:2112-2126`): 11 mesas pulled inside `560 m` via similarity scaling, built with only `sides: 12` and 4 `distantSilhouette()` archetypes (`slickrockArt.js:84-137`).
- **Thin profiles:** Blade-fin cluster archetype (`kind % 4 === 1`) uses `stretchZ: 0.34 + rand() * 0.16`, which reads razor-thin edge-on from the driving camera.
- **Flat horizon gaps:** The sky dome's 3 procedural far mesas (`slickrockArt.js:1735-1752`, `redRockSundialTsl.js:376-393`) are masked by `abs(d.z) > 0.44` — looking East/West (`d.z ≈ 0`), they disappear completely, leaving a sharp terrain-to-sky cut.
- **Hard relief cutoff:** Even inside `buildCanyonRelief()`, subdivision halts past `range > 350` (`slickrockRelief.js:14`) and displacement fades to zero across `280–435 m` (`slickrockRelief.js:57`).

#### Recommended Fix
- Expand `farEastRim` / `farWestHorizon` **profile geometry** (no runtime tessellation cost):
  - Raise `farWestHorizon` from 6 → 12 rows matching `scarpProfile`'s Chinle talus → Wingate cliff → Kayenta bench rhythm.
  - Add 2–3 mid-profile spur breaks and notch offsets to `farEastRim` rows 7–10 so the skyline breaks asymmetrically instead of running as a continuous flat shelf.
- Upgrade `distantSilhouette()` (`slickrockArt.js:84-137`):
  - Clamp `stretchZ` floor to `>= 0.52` on archetypes 1–2 so silhouettes retain believable volume from flanking angles.
  - Bump outer mesa ring from `sides: 12` → `16` and add a 5th archetype (broad stepped amphitheater mesa with an asymmetric talus skirt) to break repetition.
- Extend `skyMat` procedural far-horizon ridge band gently across all azimuths (fading lower in the river corridors only) so East/West views never drop abruptly to empty sky.

#### Hooks & Parity
- `src/levels/slickrockArt.js`: `distantSilhouette()` (L84), `farEastRim` (L1945), `farWestHorizon` (L2036), outer mesa loop (L2112), `skyMat` fragment (L1735).
- `src/webgpu/redRockSundialTsl.js`: `createSlickrockSkyTsl()` (L376) — keep procedural mesa azimuth mask strictly identical to WebGL.
- `src/levels/slickrockRelief.js`: Leave `subdivide()` budget bounded (optional: extend displacement fade slightly to `310–460 m` only if measured startup build time stays <150 ms).

---

### 2. Geological Layering & Erosion

#### Current State & Root Cause
- Foreground rock is well-authored: `sandstoneTextureSet()` (`slickrockArt.js:295-471`) bakes a 1024² causal geological macro map (truncated cross-bedding, 7×7 polygonal joint fractures, caliche halos, tafoni pits, desert varnish) and a 256² quartz micro map, clamped to **matte roughness `0.76–0.99`** (`slickrockArt.js:1126`, `redRockSundialTsl.js:711`). **No glossy plastic sandstone defect exists** — preserve this clamp.
- **The exact shader gap:** `innerScarpMat` passes `{ normalScale: 1.25, hasTalus: true }` (`slickrockArt.js:1806`), whereas **`scarpMat`** (shared by `farEastRim` and `farWestHorizon`) passes `{ normalScale: 1.25 }` **without `hasTalus: true`** (`slickrockArt.js:1802`).
  - Disabling `hasTalus` strips:
    - Resistant sunlit ledge lips (`sunEdge`)
    - Dark recessed bed undercuts (`undercut`)
    - Intersecting vertical joint fractures (`split`)
    - Talus toe normal blending (`talusRelief`)
  - Meanwhile, `formationMaterial` **does** have `hasTalus: true` + `hasMineralWash: true` (`slickrockArt.js:1166`).

#### Recommended Fix
- Enable a **`hasTalus: true`** (or distance-safe `farStrata: true`) path on `scarpMat` in both WebGL and WebGPU TSL.
  - Because `ledgePhase` and `jointUv` already use `fwidth()` anti-aliasing (`slickrockArt.js:972-990`, `redRockSundialTsl.js:542-563`), fine sub-pixel cracks naturally fade out at distance while broader **Navajo/Wingate sedimentary benches (`shelf`/`shale`, 23 m period)** remain crisp and shaded consistently with near walls.
- Raise far-wall roughness floor slightly (`0.82–0.99` when `camDist > 160 m`) so distant sun-facing Wingate scarps read dry and powdery rather than showing subtle grazing specular bands.
- Add mild vertex-colored iron-oxide vs. pale Kayenta ledge banding directly onto `farEastRim` and `farWestHorizon` rows (aligned to world-Y `bed = 23 m` strata contacts) so geometric silhouettes and shader strata agree.

---

### 3. Distant Geometry Transitions

#### Current State & Root Cause
- **Seam 1 — Escarpment to Far East Rim:** `innerEscarpment` terminates around `r ≈ 205–259 m`. `farEastRim` starts at `r = 292 m`, `y = -147 m` (`slickrockArt.js:1945-1947`). Between them sits a flat 33 m strip of `basin` with no intermediate scree/alluvial fan transition.
- **Seam 2 — Far East Rim to `desertProfile`:** `farEastRim` climbs to `+9 m` at `410 m`, then `desertProfile` drops to `-8 m` (464 m) and `-29 m` (497 m) (`slickrockArt.js:1966-1968`), creating a thin ridge-line silhouette step rather than layered receding mesas.
- **Seam 3 — Inverted albedo ramp on `farEastRim`:** `rimColors` (`slickrockArt.js:1960`) manually darkens from `0xc48962` (luma 0.575) → `0x89482f` (luma 0.330) across 292–410 m to fake depth. Because the rock shader now applies real aerial perspective + sun lighting, pre-darkened vertex colors cause `farEastRim` to look anomalously **darker and muddier** than `innerEscarpment` and `westMesas` right next to it.
- **Seam 4 — `bakeSun()` cutoff:** `bakeSun()` (`slickrockRelief.js:93`) maps `1536×1536` depth across `670 m` (`±335 m`). Geometry straddling `265–415 m` blends out of baked shadow (`slickrockRelief.js:126`), creating a brightness seam across large formations.

#### Recommended Fix
- Normalize `farEastRim` `rimColors` back to the **same Wingate/Navajo palette** as `scarpProfile` (`0xc48962`–`0xd69669` range, modulated only by geological bed height, not radial distance). Let aerial perspective own distance separation exclusively.
- Feather `innerEscarpment` / `farEastRim` bases with a slightly wider buried apron (`y = BASIN_Y - 3` tapering into `sandCover` using the existing basin color match already implemented at `slickrockArt.js:1071-1075`).
- Step `desertProfile` heights gently upward behind `farEastRim` instead of dropping below it, or reposition the outer ridge rows so the distant horizon always recedes monotonically.

---

### 4. River-Side Canyon Views

#### Current State & Exact Failure Mode
Looking North (`-Z`) or South (`+Z`) down the river-side canyon corridor (both from the arena rim and during falls):
1. **`routeClearance()` carves a flat-bottomed trench straight to the world edge** (`slickrockArt.js:1837-1843`, `1922-1934`). To stop a folded cap-row curtain artifact, it lerps the **entire cliff stack** down to `BASIN_Y - 4` (`-144 m`).
2. Both `farEastRim` (`slickrockArt.js:1995`) and `desertProfile` (`slickrockArt.js:1978`) also apply `routeClearance()`, punching matching rectangular holes straight through the distant walls.
3. The **river ribbon** (`slickrockDivide.js:18, 391`) and **river road** (`slickrockArt.js:2356`) end at `z = ±650 m`, inside the `±660 m` basin mesh. Looking straight down the channel reveals an unframed, flattened corridor ending abruptly at the sky dome.
4. Note on fall sequence: Codex is testing `SLICKROCK_FALL_Y: -60.96 → -54.864 m`. **Do not modify `SLICKROCK_FALL_Y` or `buildButteCliff()` collision geometry.** Visual framing improvements must live outside the arena drop envelope (`r > 120 m`).

#### Recommended Framing Fix
- **Replace the straight-line corridor punch with an S-curve canyon bend:**
  - Keep `routeClearance()` open near the visible river/road (`|z| < 360 m`), **but** place 2 staggered flanking spur promontories per end (North around `z = -380…-500 m`, South around `z = +380…+500 m`) *offset to opposite banks* (outside `riverX`/`roadX` clearance).
  - Visually, the river and road appear to **disappear behind overlapping Wingate canyon walls** instead of running off a flat cliff-edge table!
- Narrow the `farEastRim` notch width (`padding = 0` → soft bank taper) so the far wall still rises behind the river bend.
- Add a riparian cottonwood cluster + distant low talus bench just beyond the river curve to anchor scale and hide the `±650 m` ribbon termination.

#### Hooks
- `src/levels/slickrockArt.js`: `routeClearance()` (L1837), `innerEscarpment` shoulder cutback (L1922-1934), `farEastRim` route notch (L1995), spur placement loop (L2060-2085).
- `src/levels/slickrockDivide.js`: **Read-only** for river centerline reference (`slickrockRiverX`, `slickrockRoadX`).

---

### 5. Subtle Background Heat Distortion (Why Wyatt Didn't See It!)

#### Root Cause Audit
| Check | WebGL (`slickrockArt.js`) | WebGPU TSL (`redRockSundialTsl.js`) | Verdict |
|---|---|---|---|
| **Tier gating** | `heat.set(t, reducedMotion \|\| lowTier ? 0 : 1)` (L3083) | Same `heat` uniform passed in (L398, L422) | **OFF** on Low (`skyExtras === false`); **ON** on Medium/High/High-Lite/Ultra |
| **Reduced motion** | `reducedMotion` forces `uHeat.y = 0` (L3083) | Same | Properly disabled under `prefers-reduced-motion: reduce` |
| **Vertex wobble amplitude** | `0.0012 * gl_Position.w * wave` (L817) | `0.0012 * clip.w * wave` (L429) | **Primary bug:** At 720p, `0.0012` NDC = **±0.43 px** (`±0.65 px` at 1080p) at ~0.135 Hz! Completely imperceptible in gameplay. |
| **TSL projection math bug** | Clip-space `gl_Position.y += offset` (L817) | Local-space `positionLocal.y += offset / proj[1][1]` (L431) | **Parity bug:** Dividing by `proj[1][1]` ignores camera pitch and world-space orientation; behaves slightly differently than WebGL clip-space shift. |
| **Fragment tint drift** | `mix(..., vec3(.97,.59,.32), drift*(.18+.06*sin(...)))` (L1110) | Same (L690) | Only ±6% orange tint oscillation, buried beneath the `0.70` aerial veil. Looks like static orange fog. |
| **Coverage** | `canyonWall` only (`!isCap && !isBasin && !isRoad`) | Same (L423) | Missing on basin floor, river horizon, and road where desert heat mirage physically originates. |

#### Recommended Fix (Stable Foreground, Visible Background!)
1. **Fix WebGPU TSL parity first:** If keeping a subtle vertex wave on far silhouettes, apply the offset in view/clip space or remove the `proj[1][1]` hack so WebGL and WebGPU match exactly.
2. **Replace vertex-only wobble with a subtle, high-frequency optical refraction feel on distant walls/horizons:**
   - **Foreground lock:** Strictly zero distortion for `dist < 95 m` (`smoothstep(95.0, 185.0, dist)`) so the arena cap, carts, cacti, and HUD stay **rock-solid** and never shimmer.
   - **Background optical mirage (Zero extra full-screen render pass option):** On `canyonWall` (and distant basin edge > 140 m), perturb the **macro strata UV sample coordinates** vertically/horizontally by a gentle two-octave rising convection wave (`sin(p.x * 0.14 + t * 2.1) * cos(p.y * 0.22 - t * 3.2)`) weighted by `heatMask = uHeat.y * smoothstep(95.0, 185.0, dist) * valleyHeatBand`.
     - **Why this reads immediately:** Fine rock ledges, fractures, and highlight edges shimmer cleanly *within* the distant cliff face (even on sparse triangles!) without tearing mesh seams or blurring the foreground.
     - Pair with a small silhouette clip-space ripple bumped from `0.0012` → `0.0028–0.0034` (~1.0–1.5 px at 720p, ~1.5–2.2 px at 1080p) at `2.2 rad/s` so distant flat horizon crests gently breathe.
   - **High/Ultra optional upgrade:** A half-res heat-mask strip pass (restricted to screen region behind distant depth > 110 m, clamped to `±1.5 px` UV warp) if Wyatt still wants true inter-object refraction over sky/rock edges after testing the zero-pass UV/clip upgrade.
3. **Reduced motion & Low tier:** Keep `uHeat.y = 0` on Low and `prefers-reduced-motion: reduce`.

---

### 6. Atmospheric Depth vs. Fog Analysis

#### Current Stacking (4 Separate Layers!)
1. **`scene.fog = FogExp2(0x9fc3d8, 0.0011)`** (`slickrockDivide.js:669`): Affects props/foliage/vehicles **only** (all rock/river/road/alpine materials set `fog = false`).
2. **`canyonAerialPerspective` optical scatter** (`slickrockArt.js:24-41`, `redRockSundialTsl.js:152-164`): `near = 65 m`, `linear = 0.00004`, `quad = 0.00058`, `dustBoost = 1.08`, cool `highHaze` `(0.49, 0.60, 0.70)` blended to warm `gorgeHaze` `(0.61, 0.42, 0.29)` below `y = -14 m`.
3. **70% Atmosphere-study veil** (`slickrockArt.js:45-50`, `redRockSundialTsl.js:169-174`): Adds another `layer * 0.70` mix toward warm-orange `(0.69, 0.42, 0.28)` in the valley (`valley = 1 - smoothstep(-75, 25, p.y)`).
4. **Fragment `drift` orange wash** (`slickrockArt.js:1109-1110`, `redRockSundialTsl.js:689-690`): Mixes an additional `18–24%` of `(0.97, 0.59, 0.32)` right onto `canyonWall` around `y = -18 m`.

#### Verdict: Current Fog Washes Out the Canyon
The combined `gorgeHaze` + `veil` + `drift` stack **over-oranges and compresses contrast** across the 115–400 m mid-far canyon walls — especially looking down into the river-side canyon where `valley` approaches `1.0`. Meanwhile, instanced junipers, cottonwoods, and boulders use **cool blue-grey `scene.fog`** against **warm orange rock haze**, breaking depth unity.

#### Recommended Alternative (Clear Aerial Perspective, No Over-Orange Grading)
- **Remove layer 4 (`drift` orange wash)** completely — let the rock's real iron-oxide pigment carry warmth and let heat shimmer be refractive, not orange smog.
- **Dial back `veil` warmth & valley opacity:** Shift `veil` from warm orange `(0.69, 0.42, 0.28)` toward neutral desert-dust blue-sand `(0.58, 0.56, 0.56)` in mid air and restrict warm dust bounce to deep gorge floor only (`y < -95 m`). Reduce veil multiplier from `0.70` → `0.38–0.45` so distant Wingate strata stay crisp and readable.
- **Keep `highHaze` cool cobalt-slate** (`0.49, 0.60, 0.70` → `0.35, 0.49, 0.64`) so red rock recedes into cool Moab sky air (classic complementary aerial perspective, avoids orange soup).
- **Reconcile prop fog:** Tune `SLICKROCK_FOG_COLOR` slightly warmer-neutral (`0xaec2cf`) and verify instanced boulders/cottonwoods match adjacent cliff luminance at 150–300 m.
- **Order of operations:** Fix distant wall geometry (Sections 1–3) **first**, then tune aerial veil opacity once real distant relief exists.

---

### 7. Visible Sun & Volumetric-Looking Sun Shafts

#### Current State
- A physical-sized solar disc (`0.53°`, warm core `vec3(1.35, 0.98, 0.55)`) **already exists** in `skyMat` (`slickrockArt.js:1730-1734`, `redRockSundialTsl.js:368-373`) along `SLICKROCK_SUN_DIR = normalize(-58, 56, 46)` (**elevation ~37.2°**).
- Because 37.2° sits fairly high above the typical chase camera horizon, players rarely see it directly during combat, and there are **zero sun shafts / crepuscular rays** cutting through canyon gaps.

#### Recommended Affordable Approach (No Heavy Ray-Marching!)
- **Merged Stylized Sun-Shaft Cards (1 draw call, WebGL + WebGPU TSL parity):**
  - Place 4–6 soft, tapered translucent quad beams aligned precisely to `-SLICKROCK_SUN_DIR`, anchored at iconic canyon gaps:
    1. **SE Natural Arch window** (`x = 150, z = -124`)
    2. **West gorge window** (between `westFinN` and `westFinS`, `x ≈ -93, z ≈ 0`)
    3. **River-side rim notch** (East / SE gorge opening)
    4. **Far SE wash gap** (`azimuth +0.68`)
  - Shader (`AdditiveBlending`, `depthWrite: false`, `toneMapped: true`):
    - Longitudinal soft falloff + radial cross-beam Gaussian + view-angle grazing fade (`abs(dot(normal, viewDir))`) so cards never expose hard flat edges when the camera orbits.
    - Subtle slow-drifting dust streak noise (`0.04–0.09` peak opacity — atmospheric, never blinding or bloom-blowing).
    - Respect existing `BLOOM` threshold so shafts glow gently without washing out carts (Rule 5).
- **Sun disc readability:** Slightly widen the inner Mie aureole (`pow(sunDot, 90.0)` → `0.14` to `0.20`) so the sun's warm direction reads subtly on the canyon skyline even when the disc sits just above the top frustum edge.
- **Keep `SLICKROCK_SUN_DIR` unchanged** so baked `bakeSun()` shadows, `sunKey`, and river glint stay 100% locked together.
- **Tier & Reduced Motion:**
  - **Low:** Off.
  - **Medium:** 3 primary gap shafts, static (no noise drift).
  - **High / High-Lite / Ultra:** Full 5–6 gap shafts with slow dust-mote drift (drift frozen if `prefers-reduced-motion: reduce`).

---

### 8. Near-to-Distant Rock Material Cohesion

| Property | Near (`cap` / `butteCliff`) | Mid (`innerEscarpment` / `formations`) | Far (`farEastRim` / `farWestHorizon`) | Gap & Cohesion Fix |
|---|---|---|---|---|
| **Geometric relief** | `buildButteSkin()` flutes + meso + joints | `buildCanyonRelief()` 2× subdiv + erosion | None (6–13 raw rows) | Add rows + notches to far rings |
| **Baked sun shadow** | Real-time `sunKey` shadow map | `bakeSun()` inside ±335 m | Fades out 265–415 m | Align albedo & soft vertex-normal sun term |
| **Shader `hasTalus`** | `isTower` enables `hasTalus` | `hasTalus: true` | **FALSE** on `scarpMat`! | Enable `hasTalus` (with existing `fwidth` AA) on `scarpMat` |
| **Albedo / tint** | `0xe6b58f` + vertex strata | `scarpProfile` Wingate/Navajo | **Darkened `rimColors`** (`0xc48962→0x89482f`) | Normalize `rimColors` to Wingate/Navajo; let aerial own depth |
| **Roughness** | `0.76–0.99` (matte sandstone) | `0.76–0.99` | `0.76–0.99` | Keep matte; floor far walls at `0.82` |
| **Strata frequency** | `p.y * 0.155` + `microFade` (≤70 m) | `p.y * 0.155` + `bed = 23 m` | Same high freq + no `bed` lip | Let `outcropUv` regional warp break horizontal uniformity |
| **Fog / haze** | `canyonAerialPerspective` | Same + orange `drift` | Same + orange `drift` + 70% veil | Remove `drift`; unify veil opacity & cool cobalt high haze |

---

## Tier Scaling & GPU Budget Matrix

| Effect | Low (`skyExtras: false`) | Medium (`dustMul: 0.5`) | High / High-Lite (`dustMul: 1`) | Ultra (WebGPU TSL) |
|---|---|---|---|---|
| **Cart wheel dust + rock chips (PRESERVED)** | Active (`0.45` clamp) | Active (`0.50`) | Active (`1.00`) | Active (`1.00`, instanced quad TSL) |
| **Far canyon wall rows + normalized `rimColors`** | Yes (static vertex cost) | Yes | Yes | Yes |
| **`scarpMat` `hasTalus` (AA'd ledges/fissures)** | Optional / off (`fwidth` safe) | Yes | Yes | Yes |
| **River-side S-curve framing spurs** | Yes (merged into `formations`) | Yes | Yes | Yes |
| **Heat shimmer (UV convection + clip wave)** | **OFF** | Subtle (50% amp) | Full (100% amp) | Full (TSL parity fixed) |
| **Clear aerial perspective (no orange `drift`)** | Yes (cheaper than current!) | Yes | Yes | Yes |
| **Gap sun-shaft cards (1 merged draw)** | **OFF** | 3 static beams | 5–6 animated beams | 5–6 animated beams (TSL) |
| **Reduced motion (`prefers-reduced-motion`)** | Heat OFF, dust OFF, shafts OFF/static | Heat OFF, dust OFF, shafts static | Heat OFF, dust OFF, shafts static | Heat OFF, dust OFF, shafts static |

**Net GPU cost estimate:** Near-zero or **negative** fragment delta on the rock pass (removing the orange `drift` band offsets enabling AA'd `hasTalus` on far rings), plus **1 additive draw call** for sun shafts and **0 extra render targets** for the initial UV/clip heat-shimmer upgrade.

---

## Preserved Approved Elements

- **Cart wheel dust puffs** (`createCartDust`, `slickrockArt.js:146-288`, `redRockSundialTsl.js:194-243`) and **skid rock chips** (`slickrock-rock-chips`).
- **Nearby canyon scenery & arena cacti** (`slickrockCacti.js`), including hit wobbles and Rule 1 procedural maps.
- **Highline walker, BASE jumpers, river rafters, rock-crawler jeeps, circling hawks/ravens.**
- **Matte sandstone roughness clamp** (`>= 0.76`) and **color-palette discipline** (no pure neon/orange soup).
- **Codex-owned physics:** `SLICKROCK_FALL_Y` reduction (`-60.96 → -54.864 m`) and all Rapier collision shapes (`floor`, `cliffData.geometry`, `cacti`).

---

## Before / After Driving-Camera Capture Plan

Capture **identical camera poses** on both **WebGL High** and **WebGPU Ultra** (plus **Low** spot-check for material cohesion and **reduced-motion** spot-check confirming heat shimmer stops and foreground stays crisp). Save captures with build ID, renderer, tier, and camera coordinates.

| # | Shot Name | Framing / Purpose | Key Pass/Fail Check |
|---|---|---|---|
| 1 | **Driving Chase — Center Looking East (La Sal & River Gap)** | Standard chase cam (`y ≈ 3–4 m`) looking across cap toward river canyon & La Sal peaks | Near-to-far wall material cohesion, normalized `farEastRim` brightness, no over-orange wash |
| 2 | **Driving Chase — North River-Side Canyon Lookdown** | Positioned near NE/N rim looking down `-Z` along `slickrockRiverX` | Overlapping S-curve canyon framing spurs hide straight trench & river cutoff |
| 3 | **Driving Chase — South River-Side Canyon Lookdown** | Positioned near SE/S rim looking down `+Z` along `slickrockRiverX` | Matching layered bend depth; cottonwoods/boulders match cliff aerial haze |
| 4 | **SE Arch Window & Sun-Shaft Angle** | Looking toward `x=150, z=-124` arch span | Stylized sun shafts softly frame the gap with zero hard card edges or bloom blowout |
| 5 | **West Gorge Window (`westFinN` / `westFinS`)** | Looking west across highline & distant mesas | Silhouette thickness (`stretchZ`), `farWestHorizon` layering, zero sky cutoff seam |
| 6 | **Heat Shimmer Temporal Pair (t=0s vs t=1.2s, cropped)** | Static chase cam aimed at 150–300 m cliff wall, High vs Ultra vs Reduced Motion | Background ledges/crests visibly breathe (~1–2 px feel); foreground cap/cart/cacti pixel-identical; zero motion when reduced motion enabled |
| 7 | **Fall-Camera Glance (Post-Codex `SLICKROCK_FALL_Y`)** | Looking outward/downward during a knockoff toward the river canyon | Verify river-side framing and cliff strata remain cohesive down to `-54.864 m` |

---

## Recommended Next Implementation Step

Execute as a **focused, reversible Wave 1 presentation pass** (strictly visual, zero physics edits, touching only `slickrockArt.js`, `slickrockPreview.js`, and `redRockSundialTsl.js` for 1:1 WebGL + WebGPU TSL parity):

1. **Fix heat shimmer visibility + TSL parity** (Section 5: clip-space parity + rising convection UV ripple gated strictly beyond `95 m`, keeping foreground locked).
2. **Clean up atmospheric depth** (Section 6: remove orange `drift` band, dial `veil` from `0.70` → `~0.42` with cooler cobalt-slate balance, align prop fog).
3. **Close the near-to-far material gap** (Sections 2–3: enable AA'd `hasTalus` on `scarpMat`, normalize `rimColors`, widen `farWestHorizon` rows and `distantSilhouette` `stretchZ`).
4. **Add S-curve river-side canyon framing spurs** (Section 4: outside `routeClearance()` / river / road).
5. **Follow with Wave 2:** Add the 1-draw merged **sun-shaft gap cards** (Section 7) after Wyatt reviews the clearer geometry & aerial perspective captures.
