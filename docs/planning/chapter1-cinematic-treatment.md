# Chapter 1 (*Produce Problems*) — Cinematic Audit & 12-Scene Treatment

**Status:** Production-ready treatment · **Branch:** `gemini/post-playtest-presentation`
**References:** [shift-cups.md](shift-cups.md) · [shift-cups-cast.md](shift-cups-cast.md) · [shift-cups-production.md](shift-cups-production.md) · [shift-cups-work.md](shift-cups-work.md) · [playtest-BQdKtMNs.md](playtest-BQdKtMNs.md) · [produce-problems-audio.md](produce-problems-audio.md)

---

## 1. Audit vs. *Identity Theft* & *After Hours* Quality Bar

The current CAMP-05 prototype (`src/ui/cupScene.js`, `src/ui/cupShots.js`, `src/ui/cupSceneView.js`, `src/levels/cupDock.js`) proves the gating, skip safety, and audio-driven mouth sync, but falls short of the visual storytelling bar established by the *Identity Theft* (18 s) and *After Hours* (20 s) film tests.

| Dimension | Current In-Engine System (`cupScene.js` / `cupShots.js` / `cupDock.js`) | *Identity Theft* / *After Hours* Quality Bar | Required Chapter 1 Upgrade |
|---|---|---|---|
| **Story & Dialogue Depth** | `cupShots.js` gives `travel` at most one spoken line. Match 1 (`!rank`) gets only a bare 2.55 s `"arrival"` shot, which Wyatt mistook for an accidental skip. | Every scene has a visual setup, rising tension, physical comedy, and a payoff that works even with dialogue muted. | Give every first visit a multi-beat comedic exchange with setup, reaction, and payoff; reserve 1-shot trims for retries. |
| **Fixed Video vs. Live Engine** | `playIdentityCut()` in `cupScene.js` plays pre-rendered `public/cinematics/identity-theft.mp4` with hardcoded pink paint, fixed glasses/basket, burned-in English captions, and an offline 524-draw-call stage. | Dynamic in-engine rendering that reflects the player's actual equipped customization and Kevin's real `imitation` stage while keeping the exact 18 s timing and reflection gag. | Retire `identity-theft.mp4`; run Scene 6 live in-engine using `loadPlayerCustomization()`, `cupCast.js`, and a lightweight planar reflection/mirror shader. |
| **Environments & Staging** | `cupDock.js` reuses one generic loading-dock box for almost every scene, swapping only sign text and accent strips. | Dedicated micro-sets with spatial depth: reflective loading door bay, produce aisle with shutting light banks, industrial freight elevator, and break room. | Build modular Chapter 1 set pieces (Receiving Dock, Break Room, Produce Aisle, Delivery Truck Interior/Ramp, Freight Elevator, Storerooms Staging). |
| **Loss Escalation** | `cupShots.js` routes Loss 1, 2–4, 5–9, and 10+ to the exact same `"dismissal"` shot with near-identical framing and Gary's static victory grin. | Distinct locations, lighting states, and physical gags per milestone (e.g., *After Hours* 7-shot aisle shutdown for Loss 10; half-closed shutter for Loss 5). | Split `"dismissal"` into distinct shot scripts for Loss 1, Losses 2–4, Loss 5–9, and Loss 10+ (*After Hours*). |
| **Repeated Rival Lines** | `cupShots.js` falls back to `KAREN_014` (`"I have documented everything."`) on every travel cue whenever `complaints > 0` and no earlier branch wins. | Escalating rival banter that responds to the match that just ended, who won, and how many complaints/copies are on file. | Replace the `KAREN_014` fallback with a match-indexed, memory-aware exchange pool where Karen, Kevin, and Wayne answer each other. |
| **Pre-Copy Kevin Bug** | In the first Chapter 1 preview (0:29), Kevin already wears the player's paint and glasses before the player ever sees him copying. | Show the *act* of imitation first (checking reflections, matching tilts) before Kevin denies it or accuses the player. | Gate Kevin's visual copy behind a visible "studying/copying" beat (Scene 5) before Scene 6 (*Identity Theft*) and Scene 8 (*Freight Elevator*). |
| **Camera & Lighting** | Static or linear-lerp camera moves across flatly lit dock geometry; no motivated eye-lines or dramatic light cues. | Motivated camera moves (over-the-handle two-shots, low-angle boss dominance, rack-focus to Derg in background), warm/cool key contrast, practical light shutdowns. | Author per-shot camera motivation, focal lengths, and lighting shifts; honor `steadyCamera`, `reducedMotion`, and `impactFlashesEnabled`. |

---

## 2. Campaign Canon & Voice / Music Rules

All 12 scenes strictly preserve the 26 agreed decisions and cast canon:

- **Cart #128 (Player):** Silent, expressive, fully customizable (`loadPlayerCustomization()`). Temporary Employee `#0128`, `$0.00/year`, no dialogue wheel. Communicates through wheel turns, suspension leans, visor/glasses adjustments (`cartFace.js`), and deadpan pauses. Evolves from nervous rookie (Scene 1) to unflappable veteran (Scene 12).
- **Karen:** Self-Appointed Customer Service Representative. Burgundy basket, gold trim, oversized cat-eye glasses (**no hairpiece**), lidded coffee, red **TAKE A NUMBER** dispenser stuck on `001`, and a complaint binder that physically thickens with every player knockout.
- **Kevin:** Aspiring Professional Shopping Cart. Fake sponsors, energy drinks, unengraved trophy, broadcast headset mic. Copies the player gradually across wins: Stage 1 Paint → Stage 2 Pattern → Stage 3 Sunglasses → Stage 4 Basket → Stage 5 Expressions.
- **Wayne:** Senior Inventory Specialist (34 years). Faded industrial orange, taped square reading glasses (slip on impact), clipboard, taped parcels, barcode scanner, one mismatched wheel. Refuses to acknowledge Gary as his supervisor.
- **Gary:** Acting Regional Produce Manager (*Undefeated since Tuesday*). Emerald enamel, gold frame, banana-yellow accents, straight black tie with tiny banana clip, gold rectangular shades, whitewalls, price-stickered fruit (`4011`). Three approved boss phases: **Employee Orientation → Management Intervention → Hostile Work Environment**.
- **Derg (Unnamed in Chapter 1):** Faded industrial red electric cart pusher, orange safety vest, one working headlight, one squeaky replacement wheel, cracked analog watch, lunchbox. **Never named** in subtitles, UI, or Directory during Chapter 1. Loads/unloads carts, sweeps, passes the break room window, and just wants to go home. Carries the 4-note motif (`A4, C5, B4, E4`). Secret 7th boss (`Employee #0001`) with the second comic credits.
- **Later-Chapter Canon (Do Not Contradict):** Ethel is bubblegum pink and is the *only* rival who knows Derg's secret; Commander Chudwick is VERA-9's nephew (never explained).
- **Voice & Audio Rules:** Keep permanent line IDs (`KAREN_001`, `GARY_001`, etc.) for existing takes. New lines are marked `[NEW_ID · DRAFT / ElevenLabs placeholder]` for Wyatt to record and process via ElevenLabs. All scenes must play cleanly muted with readable subtitles and visual-first comedy. Music cues reference Suno briefs (Appendix).

