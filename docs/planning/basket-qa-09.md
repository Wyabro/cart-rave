# BASKET-QA-09 — actual visible debris verification

**State: Blocked on `83NVz8ps`.** The candidate removes the baseline hidden-support shatter and the short Rave Crew hit-debris failures, but all seven themed collections retain stale guest debris across respawn and accumulate old and new physical-spill groups. The candidate scores **591/696** visible-debris assertions. The preserved regression battery is **174/174**, with no missing, additional, or regressed check names.

QA tested the supplied frozen distributions only. QA did not edit gameplay, rebuild either distribution, commit, push, or deploy.

## Frozen build custody

| Build | Distribution | Entry SHA-256 | CSS SHA-256 |
|---|---|---|---|
| Baseline `DqsfSbmH` | `release/dist-basket-09/` | `db5cf6e5e6215887eceec816722f5b3d9daef5ff7f7f869812539dee4f9804fd` | `2cb4e2fbe9d28228934367110b194a90b12134f3ec9da5cb45af07e20d8b0561` |
| Candidate `83NVz8ps` | `release/dist-basket-10/` | `f3cbe8d178586918a755f84f4c6025be3f452809c6829e72840c2fb574130955` | `2cb4e2fbe9d28228934367110b194a90b12134f3ec9da5cb45af07e20d8b0561` |

Both entries are 109,411 bytes; both CSS files are 84,121 bytes. These hashes match Gemini's BASKET-10 handoff. Machine-readable custody: `shots/basket-qa-09/build-identities.json`.

## Method: production events, rendered-mesh inspection

Each collection ran with a host and guest in one local multiplayer room. Both the host-owned and guest-owned cart were exercised through real ram, a real 500 ms tip-over, loaded fall, and stripped fall. QA arranged rigid-body poses and velocities, but production collision/fall handling owned the resulting ram, tip, spill, shatter, respawn, and rematch events. The frozen build was selected only with `--dist`.

CDP exposed the existing carts and Three.js scene. Early, middle, and late samples checked more than emitted item IDs:

- scene membership and ancestor/material visibility;
- nonzero world scale and per-item draw eligibility;
- `InstancedMesh` counts and instance matrices;
- exact loaded-stage membership, including stale or duplicate groups;
- detached-item transform motion, independently of cart-shatter motion;
- shatter origins, including mounted/hidden `cargoSupport` meshes;
- respawn and rematch cleanup, plus host/guest page errors.

Meshes below world Y `-100` did not count as draw-eligible. Loaded ram, tip, and fall motion required `spillMoved` independently. Late driving-camera screenshots accompany the raw transform snapshots. Each build has 87 assertions per collection, 696 across all eight collections.

### Commands

Native Node and Wrangler were used; the default Node wrapper was not used for Wrangler.

```bash
"C:\Program Files\nodejs\node.exe" node_modules/wrangler/bin/wrangler.js dev --port 8899
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs debris --dist=release/dist-basket-09 --out=shots/basket-qa-09/baseline-all-precise
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs debris --dist=release/dist-basket-10 --out=shots/basket-qa-09/candidate-all-final
```

Isolated baseline retries used the same command with `--collection=<collection-id>` and the retry output directories listed in `baseline-final-summary.json`.

```bash
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs gameplay-cargo --dist=release/dist-basket-10 --out=shots/basket-qa-09/gameplay-83NVz8ps
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs fill-matrix --dist=release/dist-basket-10 --out=shots/basket-qa-09/fill-83NVz8ps
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs multiplayer --dist=release/dist-basket-10 --out=shots/basket-qa-09/immediate-83NVz8ps
"C:\Program Files\nodejs\node.exe" scripts/basket-qa.mjs multiplayer --scenario=reconnected --dist=release/dist-basket-10 --out=shots/basket-qa-09/reconnected-83NVz8ps
"C:\Program Files\nodejs\node.exe" tmp/basket-qa-09-regression-summary.mjs 83NVz8ps
```

Browser suites ran sequentially. One fill-matrix attempt was externally interrupted after five checks; its log/output are preserved with `-interrupted` suffixes. The complete rerun passed all 112 checks.

## Baseline `DqsfSbmH`: 454/696

| Collection | Passed | Failed | Hidden-support visibility failures | Scale-collapse failures |
|---|---:|---:|---:|---:|
| Groceries | 62/87 | 25 | 24 | 0 |
| Breakfast of Champions | 55/87 | 32 | 24 | 8 |
| Rave Crew | 55/87 | 32 | 24 | 8 |
| Desert Loot | 59/87 | 28 | 24 | 4 |
| Night Shift | 56/87 | 31 | 25 | 8 |
| Clean Up | 55/87 | 32 | 24 | 8 |
| Claw Machine | 57/87 | 30 | 24 | 6 |
| Jackpot | 55/87 | 32 | 24 | 8 |
| **Total** | **454/696** | **242** | — | — |

Concrete Groceries death evidence: six mounted/hidden `cargoSupport` `InstancedMesh` objects became independent, visible, draw-eligible shatter parts on host and guest. Their instance counts were **11, 10, 9, 9, 10, 11**, totaling **60 support instances**. The six normal `cargo` meshes had instance count zero. This is visible geometry detached from hidden support meshes, not an item-ID-only mismatch. See `shots/basket-qa-09/baseline-all-precise/debris-results.json`, especially the stripped-fall shatter snapshots around lines 7524–7746.

