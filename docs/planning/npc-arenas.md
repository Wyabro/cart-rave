# NPC-ARENAS Solo review

## Classic follow-up on Cart Rave and Sundial Station

Cart Rave bots start turning 1.6 m before the old rim threshold. They brake when moving and facing outward with less than 0.48 seconds to the edge. Slow bots near the rim steer inward. Sundial bots track movement across target changes. They allow 2.5 m of turn space before the rim. At the rim they check the nearest flat and back up only when facing out during escape. Both changes are limited to Classic play. Blue Light retains its earlier steering.

Three Solo runs per difficulty and map before and after, in seed order 31, 53, 79. Each ran 150 seconds with three NPCs, Chrome Low at 800 × 480 and identical scripted player input. The harness read the active AI difficulty and checked the map and podium. Timing and collisions vary between runs. A fall has no credited opponent. A stall flags at least three seconds within two meters while active and unpaused.

| Map | Difficulty | Original falls | Original stalls | New falls | New stalls |
| --- | --- | --- | --- | --- | --- |
| Cart Rave | Easy | 4, 7, 3 | 0 | 2, 1, 1 | 0 |
| Cart Rave | Medium | 9, 5, 7 | 0 | 3, 2, 4 | 0 |
| Cart Rave | Hard | 8, 14, 7 | 2 | 0, 2, 2 | 0 |
| Sundial Station | Easy | 2, 1, 1 | 1 | 1, 0, 0 | 3 |
| Sundial Station | Medium | 1, 0, 0 | 1 | 1, 0, 0 | 0 |
| Sundial Station | Hard | 4, 1, 0 | 0 | 0, 0, 1 | 0 |

Cart Rave self-falls dropped from 64 to 17. Rival knockouts stayed at 113. Sundial self-falls dropped from 10 to 3 and rival knockouts went from 77 to 72. Two Sundial stalls (8.5 and 10.2 s) became three shorter flags on Easy (3.2, 3.3 and 4.3 s). Total flagged time fell from 18.7 to 10.8 s, but Easy alone rose from 8.5 to 10.8 s. The final Sundial batch ran nine Sundial tabs together. The baseline mixed both arenas. The version with recovery alone still stalled for 9.7 s and is excluded.

The local comparison replay is .diag-captures/npc-arenas/classic.html. The folder also contains classic.mjs, oldC baseline, newC Cart Rave and sunC Sundial captures, summaryC.py and qaSun.log. The client build and 3,049 tests passed. No multiplayer playtest.

## Earlier five-map retest

Red Rock Rim uses a radial target limit, speed-sensitive rim steering and outward braking. Night Shift checks displacement across target changes before reversing. The existing reverse safety gate still applies. Zone placement checks all four spawn centers. The middle rotation on Sundial Station uses the drivable podium. NPCs can drive onto it and challenge rivals. The ring follows the ramp. A soft floor reflection replaces the upright light strips.

Each cell shows **Classic / Blue Light Special** NPC falls without opponent credit. One full 150-second round per cell and mode, three bots, five maps, three difficulty levels. The test read the live AI difficulty directly. It used Chrome, Low graphics, 800 × 480, seed 31 and scripted driving. These counts include some late falls after contact.

| Arena | Easy | Medium | Hard |
| --- | --- | --- | --- |
| Red Rock Rim | 2 / 4 | 1 / 2 | 2 / 5 |
| Night Shift | 1 / 1 | 2 / 2 | 4 / 0 |
| Cart Rave | 4 / 2 | 10 / 3 | 10 / 2 |
| The Storerooms | 1 / 2 | 2 / 4 | 5 / 3 |
| Sundial Station | 0 / 2 | 3 / 1 | 1 / 4 |

All 30 rounds reached the podium. Bots entered all 45 zone periods. All three bots scored in each Blue Light round. A separate ten-round Hard control used the same maps, seed, input script and graphics. Scheduling and frame rates varied. Zone positions changed by design. Treat one round per combination as a check for large problems.

