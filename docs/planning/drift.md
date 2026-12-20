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

Wyatt rejected the combined effects in e557d338. The regular game uses the earlier visuals. It keeps the keyboard fix for accepted hops, including 2 ms frames and minimum steering sensitivity. A stall longer than the existing 80 ms drift limit can still cause a missed turn. No simulation, balance, camera controller or network edits.

The Solo recorder injects scripts/drift-study.js only in study mode. Each recording uses one effect and the regular driving camera. The recorder suppresses the stock drift treatment, boost pulse, ignition, trails and boost camera punch. It uses staged starts, simulated controller input and the game canvas with audio. It excludes the HTML HUD. The charge cue uses the existing ready sound. The release adds a faster cart impact sample.

1. Run `node scripts/drift-drive.mjs .diag-captures/study-night --study rooftop`.
2. Run `node scripts/drift-drive.mjs .diag-captures/study-rave --study classicRecord`.
3. Copy `scripts/drift-study.html` to `.diag-captures/study.html`. Open it locally. It accepts MP4 or WebM clips. Use fresh folders to avoid stale MP4 files.

The five options are suspension and pitch, roll and caster vibration, ground sparks and smoke, charge light, and release trails. No combined mode. The preview allocates temporary particles per drive. Check performance before any game integration.

Self-review on e557d338 with the study edits. All ten Chrome Solo High clips passed the capture checks and played at half speed with sound enabled. The first Cart Rave run used the rooftop start outside the floor. The repeat used an arena-specific start. The game build and 58 focused tests passed. Cart Rave Classic matched all 200 Solo and 600 host steps with no first difference. Blue Light completed 9,000 steps. Wyatt selects effects before integration. Independent review remains open.

## HOP-02

Self-review on e0edf1db plus the isolated recorder edits. Run `node scripts/drift-drive.mjs .diag-captures/turn3 --air-turn rooftop` and `node scripts/air-turn-video.mjs .diag-captures/turn3`. The local silent video is `.diag-captures/turn3/air-turn.mp4`. It shows the driving cameras and measured XZ paths at normal and half speed. The overlay uses fixed steps. Video alignment uses the browser clock and is approximate.

The Vite transform applies only to the Solo recorder. It disables the takeoff dodge for the prototype and keeps turn damping active on release in flight. A raw 1.5 target carried rotation past release to 136° versus 56°. The prototype compensates for missing tire friction with a 0.74 factor. This is a calibration for one input. It does not guarantee a 50% gain at all steering levels. No regular game, keyboard or shared simulation changes.

Night Shift Classic, 156 steps per run. The first route hit a launch pad and was excluded. On the final route, both runs entered at 22.89 m/s. Hop at step 27. Both steered 58% left at steps 34–65. No slide or boost. At step 75 the ground cart turned 56.25° and the hopping cart turned 84.34°. Speed fell to 12.27 m/s on touchdown and recovered to 23.10 m/s six steps later. The old hop control run is saved separately and excluded from the comparison. No replay baseline changed. The measurement script checks input equality, takeoff position, speed, flight, slide and angle ratio.

Wyatt reviews the comparison before integration. Other inputs, multiplayer, and independent review remain open.
