# Solo Shift Cups | CAMP-01

[Developer guide](../../docs/README.md) · [Match rules](../modes/README.md) · [Approved scope](../../ROADMAP.md#three-modes-and-shift-cups)

## What exists today

[roundEvents.js](roundEvents.js) derives participation, win and scoring events for the local player. [eventIds.js](eventIds.js) names the events. [Round lifecycle](../orchestration/roundLifecycle.js) records podium results and keeps a short match history. [Unlock rules](../unlockConfig.js) and the [unlock store](../stores/unlockStore.js) handle existing rewards.

A normal Solo match does not start a Cup. The proposed files and save data below do not exist yet.

## What to add during CAMP-01

| Lifetime | Proposed home | Responsibility |
|---|---|---|
| Cup definition | `src/progression/shiftCups.js` | Ordered stages, arena IDs, match rules, rival identities, boss stage and reward goals. Use stable IDs from the [arena catalog](../levels/arenaCatalog.js). |
| One round | [Match rules](../modes/README.md) | Raw score, objective state and winner. Clear these between stages. |
| One Cup attempt | `src/progression/cupRun.js` | Current stage, rival standings and accepted stage results. Keep the calculation independent of the menu, renderer and storage. |
| Across restarts | A dedicated Cup save through [storage helpers](../utils/storage.js) | Restore the attempt after a restart. Keep lifetime grants with the existing unlock store. Preserve current saves and access to the starter basket. |

## Follow a result

1. When a player enters a Cup, select the stage arena and rules through the existing Solo entry path. Keep the normal start signal. Use stable rival IDs for standings because cart slots can change.
2. At `recordPodiumStats`, accept only a completed Solo stage for the active attempt. Key it by attempt and stage. Replaying a result must return the same standings without issuing another reward. Exclude ordinary Solo, Test Drive, spectators and multiplayer.
3. Record placement and the raw result separately. A zone score, a grocery total and a knockout score have different units. Decide how to award Cup points before adding totals. Keep the match history separate because it only retains ten entries.
4. Save the accepted result and standings together. Make pending rewards safe to process again after an interrupted save. Show the standings before starting the next stage. Keep the existing Friends and Quickplay arena rotation independent.
5. At the final stage, evaluate Cup wins and mastery goals against the saved results. Keep at least one starter basket available. Leave existing unlocks intact.

## Decisions and checks

Wyatt decides the Cup length, points table, tie rules, retry policy and reward requirements before implementation. Codex owns the standings and reward screens. Gemini Neon owns runtime and saves. Kimi checks completion and recovery independently.

Extend the [round progression tests](../../tests/orchestration/roundProgressionEvents.test.js), [duplicate credit checks](../../tests/orchestration/podiumDoubleCredit.test.js) and [round lifecycle tests](../../tests/orchestration/roundLifecycle.runtime.test.js). Cover a draw, duplicate podium, changed rival slots, interrupted save, restart, final reward and return to ordinary Solo.