---

## 3. Chapter 1 Complete 12-Scene Treatment

### Scene 1: Opening Introduction (*Receiving / 04:58 AM*)
**Trigger:** New Chapter 1 campaign start (before entering the Break Room).

- **Script:**
  - *Visual title card (diegetic stencil on cardboard):* `CONTENTS: SHOPPING CART / QUANTITY: 1 / ASSEMBLY REQUIRED`
  - *Diegetic badge stamp:* `CART #128 · TEMPORARY EMPLOYEE · $0.00 A YEAR`
  - **KAREN (`KAREN_001`):** "This cart is still in its packaging."
  - **KEVIN (`KEVIN_001`):** "Finally. A worthy rival."
- **Character Motivation:** Derg is half-awake on a 5 AM receiving shift and just wants to finish unpacking and clock out. Cart #128 is newly assembled and bewildered. Karen is offended by a procedural violation before the championship even starts. Kevin is desperate for a broadcast-worthy nemesis.
- **Approximate Duration:** ~19.5 seconds.
- **Shot List:**
  1. `0.0–2.5s` **EXT. LOADING DOCK — PRE-DAWN (WIDE):** Championship Transport box truck reverses flush to Receiving Bay 01. Amber hazard lights pulse.
  2. `2.5–5.5s` **INT. RECEIVING BAY (MEDIUM):** Cardboard crate sits center bay. Unnamed red attendant (Derg) rolls in from frame left, slices the tape, and lets the front flap drop to reveal Cart #128 (in the player's current customization).
  3. `5.5–8.5s` **CLOSE-UP — WHEELS & VISOR:** Derg's wrench tightens a caster; he peels the protective film off Cart #128's glasses and gives a gentle push. One wheel lets out a loud *squeak*. Derg pauses, taps the wheel once with his wrench. *Silence.* Perfect.
  4. `8.5–10.5s` **INSERT — HANDLE TAG:** Derg slaps the die-stamped `128` badge onto the handle. An off-screen PA chime calls him away; he rolls out of frame left.
  5. `10.5–13.5s` **MEDIUM TRACKING:** Left unattended on a slight ramp, Cart #128 slowly rolls forward through an inflatable/scaffolded **EMPLOYEE ORIENTATION — CHAMPIONSHIP REGISTERED** arch. Confetti bursts; a buzzer + celebratory fanfare fires.
  6. `13.5–16.5s` **MEDIUM CLOSE — KAREN:** Karen rolls into foreground, lowering her cat-eye glasses, gesturing toward the stray cardboard/film on Cart #128 (`KAREN_001`).
  7. `16.5–19.5s` **HERO LOW-ANGLE — KEVIN:** Kevin slides in from frame right, adjusting his headset mic toward an imaginary camera (`KEVIN_001`). Cart #128's glasses tilt slightly in confusion.
- **Camera Movement:** Locked wide on truck reverse → gentle dolly-in as crate opens → crisp insert cuts on wheel/badge (no floaty orbit) → smooth lateral track following Cart #128's accidental roll through the arch → whip-pan/cut to Karen's indignation → dramatic low-angle push-in on Kevin.
- **Lighting Direction:** Cool pre-dawn indigo exterior (`#17162a`) contrasting with warm sodium-vapor dock practicals (`#ffad28`). A bright overhead fluorescent snap illuminates the Registration Arch when Cart #128 crosses the sensor.
- **Character Animation Beats:** Derg's movements are economy-of-motion tired (slow head tilt on the squeak, single deadpan wrench tap). Cart #128's suspension settles nervously as the confetti falls; visor dips slightly when Karen speaks, then turns slowly toward Kevin. Karen's binder snaps shut on "packaging." Kevin pops a small wheelie/suspension flex on "worthy rival."
- **Environmental Details:** Pallets of soup cans, stacked cardboard, `04:58 AM / RECEIVING` wall readout, confetti drifting to the concrete floor. Derg is visible only from the side/back or with his badge obscured by shadow—never named.
- **Sound Cues:** Truck reversing beeps (2x), tape rip, plastic peel, loud caster squeak → metallic wrench *tink* → silence. Distant 4-note whistle (`A4, C5, B4, E4`) as Derg exits. Registration chime + confetti pop. *Suno Brief #3 (First Shift)* pizzicato bed under assembly, brass stinger on arch.
- **Optional Alternate Dialogue:** None on first launch (canonical origin).
- **Skip Behavior:** Immediately closes dialog, saves `openingSeen = true`, and lands Cart #128 cleanly in the Employee Break Room with focus on the Punch Clock.
- **Short Replay Version:** If replayed from a menu/theater, plays full cut; never auto-replays on subsequent visits to the Break Room.

---

### Scene 2: Arrival at the Break Room (*First Clock-In*)
**Trigger:** Immediately after Scene 1 on first entry to the Employee Break Room.

- **Script:**
  - *No spoken dialogue (visual-only comedic beat).*
  - *Diegetic wall poster:* `HANG IN THERE — MANDATORY OVERTIME BEGINS AT 05:00`
- **Character Motivation:** Cart #128 is taking in its bleak new workplace and spotting the four things that matter (Punch Clock, Shift Schedule, Locker, locked Arcade Machine).
- **Approximate Duration:** ~7.5 seconds.
- **Shot List:**
  1. `0.0–2.5s` **WIDE ESTABLISHING:** Break room doors swing open. Cart #128 rolls in. One fluorescent tube flickers; a lone triangle sandwich sits in the vending machine.
  2. `2.5–5.0s` **PANNING MEDIUM:** Camera glides past the four functional stations (Punch Clock, Shift Schedule board, Employee Locker, tarped/locked Arcade Machine) as Cart #128's gaze follows each one.
  3. `5.0–7.5s` **MEDIUM THROUGH WINDOW:** Cart #128 stops near the Punch Clock. Through the grimy break room window in the background, Derg slowly pushes an absurdly long train of 12 nested carts across the rainy parking lot without looking inside.
- **Camera Movement:** Smooth forward push through the doorway → motivated pan matching Cart #128's head/chassis turn across the room → subtle rack focus from Cart #128's visor to Derg outside the window, then settles into the standard Break Room menu framing.
- **Lighting Direction:** Sickly cool fluorescent overhead (`#dceeff`) with one flickering tube (disabled under `impactFlashesEnabled === false` / `reducedMotion`), warm amber glow from the vending machine, cool rainy dusk blue outside the window.
- **Character Animation Beats:** Cart #128's wheels squeak-stop on the linoleum. Visor/glasses scan left-to-right; slight suspension slump when seeing the motivational poster; subtle double-take toward the window when Derg passes.
- **Environmental Details:** Empty trophy shelf, lukewarm coffee pot, microwave timer stuck at `47:00`, one lonely vending sandwich. No exposed skybox above the ceiling/roofline.
- **Sound Cues:** Fluorescent hum + subtle flicker buzz, linoleum caster roll, distant muffled rain + faint rhythmic rattle of Derg's cart train outside, soft Punch Clock *ka-chunk* ready chime as control hands off.
- **Optional Alternate Dialogue:** None (silent protagonist beat).
- **Skip Behavior:** Snaps directly to Break Room idle camera with Punch Clock focused.
- **Short Replay Version:** Never auto-plays again; subsequent break room returns use a crisp 1.0 s settle-in (or Scene 12 after Gary).

