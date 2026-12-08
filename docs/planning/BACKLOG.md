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
| **1** — NOW (player-facing correctness) | 🟡 active | **NIGHT-SHIFT-PICKER-1** then **NIGHT-SHIFT-QP-1** |
| **2** — PRE-SHIP (before public post) | ✅ drained | 08-18 **CUSTOMIZE-SPAM-1** · **CUSTOMIZE-SPAM-PT-1** Wyatt PASS |
| **3** — WYATT LANE (blocked on you) | ✅ drained | 08-17 **TRUST-1** · **LEADERBOARD-1** cut from V2 |
| **4** — PERF RESIDUAL (measure-first) | 🟡 queued | **PERF-CLASSIC-IGPU-1** CLOSED 08-18 (gap named: render ≈ 90% of vis) · WARM-SOLO-1 · PERF-WATCH-1 · NET-PERF-1 / NET-PERF-3 |
| **5** — SWEEP (cheap Lows) | 🟡 queued | MOTION-A11Y-1 · 08-16 audit Lows |
| **6** — LAUNCH DAY | ⏳ waiting | **SHARD-PT-2** — 5th concurrent human → `quickplay2` |
| **7** — LATER (post-launch / parked) | 🧊 parked | **DEEPSEC-2** · BRAND-1 · Tech Debt · taste-gated Design · AQ-RING-CLEAR-1 |

**Department tables — how much open work is where** (🟢 = shippable, everything else needs work):

