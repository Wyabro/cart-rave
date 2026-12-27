# PT2-CLASSIC · Part-Time targeting and campaign pace

Keep the Night Shift roof for now. With Greg present, bots held the pilot as their target less often, yet they landed more hits on the pilot. Longer decision intervals did not consistently help the pilot. Leave the pacing decision to Wyatt. These runs did not reproduce [the 24–0 Sundial result](playtest-02.md#session-h--unauthorized-break--match-3).

## Local candidate

In each chapter, [regular rivals](../../src/progression/cupRivals.js) wait 8%, 6%, 4%, 2% and 0% longer between ordinary target decisions, respectively. The fifth match reaches the selected tier’s normal pace. The [AI](../../src/bots/brain.js) still refreshes lost targets immediately and keeps Checkout Rush’s existing upper bounds on wait time. The curve resets on a new chapter. A retry uses the same match index.

Only campaign NPCs get this adjustment. The selected difficulty, saves, bosses, handling, scoring and map geometry stay unchanged. The delay is a local proposal for Wyatt to judge. It does not guarantee a particular score or a steady increase in difficulty across different arenas and modes.

## Controlled comparison

Four Part-Time rounds per row with the same four seeds. Each Cup match ran at both normal and proposed decision intervals. Solo Easy used the Chapter 1 names without campaign behavior. All results stop at 150 seconds, including two ties that went to sudden death.

| Scenario | Wait added | Target pilot | Target another bot | Hits on pilot | Bot vs bot hits | Pilot hits | Pilot KOs | All KOs | Pilot falls | KOs against pilot | Mean respawn wait | Pilot scores |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Night Shift Solo Easy | 0% | 34.2% | 0.0% | 32 | 120 | 84 | 8 | 26 | 66 | 10 | 16.4 s | 13 / 0 / 3 / 18 |
| Night Shift with Wayne, Ch. 1 M4 | 0% | 32.4% | 0.0% | 24 | 115 | 62 | 13 | 25 | 63 | 9 | 15.8 s | 10 / 8 / 21 / 7 |
| Night Shift with Wayne, Ch. 1 M4 | 2% | 30.1% | 0.3% | 33 | 97 | 89 | 10 | 22 | 59 | 11 | 14.8 s | 8 / 7 / 7 / 14 |
| Night Shift with Greg, Ch. 2 M1 | 0% | 19.4% | 29.9% | 37 | 179 | 84 | 15 | 44 | 71 | 15 | 17.6 s | 9 / 25 / 4 / 20 |
| Night Shift with Greg, Ch. 2 M1 | 8% | 19.6% | 29.0% | 37 | 152 | 88 | 15 | 42 | 65 | 13 | 16.3 s | 15 / 14 / 19 / 0 |
| Sundial with Greg, Ch. 2 M3 | 0% | 16.6% | 29.5% | 33 | 165 | 101 | 26 | 54 | 78 | 15 | 19.5 s | 23 / 36 / 26 / 13 |
| Sundial with Greg, Ch. 2 M3 | 4% | 16.9% | 29.3% | 38 | 184 | 107 | 23 | 64 | 78 | 21 | 19.5 s | 11 / 29 / 23 / 16 |

Counts sum four rounds. Target shares use all active bot steps as the denominator. They include shadowing and tailing. A bot can hit a nearby rival even while tracking someone else. Hits count contacts that the host accepts for attribution. Falls and KOs come from finalized events. Wait time averages the pilot’s respawn delay per round and excludes the fall.

### Where hits led to knockouts

- **Night Shift.** Across all 20 rounds, 56 of 382 pilot hits on the open deck led to a credited KO. Four of 24 over the ramp footprints did. The only pilot hit over a raised stage earned a KO. None landed over the three vent footprints. The position is the victim’s at contact. One stage hit and no vent hits leave those areas open.
- **Falls.** Of the pilot’s 324 rooftop falls, 102 crossed closest to the +X side, 78 to −X, 85 to +Z and 59 to −Z, using the dominant coordinate at rim entry and assigning ties to X. The pilot chases the nearest rival, can follow a falling cart and ignores edges. This distribution alone cannot establish a layout problem.
- **Sundial.** Across eight rounds, 49 of 208 pilot hits earned a KO. The pilot spent 19.5 seconds per round waiting to respawn under both settings. The two zero scores instead occurred on Night Shift, in Solo and with Greg. Both came after 14 pilot hits and no credited KO. These scripted results cannot establish why Wyatt lost on Sundial.

## Repeat

Run from the integrated checkout with Chrome and a new output path. The [matrix](../../scripts/classic-matrix.mjs) uses Vite on loopback, a disposable profile per case and the [fast replay pilot](../../scripts/replay/fast.mjs). Seeds in score order are 727, 8018, 15309 and 22600.

~~~powershell
node scripts/classic-matrix.mjs .diag-captures/classic.jsonl 4 3
node scripts/classic-matrix.mjs .diag-captures/classic.jsonl --report
~~~

The earlier comparison in `.diag-captures/dec27-classic/.diag-captures/matrix.jsonl` skipped cargo handling changes and temporary store directives. It also checked falls immediately after physics at the same timestamp. Keep that file as a simplified control.

The corrected run used the integrated game at `d519c120` and the updated script. It checks game flow before physics, updates cargo and directives afterward, then processes the horn at 150 seconds. Bots and directives draw from separate seeded streams. Each seed had the same three directive windows across all seven scenarios. The report rejects duplicate or incomplete pairs and mismatched windows.

All 28 rounds completed 9,000 steps each. All 277 credited KOs linked to unique contacts among 1,861 qualifying hits. Every round recorded cargo weight changes and 16 reached full cargo on at least one cart. Both Wayne cases at seed 727 matched an independent repeat across scores, hits, falls, timing and bot statistics. Raw evidence and the cross-check are in `.diag-captures/pt2-swarm-qa/.diag-captures/classic.jsonl` and `check-results.mjs` from the main checkout.
