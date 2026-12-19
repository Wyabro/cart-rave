# Friends rules · Local review

## Scope

The room host selects Classic or Blue Light Special in the lobby. Every guest sees the selection. Party locks the rule when it arms the countdown. Empty rooms start with Classic. Quickplay and Test Drive keep Classic. Solo keeps its menu choice. Existing zone timing, rewards, tie handling and NPC tuning are unchanged.

Protocol 3 prevents an older client from joining a new room with different scoring. Update the client and Worker together in any later release. No live changes were made.

## Local evidence

The final local build and all 3,052 tests passed. Run `node tools/netharness.mjs --scenario friendsBlueLight` against the local stack to repeat the 19-check Friends scenario. It passed in `.diag-captures/take17/regression.log`, including a real zone award, rematch and promotion.

- Build index-L1ICNPwo. The multiplayer scenarios used Vite, local Wrangler and two separate Chromium processes. They used software WebGL. No real relay credentials were available. Logs include physics substep warnings under load and external service failures.
- Quickplay passed 18 checks with a flagged guest. Both clients agreed on scores and the winner. Rematch reset scores. See the Quickplay section of `.diag-captures/take17/live4.log`.
- Friends passed 20 checks in `live7.log`. A guest URL did not select the rule. Only the host could change it. Both clients received the same live zone award. Rematch restored the shared rule. The surviving guest continued scoring time after promotion. Host controls placed a cart and advanced the clock for the podium test.
- A late guest joined Sundial in play. Both clients warned about CENTER, rotated to CENTER and retained the second target after host exit. All eight checks passed in `late.log`. The guest saw roughly 0.2 seconds of delay in these samples.
- One earlier guest reported no zone during a loaded run in `live5.log`. Later runs did not reproduce this. A separate missing score update in `live6.log` was traced to the zone award bypassing the knockout broadcast. The host now publishes each batch through the normal round path.
- The lobby controls fit at 390 × 844, 900 × 600 and 1440 × 900. The small-screen heading also has room to wrap.

## Guest zone recovery

The Windows checkpoint includes `026605c3` from `e1973a42`. A guest can receive the rule, seed or arena after the first room update. The guest now rebuilds the zone when that information arrives. Classic does not reset the objective on every guest frame. The focused checks passed. Test both clients during a real reconnect and host transfer. Keep host scoring authoritative.

## Remaining checks

Use two PCs and controllers on all five active arenas. Test a full room, reload, lost packets and host loss immediately before and after an award. Confirm that zone progress and the scoreboard agree. A guest promoted between snapshots can lose the last fraction of progress. Test outside the LAN with a real relay before release.

## MODE-01 · Snapshot loss and promotion

Codex self-review on 1b99045c. Only tests and notes changed. Run the Vitest suites for
`tests/modes` and `tests/netcode`. All 547 tests passed. Replay regression matched
200 Solo and 600 host steps. The separate 9,000-step Blue Light match ended 20–0.

Eight cases in `tests/modes/blueLightSpecial.test.js` use the binary snapshot codec
and a flat test deck. Each slot takes a turn as the local player. With four carts
inside, the guest missed the rotation and recovered from the next delivered state.
It missed the award packet, received the following packet twice and received an
older packet last. Progress matched the host. After promotion, the next score and
cargo grant occurred once at the expected threshold. In a separate run for each
slot, promotion with 25 ms left also produced one award after 25 ms of host time.

These tests switch roles in one rules engine. They do not exercise the live network,
arena loading, rendering or the separate scoreboard stream. They did not reproduce
the missing guest zone. Host loss after score delivery but before the matching zone
update remains unverified. Check that order on two PCs and compare both score logs.
