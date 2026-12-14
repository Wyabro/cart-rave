# BASKET-QA-05 — gameplay cargo progression and fixed-candidate multiplayer regression

**State:** Passed on **`DjqYXMSa`**. Gameplay-driven cargo progression, the unchanged BASKET-QA-04 fill matrix, and both migration cases passed. No performance benchmarks were run. QA did not edit gameplay, rebuild any distribution, commit, push, or deploy.

## Build custody

- Baseline: `ZXaTULNx`, source SHA `3e861d97`, built `2026-12-13T17:20:29.460Z`; served from the preserved BASKET-QA-04 copy.
- Fixed candidate: `DjqYXMSa`, source SHA `4cb4e31e`, built `2026-12-13T21:04:52.694Z`.
- Gemini supplied `release/dist-basket-sync-01/`. QA preserved the tested copy at `tmp/basket-qa-05/DjqYXMSa-dist/`.
- `assets/index-DjqYXMSa.js` SHA-256 is `38e1e43183b15772b199c0b90747eb053d665d8d6f5adc11de34b83c73c4b568`, exactly matching Gemini's handoff. The separate HTML wrapper SHA-256 is `981fb59a2b956e3e6305b256008739cb1868c40c71f96c32422459e089ca8b42`.
- Every client in every candidate report identifies `DjqYXMSa` / `4cb4e31e`.

## Gameplay-driven cargo test

The room contains a Rave Crew host, a Groceries owning guest, a Rave Crew observer, and one NPC. The browser-only CDP seam exposes the existing `getAllCarts` getter. QA writes rigid-body poses and velocities only to arrange repeatable collisions and falls. It never writes `lifeCargoPoints`, `hasSpilled`, or scores.

Each award requires a real guest/NPC ram registered by the production collision path, followed by the normal fall/KO route. Production `gameFlow` builds the KO, increases the guest score, and grants cargo. The NPC is parked between awards so it cannot interfere during assertions. The loss stage uses the guest's real fall/`onSpill` path; respawn uses the normal production reset.

### Frozen baseline: `ZXaTULNx`

**22/24 checks passed.** Both failures are the owning guest's stale fill after genuine gameplay awards.

| Stage | Guest score | Host view | Owner view | Observer view |
|---|---:|---:|---:|---:|
| Round entry | 0 | Cargo 3 / 10 groceries | Cargo 3 / 10 groceries | Cargo 3 / 10 groceries |
| Real KO award 1 | 0 → 2 | **Cargo 5 / 20 groceries** | **Stale at cargo 3 / 10 groceries** | **Cargo 5 / 20 groceries** |
| Real KO award 2 | 2 → 4 | **Cargo 7 / 20 groceries** | **Stale at cargo 3 / 10 groceries** | **Cargo 7 / 20 groceries** |
| Real guest fall/spill | 4 | Cargo 0 / empty | Cargo 0 / empty | Cargo 0 / empty |
| Respawn | 4 | Cargo 3 / 10 groceries | Cargo 3 / 10 groceries | Cargo 3 / 10 groceries |

This independently confirms BASKET-QA-04's owning-non-host defect through real scoring rather than cargo-stage injection. Loss and respawn already synchronize correctly on the old build.

Evidence: `shots/basket-qa-05/gameplay-ZXaTULNx/gameplay-cargo-results.json`.

### Fixed candidate: `DjqYXMSa`

**24/24 checks passed.** Real awards again progressed cargo **3 → 5 → 7**, with score **0 → 2 → 4**, but the host, owning guest, and observer now agree at every stage. The real guest fall stripped all three views to **0**, and respawn restored all three to **3**. No uncaught page errors occurred.

Evidence: `shots/basket-qa-05/gameplay-DjqYXMSa/gameplay-cargo-results.json`.

## Fixed-candidate multiplayer regression

| Suite | Result | Evidence |
|---|---:|---|
| Gameplay-driven guest cargo | **24/24** | `shots/basket-qa-05/gameplay-DjqYXMSa/gameplay-cargo-results.json` |
| Unchanged BASKET-QA-04 fill/spill matrix | **112/112** | `shots/basket-qa-05/fill-matrix-DjqYXMSa/fill-matrix-results.json` |
| Immediate host migration | **18/18** | `shots/basket-qa-05/migration-immediate-DjqYXMSa/multiplayer-results.json` |
| Reconnected host migration | **20/20** | `shots/basket-qa-05/migration-reconnected-DjqYXMSa/multiplayer-results.json` |
| **Total** | **174/174** | Separate JSON reports retained per suite |

The 112 original checks all remain present and pass. This covers Rave Crew's exact 0/4/8/12 fill and spill IDs, Groceries fill on the host/owner/remotes, zero-item stripped spills, identical ordered grocery item IDs across clients, late join, rematch, and post-migration Groceries/Rave Crew stages. Immediate migration delivered event `s10.0.1`; reconnected migration delivered `s156.1.1`. No uncaught page errors were recorded.

## Handoff and remaining gates

- Gemini's three BASKET-SYNC-01 functional fixes are independently verified on `DjqYXMSa`.
- Wyatt retains driving-camera visual and human-feel acceptance; this task did not replace those checks.
- No BASKET-QA-05 performance benchmarks were run, as requested. Existing BASKET-QA-03 performance findings and Gemini's separate BASKET-PERF-02 work remain separate gates.
