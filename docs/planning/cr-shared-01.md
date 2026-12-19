# CR-SHARED-01 · Cart Rave crowd comparison

**Retain the current crowd.** The original figures give the nearest spectators heads and raised arms. The upper rows still read as a field of colored lights. The added detail is small from the driving camera. On High it adds about 12% to the triangles submitted in these frames. The approved art, materials, mirror exclusions, simulation and controls stay unchanged.

## Codex self-review

Base `0601d79a` on `codex/cr-shared-review`. Run `node scripts/review-crowd.mjs` with Chrome, Playwright and local Git history through the parent of `4545f908`. Open `index.html` in the printed folder. The reviewed local comparison and raw counts are in `.diag-captures/crowd-GRhJCU/` in this worktree. Review build `index-BX84_ep1.js`. Normal build `index-CIS0PX8N.js`.

The review build loads the two original figure builders from Git. It converts the indexed boxes to the same non-indexed layout as the heads before merging them. A failed merge would return a 12-triangle box. The check requires both original figures to have 92 triangles each.

The script drives Solo Classic with throttle and right steering. Each sample renders the current crowd, the original figures and the current crowd again with one camera pose and no physics step between draws. It changes only the geometry on the two body layers. All four restored images matched the first image byte for byte. A preliminary third sample went below the arena and the Low control differed. The final route captures two earlier views and rejects below-floor or mismatched controls.

| Tier and view | Bodies | Current triangles | Original figures | Draws in each | Pixels changed |
|---|---:|---:|---:|---:|---:|
| High 1 | 2,400 | 1,599,911 | 1,791,911 | 525 | 0.91% |
| High 2 | 2,400 | 1,555,235 | 1,747,235 | 457 | 0.94% |
| Low 1 | 384 | 704,053 | 734,773 | 209 | 0.13% |
| Low 2 | 384 | 667,255 | 697,975 | 174 | 0.12% |

Triangle counts cover the complete WebGL frame. The mirror excludes both layers. The measured cost is 80 extra triangles per body once per frame. No additional draw calls. This does not measure GPU time or FPS. The pixel check compared decoded PNGs and counted a change of at least 16 out of 255 in any RGB channel. High rendered at 1280 × 720 and Low at 960 × 540. High view 2 gives the clearest look at the lower rows.

- Verified both comparison buttons and all eight images in Chrome. Zero reported browser errors in the final capture.
- Three classic bowl tests passed. Normal build passed. Checked that the normal assets contain neither review hook.
- Replay regression passed 200 Solo and 600 Friends steps with no difference. The separate Blue Light Node match finished 9,000 steps at 20–0. These checks cover the unchanged simulation. The camera comparison uses live input.
- No changes to game sources. No claim about Ultra, midrange performance or multiplayer appearance. Independent review remains open. Wyatt owns any decision to change the approved art.
