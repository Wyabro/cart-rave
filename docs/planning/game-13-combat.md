# GAME-13 · Solo Classic combat review

Codex self-review on 2026-12-17. Build a101b36f, index-BITpc9W1. No gameplay changes. Wyatt decides the next change. Independent review and human play remain open.

Open `.diag-captures/combat13/index.html` locally for silent driving clips, original recordings and event logs. The local README describes the measurements and replay commands. The clip times below use the page clock. Allow a fraction of a second for capture alignment.

## Decision

Test one change first. Show what the local attack did to the named opponent. Use the existing combo display for the result. Reserve the point number for a confirmed award. Keep the force, steering, boost and scoring rules fixed. Check twice that a player can explain a spill without points and a knockout with points.

## Four-cart rounds

Chrome, 1280 × 720, 960 × 540 capture, three bots. The round 12 driver used W, A, D and Shift. Turn Sensitivity was 80% with Steady Camera on. Each round ran for 150 seconds to the final receipt. The browser contexts were separate. These were fresh starts without progression between rounds.

| Arena | Place and points | KOs / deaths / spills caused | Combo increases | Pursuit / out of play | Median / longest encounter gap |
|---|---|---|---|---|---|
| Sundial Station | 3rd, 2 | 1 / 2 / 2 | 7 | 82 / 3 s | 3.5 / 21.5 s |
| Cart Rave | 4th, 0 | 0 / 19 / 5 | 8 | 58 / 41 s | 9.6 / 29.2 s |
| The Storerooms | 3rd, 9 | 3 / 4 / 6 | 10 | 71 / 8 s | 6.0 / 18.3 s |

A combo increase confirms knockback. It misses hits at maximum tier and some contacts. Encounters group incoming ram messages and combo increases within one second. Pursuit counts opponent selection. Out of play counts falls below −2 m, shatter, pending respawn or the death camera. It cannot measure steering authority during a bounce.

The driver aimed at a rival within 0.32 radians at 5–18 m with forward input on 58 approaches, separated by at least 1.5 seconds. Three had a combo increase within 1.1 seconds. In 38, the intended rival stayed over 4 m away at every sample with no incoming message or tier increase. The other 17 were ambiguous. The driver changes target and uses camera heading. Samples are about 0.1 seconds apart. This cannot establish human accuracy or collision fairness. See miss.mp4 at Sundial 150–156 s.

The driver pressed Shift 42 times. Three releases preceded a tier increase within the 2.55-second boost window. The log lacks the exact boost flag at impact. On Sundial at 36.32 s and in The Storerooms at 18.65 s, contact came before release. The driver usually held Shift for about half a second. Full charge takes 1.5 seconds under normal rules. Test earlier release and full charge with a person before changing the timing.

## Ranked findings and proposed tests

1. **The attack result is hard to identify.** In rush.mp4 at 79–81 s on Sundial, three combo increases and a spill leave the score at zero. Opposing hits have names and directions. The local attack shows a multiplier without the same clear link to the victim. Cargo marks show current load. The amount lost is hard to follow when carts separate. Test a brief victim name and confirmed spill on the existing combo display. Medium risk. Use confirmed events and avoid duplicate client messages. Never estimate cargo loss from particles.
2. **Some text teaches the wrong rule.** In verb.mp4 at 26.72–28.63 s in The Storerooms, the feed says BOOSTED OFF after a normal attack. Shift was up from 18.95 to 29.22 s. See src/hud.js pickKillFeedVerb. In recovery.mp4 at 56.87 s on Sundial, NICE COMEBACK! refers to BuggyBandit as the local cart sinks. Use neutral verbs and name the new leader. Low risk. Keep the current timing.
3. **The receipt understates the best attack.** Compare rush.mp4 with receipt.mp4. A 3× chain becomes STREAK because src/scoring/matchStats.js only updates the maximum on a knockout. The Storerooms reached 3× but reported RAMPAGE for its 2× knockout. See src/orchestration/roundLifecycle.js. Show the best knockout multiplier as a number with an explicit label. Low risk. Tracking the highest live chain separately needs a decision.
4. **A setup hit can disappear.** In assist.mp4 on Cart Rave, the local cart hit RackAttack around 80.92 s. SelfCheckout struck around 81.9 s and took the knockout at 83.60 s. The final blow happened behind the camera. The last qualifying attacker within three seconds of rim entry gets credit. See src/scoring/koEvent.js. This fits the rule. The first hit alone might never have caused a fall. Test recognition without points before considering shared rewards. Medium risk for event history. High risk for score changes.
5. **The finish can lack a target.** In end.mp4 the last ten seconds in The Storerooms pass without a local tier increase or incoming cue. The last local points came 50.5 seconds into play. The driver spent about 72 seconds on center routes. Human follow-up is essential. Test a leader direction cue only if people also lose track of the leader. Medium risk of clutter.

## Preserve

1. **Angle and placement.** Compare burst.mp4 with corner.mp4 and verb.mp4. A target reached about 63 m/s without a knockout. Two corner attacks earned 3 and 4 points. A later corner knockout earned 2. The different lines matter.
2. **Reversals.** In pay.mp4, YeetCart hits from the front. The return hit earns 2 points. In counter.mp4 the local cart scores and falls 2.65 seconds later. These are good moments for rivals to share.
3. **Fast recovery and a visible finish.** The splash, new cart and return to steering in recovery.mp4 keep the fight moving. Preserve Steady Camera and the recent launch changes. No conclusion about motion comfort follows from video.

Use PLAYTEST.md for human checks. This review did not test sound, physical controls, multiplayer, long-term learning or replay interest.

## Cart Rave route check

The original driver steered toward the hole. Compare hole.mp4 and route.mp4. The repeat steered around it and turned earlier at the start. Uncredited center falls dropped from 14 to 1. The opponents and match events differed. Do not use either death rate as a human difficulty target.

The repeat finished second on the podium, tied on 9 points with third. It had 2 knockouts, 9 deaths, 8 spills caused, 35 seconds of pursuit, 21 seconds out of play and a 4.6 second median encounter interval. Three of 15 approaches preceded a combo rise. Two of four Shift releases preceded a rise. In swing.mp4, a critical edge hit paid 3. The center knockout paid 6 at 3×. The local cart followed the victim into the hole and briefly led 9–8. GreaseGremlin finished with 18.

All recordings used the same saved build. The later Ultra respawn rendering change in 05468787 was outside this test.