Baseline ram/tip scale-collapse failures also left expected item IDs present while some rendered meshes had zero or near-zero world scale. Rave Crew's short-spill failures were therefore real rendered-debris defects.

All baseline collections completed without remaining harness failures. Five collections reconcile to `baseline-all-precise`; completed isolated retries supply Clean Up, Claw Machine, and Jackpot. Earlier partial reports and the first Jackpot retry are preserved but superseded by `shots/basket-qa-09/baseline-final-summary.json`.

## Candidate `83NVz8ps`: 591/696

| Collection | Passed | Failed | Hidden-support shatter | Stale stage membership | Draw eligibility | Respawn cleanup |
|---|---:|---:|---:|---:|---:|---:|
| Groceries | 80/87 | 7 | 0 | 0 | 7 | 0 |
| Breakfast of Champions | 73/87 | 14 | 0 | 12 | 0 | 2 |
| Rave Crew | 73/87 | 14 | 0 | 12 | 0 | 2 |
| Desert Loot | 73/87 | 14 | 0 | 12 | 0 | 2 |
| Night Shift | 73/87 | 14 | 0 | 12 | 0 | 2 |
| Clean Up | 73/87 | 14 | 0 | 12 | 0 | 2 |
| Claw Machine | 73/87 | 14 | 0 | 12 | 0 | 2 |
| Jackpot | 73/87 | 14 | 0 | 12 | 0 | 2 |
| **Total** | **591/696** | **105** | **0** | **84** | **7** | **14** |

### Candidate improvements

- Hidden-support shatter failures are **zero across all eight collections**.
- Detached-motion failures are **zero**; loaded spill motion passed independently of cart-shatter motion.
- All real ram/tip production-trigger checks passed.
- Every rematch check and all 16 host/guest page-error checks passed.
- Rave Crew's baseline scale-collapse/short-spill failures are gone; its remaining 14 failures are guest accumulation and respawn cleanup only.

### Blocker: stale guest physical-spill lifetime

Every themed collection has the same pattern: **12 stale-stage assertions plus two respawn-cleanup assertions**. On the guest, old ram/tip physical groups remain when later spills are added, so visible groups contain old + new item IDs instead of the exact current stage. Host cleanup is correct; final respawn still leaves visible guest groups; rematch clears them.

Breakfast of Champions is representative:

- After the prior ram stage, a tip expects eight items. The guest instead shows 12 groups: four old ram items plus the eight current tip items, at early, middle, and late samples.
- Loaded fall expects 12 items. The guest shows 20 groups: the previous eight plus the current 12.
- At final respawn, the host has no shatter or detached themed debris, while the guest retains those 20 groups. Rematch subsequently passes.

The captured group `cartId` values are strings on both sides of the comparisons, so a string/number mismatch is not supported as the root cause. The evidence identifies a guest physical-spill lifetime/cleanup defect; it does not prescribe an implementation fix.

### Below-arena transforms

Raw guest snapshots also show scene-attached, effectively visible debris falling far below the arena. Themed stripped-fall examples reach approximately Y `-260` to `-592`; Claw Machine tip examples reach Y `-2399.41` and `-2356.27`. These transforms were excluded from draw eligibility below Y `-100`, but they remain important lifetime/physics evidence and require investigation alongside guest cleanup. They are not additional harness errors.

### Groceries visible-count residuals

Groceries has no support-shatter, stale-stage, motion, respawn, rematch, trigger, or page-error failure. Its seven failures are exact visible-count mismatches: one host-ram guest late sample shows **5/6** visible/active instances, and six guest-ram samples show between **6 and 22** active instances where six are expected. Those samples retain earlier active pool instances rather than representing an exact current-stage count.

Authoritative candidate raw evidence and reconciliation:

- `shots/basket-qa-09/candidate-all-final/debris-results.json` — checks, transforms, mesh ancestry, instance matrices, lifecycle state, and screenshots.
- `shots/basket-qa-09/candidate-final-summary.json` — per-collection totals and below-arena examples.
- `shots/basket-qa-09/candidate-night-shift-smoke/` — independent lifecycle reproduction; the full final matrix above is authoritative.

## Preserved 174-check regression battery

| Suite | QA-08 baseline | Candidate `83NVz8ps` | Missing / additional / regressed |
|---|---:|---:|---:|
| Gameplay-driven guest cargo | 24/24 | **24/24** | 0 / 0 / 0 |
| Progressive fill/spill matrix | 112/112 | **112/112** | 0 / 0 / 0 |
| Immediate host migration | 18/18 | **18/18** | 0 / 0 / 0 |
| Reconnected host migration | 20/20 | **20/20** | 0 / 0 / 0 |
| **Total** | **174/174** | **174/174** | **0 / 0 / 0** |

The comparison matched every check name against QA-08. All candidate reports identify `83NVz8ps`. Machine-readable comparison: `shots/basket-qa-09/regression-174-summary.json`.

## Disposition and next owner

**BASKET-QA-09 remains Blocked.** The candidate is a substantial rendered-debris improvement, but the systemic themed-basket guest cleanup failure prevents acceptance. The seven Groceries visible-count residuals and below-arena transforms also remain open evidence.

**Next: Gemini Neon owns guest physical-spill lifetime/cleanup and below-arena investigation, plus reconciliation of the Groceries count residuals. Kimi reruns this matrix and the 174-check battery on a new frozen bundle.** Wyatt retains driving-camera visual, game-feel, and release acceptance; this automated matrix is not human feel approval or a two-PC production test.
