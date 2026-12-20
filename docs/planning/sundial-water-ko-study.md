# Sundial Station Water Knockout VFX Study

> **Scope:** Design & implementation study for the **7-beat Sundial Station water knockout sequence** (responding to [playtest-BQdKtMNs.md](playtest-BQdKtMNs.md) item 26 and fix-list item 13).
> **Worktree:** `C:/Users/wyatt/cart-rave-gemini-presentation` (branch `gemini/post-playtest-presentation`).
> **Status:** Read-only audit complete. Prototype **not yet implemented** in `src/`.

---

## 1. Executive Summary & Root Cause

In [playtest-BQdKtMNs.md](playtest-BQdKtMNs.md) (item 26), Wyatt reported:

> *"Wyatt sees cart parts explode downward into the water. Try sending parts upward and outward at impact so the breakup is visible above the splash on every water knockout. Check from the fall camera that the spray does not hide the parts."*

Auditing `src/cartShatter.js`, `src/effects/waterDeathFx.js`, `src/levels/zanzibarPlatform.js`, `src/camera.js`, and `src/webgpu/redRockSundialTsl.js` reveals **four compounding root causes** — three in `cartShatter.js` / `zanzibarPlatform.js` timing and one in visual occlusion:

1. **Parts spawn ~4 m *below* the opaque ocean plane (`WATER_Y = -6.0` vs `yThreshold = -10.0`).**
   - `zanzibarPlatform.js:150` places the **opaque** ocean plane at `WATER_Y = -6.0` (with the explicit comment: *"carts sink ~4 m before the global -10 fall respawn"*).
   - `src/config.js:382` sets the global `fall.yThreshold = -10` (and `zanzibarPlatform.js` does not override it).
   - At KO time, `triggerCartShatter()` (`cartShatter.js:1367–1488`) clamps **only** the `explosionOrigin` (plasma core, shockwaves, sparks) to `waterY + 0.08 = -5.92`, and fires `spawnWaterDeathBurst()` at the waterline.
   - **It never clamps the detached cart parts' spawn positions.** Each part is reparented at its current submerged `worldPos` (`y ≈ -10.0` m, **4 meters underwater**). Because the ocean is opaque, parts are completely invisible beneath the water at frame 0 — they look like they vanished downward.
2. **Weak upward launch velocity (`SHATTER_UPWARD_BIAS = 2.0` m/s vs `SHATTER_GRAVITY = 14.0` m/s²).**
   - At `cartShatter.js:34–38`, detached cart parts receive:
     ```js
     vy = SHATTER_UPWARD_BIAS + Math.random() * 1.5; // 2.0 – 3.5 m/s
     ```
   - Peak vertical rise from spawn is only:
     $$\Delta y_{\text{max}} = \frac{v_y^2}{2g} = \frac{2.0^2}{28} \text{ to } \frac{3.5^2}{28} \approx 0.14\text{ m to } 0.44\text{ m}$$
   - Even if spawned at the waterline, parts would barely clear the wave crests (amplitude up to ~0.5 m from swells in `redRockSundialTsl.js:959`). Spawned at `y = -10`, their maximum apex is **`y ≈ -9.56` m** — still **3.56 m underwater**!
   - Meanwhile, the cart's downward fall momentum is not cancelled on entry, and if a visual part were above water, `updateShatterEffect` gives zero waterline bounce/secondary splash when parts fall back to `y = -6.0`.
3. **Shatter parts exclude `themedBasket` / signature cargo subtrees.**
   - `cartShatter.js:1383–1391` explicitly prunes `cargoBay`, `cargoSupport`, `themedBasket`, `themedBasketBase`, `isThemedBasket`, `isCupActor`, and `isCargoSupport` from shatter traversal.
   - That keeps collectible bags/scoring separate (good!), **but** on a water knockout, signature character basket props do not get a dedicated visual-only burst through the splash unless `triggerThemedBasketSpill()` (`basketVisuals.js:1255`) is explicitly invoked on KO.
