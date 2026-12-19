# GFX-07-QA closeout · December 17

Re-verification of the three ranked remainders in the [GFX-08-QA repeat audit](m4-gfx-08-qa-report.md), plus the frame-pacing handoff. Owner: DeepSeek (`REVIEW`). No source, build or task ownership changed.

[Roadmap](../../ROADMAP.md#steam-graphics-upgrade) · [Task board](../../TASKS.md)

## Result

| Finding | GFX-08 | Now (`index-DmznNlBg`) | Verdict |
|---|---|---|---|
| `CR-SHARED-01` crowd merge fallback | 20 `mergeGeometries()` errors, box fallback | 0 errors, but the authored silhouettes no longer exist in source | **Open — transferred** |
| `CR-03` Ultra center-pit ring | Ultra neutral white | Ultra renders the rim magenta | **Closed**, with a reverse residual |
| `SZ-02` Sundial mast lamp | Ultra dimmer and more orange | Ultra within 2% of High luma | **Closed**, with a hue residual |
| `PERF-01` Ultra frame pacing | single 10 s diagnostic | not re-measured (`--skip-perf`) | **Unchanged** — stays with `RAVE-PERF-02` |

Two of three visual findings close. `CR-SHARED-01` gets worse on inspection, not better: the console error was removed by deleting the art it was protecting.

## Build and method

Captured bundle: `index-DmznNlBg.js` (110,060 B, SHA-256 `96bed85e678cc47b8c391ec229e3d0f493963a25db974ea5b47ce6e24bda13f6`) and `webgpuBackend-_RzAr-_i.js` (69,993 B, SHA-256 `fee3dd234f02cd41c574316cec4736aa8a80a0d8a074f0eee7d898a7101732b6`), taken from the preserved GFX-1A candidate `.diag-captures/gfx1a/next` (built 02:32 from `55d338f8` + GFX-1A, committed as `c96cd6c5`).

That build, not HEAD, because HEAD moved during this work: `65305742` GFX-1B (optional HDR bloom on Cart Rave and Sundial) landed at 02:59 and `src/scene.js`, `src/orchestration/levelOrchestration.js`, `src/utils/debugParams.js` and `src/utils/visualHarness.js` were dirty with in-flight GFX-1B edits. A fresh build would have captured half-finished bloom work. Every number below is pinned to `DmznNlBg`.

Harness: `capture.mjs` copied from `.diag-captures/gfx08-qa/` to `.diag-captures/gfx07qa2/`, with the full delta recorded in `harness.diff` — `DIST` repointed to the frozen candidate, `OUT` to the new evidence folder, and the ready-wait timeout raised 60 s to 150 s (`RAVE-PERF-02` now parks up to 25 s of queue wait under the loading screen and Ultra play-to-running measures 28.55 s). Cameras, localStorage seed, parked carts, input procedure, Chrome 159, RTX 4090, 1920 × 1080, DPR 1 are unchanged.

Scope: 14 captures — `classicRecord` overview/label/edge/drive and `zanzibar` overview/city/drive, each on WebGL High and WebGPU Ultra. `--skip-perf`, so no frame-pacing claim and no action-frame pairs.

Runtime: 14/14 captured, 0 fatal, 0 page errors, 0 asset 404s, 0 WebGL fallbacks, every capture on the requested tier and backend. 49 console errors, all platform noise already listed in the audit: 14 local 404s, 14 `ERR_FAILED`, 14 Cloudflare RUM CORS, 7 Glitch 422s. Zero merge, pipeline, shader or UV messages.

## Measurements

Method: the rim ellipse is measured once from the **High** frame of each view and applied unchanged to Ultra, so the region of interest is identical for both backends. `MODE-01-ART` added a floor light shaft that crosses the rim, and white scores ~0 on everything below, so the primary signal is magenta excess `min(R,B) − G` rather than brightness or hue of the brightest pixels.

The GFX-08 frames from `.diag-captures/gfx08-qa/` — the original audit — were run through the same metric as a control. It has to fail there for the pass to mean anything.

### `CR-03` rim colour

Fraction of the rim annulus that is magenta (`min(R,B) − G ≥ 20` and max channel ≥ 150), Ultra over High:

| View | GFX-08 High | GFX-08 Ultra | Now High | Now Ultra | Now ratio |
|---|---:|---:|---:|---:|---:|
| overview | 0.043 | 0.003 | 0.089 | 0.227 | 255% |
| label | 0.234 | 0.000 | 0.135 | 0.216 | 160% |
| edge | 0.208 | 0.000 | 0.132 | 0.230 | 174% |

Magenta hue: GFX-08 Ultra 277.1° / 261.9° / 265.7° against High 296.8 / 301.0 / 301.1. Now Ultra 308.1° / 308.0° / 308.4° against High 296.6 / 303.2 / 301.6 — within 12° in every view.

Rule set before the numbers were read: Ultra keeps magenta at ≥ 60% of the High fraction with hue within 25°. Control fails all three views (0–6%); `DmznNlBg` passes all three (160–255%).

**Residual, opposite direction:** the High rim clips white over 21.5–22.5% of the annulus while Ultra clips only ~2%. High's display bloom blows the rim core out; Ultra keeps the magenta through the core. That is bloom headroom, not hue, and `GFX-1B` (65305742) is changing exactly that path — re-check `CR-03` against any HDR bloom promotion rather than carrying this verdict over.

### `SZ-02` Sundial mast lamp

Brightest yellow pixel inside a 30 × 50 px box on the near mast (the mast rides the swell, so the sample point moves a few pixels between runs).

| Metric | GFX-08 High | GFX-08 Ultra | Now High | Now Ultra |
|---|---:|---:|---:|---:|
| Luma | 241.7 | 202.0 | 241.8 | 236.4 |
| Green channel | 255 | 200 | 255 | 240 |
| Hue | 60.0° | 41.5° | 60.0° | 50.7° |

Rule: Ultra luma ≥ 90% of High and green ≥ 85%. Control 83.6% / 78.4% (fails); `DmznNlBg` 97.8% / 94.1% (passes). Residual: Ultra's lamp is still ~9° more orange and 7% less green than High — much smaller than before, not gone.

## `CR-SHARED-01` — the error is gone because the art is gone

The audit asked Gemini to "normalize index compatibility before merging and add a live browser assertion for zero merge errors so the fallback cannot silently replace the authored crowd." What landed instead, in `4545f908` (RAVE-PERF-02, 16 Dec), **deleted** `buildCrowdPersonGeometry()` and `buildCrowdRaverBodyGeometry()` — the sculpted figures with stance legs, hoodie torso, shoulder yoke, raised arms and a head — and substituted the two fallback boxes:

```js
// Preserve the exact boxes previously drawn after the mixed-index merges failed.
const personGeo = crowdBox(0.45, 1.35, 0.3);
const raverBodyGeo = crowdBox(0.35, 1.3, 0.25);
```

Consequences, all verifiable:

- 0 merge errors across 14 captures, against 20 across the audit's 10 Cart Rave captures — the symptom is gone.
- `tests/levels/classicBowl.test.js:156` now pins the crowd layer vertex counts to `[128, 8, 8, 16]` and asserts layers 1 and 2 match a plain `BoxGeometry` triangle-for-triangle. The fallback is the contract.
- Cart Rave overview scene triangles rose 1,341,209 → 1,582,497 between the two builds — a scene total, so other changes contribute, but the scene did not get lighter while its spectators got simpler.
- `rave-perf-02.md` describes this honestly ("Construct those exact shapes directly", "without introducing different spectator models") — the change preserved what was on screen. It did not restore what the audit flagged.

So `CR-SHARED-01` is **not closed**. Reinstating the silhouettes needs a costed triangle budget and Wyatt's sign-off, because the perf commit deliberately shed them: legs, torso, yoke, two arms and a 20-triangle head per instance across roughly 2,600 crowd instances, on both the main and mirror passes.

Next owner: Codex for the visual and budget decision, Gemini Neon if it is implemented. Until then the audit's finding text should read "silhouettes intentionally removed in 4545f908", not "merge failure".

## Not checked

Single run per view, static cameras, no motion or flicker checks, no driving-camera feel, no full room, no midrange hardware, no performance. `PERF-01` remains with `RAVE-PERF-02`, whose own row still owes the midrange repeat.

## Evidence

`.diag-captures/gfx07qa2/` — 14 PNGs, `results.json`, `metrics.json`, `baseline-gfx08-metrics.json` (control), `harness.diff`, `capture.mjs`, `metrics.mjs`. The audit's original folder is untouched.
