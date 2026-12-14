# BASKET-QA-04 — progressive multiplayer fill, spill identity, and rotated benchmarks

**State:** Blocked. The functional matrix failed on frozen **`ZXaTULNx`**; all twelve timed host/launch-order rotations passed their health checks. QA did not edit gameplay, rebuild or replace the working `dist/`, commit, push, or deploy.

## Build custody and method

- Runtime identity on the tested clients: bundle `ZXaTULNx`, SHA `3e861d97`, built `2026-12-13T17:20:29.460Z`.
- Preserved QA copy: `tmp/basket-qa-04/ZXaTULNx-dist/`.
- Bundle SHA-256: `11a144fb832e70bf8c31f3f055423eaedc7a4742011d7d7cb05b5f108bc71567`, matching BASKET-QA-03. The HTML wrapper had changed outside QA, so every result below uses the preserved copy rather than the mutable working `dist/`.
- Three headed Chrome clients used a real Friends room and local Wrangler signaling. Host Rave Crew, guest Groceries, and late-join Rave Crew covered initial play, late join, rematch, and migration to the Groceries client.
- The frozen bundle has no cargo-stage mutation control. A browser-only CDP seam exposes the existing dev-control `getAllCarts` getter. QA sets host `lifeCargoPoints` and resets `hasSpilled` only to arrange each stage. Fill verification reads actual mounted visual state on each client; spills use the production host-gated `forceBasketSpill` and normal snapshot/P2P routes. This does not test the scoring/award path that grants cargo points.

## Functional result

**Fail: 88/112 checks passed.** Full report and raw snapshots: `shots/basket-qa-04/fill-matrix/fill-matrix-results.json`.

| Area | Result | Evidence |
|---|---|---|
| Rave Crew progressive fill | **Pass.** Actual visible IDs are `[]`, `Dancer0–3`, `Dancer0–7`, and `Dancer0–11` at cargo points 0/3/5/8. Host, remote guests, late join, and migration views pass where the client is not affected by the owning-non-host defect below. | Per-stage `fill` snapshots in the JSON report |
| Rave Crew loaded spills | **Pass.** Host and every receiving client report the same event ID and exact 4/8/12 dancer IDs at points 3/5/8. | Per-stage `spill.event` and `spill.deliveries` |
| Rave Crew stripped spill | **Pass.** Cargo 0 emits no items or phantom diagnostic event on any client, before and after migration. | Cargo-0 delivery records |
| Owning non-host fill | **Fail, 10 checks.** The Groceries guest remains at its previous local fill while host and late clients show the authoritative points/count. Before any spill, host and late show guest cargo 8 / 30 groceries while the guest itself remains at cargo 3 / 10. After migration, the late Rave Crew client similarly remains stale at all four stages while the migrated host is correct. | Six pre-migration Groceries failures and four post-migration late-Rave failures |
| Stripped Groceries spill | **Fail, 5 checks.** Cargo 0 emits three Groceries on every client instead of zero. This reproduces both before and after migration. | `s2144.0.6` before migration and `s103.0.1` after migration |
| Loaded Groceries spill identity | **Fail, 9 checks.** Event IDs and item counts propagate, but exact item IDs differ on every remote at points 3/5/8. Host and remotes independently choose different grocery model sequences. Counts observed are 6/9/12 at points 3/5/8. | Cargo-3/5/8 host and delivery `items` arrays |
| Late join and migration transport | **Pass.** Basket selections agree, late join receives the host-authoritative remote fills, rematch succeeds, and the Groceries guest becomes host. Zero uncaught page errors were recorded. | `sync`, `rematch`, and `migration` evidence |

The 24 failures decompose into 10 owning-non-host fill failures, 5 stripped-Groceries spill failures, and 9 loaded-Groceries exact-ID failures. These are separate assertions, not 24 independent defects.

### Concrete identity example

At initial Groceries cargo 3, the host event contains `milk, cereal, soda, soup, orange, baguette`. The owning guest reports `soda, orange, cereal, baguette, milk, soup`, and late Rave reports `soup, baguette, cereal, soda, milk, orange` under the same event ID. Rave Crew does not show this divergence because its loaded dancer IDs are deterministic.

## Timed rotation matrix

Completed separately from Gemini's BASKET-PERF-01 work. Each trial used four isolated Chrome processes, Cart Rave, 1920×1080 High, muted audio, the same 60-second driving sequence, and frozen `ZXaTULNx`.

| Basket mode | Rotations | Actual host by rotation | Launch orders |
|---|---|---|---|
| All Groceries | 4 | p0, p3, p1, p2 | 0-1-2-3; 3-2-1-0; 1-0-3-2; 2-3-0-1 |
| Mixed, alternating by client index | 4 | p0, p3, p1, p2 | Same four orders |
| All Rave Crew | 4 | p0, p3, p1, p2 | Same four orders |

**Health: 120/120 checks passed across all 12 rotations.** Every rotation launched in the requested order, elected the expected actual host, equipped the requested baskets, retained four running carts, and reported bundle `ZXaTULNx`. All 48 client reports have zero uncaught page errors and zero WebGL context losses.

Aggregate metrics below are means across the 16 client reports per mode. Gameplay shader counts are totals, not means.

| Basket mode | Avg FPS | Mean 1% low FPS | Mean p99 frame time | Gameplay shader calls >50 ms | >100 ms | Health |
|---|---:|---:|---:|---:|---:|---:|
| All Groceries | 158.277 | 64.380 | 72.213 ms | 21 | 19 | 40/40 |
| Mixed | 166.607 | 47.270 | 11.463 ms | 32 | 27 | 40/40 |
| All Rave Crew | 138.191 | 50.312 | 196.144 ms | 18 | 15 | 40/40 |

Raw frame samples, shader events, driving captures, and `room-performance.json` are saved independently under `shots/basket-qa-04/performance/{groceries,mixed,rave-crew}/rotation-{0,1,2,3}/`. Per-mode, per-client, per-actual-host, and matched-client comparisons are in `shots/basket-qa-04/performance/rotation-summary.json`.

These are descriptive results from one trial per host/mode combination, not repeated-trial regression evidence or causal attribution. Healthy transport and runtime checks do not clear the functional defects above or Gemini's separate BASKET-QA-03 performance investigation.

## Gemini Neon handoff

1. Reproduce and fix the owning non-host's stale `lifeCargoPoints` / mounted fill. The authoritative host and other remote clients already agree; the affected player's own cart does not. Static tracing localizes the seam: remote carts go through `applyCartState`, which consumes `snap.lc`, while the predicted local cart's `applySnapshotToCartBody` path applies transforms/boost but not `lc`.
2. Make stripped Groceries emit zero items, matching Rave Crew's cargo-0 behavior. Cover both ends of the wire path: `spillCountForCart` currently has a nonzero base, and `handleRemoteSpill` currently replaces a non-positive wire `count` with 6, so changing only the host count would not be sufficient.
3. Carry host-authoritative grocery item identity in the spill payload or deterministically derive it from host data. Sending only `count` currently lets each client choose different model IDs.
4. Keep BASKET-PERF-01 timed trials separate from the twelve QA rotation windows. Use each mode/rotation's raw reports; do not pool basket modes.

Next owner: **Gemini Neon** for functional fixes 1–3. Kimi should rerun this fill/spill matrix on the fixed candidate and repeat the rotated timed windows separately from other benchmarks.

Wyatt retains visual and human-feel acceptance. This matrix verifies runtime state and diagnostic item identity, not a subjective driving-camera art verdict.
