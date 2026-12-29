# Cart Clash | Playtest 3

December 28, 2026 · Wyatt · Windows x64 · `ddaa1f96 / DeXcDrf8` · [Playtest 2](playtest-02.md)

Local manifest `release/PT3_ddaa1f96.json`. Launch with the absolute path to `.diag-captures/pt3-ddaa1f96/profile` as `--user-data-dir`. Copied save starts at Earl Phase 2. Use Part-Time for campaign retries. Record observations separately from proposed fixes.

## Closeout

All eight chunks completed December 28 on the copied profile. Checkmarks record coverage. Individual findings below distinguish positive feedback from open issues.

### Recommended priorities

1. Reproduce the podium-to-menu freeze (13) and wired DualSense rumble failure (01). Capture transition timing and recovery. Confirm vibration on hardware.
2. Revisit Gary and Earl’s combat, danger and impact (18). Preserve the approved [pass 12 cinematics](cine-finish.md) as the reference for their lead-ins.
3. Tune contested rings and chapter-specific balance (08–09, 12, 14–16). Test the fan zone and continuously moving checkout (17) separately to distinguish their effects.
4. Prototype guided story training and review menu placement (02–03). Revisit fridge proportions, podium beams, crowd and splash (05, 11a, 20–21).

Keep the driving feel, prop resets, schedule, rival cargo, receipt framing and Last Checkout improvements. The original replay freeze did not recur in this run. First-orbit lettering, individual boost prompts, aisle crowding, steal values and cinematic audio were not separately confirmed.

## Windows follow-up

Local build `873a4444 / rvf6qyzE` uses `release/PT3_FIX3.json`. The local shortcut `.diag-captures/Playtest 3 fixes.lnk` selects the separate playtest profile. No release or visual sign-off.

- **01 · Rumble.** Electron offered the wired DualSense but had no WebHID selection handler. The game window now selects only the matching controller and output report from its own main frame. In the packaged Settings test on `b2bc773e`, the temporary profile needed a simulated Gamepad identity. The physical USB device accepted report 2 with motor values 179/115 followed by 0/0. The test displayed TEST SENT. Confirm vibration by feel after pressing a real controller button.
- **02 · Training.** How to Play is accessible from Home and Solo. The guided story redesign remains open.
- **08 and 12 · Ring defense.** A Part-Time defender could stop 4.4 m from center while ignoring closer neighbors. In four staged trials at 4 m, contacts increased from zero to four. Keep the change on Part-Time. A broader version changed a Hard replay at step 938. All original fixtures pass unchanged after narrowing it, plus a new 1,800-step Part-Time AI replay on `b2bc773e`. Check both chapters in live play.
- **11a · Still open.** Wyatt reiterated that the requested tilt-shift effect is missing. Compare it independently of the softer animated lighting. Keep the carts and receipt sharp.
- **13 · Standings.** On the original High package, removing Match 5 lights forced the menu backdrop to link 25 shader programs. The CPU profile showed synchronous shader waits. The fix leaves only zero-intensity lights until arena swap or session bootstrap, suspends background rendering behind Standings and prepares the clock shaders asynchronously. Results and saves are unchanged.

**Measured return.** A disposable Part-Time profile retried Chapter 1 Match 5 at 1280 × 720 in muted Electron. The diagnostic staged scores and left 4.5 seconds on the clock. Longest animation callback gap after pressing Standings fell from 3,767 ms to 175 ms on High. Ultra measured 190 ms on the final build, with no new WebGPU pipelines after the click. Both final runs showed replay, podium, receipt, schedule clock and navigation back through the Break Room to Home without page errors. A short hitch remains. Verify a natural finish and the separate Main Menu button in person. Local traces are under `.diag-captures/pt2-before3-high-5`, `pt2-final-high-5` and `pt2-final-ultra-5`. Build, typecheck, 5,170 tests and four unchanged replay fixtures passed.

### Moving objectives

