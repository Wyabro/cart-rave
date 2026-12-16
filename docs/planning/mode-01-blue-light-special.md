# MODE-01 · Blue Light Special

Scope: [ROADMAP.md](../../ROADMAP.md#three-modes-and-shift-cups) · Rules placement: [src/modes/README.md](../../src/modes/README.md) · Board row: [TASKS.md](../../TASKS.md)

**Local prototype under review.** Solo rules, the ring, player display, bot targeting and the Spill Bonus fix exist. In the Solo panel, select **Blue Light Special (King of the Hill)** and start Solo. Classic is the default. The selector uses the existing local URL option. Quickplay and Friends ignore this option. Friends support remains open. See the [audit and repair order](mode-01-audit.md).

## Intended rule

One movable floor zone scores the round — **it is the only score**. A cart inside the zone
earns **1 point per 2.5 s** of time in it, and presence is **cumulative for the whole zone**:
driving through the ring still pays, holding it pays fastest. The accumulator only clears
when the zone moves. The round is split into **3 zones** (`roundDurationMs / zoneCount` =
50 s each). **5 s** before a move the next target is announced — a dashed amber ring with a NEXT marker appears.
The ticket shows the move countdown and points to the next site. The cyan ring still scores until the move.
The bar above boost shows personal progress toward the next point while inside.

Ring-outs are unchanged in every way except points: `getRulesetKoRewardMultiplier()` returns
0 for the round, so a ram still launches, spills and feeds, but pays nothing (ROADMAP MODE-01:
"Only carts inside score"). Sudden Death should also use zone scoring. The audit found exceptions for self-falls and simultaneous awards.

Zone points go through the host `addScores` path and also grant life cargo, so the points
leader becomes the slow, kiteable boss. That is the mode's own brake. NPCs contest the same
zone (`simulation.js` `pickAiZoneTarget`).

## Prototype settings under review

| Question | Call | Why |
|---|---|---|
| Two carts in the zone | both accrue | The first point takes 2.50–3.25 seconds depending on slot. Wyatt decides whether to equalize this. |
| KOs during a Blue Light round | **0 points** | ROADMAP: "Only carts inside score" (round 1 kept Classic KO points — wrong) |
| Sudden Death | **zone stays live** | KO points are 0, so SD must be decided by the zone; the award ends the round |
| Leaving the zone | **presence accumulates** | round 1 reset the partial accrual — playtest 2026-12: "I was in the zone and got nothing" |
| Quickplay | Classic only by design | Shared rooms ignore the local Solo selection. |
| Living Store directives | Spill Bonus excluded | Review Double Bag and combo messages during zone scoring. |
| `grantsCargo` | on, as a config flag | leader-turns-boss tension; flip the flag if a playtest disagrees |

A tied batch can still select the first slot. See [scoring and Sudden Death](mode-01-audit.md#3-settle-scoring-time-and-sudden-death) for the required decisions and tests.

**Bots:** `pickAiZoneTarget` drives to the zone from outside, rams the nearest rival that is
near the zone, and otherwise holds the centre. `aiZoneContestChance` scales how often a bot
picks the zone over its usual human/patrol roll (easy 0.45 · medium 0.75 · hard 0.95). The
random idle pause is suppressed while a zone is live.

## How it is built

| File | Role |
|---|---|
| `shared/rulesets.js` | ruleset ids + `normalizeRulesetId` (unknown ⇒ classic). Wave 2 puts these on `host_round`. |
| `src/modes/ruleset.js` | active ruleset for this client — wave 1 reads `?rules=blueLight`, wave 2 swaps in the room latch. |
| `src/modes/blueLightSpecial.js` | host-authoritative rules: zone schedule, occupancy accrual, HUD view. Ticked from `frameVisuals` beside `updateDirectiveEngine`. |
| `src/modes/blueLightVisuals.js` | Cyan floor decal with chevrons and light shafts. The next zone uses an amber dashed decal and marker. |
| `src/levels/zoneCandidates.js` | pure placement geometry: four candidates on the diagonals between spawns, rejected against the level's hole, edge and hazard descriptor. |
| `src/simulation.js` | new `getLevelHazards()` — the consolidated forbidden-region view zone placement needs. |
| `src/stores/gameStore.js` | new batched `addScores(entries)` — one commit for several slots in one zone tick. |

### Two invariants worth keeping

- **The schedule runs on its own accumulated RUNNING time, never `roundStartedAtMs`.** Solo
  pause/resume shifts `roundStartedAtMs` by the paused duration
  (`roundLifecycle.handleSoloPauseOverlay`), so a round latch keyed on it restarts the round
  on resume, and a schedule keyed on it swallows a zone during the pause. Pause keeps the
  phase at RUNNING and stops the frame loop, so accumulating per tick pauses by construction.
- **One `addScores` commit per tick.** Two separate `addScore` calls made the announcer
  director evaluate the leaderboard twice per tick, and identical `lastScoringHitAt`
  millisecond stamps made the timer tiebreak a slot-order coin flip.

## Earlier Solo verification

- `npm run qa` — see the board row for the counts on the current head.
- New: `tests/modes/blueLightSpecial.test.js`, `tests/modes/zoneCandidates.test.js`,
  `tests/modes/rulesets.test.js`, `tests/modes/blueLightBots.test.js`,
  `tests/stores/gameStore.test.js` `addScores` block.
- Solo driving pass, `?room=solo&level=zanzibar&rules=blueLight` on a real GPU
  (`http://127.0.0.1:4000`, 1280×720): chip `BLUE LIGHT 48s / ZONE 1/3 · SW` with the cyan zone
  ring readable on the deck from the chase camera — `.diag-captures/bl-ring-a.png`. At the warn
  lead the chip goes amber and reads `BLUE LIGHT 5s / MOVES · NE` with the amber ghost ring on
  the next target — `.diag-captures/bl-ring-b.png`, `.diag-captures/bl-ring-warn.png`. Only
  page error in the console: the local CORS block on `cloudflareinsights.com` RUM (dev-only).
- Scripted `?diag` pass (`__ccDiag` `zone` / `camera` / `score` / `ai` probes plus the DEV
  `window.__cartClashZone` accrual handle), 25 s in one zone: slot 0 (the local cart) reached
  2500 ms of cumulative presence and scored, `msInside[0]` kept growing across exits
  (833 → 1217 → 1500 → 3167 → 5467), and all three bots scored 1–2 points on the same zone.
  Final tally `{0:2, 1:1, 2:1, 3:2}` — contested, nobody starved, no page errors.
- The [later arena audit](mode-01-audit.md) sampled all five active arenas and the preview. Ultra ran on Sundial Station and Red Rock Rim. Full visual comparisons remain open.
- `?rules=blueLight` is a short playtest spelling; `shared/rulesets.js` normalizes it (and
  `?rules=bls`) to `blueLightSpecial`. The proposed wire id is `blueLightSpecial`.

## Proposed integration after Solo repairs

- Friends rooms: `rulesetId` top-level on `host_round` → Party allowlist → `hello` / `MSG.round`
  echo (the `aiDifficulty` path, `party/index.ts:1852`); `MSG.zone` one-shot at the **start of
  the warn lead** so a guest's next target is never an RTT late; `getZoneWireState()` in the
  host snapshot keyframe; `applyRemoteZone` / `getZoneWireState` added to
  `DEFERRED_GAME_CALLBACK_KEYS` and its guard test.
- Room picker: `#cr-rules-row` beside `#cr-diff-row` (`MENU_ITEMS[cmd].rules`, the `.diff`
  pattern at `cart-rave-menu.js:2535`) for Solo, host-only row in the Friends lobby beside
  `hostSetRoomAiDifficulty`.
- Bots already use `pickAiZoneTarget`. Measure arrival times, falls and score share before tuning.
- Announcer: the next-target warning is HUD + world only until a voice line is recorded
  (`public/sounds/announcer/<locale>/`).
