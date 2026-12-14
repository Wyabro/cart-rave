# BASKET-QA-03 — migration, matched performance, and cargo-load regression

**State:** blocked on reproducible per-client performance gates for candidate **`ZXaTULNx`** (`3e861d97`, built `2026-12-13T17:20:29.460Z`). Immediate and post-reconnection migration both passed, and physics matched at stocked and stripped cargo loads. QA did not edit gameplay, rebuild or replace `dist/`, commit, push, or deploy.

## Build custody

| Build | Role | Result |
|---|---|---|
| `TF3VuAJR` | Frozen performance baseline | Served from a read-only ASAR extraction. Portable ZIP SHA-256 remains `4158b0ff0014d8017b30f52ebfcb1f04e0faefaf12c429312433b2e25eec50d5`, matching `release/FROZEN_COMPARISON.json`. |
| `CWf8Nbkm` | Existing frozen BASKET-02 candidate | Preserved, not rebuilt or modified. Both frozen copies retain index SHA-256 `5a2ad745af462fafad403ff69cd38a02eafb1c98a35de163785a0926430a12a5`, matching `release/BASKET_02_CANDIDATE.json`. Its earlier BASKET-QA-02 failure evidence remains unchanged in `shots/basket-qa/`. |
| `ZXaTULNx` | Candidate measured by BASKET-QA-03 | The working `dist/` changed outside QA before these migration/performance runs. Every new runtime report records this bundle and build timestamp. Index SHA-256: `11a144fb832e70bf8c31f3f055423eaedc7a4742011d7d7cb05b5f108bc71567`. |

## Multiplayer migration

Both scenarios used the real Friends lobby, three Chrome clients, a rematch, host closure, oldest-peer host transfer, and the production host-gated spill route. The late client was Rave Crew before migration; the migrated host was Groceries.

| Scenario | Result | Preserved evidence |
|---|---|---|
| Immediate after host transfer | **Pass, 18/18.** No cart/channel readiness wait was allowed before triggering. Migrated host emitted six Groceries in `s10.0.1`; late client received the same event. Zero page errors. | `shots/basket-qa-03/migration-immediate/multiplayer-results.json` |
| After late-peer reconnection | **Pass, 20/20.** Late peer reloaded and rejoined; host snapshots advanced from sequence 142 to 157 with connection state `ok`. Migrated host emitted six Groceries in `s158.0.1`; reconnected client received it. Zero page errors. | `shots/basket-qa-03/migration-reconnected/multiplayer-results.json` |

The earlier `CWf8Nbkm` late-client miss did not reproduce on `ZXaTULNx` in these two runs. This is evidence for the named replacement only, not a retroactive pass for `CWf8Nbkm`.

## Four-Chrome matched performance trials

Three 60-second trials per build used four isolated Chrome processes, one Friends room, Cart Rave, 1920×1080 High, muted audio, and the same driving sequence. Trial order was baseline→candidate, candidate→baseline, baseline→candidate. All 24 client reports stayed RUNNING with four carts and recorded zero page errors and zero WebGL context losses.

Both builds were seeded **all Groceries** for matched cargo and rendering conditions. `ZXaTULNx` reported four actual Groceries carts at the start and end of every client trial. `TF3VuAJR` predates the basket diagnostics probe, so its evidence records the explicit Groceries seed but has no independent equipped-basket readback.

### Aggregated matching-client budgets

| Client | Baseline avg / 1% low | Candidate avg / 1% low | Result |
|---|---:|---:|---|
| p0 | 169.97 / 54.28 fps | 167.94 / **41.64 fps** | **Fail:** 1%-low floor 43.43 fps; average FPS and other budgets pass |
| p1 | 170.36 / 52.07 fps | 169.21 / 44.78 fps | Pass |
| p2 | 167.95 / 38.29 fps | 171.92 / 70.80 fps | Pass |
| p3 | 167.82 / 45.72 fps | 169.25 / 43.78 fps | Pass |

The p0 1%-low failure repeats in trials 1 and 2: 42.16 vs a 45.03 floor, then 32.71 vs a 42.17 floor. Trial 3 passes at 50.05 vs a 43.07 floor. The three-trial aggregate remains below budget; this is a reproducible gate failure, not proof of a basket-caused hardware regression.

### Startup versus gameplay shader calls

The per-client boundary is `beginRecorder()` after RUNNING plus a 1-second warmup. Calls before that boundary are startup/round-entry warmup; calls after it belong to the measured 60-second gameplay window. Raw events and frame samples are preserved separately for every client and trial.

| Phase | Baseline >50 / >100 ms | Candidate >50 / >100 ms |
|---|---:|---:|
| Startup/warmup, all 12 client reports | 454 / 391 | 475 / 391 |
| Measured gameplay, all 12 client reports | 27 / 21 | 24 / 19 |

There is **no across-the-board gameplay shader-count regression** in the totals. The repeated matched-client gates are localized:

- **p0:** additional gameplay calls over 50 ms in **3/3** trials (`1→2`, `2→3`, `1→2`); over-100 ms counts also regressed in trials 1–2.
- **p1:** additional gameplay calls over 50 ms in **2/3** trials (`2→3`, `2→3`); trial 3 improves to `2→1`.
- **p3:** slow-call count/severity regresses in **2/3** trials (trial 1 over-100 ms `2→3`; trial 2 over-50 ms `2→3` and over-100 ms `1→2`).
- p2 regresses only in trial 3 and is not classified as reproducible here. No new worst-stall regression was measured; the issue is extra synchronous live-play `getProgramInfoLog` calls, not startup compilation being misattributed.

Full comparison: `shots/basket-qa-03/performance/comparison/performance-comparison.json`. Individual reports, frame samples, shader events, and driving captures remain in `shots/basket-qa-03/performance/{baseline,candidate}/trial-{1,2,3}/`.

## Physics at matching cargo loads

**Pass, 8/8** on `ZXaTULNx`: `shots/basket-qa-03/physics-matched-cargo/physics-results.json`.

- **Stocked:** round-entry life before driving or spills. Groceries and the actual Rave Crew local cart both measured body mass `2.516510009765625` with identical damping and collider signatures.
- **Stripped:** every cart passed through the production `forceBasketSpill`/`onSpill` path, with four fresh slot events required before sampling. Both selections measured `2.139033555984497`, again with identical damping and collider signatures.
- Actual IDs were recorded rather than assumed: in the Rave Crew run only the local slot was `rave-crew`; the three AI slots remained `groceries`.

## Gemini handoff and remaining risk

**Gemini Neon:** investigate the repeated p0 1%-low failure (2/3 trials plus aggregate) and the matched-client gameplay shader-count failures on p0 (3/3), p1 (2/3), and p3 (2/3). Use the per-trial raw shader/frame files above. Keep the result nuanced: overall gameplay shader totals are lower on `ZXaTULNx`, and these runs do not establish causation.

The performance matrix intentionally used all Groceries for cross-build matching. It does **not** measure Rave Crew rendering cost; migration and matched-load physics exercised Rave Crew separately. Wyatt still owns visual and human-feel acceptance.

Focused QA oracle validation: **18/18 tests passed**. New coverage includes startup/gameplay splitting, matched-trial shader pairing, and exclusion of startup-only stalls from gameplay regression gates.
