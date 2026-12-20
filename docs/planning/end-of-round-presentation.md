# End-of-Round Presentation & Music Direction Guide

> **Status:** Planning & music production brief. **No existing music files under `public/sounds/` are modified, replaced, or newly generated here.** This guide unifies the final 10 seconds through rematch into one cohesive audiovisual arc and gives Wyatt ready-to-use **Suno briefs** for personalized per-track endings, the signature **Cart Clash Victory Theme**, and Defeat variations.

---

## 1. Existing Audio & Cinematic Audit

### In-Game Music Tracks (`public/sounds/` via [`src/levels/arenaCatalog.js`](../../src/levels/arenaCatalog.js))

| Arena | `id` | Existing Music Files | Ambience Bed / Hype |
|---|---|---|---|
| **Cart Rave** | `classicRecord` | `music.opus`, `song2.opus` | `classic_crowd_bed`, `classic_crowd_hype` |
| **The Storerooms** | `backrooms` | `storerooms.opus`, `storerooms2.opus` | `backrooms_bed` |
| **Sundial Station** | `zanzibar` | `song3.opus`, `song4.opus` | `zanzibar_bed` |
| **Night Shift** | `rooftop` | `nightshift.opus`, `nightshift2.opus` | `rooftop_bed` |
| **Red Rock Rim** | `slickrockDivide` | `red-rock-rim.opus`, `red-rock-rim-2.opus` | `slickrock_bed` |
| **The Last Checkout** *(preview slot)* | `lastCheckout` | `last-checkout-1.opus`, `last-checkout-2.opus` | *(preview uses existing slot)* |
| **Menus** *(reference only)* | — | `menu.opus`, `menu2.opus` | — |

### Existing End-of-Round Stems & Cinematic SFX

| Asset | Trigger / Duration | Current Owner |
|---|---|---|
| `final-ten.opus` | Last `10,000 ms` of regulation (`updateFinishMusic`) | [`src/audioManager.js`](../../src/audioManager.js) |
| `close-finish.opus` | Last `15,000 ms` when `first > 0 && first - second <= 2` | [`src/audioManager.js`](../../src/audioManager.js) |
| `sudden-break.opus` | First `10,110 ms` of sudden death (`remainingMs <= 0`) | [`src/audioManager.js`](../../src/audioManager.js) |
| `replay-a.opus`, `replay-b.opus`, `replay-c.opus` | 6.0 s Play of the Match rotating cuts (*Trackside*, *Wheel to Wheel*, *Over the Edge*) | [`src/effects/matchReplay.js`](../../src/effects/matchReplay.js) |
| `replay-ko.opus` | Fires at frame 42 inside replay *only* for a confirmed knockout | [`src/effects/matchReplay.js`](../../src/effects/matchReplay.js) |
| `victory-hop.opus` | `1.89 s` celebratory hop at `t = 0.77 s` on podium (winner/spectator only) | [`src/effects/victoryPodium.js`](../../src/effects/victoryPodium.js) |
| `podium-receipt.opus` | Sprite: `reveal` (`0–2,920 ms`), `print` (`3,080–4,740 ms`) | [`src/orchestration/roundLifecycle.js`](../../src/orchestration/roundLifecycle.js) |
| `playPodiumNote(index)` | 12 synth lift/chord notes at `[.33, .52, .71, .90, 1.38 … 1.828]` s | [`src/sfxSynth.js`](../../src/sfxSynth.js) |
| Announcer takes | `last_call_01/02`, `sudden_death_01`, `victory_01`, `defeat_01` | `public/sounds/announcer/en/` |

### Audit Findings (from `camera-feel.md` & `playtest-BQdKtMNs.md` item 13)
- **What works:** Overall gameplay mix balance is approved by Wyatt. Late-join stem seeking (`syncStem`), local skip isolation, Steady Camera/reduced-motion fallbacks, and 2-PC Friends byte-identical replay sync (`CINE-04`, `CINE-05`, `CINE-08`, `CINE-10`) are already proven.
- **Core gap:** Right now the ending feels like **four separate audio layers bolted together** — the arena track ducks down, a generic `final-ten.opus` / `close-finish.opus` stem rides over it in an unrelated key/groove, the replay plays `replay-a/b/c.opus`, and the podium plays a short 12-note sine arpeggio (`playPodiumNote`). There is **no personalized per-track ending** matching each track's tempo/instruments/melody, **no dedicated closing horn**, and **no memorable Cart Clash Victory Theme** anchoring the podium.

