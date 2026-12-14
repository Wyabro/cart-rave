# Cart Clash · Steam 1.0

[Scope and pass criteria](ROADMAP.md) · [Human sessions](PLAYTEST.md) · [Completed archive](docs/planning/tasks-archive.md)

## 1 · Active & Review Board

Ready means assigned on paper. The owner marks Active when work begins.
Use Blocked with a reason or Passed with a build ID and evidence. Keep one active row per owner.
Move `Passed` and superseded rows into [docs/planning/tasks-archive.md](docs/planning/tasks-archive.md) when checkpointing a completed wave.

| ID | Owner | State | Work and handoff |
|---|---|---|---|
| RAVE-ART-01 | Codex | Review | Local classicRecord-xD-iAfMB built. Added 1,800 textured fan groups at High, shaft lights and label filtering/depth bias. QA 2951/2951. After crowd loop cleanup 11/11 focused checks passed. Wyatt reviews eight pairs in .diag-captures/rave14/review.html. Kimi next after ramp QA for frame time and label flicker in motion. |
| SUNDIAL-ART-02 | Codex | Review | Local D0vM3PLF built. QA 2951/2951. Seven comparisons in .diag-captures/shore14/review.html. Ring shadow corrected, crane and city detailed, wet patches and rust added. Wyatt reviews. Kimi checks GPU cost and moving glare. |
| NIGHT-RAMP-ART | Codex | Review | Local BJHviVb8 built. QA 2951/2951. Arrows follow both banks, stripes and dashes start past the entries. Six views in .diag-captures/ramp14/review.html. Close views partly obscure arrows under the HUD. Low logged physics substep limits. Wyatt checks feel. Kimi verifies in NIGHT-RAMP-QA. |
| NIGHT-RAMP-QA | Kimi K3.1 | Active | Independently verify the local combined build in `.diag-captures/ramp14/final-build/` (index-7YL3LhND, rooftop-BJHviVb8). Repeat NIGHT-RAMP-01 on both sides. Check host and guest at normal and boost speeds. Capture Low/High approaches, stripe endpoints, wall-side arrows and HUD overlap at cart height. Report build IDs, route results, frame times and reproducible failures. Keep the build local and unchanged. |
| SUNDIAL-ART-01 | Codex | Review | Local CO_ofWfh built. QA 2951/2951. Wave displacement, support wakes and sun reflection. Wyatt reviews .diag-captures/sea14/review.html. Kimi to profile Low and High (8192 / 25088 water triangles) and check splash timing against the fixed physics plane. Low capture logged physics substep limits during concurrent QA. |
| NIGHT-ART-02 | Codex | Review | Local rooftop B49FylVB built. QA 2951/2951. Compare five views in .diag-captures/night14/pass2.html. Baked stage and vent lighting, roof runoff and glass shading. Wyatt reviews. Kimi checks performance and Low/High after Gemini's ramp integration. |
| NIGHT-ART-01 | Codex | Review | Local rooftop BfcsKanZ built. QA 2951/2951 on rerun. Five views in .diag-captures/night14/review.html. Wyatt reviews skyline, vents and stage light. Remaining material audit and GPU performance open. [Ramp brief for Gemini](docs/planning/arena-polish-review.md) ready for relay. |
| NIGHT-RAMP-01 | Gemini Neon | Review | Local prototype built (`index-CKwJWben.js`, `rooftop-BuV-iMqd.js`; `npm run qa` 294/294 specs, 2,951/2,951 tests green; typecheck/knip/briefing/arch/health ok). Added wall-side banked approach (`outerSideEntry`, `width: 8`, matching `sideEntry` smoothstep profile and world-space roof UVs) to `stageRamps` in `src/levels/rooftop.js`, sharing outer ramp vertices `(row * 2 + 1)` in the single Rapier trimesh collider for an ~240° driveable approach around each deck's ramp while keeping deck height (`3.4 m`), launcher destinations, `±36 m` roof boundary, and round rules unchanged. Replaced `outerSkirt` with inset trimesh bank guards (`entryGuard` + `outerEntryGuard`, inset `0.06 m`) eliminating baseline's `+0.046–0.123 m` convex-hull invisible ledges. Updated `getRampTravelVelocityY` and `findElevationWaypointForTarget` in `src/simulation.js` for wall-side ground grip and AI routing; `nightShiftVisuals.js` / `nightShiftMaterials.js` untouched pending Codex visual coordination (outer lane stripe & caution dashes still span seg 0–14). Live Rapier matrix (straight, diagonal, grazing, join crossings, backwards descent @ 18/27 m/s, side-by-side climb, under-deck traps): baseline West 11/20 (first fail: `diag-wall @ 18 m/s`, `FLIP/TILT 141.4°`) & East 12/20 (first fail: `diag-wall @ 18 m/s`, `FLIP/TILT 152.9°`) → prototype **West 20/20 & East 20/20**, side-by-side climbs 2/2, under-deck traps 0/6. Live Chrome High/Low captures in `.diag-captures/night-ramp-01/` (0 pageErrors, 0 asset 404s). Local only (not committed, pushed, or deployed). Next: Wyatt checks driving feel; Codex aligns outer visual stripes/chevrons; Kimi repeats routes + host/guest + Low/High after basket checks. |
| STORE-ART-02 | Codex | Review | Local BNu8xq4O built. QA 2951/2951. Shelf supports, wallpaper stains, center spotlight and shadows. Compare .diag-captures/store14/pass2.html with Pass 1. Center change is subtle. Wyatt reviews. Kimi checks frame times and quality tiers. |
| STORE-ART-01 | Codex | Review | [Six directions](docs/planning/arena-polish-review.md) and [material rule](docs/reference/art-direction.md) recorded. Local Storerooms chunk DYioMjKk built. QA 2951/2951 after permission retry. Four comparisons in .diag-captures/store14/review.html. Shelf ends, pit fade, center light and surface maps changed. Collision shapes retained. Wyatt reviews appearance. Kimi checks Low/High and frame times after basket QA. |
| ARENA-ART-REVIEW | Codex | Reviewed | [Six saved-frame reviews](docs/planning/arena-polish-review.md) complete. PORT-03B TF3VuAJR shows gray Test Arena in slot six. Checkout is Solo preview only. Kimi checks build coverage before Wyatt runs [session E](PLAYTEST.md#e--arena-polish). All play verdicts open. |
| STEAM-01 | Wyatt | Ready | Start Steamworks onboarding privately. Arrange a second Windows PC. Decide price, browser features and unlock transfer before store publication. |
| REVIEW | DeepSeek | Standby | Take a specific reproduction or design question when requested. Return findings to the owner. |

## Next

- **Active:** Kimi K3.1 is running `NIGHT-RAMP-QA` on `.diag-captures/ramp14/final-build/` (`index-7YL3LhND`, `rooftop-BJHviVb8`).
- **Committed wave:** Windows port (`PORT-01..03B`) and all eight baskets (`BASKET-03..13`, `Xl4k0eBF`) are verified and archived. `release/CartClash-Xl4k0eBF-win32-x64` and `TF3VuAJR` remain available locally for Wyatt playtests and two-PC LAN checks.
- **Pending review wave (local only):** Arena polish passes (`STORE-ART-01/02`, `NIGHT-ART-01/02`, `NIGHT-RAMP-01/ART`, `SUNDIAL-ART-01/02`, `RAVE-ART-01`) remain uncommitted pending Wyatt review and Kimi QA before checkpointing as the next wave.
- Keep Specials and Ultra optional. Resolve pickup authority before implementing Specials.

Gemini owns runtime and package files. Kimi uses a separate checkout or the recorded
browser revision for baseline tests. Keep captures local. Share the build ID with each result.
