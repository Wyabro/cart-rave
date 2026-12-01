# STATUS session log archive — 2026-09-01 to 2026-09-08

Rolled out of [docs/STATUS.md](../STATUS.md) on 2026-11-30 to stay under the 4,200-token live STATUS budget.
Entries from `2026-09-14` onward remain live in `docs/STATUS.md`.

2026-09-08 (**ONBOARD-COPY-1** ship) — prod `39010c93` Worker
`0c962927-fae5-49ba-877e-19b814190ec8`. VERIFY_OK `index-CLCGsbQj.js`
(attempt 1, 28 refs, 0×404). Live entry has `Steer with WASD. Press Space to hop.`
Owed: **ONBOARD-COPY-PT-1**. Next **CG-COVERS-1**.

2026-09-02 (**CG-ZIP-PT-1** PASS) — local Playwright on unzipped zip:
menu 1077×606, solo countdown on Sundial, Friends `SHOP5` seated two
tabs via `lvh.me` → live Worker. Next **CG-COVERS-1**.

2026-09-02 (**CG-ZIP-1** ship) — `npm run zip:cg` writes
`tmp/cart-clash-crazygames.zip` (23.96 MB / 182 files, `index.html` at
root). No SDK. Desktop-only listing. Next **CG-COVERS-1**.

2026-09-02 (**MENU-SHORTWIN-1** ship) — prod `1d40cb4e` Worker
`8ad14f71-55a1-4a83-bb60-7e7b2c1a7d94`. VERIFY_OK `index-2r3-npAj.js`
(attempt 1, 28 refs, 0×404). Live `index-CsbxUb-Y.css` has
`(width>=1025px) and (height<=640px)` `.cr-hero{padding-top:12px}`.
Next **CG-ZIP-1**.

2026-09-02 (**MENU-SHORTWIN-PT-1** PASS) — live Playwright on Vite
`:4000` at 1077×606: SETTINGS 26px above the hint bar, hint bar visible,
tagline stays. 1920×1080 unchanged. Parent closed.

2026-09-01 (**PAUSE-SLIDER-DELAY-PT-1** PASS) — local Playwright on
`npm run dev:local`: solo Esc, MUSIC / SFX / VOICE at opacity 1 on first
panel paint, reopen matches, 13/13. Wyatt authorized. Parent closed.

2026-09-01 (**RESTART-ROUND-PT-1** PASS) — local Playwright on
`npm run dev:local`: solo RD 1, pause RESTART ROUND, GO still RD 1,
clock 2:30, scores 0. Wyatt authorized. Parent closed. Do not reopen
**RD-COUNTER-1**.

2026-09-01 (**SOFTGL-DISMISS-PT-1** PASS) — local `?forcegpu=sw`: notice
on first load, gone after PLAY ANYWAY reload, back in a new context.
Wyatt authorized. Parent closed.

2026-09-01 — Wyatt: all six Crazy Games / prod-bug cards are High
(**SOFTGL-DISMISS-1** · **RESTART-ROUND-1** · **PAUSE-SLIDER-DELAY-1** ·
**MENU-SHORTWIN-1** · **CG-ZIP-1** · **CG-COVERS-1**).

2026-09-01 — Wyatt PASS **MENU-MUSIC-FIRST-PT-1** on prod `d16fd523`.
Filed **SOFTGL-DISMISS-1**, **RESTART-ROUND-1**, **PAUSE-SLIDER-DELAY-1**,
**CG-ZIP-1**, **CG-COVERS-1**. Pulled **MENU-SHORTWIN-1** forward for
CrazyGames iframe 1077×606.