---

## 2. Cohesive End-of-Round Timeline

All timestamps below are relative to **regulation clock `T = 0.0 s`** (end of round).

| Phase | Time Window | Music Layer | SFX & Announcer | Visual / Camera Action | Skip / Accessibility / Sync |
|---|---|---|---|---|---|
| **1. Final 10 Seconds** | `T - 10.0 s → T - 3.0 s` | Active arena track enters its **matching 10 s tension ending tail** (or smooth filter-sweep + percussion build on same BPM/key). If score gap ≤ 2, layer in tight hi-hat/pulse riser (replaces mismatched generic bed). | `last_call` PA cue at `T - 10.0 s` (once). Subtle rhythmic clock tick on quarter notes. | Existing HUD clock pulses amber/red; subtle vignette warmth. | Host-adjusted clock drives `syncStem` so late guests enter cleanly partway through. |
| **2. Final Countdown** | `T - 3.0 s → T - 0.0 s` | Track strips back to bass/snare/kick build; rising pitch tension peaks on beat before `T = 0`. **If tied:** brief `0.45 s` dramatic breath/silence right before `T = 0`. | Crisp `3 – 2 – 1` tonal countdown pips aligned with track key root→5th→octave. | Clock enlarges slightly; arena lights intensify on downbeats (disabled under `reducedMotion`). | Identical clock timing across Friends peers; no gameplay input changes. |
| **3. Closing Horn & Final Impact** | `T = 0.0 s → T + 1.2 s` | **Decided round:** Hard downbeat slam into reverb tail — arena track ends with an authored button/stinger, *never* a hard fade-out. **Tied round:** Sudden-death break (`sudden-break.opus` or track-matched break) opens cleanly. | **New Closing Horn** (store PA air-horn + brass/arcade sting combo). If decided by final KO, layer `explosion-add` + Paper Trail receipt chime (`podiumReceipt` / `impactAccent("receipt")`). | Brief slow-motion finish hold (`1.2 s`) on final blow if KO; gold receipt stays in frame into transition. | `impactFlashesEnabled = false` replaces white flash with clean dark dip. |
| **4. Play of the Match** | `P + 0.0 s → P + 6.0 s` *(skipped if no valid contact)* | **Replay groove** (`replay-a/b/c.opus` or refreshed matched groove) locks onto contact frame `0` (at `1.55–1.72 s`) and KO frame `42` (at `4.45–5.14 s`). | Contact accent on frame `0`; **`replay-ko.opus`** (punchy brass/sub slam + crowd gasp) only on confirmed KO. | Rotating 6 s edit: *Trackside* (`a`), *Wheel to Wheel* (`b`), or *Over the Edge* (`c`). | Any fresh press after `450 ms` skips locally **without** sending a room command. `steadyCamera` / `reducedMotion` holds fixed wide angle. |
| **5. Winner Reveal** | `P_v + 0.0 s → P_v + 1.2 s` | Brief riser into the **Cart Clash Victory Theme** downbeat at `t = 0.33 s` reveal. **Defeat:** quieter, wry/funky minor-key turnaround stinger instead of triumph blast. | Crowd cheer swell (winner/spectators only), PA `victory_01` or `defeat_01`, `podiumReceipt` (`reveal` sprite). | `CINE-04` Top of the World reveal at `0.33 s`; `victory-hop.opus` + joyful cart hop at `0.77 s` (suppressed on draw/skip/reduced motion). | Host winner slot is authoritative even if a Sudden Death winner has fewer points. |
| **6. Podium Showcase** | `P_v + 1.2 s → P_v + 3.0 s` | **Cart Clash Victory Theme** plays its full memorable 8-bar brass/synth hook (seamless loop bed underneath for Results). | Gold fountain crackle/whoosh (subtle under music); confetti pop. | Camera pulls back to reveal all 4 carts; Road Rage headline + Goldman arena/score ribbon fade out smoothly at `2.75–3.0 s`. | Draw shows 4 equal platforms, no crown, neutral bumper music. |
| **7. Results & Rematch** | `P_v + 3.0 s → Rematch` | Victory Theme transitions cleanly into a **chill, looping outro vamp** (same tempo/key) so the results receipt feels alive without fatiguing players reading scores. | `podiumReceipt` (`print` sprite) fires **once** when results panel appears. | Podium stage remains visible behind receipt, scores, unlock notice, and Play Again / Rematch controls. | Host keeps full auto-continue countdown; manual rematch waits for replay deadline + `500 ms` network buffer. All finish stems stop cleanly on rematch. |

