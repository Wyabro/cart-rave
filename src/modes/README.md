# Match rules | MODE-01 and MODE-02

[Developer guide](../../docs/README.md) · [Approved scope](../../ROADMAP.md#three-modes-and-shift-cups) · [Shift Cups](../progression/README.md)

Classic is the existing game. This directory reserves a place for future objective rules. Nothing imports it. The file names below are proposals for implementation.

## Keep three choices separate

| Choice | Example | Owner |
|---|---|---|
| Session | Solo, Friends, Quickplay or Test Drive | [detectGameMode](../netcode.js) selects room behavior. Keep its return values and the existing history field `mode`. |
| Match rules | Classic, Blue Light Special or Checkout Rush | The host decides how players earn points in this round. Use a separate identifier such as `rulesetId`. |
| Cup | A sequence of Solo rounds | [Progression](../progression/README.md) chooses the next stage and tracks standings. |

Example: a Solo player and a Friends room can play Blue Light Special on Night Shift. Both use the same zone rules. Only a Solo player who entered a Cup advances its standings. Keep Quickplay on its existing rules until Wyatt approves a change.

## Follow one round

| Step | Current code | Future change |
|---|---|---|
| Select | [Menu entry](../orchestration/menuPlayEntry.js) starts play. [Arena catalog](../levels/arenaCatalog.js) defines levels. | Select rules separately from the arena. Default existing rooms to Classic. Reject unsupported rules before play so clients cannot disagree. |
| Start | [Solo and network dispatch](../netcode.js) reach `onGameStartHandler` in [gameBoot](../orchestration/gameBoot.js). Solo creates `MSG.gameStart` locally. [Room server](../../party/index.ts) sends it for multiplayer. | Confirm the selection by the existing start signal. Initialize the objective once per round. Keep the countdown and [round duration](../../shared/roundConstants.js) unchanged. |
| Play | [updateGameFlow](../gameFlow.js) handles host scoring, falls and timeouts. [Round clock](../roundClock.js) measures elapsed time. | Advance objectives only during active play. Use elapsed round time so pausing Solo also pauses the objective. Keep steering, impacts and respawns in the existing simulation. |
| Score | [KO events](../scoring/koEvent.js), [directives](../directives/directiveEngine.js) and [game state](../stores/gameStore.js) affect points. | Check every score source. In objective rounds a knockout may cause a spill or clear a zone without also awarding Classic points. Preserve feedback and match statistics. |
| Finish | [Round lifecycle](../orchestration/roundLifecycle.js) owns `endRound`, `recordPodiumStats` and `onHostPlayAgainClick`. | Resolve the winning score once. Clear the previous objective on restart, exit or arena change. Keep existing Classic ties and rematches intact. |

## Where new code belongs

- **Blue Light Special first.** Put zone selection, warnings, occupancy and score timing in `src/modes/blueLightSpecial.js`. The arena supplies safe, reachable locations. Test boundary crossings and simultaneous occupants. Wyatt decides contested scoring and ties before implementation.
- **Checkout Rush second.** Put item ownership, carrying, spills and banking in `src/modes/checkoutRush.js`. An item can be on the floor, carried or banked. A single item cannot count twice. The [basket visuals](../effects/basketVisuals.js) display the load. Wyatt decides spill thresholds and checkout timing.
- **Shared code.** Keep Classic in place. Share only behavior demonstrated by both new rules. Keep arena coordinates, presentation and network transport outside rule calculations. [Bot targeting](../simulation.js) can consume a target from the objective. [HUD](../hud.js) can display the same state without awarding points.
- **Multiplayer.** The room server coordinates selection and lifecycle only. Review [protocol](../../shared/protocol.js) compatibility before changing messages. Send live objective state through [peer connections](../netcode/p2p.js). On host change, restore the latest confirmed state before awarding points. Discard stale events from earlier rounds.

## Checks before enabling a new ruleset

1. Test the rules in isolation under `tests/modes/` when the first module exists. Run the same inputs with different frame intervals.
2. Protect [Classic timer expiry](../../tests/orchestration/gameFlowTimerExpiry.test.js), [sudden death](../../tests/orchestration/gameFlowSuddenDeath.test.js) and [score handling](../../tests/scoring/scoringEvent.test.js).
3. Exercise Solo and Friends on each active arena. Compare host and guest scores after a late join, [host change](../../tests/netcode/hostMigration.test.js) and [rematch](../../tests/netcode/rematchSpawnReapply.test.js). Confirm the controller can select and replay the round.
