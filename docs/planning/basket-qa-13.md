# BASKET-QA-13 — independent basket and Windows-package verification

**State: Passed (requested automated scope).** Functional, matched-performance, and packaged Electron↔Chrome verification pass on frozen `Xl4k0eBF`. Remaining human and physical-device gates are listed below.

QA tested the frozen distributions and portable package without rebuilding them or editing gameplay. All browser and Electron launches used muted audio (`--mute-audio`, `cartRaveMuted=true`, `cartRaveVolume=0`). No commit, push, or deployment was performed.

## Frozen build and package custody

| Build | Distribution | Entry SHA-256 | CSS SHA-256 |
|---|---|---|---|
| Baseline `CHblzJ9s` | `release/dist-basket-11b/` | `81b0c29b3747028d403fe997abf1369f653c3e742dc3569e8b66a769ed32f452` | `2cb4e2fbe9d28228934367110b194a90b12134f3ec9da5cb45af07e20d8b0561` |
| Candidate `Xl4k0eBF` | `release/dist-basket-13/` | `d811a8c701f53c48b019ca5dc2ea78ffa05257fa0d7efe4d361b028193e96215` | `2cb4e2fbe9d28228934367110b194a90b12134f3ec9da5cb45af07e20d8b0561` |

Runtime build identity is git SHA `4cb4e31e`, built `2026-12-14T04:39:24.165Z`.

The Windows package is `release/CartClash-Xl4k0eBF-win32-x64/CartClash.exe`. Independent integrity checks matched the portable ZIP SHA-256 `4522fe0a9ad058aa9dd22ef91dad81784c418ca33691a2bf681207b0442b5675` and `resources/app.asar` SHA-256 `33fd344aa80292b0bc3ab1156f7bd4db1ba342f4b3649f84be0999fadb17f7a9`. All **230/230** packaged distribution files match `release/dist-basket-13/` byte-for-byte, with zero missing, extra, or mismatched files. Evidence: `shots/basket-qa-13/package-integrity.json` and `release/BASKET_PORT_13_MANIFEST.json`.

## Rendered debris: 696/696

Each collection passed **87/87** real ram, tip, loaded-fall, stripped-fall, host/guest synchronization, transform-motion, respawn, rematch, and page-error assertions. Check names reconcile exactly with `CHblzJ9s`: zero missing, additional, regressed, or failed names.

| Collection | Passed | Guest minimum sampled Y | Guest samples below Y −100 |
|---|---:|---:|---:|
| Groceries | 87/87 | −42.3932 | 0 |
| Breakfast of Champions | 87/87 | −40.6963 | 0 |
| Rave Crew | 87/87 | −9.2682 | 0 |
| Desert Loot | 87/87 | −9.2813 | 0 |
| Night Shift | 87/87 | −39.9420 | 0 |
| Clean Up | 87/87 | −43.0701 | 0 |
| Claw Machine | 87/87 | −40.0826 | 0 |
| Jackpot | 87/87 | −11.5237 | 0 |
| **Total** | **696/696** | **−43.0701 worst** | **0** |

The initial run was interrupted by browser closures during Night Shift and Clean Up. Raw failures remain in `shots/basket-qa-13/debris/`; unchanged isolated retries passed 87/87 each. Reconciled evidence: `shots/basket-qa-13/debris-summary.json`, `debris-night-shift-retry/`, and `debris-clean-up-retry/`.

## Preserved regression battery: 174/174

| Suite | Candidate | Missing / additional / regressed |
|---|---:|---:|
| Gameplay-driven cargo | 24/24 | 0 / 0 / 0 |
| Progressive fill/spill | 112/112 | 0 / 0 / 0 |
| Immediate host migration | 18/18 | 0 / 0 / 0 |
| Reconnected host migration | 20/20 | 0 / 0 / 0 |
| **Total** | **174/174** | **0 / 0 / 0** |

The first gameplay attempt missed its arranged NPC collision and is retained at `shots/basket-qa-13/gameplay-Xl4k0eBF/`; the unchanged retry passed 24/24. Machine-readable comparison: `shots/basket-qa-13/regression-174-summary.json`.

## NPC identity, selection, physics, and refills

- **NPC identity: 26/26.** Eight solo sessions produced eight distinct four-basket rosters. In each session the three NPC baskets were distinct and differed from the local basket, and every forced NPC spill emitted its assigned collection. Multiplayer server deal, late join, rematch, migration, and reconnect seat reassignment kept basket identities synchronized. Observed solo NPC coverage was seven of eight collections; this describes the sample, not a distribution guarantee. Evidence: `shots/basket-qa-13/npc-sync-summary.json`.
- **Selection and swaps: 15/15.** Pointer, keyboard, controller, reload persistence, basket swaps, and driving captures passed. Evidence: `shots/basket-qa-13/selection-Xl4k0eBF/selection-results.json`.
- **Physics: 26/26.** Stocked mass was `2.516510009765625`; stripped mass was `2.139033555984497`; physics signatures were identical across baskets. Evidence: `shots/basket-qa-13/physics-Xl4k0eBF/physics-results.json`.
- **Production refills: 48/48.** Every collection completed an initial loaded spill, real fall, production respawn to baseline cargo, and a second baseline-stage spill with no page errors. Evidence: `shots/basket-qa-13/refills-final-Xl4k0eBF/refills-results.json`.

The earlier `refills-Xl4k0eBF/` attempt launched Solo directly and then tried to click Solo again; that harness error was corrected without changing the game. The final matrix above is authoritative.

## Actual driving-camera spill visibility