### Sync, Skip & Accessibility Rules
1. **Local skip stops local audio only:** Skipping the replay cuts `replay-a/b/c` and `replay-ko` on that screen and jumps straight to Winner Reveal. Skipping Winner Reveal stops `victoryHop` and lands on Results with the looping outro vamp. Neither sends a skip packet to the room.
2. **2-PC Friends Sync:** Keep all music cues driven purely by host-authoritative clocks (`remainingMs`, `startedAtMs`, `podiumPhaseEnteredAtMs`). Do **not** add new WebSocket/DataChannel audio messages.
3. **Reduced Motion & Steady Camera:** Suppress camera sweeps, fountains, confetti bursts, strobe flashes, and the victory hop. Keep the **full musical arc** (tension → horn → reveal → theme → outro vamp) intact so accessibility never diminishes audio reward.
4. **Volume Sliders:** Tension tails, Closing Horn music hit, Victory Theme, and Outro Vamp ride the **Music bus**. Pure horn blasts, receipt prints, and replay impacts ride the **SFX bus**. PA callouts stay on the **Voice bus**.

---

## 3. Personalized Per-Track Ending Strategy

To preserve every arena's identity, each existing track should pair with a **10-second Final Tension Ending + Closing Horn Button** authored to match its own **estimated tempo feel, harmonic mood, and lead instrumentation**.

> **Important Note for Wyatt:** Before locking final Suno generations, confirm exact BPM and musical key of each `.opus` file in a DAW or BPM analyzer, and drop the exact numbers into the `[BPM]` / `[KEY]` placeholders in the Suno briefs below.

| Arena | Existing Track | Musical Identity (To Match) | Ending Direction (Last 10 s → `T = 0`) |
|---|---|---|---|
| **Cart Rave** | `music.opus` | High-energy neon arcade / electro-house supermarket rave | Filter-sweep snare build, rising rave synth chord, crowd clap swell → huge festival sub-drop + glowing horn slam. |
| **Cart Rave** | `song2.opus` | Second Cart Rave groove variant | Syncopated glitch-stutter fill, bright brassy rave stabs accelerating from 8ths→16ths → tight rave air-horn button. |
| **The Storerooms** | `storerooms.opus` | Liminal retro fluorescent hum, eerie lo-fi synth groove | Fluorescent buzz rises subtly behind pulsing analog bass; nervous ticking percussion → stark booming PA chime + echoing horn hit. |
| **The Storerooms** | `storerooms2.opus` | Second Storerooms tense groove | Detuned VHS synth arpeggio climbs in tension, claustrophobic snare rush → sudden dead-room reverb slam + low brass honk. |
| **Sundial Station** | `song3.opus` | Sunset coastal / crisp synthwave-funk ocean platform | Warm analog brass swells, sparkling top-end arpeggio climbs over driving kick → golden sunset chord stab + crisp station horn. |
| **Sundial Station** | `song4.opus` | Second Sundial upbeat groove | Ocean-breeze pad widens while funky slap-bass/tom fill locks the groove → radiant major-9th resolve + bright horn burst. |
| **Night Shift** | `nightshift.opus` | Moody rooftop night-drive, slick urban tension | Distant sirens blend subtly into tight rimshot/hi-hat climb, tense minor synth ostinato → rooftop thunderstorm/horn impact. |
| **Night Shift** | `nightshift2.opus` | Second Night Shift punchy groove | Gritty bassline doubles up into 16th-note pulse, electric synth lead hits climax → sharp industrial horn + echoing tail. |
| **Red Rock Rim** | `red-rock-rim.opus` | Dusty desert canyon rock / energetic driving guitars & stomp | Canyon tom thunder builds with gritty muted guitar chugs, high feedback whistle → massive desert rock power-chord + echoing canyon horn. |
| **Red Rock Rim** | `red-rock-rim-2.opus` | Second Red Rock Rim groove | Driving bass + cowbell/tom rush accelerates to peak → punchy twangy slide hit + dusty brass horn ringout. |
| **The Last Checkout** | `last-checkout-1.opus` | Dramatic corporate-finale / checkout-register urgency | Rapid barcode-beep rhythm locks into orchestral/synth ostinato build → giant register-slam bell + severe final horn. |
| **The Last Checkout** | `last-checkout-2.opus` | Second Last Checkout boss/climax variant | Tense ticking conveyor percussion + sweeping choir/synth brass → authoritative double-chime + massive closing slam. |

