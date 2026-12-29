# Produce Problems • Recording sheet and score

[Story and sound](shift-cups-production.md) · [Shots and exact subtitles](../../src/ui/cupShots.js) · [Scene sound](../../src/ui/cupSceneSound.js) · [Work order](shift-cups-work.md#camp-05)

**Another Day at Work · Pass 12.** The [three narrator lines](produce-problems-opening.md#recording-and-playback) now use OpenAI Sound performances. The processed takes run 5.50, 4.53 and 6.38 seconds from 18, 25 and 55 seconds. The approved [sound pass](cine-finish-sound.md) uses `PP-room.opus` under the tape and confirmation shot. The effects, hallway voices, reversing beeps and confirmation tones remain. The earlier orientation score and brochure melody no longer play.

The game and review export read the committed Opus files. To recut the opening effects, hallway mix and legacy score, run `node scripts/render-orientation-score.mjs <master-directory>` with FFmpeg and the local WAVs listed in that script. The session masters are under `.diag-captures/ch1film-main/.diag-captures/source/`. The original narrator take and processing notes are under `.diag-captures/ch1film-vo/.diag-captures/narrator/`. Keep them outside the build. The music edit uses clean instrumental sections. The hallway mix uses filtered excerpts of the updated Scene 2 lines `BR_KAREN_02` and `BR_KEVIN_01`.

## Chapter 1 voice and effects pass

All 34 active lines now use prerecorded OpenAI Sound voices. The original three narrator takes remain in the 75-second opening. The other 31 lines use four distinct VoiceCaster performances. Gary has 15 lines, Kevin seven, Wayne five and Karen four. This includes both podium results, all four dismissals and Gary’s rematch. Scene 10 plays without speech. Five unused or fallback Windows prototypes remain outside the Chapter 1 cut.

| Scene | Effects and timing |
|---|---|
| [Personal Expression](produce-problems-break-room.md#recording-cues) | Refrigerator, straw, pages and matching suspension movements. The opening door cue leads into the argument. |
| The Third Principle | Wheels and paper give way to Gary’s address. The squeak returns under the apology. |
| Employee of the Month | The roller drops under “Thursday” and comes up for the last squeak. |
| On the Road | A loose can rolls past the scanner, hits a tire and stops before Wayne signs. |
| Freight Elevator | Brake, doors, switch and a quiet pause before closing. The short retry starts at 24.9 seconds in the sound tracks. |
| Staff Refreshments | Elevator mechanism, wheels, cup and temptation cue. Keep the reveal clear of speech. |
| Where’s Dennis? | Page, bite and clipboard snap at 20.45 seconds. Keep the pause clear. Both ranks use the same effects. |
| Manager scenes | Refrigeration, four dismissal inserts, retry, banana and classified file use their original positions in the 37.35-second review timeline. |
| One Minute Late | Trophy, printer, clock and security camera. |

The game loads one effects track per scene. The SFX slider controls the physical sounds and electronic signals. Music and voices stay separate. If an effects track fails to load in Scenes 2–10, the original synthesized cues remain available. The Music slider controls room tone, freezer air and the elevator transition. Generate these tracks with [campaign-air.mjs](../../scripts/cine/campaign-air.mjs).

### Recut from private WAV masters

Run these commands from the main checkout with FFmpeg installed. Adjust the paths if the session folders move. Source WAVs and matching continuation files stay out of the game.

1. Run `node scripts/cine/chapter-voices.mjs .diag-captures/ch1film-main/.diag-captures/cast`. The selected reels are `karen3`, `kevin2`, `wayne3` and `gary`. A second read from `kevin` supplies the ending of the Dennis denial. The script trims, levels and fits the lines to the original reaction windows.
2. Run `node scripts/render-orientation-score.mjs .diag-captures/ch1film-main/.diag-captures/source` after changes to the hallway lines. The script also regenerates the opening score and effects.
3. Run `node scripts/cine/early-foley.mjs .diag-captures/ch1film-tape/.diag-captures/foley-early` for Scenes 2–5 and `node scripts/cine/late-foley.mjs .diag-captures/ch1film-vo/.diag-captures/foley-late` for Scenes 6–10. Both combine new Sound prop recordings with original opening effects.
4. Run `npx vitest run tests/ui/cupSceneSound.test.js` to verify clip lengths against the shot tables. Use the [screenplay recording sheet](produce-problems-screenplay.md#recording-sheet) for dialogue direction. The older audit below describes the pre-recording build.

## Record and replace

1. Record each line in a quiet room. Use one mono WAV per take at 48 kHz. Leave a short clean lead and tail. Keep the original and processed WAV files together with the ID and take number.
2. Match the line ID, words and direction below. Use the duration as a target. If the performance needs more time, let the line breathe. The scene holds a longer take for its duration plus a short reaction. Shorter takes keep the original cut.
3. Convert the selected take to mono Opus. For example, use `ffmpeg -i GARY_001_take02.wav -ac 1 -ar 48000 -c:a libopus -b:a 80k GARY_001.opus`. Replace the matching file in [public/sounds/cup](../../public/sounds/cup). The local development server reads the new take on the next scene load. For a built preview, replace the same file in the preview's `sounds/cup` folder. No scene code changes are needed.
4. Review once with the voice audible, once muted and once with Skip. Check the mouth, subtitle and next camera cut. If the words change, also change the subtitle in [cupShots.js](../../src/ui/cupShots.js). Rebuild for a changed subtitle.
5. Mark final takes in this sheet and the [credits inventory](../reference/CREDITS.md#audio-publicsounds). Keep the employee who loads the truck unnamed. Cart #128 never speaks.

### Gary

Use a deep, precise British voice. He considers produce management a public service. Stress the first syllable of the noun “produce.” On the last line, let the banana stop rolling before you speak.

| ID | Trigger | Exact words | Target | Direction |
|---|---|---|---|---|
| GARY_006 | First entrance, player first | You may address me as Acting Regional Produce Manager. | 3.3 s | Announce a royal title. Stress “Acting.” |
| GARY_007 | First entrance, player second | Second place. How very nearly impressive. | 3.9 s | Offer a genuine compliment. Withdraw it on “nearly.” |
| GARY_009 | Short rematch entrance | Again? Very well. | 2.5 s | Resigned. Take one breath before granting permission. |
| GARY_005 | Refrigeration starts | Attention shoppers. There has been an incident in Produce. | 4.5 s | Use the store intercom voice. Pause after “shoppers.” |
| GARY_002 | Player loss 1 | You’ll never understand the responsibility of managing fresh produce. | 4.3 s | A solemn warning to an apprentice. |
| GARY_008 | Player losses 2–4 | Produce remains under my supervision. | 2.5 s | Relief hidden behind a formal report. |
| GARY_003 | Player losses 5–9 | You’re still here? | 1.2 s | Drop the official voice for one second. |
| GARY_004 | Player loss 10 onward | My shift ended twenty minutes ago. | 2.3 s | Exhausted. Stress “twenty.” |
| GARY_001 | Player victory, fruit at wheel | That was organic. | 1.2 s | Quiet devastation. Stress the middle syllable of “organic.” |

### Karen

Keep an expensive, polite smile. Take every minor breach of policy personally. “Aisle” sounds like “isle.”

| ID | Trigger | Exact words | Target | Direction |
|---|---|---|---|---|
| KAREN_001 | *(Unused prototype — skip for Ch. 1)* | This cart is still in its packaging. | 2.1 s | Retired from active Chapter 1 scenes. |
| KAREN_003 | *(Fallback travel — skip for Ch. 1)* | I specifically requested an aisle seat. | 2.4 s | Unreachable in Chapter 1; keep only if reused in Ch. 2–6. |
| KAREN_014 | *(Fallback travel — skip for Ch. 1)* | I have documented everything. | 1.7 s | Unreachable in Chapter 1; keep only if reused in Ch. 2–6. |
| KAREN_007 | Emergency button (Scene 6) | I'd like to speak to whoever authorized this transportation. | 2.76 s | Stay calm after pressing the button. |

### Kevin

Young sports commentator. Imagine a stadium full of fans. “Rival” rhymes with “arrival” without the first syllable.

| ID | Trigger | Exact words | Target | Direction |
|---|---|---|---|---|
| KEVIN_001 | *(Unused prototype — skip for Ch. 1)* | Finally. A worthy rival. | 2.2 s | Retired from active Chapter 1 scenes. |
| KEVIN_008 | Night Shift trip (Scene 6) | We have completely different styles. | 2.0 s | Offended that anyone would compare the two outfits. |
| KEVIN_013 | After matching the glasses (Scene 6) | Stop doing that. | 1.46 s | Blame the player. |

### Wayne

Use a tired warehouse supervisor’s voice. Make the two counts of “four” sound equally important.

| ID | Trigger | Exact words | Target | Direction |
|---|---|---|---|---|
| WAYNE_001 | *(Fallback travel — skip for Ch. 1)* | Four carts out. I want four carts back. | 3.6 s | Unreachable in Chapter 1; keep only if reused in Ch. 2–6. |
| WAYNE_006 | Elevator entry (Scene 6) | Nobody touch anything. | 1.62 s | Address the whole group. |
| WAYNE_007 | After the doors close (Scene 6) | You didn't see that. | 1.58 s | Keep a straight face. |

## Music for Wyatt

**Make Gary's score first.** These are draft Suno prompts. Keep the timing flexible during the first pass. Deliver separate stems or loop edits when the changes between phases are clear in play. The prototype uses short Web Audio notes for timing and keeps the existing arena tracks.

### 1. Gary • Produce under supervision

> Grand comic opera played absolutely straight. D minor, 144 BPM, 4/4. Regal French horns and rapid string figures. Low male choir sings short sustained Latin vowels. A severe descending three-note brass figure answers the strings every eight bars. Clean percussion accents. Leave space for the store intercom. No lead singer. No fade. Keep a regular pulse for a repeating game battle.

Use a four-bar entrance of about 6.7 seconds. Ask for three matching 32-bar loops, each about 53.3 seconds. Cut each loop from the first downbeat to the start of bar 33. Use strings and horns for the first phase. Add timpani and bass voices for armor. For refrigeration, enter with a low organ chord and a brass swell, then add the full choir. Change loops on the next bar after each phase transition. Duck under dialogue. Stop on the knockout.

### 2. Gary • The organic requiem

> D minor at 72 BPM. One bowed cello, quiet church organ, choir entering on the third beat. Give a single falling banana the gravity of a state funeral. A restrained orchestral swell ends on an unresolved chord. No lead vocal or percussion.

Use 6.7 seconds, two bars, once. Leave the first 1.6 seconds of the reaction clear for the line. Start the swell after “organic.” End on the cut to the classified folder. For a rematch, use a short opening chord from the same theme and return to the battle loop.

### 3. First shift • Delivery and travel

> Before sunrise in a huge supermarket. Pizzicato strings, soft upright bass, brushed snare, muted brass. A quiet distant whistle plays A4, C5, B4, E4. A little ceremonial fanfare for the registration gate. Earnest orchestral sports coverage, 120 BPM, 4/4, A minor, no vocals.

Use a 16-bar, 32-second source. Cut a short opening to the assembly and badge shots. Loop bars 5–12 for travel only if needed. Crossfade to the arena track as the delivery doors open. Keep the whistle away from dialogue. The four notes are the draft reference for the attendant. Reuse them later in the store speakers, orchestra and acoustic guitar.

## Sound controls

| Event | Sound and timing | Setting |
|---|---|---|
| Truck, delivery and arrival | Engine rise, engine fall and two reversing tones | SFX |
| Assembly and classified file | A4, C5, B4, E4 in that order | Music |
| Wheel, badge and registration | Squeak, wrench tap, snap and approval chime | SFX |
| Manager entrance, promotion and defeat | Short D minor chord. The hydraulic rise plays at promotion. | Music and SFX |
| Banana reaches the wheel | Soft impact before the line | SFX |
| Spoken lines | Individual mono Opus files, 48 kHz, 96 kbps target. One file per cue. | Voice |

The master mute covers all three groups. All scene cues play once. The game fades them on skip and stops them when the page hides. Subtitles stay visible with audio off.

## CH1-CUT audit (2026-12-23)

All 42 `.opus` files in `public/sounds/cup/` were verified against active shot tables in `src/ui/cupShots.js` and `src/ui/*Shots.js`, and all 10 live scenes were verified in Chrome WebGL GPU playback (`.diag-captures/ch1-cut/report.json`). The standalone `public/cinematics/identity-theft.mp4` prototype film was retired on Wyatt’s approval (2026-12-23); Scene 2 (*Personal Expression*) and Scene 6 (*Freight Elevator*) carry Kevin’s copying gag while the Identity Theft stamp and headset/glasses rewards remain unchanged.

### Temporary audio at the time of the audit

- **34 active temporary TTS voice takes** (`public/sounds/cup/`):
  - Scene 1 (`opening`): `VHS_001`, `VHS_002`, `VHS_003` (3 · Microsoft Zira).
  - Scene 2 (`expression`): `BR_KAREN_01–03` (3 · Zira), `BR_KEVIN_01–02` (2 · David).
  - Scene 3 (`principle`): `PP03_KEVIN_01–02`, `PP03_WAYNE_01–02`, `PP03_GARY_01–02` (6 · David).
  - Scene 4 (`award`): `PP04_GARY_01–02` (2 · David).
  - Scene 5 (`road`): `PP05_WAYNE_01` (1 · David).
  - Scene 6 (`lift`): `WAYNE_006`, `KAREN_007`, `KEVIN_008`, `KEVIN_013`, `WAYNE_007` (5 · pitch-shifted Zira).
  - Scene 7 (`refreshments`): `PP07_GARY_01` (1 · David).
  - Scene 8 (`dennis`): `GARY_006`, `GARY_007` (2 · Zira), `PP08_GARY_01`, `PP08_KEVIN_01` (2 · David).
  - Scene 9 (`manager` inserts & victory): `GARY_001`–`GARY_005`, `GARY_008`, `GARY_009` (7 · pitch-shifted Zira).
  - Scene 10 (`late`): 0 voice lines (silent visual gag + synthesized SFX).
- **5 unused or unreachable prototype takes still in `public/sounds/cup/`**:
  - **Unused**: `KAREN_001.opus` (“This cart is still in its packaging.”), `KEVIN_001.opus` (“Finally. A worthy rival.”).
  - **Unreachable in Chapter 1** (generic dock `travel` fallback only): `KAREN_003.opus`, `KAREN_014.opus`, `WAYNE_001.opus`. Skip recording these unless Wyatt keeps them for Chapters 2–6.
- **3 temporary scene score tracks**: `orientation-score.opus` (Scene 1), `PP03-fanfare.opus` (Scene 3 & Scene 8 opening), `PP06-ascent.opus` (Scene 6).
- **Synthesized cues & boss music**: All scene Foley/ambience and the Scene 9 victory choir chord remain Web Audio synth in `src/ui/cupSceneSound.js`. Gary’s boss fight still uses ordinary Storerooms music + synth cues; Gary’s 11 in-fight text barks (`src/modes/garyFight.js`) have no voice takes.

### Dialogue & clarity updates (applied 2026-12-23)

1. **Preserved “That was organic.” for Scene 9 Victory (`GARY_001`)**: Replaced Gary’s duplicate Phase 1 first returned-banana bark (`src/modes/garyFight.js:316`) with **“Returns require a receipt!”** so `GARY_001` lands fresh at defeat.
2. **Removed Karen crossover bark**: Replaced Gary’s Phase 1 second un-dazed ram shrug (`src/modes/garyFight.js:326`, formerly “Please take a number.”) with **“Do not squeeze the management.”** to stay 100% Produce Department and keep Karen’s ticket dispenser distinct.
3. **Retired standalone `identity-theft.mp4` cutscene**: Removed the 8.5 MB pre-rendered `CART #128` prototype video, `playIdentityCut()` in `src/ui/cupScene.js`, the Cinematics shelf entry, and the auto-play trigger in `menuPlayEntry.js`. Scene 2 (*Personal Expression*) and Scene 6 (*Freight Elevator*) carry Kevin’s copying gag; earning the Identity Theft stamp goes straight to standings with the Headset and Sports glasses rewards intact.
4. **Flagged 5 unused/unreachable legacy IDs as skip for Chapter 1**: Marked `KAREN_001`, `KEVIN_001`, `KAREN_003`, `KAREN_014`, and `WAYNE_001` in the recording tables above so Wyatt does not waste voice recording time on unreachable lines.
5. **Cold first-frame spike on Scenes 1 & 10**: On RTX 4090 WebGL High, all 10 scenes ran at a 3.6 ms median (p95 3.7–7.2 ms on Scenes 2–10), except cold first-ever draws of Scene 1 (`max 432 ms`) and auto-triggered Scene 10 (`max 411 ms`, dropping to `7.1 ms` on warm replay) because `opening` and `late` lack a `warm()` pre-pass.

