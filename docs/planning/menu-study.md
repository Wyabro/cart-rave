# UI-24-25 · Menu art review

Wyatt approved C for local integration. The game loads the live arena menus by default. The original comparisons and video remain in the study worktree at `.diag-captures/menu-study/.diag-captures/menu/`.

## Option C across the game

The original viewers are `arena.html` and `more.html`. They show local game captures at 1600 × 900 and 390 × 844.

1. The Break Room keeps the 3D room and cart. A gold line marks the selected station. Settings and Challenges use the arena behind the controls. How to Play keeps all eight pages and the game media.
2. An invitation adds Join Lobby. The Friends lobby puts the room code and rules on the left and the roster on the right. On phones the roster comes first. The controller keyboard uses the name and friend code entry points.
3. Pause keeps the round visible. Resume and the other actions stay in place when the player opens Advanced Display & PA. Short screens scroll.

`src/main.js` imports `src/ui/styles/arenaMenus.css` in development and production. The build has no menu study switch or A and B styles. The menu and Locker share the same turntable in `cartPreview.js`. The markup, input handlers, palette and cart material traversal did not change.

## Earlier options

1. **A · Fast Lane** puts a big cart between the command list and Solo controls. The blue stripe carries the cart number. Lime marks the current action. The Staff Board becomes a two-column roster. Results use a score sheet beside the live podium.
2. **B · Store 128** puts a numbered price list beside a live display turntable. Dark green locker doors, hanging staff passes, punched places and a torn receipt connect the screens. The preview stays on the right when you enter the Locker on desktop.
3. **C · Live arena** keeps the moving arena in the center. The original 3D logo stays above the command list. A gold pointer marks the current action. The preview grows when Customize has focus. The Locker keeps the arena behind the turntable and places the controls over a dark edge. Reduced motion keeps the existing static camera and flat logo.

Check the transition from Solo to Customize and back. Check the light on Sundial Station against the darker Storerooms view.

## What the original screens show

| Screen and source at ba1eb667 | Observed problem | Change under review |
|---|---|---|
| Main menu · `index.html` 680–817, `cart-rave-menu.css` 3685–3743, 3927–3945, 4020–4043, 4107–4125 | The title owns the left column. The plate, join field and rules use similar rounded dark boxes. At 1600 × 900 the live preview occupies only 460 × 215 pixels. The middle shows a dim arena. The flat title uses a stroke and up to four shadows when the 3D logo is off. | Give the live cart its own space. Use one two-color wordmark with a basket. Keep a separate focus outline and solid selection. Both studies cover the main menu arena backdrop. |
| Type · `tokens.css` 33–41 and the screen overrides | Road Rage headings, Russo One commands and Goldman labels compete. The token named mono uses Goldman. Cyan, pink and yellow mark several different kinds of information. | Give each option one heading face. Use small supporting text for instructions. Reserve a separate high-contrast outline for input focus. |
| Employee Locker · `index.html` 826–886, `locker.css` 100–170 and `employeeLocker.js` | The light strip, radial washes, cast shadows and inner borders surround another panel of shaded buttons. My Cart appears twice above the pattern grid. The small cart cutouts hide thin patterns. The last row needed 59 pixels of scrolling at 1600 × 900. | Render each repeat at 160 × 160. Use different layouts for paint, staff and stamps. Retain the preview name and equipped state when browsing another employee. |
| Schedule and standings · `cupScreen.css` 32–79, 146–175 | The striped header, angled barcode, yellow next round, cyan difficulty and pink focus give four competing cues. Locked rows have almost as much surrounding decoration as playable rows. | Keep one native dialog. Show a fresh schedule and the ranked table after three rounds. Reduce locked rows to a label and muted text. |
| Victory · `results.css` 83–126 and 974 onward | The full-screen podium already has strong silhouettes and readable ranks. A rotated badge, skewed headline with stroke and two shadows, receipt and action buttons compete above it. | Keep the podium, its accessible standings and the receipt data. Separate the result from the next action. Keep the barcode and torn edge in B. |

