# BOT-03 · Bot behavior and speed spikes

December 26, 2026 · Solo host simulation at `de9c6249`

**Ram knockback explains the reported speed range.** The original audit below predates [RAM-GENTLE](#ram-gentle). The follow-up changes light contacts for every driver and keeps normal driving speed and the launch taper.

## Where the speed comes from

The original Cart Rave check sampled horizontal body velocity every 100 ms for 20 seconds. It kept maxima, with no per-hit history. Two new real-time runs used the same arena, Classic, Low WebGL, a stationary local player and Medium bots. All eight bot spikes in 1,250 ticks per run began with queued knockback. A typical sequence from the first run follows.

| Cart 2 in Cart Rave | Speed in m/s |
|---|---:|
| Start of tick 963, after cart 3 hit it under nitro | 24.68 |
| After the bot's steering and drive forces | 25.02 |
| After the queued ram | 99.95 |
| After Rapier resolved the step | 96.61 |

The queued impulse measured 494.64 N·s on a 2.52 kg cart. Without the taper the combined velocity would have reached 221.52 m/s. The game applied 38.15% of the impulse. The cart stayed at or above 65 m/s for nine ticks, or 150 ms. The original individual hits cannot be identified retrospectively.

1. [Driving](../../src/simulation.js#L857) accelerates toward a forward target. The [settings](../../src/config.js#L230) start at 23.5 m/s, with separate cargo and boost adjustments. The host processes a bot through the same movement function as a player.
2. [Ram qualification](../../src/simulation.js#L1430) uses pre-step velocities. For an ordinary shove, [the force calculation](../../src/simulation.js#L1655) uses the attacker's speed after the collision as a minimum. The [base impulse](../../src/simulation.js#L1507) is limited to 200 N·s before a 2.55× nitro multiplier. A single boosted shove can therefore request 510 N·s. Head-on clashes have a separate rebound rule.
3. The host combines hits and [applies the pending impulse](../../src/simulation.js#L3011) after driving on the next tick. [The taper](../../src/simulation.js#L224) progressively reduces added horizontal speed above 65 m/s toward 110 m/s. The physics solver runs afterward. A global clamp would also erase intended knockback and change knockouts.

## How often it happened

Count each uninterrupted stretch of post-step horizontal speed ≥65 m/s once, including air time and falls. The fixed-step sweep covered 350,988 ticks over 39 regulation-length runs. Classic and Blue Light each ran on all six arenas, once per difficulty. Checkout Rush used Cart Rave at all three difficulties. The [scripted local driver](../../scripts/replay/fast.mjs) chases the nearest rival, boosts and ignores edges. These are collision-heavy simulations. They cannot measure how fair the game feels.

| Mode | Rounds | Bot spikes | Began with a queued ram | Peak m/s |
|---|---:|---:|---:|---:|
| Classic | 18 | 508 | 508 | 100.02 |
| Blue Light Special | 18 | 705 | 703 | 99.74 |
| Checkout Rush | 3 | 78 | 78 | 98.47 |
| **Total** | **39** | **1,291** | **1,289** | **100.02** |

- For 1,289 starts, speed was below 65 after controls and reached at least 65 as the ram was applied. A boosted attacker contributed to 765 starts. All 110 player-slot spikes began with a ram too.
- Both exceptions occurred in The Storerooms on Hard Blue Light. At tick 995 a second cart hit the bot during the solver step, taking it from 50.17 to 66.14 before the next queued hit. At tick 1929 a bot inside a pit opening crossed back from 64.65 to 65.13 for one tick, ten ticks after a launch. Controls and arena forces share that measurement, so the last 0.48 m/s cannot be assigned to a single force.
- The median was three ticks (50 ms), the 95th percentile was 11 ticks (183 ms) and the longest was 29 ticks (483 ms). Bots spent 0.50% of sampled time above the threshold. The highest active bot speed with no pending ram and no measured shove in the preceding second was 39.45 m/s.

### Did the rewrite change it?

Commit `31846964` exposed both drivers under one physics implementation. Eight Medium Classic rounds per driver per arena produced these counts. Plan updates confirmed which driver ran. The random draws differed, so the frequencies are descriptive.

| Driver | Cart Rave spikes | Storerooms spikes | Peak m/s | Player-slot spikes | Bot falls without KO credit |
|---|---:|---:|---:|---:|---:|
| Old | 150 | 135 | 99.34 | 45 | 23 |
| New | 214 | 206 | 99.37 | 42 | 2 |

The new driver received more shoves in this sample, with 964 positive ram forces against bots versus 586. The peaks were nearly identical. All 705 bot spikes across the two drivers began with a queued ram. The [earlier GAME-05 check](review-evidence.md#L26) also recorded 96.5 m/s before the rewrite.

## Follow-up in priority order

1. **Gentle rear contacts · [fixed in RAM-GENTLE](#ram-gentle).** The [0.6 m/s setting](../../src/config.js#L244) describes relative speed. Qualification originally tested the attacker's own speed. When the victim traveled in the same direction, the shove calculation still used at least the attacker's post-contact speed. Two single-hit spikes had a pre-step horizontal velocity difference below 0.6 m/s. Night Shift Medium Classic tick 3855 reached 77.86 m/s and the same attacker received KO credit 68 ticks later. Sundial Medium Classic tick 3611 reached 81.73 on sustained contact. Most launches occurred with larger velocity differences.
2. **Falling targets · [fixed in BOT-04](#bot-04).** In the original Storerooms replay (`5442c4cd:tests/replays/bots-storerooms.ccr`), steps 473, 481, 485, 489, 500, 508 and 510 selected the player's height from −2.72 to −14.87 m. Goal selection accepted the player until the death threshold, long after [rim entry](../../src/gameFlow.js#L293). The driver still clamped the goal to a safe spot. In Classic, 1,727 of 19,824 newly observed goal objects had a height below −2 m. The scripted player's frequent falls inflate this count. No active bot stayed below 1 m/s for two continuous seconds outside a scoring zone, excluding booths, respawns and heights below −1 m.
3. **Check the nose direction on automatic boost release.** [Continuing a charge](../../src/bots/boost.js#L68) checks the route toward the target. [The burst](../../src/simulation.js#L574) follows the cart's nose. Two of six full releases failed the straight-ahead safety test. Neither established an unassisted fall. Test at release so a bot can still turn while charging.
4. **Review Checkout Rush interception.** [The assignment](../../src/modes/checkoutRush.js#L148) can select a bot carrier. [The goal](../../src/bots/goals.js#L498) now tracks the carrier slot to detect falls. [Steering](../../src/bots/brain.js#L97) can still [penalize contact](../../src/bots/driver.js#L200) with an assigned bot carrier. Compare a human and bot carrier on the same route before changing priorities. The match-level effect remains unmeasured.

### Controlled contact without bots

Use the stock Rapier cart dimensions, mass override, baseline cargo and a flat floor. Place two upright carts facing −Z at X = 10, the front at Z = 0 and the rear 4 cm behind contact. Coast with neutral inputs at 22.6 m/s rear and 22.4 m/s front. At tick 9 the speed difference was 0.183 m/s. The front cart left contact at 17.74 m/s. Change only whether the pending ram is applied on tick 10.

| Rear cart | Front speed with queued ram | Front speed with queued ram omitted |
|---|---:|---:|
| Normal | 71.60 m/s | 17.25 m/s |
| Nitro active | 94.45 m/s | 17.25 m/s |

With equal speeds or a widening gap neither cart queued a shove.

## RAM-GENTLE

The front cart now moves at **17.25 m/s on tick 10** in both cases, matching the control. The carts still collide physically. Below 0.6 m/s of relative motion they play a tap without adding a ram or awarding credit. For carts moving together the shove scales with their horizontal velocity difference through 2 m/s. The cap rises smoothly to its original value by 4 m/s. A fast glancing hit retains its sideways motion in this calculation.

In the controlled sweep all 12 contacts below 0.6 m/s matched the control peak. All 30 at or above 4 m/s retained the same queued impulse and peak speed. With the same 4 cm gap and the front cart starting at 15 m/s, a hard hit still peaked at 67.88 m/s normally and 93.05 m/s with nitro. Side-hit and skid results matched the baseline.

Nine follow-up Solo rounds covered Medium Classic on all six arenas, Hard Blue Light in Cart Rave and The Storerooms, and Medium Checkout Rush in Cart Rave. Across 80,999 ticks, none of the 1,143 contacts that generated a ram impulse had less than 0.6 m/s of relative motion. Of 275 bot spikes, 274 followed at least one hit at or above 4 m/s on the preceding tick. The remaining hit measured 3.63 m/s. The fastest bot reached 99.20 m/s. The 39-round audit above remains a separate baseline.

## RAM-NITRO

The original transition reached nearly full launch speed halfway through its range. The new [nitro ramp](../../src/simulation.js#L1532) eases toward the available shove between 2 and 4 m/s. It preserves ordinary rams, the existing tap behavior and the full nitro multiplier on hard hits.

The two-cart sweep used neutral inputs, baseline cargo, a 1.2 cm gap and a rear cart at 22.6 m/s. The target's peak speed came one tick after impact. All speeds below are in m/s.

| Closing speed | Ordinary | Nitro before | Nitro now |
|---:|---:|---:|---:|
| 2.0 | 27.08 | 36.75 | 36.75 |
| 2.5 | 39.49 | 68.32 | 51.45 |
| 3.0 | 64.39 | 91.19 | 70.28 |
| 3.5 | 76.63 | 96.06 | 84.93 |
| 4.0 | 75.93 | 95.80 | 95.80 |

With scripted boost and throttle inputs, 172 pairs of runs differed by one tick of throttle timing and made contact on the same tick. The largest difference in target speed fell from 34.57 to 23.44 m/s. In a full-throttle chase with a short boost and a 1 m gap, the target reached 89.08 m/s instead of 97.48. The impact intensity of 1.23 still reaches full camera recoil and crash volume.

All 880 recorded results matched the approved preview. All 167 boosted runs at or above 4 m/s kept their impulse, peak speed, travel distance and impact intensity. These were straight rear hits on a flat floor. The [Solo playtest](../../PLAYTEST.md) covers how the transition and heavy hits feel.

Run the [two-cart check](../../tests/rapier-live/ramCoasting.mjs) with `node --experimental-wasm-modules --import ./scripts/replay/node-hooks.mjs tests/rapier-live/ramCoasting.mjs`.

## BOT-04

Bots used to follow opponents until the KO plane and could keep a stale heading until the next decision. [Target selection](../../src/bots/targets.js) now uses the same live height as [fall entry](../../src/gameFlow.js#L293). A descending cart is still eligible at or above the threshold (−2 m by default). Below it, bots drop the opponent, cancel a locked charge and [refresh steering](../../src/bots/brain.js#L138) on that tick. A paused bot clears the target and decides when it resumes. Zone defense, Cup rival tactics and projected Checkout Rush interceptions track the actual opponent.

Nine scripted Solo rounds covered Medium Classic on all six arenas, Hard Blue Light on Cart Rave and The Storerooms, and Medium Checkout Rush on Cart Rave. Across 80,996 physics steps and 242,988 bot input checks, no bot retained a target or continued charging at a cart below the threshold. The player was below it for 69,105 of those checks. [Focused tests](../../tests/diagnostics/aiQaRegressions.test.js) cover recovery, retargeting, pauses and stale mode objectives. See the [replay notes](../guides/replays.md#bot-04--falling-targets) for the first changed decisions and [REPLAY-663](../guides/replays.md#replay-663--storerooms-spill-bounce) for the spill bounce fix.

## Repeat the checks

Run the [replay diagnostic](../guides/replays.md#d-check-npc-decisions) from the repository root.

    npm run replay:fixture -- tests/replays/bots-storerooms.ccr --bots --speeds
    npm run replay:fixture -- tests/replays/bots-cart-rave-zone.ccr --bots --speeds

In the BOT-04 Storerooms recording, step 879, slot 2 goes from 21.85 to 75.93 m/s with 152.58 N·s queued. The replay report shows the impulse entering the step, before tapering. It retains the normal AI, pose and state checks. The per-force measurements above came from an isolated browser probe.

Open `.diag-captures/bot-audit-data/index.html` locally to inspect the first tick of each spike. The same folder holds the probe, raw runs, controlled pairs, summaries and verification logs. The comparison used local Solo with the standard Rapier build. Campaign rivals, bosses, remote players, packaged desktop, human balance and rendering performance were outside this test.
