# Cart Clash — Agent Briefing

> **GENERATED — do not hand-edit.** Regenerate: `npm run briefing` (the pre-commit hook does this on every commit; `npm run qa` only *checks* freshness, read-only).
> Generated 2026-12-11 at commit `d0b4cdc1` on `cart-clash`. If docs/STATUS.md's digested sections have changed since, `npm run briefing:check` (inside `npm run qa`) fails until this is regenerated.
> Source digest: `96ac6e8d`

**Read order (every tool, cold start):** this file → [AGENTS.md](../AGENTS.md) (canonical rules + how work is executed) → [docs/STATUS.md](./STATUS.md) top sections → `npm run dashboard` for observed evidence (git/gates/captures) when you can run npm → deeper docs only as needed.

**Before you touch code:** (1) Assess and state the lane by blast radius: **Routine** proceeds after stated intent; **Standard** and **Critical** require Wyatt ack. Escalate before continuing if scope or risk grows. BRIEFING's ACTIVE CARD names the card, not the lane or permission to edit. (2) **Look up** the files you are touching in [docs/ARCHITECTURE.json](./ARCHITECTURE.json) — `Select-String -Path docs/ARCHITECTURE.json -Pattern <filename> -Context 4,12`. Never read it whole; it is ~30,000 tokens. (3) During a game card, do not commit to `tools/` · `.claude/hooks/` · `.agents/` — file it to BACKLOG instead.

## Phase (declared — Wyatt moves the marker)

▶ Playtesting & stabilization — stabilize after Run 7; prove residuals; no auto-advance to RC

## Mission

STABILIZE-1 Local QA + battery green — External playtest needs BACKLOG Block 1. Level 6 nine-zone checkout and receipt/mascot polish: `?room=soloCheckout`; Final Sale shortens reversals only. NIGHT-SHIFT-CITY-2 closed PASS 09-18 (`47ad5d80`). NIGHT-SHIFT-PICKER-1 and NIGHT-SHIFT-DETAIL-1 are implemented locally. NIGHT-SHIFT-QP-1 follows the Night Shift playtests. SNAP-FINITE-PT-1 and NET-LAG-1 wait. CG-COVERS-1 closed 09-14 (Wyatt). CAM-COMFORT-1 closed 09-14 (Wyatt, no lever). SITE-TRUST-1 closed 09-14 — prod `c58c96ff` Worker `aed9d44e-7139-4af7-92ee-1625307d7147`. SITE-TRUST-PT-1 Wyatt PASS on prod. SOFTGL-DISMISS-1 closed 09-01 — PLAY ANYWAY is one-shot per tab. SOFTGL-DISMISS-PT-1 PASS (local `?forcegpu=sw`; Wyatt authorized). RESTART-ROUND-1 closed 09-01 — RESTART-ROUND-PT-1 PASS (local Playwright; Wyatt authorized). PAUSE-SLIDER-DELAY-1 closed 09-01 — PAUSE-SLIDER-DELAY-PT-1 PASS (local Playwright; Wyatt authorized). MENU-SHORTWIN-1 closed 09-02 — short-desktop hero spacing. MENU-SHORTWIN-PT-1 PASS (local Playwright 1077×606). CG-ZIP-1 closed 09-02 — `tmp/cart-clash-crazygames.zip` 23.96 MB / 182 files. CG-ZIP-PT-1 PASS (local Playwright unzip + `lvh.me`). ONBOARD-COPY-1 closed 09-14 — prod `39010c93` Worker `0c962927-fae5-49ba-877e-19b814190ec8`. ONBOARD-COPY-PT-1 Wyatt PASS. MENU-MUSIC-FIRST-PT-1 Wyatt PASS 09-01 on prod `d16fd523`. NET-LAG-1-PT-1 PASS 09-14 (trail gone). NET-LAG-PT-2 FAIL 09-24. NET-LAG-1 shipped 09-28: `22608488`, Worker `02874c29`. Ordered input, boost-end timer ownership, and presentation-only remote hops. Smoothing/replay budgets unchanged. Full QA: 2,500/2,500 tests, all seven stages green. Full battery: 8/8, 118/118 checks (`battery-2026-09-28T06-04-20-766Z.json`, identical source before commit). Production Friends: 14/14. Live `index-dLCpaKQI.js`: 28 refs, zero missing; netcode/gameplay bytes match the build. Jev: no priorities. Rollback target: Worker `314dff9d`. Human NET-LAG-PT-2 remains open; prior build felt better, but captures 407/408 retained two hard corrections. Do not retouch Classic / Sundial / Storerooms floors. Do not reopen CART-POP-1. Stay in this phase until Wyatt advances the marker. GLITCH-TECH-1 shipped 09-18 — prod `4ab166a8` Worker `57c54d38-5a8c-4660-aa1f-4e4c2b1eb934`. VERIFY_OK `index-B5xOzF-P.js`, 28 refs, 0×404, `/installs/` + `/validate` live. GLITCH-TECH-PT-1 Wyatt PASS 12-08.

