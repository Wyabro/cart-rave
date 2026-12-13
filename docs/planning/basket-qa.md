# BASKET-QA — Independent themed-basket regression

**State:** prepared; final integration verdict waits for Gemini's BASKET-01 implementation and a named candidate build. QA has not modified gameplay, runtime, protocol, menu, art, or deployment files.

## Ownership and handoff

- **Kimi owns:** `scripts/basket-qa.mjs`, `scripts/basketQaOracle.mjs`, `tests/baskets/basketQaOracle.test.js`, this report, the BASKET-QA section of `PLAYTEST.md`, and ignored `shots/basket-qa/` evidence.
- **Gemini owns:** all gameplay/runtime/protocol/menu files and their own unit/PartyDO tests. The browser runner consumes the public UI and diagnostics; it does not import Gemini's implementation or reuse its assertions.
- **Wyatt owns:** the final driving-camera/human-feel judgment in `PLAYTEST.md` section D.
- Run against an existing build. Do not rebuild or replace `dist/` during a baseline/candidate pair. Record every candidate bundle in the result JSON.

## Prepared coverage

| Requirement | Independent check | Current state |
|---|---|---|
| Selection persistence | Pointer changes `aria-checked` + `cartRaveCustomization.basketId`; full reload preserves both; keyboard arrows + Enter and a virtual standard gamepad d-pad + A change selection | Prepared; not run against integration |
| Multiplayer sync and late joins | Distinct saved selections in one Friends room; compare per-slot IDs on host, guest, and a client joining after the round starts | Prepared; waits for local worker + integration |
| Correct knockout collections | Host-gated spill produces a unique event; every detached item must carry the victim's collection ID on all clients; repeat after migration | Prepared; diagnostics contract below |
| Host migration and rematches | Force a decisive podium, rematch, disconnect host, verify authority transfer and unchanged per-slot selections | Prepared |
| Identical physics | Compare exact body/collider signatures for all four carts under Groceries vs Rave Crew; mass, damping, shapes, dimensions, and friction cannot differ | Prepared; physics probe required |
| Driving-camera visibility | Capture both collections from the normal driving camera at 1920×1080 High; human checks cover recognition, clipping, sight lines, animation, and respawn cleanup | Captures prepared; human verdict pending |
| Four-player performance/memory | Four isolated Chrome clients in one Friends room, all driving simultaneously for 60 s; per-client frame times, heap, long tasks, errors, and post-measurement screenshots | Runner prepared; baseline blocked by local worker startup |
| New shader stalls | First-document WebGL compile/link/getter timing; compare >50/>100 ms counts and worst stall per client | Probe and comparison prepared; four-client baseline blocked |

The focused oracle suite currently passes **15/15 tests**. These tests validate mismatch localization, mixed-collection rejection, mass/collider drift detection, performance budgets, and shader-stall attribution. They are not evidence that Gemini's runtime integration has passed.

## Frozen pre-integration baseline

Evidence: `shots/basket-qa/baseline/` (ignored local captures). Both trials used the final frozen **`TF3VuAJR`** build, four live carts (one human + three hard NPCs), Cart Rave, 1920×1080 High, RTX 4090, muted audio, and the same deterministic 60-second driving sequence. No QA rebuild occurred.

| Metric | Chrome 159 | Packaged Electron 45.7 |
|---|---:|---:|
| Average FPS | 69.87 | 159.13 |
| Median / p95 / p99 frame time | 5.7 / 11.5 / 17.2 ms | 5.7 / 11.4 / 11.5 ms |
| 1% low FPS | 1.26 | 65.12 |
| Worst frame | 1,005 ms | 85.7 ms |
| Frames >250 ms | 33 | 0 |
| JS heap start / peak / end | 52.98 / 52.98 / 40.20 MB | 53.55 / 53.55 / 71.81 MB |
| Process-tree working set before / after | 1,726.40 / 1,607.03 MB | 1,340.80 / 1,400.41 MB |
| Page errors / WebGL context losses | 0 / 0 | 0 / 0 |