Local Windows build `4041975e / B8lPTu_x` includes the previous fixes. Use `.diag-captures/Playtest 3 zones.lnk` for the separate playtest profile. Manifest in `release/PT3_ZONES.json`.

- **17 · Checkout Rush.** The scanner circles Cart Rave every 60 seconds at about 1.63 m/s. Stock sits either side of its path. In a packaged Part-Time Solo run, all three bots made deliveries in every quarter of the first lap. Review speed and pressure in Chapter 1 Match 3 and Chapter 2 Match 4.
- **16 · Night Shift.** The fan is stop two of three in standard Solo and Chapter 2 Match 2, and stop three of five in Lockdown. During the first 26 seconds of the packaged Solo fan stop, all three bots scored. The warning and HUD showed FAN. Mode tests covered Lockdown, the alternate routes and seeded Friends behavior. Play Lockdown to judge the combined pressure. Friends still uses the outer positions.

### Part-Time balance follow-up

This candidate changes only three campaign matches. Retry each on Part-Time using the copied profile. The moving scanner, fan rotation, contact rules and points stay the same.

1. **Produce Problems Match 3.** Bots can target newly restocked bags after 0.9 s instead of 1.2 s. The delay for spills and the protection after a hit stay at 1.2 s. Compare deliveries against Unauthorized Break Match 4, whose tuning stays unchanged.
2. **Unauthorized Break Match 3.** When the player is farther than 9 m away, rivals consider a feud on 60% of fresh rolls instead of 55%. A suitable rival must be available. Check whether the driver gets enough room to recover.
3. **Unauthorized Break Match 5.** Rivals react to a new stop after 1.35–2.85 s and take 5.625–8.625 s breaks, both 25% shorter. Their hold duration and ram strength stay the same. Compare how often the ring sits empty against Match 2.

Six matching seeds per Sundial setting used the current chapter tempo, Part-Time roster and the nearest-rival scripted driver in `scripts/classic-matrix.mjs`. Each trial lasted 150 seconds. Local results are in `.diag-captures/pt3-sundial-{before,after,gentle}.jsonl`.

| Feud roll | Bot time targeting driver | Hits on driver | Driver KOs suffered | Mean driver points |
|---|---:|---:|---:|---:|
| Original 55% | 16.3% | 48 | 26 | 20 |
| Rejected 65% | 15.0% | 72 | 29 | 22 |
| Candidate 60% | 14.2% | 58 | 21 | 18.5 |

The candidate reduced targeting and credited knockouts against the driver, but the driver still took more hits and scored fewer points than before. Results are mixed. Wyatt's difficulty verdict remains open.

## Progress

- [x] 1. How to Play — short and full boosts, coasting and braking, hop steering.
- [x] 2. Break Room — fridge, aisle and prop resets, schedule navigation.
- [x] 3. Produce Problems — Match 2 ring, Match 3 checkout pressure and steals, rival cargo and spills.
- [x] 4. Produce Problems Match 5 — natural finish with replay audio, podium framing, receipt and saved placement.
- [x] 5. Unauthorized Break — Match 3 Sundial balance, Match 4 checkout, Match 5 moving ring.
- [x] 6. Earl — camera objectives, Phase 3 aggression and knockout, ending with sound.
- [x] 7. Arenas — Cart Rave lettering, stands and crowd, Sundial water and mist, Last Checkout register and tracks.
- [x] 8. Cinematics — Stakeout, Lockdown, Greg and Earl's appearance and sound.

## 1. Training and driving

**Issue 01 · Settings · Rumble test · Open.** Wyatt confirmed the DualSense was connected via USB and did not vibrate when he pressed Test. The game displayed “DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6) · USB ACCESS UNAVAILABLE · TEST TO RETRY”. The rumble test returned `hid-permission`. No driving input failure reported.

**02 · Finding How to Play.** Wyatt found it buried under Solo and leans toward restoring it to the main menu. Placement confirmed in the build. Decision open.

