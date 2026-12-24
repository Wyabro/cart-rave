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

---

## Scenes 2 to 13

All of these play on the Scene 1 rooftop. Direction, lines and sound cues live in [`src/ui/nightShiftShots.js`](../../src/ui/nightShiftShots.js). The stage is [`src/levels/nightShift.js`](../../src/levels/nightShift.js), its props are in [`src/levels/nightShiftProps.js`](../../src/levels/nightShiftProps.js), and the roof itself is shared through [`src/levels/nightRoof.js`](../../src/levels/nightRoof.js). Tests: [`tests/ui/nightShift.test.js`](../../tests/ui/nightShift.test.js).

**Continuity to keep:** Dennis is still missing. Nobody on the roof knows where the twelve carts go. Employee 0001 stays unnamed, and no cart appears beside that number.

### Scene 2: Match 1 intro: Enhance

- **Cue:** `enhance` · **Plays:** Night Shift, Classic · **Length:** 25.0 s
- Earl keeps zooming in on the break-room footage. Every zoom shows less, because Earl works the controls with his bumper. The third hit leaves four squares and a tube that no longer stands up straight. At the end it falls over.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `footage` | 0.0–4.2 | `UB02_EARL_01` | Camera four. Enhance. |
| `worse` | 4.2–7.2 | `UB02_EARL_02` | Enhance. |
| `worst` | 7.2–11.0 | — | *(silent)* |
| `goodSide` | 11.0–14.4 | `UB02_KEVIN_01` | That's my good side. |
| `sixteen` | 14.4–19.2 | `UB02_EARL_03` | There. Sixteen minutes. |
| `reaction` | 19.2–21.8 | — | *(silent)* |
| `warranty` | 21.8–25.0 | — | *(silent)* |

### Scene 3: Match 2 intro: Sixteen Minutes

- **Cue:** `binder` · **Plays:** Night Shift, Blue Light Special · **Length:** 28.3 s
- Gary comes back demoted, carrying a binder of stills. The clock on the tape jumps from 8:00 to 8:16 and Kevin does not move. Gary asks his one question. Kevin looks both ways, answers and backs out of the shot.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `reassigned` | 0.0–4.4 | `UB03_GARY_01` | I have been reassigned. |
| `binder` | 4.4–6.9 | — | *(silent)* |
| `still` | 6.9–13.1 | `UB03_EARL_01` | Sixteen minutes. He never blinks. |
| `question` | 13.1–17.1 | `UB03_GARY_02` | What was he eating? |
| `answer` | 17.1–22.6 | `UB03_KEVIN_01` | Nothing with a sticker. |
| `lunch` | 22.6–25.3 | — | *(silent)* |
| `pursuit` | 25.4–28.3 | — | *(silent)* |

### Scene 4: Match 3 intro: Motion Sensor

- **Cue:** `motionSensor` · **Plays:** Sundial Station, Classic · **Length:** 25.7 s
- A thousand motion sensors surround four carts on wheels. A long hold, one squeak, and every sensor finds Kevin. Earl charges in to make the arrest, so the sensors turn and find Earl.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `permit` | 0.0–3.6 | `UB04_EARL_01` | Nobody moves without a permit. |
| `hold` | 3.6–6.8 | — | *(silent)* |
| `nobody` | 6.8–9.1 | — | *(silent)* |
| `squeak` | 9.1–11.6 | — | *(silent)* |
| `rolling` | 11.6–15.5 | `UB04_EARL_02` | Suspect is rolling! |
| `caughtHim` | 15.5–19.6 | — | *(silent)* |
| `breathed` | 19.6–22.7 | `UB04_KAREN_01` | He also breathed. |
| `caught` | 22.7–25.7 | — | *(silent)* |

### Scene 5: Match 4 intro: Stakeout

- **Cue:** `stakeout` · **Plays:** Cart Rave, Checkout Rush · **Length:** 26.0 s
- Greg pops out of a box marked NOT GREG, loses one mustache and puts on another. Then the box tries to leave in three short dashes. Behind everybody, a tug pulls twelve carts through the door marked CARTS IN. Nobody mentions it.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `plant` | 0.0–4.2 | — | *(silent)* |
| `eagle` | 4.2–9.3 | `UB05_GREG_01` | Eagle One, the suspect is looking directly at me. Over. |
| `suspect` | 9.3–12.0 | — | *(silent)* |
| `backup` | 12.0–16.8 | `UB05_GREG_02` | Switching to the backup. |
| `shuffle` | 16.8–21.8 | — | *(silent)* |
| `tug` | 21.8–26.0 | — | *(silent)* |

### Scene 6: Match 5 intro: Exhibit B

- **Cue:** `lockdown` · **Plays:** Night Shift, Blue Light Special · **Length:** 25.8 s
- Earl has a peel from the night Dennis went missing. Gary counts his own bananas before he says it is not one of his. Three carts look at each other. The barrier drops with Greg on the wrong side, and he tries it three times.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `exhibit` | 0.0–3.4 | `UB06_EARL_01` | Exhibit B. |
| `peel` | 3.4–5.9 | — | *(silent)* |
| `notMine` | 5.9–10.9 | `UB06_GARY_01` | That is not one of mine. |
| `glances` | 10.9–14.1 | — | *(silent)* |
| `someone` | 14.1–17.7 | `UB06_EARL_02` | Then someone brought it in. |
| `seal` | 17.7–20.8 | `UB06_EARL_03` | Lock down the roof! |
| `wrongSide` | 20.8–25.8 | `UB06_GREG_01` | I'm on the wrong side. |

