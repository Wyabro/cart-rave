# Solo Campaign | CAMP-01–05

[Developer guide](../../docs/README.md) · [Match rules](../modes/README.md) · [Design](../../docs/planning/shift-cups.md) · [Work order](../../docs/planning/shift-cups-work.md#camp-01)

## Play the local prototype

1. Open CartClash.exe or run `npm run dev -- --host 127.0.0.1`. Use `?devUnlocks=off` to test real progression on the development server. Browser saves depend on the address and port. The desktop app uses a separate profile.
2. Highlight **Solo** on the main menu. Select **Campaign** in the mode panel. Selecting Solo directly starts a normal match.
3. In the employee break room, select **Punch clock** to continue. **Shift schedule** opens difficulty, results and retries. **Locker** opens Customize. The arcade stays locked until the championship win. Selecting a station skips its camera move.
4. Choose **Free Drive** or press F. Drive with WASD, arrows, stick or triggers. Hop with Space or A. Hold Shift to boost. Use Enter or X near a station. Park with Escape or B. Hit the vending machine, the coffee counter or the shelf. Parking restores loose items.
5. Select the difficulty at the top of the shift board to choose Part-Time, Full-Time or Overtime. The Cup starts on Full-Time. Use the chapter control to switch between unlocked chapters. Select a match to play or retry it. **Standings** and **Stamps** open separate sheets. Back closes the sheet first and returns to the Break Room from the board.

Winning Gary’s fight in **Produce Problems** unlocks **Unauthorized Break**. See the [chapter schedules](cupChapters.js) for both chapters. The local schedule uses Classic and Blue Light Special in The Storerooms, Checkout Rush on Cart Rave, Classic on Night Shift, then Staff Refreshments, a Blue Light Special match in The Storerooms. This keeps Checkout Rush on its supported arena. No public room or arena rotation changes.

## Challenge Gary

1. Finish in the top two. Use **Punch clock** or **Challenge Gary** on the schedule. The duel takes place in the east aisle of The Storerooms. The clock allows 150 seconds.
2. Wait for the throw. Drive into the flying banana to send it back. Ram Gary or return two more bananas to break his crates.
3. Clear the blue ring before it erupts. After the first burst, hit Gary off the floor. The player must cause his fall. A returned banana can earn a second stamp.
4. After a loss or quit, continue at the saved phase. Use **Restart fight** for a fresh attempt from phase 1. Win all three phases without a quit or phase retry to earn the no-retry stamp. Both stamps can be earned at any difficulty. Losses and wins stay separate from the four-driver table.

The [host fight](../modes/garyRound.js) reads the [fixed-step decisions](../modes/garyFight.js). The [scene controller](../orchestration/cupDirection.js) keeps travel and arena loading separate from the round start. Select **Skip**, press Escape or use A on a controller. Watching and skipping use the same result. The transformation pauses physics and the round clock. The [recording sheet](../../docs/planning/produce-problems-audio.md) lists the temporary files and their replacements.

## Follow a result

1. [Menu entry](../orchestration/menuPlayEntry.js) connects the [room](../ui/breakRoomScreen.js) and [schedule](../ui/cupScreen.js). [Campaign progress](shiftCups.js) records a new attempt before starting Solo. Only that live attempt selects the rules, arena, difficulty and three rivals. A save or URL cannot start a Cup match by itself.
2. [Netcode](../netcode.js) uses the selected difficulty when it starts a local room. Rounds start through `MSG.gameStart`. [Round lifecycle](../orchestration/roundLifecycle.js) captures the attempt at the start of play and sends the accepted Solo podium once. Match the player by slot and the rivals by identity.
3. Use the receipt order. Sudden Death can put a lower score first. Other score ties keep the receipt’s slot order. A draw leaves the match available to replay. Ignore unrelated or repeated results.
4. [Cup rules](cupRun.js) award 10/7/4/1 points. A better player place replaces all four places. An equal or lower place keeps the previous result, even with a higher raw score. Sort by points, wins, then place in the last completed match in schedule order. The top two qualify after match five. Recalculate qualification after a better result, since rivals can move up too.
5. [Rival memories](cupMemories.js) count each completed attempt once, including retries that do not improve the standings. [Host events](../gameFlow.js) identify actual knockouts of Karen, including zero-point Blue Light knockouts. Count one complaint per credited incident. Commit it at the accepted podium. A restart clears pending incidents.

## Characters and room

- [Accessories](../carts/cupCast.js) sit on the existing cart. [Actor updates](../carts/cupActors.js) handle hits, falls, knockouts, rematches and podium poses. [Shatter](../cartShatter.js) preserves the rig. The mouth follows the rebuilt cart on respawn. No special handling or powers apply.
- Kevin copies paint from Match 1. Each loss to the player adds one feature in order. He copies the pattern, glasses, basket and expressions. Read the current outfit on entry. Keep the score and name labels distinct. Old version 1 saves use the existing loss count and start with zero complaints.
- [Room rendering](../ui/breakRoomView.js) loads only when the player enters. [Scenery](../levels/breakRoom.js) uses progress, the motion preference and the flash setting. Each completed match puts a trophy on the shelf for its best place, including a consolation trophy for fourth. [Driving and loose props](breakRoomDrive.js) use local 120 Hz steps. They cannot grant or remove rewards.

## Employee Locker

Use Customize or the break room locker. Try locked parts on My Cart. Equip owned parts or save a combination on a named hook. Staff Board selects a complete look. Time Card lists five stamps per chapter. See the [reward table](../../docs/planning/shift-cups.md#chapter-1-time-card).

`cartRaveStaff` stores permanent grants apart from Cup results. The retired `cartRaveOutfits` key is unused. Leave old data intact. `cartRaveCustomization` keeps My Cart when a full employee is equipped. The first validated load restores rewards supported by older results. Old complaint and finish totals alone cannot prove Karen’s same-match goal.

## Saves

Park in the Break Room and open **Save / Load**. **Save game** updates the same campaign as autosave. **Load game** reads the latest valid campaign and returns to the Break Room. Use the punch clock to play. A boss phase is a checkpoint. A regular match starts from the beginning. Load keeps purchased items, stamps and Store Credit.

The [save ticket](../ui/campaignSave.js) reads the optional `savedAt` time in milliseconds. Older records show a dash. Revision order takes priority over the clock. If both records are damaged or either needs a newer version, the game blocks campaign writes. A pending result blocks Load. If another window wrote a different revision, the player must confirm **Discard & load** for that specific revision.

[Save notices](progressSave.js) cover campaign writes, including difficulty, attempts, results and boss checkpoints. The game checks the local write immediately. On desktop, [preload](../../electron/preload.cjs) also checks the profile file before confirming success. Automatic writes include rewards from the same turn. A file error leaves a local copy. Keep the app open and retry **Save game**. The normal periodic and exit writes remain active.

[Cup saves](cupSave.js) alternate between `cartRaveCupSaveA` and `cartRaveCupSaveB`. Version 2 reads version 1 saves and adds the opening flag, Gary’s record, checkpoint and two stamp flags. A version 1 client stops when it finds a version 2 record. Read both copies and use the highest valid revision. Do not write over a future version. Retry a failed result save on return to the menu or when the player reopens the schedule. Keep the tab open until the warning clears.

A new launch replaces an unfinished attempt. A stale window cannot replace an already saved newer result. A difficulty change in another window can apply to the next match without discarding the current finish. This is a local save. Simultaneous writes are not a network synchronization mechanism.

[Round events](roundEvents.js), the ten-match history, [unlock conditions](../unlockConfig.js) and [permanent unlocks](../stores/unlockStore.js) keep their normal roles for regular matches. The full stamp card, campaign cosmetics and Directory belong to later [campaign tasks](../../docs/planning/shift-cups-work.md).

## Verify

Run `npm exec -- vitest run tests/progression tests/ui/cupScreen.test.js tests/ui/breakRoomScreen.test.js tests/ui/gamepadNav.test.js tests/levels/breakRoom.test.js tests/carts/cupActors.test.js tests/carts/cupCast.test.js`. See [playtest H](../../PLAYTEST.md#h--shift-cups) for the local route and the remaining checks.
