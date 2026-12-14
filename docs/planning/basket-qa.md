# BASKET-QA — Independent themed-basket regression

**State:** blocked on candidate **`CWf8Nbkm`** (SHA `3e861d97`, built `2026-12-13T09:17:01.571Z`). Selection and exact physics comparisons pass. Multiplayer passes 17/18 checks, but the late client reproducibly misses the migrated host's Groceries spill. The four-player performance comparison also flags 1%-low and shader-call regressions. Wyatt's driving-camera/human-feel verdict remains pending. QA did not modify gameplay, rebuild `dist/`, push, or deploy.

## Ownership and handoff

- **Kimi owns:** `scripts/basket-qa.mjs`, `scripts/basketQaOracle.mjs`, `tests/baskets/basketQaOracle.test.js`, this report, `PLAYTEST.md` section D, and ignored `shots/basket-qa/` evidence.
- **Gemini owns:** gameplay/runtime/protocol/menu implementation and the confirmed post-migration spill-propagation defect.
- **Wyatt owns:** final driving-camera recognition, clipping, sight-line, animation, respawn-cleanup, and human-feel acceptance.
- Run against an existing build. Do not rebuild or replace `dist/` during a baseline/candidate pair. Record every candidate bundle in the result JSON.

## Candidate results

| Requirement | Result | Evidence |
|---|---|---|
| Normal-menu selection and persistence | **Pass, 8/8.** No `room` override; direct Customize click; pointer checked state and saved `basketId`; full-reload persistence; ArrowLeft from Rave Crew to Groceries + Enter; controller explicitly starts on visible/checked Groceries, then d-pad right + A selects Rave Crew; explicit Solo entry for captures; zero page errors | `shots/basket-qa/selection-candidate/selection-results.json` |
| Identical physics | **Pass, 5/5.** All four carts expose actual body/collider signatures under both selections; exact cross-selection comparison has zero differences; zero page errors. Round-entry sampling avoids cargo-loss mass changes during driving | `shots/basket-qa/physics-candidate-entry/physics-results.json` |
| Multiplayer sync and late join | **Pass.** Distinct host/guest slots; initial, late-join, rematch, and post-migration per-slot selections agree | `shots/basket-qa/multiplayer-candidate-ready/multiplayer-results.json` |
| Correct knockout collections before migration | **Pass.** Rave Crew event `s421.3.1` emits `Dancer0`–`Dancer11`, all `rave-crew`; Groceries event `s428.0.2` emits six grocery IDs, all `groceries`; host, guest, and late client receive both | Same multiplayer report |
| Host migration spill propagation | **Fail, reproduced.** Migrated host creates Groceries event `s12.0.1` on slot 0 with six correct items, but the late client does not receive it within 15 seconds. The migrated host's control and local collection checks pass; remaining clients have zero page errors | Same multiplayer report |
| Driving-camera visibility | **Captured; human verdict pending.** Both 1920×1080 High captures use explicit Solo after reload. Automated checks do not replace Wyatt's visual/feel judgment | `shots/basket-qa/selection-candidate/rave-crew-driving.png`, `shots/basket-qa/selection-candidate/groceries-driving.png` |
| Four-player runtime health | **Pass in both runs.** Four isolated Chrome processes join one Friends room and drive for 60 seconds; every client remains RUNNING with four carts, zero uncaught page errors, and zero WebGL context losses | `shots/basket-qa/room-baseline/room-performance.json`, `shots/basket-qa/room-candidate/room-performance.json` |
| Four-player regression budgets | **Fail.** `p0` and `p3` breach the 1%-low FPS budget; `p0`–`p2` breach strict slow-shader-call count gates. Average FPS, p99, peak heap, and process working set remain within budget | `shots/basket-qa/comparison/performance-comparison.json` |

The focused oracle suite passes **15/15 tests**. These tests validate mismatch localization, mixed-collection rejection, mass/collider drift detection, performance budgets, and shader-stall attribution; they are not runtime acceptance evidence by themselves.

## Four-player performance comparison

Frozen baseline **`TF3VuAJR`** (SHA `a39ea218`) was extracted from `release/CartClash-TF3VuAJR-win32-x64/resources/app.asar` and served from its own directory. Candidate **`CWf8Nbkm`** used the unchanged current `dist/`. Both runs used four Groceries clients for baseline and alternating Groceries/Rave Crew for candidate, Cart Rave, 1920×1080 High, RTX 4090, muted audio, local Wrangler signaling, host-authoritative WebRTC DataChannels, and the same 60-second driving sequence.