---

### Scene 3: First Encounter with the Rivals (*Roll Call*)
**Trigger:** Selecting Match 1 (The Storerooms — Classic) from the Punch Clock / Shift Schedule for the first time.

- **Script:**
  - **WAYNE (`WAYNE_001`):** "Four carts out. I want four carts back."
  - **KAREN (`KAREN_002` · DRAFT / ElevenLabs placeholder):** "And I want a formal review of whoever signed off on Number One-Twenty-Eight."
  - **KEVIN (`KEVIN_002` · DRAFT / ElevenLabs placeholder):** "Relax, Karen. The fans love an underdog story—right before I crush it."
  - **WAYNE (`WAYNE_002` · DRAFT / ElevenLabs placeholder):** "There are no fans, Kevin. This is aisle four."
- **Character Motivation:** Wayne treats the championship like an inventory audit. Karen wants Cart #128 disqualified on a technicality. Kevin is already narrating his own highlight reel.
- **Approximate Duration:** ~14.0 seconds.
- **Shot List:**
  1. `0.0–3.8s` **MEDIUM — WAYNE:** Wayne sits by the Storerooms bay doors, tapping his clipboard with a barcode scanner beep. Looks up over his taped reading glasses at the lineup (`WAYNE_001`).
  2. `3.8–7.2s` **OVER-THE-HANDLE — KAREN:** Karen rolls half a wheel forward, her red `TAKE A NUMBER` dispenser gleaming (`001`), glaring at Cart #128 (`KAREN_002`).
  3. `7.2–10.8s` **MEDIUM CLOSE — KEVIN:** Kevin angles his chassis 45 degrees toward an empty pallet stack as if it's a press pit, lowering his headset mic (`KEVIN_002`).
  4. `10.8–14.0s` **WIDE FOUR-SHOT:** Camera pulls back to show the empty warehouse aisle—just pallets, soup cans, and fluorescent lights. Wayne deadpans (`WAYNE_002`). Cart #128 slowly looks at the empty pallets, then back at Kevin.
- **Camera Movement:** Crisp eye-level cuts establishing each rival's silhouette; final shot pulls back smoothly to reveal the comedic emptiness of the "stadium."
- **Lighting Direction:** Bright, crisp warehouse practicals (`#fff0bd`) with warm amber aisle stripes. Strong rim light on Karen's burgundy enamel and Kevin's neon decals.
- **Character Animation Beats:** Wayne's clipboard bobs as he counts; glasses slip 2 mm on his sigh. Karen's coffee lid rattles slightly with indignation; binder sits thin (0 complaints). Kevin's energy drink cans clink as he poses. Cart #128 does a slow, deadpan look-right-to-empty-aisle, look-left-to-Kevin.
- **Environmental Details:** Storerooms shelving stacked with soup cans (`47` stenciled on a nearby crate), `THE STOREROOMS` bay signage, forklift parked in deep background.
- **Sound Cues:** Barcode scanner *beep*, clipboard tap, dry warehouse room tone, faint distant PA static. *Suno Brief #3* light percussive pulse under the banter, cutting dead on Wayne's final line for comedic dryness.
- **Optional Alternate Dialogue:** None (always first-match intro).
- **Skip Behavior:** Proceeds directly to Match 1 grid countdown in The Storerooms with zero input bleed-through (flush confirm button before arming skip).
- **Short Replay Version:** On Match 1 retry, skips straight to a 1.6 s Storerooms bay-door arrival (`WAYNE_001` omitted).

---

### Scene 4: Match 1 Introduction & Aftermath (*The Storerooms Debut*)
**Trigger:** Part A (Match 1 Arrival, ~3.5 s) flows directly from Scene 3 into the arena; Part B (Match 1 Aftermath, ~11.0 s) plays on the podium/staging bay after Match 1 finishes.

- **Script (Part A — Arrival):**
  - *Title card:* `THE STOREROOMS · MATCH 1` (no spoken line; visual transition).
- **Script (Part B — Aftermath, Player Places 1st or 2nd):**
  - **WAYNE (`WAYNE_003` · DRAFT / ElevenLabs placeholder):** "I had forty-seven cans of soup when I started this shift."
  - **KAREN (`KAREN_014`):** "I have documented everything." *(if player knocked Karen out; otherwise `KAREN_004` · DRAFT: "Beginner's luck is not covered under store policy.")*
  - **KEVIN (`KEVIN_003` · DRAFT / ElevenLabs placeholder):** "Interesting paint choice. Very... bold. Not that I'm taking notes."
- **Character Motivation:** Wayne is mourning the collateral damage to his inventory. Karen is starting her paper trail. Kevin is already fixating on Cart #128's look after losing to a rookie.
- **Approximate Duration:** Part A: 3.5 s · Part B: 11.0 s.
- **Shot List (Part B):**
  1. `0.0–3.5s` **LOW-ANGLE — SCATTERED SOUP CANS:** One lone soup can rolls across the concrete and stops at Wayne's mismatched wheel. Tilt up to Wayne's devastated expression (`WAYNE_003`).
  2. `3.5–7.0s` **MEDIUM — KAREN:** Karen snaps a fresh page into her three-ring binder (`KAREN_014` or `KAREN_004`).
  3. `7.0–11.0s` **TWO-SHOT — KEVIN & CART #128:** Kevin rolls sideways, squinting through his mirrored sports glasses at Cart #128's paint (`KEVIN_003`). He quickly snaps his eyes away when Cart #128 turns toward him.
