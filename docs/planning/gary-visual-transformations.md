# Gary Visual Transformations & Character Acting Bible (`CAMP-04`)

> **Scope & Ownership:** Planning and art-direction specification for Gary (*Acting Regional Produce Manager*). Runtime combat logic, physics hull scaling, and boss state transitions remain owned by Codex. This document defines the **3-phase visual progression**, **character acting bible**, **eyewear/face anti-clipping checklist**, **isolated preview plan**, and **Codex runtime integration contract**.

---

## 1. Current Implementation Audit

| File | Current State | Key Gap vs. Approved Redesign |
|---|---|---|
| [`src/modes/garyVisuals.js`](../../src/modes/garyVisuals.js) | Builds `createGaryTransporter()` (hydraulic chassis, cold-chain risers, rotating amber beacon, twin banana launchers) and `createGaryArmor()` (2 slatted wooden produce crates with green-stemmed produce and barcode stickers). | Transporter only appears at Phase 3 with one uniform reveal (`smoothstep(deployment, 0, 1)`). Crates simply toggle visibility (`children[1].visible = state.plates > 1`) with no break animation, splinter burst, or hit-flash. |
| [`src/modes/garyRound.js`](../../src/modes/garyRound.js) | Applies a fixed `SCALE = 1.48` at spawn (`prepareGary`), scales the `RoundCuboid` collider once per phase (`left`/`right` for crates, `z = 1.36` in Phase 3), and calls `display.update(...)`. | Scale stays constant at `1.48×` across all 3 phases. Wyatt explicitly approved **progressive growth** at each phase transition. |
| [`src/modes/garyFight.js`](../../src/modes/garyFight.js) | Steps the host-only state machine (`phase`, `plates`, `shot`, `vent`, `vulnerable`, `stunUntil`, `creditUntil`, `feedback`, `cue`). | Emits single-shot string `cue` values (`"aim"`, `"warning"`, `"launch"`, `"return"`, `"break"`, `"promote"`, `"cold"`, `"hit"`, `"block"`) consumed directly by `garyDisplay.js`. No distinct fields for boost/ram pursuit, counter-stun intensity, or crate-break origin. |
| [`src/modes/garyDisplay.js`](../../src/modes/garyDisplay.js) | Renders HUD chip (`GARY`), orange aim lane, flying banana with halo, blue refrigeration ring/cylinder, and triggers `rig.update(...)` / `armor.group.visible`. | Does not drive Gary's tie, glasses, bananas, or facial morphs at all. Uses bare `MeshBasicMaterial` VFX without hit-stop, crate-shatter debris, or cracked-lens state. |
| [`src/carts/cupCast.js`](../../src/carts/cupCast.js) | Builds `gary()` (`goldRim`, `bananas`, `necktie` named `PerfectTie`, `RegionalProduce`) and `frames("gary")` (`EyewearTrim`, gold rectangular shades with cyan gradient lens + yellow brow bar). | `PerfectTie` is driven by generic `mood` (`idle`/`hit`/`fall`/`loss`/`ko`/`win`/`rematch`). No external hook for boss phase, tie looseness/crooked angle, scattered banana props, or cracked glasses. |
| [`src/carts/cartFace.js`](../../src/carts/cartFace.js) | Hides stock lenses (`SunglassesVisor`, `tripo_part_8`, `tripo_part_9`, `tripo_part_11`, and procedural `PlaneGeometry` in `BasketFace`) via `mountCartEyewear(root, pivot)`. Drives `tripo_part_7` morphs (`charge`, `boost`, `hop`, `hit`, `fall`) and offsets `entry.pivot` by `offset * modelScale.y`. | Works correctly when attached once, but `transferCartFace` / shatter rebuilds must preserve the boss scale factor and never leak stock lenses back on top of custom eyewear. |
| [`docs/planning/playtest-BQdKtMNs.md`](playtest-BQdKtMNs.md) | `## Approved Gary redesign · CAMP-04` locks all 3 phases, aggressive match-speed pacing, progressive growth, tie/glasses/banana degradation, and the Phase 3 line. | Pending implementation & isolated preview review. |
| [`docs/planning/shift-cups-cast.md`](shift-cups-cast.md) | `### Gary` defines emerald enamel, polished gold frame, banana-yellow accents, straight black tie with gold banana clip, gold rectangular shades, whitewalls with gold rims, large badge, and supermarket royalty framing. | Keep all visual identity anchors intact while escalating wear & madness across phases. |