- Red Rock Rim Hard fell from 47 to 2 in Classic and 30 to 5 in Blue Light.
- Night Shift Hard Classic had two stall flags before the change, lasting 4 and 13 seconds. No such flags appeared in the retest on Hard. A flag means an active NPC remained within 2 m of its initial sample for at least three seconds outside the zone.
- Watch Cart Rave Classic outer-edge falls and Sundial Classic stalls. The latter included a seven-second flag near (30.73, 10.95) on Medium. Review more seeds before further changes.

The steering tests used a frozen instrumented build. The final client also clears stale occupancy at the exact zone change and softens the floor reflection. The production build and npm run qa passed all 3,045 tests. The final driving camera check used Chrome WebGPU Ultra on Sundial. No multiplayer playtest. The local preview lacked analytics and external services.

Local files under .diag-captures/npc-arenas include matrix.html, pre and post JSON captures, center-0.jpg, final.log and final-qa.log.

## Earlier baseline before tuning

2026-12-16. Local Chrome build index-KH3SGab1. Three Medium bots, Low graphics, 800 x 480. Each map and mode had one idle round (seed 17) and one scripted driving round (seed 31). The driver held W and alternated turns on a 13-second loop. All 20 rounds reached the podium with no recorded page errors. These are separate samples. Input and seed both changed.

## Bot falls with no credited opponent

Each cell lists idle / driving over 150 seconds per round. A late fall after contact can lose opponent credit. These counts cannot identify every steering error.

| Arena | Classic | Blue Light Special |
| --- | --- | --- |
| Red Rock Rim | 36 / 41 | 28 / 35 |
| Night Shift | 0 / 3 | 2 / 2 |
| Cart Rave | 2 / 13 | 4 / 4 |
| The Storerooms | 1 / 1 | 3 / 4 |
| Sundial Station | 3 / 3 | 2 / 2 |

At least one bot entered each of the 30 active zones. All three scored in every Blue Light round. Keep the current objective priority.

## Tuning order

1. Red Rock Rim has cactus avoidance. The target limit in src/simulation.js still allows square corners such as (24, -24), outside the 27 m safe radius. The round arena branch skips rim steering and braking. Separately, the east zone at (17.4, 0) covers the player spawn near (21.06, 0). The idle player scored eight points. Check all spawn positions before changing zone placement.
2. Night Shift needs a recovery check in both modes. At about 74–84 s in Blue Light, bot 3 stayed near (-25.19, 16.67) while targeting (0, 17.4). In an extra Classic run with seed 53, bot 2 stayed near (-5.12, 34.78) for six seconds from about 67 s. Difficulty for this extra run was unclear. Inspect contacts and reverse steering at both sites before changing routes. A stall flag means an active bot stayed within 2 m of its initial sample for at least three seconds outside the zone. It does not prove a collision.
3. Repeat Cart Rave Classic with more seeds. One driving run had 13 falls. Blue Light had a single 4.3 s stall flag. No immediate change for The Storerooms or Sundial Station.

## Red Rock Rim experiment

An isolated build limited target distance from center, reused rim steering with the 27 m radius and applied reverse input when facing and moving outward within 0.38 s of that limit. No game source changes were applied.

| Mode and seeds | Original falls | Trial falls | Original / trial bot points combined |
| --- | --- | --- | --- |
| Classic 41, 71 | 43, 49 | 5, 2 | 36 / 55 |
| Blue Light 53, 79 | 33, 32 | 1, 2 | 35 / 53 |

Both builds used scripted driving. Blue Light used identical zone centers in order for each pair. Earlier tests with different zone orders were excluded. Frame rates varied, especially in Blue Light (about 50 versus 171 fps). One Classic control ran for 161 seconds of wall time. Treat the effect size as preliminary. Gemini Neon should repeat at equal frame rates and check whether bots still challenge players near the rim. Multiplayer and other difficulty levels remain untested.

Local evidence in the ignored folder .diag-captures/npc-arenas includes review.html, red-rock.patch, run.mjs, drive.mjs, compare.mjs, fixedrun.mjs, matched.mjs and analyze.mjs. Use fixed and matched for Blue Light. Exclude fixedtrial because it loaded the control build. The two focused Blue Light test files passed all 40 tests.
