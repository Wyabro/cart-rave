# GAME-15 driving checks

Wyatt approved the turning hop, power slide and manual boost. Human slots use them in normal play. Bots keep automatic release. No URL switch is required.

## How to drive

- Steer and hop above 5 m/s. The cart moves sideways once. The front wheels guide the turn while the rear swings out. Straight hops use normal grip.
- Hold boost through the turn. Release to fire along the nose. A press of 100 ms or less cancels. Full charge waits for release.
- Release within 1.25 seconds of takeoff with at least 0.2 seconds of slide charge and a burst multiplier of 0.7 or more for a 15% impulse bonus. The normal cooldown still applies.

## Ownership

Codex owns human slot selection in gameBoot.js, movement in simulation.js, charge start in physics/boost.js and respawn cleanup in entities.js. frameVisuals.js applies driftFeedback.js for the local driver. contactShadows.js supplies the wheel surface height. The HUD, tutorial and loading tips describe manual release. No room protocol changes.

## Codex self-review

Local checks used 1d6c0ffb with the integration edits. Test logs are in the drift-live worktree under .diag-captures.

- Run `node scripts/drift-drive.mjs .diag-captures/drive-new` with a new output folder. Four staged Night Shift drives passed, including straight hops and partial steering. The built Solo game showed DRIFT, RELEASE and ACTIVE in Chrome (dist-check.log).
- All five Produce Problems match starts on Medium passed the turning hop after landing (cup-ground.log). The first timed attempts in The Storerooms missed the hop. The test used temporary profiles and simulated earlier results to select matches. It did not play five complete rounds.
- Two local Chrome clients in Night Shift Classic used a 60 ms delay per send. Both held and released boost. The guest did so again after host migration. Chrome verified friends.ccr for 410 steps with no difference.
- The build and full QA suite passed. The replay checks covered the 600-step host fixture and 9,000 Blue Light steps. The physics tests check repeated hops and boosts, cooldown, replayed inputs, straight driving and bonus expiry.

Independent review, two-PC relay play and live Quickplay remain open. Compare the dodge and boost on both screens after a host change.