---

## 2. Three-Phase Visual Progression & Character Acting Bible

### Scale Targets (Cumulative Multiplier vs. Standard Player Cart)

| Phase | Name | Visual Scale Multiplier | Relative Step | Physics Hull Note |
|---|---|---|---|---|
| **1** | **Employee Orientation** | `1.32×` | Baseline boss | Slightly larger than player (`1.0×`); agile enough for regular-match pursuit and fast banana throws. |
| **2** | **Management Intervention** | `1.56×` | `+18%` over P1 | Expands laterally when produce crates mount (`+crate width`). Smoothly ease visual scale over `0.55 s` during promotion (`easeOutBack` capped for `reducedMotion`). |
| **3** | **Hostile Work Environment** | `1.82×` | `+17%` over P2 (`+38%` over P1) | Full `Acting Regional Manager` hydraulic transporter deployed; largest silhouette on the floor. Scale matches Codex's Phase 3 `RoundCuboid` footprint so hits never feel deceptive. |

> **Note:** Exact values should be verified in the isolated preview against The Storerooms aisle width and camera chase framing (`CONFIG.camera`). Current `garyRound.js` uses a flat `1.48×` for all phases; shifting to `1.32 → 1.56 → 1.82` keeps average encounter footprint similar while delivering unmistakable growth on both promotions.

---

### Phase 1 — Employee Orientation
*“Undefeated since Tuesday.” Immaculate, arrogant, dangerously brisk.*

- **Costume & Prop State**
  - **Tie (`PerfectTie`):** Dead-straight (`rz = 0°`, `rx = 0°`), crisp knot tucked cleanly under the front rim, banana tie clip gleaming gold (`#ffba35`).
  - **Glasses (`EyewearTrim`):** Unscratched gold rectangular frames, glossy cyan-tinted lenses with clean parallel specular glints.
  - **Gold Rim & Enamel:** Polished emerald enamel, mirror-bright gold lip, clean whitewall rims.
  - **Basket Contents (`RegionalProduce`):** All 12 bananas neatly packed in three tight rows inside the wooden crate; price stickers readable from close-up camera.
  - **Transporter & Armor:** Hidden (`deployment = 0`, `armor.visible = false`).
- **Facial Expressions & Body Acting**
  - **Default / Pursuit:** Controlled formal smirk (`smile` 0.85, subtle `charge` 0.15 during wind-up). Glasses level or slightly raised with nose-down authority.
  - **Aggressive Pursuit Posture:** Forward body pitch (`-3°` to `-5°`) under acceleration, slight nose-down rake while closing in; deliberate tie-straightening micro-snap (`0.12 s` damped snap back to `0°`) whenever he recovers from a turn or resets after a missed throw.
  - **Throw Tell:** Slight backward lean as he winds up, sharp forward lunge on release, crisp eyebrow/visor dip (`charge` morph `0.75`).
  - **Counter-Stun (Banana Returned):** Immediate snap to `hit` morph (`1.0`), tie pops forward (`rx = -18°`) and whips slightly sideways (`rz = ±14°`), glasses slide down nose (`-0.06` local Y, tilted `+6°` X) before he hurriedly straightens them back to `0°` when stun ends.
- **Audio & Feel Cue Notes (Visual Sync)**
  - Tie snap coincides with the crisp checkout-bell recovery beat; brief **hit-stop** (`40–55 ms`) on banana return sells the parry without slowing the match.

---

### Phase 2 — Management Intervention
*The pleasantries are gone. Bureaucratic escalation with heavy produce armor.*

