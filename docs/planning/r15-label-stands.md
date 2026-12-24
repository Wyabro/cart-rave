# R15 · Cart Rave label streaks, black stands and stage bay gaps

Playtest-02 item 15 (`docs/planning/playtest-02.md`). Kimi self-review. Local `cart-clash` merge `fcb2850d` (branch commit `95798c5a`, base `fd4b2521`). Not pushed or deployed.

## What changed for the player

- **Pale center label streaks fixed in menu orbit and driving view.** The paper label interior is now opaque with `depthWrite: true` (`opacity: 1`, canvas interior alpha `1`, narrow 5% edge feather, paper sRGB `214` to keep prior perceived brightness). Previously it rendered at `opacity: 0.72` with `depthWrite: false` on High so Reflector clip-plane/reflection streaks bled through from below and floor overlays below it (`vinylDetail`, `shadowRing`) painted over it. Quality toggles keep opacity 1 and depth write on.
- **Purple stands made black.** `shellMat`, `moatMat`, seat canvas fills and `seatMat` emissive/color, and the fascia `cladMat` backing/emissive now use neutral black/charcoal (no violet emissive or purple fills). Subtle wear/scuff texture and neon trim accents remain; crowd figures themselves were not changed (Wyatt wants concepts first).
- **Stand / stage / void gaps sealed.** Lower-bowl cheek walls now form one solid section from moat curb to mid fascia along the exact seat rake chord (+6 cm overlap, bottom below floor level) and stay strictly above the bay ramp at shared breakpoints. Replaced the old cheek that dropped to `-1.88 m` while adjacent seats rose to `+8.48 m` and crossed the steeper bay ramp. Front lip stops 2 cm before `stageBase` (2 cm below stage top, never poking through deck). Side curbs are axis-aligned parallel to stage sides (2 cm lateral clearance) instead of radially rotated boxes whose ends swung into the stage corners. Wedge margin widened `+1.8 → +2.4 m` for corner clearance.

## Owned files

`src/levels/arena.js`, `src/effects/crowd.js`, `tests/levels/classicBowl.test.js`, `tests/levels/classicRecordFloor.test.js` (rendering scope; all clean in main tree before merge; concurrent CH1-W4 dirty files untouched).

## Proof and evidence

- **Checks:** client build passed on branch and merged main; typecheck clean; full `npm run qa` `EXIT:0` on branch (default Node 24): 4,273 tests across 406 files, knip, briefing/arch/health (after worktree `skills:sync`), Classic 200, host 600 and Blue Light 9,000 replays. Re-ran after merging to `cart-clash`: build and 10 focused bowl/floor tests passed.
  - Note: two earlier QA attempts failed on timeout flakes (`cargoLoad`/`cupActing` under concurrent browser benchmarks; `netcode` stale-input timer under Node 26). Neither file was touched by this task; both passed in the isolated default-Node QA runs.
- **Label A/B:** 20-frame Chrome GPU menu attract contact sheets (`CART RAVE` label crops): before sheet has dark streaks in most tiles, after sheet has **0/20** streaks. Driving view from Solo Classic High shows clean cycle-tinted label.
- **Official driving check:** `npm run review:drive -- dist classicRecord high 20` passed (`EXIT:0`, bundle `index-CxQiDhTL.js`, 20 s all `running`, `errors: []`). `review.jpg` and `report.json` reviewed (`visualReview` set pending by tool; visually checked here). Run folder `.diag-captures/r15-label-stands/review-drive/`.
- **Performance (`arena-perf-baseline.mjs`, Cart Rave High, 1920×1080, 12 s paired runs):** before avg `13.03 ms` (p95 `20.3`, max `56.7`, calls `314`) vs after clean isolated run avg `12.11 ms` (p95 `19.6`, max `52.4`, calls `308`) — no regression. JSON in `.diag-captures/r15-label-stands/`.
- **Evidence folder:** `.diag-captures/r15-label-stands/` holds before/after label sheets, `stage-side-neg.png` (jagged void tear before → continuous black cheek wall after), `stands-outer-z.png` (black stands), `drive-view-1.png`, perf JSONs and `review-drive/`.

## Open human checks

Wyatt live review in menu attract first orbit and Solo/Friends driving view (comfort, label brightness, black stands look, stage/cheek appearance). Crowd replacement concepts remain separate and unscheduled. Independent code review open.
