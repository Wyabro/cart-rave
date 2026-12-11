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
| **2** — PRE-SHIP (before public post) | 🟡 active | **STORE-SUCTION-DRIFT-PT-1** needs a visibility fix |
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
| [Art](#art) | 25 | 5 | 13 | 7 |
| [Design / Gameplay](#design--gameplay) | 1 | 1 | 0 | 0 |
| 🟢 [Playtest owed](#playtest-owed) | 8 | 3 | 3 | 2 |
| [Tech Debt](#tech-debt) | 12 | 0 | 3 | 9 |

**55 open rows total.**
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
1. **STORE-LANDMARKS-1** — Signs passed. Inward drift was hard to see. Retest **STORE-SUCTION-DRIFT-PT-1** after a fix.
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
| Medium | STORE-LANDMARKS-1 — Storerooms quadrant navigation and suction direction | Signs passed 12-11. The inward dust over the suction zones was hard to see. Retest **STORE-SUCTION-DRIFT-PT-1**. |
| Medium | STOREROOMS-WETFLOOR-1 — the wet-floor story was untold and floating | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 10, the last untouched art item on the Storerooms. Three defects in one 40-line block: (1) stains were placed at a hardcoded `y = 0.018` while `getFloorSurfaceY(gx, gz)` was called on the line above and thrown away as a null test — the (−15, 24) stain sits at Chebyshev 5.00 m from the (−20, 20) void, inside the 4.25–5.30 m chamfer where the carpet is at −0.157, so it floated 0.175 m with its 3.2 m quad overhanging the hole; (2) the material was `MeshBasicMaterial`, and wetness is a ROUGHNESS phenomenon, so the one thing the element is about was structurally unrepresentable; (3) no tide line, and no sign. Now: `getWetStainPlacements()` samples the real surface, the material is `MeshStandardMaterial` with an inverted roughnessMap (0.34 wet core against the carpet's 0.98, so the troffers throw a moving sheen), a 256² albedo with a hard mineral tide line, and a fallen dirty A-frame (`buildWetFloorSignGeometry`, print authored, laid over 10° short of flat and re-seated so it rests at y≈0) beside the (26, −6) stain. Visual only — no collider, so physics is unchanged. **STOREROOMS-FLOOR-PT-1** owed. |
| Medium | STOREROOMS-EDGE-1 — the kill edge had no edge condition | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 15, both halves. The carpet ran to the chamfer lip and terminated against black at the perimeter and at all four void mouths — the one line that kills players was a texture that simply ended. `buildFloorSlabEdgeGeometry()` now carries an exposed 0.12 m slab section (4 perimeter + 16 void-mouth faces, world UVs at 2 m, inset 0.02 m so nothing is coplanar with the pit cliff) with a dark carpet-backing line along its top: the floor finally has thickness at the commit point. Plus `getHoleApproachScuff` measured distance with `Math.hypot` — a CIRCULAR ring around a SQUARE void, hugging the corners and bowing ~2.2 m off every face midpoint — and it now uses `distToSquareHole` (the same L∞ metric as the floor, collider and suction band), with the applied weight raised 0.12 → 0.3 (`1 − 0.3 × ring` ≈ 25% at the peak) so the approach band renders at all. Captures at cart height show the slab line along the far lip. **STOREROOMS-FLOOR-PT-1** owed. |
| Low | STOREROOMS-IBL-NOTE-1 — the inert IBL scale claimed to be live | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 12, comment only. `carpetEnvScale = 0.08` and its "minimal IBL" comment claimed a clamp that three discards (it overwrites `envMapIntensity` with `scene.environmentIntensity` whenever `envMap` is null, and this material owns none). The audit's fix — clamp the level to 0.2–0.3 — was **reversed by measurement** and must not be re-applied (`config.js:604-606`: the fluorescent fill IS the neutral probe; cutting it more than halved aisle luminance). Both facts are now in the code so the next pass does not "fix" the wrong one. No PT. |
| Low | RAVE-TEXEL-1 — truss plate cells were stretched ~50:1 | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit items 11/12. Booth metal maps shipped long ago, but every consumer inherited one shared `repeat.set(2, 2)` while the truss is built from unit boxes scaled to real size — a 0.18 m leg face 6.2 m tall drew two plate cells across 0.18 m and two across 6.2 m, bolts below a pixel. The truss now has its own cloned map/normal/roughness at `repeat (0.36, 12.4)`, i.e. 0.5 m plate cells within 30% of square. A per-instance UV scale would need per-instance geometry; braces and legs differ in length, so one clone set is the honest ceiling here. Residual: the other five booth-metal consumers keep the shared repeat. |
| Low | RAVE-MASTS-1 — 12 lattice masts read as flat dark bars | **Implemented locally 12-10 with Wyatt ack; not deployed.** Audit item 17. The lattice conversion shipped but `mastMat` stayed `0x201d30 / metalness 0.78 / roughness 0.42` with no maps, next to a booth truss carrying a full plated-steel stack. It now takes cloned `map`/`roughnessMap` from the module's own bowl-surface set at `repeat (1, 26.36)` — 0.161 m plates, derived from the 0.645 m lattice face and 17 m mast height — with colour, metalness and roughness untouched. No normal map exists in that set, so none was invented. |
| Low | RAVE-AUDIT-DOC-1 — the Cart Rave audit was working from stale paths and numbers | **Implemented locally 12-10 with Wyatt ack.** `docs/planning/art-audit-cart-rave.md` cited `src/arena.js` and a monolithic `src/effects.js`, both gone, and a dozen numbers that had moved. Added a verified status table (16 closed / 14 partial / 2 open), re-pointed the file links, and listed the corrected figures: pit depth 600 m → 69.6 m, sky beam base 33.2 → 50.35, cladding radii → 73/100/124 m, platter roughness 0.12 → 0.3 + map, label wordmark → arc text bold 34 px at r 196. No PT. |
| High | NIGHT-SHIFT-BEAM-GRADE-1 — the searchlights were the darkest thing in the skyline | **Implemented locally 12-10 with Wyatt ack; not deployed.** `SEARCHLIGHT_FRAGMENT` was one of only two shaders in the file missing `#include <colorspace_fragment>` (the sky and sprawl have it), so the linear cyan from `setColorAt` was displayed as sRGB — 0.036/0.687/0.791 instead of 0.21/0.85/0.91, ~57% dark — while every `MeshBasicMaterial` neighbour converted correctly. Added to the searchlight, AC updraft, stage LED and club wash shaders. Fog added by restructuring (`fog_pars_vertex`/`fog_vertex`/`fog_pars_fragment` + `material.fog`); stock `fog_fragment` is unusable under `AdditiveBlending` — it mixes toward `fogColor` and *adds* a haze slab where the beam is — so the fragment scales RGB by transmittance and leaves the 0.24 alpha envelope untouched. GLSL cannot compile under vitest: verified statically (include nesting depth, brace balance, `USE_FOG`/`FOG_EXP2` in both prefixes, uniforms merged). |
| High | NIGHT-SHIFT-METRO-1 — the consist tore in half every 16 s, behind a parapet | **Implemented locally 12-10 with Wyatt ack; not deployed.** The span modulo was applied per *part*, so a 49.66 m consist on a 452 m span at 28 m/s existed as two 3-car fragments for 11% of every 16.1 s cycle. Now one wrapped head per train per direction, parts derived from it with no second modulo (nose-to-tail span constant to 1.3e-5 m across a 28 s sweep), and the wrap window uses the last pier at ±213 instead of the deck edge at ±232, so a consist never runs past its support (212.95 m measured). Parapet top dropped +1.825 → +1.42, anchored on the deck so its visible top stays put — the window band had 9 mm of clearance and read as ~6 px at 105 m; it now shows the full window plus 0.44 m of body. |
| Medium | NIGHT-SHIFT-SKYLINE-WINDOWS-1 — the 360° city was one glowing strip per building | **Implemented locally 12-10 with Wyatt ack; not deployed.** A single 0.42 m window band at `roofY − 1.35` on all four faces meant buildings read as solid masses with a lit cap edge, and ≥25% of the batch was self-occluded. Now 4 rows at 3.1 m pitch, and only the faces whose normal dots positive against building→origin: 576 → 1152 instances. Two placement items: the spire's upper collar was **100% buried** inside the generic antenna pedestal (3.6 m collar inside a 5.24 m pedestal spanning +0…+3.52) and is now a 6.9 m cap 0.83 m proud per side; and `getBuildingClearTopY`'s non-landmark branch was raised 2.8 → 3.5 for the `roofY + 3.5` penthouse. **Premise corrected:** replaying the selection over the real plan showed no selected anchor lands on a core-mid penthouse — all four sit on crowns or landmarks clearing their hardware by ≥1.4 m, so zero anchors moved with this seed; the embed was latent, not live. |
| Medium | NIGHT-SHIFT-CITY-GROUNDING-1 — traffic floated and the depth cue was inverted | **Implemented locally 12-10 with Wyatt ack; not deployed.** Street glints sat at `y −93.45` with a 0.32 m box over a pavement top of −93.97 — a 0.36 m hover — and their material was `fog: false`, so a car 262 m away was as bright as one at 46 m while the skyline behind it was 8% fogged. Both traffic and the skyline strobes now take fog (1.2% at 95 m, 18.9% at 398 m, shifting toward the haze colour — haze-limited, not 1/d², is what an emissive sphere's brightness actually is). |
| Medium | NIGHT-SHIFT-LOW-BUDGET-1 — Low paid full price for meshes it never drew | **Implemented locally 12-10 with Wyatt ack; not deployed.** `applyQualityTier` hides strobes/searchlights/traffic on Low but `update` gated only on `reducedMotion`, so ~194 matrices were composed and a 12.4 KB `instanceMatrix` re-uploaded every frame (~745 KB/s) for meshes three.js skips. The tier is now held in the closure and `update` early-returns. Also removed the `frustumCulled = false` overrides on all three batches (plus `partyMotes`): bounds are now computed once — an exact envelope sphere for traffic (±185 m grid, ±213 m metro) and anchor-centroid + 155 m reach for the beams. |
| Medium | NIGHT-SHIFT-PLINTH-1 — the largest vertical surfaces on the play surface had no albedo | **Implemented locally 12-10 with Wyatt ack; not deployed.** `utility` painted the two 12 × 2.8 m plinth walls and every ramp side profile as flat `0x1d293b` with only metal-streak roughness, next to neighbours carrying full triplets — and the palette already contained a `masonry` brick-bond generator that nothing instantiated. `buildSurfaceTextures("masonry")` is now a real source, cool-tinted through `0x93a2b8`, on a 6 m tile (`repeat 2 × 0.47`, square in metres). Ramp end caps kept ExtrudeGeometry's **raw-metre** UVs, so a 19 × 3.4 m wall tiled at 0.50 × 0.33 m while the plinth 4 m away tiled at 6.0 × 0.93 m — a 12× mismatch across one corner; rewritten in 6 m tile units. Course-pitch parity too: `highRoof` 2.2 × 1.4 → **1 × 1** and the spawn deck 1.4 × 0.85 → **7/12 × 5/12**, both now landing the same 12 m / 1.5 m-course tile as the roof bake (the spawn deck's old repeat was 17.6% anisotropic on the one surface carts spawn on). |
| Low | NIGHT-SHIFT-SLAB-EDGE-1 — the slab's faces sampled the whole plan-view bake | **Implemented locally 12-10 with Wyatt ack; not deployed.** The main roof is 72 m square and 0.6 m thick; every face sampled UV 0..1 of the 512² plan bake — 141 mm per texel across against 1.17 mm up, a **120:1** smear of 1.5 m courses into the fascia band you look along with a cart on the lip. The roof box now carries per-face materials (BoxGeometry order +X, −X, +Y, −Y, +Z, −Z): the top keeps the bake, the sides and underside take the tiled roof surface at a 5 m tile. Also deleted the dead `materials.beacon` entry — an emissive palette entry referenced nowhere, contradicting the instanced beacon the mast actually builds. |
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
| High | SLICKROCK-FACES-PT-1 - Tower face and fins | **Owed: Wyatt playtest - SLICKROCK-FACES-PT-1 - Judge the rock faces in offline Solo.** Local dev only.<br>Wyatt FAIL 12-11 — the fins need to blend with spire they are located on better.<br>1. Open ?room=soloSlickrock and look across the arena at the tower wall under the lip. It should show layered ledges and alcoves, not a smooth sheet.<br>2. Look at the fin spires to the southwest. They should read as stacked, stepped rock, not flat blades cut from a sheet.<br>3. Walk to the drop and look down the face. Check the rock is continuous, with no gaps, holes, or spikes where new relief meets the lip.<br>4. Look down into the river canyon. The walls should show horizontal bedding bands rather than one airbrushed colour.<br>5. Confirm the fall, the lip read, and the arena floor are unchanged. |
| Medium | SLICKROCK-SPINDRIFT-PT-1 - Rim sand readability | **Owed: Wyatt playtest - SLICKROCK-SPINDRIFT-PT-1 - Judge the wind-blown rim sand in offline Solo.** Local dev only.<br>Wyatt FAIL 12-11 — if you mean the persistent lines all the way off the arena then they look bad and need to be replaced with puffs of smoke coming off the carts to make it seem like they are driving on a dusty surface.<br>1. Open ?room=soloSlickrock and drive a circuit near the lip. Sparse sand streamers should peel outward from the exposed rim and fade cleanly.<br>2. Fight near the edge and confirm the translucent wisps never hide a cart, cactus, or the drop-off read.<br>3. Compare High and Low quality: Low should keep fewer, fainter wisps without pop-in, clipping, or a frame-rate hitch. |
| High | NIGHT-SHIFT-POLISH-PT-1 — Night Shift audio, launcher VFX, stage high-ground, AI ramps, & visual polish | **Owed: Wyatt playtest — NIGHT-SHIFT-POLISH-PT-1 — Verify rooftop wind/city ambience loop, AC vent whoosh + updraft pulse + local shake, HIGH GROUND KO credit from SIDE A/B stages, bots climbing ramps as well as vents, and new ramp/center-deck dressing + KO/SD reactive lights.** Local build (not yet deployed).<br>Wyatt FAIL 12-11 — the launchers on the stage need to be placed on the edge farthest from the ramp in the middle and need to be adjusted to actually boost players up and off the platform. other than that its gtg.<br>1. Load Solo → Night Shift (`npm run dev:local`): listen for the new rooftop wind/city ambience bed (seamless loop, balanced under music) and inspect the center-deck ring, cable mats, ramp steel plates/caution curb/trusses, and banked side-entry merge ticks. Check spawn chevrons, amber launch arrows, and colored ramp lines from the driving camera. Drive up each ramp from the midfield side and check that it merges smoothly onto the deck.<br>2. Drive over both amber route vents and purple stage vents: verify the vent whoosh SFX plays cleanly with pitch variety, the updraft column + rotor visibly surge, and local launches give a crisp camera punch.<br>3. Hold a raised SIDE A/B stage: confirm bots contest you via both the ramps and the route vents, and ramming a bot off from the stage awards the HIGH GROUND scoring bonus while KOs flash the stage lights/EQ/festoons. |
| High | NET-LAG-PT-2 — non-host stays visually stable `[2pc]` | **Owed: Wyatt playtest — NET-LAG-PT-2 — prod `22608488`, Worker `02874c29`, input/boost/hop follow-up.** Assets verified; production Friends 14/14. Human feel is not yet verified.<br>1. Hard-refresh https://www.cartclash.lol/?diag=1&nettest=1 on both machines. Play Friends for two minutes.<br>2. Change steering direction quickly. Charge and release boost, then keep driving until the boost ends.<br>3. Hop near the other cart while both players move. Repeat with the other machine as host.<br>4. FAIL if the non-host snaps, loses current steering, gains extra hop motion, or changes speed after boost should end. Press F8 on both machines. |
| Low | SHARD-PT-2 — fifth human overflows to quickplay2 `[2pc]` | **Owed: Wyatt playtest — SHARD-PT-2 — the 5th concurrent Quickplay human lands on quickplay2 instead of "couldn't join".** Launch-day / public-post check — needs five real humans (Wyatt deferred 08-05). Rig already 5/5; SHARD-PT-1 PASSed on prod `9c333d1`. Prefer analytics: any `quickplay_shard_assigned` with `hops > 0` or `shard !== quickplay` counts.<br>1. When five humans can join Quickplay at once (public post), watch the 5th seat.<br>2. FAIL if they get the dead-end couldn't-join toast with no hop. PASS if they seat on an overflow shard (or analytics shows hops greater than 0).<br>3. Skip / leave open until launch day — do not FAIL for lack of five people. |
| Medium | STORE-SUCTION-DRIFT-PT-1 — inward dust at the voids | **Owed: Wyatt playtest — STORE-SUCTION-DRIFT-PT-1 — the drifting motes should clarify suction without becoming visual noise.** Local build (`npm run dev:local`), not deployed.<br>Wyatt FAIL 12-11 — if its there i haven't noticed it.<br>1. Open Solo → The Storerooms on High. Stop just outside a corner void and watch the sparse motes: they should drift inward toward the opening, then fade rather than stream outward or hang motionless.<br>2. Drive and ram near the band. The motes should remain subtle and must not resemble pickups, obscure carts, or replace the existing amber hazard ring.<br>3. Repeat on Low and check all four voids retain some inward drift with no popping or shader artifacts. |
| Medium | STOREROOMS-FLOOR-PT-1 — wet floor, fallen sign, kill-edge read | **Owed: Wyatt playtest — STOREROOMS-FLOOR-PT-1 — the Storerooms floor story (STOREROOMS-WETFLOOR-1, STOREROOMS-EDGE-1).** Local build (`npm run dev:local`), not deployed.<br>Wyatt FAIL 12-11 — the wet floor sign needs to go but the rest if it is gtg.<br>1. Solo → The Storerooms. Drive to the stain under the ceiling gap near the east shelves: it should read as a DARK wet patch with a moving sheen and a hard tide line — not a flat grey decal. Check the fallen yellow sign beside it reads as a knocked-over A-frame at cart distance.<br>2. Look at the stain that sits on the void ramp (north-west void, west side): it must sit ON the ramp, not hover over the hole.<br>3. Drive up to any void lip and stop: there should be a hard light line where the floor's slab section is exposed, then darkness — the edge should look like a floor that has thickness.<br>4. Drive a full lap 3–5 m outside a void and check the worn approach band is a SQUARE halo hugging the hole, not a circle ballooning off the face midpoints.<br>5. Confirm nothing about cart handling changed at the lip (no new bumps, no new colliders) and frame rate is unchanged. |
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

ARENA-FORMS-PT-1, CHECKOUT-FINALE-PT-1, CHECKOUT-GRAYBOX-PT-1, CHECKOUT-REGISTER-PT-1, CHECKOUT-SHADOW-PT-1, JOIN-STORAGE-PT-1, MENU-LOGO-SPARK-CLIP-PT-1, NIGHT-SHIFT-DECK-LIGHT-PT-1, NIGHT-SHIFT-LOOK-PT-1, ONBOARD-PLAY-PT-1, RAVE-FLOOR-PT-1, RAVE-FLOOR-READABILITY-PT-1, RED-ROCK-MUSIC-PT-1, RED-ROCK-QP-PT-1, RED-ROCK-RIM-PT-1, SLICKROCK-CACTI-PT-1, SLICKROCK-DISTANCE-PT-1, SLICKROCK-GRAYBOX-PT-1, SLICKROCK-GROUND-PT-1, SLICKROCK-LIFE-PT-1, SLICKROCK-PAN-1-PT-1, SLICKROCK-PLAY-PT-1, STORE-LANDMARKS-PT-1, SUNDIAL-CENTER-PT-1, SUNDIAL-GFX-READABILITY-PT-1, NIGHT-SHIFT-DECK-LIGHT-1, SUNDIAL-GFX-READABILITY-1, SUNDIAL-SHADOW-1, SUNDIAL-HOLO-GLITCH-1, SUNDIAL-HOLO-REGISTER-1, RAVE-FLOOR-READABILITY-1, RAVE-SILHOUETTE-1, RAVE-WORLDWEAR-1, RAVE-STAGE-NEON-1, RAVE-BEAT-1, RAVE-PIT-ALBEDO-1, NIGHT-SHIFT-PRACTICALS-1, SLICKROCK-HAZARDS-1,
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