4. **Waterline occlusion from additive geyser plumes & explosion bloom right in the fall camera sightline.**
   - `spawnWaterDeathBurst()` (`waterDeathFx.js:1541–1940`) spawns:
     - A tall **opaque-feeling aerated geyser column** (`geyser.scale.y` up to `3.2` m, `uOpacity = 0.94`) right at `(x, waterY, z)`
     - 6 additive vertical spray sprites (`peakH = 2.2 – 3.8` m)
     - A `9.5`-scale additive bloom flash (`opacity = 0.98`) + `explosion.coreMesh` (`scale 2.65`) + `flash` starburst (`scale 4.8`) **all stacked at the exact same center point**
   - From the Sundial fall camera (`camera.js:288–308`, looking down at `targetY = max(waterY, p.y) - 0.35 = -6.35` from `height = 6.5` m above water, `distance = 8` m), that dense vertical column sits directly over the cart's footprint and obscures any low-flying debris.

### Verification Evidence (Source Audit)

| Fact | File & Line | Current Value |
|---|---|---|
| Sundial ocean plane Y | `src/levels/zanzibarPlatform.js:150` | `WATER_Y = -6.0` m |
| Sundial fall respawn Y | `src/config.js:382` (no override in `zanzibarPlatform.js`) | `yThreshold = -10.0` m (4 m submerged!) |
| Shatter explosion clamp | `src/cartShatter.js:1484–1488` | Clamps `explosionOrigin` to `waterY + 0.08`, **not** `part.mesh.position` |
| Shatter upward bias | `src/cartShatter.js:37` | `SHATTER_UPWARD_BIAS = 2.0` m/s (`+0..1.5` random) |
| Shatter gravity | `src/cartShatter.js:34` | `SHATTER_GRAVITY = 14.0` m/s² |
| Shatter horizontal speed | `src/cartShatter.js:35–36` | `2.5 – 6.5` m/s |
| Shatter duration | `src/cartShatter.js:39` | `SHATTER_DURATION_MS = 1200` ms |
| Excluded basket nodes | `src/cartShatter.js:1383–1391` | Prunes `themedBasket`, `themedBasketBase`, `cargoBay`, `cargoSupport` |
| Entry splash trigger | `src/effects/waterDeathFx.js:2067` | Crossing `waterY = -6.0` downward (`vy > 2.5`) |
| Fall camera target | `src/camera.js:288–308` | `targetY = max(waterY, p.y)`, `aim.y = targetY - 0.35`, `height = 6.5`, `dist = 8` |
| Death camera hold | `src/camera.js:659–700` | Holds `lookTarget.y = max(y, waterY)` then lifts after `0.34..0.94s` (`quiet: 0.18..0.94s`) |
| Sun key vs disc | `src/levels/zanzibarPlatform.js:194–201`, [art-direction.md](../reference/art-direction.md) | Key `9.93°` (`SUN_KEY_DISTANCE = 80`, `SUN_HEIGHT = 14`), disc `1.87°` |
| Ocean ripple slots | `src/effects/waterDeathFx.js:518`, `src/webgpu/redRockSundialTsl.js:948–951` | 4-slot `uRipple0..3` (already integrated in both WebGL & WebGPU TSL!) |
| Quarks KO status | `src/effects/quarksKo.js:15, 25, 97` | Gated strictly to `classicRecord` — not used on Sundial today |

---

## 2. Current Water & KO Architecture Map

- **Ocean surface (`zanzibarPlatform.js` + `redRockSundialTsl.js`):**
  - Opaque `MeshPhysicalMaterial` (WebGL) / `MeshPhysicalNodeMaterial` (WebGPU via `createSundialOceanTsl`).
  - Vertex swell displacement up to `±0.50` m (`0.31 + 0.19`) damped smoothly between `r = 52..102` m.
  - 4-slot normal impact ripples already wired identically via `waterRippleUniforms` (WebGL `onBeforeCompile` in `waterDeathFx.js:559–720` and TSL `uRipple0..3` in `redRockSundialTsl.js:1014–1029`).
- **Entry splash (`waterDeathFx.js:1094–1529`):**
  - Fires immediately when `bodyY` crosses `WATER_Y = -6.0`.
  - Spawns: 1–4 concentric foam rings, contact mist disc, 3–5 vertical additive spray sprites, 3–6 mist sprites, 14–44 velocity-aligned `InstancedMesh` water-streak droplets (with single waterline bounce), 0–24 fine mist points, sculpted `LatheGeometry` flared splash crown (`_splashCrownGeo`, `createWaterPlumeTsl(..., mode=0)`), 2–5 surface foam chunks.