All eight collections have actual rendered spill props visible from the normal driving camera after production spills. The primary captures are `shots/basket-qa-13/refills-final-Xl4k0eBF/*-second-spill-driving.png`.

The original Groceries capture was mistimed and showed a close brown surface without recognizable groceries. A targeted unchanged rerun passed 6/6 and captured earlier frames. `shots/basket-qa-13/groceries-camera-series/groceries-second-spill-driving-plus-100.png` and `-plus-200.png` show recognizable grocery props flying beside the cart, resolving the capture question rather than hiding it. Several props remain dark in the arena lighting; automated visibility is not a substitute for Wyatt's visual/feel acceptance.

## Matched performance against CHblzJ9s

**Pass.** Three 60-second four-Chrome `mixed-all` trials per build were paired by trial and launch rotation at 1920×1080 High on the same local worker. All six selected runs passed **10/10** health checks. Paired trials 1, 2, and 3 each passed every per-client performance and shader comparison; the three-trial aggregate also passed. Evidence: `shots/basket-qa-13/perf/performance-summary.json` and `compare-trial-1/`, `compare-trial-2/`, `compare-trial-3/`, and `compare-aggregate/`.

Three-trial aggregate, shown as baseline `CHblzJ9s` → candidate `Xl4k0eBF`:

| Client | Average FPS | 1% low FPS | p99 frame time (ms) | Peak JS heap (MB) | Process working set (MB) | Result |
|---|---:|---:|---:|---:|---:|---|
| p0 | 166.11 → 167.40 | 82.35 → 83.11 | 11.47 → 11.50 | 80.41 → 64.83 | 1829.10 → 1875.30 | Pass |
| p1 | 163.60 → 170.46 | 82.79 → 85.46 | 11.50 → 11.43 | 64.54 → 58.56 | 1868.63 → 1854.90 | Pass |
| p2 | 161.14 → 171.39 | 72.31 → 85.89 | 13.33 → 11.40 | 78.10 → 66.85 | 1659.87 → 1616.68 | Pass |
| p3 | 164.29 → 169.11 | 82.42 → 85.61 | 11.47 → 11.47 | 68.93 → 69.82 | 1801.39 → 1841.24 | Pass |

The preserved oracle fails an average-FPS drop greater than 10%, a 1%-low drop greater than 20%, p99 growth greater than 25% plus 2 ms, heap growth greater than 20% plus 32 MB, or working-set growth greater than 20% plus 256 MB. Gameplay shader comparisons reject additional stalls over 50/100 ms and excessive worst-stall growth; startup calls are separate. Selected baseline and candidate samples recorded zero gameplay shader calls over 50 ms, zero page errors, and zero WebGL context losses.

Retained sampling anomalies are explicit in `performance-summary.json`. The first baseline trial 2 returned all four clients to the lobby; its first retry returned an invalid trimmed p0 working set of 245.37 MB beside 1993.41 MB private memory, so the normal second retry supplies trial 2. Trial 3 retained two wrong-host attempts and one exact-1 Hz frame-sampling anomaly; the final healthy p1-host retry supplies trial 3. Excluded samples do not contribute to the aggregate.

## Packaged Windows Electron with Chrome

The smoke uses the verified portable Electron host and an isolated Chrome guest on the same frozen distribution and local worker. It covers Friends join, driving, NPC identities and assigned spills, rematch, host migration, and production spill/refill/repeated-spill behavior.

The first attempt passed all **18/18** completed checks, then timed out when the harness tried to start the rematch from Electron after authority had already migrated naturally to Chrome. That incomplete attempt remains at `shots/basket-qa-13/electron-chrome/multiplayer-results.json`; it is not counted as a rematch or migration pass.

The unchanged retry completed rematch and intentional Electron-host disconnection, passed Chrome authority/NPC transfer, preserved surviving basket identities, dealt a valid replacement for the departed host, and completed both real-fall production refills and repeated spills. It passed **38/39** checks with zero fatal or uncaught page errors. Its only failed assertion incorrectly required identical array order and numeric instance suffixes across two separately seeded grocery events. Both spills contained exactly one each of orange, milk, baguette, soup, soda, and cereal; production intentionally derives each event's model order from its unique event ID. The QA assertion now compares the normalized item multiset, not event-specific order. Both original reports are preserved.

The corrected final confirmation passed **39/39**: both runtimes reported frozen bundle `Xl4k0eBF`; Friends join, four-cart driving, NPC spill identity, rematch, deliberate host migration, driving after migration, both production refills, and the repeated baseline item set all passed. Fatal errors, simulation errors after migration, and uncaught Electron/Chrome page errors were zero. Evidence: `shots/basket-qa-13/electron-chrome-final/multiplayer-results.json`.

Same-PC loopback testing does not prove two-PC LAN/NAT behavior, physical controller hot-plug, OS Alt-Tab/audio focus, physical-phone layout, or human game feel. Those human gates remain in `PLAYTEST.md` sections A and D.

## Disposition and next owner

**No automated blocker remains in the requested frozen-build scope.** All 696 debris checks, 174 regression checks, three matched performance pairs and their aggregate, and the final 39 packaged Electron↔Chrome checks pass. QA scripts and evidence are local only; no gameplay or frozen distribution was changed, and there was no rebuild, commit, push, or deployment.

**Next owner: Wyatt / human playtest.** Two-PC LAN/NAT, physical controller hot-plug, OS Alt-Tab/audio focus, physical-phone layout, and final visual/feel acceptance remain open in `PLAYTEST.md` sections A and D. Same-PC automation cannot clear those gates.