**03 · Training direction.** Wyatt said training is better and confirmed he wants an interactive, guided, story-driven tutorial. He rejected the proposed Gary orientation storyline. Story still open. No separate verdict on short and full boost prompts.

**04 · Driving · Passed.** Braking and coasting feel good. Wyatt likes hop steering and does not miss drift.

## 2. Break Room and schedule

**05 · Staff fridge · Open.** Wyatt said it looks much better, but appears half as wide as the vending machine and the props inside look strange. Check proportions and contents together. The model keeps the old bump line and scales depth to 53%. Check the camera view before changing width.

**06 · Props · Passed.** Props reset correctly. No separate verdict on aisle crowding.

**07 · Shift Schedule · Positive.** Wyatt likes the new menu.

## 3. Produce Problems objectives

**08 · Match 2 · Blue Light Special · Open.** Better than Playtest 2. Bots sometimes still sit in the ring alongside Wyatt without trying to knock him out. Wyatt wants slightly more aggression when sharing the ring.

**09 · Match 3 · Checkout Rush · Positive.** Much better on Easy (Part-Time). Wyatt suggested it could be a tiny bit harder. Tentative, specific to this match and difficulty.

**10 · Rival cargo · Positive.** Wyatt said the third check looked good.

## 4. Produce Problems Match 5 finish

**11 · Match 5 finish · Passed this run.** The Playtest 2 picture freeze through replay and podium did not recur. Audio was fine. Wyatt liked the overall podium presentation and receipt, with the lighting exception below. Placement saved correctly.

**11a · Podium lighting · Open.** Wyatt said the beams look like solid cones. He wants softer light, subtle movement and a consistent direction across all stands. Option to try: spread upward light across the full surface of each stand. Exact coverage undecided.

**12 · Blue Light Special · Open.** As in Match 2, bots sometimes sat in the ring alongside Wyatt. See 08.

**13 · Podium to menu · New freeze.** Wyatt reported a freeze between the podium and menu. Duration, recovery and cause unknown. Track separately from the earlier replay freeze.

## 5. Unauthorized Break balance

**14 · Match 3 · Sundial Classic.** Much better. Wyatt would still make it a touch easier on Part-Time.

**15 · Match 4 · Checkout Rush.** About right. Keep this match's difficulty.

**16 · Match 5 · Night Shift Blue Light.** Still too easy. Wyatt wants the center fan included in the scoring rotation. The current build keeps the entire ring outside fan suction (`src/levels/zoneCandidates.js`). Check that carts can score during the fan cycle when trying this change.

**17 · Checkout Rush · Proposal.** Wyatt suggested trying a continuously moving checkout circle. Treat this as a mode-wide experiment. Recheck delivery difficulty against the feedback for each chapter.

## 6. Officer Earl

**18 · Gary and Earl · Creative direction.** Wyatt said both boss fights have “big paw patrol energy” and wants the feeling of a “super cool immersive action game”. His overall verdict on Earl was “earl fight works it just sucks.” He confirmed all three areas need work in both encounters: presentation, scripted and predictable mechanics, and lack of danger and impact.

**19 · Earl · Completed.** Wyatt beat Earl and watched the ending. No separate rating of the ending or audio.

## 7. Arena art

**20 · Cart Rave.** Looks better overall. Wyatt still dislikes the crowd. No separate verdict on first-orbit lettering flicker.

**21 · Sundial Station.** Water looks better. The splash still looks a bit fake.

**22 · The Last Checkout.** Register and train tracks both look much better.

## 8. Cinematics and cast

**23 · Scene clarity.** Stakeout and Lockdown both make more sense now.

**24 · Cast.** Greg and Earl look better.

**25 · Cinematic tone · Approved after Playtest 3.** Wyatt said the cinematics also had “paw patrol energy” during this session. He later approved both chapters through [Cold Chain pass 12](cine-finish.md). The boss fight feedback in 18 remains open.
