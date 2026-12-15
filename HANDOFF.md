# Cart Clash handoff · 2026-12-14

> Historical snapshot. See [TASKS.md](TASKS.md) for current assignments and build references.

## Assignment on 14 December

Gemini Neon completed `ARENA-PERF-01` (`docs/planning/arena-perf-01.md`, candidate `release/dist-arena-perf-01/` `index-CnEQOBQW.js` SHA-256 `999c9cd5...`). Kimi owns the Night Shift ramp rerun (with throttle held per `NIGHT-RAMP-TRIAGE`) and independent QA on the five-arena + `ARENA-PERF-01` candidate. Codex pauses art and UI work until Wyatt returns. The Last Checkout is deferred. Keep all work local.

## Five-arena feedback · 14 Dec

Latest revision for new runs is `.diag-captures/five/fog-build/` (index-DPJKJ7fR). Ring mist and uniform skyline scale passed 89 focused tests and build. See horizon comparison (local `.diag-captures/five/horizons.png`).

Earlier revision `.diag-captures/five/fix-build/` (index-Ciw9KEKY) restored the outer wallpaper and made the skyline opaque. Build and 75 focused tests passed. The previous build index-CD4ZfrNn passed all 2,951 tests. Keep measurements separate by build. The local review (local `.diag-captures/five/review.html`) contains 17 High comparisons. Check movement in the game.

Wyatt approved the ring fade and skyline proportions. Preserve the current art and gameplay during the break. Review Gemini's measurements and Kimi's findings with Wyatt when Codex returns.

1. Gemini continues the active ARENA-PERF-01 task. Keep existing results by build ID. Use index-DPJKJ7fR for new baseline runs across all five arenas. Match resolution, quality, bot count, route and duration. Record median, p95 and p99 frame times over repeated runs. Investigate the largest repeatable slowdown. Build any fix separately, repeat the same checks and run full QA. Give Kimi the build ID, evidence and reproduction steps. Keep timed runs separate.
2. Kimi keeps the ramp14 rerun separate for historical comparison. For the current build, hold throttle and test both mirrored ramps from the toe, midfield and curved rear approach. Check for snags at the join and clearance under the high section. The wall-side wings are gone. Test both route vents and the single center vent at (0, 0) on host and guest. Check the 24 m/s vertical launch, landing and re-entry.
3. Check Sundial spawn roof and window flicker in motion, wave repetition, waterfront haze and ring detail. Check the Storerooms camera overlay, clearance banner and edge trim. Watch both voids during falls. Check crowd movement, moon occlusion and cistern lighting. Inspect both Red Rock river exits during falls. The La Sal mountains are unchanged.

Wyatt approved Red Rock Rim pass 3, including the La Sal study. Review .diag-captures/rim17/review.html and the Arches reference in docs/planning/arena-polish-review.md. Resume with Gemini’s measurements and Kimi’s findings. Confirm the next art priority with Wyatt.

Continue on cart-clash. Read AGENTS.md and the last rows of TASKS.md. Wyatt relays assignments to Gemini Neon and Kimi K3.1. Codex owns art, UI design and coordination. Keep work local. Preserve unrelated changes in the shared checkout. No release authorization.

## Historical basket baseline

Use release/dist-basket-perf-02/ (HLRWK3V3), not the older dist/. Its index bundle SHA-256 is f9b6e677b4344420a5d31d159c7c29913823d1c3c3e8e3f527e4250ffbd0b31d. The working tree includes uncommitted changes beyond 4cb4e31e. Preserve the candidate and build separately.

QA-05 and QA-06 have identical 174 check names and all pass. See docs/planning/basket-qa-06.md and shots/basket-qa-06/. Gemini reports the worst frame fell from 691.4 to 40.1 ms in a matched four-Chrome Groceries run. Kimi checked functionality only. Preserve the cart warmup fix. No evidence yet for eight-basket performance.

## Integration references

These are local files in this checkout. They may be missing from other clones.

1. Read .diag-captures/art-15/Integration.md before coding. Run node .diag-captures/art-15/check.cjs for the offline asset audit. Use the matched .glb and .json pairs under .diag-captures/art-13/models/. The older art/models/baskets copies lack revisions. Promote the needed assets into the game tree. Never depend on .diag-captures at runtime.
2. Open .diag-captures/art-13/viewer/index.html to compare all six new sets. Preserve the revised wrench, plain ribbed hard hat, recessed soap, lower layers and rear clearance. All six need explicit stage membership at starting and medium load. Only loaded slots spill. Keep decorative layers out of spill IDs and hide them when empty.
3. Groceries and Rave Crew are the two enabled collections. See .diag-captures/art-13/reference/review.png and pack.js for the approved height, real grocery models and matching speaker stage. The script is a visual reference only. Preserve gameplay counts. No egg label, Vinyl Junkie or selectable Empty collection.
4. Use .diag-captures/art-14/icons/ and index.html for design. Keep the existing Customize Basket tab, live 3D cart, animation, saved selection, controller navigation, Back and Done. Static images, View and Reset are prototype controls only.
5. Gemini builds the separate candidate. Kimi can prepare tests in parallel. Give one owner at a time the local server and timed benchmarks. Codex checks visual quality on the new build. Wyatt judges the driving experience. The separate two-PC Windows test remains open.