- **Underwater detonation burst (`waterDeathFx.js:1541–1940`):**
  - Fires **later**, when `cart.y` reaches `yThreshold = -10.0`.
  - Spawns: neon-warm bloom disc, residual heat disc, 1–3 additive shock rings, tall `LatheGeometry` geyser column (`mode=1`), 3–6 additive spray plumes, delayed foam boil ring + sprites, bubble churn `Points`, 12–28 neon/foam `InstancedMesh` spray arcs, steam sprites, and 2 white foam cascade rings.
- **Program warmup & pooling (`waterDeathFx.js:2092–2148`, `cartShatter.js:1945–2059`):**
  - Both modules keep invisible warmup groups anchored at `(0, -500, 0)` so shaders stay compiled.
  - Currently `waterDeathFx.js` allocates new `Group`/`Material`/`InstancedMesh`/`Points` per event and disposes them on teardown (hard-capped at `MAX_ACTIVE_EFFECTS = 16`).

---

## 3. Target Design: 7-Beat Sundial Water Knockout Sequence

**Core artistic shift:** Replace the delayed "submerged depth-charge geyser that hides the cart" with an **open, legible surface hydro-shatter** where the cart breaks *outward and upward through a hollow crown of backlit sunset spray*.

Timeline anchored at `t = 0.00s` = **waterline impact** (`y = WATER_Y = -6.0`). Note that **scoring & respawn timing stay completely unchanged** — see §7 Codex Integration Contract.