---

## 4. Ready-to-Use Suno Music Briefs for Wyatt

### A. Master Brief — Signature **Cart Clash Victory Theme**
*Use this on the podium (`P_v + 0.33 s` onward) across every arena so the game has one unmistakable, hummable victory anthem.*

- **Suggested BPM:** `128 BPM` (snappy arcade bounce; sits cleanly between dance & funk)
- **Suggested Key / Mood:** `G Major` (bright, triumphant, cheeky supermarket royalty, neon-arcade confetti)
- **Instrumentation:** Punchy retro brass stabs, glossy synth lead melody (memorable 4-bar hook), funky muted electric guitar chops, bouncy slap bass, tight live-feeling drums with crisp claps, subtle cash-register sparkle bell.
- **Structure & Transition Points:**
  - `0:00 – 0:01.2` — **Reveal Hit / Riser:** Big cymbal swell + crisp register chime landing on downbeat `0:00.33` (aligns with `victoryPodium.js` `REVEAL = 0.33 s`).
  - `0:01.2 – 0:08.5` — **Main Victory Hook (8 bars):** Bold, infectious brass + synth fanfare melody while camera pulls back over the 4 podium carts.
  - `0:08.5 – 0:24.0` — **Looping Outro Vamp (Results Screen):** Smoothly drops the brass fanfare down to a groovy, upbeat bass + keys + light drums loop for players reading receipts and waiting for rematch.
- **Loop Points:** Seamless loop from `0:08.5` back to `0:24.0` (trim exactly on bar boundary in DAW before converting to `.opus`).

**Copy-Pasteable Suno Prompt (Victory Theme):**
> `Instrumental arcade kart-racer victory anthem, 128 BPM, bright G Major, energetic funky brass fanfare, catchy retro synth lead hook, slap bass, crisp handclaps, tight disco-funk drums, subtle sparkling cash register bell accents, celebratory podium reveal with big downbeat hit at 0.3 seconds, transitions at 8 seconds into a clean chill looping outro groove, playful cheeky supermarket rave energy, polished punchy mix, no vocals`

---

### B. Defeat & Draw Variations
*Played when the local player finishes `2nd–4th` (defeat) or on a `draw` podium so losses feel funny and motivating instead of depressing.*

- **Defeat Theme ("Manager Needs to See You")**
  - **BPM / Key:** `112 BPM`, `E Minor` → resolves wryly to `E Dorian` (playful, bruised ego, not sad/funeral)
  - **Structure:** `0:00–0:03.5` comic descending brass "wah-drop" + snare rim hit → `0:03.5–0:18.0` cool, low-key funky bass + electric piano shrug vamp (loopable for Results).
  - **Suno Prompt:**
    > `Instrumental cheeky video game defeat results music, 112 BPM, E Minor to E Dorian, playful ironic mood, short descending muted brass sting at start, then relaxed funky bass and warm electric piano shrug groove, tight dry drums, subtle fluorescent store ambience vibe, humorous competitive energy, clean loopable ending, no vocals`

- **Draw Theme ("Price Check Needed")**
  - **BPM / Key:** `120 BPM`, `C Mixolydian` (suspended, mischievous anticipation)
  - **Structure:** `0:00–0:02.0` double PA-style question chime + drum fill → `0:02.0–0:16.0` neutral bouncy bass & woodblock tick groove.
  - **Suno Prompt:**
    > `Instrumental arcade tie-game podium music, 120 BPM, C Mixolydian, suspended curious playful mood, bright two-note department store chime at start, bouncy muted bass, crisp woodblock ticking percussion, light retro synth chords, clean loopable outro groove, no vocals`

