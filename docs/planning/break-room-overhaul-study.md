# Break Room Environmental Overhaul Study

> **Scope:** Research & art-direction blueprint for `CAMP-03` ([playtest-BQdKtMNs.md](playtest-BQdKtMNs.md) items 2–6, [shift-cups.md](shift-cups.md#employee-break-room), [art-direction.md](../reference/art-direction.md)).
> **Branch / worktree:** `gemini/post-playtest-presentation` (`src/` read-only during this study).
> **Audited files:** `src/levels/breakRoom.js`, `src/ui/breakRoomView.js`, `src/progression/breakRoomDrive.js`, `src/ui/breakRoomScreen.js`, `src/ui/styles/breakRoom.css`.

---

## 1. Current Break Room Audit Summary

| File | Responsibility | Current State |
|---|---|---|
| `src/levels/breakRoom.js` (578 lines) | Static shell, stations, side props, loading bay lot, Derg train & postgame lunch tray | Single albedo-only `CanvasTexture` per surface class (`paint`, `metal`, `tiles`) with random pixel speckles; no `roughnessMap` or `normalMap`. Batched by surface with `mergeGeometries`. `ceiling.visible = !driving` hides the entire roof in Free Drive. |
| `src/ui/breakRoomView.js` (224 lines) | Three.js renderer, camera rig, `RoomEnvironment` PMREM, menu raycast, Free Drive loop | `PerspectiveCamera(46, 1, 0.12, 60)`. `renderer.shadowMap.enabled` is **not** turned on even though `breakRoomDrive.js` sets `mesh.castShadow = true`. Uses a custom simplified driving camera (`y = 7.75`, `fov = 54`) that looks down over the uncapped walls. |
| `src/progression/breakRoomDrive.js` (245 lines) | Simplified 2D damped kinematics (`DT = 1/120`), wall bounce triggers, loose trophies & coffee cups | Uses vertex-colored primitives for trophies/cups. `miniGary` spawns a static scaled GLTF cart at `(-5, 0.01, 0.15)` in `breakRoomView.js` with **zero collision or knockback**. Handling is a bespoke velocity damp rather than match physics. |
| `src/ui/breakRoomScreen.js` (174 lines) | `<dialog id="cr-break-room">`, 4 station buttons, progress wiring | Wires `completed`, `wins`, `complaints`, `qualified`, `places`. Hardcodes `champion: false` and `secretWin: false` (placeholders for post-Auditor & Derg endings). |
| `src/ui/styles/breakRoom.css` (105 lines) | Edge vignette overlay, typography, responsive nav bar, touch pad | Keeps center clear for the cart and window. UI redesign itself is tracked separately (`playtest-BQdKtMNs.md` item 25). |

**What Wyatt approved and must stay intact** ([playtest-BQdKtMNs.md](playtest-BQdKtMNs.md) item 2):
- Overall warm/retro room mood, color read, and tactile look direction.
- Driving around inside the room (Free Drive).
- Coffee cups flooding out of the coffee machine.
- Little Gary popping out of the vending machine.
- Knocking trophies off the shelf (and resetting loose props on exit without removing awards).
- **Exactly four functional destinations:** Punch Clock, Shift Schedule, Locker, Arcade Machine. No filing cabinet menu, achievement screen, replay theater, or world map.

---

## 2. Root Cause & Exact Fix: Skybox Visible Beyond the Roof

### Root cause (mathematical)

In `src/levels/breakRoom.js`:
- **Floor:** `16 × 12 m` (`x ∈ [-8, +8]`, `z ∈ [-6, +6]`), top surface at `y = 0`.
- **Walls:** Back wall (`z = -6`) and side walls (`x = ±8`) all terminate at **`y = 5.34 m`** with thickness `0.16 m`.
- **Ceiling slab:** `box(ceiling, 0x75818a, 0, 5.36, 0, 16, 0.12, 12, 0, "paint")` — spans `y ∈ [5.30, 5.42]`, `x ∈ [-8, +8]`, `z ∈ [-6, +6]`, placed inside the **`ceiling` group**.
- **Driving mode toggle (`src/levels/breakRoom.js:560–562`):**
  ```js
  function setDriving(driving) {
    ceiling.visible = !driving;
  }
  ```
- **Background:** `scene.background = new THREE.Color(0x19192f)` (flat dark indigo void).
- **Camera clip (`src/ui/breakRoomView.js:53`):** `near = 0.12`, `far = 60`. Max corner distance is `< 25 m`, so **`far` clipping is not the cause**.

**Menu mode check** (`pose = { x: 0, y: 4.1, z: 10.5, tx: 0, ty: 1.25, tz: -2.5, fov: 46 }`):
- Pitch is `atan2(1.25 - 4.1, -2.5 - 10.5) ≈ -12.37°`.
- Top frustum ray is `-12.37° + 23° = +10.63°`.
- At the front lip (`z = +6`, `Δz = -4.5`), ray height is `y = 4.1 + 4.5 × tan(10.63°) ≈ 4.94 m < 5.30 m` (ceiling bottom). So standard 16:9 menu framing stays inside the ceiling lip.
- On narrow/portrait viewports (`narrow > 0`), the camera lifts up to `y = 4.8` and pulls back to `z = 10.5 + narrow * 5.15`, which can peek past the `z = +6` lip or wall corners.

**Free Drive mode failure** (`y = 7.75`, `z = 10.7 + state.z * 0.66`, `tx = state.x * 0.46`, `ty = 0.52`, `tz = state.z * 0.67 - 0.65`, `fov = 54`):
- At spawn (`state.z = 1.9`): camera is at `(0, 7.75, 11.954)` looking at `(0, 0.52, 0.623)` → pitch `-32.54°`, top frustum ray **`-5.54°`**.
- At the back wall (`z = -6`, `Δz = -17.954`): top ray reaches **`y = 7.75 - 17.954 × tan(5.54°) ≈ 6.01 m`**.
- Because `ceiling.visible` is `false` and the walls end at `y = 5.34 m`, the top **`0.67 m`** above the back wall exposes raw `scene.background` (`#19192f`).
- Driving toward the stations (`state.z = -4.0`): camera `z = 8.06`, top ray at `z = -6` reaches **`y ≈ 6.42 m`** → **`1.08 m`** of exposed void above the back wall, plus open void beyond the `x = ±8` side wall tops and above the loading bay backdrop (`z = -11.32`, `x ∈ [-9, +9]`, `y ∈ [-1.6, +6.4]`).

### Cleanest fix (geometry + camera, zero band-aids)

Apply **both** the structural cap and the framing clamp so no viewport or driving position can ever expose the void:

1. **Add a dark architectural wall-cap / cutaway parapet collar (outside `ceiling` group, always visible):**
   - Give back (`z = -6`) and side (`x = ±8`) walls thick dark matte cutaway caps at `y = 5.34` (diorama cross-section trim matching `ink` `0x202138` / `#141320`, `roughness: 0.92`).
   - Add an **opaque exterior roof/apron skirt** behind the back wall (`z ∈ [-6.16, -12.5]`) and beyond the side walls (`x = ±8.16..±16`) **OR** widen the night-lot horizon backdrop to cover the full upper driving frustum when looking over `z = -6`.
   - **Recommended:** Keep the **back/side cutaway frame clean** by adding a low **overhead soffit / wall-return surround** (`1.8 m` matte black-indigo skirt outside `x = ±8` and `z = +6` downward) *and* extending the exterior **night parking lot roof/sky backdrop** seamlessly behind `z = -6` (`width: 34 m`, `height: 16 m` curved or flat card + dark asphalt roof deck strip at `y = 0.95` and parapet behind the window). That way, even if a tall/ultrawide monitor peeks over the wall top in Free Drive, the player sees **consistent roof/night-lot architecture**, never flat `scene.background`.
2. **Tighten the Free Drive camera (preferred primary fix):**
   - Lower the driving camera from `y = 7.75` to **`y = 4.65–5.05 m`** (inside or just below the ceiling plane `y = 5.30 m`) with `fov = 50–52°`, and shift closer to a crisp third-person / elevated chase angle matching the feel of regular matches.
   - Bonus: when the camera stays below `y = 5.15 m`, the **`ceiling` group (grid tiles + glowing fluorescents) can stay visible in Free Drive** (or use a front-half cutaway at `z > +2.0`), instantly restoring claustrophobic break-room warmth, fluorescent reflections, and zero exposed void!
3. **Fallback clamp for narrow/portrait menu framing:**
   - Ensure menu `pose.y` never exceeds `4.65` and clamp front ceiling lip or add a dark front header beam above `z = +6` (`y = 5.36..7.0`) facing the camera? **Better:** slightly lower `narrow` camera lift (`Math.min(0.35, narrow * 0.4)`) so the front ceiling edge frames the top cleanly on all aspect ratios.
4. **Match `scene.background` to the deep night-lot zenith (`#141528`)** so even an extreme resize edge blends instead of popping.

---

## 3. Material, Wear & Lighting Upgrade Plan

Per [art-direction.md](../reference/art-direction.md): *"A frame fails if a surface reads as untouched — clean, generic, and machine-made."* Every hero surface needs **albedo + roughnessMap + normalMap (or bump)**, using authored procedural canvas maps so zero external downloads are required and `mergeGeometries` stays fast.

### Architectural surfaces

| Surface | Current | Upgrade Plan |
|---|---|---|
| **Waxed VCT Floor Tile** | 512² albedo only, 4 light arcs, `roughness: 0.44` uniform | Upgrade to 1024² **albedo + roughnessMap + subtle grout normalMap**. Add varied tile yellowing near the fridge/coffee station, damp coffee-ring stains, black heel/caster skid arcs concentrated along the driving lanes between spawn and stations, chipped grout seams, and glossy wax patches (`roughness 0.22–0.34`) contrasting with matte scuffed paths (`0.58–0.74`). |
| **Scuffed Baseboard / Rubber Cove Base** | Flat `ink` box (`0.22 m` tall) | Add beveled rubber cove profile with horizontal scuff streaks, bumper-height paint transfer chips (`#fb5344`, `#ffc346`, `#58e1cc` faint scrapes from cart collisions), mop-splash darkening near `y = 0.0–0.08`, and seam lines every `2.4 m`. |
| **Walls (Painted Cinderblock / Wood Paneling)** | Flat `paint` tint over teal wainscot | Replace flat lower teal with **faux wood-grain laminate paneling** (subtle vertical plank grooves, faded seam trim, corner guards) *or* keep the iconic teal wainscot with **concrete block mortar normalMap** on the upper cream painted cinderblock (`y = 1.5–5.34`). Add peeling tape residue where old memos were removed, corner steel bumper guards with scraped edges, and slight darkening near the floor/ceiling coves (vertex-baked AO). |
| **Ceiling Grid & Fluorescents** | Solid grey plane + grid bars + `MeshBasicMaterial` tubes; hidden in Free Drive | Add **acoustic drop-ceiling tile texture** (pinhole speckle albedo + bump, subtle water-stain ring near the back-left corner, sagging corner tile for humor). Give fluorescent troffers **recessed aluminum louver frames**, translucent ribbed acrylic diffusers, and subtle end-darkening tubes (one warm-yellow aging bulb, one cool-mint replacement bulb). Keep visible in Free Drive if camera stays below `y = 5.15 m`. |
| **Loading Bay Window** | Flat ink frame + 4 angled slats | Add mullion gasket bevels, faint **rain-streak/condensation glass plane** (`transparent`, subtle Fresnel/specular, no heavy blur), dusty sill with two dead rubber-band curls / a lone sticker, and exterior concrete apron visible beyond the glass. |

### Lighting & Contact Shadows

1. **Key / Fill balance:** Keep the signature cool-blue window bounce (`#62cbff`) vs warm-amber punch-clock / coffee spill (`#f97f50`) vs magenta-pink arcade glow (`#ff4572`). Lower the flat `HemisphereLight` intensity slightly (`1.51 → 1.05`) so **baked AO and contact shadows actually read** without washing out the waxed floor.
2. **Enable soft contact grounding:**
   - Currently `breakRoomView.js` never enables `renderer.shadowMap.enabled`, so `mesh.castShadow = true` on trophies/cups is dead weight.
   - Instead of expensive dynamic shadows across the whole room, use **canonical static contact-shadow decals** (`src/contactShadows.js` pattern) under **every** grounded prop: table legs, chairs, vending machine, coffee cart, fridge, microwave stand, lockers, punch clock, arcade cabinet, and trophy shelf.
   - Keep **carts** on the approved flat, centered circular contact shadow (per `D-SUNDIAL-SHADOW-1`).
   - Add subtle **floor reflection pools** (soft additive/translucent radial sheen decals tuned to low roughness, zero planar mirror cost) directly under the arcade marquee (`#ff4572`), the window (`#62cbff`), and the glowing fluorescent fixtures.
3. **Flickering fluorescents (accessibility-safe):**
   - Only one overhead fixture (`"Old fluorescent"`) flickers, and **only** when `progress.flashes && !progress.reducedMotion`.
   - Sync a matching subtle emissive dip on that specific tube diffuser mesh so the fixture itself visibly dims with the light. Keep the flicker gentle/low-frequency (never rapid strobe).

### Furniture & Station Construction Upgrades

| Object | Role | Structural & Material Upgrades |
|---|---|---|
| **Punch Clock** (`x=-5.9, z=-5.4`) | Functional #1 (Continue Campaign) | Beveled cast-iron enamel body with chipped paint corners, brushed brass bell on top, glass dial cover over yellowed Roman/Arabic face reading `QUITTING TIME`, real card-rack pockets with slightly askew time cards, rubber base bumper, glowing amber `PUNCH IN` bezel. |
| **Shift Schedule Board** (`x=-3.1, z=-5.42`) | Functional #2 (Chapters / Retries / Mastery) | Cork texture (`normal/bump` + pinholes) framed in varnished oak with aluminum chalk tray, pinned curled paper schedules with brass thumbtacks, dry-erase corner doodle, sticky note reading `"NO OVERTIME"`, and stamped red/mint check marks matching `completed`. |
| **Employee Lockers** (`x=3.1, z=-5.4`) | Functional #3 (Customize & Directory) | Bank of 3 stamped-steel doors (`127`, `128`, `129`) with recessed louvered vents, bent/dented corner on `#128`, padlock hasp with slightly dangling yellow combo lock, magnetic name strip, masking-tape label, and chipped teal powder-coat normal/roughness. |
| **Endless Shift Arcade Cabinet** (`x=5.9, z=-5.4`) | Functional #4 (Endless Shift, locked until Auditor) | Classic bevel-sided woodgrain + neon T-molding cabinet, curved CRT glass bezel with subtle scanline decal (`OUT OF ORDER` yellow tape strip when locked, glowing attract screen when unlocked), recessed coin door with scuffed kickplate, joystick balltop + concave pushbuttons, top marquee lightbox with real bleed onto the ceiling. |
| **Break Room Table & Chairs** *(NEW — tucked cleanly off driving lane, e.g. rear-center corner or removable/low-profile edge placement)* | Set Dressing / Environmental Storytelling | Classic laminate folding table (scuffed faux-wood/Formica edge, tubular chrome legs, rubber feet) with **2 molded-plastic stacking chairs** (one slightly crooked). Place outside the primary spawn-to-station lane (e.g., against the left/right nook or rear-side alcove) so driving stays effortless and wide open — **Wait:** check with Codex on collider footprint before placing any central furniture! Safest layout: keep center floor clear; place compact cafe table + chairs near the window wall recess or post-secret **Derg sandwich corner** (`x ≈ 6.2, z ≈ 2.9` only if clear of trophy shelf). |
| **Refrigerator** *(NEW — beside microwave or trophy shelf corner)* | Set Dressing + Derg Trophy Return Gag | Almond-enamel 90s fridge with yellowing handle trim, magnetic grocery receipts, a faded company potluck flyer, and a tiny sticky note: `"IF NOT YOURS, IT IS NOW"`. Leaves a small visible gap behind it where Derg returns knocked trophies! |
| **Vending Machine (`FRESH-ISH`)** (`x=-7.24, z=0.8`) | Fun Prop (spawns Little Gary) | Recessed glass front plane over 3D spiral coils, tilted fluorescent display strip, keypad with scuffed numbers, bent coin-return flap, `NO REFUNDS` decal, single suspiciously neon-green sandwich marked `-5%`. |
| **Coffee Station** (`x=-7.24, z=3.3`) | Fun Prop (coffee cup flood) | Formica counter with chipped edge, woodgrain cabinet doors with stains, stained carafe / industrial brewer, red-ringed cup dispenser, scattered sugar packets, and a small `"DECAF IS BROKEN"` note. |
| **Microwave Stand (`47 MO`)** (`x=7.25, z=4.08`) | Fun Prop / Gag | Turntable glass visible through perforated mesh door, glowing green LED timer permanently stuck at `47 MO` / `REHEATING`, yellowed vent grille, faint grease-spatter decal, and a mysterious Tupperware silhouette rotating gently inside (static when `reducedMotion`). |
| **Trophy Shelf** (`x=7.275, z=0.6`) | Fun Prop (knockable awards) | Richer walnut veneer with bracket shadows, felt runner strip, engraved brass nameplate (`TROPHY SHELF`), and velvet-lined spot for the Championship cup. |

---

## 4. Environmental Storytelling & Prop Concepts

### Corporate safety posters & notices
Play every line straight — deadpan supermarket bureaucracy:
- **`DREAM BIG.`** (existing left wall poster) — keep and upgrade frame/curl: *"DREAM BIG. / DURING YOUR / UNPAID BREAK."*
- **Safety Sign beside Punch Clock:** *"DAYS WITHOUT A BANANA INCIDENT: **0**"* (dry-erase zero with smudged ghost marks of a previous `1`).
- **Near Coffee Station:** *"NOTICE: Please rinse your mug. Management is aware of the ecosystem forming in Mug #3."*
- **Above Microwave:** *"DO NOT REHEAT FISH, FOIL, OR UNVERIFIED PRODUCE. (See Incident Report #04-GARY)"*.
- **Near Window:** *"IF YOU SEE A RED CART PUSHER: NO, YOU DIDN'T."* (tiny faded corner note, only appears after Chapter 4/5 or 20 stamps — keeps Derg redacted until earned!).

### Employee of the Month display
- Dedicated cork/brass frame next to the Punch Clock or back wall.
- Starts with a **blank dusty mat** or a heavily photocopied placeholder portrait of a banana / stock cart labeled `"GARY (6 MONTHS RUNNING — ACTING)"` as subtle **boss foreshadowing** before the Chapter 1 finale.
- After defeating Gary, the frame swaps to a crooked sticky note over his face (`"VACANT"`).
- At **100% completion**, displays Cart #128 with engraved plate: **`EMPLOYEE OF THE MONTH`**.

### Derg window sightings (background acting)
The window (`z = -6`, `x ∈ [-1.82, 1.82]`) is the room's storytelling stage. Expand the current single cart-train loop (`t % 29`) into **4 curated, low-frequency background vignettes** (all unlabelled/redacted until the secret ending):
1. **Cart Train:** Pushes an absurdly long nested train of 9+ carts across the wet lot (existing).
2. **Rain Lunch:** Sits on an overturned milk crate under the flickering awning light, quietly eating a sandwich while rain streaks pass.
3. **The Squeaky Wheel:** Stops halfway across the window, checks a single cart wheel, taps it once with a wrench, nods, and rolls on.
4. **Post-Secret Ending (`secretWin`):** Occasionally spawns **inside** the break room on a folding chair/tray eating his sandwich in peaceful silence — no UI prompt, just a warm nod of closure.

*(When `reducedMotion` is true, hold Derg cleanly parked in a single calm framed pose outside the window with rain/motion stopped.)*

### Fun physical interactions
- **Knockable Little Gary figurine:** When the player rams `FRESH-ISH` (`x = -7.24, z = 0.8`), eject a miniature Gary figurine/cart onto the floor. **Must be physically knockable with the player's cart** (see Codex Contract below) — spins/slides with a comical high-pitched squeak/clatter, settles upright or tilted, and resets cleanly when leaving Free Drive.
- **Falling trophies & Derg rescue:** Keep the existing shelf rattle & floor bounce. Add a **Derg return gag** for trophies knocked behind/near the fridge or far corners (resetting them upright after a beat or on room exit, never deleting awards from save data).
- **Coffee cup flood:** Escalating batches (`1 → 4 → 12 → 23`, capped at `MAX_CUPS = 32` for perf). Consider adding subtle espresso-lid / sleeve color variation and a faint slosh puddle decal near the machine after the 3rd order.
- **47-Month Microwave Lunch:** Glowing amber/green `REHEATING` readout + gentle interior glow. Subtle static/hum when driving past it close-up.
- **Bad Retail Commercial TV (optional wall-mounted CRT prop):** High-mounted corner CRT tilted down showing silent, deadpan looping slides (`"BLUE LIGHT SPECIAL: NOW 2% LESS BLUE"`, `"PLEASE DO NOT RACE THE CARTS"`). Zero audio nuisance, frozen frame on `reducedMotion`.

### Subtle Easter eggs for Chapters 2–6 (no spoilers before unlock)
- **Ch. 2 (Night Shift / Earl):** A tiny amber searchlight toy cone or security-tape coil on the window sill; Greg's crooked `"UNDERCOVER"` lanyard left hanging on Locker #129.
- **Ch. 3 (Red Rock Rim / Deborah):** A sun-bleached mini traffic cone / cowboy keychain magnet on the fridge; faded postcard pinned to the corkboard (*"Wish you weren't here — 1998"*).
- **Ch. 4 (Sundial Station / VERA-9):** Tiny blinking barcode tag sticker on the back of Cart #128's locker door (subtle tracking-signal wink).
- **Ch. 5 (Cart Rave / DJ Steve):** Glowstick wedged behind the arcade marquee; crumpled neon wristband on the coffee counter.
- **Ch. 6 (The Last Checkout / Ethel & Auditor):** Thick manila `"AUDIT IN PROGRESS"` folder wedged next to the punch clock; old sepia corner photo corner tucked behind Karen's complaints.

---

## 5. Chapter-by-Chapter Room Evolution

All props are **purely driven by save progress** (read-only view state; never mutated by breaking things in Free Drive):

| Stage | Trigger (`progress`) | Break Room State |
|---|---|---|
| **Start of Chapter 1** | `completed === 0` | Sparse, uncanny, fluorescent hum: flickering tube, empty trophy shelf, depressing `"DREAM BIG"` poster, one `-5%` sandwich in `FRESH-ISH`, blank/Gary Employee of the Month placeholder, Derg's red pusher unlabelled outside. |
| **Mid Chapter 1** | `completed >= 1..4` | Completed match trophies populate the shelf (1st gold, 2nd silver, 3rd bronze, 4th mint). Karen's `COMPLAINT` sheets accumulate on the corkboard (`complaints`). Kevin's unsolicited signed photo (`"TO MY #1 FAN — Kevin"`) appears skewed on the wall after `completed >= 2`. Lucky stickers appear on Locker `#128`. |
| **After Gary (Ch. 1 Boss)** | `garyWins >= 1` | Gary's produce crate lid or tiny engraved banana sticker added near the shelf; Employee of the Month portrait covered with a crooked `"VACANT"` note; `REPORT TO PRODUCE` swaps to chapter clear badge. |
| **Chapters 2–5** | `chapter >= 2..5` | Progressive retail souvenirs (security lanyard, 1998 postcard, tracking sticker, glowstick/wristband), denser Karen binder stack overflowing below the corkboard, worn tire arcs growing slightly darker on the waxed tile. |
| **Post-Auditor (Championship Ending)** | `champion === true` | Overhead fluorescent **stops flickering** (warm, steady victory glow!). Arcade cabinet (`ENDLESS SHIFT`) unlocks from `OUT OF ORDER` to glowing `INSERT COIN` attract mode. Engraved **`CHAMPION • #128`** plaque and gold cup occupy the shelf center. |
| **Secret Ending (Post-Derg)** | `secretWin === true` | Mysterious **red lunchbox** rests permanently on the coffee counter/table. Derg occasionally spawns **inside** the room quietly eating his sandwich. All 100%-complete profiles swap the Employee of the Month frame to **Cart #128**. |

*(Note: `src/ui/breakRoomScreen.js` currently hardcodes `champion: false` and `secretWin: false`. Wire those to real save flags when Chapter 6 / secret ending ship.)*

---

## 6. Performance, WebGL / WebGPU & Reduced-Motion Notes

- **Geometry budget:** Preserve `mergeGeometries` static batching per material class in `src/levels/breakRoom.js`. Group all new static trim, baseboards, mullions, and furniture under the same **3–4 PBR material atlases** (`paint`, `metal`, `tiles`, `wood/cork`) to keep static draw calls **≤ 12**.
- **Texture budget:** Cap generated procedural `CanvasTexture` maps at `512×512` (or `1024×1024` solely for the hero waxed floor atlas). Reuse a shared grain/noise helper so textures generate in `< 35 ms` on load and dispose cleanly on dialog close.
- **No heavy post-processing:** Do **not** mount a full `EffectComposer` or `PCFSoftShadowMap` for a menu scene. Use **baked static contact-shadow decals** + subtle emissive bloom-fake radial glow decals under the marquee/lamps. This runs cleanly at 60 FPS on integrated laptops, Steam Deck, Electron, WebGL2, and future WebGPU backends.
- **Materials & WebGPU readiness:** Stick strictly to standard `MeshStandardMaterial` and `MeshBasicMaterial` (no custom raw GLSL `ShaderMaterial` patches). That guarantees clean parity with Three.js WebGPU/TSL node rendering later.
- **Memory & cleanup:** Keep tracking every generated `CanvasTexture`, `BufferGeometry`, and `Material` inside `dispose()` (same `Set` pattern already used in `breakRoom.js`).
- **Reduced motion & flashes:**
  - When `reducedMotion === true`: stop fluorescent flicker, freeze Derg in a single calm window pose, freeze the TV commercial slide, freeze microwave turntable, snap camera focus (`lerp = 1`), and halve loose prop bounce/spin (`gentle` mode in `breakRoomDrive.js`).
  - When `flashes === false`: disable fluorescent brownout flicker even if `reducedMotion` is false.
- **Readability discipline:** Leave a **wide, uncluttered driving lane** (`x ∈ [-5.2, +5.2]`, `z ∈ [-3.8, +4.2]`) between spawn and all four stations. Concentrate storytelling clutter along the perimeter walls, above eye level, and behind the window.

---

## 7. Explicit Codex Coordination Contract

To avoid merge conflicts or duplicated physics, work splits cleanly between **Gemini (visuals & set dressing)** and **Codex (Free Drive physics, collision & knockable Little Gary)**:

### Gemini owns (Presentation / Environment)
- `src/levels/breakRoom.js` — architectural shell, roof-skybox fix (wall caps, ceiling cutaway/visibility, exterior lot backdrop), procedural PBR wear maps (`albedo` / `roughness` / `normal`), static contact shadows, furniture geometry, posters, Employee of the Month, chapter evolution props, Derg window vignettes, lighting balance, and fluorescent flicker sync.
- `src/ui/breakRoomView.js` — **camera framing & `pose` values** (lowering Free Drive camera inside/below the roof plane to eliminate exposed skybox), lighting/PMREM tuning, mounting the visual mesh for Little Gary once Codex exposes its dynamic transform.
- `src/ui/styles/breakRoom.css` — keeping the HUD overlay non-intrusive around the 3D scene (broader menu art-direction pass remains separate per `playtest-BQdKtMNs.md` item 25).
- Documentation: `docs/planning/break-room-overhaul-study.md` (this file).

### Codex owns (Physics / Simulation / Save Wiring)
- `src/progression/breakRoomDrive.js` — **Free Drive handling overhaul** (`playtest-BQdKtMNs.md` item 4): bring steering, acceleration, boost feel, turn-in, and wall/prop collisions closer to regular match feel (sharing tuning constants or Rapier-lite response where practical, tested on the same controller/keyboard input).
- **Knockable Little Gary physics** (`playtest-BQdKtMNs.md` item 3): convert `state.miniGary` from a boolean spawn trigger into a dynamic loose-prop entity (radius, mass, impulse response, velocity damping, bounce, rotation, wall/shelf clamp, clean reset on exit) so the player's cart can punt Little Gary across the room. Expose `{ x, y, z, yaw, tilt, speed, hitCount }` (or attach directly to a prop object) for `breakRoomView.js` to render.
- **Station & furniture collision footprints:** Agree on exact AABBs/circles for any new perimeter furniture (fridge, table/chairs) before Gemini places meshes inside `x ∈ [-6.6, +6.6], z ∈ [-4.75, +5.7]`.
- `src/ui/breakRoomScreen.js` / save integration: wire real `champion`, `secretWin`, `chapter`, and `garyWins` flags when those milestones ship (replacing the current hardcoded `false` values).

### Shared interface checkpoint before coding
1. Agree on **Free Drive camera ceiling clearance** (`y ≤ 5.05 m` vs keeping `ceiling.visible = false` with an exterior roof apron).
2. Agree on **Little Gary prop contract** in `breakRoomDrive.js` (`state.miniGary` object vs boolean) so Gemini only binds the GLTF/actor mesh and hit-reaction anim.
3. Agree on **perimeter collision margin** (`WALL_X = 6.0` today, `Z ∈ [-4.15, +5.1]`) so no new furniture causes invisible-wall snags or clip-throughs.