| Client | Bundle | Avg FPS | 1% low FPS | p99 | Peak heap | Working set | Shader >50 / >100 ms | Worst shader call |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| p0 | TF3VuAJR | 168.41 | 54.54 | 11.5 ms | 50.81 MB | 2,059.70 MB | 35 / 32 | 666.4 ms |
| p0 | CWf8Nbkm | 163.23 | **38.18** | 11.5 ms | 71.28 MB | 2,167.27 MB | **38** / 32 | 702.5 ms |
| p1 | TF3VuAJR | 166.81 | 41.51 | 11.4 ms | 54.58 MB | 1,534.48 MB | 39 / 33 | 837.6 ms |
| p1 | CWf8Nbkm | 165.76 | 37.09 | 11.5 ms | 73.18 MB | 1,549.43 MB | **41 / 35** | 717.4 ms |
| p2 | TF3VuAJR | 168.37 | 51.11 | 11.4 ms | 51.43 MB | 1,582.10 MB | 37 / 31 | 820.7 ms |
| p2 | CWf8Nbkm | 166.82 | 55.12 | 11.5 ms | 49.00 MB | 1,612.23 MB | **40 / 33** | 749.1 ms |
| p3 | TF3VuAJR | 173.25 | 87.16 | 5.8 ms | 66.92 MB | 1,641.79 MB | 40 / 34 | 712.3 ms |
| p3 | CWf8Nbkm | 171.62 | **58.89** | 5.8 ms | 64.88 MB | 1,637.46 MB | 38 / 32 | 679.9 ms |

This is one 60-second trial per build, not a statistically stable hardware-performance claim. The automated gates flag regressions, but this single pair does not establish that themed baskets caused them. The worst-stall budgets did not regress; the shader failures are additional >50/>100 ms `getProgramInfoLog` calls. Preserve the raw reports for follow-up rather than averaging away per-client results.

Regression budgets are relative to the matching client: average FPS drops >10%, 1% low drops >20%, p99 grows >25% (+2 ms tolerance), peak heap grows >20% (+32 MB tolerance), or process working set grows >20% (+256 MB tolerance) fail comparison. Shader comparison rejects any additional >50/>100 ms synchronous calls and a new worst stall above `max(100 ms, baseline × 1.25 + 10 ms)`.

## Wrangler resolution and reproduction

The shell's `node` resolves to Kimi's Electron-as-Node wrapper. Wrangler inherits wrapper arguments and rejects its CLI path as an unknown argument. Native Node **`v26.15.0`** runs Wrangler **4.171.1** normally; no project-script change was needed.

```text
"C:\Program Files\nodejs\node.exe" node_modules/wrangler/bin/wrangler.js dev --port 8899
```

Browser commands, using native Node explicitly:

```text
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs selection --out=shots/basket-qa/selection-candidate
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs physics --out=shots/basket-qa/physics-candidate-entry
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs multiplayer --out=shots/basket-qa/multiplayer-candidate-ready
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs room-perf --duration=60000 --mixed=1 --out=shots/basket-qa/room-candidate
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs compare --baseline=shots/basket-qa/room-baseline/room-performance.json --candidate=shots/basket-qa/room-candidate/room-performance.json --out=shots/basket-qa/comparison
"C:\Program Files\nodejs\node.exe" node_modules/vitest/vitest.mjs run --project unit tests/baskets/basketQaOracle.test.js
```

For the frozen four-player baseline, extract the ASAR into an ignored temporary directory, copy `release/FROZEN_COMPARISON.json` into its `release/` subdirectory for the shared QA helper, then run the original script with that extraction as the working directory and an absolute output path. This serves frozen `TF3VuAJR` without rebuilding or replacing candidate `dist/`.

## Gemini diagnostics contract

The implemented contract is aligned with the runner:

- `window.__ccDiag.snapshot("baskets")` returns actual per-cart `slot`, `basketId`, Rapier body mass/damping, collider signatures, and bounded spill history.
- `window.__ccDiag.control.forceBasketSpill(slot)` invokes the production host/RUNNING-gated spill route.
- Natural and forced Groceries spills expose six item IDs with `collectionId: "groceries"`; Rave Crew spills expose `Dancer0`–`Dancer11`, all `collectionId: "rave-crew"`.

The UI contract is `.cr-customize-tab[data-tab="basket"]`, `[data-basket][role="radio"]`, `aria-checked`, and `cartRaveCustomization.basketId`. Server/client slot sync uses `basketId`.

## Completion gate and next owners

**Gemini:** reproduce and fix the late client's missing migrated-host spill using `shots/basket-qa/multiplayer-candidate-ready/multiplayer-results.json`; investigate the measured performance regressions without treating the single pair as causal proof. Keep the candidate build intact until QA can rerun against a named replacement.

**Wyatt:** review both named driving-camera captures and perform `PLAYTEST.md` section D. Recognition, clipping, sight lines, animation, respawn cleanup, and feel are not independently accepted by automation.

Do not mark BASKET-QA passed until a named candidate produces green selection, physics, multiplayer, and matching performance reports, plus Wyatt's human visual verdict.
