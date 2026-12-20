# UI-27 · Rewards and interruptions

Wyatt approved Pause and Settings. The local merge at `b1bf5203` passed the build, 3,689 tests and replay checks. The [approved UI-28 integration](identity-pass.md#local-integration) includes the five groups below with revised colors and arena images.

## Review

Open `.diag-captures/extras/review.html` in the review worktree. The viewer uses PNG files from the game. The desktop comparison uses earlier captures from `.diag-captures/menus`. The runs have different opponents and camera positions.

1. Unlocks. The menu receives each grant once. The award presenter chooses the menu, running HUD or post-match receipt. A five-second ribbon replaces the two notices for one award. Connection messages use a separate element.
2. Challenges and Results. Group same-event awards into pages with two names. Keep earned pages when the normal queue is full. Use a check for challenges and an open lock for unlocks. Keep the names on the receipt. Clear the list at the next round. The test sets the score and advances the clock. The replay uses recorded contacts.
3. Progress. Keep the live cart, real pattern samples and existing save controls. Show a progress bar for a single goal. Keep alternate routes and Jackpot reels. Use the level requirement from the unlock store.
4. Loading and prompts. Wyatt rejected the illustrations. Use the [UI-28 arena captures](identity-pass.md) for this review. The game reports progress and chooses tips. The capture holds each loading screen open with a test task. The update and quality checks open their real screens without downloading an update or changing quality.
5. Friends and replay. Put initial focus on Ready Up and the Results rematch control. Show START for a controller. Keep room activity separate from awards. The lobby and reconnect captures use a local Worker and two temporary Chrome profiles. The Solo stack stages a host message and two player events to check placement. The replay uses the existing cameras, audio and effects.

## Files and constraints

- `src/ui/rewardNotices.js`, `src/ui/centerStage.js`, `src/ui/cart-rave-menu.js`, `src/hud.js`, `src/orchestration/gameBoot.js` and `src/orchestration/roundLifecycle.js` handle presentation, focus and the receipt.
- `index.html`, `src/main.js`, `src/ui/styles/notices.css`, `src/ui/employeeLocker.js`, `src/ui/loadingScreen.js`, `src/ui/loadingScreen.css`, `src/ui/updatePrompt.js`, `src/ui/rotatePrompt.js` and `src/ui/replayOverlay.js` own the layouts and artwork.
- Keep campaign art, controller mappings, cart palette and materials, unlock rules, saved progress, simulation and network authority unchanged.

## Capture checks

Run `node scripts/review-rewards.mjs 1440 900 all` from the review worktree. Use `390 844 menu`, `390 844 round` and `844 390 menu` for touch emulation with reduced motion. Run the Friends check separately with `1440 900 friends`. This check interrupts one local signaling socket and waits for the reconnect indicator to clear. The replay can differ in each match. Use the captured review for the selected shots.

## Input audit follow-up

I checked Gemini's notes against this checkout. These items are separate from the five preview groups.

- The virtual keyboard says C for Delete. The handler reads X. Opening focuses the text field and the last row combines letters and digits. Check the first direction, repeat entry and Escape in the inline name field.
- Locker hue moves one degree per press. The navigation handler blocks horizontal slider repeat. Test held input on hue separately from volume. Consider bumper tabs, right-stick rotation and guide paging.
- Test mouse movement after pad input. The mode switch listens to keys and pad activity. Mouse entry on a command changes the right column. Check the main menu column boundary and keep selection distinct from focus.
- Main Settings and Challenges still focus Done. Check opening Settings on Music and combining duplicate exit buttons. Check access to steering, camera, flashes, announcer options and vibration from both menus.
- Keep the guest rematch control in the focus order. The existing guard stops repeated confirms from leaving the room. A shortcut that focuses Main Menu on open could bypass this protection. Decide separately how B should behave in Friends.
- Wyatt decides whether owned items equip immediately, how to handle unsaved drafts and where Shift Cups belongs. Keep the current behavior until then.

## Codex self-review

- The preview starts from `e70f120a`. The client build and full QA passed. All 3,693 tests in 357 files passed, including the four award tests. Replay checks matched at 200 Classic and 600 host steps.
- The viewer decoded 61 frames across desktop and phone selections. I checked the comparison, zoom and narrow layout. I moved the phone award away from the arena controls and enlarged portrait replay captions.
- Chrome showed one Green Mirror ribbon, both pages of a three-item grant and the full receipt. The update prompt passed Tab, Escape and focus return. The local Friends warning appeared and then cleared in the same running round. The local Worker reported missing Cloudflare credentials. No external relay was tested.

See [device checks](../../PLAYTEST.md#ui-27--rewards-and-interruptions). The local Friends test does not exercise a remote relay. Physical input, two PCs and independent review remain open.
