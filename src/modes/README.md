# Match rules | MODE-01 and MODE-02

[Developer guide](../../docs/README.md) · [Approved scope](../../ROADMAP.md#three-modes-and-shift-cups) · [Shift Cups](../progression/README.md) · [MODE-01 plan](../../docs/planning/mode-01-blue-light-special.md)

Classic is the ring-out game. This directory holds the other match rules. **Blue Light Special runs locally in Solo and Friends.** Quickplay and Test Drive use Classic. Checkout Rush is planned. The [original audit](../../docs/planning/mode-01-audit.md) predates the Friends implementation.

## What exists today

| File | Role |
|---|---|
| [blueLightSpecial.js](./blueLightSpecial.js) | The host scores time inside a ring with an 8 m radius. Three zones last 50 seconds each. The next target appears five seconds before each move. See [timing settings](../config.js) and [frame updates](../frameVisuals.js). |
| [blueLightVisuals.js](./blueLightVisuals.js) | A glowing cyan rim and chevrons mark the active zone. The floor reflection follows the camera. A dashed amber ring and NEXT marker show the next target. |
| [ruleset.js](./ruleset.js) | The Solo selector sets or clears `?rules=blueLight`. Solo reads it when a round opens. Friends uses the private host selection from Party. A URL cannot change shared rules. |
| [../levels/zoneCandidates.js](../levels/zoneCandidates.js) | Pure placement geometry — four candidates on the diagonals between spawn angles, clamped into the legal band and checked against spawns, holes, edges and hazards. Sundial Station uses its drivable podium for the middle rotation. |
| [../../shared/rulesets.js](../../shared/rulesets.js) | Ruleset ids + `normalizeRulesetId` (unknown ⇒ classic). Friends changes use `host_round`. |

Bots contest the zone from [simulation.js](../simulation.js) `pickAiZoneTarget`; the engine
hands them the same scratch view the ring and HUD read, via `Simulation.setAiZoneObjective`.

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

## Checkout Rush

The Cart Rave Solo prototype lives on a separate development branch. The `cart-clash` branch offers Classic and Blue Light Special. See [the planned Cup schedule](../../docs/planning/shift-cups.md) for dependencies.

- **Checkout Rush.** Put item ownership, carrying, spills and banking in
  `src/modes/checkoutRush.js`. An item can be on the floor, carried or banked. A single item
  cannot count twice. The [basket visuals](../effects/basketVisuals.js) display the load.
  Wyatt decides spill thresholds and checkout timing.

## Where new code belongs

- **Keep Classic in place.** Share only behavior demonstrated by both new rules. Keep arena
  coordinates, presentation and network transport outside rule calculations. [Bot targeting](../simulation.js)
  consumes an objective; [HUD](../hud.js) displays the same state without awarding points.
- **Multiplayer.** The room server coordinates selection and lifecycle only. Review
  [protocol](../../shared/protocol.js) compatibility before changing messages. Send live
  objective state through [peer connections](../netcode/p2p.js). On host change, restore the
  latest confirmed state before awarding points. Discard stale events from earlier rounds.

## Checks before enabling a new ruleset

1. Test the rules in isolation under `tests/modes/`. Run the same inputs with different frame intervals.
2. Protect [Classic timer expiry](../../tests/orchestration/gameFlowTimerExpiry.test.js), [sudden death](../../tests/orchestration/gameFlowSuddenDeath.test.js) and [score handling](../../tests/scoring/scoringEvent.test.js).
3. Exercise Solo and Friends on each active arena. Compare host and guest scores after a late join, [host change](../../tests/netcode/hostMigration.test.js) and [rematch](../../tests/netcode/rematchSpawnReapply.test.js). Confirm the controller can select and replay the round.