- **Costume & Prop State**
  - **Scale:** Grows smoothly from `1.32× → 1.56×` during the Phase 1→2 promotion beat (`0.55 s` hydraulic lift + dust ring).
  - **Tie (`PerfectTie`):** Loosened knot dropped `~0.04` local Y below collar, slight persistent skew (`rz = +9°` to `+13°`), gently swaying with cornering inertia (`±6°` damped spring).
  - **Glasses (`EyewearTrim`):** Intact lenses, **scuffed hairline mark** option on one corner glint (no crack yet), slight lower resting offset (`-0.02` local Y) giving a permanent scowl.
  - **Basket Contents (`RegionalProduce`):** Top bananas shifted asymmetrically (`2–3` tilted askew, one hanging slightly over the side rail, crate corners slightly scuffed). No loose clutter yet — that's reserved for Phase 3.
  - **Protective Produce Crates (`Produce armor`):**
    - Two heavy slatted crates bolted left and right (`x = ±0.93`).
    - **Hit Flash / Intact Warning:** On an uncredited graze or Phase 1-style tap, brief amber/white rim flash (`90 ms`).
    - **Crate Break Visual (Right then Left):** Replace the current instant `visible = false` toggle with a **3-part break beat**:
      1. `40 ms` hit-stop + bright wood/gold flash.
      2. **Detached cosmetic crate debris** (6–8 slatted planks + 2 green-stemmed produce props + flying barcode sticker) bursting **upward and outward** away from the contact normal (`depthWrite: true`, non-colliding, culled after `1.2 s`).
      3. Exposed flank visibly reveals the scuffed emerald rail and flashing hazard paint strip where the crate sat.
- **Facial Expressions & Body Acting**
  - **Default / Pursuit:** Tense, irritated frown (`charge` 0.45, `hit` 0.15 mix), anticipatory weave toward the player's future vector.
  - **Multi-Banana Volley Tell:** Quick left-right torso shimmy (`±4°` roll) during wind-up; rapid visor dip (`+5°` X) on each successive release.
  - **Frustrated Counter-Stun Reaction:** When a crate breaks or a banana hits home, `hit` morph spikes to `1.0`, whole chassis rocks away from the hit flank (`±11°` roll), tie whips hard (`rz = ±28°`), glasses hop briefly off-level before snapping crookedly down his nose. Gary performs an angry **double-bounce suspension slam** as he regains control.

---

### Phase 3 — Hostile Work Environment
*Full breakdown. Hydraulic fortress, failing refrigeration, unhinged desperation.*

- **Approved Dialogue Line**
  > **“I HAVE GIVEN THIS COMPANY THE BEST SIX MONTHS OF MY LIFE!”**
  - Trigger on Phase 2→3 transition (with subtitle/caption support and reduced-motion friendly hold). Do not repeat on mid-phase retries.
- **Costume & Prop State**
  - **Scale:** Expands to full **`1.82×`** (`+17%` over P2).
  - **Transporter (`Acting Regional Manager`):** Fully deployed (`deployment = 1`). Twin cold-chain risers vent thick cyan frost plumes, amber safety beacon spins aggressively (`9–12 rad/s` on High/Ultra, static lit on `reducedMotion`), hydraulic struts compress and extend violently on impacts.
  - **Tie (`PerfectTie`):** Heavily crooked (`rz = -28°` to `-34°`), knot visibly slipped off-center, fluttering loosely at speed with exaggerated secondary pendulum swing (`±14°`).
  - **Glasses (`EyewearTrim`):** **Cracked lens state** on the left lens (clean dark-ink + bright-cyan fracture decal lines baked as thin offset geometry `z - 0.004` outside the lens surface — zero Z-fighting), one hinge slightly askew (`rz = -5°` resting tilt), flashing white glints during desperate charges.
  - **Basket Contents (`RegionalProduce`):** Rear rows toppled, **4–6 loose banana props** visibly skewed/wedged across the crate rim and transporter deck; during phase transition and heavy hits, **cosmetic banana debris** scatters outward across the floor (purely visual, zero collision/scoring).
  - **Refrigeration Vent Eruptions:**
    - Floor ring escalates from a pulsing icy warning circle (`#26dfff`) with shrinking inner countdown ring to a **multi-layered vertical eruption** on burst: bright cyan core column, swirling frost wisps rising `4.5 m`, frost floor decal lingering `1.2 s`, and subtle camera micro-shake (disabled under `reducedMotion` / `steadyCamera`).
    - When Gary enters **`vulnerable = true`** right after the burst, his frost lines flicker between cyan and warning amber/red, cold-chain pipes puff white steam, and a clear rim glow signals he can now be knocked off the floor.
- **Facial Expressions & Body Acting**
  - **Default / Pursuit:** Desperate, unhinged expression (`fall` 0.25 + `charge` 0.45 + `hit` 0.30 blend, oscillating slightly with speed and engine stress).
  - **Exaggerated Accel / Brake Body Pitch:**
    - Hard acceleration / boost: nose pitches **up** `+6.5°` (exaggerated wheelie weight transfer, hydraulic struts extend).
    - Hard brake / directional snap: nose dives **down** `-8.0°` (tail lifts slightly, loose tie swings forward past the bumper lip).
    - High-speed cornering: dramatic outward body roll up to `±10°` on the transporter visual child (never tilting the physics hull).
  - **Counter-Stun / Vulnerable Knockout Beat:** Full `hit` (`1.0`) → brief `fall` (`0.6`) daze during stun; when knocked off the floor, glasses askew, tie whipping vertically behind him, frost lines sputtering out as he tumbles.

