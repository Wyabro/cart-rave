# HUD-01 · Trackside and Versus

Wyatt approved B. Versus is the default HUD. The game keeps its camera, controls, cart palette, materials and scoring rules.

1. **Trackside** puts your score first in the upper left. The crown marks the leader. The clock stays above the action. A segmented bar shows boost on the right.
2. **Versus** places four scores along the bottom. A white panel marks your cart. The central gauge uses your cart color. On touch devices, the Boost button shows the charge.

## Versus integration

The game loads `src/ui/styles/versusHud.css` from `src/hud.js`. The gauge reads the same half-percent steps as the numeric display. It keeps the current charge, drift and release labels. The phone uses its existing Boost button. No query parameter is required.

Codex self-review covers the gauge, score positions, objective text and [device checks](../../PLAYTEST.md#hud-01--versus-hud). The regression test in `tests/ui/hudBoostLateBind.test.js` checks half charge during a drift and full charge on release. The test uses the HUD clock and a simulated cart.

The desktop menu showed local merge `5e1878f4`. The build and all 3,687 tests passed. Replay regression passed at 200 Classic steps and 600 host steps. Codex checked the production HUD at 1280 × 720 and 960 × 540, including the last seconds and overtime at 1280. Touch emulation covered Blue Light at 844 × 390 and Checkout Rush at 390 × 844. The production check omitted the development-only combat message command. See `.diag-captures/hud-study/.diag-captures/versus/` and `.diag-captures/versus-qa.log` in the main worktree.

## Directive contrast

Versus used the original directive’s dark lettering and progress bar on a new navy panel. The zone and directive also shared one position. The change in `src/ui/styles/versusHud.css` gives the title and rule white text. The countdown background and progress bar use the directive color. The panels stack under the clock. Pause and Settings already use the live arena menu styles. Both remain unchanged.

Codex self-review used local Solo with reduced motion and forced directives. The build and 38 focused tests passed. The lowest measured contrast for the five countdown colors was 6.32 to 1. Title and rule contrast was 18.15 to 1. See `.diag-captures/directives/` in the review worktree for screenshots and layout data. Physical phone and independent checks remain open.

## Original comparison on `codex/hud-directions`

Open `.diag-captures/hud/review.html` in the study worktree. Select **In motion** for the two 13.4-second clips. Use **1**, **2** and **3** for both layouts, Trackside and Versus. Choose a frame to enlarge it.

Run `npm run dev` on `codex/hud-directions` to drive. Add `?hudStudy=trackside` or `?hudStudy=versus` to the local address. Remove the query and reload for the default. The switch in `src/hud.js` loads `src/ui/styles/hudStudy.css` in development only.

## Capture and self-review

The capture uses local Solo in Chrome with WebGL. Each still pair uses one game frame. The films use separate runs with the same inputs. Bots move independently. The tool sets scores, combat messages, a combo and the round clock. It stages five campaign wins in a temporary browser profile to enter Gary's fight. The footage tests the display only.

- Desktop at 1600 × 900 covers countdown, charge, combo, match point, sudden death, overtime, Blue Light Special, Checkout Rush and Gary.
- Touch emulation with reduced motion covers Classic and combo in both orientations, Blue Light and Gary at 844 × 390, and Checkout Rush at 390 × 844.
- Layout checks cover screen bounds, overlap between fixed controls and score panels, and 44-pixel touch targets. Cart names can cross in the world. Long names can shorten in compact panels.
- Codex checked 32 stills for layout errors and tested all three videos and the image controls in Chrome. [Physical device checks](../../PLAYTEST.md#hud-01--versus-hud), Friends and independent review remain open.
- The production build passed. No study selectors or query switch appeared in the output. The architecture test timed out during capture. A full repeat of `npm run qa` passed all 3,655 tests, health checks and replay regression after capture stopped.

## Reproduce in PowerShell

Run on the study branch at `ac33c406` with Chrome and FFmpeg available. Files stay under `.diag-captures/hud`. The capture scripts use Playwright, Vite and the local diagnostics.

```powershell
foreach ($mode in 'classic','blueLight','checkoutRush','gary') { node scripts/hud-study.mjs $mode }
foreach ($mode in 'classic','blueLight','gary') { node scripts/hud-study.mjs $mode 844 390 }
foreach ($mode in 'classic','checkoutRush') { node scripts/hud-study.mjs $mode 390 844 }
foreach ($style in 'trackside','versus') { node scripts/hud-study.mjs classic 1600 900 $style }
Push-Location .diag-captures/hud
ffmpeg -y -i trackside.mp4 -i versus.mp4 -filter_complex "[0:v][1:v]hstack=inputs=2:shortest=1[v]" -map "[v]" -vcodec libx264 -pix_fmt yuv420p -crf 17 -preset veryfast -movflags +faststart -an comparison.mp4
Pop-Location
```

`scripts/hud-study.mjs` records the layout checks beside the PNGs and copies `scripts/hud-review.html` into the output folder. `scripts/hud-film.mjs` encodes the live frames at 30 fps.