## How to reproduce

Run `npm run dev` and open the game. Add `?devUnlocks=off` to test locks.

Run `node scripts/menu-study.mjs arena 1600 900`. Use `390 844` for touch and reduced motion. Run `node scripts/menu-study.mjs locked 1600 900 menus` to check locked items. The script uses a disposable browser profile and saves PNGs under `.diag-captures/menu/<width>`.

Run `node scripts/menu-study.mjs arena 1600 900 extra` for the other menus. Repeat with `pause` and `lobby` in place of `extra`. The lobby check in `scripts/menu-extensions.mjs` uses a local Wrangler Worker and two isolated Chrome clients. It needs a local build. No public room is used.

## Integration checks

The integration worktree passed full QA with 3,653 tests across 354 files and both replay fixtures at 200 and 600 steps. The first run found a stale local skills mirror. The worktree passed after it generated its own mirror. The menu checks covered the two-client local lobby, desktop and reduced-motion phone layouts, virtual controller selection, paint changes, standings and Solo victory. Remote relay play was outside this check.

Codex self-review on the local merge of `46278beb` into `3a4f1c02`. Chrome opened build `index-04ZkjzI5.js` without a query string. Checked the 3D title, moving arena, nine pattern samples, campaign opening, Break Room, schedule and return to the arena. The campaign sources and assets match the newer cart-clash tree. Captures are in `.diag-captures/menu-integration/.diag-captures/`. Physical controller, device performance and independent review remain open.

## Earlier study checks

- Extension checks passed. Full QA ran 3,614 tests across 351 files and both replay fixtures at 200 and 600 steps. The first run caught a stale architecture index. The project generator refreshed it before the passing run.

- C extension · Codex self-review after `c120e59c`. Build `index-C89czB3-.js` excluded the study switch and styles. Checked the desktop and touch views, reduced motion, eight guide pages, controller activation events, the two-client ready state, Solo pause and resume. Both local viewers passed image loading, zoom and keyboard checks. The Worker lacked relay credentials. No remote connection was tested.

- C · Codex self-review on the study branch after `194b1dd7`. Build `index-DuwlkJe8.js`. Full QA passed with 3,614 tests and both replays. Checked the 3D title and arena in Chrome, both paint sets, a virtual pad selection and keyboard focus. Inspected 1600 × 900, 1280 × 720, 390 × 844 and 844 × 390. The video is a silent 19.7 s capture at 1600 × 900. The viewer also includes the staged Cup and Solo views. The main branch has newer art changes outside this study.

- Codex self-review on `codex/menu-24-25`, base `ba1eb667`. Build `index-CVZL6I7j.js`. Build, type checks, 351 files with 3,614 tests, unused code checks, health checks and 200/600-step replays passed. No simulation changes.
- Chrome High, live Three.js previews and Sundial Station Solo podium. The capture script uses the game Cup model and dialog with staged finishes of first, second and third. It sets Solo scores to 19, 14, 8 and 5 and advances the clock. Opponents and awards can vary. These captures test presentation. They do not prove campaign progression or score attribution.
- Desktop 1600 × 900 and portrait 390 × 844 show all nine samples. Laptop 1280 × 720 and landscape 844 × 390 also tested. Short screens scroll. The existing main menu preview gate excludes Low and widths at or below 1024 pixels. The Locker keeps its 3D preview on mobile.
- `patternSamples.js` uses the existing preview renderer and `applyCartPattern` on nine separate planes. Each square shows one repeat in the selected paint under fixed light. The shader uses the actual masks, accents and foil. The sample captures one instant. The full cart shows reflections in motion. The latest paint is cached. The GPU readback cost on slower hardware remains unmeasured.
- Verified different pixels for all nine tiles and for all nine paint changes. Checked locked previews, disabled Equip, virtual controller Right and A, and keyboard Down. Third-party analytics and CDN requests failed in the offline sandbox. The local game assets rendered.