| Beat | Window | Visual Action | Camera / Silhouette Read |
|---|---|---|---|
| **1. Approach** | `t = -0.35..0.00s` | Pre-impact anticipation: tight cool-teal + sunset-amber wake ring begins pulling toward the entry point as cart passes `y = WATER_Y + 3.0 → 0.0`. Contact shadow stays centered (per D-SUNDIAL-SHADOW-1, no sun offset) and subtly tightens its alpha down to 0 right at the waterline. Weak air-drag streak off wheels. | Player reads the exact entry spot *before* the splash hits. |
| **2. Strong Impact** | `t = 0.00..0.18s` | Crisp impact splash at `(x, WATER_Y, z)`: wide **hollow flared water crown** (outer rim `r = 1.6 → 3.4` m, **low center void** so debris is never masked), fast directional spray fan angled outward `35°–65°` (not vertical pillar!), 1st ocean normal ripple (`strength 1.15`), and a brief horizontal foam ring + subtle golden-hour rim flash tinted with **20–30% cart neon**. | Open V-shaped crown frames the center; cart impact feels heavy and immediate. |
| **3. Upward & Outward Explosion** | `t = 0.06..0.38s` | Cart breakup bursts **upward and outward *through* the open crown**: large hero parts launch cleanly above `WATER_Y` (`vy = 7.5–10.5` m/s, `vHoriz = 3.5–7.5` m/s, apex `y ≈ -2.1` to `-4.0` m, i.e., **+2.0 to +4.0 m above the ocean!**). Any signature character basket props burst in a slightly higher, lighter arc (`vy = 8.5–11.5` m/s) with distinct silhouettes. Keep plasma/bloom flash *below* parts (`y = WATER_Y + 0.08`, lower opacity `0.55`, shorter `160 ms`) so bright white never blows out silhouettes. | Every piece pops cleanly *outside* and *above* the spray cone against the dark-blue/orange dusk water and horizon. |
| **4. Readable Hero Pieces** | `t = 0.25..0.75s` | Larger parts (chassis frame, wire basket side, wheels, visor/glasses trim) hang near apex in crisp tumbling arcs, **backlit by the 9.93° golden-hour key** with dark weathered silhouettes reading against the warm horizon. Reflected cart neon glances off the wet underside of parts and nearby spray rim. | Satisfies [art-direction.md](../reference/art-direction.md) Rule 4 (silhouette) & Rule 5 (contrast against background). |
| **5. Debris & Droplet Scatter** | `t = 0.12..0.85s` | Fine metal scrap bars, broken neon rods, and **directional teardrop droplet fans** fan out *wider and lower* than the hero parts (`elev 20°–50°`, velocity-aligned `InstancedMesh` streaks). Fine golden backlit **mist** drifts downwind (`+0.94, -0.48` matching Sundial's `createStationDustTsl` breeze vector) without creating a central fog wall. | Layer separation: big dark parts on top, crisp neon/amber droplets mid-band, soft mist downwind. |
| **6. Fallback & Secondary Splashes** | `t = 0.70..1.45s` | As each **large hero piece** crosses back downward through `WATER_Y + 0.15`: spawn a **small, sharp secondary splash** (mini foam ring `r = 0.4 → 1.4` m, 6–10 mini upward droplets, tiny normal ripple impulse on the shared ocean slots when budget allows, soft micro-plop SFX variation). Parts sink rapidly below `WATER_Y` with damped alpha/fade or clip cleanly under the opaque ocean. | Visually closes the ballistic arc — the ocean *receives* the cart's pieces instead of them popping out mid-air. |
| **7. Natural Dissipation** | `t = 1.00..2.80s` | Expanding lacy **foam rings** (`r → 9.5` m) break into drifting irregular sea-foam patches pushed by the Sundial breeze. Ocean normal ripples decay exponentially (`exp(-age * 0.72)`). Fine mist thins cleanly to zero. Zero lingering neon haze over the arena edge. | Calm, believable golden-hour wake that matches Sundial's shoreline foam language. |

---

## 4. VFX Layer Breakdown & Golden-Hour Material Math

### 4.1 Keeping Center Sightline Clear (Anti-Occlusion Design)
The biggest visual upgrade comes from **spatial separation** rather than raw particle count:

- **Hollow crown over solid geyser:** Use `_splashCrownGeo` (`mode=0`, flared rim) with inner base radius expanded (`0.46 → 0.85` m) and height capped at **`1.4 – 1.9` m** (vs current `3.2` m geyser). Suppress the tall central `geyser` mesh on Sundial KO when hero debris is active, or swap it to a low churning boil (`height ≤ 0.9` m) that sits *underneath* the rising parts.
- **Additive budget cap:** Sundial's golden-hour plate is dark (`median luma 6.54`) with display bloom (`BLOOM_DISPLAY_SUNDIAL: 0.215 / 0.54 / 0.68 / 0.025`). Heavy stacked additive sprites clip straight to pure white and erase dark flying cart silhouettes.
  - Switch **outer spray & mist** to `NormalBlending` (sunlit cream `#fff0db` lit side, cool slate-blue `#6e8aa6` shadow side) — keeps crisp value contrast and lets dark tumbling parts read cleanly in front of or behind spray.
  - Reserve `AdditiveBlending` **only** for:
    1. Thin crisp backlit rim on droplet tips
    2. Brief `120 ms` waterline impact flash
    3. Subtle **reflected cart neon** tint (`25–35%` mix into water rim & spray base)

### 4.2 Reflected Cart Neon in Spray
Instead of a huge neon plasma sphere floating over the ocean:
- Sample the victim's `neonHex` (already brand-aligned via `CART_COLORS` / `shared/palette.js`) and blend it into:
  - `uRimColor` of the crown shader (`lerp(_sunsetRim, neonColor, 0.35)` — warm sunset outside, vivid player neon inside the spray curl).
  - The 1st expanding water ripple overlay (`opacity` modest `0.45`, decaying faster than white foam).
  - Droplet streak colors (`30%` neon-lit underside near `y = WATER_Y .. WATER_Y + 1.5`, fading to sunlit cream/amber at apex).
- Respects Sundial's **golden-hour mood** — reads as colored neon *reflecting through seawater*, never like an off-brand laser explosion.

### 4.3 Secondary Splashes (When Big Parts Land)
- Track up to **6 largest hero parts** per KO (`radius / bounding-box volume` sorted at shatter time, or flagged `isHeroPart: true` — e.g. basket frame, base chassis, 4 wheels).
- When a hero part crosses `part.mesh.position.y < WATER_Y + 0.1` while `part.vel.y < -1.5`:
  - Mark `part._waterReentryDone = true` (fires at most once per part).
  - Spawn a pooled **mini-splash** (zero new materials/geometries): 1 horizontal foam ring (`scale 0.45 → 1.55`, `life 0.65s`), 1 tiny vertical plume (`height 0.55–0.95` m), and 6–8 teardrop droplets (`vy = 2.8–4.8` m/s).
  - Optionally push a gentle `0.28` strength ripple into the ocean's 4-slot ring buffer *only* if fewer than 2 primary KO ripples are currently live (prevents starving new cart impacts).

### 4.4 Directional Spray Fans & Drifting Mist
- Replace uniform spherical bursts with **biased asymmetric fans** matching the cart's horizontal entry velocity `(vx, vz)` when available:
  - Forward bow-wave fan (`±55°` along impact vector, slightly lower elevation `25°–45°`, faster speed).
  - Rear curtain fan (higher elevation `45°–68°`, slightly slower).
- Drift lingering mist and foam chunks along Sundial's wind direction `(0.94, 0, -0.48)` from `redRockSundialTsl.js:1405` so the KO belongs to the same atmosphere as the airborne golden dust.

---

## 5. Character-Specific Basket Debris Integration

Per [playtest-BQdKtMNs.md](playtest-BQdKtMNs.md) fix-list item 13 (*CAMP-02 · Character cargo*):
- Keep `cartShatter.js:1383–1391`'s exclusion of `cargoBay`, `cargoSupport`, and `themedBasket` intact so collectible bags, physics, and scoring remain completely untouched.
- On a Sundial water knockout, fire **both**:
  1. The cart structural breakup (chassis, wire sides, handle, wheels, face trim — launched upward/outward through the crown).
  2. Visual-only signature basket prop debris via the existing `triggerThemedBasketSpill()` (`src/effects/basketVisuals.js:1255`) using the cart's `basketId`, current `fillLevel` (visual only), and **upward-biased velocity** (`vel.y = 8.0–11.5` m/s) so signature props scatter legibly above the splash.
- **Safety rules:**
  - Zero Rapier bodies, zero network messages, zero changes to `score` / `cargo` counts.
  - Respawn still runs `cleanupShatter()` + restores basket visibility cleanly.
  - If a signature prop is one of the hero basket silhouettes, it may also trigger a tiny secondary splash when falling back through `WATER_Y`.

---

## 6. Fall Camera Framing & Readability

Examining `src/camera.js:273–308` (`frameFall`) and `src/camera.js:649–700` (`beginDeathCamera` / `updateDeathCamera`):

- **Current fall camera:**
  - Sits `distance = 8` m back (`5` m steady/reduced-motion), `height = 6.5` m above `targetY = max(waterY, p.y)` (`= -6.0` at water entry), looking at `aim.y = targetY - 0.35` (`= -6.35`).
  - Depression angle onto the impact center:
    $$\theta = \arctan\left(\frac{6.5 + 0.35}{8}\right) \approx 40.6^\circ$$
- **What happens to debris visibility from this exact angle:**
  - With the proposed launch (`vy = 7.5–10.5` m/s, `g = 14` m/s²), hero part apex is **`+2.0` to `+4.0` m above `WATER_Y`** (`y = -4.0` to `-2.0`).
  - Because `aim.y` currently sits at `-6.35`, parts rising `+3.5` m above the waterline travel **up through the upper third of the frame**, clearly separated from the white foam ring below them.
  - **Recommended camera polish (optional follow-up, coordinate with Codex):** Slightly lift `aim.y` by `+0.5..+0.9` m during the burst (`t = 0.05..0.55s`) *or* keep `aim.y = targetY + 0.4` so the upper apex of the flying basket and wheels never clips the top edge of the viewport on `16:9` or ultrawide. Keep `steady` / `reduced-motion` pitch static (no extra bob or whip).
- **Anti-clipping near camera:**
  - `cartShatter.js:1549` already fades explosion light smoothly from `0.75 m` to `6.0 m` camera distance (`smoothstep(distance, 0.75, 6)`). Keep that exact fade on the water impact flash and mist sprites so if a part or mist cloud drifts close to the boom, it never whites out the screen.

---

## 7. Cross-Renderer Compatibility, Quality Tiers, Accessibility & Pooling

### 7.1 WebGL & WebGPU TSL Compatibility
- Both renderers already share the **exact same uniform contract** on `waterDeathFx.js` materials:
  - `createWaterPlumeTsl` (`src/webgpu/redRockSundialTsl.js:1170`) mirrors `WATER_PLUME_VERTEX_SHADER` / `WATER_PLUME_FRAGMENT_SHADER` (`waterDeathFx.js:419–512`).
  - `createWaterRippleOverlayTsl` (`redRockSundialTsl.js:1253`) mirrors `makeRippleOverlayMaterial` (`waterDeathFx.js:840–930`).
  - `createSundialOceanTsl` (`redRockSundialTsl.js:924`) already integrates `uRipple0..3`, `uRippleTime`, and `uAmbientCaustic`.
- **New/changed shader knobs** (keep identical uniform names across both GLSL and TSL, **zero new shader programs**):
  - `uCrownVoid` (optional uniform to widen the hollow center rim on entry crown)
  - `uNeonTint` / `uRimColor` (already exists as uniform — zero compile change!)
  - `uNormalBlend` mode: swap spray sprite material blend mode cleanly (standard Three.js material property; update warmup anchor to include one `NormalBlending` spray sprite).
- **NaN safety:** Guard every `pow(max(x, 1e-5), k)` and `length > 1e-4` normalization in both GLSL and TSL (critical on WebGPU HDR bloom).

### 7.2 Quality Tier Scaling

| Feature | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Water crown 3D mesh | Simple low-poly / off | Hollow flared crown | Hollow flared crown (full froth) | Hollow flared crown (full froth + fine rim) |
| Expanding foam rings | 1 ring | 2 rings | 4 rings | 4 rings + lacy drift breakup |
| Ocean normal ripples | 0 (`uAmbientCaustic = 0`) | 2 slots (`0.45`) | 4 slots (`0.85`) | 4 slots (`0.85`) + sharper glint |
| Velocity-aligned droplets | 12 | 22 | 38 | 56 |
| Fine downwind mist points | 0 | 10 | 20 | 32 |
| Secondary part-land splashes | 0 | Max 2 hero parts | Max 4 hero parts | Max 6 hero parts |
| Reflected cart neon rim | Subtle tint only | Enabled | Enabled | Enabled + dynamic sheen on wet foam |

### 7.3 Reduced Motion & Impact Flashes Off
- **`prefers-reduced-motion: reduce` (or Steady Camera):**
  - Keep **physical legibility** of cart parts rising above water (no abrupt disappearance), **but** disable camera pitch kick, fast radial mist whip, and high-frequency sparkle flicker. Use a calmer, cleaner crown + steady expanding foam ring.
- **`impactFlashesEnabled === false`:**
  - Set impact flash/bloom discs, starburst opacity, and peak neon flash multiplier to **`0`**, matching `cartShatter.js:1550`. Keep white aerated water crown, droplets, and foam rings fully visible so the water KO remains crisp with zero strobing.

### 7.4 Resource Pooling, Disposal & Zero Per-Frame Allocations
Current `waterDeathFx.js` allocates fresh `THREE.Group`, `Material`, `InstancedMesh`, and `BufferGeometry` per splash/burst and disposes them after `1.4s`. For the upgraded 7-beat sequence (especially with up to 6 secondary splashes per KO and 4 simultaneous KOs):
- **Pool fixed-capacity structures** at `setWaterDeathEnvironment()` init:
  - `MAX_PRIMARY_KO_FX = 4` (one per cart slot)
  - `MAX_SECONDARY_SPLASHES = 16` (pooled ring + mini-droplet slice in a single shared `InstancedMesh`!)
  - Single shared `InstancedMesh` for droplets across active splashes (reused matrices/colors, zero per-KO GPU buffer create/delete)
- **Zero per-frame allocations:** Reuse module-level scratch math (`_arcPos`, `_arcScale`, `_arcQuat`, `_arcDir`, `_arcMat`, `_arcCol`, `_upAxis`) as `waterDeathFx.js:401–408` already does; pre-allocate typed arrays for particle velocities/ages inside each pool slot.
- **Clean disposal:** Release pool geometries/materials/textures once in `setWaterDeathEnvironment(null)` on level teardown. Update `installWaterFxProgramWarmup(scene)` so no shader ever recompiles mid-match.

---

## 8. Codex Integration Contract

To prevent merge conflicts and protect physics/scoring invariants, split ownership cleanly:

| Area | Owner | Files | Contract |
|---|---|---|---|
| **Water KO VFX & shaders** (crown, spray fans, foam, mist, secondary splash visuals, WebGL + TSL parity, pooling, warmup) | **Gemini** | `src/effects/waterDeathFx.js`, `src/webgpu/redRockSundialTsl.js` (water plume/ripple/ocean uniforms only) | Exposes clean visual triggers: `spawnWaterEntryCrown(x, z, vx, vz, neonHex, intensity)` and `spawnWaterReentrySplash(x, z, scale, neonHex)`. Purely client-local visual state. Zero physics, zero network, zero scoring mutations. |
| **Physical shatter spawn, upward/outward velocities, KO timing & `yThreshold`** | **Codex** | `src/cartShatter.js`, `src/levels/zanzibarPlatform.js`, `src/orchestration/*` | Decides *when* the cart shatters (recommended: trigger visual breakup at `WATER_Y` entry while keeping respawn timer & scoring unchanged, OR clamp `part.mesh.position.y >= waterY + 0.15` when shattering at `yThreshold`). Supplies hero-part list + initial upward/outward impulse (`vy ≈ 7.5–10.5` m/s) and calls `spawnWaterReentrySplash()` when a hero part crosses downward through `WATER_Y`. |
| **Signature character basket debris** | **Codex** (visual call) / **Gemini** (art/timing tuning) | `src/effects/basketVisuals.js`, `src/cartShatter.js` | Keep `themedBasket` excluded from structural shatter. Invoke `triggerThemedBasketSpill()` at waterline impact with upward-biased velocity. Never mutate collectible bags or score. |
| **Fall camera aim polish (optional)** | **Codex** | `src/camera.js` | Optional `+0.4..+0.9` m `aim.y` lift during burst window; keep `shouldLimitCameraPitch` and `steady` / reduced-motion guarantees intact. |
| **Scoring, KO attribution, replay determinism** | **Codex** | `src/modes/*`, `src/netcode/*`, `shared/*` | **Unchanged.** All water KO VFX remain strictly non-authoritative presentation. Replay checksums must remain bit-identical. |

### Recommended Decision for Codex Before Prototype
**Option A (Strongly Recommended):** Trigger **visual breakup immediately when crossing `WATER_Y = -6.0`** (with a short `0.06s` splash lead-in) while keeping the existing physics respawn delay (~1.2–1.5s) unchanged.
- *Why:* Eliminates the 4 m invisible underwater wait and makes the cart visibly hit the water → crown erupts → parts burst straight out of the impact!
- **Option B (Minimal Fall-Back):** Keep shattering at `yThreshold = -10.0` (or lift Sundial's `yThreshold` slightly) and clamp every `part.mesh.position.y` to `WATER_Y + 0.2` at spawn with `vy = 8.0–10.5` m/s. Less seamless timing (cart vanishes underwater for ~0.25s before exploding back out), so only use if Option A risks respawn-timer coupling.

---

## 9. Verification & Capture Plan

Once prototyped (after Codex confirms Option A vs Option B):

1. **High-speed frame-by-frame capture** (every `50–80 ms` from `t = -0.2s` to `t = +2.2s`):
   - Verify all 7 beats visibly in sequence: approach → crisp hollow crown → upward/outward breakup *above* spray → readable hero silhouettes → droplet/mist scatter → secondary re-entry splashes → foam dissipation.
2. **Actual fall camera verification (`1280×720` & ultrawide):**
   - Trigger water KO straight off the edge, at a corner, and under fast boosted knockback.
   - Confirm hero parts (frame, wheels, signature basket props) **never clip top of screen** and **never get hidden by additive spray/bloom**.
   - Confirm zero camera clipping / whiteout when close to the waterline.
3. **Quality tier & renderer matrix:**
   - Capture **WebGL High** vs **WebGPU Ultra** side-by-side at peak burst (`t ≈ 0.30s`) and dissipation (`t ≈ 1.40s`).
   - Verify **Low** tier runs cleanly with zero missing meshes/errors and respects `MAX_WATER_RIPPLES` / caustic `0`.
   - Verify **Reduced Motion** and **Impact Flashes Off** (`impactFlashesEnabled: false`).
4. **Performance & hygiene:**
   - Spawn **4 simultaneous water KOs**; confirm zero shader compile hitches, zero frame spikes from allocations, and `getActiveWaterFxCount() === 0` after `3.0s`.
   - Confirm `npm run replay:regression` is unchanged (presentation-only VFX).
   - Run `npm run qa` and `npm run build` before any checkpoint.