---

### C. Closing Horn & Final Impact Stinger Brief
- **Purpose:** Unmistakable finish marker at `T = 0.0 s` that cuts through every arena track cleanly.
- **Duration:** `1.8 s` total (sharp attack at `0.00 s`, punchy tail decaying to `1.80 s`).
- **Recipe:** Layer a bold stadium/supermarket PA horn blast with a crisp sub-bass drop and subtle metallic cart rattle tail.
- **Suno / SFX Prompt:**
  > `Short triumphant arcade game round-over horn stinger, 1.8 seconds, punchy brass air-horn chord combined with crisp sub bass impact and bright retro bell shimmer, sharp instant attack, clean tight reverb tail, no melody continuation, no vocals`

---

### D. Per-Track Personalized Ending Briefs (10 s Tension Build → Downbeat Button)
*Replace `[BPM]` and `[KEY]` with each existing track's exact measured values before generating. Export each as a `10.5 s`–`12.0 s` stem aligned so the final horn/slam lands cleanly at `10.00 s`.*

1. **Cart Rave (`music.opus` & `song2.opus`)**
   - **Prompt:** `10-second instrumental EDM rave game countdown build ending in a massive downbeat slam at exactly 10 seconds, [BPM], [KEY], rising low-pass filter sweep, snare roll accelerating from 8ths to 16ths, bright rave synth chords, crowd clap energy, punchy air-horn brass stab with tight sub tail, no vocals`
2. **The Storerooms (`storerooms.opus` & `storerooms2.opus`)**
   - **Prompt:** `10-second instrumental liminal retro synth game finale tension build ending in a stark echoing PA chime and brass hit at 10 seconds, [BPM], [KEY], pulsing analog bass, anxious ticking percussion, rising fluorescent synth shimmer, sudden crisp impact button with cavernous hall tail, no vocals`
3. **Sundial Station (`song3.opus` & `song4.opus`)**
   - **Prompt:** `10-second instrumental sunset synthwave-funk countdown build ending in a radiant golden major-9th horn slam at 10 seconds, [BPM], [KEY], warm analog brass swell, shimmering arpeggio climb, driving kick drum, crisp funk slap-bass fill, clean bright cymbal crash finish, no vocals`
4. **Night Shift (`nightshift.opus` & `nightshift2.opus`)**
   - **Prompt:** `10-second instrumental urban night-drive rooftop game tension build ending in a sharp industrial horn and thunder impact at 10 seconds, [BPM], [KEY], driving minor synth ostinato, tight rimshot and hi-hat climb, gritty bassline escalation, crisp dramatic final hit, no vocals`
5. **Red Rock Rim (`red-rock-rim.opus` & `red-rock-rim-2.opus`)**
   - **Prompt:** `10-second instrumental desert canyon rock game countdown build ending in a massive power-chord and canyon brass horn hit at 10 seconds, [BPM], [KEY], thunderous tribal toms, palm-muted crunchy electric guitar chugs climbing in pitch, dusty cowboy-rock energy, crisp echoing ringout, no vocals`
6. **The Last Checkout (`last-checkout-1.opus` & `last-checkout-2.opus`)**
   - **Prompt:** `10-second instrumental dramatic final-boss arcade checkout build ending in an authoritative register bell and brass slam at 10 seconds, [BPM], [KEY], rapid rhythmic barcode-beep pulse locking into sweeping synth-orchestral tension, urgent snare march, decisive clean final impact, no vocals`

---

## 5. Audio Handoff & File Naming Convention (Future Asset Pass)

When Wyatt approves generated audio files, place them as stereo `.opus` (loudnorm-normalized to match existing stems, peaking around `-2 dBTP`):

- `public/sounds/ending/victory-theme.opus` *(with documented loop timestamps for intro vs. outro vamp)*
- `public/sounds/ending/defeat-theme.opus`
- `public/sounds/ending/draw-theme.opus`
- `public/sounds/ending/closing-horn.opus`
- `public/sounds/ending/<track-basename>-end10.opus` *(e.g. `music-end10.opus`, `storerooms-end10.opus`)*

**Reminder:** No audio files were created, modified, or replaced during this planning task. All existing music remains untouched until Wyatt reviews and generates the final Suno stems.
