# NIGHT-RAMP-QA — Gemini Neon triage handoff

## Verdict

**Blocked on reproducible ramp-route stalls in the assigned local build.** This is a QA handoff, not a root-cause claim or a gameplay fix.

- Build: `4cb4e31e`, built `2026-12-14T19:44:17.360Z`.
- Bundles: `index-7YL3LhND.js`, `rooftop-BJHviVb8.js`.
- Source: `.diag-captures/ramp14/final-build/`, served read-only.
- Both browser clients were hard-guarded on `round.levelId === "rooftop"`.
- Frozen bundle hashes matched before and after every recorded run.
- Canonical result: **36/80 routes passed, 0/4 side-by-side climbs passed, 12/12 under-deck guards passed**.
- Focused verification: `--route=straight` ran exactly eight cases and reproduced **0/8 passed**, with no side-by-side or under-deck checks and no overwrite of the full matrix.
- Repeat result: **32/80 routes passed**; the same **44 routes failed in both runs**. The four additional first-run failures had zero samples and are not counted as persistent failures.

## Persistent route failures

Each entry below failed for **host and guest on both West and East** in both full runs.

| Speed | Routes |
| --- | --- |
| 18 m/s | `straight`, `diagonal`, `wall-lateral`, `diag-wall`, `grazing-seam`, `join-cross-diagonal`, `backwards-descent` |
| 27 m/s | `straight`, `diagonal`, `grazing-seam`, `join-cross-diagonal` |

Total: `(7 × 2 sides × 2 roles) + (4 × 2 sides × 2 roles) = 44` persistent failures.

The simplest reproduction is `straight`: progress stopped after **4.28–4.43 m at 18 m/s** and **7.47–7.59 m at 27 m/s**, short of the required 10 m. Side-by-side climbs showed the same stall for both carts at both speeds on both sides.

## Important comparison: real keyboard input climbs

The separate real-key probe held `KeyW`, with and without `ShiftLeft`, from the West approach:

| Input | End Z | Forward speed, `|vz|` | Result |
| --- | ---: | ---: | --- |
| Normal | -18.581 m | 23.267 m/s | Climbed; no shatter or respawn |
| Boost | -22.573 m | 26.733 m/s | Climbed; no shatter or respawn |

Start Z was 30 m for both. This contrast is the primary triage lead: compare the matrix's injected initial linear velocity with the normal input/controller path at the ramp toe. Do not assume from the matrix alone that ordinary keyboard driving is blocked.

## Suggested investigation order

1. Reproduce `straight` at 18 m/s on West host; inspect linear velocity and contacts as progress stops near the toe.
2. Compare that trace with the real-key normal run, especially velocity retention and ramp contact orientation.
3. Check whether the same contact/controller difference explains diagonal, grazing, join-cross, and side-by-side failures before changing geometry.
4. Preserve the passing under-deck guards and verify both sides, host/guest, and 18/27 m/s after any fix.
5. Return the corrected local build for independent rerun; Wyatt's driving-feel review follows the physics triage.

## Visual and performance results

- Six High and six Low driving-camera captures cover West/East wall arrows, stripe endpoints, and toe approaches at 1920×1080.
- Wall arrows and toe approaches are legible without HUD occlusion on both tiers.
- The boost bar partly covers the nearest center deck stripe on both sides and tiers.
- Clean 10-second frame windows: High host/guest **175.0/174.9 fps**; Low **175.0/175.0 fps**. p95 **5.8 ms**, zero samples over 16 ms.
- **0 page errors and 0 asset 404s.** Local-only analytics/API/CORS noise is recorded separately in the JSON reports.

## Reproduction and evidence

Prerequisite: the local PartyKit worker is listening on `127.0.0.1:8899`; its preflight HTTP 400 is expected. Use native Node for the harness.

```bash
"/c/Program Files/nodejs/node.exe" scripts/night-ramp-qa.mjs --headless
"/c/Program Files/nodejs/node.exe" scripts/night-ramp-qa.mjs --route=straight --headless
"/c/Program Files/nodejs/node.exe" scripts/night-ramp-qa.mjs --drive-probe --headless
"/c/Program Files/nodejs/node.exe" scripts/night-ramp-qa.mjs --visual --preset=high
"/c/Program Files/nodejs/node.exe" scripts/night-ramp-qa.mjs --visual --preset=low
```

`--route=straight` runs only the eight West/East × host/guest × 18/27 straight cases, skips side-by-side and under-deck checks, and writes `routes-straight.json` without overwriting the full matrix. Other `--route=<name>` values may select any named route from the matrix.

The matrix exits 1 when route checks fail; inspect the JSON rather than treating that exit as a harness crash.

Valid evidence in `shots/night-ramp-qa/`:

- `routes-straight.json` — focused eight-case straight reproduction.
- `routes.json` — canonical second full matrix.
- `routes-run1.json` — first corrected full matrix.
- `real-key-drive-probe.json` — normal/boost keyboard comparison.
- `visual-high.json`, `visual-low.json` — frame times, metadata, HUD rectangles, and errors.
- `high-*.png`, `low-*.png` — reviewed driving-camera captures.

Ignore `invalid-pre-arena-guard/` and `invalid-parking/`; those preserve discarded harness-debugging runs and are not product findings.

## State and ownership

Local QA and documentation only. No gameplay files or frozen build artifacts changed; nothing pushed or deployed. **Next owner: Gemini Neon for physics/controller triage.**


## Final throttle-held rerun — Passed

The harness-only correction holds `KeyW` on the tested client(s) inside `try/finally` in `runRoute()` and `runSideBySide()`. No gameplay/runtime source or frozen build artifact changed. The initial zero-throttle failures above remain preserved as triage evidence, not current product failures.

- Frozen build unchanged: `4cb4e31e`, `index-7YL3LhND.js`, `rooftop-BJHviVb8.js`.
- Full matrix: **80/80 routes passed**, **4/4 side-by-side climbs passed**, and **12/12 under-deck guards passed** (`underDeckFailures: 0`). Maximum tilt was **16.357°**; minimum required-route progress was **5.071 m**. Host and guest each recorded **0 page errors and 0 asset 404s**; remaining console messages are known local API/CORS/analytics noise.
- Guest reconciliation at route cutoff: median **0.788 m**, p95 **1.202 m**, maximum **1.223 m**. No reconciliation threshold is approved, so this is an observation rather than a failure or a two-PC driving-feel verdict.
- Six High and six Low 1920×1080 driving-camera captures were reviewed. Wall-arrow banks and toe approaches are legible on both tiers; no new visual blocker was identified.
- Clean 10-second frame windows: High host/guest **277.3/275.7 FPS**, p95 **3.7 ms**, maximum **7.3/7.2 ms**, zero frames over 16.7 ms. Low host/guest **278.6/279.1 FPS**, p95 **3.7 ms**, maximum **7.2/10.7 ms**, zero frames over 16.7 ms.

Final evidence: `shots/night-ramp-qa/routes.json`, `visual-high.json`, `visual-low.json`, and the corresponding reviewed captures and contact sheets. Prior results are preserved with `prior` filenames and in the historical sections above.

**Next owner: Wyatt for controller/driving-feel review.** Automated QA passed locally; nothing was committed, pushed, or deployed.