<!-- BEGIN GENERATED counts — npm run backlog. Do not hand-edit. -->
| Department | Open | High | Medium | Low |
|---|---:|---:|---:|---:|
| [Engineering](#engineering) | 13 | 2 | 4 | 6 (+1 partial) |
| [Art](#art) | 2 | 1 | 1 | 0 |
| [Design / Gameplay](#design--gameplay) | 13 | 5 | 8 | 0 |
| 🟢 [Playtest owed](#playtest-owed) | 54 | 17 | 33 | 4 |
| [Tech Debt](#tech-debt) | 14 | 0 | 3 | 11 |

**96 open rows total.**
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
2. **PERF-WATCH-1** — auto-quality step-up path decision.
3. **NET-PERF-1** residual / **NET-PERF-3** — rewind-replay / alloc only. New rubber-band evidence is **NET-LAG-1** (Block 1).

**Block 5 — SWEEP (cheap Lows; one commit each).** Quiet-window picks; browser-gated items need you in-game.
Landed 08-17 — **CART-HUE-RED-1** (red-end snap `0xff2233`); Wyatt PASS 08-17.
Landed 08-17 — **CART-HUE-CUBES-1** (Cubes faces stay in the selected neon family); Wyatt PASS 08-17.
Landed 08-17 — **SPILL-RAM-CREDIT-1** (spill credit is a real spill, not a ram); Wyatt PASS 08-17.
1. **MOTION-A11Y-1** — needs definition of done first (which motions, how much).
2. 08-16 audit Lows, top first: **HOST-PRESENT-ORDER-1** · **ZOMBIE-ROOM-RESET-1** · **DEMOTE-COUNTDOWN-1**.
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
- Structure debt after multiplayer is proven: **DIR-1** · **CB-SEAM-2** · **BUNDLE-KEY-1** · **LATE-BIND-1** · **COMPOSER-ORDER-1** · **GLTF-1** · **DUAL-1** · **TS-1** · **TOOL-1** · **BACKLOG-GATE-2** · **PARTY-SERIALIZE-1**.
- Taste-gated Design: **CLUTCH-SLOMO-1** — only on new evidence or explicit pull-forward.

---
## Engineering

Rows follow work-order rank: High (Block 1) → Medium (Block 2, then Wyatt-blocked, then perf) → Low (Block 5). Do not pick a lower row while a higher one is open.

| Pri | Item | Notes |
|-----|------|-------|
| High | NET-LAG-1 — Friends/QP lag + rubber-band before playtest | **Shipped 09-28: `22608488`, Worker `02874c29-953d-49de-9989-2581dfcb4a1e`.** Ordered input, host boost-end timer ownership, and presentation-only remote hops. No smoothing or replay-budget change. Full QA 2,500/2,500; complete battery 8/8, 118/118 checks (`battery-2026-09-28T06-04-20-766Z.json`, same source before commit); production Friends 14/14. Live `index-dLCpaKQI.js`: 28 refs, zero missing; netcode/gameplay bytes match the build. **NET-LAG-PT-2** remains open; automation does not prove two-PC feel. |
| High | RAM-ARREST-1 — silent ram on solver-arrested qualified contact | **Filed 09-14 from SNAP-FINITE-PT-1 FAIL** (silent non-host rams ~50%, no SFX). Lever: presentation fallback from pre-step closing when live post-collision reads ~0 (`simulation.js` `applyRammingImpulse` + `ramKnockbackForClosing` + `fireRamContactPresentation`). Physics (`pendingRam`), combo tier, host tail stay live-gated (AI-1). Tests: `tests/effects/optimisticLocalHitFx.test.js` +3. Retest: **SNAP-FINITE-PT-1** `[2pc]` + F8 both machines (owed — no F8 rig this wave). |
| ~~Medium~~ | ~~PERF-CLASSIC-IGPU-1 — Classic holds ~30 fps on Intel UHD after rsm 0.7~~ | ~~**Filed 08-18 from cap-371.** Friends Classic 33.8 fps vs Sundial 51–55; fewer draws (285 vs 310), +316k tris, +7.5 ms vis / +11.5 ms cpu. GPU wait almost same (unacc 7.3 vs 6.3). Wave B instrument: F8 `loopRound.visRenderMeanMs` / `visSyncMeanMs` / `visFxMeanMs` / `visHudMeanMs` / `visOtherMeanMs`. Do not ship `recordbody` until a clean cell. Do not reopen **PERF-PASS-1**. Wyatt sign-off on any look change.~~ **CLOSED 08-18 (wave B).** cap-372 names the gap: **render ≈ 90% of vis** — `visRenderMeanMs` 9.09 of `visMeanMs` 10.09; sync 0.41 / fx 0.13 / hud 0.40 / other 0.05 ≈ 1.0 ms total. Round `meanMs` 20.98 (fps 47.67), `pass: false`. The `recordbody` render lever is gated on a clean cell, not sync/fx/hud. Do not reopen **PERF-PASS-1**. A Classic render-path lever, if pursued, is a separate card. |
| Medium | WARM-SOLO-1 — solo post-`carts-ready` stall (WARM-IGPU-1 residual) | Laptop A cap-206 (**solo**) took a 6.4s longtask ~1.9s after `carts-ready`, inside the countdown. WARM-IGPU-1's Lever A does **not** cover it: arena rotation is quickplay-only, and solo's flyover warm already runs inside `ensureSessionCartsReady`. Proxy evidence says the residual is driver-side first-draw cost (a 13.1s menu-warm frame carried only 235ms of attributed span time), so raising budgets will not help. Candidate mechanism worth checking first: scene content added *after* the warm pass (CSS2D nametags, cargo bays — CARGO-RACE-1's self-heal adds 18–30 meshes per cart, announcer/VFX) introduces new materials whose programs link at the first live countdown draw. **Work only on real telemetry** (`warmupSettle` / longframe spans from a weak-GPU playtester), never on speculation — no iGPU hardware available to reproduce. |
| Medium | PERF-WATCH-1 — auto-quality step-up path | Wave 1 landed (scale-up only). 17ms / 8-window / 30s ratchet. Wave 2 (tier-up) stays open. Playtest: **PERF-WATCH-PT-1**. |
| Medium | PARTY-SERIALIZE-1 — `structuredClone` → flat serializer in `party/index.ts` | Only after profiling shows it matters. |
| 🟡 Partial | NET-PERF-1 — reconcile rewind-replay cost | Caps shipped; residual if retest still rubber-bands. |
| Low | HOST-PRESENT-ORDER-1 — `host_present` deletes the away flag before the cooldown gate; host-return reclaim dead in its own 5s window | **Filed 08-16 from the gameplay bug audit (adversarially reviewed).** [party/index.ts](../../../party/index.ts) ~478-483 consumes `#awayHostIds` before the cooldown check, so the client's 5s retry (`netcode.js` ~2877-2883) finds nothing to reclaim — a host returning within 5s of an away-migration (the common quick tab-switch) can never get the role back. Symmetric: `host_away` sent inside the cooldown is never retried (one-shot timer), so a starved hidden host keeps authority. Role-quality only; no corruption. |
| Low | ZOMBIE-ROOM-RESET-1 — `onConnect`'s empty-room phase reset runs before the reap pass that invalidates its input | **Filed 08-16 from the gameplay bug audit (adversarially reviewed).** The nuke-stale-state decision reads human slots at party/index.ts ~1064-1072, but reap + orphan reconcile run after it (~1085-1093) — in an all-zombie room (every `onClose` lost), the lone new joiner is promoted host of a stale `running` round whose `startedAtMs` is long expired → odd immediate end / SD entry on join. Self-resolving but a broken first experience; sibling of ZOMBIE-HOST-PICK-1. |
| Low | DEMOTE-COUNTDOWN-1 — demoted host keeps armed countdown timers; `startRunningAt` lacks an isHost guard | **Filed 08-16 from the gameplay bug audit (adversarially reviewed).** `applyHostMigration` never invalidates the old host's `roundCountdownTimeoutId`, and unlike `startCountdown` / `resumeCountdownAsNewHost`, `startRunningAt` ([roundLifecycle.js](../../src/orchestration/roundLifecycle.js) ~758) has no `isHost` check — a demoted client can locally flip itself to running ~a clock-skew early. Defused by the next authoritative `host_round`; cosmetic flicker only. |
| Low | MOTION-A11Y-1 — `prefers-reduced-motion` doesn't actually reduce any motion | **Filed 08-05, spun out of TIER-DEFAULT-1's lever 4.** The OS accessibility flag was, until TIER-DEFAULT-1 closed, silently forcing the graphics quality tier to Low (cap-287/288: the same Intel box booted Low with Windows animations on and Medium with them off). TIER-DEFAULT-1 fixed the *tier* side (reduced-motion now demotes one rung inside `defaultTierForCaps()` — [gpuCaps.js](../../src/utils/gpuCaps.js) — instead of hard-pinning Low), but that was always an interim: reduced-motion should reduce **motion**, not graphics fidelity. Nothing currently reads the flag for motion at all. Candidates once picked up: attract-camera spin/drift, cart-impact screen shake, KO/win screen flash, any continuous idle animation loop. Needs a definition-of-done pass (which motions, how much) before it's a code card. |
| Low | NET-PERF-3 — p2p per-message buffer copy | Only batch if F8 shows alloc pressure after NET-PERF-1. |
| Low | AQ-RING-CLEAR-1 — autoQuality clear sample ring on every window eval | **Reserve only** if Wave 2 entry grace still demotes on retest. Comment in autoQuality.js already notes the ring can poison up to 3 windows. Own commit if needed; not in main batch path. Moved out of Playtest owed 08-14 (not a human check). |


## Art

| Pri | Item | Notes |
|-----|------|-------|
| Medium | NIGHT-SHIFT-DETAIL-1 — rooftop stages, AC readability, and denser Night Shift city | **Implemented locally 12-01.** Two speaker stages with equalizers and festoons, AC grilles with route and vertical symbols, marked deck edges, and a tower marquee. New facade trim, midrise silhouettes, and a lit street grid give the city depth. Visual-only Standard card. Review in **NIGHT-SHIFT-DETAIL-PT-1**. |
| High | NIGHT-SHIFT-STAGE-CLEAR-1 - clear the raised fight decks | **Implemented locally 12-01.** Removed the two speaker towers and crate from each raised deck, including their six colliders. Deck supports now meet the slab edge and the east equipment turns 180 degrees. Review in **NIGHT-SHIFT-STAGE-CLEAR-1-PT-1**. |

## Audio

| Pri | Item | Notes |
|-----|------|-------|
**AUDIO-RAM-IMPACT-1 closed 08-21 — Wyatt PT PASS on prod `67778a9f`**
(`crashVolumeFloor` 0.45 + curve ×1.0, plus soft contact taps for sub-minSpeed
touches). Full writeup in completed-work.md.

## Design / Gameplay

| Pri | Item | Notes |
|-----|------|-------|
| High | NIGHT-SHIFT-PICKER-1 — Night Shift selectable in the arena list | **Implemented locally 12-01.** Night Shift is fourth and always available in Solo and Friends. The picker uses the production arena list. Loading and countdown show Night Shift, with existing Cart Rave tracks and a crowd bed in the round. Verify a Solo round and a Friends host plus guest with **NIGHT-SHIFT-PICKER-PT-1**. Lane is Standard. |
| High | NIGHT-SHIFT-QP-1 — Night Shift in Quickplay rotation | **Top 09-18 (Wyatt).** Depends on **NIGHT-SHIFT-PICKER-1**. Player: a public Quickplay room can roll Night Shift. Files: `shared/arenaPool.js` `QUICKPLAY_ARENA_IDS`, `src/levels/arenaCatalog.js` `quickplay: true`. Catalog music + ambience bed must be non-empty (arenaCatalog test). Prefetch uses the same pool. Worker initial arena pool must match catalog order (QP-ORDER-1). Lane: **Critical** (shared arena pool / public rooms). Fail if Night Shift never appears in QP, if `testArena` leaks into MP, or if catalog quickplay ids drift from `QUICKPLAY_ARENA_IDS`. After implementation: Wyatt checks that Quickplay can start on Night Shift. Do not ship without PICKER. |
| Medium | CLUTCH-SLOMO-1 — Clutch slow-mo (Pass 5 deferral) | ✅ shipped 09-14 Worker `c214c758` (VERIFY_OK `index-D28UWcmx.js`). SD-win latch + ~1.2s slow-mo; **CLUTCH-SLOMO-PT-1** owed. |
| Medium | FEEL-POLISH-1 — Hop input buffer, heavy-ram micro-hitstop, combo pitch & heavy-hit BGM low-pass dip | **Implemented locally 12-02.** (1) `110 ms` client-local hop input buffer (`attemptLocalHop` / `drainBufferedLocalHop`, cleared on death/respawn/non-running); (2) `30 ms` presentation-only micro-hitstop + `60 ms` blend on heavy boosted rams (`heavyHitStopMinIntensity: 0.55`, `max-of` against `80 ms` KO hitstop, `prefers-reduced-motion` safe); (3) combo-scaled `killConfirm` playback rate (`1.0 → 1.08 → 1.16 → 1.25`) + `180 ms` BGM low-pass dip (`pulseMusicLowPass`) on heavy hit taken (yields to Sudden Death). Review in **FEEL-POLISH-1-PT-1**. |
| High | TOUCH-SLAB-1 — Mobile Fight Night slab controls, Long Press boost tension & joystick Rubber Banding | **Implemented locally 12-08.** Removed `backdrop-filter: blur(6px)` from `#game-touch-controls`, unified BOOST/HOP and joystick ring to Fight Night Neobrutalism ink slabs (`--ui`, `--slab-shadow`), added Long Press charge compression + Overshoot release pop (`is-release-pop`), and added visual-only `<= 6px` joystick Rubber Banding with Spring rebound (`computeRubberBandOffset`), all gated for `prefers-reduced-motion`. Unit tests: `tests/ui/touchControls.test.js` (3/3). Review in **TOUCH-SLAB-1-PT-1**. |
| High | LOBBY-OPT-1 — Optimistic READY UP!, staged P2P handshake states & debounced menu writes | **Pulled forward 12-08 (Wyatt).** Instant Optimistic UI flip on `READY UP!` → `READY!` with Spring confirmation (reconciles on server snapshot), staged Perceived Latency micro-states on Friends lobby lanes (`JOINING AISLE` → `LINKING PEER` → `READY`), Optimistic copy-invite feedback, and Debounced player-name (`180ms`) / custom-hue (`80ms`) persistence. Files: `src/hud.js`, `src/ui/cart-rave-menu.js`, `src/ui/styles/hud.css`. Lane: **Standard**. |
| High | HUD-FEED-FLIP-1 — Kill-feed FLIP stack reflow + Overshoot/Glitch emphasis on combos & spills | **Pulled forward 12-08 (Wyatt).** Smooth transform-only FLIP reflow when new transaction-log rows prepend (no jarring snap), Overshoot + Halftone pop on `+N` score floats and combo tier-ups (`RAMPAGE`/`SAVAGE`/`CARNAGE`), and subtle Glitch emphasis on marquee/spill rows. Files: `src/hud.js`, `src/animations.js`, `src/ui/styles/hud.css`. Lane: **Standard**. `prefers-reduced-motion` uses instant prepend without glitch. |
| Medium | FEEL-IMPACT-1 — Marquee KO Duotone Impact Frame + victim spill/doomed Glitch & aberration pulse | **Pulled forward 12-08 (Wyatt).** Presentation-only 1-frame (`16ms`) Duotone Impact Frame on `SAVAGE`/`CARNAGE`/`LEADER DOWN`/Sudden Death KOs and `20ms` rim flash on max-charge rams (`intensity >= 0.72`), plus victim spill/doomed HUD Glitch shear and Chromatic Aberration pulse returning cleanly to arena base (Rule 2). Gated on `prefers-reduced-motion` + Impact Flashes settings toggle. Files: `src/orchestration/cartOrchestration.js`, `src/frameVisuals.js`, `src/hud.js`, `src/ui/styles/hud.css`. Lane: **Standard**. |
| Medium | RESULTS-RECEIPT-1 — Thermal receipt Typewriter reveal & PA Text Scramble verdict | **Pulled forward 12-08 (Wyatt).** Staggered thermal-receipt Typewriter line reveal (`35ms`/line), PA verdict Text Scramble (`240ms`), Overshoot stamp on `1ST` badge, and clean CSS-owned defeat title color without blocking Play Again. Files: `src/ui/resultsOverlay.js`, `src/orchestration/roundLifecycle.js`, `src/ui/styles/results.css`. Lane: **Standard**. `prefers-reduced-motion` renders full text immediately. |
| Medium | INPUT-COYOTE-1 — 100ms Coyote Time hop forgiveness after leaving arena/pit edges | **Pulled forward 12-08 (Wyatt).** Pair `hopBufferUntilMs` with a `100ms` Coyote Time grace window after `lastGroundedAtMs` (gated on `vy <= 0.5` and `!hoppedSinceGrounded` so air/chain-hops stay impossible), validated consistently on host and predicting client. Files: `src/orchestration/cartOrchestration.js`, `src/config.js` (`CONFIG.cart.hopCoyoteMs`). Lane: **Critical** (physics & host/client hop authority). |
| Medium | MENU-TACTILE-1 — Desktop Magnetic Button / 3D Tilt + mobile Swipe Actions / Scroll Snap | **Pulled forward 12-08 (Wyatt).** Desktop-only (`(hover: hover) and (pointer: fine)`) `±3px` Magnetic Button pull on primary CTAs + 3D Tilt on arena cards, plus mobile horizontal Swipe Actions & Scroll Snap on How-To-Play slides and arena picker. Preserves `MENU-SHORTWIN-1` (1077×606). Files: `src/ui/cart-rave-menu.js`, `src/ui/styles/cart-rave-menu.css`, `src/ui/styles/stickers.css`. Lane: **Standard**. |
| Medium | SETTINGS-SHEET-1 — Progressive Disclosure for advanced settings + mobile Bottom Sheet / Drawer | **Pulled forward 12-08 (Wyatt).** Group advanced graphics/debug controls under Progressive Disclosure and render Pause/Settings on narrow/mobile viewports as a thumb-reachable Bottom Sheet / Drawer with Spring transition, keeping primary actions visible without scroll. Preserves `PAUSE-SLIDER-DELAY-1`. Files: `src/ui/pauseOverlay.js`, `src/ui/cart-rave-menu.js`, `src/ui/styles/pauseOverlay.css`. Lane: **Standard**. |
| Medium | COUNTDOWN-KINETIC-1 — Kinetic 3–2–1–GO beat choreography with Overshoot & Text Stroke | **Pulled forward 12-08 (Wyatt).** Authoritative-clock-locked Kinetic Scale + Overshoot stamp choreography for 3–2–1–GO beats with crisp Text Stroke so launch timing reads in peripheral vision without altering `MSG.gameStart` or `COUNTDOWN-SYNC-1`. Files: `src/hud.js`, `src/animations.js`, `src/ui/styles/hud.css`. Lane: **Standard**. |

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
| High | TOUCH-SLAB-1-PT-1 — Mobile Fight Night slab controls, boost charge pop & joystick edge pull | **Owed: Wyatt playtest — TOUCH-SLAB-1-PT-1 — mobile controls read as crisp opaque slabs with smooth FPS, charged Boost pops on release, and the stick ring pulls slightly at max tilt.** Local build (not yet deployed).<br>1. Open Cart Clash on a phone (or mobile touch emulator) and start a Solo round: verify BOOST, HOP, and the joystick ring read as crisp dark-ink slabs with sharp borders and zero blurry glass halo over the arena.<br>2. Hold BOOST to charge and then release: verify the button compresses while charging, fills cleanly behind the label, and gives a quick pop when released.<br>3. Drag the joystick all the way past its outer rim and let go: verify the outer ring nudges slightly toward your thumb and springs smoothly back to center on release without affecting steering.<br>4. Verify FPS stays smooth and controls sit cleanly above the bottom score bar in both portrait and short landscape. |
| High | NIGHT-SHIFT-GFX-STAGE-1-PT-1 - Night Shift club stage plinths (subwoofers, coping, LED dancefloor) and AC turbine wells (bellmouths, 6-blade rotors) | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-STAGE-1-PT-1 - Side A/B stages read as engineered touring concert platforms and AC launchers read as recessed circular industrial turbines with zero collider or clearance changes.** Local build (pushed, not yet deployed).<br>1. Inspect the West (Side A) and East (Side B) stage plinths from all sides on High: verify recessed dual-18" subwoofer arrays, vertical backlit acrylic channels, base kick-plates/latches, cliff-facing service ribs, and flush steel perimeter coping on the 12m×12m top.<br>2. Launch onto both stage tops: verify the 4×4 diode LED floor tiles read crisply without bloom glare and the 12m×12m deck remains 100% open with zero snagging.<br>3. Drive up to and launch off all four AC turbine wells (route amber + vertical magenta): verify circular steel bellmouth collars, 4-spoke guard frames, recessed slats, beveled neon chevrons/diamonds, and smooth 6-blade spinning rotors underneath with zero z-fighting or launch physics change.<br>4. Repeat on `?preset=low` and verify crisp stage/turbine readability, deep blacks, and smooth FPS. |
| High | NIGHT-SHIFT-GFX-RIM-1-PT-1 - Night Shift connected marquee tubing, below-grade rim coping/corbels, and corner spawn deck framing | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-RIM-1-PT-1 - Night Shift marquee reads cleanly as NIGHT SHIFT, the outer roof drop has thick below-grade rim architecture, and corner spawn structures look engineered.** Local build (pushed, not yet deployed).<br>1. View the North/South tower fascia on High from outside the edge or flyover: verify the glowing marquee reads cleanly as NIGHT SHIFT with continuous diagonal strokes on N, G, and S (no broken horizontal bars), anchored by top hanger brackets and end-cap accent bolts.<br>2. Pan along all four outer roof edges: verify stepped cornice coping, rainwater scupper spouts, and cantilevered steel corbel ribs strictly below the drop edge with zero obstruction to carts falling off.<br>3. Drive up to and circle all four corner spawn structures: verify the flush three-side deck trim, cyan underside soffit strip, cantilevered underside brackets, kickplate hazard dashes, and side electrical junction/conduit detail with unchanged bounce/clearance.<br>4. Repeat on `?preset=low` and verify crisp silhouettes, deep blacks, and smooth FPS. |
| High | NIGHT-SHIFT-GFX-GRID-1-PT-1 - Night Shift orthogonal city-block grid, directional rolled-membrane roof, and clean building crowns | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-GRID-1-PT-1 - Night Shift skyscrapers sit on an orthogonal downtown street grid, random mid-wall blocks are gone, and the playable roof has directional rolled-membrane detail.** Local build (pushed, not yet deployed).<br>1. Start Solo on Night Shift on High and pan 360° around the skyline and down over all four edges: verify buildings sit squarely inside orthogonal X/Z city blocks aligned with the avenues below, with zero crooked towers straddling roads, zero bare yellow waffle floor, and the moon vista cleanly framed.<br>2. Inspect the surrounding building walls and rooftops: verify random mid-wall neon blocks and one-sided protruding rods are gone, replaced by clean four-sided crown trim and centered rooftop mechanical penthouses.<br>3. Look across the playable rooftop, raised stages, and corner spawn decks: verify directional East-West rolled roofing sheets, staggered cross-seams, structural expansion battens, and scuffed tire wear lanes (no uniform bathroom-tile squares and no white corner glare).<br>4. Reload with `?preset=low` and verify deep night blacks, crisp grid-aligned city silhouettes, and smooth FPS. |
| High | AI-QA-PT-1 — NPC AI deep QA pass (Storerooms void/pit safety, Hard tactics & charge cone, booth/reverse/vertical boost & hop guards, stall watchdog) | **Owed: Wyatt playtest — AI-QA-PT-1 — bots stop reversing into Storerooms voids or boosting off the outer pit, Hard bots charge-attack and ease off less when you trail, and bots never boost/hop at carts on spawn booths or upper roofs.** Local build (pushed, not yet deployed).<br>1. Start Solo Hard on The Storerooms: play 60s near the corner voids and outer rim; verify bots escape cleanly instead of reversing back into voids or boosting off the outer drop.<br>2. Still on Solo Hard (Classic or Sundial): trail by 2+ points and verify Hard bots stay aggressive and actually charge-boost at 7–12m instead of rarely charging.<br>3. Start Solo on Night Shift: park on a 3.4m high roof or linger on a spawn booth while a bot passes underneath; verify the ground bot does not boost or defensive-hop at you from below, and routes around blocked plinths cleanly.<br>4. Launch with `?diag` and verify `ai/stall_detected` events can fire on genuinely wedged NPCs (watchdog live-cart fix). |
| High | STORE-GFX-LIGHT-1-PT-1 — Storerooms warm musty fog, exposure (`0.52`), and ceiling/pile spotlight reach | **Owed: Wyatt playtest — STORE-GFX-LIGHT-1-PT-1 — The Storerooms reads as bright liminal fluorescent haze instead of pitch black, with readable center pile/far walls and genuine-black void holes.** Local build (pushed, not yet deployed).<br>1. Open Solo → The Storerooms menu preview and enter a Solo match (High, POST-FX ON): verify the center furniture pile, bots, opposite booths, and far perimeter walls/shelves recede into warm musty fluorescent haze rather than disappearing into pitch black.<br>2. Look up at the ceiling grid: verify lit fluorescent troffers carry a subtle warm glow all the way across the room while dead/dim fixtures remain visibly darker.<br>3. Check all four square floor void holes from both near and far angles: verify their shafts stay genuinely pitch black (Rule 3, not washed-out grey).<br>4. Reload with `?preset=low` and verify clean readability and smooth FPS. |
| Medium | FEEL-POLISH-1-PT-1 — Hop input buffer, heavy-ram micro-hitstop, combo pitch & heavy-hit BGM dip | **Owed: Wyatt playtest — FEEL-POLISH-1-PT-1 — buffered hops never get eaten, heavy boosted rams feel punchy, combo KO stings climb in pitch, and heavy hits taken briefly muffle the music.** Local build (not yet deployed).<br>1. Start Solo on any arena and hop repeatedly, tapping Hop slightly before you touch down: verify the next hop fires crisply on landing without feeling eaten, and verify you cannot double-hop mid-air or hop immediately after respawning.<br>2. Charge boost and slam an opponent hard: verify a crisp split-second impact pause on heavy boosted rams (lighter than a KO freeze, absent on light bumps) without rubber-banding or physics stutter.<br>3. Chain two or more KOs in quick succession: verify the kill-confirm chime climbs noticeably in pitch with each consecutive KO.<br>4. Let a boosting bot slam you hard: verify the music briefly muffles and snaps back cleanly, and confirm Sudden Death music stays muffled normally if triggered. |
| High | NIGHT-SHIFT-GFX-COHESION-1-PT-1 - Night Shift seamless fade-to-black city sprawl, aligned streets/plinths, and crafted rooftop club detail | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-COHESION-1-PT-1 - Night Shift seamless horizon fade, aligned 27m concrete jungle + skyscraper plinths, and cohesive backlit LED rooftop club detail.** Local build (pushed, not yet deployed).<br>1. Pan around the horizon and look down over every roof edge on High: verify the concrete jungle fades smoothly off to deep nocturnal black with zero visible skybox edge or seam.<br>2. Look down at the 3D roads below (`±51`, `±78`) and the surrounding near/mid skyscraper bases: verify the 3D streets flow seamlessly into the aligned 27m shader avenues and skyscrapers sit cleanly on dark sidewalk/podium pads.<br>3. Inspect the roof deck and Side A / Side B stages: verify the backlit LED dance-floor panels, flush steel cable-tray conduits with thin cyan/violet neon pinstriping, stage-anchored gobo club washes, and warm-tungsten + club-accent festoons.<br>4. Repeat on `?preset=low` and verify smooth FPS, clean cart/launcher contrast, and zero roof z-fighting. |
| High | NIGHT-SHIFT-GFX-POLISH-1-PT-1 - Night Shift neon-lit deck, smog-lit horizon, brighter skyline, and a working city-sprawl ground | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-POLISH-1-PT-1 - Night Shift overall visual polish.** Local build (not yet pushed or deployed). Also fixes a GLSL compile error that kept the city-sprawl ground from rendering, so COHESION-1-PT-1 step 1-2 can now be judged.<br>1. Run `npm run dev:local`, open Night Shift (`?level=rooftop`) on High, then look down over every roof edge: verify warm sodium-lit city blocks and 27m avenues glow below and fade to black with no seam.<br>2. Look at the horizon and sky from the deck: verify a thin violet/amber smog glow sits above the skyline, with brighter stars and no banding.<br>3. Stand near Side A and Side B: verify cyan and violet neon bounce on the deck and stronger club washes, with the cart and launchers still clearly readable.<br>4. Repeat on `?preset=low` and verify smooth FPS, no bounce lights, and no new shader errors in the console. |
| High | NIGHT-SHIFT-GFX-LIFE-1-PT-1 - Night Shift unobstructed spotlights, roof z-fight fix, endless city below, and rooftop club life | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-LIFE-1-PT-1 - Night Shift underground rooftop club visuals, endless city below, clean searchlights, and zero roof z-fighting.** Local build (pushed, not yet deployed).<br>1. Start Solo on Night Shift on High and look around the skyline: verify the four sweeping neon searchlights clear every building, spire, water tank, and mast with zero beam clipping.<br>2. Drive around the roof perimeter, AC launchers, puddles, and raised stages: verify zero roof or edge z-fighting, crisp flush neon club court markings & runway dashes, animated Side A/B stage floor light tiles, slow-drifting colored club washes, twinkling multicolored festoons, and rising perimeter party motes.<br>3. Look over the edge at the city below: verify the glowing infinite concrete-jungle street grid, busier traffic streams, and lower-hemisphere urban sprawl light carpet extending to the horizon.<br>4. Repeat on `?preset=low` and verify smooth FPS, clean cart/launcher readability, and zero visual glitches. |
| High | NIGHT-SHIFT-PLAY-2-PT-1 - Night Shift stage bounce, cleared props/baffles, and spaced purple launchers | **Owed: Wyatt playtest - NIGHT-SHIFT-PLAY-2-PT-1 - Night Shift stage bounce, clear floor, and purple launcher spacing/power.** Local build (pushed, not yet deployed).<br>1. Drive/ram into the raised stage plinths and watch bots chase around them: verify carts bounce cleanly off the flat stage walls instead of sticking, and bots route around plinth corners cleanly.<br>2. Circle both raised stages and check the east/west roof edges behind them: verify the flanking speakers, ground AC vents, and east/west rear lip baffles are gone.<br>3. Drive between the two purple chaos launchers (`z = ±11`) and hit them: verify generous space between them and the 10% softer (`29.25`) vertical launch height. |
| High | NIGHT-SHIFT-PLAY-1-PT-1 - Night Shift collisions, +25% AC launchers, and square-arena AI | **Owed: Wyatt playtest - NIGHT-SHIFT-PLAY-1-PT-1 - Night Shift plays cleanly with sliding walls, punchier launchers, and smart AI.** Local build (pushed, not yet deployed).<br>1. Start Solo on Night Shift and scrape/ram against the raised stage plinths, ground speakers/AC props, spawn supports, and perimeter baffles: verify carts slide/glance off cleanly (no Velcro sticking) and prop hits produce metallic clang feedback.<br>2. Hit both amber route launchers and both magenta vertical chaos launchers: verify the +25% vertical boost gives a punchy high arc that lands reliably on the raised decks without overshooting.<br>3. Play a full round against bots: verify bots stay on the roof (no unforced edge suicides), steer around plinths/props/supports without wedging, fight on the raised decks instead of driving straight off, and route through AC launchers when you camp a high roof. |
| Medium | NIGHT-SHIFT-GFX-SKYLINE-2-PT-1 - 3-style meter-scale skyscrapers and windowless trim | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-SKYLINE-2-PT-1 - Night Shift skyscraper architectural variety & clean trim.** Local build (pushed, not yet deployed).<br>1. Pan 360° around Night Shift on High: verify three distinct skyscraper styles (modern glass curtain-wall, Art-Deco limestone piers, horizontal ribbon-window) at consistent meter scale with unique per-building office lighting.<br>2. Confirm crowns, parapets, cornices, penthouses, water tanks, and billboard frames carry zero windows and zero old overlapping square window stickers appear on tower shafts.<br>3. Repeat on `?preset=low` and confirm crisp downtown silhouettes and smooth FPS. |
| Medium | NIGHT-SHIFT-GFX-SKYLINE-1-PT-1 - realistic skyscraper curtain-wall facades and silhouettes | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-SKYLINE-1-PT-1 - Night Shift realistic skyline buildings.** Local build (pushed, not yet deployed).<br>1. Pan 360° around Night Shift on High: verify all four sides of surrounding towers show crisp glass/steel curtain walls, spandrel bands, dark mechanical floors, and coherent warm/cool office lighting with zero lit windows on flat rooftops.<br>2. Verify the left spire and near landmarks read as grounded downtown high-rises with parapets/stepped crowns and that the skyline stays secondary to the playable roof and cart neon.<br>3. Repeat on `?preset=low` and confirm sharp downtown building silhouettes at smooth FPS. |
| Medium | NIGHT-SHIFT-GFX-HORIZON-1-PT-1 - skyline strobes, sweeping searchlights, and street traffic | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-HORIZON-1-PT-1 - Night Shift horizon storytelling & ambient city life.** Local build (pushed, not yet deployed).<br>1. Pan around the Night Shift skyline on High: verify pulsing red aviation strobes on distant tower crowns, four soft sweeping rooftop searchlights clear of the moon gap, and framed neon billboards.<br>2. Look over the drop-off toward the street grid below: verify subtle moving headlight/taillight glints along the road grid with zero collider impact.<br>3. Switch to `?preset=low` and verify ambient strobes/searchlights/traffic gate off cleanly at smooth FPS. |
| Medium | NIGHT-SHIFT-GFX-CENTER-1-PT-1 - animated AC launchers and stage plinth landmarks | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-CENTER-1-PT-1 - Night Shift centerpiece launchers & stages.** Local build (pushed, not yet deployed).<br>1. Drive across center on High: verify spinning turbine rotors under all four AC grilles, subtle amber/pink rising updraft shimmer (no glare/clutter), and unchanged launch trajectories.<br>2. Sight Side A and Side B plinths: verify beveled corner ribs, worn plinth texture, smoothly animating equalizer bars, and completely open/flush stage tops.<br>3. Switch to `?preset=low` and verify updraft shimmer hides cleanly while rotors and animated EQ bars remain sharp at smooth FPS. |
| Medium | NIGHT-SHIFT-GFX-ARCH-1-PT-1 - rim stanchions, corner braces, and speaker/AC props | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-ARCH-1-PT-1 - Night Shift foreground architecture & props.** Local build (pushed, not yet deployed).<br>1. Inspect all four corner spawn housings from outside the rim: confirm zero cyan braces clip through the walls and steel festoon stanchions + lantern shades read cleanly.<br>2. Drive past the flanking PA speaker stacks and AC units beside Side A & Side B: verify weathered cabinet textures, top condenser fan shrouds, speaker fly-bars/clip-meter LEDs, and zero collider change.<br>3. Repeat on `?preset=low` and verify crisp rim/baffle silhouettes at smooth FPS. |
| Medium | NIGHT-SHIFT-GFX-ATMO-1-PT-1 - sky clouds, moon halo, and wet roof | **Owed: Wyatt playtest - NIGHT-SHIFT-GFX-ATMO-1-PT-1 - Night Shift atmosphere & roof wetness.** Local build (pushed, not yet deployed).<br>1. Load Night Shift on High: verify drifting moonlit cloud wisps, smooth moon corona, urban horizon glow behind skyline towers, and Rule 3 dark zenith.<br>2. Inspect the four wet roof puddles and flush utility mats while driving: verify organic feathered rain-sheen edges (no blue ovals) and zero z-fighting.<br>3. Switch to `?preset=low` and verify clean moon halo (no cutoff ring), crisp sky depth, and smooth FPS. |
| High | NIGHT-SHIFT-CROWNS-1-PT-1 - recognize skyline | **Owed: Wyatt playtest - NIGHT-SHIFT-CROWNS-1-PT-1 - skyline orientation.** Local build.<br>1. Turn from each spawn and locate the tank and stepped office.<br>2. Cross center on Low and High and follow a rival against the skyline. |
| High | NIGHT-SHIFT-LANDING-PT-1 - read the landing span | **Owed: Wyatt playtest - NIGHT-SHIFT-LANDING-PT-1 - read the landing span.** Local build.<br>1. Approach each amber launcher and sight its matching amber jambs.<br>2. Land, turn across the platform and repeat on Low. |
| High | NIGHT-SHIFT-RIG-PT-1 - read the outer rim | **Owed: Wyatt playtest - NIGHT-SHIFT-RIG-PT-1 - read the outer rim.** Local build.<br>1. Follow the perimeter cable from spawn to spawn on High and Low.<br>2. Approach each corner and verify the drop is clear of visual obstructions. |
| High | NIGHT-SHIFT-STAGE-CLEAR-1-PT-1 - fight on both open decks | **Owed: Wyatt playtest - NIGHT-SHIFT-STAGE-CLEAR-1-PT-1 - land, turn, and fight on both open decks.** Local build.<br>1. In Solo, hit each amber AC launcher and land on its raised deck.<br>2. Drive diagonally, turn near the former speaker and crate spots, and ram a rival when available. Check for snags along the flush deck sides and compare the opposite equipment positions.<br>3. Drop back to the roof from each deck, then fall off the outer roof and confirm respawn. Repeat the deck driving check on Low. |
| Medium | NIGHT-SHIFT-STAGE-1-PT-1 - stage faces and exterior string lights | **Owed: Wyatt playtest - NIGHT-SHIFT-STAGE-1-PT-1 - stage identities and the four exterior light spans read in Solo.** Local build.<br>1. Drive by the cyan Side A and violet Side B stages from both directions. Check the face lighting and under-deck labels.<br>2. Turn past each spawn corner and follow the lights between corners. Check that the cords and bulbs hang outside the roof and that the drops are clear.<br>3. Repeat on Low. Check that all four spans and both stage faces still read. |
| Medium | NIGHT-SHIFT-ARCH-1-PT-1 — Night Shift service housings and rim readability | **Owed: Wyatt playtest - NIGHT-SHIFT-ARCH-1-PT-1 - the spawn casings and rim baffles read clearly at driving speed.** Local build.<br>1. On High, drop from spawn and circle the base of a service housing. Check that the door, louvers, and corner posts read against the deck.<br>2. Steer into the existing mid-edge baffle, then drive alongside it toward the open drop. Check that the baffle ends are clear and that the open edge still reads as a drop.<br>3. Repeat on Low. Check that the darker recessed panels and amber baffle ends stay distinct through a quick turn. |
| Medium | NIGHT-SHIFT-ATMO-1-PT-1 — Night Shift moon, stars, and sky contrast | **Owed: Wyatt playtest - NIGHT-SHIFT-ATMO-1-PT-1 - the moon and stars read on High and Low during a Solo round.** Local build.<br>1. Start Solo on Night Shift on High. Drive from spawn through the AC grilles and turn toward the open skyline. Check that the moon keeps visible markings and that its halo stays tight.<br>2. Turn along two exposed edges. Check that distant stars sit above the horizon and that cart neon, launcher symbols, and the roof drop remain clear.<br>3. Repeat on Low. Verify visible moon markings, sparse stars, dark building silhouettes, and smooth turns. |
| Medium | NIGHT-SHIFT-DETAIL-PT-1 — Night Shift art and arena readability | **Owed: Wyatt playtest - NIGHT-SHIFT-DETAIL-PT-1 - Night Shift reads as a rooftop party above a city during play.** Local build until deployed.<br>1. Start Solo on Night Shift and check that the carts, launchers, raised stages, and roof edge are easy to pick out at driving speed.<br>2. Drive across an amber arrow grille toward a stage, then across a magenta diamond grille. Verify that the symbols match the two launch directions and the stage lights leave the landing zone clear.<br>3. Repeat on Low. Look for readable roofs, clear launch arrows, a visible skyline, and smooth play through a fall and respawn. |
| Medium | NIGHT-SHIFT-PICKER-PT-1 — Night Shift is fourth and playable from the arena picker | **Owed: Wyatt playtest - NIGHT-SHIFT-PICKER-PT-1 - Night Shift is fourth and playable from Solo and Friends.** Local build until deployed.<br>1. Start from the main menu with a fresh profile. Confirm Sundial Station shows 1/4. Page left to Night Shift and confirm it shows 4/4 and is available.<br>2. Start Solo on Night Shift. Check the loading screen, countdown name, music, and crowd ambience. Finish one round.<br>3. Return to the menu, select Night Shift in Friends, and create a lobby. Invite someone and start a round. Both players should load Night Shift. |
| Medium | MENU-CONTROLS-PT-1 - arena pager, Solo difficulty, and input hints are easy to see | **Owed: Wyatt playtest - MENU-CONTROLS-PT-1 - menu controls and hints remain legible on a short desktop.** Local build until deployed.<br>1. Open the menu at 1077x606 with Solo selected. Check that both arena arrows and all three difficulty labels stand out, with the yellow fill marking the current difficulty.<br>2. Tab to the arena arrows and difficulty buttons. Look for a cyan focus ring and use Enter to change the arena or difficulty.<br>3. PASS if the input hints are easy to scan and the settings row and right-side controls clear the footer. |
| Medium | DEATH-ARENA-GFX-PT-1 — Sundial water-death plume/crown/arcs overhaul & per-arena death finishes (Cart Rave, Storerooms, Night Shift) | **Owed: Wyatt playtest — DEATH-ARENA-GFX-PT-1 — Sundial's sculpted splash crown, curved aerated geyser shader, and velocity water arcs plus arena-specific death finishes on Cart Rave, Storerooms, and Night Shift read sharply on High and Low with zero first-KO hitch.** *Prod `c5419f61` (Worker `eb3bf56c`, hard-refresh https://www.cartclash.lol/).*<br>1. Start Solo on Sundial Station (High) and knock a cart (or drive) into the ocean: verify the sculpted flared 3D entry splash crown with sunset rim glint, velocity-aligned bouncing water-spray arcs, and then on underwater detonation the curved flaring aerated geyser column breaking into frothy ribbons over the plasma shockwave and concentric ocean ripples.<br>2. Score KOs in Cart Rave's pit (verify rising neon club-haze updraft plumes + buoyant embers drifting up toward the pit lip), The Storerooms (verify warm fluorescent dust billows + fluttering flat acoustic-tile/cardboard chips), and Night Shift (verify crosswind-sheared smoke/sparks + cool skyline vapor wisps streaming downwind).<br>3. Reload with `?preset=low` across Sundial and one other arena to confirm clean Low-tier particle scaling, smooth FPS, zero first-splash/first-KO hitch, and unchanged collisions/floors — PASS if every arena's death finish feels custom-crafted for its world. |
| Medium | SHATTER-GFX-PT-1 — upgraded neon-plasma cart death explosion, velocity sparks, billowing soot & shaft flare | **Owed: Wyatt playtest — SHATTER-GFX-PT-1 — upgraded cart death explosions read sharply across arenas on High and Low with zero first-KO hitch and preserved Rule 3 blacks.** *Prod `c5419f61` (Worker `eb3bf56c`, hard-refresh https://www.cartclash.lol/).*<br>1. Start Solo on Cart Rave (High) and knock a cart (or drop) into the center pit: verify the starburst flash, turbulent Fresnel neon-plasma fireball tearing open into glowing fissures, horizontal + angled 3D shockwave rings, long velocity-aligned dual-tone spark needles ricocheting inside the pit, billowing dark soot + inner glow smoke, sculpted bent scrap bars & broken neon rods, and the brief neon bounce flare lighting up the pit shaft wall.<br>2. Repeat a KO on The Storerooms, Sundial Station (verify waterline clamp + blend with ocean splash/burst), and Night Shift — confirm explosions read crisply against both dark and bright arenas without blowing out bloom or lifting Rule 3 blacks.<br>3. Reload with `?preset=low` and score KOs to verify clean Low-tier fallback (single shockwave ring, reduced sparks/smoke, zero shaft flare, smooth FPS) and zero first-KO shader hitch — PASS if death explosions match the upgraded arena craft with unchanged gameplay/physics. |
| Medium | RAVE-GFX-BOWL-1-PT-1 — Cart Rave coliseum bowl, 4-leg lattice masts, festoon bulbs & sculpted reactive crowd | **Owed: Wyatt playtest — RAVE-GFX-BOWL-1-PT-1 — upgraded Cart Rave coliseum bowl, 4-leg lattice truss masts, hoisted parapet beacons/moat spokes, unburied festoon bulbs, and sculpted spectators with blooming twin glowsticks read cleanly on High and Low with lower draw calls.** Prod `f007ed4b` (Worker `317ddd75`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Cart Rave (High) and pan around the 3-tier coliseum bowl: verify textured dark concrete/steel bowl walls and scuffed stadium seating with aisle steps, and confirm the crowd reads as wire-basket carts mixed with sculpted arms-up cheering spectators and paired blooming twin glowsticks that stay locked in hand as they bounce (and surge on KOs).<br>2. Look up at the 12 stadium light masts (4 mid-gap searchlight towers + 8 upper-rim skyline towers) and parapet: verify open 4-leg lattice truss towers with inward-facing searchlight yokes and faceted lantern caps (all 8 sky lasers launching dead-center from the outer rim tips), plus tapered parapet beacon stanchions around the skyline.<br>3. Inspect the festoon club lights ringing the lower and mid seating decks: confirm every bulb hangs visibly above the crowd with a dark pendant fixture cap (zero buried bulbs, zero speckle in the vinyl mirror).<br>4. Reload with `?preset=low` and verify smooth FPS, proportional crowd scaling (paired glowsticks stay synced to ravers), preserved Rule 3 blacks, and unchanged gameplay/collisions — PASS if the coliseum bowl and crowd read as a packed concert arena at lower draw cost. |
| Medium | RAVE-GFX-CENTER-1-PT-1 — Cart Rave center-hung jumbotron underside/rigging & main stage LED wall, truss, line arrays & deck dressing | **Owed: Wyatt playtest — RAVE-GFX-CENTER-1-PT-1 — upgraded Cart Rave center-hung jumbotron and main stage focal landmarks read sharply on High and Low with preserved Rule 3 blacks and unchanged collisions.** Prod `f007ed4b` (Worker `317ddd75`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Cart Rave (High) and look up at the center-hung jumbotron: verify plated dark-steel housing with armored vertical corner truss bumpers, sculpted underside belly (perimeter girders, diagonal X-ribs, octagonal hub with concentric glowing magenta/cyan rings, 4 corner under-slung speaker/strobe pods), overhead square rigging truss cradle with 4 hoist blocks, suspension chains & guy cables, and crisp blooming borders/screens with live stereo EQ bars flanking `"CART RAVE"`.<br>2. Drive toward the south main stage (`+Z`) and inspect the backdrop & deck: verify the matte scuffed stage-ply deck with gaffer-tape X-marks, blooming `16 × 8 m` LED wall with dark perspective grid & live 16-band EQ bars, diagonal lattice X-braced 18 m truss towers + overhead box-truss span with 6 moving-head fixtures and sweeping live stage spotlights, raised ground-stacked dual subwoofers (sitting cleanly on the deck), and 5-cabinet angled flying line-array hangs per side.<br>3. Check the performance deck dressing: verify the hero DJ booth with 9-bar front EQ & glowing jog wheels, stylized arms-up headliner DJ with yellow visor & cyan headphones, 4 downstage wedge monitors, and stacked touring flight cases — plus crisp vinyl-mirror reflection of the stage (and zero jumbotron in the vinyl mirror).<br>4. Reload with `?preset=low` and verify clean Low-tier fallback and smooth FPS — PASS if both landmarks read as concert-grade focal hardware with preserved Rule 3 blacks and unchanged gameplay/collisions. |
| Medium | RAVE-GFX-BOOTH-1-PT-1 — Cart Rave foreground DJ spawn booths, lattice truss, DJ console/speakers & instanced pit shaft hardware | **Owed: Wyatt playtest — RAVE-GFX-BOOTH-1-PT-1 — upgraded Cart Rave spawn booths and pit shaft hardware read sharply on High and Low with unchanged launch/pit physics.** Prod `f007ed4b` (Worker `317ddd75`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Cart Rave (High) and inspect your launch booth before driving off: verify the bolted diamond-plate steel deck with glowing recessed booth-colored seams (no flat plastic color wash), beveled under-deck chassis/corner bumpers, diagonal X-braced corner truss towers with angled par-can beacon housings & breathing lenses, and framed acoustic equalizer scrim side panels.<br>2. Look behind spawn at the DJ gear cluster: verify the backlit mixer console (rainbow VU ladders, hot-cue pads, EQ knobs, faders), dual turntable plinths with tonearms over the 12" vinyl records, and pebbled black tolex speaker stacks with corner guards, front-only perforated grilles, and recessed woofer/mid driver cones.<br>3. Drive off the launch booth and drop into the pit to inspect the flanged vertical I-beam ribs, merged horizontal ring beams, collared service pipes, and mid-bay graphic-only club neon EQ light panels (zero text) — confirm launch clearances, booth colliders, pit wall ricochets, and floor feel are completely unchanged.<br>4. Reload with `?preset=low` and verify sharp booth geometry and smooth FPS — PASS if booths and pit hardware read as handcrafted club gear with preserved Rule 3 blacks and unchanged physics. |
| Medium | RAVE-GFX-ATMO-1-PT-1 — Cart Rave Fresnel volumetric spotlights, tapered mast-aligned lasers, moat haze & sculpted sky craft | **Owed: Wyatt playtest — RAVE-GFX-ATMO-1-PT-1 — upgraded Cart Rave overhead spotlights, tapered sky/stage/moat lasers, club haze, and ringed planet/UFOs read cleanly with preserved Rule 3 blacks.** Prod `f007ed4b` (Worker `317ddd75`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Cart Rave (High) and drive around the vinyl: verify the 5 overhead spotlights sweep diagonally with soft Fresnel edges and zero vertical stair-stepped stripe artifacts, and their floor pools stay on the groove band without blowing out the `CART RAVE` center label.<br>2. Look up past the jumbotron and upper rim: confirm the 8 sky lasers launch directly from the 8 upper-rim mast beacon tips and arc inward cleanly, all 46 lasers show smooth tapered cores with glowing aperture hotspots and zero hard chopped ends, and overhead moving-head lamp housings/drop pipes sit above the spotlight cones.<br>3. Check the sky backdrop above the parapet: verify the banded ringed planet has a soft Fresnel glow (no hard pink ring edge), the two UFO cruisers read as sculpted dark-metal saucers with neon rings (not flat grey domes), and subtle moat haze drifts above the outer rim without lifting floor blacks or showing up in the vinyl Reflector.<br>4. Reload with `?preset=low` and verify smooth FPS and intact Low-tier budget — PASS if atmosphere/sky/lasers read sharply with preserved Rule 3 blacks and zero floor/physics changes. |
| Medium | STORE-GFX-PERIMETER-1-PT-1 — Storerooms perimeter walls, shelves, doorways, pit-ring silhouettes & broadloom carpet | **Owed: Wyatt playtest — STORE-GFX-PERIMETER-1-PT-1 — upgraded Storerooms perimeter walls, shelving bays, recessed doorways, pit-ring silhouettes, and tufted broadloom carpet read cleanly on High and Low.** Prod `39157b24` (Worker `05e0595e`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on The Storerooms (High) and drive across the arena floor: verify it reads as continuous worn tufted commercial broadloom carpet with subtle fabric sheen and zero checkerboard tiles or moiré rings.<br>2. Inspect all four perimeter walls from the arena edge: check de-latticed yellowed damask wallpaper with natural ceiling-down damp stains, concrete pillars with plinths, capitals & drab storage bay placards, twin upper electrical conduits, painted wood shelves with jittered cartons & edge ticket strips, and the grounded slumped endcap.<br>3. Inspect the unobstructed recessed wall doorways (including the `"STAFF ONLY"` lit hallway door and dark corridor door) plus the pit-ring silhouettes: multi-tier supermarket gondolas, double-stacked wooden pallets, and the dead checkout lane (conveyor belt, CRT register, lane-number cube pole, leaning stanchion).<br>4. Drop into the pit and scrape along the perimeter edges to confirm floor physics, chamfer lips, pit corridor clearances, and wall slide feel are completely unchanged.<br>5. Reload with `?preset=low` and verify sharp carpet, walls, doorways, and smooth FPS — PASS if the carpet reads as authentic Backrooms broadloom carpet, perimeter/pit architecture reads cleanly with preserved Rule 3 blacks, and collisions/feel are unchanged. |
| Medium | STORE-GFX-PILE-1-PT-1 — Storerooms centerpiece office furniture pile (5-star chairs, pedestal desks, filing cabinets, 3-cushion couches, CRT monitors) | **Owed: Wyatt playtest — STORE-GFX-PILE-1-PT-1 — upgraded Storerooms centerpiece furniture pile reads as sculpted worn office furniture and leaves pile collisions unchanged.** Prod `39157b24` (Worker `05e0595e`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on The Storerooms (High) and circle the center furniture pile: verify the filing cabinets show readable charcoal drawers with metallic label frames & pull bars, desks have modesty panels and drawer pedestals, couches have 3 segmented cushions & feet, chairs have 5-star swivel caster bases & armrests, and the peak CRT monitors show recessed dark-glass screens.<br>2. Ram and scrape around the base and sides of the pile to confirm the convex-hull collision feel and slide-off behavior are unchanged (no wedging or new invisible snags).<br>3. Reload with `?preset=low` and verify sharp silhouettes, readable drawers/CRTs, and smooth FPS.<br>4. PASS if the pile reads as authentic worn office furniture with deep crevice shadows, preserved Rule 3 blacks, and unchanged collisions. |
| Medium | STORE-GFX-BOOTH-1-PT-1 — Storerooms grounded mezzanine booths, H-columns, guardrails, fabric dividers & wood pallets | **Owed: Wyatt playtest — STORE-GFX-BOOTH-1-PT-1 — upgraded Storerooms spawn booths read as grounded industrial mezzanines and leave spawn/pit clearances unchanged.** Prod `39157b24` (Worker `05e0595e`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on The Storerooms (High) and inspect your launch booth before driving off: verify bolted steel deck plate, faded diagonal caution lip stripe, multi-rail guardrails with toe-boards, woven acoustic cubicle divider, and corrugated crates on slatted wood pallets.<br>2. Drive along the arena edge and look at all four booths from the play floor: confirm twin steel H-columns, pit X-bracing, and high-clearance cantilevered knee-braces ground every deck into the pit cleanly with zero cart clipping under the overhang.<br>3. Check booth 2's missing rear post anomaly is preserved and drop off the edge into the pit to verify pit-band clearances feel identical.<br>4. Reload with `?preset=low` and verify sharp booth geometry and smooth FPS.<br>5. PASS if all 4 spawn booths read as grounded warehouse mezzanines with preserved Rule 3 blacks and unchanged spawn/floor/pit physics. |
| Medium | STORE-GFX-CEILING-1-PT-1 — Storerooms troffers, working center ceiling light, recessed 3D plenum gaps, exhaust fan & baked ceiling | **Owed: Wyatt playtest — STORE-GFX-CEILING-1-PT-1 — upgraded Storerooms ceiling, recessed troffers, working center fixture (2,2), 3D plenum cavities, and anchored hero lights read cleanly on High and Low.** Prod `39157b24` (Worker `05e0595e`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on The Storerooms (High) and look up across the room: verify every fluorescent troffer sits flush with clean 3-bay louver ribs (no protruding 4.8 m end-rail ears) and twin-tube prismatic diffusers.<br>2. Check the center ceiling light directly over the furniture pile: confirm the original full-size ceiling fixture works and flickers cleanly with no mini hanging work-light underneath.<br>3. Inspect the dead corner (-X/+Z), sick-green fixture (+X/-Z), recessed ceiling gaps (plenum joists/ducts, cool skylight plenum, 4-blade spinning fan), and bowed water-stained sagging tiles.<br>4. Reload with `?preset=low` and confirm sharp troffers/plenums, zero milky wash, and smooth FPS.<br>5. PASS if the ceiling reads as a cohesive worn commercial grid with preserved Rule 3 blacks and unchanged gameplay/floor/ceiling collisions. |
| Medium | SUNDIAL-GFX-HORIZON-PT-1 — Sundial sculpted islands, arcology skyline, ringed planet, orbital gate & ships | **Owed: Wyatt playtest — SUNDIAL-GFX-HORIZON-PT-1 — upgraded 360° Sundial horizon landmarks read cleanly on High and Low.** Prod `4c93db67` (Worker `a0cc6273`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Sundial Station (High) and pan 360° around the horizon: check the basalt sea-stacks & coastal harbor lighthouse flanking the sun, the stepped arcology skyline with lit window ribbons, the swirled ringed planet with Cassini gap & moon, the framed orbital gate, and orbiting swept-wing shuttles.<br>2. Reload with `?preset=low` and verify smooth FPS and intact horizon landmarks.<br>3. PASS if all horizon landmarks read cleanly without fog clipping, planet/ring z-fighting, or backwards ships. |
| Medium | SUNDIAL-GFX-CENTER-PT-1 — Sundial machined gnomon, crown emitter & astrolabe hologram | **Owed: Wyatt playtest — SUNDIAL-GFX-CENTER-PT-1 — upgraded Sundial centerpiece reads cleanly and leaves podium/gnomon collisions unchanged.** Prod `4c93db67` (Worker `a0cc6273`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Sundial Station (High) and drive up onto the center podium to inspect the machined dark-steel gnomon with amber bevel rails, octagonal projector emitter collar, and sharper hologram bands/ticks.<br>2. Bump the gnomon blade and score a KO to confirm the metallic clang, slide feel, and KO hologram shudder/flash still trigger cleanly.<br>3. Reload with `?preset=low` and confirm the machined gnomon, emitter collar, and reduced hologram render cleanly.<br>4. PASS if the centerpiece reads as a precision instrument with zero podium snagging or excess bloom glare. |
| Medium | SUNDIAL-GFX-ARCH-PT-1 — Sundial launch-bay booths, lattice masts, bollards & rim hardware | **Owed: Wyatt playtest — SUNDIAL-GFX-ARCH-PT-1 — upgraded Sundial foreground architecture reads cleanly and leaves collisions unchanged.** Prod `4c93db67` (Worker `a0cc6273`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Sundial Station (High) and check the launch-bay booth canopy, under-canopy amber light, X-bracing, rooftop comms dish, lattice beacon masts, and corner bollards.<br>2. Drive off the launch bay, bump a corner bollard, and drive over a conduit junction box to confirm colliders/clearances feel unchanged.<br>3. Reload with `?preset=low` and confirm booths, masts, and bollards render cleanly with smooth FPS.<br>4. PASS if foreground silhouettes read sharply against the sunset with zero collision snags or sightline clutter. |
| Medium | SUNDIAL-GFX-SEA-PT-1 — Sundial ocean swells, golden-hour clouds, gulls, and sea-mist | **Owed: Wyatt playtest — SUNDIAL-GFX-SEA-PT-1 — upgraded Sundial Station ocean, sunset clouds, V-wing gulls, and waterline mist read cleanly on High and Low.** Prod `4c93db67` (Worker `a0cc6273`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo on Sundial Station (High) and pan/drive around the perimeter looking toward and away from the sun.<br>2. Knock a cart (or drive) into the ocean to verify water-death splashes and concentric ripple crests still trigger cleanly.<br>3. Reload with `?preset=low` and verify smooth FPS, sculpted cloud sky, and non-striped ocean reflections.<br>4. PASS if the ocean sparkles naturally without tile striping, sunset clouds blend seamlessly at the waterline, deck blacks stay crisp, and water splashes/ripples work cleanly. |
| High | HUD-STANDINGS-PT-1 - timer clears the standings | **Owed: Wyatt playtest - HUD-STANDINGS-PT-1 - the timer and four-player standings stay apart.** Prod `ee6d6e1b` (Worker `9992d075`, hard-refresh https://www.cartclash.lol/).<br>1. Start Solo and set the browser viewport to 1077×606.<br>2. During the round, resize through 1025, 1152, and 1280 px wide.<br>3. PASS if the entire timer is visible and all four scores fit at every width. |
| Medium | MENU-QUALIFIER-PT-1 - selected mode qualifier stays readable | **Owed: Wyatt playtest - MENU-QUALIFIER-PT-1 - the selected mode label has clear contrast.** Prod `ee6d6e1b` (Worker `9992d075`, hard-refresh https://www.cartclash.lol/).<br>1. Open the menu at 1077×606.<br>2. Highlight Solo, Quickplay, and Friends in turn with the keyboard.<br>3. PASS if VS BOTS, ONLINE, and PRIVATE are readable and fit their rows. |
| Medium | TUTORIAL-HUD-PT-1 - the HUD reference matches a round | **Owed: Wyatt playtest - TUTORIAL-HUD-PT-1 - Aisle 4 matches the desktop HUD.** Prod `ee6d6e1b` (Worker `9992d075`, hard-refresh https://www.cartclash.lol/).<br>1. Open How to Play and advance to Aisle 4.<br>2. Compare the clock, standings, KO feed, boost, and cargo labels with a Solo round.<br>3. PASS if the labels match the positions shown and cargo is identified on player nameplates. |
| Medium | TUTORIAL-PAGER-PT-1 - tutorial controls work as one group | **Owed: Wyatt playtest - TUTORIAL-PAGER-PT-1 - the tutorial can be paged with the new footer.** Prod `ee6d6e1b` (Worker `9992d075`, hard-refresh https://www.cartclash.lol/).<br>1. Open How to Play with keyboard or gamepad and advance through the deck.<br>2. Page back to Aisle 1 and confirm focus lands on Next. Page through to Let's Roll and exit.<br>3. PASS if Previous, the count, and Next stay visible together and Menu exits without paging. |
| Low | TUTORIAL-CUE-PT-1 - first-run cue reads without a glow | **Owed: Wyatt playtest - TUTORIAL-CUE-PT-1 - How to Play is discoverable on first run.** Prod `ee6d6e1b` (Worker `9992d075`, hard-refresh https://www.cartclash.lol/).<br>1. Open the menu in a fresh browser profile.<br>2. Check with default and reduced motion. Open How to Play and return to the menu.<br>3. PASS if the cyan edge is visible before opening the tutorial, the selected mode still leads, and the first-run cue clears afterward. |
| Low | CHALLENGE-READABILITY-PT-1 - goal text reads clearly | **Owed: Wyatt playtest - CHALLENGE-READABILITY-PT-1 - challenge goals and completion state are easy to scan.** Prod `ee6d6e1b` (Worker `9992d075`, hard-refresh https://www.cartclash.lol/).<br>1. Open Challenges in a desktop and phone-size viewport.<br>2. Check the Daily and Weekly groups and a completed challenge if available.<br>3. PASS if goals are readable, each cadence is labeled at the section, and completed goals still say REDEEMED. |
| High | NET-LAG-PT-2 — non-host stays visually stable `[2pc]` | **Owed: Wyatt playtest — NET-LAG-PT-2 — prod `22608488`, Worker `02874c29`, input/boost/hop follow-up.** Assets verified; production Friends 14/14. Human feel is not yet verified.<br>1. Hard-refresh https://www.cartclash.lol/?diag=1&nettest=1 on both machines. Play Friends for two minutes.<br>2. Change steering direction quickly. Charge and release boost, then keep driving until the boost ends.<br>3. Hop near the other cart while both players move. Repeat with the other machine as host.<br>4. FAIL if the non-host snaps, loses current steering, gains extra hop motion, or changes speed after boost should end. Press F8 on both machines. |
| Medium | JOIN-LOAD-PT-1 — second player joins a live round and can drive `[2pc]` | **Owed: Wyatt playtest — JOIN-LOAD-PT-1 — a second player can join a live Quickplay round and drive.** Prod `a29736a1` Worker `241bb329-6ef1-444a-ab1c-82fbd47114c7` (entry `index-CEplJ-zV.js`, hard-refresh https://www.cartclash.lol/). Local battery 8/8 before ship.<br>1. Host starts Quickplay and waits until the round is running.<br>2. Second machine joins that same room mid-round.<br>3. FAIL if the joiner stays on the loading overlay, never gets a cart, or the tab dies.<br>4. PASS if the joiner seats, drives off spawn, and the host still drives. |
| Medium | GLITCH-TECH-PT-1 — Desktop App install_id validates before create | **Owed: Wyatt playtest — GLITCH-TECH-PT-1 — Desktop App launch install_id is validated; a leftover local user_install_id does not mint a new Glitch row.** Prod `4ab166a8` Worker `57c54d38-5a8c-4660-aa1f-4e4c2b1eb934` (entry `index-B5xOzF-P.js`). Hard-refresh.<br>1. Launch Cart Clash from the Glitch Desktop App so launch `install_id` is present.<br>2. FAIL if a second Glitch install row appears for the same machine, or if identity looks like a new user.<br>3. PASS if the same Desktop App install continues (validate path, no extra create). |
| Low | SHARD-PT-2 — fifth human overflows to quickplay2 `[2pc]` | **Owed: Wyatt playtest — SHARD-PT-2 — the 5th concurrent Quickplay human lands on quickplay2 instead of "couldn't join".** Launch-day / public-post check — needs five real humans (Wyatt deferred 08-05). Rig already 5/5; SHARD-PT-1 PASSed on prod `9c333d1`. Prefer analytics: any `quickplay_shard_assigned` with `hops > 0` or `shard !== quickplay` counts.<br>1. When five humans can join Quickplay at once (public post), watch the 5th seat.<br>2. FAIL if they get the dead-end couldn't-join toast with no hop. PASS if they seat on an overflow shard (or analytics shows hops greater than 0).<br>3. Skip / leave open until launch day — do not FAIL for lack of five people. |
| Low | SNAP-FINITE-PT-1 — snapshot finite guard changes nothing visible `[2pc]` | **Owed: Wyatt playtest — SNAP-FINITE-PT-1 — normal netplay is unchanged after every snapshot body write got a NaN guard (SNAP-FINITE-1).** Prod `6c5c139b` (entry `index-BQxMmoL7.js`, hard-refresh https://www.cartclash.lol/). Retest: non-host rams must read (crash SFX + trash) — **RAM-ARREST-1** fallback shipped.<br>1. Friends match, two machines. Drive, boost, ram, and hop for a full round on the non-host.<br>2. FAIL if any cart freezes in place, teleports to origin, ghosts through the floor, or remote carts stutter where they did not before. FAIL if non-host rams stay silent with no trash.<br>3. PASS if remote carts track smoothly and collisions feel identical to pre-guard play.<br>4. Press F8 on both machines at round end. |
| Medium | CLUTCH-SLOMO-PT-1 — SD-deciding KO stretches before podium | **Owed: Wyatt playtest — CLUTCH-SLOMO-PT-1 — the Sudden Death deciding fall plays in slow-mo before the podium.** Prod `c214c758` (entry `index-D28UWcmx.js`, hard-refresh https://www.cartclash.lol/). Force SD (tie at timer), watch the deciding KO.<br>1. Solo or Friends to a tied timer → Sudden Death.<br>2. FAIL if the podium cuts the instant the winner scores (no stretch), if the game hangs ~1s with no end, or if a regulation end slows.<br>3. PASS if the deciding fall visibly stretches ~1s under the gameplay cam, then the normal podium lands and the Clutch Winner daily still credits. |

## Tech Debt

Jam-era structure that still works but accrues cost. Prefer seams after multiplayer is proven.
Priorities below are post-gate unless Wyatt pulls them forward.

| Pri | ID | Item | Notes |
|-----|----|------|-------|
| Medium | DEEPSEC-2 | Parked DeepSec residuals (token + DO limiters) | **Filed 08-14 with DEEPSEC-1.** Do not implement in the DEEPSEC-1 wave. Wyatt ops before public post: rotate `ERROR_LOG_TOKEN` if prod is still `69420` (`wrangler secret put ERROR_LOG_TOKEN`, update `.env.local`, confirm old token is 403). Then: sliding-window beacon + count analytics events not batches; cross-room WS connect budget and admin fail lockout in a Durable Object (not a Worker isolate `Map`); TURN mint budget that does not break 2pc on one NAT (room-cached credential); DataChannel receive rate cap after measuring 4p traffic; friends-code entropy (product change); non-host unlock corroboration (do not drop non-host unlocks). Known noise, do not reopen without new evidence: open POST beacon auth · Glitch `VITE_` token · latent `svgIcon` XSS · CI action SHA pins · pull-tool `--url` / path traversal · solo `Math.random` rooms. Do not duplicate TRUST-1. |
| Medium | SHADOW-HAZARD-SEAM-1 | Pre-build contact-shadow hazard API | **Filed 08-04** when MAIN-1 cut the infeasible C2 hoist. Player bug closed by SHADOW-ORDER-1 (`6560552` — explicit hazards at cluster create). Seam remains: `setContactShadowHazards` still runs after `loadLevel` (`applyLoadedLevelSideEffects`); `levelHazards` is **output** of the builder, so “hoist before builder returns” is circular. Closing generically needs static/pre-build hazard data (or keep the per-cluster explicit-passing pattern). **Not** a MAIN-1 lever — level-module design. Trigger: next arena that grounds outboard props during construction without an explicit hazards override. |
| Medium | DIR-1 | Directive modifiers without mutating `CONFIG` | |
| Low | CB-SEAM-2 | Assert renamed adapter bodies call the mapped deps key | **Filed 08-16 from the fragile-system audit.** CB-SEAM-1 (`0a527d12`) asserts every literal key has a bridge function (same name or `GAME_CALLBACK_RENAMES`). It does not prove `registerGameCallbacks` actually calls that mapped `deps` key — `onHopLandRef` could call the wrong name and still pass. Silent no-op. Extend `tests/netcode/netcodeDeferredCallbacks.test.js` (or a sibling) so each renamed adapter invokes the mapped dep. Do not reopen CB-SEAM-1. |
| Low | BUNDLE-KEY-1 | Assert remaining lazily-loaded orchestration bundle keys | **Filed 08-16 from the fragile-system audit.** BUNDLE-1 Levers C–E put gameBoot / menuPlayEntry / levelOrchestration / netcode+cartOrchestration behind dynamic imports. CB-SEAM-1 plus `DEFERRED_GAME_CALLBACK_KEYS` cover the netcode table only. A missing key on the rest of those bundles is still a silent no-op. Inventory the live context/deps objects those loaders supply and assert each key on both sides. Not a reopen of BUNDLE-1. |
| Low | LATE-BIND-1 | Lint/test late-bound wrappers (`() => fn()`) | **Filed 08-16 from the fragile-system audit.** FIX-BOOST (`39939e0`) froze the HUD boost meter because `createCartOrchestration` assigns `localCartForConnId` after `HUD.init`; a by-value capture kept the stub. The HUD site now wraps; the class remains. Add a lint or test that consumers of late-bound `let` stubs get wrappers, not the binding. FIX-BOOST and SIM-CALLBACK-FREEZE-1 stay closed. |
| Low | COMPOSER-ORDER-1 | Pin composer pass order and Low `composerBypass` | **Filed 08-16 from the fragile-system audit.** Pass order is load-bearing: toneMapping no-ops without OutputPass; Arcade follows OutputPass; bloom vs OutputPass depends on `?bloompipe`. Low-tier `composerBypass` skips the stack and tone-maps on the renderer — a pass-order test that ignores that path is a false green. Pin both against `scene.js` / `qualityTiers.js` / the frame-loop branch. Ablate + blackframes stay required before a postFX rewrite; that is not this card. |
| Low | GLTF-1 | Drop legacy cart GLTF layout path | |
| Low | DUAL-1 | Delete leftover dual-era paths | |
| Low | TS-1 | TypeScript on hot paths / TS 7 | Stay on TS 6.x for the gate. |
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
CG-COVERS-1, CAM-COMFORT-1, TASTE-P4-1.