- **Camera Movement:** Ground-level tracking tilt from rolling soup can up to Wayne → snappy cut to Karen's binder → slow side-creep two-shot on Kevin eyeing Cart #128.
- **Lighting Direction:** Post-match warm-down lighting; overhead bay lights steady, slight dust motes catching key light from the Storerooms floor.
- **Character Animation Beats:** Wayne's taped glasses slide down his nose. Karen's binder visibly gains its first thick tab if `complaints > 0`. Kevin's chassis leans 6° toward Cart #128's paint, then snaps upright defensively when caught looking.
- **Environmental Details:** Skid marks on the concrete, a few overturned soup cans, scoreboard display in background showing 10/7/4/1 Cup points.
- **Sound Cues:** Hollow tin soup can rolling + *clink*, binder ring *snap*, faint camera-shutter click (Kevin's imaginary press). Soft transition into Break Room / Standings music.
- **Optional Alternate Dialogue:**
  - *If Player Places 3rd or 4th:* **KEVIN (`KEVIN_004` · DRAFT):** "Don't worry, rookie. Not everyone is built for aisle-level competition." **WAYNE (`WAYNE_003`):** still mourns his soup cans.
- **Skip Behavior:** Lands directly on the Standings/Receipt screen with all 4 standings, unlock receipts, and memories intact.
- **Short Replay Version:** On Match 1 retry, omit Part B; go straight to updated Standings receipt.

---

### Scene 5: Kevin's Developing Obsession (*The Paint Job*)
**Trigger:** Before Match 2 (The Storerooms — Blue Light Special) or immediately after the player's first finish ahead of Kevin (when `imitation` advances from 0 → 1). Fixes the pre-copy bug by showing Kevin *actively* studying and copying Cart #128 before he ever denies it.

- **Script:**
  - **KEVIN (`KEVIN_005` · DRAFT / ElevenLabs placeholder):** "What? This? No, I've been workshopping this exact shade with my sponsors for months."
  - **KAREN (`KAREN_005` · DRAFT / ElevenLabs placeholder):** "Your paint is still wet, Kevin."
  - **KEVIN (`KEVIN_006` · DRAFT / ElevenLabs placeholder):** "That's called a *gloss finish*, Karen."
- **Character Motivation:** Kevin cannot accept losing to a cart in fresh packaging, so he convinces himself that Cart #128's aesthetic is the secret to victory—while refusing to admit he's copying.
- **Approximate Duration:** ~12.5 seconds.
- **Shot List:**
  1. `0.0–3.2s` **MEDIUM — BEHIND STORAGE RACK:** Cart #128 rolls past a paint-supply pallet. In the background, Kevin peeks around a shelving upright, holding a color swatch up against Cart #128's silhouette.
  2. `3.2–6.0s` **WIPE / CUT TO STAGING BAY:** Moments later, Kevin rolls out wearing Cart #128's exact primary paint (`player.hex`). One tiny paint drip hits the concrete beside his wheel.
  3. `6.0–9.0s` **TWO-SHOT — CART #128 & KEVIN:** Cart #128 looks down at its own basket, then slowly up at Kevin. Kevin immediately gets defensive (`KEVIN_005`).
  4. `9.0–12.5s` **THREE-SHOT:** Karen rolls into frame edge, eyes narrowing behind her cat-eyes (`KAREN_005`). Kevin puffs his suspension (`KEVIN_006`).
- **Camera Movement:** Voyeuristic telephoto compression for the rack-peek shot → crisp cut to the staging bay reveal → slow deadpan pan between Cart #128 and Kevin → widen to include Karen's dry interjection.
- **Lighting Direction:** Bright overhead shop lamps; high specular highlight on Kevin's freshly painted frame so it visibly gleams wetter than his original matte decals.
- **Character Animation Beats:** Kevin ducks slightly behind the rack when Cart #128's wheels creak. On reveal, Cart #128 performs a deliberate double-take (look down at self → look at Kevin → slight eyebrow/visor lift). Kevin's headset mic bobs as he talks fast.
- **Environmental Details:** A knocked-over spray paint can in the exact `player.hex` color sitting poorly hidden behind a traffic cone.
- **Sound Cues:** Subtle aerosol *shk-shk* rattle in background of shot 1, tiny wet *plip* on shot 2, upbeat sports-interview snare roll that cuts awkwardly when Karen interrupts.
- **Optional Alternate Dialogue:** If the player has not yet beaten Kevin by Match 2, defer this scene until the first match where the player finishes ahead of Kevin.
- **Skip Behavior:** Advances cleanly to Match 2 arrival / Break Room with Kevin's `imitation >= 1` state already saved.
- **Short Replay Version:** Never repeats once seen; subsequent imitation steps (pattern, glasses, basket) appear organically in travel/match intros.

---

### Scene 6: Identity Theft (*In-Engine Replacement for `identity-theft.mp4`*)
**Trigger:** Immediately after the player earns the **Kevin · Identity Theft** stamp for the first time (finishing ahead of Kevin *after* he has already started copying the player's paint). Replaces the fixed pre-rendered video with a live in-engine Three.js scene using the player's actual customization and Kevin's real imitation progress.

- **Script:**
  - *Visual result board:* Cart #128 above Kevin (no hardcoded place number).
  - **KEVIN (`KEVIN_010` · DRAFT / ElevenLabs placeholder — replaces temp Zira cut):** "I've had this color... since I saw you with it."
  - *(Beat — Cart #128 disbelief)*
  - **KEVIN (`KEVIN_011` · DRAFT / ElevenLabs placeholder):** "That's identity theft."
- **Character Motivation:** Kevin has been caught red-handed copying Cart #128's exact look and mannerisms in a mirror reflection. His only defense is total, unblinking offense.
- **Approximate Duration:** **18.0 seconds** (preserving the exact comedic rhythm of the *Identity Theft* film test).
- **Shot List:**
  1. `0.0–2.16s` **INSERT — RESULT BOARD:** Wall-mounted bay monitor displays Cart #128 ahead of Kevin.
  2. `2.16–4.01s` **OVER-THE-HANDLE TWO-SHOT (TOWARD LOADING DOOR):** Both carts sit side-by-side facing a glossy dark-metal/glass loading door that reflects both of them clearly (live player paint/glasses/basket + Kevin's current copied look). Kevin rolls into place beside Cart #128.
  3. `4.01–6.51s` **REFLECTION CLOSE-UP:** At `4.04s`, Cart #128 tilts its sunglasses slightly. `0.617s` later, Kevin checks the reflection and copies the exact tilt. At `5.63s`, Cart #128 tilts the other way; `0.43s` later, Kevin copies it again.
  4. `6.51–9.17s` **REACTION TWO-SHOT:** Cart #128 freezes, then slowly turns its chassis toward Kevin. Eye contact. Hold the silence.
  5. `9.17–10.33s` **MEDIUM CLOSE — KEVIN:** Kevin rolls half a wheel closer and ratchets his broadcast headset microphone down into position. Red "live" LED blinks on.
  6. `10.33–13.33s` **CLOSE-UP — KEVIN:** At `10.42s`: *"I've had this color"* (total conviction). At `11.89s`: *"since I saw you with it."* (delivered as airtight legal evidence).
  7. `13.33–14.02s` **CLOSE-UP — CART #128:** Deadpan disbelief. One tiny suspension spring click.
  8. `14.02–15.75s` **PUSH-IN — KEVIN:** At `14.04s`: *"That's identity theft."* Kevin leans in aggressively, finishing by `15.61s`. Never winks at the joke.
  9. `15.75–18.0s` **WIDE REFLECTION:** In the background behind them, Derg rolls past pushing a stray cart. Cart #128 adjusts its glasses one last time. `0.55s` later, Kevin reflexively copies it. Cut to black.
- **Camera Movement:** Locked board insert → motivated over-the-handle framing into the mirror → tight reflection framing → slow push-in as Kevin lowers his mic → tight singles for the accusation → wide pullback to catch Derg + the final involuntary copy.
- **Lighting Direction:** Dramatic low-key loading bay: cool steel rim light from the reflective door, warm overhead spot isolating the two matching carts, tiny red emissive dot on Kevin's mic boom.
- **Character Animation Beats:** Driven directly by `cartFace.js` (`animateVisor` tilt) and `cupCast.js` (Kevin's trophy rattle, headset mic boom pivot). Every tilt is mirrored with exact sub-second delay (`0.617s`, `0.43s`, `0.55s`).
- **Environmental Details:** Glossy loading bay door with real-time planar reflection (or lightweight mirror camera pass budgeted under 120 draw calls for 60 FPS live play), bay monitor, Derg crossing in the deep background at `15.75s`.
- **Sound Cues:** Result chime + distant truck hum (`0–2.16s`), caster squeak + trophy rattle (`2.16–4.01s`), two plucked pizzicato notes per visor tilt (`4.01–6.51s`), music cuts dead on catch (`6.51s`), mic ratchet + live-light *blip* + mic pop (`9.17s`), single spring click (`13.33s`), final two plucked notes (`15.75s`).
- **Optional Alternate Dialogue:** None—this is the signature stamp payoff. (If `reducedMotion` is enabled, show a crisp static reflection still + full subtitles + Continue button, preserving the stamp.)
- **Skip Behavior:** Stamp and Kevin's parts (headset + sports glasses) are saved *before* playback; skipping immediately returns to the post-match flow with no duplicate reward.
- **Short Replay Version:** One-time stamp unlock scene; does not auto-replay on later wins over Kevin.

---

### Scene 7: Travel Between Home & Away Arenas (*On the Road*)
**Trigger:** Boarding the Championship Transport truck for Away Match 3 (The Storerooms → Cart Rave) and returning Home for Match 5 (Night Shift → The Storerooms). Replaces repetitive single-line `KAREN_014` cues with escalating multi-character exchanges.

- **Script (Outbound — To Cart Rave, Match 3):**
  - **WAYNE (`WAYNE_001`):** "Four carts out. I want four carts back."
  - **KEVIN (`KEVIN_007` · DRAFT / ElevenLabs placeholder):** "Shotgun! My publicist says I need window light."
  - **KAREN (`KAREN_003`):** "I specifically requested an aisle seat."
- **Script (Return — Home to The Storerooms, Match 5):**
  - **KAREN (`KAREN_006` · DRAFT / ElevenLabs placeholder):** "That rooftop was an OSHA nightmare. I am adding six pages."
  - **WAYNE (`WAYNE_004` · DRAFT / ElevenLabs placeholder):** "We're going home. Nobody touch the soup display."
  - **KEVIN (`KEVIN_009` · DRAFT / ElevenLabs placeholder):** "Home-field advantage? Please. Every aisle is my aisle."
- **Character Motivation:** Derg is efficiently loading four bickering carts like freight. Karen treats the box truck like first-class airfare. Kevin wants top billing. Wayne just wants everyone accounted for.
- **Approximate Duration:** ~11.5 seconds (covers background arena preloading).
- **Shot List:**
  1. `0.0–4.5s` **LOADING RAMP (MEDIUM WIDE):** The four carts roll up the ramp into the **CART CLASH CHAMPIONSHIP TRANSPORT** truck. Kevin tries to cut ahead; Karen blocks him (`WAYNE_001` → `KEVIN_007` → `KAREN_003`).
  2. `4.5–6.5s` **MEDIUM — DERG:** Derg locks the cargo straps, checks his cracked watch, and pulls the roll-up door down.
  3. `6.5–9.0s` **EXT. STREET TRACKING:** The box truck cruises past dusk/neon streetlights toward the destination skyline (magenta neon for Cart Rave; warm dawn/warehouse glow for Storerooms).
  4. `9.0–11.5s` **ARRIVAL BAY:** Roll-up door rises; destination lighting and music spill inside. Derg unloads the carts. Title card: `CART RAVE` (or `THE STOREROOMS`).
- **Camera Movement:** Steady ramp framing → crisp cut to Derg pulling the shutter → smooth side-tracking shot matching truck speed (disabled under `steadyCamera` in favor of a locked wide pass) → interior-to-exterior reveal as the door lifts.
- **Lighting Direction:** Shifts smoothly from origin palette (amber warehouse) to destination palette (violet/cyan bass glow for Cart Rave; industrial sodium for Storerooms).
- **Character Animation Beats:** Kevin nudges forward eagerly; Karen's wheels brake-lock to cut him off. Inside the truck, subtle suspension sway over road bumps. Derg's single headlight illuminates the ramp.
- **Environmental Details:** Passing streetlamps, destination signage (`CART RAVE` speakers / `RECEIVING 01` racks), cargo tie-down straps.
- **Sound Cues:** Ramp clatter, strap ratchet, roll-up door slam, truck engine hum + rhythmic road thumps, *Suno Brief #3* travel loop crossfading into the destination arena's music track as the door opens.
- **Optional Alternate Dialogue (Memory-Aware Pool — No `KAREN_014` Loops):**
  - *If Karen has ≥ 2 complaints:* **KAREN (`KAREN_014`):** "I have documented everything." **WAYNE (`WAYNE_005` · DRAFT):** "Put it in the glovebox, Karen."
  - *If Player leads standings:* **KEVIN (`KEVIN_012` · DRAFT):** "Enjoy the view from first. The air is thin up there."
- **Skip Behavior:** If the destination arena is still loading, shows a clean loading slate until ready, then drops straight into the arena intro. Never exposes an empty arena or loses input focus.
- **Short Replay Version:** On any match retry, plays only the 1.6 s arrival bay door-lift (`arrival` shot).

---

### Scene 8: The Night Shift Freight Elevator (*Locked-In Approved Scene*)
**Trigger:** First trip to Match 4 (Away — Night Shift). **Exact dialogue and beats locked by Wyatt in `playtest-BQdKtMNs.md`.** Rendered live in-engine using current player customization and Kevin's actual `imitation` progress.

- **Script (LOCKED):**
  - **WAYNE (`WAYNE_006` · DRAFT / ElevenLabs placeholder):** "Nobody touch anything."
  - *(Karen immediately presses the emergency assistance button.)*
  - **KAREN (`KAREN_007` · DRAFT / ElevenLabs placeholder):** "I'd like to speak to whoever authorized this transportation."
  - *(Kevin rolls beside Cart #128, wearing the player's exact paint and glasses—or his current highest imitation stage if < 3.)*
  - **KEVIN (`KEVIN_008`):** "We have completely different styles."
  - *(Cart #128 adjusts its glasses. Kevin adjusts his. Cart #128 slowly turns toward him.)*
  - **KEVIN (`KEVIN_013` · DRAFT / ElevenLabs placeholder):** "Stop doing that."
  - *(The elevator stops unexpectedly. Doors slide open onto a restricted corporate floor. Derg is standing there with a mop. Everyone freezes. Derg silently presses the close-door button.)*
  - **WAYNE (`WAYNE_007` · DRAFT / ElevenLabs placeholder):** "You didn't see that."
  - *(Cut to rooftop. Lightning strikes. Music explodes.)*
  - *Title card:* `NIGHT SHIFT`
- **Character Motivation:** Wayne knows this freight elevator is off-limits. Karen refuses to ride in silence. Kevin is deep in denial. Derg is mopping a floor nobody is supposed to know exists and wants zero witnesses.
- **Approximate Duration:** ~21.0 seconds.
- **Shot List:**
  1. `0.0–3.0s` **INT. FREIGHT ELEVATOR (WIDE):** Heavy steel doors grind shut on all four carts. Dramatic orchestral music begins to build. Wayne warns the group (`WAYNE_006`).
  2. `3.0–6.2s` **MEDIUM — KAREN & CONTROL PANEL:** Without a half-second of hesitation, Karen bumps the glowing red `EMERGENCY ASSISTANCE` button with her front rim (`KAREN_007`).
  3. `6.2–9.5s` **TWO-SHOT — KEVIN & CART #128:** Kevin rolls right beside Cart #128 (`KEVIN_008`).
  4. `9.5–12.5s` **TIGHT TWO-SHOT:** Cart #128 tilts its glasses. Kevin reflexively tilts his to match. Cart #128 slowly rotates 30° to stare directly at Kevin (`KEVIN_013`).
  5. `12.5–17.0s` **ELEVATOR DOORS OPEN (WIDE POV):** Elevator jolts to an unscheduled stop. *Ding.* Doors part to reveal a dimly lit, pristine **RESTRICTED — CORPORATE** hallway. Derg stands dead center with a mop and bucket. Dead silence. All four carts freeze. Derg stares blankly for 1.5 seconds, reaches out, and taps `DOOR CLOSE`. Doors grind shut.
  6. `17.0–18.8s` **CLOSE-UP — WAYNE:** Wayne doesn't even look up from his clipboard (`WAYNE_007`).
  7. `18.8–21.0s` **EXT. NIGHT SHIFT ROOFTOP (WIDE):** Hard cut to rain-slicked rooftop. A bright lightning flash (softened if `impactFlashesEnabled === false`) illuminates the skyline. Orchestral music explodes. `NIGHT SHIFT`.
- **Camera Movement:** Claustrophobic, slightly low interior framing that tightens during Kevin's copying gag → abrupt jolt shake on the unscheduled stop → symmetrical Kubrick-style center framing on Derg with the mop → hard cut to sweeping rooftop reveal.
- **Lighting Direction:** Dim amber caged bulb inside the elevator cage; red button glow on Karen; stark cool-white corporate corridor light spilling in when the doors open on Derg; stormy midnight blue + lightning rim on the rooftop.
- **Character Animation Beats:** Karen's bumper-tap on the button is instant and petty. Kevin's glasses mirror Cart #128's `cartFace.js` tilt. When the doors open on Derg, *every* cart's idle bounce stops completely (total freeze). Derg's single slow wheel-nudge to the close button is pure deadpan.
- **Environmental Details:** Scuffed freight elevator cage, floor indicator flickering past `B2`, `3`, `??`, mop bucket + wet floor sign in the corporate corridor.
- **Sound Cues:** Heavy elevator chain rumble, orchestral tension swell (building from 0–12.5s), emergency button *buzz*, elevator *DING*, abrupt total music cutoff when Derg appears (only fluorescent hum + mop drip), door close grind, massive thunderclap + orchestral hit on `NIGHT SHIFT`.
- **Optional Alternate Dialogue:** If Kevin's `imitation === 0` (player never beat Kevin before Match 4), Kevin still rolls up and mimics Cart #128's glasses tilt, using `KEVIN_008` as his usual bravado—preserving the gag without breaking canon.
- **Skip Behavior:** Loads directly onto the Night Shift rooftop grid with zero input bleed.
- **Short Replay Version:** On Match 4 retry, plays a 1.6 s elevator-doors-opening-on-rooftop shot (`NIGHT SHIFT`).

---

### Scene 9: Final Qualification & Gary's Arrival (*Acting Regional Produce Manager*)
**Trigger:** Entering the Chapter 1 Finale after qualifying in Top 2 across the 5 regular matches.

- **Script (First Arrival — Player Qualified 1st):**
  - *Title card:* `GARY · UNDEFEATED SINCE TUESDAY`
  - **GARY (`GARY_006`):** "You may address me as Acting Regional Produce Manager."
- **Script (First Arrival — Player Qualified 2nd):**
  - *Title card:* `GARY · UNDEFEATED SINCE TUESDAY`
  - **GARY (`GARY_007`):** "Second place. How very nearly impressive."
- **Character Motivation:** Gary treats a supermarket produce showdown like a royal coronation. He is mildly amused that a temporary cart made it this far.
- **Approximate Duration:** ~11.5 seconds.
- **Shot List:**
  1. `0.0–2.8s` **WIDE — PRODUCE BAY:** The Storerooms loading bay has been transformed with velvet-rope stanchions, golden spotlights, and stacked emerald banana crates. The `PRODUCE / 01 — MANAGEMENT ONLY` shutter rises slowly.
  2. `2.8–5.5s` **LOW-ANGLE HERO REVEAL:** Golden backlight cuts through light mist. Gary rolls forward in slow, regal precision—emerald enamel gleaming, whitewalls spotless, straight black tie with tiny banana clip. Title card: `GARY · UNDEFEATED SINCE TUESDAY`.
  3. `5.5–7.5s` **CLOSE-UP — BANANA INSPECTION:** Gary lifts/nudges a single banana with a `4011` price sticker, inspects it with grave seriousness, and straightens his tie.
  4. `7.5–11.5s` **MEDIUM CLOSE — GARY:** Gary finally looks down over his gold rectangular shades at Cart #128 (`GARY_006` or `GARY_007`). Cut to Cart #128 squaring its wheels, ready.
- **Camera Movement:** Slow regal low-angle crane-up on Gary's entrance → crisp insert on the banana sticker & tie → deliberate push-in as he delivers his title.
- **Lighting Direction:** Theatrical warm gold key light (`#ffba35`) + emerald rim bounce (`#57ffb4`) against deep shadowed warehouse racks.
- **Character Animation Beats:** Gary's tie straightens with a crisp micro-snap; his gold shades tilt down slightly when judging Cart #128. Cart #128's posture is noticeably steadier than in Scene 1—no nervous wobble.
- **Environmental Details:** Velvet stanchions, `4011` banana crates, engraved oversized manager badge gleaming on Gary's front.
- **Sound Cues:** Heavy shutter rise, *Suno Brief #1 (Produce Under Supervision)* 4-bar operatic horn + choir entrance (6.7 s), subtle cloth-brush sound on tie adjustment, ducking cleanly under Gary's voice.
- **Optional Alternate Dialogue:**
  - *Boss Retry / Rematch (`GARY_009`):* "Again? Very well." (Plays over a single ominous funeral-organ chord from *Suno Brief #2* before dropping straight into the battle loop.)
- **Skip Behavior:** Starts the Gary encounter cleanly at the active checkpoint phase with the 150 s clock ready.
- **Short Replay Version:** On rematch/checkpoint retry, plays a brisk 2.95 s shot (`GARY_009`, title `GARY / PHASE [N]`).

---

### Scene 10: Gary's Phase Transitions (*Orientation → Intervention → Hostile Work Environment*)
**Trigger:** Mid-fight in-engine transitions when Gary crosses Phase 1→2 and Phase 2→3 thresholds (match clock pauses cleanly during each transition).

- **Script (Phase 1 → Phase 2: *Management Intervention*):**
  - *Title card:* `MANAGEMENT INTERVENTION`
  - **GARY (`GARY_010` · DRAFT / ElevenLabs placeholder):** "Unacceptable. I am escalating this to a formal write-up."
- **Script (Phase 2 → Phase 3: *Hostile Work Environment*):**
  - *Store Intercom PA (`GARY_005`):* "Attention shoppers. There has been an incident in Produce."
  - *Title card:* `HOSTILE WORK ENVIRONMENT`
  - **GARY (`GARY_011` · DRAFT / ElevenLabs placeholder — APPROVED QUOTE):** "I HAVE GIVEN THIS COMPANY THE BEST SIX MONTHS OF MY LIFE!"
- **Character Motivation:** Gary's royal composure cracks under pressure. By Phase 3, his pride as a six-month acting manager completely unravels into operatic meltdown.
- **Approximate Duration:** Phase 1→2: ~4.5 s · Phase 2→3: ~8.5 s.
- **Shot List (Phase 1 → 2):**
  1. `0.0–2.0s` **MEDIUM — GARY:** Gary's suspension surges upward; he scales larger as armored produce crates clamp onto his flanks.
  2. `2.0–4.5s` **CLOSE-UP — GARY:** Gold glasses tilt down in anger (`GARY_010`). Multiple bananas prime in his crate launchers.
- **Shot List (Phase 2 → 3):**
  1. `0.0–2.5s` **WIDE — ARENA LIGHTS FAIL:** Overhead warehouse lights snap off; emergency red strobes (steady red under `impactFlashesEnabled === false`) wash the floor. Industrial refrigeration vents hiss open with cold blue mist.
  2. `2.5–5.5s` **LOW-ANGLE — TRANSPORTER RISE:** Store intercom crackles (`GARY_005`). Hydraulics lift Gary to his largest size—refrigeration pipes, folding launchers, one tiny rotating amber beacon. His original cart sits inside; his tie hangs crooked, one lens of his gold glasses cracks, and loose bananas scatter.
  3. `5.5–8.5s` **DRAMATIC PUSH-IN:** Gary's suspension shakes with unhinged rage as he bellows (`GARY_011`). Cut immediately back to gameplay camera.
- **Camera Movement:** Punchy low-angle push-in on Phase 2 clamp → dramatic wide-to-low-angle tilt on Phase 3 hydraulic lift, with subtle camera rumble (disabled under `steadyCamera`).
- **Lighting Direction:** Phase 2: harsher amber overhead + rim. Phase 3: blackout → emergency crimson wash (`#ef3452`) + icy cyan refrigeration vent glow (`#23ebf7`).
- **Character Animation Beats:** Phase 2: sharp mechanical crate lock-on, angry brow/visor dip. Phase 3: tie snaps crooked, glass crack decal pops on, frantic suspension tremor on "SIX MONTHS OF MY LIFE!"
- **Environmental Details:** Shattered crate wood from Phase 2, frost creeping across the concrete vents, loose `4011` bananas bouncing off the floor.
- **Sound Cues:** Hydraulic hiss + metal lock-in (Phase 2); breaker *CLUNK* + emergency alarm + PA feedback chime (`GARY_005`) + low organ chord & full Latin choir swell (*Suno Brief #1*, Phase 3 loop).
- **Optional Alternate Dialogue:** None (core boss beats).
- **Skip Behavior:** Immediately finishes the phase-state swap, restores gameplay camera and HUD, and unpauses the match clock.
- **Short Replay Version:** On checkpoint retry starting directly in Phase 2 or Phase 3, transitions do not replay (uses Scene 9's short `GARY_009` entrance instead).

---

### Scene 11: Victory & Defeat Scenes (*After Hours* & *That Was Organic*)
**Trigger:** Defeat against Gary (escalating by `losses`: 1, 2–4, 5–9, 10+) or First Victory over Gary.

#### Part A: Defeat Escalation
- **Loss 1 (`GARY_002`, ~5.0 s):**
  - *Script:* **GARY (`GARY_002`):** "You'll never understand the responsibility of managing fresh produce."
  - *Staging:* Low-angle from Cart #128's defeated position on the floor. Gary straightens his tie, inspects a banana, and delivers the line without even looking up.
- **Losses 2–4 (`GARY_008`, ~3.2 s):**
  - *Script:* **GARY (`GARY_008`):** "Produce remains under my supervision."
  - *Staging:* Medium shot; Gary buffs a slight scuff off his gold rim—relief barely hidden behind formal poise.
- **Losses 5–9 (`GARY_003`, ~3.5 s):**
  - *Script:* **GARY (`GARY_003`):** "You're still here?"
  - *Staging:* Start on a halfway-closed metal produce shutter. It stops lowering. A pair of gold rectangular glasses peeks underneath. Gary drops the royal voice for one bewildered second.
- **Loss 10+ — *After Hours* (`GARY_004`, ~20.0 s, adapted live in-engine from the approved 20 s film test):**
  - *Script:* **GARY (`GARY_004`):** "My shift ended twenty minutes ago."
  - *Shot List:*
    1. `0.0–3.5s` Side-to-front move on Gary; hold his victory smile until a store-closing chime interrupts the ambience.
    2. `3.5–8.5s` Pull back down the produce aisle. Three banks of overhead lights shut off back-to-front. Rack focus to the unnamed red attendant (Derg) pushing six nested carts past the end of the aisle with one squeaky wheel. Gary watches him pass.
    3. `8.5–10.7s` Close-up on Gary's tie: he squares it, it holds for a beat, then slips crooked past center. He gives up.
    4. `10.7–13.5s` Gary looks up. Cut to wall clock reading `10:20` beside a `STORE CLOSES AT 10 PM` sign (two audible second-hand ticks).
    5. `13.5–17.75s` Close-up as Gary turns back to Cart #128. Glasses settle. Deliver `GARY_004`. Hold the exhausted beat.
    6. `17.75–20.0s` Return to wide aisle shot. The last light clicks off. Gary is still standing there in the dark. One faint squeak off-screen.
  - *Short Replay (Losses 11+):* Jumps straight to Shot 5–6 (~3.0 s).

#### Part B: First Victory (*The Organic Requiem*, ~11.5 s)
- **Script:**
  - **GARY (`GARY_001`):** "That was organic."
  - *Diegetic folder insert:* `OPERATION CART RECOVERY — CLASSIFIED`
- **Character Motivation:** Gary is defeated not just physically, but spiritually—undone by his own produce. The classified folder plants the first seed of the overarching conspiracy.
- **Shot List:**
  1. `0.0–3.2s` **LOW-ANGLE TRACKING:** Total silence. A single loose banana slides across the concrete floor and gently bumps Gary's whitewall tire.
  2. `3.2–4.5s` **EXTREME CLOSE-UP:** The tiny `4011` price sticker on the banana.
  3. `4.5–8.0s` **MEDIUM CLOSE — GARY:** Gary looks down. His gold glasses slip down his nose. Hold 1.6 seconds of pure silence. Quietly, devastated: `GARY_001`. The *Organic Requiem* cello and choir swell *after* the word "organic."
  4. `8.0–11.5s` **HARD CUT TO BLACK → DESK INSERT:** A manila folder stamped `OPERATION CART RECOVERY / CLASSIFIED` slides into a pool of lamp light. Four distant acoustic/whistled notes (`A4, C5, B4, E4`). Cut to black.
- **Camera Movement:** Ground-level tracking with the banana → crisp macro insert → slow mournful push-in on Gary → overhead locked insert on the classified folder.
- **Lighting Direction:** Victory uses stark, quiet theatrical spotlighting on Gary in a dim bay; the folder insert uses a single warm desk-lamp cone against pitch black.
- **Character Animation Beats:** Gary's tie hangs limp; glasses slip slowly without him fixing them.
- **Environmental Details:** Fallen produce crates, stray `4011` banana, barcode strip on the classified folder.
- **Sound Cues:** Soft banana *thud* against rubber tire, 1.6 s dead silence, `GARY_001`, *Suno Brief #2 (The Organic Requiem)* bowed cello + church organ + choir swell (6.7 s), folder slide + 4-note Derg motif (`A4, C5, B4, E4`).
- **Optional Alternate Dialogue:** None on first victory; subsequent victory replays can use a brisk 3.5 s podium wrap.
- **Skip Behavior:** Preserves all victory rewards, Gary full look, stamps (`Perfect Attendance` / `Produce Liability`), and loss counters identically.

---

### Scene 12: Return to the Break Room (*Produce Champion*)
**Trigger:** Returning to the Employee Break Room immediately after defeating Gary for the first time.

- **Script:**
  - *No spoken dialogue (silent protagonist payoff + environmental storytelling).*
  - *Diegetic wall additions:* Framed **PRODUCE PROBLEMS CHAMPION** trophy on the shelf; Gary's miniature souvenir banana; Karen's taped-up formal complaint memo; an unsolicited signed glossy photo of Kevin (`"TO MY #1 FAN — KEVIN"`).
- **Character Motivation:** Cart #128 has survived its first shift, earned respect (and grudges), and is no longer a bewildered rookie in cardboard.
- **Approximate Duration:** ~9.0 seconds.
- **Shot List:**
  1. `0.0–3.0s` **WIDE — BREAK ROOM:** Cart #128 rolls back in—posture confident, wheels steady. The fluorescent light is still slightly humming, but the room now feels lived-in.
  2. `3.0–6.0s` **PANNING DETAIL:** Camera glides across the newly populated shelf: the Chapter 1 trophy, Karen's stapled complaint memo, Kevin's signed headshot, and a new **NIGHT SHIFT** posting pinned to the Shift Schedule board.
  3. `6.0–9.0s` **MEDIUM — WINDOW:** Cart #128 rolls to the Punch Clock. Outside the rain-streaked window, Derg is sitting on an overturned milk crate, silently eating a sandwich while staring at the parking lot. He checks his watch, then rolls out of view.
- **Camera Movement:** Confident steady tracking shot → smooth showcase pan over the new break room props → gentle rack focus to Derg outside the window, settling into Break Room menu control.
- **Lighting Direction:** Warm golden bounce off the new trophy contrasting with the cool break room fluorescents; rainy dusk blue outside the window.
- **Character Animation Beats:** Cart #128 gives a subtle, confident visor-nod toward the trophy shelf (replacing Scene 2's nervous slump).
- **Environmental Details:** All newly unlocked break room props are physically present and knockable in Free Drive afterward.
- **Sound Cues:** Warm, understated reprise of the *First Shift* theme on upright bass and pizzicato strings; distant muffled rain; soft Punch Clock ready chime.
- **Optional Alternate Dialogue:** None.
- **Skip Behavior:** Immediately lands in the evolved Break Room with all Chapter 1 rewards and Chapter 2 teaser visible on the Shift Schedule.
- **Short Replay Version:** One-time milestone scene; future returns use the standard 1.0 s Break Room entry.

---

## 4. Appendix: Suno Music Briefs (Chapter 1)

| Track | Use | Tempo / Key / Meter | Instrumentation & Mood | Structure & Transitions |
|---|---|---|---|---|
| **1. Produce Under Supervision** | Gary Boss Fight (Phases 1–3) | `144 BPM` · D minor · `4/4` | Grand comic opera played 100% straight. Regal French horns, rapid strings, low male Latin choir (sustained vowels, no lead singer), severe descending 3-note brass answer every 8 bars, crisp timpani. | **4-bar intro** (~6.7 s) for Scene 9 entrance → **3 matching 32-bar loops** (~53.3 s each, clean downbeat cuts): Loop 1 (strings/horns), Loop 2 (+timpani/bass choir for *Management Intervention*), Loop 3 (low organ chord + brass swell + full choir for *Hostile Work Environment*). Duck under intercom (`GARY_005`); hard stop on KO. |
| **2. The Organic Requiem** | Gary First Defeat (Scene 11B) & Rematch Funeral | `72 BPM` · D minor · `4/4` | Bowed solo cello, quiet church organ, mournful choir entering on beat 3. State-funeral gravity for a single banana. No percussion or lead vocal. | **2 bars (~6.7 s)** one-shot. Leave first 1.6 s clear for `"That was organic."`, swell immediately after, end on unresolved chord into the Classified folder cut. **Rematch Escalation:** Open Scene 9 rematches (`GARY_009`) with a heavier, full-choir funeral organ chord from this theme before snapping into Track 1. |
| **3. First Shift (Delivery & Travel)** | Opening (Scene 1), Break Room (Scenes 2 & 12), Travel (Scene 7) | `120 BPM` · A minor · `4/4` | Earnest pre-dawn orchestral sports coverage. Pizzicato strings, soft upright bass, brushed snare, muted brass. Distant quiet whistle playing Derg's 4-note motif: **`A4, C5, B4, E4`**. Small ceremonial fanfare for the registration arch. No vocals. | **16-bar source (~32 s)**. Cut bars 1–4 for delivery/assembly, bars 5–12 loopable for truck travel (crossfade into arena music when bay door opens), bars 13–16 for Break Room settle. Keep whistle clear of dialogue. |
| **4. Freight Elevator Tension** | Night Shift Elevator (Scene 8) | `110 BPM` · C minor · `4/4` | Creeping low strings, pulsing timpani, building brass crescendo—played like a heist/thriller. | **12.5 s continuous build** that **cuts to dead silence** the instant the elevator doors open on Derg with a mop, followed by a massive orchestral + thunder sting on the rooftop cut (`NIGHT SHIFT`). |
