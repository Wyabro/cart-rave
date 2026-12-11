# Cart Clash — Backlog (open work only)

**What is this?** Every known **open** item, deduplicated — grouped by discipline, prioritized.
**Why does it exist?** So open work lives in one place instead of scattered tables.
**Who should read it?** Whoever is picking the next piece of work.
**Related:** [STATUS.md](../STATUS.md) (declared phase + focus), [ROADMAP.md](./ROADMAP.md)
(phase definitions), [completed-work.md](./completed-work.md) (shipped),
[netcode-deep-dive.md](./netcode-deep-dive.md) (hazard writeups).

### House rules (BACKLOG-GATE-1, 08-06)

The 08-06 audit found five ways this file had drifted from itself — a stale glance box, four
closed cards left as stub rows, a duplicate-subject card, a "fully drained" block that wasn't, a
row claiming "awaiting playtest" after the Work order recorded it closed. `npm run health:check`
now catches the **mechanical** subset of that (see `validateBacklogHygiene` in
[projectHealthValidation.mjs](../../tools/lib/projectHealthValidation.mjs)) — everything below is
the part a gate can't hold, which is why it's written down instead:

- **One card = one row = one source of truth.**
- **Closing a card = delete its row + write it up in [completed-work.md](./completed-work.md) +
  add its ID to the [closed do-not-reopen list](#closed--do-not-reopen-reference), same session.**
  Skip the third step and the gate goes blind for that ID forever.
- **The row deletion rides in the SAME commit as the code** (BACKLOG-GATE-3, 08-07) — not in a
  later docs sweep. Between the fix landing and the row disappearing, this file says the card is
  open, and whoever cold-starts in that window picks work that is already done. It happened twice
  in two days: SPAWN-SUNDIAL-GAP-1 shipped 08-06 in `92c44f2` under *another card's subject* and
  sat open until 08-07, and HOLE-FRICTION-COMBINE-1's row was still here while its fix and its
  PASS were both already committed. With two agents running, that window is the whole failure.
- **One card ID per code commit subject.** Two claims in one commit is how an ID lands on a diff
  that does not contain its change — `c8f65d8` advertised "bump zanzibar gap to 3.75" while
  holding only CSS and a test, so `git log --grep` answered for a fix that was somewhere else.
  The `commit-msg` hook now refuses this shape; docs commits may still name every card they close.
- **Every row carries an ID, including prose-named ones.** An ID is the only join key
  `npm run backlog:audit` has — a row named only in prose is invisible to it forever.
- **Grep the file for your subject before filing a new ID.** The gate cannot catch a duplicate
  subject under a different name — KBM-TOAST-1 shipped as a fresh card for CSS STATES-DEAD-1
  already owned.
- **Work-order blocks are order only, never state.** State lives in the row; a block claiming
  "fully drained" is prose, not a check. Blocks are **1–7 high→low** (NOW → LATER); closed
  cards leave the index the same session their row is retired — do not keep strike archaeology.
- **Notes are a brief, not an essay.** Long is fine when the card needs it; padding is not.
- **The glance box is generated — `npm run backlog`, never hand-edit it.** `health:check` fails if
  it's stale; the command fixes that in one write.
- **Run `npm run backlog:audit` at wave end.** It asks git whether an open row's own cited lever
  has already been touched under some other card's name — the one thing no markdown check can see.
  It is a report, not a gate, and deliberately not in `npm run qa`: measured precision is roughly
  one real hit per six, which is fine for a human reading ten lines and fatal for a blocking gate.

### Status at a glance

*(The Work-order Block/State table just below is hand-maintained — kept in sync by whoever closes
or reorders a card, same as before. The Department table further down is different: it's generated,
see its own marker comment, and `health:check` gates its freshness — it cannot silently drift the
way the Block table still can.)*

**Work order — high priority → low**, block by block (open cards only; closed history lives in
[completed-work.md](./completed-work.md)):

| Block | State | Next action |
|-------|-------|-------------|
| **1** — NOW (player-facing correctness) | 🟡 active | **NET-LAG-PT-2** · **SNAP-FINITE-PT-1** (`NIGHT-SHIFT-QP-1` landed locally 12-08) |
| **2** — PRE-SHIP (before public post) | 🟡 active | **SUNDIAL-GFX-READABILITY-1** — implemented locally 12-10; **SUNDIAL-GFX-READABILITY-PT-1** owed |
| **3** — WYATT LANE (blocked on you) | ✅ drained | 08-17 **TRUST-1** · **LEADERBOARD-1** cut from V2 |
| **4** — PERF RESIDUAL (measure-first) | 🟡 queued | **PERF-CLASSIC-IGPU-1** CLOSED 08-18 · WARM-SOLO-1 · NET-PERF-1 / NET-PERF-3 (`PERF-WATCH-1` landed locally 12-08) |
| **5** — SWEEP (cheap Lows) | 🟡 queued | MOTION-A11Y-1 |
| **6** — LAUNCH DAY | ⏳ waiting | **SHARD-PT-2** — 5th concurrent human → `quickplay2` |
| **7** — LATER (post-launch / parked) | 🧊 parked | **DEEPSEC-2** · BRAND-1 · Tech Debt · taste-gated Design · AQ-RING-CLEAR-1 |

**Department tables — how much open work is where** (🟢 = shippable, everything else needs work):

<!-- BEGIN GENERATED counts — npm run backlog. Do not hand-edit. -->
| Department | Open | High | Medium | Low |
|---|---:|---:|---:|---:|
| [Engineering](#engineering) | 9 | 2 | 3 | 3 (+1 partial) |
| [Art](#art) | 38 | 7 | 23 | 8 |
| [Design / Gameplay](#design--gameplay) | 1 | 1 | 0 | 0 |
| 🟢 [Playtest owed](#playtest-owed) | 33 | 20 | 10 | 3 |
| [Tech Debt](#tech-debt) | 12 | 0 | 3 | 9 |

**93 open rows total.**
<!-- END GENERATED counts -->

*(This box is generated by `npm run backlog` — BACKLOG-GATE-1, 08-06 — and cannot drift again by
construction; edit the department tables below and regenerate, never this block by hand.)*
Everything in **Playtest owed** has landed — those rows wait on deployment or Wyatt's eyes, not
more engineering. Open owed checks: **SHARD-PT-2** (launch day). Closed PASS history lives only in
[completed-work.md](./completed-work.md).

---

Priorities: **Critical** = blocks Version 2 · **High** = should land before V2 ·
**Medium** = V2-window polish · **Low** = post-launch / opportunistic.

Completed rows are **not** kept here — move them to [completed-work.md](./completed-work.md).

**Playtest console seed:** when a shipped change still needs a human check, put
`Owed: Wyatt playtest — ID — one-line check` in the Notes cell (or STATUS active-queue status).
**Write the check for the person doing it, not for the agent that shipped it.** The console
renders the headline as the goal and each `<br>N.` segment as a numbered step, verbatim and
untruncated — so a card is exactly as clear as its Notes cell. Name what to look at and what
would count as wrong, in the words a player would use; keep file paths, function names and
commit hashes out of the steps and in the surrounding prose where they belong. If a card is
owed on a row whose Notes are an engineering writeup (STATUS open issues, say), put the
checklist on its **Playtest owed** row — the console prefers whichever row actually has steps.
`npm run dashboard` / `npm run playtest:console` rebuilds `.diag-captures/playtest-console.html`
from those phrases. Remove or rewrite to `Wyatt playtest PASS` when closed.
`health:check` fails `PLAYTEST_STEPLESS` (owed, no `<br>N.` steps) and
`PLAYTEST_PARENT_UNSEEDED` (a STATUS ✅ CLOSED row still says playtest is owed, but no
covering Playtest-owed card exists). Chat or STATUS "Playtest owed:" prose is not a seed.
**One issue per card — a card id is one thing Wyatt can pass or fail on its own.** Do not seed a
whole ship as a single multi-step card. MAIN-1's residual retest (08-04) put four separate fixes,
a regression sweep, a look judgement and a hitch hunt on **one** id, so a mixed result had nowhere
to go: it came back as an overall PASS carrying *"3 pass, but the toast is drawn under the boost
bar"* — a real defect (now **HUD-TOAST-Z-1**) riding inside a green verdict, invisible to the
tally and to every later regeneration. **Wyatt asked for this explicitly on 08-05:** he does not
want to pass most of a card while a few things inside it are broken. So a wave that ships four
fixes seeds **four cards**, one per fix, each with its own steps and its own verdict; shared setup
belongs in the card context or PREFLIGHT, not copied into each. Numbered `<br>N.` steps are the
sub-steps of **one** check (get here → do this → look at that), never a list of unrelated checks —
if two steps could disagree about PASS/FAIL, they are two cards.
The console sorts **solo-checkable cards first, two-machine cards last**. Rig is guessed from
the row text (`two clients`, `both machines`, `non-host`, …) and defaults to solo; tag the
Item cell `[solo]`/`[1pc]` or `[2pc]` to override the guess. Tag any row whose *steps* mention a
second client but whose *evidence* is single-machine — otherwise it sinks to the bottom unread.

**Do not re-add a closed ID without new evidence.** The full list (100+ IDs) moved out of the
way — it's an agent grep-target, not something a human needs to read top to bottom — see
[Closed / do-not-reopen reference](#closed--do-not-reopen-reference) at the very end of this file.

**Absorbed into another card, not closed on their own** (do not re-add as standalone rows):
**ART-MAT-1** → CART-MODEL-1 (closed 08-09) · **ONBOARD-1** → ONBOARD-SLIDES-1.

**Pre-ship 07-19 rows** tagged *(pre-ship 07-19)* are parked polish — pick up when Wyatt
names them; they do not auto-queue over STATUS.

**Pre-ship batch (07-31, Wyatt-named):** rows tagged `[pre-ship]` are **in scope before
ship** — not parked. Wyatt asked they all land pre-ship; priority still ranks order inside
that set.

**SHIP-1 tiers (07-20):** pre-ship ordering now lives in [SHIP-1.md](./SHIP-1.md).
Rows tagged `[SHIP-1 A–E]` are pre-ship, drained tier by tier; untagged rows default to
post-launch unless Wyatt pulls them forward.

---

## Work order (2026-08-16 — high → low)

**This index is order only** — card content stays in the department tables below (one card = one
row = one source of truth). Pick from the top open block; one card at a time; plan → ack per wave.
When a card closes: **delete its line here** the same session its department row is retired to
[completed-work.md](./completed-work.md). Do not leave closed archaeology in this index.

**How to read blocks:** 1 is what agents should start next; 3 is Wyatt-only; 6 waits for launch
traffic; 7 is post-launch or parked. Priority ranks *inside* a block too (top first).

**Block 1 — NOW (player-facing correctness / High).** Playtest blockers; do not start an external playtest until this block drains. One card at a time, top first. Wyatt 09-01: all six Crazy Games / prod-bug cards are High.
Landed 09-01 — **SOFTGL-DISMISS-1** (software-GL modal one-shot per tab session); **SOFTGL-DISMISS-PT-1** PASS (local `?forcegpu=sw`, Wyatt authorized).
Landed 09-01 — **RESTART-ROUND-1** (pause RESTART ROUND replays RD n); **RESTART-ROUND-PT-1** PASS (local Playwright 13/13, Wyatt authorized).
Landed 09-01 — **PAUSE-SLIDER-DELAY-1** (pause AUDIO sliders on first panel paint); **PAUSE-SLIDER-DELAY-PT-1** PASS (local Playwright 13/13, Wyatt authorized). Parent closed.
Landed 09-02 — **MENU-SHORTWIN-1** (short-desktop hero spacing; SETTINGS above hint bar at 1077×606); **MENU-SHORTWIN-PT-1** PASS (local Playwright on Vite :4000, 1077×606 slack +26 px).
Landed 09-02 — **CG-ZIP-1** (`npm run zip:cg` → `tmp/cart-clash-crazygames.zip`, 23.96 MB / 182 files; zip is gitignored). **CG-ZIP-PT-1** PASS (local Playwright on unzip + `lvh.me`; Wyatt delegated).
Landed 09-14 — **SITE-TRUST-1** (privacy, terms, contact, Leave Feedback under Controls, branded 404); **SITE-TRUST-PT-1** PASS (prod `c58c96ff`, Wyatt authorized).
1. **NET-LAG-1** — Friends/QP lag + rubber-band (F8 both machines; measure first). Wave 1 trail PASS; residual lag open (Wyatt note 09-14: non-host lag drags experience, looks amateur).
2. **RAM-ARREST-1** — silent non-host rams on solver-arrested contact (agent active; **SNAP-FINITE-PT-1** FAIL 09-14).
Landed 09-08 — **ONBOARD-COPY-1** (HOW TO PLAY AISLE 1+2 body matches live input mode); **ONBOARD-COPY-PT-1** PASS (prod `39010c93`).
Landed 08-23 — **ONBOARD-WEBP-1** (HOW TO PLAY WebP loops on canvas decoder); Wyatt PASS **ONBOARD-WEBP-PT-1**.
Landed 08-21 — **FRIENDS-ROTATE-1** (Friends rematch rotates arenas); Wyatt PASS **FRIENDS-ROTATE-PT-1**.
Landed 08-20 — **ONBOARD-JUMP-1** (HOW TO PLAY matches jump+boost); Wyatt PASS **ONBOARD-JUMP-PT-1**.
Landed 08-21 — **SHARE-CARD-1** (OG share card 1200×630 arena lockup); Wyatt PASS **SHARE-CARD-PT-1**.

**Block 2 — PRE-SHIP (should land before the public post).** 08-16 audit Mediums, top first.
1. **STORE-LANDMARKS-1** — pulled forward by Wyatt 12-10; Storerooms quadrant signs + inward suction drift implemented locally with Wyatt ack; **STORE-LANDMARKS-PT-1** and **STORE-SUCTION-DRIFT-PT-1** owed.
2. **SUNDIAL-GFX-READABILITY-1** — pulled forward by Wyatt 12-10; floor freeze lifted for this card only; implemented locally with Wyatt ack; **SUNDIAL-GFX-READABILITY-PT-1** owed.
Landed 08-18 — **CUSTOMIZE-SPAM-1** (Customize spam remount); Wyatt PASS 08-18.
Landed 08-16 — **SD-SCORE-STALE-1** (SD podium scores + stats missed the final point); Wyatt PASS 08-16.
Landed 08-16 — **THOST-CEILING-1** (host-clock `tHost` window); Wyatt PASS 08-16 (snap gaps).
Landed 08-16 — **ZOMBIE-HOST-PICK-1** (platform-dead ids skipped on host-away / host-repair); Wyatt PASS 08-16.
Landed 08-16 — **GAMEPAD-FREEZE-1** (held gamepad input resets on blur / tab-hide); Wyatt PASS 08-16.
Landed 08-16 — **NPC-ABORT-BURST-1** (unsafe NPC charge-abort hard-cancels); Wyatt PASS 08-17.
Landed 08-17 — **REMOTE-INPUT-STALE-1** (host zeros stale remote input after apply-silence); Wyatt PASS 08-17.
Landed 08-16 — **COUNTDOWN-HOST-STAMP-1** (skip host countdown stamp while host clock unlocked); Wyatt PASS 08-17.
Landed 08-17 — **FRIENDS-LOBBY-ORDER-1** (CHECKOUT LINE humans first, connect order); Wyatt PASS 08-17.
Landed 08-17 — **KO-CENTER-RING-1** (drop center doomed ring; keep edge pulse); Wyatt PASS 08-17.
Landed 08-17 — **CUSTOMIZE-SVG-FLASH-1** (DONE/apply does not paint legacy SVG); Wyatt PASS 08-17.
Landed 08-17 — **SD-SPECTATOR-CHARGE-1** (gate ram-boost charge for SD spectators); Wyatt PASS 08-17.

**Block 3 — WYATT LANE.**
✅ drained 08-17 — **TRUST-1** · **LEADERBOARD-1** cut from V2 (Wyatt). **CG-COVERS-1** is High in Block 1 (Wyatt art, still you).

**Block 4 — PERF RESIDUAL (measure-first / instrument; not a reopen of PERF-PASS-1).**
Landed 08-18 — **WARM-CLASSIC-JUICE-1** (Classic join overlay freeze); Wyatt PASS 08-18.
Closed 08-18 — **PERF-CLASSIC-IGPU-1** (wave B instrument; cap-372 names the gap: render ≈ 90% of vis).
1. **WARM-SOLO-1** — only on real weak-GPU telemetry.
2. **NET-PERF-1** residual / **NET-PERF-3** — rewind-replay / alloc only. New rubber-band evidence is **NET-LAG-1** (Block 1).

**Block 5 — SWEEP (cheap Lows; one commit each).** Quiet-window picks; browser-gated items need you in-game.
Landed 08-17 — **CART-HUE-RED-1** (red-end snap `0xff2233`); Wyatt PASS 08-17.
Landed 08-17 — **CART-HUE-CUBES-1** (Cubes faces stay in the selected neon family); Wyatt PASS 08-17.
Landed 08-17 — **SPILL-RAM-CREDIT-1** (spill credit is a real spill, not a ram); Wyatt PASS 08-17.
1. **MOTION-A11Y-1** — needs definition of done first (which motions, how much).
Closed 08-20 — **PLAYREADY-RESET-FLAKE-1** (playReady-reset test load-tolerant; still proves reset).
Closed 08-18 — **COUNTDOWN-LEAK-1** (pin test; BUNDLE-1 Lever D teardown already covered the leak).
Landed 08-18 — **PODIUM-DOUBLE-CREDIT-1** (host podium stats wait for validated echo).
Landed 08-18 — **SPILL-DOUBLE-VFX-1** (non-host tip spill dedupe).
Landed 08-18 — **RD-COUNTER-1** (RD latches on running startedAtMs).
Landed 08-18 — **SPECTATOR-ANNOUNCER-1** (stop in-flight PA on every podium).
Landed 08-18 — **KEYUP-STUCK-1** (keyup over INPUT still releases hold).
Landed 08-17 — **MIG-KO-DROP-1** (mid-round fall force-flushes on queue).

**Block 6 — LAUNCH DAY (cannot close before the public post).**
- **SHARD-PT-2** — 5th concurrent Quickplay human overflows to `quickplay2` instead of "couldn't join". Rig-proven 5/5; prefer analytics (`quickplay_shard_assigned` with `hops > 0` or non-default shard). Not a FAIL for lack of five people before launch day.

**Block 7 — LATER (post-launch / parked / do not pick now).**
- **DEEPSEC-2** — parked DeepSec residuals (token rotate + DO limiters). DEEPSEC-1 + PT-1 closed 08-15.
- **BRAND-1** — domain / rebrand ceremony (frozen until ship).
- Trigger-gated: **SHADOW-HAZARD-SEAM-1** (next arena) · **AQ-RING-CLEAR-1** (reserve if autoQuality still demotes).
- Structure debt after multiplayer is proven: **DIR-1** · **LATE-BIND-1** · **COMPOSER-ORDER-1** · **GLTF-1** · **DUAL-1** · **TOOL-1** · **BACKLOG-GATE-2** · **PARTY-SERIALIZE-1**.
- Taste-gated Design: *(none open — `CLUTCH-SLOMO-1` closed PASS 12-08)*.

---
## Engineering

Rows follow work-order rank: High (Block 1) → Medium (Block 2, then Wyatt-blocked, then perf) → Low (Block 5). Do not pick a lower row while a higher one is open.

| Pri | Item | Notes |
|-----|------|-------|
| High | NET-LAG-1 — Friends/QP lag + rubber-band before playtest | **Shipped 09-28: `22608488`, Worker `02874c29-953d-49de-9989-2581dfcb4a1e`.** Ordered input, host boost-end timer ownership, and presentation-only remote hops. No smoothing or replay-budget change. Full QA 2,500/2,500; complete battery 8/8, 118/118 checks (`battery-2026-09-28T06-04-20-766Z.json`, same source before commit); production Friends 14/14. Live `index-dLCpaKQI.js`: 28 refs, zero missing; netcode/gameplay bytes match the build. **NET-LAG-PT-2** remains open; automation does not prove two-PC feel. |
| High | RAM-ARREST-1 — silent ram on solver-arrested qualified contact | **Filed 09-14 from SNAP-FINITE-PT-1 FAIL** (silent non-host rams ~50%, no SFX). Lever: presentation fallback from pre-step closing when live post-collision reads ~0 (`simulation.js` `applyRammingImpulse` + `ramKnockbackForClosing` + `fireRamContactPresentation`). Physics (`pendingRam`), combo tier, host tail stay live-gated (AI-1). Tests: `tests/effects/optimisticLocalHitFx.test.js` +3. Retest: **SNAP-FINITE-PT-1** `[2pc]` + F8 both machines (owed — no F8 rig this wave). |
| ~~Medium~~ | ~~PERF-CLASSIC-IGPU-1 — Classic holds ~30 fps on Intel UHD after rsm 0.7~~ | ~~**Filed 08-18 from cap-371.** Friends Classic 33.8 fps vs Sundial 51–55; fewer draws (285 vs 310), +316k tris, +7.5 ms vis / +11.5 ms cpu. GPU wait almost same (unacc 7.3 vs 6.3). Wave B instrument: F8 `loopRound.visRenderMeanMs` / `visSyncMeanMs` / `visFxMeanMs` / `visHudMeanMs` / `visOtherMeanMs`. Do not ship `recordbody` until a clean cell. Do not reopen **PERF-PASS-1**. Wyatt sign-off on any look change.~~ **CLOSED 08-18 (wave B).** cap-372 names the gap: **render ≈ 90% of vis** — `visRenderMeanMs` 9.09 of `visMeanMs` 10.09; sync 0.41 / fx 0.13 / hud 0.40 / other 0.05 ≈ 1.0 ms total. Round `meanMs` 20.98 (fps 47.67), `pass: false`. The `recordbody` render lever is gated on a clean cell, not sync/fx/hud. Do not reopen **PERF-PASS-1**. A Classic render-path lever, if pursued, is a separate card. |
| Medium | WARM-SOLO-1 — solo post-`carts-ready` stall (WARM-IGPU-1 residual) | Laptop A cap-206 (**solo**) took a 6.4s longtask ~1.9s after `carts-ready`, inside the countdown. WARM-IGPU-1's Lever A does **not** cover it: arena rotation is quickplay-only, and solo's flyover warm already runs inside `ensureSessionCartsReady`. Proxy evidence says the residual is driver-side first-draw cost (a 13.1s menu-warm frame carried only 235ms of attributed span time), so raising budgets will not help. Candidate mechanism worth checking first: scene content added *after* the warm pass (CSS2D nametags, cargo bays — CARGO-RACE-1's self-heal adds 18–30 meshes per cart, announcer/VFX) introduces new materials whose programs link at the first live countdown draw. **Work only on real telemetry** (`warmupSettle` / longframe spans from a weak-GPU playtester), never on speculation — no iGPU hardware available to reproduce. |
| Medium | PARTY-SERIALIZE-1 — `structuredClone` → flat serializer in `party/index.ts` | Only after profiling shows it matters. |
| 🟡 Partial | NET-PERF-1 — reconcile rewind-replay cost | Caps shipped; residual if retest still rubber-bands. |
| Low | MOTION-A11Y-1 — `prefers-reduced-motion` doesn't actually reduce any motion | **Filed 08-05, spun out of TIER-DEFAULT-1's lever 4.** The OS accessibility flag was, until TIER-DEFAULT-1 closed, silently forcing the graphics quality tier to Low (cap-287/288: the same Intel box booted Low with Windows animations on and Medium with them off). TIER-DEFAULT-1 fixed the *tier* side (reduced-motion now demotes one rung inside `defaultTierForCaps()` — [gpuCaps.js](../../src/utils/gpuCaps.js) — instead of hard-pinning Low), but that was always an interim: reduced-motion should reduce **motion**, not graphics fidelity. Nothing currently reads the flag for motion at all. Candidates once picked up: attract-camera spin/drift, cart-impact screen shake, KO/win screen flash, any continuous idle animation loop. Needs a definition-of-done pass (which motions, how much) before it's a code card. |
| Low | NET-PERF-3 — p2p per-message buffer copy | Only batch if F8 shows alloc pressure after NET-PERF-1. |
| Low | AQ-RING-CLEAR-1 — autoQuality clear sample ring on every window eval | **Reserve only** if Wave 2 entry grace still demotes on retest. Comment in autoQuality.js already notes the ring can poison up to 3 windows. Own commit if needed; not in main batch path. Moved out of Playtest owed 08-14 (not a human check). |


## Art

| Pri | Item | Notes |
|-----|------|-------|
| Medium | NIGHT-SHIFT-DECK-LIGHT-1 — deck shading response, moon discipline, coping practicals | **Implemented locally 12-10, uncommitted (unacked).** The deck's only legible feature at the gameplay camera was a uniform square lattice: the roof's `normalMap` was the generic 256² surface tiled 6×6, so membrane courses, welds, patches, gutters and the drift ring authored in `sampleNightShiftRoofDeck` never survived to the frame, and the roof had no light source of its own. Fix: `buildRoofDeckTextures` now derives a 512² normal map from the deck's own height field (~14cm/texel) so welds read as grooves and battens stand proud; the tiled micro normal is deleted. Baked perimeter string-light band + stage LED wash + stage-footprint/parapet occlusion go into the deck albedo (0 draw calls, 0 triangles); four coping `PointLight`s provide the physical warm pools (`rooftop.js`, High/Med only); `STAGE_BOUNCE_INTENSITY`/`_DISTANCE` are now single-sourced because the reactive per-frame pass rewrote intensity behind the constructor. Moon: `fullMoonGain` 1.32 → 0.75, aureole/wideGlow cut, tint cooled — the disc no longer clipped to white (chase `max` 255 → 132) and the player surface, not the sky, is the focal point. Evidence: `shots/night-shift-deck-light/{before,after}-{wide,chase}.png`, `shots/perf-{base,deck-light}.json`. QA 277 files / 2,811 tests green; draws and triangles unchanged (4,304 / 8,323,816 both arms). Playtest owed: **NIGHT-SHIFT-DECK-LIGHT-PT-1**. Residual: mid-bay deck still reads even from a flat chase camera — the pools sit at the coping, so a mid-deck work-lamp pair is the next lever if it still reads flat. |
| Medium | SUNDIAL-GFX-READABILITY-1 — deck/cart separation from gameplay cameras | **Implemented locally 12-10 with Wyatt ack; not deployed. The Sundial-floor freeze was lifted for this card only.** Goal: keep the golden-hour octagon but replace the “neon outline over a black void” read with clear deck/cart separation at normal play distance. **Levers:** (1) sparse amber emissive radial guides, broken arcs and panel-seam light leaks, not painted grime; (2) split the hologram into dim structural rings, selective glyph highlights and a smaller hot core; (3) selective amber practical/edge lights on booths, bollards and masts, never an outline on everything. Low keeps the same guide placement plus a simplified ring, blade and core. **Capture contract:** real-GPU 1280×720 before/after pairs on High and Low, `--require-gpu --t 1000`, saved as `shots/sundial-readability/{before,after}-{wide,chase}-{high,low}.png`. Wide: `npm run shoot -- --shot sundial --cam "0,17,32,0,1.2,0" --require-gpu --t 1000 --out <out>`; chase: same with `--cam "0,2.4,26,0,1.4,0"`. Low uses `--url "http://127.0.0.1:5173/?preset=low&level=zanzibar&"` because shoot has no preset flag. **Acceptance:** deck guides and the kill edge remain legible in all four after shots; in the High wide fixed center ROI (`x=500,y=120,w=300,h=220`), near-white pixels (all RGB ≥250) fall ≥30% while the ring and blade remain readable; intended-region differences exceed the ~1.2% same-phase construction-noise floor and the amplified diff shows no global exposure lift; zero pure-black accepted frames; no new post pass or Low dynamic lights; report draw/triangle deltas and re-scope if either rises >5%. Seed **SUNDIAL-GFX-READABILITY-PT-1** after implementation for a High/Low solo cart-readability check. **Implemented:** 32 diagonal-lane dashes in one static merged mesh on both tiers, positioned clear of High's raised conduits; smaller warm hologram core/spark with quieter additive layers and unchanged KO multiplier; bollard foot rings and booth light side returns inside existing instanced draws. **Evidence:** `shots/sundial-readability/`, real-GPU High/Low captures at `t=1000`; review-baseline diffs 4.93% / 6.41% / 2.27% / 2.15% against the ~1.2% construction-noise floor; fixed-ROI near-white pixels 300 → 5 High and 120 → 0 Low; blackframes 60-frame PASS, maxFullRun 0; focused 26/26 + typecheck green. Baseline is the 12-08 visual review; the only later Sundial source delta was verified JSDoc-only, so this is not represented as a fresh same-HEAD baseline. Authored geometry delta: +1 static mesh, +1,632 triangles, no new dynamic light or post pass. **Do not:** change exposure, fog, sun/disc angles, camera, octagon/podium shape, cart shadows or physics; no pink/cyan; do not reopen closed Sundial cards. |
| Medium | SUNDIAL-SHADOW-1 — gnomon shadow derived from the blade and the key | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 8. The decal was a fixed `PlaneGeometry(2.8, 19.7)` — no map, flat 0.22 opacity, hard rectangular ends, `polygonOffsetFactor -1` with no units, starting 1.2 m clear of the podium and stopping 1.3 m short of the rim. Now derived: `computeSundialShadowExtent` takes the blade tip (`GNOMON_TIP_Y` 6.75 m) over `tan(atan2(SUN_HEIGHT 14, SUN_KEY_DISTANCE 80))` = 9.93°, so the true shadow is 38.6 m and the 31.7 m apothem clips it; the strip starts 0.35 m off the podium base, widens 0.85 m → 3.7 m, and fades to nothing at the rim via a new alpha envelope. Bias/renderOrder now match the contact blobs (-4/-32, renderOrder -2). **Measured: it is photometrically inert** — a 0.26-opacity ablation moved 0.70% of the frame against a ~1.2% construction-noise floor, and a white fully-opaque probe proved the strip renders, so this is item 34's deck-value ruling (plate median 2.6/255), not a geometry bug. A shadow that reads here has to be drawn in amber emissive line-work — new device, Wyatt's call. **SUNDIAL-CENTER-PT-1** owed. |
| Medium | SUNDIAL-HOLO-GLITCH-1 — the projection never failed | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 22d. Every temporal term in the hologram was a pure sine, which is why it read as a glass sculpture rather than a projection. `sundialHoloGlitch(timeMs)` hashes 1.1 s buckets (never `Math.random()`, so a pinned `--t` phase still reproduces) and opens a 0.05 s collapse at 9% of them — roughly a three-frame dropout every 12 s, during which band/core/dial go to 15% and the beam to 40%, and the slip multiplies ×6 so the image jumps as it fails. High only, matching the build (Low has no projector and no instability). **Captured:** `--t 2220` (inside a window) vs `--t 2400` (steady) at the podium camera = `pctDiff>2 11.5%`, visible collapse. **SUNDIAL-CENTER-PT-1** owed. |
| Medium | SUNDIAL-HOLO-REGISTER-1 — inner band duplicated the outer band's callsigns | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 24, the last fully open item in the audit. The inner band was `holoBandMat.map.clone()`, so `SUNDIAL`/`SOL-07`/`AZIMUTH`/`GNOMON`/`SYNC` ran past the camera twice 0.7 m apart at a 3.5× stretch. New `buildHoloTelemetryTexture()` is its own register — ephemeris index, tide trace and table, numeric ruler, per-row readings — at 1024×128 for a 9.74 m × 0.7 m band (105 px/m across, 183 px/m up vs 105 × 366 for the 256-tall clone), anisotropy 8. The outer band still says who the station is; the inner one now reads out what it measures. **SUNDIAL-CENTER-PT-1** owed. |
| Medium | STORE-LANDMARKS-1 — Storerooms quadrant navigation and suction direction | **Implemented locally 12-10 with Wyatt ack; not committed or deployed.** Four weathered, double-sided department landmarks (RECEIVING 01, RETURNS 02, OVERSTOCK 03, CLEARANCE 04) hang above the outer corner approaches and face the arena centre, giving each otherwise identical quadrant a persistent identity. One interleaved, non-additive particle system drifts inward on the exact square suction footprint; signs stay on every tier and only mote density follows `dustMul`. No colliders, force changes, floor edits, lighting changes, or new dependencies. Real-GPU High overview/chase and Low overview captures: `shots/store-landmarks-{after,chase,low}.png`; focused Storerooms tests 44/44 and typecheck green. Full QA reached 2841/2846: two Cart Rave assertions, two `beatClock.js` architecture-taxonomy assertions, and one Windows temp-cleanup EPERM; knip separately hit a Node array-buffer allocation failure. Briefing/architecture freshness, health, and diff checks green. Owed: **STORE-LANDMARKS-PT-1** + **STORE-SUCTION-DRIFT-PT-1**. |
| Medium | STOREROOMS-WETFLOOR-1 — the wet-floor story was untold and floating | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 10, the last untouched art item on the Storerooms. Three defects in one 40-line block: (1) stains were placed at a hardcoded `y = 0.018` while `getFloorSurfaceY(gx, gz)` was called on the line above and thrown away as a null test — the (−15, 24) stain sits at Chebyshev 5.00 m from the (−20, 20) void, inside the 4.25–5.30 m chamfer where the carpet is at −0.157, so it floated 0.175 m with its 3.2 m quad overhanging the hole; (2) the material was `MeshBasicMaterial`, and wetness is a ROUGHNESS phenomenon, so the one thing the element is about was structurally unrepresentable; (3) no tide line, and no sign. Now: `getWetStainPlacements()` samples the real surface, the material is `MeshStandardMaterial` with an inverted roughnessMap (0.34 wet core against the carpet's 0.98, so the troffers throw a moving sheen), a 256² albedo with a hard mineral tide line, and a fallen dirty A-frame (`buildWetFloorSignGeometry`, print authored, laid over 10° short of flat and re-seated so it rests at y≈0) beside the (26, −6) stain. Visual only — no collider, so physics is unchanged. **STOREROOMS-FLOOR-PT-1** owed. |
| Medium | STOREROOMS-EDGE-1 — the kill edge had no edge condition | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 15, both halves. The carpet ran to the chamfer lip and terminated against black at the perimeter and at all four void mouths — the one line that kills players was a texture that simply ended. `buildFloorSlabEdgeGeometry()` now carries an exposed 0.12 m slab section (4 perimeter + 16 void-mouth faces, world UVs at 2 m, inset 0.02 m so nothing is coplanar with the pit cliff) with a dark carpet-backing line along its top: the floor finally has thickness at the commit point. Plus `getHoleApproachScuff` measured distance with `Math.hypot` — a CIRCULAR ring around a SQUARE void, hugging the corners and bowing ~2.2 m off every face midpoint — and it now uses `distToSquareHole` (the same L∞ metric as the floor, collider and suction band), with the applied weight raised 0.12 → 0.3 (`1 − 0.3 × ring` ≈ 25% at the peak) so the approach band renders at all. Captures at cart height show the slab line along the far lip. **STOREROOMS-FLOOR-PT-1** owed. |
| Low | STOREROOMS-IBL-NOTE-1 — the inert IBL scale claimed to be live | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 12, comment only. `carpetEnvScale = 0.08` and its "minimal IBL" comment claimed a clamp that three discards (it overwrites `envMapIntensity` with `scene.environmentIntensity` whenever `envMap` is null, and this material owns none). The audit's fix — clamp the level to 0.2–0.3 — was **reversed by measurement** and must not be re-applied (`config.js:604-606`: the fluorescent fill IS the neutral probe; cutting it more than halved aisle luminance). Both facts are now in the code so the next pass does not "fix" the wrong one. No PT. |
| Medium | RAVE-FLOOR-READABILITY-1 — vinyl playfield scale and booth orientation | **Implemented locally 12-10 with Wyatt ack; visual only, not deployed.** Adds 24 segmented pink/cyan EQ inlays and 12 booth-roster approach ticks in one merged mesh, plus 14 faint non-additive traffic scuffs. No colliders, impulses, lights, config keys, or gameplay changes. Real-GPU High capture: `.diag-captures/rave-floor-pass/classic-high-after.png`; focused Cart Rave tests 16/16. Full QA reached 2,836/2,837 tests, blocked by the unrelated `claudeHooks.test.js` Windows temp-directory EPERM cleanup. Playtest: **RAVE-FLOOR-READABILITY-PT-1**. |
| Medium | RAVE-SILHOUETTE-1 — 0.30 m of open air inside the arena's own edge | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 29. `reflectorYOffset` was `visualRecordTopY + config.record.surface.concentricRings.yOffset + 0.001` — a *groove* height (`0.3, "meters above floor top"`) read as a floor-plane height. The mirror therefore sat at world −0.019 while the 0.28 m slab's top landed at −0.32: 0.30 m of open air inside the arena's outer silhouette, and from any camera below the play plane (fall/KO, spectator orbit) the `FrontSide`-only Reflector vanishes and only the slab's underside showed. The slab is now 0.58 m with its centre at −0.31, so the top face lands on the plane at −0.02 and the underside stays at the old −0.60. Every decorative offset (mirror, label, grooves, spindle ring, race tracks, EQ inlays) is measured from the surface itself, so nothing else moved. Physics plane y=0 untouched. **RAVE-FLOOR-PT-1** owed. |
| Medium | RAVE-WORLDWEAR-1 — the floor wear rotated with the floor | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 10. The 14 traffic scuff arcs were parented to `recordMesh`, which spins at `rotationSpeedRadPerSec 0.35` — the marks crawled out from under the carts that made them at 8.8 cm/s, so a one-off event became a moving smear. The wear is now its own group added to the SCENE at the record's height, and its radii are anchored to the two neon race tracks (14.2 / 22.6 m) instead of a 10.4 + 3.05 m ladder. Added, in the same merged vertex-coloured mesh (one draw call, no new materials): 6 spilled-drink rings inside the inner track, 3 damp patches hugging the outer rim, 4 gaffer strips where cable was taped and lifted. **RAVE-FLOOR-PT-1** owed. |
| Medium | RAVE-STAGE-NEON-1 — the stage was the one lit thing in the room that never moved | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 6 remainder. `stageFrameMat` was the last neon-family material missing `toneMapped: false` while every laser and the LED wall bypass ACES. The three neon bars were thickened to 0.16 m but still opaque `NormalBlending` in no pulse list: they are now additive, carry `userData.baseOpacity`, and pulse on the beat. The 9 DJ-booth EQ bars each take a per-bar material clone with a 52 ms lag so the meter sweeps once per beat instead of flashing as one block. **RAVE-FLOOR-PT-1** owed. |
| Medium | RAVE-BEAT-1 — nothing in the arena was tempo-locked | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 20. A grep of the whole tree found no `beat`/`tempo` symbol: the crowd bounced on a free-running 0.207 Hz sine, the stage ran its own sines and the booth neon a third, so the room read as "lit" rather than "playing". New `src/utils/beatClock.js` (128 BPM, `beatAt`/`beatPhase`/`beatPulse`/`offbeatPulse`, pure and allocation-free) is now the single clock: crowd bounce, stage EQ bars, LED wordmark, spectrum strip and the six-can chase all run on it, with per-instance/per-bar phase lags carrying the old offsets. Amplitudes and palette unchanged. **RAVE-FLOOR-PT-1** owed. |
| Low | RAVE-TEXEL-1 — truss plate cells were stretched ~50:1 | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit items 11/12. Booth metal maps shipped long ago, but every consumer inherited one shared `repeat.set(2, 2)` while the truss is built from unit boxes scaled to real size — a 0.18 m leg face 6.2 m tall drew two plate cells across 0.18 m and two across 6.2 m, bolts below a pixel. The truss now has its own cloned map/normal/roughness at `repeat (0.36, 12.4)`, i.e. 0.5 m plate cells within 30% of square. A per-instance UV scale would need per-instance geometry; braces and legs differ in length, so one clone set is the honest ceiling here. Residual: the other five booth-metal consumers keep the shared repeat. |
| Low | RAVE-PIT-ALBEDO-1 — 40 m of pit structure in one flat purple | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 13. The ribs, ring beams and pipe runs had normal + roughness maps and no colour of their own, in front of a wall that has an authored depth gradient. They now carry their own clones of the plated-steel albedo (ribs 0.6 × 5, beams 28 × 0.8, pipes 1.6 × 7 — one canvas, three tilings) plus a vertical value gradient baked into the merged geometry by the new `bakeVerticalValueGradient` (`0x6a5a92` at the mouth → `0x120d1e` 40 m down). Material colours lightened so the map multiplies rather than crushes the authored purple. **RAVE-FLOOR-PT-1** owed. |
| Low | RAVE-MASTS-1 — 12 lattice masts read as flat dark bars | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 17. The lattice conversion shipped but `mastMat` stayed `0x201d30 / metalness 0.78 / roughness 0.42` with no maps, next to a booth truss carrying a full plated-steel stack. It now takes cloned `map`/`roughnessMap` from the module's own bowl-surface set at `repeat (1, 26.36)` — 0.161 m plates, derived from the 0.645 m lattice face and 17 m mast height — with colour, metalness and roughness untouched. No normal map exists in that set, so none was invented. |
| Low | RAVE-AUDIT-DOC-1 — the Cart Rave audit was working from stale paths and numbers | **Implemented locally 12-10 with Wyatt ack.** `docs/planning/art-audit-cart-rave.md` cited `src/arena.js` and a monolithic `src/effects.js`, both gone, and a dozen numbers that had moved. Added a verified status table (16 closed / 14 partial / 2 open), re-pointed the file links, and listed the corrected figures: pit depth 600 m → 69.6 m, sky beam base 33.2 → 50.35, cladding radii → 73/100/124 m, platter roughness 0.12 → 0.3 + map, label wordmark → arc text bold 34 px at r 196. No PT. |
| High | NIGHT-SHIFT-PRACTICALS-1 — the deck's own lights were wrong, floating, frozen and absent on Low | **Implemented locally 12-10 with Wyatt ack; not deployed.** The four coping practicals hung at `y 1.1` with **nothing modelled there** (nearest fixture is a festoon 4.2 m outboard, 2.5 m up), and at 1.1 m with decay 2 an intensity of 40 delivered `40/1.1² = 33.1` against the key's 3.35 — a ~10× hotter disc than the sun, disagreeing with the permanent pools baked into the deck albedo. They now sit on the festoon ring anchors (radius 37.24, y 3.5) at intensity 12, breathe with `koT` in the same pass as the stage bounces and the festoons (they used to be frozen at 40 forever), and survive Low at 60% — `skyExtras` is the Classic SKY rig's flag, and using it here deleted both stage washes *and* all four practicals, i.e. the entire authored playfield rig, on the touch-device default tier. `cityUplight` (42 at y −28, 28 m under the deck, N·L ≤ 0 above it, 0.6% of key at the edge) is deleted rather than moved: no centre-anchored point light lights a 72 m square's fascia. **NIGHT-SHIFT-LOOK-PT-1** owed. |
| High | NIGHT-SHIFT-BEAM-GRADE-1 — the searchlights were the darkest thing in the skyline | **Implemented locally 12-10 with Wyatt ack; not deployed.** `SEARCHLIGHT_FRAGMENT` was one of only two shaders in the file missing `#include <colorspace_fragment>` (the sky and sprawl have it), so the linear cyan from `setColorAt` was displayed as sRGB — 0.036/0.687/0.791 instead of 0.21/0.85/0.91, ~57% dark — while every `MeshBasicMaterial` neighbour converted correctly. Added to the searchlight, AC updraft, stage LED and club wash shaders. Fog added by restructuring (`fog_pars_vertex`/`fog_vertex`/`fog_pars_fragment` + `material.fog`); stock `fog_fragment` is unusable under `AdditiveBlending` — it mixes toward `fogColor` and *adds* a haze slab where the beam is — so the fragment scales RGB by transmittance and leaves the 0.24 alpha envelope untouched. GLSL cannot compile under vitest: verified statically (include nesting depth, brace balance, `USE_FOG`/`FOG_EXP2` in both prefixes, uniforms merged). |
| High | NIGHT-SHIFT-METRO-1 — the consist tore in half every 16 s, behind a parapet | **Implemented locally 12-10 with Wyatt ack; not deployed.** The span modulo was applied per *part*, so a 49.66 m consist on a 452 m span at 28 m/s existed as two 3-car fragments for 11% of every 16.1 s cycle. Now one wrapped head per train per direction, parts derived from it with no second modulo (nose-to-tail span constant to 1.3e-5 m across a 28 s sweep), and the wrap window uses the last pier at ±213 instead of the deck edge at ±232, so a consist never runs past its support (212.95 m measured). Parapet top dropped +1.825 → +1.42, anchored on the deck so its visible top stays put — the window band had 9 mm of clearance and read as ~6 px at 105 m; it now shows the full window plus 0.44 m of body. |
| Medium | NIGHT-SHIFT-SKYLINE-WINDOWS-1 — the 360° city was one glowing strip per building | **Implemented locally 12-10 with Wyatt ack; not deployed.** A single 0.42 m window band at `roofY − 1.35` on all four faces meant buildings read as solid masses with a lit cap edge, and ≥25% of the batch was self-occluded. Now 4 rows at 3.1 m pitch, and only the faces whose normal dots positive against building→origin: 576 → 1152 instances. Two placement items: the spire's upper collar was **100% buried** inside the generic antenna pedestal (3.6 m collar inside a 5.24 m pedestal spanning +0…+3.52) and is now a 6.9 m cap 0.83 m proud per side; and `getBuildingClearTopY`'s non-landmark branch was raised 2.8 → 3.5 for the `roofY + 3.5` penthouse. **Premise corrected:** replaying the selection over the real plan showed no selected anchor lands on a core-mid penthouse — all four sit on crowns or landmarks clearing their hardware by ≥1.4 m, so zero anchors moved with this seed; the embed was latent, not live. |
| Medium | NIGHT-SHIFT-CITY-GROUNDING-1 — traffic floated and the depth cue was inverted | **Implemented locally 12-10 with Wyatt ack; not deployed.** Street glints sat at `y −93.45` with a 0.32 m box over a pavement top of −93.97 — a 0.36 m hover — and their material was `fog: false`, so a car 262 m away was as bright as one at 46 m while the skyline behind it was 8% fogged. Both traffic and the skyline strobes now take fog (1.2% at 95 m, 18.9% at 398 m, shifting toward the haze colour — haze-limited, not 1/d², is what an emissive sphere's brightness actually is). |
| Medium | NIGHT-SHIFT-LOW-BUDGET-1 — Low paid full price for meshes it never drew | **Implemented locally 12-10 with Wyatt ack; not deployed.** `applyQualityTier` hides strobes/searchlights/traffic on Low but `update` gated only on `reducedMotion`, so ~194 matrices were composed and a 12.4 KB `instanceMatrix` re-uploaded every frame (~745 KB/s) for meshes three.js skips. The tier is now held in the closure and `update` early-returns. Also removed the `frustumCulled = false` overrides on all three batches (plus `partyMotes`): bounds are now computed once — an exact envelope sphere for traffic (±185 m grid, ±213 m metro) and anchor-centroid + 155 m reach for the beams. |
| Medium | NIGHT-SHIFT-PLINTH-1 — the largest vertical surfaces on the play surface had no albedo | **Implemented locally 12-10 with Wyatt ack; not deployed.** `utility` painted the two 12 × 2.8 m plinth walls and every ramp side profile as flat `0x1d293b` with only metal-streak roughness, next to neighbours carrying full triplets — and the palette already contained a `masonry` brick-bond generator that nothing instantiated. `buildSurfaceTextures("masonry")` is now a real source, cool-tinted through `0x93a2b8`, on a 6 m tile (`repeat 2 × 0.47`, square in metres). Ramp end caps kept ExtrudeGeometry's **raw-metre** UVs, so a 19 × 3.4 m wall tiled at 0.50 × 0.33 m while the plinth 4 m away tiled at 6.0 × 0.93 m — a 12× mismatch across one corner; rewritten in 6 m tile units. Course-pitch parity too: `highRoof` 2.2 × 1.4 → **1 × 1** and the spawn deck 1.4 × 0.85 → **7/12 × 5/12**, both now landing the same 12 m / 1.5 m-course tile as the roof bake (the spawn deck's old repeat was 17.6% anisotropic on the one surface carts spawn on). |
| Low | NIGHT-SHIFT-SLAB-EDGE-1 — the slab's faces sampled the whole plan-view bake | **Implemented locally 12-10 with Wyatt ack; not deployed.** The main roof is 72 m square and 0.6 m thick; every face sampled UV 0..1 of the 512² plan bake — 141 mm per texel across against 1.17 mm up, a **120:1** smear of 1.5 m courses into the fascia band you look along with a cart on the lip. The roof box now carries per-face materials (BoxGeometry order +X, −X, +Y, −Y, +Z, −Z): the top keeps the bake, the sides and underside take the tiled roof surface at a 5 m tile. Also deleted the dead `materials.beacon` entry — an emissive palette entry referenced nowhere, contradicting the instanced beacon the mast actually builds. |
| High | SLICKROCK-HAZARDS-1 — the whole hazard block was unclassified | **Implemented locally 12-10 with Wyatt ack; not deployed.** `setLevelHazards` only keeps a hazard object carrying `squareHoles`, `isOctagon` or `isSquareArena`; Slickrock's elliptical cap publishes none of them, so `arenaHalf: 27` was never classified and every rim consumer was unreachable — bot keep-out never ran and **nitro never aborted at the lip**. Added an `isRoundArena` branch (radius test instead of Chebyshev) used by `isNpcNearHazardEdge` and `boostSegmentExitsBackrooms`. **Premise corrected:** the audit also said the `wall: true` cactus zones never bounce — they should not. `tests/physics/wallKeepOutBounce.test.js` pins that surface levels STEER around solid props (`applyCircularKeepOutAvoidance`) and that `computeWallKeepOutBounce` returns null for a zone published with a `sampleDriveSurface`; the fallback failed that test and was reverted with a comment so nobody re-adds it. **SLICKROCK-PLAY-PT-1** owed. |
| High | SLICKROCK-SPAWN-1 — every cart spawned 3.75–5.02 m in mid-air | **Implemented locally 12-10 with Wyatt ack; not deployed.** `CONFIG.cart.spawnHeight` is one global 5.025 m built for a flat floor, but Slickrock's spawn ring is a *circle* on a 33 × 29 m *ellipse*: at r 21 the cap is at y 1.273 on +X and y 0.000 on +Z, so carts dropped 3.75 m (8.6 m/s) and 5.02 m (9.9 m/s) onto a 7° shoulder at round start and on every respawn. New `sampleLevelFloorY(x, z)` in simulation.js exposes the active drive surface; the spawner adds half the cart height on top when a level publishes one, and keeps the global constant everywhere else. |
| High | SLICKROCK-PROMOTE-1 — the arena could not be loaded by its own id | **Implemented locally 12-10 with Wyatt ack; not deployed.** It was reachable only by aliasing the `testArena` slot under a dev-only room flag, so `?level=slickrockDivide` fell through `resolveLevelId` to Classic Record, the two dev rooms could not coexist, and a production build had no path at all. Added the `LEVEL_IMPORTERS` key and a catalog entry with **`quickplay: false`** (registered and loadable, deliberately out of rotation — the unlock path is a product decision, not an accident), unified the loader-key union in levelManager, and — the part that mattered — widened the orchestration gate so `applyLoadedLevelSideEffects` stops overwriting the level's own grade: it was replacing fog `0xb6cee0 @ 0.0018` with the rave void `0x040112 @ 0.0065` over a 700 m canyon and dropping exposure **0.62 → 0.40 (−35%)**, one frame after the level set both. |
| High | SLICKROCK-FAR-BUDGET-1 — a third of the authored far field was past the camera's far plane | **Implemented locally 12-10 with Wyatt ack; not deployed.** The gameplay camera is `far 600`, and 10 of the 11 "layered horizon" mesas sit at **609–756 m** — entirely clipped, with the lone survivor bisected by the plane; the `desertProfile` rows at 668–1320 m are dead, ~25% of the `farEastRim` grid never rasterises yet is uploaded and vertex-shaded every frame, and the horizon "melt" `smoothstep(700, 1500, dist)` **can never execute** (`dist ≤ 600`), so its per-fragment cost multiplied by zero on every rock, basin, alpine and river fragment. Re-budgeted inside 560 m and the melt moved to a band that happens. |
| Medium | SLICKROCK-SKIN-ALIGN-1 — the rock skin was 3.75° out of phase with the shelf it skins | **Implemented locally 12-10 with Wyatt ack; not deployed.** The skin runs 3 columns per cap vertex and used `i * 2π/ringSize`, which is a constant `0.5 × 2π/48 = 3.75°` short of the cap vertex's own azimuth — **2.16 m of arc at the rim**. Every angular field in the skin (flutes, meso relief, upper/lower erosion cuts, joints) was rotated against the coarse shelf it erodes, which is what made ledge breaks fail to follow the rock. Now derived from `(floor(i/3) + 0.5) * 2π/rimCount`. |
| Medium | SLICKROCK-READ-1 — three dialled-below-threshold numbers on the pan | **Implemented locally 12-10 with Wyatt ack; not deployed.** Tire-wear lane map landed at **2.6% albedo** (~2 luma on a 0.76 pan) because the polish term peaks at 0.66, not 1.0; the pan's macro normal relief was cut to **26%** on every cap fragment (`nY *= 0.26`) while the cliff runs 125%; and micro detail faded at 48 m on a **66 m** pan while the fetch still ran unconditionally to 600 m. Wear retargeted, attenuation confined to the micro term, fade extended to the pan diagonal. |
| Medium | SLICKROCK-GROUND-CAST-1 — nothing on the level cast a shadow | **Implemented locally 12-10 with Wyatt ack; not deployed.** Slickrock is the only arena with shadow maps enabled, and `makeInstanced` set neither `castShadow` nor `receiveShadow` — only `floor` and `butteCliff` did, so ~300 boulders, ~120 juniper lobes, trunks and posts landed ungrounded under a 2.12 sun while the contact-blob cluster covered cacti only. Two flags; the shadow map is static, so it costs one bake. |
| Medium | SLICKROCK-HORIZON-LUMA-1 — aerial perspective was inverted at the horizon | **Implemented locally 12-10 with Wyatt ack; not deployed.** `rimColors` Rec.709 luma *rises* with radius (0.575 at 292 m → **0.641 at 370 m**) while haze over that span adds only +0.03, so the far crest was the brightest band on the skyline. Re-ordered monotone-decreasing in the same palette family. |
| Medium | SLICKROCK-PROP-SCALE-1 — five props authored at the wrong size | **Implemented locally 12-10 with Wyatt ack; not deployed.** Highline webbing was a *horizontal* plank (0.17 m broad face) → **0.2 px** from the pan, so the walker stood on a line that never resolved; birds were **6.48 m** across against the 1.9 m their own comment documents (3.4×); 38 road posts at 0.12 m were **0.58 px**; raft crews and the six-piece wake were **1–3 px** at 145–350 m; the sun disc was **1.78°** against the real 0.53° and summed to a cyan disc (B/R 1.51). |
| Medium | SLICKROCK-ROAD-1 — 5,460 m² of the river road was one flat colour | **Implemented locally 12-10 with Wyatt ack; not deployed.** The road is 4.2 × 1,300 m through the bare `material()` helper — no `weather()` pass, so no map and no in-shader aerial (it kept `scene.fog` while the rock either side used the aerial), and its built `roadUvs` were never sampled. Its centre line was a 1-px WebGL line, which can only flicker. |
| Low | SLICKROCK-CLOCK-1 — the cactus wobble mixed two clocks; jumpers froze pre-launch | **Implemented locally 12-10 with Wyatt ack; not deployed.** `handleContact` stamped `hitAt` from the physics clock while `update` sampled the render clock, and `Math.max(0, …)` then froze the wobble for the whole host-clock offset — invisible in solo, silently wrong under netcode. Also: BASE jumpers hung rigid in mid-air for **1.8 s** before launch (always, at `t = 0`), five `computeBoundingSphere()` calls ran per frame for props 200–800 m away, and cacti rendered **25% taller than their collider** (~0.47 m of pass-through). |
| Low | MENU-LOGO-SPARK-CLIP-1 — click sparks disappear at the canvas edge | Local fix fades whole shards before they touch the edge. Visual confirmation is queued as **MENU-LOGO-SPARK-CLIP-PT-1**. |

## Audio

| Pri | Item | Notes |
|-----|------|-------|
**AUDIO-RAM-IMPACT-1 closed 08-21 — Wyatt PT PASS on prod `67778a9f`**
(`crashVolumeFloor` 0.45 + curve ×1.0, plus soft contact taps for sub-minSpeed
touches). Full writeup in completed-work.md.

## Design / Gameplay

| Pri | Item | Notes |
|-----|------|-------|
| High | NIGHT-SHIFT-CENTER-ROUTE-1 — center-bay obstacle and route budget | **Planned 12-10 (Wyatt's scope pick: look pass + play pass, two cards). Plan only — not acked, no source.** Problem: **NIGHT-SHIFT-STAGE-CLEAR-1** (12-01) removed six deck obstacles for lane clarity and nothing replaced them, so Night Shift's center is the emptiest of the four arenas — a 24m×27m bay with four decals and no cover, no sightline break, and one shape (stage ramps at x=±23) doing all the work. Levers, in order: (1) restore **two** collision-readable obstacles that are not ramp-shaped (offset the pair off the z=0 fight axis so the SIDE A↔B ram lane stays open — the reason STAGE-CLEAR-1 landed); (2) give the four center marks ownership value so the ring is worth fighting over rather than decoration; (3) audit the vent-launcher route set against the new obstacles so AI pathing keeps its ramps (bots already climb vents + ramps per POLISH-1). Do **not** reuse the six removed props wholesale, and do not narrow the z=0 corridor that CP-playtests cleared. Acceptance: no KO lane narrower than the cart at any point, AI finishes a solo round with ≥1 ramp and ≥1 vent route, and center-bay contact events rise versus the 12-01 baseline. Playtest seeded after: **NIGHT-SHIFT-CENTER-ROUTE-PT-1**. |

## Playtest owed

Stuff that shipped and still needs your eyes on **production**
(https://cart-rave.wyabro.workers.dev — hard-refresh first).
**Exception:** cards marked *pushed but not yet deployed* are **not on prod** — use `npm run
dev`, or ship first.
Console: `npm run dashboard` → playtest console. Mark closed by rewriting Notes to
`Wyatt playtest PASS — …` (drop the `Owed:` line), delete the row the same session, and write
the PASS into [completed-work.md](./completed-work.md).
Deferred rows need two machines or launch-day traffic. Closed PASS archaeology lives only in
completed-work — do not restack it here.

| Pri | Item | Notes |
|-----|------|-------|
| Medium | RED-ROCK-MUSIC-PT-1 — Canyon music | **Owed: Wyatt playtest — RED-ROCK-MUSIC-PT-1 — Check both opening tracks.** Local build.<br>1. Start Red Rock Rim in Solo. Listen to the music and sound effects.<br>2. Return to the menu and enter the arena again. Check that the other song starts at a similar volume. |
| High | RED-ROCK-RIM-PT-1 — Arena selection | **Owed: Wyatt playtest — RED-ROCK-RIM-PT-1 — Check the fifth arena.** Local build.<br>1. Complete one Night Shift round with real unlocks enabled.<br>2. Reload and select Red Rock Rim in Solo and Friends. Check the title and cactus sound. |
| High | RED-ROCK-QP-PT-1 — Quickplay rotation | **Owed: Wyatt playtest — RED-ROCK-QP-PT-1 — Check rematches.** Local build.<br>1. Finish Night Shift in Quickplay.<br>2. Check that both players enter Red Rock Rim and the next rematch loads Cart Rave. |
| Medium | CHECKOUT-SHADOW-PT-1 — Corner shadows | **Owed: Wyatt playtest — CHECKOUT-SHADOW-PT-1 — Check the deck corners.** Local build.<br>1. Open `?room=soloCheckout` and drive toward a corner.<br>2. Check that the shadow stays under the cart until it leaves the deck. |
| High | JOIN-STORAGE-PT-1 — Join with site storage unavailable | **Owed: Wyatt playtest — JOIN-STORAGE-PT-1 — Quickplay should still join when the browser denies persistent site storage.** Local build, not deployed.<br>1. Open local Quickplay in a browser session configured to block persistent site storage.<br>2. Join a room. PASS if the lobby accepts you with a generated PLAYER name instead of hanging or showing an error. |
| High | ONBOARD-PLAY-PT-1 — LET'S ROLL starts Solo `[solo]` | **Owed: Wyatt playtest — ONBOARD-PLAY-PT-1 — the completed tutorial should lead directly into one Solo round.** Local build, not deployed.<br>1. Open the local game with fresh site data, choose HOW TO PLAY, and use NEXT through all eight pages. Confirm no round starts while paging.<br>2. Click LET'S ROLL. PASS if Solo loading and the countdown begin without another menu click, and only one round starts.<br>3. After returning to the menu, reopen HOW TO PLAY and choose MENU. It should close the tutorial without starting a round. |
| High | ARENA-FORMS-PT-1 - Read the remade arena models | **Owed: Wyatt playtest - ARENA-FORMS-PT-1 - Judge the new silhouettes in Solo.** Local previews.<br>1. In Cart Rave and The Storerooms, look at the speaker stacks and furniture pile from cart height.<br>2. In Sundial Station and Night Shift, check the booth roofs and their rooftop landmarks.<br>3. In Slickrock Divide and The Last Checkout, check the rock profiles and compare the bag mouths and register in the opening flyover. |
| High | CHECKOUT-FINALE-PT-1 - Bagging drops and Final Sale | **Owed: Wyatt playtest - CHECKOUT-FINALE-PT-1 - Read the checkout hazards from cart height.** Local Solo preview.<br>1. Open ?room=soloCheckout and find each corner by its grocery print.<br>2. Drop through a bag mouth and look for the paper puff, chirp, and receipt entry.<br>3. In the final 30 seconds, watch one lane reverse more often without exceeding its earlier speed. Try getting clear sideways. |
| High | CHECKOUT-REGISTER-PT-1 - Reversal warning | **Owed: Wyatt playtest - CHECKOUT-REGISTER-PT-1 - Read the belt reversal while driving.** Local Solo preview.<br>1. Open ?room=soloCheckout. Listen for the register bell and watch for amber lights on the two inbound lanes.<br>2. Verify the lights run toward the drops and the arrows flip as those lanes turn outbound.<br>3. In the final 30 seconds, check that the register reads FINAL SALE and the bell rings more often. |
| High | CHECKOUT-GRAYBOX-PT-1 - Belt carry and floor contact | **Owed: Wyatt playtest - CHECKOUT-GRAYBOX-PT-1 - Check that the belts carry a stopped cart and the stationary floor stays steady.** Local Solo preview.<br>1. Park at the scanner or on an island and watch for bouncing or rocking.<br>2. Stop with your cart facing across an inbound belt and let it carry you toward the scanner.<br>3. Drive sideways off an outbound belt onto a packing island and check that the transition feels smooth. |
| High | SLICKROCK-LIFE-PT-1 - Birds and canyon folk | **Owed: Wyatt playtest - SLICKROCK-LIFE-PT-1 - Judge the ambient life in offline Solo.** Local dev only.<br>1. Open ?room=soloSlickrock and watch the sky over the canyon for a minute. Hawks and ravens should read as birds in flight at that distance — a clean winged shape, not a spiky dark blob.<br>2. Check a bird that passes in front of the canyon wall: it should still read as a bird, not a hole cut in the rock.<br>3. Check the two species look different in silhouette, not just brightness.<br>4. Look over the west shoulder at the highliner: the walker should stand in a balance pose rather than a stiff T.<br>5. Look down at the river: check the rafts read as river rafts with a wake, and the paddlers are visible.<br>6. Confirm nothing clips the arena or pops in and out as birds circle. |
| High | SLICKROCK-GROUND-PT-1 - Grounding and prop scatter | **Owed: Wyatt playtest - SLICKROCK-GROUND-PT-1 - Judge that props sit on the world.** Local dev only.<br>1. Open ?room=soloSlickrock and drive up to each of the three cacti. Each should have a soft dark patch at its foot and a shadow thrown away from the sun — not float on the pan.<br>2. Ram a cactus and confirm the bounce still behaves exactly as before, one boing per hit.<br>3. Look at the butte base from the arena. The junipers and boulders should be clumped unevenly, with bare stretches — not a ring of evenly spaced plants.<br>4. Sweep the camera along the whole base and check no cluster repeats at a regular interval.<br>5. Confirm frame rate is unchanged and nothing pops in or out as you move. |
| High | SLICKROCK-FACES-PT-1 - Tower face and fins | **Owed: Wyatt playtest - SLICKROCK-FACES-PT-1 - Judge the rock faces in offline Solo.** Local dev only.<br>1. Open ?room=soloSlickrock and look across the arena at the tower wall under the lip. It should show layered ledges and alcoves, not a smooth sheet.<br>2. Look at the fin spires to the southwest. They should read as stacked, stepped rock, not flat blades cut from a sheet.<br>3. Walk to the drop and look down the face. Check the rock is continuous, with no gaps, holes, or spikes where new relief meets the lip.<br>4. Look down into the river canyon. The walls should show horizontal bedding bands rather than one airbrushed colour.<br>5. Confirm the fall, the lip read, and the arena floor are unchanged. |
| High | SLICKROCK-PAN-1-PT-1 - Pan and shoulder read | **Owed: Wyatt playtest - SLICKROCK-PAN-1-PT-1 - Judge the drivable pan in offline Solo.** Local dev only.<br>1. Open ?room=soloSlickrock and drive the arena floor. The pan should show scoured channels, benches and gravel patches at cart distance — not a flat pale sheet.<br>2. Look for the tyre wear: a darker polished ring around the fight centre, wear spokes off the spawn, and a running line along each shoulder crest.<br>3. Drive up either banked shoulder and look down it. It should read as worn rock with bedding planes, not a sand dune.<br>4. Check the lip still reads exactly as before (pale crust, dark scoured apron, visible drop) and that the arena is not brighter or darker overall to your eye.<br>5. Confirm no corduroy striping, speckle noise, or glare on the pan at any camera angle. |
| High | SLICKROCK-DISTANCE-PT-1 - Canyon depth read | **Owed: Wyatt playtest - SLICKROCK-DISTANCE-PT-1 - Judge the horizon depth in offline Solo.** Local dev only.<br>1. Open ?room=soloSlickrock and drive to the north lip. Look out over the canyon: the near butte, the mid mesas and the far ranges should read as three separate distance steps, not one flat plane of rock.<br>2. Look at the far range where it meets the sky — it should melt into haze with no hard cut edge or visible bottom line.<br>3. Check the sun with the camera facing it: it should read as a warm disc, not a flat white blob.<br>4. Turn the camera along the horizon and check the distant mesas are not a row of the same box shape.<br>5. Confirm the arena itself is unchanged: same pan, same lip read, same fall, no new pop-in or frame-time drop. |
| Medium | SLICKROCK-SPINDRIFT-PT-1 - Rim sand readability | **Owed: Wyatt playtest - SLICKROCK-SPINDRIFT-PT-1 - Judge the wind-blown rim sand in offline Solo.** Local dev only.<br>1. Open ?room=soloSlickrock and drive a circuit near the lip. Sparse sand streamers should peel outward from the exposed rim and fade cleanly.<br>2. Fight near the edge and confirm the translucent wisps never hide a cart, cactus, or the drop-off read.<br>3. Compare High and Low quality: Low should keep fewer, fainter wisps without pop-in, clipping, or a frame-rate hitch. |
| High | SLICKROCK-CACTI-PT-1 - Cactus bounce and desert audio | **Owed: Wyatt playtest - SLICKROCK-CACTI-PT-1 - Check the three arena cacti in offline Solo.** Local dev only.<br>1. Open ?room=soloSlickrock and check that all three taller cacti read clearly at cart height. Drive into each one at normal speed and under boost. The cart should spring away, and each cactus should wobble and play one boing per hit.<br>2. Clip a cactus at an angle and keep throttle held after a head-on hit. Look for a clean rebound with no sticking or unexpected launch.<br>3. Listen for wind and crickets under the match audio. Return to the main menu and confirm the bed fades out. |
| High | SLICKROCK-GRAYBOX-PT-1 - Canyon shelf | **Owed: Wyatt playtest - SLICKROCK-GRAYBOX-PT-1 - Judge the lateral shove in offline Solo.** Local dev only.<br>1. Open the local game with ?room=soloSlickrock and drive either shoulder under boost. Check that carts and the lip read clearly against the new sandstone under daylight.<br>2. Shove a bot across the lip and check the visible edge matches the fall.<br>3. Check that the distant desert continues into the haze and the highliner walks between the western ledges. Look southeast for staggered BASE jumpers and down into the river for the three rafts.<br>4. Watch the rim and tower face during a drop. Look for continuous rock across the cap edge and at the northeast arch and its ledge. Check that the foot of the canyon walls grades into the sand from river level. |
| High | NIGHT-SHIFT-POLISH-PT-1 — Night Shift audio, launcher VFX, stage high-ground, AI ramps, & visual polish | **Owed: Wyatt playtest — NIGHT-SHIFT-POLISH-PT-1 — Verify rooftop wind/city ambience loop, AC vent whoosh + updraft pulse + local shake, HIGH GROUND KO credit from SIDE A/B stages, bots climbing ramps as well as vents, and new ramp/center-deck dressing + KO/SD reactive lights.** Local build (not yet deployed).<br>1. Load Solo → Night Shift (`npm run dev:local`): listen for the new rooftop wind/city ambience bed (seamless loop, balanced under music) and inspect the center-deck ring, cable mats, ramp steel plates/caution curb/trusses, and banked side-entry merge ticks. Check spawn chevrons, amber launch arrows, and colored ramp lines from the driving camera. Drive up each ramp from the midfield side and check that it merges smoothly onto the deck.<br>2. Drive over both amber route vents and purple stage vents: verify the vent whoosh SFX plays cleanly with pitch variety, the updraft column + rotor visibly surge, and local launches give a crisp camera punch.<br>3. Hold a raised SIDE A/B stage: confirm bots contest you via both the ramps and the route vents, and ramming a bot off from the stage awards the HIGH GROUND scoring bonus while KOs flash the stage lights/EQ/festoons. |
| High | NIGHT-SHIFT-DECK-LIGHT-PT-1 — rooftop deck reads lit, moon stops blowing out | **Owed: Wyatt playtest — NIGHT-SHIFT-DECK-LIGHT-PT-1 — rooftop deck lighting/moon pass (n/a 12-10).** Local build (`npm run dev:local`), not deployed.<br>1. Solo → Night Shift on **High**. Look down the deck: it should read as welded black membrane sheets with cross-lap welds and darker torch patches — NOT a uniform square grid, and not planks.<br>2. Look at the moon: craters/maria legible, no flat white core, no big halo washing the sky.<br>3. Drive the coping: four warm pools should sit on the deck under the string lights, one per side, around the midpoint of each run.<br>4. Stand mid-deck at the center ring and look at SIDE A (cyan LED) and SIDE B (violet LED): the stage face should throw a colored wash onto the deck near its base.<br>5. Switch to **Low** and confirm the roof still reads (coping pools are High/Med only) and nothing goes black. |
| Medium | RAVE-FLOOR-READABILITY-PT-1 — vinyl scale and booth orientation | **Owed: Wyatt playtest — RAVE-FLOOR-READABILITY-PT-1 — Cart Rave floor readability.** Local build (`npm run dev:local`), not deployed.<br>1. Open Solo → Cart Rave on High. From spawn and the center, confirm the segmented EQ arcs and booth-color ticks give the vinyl scale and direction without resembling pickups, launch pads, or extra kill edges.<br>2. Drive and ram across the floor: cart neon should remain the brightest read, scuffs should stay subtle, and nothing should clip or wash out the center label as the record rotates.<br>3. Repeat on Low. The markings should remain readable with no black frame or obvious frame-rate regression. |
| Medium | SUNDIAL-GFX-READABILITY-PT-1 — Sundial deck/cart readability | **Owed: Wyatt playtest — SUNDIAL-GFX-READABILITY-PT-1 — Sundial deck/cart readability.** Local build (`npm run dev:local`), not deployed.<br>1. Open Solo → Sundial Station on High. Drive from spawn to the center and around the rim: faint amber dashes should give the deck scale without looking like extra kill edges, and carts should stay separated from the deck.<br>2. Look at the center from spawn and the podium: rings, glyphs and gnomon should remain readable, with no large flat white core.<br>3. Drive past the bollards and launch booths: base rings and U-shaped canopy lights should reveal the props without extra glare.<br>4. Repeat on Low. The same dash placement and simplified ring/blade/core should remain; FAIL if anything goes black or the center disappears. |
| Medium | SUNDIAL-CENTER-PT-1 — centrepiece: shadow, dropout, inner register | **Owed: Wyatt playtest — SUNDIAL-CENTER-PT-1 — the Sundial centrepiece (SUNDIAL-SHADOW-1, SUNDIAL-HOLO-GLITCH-1, SUNDIAL-HOLO-REGISTER-1).** Local build (`npm run dev:local`), not deployed.<br>1. Solo → Sundial Station on High, drive to the podium and look at the deck on the sun's far side: the blade's shadow should run from the podium base to the rim with soft edges. Judgement call — it very likely will not read on the black plate; say so and the follow-up is an amber emissive edge, not more opacity.<br>2. Stand at the podium for ~30 s and watch the hologram: expect a rare, brief flicker where the whole projection cuts and snaps back with a small jump. If it reads as a strobe or as a bug, it is too often or too deep.<br>3. Look at the two glyph bands against the sky: the outer one should carry the station callsigns and the inner one should read as instrument numbers, not the same words again.<br>4. Repeat 2–3 on Low: the reduced hologram should show no dropout at all, and no popping. |
| Low | MENU-LOGO-SPARK-CLIP-PT-1 — 3D logo spark fade | **Owed: Wyatt playtest — MENU-LOGO-SPARK-CLIP-PT-1 — logo sparks fade before reaching the rectangular canvas edge.** Local build.<br>1. Open the main menu on High. Watch the entrance, then click the 3D logo several times. Pass if the burst stays bright near the logo and shards fade before any straight cutoff line appears.<br>2. Repeat in a shorter window on Medium, then switch to Low and confirm the flat logo appears. |
| High | NET-LAG-PT-2 — non-host stays visually stable `[2pc]` | **Owed: Wyatt playtest — NET-LAG-PT-2 — prod `22608488`, Worker `02874c29`, input/boost/hop follow-up.** Assets verified; production Friends 14/14. Human feel is not yet verified.<br>1. Hard-refresh https://www.cartclash.lol/?diag=1&nettest=1 on both machines. Play Friends for two minutes.<br>2. Change steering direction quickly. Charge and release boost, then keep driving until the boost ends.<br>3. Hop near the other cart while both players move. Repeat with the other machine as host.<br>4. FAIL if the non-host snaps, loses current steering, gains extra hop motion, or changes speed after boost should end. Press F8 on both machines. |
| Low | SHARD-PT-2 — fifth human overflows to quickplay2 `[2pc]` | **Owed: Wyatt playtest — SHARD-PT-2 — the 5th concurrent Quickplay human lands on quickplay2 instead of "couldn't join".** Launch-day / public-post check — needs five real humans (Wyatt deferred 08-05). Rig already 5/5; SHARD-PT-1 PASSed on prod `9c333d1`. Prefer analytics: any `quickplay_shard_assigned` with `hops > 0` or `shard !== quickplay` counts.<br>1. When five humans can join Quickplay at once (public post), watch the 5th seat.<br>2. FAIL if they get the dead-end couldn't-join toast with no hop. PASS if they seat on an overflow shard (or analytics shows hops greater than 0).<br>3. Skip / leave open until launch day — do not FAIL for lack of five people. |
| Medium | STORE-LANDMARKS-PT-1 — Storerooms quadrant signs | **Owed: Wyatt playtest — STORE-LANDMARKS-PT-1 — the four department signs should make the room easier to navigate.** Local build (`npm run dev:local`), not deployed.<br>1. Open Solo → The Storerooms on High. Drive through all four quadrants and look toward the outer corner: each should show a hanging RECEIVING, RETURNS, OVERSTOCK, or CLEARANCE sign with its own number.<br>2. Approach from both sides and confirm the wording is readable rather than mirrored, and the sign does not hide carts or the void lip.<br>3. Repeat one approach on Low. The same sign should remain, with no black frame, flicker, or obvious frame-rate regression. |
| Medium | STORE-SUCTION-DRIFT-PT-1 — inward dust at the voids | **Owed: Wyatt playtest — STORE-SUCTION-DRIFT-PT-1 — the drifting motes should clarify suction without becoming visual noise.** Local build (`npm run dev:local`), not deployed.<br>1. Open Solo → The Storerooms on High. Stop just outside a corner void and watch the sparse motes: they should drift inward toward the opening, then fade rather than stream outward or hang motionless.<br>2. Drive and ram near the band. The motes should remain subtle and must not resemble pickups, obscure carts, or replace the existing amber hazard ring.<br>3. Repeat on Low and check all four voids retain some inward drift with no popping or shader artifacts. |
| High | SLICKROCK-PLAY-PT-1 — Slickrock loads by id, spawns on the rock, hazards live | **Owed: Wyatt playtest — SLICKROCK-PLAY-PT-1 — the Slickrock promotion/spawn/hazard batch (SLICKROCK-PROMOTE-1, SPAWN-1, HAZARDS-1, SKIN-ALIGN-1).** Local build (`npm run dev:local?level=slickrockDivide`), not deployed.<br>1. Load the arena by its own id (not the old `?room=soloSlickrock` alias) and confirm the grade looks like the level authored it: warm desert haze, **not** the dark rave void, and the same overall brightness as before.<br>2. Start a solo round and watch spawn: carts must sit ON the cap at all four slots — no visible drop, no bounce on landing — and the same on every respawn after a fall.<br>3. Boost straight at the rim: nitro should abort before it carries you over the lip. Ram a cactus head-on and at an angle: one clean bounce per hit, no clipping through the top.<br>4. Drive a bot-heavy round and watch whether bots still walk/charge themselves off the rim — they should now keep clear.<br>5. Look at the tower ledges: rock breaks and the props standing on them should agree — nothing hanging in air or buried in the face. |
| High | NIGHT-SHIFT-LOOK-PT-1 — deck lighting, beams, metro, city grounding | **Owed: Wyatt playtest — NIGHT-SHIFT-LOOK-PT-1 — the Night Shift look batch (NIGHT-SHIFT-PRACTICALS-1, BEAM-GRADE-1, METRO-1, SKYLINE-WINDOWS-1, CITY-GROUNDING-1, LOW-BUDGET-1, PLINTH-1, SLAB-EDGE-1).** Local build (`npm run dev:local`), not deployed.<br>1. Solo → Night Shift on High. Drive a lap: the deck should read lit by its own warm wash on all four coping runs without any hot disc on the membrane — if a bright circle appears where no fixture is, the practicals are back at the wrong height.<br>2. Get KO'd and watch the deck: the warm wash should flare with the stage washes and the string lights, not stay frozen.<br>3. Look at the skyline: the four searchlight beams should read as bright cyan cones against the city, and the city should show window rows below the rooflines, not one glowing cap edge.<br>4. Watch a metro train cross for a full pass: it must never split into two pieces or run past the last pier, and its lit windows should clear the parapet.<br>5. Look at the stage plinths and ramp sides: blockwork/panel detail, not flat navy — and the ramp side should not have visibly finer grain than the plinth next to it.<br>6. Repeat on Low (touch default): the deck must still be lit — the practicals and one stage wash stay — while the skyline extras drop. Report frame rate if anything stutters. |
| Medium | RAVE-FLOOR-PT-1 — Cart Rave edge, wear, stage neon, beat | **Owed: Wyatt playtest — RAVE-FLOOR-PT-1 — the Cart Rave floor and tempo batch (RAVE-SILHOUETTE-1, RAVE-WORLDWEAR-1, RAVE-STAGE-NEON-1, RAVE-BEAT-1, RAVE-PIT-ALBEDO-1).** Local build (`npm run dev:local`), not deployed.<br>1. Solo → Cart Rave. Let a cart fall (or watch from the spectator orbit) and look at the arena from below the floor: the disc should read as solid slab from the neon edge downward, with no open air inside its silhouette.<br>2. Watch the dancefloor for 30 s while driving: the faint skid arcs must stay where they were made — if they crawl around the arena, the wear is spinning again. Check the drink rings near the middle, damp patches at the rim and gaffer strips at the edge read as wear, not as glow.<br>3. Look at the stage: the neon frame and the three bars should sit at the same brightness as the lasers, and the 9 EQ bars should sweep left→right on a beat rather than flash as one block.<br>4. Stand in the crowd: the bounce should land on the same beat as the stage bars. If anything reads as a strobe or the room feels faster than the music, the tempo is wrong — say so.<br>5. Glance down a pit edge: the ribs and pipes should have plate detail and darken with depth, not read as one flat purple. |
| Medium | STOREROOMS-FLOOR-PT-1 — wet floor, fallen sign, kill-edge read | **Owed: Wyatt playtest — STOREROOMS-FLOOR-PT-1 — the Storerooms floor story (STOREROOMS-WETFLOOR-1, STOREROOMS-EDGE-1).** Local build (`npm run dev:local`), not deployed.<br>1. Solo → The Storerooms. Drive to the stain under the ceiling gap near the east shelves: it should read as a DARK wet patch with a moving sheen and a hard tide line — not a flat grey decal. Check the fallen yellow sign beside it reads as a knocked-over A-frame at cart distance.<br>2. Look at the stain that sits on the void ramp (north-west void, west side): it must sit ON the ramp, not hover over the hole.<br>3. Drive up to any void lip and stop: there should be a hard light line where the floor's slab section is exposed, then darkness — the edge should look like a floor that has thickness.<br>4. Drive a full lap 3–5 m outside a void and check the worn approach band is a SQUARE halo hugging the hole, not a circle ballooning off the face midpoints.<br>5. Confirm nothing about cart handling changed at the lip (no new bumps, no new colliders) and frame rate is unchanged. |
| Low | SNAP-FINITE-PT-1 — snapshot finite guard changes nothing visible `[2pc]` | **Owed: Wyatt playtest — SNAP-FINITE-PT-1 — normal netplay is unchanged after every snapshot body write got a NaN guard (SNAP-FINITE-1).** Prod `6c5c139b` (entry `index-BQxMmoL7.js`, hard-refresh https://www.cartclash.lol/). Retest: non-host rams must read (crash SFX + trash) — **RAM-ARREST-1** fallback shipped.<br>1. Friends match, two machines. Drive, boost, ram, and hop for a full round on the non-host.<br>2. FAIL if any cart freezes in place, teleports to origin, ghosts through the floor, or remote carts stutter where they did not before. FAIL if non-host rams stay silent with no trash.<br>3. PASS if remote carts track smoothly and collisions feel identical to pre-guard play.<br>4. Press F8 on both machines at round end. |

## Tech Debt

Jam-era structure that still works but accrues cost. Prefer seams after multiplayer is proven.
Priorities below are post-gate unless Wyatt pulls them forward.

| Pri | ID | Item | Notes |
|-----|----|------|-------|
| Medium | DEEPSEC-2 | Parked DeepSec residuals (token + DO limiters) | **Filed 08-14 with DEEPSEC-1.** Do not implement in the DEEPSEC-1 wave. Wyatt ops before public post: rotate `ERROR_LOG_TOKEN` if prod is still `69420` (`wrangler secret put ERROR_LOG_TOKEN`, update `.env.local`, confirm old token is 403). Then: sliding-window beacon + count analytics events not batches; cross-room WS connect budget and admin fail lockout in a Durable Object (not a Worker isolate `Map`); TURN mint budget that does not break 2pc on one NAT (room-cached credential); DataChannel receive rate cap after measuring 4p traffic; friends-code entropy (product change); non-host unlock corroboration (do not drop non-host unlocks). Known noise, do not reopen without new evidence: open POST beacon auth · Glitch `VITE_` token · latent `svgIcon` XSS · CI action SHA pins · pull-tool `--url` / path traversal · solo `Math.random` rooms. Do not duplicate TRUST-1. |
| Medium | SHADOW-HAZARD-SEAM-1 | Pre-build contact-shadow hazard API | **Filed 08-04** when MAIN-1 cut the infeasible C2 hoist. Player bug closed by SHADOW-ORDER-1 (`6560552` — explicit hazards at cluster create). Seam remains: `setContactShadowHazards` still runs after `loadLevel` (`applyLoadedLevelSideEffects`); `levelHazards` is **output** of the builder, so “hoist before builder returns” is circular. Closing generically needs static/pre-build hazard data (or keep the per-cluster explicit-passing pattern). **Not** a MAIN-1 lever — level-module design. Trigger: next arena that grounds outboard props during construction without an explicit hazards override. |
| Medium | DIR-1 | Directive modifiers without mutating `CONFIG` | |
| Low | LATE-BIND-1 | Lint/test late-bound wrappers (`() => fn()`) | **Filed 08-16 from the fragile-system audit.** FIX-BOOST (`39939e0`) froze the HUD boost meter because `createCartOrchestration` assigns `localCartForConnId` after `HUD.init`; a by-value capture kept the stub. The HUD site now wraps; the class remains. Add a lint or test that consumers of late-bound `let` stubs get wrappers, not the binding. FIX-BOOST and SIM-CALLBACK-FREEZE-1 stay closed. |
| Low | COMPOSER-ORDER-1 | Pin composer pass order and Low `composerBypass` | **Filed 08-16 from the fragile-system audit.** Pass order is load-bearing: toneMapping no-ops without OutputPass; Arcade follows OutputPass; bloom vs OutputPass depends on `?bloompipe`. Low-tier `composerBypass` skips the stack and tone-maps on the renderer — a pass-order test that ignores that path is a false green. Pin both against `scene.js` / `qualityTiers.js` / the frame-loop branch. Ablate + blackframes stay required before a postFX rewrite; that is not this card. |
| Low | GLTF-1 | Drop legacy cart GLTF layout path | |
| Low | DUAL-1 | Delete leftover dual-era paths | |
| Low | DEPS-VITEST-1 | Upgrade `vitest` `4.1.10` → `5.1.2`, `@cloudflare/vitest-pool-workers` `0.21.2` → `0.23.0`, `happy-dom` `20.11.2` → `21.0.4` | **Lane: Critical — BLOCKED UPSTREAM (verified 12-08).** `@cloudflare/vitest-pool-workers@0.23.0` (latest) still declares `peerDependencies: { vitest: "^4.1.0", "@vitest/runner": "^4.1.0", "@vitest/snapshot": "^4.1.0" }`, so `vitest@5.1.2` is not yet peer-compatible with the `party-do` test runner. Revisit once `@cloudflare/vitest-pool-workers` publishes Vitest v5 support. |
| Low | TOOL-1 | Tooling residue | |
| Low | BRAND-1 | Brand / domain cutover ceremony | Frozen — [brand.md](../brand.md). |
| Low | QUAT-NORM-1 | Snapshot quaternion guard ignores zero-norm quats | **Filed 08-21 with SNAP-FINITE-1.** `isFiniteQuat` (netcode.js) rejects NaN/Infinity but a hostile all-zeros `[0,0,0,0]` quat passes and reaches `setRotation` — Rapier may normalize to garbage or misbehave. Extend the guard (or normalize) when any snapshot quat evidence of abuse shows up; do not reopen SNAP-FINITE-1. |
| Low | BACKLOG-GATE-2 | promote `BACKLOG_WORKORDER_CLOSED_HAS_ROW` from warn to error | **Filed 08-06 alongside BACKLOG-GATE-1**, the mechanical hygiene gate on this file (`validateBacklogHygiene` in [tools/lib/projectHealthValidation.mjs](../../tools/lib/projectHealthValidation.mjs), wired into `health:check`). That one check ships as **warn**, not error, because it parses hand-rewritten Work-order prose rather than a table — a nearest-left-before-✅ heuristic that had one documented false positive during design (PERF-9CELL-1, fixed by narrowing the window) and could plausibly produce another as the Work order's phrasing evolves. **This card is the owner of "when does it stop being provisional":** promote it to error after 2–3 Work-order rewrites land clean with zero `BACKLOG_WORKORDER_CLOSED_HAS_ROW` warnings in `health:check`'s output. If a false positive shows up first, narrow the heuristic instead and reset the counter. |

### Explicitly *not* tech debt (do not “modernize” these)

| Topic | Why leave it |
|-------|----------------|
| Host-**authoritative** Rapier (clients may predict) | Architecture invariant — clients step the same world locally for feel; the host is sole authority and the server never simulates. [AGENTS.md](../../AGENTS.md). |
| Zustand + KO event reactors | Current and coherent. |
| partyserver + WebRTC P2P split | Control plane vs gameplay plane is correct. |
| Big `config.js` knob table | Fine if knobs stay centralized; DIR-1 stops mid-round mutation. |

## Future Ideas (post-launch)

- Domain + full rebrand cutover (BRAND-1).
- DIR-1 runtime modifier stack if Living Store grows mutators.
- GLTF-1 legacy layout deletion after cartrave4-only sign-off.
- Persistent leaderboard + host-outcome validation — new IDs only (**TRUST-1** / **LEADERBOARD-1** cut 08-17).

---

## Closed / do-not-reopen reference

Every ID below is **closed** — full writeups live in [completed-work.md](./completed-work.md).
This list exists so nobody re-files a closed card without new evidence; agents grep it, humans
can skip it entirely. Relocated here from the top of the file 08-06 — it was never `##`-scannable
prose, and pushing 100+ IDs at anyone before they've seen a single open item was the biggest single
readability tax this file had. Nothing else on this page changed.
**Closing a card = delete its row + write it up in [completed-work.md](./completed-work.md) + add
its ID here, same session.** Skip the third step and the card is invisible to `health:check`'s
`BACKLOG_CLOSED_ID_HAS_ROW` gate forever — that check only catches a reopen of an ID already on
this list, so an unlisted closure stays a silent hole from the moment it closes. **`NET-CLK-*` is a
documentation wildcard, not a real lock:** the gate's id matcher reads it as the literal token
`NET-CLK`, so a specific `NET-CLK-2` would not actually collide with it.

BOOT-TBT-1, AUDIO-RAM-IMPACT-1, AUDIO-RAM-IMPACT-PT-1, LAST-STANDING-DEAD-1, DEEPSEC-1, NPC-BOOTH-TARGET-1, NIGHT-SHIFT-BLOCKOUT-1, NIGHT-SHIFT-CITY-1, NIGHT-SHIFT-CITY-2, CART-MODEL-1, SHADES-MAT-1, MENU-CART-1, FRIENDS-JOIN-LAYOUT-1, FRIENDS-LEVEL-1, FRIENDS-LEVEL-PT-1, ONBOARD-ATTRACT-1,
ONBOARD-ART-1,
ONBOARD-SLIDES-1, ONBOARD-SLIDES-PT-1, ONBOARD-SLIDES-PT-2, ONBOARD-SLIDES-PT-3,
RESULTS-1, RESULTS-PT-1, ART-FILTER-1, ART-FILTER-PT-1, ART-FILTER-PT-2, ART-EXPO-1,
ART-EXPO-PT-1, DIFF-FRIENDS-1, DIFF-FRIENDS-PT-1, SPAWN-SUNDIAL-1, SPAWN-SUNDIAL-PT-1,
ORIENT-TOAST-Z-1, ORIENT-TOAST-PT-1,
MONTAGE-ESC-1, RAPIER-DEFAULT-MAX-1, KBM-TOAST-1, RESULTS-GLOW-1, DIAG-NET-CAPTURE-1,
SHOOT-SOFTGL-1,
NET-1, NET-2, NET-MIG-3, NET-PRES-1, NET-SD-1, MIG-KO-DROP-1, HOST-ROLE-1,
HOST-CAP-1, VFX-1, NET-CLK-*, NET-BUF-1, BOOT-PERF-1, COUNTDOWN-SYNC-1, HUD-FEED-1,
MENU-HINT-1, DIAG-DOC-1, ANLX-VIEW-1, ANLX-ATTRACT-1, ANLX-BULK-1, MP-FX-1, ARENA-COL-1,
SRV-TEST-1, HYGIENE-1, SKYBOX-1, SEC-BEACON-1, SEC-UNLOCK-1, SEC-ROUTE-1, SEC-TOKEN-1,
CARGO-RACE-1, CARGO-VIS-1, CARGO-WT-1, CARGO-HUD-1, CARGO-HUD-1a, SHEET-1, AI-DIFF-1,
HIT-FEEL-1, ARENA-BAL-1, INPUT-KB-1, SOLO-DIFF-1, LOD-UNCANNY-1, FX-TEXDISPOSE-1,
PIT-DEPTH-1, PIT-COL-INSET-1, SPAWN-BACKROOMS-1, SPAWN-BACKROOMS-2, SPAWN-BACKROOMS-PT-2, CAM-OPEN-1, UNLOCK-ORDER-1,
CC-TOKEN-1, CC-STRIPE-1, CC-LABEL-1, CC-ICON-1, MENU-MUSIC-VOL-1, MENU-LOCK-HINT-1,
GIT-INDEX-1, GIT-INDEX-2, ART-PASS-1, ART-PASS-CLASSIC-1, NET-SIM-1, PRE-PODIUM-1,
FIGHT-VERIFY-1, ROUND-WEDGE-1, SHOOT-ANIM-1, SHOOT-ANIM-2, FX-TIME-1, HOOK-INDEX-1,
STOP-DIRT-1, SUNDIAL-DECK-DETAIL-1, HOST-TAB-1, MAIN-1, PERF-INSTR-1, SPAWN-PT-1,
CAM-PT-1, HOST-TOAST-1, BRIEF-DIGEST-1, SKILLSYNC-PRUNE-1, SHADOW-TILT-1,
SHADOW-ORDER-1, BUNDLE-1, CB-SEAM-1, HARNESS-GEO-1, FIX-MIG, **SHOOT-LEVEL-1 — retracted 08-05, was
never a bug** (`FREE_LEVEL = "zanzibar"`, so a default shot already *is* Sundial),
QUICKPLAY-SHARD-1, ARCH-DRIFT-1, DIAG-UPLOAD-GEN-1, UI-SCALE-RESULTS-PHONE-1,
UI-SCALE-RESULTS-WIDE-1, UI-SCALE-FEED-PHONE-1, NET-AUDIT-INPUT-1, NET-AUDIT-SLOTS-LOOK-1,
NET-AUDIT-SLOTS-READY-1, PT-CARD-SPLIT-1, PT-CONSOLE-READY-1, HOOK-COMMENT-1, CC-ESC-1,
HARNESS-NULL-1, HARNESS-FRIENDS-1, HARNESS-FREEZE-1, ATTRACT-JANK-1, SEC-DIAG-1, ONBOARD-FLAG-1,
TIER-DEFAULT-1, DEPLOY-STALE-HTML-1, NET-LOOK-ACC-1, UI-SCALE-1, TOUCH-HOVER-1, LOAD-SCALE-1,
TOUCH-JOY-DEAD-1, BACKLOG-GATE-1, PERF-PASS-1, ONBOARD-SIZE-1, ONBOARD-SIZE-PT-1,
CONNSTATE-REFLIP-1, LASTHITBY-MUTATE-1, FREEZE-TELEMETRY-1,
SIM-CALLBACK-FREEZE-1, REMATCH-NULLGUARD-1, CROWD-INSTANCE-RANGE-1, RAM-CONTACT-STALE-1,
NET-P2P-DIAG-1, SD-SPECTATOR-WIRE-1, ART-EXPO-DUMP-1, ONBOARD-SCROLL-1,
BLOOM-SIGNOFF-1, DEFEAT-READ-1, SKYBOX-DIR-1,
HIT-SFX-VAR-1,
RESULTS-CRAMP-1, RESULTS-UNLOCK-TOAST-1, PODIUM-FOCUS-1, PAUSE-CTRL-CHART-1,
DEPS-MAJOR-1.
COLOR-ID-1, COMBAT-READ-1, GAMEPAD-LOBBY-1, PACE-KO-1,
AI-ARENA-SELFKO-1, ARENA-SELFKO-PT-1, ARENA-SELFKO-PT-2, LOAD-TIPS-1.
PERF-RENDERINFO-1, NET-RING-1, AUDIO-MASTER-1, STATES-DEAD-1,
HOLE-FRICTION-COMBINE-1, SPAWN-SUNDIAL-GAP-1, CHUNK-MEMBER-1, RECORD-MED-1,
CART-COLOR-DEPTH-1, PAD-MENU-1, ARENA-BUMPER-HINT-1, UI-FRAME-1, ESC-PANEL-1, SHADES-ZOOM-1.
CART-FORK-SWIVEL-1, KILLFEED-PHONE-1, PATTERNS-UI-1.
CHUNK-DEFER-1, CHUNK-DEFER-PT-1, CHUNK-DEFER-PT-2, SD-MUSIC-LPF-1, VOICE-BUS-1,
MENU-SWAP-FLASH-1.
ANLX-GEO-1, ANLX-PAGEHOST-1, ANLX-GLITCH-1, DEV-LOOP-1, DEPLOY-MAP-1, MENU-SFX-1, CARGO-BAY-INSTANCE-1, CAPTURE-RING-LIMIT-1, CARGO-LATCH-1, CARGO-LATCH-PT-1, NPC-BOOST-2, NPC-BOOST-2-PT-1, NPC-BOOST-1, AI-EASY-SOFTEN-1, BOOTH-RAIL-COL-1, SUNDIAL-LOW-WATER-1, UI-SCALE-P2-MEDIA-1, ORIENT-HINT-SCROLL-1, DEV-GRAPH-1, DEV-GRAPH-2, LOOP-SAFETY-2, CUSTOMIZE-PERF-1, PROBE-WARM-RT-1, PERF-TIER-1, STORE-1, PLAYTEST-SEED-1, PA-QUIET-1, PA-QUIET-PT-1, STORE-MUSIC-1, MENU-MUSIC-2, MENU-MUSIC-PT-1, MENU-MUSIC-2C, MENU-MUSIC-2C-PT-1.
CARGO-BAY-INSTANCE-PT-1, CARGO-BAY-INSTANCE-PT-2, CONN-TRACK-LEAK-1, CONN-TRACK-LEAK-PT-2,
NPC-BOOTH-TARGET-PT-1, NPC-TYPE-DRAW-1, NPC-TYPE-DRAW-PT-1, NPC-TYPE-DRAW-PT-2,
PA-COMBO-1, PA-COMBO-PT-1, STORE-1-PT-1, STORE-MUSIC-PT-1, RAPIER-MAJOR-1, RAPIER-MAJOR-PT-1,
RAPIER-MAJOR-PT-2, NET-QUIT-RETRY-1, CHAL-MENU-REBUILD-1, CHAL-ROTATE-RECORD-1, CHAL-ROTATE-REPEAT-1,
CHAL-DEAD-EXPORT-1, ZAN-REACTIVE-ALLOC-1, BINARY-F32NAME-1, CONSOLE-HI-1, CHAL-PODIUM-DEDUPE-1, ROUND-CLOCKDOMAIN-1, CONN-DEADCODE-1, CONN-SNAPSHOT-PURE-1, PARTY-ENVTYPE-1, CONN-SPAWN-SANITIZE-1, ZAN-BOLLARD-CLASS-1, SNAP-SPARSE-1, LOD-PITRING-1, CONN-SOURCETRUTH-1, VITE-CHUNKWARN-1, PERF-TIER-PT-1, PROBE-WARM-RT-PT-1, CHALLENGE-EXPAND-PT-1, LOD-PITRING-PT-1, MENU-MUSIC-2B-PT-1, ZAN-BOLLARD-PT-1, ANNOUNCER-RERECORD-1, LOD-DOORWAY-1, SWIRL-REVIVE-1, DEATHCAM-KILLER-1, CLAD-REPEAT-1, SHELF-RAIL-1, ART-LUMA-TOOL-1, ASSET-RENAME-1, ART-PALETTE-1.
ART-PALETTE-PT-1, CHAL-SHELF-FIT-1, CHAL-SHELF-FIT-PT-1, GAMEPAD-NAV-REPEAT-1, GAMEPAD-NAV-REPEAT-PT-1, KO-DOOMED-1, LOD-DOORWAY-PT-1, RUMBLE-STRENGTH-1, RUMBLE-STRENGTH-PT-1, SHELF-RAIL-PT-1.
ANIM-BUGS-1, ANIM-BUGS-PT-1, BOOST-SFX-RESPAWN-1, BOOST-SFX-RESPAWN-PT-1, BOOST-SFX-NONHOST-1, BOOST-SFX-NONHOST-PT-1, KO-DOOMED-PT-1,
PERF-9CELL-1, ORGANIZE-1, GAMEPAD-MENU-ROUTES-1, GAMEPAD-TEXT-ENTRY-1, GAMEPAD-DIRECT-ENTRY-1,
GAMEPAD-TEXT-ENTRY-PT-1, UI-INPUT-LIFECYCLE-1.
GAMEPAD-DIRECT-ENTRY-PT-1, GAMEPAD-MENU-ROUTES-PT-1, MOBILE-SCOREBOARD-PT-1, PAUSE-CHARGE-SFX-PT-1,
SUNGLASSES-OBSIDIAN-PT-1, STORE-PILE-2, STORE-PILE-PT-1,
GAMEPAD-FRIENDS-SEATED-1, GAMEPAD-FRIENDS-SEATED-PT-1, EFFECTS-SPLIT-1,
DEEPSEC-1-PT-1, CARGO-BAY-INSTANCE-PT-3, CONN-TRACK-LEAK-PT-1, QP-ROTATE-PT-1, CONN-TOASTS-1,
NAME-VARIETY-1, NAME-NPC-VARIETY-PT-1, NAME-PLAYER-VARIETY-PT-1, MENU-CMD-SKEW-1,
MENU-CMD-SKEW-PT-1, PATTERNS-UI-5, PATTERNS-UI-5-PT-1, STOREROOMS-NPC-SELFKO-2,
STOREROOMS-NPC-SELFKO-PT-1, STOREROOMS-NPC-SELFKO-PT-2, PATTERNS-FOIL-1, PATTERNS-FOIL-PT-1,
INPUT-LOCK-1, INPUT-LOCK-PT-1, INPUT-LOCK-PT-2, SD-WIN-CREDIT-1, SD-WIN-CREDIT-PT-1,
SD-SCORE-STALE-1, SD-SCORE-STALE-PT-1, THOST-CEILING-1, THOST-CEILING-PT-1, ZOMBIE-HOST-PICK-1,
ZOMBIE-HOST-PICK-PT-1, NPC-ABORT-BURST-1, NPC-ABORT-BURST-PT-1, GAMEPAD-FREEZE-1, GAMEPAD-FREEZE-PT-1,
WARM-QP-ROTATE-1, WARM-QP-ROTATE-PT-1, HOWLER-UPGRADE-1, CART-HUE-RED-1, CART-HUE-RED-PT-1, LAST-STANDING-DEAD-PT-1,
REMOTE-INPUT-STALE-1, REMOTE-INPUT-STALE-PT-1, SPILL-RAM-CREDIT-1, SPILL-RAM-CREDIT-PT-1,
CART-HUE-CUBES-1, CART-HUE-CUBES-PT-1, TRUST-1, LEADERBOARD-1, SHIP-1,
KO-CENTER-RING-1, KO-CENTER-RING-PT-1, SD-SPECTATOR-CHARGE-1, SD-SPECTATOR-CHARGE-PT-1,
COUNTDOWN-HOST-STAMP-1, COUNTDOWN-HOST-STAMP-PT-1, CUSTOMIZE-SVG-FLASH-1, CUSTOMIZE-SVG-FLASH-PT-1,
FRIENDS-LOBBY-ORDER-1, FRIENDS-LOBBY-ORDER-PT-1,
CUSTOMIZE-SPAM-1, CUSTOMIZE-SPAM-PT-1, WARM-CLASSIC-JUICE-1, WARM-CLASSIC-JUICE-PT-1,
KEYUP-STUCK-1, SPECTATOR-ANNOUNCER-1, RD-COUNTER-1, SPILL-DOUBLE-VFX-1, PODIUM-DOUBLE-CREDIT-1,
COUNTDOWN-LEAK-1, BOOT-TBT-PT-1, MENU-ARROW-1, MENU-ARROW-PT-1, PODIUM-DOUBLE-CREDIT-PT-1,
SPILL-DOUBLE-VFX-PT-1, FEEDBACK-1, FEEDBACK-PT-1, QP-PLAYING-1, PLAYREADY-RESET-FLAKE-1,
NPC-SELFKO-3, NPC-SELFKO-3-PT-1, CART-POP-1, CART-POP-PT-1, SHARE-CARD-1, SHARE-CARD-PT-1,
ONBOARD-JUMP-1, ONBOARD-JUMP-PT-1, FRIENDS-ROTATE-1, FRIENDS-ROTATE-PT-1, QP-PLAYING-PT-1,
ONBOARD-WEBP-1, ONBOARD-WEBP-PT-1,
MENU-MUSIC-FIRST-1, MENU-MUSIC-FIRST-PT-1,
SOFTGL-DISMISS-1, SOFTGL-DISMISS-PT-1,
RESTART-ROUND-1, RESTART-ROUND-PT-1,
PAUSE-SLIDER-DELAY-1, PAUSE-SLIDER-DELAY-PT-1,
MENU-SHORTWIN-1, MENU-SHORTWIN-PT-1,
CG-ZIP-1, CG-ZIP-PT-1,
SITE-TRUST-1, SITE-TRUST-PT-1,
ONBOARD-COPY-1, ONBOARD-COPY-PT-1, NET-LAG-1-PT-1,
CG-COVERS-1, CAM-COMFORT-1, TASTE-P4-1,
TUTORIAL-HUD-PT-1, TUTORIAL-PAGER-PT-1, TUTORIAL-CUE-PT-1, MENU-CONTROLS-PT-1, MENU-QUALIFIER-PT-1, MENU-TACTILE-1-PT-1, CHALLENGE-READABILITY-PT-1, NIGHT-SHIFT-PICKER-PT-1, HUD-FEED-FLIP-1-PT-1, RESULTS-RECEIPT-1-PT-1, TOUCH-SLAB-1-PT-1, LOBBY-OPT-1-PT-1, JOIN-LOAD-PT-1,
NIGHT-SHIFT-ARCH-1-PT-1, NIGHT-SHIFT-ATMO-1-PT-1, NIGHT-SHIFT-CROWNS-1-PT-1, NIGHT-SHIFT-DETAIL-PT-1, NIGHT-SHIFT-GFX-ARCH-1-PT-1, NIGHT-SHIFT-GFX-ATMO-1-PT-1, NIGHT-SHIFT-GFX-CENTER-1-PT-1, NIGHT-SHIFT-GFX-COHESION-1-PT-1, NIGHT-SHIFT-GFX-GRID-1-PT-1, NIGHT-SHIFT-GFX-HORIZON-1-PT-1, NIGHT-SHIFT-GFX-LIFE-1-PT-1, NIGHT-SHIFT-GFX-METRO-1-PT-1, NIGHT-SHIFT-GFX-NEON-1-PT-1, NIGHT-SHIFT-GFX-POLISH-1-PT-1, NIGHT-SHIFT-GFX-RIM-1-PT-1, NIGHT-SHIFT-GFX-SKYLINE-1-PT-1, NIGHT-SHIFT-GFX-SKYLINE-2-PT-1, NIGHT-SHIFT-GFX-STAGE-1-PT-1, NIGHT-SHIFT-LANDING-PT-1, NIGHT-SHIFT-RIG-PT-1, NIGHT-SHIFT-STAGE-1-PT-1,
STORE-GFX-BOOTH-1-PT-1, STORE-GFX-CEILING-1-PT-1, STORE-GFX-LIGHT-1-PT-1, STORE-GFX-PERIMETER-1-PT-1, STORE-GFX-PILE-1-PT-1,
RAVE-GFX-ATMO-1-PT-1, RAVE-GFX-BOOTH-1-PT-1, RAVE-GFX-BOWL-1-PT-1, RAVE-GFX-CENTER-1-PT-1,
SUNDIAL-GFX-ARCH-PT-1, SUNDIAL-GFX-CENTER-PT-1, SUNDIAL-GFX-HORIZON-PT-1, SUNDIAL-GFX-SEA-PT-1,
DEATH-ARENA-GFX-PT-1, SHATTER-GFX-PT-1, FEEL-IMPACT-1-PT-1, NIGHT-SHIFT-QP-1, PERF-WATCH-1, HOST-PRESENT-ORDER-1, TS-1, DEPS-ANIME-1, DEPS-THREE-1, DEPS-RAPIER-2,
AI-QA-PT-1, CLUTCH-SLOMO-PT-1, COUNTDOWN-KINETIC-1-PT-1, DEPS-RAPIER-2-PT-1, DEPS-THREE-1-PT-1, FEEL-POLISH-1-PT-1, GLITCH-TECH-PT-1, HUD-STANDINGS-PT-1, NIGHT-SHIFT-PLAY-1-PT-1, NIGHT-SHIFT-PLAY-2-PT-1, NIGHT-SHIFT-QP-PT-1, NIGHT-SHIFT-STAGE-CLEAR-1-PT-1, PERF-WATCH-PT-1, SETTINGS-SHEET-1-PT-1, INPUT-COYOTE-1-PT-1,
NIGHT-SHIFT-DETAIL-1, NIGHT-SHIFT-STAGE-CLEAR-1, NIGHT-SHIFT-PICKER-1, CLUTCH-SLOMO-1, FEEL-POLISH-1, TOUCH-SLAB-1, LOBBY-OPT-1, HUD-FEED-FLIP-1, FEEL-IMPACT-1, RESULTS-RECEIPT-1, INPUT-COYOTE-1, MENU-TACTILE-1, SETTINGS-SHEET-1, COUNTDOWN-KINETIC-1, ZOMBIE-ROOM-RESET-1, CB-SEAM-2, DEMOTE-COUNTDOWN-1, BUNDLE-KEY-1,
DEPS-ANIME-1-PT-1, GROCERY-SPILL-GFX-1-PT-1, LOAD-COHESION-PT-1, MENU-LOGO-3D-PT-1, NIGHT-SHIFT-ROUTES-PT-1, ORCH-QA-1-PT-1, STORE-GFX-FOG-1-PT-1.
