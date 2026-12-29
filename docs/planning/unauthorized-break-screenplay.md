# Chapter 2 — *Unauthorized Break* Screenplay & Production Log

Wyatt approved Chapter 2 through [Cold Chain pass 12](cine-finish.md). Use the [current staging](cine-finish-night.md) and [sound cue sheet](cine-finish-sound.md) alongside the earlier production notes below.

Picking up immediately after [Chapter 1 Scene 10 (*One Minute Late*)](produce-problems-screenplay.md#scene-10--one-minute-late) (`8:15 → 8:16` on the break-room clock, security camera swinging toward Kevin), Chapter 2 shifts the crew onto the **Night Shift** rooftop checkpoint under **Officer Earl** (Director of Overnight Loss Prevention) and **Greg** (Undercover Loss Prevention).

---

## Scene 1 — *Zero Tolerance*

- **Cue / ID:** `zeroTolerance` (`ch2-s1-zero-tolerance`)
- **Runtime:** `22.5 s`
- **Location:** Night Shift rooftop security checkpoint outside the `PH` freight elevator penthouse
- **Cast:** Greg (Undercover Loss Prevention), Officer Earl (Director of Overnight Loss Prevention), Karen, Kevin (with live Chapter 1 imitation continuity), Player (live in-engine paint, pattern, sunglasses, basket, and menu name)
- **Rules held:** Zero people on screen, zero cart limbs, live customized Player cart + Kevin imitation, GSAP paused timeline with deterministic forward/reverse/direct seeking, `createLens` enhanced finish, and `reducedMotion` / `steadyCamera` / `impactFlashesEnabled` parity.
- **Files:**
  - Direction & timeline: [`src/ui/zeroToleranceShots.js`](../../src/ui/zeroToleranceShots.js)
  - Stage & live cast: [`src/levels/zeroTolerance.js`](../../src/levels/zeroTolerance.js)
  - Hero rigs & checkpoint set: [`src/levels/zeroToleranceProps.js`](../../src/levels/zeroToleranceProps.js)
  - Acting tracks: [`src/ui/cupActing.js`](../../src/ui/cupActing.js) (`moods.zeroTolerance`)
  - [Rooftop wind](../../scripts/cine/campaign-air.mjs) → `public/sounds/cup/UB02-roof.opus`
  - Unit tests: [`tests/ui/zeroTolerance.test.js`](../../tests/ui/zeroTolerance.test.js)

### Shot & Beat Table

| # | Beat ID | Window (s) | Line ID | Spoken Line | Visual & Silent Gag |
|---|---|---:|---|---|---|
| 1 | `checkpoint` | `0.0–2.0` | — | *(silent)* | Rooftop wide under sweeping security spotlight. `OVERNIGHT SECURITY / ZERO TOLERANCE / BREAK LIMIT: 15 MIN` sign left; closed `PH` freight elevator center; Greg crouching behind a single reflective traffic cone in a bright neon `UNDERCOVER LOSS PREVENTION` vest. |
| 2 | `undercover` | `2.0–5.0` | `UB01_GREG_01` (`@ 0.2`) | *"They still haven't detected my presence."* | Medium on Greg behind his tiny cone, walkie-talkie red TX LED blinking, fake bushy mustache gleaming. Behind him, the `PH` elevator dings and doors slide open onto the crew. |
| 3 | `blocked` | `5.0–7.7` | `UB01_KAREN_01` (`@ 0.18`) | *"Greg, you're blocking the elevator."* | Over-the-shoulder past Greg's glowing `UNDERCOVER LOSS PREVENTION` vest backplate onto Karen braking in the illuminated doorway, `TAKE A NUMBER 001` reel perched atop her basket, glaring flatly. |
| 4 | `compromised` | `7.7–11.2` | `UB01_GREG_02` (`@ 0.32`) | *"My cover has been compromised."* | Greg's mustache slips. His wheels turn and he pushes the cone around two bends to clear the elevator. |
| 5 | `searchlight` | `11.2–14.5` | `UB01_EARL_01` (`@ 0.52`) | *"Zero tolerance on the overnight shift."* | Rooftop spotlight locks onto Kevin as the crew rolls out. Hero 3/4 entrance of **Officer Earl**: navy striped hull, silver-mirror aviator visor, golden `AUTHORIZED PERSONNEL / OVERNIGHT SECURITY` push-bumper, tiny peaked cap, glowing searchlight, basket CRT monitor, and Stage 1 telescopic antenna zipping skyward against the Night Shift skyline. |
| 6 | `sixteen` | `14.5–19.5` | `UB01_EARL_02` (`@ 0.16`) | *"Sixteen minutes. The limit was fifteen. This is a security incident."* | Square-on close-up onto Earl's green-phosphor CRT (`REC CAM-04 BREAK ROOM / BREAK START 8:00 / 08:16 / UNAUTHORIZED BREAK +01:00`), cutting to a tense standoff as Earl closes in and extends Stage 2 of his absurdly tall telescopic antenna against trembling Kevin. |
| 7 | `lockdown` | `19.5–22.5` | — | *(silent + title card)* | The barrier slams shut. Kevin turns to face Earl, then backs behind Player. Player looks straight at the camera. Greg peeks out beside his cone. **`CHAPTER 2 · UNAUTHORIZED BREAK`**. |

### Audio & Temporary Voice Status

- Rooftop wind replaces the [original patrol score](../../scripts/cine/zero-tolerance-score.mjs) in the 22.5 s cut. The elevator, cone, antenna and barrier have a separate effects track. The game adds the alarm signals.
- Greg and Earl use four prerecorded OpenAI Sound lines. Karen retains her Microsoft Zira timing take. See [audio status](#audio-status) for the whole chapter.

### Eight-Pass Verification Summary (original 24 s cut)

All eight passes in [`docs/guides/cinematic-workflow.md`](../guides/cinematic-workflow.md) ran against real GPU Chrome into `.diag-captures/cine-ch2-s1-zero-tolerance/`:

1. **Pass 01 (Blocking & Layout):** Byte-identical forward/reverse seeks verified. Fixed crew clearance behind closed elevator doors, flipped Beat 3 reverse angle to hero speaking Karen, elevated Earl's CRT above basket rim for unobstructed square-on framing, moved barrier post out of Beat 7 sightline, and closed telescopic antenna stage overlaps.
2. **Pass 02 (Clay & Acting):** Rendered 8 fps silent `clay.mp4` + stills. Verified Greg's crooked mustache drop, Karen's scowl, Kevin's trembling squiggle-mouth, Player's stoic deadpan lens turn, hugged Greg's vest panels flush to basket taper, bolted Earl's push-bumper and CRT pedestal, and separated Karen/Earl lanes cleanly.
3. **Pass 03 (Lighting):** Verified moonlight directional key + PCF contact shadows, sweeping/locking rooftop spotlight isolating Kevin, warm elevator cab contrast vs cool Night Shift shadows, and purple neon bounce.
4. **Pass 04 (Materials & Live Cast):** Verified Night Shift weathered roof deck, procedural concrete penthouse/parapet/booth walls, crisp CRT & sign legibility, and 5 contrasting Player outfits (`1920×1080`, `"W"` and `"Alexandra Longname"`, `classic` & `checker`, live Kevin imitation).
5. **Pass 05 (Atmosphere & Lens):** Verified RoomEnvironment metallic visor reflections, midnight skyline fog, `createLens(renderer, "zeroTolerance")` focus marks (sharp CRT/signs/faces, subtle bokeh skyline), and steady/flashes-off frames.
6. **Pass 06 (Camera & Editing):** Verified all `721` frames @ 30 fps (`minClearance = 0.481 m > 0.05 m`) and all `15` subtitle layout checks (`5` lines × `1280×720`, `1024×768`, `390×844`).
7. **Pass 07 (Continuity):** Ran `node scripts/check-opening-continuity.mjs --zero-tolerance` against a production build — `early`, `mid`, `last`, `loss` (WebGL context loss), `resume` (`visibilitychange`), and `full` all passed with zero errors, focus returned to `[data-replay="zeroTolerance"]`, and Cup save preserved byte-for-byte.
8. **Pass 08 (Final Export):** Exported `full-mix.mp4`, `muted-gag.mp4`, and `reduced-motion.mp4` (`1280×720`, `30 fps`, `720` frames, `24.000 s` exact) into `.diag-captures/cine-ch2-s1-zero-tolerance/pass-08/`.

---

## Scenes 2 to 13

All of these play on the Scene 1 rooftop. Direction, lines and sound cues live in [`src/ui/nightShiftShots.js`](../../src/ui/nightShiftShots.js). The stage is [`src/levels/nightShift.js`](../../src/levels/nightShift.js), its props are in [`src/levels/nightShiftProps.js`](../../src/levels/nightShiftProps.js), and the roof itself is shared through [`src/levels/nightRoof.js`](../../src/levels/nightRoof.js). Tests: [`tests/ui/nightShift.test.js`](../../tests/ui/nightShift.test.js).

**Continuity to keep:** Dennis is still missing. Nobody on the roof knows where the twelve carts go. Employee 0001 stays unnamed, and no cart appears beside that number.

### Scene 2: Match 1 intro: Enhance

- **Cue:** `enhance` · **Plays:** Night Shift, Classic · **Length:** 15.75 s
- Earl keeps zooming in on the break-room footage. Every zoom shows less, because Earl works the controls with his bumper. The third hit leaves four squares and a tube that no longer stands up straight. At the end it falls over.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `footage` | 0.0–3.35 | `UB02_EARL_01` | Camera four. Enhance. |
| `worse` | 3.35–5.6 | `UB02_EARL_02` | Enhance. |
| `worst` | 5.6–7.05 | — | *(silent)* |
| `goodSide` | 7.05–9.1 | `UB02_KEVIN_01` | That's my good side. |
| `sixteen` | 9.1–12.25 | `UB02_EARL_03` | There. Sixteen minutes. |
| `reaction` | 12.25–13.3 | — | *(silent)* |
| `warranty` | 13.3–15.75 | — | *(silent)* |

### Scene 3: Match 2 intro: Sixteen Minutes

- **Cue:** `binder` · **Plays:** Night Shift, Blue Light Special · **Length:** 17.48 s
- Gary comes back demoted, carrying a binder of stills. The clock on the tape jumps from 8:00 to 8:16 and Kevin does not move. Gary asks his one question. Kevin looks both ways, answers and backs out of the shot.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `reassigned` | 0.0–2.7 | `UB03_GARY_01` | I have been reassigned. |
| `binder` | 2.7–4.32 | — | *(silent)* |
| `still` | 4.32–8.62 | `UB03_EARL_01` | Sixteen minutes. He never blinks. |
| `question` | 8.62–10.5 | `UB03_GARY_02` | What was he eating? |
| `answer` | 10.5–13.93 | `UB03_KEVIN_01` | Nothing with a sticker. |
| `lunch` | 13.93–15.38 | — | *(silent)* |
| `pursuit` | 15.38–17.48 | — | *(silent)* |

### Scene 4: Match 3 intro: Motion Sensor

- **Cue:** `motionSensor` · **Plays:** Sundial Station, Classic · **Length:** 15.6 s
- A thousand motion sensors surround four carts on wheels. A long hold, one squeak, and every sensor finds Kevin. Earl charges in to make the arrest, so the sensors turn and find Earl.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `permit` | 0.0–2.9 | `UB04_EARL_01` | Nobody moves without a permit. |
| `hold` | 2.9–4.55 | — | *(silent)* |
| `nobody` | 4.55–5.5 | — | *(silent)* |
| `squeak` | 5.5–6.95 | — | *(silent)* |
| `rolling` | 6.95–9.6 | `UB04_EARL_02` | Suspect is rolling! |
| `caughtHim` | 9.6–12.1 | — | *(silent)* |
| `breathed` | 12.1–13.85 | `UB04_KAREN_01` | He also breathed. |
| `caught` | 13.85–15.6 | — | *(silent)* |

### Scene 5: Match 4 intro: Stakeout

- **Cue:** `stakeout` · **Plays:** Cart Rave, Checkout Rush · **Length:** 17.0 s
- Greg pops out of a box marked NOT GREG, loses one mustache and puts on another. He keeps the replacement through the verdict, including match four and five retries. The box tries to leave in three short dashes. Behind everybody, a tug pulls twelve carts through the door marked CARTS IN. Nobody mentions it.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `plant` | 0.0–2.7 | — | *(silent)* |
| `eagle` | 2.7–7.25 | `UB05_GREG_01` | Eagle One, the suspect is looking directly at me. Over. |
| `suspect` | 7.25–8.3 | — | *(silent)* |
| `backup` | 8.3–11.45 | `UB05_GREG_02` | Switching to the backup. |
| `shuffle` | 11.45–14.0 | — | *(silent)* |
| `tug` | 14.0–17.0 | — | *(silent)* |

### Scene 6: Match 5 intro: Exhibit B

- **Cue:** `lockdown` · **Plays:** Night Shift, Blue Light Special · **Length:** 16.1 s
- Earl has a peel from the night Dennis went missing. Gary counts his own bananas before he says it is not one of his. Three carts look at each other. The barrier drops with Greg on the wrong side, and he tries it three times.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `exhibit` | 0.0–2.0 | `UB06_EARL_01` | Exhibit B. |
| `peel` | 2.0–3.2 | — | *(silent)* |
| `notMine` | 3.2–6.25 | `UB06_GARY_01` | That is not one of mine. |
| `glances` | 6.25–7.8 | — | *(silent)* |
| `someone` | 7.8–10.3 | `UB06_EARL_02` | Then someone brought it in. |
| `seal` | 10.3–12.45 | `UB06_EARL_03` | Lock down the roof! |
| `wrongSide` | 12.45–16.1 | `UB06_GREG_01` | I'm on the wrong side. |

### Scene 7: Earl's intro: Interfering

- **Cue:** `arrest` · **Plays:** Boss fight, first try · **Length:** 14.8 s
- Earl reads the charges to five carts, then arrests all of them. The line-up looks at Greg. Greg looks for somebody else.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `active` | 0.0–2.65 | `UB07_EARL_01` | This is an active investigation. |
| `interfering` | 2.65–5.55 | `UB07_EARL_02` | And you are all interfering with it. |
| `arrest` | 5.55–9.0 | `UB07_EARL_03` | You're under arrest. All of you. |
| `lineup` | 9.0–10.15 | — | *(silent)* |
| `meToo` | 10.15–11.7 | `UB07_GREG_01` | Me too? |
| `yes` | 11.7–12.7 | — | *(silent)* |
| `challenge` | 12.7–14.8 | — | *(silent)* |

### Scene 8: Earl's rematch

- **Cue:** `arrestAgain` · **Plays:** Boss fight, later tries · **Length:** 5.0 s
- Two shots, so a retry gets back to the fight.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `again` | 0.0–3.0 | `UB07_EARL_04` | Again? The charges stand. |
| `challenge` | 3.0–5.0 | — | *(silent)* |

### Scene 9: Phase 3: Code Brown

- **Cue:** `codeBrown` · **Plays:** Boss fight, between phases 2 and 3 · **Length:** 12.1 s
- He whispers it. The riot plates drop on, and the floodlights stick halfway until he jumps. Greg shuts the gate behind him.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `whisper` | 0.0–2.0 | `UB08_EARL_01` | Code Brown. |
| `armor` | 2.0–3.1 | — | *(silent)* |
| `stuck` | 3.1–6.15 | — | *(silent)* |
| `gate` | 6.15–8.5 | `UB08_GREG_01` | Good luck, everyone. |
| `leave` | 8.5–12.1 | `UB08_EARL_02` | You have been asked to leave the premises. |

### Scene 10: Loss: Appeal

- **Cue:** `earlLoss` · **Plays:** Boss fight, player falls · **Length:** 6.05 s
- The barrier drops behind the player.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `escorted` | 0.0–2.4 | — | *(silent)* |
| `appeal` | 2.4–6.05 | `UB09_EARL_01` | You may appeal in sixteen business days. |

### Scene 11: Victory: Take Sixteen

- **Cue:** `earlVictory` · **Plays:** Boss fight, Earl falls · **Length:** 15.15 s
- Earl tries to stand up with dignity and drops again. He needs fifteen minutes. Kevin gives him sixteen, and Greg rolls over to take the break with him.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `wreck` | 0.0–1.95 | — | *(silent)* |
| `dignity` | 1.95–3.5 | — | *(silent)* |
| `sitDown` | 3.5–7.65 | `UB10_EARL_01` | I need to sit down. Fifteen minutes. |
| `fifteen` | 7.65–8.75 | — | *(silent)* |
| `sixteen` | 8.75–10.7 | `UB10_KEVIN_01` | Take sixteen. |
| `clockOut` | 10.7–12.6 | — | *(silent)* |
| `break` | 12.6–15.15 | — | *(silent)* |

### Scene 12: Ending: Paper Trail

- **Cue:** `paperTrail` · **Plays:** After the win, on the way back to the break room · **Length:** 17.1 s
- Karen counts the recycling log: twelve carts in, none out. The copier makes banana notices. The staff roster has one cart too few, and its last line is an employee number with no name. The tug goes past again.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `wentIn` | 0.0–2.5 | `UB11_KAREN_01` | Twelve carts went in. |
| `cameOut` | 2.5–4.4 | `UB11_KAREN_02` | None came out. |
| `notices` | 4.4–5.55 | — | *(silent)* |
| `copies` | 5.55–8.0 | — | *(silent)* |
| `wrongBanana` | 8.0–11.45 | `UB11_GARY_01` | I have been investigating the wrong banana. |
| `roster` | 11.45–13.85 | — | *(silent)* |
| `tug` | 13.85–17.1 | — | *(silent)* |

### Scene 13: Travel card

- **Cue:** `nightTravel` · **Plays:** Any Chapter 2 match started without its scene · **Length:** 2.4 s
- One shot with the arena name.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `arrival` | 0.0–2.4 | — | *(silent)* |

### Audio status

- The [pass 12 mix](cine-finish-sound.md) uses `UB02-roof.opus` and `UB02-pressure.opus` in place of the [earlier scores](../../scripts/cine/night-shift-score.mjs). Lockdown and Code Brown use their own tension and steel tracks with a shared 8.5-second tail for live handoffs.
- OpenAI Sound provided 29 prerecorded lines. Earl has 19, Greg seven and Kevin three. Gary and Karen each retain four temporary synthetic lines. Record the final human voices before release. Check the voice change in Exhibit B and Earl's rematch during review.
- The original 13 `UB-*-effects.opus` files use Chapter 1 Sound recordings. The mixer still loads these for the other eleven cuts. The effects slider controls recorded props, steel and live transition tails.

To recut from the local WAV masters, run these commands at the repository root with FFmpeg on the path. Keep the source recordings out of the build. Recheck dialogue and effects timing after changing the shots.

```sh
node scripts/cine/night-officer-voices.mjs .diag-captures/c13-cast/.diag-captures/officers
node scripts/cine/night-returning-voices.mjs .diag-captures/c13-actors/.diag-captures/returning
node scripts/cine/night-foley.mjs
node scripts/cine/campaign-air.mjs
node scripts/cine/threat-audio.mjs
npx vitest run tests/ui/cupSceneSound.test.js tests/ui/cupFoley.test.js
```