Chrome's 33 gaps were almost exactly 1,000 ms and appeared on an approximately one-second cadence. Preserve this as a baseline anomaly; do not attribute it to shaders without a matching WebGL/long-task profile. This is one trial per runtime, not a statistically stable performance claim. Known local resource/telemetry console noise remains separate from uncaught page errors.

**Four-human baseline blocker:** local Wrangler could not start through the direct CLI, `npm run dev:party`, or the package bin wrapper. Each rejected normal `dev --port 8899` arguments as unknown. The four-client baseline was therefore **not captured and is not marked passed**. Once the local worker is available, run `room-perf` before judging the integrated candidate.

Reproduce the completed two-runtime baseline:

```text
node scripts/port-02b-qa.mjs perf --trials=1 --duration=60000 --out=shots/basket-qa/baseline
```

## Browser commands

```text
# UI persistence, keyboard/controller navigation, and driving-camera captures
node scripts/basket-qa.mjs selection --out=shots/basket-qa/selection

# Exact physics-signature matrix and driving-camera captures
node scripts/basket-qa.mjs physics --out=shots/basket-qa/physics

# Requires local Wrangler on 127.0.0.1:8899
node scripts/basket-qa.mjs multiplayer --out=shots/basket-qa/multiplayer
node scripts/basket-qa.mjs room-perf --duration=60000 --mixed=1 --out=shots/basket-qa/room-candidate

# After a matching pre-integration room-perf baseline exists
node scripts/basket-qa.mjs compare --baseline=shots/basket-qa/room-baseline/room-performance.json --candidate=shots/basket-qa/room-candidate/room-performance.json --out=shots/basket-qa/comparison

# Focused pure oracles
npx vitest run --project unit tests/baskets/basketQaOracle.test.js
```

Performance regression budgets are deliberately relative to the matching client: average FPS drops >10%, 1% low drops >20%, p99 grows >25% (+2 ms tolerance), peak heap grows >20% (+32 MB tolerance), or process working set grows >20% (+256 MB tolerance) fail comparison. Shader comparison rejects additional >50/>100 ms synchronous calls and a new worst stall above `max(100 ms, baseline × 1.25 + 10 ms)`. These are QA regression gates, not a promise of universal 60 fps hardware support.

## Gemini diagnostics contract

The existing UI contract already matches the runner: `.cr-customize-tab[data-tab="basket"]`, `[data-basket][role="radio"]`, `aria-checked`, and `cartRaveCustomization.basketId`. Server/client slot sync also uses `basketId`.

Add one read-only probe, gated by the existing `?diag=1` mechanism:

```js
window.__ccDiag.snapshot("baskets") === {
  carts: [
    {
      slot: 0,
      basketId: "rave-crew",
      physics: {
        body: { mass: 100, linearDamping: 0.4, angularDamping: 0.8 },
        colliders: [{ shape: "cuboid", halfExtents: [0.7, 0.5, 1.1], friction: 0.8 }]
      }
    }
  ],
  spills: [
    {
      eventId: "stable-unique-id",
      slot: 0,
      basketId: "rave-crew",
      collectionId: "rave-crew",
      items: [{ id: "dancer-0", collectionId: "rave-crew" }]
    }
  ]
}
```

The exact physics values above are illustrative; the probe must report actual Rapier values, not constants copied from this document. Keep a bounded spill history. `items` should enumerate the detached visual pieces or authored collection members sufficiently to catch a Rave Crew knockout emitting default milk/cereal assets.

Add `window.__ccDiag.control.forceBasketSpill(slot)` through the existing host+running, Friends/solo-gated dev-control path. It must invoke the real production knockout/spill route rather than constructing a fake diagnostic event. No new mutation route is needed for reads.

## Completion gate

Do not mark BASKET-QA passed until a named Gemini candidate produces: selection + physics + multiplayer reports with all checks green; a matching four-human baseline/candidate comparison; both driving-camera captures; and the human visual verdict. The current commit is test preparation and baseline evidence only.
