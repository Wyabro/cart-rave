# Cart Clash — Agent Briefing

> **GENERATED — do not hand-edit.** Regenerate: `npm run briefing` (the pre-commit hook does this on every commit; `npm run qa` only *checks* freshness, read-only).
> Generated 2026-12-13 at commit `fa669765` on `cart-clash`. If docs/STATUS.md's digested sections have changed since, `npm run briefing:check` (inside `npm run qa`) fails until this is regenerated.
> Source digest: `b4275141`

Read [AGENTS.md](../AGENTS.md) and [TASKS.md](../TASKS.md) for rules and assignments.

This browser snapshot contains historical checks. Use [PLAYTEST.md](../PLAYTEST.md) for human sessions. The dashboard is optional.

## Phase (declared — Wyatt moves the marker)

▶ Playtesting & stabilization — stabilize after Run 7; prove residuals; no auto-advance to RC

## Mission

STABILIZE-1 Browser stabilization — QA-01 will reconcile historical results with current evidence.

## Browser history · ACTIVE CARD

Local retests: SUNDIAL-COAST-1, Night Shift launchers, Red Rock Rim fins and dust, Storerooms suction drift and sign changes. Two-PC playtests owed: NET-LAG-PT-2 `[2pc]` (retest prod `22608488`; F8 both machines), SNAP-FINITE-PT-1 `[2pc]`. Deferred: SHARD-PT-2 (launch day)

Browser queue history:
- **NET-LAG-1** Friends/QP lag + rubber-band (F8 both machines) — Shipped `22608488`, Worker `02874c29`; QA green, battery 8/8, production Friends 14/14. Human NET-LAG-PT-2…
- **CLIENT-ID-AUTH-1** clientId claim hijack guard (session-token proof of ownership) — shipped `e5ca329b` Worker `c789f236`; Wyatt PASS CID-AUTH-PT-1 08-22
- **SUNDIAL-GFX-READABILITY-1** Deck and cart separation — Wyatt PASS 12-11
- **STORE-LANDMARKS-1** Storerooms — Retest sign size and suction drift.

## Do not

- Follow AGENTS.md. Wyatt controls the phase marker.
- Do not re-open closed evidence (Run 7 · NET-1 · NET-2 · NET-MIG-3 · NET-PRES-1 · NET-SD-1 · HUD-MENU-1 · CAM-1 · RC-1 A/B/C · P6 · parked NH-HIT / NH-SMOOTH), nor anything under Verified healthy / non-issues in project-state.md §5, without new evidence.
- Do not re-try the reverted host-countdown gate (`c8df8fd`) — the lever is pre-warming the room's arena programs before the countdown, not delaying the countdown.
- No silent pure-black WebGL frames as an accepted "look". Solo polish before deep multiplayer features; prefer quality-preserving perf fixes and measure before/after.

## Gates

`npm run qa` = status:size → typecheck → test → knip → briefing:check → arch:check → health:check (the chain is defined by `check` in package.json — that is the only hand-written copy). All steps are read-only; regeneration happens in the pre-commit hook, `npm run dashboard`, or `npm run refresh`. Run QA at integration and release. CI also runs a production build.