---

## 3. Glasses / Face Compatibility & Anti-Clipping Checklist

Gary uses the shared `createCupActor` eyewear socket + `mountCartEyewear` path. Verify **every** item below across all **3 scales (`1.32×`, `1.56×`, `1.82×`)** and all **5 morph targets (`charge`, `boost`, `hop`, `hit`, `fall`)**:

- [ ] **No stock glasses overlap:** Confirm `mountCartEyewear(root, pivot)` hides `SunglassesVisor`, `tripo_part_8`, `tripo_part_9`, `tripo_part_11`, and all `PlaneGeometry` children under `BasketFace`.
- [ ] **Respawn / shatter re-mount safety:** Verify `transferCartFace(freshMesh, root)` re-hides stock lenses after any visual rebuild and never doubles `EyewearTrim` meshes.
- [ ] **Cracked-lens Z-offset (no Z-fighting):** Place Phase 3 crack decal geometry at least `0.004` local units forward of the lens decal (`-0.044` vs `-0.040`), with `polygonOffset` enabled only if needed; test at driving distance and close-up podium distance.
- [ ] **Pivot scaling fidelity:** Because `EyewearTrim` lives on the visual root *outside* `RaveGltfModel`, confirm `entry.pivot.position.y = offset * (entry.modelScale?.y ?? 1)` stays accurate at `1.32×`, `1.56×`, and `1.82×` with no drift relative to the mouth morph (`tripo_part_7`).
- [ ] **Tie-to-bumper & tie-to-transporter clearance:** Verify `PerfectTie` at its loosest Phase 3 angle (`rz = -34°`, forward swing `rx = -20°`) clears both the front gold lip (`goldRim`) and the deployed `Acting Regional Manager` front fork without slicing through them.
- [ ] **Crate-to-banana & crate-to-wheel clearance:** Verify Phase 2 `Produce armor` (`x = ±0.93`) clears both the `RegionalProduce` bananas and the transporter front/rear wheel arches when transitioning from Phase 2 to Phase 3.
- [ ] **Floating props check:** Inspect from **front 3/4**, **rear chase**, **low ground**, and **orthographic side** views that the tie knot stays seated on the collar lip, glasses hinges touch the side basket rails (`x = ±0.702`), and crates bolt flush against the chassis rails.
- [ ] **Morph extreme sweep:** Check `hit` (`1.0`) + maximum Phase 3 pitch (`-8°` brake dive) + crooked glasses (`-5°` Z) simultaneously — lenses must not penetrate the basket front rim or obscure the entire mouth expression.
- [ ] **Color & material freeze compliance:** Keep `CartVisual` material traverse untouched. Apply phase scuffs/cracks strictly on Gary's accessory materials (`CupActor-gary`, `garyVisuals`), never mutating shared cart materials.
- [ ] **Reduced motion parity:** With `prefers-reduced-motion: reduce` or `steadyCamera`, phase visual states (scale, tie angle, cracked lens, crate count, vulnerable glow) remain 100% legible without oscillating sway, camera shake, or rapid strobing.

---

## 4. Isolated Preview Plan

Build a lightweight dev-only preview scene (or mode flag, e.g., `?preview=gary`) that renders Gary in isolation on a clean neutral Storerooms floor tile without running full match logic:

1. **Camera Turntable:** Smooth 360° orbit toggle + quick presets (**Driving Chase**, **Front 3/4 Close-up**, **Side Profile**, **Low Ground**).
2. **Phase-Transition Scrub (`1.0 → 3.0`):** Continuous slider scrubbing through:
   - `1.0` — Phase 1 Employee Orientation (`1.32×`, straight tie, clean glasses, neat bananas)
   - `2.0` — Phase 2 Management Intervention (`1.56×`, loosened tie, both produce crates)
   - `2.5` — Phase 2 single crate broken (right crate debris burst preview)
   - `3.0` — Phase 3 Hostile Work Environment (`1.82×`, full transporter, crooked tie, cracked glasses, vent eruption, vulnerable state)
