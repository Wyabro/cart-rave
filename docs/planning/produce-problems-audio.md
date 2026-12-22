# Produce Problems • Recording sheet and score

[Story and sound](shift-cups-production.md) · [Shots and exact subtitles](../../src/ui/cupShots.js) · [Scene sound](../../src/ui/cupSceneSound.js) · [Work order](shift-cups-work.md#camp-05)

**Local prototype. Every voice and music cue below is temporary.** The 27 spoken takes use offline [Piper](https://github.com/OHF-Voice/piper1-gpl) voices with pitch and timing edits in FFmpeg. They replace the earlier Microsoft Zira takes. Use them for internal timing tests only and replace them before release. Wyatt supplies the performances and processed voices. Keep a separate record of the rights and credits for the final audio.

**Draft lines for Wyatt.** KAREN_004, 005, 006 and 009, KEVIN_010 and 011, and WAYNE_002, 003 and 007 are new on this pass. The elevator lines come from the [approved script](playtest-BQdKtMNs.md#approved-match-4-freight-elevator-scene). KAREN_014 is retired because it repeated on every trip.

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
| KAREN_001 | Accidental registration | This cart is still in its packaging. | 2.1 s | Appeal to an official who clearly missed the evidence. |
| KAREN_003 | Departure for Cart Rave | I specifically requested an aisle seat. | 2.4 s | Barely restrained anger. Stress “specifically.” |
| KAREN_004 | Match 2, the blue light moves | I saw that light first. | 1.5 s | She is already filling in the form. |
| KAREN_005 | Match 2, player leads the Cup | Beginner’s luck is against store policy. | 2.2 s | Quote the policy from memory. |
| KAREN_006 | Match 3, after the truck brakes | That is going in the binder. | 1.5 s | Quiet. The threat is the binder. |
| KAREN_008 | Match 4, after pressing the emergency button | I’d like to speak to whoever authorized this transportation. | 2.9 s | Speak to the panel as if it employs people. |
| KAREN_009 | Match 5, outside Gary’s aisle | I do not need to speak to the manager. | 1.9 s | The first time she has ever said this. |

### Kevin

Young sports commentator. Imagine a stadium full of fans. “Rival” rhymes with “arrival” without the first syllable.

| ID | Trigger | Exact words | Target | Direction |
|---|---|---|---|---|
| KEVIN_001 | First look at Cart #128 | Finally. A worthy rival. | 2.2 s | This is the defining moment of his career. |
| KEVIN_008 | Match 4 elevator, beside the player | We have completely different styles. | 2.0 s | Offended that anyone would compare the two outfits. |
| KEVIN_009 | Match 4, after matching every move | Stop doing that. | 1.0 s | Accuse the original of copying the copy. |
| KEVIN_010 | Identity Theft, the accusation | I’ve had this color since I saw you with it. | 2.2 s | A complete defense, in his opinion. |
| KEVIN_011 | Identity Theft, after the gasp | That’s identity theft. | 1.3 s | Whisper it to the jury. |

### Wayne

Use a tired warehouse supervisor’s voice. Make the two counts of “four” sound equally important.

| ID | Trigger | Exact words | Target | Direction |
|---|---|---|---|---|
| WAYNE_001 | Routine boarding | Four carts out. I want four carts back. | 3.6 s | Read the first sentence from the clipboard. Make eye contact for the second. |
| WAYNE_002 | Match 1, after a wheel rolls away | Three carts back. | 1.4 s | Correct the clipboard, not the world. |
| WAYNE_003 | Match 3, answering Karen | Ma’am. It is all aisle. | 2.2 s | Point at the entire truck with your voice. |
| WAYNE_005 | Match 4, doors closed | Nobody touch anything. | 1.6 s | He already knows. |
| WAYNE_006 | Match 4, doors closed again | You didn’t see that. | 1.2 s | Flat. This has happened before. |
| WAYNE_007 | Match 5, outside Gary’s aisle | Quiet. That’s the manager’s aisle. | 2.4 s | A park ranger near a bear. |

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

The [scene sound file](../../src/ui/cupSceneSound.js) lists every cue by shot ID. Each one plays once from the cut.

| Scene | Score sketch | Effects |
|---|---|---|
| Opening | Pizzicato and bass in A minor, a fanfare at registration, a lonely four-note whistle for the attendant | Truck, dock door, cardboard, film, squeaky wheel, wrench, badge, confetti |
| Trips 1, 2, 3 and 5 | Short pizzicato answers to the jokes. Organ outside Gary’s aisle. | Loose wheel, blue light, brakes, falling cargo, shutter |
| Elevator | One orchestral climb from D, up a step per shot. It stops dead with the lift and explodes on the roof. | Cables, buzzer, doors, mop, thunder |
| Gary | D minor organ, brass and timpani | Shutter, tie, intercom chime, hydraulics |
| Losses | Quiet organ, then a cello for the tenth loss | Closing chime, light banks, clock |
| Victory | The organic requiem on cello, organ and strings | Banana, folder |
| Identity Theft | A pizzicato walk with its own late copy | Crowd murmur, glasses, one gasp |

The master mute covers all three groups. Music ducks under dialogue. All scene cues play once. The game fades them on skip and stops them when the page hides. Subtitles stay visible with audio off.
