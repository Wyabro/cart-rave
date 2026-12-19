# Solo Shift Cups | CAMP-01

[Developer guide](../../docs/README.md) · [Match rules](../modes/README.md) · [Design](../../docs/planning/shift-cups.md) · [Work order](../../docs/planning/shift-cups-work.md#camp-01)

## Play the local prototype

1. Use `codex/camp01`. Run `npm run dev -- --host 127.0.0.1`. Use the same address and port each time to keep browser saves.
2. Highlight **Solo** on the main menu. Select **Shift Cups** in the mode panel. Selecting Solo directly starts a normal match.
3. Choose Part-Time, Full-Time or Overtime. The Cup starts on Full-Time. Select a match, then **Standings** on the receipt. Replay any finished match from the schedule.

**Produce Problems** ends at qualification for Gary. The local schedule uses Classic and Blue Light Special in The Storerooms, Checkout Rush on Cart Rave, Classic on Night Shift, then Blue Light Special at home. This keeps Checkout Rush on its supported arena. No public room or arena rotation changes.

## Follow a result

1. [Menu entry](../orchestration/menuPlayEntry.js) loads the [Cup screen](../ui/cupScreen.js). [Shift Cups](shiftCups.js) records a new attempt before starting Solo. Only that live attempt selects the rules, arena, difficulty and three rivals. A save or URL cannot start a Cup match by itself.
2. [Netcode](../netcode.js) uses the selected difficulty when it starts a local room. Rounds start through `MSG.gameStart`. [Round lifecycle](../orchestration/roundLifecycle.js) captures the attempt at the start of play and sends the accepted Solo podium once. Match the player by slot and the rivals by identity.
3. Use the receipt order. Sudden Death can put a lower score first. Other score ties keep the receipt’s slot order. A draw leaves the match available to replay. Ignore unrelated or repeated results.
4. [Cup rules](cupRun.js) award 10/7/4/1 points. A better player place replaces all four places. An equal or lower place keeps the previous result, even with a higher raw score. Sort by points, wins, then place in the last completed match in schedule order. The top two qualify after match five. Recalculate qualification after a better result, since rivals can move up too.
5. [Rival memories](cupMemories.js) count each completed attempt once, including retries that do not improve the standings. Store the dialogue ID, finishes ahead of each rival and retry count. These results do not establish who caused a knockout.

## Saves

[Cup saves](cupSave.js) alternate between `cartRaveCupSaveA` and `cartRaveCupSaveB`. Each version 1 record stores a revision, the run and the memories. Read both copies and use the highest valid revision. Do not write over a future version. Retry a failed result save on return to the menu or when the player reopens the schedule. Keep the tab open until the warning clears.

A new launch replaces an unfinished attempt. A stale window cannot replace an already saved newer result. A difficulty change in another window can apply to the next match without discarding the current finish. This is a local save. Simultaneous writes are not a network synchronization mechanism.

[Round events](roundEvents.js), the ten-match history, [unlock conditions](../unlockConfig.js) and [permanent unlocks](../stores/unlockStore.js) keep their normal roles. Boss checkpoints, stamps, campaign rewards and character models belong to the later [campaign tasks](../../docs/planning/shift-cups-work.md).

## Verify

Run `npm exec -- vitest run tests/progression tests/ui/cupScreen.test.js tests/ui/gamepadNav.test.js`. See [playtest H](../../PLAYTEST.md#h--shift-cups) for the local route and the remaining checks.
