# Cart Clash | Electron playtest 02

December 22–23 and 26, 2026 · Wyatt · Windows Electron · [Next-agent prompt](playtest-02-prompt.md)

**Item 18 · Solo comparisons complete.** Wyatt finished all [eight collision checks](#item-18-live-feedback). Continue with the Chapter 1 audio replay. Items 01–17 received feedback, with gaps below. Keep observations separate from fixes.

**First investigation** — Reproduce the player versus bot knockback difference on Cart Rave before changing combat or bot difficulty. The Storerooms and Night Shift provide comparison arenas. One round per reported result cannot establish a balance curve.

## Evidence and limits

Original local build **zrIX2v6G** came from **3749a05a**. The audio rebuild **q_ElKU59** included the change subsequently committed as **1a7dbe99**. Both packages were copied from Electron staging after Windows blocked the final rename. The original instance held the launch lock when the update was attempted. The precise executable for later rounds is unconfirmed. The attract clip shows 3749a05a. Record bundle and commit separately on reproduction.

Local evidence in the original checkout, outside Git. Preserve these files when working in another worktree.

| File under .diag-captures/ | What it establishes |
|---|---|
| wyatt-playtest-zrIX2v6G.md | Session notes. Later corrections take precedence. |
| wyatt-podium-receipt.png | Night Shift receipt, fourth place. Wyatt reports all arenas affected. |
| wyatt-attract-0101.mp4 | First Cart Rave overhead orbit. Inspect 0–4 seconds. |
| wyatt-ring-check.png | Enlarged sequence showing dark streaks crossing the lettering. |

Visual passes describe Wyatt’s experience. Exact settings, frame timings, alternate accessibility modes, Friends, migration and other hardware were not verified in this pass.

## Reported problems and proposed checks

| Item | Observed | How to check the outcome |
|---|---|---|
| 02 · Cart Rave Classic | Easy 0 kills, Medium 1, Hard count unknown. Hits felt much softer across all three. On Hard bots could move Wyatt while he barely moved them. Boost use unconfirmed. | Run item 18 below. Compare equivalent contacts in both directions and across arenas. Check for unintended lift or easy ring-outs. |
| Receipt camera · all arenas | Podium sits right of the placement heading. The receipt hides nearly the entire fourth stand, cart and nameplate despite space on the left. | Recreate fourth place on Night Shift, then check all six arenas and multiple aspect ratios. Keep the intended lineup visible beside the receipt. |
| 07 · Shift Cup Match 2 | Opening cinematic froze, then skipped. Gameplay felt good. | Test actual campaign entry cold and warm. Identify the cue and capture timing, errors and skip input. Verify natural completion, manual skip and a single transition with intact progress. |
| 08 · Shift Cup Match 5 | At times all three bots shared the ring with Wyatt without fighting. Cinematic and remainder seemed fine. | Compare contested-ring behavior with Match 2 and Solo Blue Light at matched difficulty. Check engagement separately from difficulty scaling. |
| 11 · Drift | Since the turning update, drift may fail to engage or simply offer too little advantage. | Compare ordinary turns, hop turns and powered drift on the same route. Check activation, charge and release before proposing a redesign. |
| 15 · Cart Rave menu | Dark jagged streaks flicker across the pale CART RAVE center label during the first orbit. The later camera cut was not the complaint. | Match the clip and compare consecutive frames through a full orbit. Cause unknown. Check the driving view too. |

## Balance, decisions and passes

- **01 · Audio** — Another Day at Work replay went silent through menu return until Solo started. Howler suspended the shared context after an effect went idle. Local fix 1a7dbe99 disabled that timer. Build, typecheck and 60 audio tests passed. Packaged testing measured menu signal after a 45-second replay skip. Wyatt said it seemed fixed. Keep as a provisional pass. Independent review remains open.
- **03 · The Storerooms Classic** — Wyatt corrected the setting to **Hard**. Second place, much easier than Cart Rave, stronger impacts. Pit navigation unconfirmed.
- **04 · The Storerooms Blue Light** — Easy win with 37 points felt right. Hard win by about 10 over second. Bots contested the ring and could be pushed out. Consider a slight Hard increase here.
- **05 · The Last Checkout Hard** — Won and felt good. Consider a tiny increase. Counter-edge behavior unconfirmed.
- **06 · Night Shift Hard** — Felt good. Normal collisions and immediate roof fall while steering back. Pursuit not separately rated.
- **Campaign decision** — Make each match a little harder within each chapter, relative to the selected difficulty. Preserve the baseline choice. No numeric curve approved. Matches 2 and 5 currently select the same arena, mode and run difficulty in src/progression/shiftCups.js. Avoid inferring a global Hard increase.
- **Blue Light proposal** — Award one point per kill alongside ring scoring. Confirm attribution and any existing scoring overlap before implementation. Reassess margins after any scoring change.
- **09 · Tutorial direction** — Basics taught well but presentation feels unfinished. Require several successful tap boosts and several fully charged boosts. Make practice more cinematic and fun while preserving clarity. Counts and presentation remain open.
- **10 · Boost** — Feel and trails good, no visible flicker. Preserve these. No decision to remove drift or give it a combat bonus.

## Arena art review

| Item | Verdict and direction |
|---|---|
| 12 · Night Shift | Looks good. Both ramps felt fine. No glitches or drops noticed. |
| 13 · Red Rock Rim | Looks good. No graphical issues or drops noticed. |
| 14 · Sundial Station | Plays fine and otherwise looks good. Water still needs more realism. Edge splash and mist look artificial and disconnected. Review all three together. |
| 15 · Cart Rave | Otherwise good. Make purple stands black. Resolve visible clipping where stands, stage and void meet. Wyatt still dislikes the crowd. Explore concepts with him before choosing a replacement. |
| 16 · The Storerooms | Looks good. No graphical issues or drops noticed. |
| 17 · The Last Checkout | Cash register and train tracks still have “big AI vibes.” Improve both. Rest looked good with no other graphical issues or drops noticed. |

## Resume at 18 · RAM-CLASH

Cart Rave, Solo Classic. Compare equal-speed head-on, one fully charged attacker, a slow target and a side hit. Record who moved farther, lift and ring-outs. Repeat matched contacts on The Storerooms. Friends sound and hit notifications require a separate two-PC pass. Continue with [PLAYTEST.md](../../PLAYTEST.md) afterward. Keep new observations separate from fixes and ask for one decision at a time.

### Item 18 live feedback

Cart Rave Solo Classic, Medium. Wyatt felt the unboosted equal-speed head-on rebound was pretty even.

**December 26 · Full-charge head-on.** On the Windows playtest build `bc860199 / CjGxyrJN`, Wyatt reported that the bot went much farther than his cart and the hit felt “pretty good.”

**December 26 · Slow target, no boost.** Wyatt reported that the slow-moving bot traveled noticeably farther than his cart after the head-on hit. The impact felt “pretty good.”

**December 26 · Side hit, no boost.** Wyatt said the bot slid and spun naturally and the hit felt good.

**December 26 · The Storerooms, Solo Classic, Medium.** Wyatt said the unboosted head-on rebound at similar speeds felt pretty even, as it did on Cart Rave. The hit felt good.

**December 26 · The Storerooms, full-charge head-on.** Wyatt said the bot traveled much farther than his cart, just as on Cart Rave. The hit felt “pretty good.”

**December 26 · The Storerooms, slow target, no boost.** Wyatt said the bot traveled noticeably farther than his cart, as it did on Cart Rave. The hit felt “pretty good.”

**December 26 · The Storerooms, side hit, no boost.** Wyatt said the bot slid and spun naturally, just as on Cart Rave. The hit felt good.

**Solo summary.** All four contacts felt consistent across both arenas on Medium. Wyatt reported no concerns with the rebound, knockback or spin. Lift and ring-outs were not rated separately. Friends audio and hit notifications still need two PCs.

**Next check · AUDIO-REPLAY.** Hop once in Solo. Return to the Break Room, open Cinematics and replay Another Day at Work. Listen past 30 seconds, then check the music on the shelf and main menu.

## RAM-CLASH baseline · December 23

Codex self-review on cart-clash 8a14c46f. Both Windows packages remain present. No running CartClash or Electron process found. Local dist points to q_ElKU59. Only audio changed under src since 3749a05a. The later playtest executable and Wyatt's inputs remain unknown.

**Shorter charged travel reproduced in both directions.** No consistent bot advantage in the launch. In src/simulation.js both drivers use applyArcadeControls. Pre-step velocity and facing qualify the hit. Direct comparable head-ons rebound both carts. Other hits use live motion and transfer limits. Boost changes approach speed and ram response. Hard affects pursuit, charge choices and edge recovery. The collision formula has no human or arena multiplier. Victim feedback in src/orchestration/cartOrchestration.js includes directional cues and shake thresholds. Camera feel was not measured.

Chrome Solo Classic Hard recordings under .diag-captures, pt02-classicRecord.ccr and pt02-backrooms.ccr, verified with --ai at 600 steps each. No first difference. These supply starting worlds, not recordings of the staged contacts or the original complaint.

1. Use the replay guide to record those filenames if absent. Verify each with npm run replay:verify -- FILE --ai.
2. Run `node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs scripts/replay/ram-baseline.mjs` from the root. Local pt02-baseline.json matched a second run exactly. Optional --swap-floor, --flat and --no-grip each change only the probe.
3. Compare attacker then target in each array. Both start at 37.5% cargo, mass 2.51651. Start at +16 versus −16 m/s, charge auto-fires after 1500 ms for the charged case. Slow target starts at −2, side target stationary at 90°. Contact step 2, launch step 3, post step 5, displacement and peak rise through step 30. Fall means crossing −10 or −18 m by step 150. No scoring or respawn callbacks.

192 cases cover two lanes (Z ±7), 4 and 12 m along +X to the lip, both role orders and three recovery inputs after step 5. Below are coasting target results at 12 m across both lanes and orders. Travel measures outward displacement at 0.5 s. Falls are staged outcomes, not probabilities.

| Contact | Cart Rave launch m/s | Storerooms launch m/s | Cart Rave travel m | Storerooms travel m | Falls Rave / Store |
|---|---:|---:|---:|---:|---:|
| Equal | 11.1 | 11.2 | 3.64–3.84 | 3.84–3.86 | 0/4 · 0/4 |
| Charged | 34.2 | 33.6 | 7.95–8.90 | 12.35–12.65 | 1/4 · 4/4 |
| Slow | 27.5 | 27.2 | 10.30–10.36 | 10.18 | 4/4 · 4/4 |
| Side | 26.6 | 26.0–26.1 | 2.89–2.91 | 2.91–2.92 | 0/4 · 0/4 |

Charged targets rose 1.40–1.46 m versus 0.87 m and deflected sideways 3.82–5.21 m versus 1.51–1.92 m. Swapping floor friction (0.80 and 0.55) gave mixed results. A flat substitute also varied by lane. Removing lateral grip after step 5 narrowed charged travel to 12.95–13.25 versus 13.66–13.80 m. All eight fell. Grip during rotation contributes. The cause of the different rotation and lift remains open.

Recovery matters independently. At Z +7 and 4 m on Cart Rave, a slow bot target coasted 11.22 m and fell. Hard steering reduced travel to 2.27 m and saved it. The third control holds both drivers forward. The bot arm calls getAiAxis with two carts and a coasting human. It excludes full match tactics, hop and charge orchestration. No evidence establishes why all three difficulties felt soft.

**Next decision for Wyatt.** Consider a small temporary reduction in lateral grip only on the receiving cart after a fully charged direct hit. Compare lift and edge saves before adopting it. No tuning applied. Independent review, player feel and Friends remain open. Resume at 18 only when ready.

## Receiver grip prototype · December 23

**Keep current gameplay.** A 35% lateral grip reduction for 18 steps (300 ms) after a fully charged head-on added 0.31 m to the original Cart Rave comparison. Three falls became saves. Hard bot targets still fell in 4 of 12 recovery cases. Global use made Sundial Station more vulnerable. The Cart Rave-only variant matched every measured baseline field on the other five arenas across 450 paired cases. No client, package or save changed.

Each cell counts receiver falls in 60 staged charged hits. These are matched scenarios, not match probabilities. The last column counts individual outcomes reversed by the global 35% cut.

| Solo Classic Hard | Stock | −10% | −20% | −35% | Cart Rave only −35% | Added / saved at global −35% |
|---|---:|---:|---:|---:|---:|---:|
| Cart Rave | 39 | 39 | 38 | 36 | 36 | 0 / 3 |
| The Storerooms | 50 | 50 | 50 | 50 | 50 | 0 / 0 |
| The Last Checkout | 55 | 55 | 55 | 53 | 55 | 1 / 3 |
| Night Shift | 48 | 48 | 47 | 48 | 48 | 1 / 1 |
| Sundial Station | 29 | 29 | 30 | 35 | 29 | 7 / 1 |
| Red Rock Rim | 53 | 54 | 52 | 52 | 53 | 0 / 1 |

Cart Rave mean outward travel at 0.5 s from 12 m with neutral inputs was 8.43, 8.49, 8.58 and 8.74 m in order of increasing reduction. Peak rise averaged 1.42 m stock and 1.39 m at −35%. The Storerooms baseline was 12.55 m. The restricted variant gained only 0.12 m on average across the bot recovery cases. Investigate the initial pitch, yaw and floor contacts before choosing another change.

### Reproduce

1. Use the local pt02-LEVEL.ccr recordings under .diag-captures. To create missing files, follow the replay guide with classicRecord, backrooms, lastCheckout, rooftop, zanzibar and slickrockDivide in Solo Classic. Preserve existing files.
2. Run `node scripts/replay/ram-grip.mjs` then `node scripts/replay/ram-grip-report.mjs`. Both accept optional level IDs. The isolated Vite transform multiplies grip only for the staged receiver. It redirects deck and cliff contact queries to the restored world. The test sets the round clock three seconds in and uses the live arena callbacks. Raw output is .diag-captures/grip-LEVEL.json.
3. Compare two lanes at 4, 8, 10, 12, 14 and 16 m from the outer lip, both role orders coasting or driving the receiver inward, plus a Hard bot steering against a coasting human. Equal-speed uncharged, slow and side controls run at 12 m. All 2,700 trials matched at initial contact. All uncharged controls matched across variants. Count threshold crossings over four seconds. Two carts only, no score callbacks, full bot orchestration or human feel test. Checkout starts off the belts. Red Rock Rim uphill cases produced unusually long travel even stock (33.48 m mean in the 12 m coasting sample). Treat those as slope-specific pending live confirmation.

### Replay and review

Chrome Solo Classic with AI passed 600 steps each on 8a14c46f for Cart Rave and The Storerooms and 120 each on 675c9ad5 for Night Shift, Sundial Station and Red Rock Rim. No first difference. The unchanged 675c9ad5 Last Checkout 120-step recording first diverged at step 35, cart 3 X velocity expected −4.604317, actual −4.955382 with AI and −4.955642 with recorded axes. Preserved pt02-lastCheckout.ccr, pt02-lastCheckout-verify.log and pt02-checkout-axes.log. Cause open. The controlled pair comparison uses the initial snapshot and does not resolve that replay failure. No simulation edits. Codex self-review only. Independent review, Wyatt feel and Friends checks remain open.

## Cart Rave fixed floor preview

**Update after the trial.** Wyatt chose to keep the fixed Cart Rave floor. It is now in local source. The following results describe the earlier isolated preview. The other arenas and shared tuning are unchanged.

The mesh spins visually in src/orchestration/gameBoot.js. The stationary annulus in src/levels/arena.js uses a velocity-based kinematic body, which Rapier treats as movable by code. The Storerooms floor is fixed. Both had zero linear and angular velocity. In the original +7 m lane, step 2 gave the target 8.63 m/s upward and −2.98 rad/s about the travel axis before the queued shove. With the fixed floor those were 5.94 and +1.01. The cart-to-cart normal was nearly horizontal. As the cart tips, the controls project its heading onto the floor and apply grip across that heading. By step 20 the original target moved 15.31 m/s outward and 17.51 sideways. Fixed gave 26.25 outward and 0.41 sideways. This isolates the body type's effect on contact response. It does not identify an internal Rapier bug.

**48 charged head-ons per row.** Two lanes, both roles, 12 initial separations spaced 1/15 m apart. Mean displacement after 30 steps and peak rise over those steps, in meters.

| Floor | Outward | Absolute sideways | Rise |
|---|---:|---:|---:|
| Cart Rave original | 9.13 | 4.02 | 1.41 |
| Cart Rave fixed | 12.29 | 1.00 | 0.94 |
| Storerooms original | 12.36 | 1.71 | 0.88 |
| Storerooms switched to kinematic | 8.75 | 4.38 | 1.26 |

Swapping only friction gave 9.16 m outward on Cart Rave. Settling for 30 steps before setting speed gave 9.87 m versus 13.08 m on The Storerooms. Matching world positions preserved the gap. All 48 fresh fixed-floor trials matched switching the original snapshot to fixed, including the representative trace.

**Six-arena comparison.** The earlier four coasting cases at 12 m went from 8.43 to 12.52 m outward, 4.50 to 0.92 m sideways and 1.42 to 1.01 m rise. The Storerooms gave 12.55 m outward. Across 60 charged Cart Rave cases, 39 to 46 receiver falls (eight new, one saved). Coasting went 16 to 22 of 24, inward throttle 19 to 18 of 24, Hard bot steering 4 to 6 of 12. Attacker falls went 0 to 4 when the receiver drove inward. In ten equal-speed uncharged cases receiver falls went 3 to 0 and attacker falls 0 to 4. These are four-second threshold crossings including follow-up contacts, not credited kills or probabilities. All 450 other-map pairs matched on every recorded field except the variant label. The earlier Checkout replay limitation still applies.

### Reproduce the experiment

1. Preserve the original pt02 recordings. The old --fixed-record preview switch was retired when the fixed floor became the default. Use a fresh Cart Rave Solo Classic capture for pt02-fixed.ccr if absent. Keep the original kinematic pt02-classicRecord.ccr for the comparison.
2. Run `node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs scripts/replay/ram-contact.mjs --preview > .diag-captures/ram-contact.json` with pt02-fixed.ccr present. Omit --preview for the two original worlds alone.
3. Run `node scripts/replay/ram-grip.mjs --floor` and `node scripts/replay/ram-grip-report.mjs --floor` using the six original captures. The comparison keeps normal grip. Local results are floor-LEVEL.json.

Codex self-review. Chrome Cart Rave Solo Classic with --ai passed 600 steps each for 8a14c46f before and after enabling the hook and dc7354d1+fixed-record fresh. No first difference. Playback restores the recorded body type, so only the new recording proves fixed creation. Seven focused tests passed. Replay regression passed Classic 200, host 600 and Blue Light 9,000. No production change, battery or build. Independent review, player feel and Friends checks remain open.

## Wyatt's fixed floor round

Wyatt thought it felt somewhat better and still struggled to knock carts out. No approval or tuning decision. Guided play remains paused at RAM-CLASH.

Cart Rave Solo Classic Hard, Chrome e12305f5+fixed-record. Local .diag-captures/wyatt-fixed-record-20261222-204832.ccr reached the podium in 8,998 steps. Chrome --ai --fixed-record verification and a second Chrome run logging recordHit both matched every step. Local wyatt-fixed-stats.json and wyatt-fixed-details.log. A separate Node probe first differed at step 2,863 on cart 3 X (4.321277141571045 expected, 4.320086479187012 actual). Cause open. Only Chrome results used.

- Last recorded scores were 15, 12, 15, 18. Wyatt gained 3, 6 and 6 at roughly 61, 104 and 106 seconds. Each followed a bot fall with Wyatt the last recorded hitter. Scores are external replay inputs.
- 20 of Wyatt's 26 recorded hit credits started at least 10 m from the outer lip, based on the target center. Repeat contacts can count more than once. The center hole is also a hazard.
- 17 boosts used the minimum charge multiplier and one reached full charge. During that full boost at 129 s the target initially moved nearly tangent to the perimeter, peaked at 19.19 m radius over the next second and returned inward. The outer lip is at 26.4 m. A later unboosted shove reached about 26 m and the target survived.
- The earlier straight full-charge tests represent a small part of this round. Compare oblique tap boosts and recovery before considering further changes. One round cannot establish a balance target. No gameplay edits.

## Fixed floor integration and impact study

Wyatt approved keeping the fixed floor after the preview. Only src/levels/arena.js changes gameplay. Cart Rave uses a fixed floor in every mode and still spins the visible vinyl. The other five arenas keep their own floor constructors. Friction stays at 0.8 on Cart Rave. No change to shared combat, controls, bots or scoring. The isolated preview switch is retired.

### What the round showed

Reproduce with `npm run replay:verify -- .diag-captures/wyatt-fixed-record-20261222-204832.ccr --ai --ram-study`. Read the sibling .ram.json using the [replay guide](../guides/replays.md#cart-rave-contact-comparisons). Chrome e12305f5+fixed-record, Cart Rave Solo Classic Hard, 8,998 steps. Every original pose, gameplay hash and AI check matched. All 26 unmodified target trajectories matched across 3,076 target steps in overlapping windows of up to two seconds. The study then compared 210 alternative responses. The study restores temporary directive settings, spill operations and sustained-contact timers. First diagnostic attempts omitted some of these and were discarded. The earlier Node mismatch remains open.

- **Angles.** Thirteen hit credits approached below the 0.85 direct-hit alignment threshold. Eight of those had no extra queued shove. In src/simulation.js, a hit can qualify on approach. Rapier can then change the attacker's velocity. The glancing shove requires that velocity to still point toward the target. All six taps without extra shove exited below the 0.18 cutoff. Those contacts still had a physical collision. Blending existing impulses 25% toward the line between carts increased outward displacement after half a second on only 7 of 17 contacts and spoiled a successful edge launch at step 3,538.
- **Tap boosts.** Eleven hit credits occurred during minimum-charge boosts. Five already had an extra impulse. Boosting it 15% gave a median 0.19 m more outward displacement at half a second, with no new falls in those windows. The other six were all angled. Adding a 5 m/s impulse along the contact line moved three farther outward and three inward relative to stock. One went into the center hole. Step 5,510 improved from 12.55 to 17.96 m from center. The target remained on the floor. At step 7,388 the stock tap already accelerated the target to 88.5 m/s after three steps. More raw force is a poor general solution.
- **Recovery.** After hits at 93.1 and 145.2 seconds (steps 5,587 and 8,713), targets reached 25.4 and 24.5 m radius at half a second. Suppressing forward/reverse input for 200 ms while retaining steering moved them to 30.4 and 30.5 m. Both crossed the fall threshold. Across all contacts this moved only 14 of 26 farther out at half a second, median gain 0.30 m. At step 6,175 the modified target was still at Y = −8.9 m when the original crossed −10 m. Its eventual outcome is unknown. Halving both axes for 200 ms or ramping throttle back over that time did not reliably help.

**Recommendation.** Leave the fixed floor as the only change. If more assistance is wanted, separately playtest a small minimum shove for fast, approaching Cart Rave tap hits left without an impulse. Check center-hole risk, both human and bot attackers, and other rounds before choosing a value. Avoid blanket force increases, aim correction or disabling bot control. The branches reused recorded inputs and external events after paths changed. They cannot establish new match totals, scoring or how a live opponent would react.

### Verification

Fresh local ac90dff3 working tree Solo Classic ram-live-new.ccr verified with AI for 600 steps without a difference. Direct snapshot inspection confirmed the floor was fixed without the preview switch. The old 8a14c46f recording retains its kinematic floor. Prior comparisons matched all 450 other-map controls. Build index-DaSaJ5mp.js and High 10-second driving capture in .diag-captures/drives/run-hrl9I4 passed with no reported errors. Codex self-reviewed the contact sheet. The cart fell and respawned. No physical two-PC or independent review.

Full QA passed 4,150 tests plus Classic 200, host 600 and Blue Light 9,000 steps. Eleven timeouts during concurrent runs cleared on a separate run. The final exit-alignment field was verified against all 26 contacts in Chrome. Network battery 5/8 on the first run. Software rendering blocked Solo rematches. Chrome passed 37/37 on repeat. Quickplay rejoin and Friends lobby also failed once in Chrome before passing in isolation on the integrated checkout (8/8 and 14/14). The comparison server was configured with the old arena but did not log a load of that module. Do not infer a floor cause from network timing. Local evidence in .diag-captures/ram-live-qa2.log, ram-live-study.log, ram-live-battery2.log, ram-live-chrome-solo.log and ram-chrome-final.log. All scenarios passed across runs. No single green battery run.

## Cart Rave tap and recovery trials

Wyatt requested isolated prototypes and a playable comparison. Selected **both** for the next Solo Classic Hard trial. Unmodified source gameplay retains the fixed floor. No other arena or multiplayer mode can opt in.

- Minimum adds a 5 m/s shove along the line between carts on an initial minimum-charge tap hit with no queued impulse. The attacker must be moving at least 16 m/s with at least 8 m/s toward the target.
- Recovery leaves 35% of normal drive acceleration for 12 ticks (200 ms) following an initial queued shove of at least 20 m/s before limiting. Steering, lateral grip and boost launch remain available. The small minimum shove alone cannot trigger it. Both drivers and bots use identical rules.

The [preview commands](../guides/replays.md#cart-rave-tap-and-recovery-previews) verified Wyatt's e12305f5+fixed-record recording with AI for all 8,998 steps. All 26 target controls matched 3,076 steps with no first difference. The 78 alternatives repeated with identical output in .diag-captures/wyatt-fixed-record-20261222-204832.ccr.trials.json. The independent windows overlap and retain recorded inputs. These counts measure threshold crossings, not predicted match kills.

| Variant | Target falls | Starting steps |
|---|---:|---|
| Standard | 3 | 1586, 3538, 6175 |
| Minimum | 4 | 208, 1586, 3538, 6175 |
| Recovery | 4 | 3538, 5587, 6175, 8713 |
| Both | 5 | 208, 3538, 5587, 6175, 8713 |

The combination produced the center-hole fall at 208 and both close edge falls at 5587 and 8713. At the end of the 1586 comparison the combined target was beyond the rim at radius 29.74 m and Y −1.51 m, short of the −10 m threshold. Its outcome is unknown. Watch for loss of control after taking hits and overly easy center-hole falls. No balance approval yet.

## Angled shove preview

Run `node scripts/replay/cli.mjs record NEW.ccr classicRecord classic 15000 --manual --ram-preview=angled`. This local Medium Solo trial includes both earlier changes. Use the same flag on verification. For an initial glancing contact with at least 8 m/s toward an outward target, restore the incoming heading only when an outward approach produces an inward queued impulse. Preserve planar impulse magnitude and recompute yaw. Both bots and humans use the rule.

Chrome verified both 4f937b61+ram-both recordings with AI, Hard 8,996 and Medium 8,999 steps. Isolated contact trials replay recorded controls for up to two seconds. Hard bot contact 1814 diverged at 1845 in the restored control and was excluded. No player control diverged. At Hard steps 6678 and 7935 the target radius after 0.5 s rose from 9.0 to 10.1 m and 8.7 to 15.3 m. A halfway blend gave only 9.6 and 8.7 m. Neither correction added a fall in those windows. Medium had no qualifying player reversal and one qualifying bot reversal. These trials cannot predict a full match score. The CLI rejects all six other level IDs and the injected hook checks classicRecord again. No shared physics changes.

## Grip preview

Use `--ram-preview=grip` for recording and verification. This Medium Cart Rave Solo Classic preview keeps the angled correction, minimum tap shove and acceleration recovery. The same strong initial hit (queued planar impulse divided by mass at least 20 m/s) also reduces lateral braking by 25% for 12 fixed steps (200 ms) for any victim, human or bot. No steering change. Compare with the angled Medium recording from df2f4003. Check both outgoing and incoming ring-outs.

## Center braking preview

Use `--ram-preview=brake75` to record or verify the selected Cart Rave Solo Classic Medium preview. The suffix is the percentage reduction in the automatic braking rate. The alternatives are brake25 and brake50. All three preserve the grip preview, steering window and launch limit. Both bots and players get the change.

Isolated two-second trials used recorded inputs, including later contacts. The original control matched all 170 contact snapshots across 4f937b61+ram-both and df2f4003+ram-angled (8,999 steps each) and the verified 3,826-step prefix of 1791d770+ram-grip. The grip tape still diverges at step 3,827 on cart 3. Three of 49 braking cases came from that prefix, all bot versus bot. For the live choice, apply the angled and grip rules from each contact onward, then vary only that hit's braking rate. Counts are overlapping trial windows, not predicted match scores.

| Less braking | Mean extra radius after 0.5 s on Wyatt's 8 boosted hits | Target falls on those hits | Wyatt falls in 7 incoming trials | All target falls in 49 trials |
|---|---:|---:|---:|---:|
| 0% | 0 m | 1 | 2 | 10 |
| 25% | 0.75 m | 1 | 2 | 12 |
| 50% | 2.07 m | 1 | 3 | 13 |
| 75% | 4.48 m | 3 | 3 | 15 |

With each recording's original grip and angle settings, falls on the same eight hits were 1, 1, 1 and 2 respectively. Only 75% improved both comparisons. Check whether the extra danger is acceptable before adoption.

## Standard Cart Rave combat

The loaded classicRecord arena now uses the fixed floor, the missing tap shove, outward angle correction, 35% drive acceleration and 75% lateral grip for 12 steps after a strong hit, and 25% of the prior automatic center braking rate. These settings apply to players and bots. Other levels keep the shared rules. Input and difficulty settings are unchanged in this integration. Earlier preview instructions above describe the archived trials.

Self-review on 7fb15715 plus working changes, Electron client index-tG2HCIOo.js. Standard Solo Classic replay with AI matched a fresh 1,200-step recording and the first 6,700 steps of the brake75 recording. Both the old preview and standard physics first diverged at 6,701 on cart 0 X, expected −27.654809951782227 and observed −27.65481185913086. No tolerance changes. All 900 saved probe rows matched across The Storerooms, Last Checkout, Night Shift, Sundial Station and Red Rock Rim. The old Last Checkout replay still diverges at 35, cart 3 X velocity. Other arena AI checks passed at 600 steps for The Storerooms and 120 each for Night Shift, Sundial Station and Red Rock Rim.

Matched 192 staged contacts using the new standard recording and the Storerooms snapshot. At 12 m from the edge, with both coasting after impact, the four equal-speed trials averaged 3.54 m of rebound per cart on Cart Rave and 3.85 m on The Storerooms. A single charged attacker sent its target 12.44 m and 12.55 m respectively. Local evidence in .diag-captures/standard-stage.json. These are staged trials. Wyatt's live observations and two-PC checks are separate.

Local implementation d3036976 passed build and QA (4,157 tests plus replay regression). Battery report battery-2026-12-23T08-11-52-158Z.json passed 6/8. The software-mode notice intercepted Play Again and Ready. Separate GPU Chrome reruns passed Solo 37/37 and Friends 14/14. Network checks were local. Independent review and physical two-PC checks remain open.