### Scene 7: Earl's intro: Interfering

- **Cue:** `arrest` · **Plays:** Boss fight, first try · **Length:** 21.1 s
- Earl reads the charges to five carts, then arrests all of them. The line-up looks at Greg. Greg looks for somebody else.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `active` | 0.0–3.3 | `UB07_EARL_01` | This is an active investigation. |
| `interfering` | 3.3–7.0 | `UB07_EARL_02` | And you are all interfering with it. |
| `arrest` | 7.0–11.0 | `UB07_EARL_03` | You're under arrest. All of you. |
| `lineup` | 11.0–13.1 | — | *(silent)* |
| `meToo` | 13.1–15.9 | `UB07_GREG_01` | Me too? |
| `yes` | 15.9–18.1 | — | *(silent)* |
| `challenge` | 18.1–21.1 | — | *(silent)* |

### Scene 8: Earl's rematch

- **Cue:** `arrestAgain` · **Plays:** Boss fight, later tries · **Length:** 5.0 s
- Two shots, so a retry gets back to the fight.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `again` | 0.0–3.0 | `UB07_EARL_04` | Again? The charges stand. |
| `challenge` | 3.0–5.0 | — | *(silent)* |

### Scene 9: Phase 3: Code Brown

- **Cue:** `codeBrown` · **Plays:** Boss fight, between phases 2 and 3 · **Length:** 14.7 s
- He whispers it. The riot plates drop on, and the floodlights stick halfway until he jumps. Greg shuts the gate behind him.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `whisper` | 0.0–3.0 | `UB08_EARL_01` | Code Brown. |
| `armor` | 3.0–4.6 | — | *(silent)* |
| `stuck` | 4.6–8.4 | — | *(silent)* |
| `gate` | 8.4–11.3 | `UB08_GREG_01` | Good luck, everyone. |
| `leave` | 11.3–14.7 | `UB08_EARL_02` | You have been asked to leave the premises. |

### Scene 10: Loss: Appeal

- **Cue:** `earlLoss` · **Plays:** Boss fight, player falls · **Length:** 7.4 s
- The barrier drops behind the player.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `escorted` | 0.0–2.6 | — | *(silent)* |
| `appeal` | 2.6–7.4 | `UB09_EARL_01` | You may appeal in sixteen business days. |

### Scene 11: Victory: Take Sixteen

- **Cue:** `earlVictory` · **Plays:** Boss fight, Earl falls · **Length:** 24.0 s
- Earl tries to stand up with dignity and drops again. He needs fifteen minutes. Kevin gives him sixteen, and Greg rolls over to take the break with him.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `wreck` | 0.0–3.0 | — | *(silent)* |
| `dignity` | 3.0–6.0 | — | *(silent)* |
| `sitDown` | 6.0–10.8 | `UB10_EARL_01` | I need to sit down. Fifteen minutes. |
| `fifteen` | 10.8–13.1 | — | *(silent)* |
| `sixteen` | 13.1–16.8 | `UB10_KEVIN_01` | Take sixteen. |
| `clockOut` | 16.8–19.8 | — | *(silent)* |
| `break` | 19.8–24.0 | — | *(silent)* |

### Scene 12: Ending: Paper Trail

- **Cue:** `paperTrail` · **Plays:** After the win, on the way back to the break room · **Length:** 27.1 s
- Karen counts the recycling log: twelve carts in, none out. The copier makes banana notices. The staff roster has one cart too few, and its last line is an employee number with no name. The tug goes past again.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `wentIn` | 0.0–3.7 | `UB11_KAREN_01` | Twelve carts went in. |
| `cameOut` | 3.7–7.7 | `UB11_KAREN_02` | None came out. |
| `notices` | 7.7–10.3 | — | *(silent)* |
| `copies` | 10.3–13.6 | — | *(silent)* |
| `wrongBanana` | 13.6–19.2 | `UB11_GARY_01` | I have been investigating the wrong banana. |
| `roster` | 19.2–22.8 | — | *(silent)* |
| `tug` | 22.8–27.1 | — | *(silent)* |

### Scene 13: Travel card

- **Cue:** `nightTravel` · **Plays:** Any Chapter 2 match started without its scene · **Length:** 2.4 s
- One shot with the arena name.

| Beat | Window (s) | Line | Spoken |
|---|---:|---|---|
| `arrival` | 0.0–2.4 | — | *(silent)* |

### Audio status

- **Scores:** `UB02-night.opus` (patrol), `UB02-brown.opus` (pressure) and `UB02-code.opus` (Code Brown) are original procedural music from [`scripts/cine/night-shift-score.mjs`](../../scripts/cine/night-shift-score.mjs).
- **Voices:** all 31 `UB02` to `UB11` lines are temporary synthetic timing takes. Record people before the Steam release. A longer take holds its shot automatically. In the binder scene, which is written in beats, set the new take length in `binderBeats` and everything after it moves.
