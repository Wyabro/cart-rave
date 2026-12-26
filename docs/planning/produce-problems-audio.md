# Produce Problems • Recording sheet and score

[Story and sound](shift-cups-production.md) · [Shots and exact subtitles](../../src/ui/cupShots.js) · [Scene sound](../../src/ui/cupSceneSound.js) · [Work order](shift-cups-work.md#camp-05)

**Another Day at Work · CH1-FILM.** The [three narrator lines](produce-problems-opening.md#recording-and-playback) now use OpenAI Sound performances. The processed takes run 5.50, 4.53 and 6.38 seconds from 18, 25 and 55 seconds. The score and effects also use original Sound recordings. Keep the score, effects and speech independently adjustable. The brochure motif, reversing beeps and confirmation tones remain in the game mixer.

The game and review export read the committed Opus files. To recut the three background tracks, run `node scripts/render-orientation-score.mjs <master-directory>` with FFmpeg and the local WAVs listed in that script. The session masters are under `.diag-captures/ch1film-main/.diag-captures/source/`. The original narrator take and processing notes are under `.diag-captures/ch1film-vo/.diag-captures/narrator/`. Keep them outside the build. The music edit uses clean instrumental sections. Rebuild the hallway mix when replacing the two temporary Scene 2 lines `BR_KAREN_02` and `BR_KEVIN_01`.

**Recording inventory update.** The December 23 audit below predates this revision. It counted 34 active Windows timing takes, including the three replaced here. That leaves 31 active temporary Chapter 1 character lines. The opening score and narration await Wyatt’s listening review.

**Break room.** Use the [five Scene 2 takes](produce-problems-break-room.md#recording-cues) for Karen and Kevin. Keep the old prototype takes separate. The local cut uses Microsoft Zira Desktop for BR_KAREN_01, BR_KAREN_02 and BR_KAREN_03. It uses Microsoft David Desktop for BR_KEVIN_01 and BR_KEVIN_02. Replace all five temporary Opus files before release. The refrigerator, straw, pages and suspension use synthesized sound.

**Match 1.** The six PP03 takes use temporary Microsoft David Desktop speech with separate pitch and timing for Kevin, Wayne and Gary. Replace them before release. Generate the temporary original score with `node scripts/cine/principle-score.mjs`. The fanfare stops at 14.65 seconds. Keep the display squeak for the later callback.

**Match 2.** Replace the temporary Microsoft David Desktop takes for `PP04_GARY_01` and `PP04_GARY_02` before release. Keep the recording IDs. Leave space for the player to straighten between sentences. Time “Thursday” to Wayne’s reaction. The roller, suspension, wheel sounds and award chime use Web Audio.

**Match 3.** Replace the temporary Microsoft David Desktop take for Wayne (`PP05_WAYNE_01`) before release. Keep the lower pitch and matter-of-fact delivery. The basket rattle, scanner chirp, tire impact, latch and engine use Web Audio. Leave the count change free of dialogue.

**Match 4.** Keep the existing five temporary takes. Four have shorter trailing silence to fit the 27.6-second picture. Generate the original temporary score with `node scripts/cine/lift-score.mjs`. Cut the music at the brake and return on the roof. Hold silence after the doors open until the CLOSE switch clicks.

**Match 2 through the chapter ending.** See the [screenplay recording sheet](produce-problems-screenplay.md#recording-sheet) for proposed takes and returning lines.

**Match 5.** Keep `PP07_GARY_01` for “Refreshments are provided for qualifying employees.” Replace the temporary Microsoft David Desktop take before release. Start at 0.66 seconds. Leave the cup reveal without dialogue. The elevator bell, wheels, cup cue, Dennis chime and blue light use Web Audio.

**First challenge.** Keep GARY_006 for first and GARY_007 for second. Cut the Scene 3 fanfare at 9 seconds. Replace the two temporary Microsoft David Desktop takes before release. Keep `PP08_GARY_01` for “Where's Dennis?” at 11 seconds and `PP08_KEVIN_01` for “I'm just as disgusted as you are.” at 15 seconds. Web Audio supplies the page, bite, wheels, clipboard crack at 20.45 seconds and title chord.

**Local prototype. Every voice and music cue below is temporary.** The 19 spoken takes use offline Windows System.Speech with Microsoft Zira Desktop. FFmpeg changed the pitch and timing for each character. These takes serve internal timing tests. Replace them before release. Wyatt supplies the performances and processed voices. Keep a separate record of the rights and credits for the final audio.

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

## Temporary sound cues

| Event | Sound and timing | Setting |
|---|---|---|
| Truck, delivery and arrival | Engine rise, engine fall and two reversing tones | SFX |
| Assembly and classified file | A4, C5, B4, E4 in that order | Music |
| Wheel, badge and registration | Squeak, wrench tap, snap and approval chime | SFX |
| Manager entrance, promotion and defeat | Short D minor chord. The hydraulic rise plays at promotion. | Music and SFX |
| Banana reaches the wheel | Soft impact before the line | SFX |
| Spoken lines | Individual mono Opus files, 48 kHz, 48 kbps target. One file per cue. | Voice |

The master mute covers all three groups. All scene cues play once. The game fades them on skip and stops them when the page hides. Subtitles stay visible with audio off.

## CH1-CUT audit (2026-12-23)

All 42 `.opus` files in `public/sounds/cup/` were verified against active shot tables in `src/ui/cupShots.js` and `src/ui/*Shots.js`, and all 10 live scenes were verified in Chrome WebGL GPU playback (`.diag-captures/ch1-cut/report.json`). The standalone `public/cinematics/identity-theft.mp4` prototype film was retired on Wyatt’s approval (2026-12-23); Scene 2 (*Personal Expression*) and Scene 6 (*Freight Elevator*) carry Kevin’s copying gag while the Identity Theft stamp and headset/glasses rewards remain unchanged.

### Remaining temporary audio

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

