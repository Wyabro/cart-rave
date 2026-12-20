# GAME-15 driving checks

Human drivers can turn and hop to slide. All drivers fire automatically at full charge. No URL switch is required.

## BOOST-B checks

- f1cecc29 disabled automatic firing for human slots. A held Shift capture on 3394876d in Cart Rave Classic matched all 150 steps before the fix. With automatic fire, step 90 first changes cart 0 X from 0.08231084793806076 to -0.0764344111084938.
- The first change to instant NPC speed changed step 23 of both regression fixtures. Instant bots now keep their runway speed and braking. Both original fixtures match. No baseline changed.
- The first pass added braking to floor friction and cut the surge to about 0.1 s. The final controller follows a falling speed target. Earlier Classic recordings on 3394876d plus the first pass now differ on cart 0 X at step 79 of 150 in Cart Rave (4.152426719665527 to 4.143569469451904) and step 92 of 300 in The Storerooms (8.350324630737305 to 8.338193893432617).
- Local keyboard drives used fixed starts and parked bots. The loaded cart reached 32.32 m/s in Cart Rave and 32.37 m/s in The Storerooms. Full boost settled to cruise in 209 and 214 ms respectively. A powered Storerooms run without recovery steering went over the edge. The repeat with recovery steering stayed on the floor. These short drives cannot establish a fall rate.
- Local clips and sampled data are in .diag-captures/b3-classicRecord and .diag-captures/b3-backrooms. Each boost.mp4 shows a tap, a straight automatic boost and a powered slide.

- Final Classic recordings on dc564ecb plus Card B matched 300 steps each with AI verification. See .diag-captures/b4-classicRecord.ccr and .diag-captures/b4-backrooms.ccr. In a local Friends match in The Storerooms, the guest received host confirmation and showed 79% remaining before Shift came up. The original 200-step Solo and 600-step host fixtures and 9,000 Blue Light steps passed.

## How to drive

- Steer and hop above 5 m/s. The cart moves sideways once. The front wheels guide the turn while the rear swings out. Straight hops use normal grip.
- Hold boost through the turn. Full charge fires along the nose. Release early for a smaller burst. A press of 100 ms or less cancels.
- Fire within 1.25 seconds of takeoff with at least 0.2 seconds of slide charge and a burst multiplier of 0.7 or more for a 15% impulse bonus within the powered speed limit. The launch limits are 2, 6 and 7 m/s above nitro cruise for a tap, full charge and powered exit. The normal cooldown still applies.

## Ownership

Codex owns human slot selection in gameBoot.js, movement in simulation.js, charge start in physics/boost.js and respawn cleanup in entities.js. frameVisuals.js applies driftFeedback.js for the local driver. contactShadows.js supplies the wheel surface height. The HUD, tutorial and loading tips describe automatic firing and early release. No room protocol changes.

## Codex self-review

Local checks used 1d6c0ffb with the integration edits. Test logs are in the drift-live worktree under .diag-captures.

- Run `node scripts/drift-drive.mjs .diag-captures/drive-new` with a new output folder. Four staged Night Shift drives passed, including straight hops and partial steering. The built Solo game showed DRIFT, RELEASE and ACTIVE in Chrome (dist-check.log).
- All five Produce Problems match starts on Medium passed the turning hop after landing (cup-ground.log). The first timed attempts in The Storerooms missed the hop. The test used temporary profiles and simulated earlier results to select matches. It did not play five complete rounds.
- Two local Chrome clients in Night Shift Classic used a 60 ms delay per send. Both held and released boost. The guest did so again after host migration. Chrome verified friends.ccr for 410 steps with no difference.
- The build and full QA suite passed. The replay checks covered the 600-step host fixture and 9,000 Blue Light steps. The physics tests check repeated hops and boosts, cooldown, replayed inputs, straight driving and bonus expiry.

Independent review, two-PC relay play and live Quickplay remain open. Compare the dodge and boost on both screens after a host change.

## HOP-01

Self-review on ec375b45 with HOP-01 changes. Keyboard tests reproduced missed turns at 2 ms in both directions before the fix. Only an accepted hop raises the initial keyboard turn. The simulation, balance settings and network code did not change.

- Run `node scripts/drift-drive.mjs .diag-captures/night rooftop` and `node scripts/drift-drive.mjs .diag-captures/rave classicRecord`. Chrome Solo High uses staged starts and simulated controller inputs. Test a keyboard release on gold, a straight hop, partial steering and full steering. The controller cases hold through automatic release.
- Local recordings in the hop-work worktree under `.diag-captures/night2.mp4` and `.diag-captures/rave2.mp4` show the straight case first. All six turning cases showed gold on the first recorded POWER frame. Each hold triggered one cue. The airborne cue uses the rear hubs because POWER can expire before landing. Only the imported body leans.
- The first Night Shift keyboard attempt missed a drift across a 190 ms frame gap. The simulation accepts a fresh hop for 80 ms. The input fix covers short frames. It does not change that time limit. The first Cart Rave test started outside the floor. The script now stages both arenas inside the ring.
- Build, type check and 3,751 tests passed. The sandbox failed 91 server tests. The full repeat outside it passed. Unchanged Cart Rave Classic fixtures matched for 200 Solo and 600 host steps. Blue Light completed 9,000 steps. No first difference.

Wyatt checks feel in PLAYTEST.md. Physical controller, high refresh hardware, live Friends and independent checks remain open.
