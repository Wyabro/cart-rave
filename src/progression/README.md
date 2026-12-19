# Solo Shift Cups | CAMP-01

[Developer guide](../../docs/README.md) · [Match rules](../modes/README.md) · [Approved scope](../../ROADMAP.md#three-modes-and-shift-cups)

Use the [campaign decisions](../../docs/planning/shift-cups.md) for player behavior and the [work order](../../docs/planning/shift-cups-work.md) for implementation and proof. CAMP-01 covers standings, difficulty, retries and saves. The other tasks cover encounters, presentation, equipment and postgame.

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

1. Select the chapter, arena and rules through Solo. Start only via `MSG.gameStart`. Use stable identities for Cart #128, Karen, Kevin and the local rival. Cart slots may change.
2. At `recordPodiumStats`, accept only a completed stage for the active Cup. Identify the run, chapter, match and attempt. Ignore repeated delivery of one result. A deliberate retry has a new attempt. Exclude ordinary Solo, Test Drive, spectators and multiplayer.
3. Keep mode scores separate. Convert places to 10/7/4/1 points. Retain one accepted four-cart result per match. Recompute the table together when a retry replaces it. After five matches the top two qualify for the home boss. Keep progress separate from the ten-entry match history.
4. Save results, difficulty, boss checkpoint and rival history. Preserve intentional losses for reactions. Recover an interrupted save without duplicating rewards. Allow difficulty changes between matches. Keep Endless Shift warnings and records separate.
5. Check [reward conditions](../../docs/planning/shift-cups.md#employee-rewards-program) after a victory or stamp. Recheck on resume. Preserve the starter basket and existing unlocks. Keep the championship, secret fight, playable cart and completion title separate.

## Decisions and checks

Wyatt decides [remaining tie, retry and reward details](../../docs/planning/shift-cups-work.md#decisions-still-open). Codex owns implementation, saves, UI and self-review. Track independent review separately.

Extend the [round progression tests](../../tests/orchestration/roundProgressionEvents.test.js), [duplicate credit checks](../../tests/orchestration/podiumDoubleCredit.test.js) and [round lifecycle tests](../../tests/orchestration/roundLifecycle.runtime.test.js). Cover a draw, duplicate podium, changed rival slots, interrupted save, restart, final reward and return to ordinary Solo.