3. **Interactive Action Triggers:**
   - **Counter-Stun** button (fires `hit` morph, tie whip, glasses slip, hit-stop flash)
   - **Crate Break** button (plays cosmetic wood/produce burst on right/left flank)
   - **Vent Eruption** button (plays cyan ring countdown → burst column → vulnerable rim state)
   - **Accel / Brake Pitch** slider (`-1` full brake dive to `+1` boost wheelie)
   - **Expression Override** dropdown (`smile`, `charge`, `boost`, `hop`, `hit`, `fall`)
4. **Tier & Accessibility Check:**
   - Verify **High (WebGL)** and **Ultra (WebGPU)** renderers side-by-side at `1280×720` and `1920×1080`.
   - Confirm crack decals, frost lines, amber beacon bloom, and crate debris silhouette read clearly from the **driving camera distance**.
   - Toggle `reducedMotion` and confirm static readability.

---

## 5. Codex Runtime Integration Contract

Gemini does **not** alter `src/modes/garyFight.js`, `src/modes/garyRound.js`, or combat/physics rules. To drive these transformations cleanly, Codex's boss state machine should expose the following **read-only visual snapshot fields** (additive to the existing `fight` state object returned by `createGaryFight`):

| Field / Event | Type | Values / Units | Purpose (Consumed by Visual Rig) |
|---|---|---|---|
| `phase` | `1 \| 2 \| 3` | Integer | Selects baseline visual tier (`1.32× / 1.56× / 1.82×`), tie looseness, banana arrangement, and glasses crack state. |
| `phaseProgress` | `number` | `0..1` (elapsed since `phaseStart` / `0.55 s`) | Smoothly interpolates scale growth, transporter hydraulic deployment, and Phase 3 dramatic reveal. |
| `plates` | `0 \| 1 \| 2` | Integer | Active intact produce crate count in Phase 2 (`2` = both, `1` = left only, `0` = cleared). |
| `lastPlateBreakSide` | `"left" \| "right" \| null` | String or `null` | Tells visual layer which flank spawns the cosmetic wood/produce shatter burst. |
| `lastPlateBreakAt` | `number` | `state.time` (seconds) | Edge-triggers the one-shot crate shatter animation without replaying on late frames. |
| `vulnerable` | `boolean` | `true \| false` | Activates Phase 3 frost-to-amber vulnerable rim glow, steam puffs, and KO-ready silhouette. |
| `stunIntensity` | `number` | `0..1` (decays as `stunUntil - time`) | Drives `hit` morph strength, chassis recoil roll, tie whip amplitude, and glasses slip offset. |
| `stunSource` | `"banana" \| "ram" \| "promote" \| null` | String or `null` | Differentiates snappy parry-return recoil (`banana`) vs. heavy crate slam (`ram`) vs. growth roar (`promote`). |
| `accelPitchInput` | `number` | `-1..+1` | Derived from signed throttle/decel delta; drives Phase 3 exaggerated accel/brake body pitch (visual child only). |
| `shotState` | `{ active: boolean, windingUp: boolean, returned: boolean, volleyIndex: number }` | Object | Lets Phase 2 multi-banana throws animate subtle left-right wind-up shimmies and crisp visor dips. |
| `ventState` | `{ active: boolean, progress: number, bursting: boolean, radius: number }` | Object | Drives Phase 3 floor ring countdown, vertical frost eruption column, and lingering frost decal. |
| `dialogueCue` | `{ id: string, text: string, until: number } \| null` | Object or `null` | Triggers Phase 3 approved caption line (`"I HAVE GIVEN THIS COMPANY THE BEST SIX MONTHS OF MY LIFE!"`) with subtitle/skip sync. |
| `hitStopMs` | `number` | `0` or `40..65` | Optional brief visual freeze duration for counters/breaks so acting, audio, and particles land on the same frame. |

### Integration Guardrails
- All fields are **purely cosmetic reads**; the visual layer must never write back into `fight`, Rapier bodies, or scoring.
- Existing `state.cue` strings remain supported until migrated so audio and HUD do not regress during incremental integration.
- Scale changes on `gary.mesh` must stay synchronized with Codex's `fitHull()` contact plane (`bossLift` recomputed smoothly from the active scale multiplier) so Gary never hovers or sinks through the floor during Phase 1→2→3 growth.
