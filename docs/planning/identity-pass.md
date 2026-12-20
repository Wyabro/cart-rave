# UI-28 · Menu colors and desktop opening

Wyatt approved `6f3fd99a` for local `cart-clash`. It includes the [five UI groups and input audit](rewards-ui.md) from UI-27. The arena images replace the rejected UI-27 illustrations.

## Review

1. Open `.diag-captures/identity/review.html` in the review worktree. Use the arrow keys to select the silent desktop recording or one of 12 game captures. The local Codex Design project `a824a8e4-40ad-45d6-9447-aafebbf23112` has the previous and new menu colors, loading screens, phone views and opening frames.
2. Compare the magenta selection with cyan focus, controls and progress in the Main Menu, Employee Locker, Settings and Pause. The live cart, campaign art, cart materials, cart colors, attract mode and gameplay HUD stay in place.
3. Each arena uses one 1920 × 1080 WebP frame from its own attract camera. A test task held each real loading screen open for capture. The title, tip and meter work if the image fails to load.
4. The proposed Redshift Studios mark uses the studio name in the game terms. The desktop opening runs over the first load. The 2.7 s minimum includes the game title. Click, tap, Enter, Space, Escape or A skips the remaining hold. A repeat launch omits the studio mark. A room link or reduced motion omits the hold.

## Files

- `index.html`, `src/ui/gamepadNav.js` and `src/ui/loadingScreen.js` control the opening and skip input.
- `src/ui/styles/arenaMenus.css` and `src/ui/styles/notices.css` set the menu and notice colors.
- `src/ui/loadingScreen.css`, `src/ui/loadingScreen.js` and `public/brand/arenas/` show the captured arenas. `tests/ui/loadingScreenGate.test.js` checks arena changes and opening timing.

## Codex self-review

- The client build passed. Chrome captures at 1920 × 1080, 390 × 844 and 844 × 390 showed all five arenas. The portrait check caught a wide Storerooms title. The repeat check passed after the size change.
- The hidden Electron test window used the production game bundle, the desktop preload and temporary profiles. It used local responses for desktop services. Enter, pointer, a 120 ms simulated A press, held A, repeat launch and reduced motion passed. No test started a match. The recording shows the first launch. The final input change affects skipped launches.
- The viewer played the 6.8 s recording and decoded all 12 screenshots. The Codex Design comparison has 19 images. The old `tools/loadshots.mjs` checks count the former sparks and decorations. Use the new DOM tests and in-game captures for this proposal.
- One run failed at `tests/effects/groceryPool.test.js:389`. Its random angular speed was 0.676 against a threshold of 1. Each axis can be close to zero. No physics or grocery test changed.
- The final QA run passed all 3,697 tests in 357 files. The Classic and host replays matched at 200 and 600 steps.

## Local integration

- The integration combines `a789d2a8` and `6f3fd99a`. It keeps the Solo trial selectors and newer campaign artwork. It adds type information for the selectors and existing Checkout Rush state. Only Checkout Rush reads the pineapple value, so the constant stays local. The scoring and simulation code did not change.
- Codex self-review checked the build and Electron opening with a temporary profile. The repeat launch, Enter, pointer, short and held A inputs and reduced motion passed. See `.diag-captures/identity/integrated-qa.log` in the integration worktree for the combined checks.
- Physical controls, a packaged Steam launch, phone hardware and independent review remain open. See [device checks](../../PLAYTEST.md#ui-28--menus-and-desktop-opening).
