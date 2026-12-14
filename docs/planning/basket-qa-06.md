# BASKET-QA-06 — PERF-02 multiplayer non-regression verification

**State:** Passed on **`HLRWK3V3`**. All 174 BASKET-QA-05 multiplayer checks passed with **zero regressions**, missing checks, or unexpected additional checks relative to `DjqYXMSa`. QA preserved both candidates and did not edit gameplay, rebuild a distribution, run timed benchmarks, commit, push, or deploy.

## Candidate custody

- Baseline: `DjqYXMSa`, bundle SHA-256 `38e1e43183b15772b199c0b90747eb053d665d8d6f5adc11de34b83c73c4b568`; preserved at `tmp/basket-qa-05/DjqYXMSa-dist/`.
- PERF-02 candidate: `HLRWK3V3`, source SHA `4cb4e31e`, built `2026-12-13T21:22:05.469Z`.
- Candidate entry `assets/index-HLRWK3V3.js` SHA-256 is `f9b6e677b4344420a5d31d159c7c29913823d1c3c3e8e3f527e4250ffbd0b31d`, exactly matching Gemini's handoff.
- Gemini supplied `release/dist-basket-perf-02/`; QA preserved the tested copy at `tmp/basket-qa-06/HLRWK3V3-dist/`. The separate HTML wrapper SHA-256 is `f5b32f4854584f04fd39d41f234b367b899eccd2b34e0d58a4b6351485ddff56`.
- Every client report in all four suites identifies `HLRWK3V3`, source SHA `4cb4e31e`, and the same build timestamp.
- Static file comparison against `DjqYXMSa`: 187 identical files, 30 added chunk names, 30 removed chunk names, and the expected changed HTML entry. Full hashes and paths: `shots/basket-qa-06/candidate-file-comparison.json`.

QA waited for Gemini's explicit port-8899 release before starting any browser or server work. The local worker was stopped after the matrix completed.

## Unchanged QA-05 regression matrix

| Suite | `DjqYXMSa` baseline | `HLRWK3V3` result | Regressions | Evidence |
|---|---:|---:|---:|---|
| Gameplay-driven guest cargo | 24/24 | **24/24** | **0** | `shots/basket-qa-06/gameplay-HLRWK3V3/gameplay-cargo-results.json` |
| Original progressive fill/spill matrix | 112/112 | **112/112** | **0** | `shots/basket-qa-06/fill-matrix-HLRWK3V3/fill-matrix-results.json` |
| Immediate host migration | 18/18 | **18/18** | **0** | `shots/basket-qa-06/migration-immediate-HLRWK3V3/multiplayer-results.json` |
| Reconnected host migration | 20/20 | **20/20** | **0** | `shots/basket-qa-06/migration-reconnected-HLRWK3V3/multiplayer-results.json` |
| **Total** | **174/174** | **174/174** | **0** | See check-by-check comparison below |

The automated comparison matched every check name against QA-05. It found no previously passing check that failed on PERF-02, no omitted original checks, and no unexpected replacement checks. Machine-readable result: `shots/basket-qa-06/regression-comparison.json`.

### Verified behavior

- Real collision/fall scoring again progressed guest cargo **3 → 5 → 7**, with score **0 → 2 → 4**. Host, owning guest, and observer agreed at every stage. A real guest fall stripped all views to **0**, and respawn restored all views to **3**.
- Rave Crew retained exact 0/4/8/12 fill and deterministic dancer spill IDs at cargo 0/3/5/8.
- Groceries retained synchronized host/owner/remote fill, zero-item stripped spills, and identical ordered model IDs across clients.
- Late join, rematch, selection sync, and migrated-host Groceries/Rave Crew stages passed.
- Immediate migration delivered matching event `s11.0.1`; reconnected migration delivered matching event `s157.0.1`.
- All page-error assertions passed; no functional exceptions or retries were needed.

## Regression disposition and remaining gates

**No multiplayer functional regression was found on `HLRWK3V3`.** No Gemini functional rework is requested by QA-06.

This task independently verifies functional non-regression only. It does not repeat or independently certify Gemini's timed shader/frame-time improvements; those results remain in BASKET-PERF-02. Wyatt retains normal driving-camera visual and human-feel acceptance.
