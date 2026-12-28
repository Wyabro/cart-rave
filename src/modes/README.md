# Match rules | MODE-01 and MODE-02

[Developer guide](../../docs/README.md) · [Approved scope](../../ROADMAP.md#three-modes-and-shift-cups) · [Campaign](../progression/README.md) · [MODE-01 plan](../../docs/planning/mode-01-blue-light-special.md)

Classic is the ring-out game. This directory holds the other match rules. **Blue Light Special runs locally in Solo and Friends.** Quickplay and Test Drive use Classic. Checkout Rush has a local Solo test on Cart Rave. The [original audit](../../docs/planning/mode-01-audit.md) predates the Friends implementation.

## What exists today

| File | Role |
|---|---|
| [blueLightSpecial.js](./blueLightSpecial.js) | The host scores time inside a ring with an 8 m radius. Three zones last 50 seconds each. The next target appears five seconds before each move. See [timing settings](../config.js) and [frame updates](../frameVisuals.js). |
| [blueLightVisuals.js](./blueLightVisuals.js) | A glowing cyan rim and chevrons mark the active zone. The floor reflection follows the camera. A dashed amber ring and NEXT marker show the next target. |
| [ruleset.js](./ruleset.js) | The Solo selector sets or clears the rules query. Solo reads it when a round opens. Friends uses the private host selection from Party. A URL cannot change shared rules. |
| [../levels/zoneCandidates.js](../levels/zoneCandidates.js) | Pure placement geometry — four candidates on the diagonals between spawn angles, clamped into the legal band and checked against spawns, holes, edges and hazards. Sundial Station uses its drivable podium for the middle rotation. |
| [../../shared/rulesets.js](../../shared/rulesets.js) | Ruleset ids + `normalizeRulesetId` (unknown ⇒ classic). Friends changes use `host_round`. |

Bots contest the zone from [goals.js](../bots/goals.js) `pickAiZoneTarget`; the engine
hands them the same scratch view the ring and HUD read, via `Simulation.setAiZoneObjective`.
Bots brake on entry and use short rams near the circle. A scoring bot turns toward the
announced target in the last two seconds. A bot outside can start the trip early.
Difficulty sets how well they play the ring (`getZonePlay` in [aiDifficulty.js](../aiDifficulty.js)).
Easy arrives late, takes long breaks and ignores the warning. Medium takes shorter breaks. Hard stays and rams harder.

On all difficulties, one bot can back out and drive through a slow group in the ring.
It needs at least two other carts near the center for 0.7 seconds, a clear lane and time before the next move.
It aims to reverse three metres past the rim. The group shares a 12-second cooldown.
The bot abandons the run if the ring moves or the group breaks up. Scoring stays the same.

Run `node scripts/blue-light-matrix.mjs .diag-captures/blue.jsonl` from the repository
root to test idle Solo and Cup matches 2 and 5 at each difficulty. Use a new path
for each build. An existing file resumes missing scenarios only.

**Friends uses protocol version 3.** The host picks the rule before the countdown. Party accepts only Classic and Blue Light Special in private lobbies. It sends the accepted rule and a round seed with the start, room snapshot and round updates. The seed gives all clients the same target order. The host sends elapsed zone time, occupancy and all four accrual counters in each game snapshot. Guests use accepted snapshots from the current host. The seed excludes stale rounds. A promoted host continues from its last sample. The host sends scores separately through the existing round update. A sudden-death win sends the podium instead.

## Keep three choices separate

| Choice | Example | Owner |
|---|---|---|
| Session | Solo, Friends, Quickplay or Test Drive | [detectGameMode](../netcode.js) selects room behavior. Keep its return values and the existing history field `mode`. |
| Match rules | Classic, Blue Light Special or Checkout Rush | The host decides how players earn points in this round. Use a separate identifier such as `rulesetId`. |
| Cup | A sequence of Solo rounds | [Progression](../progression/README.md) chooses the next stage and tracks standings. |

Example: a Solo player and a Friends room can play Blue Light Special on Night Shift. Both
use the same zone rules. Only a Solo player who entered a Cup advances its standings. Keep
Quickplay on its existing rules until Wyatt approves a change.

Night Shift uses the square roof bounds. Its east and west targets follow the banks, and
north and south stay on the flat roof. Scoring uses the horizontal distance even on a slope.
Solo and campaign rounds visit the live center fan midway through the route. The HUD previews
FAN. Lockdown uses it as stop three of five. Other stops and seeded Friends routes stay clear
of suction. The fan cycle and horizontal scoring rule continue during this stop.

## How Blue Light Special runs a round

| Step | Current behavior |
|---|---|
| Select | Solo uses the [local selection](./ruleset.js). In Friends, the host selects the rule. The [room server](../../party/index.ts) locks it when the countdown starts. |
| Start | `startRound` uses arena data from [gameBoot](../orchestration/gameBoot.js). The shared seed gives Friends clients the same zone order. |
| Play | Short visits to the current ring add up. A zone move clears partial progress. Clients use the latest host snapshot for the clock, occupancy and progress. |
| Score | The first point in each zone takes 2.5 seconds plus 0.25 seconds per slot index, starting at slot 0. Each additional point takes 2.5 seconds. The host batches awards through [addScores](../stores/gameStore.js). Zone points add cargo. [Ring-outs](../scoring/koEvent.js) give zero points. |
| Finish | The next zone point wins Sudden Death. Check late joins, score agreement and host changes with the [Friends test plan](../../docs/planning/friends-rules.md). |

### Two invariants worth keeping

- **The schedule runs on its own accumulated RUNNING time, never `roundStartedAtMs`.** Solo
  pause/resume shifts `roundStartedAtMs` by the paused duration
  ([roundLifecycle](../orchestration/roundLifecycle.js) `handleSoloPauseOverlay`), so a round
  latch keyed on it restarts the round on resume, and a schedule keyed on it swallows a zone
  during the pause.
- **One `addScores` commit per tick.** Two `addScore` calls in one tick ran the announcer
  director's leader evaluation twice, and identical `lastScoringHitAt` millisecond stamps made
  the timer tiebreak a slot-order coin flip. The per-slot first-award stagger (`staggerMs`)
  is what keeps that tiebreak honest.

## Checkout Rush · Cart Rave Solo test

Use the Windows playtest or run `npm run dev` on loopback. Select Cart Rave, Checkout Rush and Solo. Friends offers Classic and Blue Light. Quickplay stays Classic.
The direct route is `?room=solo&level=classicRecord&rules=checkoutRush`. The optional Solo menu sets `rushTrial` to `practice`, `pineapple`, `melon`, `eggs`, `mystery` or `clearance`. Standard leaves it unset. See the [trial checks](../../PLAYTEST.md#checkout-rush--mode-02-local-solo). Replay fixtures cover Standard only.
It uses the saved Solo difficulty or Medium on a fresh profile. Append
`&difficulty=hard` to challenge the Hard bots without saving a new preference.
This option requires the exact direct room ID `solo`. A menu start uses its own room ID and saved choice.
Friends, Quickplay and Test Drive cannot select the prototype.

1. Collect up to three bags. Follow the arrow to the moving green checkout. It circles the deck once per minute between the stock lanes and stops during pause. CHECKOUT shows the value of the load. Score when your loaded cart is inside the ring. An ordinary bag pays one point. A stolen bag pays two on Easy (Part-Time) and three on Medium and Hard. A bag stolen from the sole leader pays four on every difficulty. A full cart adds one point to the total.
2. A host-credited ram spills half the victim's load, rounded up. The score at impact sets the price. Large cyan rings mark bags from the sole leader. Pink rings mark other spills, including a tie for first. Bags land after 0.18 s. Rivals have 0.85 s to steal them before the victim can take them back. Recovery gives the ordinary price. A second spill replaces the old price and removes the full cart bonus.
3. A fall costs the remaining load. A banked or lost bag returns after four seconds. Each delivery of one of the four bags nearest checkout moves its next pickup between the short route and a wider route. A fall or an abandoned spill keeps the current spot. An abandoned spill starts that restock after 12 seconds. The next bank decides Sudden Death.

All carts collect ordinary bags within 2.25 m and loose bags within 2.65 m. Players and bots earn the same points for the same load. A bot with bags can take a short detour on the way to checkout. Scavengers take longer detours. An empty Lurker aims ahead of a carrier on Medium and Hard. All Hard bots can do this.

| Difficulty | Delay before targeting new stock or a spill | Minimum rival load for an empty bot to attack with boost | Loaded bot releases throttle above |
|---|---|---|---|
| Easy | 1.2 s | 3 bags | 13 m/s |
| Medium | 0.35 s | 1 bag | 19 m/s outside pursuit |
| Hard | None | 1 bag | No limit |

On Easy (Part-Time), only one bot can target each carrier within five metres of the checkout boundary.
This covers chases, new boosts and charges still in progress. After a spill the bots wait 1.2 seconds
before attacking that carrier on the approach. These rules also protect bot carriers. Carts can still
collide, finish a boost already in motion, pick up a spill or steal from a rival.

The delay affects the next choice of target. A bot that drives over an available bag still picks it up. Hard bots include the return trip when choosing a bag. A loaded Hard bot accepts an interception only within a three-metre detour. The [bot driver](../bots/driver.js) slows down for corners on every difficulty. [brain.js](../bots/brain.js) `LOADED_SPEED` adds the limit for loaded bots. [cartOrchestration.js](../orchestration/cartOrchestration.js) filters attack targets only during a live Checkout Rush round.

On Medium and Hard, empty bots race rivals to bags within reach. One nearby bot can cut across an incoming delivery. It uses observed motion, range and load. It favors the leader, including a bot in the lead. On Hard it takes the inside line when the carrier turns away. It can carry one bag and still boost into its target. Other Hard bots with one bag can attack a cart holding two or more. A bot with two or three bags concentrates on delivery. Other bots can still ram during normal play. The display shows BOT IN PURSUIT after 0.12 s of continuous pursuit. The diagnostic fields `chaser` and `pursued` are slot indices. Both are -1 when there is no assignment.

[checkoutRush.js](./checkoutRush.js) owns the bags and bot goals. [checkoutLayout.js](../levels/checkoutLayout.js) places the bags and checkout. [checkoutRound.js](./checkoutRound.js) starts on the host's transition to RUNNING. After each fixed physics step it applies pickups and banks, maps load to the existing basket and handling tiers, and sends one score batch to the store. A pause freezes this clock. [checkoutVisuals.js](./checkoutVisuals.js) draws the markers and plays local sounds.

Run `npm exec -- vitest run tests/modes/checkoutRush.test.js`. With `?diag=1`, read `window.__ccDiag.snapshot("checkoutRush")` to compare slot loads with bag owners. Each bag has a stable array index. An owner of -1 means the bag is on the floor or waiting for restock. Compare its ready time to the round's simulation time in seconds. Check scores separately with the score probe.

#### Shared effects

[checkoutArt.js](./checkoutArt.js) draws the scanner at the four-metre boundary, the paper bags and their floor marks. Pickup contents and loose groceries use the existing cart grocery models. Classic supplies the cart hit, sparks, sound and camera response. A ram that drops a bag also uses the same [grocery burst and clatter](../effects/spillFeedback.js) as a Classic spill. An empty cart plays only the cart hit.

Checkout Rush keeps the short grocery toss. It uses three cosmetic items per lost bag. They fade near the camera and disappear within 0.76 s. Only the marked bag can be collected. This leaves the remaining cargo intact and adds no physics bodies. Reduced motion stops the sweep, burst and toss. Disabling impact flashes stops the burst and bank pulse. The clatter still plays once per spill.

### Solo balance playtest

#### Three-point steals on Hard

Codex self-review used Cart Rave Solo in Chrome on High. Build `index-DJa67M2W.js` changed the price and player text before the effects pass. The driver read cart and bag positions, including objects behind the camera. It used keyboard steering, throttle, braking and boost. Each round ran for 150 seconds to the podium. No score, time or position overrides. Each row totals three rounds. Bot names varied. Each round had one Lurker, one Scavenger and one Chaotic bot. Any cart can collect a loose bag by contact.

| Strategy | Scores | Mean | Wins | Trips | Bags delivered | Steals delivered | Extra points from steals |
|---|---|---:|---:|---:|---:|---:|---:|
| Target ordinary bags | 56, 51, 50 | 52.3 | 0 | 101 | 126 | 13 | 29 |
| Favor loose bags without chasing | 54, 47, 62 | 54.3 | 1 | 86 | 105 | 25 | 54 |
| Also chase a close rival ahead | 53, 53, 46 | 50.7 | 1 | 80 | 97 | 23 | 53 |
| Also chase carriers within 18 m | 54, 59, 68 | 60.3 | 2 | 82 | 103 | 35 | 73 |

The frequent chaser targeted carriers for 130 seconds across three rounds. It also took loose bags and boosted on aligned attacks. It made 19 fewer trips than the collection driver. It banked 32 ordinary steals and three leader steals. Collection banked ten ordinary steals and three leader steals. At fixed deliveries and leader labels the extra point accounts for 22 of the 24 points between them. Of the 35 steals, 28 came from a cart the driver targeted in the second before the drop. This cannot identify who caused the hit. The selective chaser banked only 23 of 37 stolen bags. Three rounds per strategy give an early signal. Keep the price at three for controller review.

All 20,751 samples matched load with bag ownership. All 1,110 checkouts matched the payout and final scores. Two hits at the checkout line dropped bags on the same frame as delivery. Only the bags that returned to stock scored. See `.diag-captures/three-{stock,loose,select,chase}-{1,2,3}/report.json` and `.diag-captures/rush-proof.mjs`.

Build `index-BHBimJyt.js` added shared feedback. A separate High chase finished 61–60. The Low and reduced motion drives lasted 50 and 39 seconds. See `.diag-captures/reuse-{high,low,reduced}`. The cyan bag stayed visible in `clash8.jpg` and `after8.jpg` on High. A rival cart blocked the camera at 1:28 in `cam16.jpg`. Keep that frame for camera review. Check sound and controller feel with Wyatt.

The Cart Rave Checkout Rush input replay from a4324f84 matched all 600 steps before and after the change. Both bot checks failed at step 40 with `Unexpected NPC read elapsed`. That recording predates delivery target tracking. See `.diag-captures/price-three.ccr`. The build, 452 focused tests and shared replay regression passed. The full test run passed 3,279 tests. The existing duplicate GFX-ROOM branch ID failed the dashboard test.

#### Hard strategy comparison and driving views

**Earlier two-point test**

Codex self-review at 4c1d6505 used three groups of three full Cart Rave rounds. All nine ran to the podium in Chrome with Hard bots, High graphics and a 150 s timer. The driver used the same steering, speed limit and checkout route in each group. It read the playfield and pressed the movement and boost keys. No cart, clock or score overrides. Bot lineups varied. Each row combines three rounds.

| Empty cart strategy | Scores | Average | Trips | Bags delivered | Stolen bags delivered | Extra points for theft | Wins |
|---|---|---:|---:|---:|---:|---:|---:|
| Aim only for ordinary bags | 49, 45, 46 | 46.7 | 97 | 119 | 13 | 21 | 0 |
| Attack a close target ahead, favor the leader and full carts | 44, 46, 44 | 44.7 | 89 | 102 | 26 | 32 | 0 |
| Chase a loaded rival within 18 m | 50, 42, 39 | 43.7 | 74 | 91 | 28 | 38 | 1 |

All drivers collected any bag they touched. Both chase strategies also targeted loose bags and used boost for aligned attacks. Frequent chasing took about 125 s across three rounds. It produced the only win, but delivered 28 fewer bags than collection. It gained 17 more points from theft and two more full-cart bonuses. Collection can still pick up valuable loose bags without making a ram. The sample favors collection for steady scoring. It cannot establish human balance.

Repricing all 832 deliveries with ordinary steals at three and leader steals at four would give averages of 49.7 for collection, 52.3 for selective chasing and 51.3 for frequent chasing. Eight winners stay the same. One selective run ties. This estimate holds routes and leader labels fixed. Those rounds used two and four. All 15,925 samples matched bag counts and all recorded payouts reconciled to the podium. Local evidence is in `.diag-captures/value-{stock,select,chase}-{1,2,3}`.

The first presentation pass kept the bank line at four metres. It added a second set of sparks that lasted 0.23 s. The three-point build removes those sparks.

Local comparison images are in `.diag-captures/rush-review.html`. High ran through a full round. Low and reduced motion had shorter driving checks. One High frame in `rush-new-high/cam16.jpg` was blocked by a green object. The source remains unknown. A subsequent change shrinks flying groceries within two metres of the camera and hides them inside one metre. Check this again in a pileup. Review on a controller and independent review remain open.

#### Pursuit playtest

Wyatt found the direct link too easy. Bots let him collect and score. Rams rarely affected first place. Codex self-review used the same keyboard driver described below. It read the playfield and pressed movement and boost keys in local Chrome. Every round ran on Cart Rave through the 150-second timer and podium. No controller or independent review yet.

The fast route favors bags close to checkout. The direct route favors the nearest bag. The boost route also attacks nearby carriers. These are individual runs with different bot lineups. Results vary.

| Build and route | Player | Bots in slot order | Player deliveries | Player spills |
|---|---:|---|---:|---:|
| b7095f67 Medium fast | 50 | 40 / 55 / 57 | 40 | 10 |
| b7095f67 Hard fast | 53 | 55 / 50 / 44 | 35 | 9 |
| First pursuit and leader bonus, Medium fast | 50 | 50 / 63 / 42 | 32 | 14 |
| First pursuit and leader bonus, Hard fast | 55 | 49 / 37 / 46 | 35 | 5 |
| First pursuit and leader bonus, Hard boost | 60 | 51 / 33 / 47 | 33 | 7 |
| Revised turn and route test, Medium fast | 47 | 62 / 50 / 48 | 22 | 13 |
| Revised turn and route test, Hard fast | 45 | 50 / 38 / 34 | 28 | 6 |
| Revised turn and route test, Hard boost | 36 | 57 / 28 / 54 | 24 | 9 |

On `index-Bi5WMkHM` the driver won both Hard rounds. In four rounds, including Medium direct, 11 deliveries with stolen bags moved a cart from behind to sole first. Three needed the extra two points for a leader steal to take sole first. One turned 8–10 into 12–10. These counts compare scores immediately before and after each delivery. They do not predict the result of replaying the match under different rules.

The next build, `index-BXISvHt0`, added Hard braking, shorter return trips and a limit on detours during pursuit. All four initial Hard runs ended in bot wins. The driver missed up to 2.48 s between inputs while tests ran on the same machine. Treat those margins as unreliable. All 3,800 sampled frames matched the bag counts and delivery display.

The last three rows used Low graphics and a saved Easy setting. The direct links selected the requested difficulty. On Hard the fast driver lost 10 of 44 observed nearby pickups, compared with 9 of 46 at b7095f67. Count a race when the empty driver targets an available bag within 12 m and a cart owns it in the next sample. The difference is small. The driver made seven fewer deliveries. Across these three runs, 13 deliveries with stolen bags took sole first from behind. Four included a leader bag. The extra points decided two of those passes, including a bot going from 48–51 to 52–51 on Hard. On Medium the driver delivered three leader bags at once for 13 points. Check that rare payout with Wyatt.

All 4,211 samples in those three runs matched ownership and load. No browser errors or invalid assignments occurred. The driver had occasional gaps of up to 3.55 s between samples. Treat the scores as examples. Local reports and driving views are under `.diag-captures/` in `pre-{lane,hard}`, `leader-{lane,direct,hard,dash}`, `race-{hard,again,dash,hunt}` and `final-{medium,hard,boost}`. See `leader-dash/cam11.jpg` for a cyan spill and the four-point message and `leader-hard/targeted.jpg` for the pursuit warning.

The build, type check, 791 focused tests and Classic (200 steps), host (600) and Blue Light (9,000) replay checks passed. The Cart Rave Checkout Rush input recording `chase-before.ccr` at b7095f67 matched all 600 steps before and after. Recomputing bot decisions with `--ai` failed with `Unexpected NPC read elapsed` at step 47 before and 31 after. The replay runner lacks the delivery target, so an earlier decision now reaches the wrong branch sooner. Keep the recording. Full QA passed 3,273 of 3,274 tests. The dashboard test reported the existing duplicate GFX-ROOM branch ID.

#### First tuning pass at b7095f67

Codex self-review covered 22 full Cart Rave rounds. A local Chrome script read the camera and bag positions, then pressed the normal movement and boost keys. It did not move carts directly or change points or time. The script can see bags behind the camera. These runs test the rules and pace. They cannot establish how a controller feels.

| Build and route | Player | Bots in slot order | Player steals | Deliveries |
|---|---:|---|---:|---:|
| d9e9ef6b Medium direct | 29 | 39 / 38 / 30 | 8 | 19 |
| d9e9ef6b Medium chase | 35 | 34 / 28 / 31 | 4 | 27 |
| Tuned Easy chase | 46 | 41 / 51 / 41 | 4 | 33 |
| Tuned Medium direct | 55 | 42 / 33 / 50 | 14 | 25 |
| Tuned Medium chase | 39 | 49 / 42 / 47 | 9 | 28 |
| Tuned Medium with boost | 42 | 49 / 43 / 60 | 3 | 34 |
| Tuned Hard chase | 29 | 45 / 55 / 41 | 9 | 20 |

The direct route took nearby bags. The chase route also went after nearby carriers. On the winning run, a steal with eight seconds left turned a two-bag load into five points. The player went from 47–48 to 52–48. On Hard the longest gap between deliveries was 42 seconds. Each row shows one run. Check that gap and the Easy difficulty with a controller.

The five tuned runs used `index-aLCWUI8b`. All 6,132 samples matched bag owners to slot counts. Local reports and driving views are in `.diag-captures/score-{easy,direct,hunt,dash,hard}`. The original runs are in `.diag-captures/{before,hunt-base}`. Input playback of `.diag-captures/rush-base.ccr` matched all 600 steps before and after tuning. Bot recomputation with `--ai` failed both times at step 45 with `Unexpected NPC read elapsed`. The original recording lacks Checkout Rush delivery targets.

**Merged replay check.** The [replay tool](../../docs/guides/replays.md#d-check-npc-decisions) now stores delivery targets and cart changes. A new Cart Rave recording on `026605c3` with the change from `f87d2183` matched all 780 steps with both recorded controls and recomputed bot decisions. The same file passed again after the belt update. The earlier step 40 and 45 failures remain part of the record.

## Where new code belongs

- **Keep Classic in place.** Share only behavior demonstrated by both new rules. Keep arena
  coordinates, presentation and network transport outside rule calculations. [Bot targeting](../bots/goals.js)
  consumes an objective; [HUD](../hud.js) displays the same state without awarding points.
- **Multiplayer.** The room server coordinates selection and lifecycle only. Review
  [protocol](../../shared/protocol.js) compatibility before changing messages. Send live
  objective state through [peer connections](../netcode/p2p.js). On host change, restore the
  latest confirmed state before awarding points. Discard stale events from earlier rounds.

## Checks before enabling a new ruleset

1. Test the rules in isolation under `tests/modes/`. Run the same inputs with different frame intervals.
2. Protect [Classic timer expiry](../../tests/orchestration/gameFlowTimerExpiry.test.js), [sudden death](../../tests/orchestration/gameFlowSuddenDeath.test.js) and [score handling](../../tests/scoring/scoringEvent.test.js).
3. Exercise Solo and Friends on each active arena. Compare host and guest scores after a late join, [host change](../../tests/netcode/hostMigration.test.js) and [rematch](../../tests/netcode/rematchSpawnReapply.test.js). Confirm the controller can select and replay the round.
