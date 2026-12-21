# KO-BLAST

## Codex self-review

Compared Cart Rave Solo on 475b65f0 with the KO changes through 8414e2a2. The Chrome timings precede the final change to read the motion preference once per blast. The pose timer stays at 1,200 ms. The fade ends at 960 ms before the default 1,000 ms host respawn. Physics, damage, scoring and networking did not change.

Five warmed effects cover four carts and one overlap. An extra effect uses private resources until cleanup. An early four-slot trial took 24.1 ms to submit the fifth Ultra render. Warmup now uses the actual objects for both views. Soot, additive smoke and embers use three batches to preserve blend modes and texture shapes. The shader expands each quad toward the current camera. Ultra uses the WebGL turbulence and three noise layers.

## Local Chrome test

One sample per tier on an RTX 4090. The window was 1280 × 720. Low rendered at 960 × 540. Local files are under .diag-captures/ko-blast/.diag-captures in the main checkout. Run probe.mjs with arguments after ultra 1 from its worktree. See blast/review.jpg, blast/*/0.json and live.log.

The probe paused Solo and spawned four effects on empty roots in a fixed arena view. It repeated the group after cleanup and added a fifth effect four frames later. Each time includes effect creation, update, the composer render and a GPU wait. Draw counts subtract the last idle frame from frame five. WebGL counters accumulate, so the probe analysis uses frame differences. This excludes cart breakup, gameplay and other live frame costs.

| Tier | First four before / after (ms) | Repeat before / after (ms) | Fifth before / after (ms) | Added draws before / after |
|---|---|---|---|---|
| Low | 11.0 / 5.9 | 3.2 / 2.4 | 2.3 / 2.5 | 68 / 52 |
| Medium | 6.4 / 5.2 | 4.0 / 6.3 | 3.0 / 3.7 | 108 / 56 |
| High | 10.1 / 8.2 | 5.3 / 4.1 | 5.3 / 3.5 | 216 / 120 |
| Ultra | 92.3 / 9.8 | 91.8 / 7.8 | 51.4 / 8.4 | 256 / 160 |

Ultra render submission alone took 79.4 ms before, 3.4 ms with pooling and 4.0 ms in the final shader trial. The device counters did not establish a pipeline compilation cause. Ultra navigation to play took 25.32 s before and 26.06 s after. Renderer memory stayed at 180,775,021 bytes across the final bursts. The initial baseline reported 187,062,582 bytes. Scene variation prevents attributing that difference to pooling. The Low baseline logged one HTTP 422 with no URL. All final tier samples finished without console errors. Single samples cannot establish a speedup on every tier. Repeat Medium and Low on midrange hardware.

The live High check used actual carts. It forced a fall, a four-way scoring tie and early timer expiry, then eliminated carts. The first cart respawned. An eliminated cart stayed out with its blast hidden. Play Again cleared all four cart states. A fresh KO worked. The fixed views show the High reflection and the Ultra plasma breaking up before the smoke clears. Bright overlapping cores can obscure detail. Wyatt reviews the look in Session G. Independent review and Friends remain open.

The focused tests cover shared meshes, tier scaling, close lighting, reduced motion, missed frames, slot reuse, overflow, backend changes and finite particle data. Cart Rave Classic replay fixtures passed 200 Solo steps and 600 host steps without a difference. Replays do not record GPU effects.

Combined local check on cart-clash with CAMP-05 at f8453b2a and KO-BLAST at 857f202b. The client build and npm run qa passed. All 3,805 tests passed. Neither replay showed a difference. See integrated-build.log and integrated-qa.log in the same capture folder.
