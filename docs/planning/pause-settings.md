# UI-26 · Pause and Settings

Wyatt reviews this branch before integration. The countdown fix already merged into local `cart-clash` at `b47a01cc`. The two menus remain separate.

## Review the captures

Open `.diag-captures/menus/review.html` in the review worktree. Use Compare for desktop and portrait pairs. Choose a single image to enlarge it. Other UI shows the existing behavior. All captures use temporary profiles. The game renders the screens. The viewer displays the PNGs.

- Pause keeps Resume, round time and the cart visible. Settings opens audio, turn sensitivity, controls and advanced options. Escape and controller B still resume the round. Restart Round stays limited to Solo and Test Drive.
- Main Settings groups audio and graphics on the left. The input chart and vibration controls share the right column. Small screens scroll inside the menu. Support links and the exit actions remain available.
- Ownership includes `src/ui/pauseOverlay.js`, `src/ui/styles/arenaMenus.css`, `scripts/menu-extensions.mjs` and `tests/ui/settingsSheet.test.js`. The existing settings state, cart renderer, input mappings and unlock rules stay in place.

## Remaining UI in priority order

| Priority | Surface | Evidence and proposed next step |
| --- | --- | --- |
| 1 | Earned unlocks | Reproduced one Green Mirror award twice in Solo. The listener in `src/ui/cart-rave-menu.js` always shows the menu notification. The listener in `src/orchestration/gameBoot.js` also calls `showChallengeToast` during a round. Give one surface ownership per game state. Keep the five-second hold and the existing center-stage priority. |
| 1 | Multiple rewards and challenges | A staged KO milestone produced different rewards at the top and bottom together. The menu reuses one element and resets its timeout. Test a queue and a results summary so each grant stays visible. Include the separate challenge receipt in `src/orchestration/roundLifecycle.js`. Preserve progress and deduplication in `src/stores/unlockStore.js`. |
| 2 | Locked items and where to find rewards | The locked Circuit preview in `src/ui/employeeLocker.js` already shows the item and progress. Keep it. The arena requirement and menu basket award are much smaller. Show the next requirement clearly. Consider a route to the Locker after a reward. |
| 2 | Loading and update prompts | Captured quality loading and a simulated update prompt. Both use the previous purple styling. Check boot and arena entry in `src/ui/loadingScreen.js` and `src/ui/loadingScreen.css`, then update and rotate prompts in `src/ui/updatePrompt.js` and `src/ui/rotatePrompt.js`. Preserve the real progress, focus return and reload action. |
| 3 | Friends and interruptions | Code review only. Check stacked join and leave notices, disconnect returns, reconnect and host changes. `showToast` shares the unlock element. Keep connection errors separate from the reward queue. Repeat on two PCs. |
| 3 | Transitions | Code review only. Check replay labels, challenge receipts and campaign rewards while a round ends or the Locker opens. Verify that notifications wait for the victory camera and clear before the next round. |

## Codex self-review

- The merged countdown build and the separate menu build passed. The initial countdown run hit an outdated Cart Rave material check. The repeat with the updated test passed. Both complete runs passed 3,689 tests, health checks and replay regression at 200 Classic and 600 host steps.
- Chrome Solo captures cover 1440 × 900, compact 960 × 540 Settings, and touch emulation at 390 × 844 and 844 × 390 with reduced motion. Tested opening and closing, keyboard volume, mute, turn sensitivity, expansion and resume. The review page passed image loading, zoom, selection and window sizing checks.
- A simulated gamepad opened the pane, moved focus to Music, reduced it from 50 to 45, reached Advanced and resumed with B. A second pause started collapsed. The focus check confirmed one gamepad highlight after opening Settings.
- The unlock test used a local progression event in a temporary profile. The challenge, quality and update states were staged. The screenshot labels do not imply a live update or a real account award. No changes were made to those screens.
- [Physical device checks](../../PLAYTEST.md#ui-26--pause-and-settings), Friends and independent review remain open.
