# Blue Light Special audit and repair plan

[Steam roadmap](../../ROADMAP.md#three-modes-and-shift-cups) · [Task board](../../TASKS.md) · [Match rules](../../src/modes/README.md)

**December 15, 2026 · Solo prototype under review.** The audit used local MODE-01 and Spill Bonus changes on top of `2d49b7f4`. That commit alone does not contain the prototype. At audit time, a URL option could change Quickplay scoring. The repair update below supersedes that behavior. Keep playtests local and in Solo; Friends support remains incomplete.

## Local repair update

Build `index-BqBU0I0S` repairs the established shared-room, timing, placement and Classic-fallback defects:

- Quickplay, Friends and Test Drive always resolve to Classic. Only a newly latched Solo round reads the URL prototype flag; session switches do not reuse a cached rule.
- The zone schedule advances through slow frames while occupancy credit stays capped at 100 ms. Frame time is split at target boundaries, and Solo pause compensation excludes the paused span.
- Arenas with fewer than two valid diagonals use a constrained, distributed fallback search. Storerooms yields four targets across its quadrants; Red Rock yields multiple targets against its actual surface and cactus data. Surface-aware placement checks the centre and full perimeter. Current and next rings sample independent elevations and conform to terrain. Invalid layouts announce the Classic fallback.
- Zone-scored Sudden Death no longer creates survivor or wipeout-fallback Classic points. Falls can still eliminate carts; only a zone award decides the score.

Focused verification: **97 tests passed**, typecheck passed and the client build passed. The checks cover session switching, 200 ms frames, exact move boundaries, pause resume, Storerooms distribution, actual Red Rock terrain and zone-scored self-falls. No browser driving-camera comparison or full QA run was performed in this repair pass.

Still open: equal first-point timing, airborne credit and simultaneous overtime awards require Wyatt's decisions. Bot balance and Friends synchronization remain unfinished. Verify the repaired rings from the driving camera on WebGL and Ultra before treating the arena work as visually accepted.

### Guidance and messaging update

Build `index-cpfq8U61` implements the established objective-guidance and knockout-messaging repairs:

- The HUD retains the current/next target and zone countdown, adds persistent `SCORE IN THE CYAN RING · RING-OUTS PAY 0` copy, and shows a separate local progress bar with inside/outside state and time to the next point. First-award stagger, later award segments and zone-move resets use the existing host accrual state without per-frame allocation.
- How to Play now distinguishes Classic ring-outs from cumulative Blue Light scoring, labels combo rewards and the Price Check table as Classic, and keeps the existing eight-slide controller pager unchanged.
- Blue Light hides combo badges, scoreboard pips, kill-feed multipliers/emphasis and combo PA tier-ups while retaining ordinary KO feedback. Classic presentation is unchanged.
- Double Bag and Spill Bonus cannot be selected, remotely applied or forced during zone scoring. A stale point-reward window is cleared when zone scoring becomes active; driving-only directives remain available.

Focused verification: **140 tests passed across 10 files**, typecheck passed and the client build passed. New regressions cover first/subsequent personal progress, outside/zone-move behavior, HUD and announcer suppression, Double Bag/Spill Bonus selection and stale-window cleanup, and Classic passthrough. Narrow local headless-Chromium visual acceptance also passed at **1440 × 900** and **390 × 844**: tutorial slides 3, 5 and 7 fit without clipping or obstructed pager controls, and the live driving HUD showed correct outside/scoring states with real host accrual reaching **66.7%** on the personal bar. No page errors occurred; evidence is in `.diag-captures/mode01-guidance/`. This was not full QA, a physical-controller pass, a broad arena/WebGL/Ultra comparison or a production test.

## Original audit

## What works

The host tracks cumulative visits to an 8 m zone. The display warns five seconds before a move. Bots can approach the centre, hold it and ram rivals. Normal knockouts pay zero during zone play. The local Spill Bonus fix blocks both selection and payment. A forced spill awarded zero in Blue Light and one in Classic.

## Repair order and acceptance checks

These are proposed steps within MODE-01. The [roadmap](../../ROADMAP.md#three-modes-and-shift-cups) sets the order across projects. Keep Classic driving, scoring and the host's authority intact throughout.

### 1. Protect shared rooms

**Reproduced locally.** Start a local Quickplay host with `?room=quickplay&rules=blueLight`. Join normally from another browser. On Night Shift the host saw a south zone and a knockout multiplier of zero. The guest saw no zone and a multiplier of one. After the host left, the guest became host with Classic rules. The client reads and caches its own URL in `src/modes/ruleset.js`. The room does not synchronize the rule or the schedule.

**Pass when** Quickplay remains Classic for either player's URL, including a switch from Solo, late join, rematch and host replacement. Until Friends has shared rules, apply the same safeguard there. Repeat with the flagged client as guest. Use local rooms only.

### 2. Make two or more distinct targets playable on each active arena

| Arena | Accepted positions | Observed result |
|---|---:|---|
| Cart Rave | 4 | All diagonals available. Check contrast against the neon floor. |
| The Storerooms | 0 | All four positions overlap corner pit exclusions. The match silently uses Classic. |
| Sundial Station | 4 | Bots visited the zone and scored. |
| Night Shift | 2 | North and south alternate. Check direction cues when the ring is behind the camera. |
| Red Rock Rim | 1 | Only northwest survives the cactus exclusions. The flat outline disappears into raised ground. |
| The Last Checkout | 4 | Developer preview only. Keep on hold. |

The counts come from the live configurations passed to `src/levels/zoneCandidates.js`. The Storerooms clamps the candidate radius to 17.4 m. The resulting axis gap to the pit centres is about 7.7 m against a 13.25 m exclusion. On Red Rock the ring sits at about 0.09 m while the perimeter sample reached 0.74 m. A single-position test announced the same location and reset progress there.

**Pass when** every active arena has distinct, reachable consecutive targets near a hazard. Check the entire ring against terrain and obstacles. Sample the next target's elevation separately. Verify both rings from the driving camera on WebGL and Ultra. Handle an invalid layout explicitly before starting a round.

### 3. Settle scoring, time and Sudden Death

| Reproduction | Result | Proposed check |
|---|---|---|
| Give all four slots three seconds inside | Only slots 0–2 score. First thresholds are 2.50, 2.75, 3.00 and 3.25 seconds. | Ask Wyatt about equal thresholds. Swap slots and replay identical visits. |
| Update every 200 ms for 50 seconds | Zone one still has 25 seconds left. Each frame credits at most 100 ms to the schedule. | Keep the schedule aligned with the round through slow frames, pauses and resume. Avoid credit for unobserved time. |
| Stand at the next site at the move boundary | The new site gets the preceding 100 ms. A continuous first-zone stay at 50 ms intervals earned 19 points in 50 seconds. | Assign elapsed time to the correct zone and test both sides of the boundary. |
| Place test carts 20 m above and 9 m below the floor | Both score. The check uses horizontal distance and a lower height limit. | Agree how hops and falls count. Verify real ramps, falls, spectators and respawns. |
| Simulate a self-fall in a two-way overtime tie | The survivor gets a point outside the zone through Classic fall handling. | Check self-falls, credited falls, simultaneous falls and three-way ties. Review all direct fallback awards in `src/gameFlow.js`. |
| Award both leaders a point together at 5–5 | Both reach 6. The first slot gets the win callback. | Resolve a complete award batch without slot-order bias. Check the 45-second limit and replace the active zone's 0s overtime display. |

Relevant code lives in `src/modes/blueLightSpecial.js`, `src/stores/gameStore.js` and [gameFlow.js](../../src/gameFlow.js). Keep cumulative visits and a single score update for simultaneous awards. **Wyatt decides** equal first-point timing, overtime wins and acceptable airborne credit before tuning.

### 4. Explain the objective

The [tutorial](../../index.html) teaches ring-outs as the only score. The HUD shows zone time and compass direction, but no personal progress. A 3× knockout combo appeared during the preview. Double Bag can still advertise a bonus on zero-point knockouts.

**Pass when** a new player can find an off-screen target, explain how to score, see progress and anticipate moves. Check controller navigation, event messages and overtime. Decide whether the [shared records](../../src/orchestration/roundLifecycle.js) should distinguish rulesets before adding Cups.

### 5. Measure bot balance

The current target selection chances are 45%, 75% and 95% by difficulty. These are chances per eligible decision. Measure actual time inside, first arrival, recovery after a move, falls and score share across repeated rounds on all five active arenas. Compare identical inputs and seeds where possible. Keep bot physics consistent with players.

### 6. Build and verify Friends support

Use one room selection and one host-owned schedule. Include the current and next target, remaining time, partial progress and next award thresholds in recovery state. Keep live updates on peer channels and physics on the host. Reject stale round state. Check the room picker with a controller.

**Pass when** host and guest agree on targets, points and the winner across late join, host departure, reload, freeze, reconnect and rematch. Repeat Classic checks separately. Keep Quickplay on Classic.

## Evidence and limits

- The local Spill Bonus build `index-DMKSsvDm` passed 3,022 tests and 114 browser checks. Those multiplayer checks covered Classic. The mixed-rule failure came from a separate local test.
- The audit ran 115 existing focused checks and nine diagnostic cases. The cases recorded behavior, including the failures above. They do not establish correctness.
- Short Solo samples covered five active arenas and the held preview. Chrome reported WebGPU on Sundial Station and Red Rock Rim. No full graphics comparison, long balance study, physical controller pass or production test was performed.
- Local evidence lives under `.diag-captures/bl-audit/` in `mixed.log`, `proof.log`, `gpu.log` and the driving screenshots. These files are ignored by Git. Reproduce the scenarios above on a checkout containing the prototype. The development server also logged analytics and Cart Rave geometry warnings. Their causes were outside this audit.