## ACTIVE CARD

Local playtests owed: SUNDIAL-GFX-READABILITY-PT-1, NIGHT-SHIFT-POLISH-PT-1, SLICKROCK-GRAYBOX-PT-1, and MENU-LOGO-SPARK-CLIP-PT-1. Two-PC playtests owed: NET-LAG-PT-2 `[2pc]` (retest prod `22608488`; F8 both machines), SNAP-FINITE-PT-1 `[2pc]`. Deferred: SHARD-PT-2 (launch day)

Assess and state the lane before editing. This heading names the card; it is **not** a lane assessment or permission to edit.

Self-directed queue (one at a time, within the declared phase):
- **NET-LAG-1** Friends/QP lag + rubber-band (F8 both machines) — Shipped `22608488`, Worker `02874c29`; QA green, battery 8/8, production Friends 14/14. Human NET-LAG-PT-2…
- **CLIENT-ID-AUTH-1** clientId claim hijack guard (session-token proof of ownership) — shipped `e5ca329b` Worker `c789f236`; Wyatt PASS CID-AUTH-PT-1 08-22
- **SUNDIAL-GFX-READABILITY-1** Sundial deck/cart separation from gameplay cameras — Implemented locally 12-10 with Wyatt ack; High/Low visual evidence and focused 26/26 green.…
- **STORE-LANDMARKS-1** Storerooms quadrant signs + suction drift — Local 12-10, Wyatt ack; High/Low green, full QA 2847/2847. STORE-LANDMARKS-PT-1 + STORE-SUCTION-DRIFT-PT-1…

## Do not

- AGENTS.md applies in full and is not summarised here — agent states Routine / Standard / Critical before editing · Standard and Critical require ack · one card at a time · `tools/` · `.claude/hooks/` · `.agents/` frozen during a game card · ship only on "ship it" · never `git add -A` · the ▶ phase marker is Wyatt's. Read it before editing; this list carries only the project-specific prohibitions below.
- Do not re-open closed evidence (Run 7 · NET-1 · NET-2 · NET-MIG-3 · NET-PRES-1 · NET-SD-1 · HUD-MENU-1 · CAM-1 · RC-1 A/B/C · P6 · parked NH-HIT / NH-SMOOTH), nor anything under Verified healthy / non-issues in project-state.md §5, without new evidence.
- Do not re-try the reverted host-countdown gate (`c8df8fd`) — the lever is pre-warming the room's arena programs before the countdown, not delaying the countdown.
- No silent pure-black WebGL frames as an accepted "look". Solo polish before deep multiplayer features; prefer quality-preserving perf fixes and measure before/after.

## Gates

`npm run qa` = status:size → typecheck → test → knip → briefing:check → arch:check → health:check (the chain is defined by `check` in package.json — that is the only hand-written copy). All steps are read-only; regeneration happens in the pre-commit hook, `npm run dashboard`, or `npm run refresh`. Report results by number. CI also runs a production build. Never claim "done" without pushing and `npm run verify:head`.
