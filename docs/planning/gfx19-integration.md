# GFX-19 • The Last Checkout

Wyatt approved all eight experiments and five refinements through 2861fb58 for local integration.
Use the development server on loopback with /?room=soloCheckout&level=testArena.
Add &rules=blueLight to test Blue Light Special. The preview stays out of public rotation.
No new runtime dependencies or third-party assets. The reference study on the preview branch
used shader-skills, glsl-studies and three.quarks for ideas. The code and textures are original.

## Self-review

The two level entry files use checkoutFinish.js and checkoutMarket.js for moving rubber,
tile glaze, printed bags, shop windows, signs, skyline, stock, contact shadows and debris.
The render code reads the existing phase and recorded hits. It does not change collision,
steering, camera, scores, the deck or the network protocol. The local gallery controls,
pose hooks and test clock stayed in the preview worktree. Floor reflections are fixed.

## Automated checks

Evidence is local in .diag-captures/checkout-game. Scripts in .diag-captures are diagnostic only.
The app update interrupted the initial development-server run. Discarded that partial run.
The replacement loopback bundle uses the same checkout module with diagnostic hooks.
It runs Chrome at 1280 × 720 with four carts and repeated keyboard inputs, without clock scaling.
The static test server returned 404 for /api/analytics. The normal production build is separate.

| Solo, 150 s to podium | Falls / respawns | Median / p95 ms | Worst ms | Gaps >100 ms |
|---|---:|---:|---:|---:|
| High WebGL Classic | 38 / 38 | 4.1 / 6.9 | 175.8 | 4 |
| Ultra WebGPU Classic | 33 / 33 | 4.3 / 7.4 | 253.9 | 1 |
| High WebGL Blue Light | 30 / 30 | 4.0 / 6.4 | 306.7 | 6 |
| Ultra WebGPU Blue Light | 34 / 34 | 4.7 / 8.2 | 352.8 | 1 |

Both Blue Light runs reported a visible zone. All four rounds included contact and
32 simultaneous pieces. About 23 s each of Low (960 × 540), Medium and High reduced
motion showed peaks of 8, 16 and 0 pieces. All four belt directions measured 6 m/s.
The center and stationary tile returned zero. Driving samples included repeated seam crossings.
These checks cannot establish steering feel. Checkout Rush has no implementation in src/modes.

## Frame investigation

Compared the first 22 s of Classic with the original arena from 8b2f597e. Same local
test harness, resolution, inputs, difficulty and tier. Bot paths vary. One pair per tier.
High p95 went from 5.8 to 6.7 ms and Ultra from 7.5 to 6.7 ms. Peaks went from
212.9 to 175.8 ms and 234.9 to 253.9 ms respectively. No overall speedup established.

A separate idle Chrome trace reproduced opening GPU raster flushes of 205.9 and
243.3 ms without the input driver. Temporarily hiding page overlays while keeping
the game canvas visible reduced the longest GPU main-thread task in that window
to 4.3 and 3 ms. This implicates browser overlay drawing, without isolating an
individual style. No HUD edits for GFX-19. Separate HUD work appeared during testing.
Retest that change with visible overlays. Later High stalls include long animation
callbacks and remain unexplained. See trace-*, hidden-* and *-after-*.json.

## Local Friends

Two Chrome clients and a loopback worker passed 20/20 checks on the private test
bundle. The harness substitutes Checkout locally for the room arena. Both clients
loaded four belts. Positions agreed within 0.01 m on the stationary tile and
within 0.27 m on the two sampled moving axes. The guest received a live zone point.
Forced early podium, rematch, target agreement and host migration passed.
Local worker credentials were absent. Public signaling, TURN, two PCs and full
multiplayer rounds remain unverified. Keep public rotation disabled.

Production build index-D_ajbS0b.js excluded the Checkout implementation.
Full QA passed 3,160 tests and replay regression (200 Classic steps, 600 host steps,
no difference, plus the shared simulated match). These fixtures do not cover Checkout.
Wyatt owns human play review. Independent review and a second PC remain open.
