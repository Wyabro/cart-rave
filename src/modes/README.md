# Match rules | MODE-01 and MODE-02

[Developer guide](../../docs/README.md) · [Approved scope](../../ROADMAP.md#three-modes-and-shift-cups) · [Shift Cups](../progression/README.md) · [MODE-01 plan](../../docs/planning/mode-01-blue-light-special.md)

Classic is the ring-out game. This directory holds the other match rules. **Blue Light Special runs locally in Solo and Friends.** Quickplay and Test Drive use Classic. Checkout Rush is planned. The [original audit](../../docs/planning/mode-01-audit.md) predates the Friends implementation.

## What exists today

| File | Role |
|---|---|
| [blueLightSpecial.js](./blueLightSpecial.js) | Host-authoritative zone rules: 3 zones × `roundDurationMs / 3`, 1 pt / 2.5 s of **cumulative** presence inside an 8 m ring, 5 s warned move, HUD view. Ticked from [frameVisuals](../frameVisuals.js) beside `updateDirectiveEngine`. Also exports `getRulesetKoRewardMultiplier()` — **0** for the round, because the zone is the only score. |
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

| Step | Current code | Still to do |
|---|---|---|
| Select | Choose Classic or Blue Light Special (King of the Hill) in the Solo panel ([ruleset.js](./ruleset.js)) | Select rules separately from the arena in Solo and friends rooms. Default existing rooms to Classic. Reject unsupported rules before play so clients cannot disagree. |
| Start | [blueLightSpecial.js](./blueLightSpecial.js) `startRound` on the first RUNNING frame; the candidate list comes from `getArenaZoneParams` in [gameBoot](../orchestration/gameBoot.js) | Carry `rulesetId` on `host_round` → Party allowlist → `hello` / `MSG.round` (the `aiDifficulty` path in [party/index.ts](../../party/index.ts)). |
| Play | `updateBlueLight` accumulates RUNNING time, moves the zone on the dwell boundary, credits occupancy through the batched host [addScores](../stores/gameStore.js) | The host snapshot supplies the current clock, warning and progress for late join and migration. |
| Score | `getRulesetKoRewardMultiplier()` returns 0 so ring-outs pay nothing ([koEvent.js](../scoring/koEvent.js)); zone points also grant life cargo | Check every score source again when Checkout Rush lands. In objective rounds a knockout may cause a spill or clear a zone without also awarding Classic points. |
| Finish | Leaving RUNNING resets the round latch; Sudden Death stays live so the next zone point ends the round | Restore the latest confirmed zone on host change and discard stale awards from an earlier round. |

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

## Checkout Rush (not started)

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
