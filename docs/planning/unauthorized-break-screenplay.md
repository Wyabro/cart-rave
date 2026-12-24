# Chapter 2 — *Unauthorized Break* Screenplay & Production Log

Picking up immediately after [Chapter 1 Scene 10 (*One Minute Late*)](produce-problems-screenplay.md#scene-10--one-minute-late) (`8:15 → 8:16` on the break-room clock, security camera swinging toward Kevin), Chapter 2 shifts the crew onto the **Night Shift** rooftop checkpoint under **Officer Earl** (Director of Overnight Loss Prevention) and **Greg** (Undercover Loss Prevention).

---

## Scene 1 — *Zero Tolerance*

- **Cue / ID:** `zeroTolerance` (`ch2-s1-zero-tolerance`)
- **Runtime:** `24.0 s` (`720` frames @ `30 fps`)
- **Location:** Night Shift rooftop security checkpoint outside the `PH` freight elevator penthouse
- **Cast:** Greg (Undercover Loss Prevention), Officer Earl (Director of Overnight Loss Prevention), Karen, Kevin (with live Chapter 1 imitation continuity), Player (live in-engine paint, pattern, sunglasses, basket, and menu name)
- **Rules held:** Zero people on screen, zero cart limbs, live customized Player cart + Kevin imitation, GSAP paused timeline with deterministic forward/reverse/direct seeking, `createLens` enhanced finish, and `reducedMotion` / `steadyCamera` / `impactFlashesEnabled` parity.
- **Files:**
  - Direction & timeline: [`src/ui/zeroToleranceShots.js`](../../src/ui/zeroToleranceShots.js)
  - Stage & live cast: [`src/levels/zeroTolerance.js`](../../src/levels/zeroTolerance.js)
  - Hero rigs & checkpoint set: [`src/levels/zeroToleranceProps.js`](../../src/levels/zeroToleranceProps.js)
  - Acting tracks: [`src/ui/cupActing.js`](../../src/ui/cupActing.js) (`moods.zeroTolerance`)
  - Underscore generator: [`scripts/cine/zero-tolerance-score.mjs`](../../scripts/cine/zero-tolerance-score.mjs) → `public/sounds/cup/UB01-patrol.opus`
  - Unit tests: [`tests/ui/zeroTolerance.test.js`](../../tests/ui/zeroTolerance.test.js)

### Shot & Beat Table

| # | Beat ID | Window (s) | Line ID | Spoken Line | Visual & Silent Gag |
|---|---|---:|---|---|---|
| 1 | `checkpoint` | `0.0–3.2` | — | *(silent)* | Rooftop wide under sweeping security spotlight. `OVERNIGHT SECURITY / ZERO TOLERANCE / BREAK LIMIT: 15 MIN` sign left; closed `PH` freight elevator center; Greg crouching behind a single reflective traffic cone in a bright neon `UNDERCOVER LOSS PREVENTION` vest. |
| 2 | `undercover` | `3.2–6.4` | `UB01_GREG_01` (`@ 0.25`) | *"They still haven't detected my presence."* | Medium on Greg behind his tiny cone, walkie-talkie red TX LED blinking, fake bushy mustache gleaming. Behind him, the `PH` elevator dings and doors slide open onto the crew. |
| 3 | `blocked` | `6.4–9.4` | `UB01_KAREN_01` (`@ 0.35`) | *"Greg, you're blocking the elevator."* | Over-the-shoulder past Greg's glowing `UNDERCOVER LOSS PREVENTION` vest backplate onto Karen braking in the illuminated doorway, `TAKE A NUMBER 001` reel perched atop her basket, glaring flatly. |
| 4 | `compromised` | `9.4–13.0` | `UB01_GREG_02` (`@ 0.35`) | *"My cover has been compromised."* | Tight on Greg: fake mustache slips crooked across his shocked O-mouth, front wheels whip left/right, then wide retreat as Greg scoots sideways into the shadows dragging his traffic cone with him. |
| 5 | `searchlight` | `13.0–16.8` | `UB01_EARL_01` (`@ 0.85`) | *"Zero tolerance on the overnight shift."* | Rooftop spotlight locks onto Kevin as the crew rolls out. Hero 3/4 entrance of **Officer Earl**: navy striped hull, silver-mirror aviator visor, golden `AUTHORIZED PERSONNEL / OVERNIGHT SECURITY` push-bumper, tiny peaked cap, glowing searchlight, basket CRT monitor, and Stage 1 telescopic antenna zipping skyward against the Night Shift skyline. |
| 6 | `sixteen` | `16.8–20.8` | `UB01_EARL_02` (`@ 0.35`) | *"Sixteen minutes. The limit was fifteen. This is a security incident."* | Square-on close-up onto Earl's green-phosphor CRT (`REC CAM-04 BREAK ROOM / BREAK START 8:00 / 08:16 / UNAUTHORIZED BREAK +01:00`), cutting to a tense standoff as Earl closes in and extends Stage 2 of his absurdly tall telescopic antenna against trembling Kevin. |
| 7 | `lockdown` | `20.8–24.0` | — | *(silent + title card)* | Motorized red-and-white security barrier slams shut with amber strobe pulse; Kevin inches nervously behind Player; Player swivels dead-on into the camera lens with a stoic stare as Greg peeks from behind his cone on the left. Title card: **`CHAPTER 2 · UNAUTHORIZED BREAK`**. |

### Audio & Temporary Voice Status

- **Underscore (`public/sounds/cup/UB01-patrol.opus`, 24.0 s):** Original procedural stealth upright bass, brushed clicks, vibraphone chords, and authoritative procedural brass rendered via [`scripts/cine/zero-tolerance-score.mjs`](../../scripts/cine/zero-tolerance-score.mjs), paired with deterministic Web Audio Foley in `src/ui/cupSceneSound.js` (walkie squelch, elevator ding/slide, cone concrete scrape, searchlight relay clack, dual telescopic antenna zips, barrier slam, and alarm pings).
- **Dialogue (`public/sounds/cup/UB01_*.opus`):** Five temporary internal TTS timing takes (Microsoft Mark for Greg, Zira for Karen, David pitched low for Officer Earl). Replace with final recorded human performances before Steam release; `prepareCupVoices()` automatically extends any beat whose replacement take exceeds the base beat window without shifting picture timing.

### Eight-Pass Verification Summary

All eight passes in [`docs/guides/cinematic-workflow.md`](../guides/cinematic-workflow.md) ran against real GPU Chrome into `.diag-captures/cine-ch2-s1-zero-tolerance/`:

1. **Pass 01 (Blocking & Layout):** Byte-identical forward/reverse seeks verified. Fixed crew clearance behind closed elevator doors, flipped Beat 3 reverse angle to hero speaking Karen, elevated Earl's CRT above basket rim for unobstructed square-on framing, moved barrier post out of Beat 7 sightline, and closed telescopic antenna stage overlaps.
2. **Pass 02 (Clay & Acting):** Rendered 8 fps silent `clay.mp4` + stills. Verified Greg's crooked mustache drop, Karen's scowl, Kevin's trembling squiggle-mouth, Player's stoic deadpan lens turn, hugged Greg's vest panels flush to basket taper, bolted Earl's push-bumper and CRT pedestal, and separated Karen/Earl lanes cleanly.
3. **Pass 03 (Lighting):** Verified moonlight directional key + PCF contact shadows, sweeping/locking rooftop spotlight isolating Kevin, warm elevator cab contrast vs cool Night Shift shadows, and purple neon bounce.
4. **Pass 04 (Materials & Live Cast):** Verified Night Shift weathered roof deck, procedural concrete penthouse/parapet/booth walls, crisp CRT & sign legibility, and 5 contrasting Player outfits (`1920×1080`, `"W"` and `"Alexandra Longname"`, `classic` & `checker`, live Kevin imitation).
5. **Pass 05 (Atmosphere & Lens):** Verified RoomEnvironment metallic visor reflections, midnight skyline fog, `createLens(renderer, "zeroTolerance")` focus marks (sharp CRT/signs/faces, subtle bokeh skyline), and steady/flashes-off frames.
6. **Pass 06 (Camera & Editing):** Verified all `721` frames @ 30 fps (`minClearance = 0.481 m > 0.05 m`) and all `15` subtitle layout checks (`5` lines × `1280×720`, `1024×768`, `390×844`).
7. **Pass 07 (Continuity):** Ran `node scripts/check-opening-continuity.mjs --zero-tolerance` against a production build — `early`, `mid`, `last`, `loss` (WebGL context loss), `resume` (`visibilitychange`), and `full` all passed with zero errors, focus returned to `[data-replay="zeroTolerance"]`, and Cup save preserved byte-for-byte.
8. **Pass 08 (Final Export):** Exported `full-mix.mp4`, `muted-gag.mp4`, and `reduced-motion.mp4` (`1280×720`, `30 fps`, `720` frames, `24.000 s` exact) into `.diag-captures/cine-ch2-s1-zero-tolerance/pass-08/`.
